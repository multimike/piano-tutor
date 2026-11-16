// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidiManager } from '../midi/midiIO';
import { MemoryStorage, ProfileStore, STORAGE_KEY } from '../profile/store';
import type { Recording } from '../core/types';
import { useApp } from './AppContext';
import { createTestServices, renderWithApp, settle } from './testUtils';
import type { Services } from './services';

interface FakePorts {
  input: { id: string; name: string; type: string; state: string; onmidimessage: ((e: { data: Uint8Array; timeStamp: number }) => void) | null };
  output: { id: string; name: string; type: string; state: string; sent: number[][]; send(bytes: number[]): void };
  access: { sysexEnabled: boolean; inputs: Map<string, unknown>; outputs: Map<string, unknown>; onstatechange: (() => void) | null };
  /** The requestMIDIAccess result: stays open until grant() (the permission prompt is answered). */
  pending: Promise<MIDIAccess>;
  grant(): void;
}

function fakePiano(): FakePorts {
  const output = {
    id: 'out-1', name: 'Test Piano', type: 'output', state: 'connected', sent: [] as number[][],
    send(bytes: number[]) { output.sent.push([...bytes]); },
  };
  const input = { id: 'in-1', name: 'Test Piano', type: 'input', state: 'connected', onmidimessage: null };
  const access = { sysexEnabled: false, inputs: new Map<string, unknown>([[input.id, input]]), outputs: new Map<string, unknown>([[output.id, output]]), onstatechange: null };
  let resolve: (a: MIDIAccess) => void = () => undefined;
  const pending = new Promise<MIDIAccess>(r => { resolve = r; });
  return { input, output, access, pending, grant: () => resolve(access as unknown as MIDIAccess) };
}

function servicesWith(piano: FakePorts): Services {
  const services = createTestServices();
  services.midi = new MidiManager({ requestMIDIAccess: () => piano.pending });
  return services;
}

const emit = (piano: FakePorts, bytes: number[]) => act(() => { piano.input.onmidimessage?.({ data: new Uint8Array(bytes), timeStamp: 1000 }); });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AppProvider', () => {
  it('monitoring honours the sustain pedal: released keys ring until the pedal comes up', async () => {
    const piano = fakePiano();
    const services = servicesWith(piano);
    const p = services.profiles.create('Sam', '🎹');
    services.profiles.update(p.id, x => ({ ...x, settings: { ...x.settings, monitorInput: true } }));
    services.profiles.setLastProfileId(p.id);
    const noteOn = vi.spyOn(services.audio, 'noteOn');
    const noteOff = vi.spyOn(services.audio, 'noteOff');
    renderWithApp(<div />, { services, withProfile: false });
    piano.grant();
    await settle();

    emit(piano, [0xb0, 64, 127]); // pedal down
    emit(piano, [0x90, 60, 90]);
    emit(piano, [0x80, 60, 0]);
    expect(noteOn).toHaveBeenCalledWith(60, 90);
    expect(noteOff).not.toHaveBeenCalled(); // still ringing
    emit(piano, [0x90, 64, 90]); // held by the finger through pedal-up
    emit(piano, [0xb0, 64, 0]); // pedal up
    expect(noteOff.mock.calls).toEqual([[60]]);
    emit(piano, [0x80, 64, 0]);
    expect(noteOff.mock.calls).toEqual([[60], [64]]);
  });

  it('mutes the light channel once MIDI access arrives (the first mute had nowhere to go)', async () => {
    const piano = fakePiano();
    const services = servicesWith(piano);
    const p = services.profiles.create('Sam', '🎹');
    services.profiles.update(p.id, x => ({
      ...x,
      settings: { ...x.settings, lights: { ...x.settings.lights, enabled: true, outputId: 'out-1', channel: 4, muteChannel: true } },
    }));
    services.profiles.setLastProfileId(p.id);
    renderWithApp(<div />, { services, withProfile: false });
    await settle();
    expect(services.lights).not.toBeNull(); // driver exists, but the permission prompt is still open
    expect(piano.output.sent).toEqual([]);
    piano.grant();
    await settle();
    expect(piano.output.sent).toContainEqual([0xb3, 7, 0]);
    // Lit keys after that reach the piano too.
    act(() => services.lights?.render({ now: [60], next: [], colour: [], safe: [], flash: [] }));
    expect(piano.output.sent).toContainEqual([0x93, 60, 100]);

    // Closing/reloading the tab: lights off and the channel audible again.
    piano.output.sent.length = 0;
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(piano.output.sent).toEqual([[0x83, 60, 0], [0xb3, 123, 0], [0xb3, 7, 100]]);

    // Back from the back/forward cache: muted and lit again without waiting for a new frame.
    piano.output.sent.length = 0;
    act(() => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); });
    expect(piano.output.sent).toEqual([[0xb3, 7, 0], [0x93, 60, 100]]);

    // A screen that cleared its lights stays dark after the same round trip.
    act(() => services.lights?.clear());
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    piano.output.sent.length = 0;
    act(() => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); });
    expect(piano.output.sent).toEqual([[0xb3, 7, 0]]);
  });

  it('reports "pending" (not unsupported) until the MIDI permission prompt is answered', async () => {
    const nav = navigator as Navigator & { requestMIDIAccess?: unknown };
    Object.defineProperty(nav, 'requestMIDIAccess', { value: () => new Promise(() => undefined), configurable: true });
    try {
      const piano = fakePiano();
      const services = servicesWith(piano);
      let seen: { supported: boolean; pending?: boolean; ok: boolean } | null = null;
      function Probe(): JSX.Element {
        seen = useApp().midiStatus;
        return <div />;
      }
      renderWithApp(<Probe />, { services });
      await settle();
      expect(seen).toMatchObject({ supported: true, pending: true, ok: false });
      piano.grant();
      await settle();
      expect(seen).toMatchObject({ supported: true, pending: false, ok: true });
    } finally {
      delete (nav as { requestMIDIAccess?: unknown }).requestMIDIAccess;
    }
  });

  it('warns once, on any screen, when profile saves start failing', async () => {
    let full = false;
    class FlakyStorage extends MemoryStorage {
      override setItem(key: string, value: string): void {
        if (full && key === STORAGE_KEY) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        super.setItem(key, value);
      }
    }
    const services = createTestServices();
    services.profiles = new ProfileStore(new FlakyStorage());
    let messages: string[] = [];
    function Probe(): JSX.Element {
      messages = useApp().toasts.map(t => t.message);
      return <div />;
    }
    const { profile } = renderWithApp(<Probe />, { services });
    await settle();
    expect(messages.filter(m => m.includes("isn't being saved"))).toEqual([]);
    full = true;
    act(() => { services.profiles.update(profile!.id, p => ({ ...p, name: 'Sammy' })); });
    act(() => { services.profiles.update(profile!.id, p => ({ ...p, name: 'Sam' })); });
    expect(services.profiles.persistent).toBe(false);
    expect(messages.filter(m => m.includes("isn't being saved"))).toHaveLength(1);
  });

  it('tidies up recordings of deleted profiles once at startup', async () => {
    const services = createTestServices();
    const sam = services.profiles.create('Sam');
    services.profiles.setLastProfileId(sam.id);
    const rec = (id: string, profileId: string): Recording => ({
      id, profileId, songId: 'song-1', createdAt: '2026-11-01T10:00:00.000Z', bpm: 90, notes: [],
    });
    await services.recordings.save(rec('mine', sam.id));
    await services.recordings.save(rec('orphan', 'profile-deleted-earlier'));
    renderWithApp(<div />, { services, withProfile: false });
    await settle();
    await vi.waitFor(async () => expect(await services.recordings.get('orphan')).toBeUndefined());
    expect(await services.recordings.get('mine')).toBeDefined();
  });
});
