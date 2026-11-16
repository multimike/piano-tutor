// @vitest-environment jsdom
import { act, fireEvent, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../audio/audioEngine';
import { PianoSampleBank } from '../../audio/pianoSamples';
import { MidiManager, type MidiNavigatorLike } from '../../midi/midiIO';
import { createTestServices, renderWithApp, settle } from '../testUtils';
import { SettingsScreen } from './SettingsScreen';
import { readFileText } from './profiles/profileFiles';
import type { Services } from '../services';

/** Minimal Web MIDI fake with one piano (input + output). */
function fakeMidiNav(): MidiNavigatorLike {
  const output = { id: 'out-1', name: 'Test Piano', manufacturer: 'Acme', type: 'output', state: 'connected', send: () => undefined };
  const input = { id: 'in-1', name: 'Test Piano', manufacturer: 'Acme', type: 'input', state: 'connected', onmidimessage: null };
  const access = {
    sysexEnabled: false,
    inputs: new Map([[input.id, input]]),
    outputs: new Map([[output.id, output]]),
    onstatechange: null,
  };
  return { requestMIDIAccess: () => Promise.resolve(access as unknown as MIDIAccess) };
}

function servicesWithPiano(): Services {
  const services = createTestServices();
  services.midi = new MidiManager(fakeMidiNav());
  return services;
}

const settingsOf = (services: Services, id: string) => services.profiles.get(id)!.settings;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('SettingsScreen', () => {
  it('renders every section', async () => {
    const { getByRole } = renderWithApp(<SettingsScreen />);
    await settle();
    for (const name of ['Settings', 'Piano connection', 'Sound', 'Your keyboard', 'Practice', 'Lit keys', 'Computer keyboard', 'Profile']) {
      expect(getByRole('heading', { name })).toBeTruthy();
    }
  });

  it('saves a keyboard preset and a custom range straight to the profile', async () => {
    const { services, profile, getByRole, getByLabelText } = renderWithApp(<SettingsScreen />);
    await settle();
    const size = getByRole('group', { name: 'Keyboard size' });
    fireEvent.click(within(size).getByRole('button', { name: '61 keys' }));
    expect(settingsOf(services, profile!.id).keyboardLowest).toBe(36);
    expect(settingsOf(services, profile!.id).keyboardHighest).toBe(96);
    expect(within(size).getByRole('button', { name: '61 keys' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.change(getByLabelText('Lowest key'), { target: { value: '48' } });
    expect(settingsOf(services, profile!.id).keyboardLowest).toBe(48);
    expect(settingsOf(services, profile!.id).keyboardHighest).toBe(96);
    expect(within(size).getByRole('button', { name: '61 keys' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('toggles monitoring and sets backing volume, session length and guide level', async () => {
    const { services, profile, getByRole, getByLabelText } = renderWithApp(<SettingsScreen />);
    await settle();
    const sw = getByRole('switch', { name: 'Hear notes through the app' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(settingsOf(services, profile!.id).monitorInput).toBe(true);
    expect(getByRole('switch', { name: 'Hear notes through the app' }).getAttribute('aria-checked')).toBe('true');

    const vol = vi.spyOn(services.audio, 'setBackingVolume');
    fireEvent.change(getByLabelText('Backing volume'), { target: { value: '40' } });
    expect(settingsOf(services, profile!.id).backingVolume).toBeCloseTo(0.4);
    expect(vol).toHaveBeenCalledWith(0.4);

    fireEvent.click(within(getByRole('group', { name: 'Session length' })).getByRole('button', { name: '15 min' }));
    expect(settingsOf(services, profile!.id).sessionMinutes).toBe(15);

    fireEvent.click(getByRole('radio', { name: /Anchor note/ }));
    expect(settingsOf(services, profile!.id).defaultGuideLevel).toBe(2);
  });

  it('piano sound: recorded by default, switches to the classic synth (saved + applied), shows the load status and the credit', async () => {
    const services = createTestServices();
    // A bank whose loading the test drives: fetch resolves when told to.
    let release: (ok: boolean) => void = () => undefined;
    const gate = new Promise<boolean>((r) => { release = r; });
    const bank = new PianoSampleBank({
      fetch: async () => ({ ok: await gate, status: 404, arrayBuffer: async () => new ArrayBuffer(4) }),
      warn: () => undefined,
    });
    services.audio = new AudioEngine({ pianoSamples: bank });
    const { profile, getByRole, getByText, queryByText } = renderWithApp(<SettingsScreen />, { services });
    await settle();
    const group = getByRole('group', { name: 'Piano sound' });
    const recorded = within(group).getByRole('button', { name: 'Grand piano (recorded)' });
    const synth = within(group).getByRole('button', { name: 'Classic synth' });
    expect(recorded.getAttribute('aria-pressed')).toBe('true');
    expect(synth.getAttribute('aria-pressed')).toBe('false');
    expect(getByText('Piano samples: Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0), via Tone.js.')).toBeTruthy();
    expect(getByText(/Loads the first time the app plays a sound/)).toBeTruthy();

    // The status line follows the engine's loader.
    const loading = bank.load({ decodeAudioData: () => Promise.resolve({} as AudioBuffer) } as unknown as BaseAudioContext);
    await settle();
    expect(getByText('Loading the grand piano…')).toBeTruthy();
    await act(async () => { release(false); await loading; });
    expect(getByText("Couldn't load the recorded piano — using the built-in sound.")).toBeTruthy();

    const set = vi.spyOn(services.audio, 'setPianoSound');
    fireEvent.click(synth);
    expect(settingsOf(services, profile!.id).pianoSound).toBe('synth');
    expect(set).toHaveBeenCalledWith('synth');
    expect(services.audio.getPianoSound()).toBe('synth');
    expect(within(getByRole('group', { name: 'Piano sound' })).getByRole('button', { name: 'Classic synth' }).getAttribute('aria-pressed')).toBe('true');
    expect(queryByText(/Couldn't load the recorded piano/)).toBeNull();
    fireEvent.click(within(getByRole('group', { name: 'Piano sound' })).getByRole('button', { name: 'Grand piano (recorded)' }));
    expect(settingsOf(services, profile!.id).pianoSound).toBe('recorded');
    expect(services.audio.getPianoSound()).toBe('recorded');
  });

  it('piano sound: "Ready" once the grand piano has loaded', async () => {
    const services = createTestServices();
    const bank = new PianoSampleBank({ fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }) });
    services.audio = new AudioEngine({ pianoSamples: bank });
    const buf = { numberOfChannels: 1, sampleRate: 8000, getChannelData: () => new Float32Array(8) } as unknown as AudioBuffer;
    const { getByText } = renderWithApp(<SettingsScreen />, { services });
    await settle();
    await act(async () => { await bank.load({ decodeAudioData: () => Promise.resolve(buf) } as unknown as BaseAudioContext); });
    expect(getByText('Ready.')).toBeTruthy();
  });

  it('lists connected MIDI devices and saves the input choice', async () => {
    const { services, profile, getByLabelText, getByRole } = renderWithApp(<SettingsScreen />, { services: servicesWithPiano() });
    await settle();
    expect(getByRole('status').textContent).toMatch(/Listening to Test Piano/);
    fireEvent.change(getByLabelText('Listen to'), { target: { value: 'in-1' } });
    expect(settingsOf(services, profile!.id).midiInputId).toBe('in-1');
    fireEvent.change(getByLabelText('Send to'), { target: { value: 'out-1' } });
    expect(settingsOf(services, profile!.id).midiOutputId).toBe('out-1');
    // Lit keys follow the main output until set separately.
    expect(settingsOf(services, profile!.id).lights.outputId).toBe('out-1');
  });

  it('"Find my channel" lights channel 1, then 2 (turning 1 off first), and saves the channel on Yes', async () => {
    const { services, profile, getByLabelText, getByRole, findByRole } = renderWithApp(<SettingsScreen />, { services: servicesWithPiano() });
    await settle();
    const send = vi.spyOn(services.midi, 'send');
    fireEvent.change(getByLabelText('Output'), { target: { value: 'out-1' } });
    fireEvent.click(getByRole('button', { name: 'Find my channel' }));

    const dialog = await findByRole('dialog', { name: 'Find my channel' });
    expect(send).toHaveBeenCalledWith([0x90, 60, 127], 'out-1');
    expect(within(dialog).getByText('Is middle C lit?')).toBeTruthy();
    expect(within(dialog).getByText('It stays lit until you answer.')).toBeTruthy();

    send.mockClear();
    fireEvent.click(within(dialog).getByRole('button', { name: 'No' }));
    expect(send.mock.calls.map(([b]) => b)).toEqual([[0x80, 60, 0], [0x91, 60, 127]]);
    expect(within(dialog).getByText('Channel 2 of 16')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Light it again' }));
    expect(send.mock.calls.filter(([bytes]) => bytes[0] === 0x91)).toHaveLength(2);

    send.mockClear();
    fireEvent.click(within(dialog).getByRole('button', { name: "Yes, it's lit" }));
    expect(send).toHaveBeenCalledWith([0x81, 60, 0], 'out-1'); // the answer turns it off
    const lights = settingsOf(services, profile!.id).lights;
    expect(lights.channel).toBe(2);
    expect(lights.enabled).toBe(true);
    expect(lights.outputId).toBe('out-1');
  });

  it('"Test lights" lights a C major chord with the current config, then clears', async () => {
    const { services, getByLabelText, getByRole } = renderWithApp(<SettingsScreen />, { services: servicesWithPiano() });
    await settle();
    fireEvent.change(getByLabelText('Output'), { target: { value: 'out-1' } });
    fireEvent.change(getByLabelText('Channel'), { target: { value: '4' } });
    const send = vi.spyOn(services.midi, 'send');
    vi.useFakeTimers();

    fireEvent.click(getByRole('button', { name: /Test lights/ }));
    const ons = send.mock.calls.filter(([b]) => b[0] === 0x93).map(([b]) => b[1]);
    expect(ons).toEqual([60, 64, 67]);
    expect(send).toHaveBeenCalledWith([0xb3, 7, 0], 'out-1'); // muted while testing (lit keys still off)

    act(() => { vi.advanceTimersByTime(1600); });
    const offs = send.mock.calls.filter(([b]) => b[0] === 0x83).map(([b]) => b[1]);
    expect(offs).toEqual([60, 64, 67]);
    expect(send).toHaveBeenCalledWith([0xb3, 123, 0], 'out-1');
    expect(send).toHaveBeenLastCalledWith([0xb3, 7, 100], 'out-1'); // volume restored on dispose
  });

  it('the probe stays lit (steady) until answered, goes dark after the safety timeout, and closing turns it off', async () => {
    const { services, getByLabelText, getByRole, queryByRole } = renderWithApp(<SettingsScreen />, { services: servicesWithPiano() });
    await settle();
    fireEvent.change(getByLabelText('Output'), { target: { value: 'out-1' } });
    vi.useFakeTimers();
    const send = vi.spyOn(services.midi, 'send');
    fireEvent.click(getByRole('button', { name: 'Find my channel' }));
    const dialog = getByRole('dialog', { name: 'Find my channel' });
    act(() => { vi.advanceTimersByTime(9_000); });
    expect(send.mock.calls.map(([b]) => b)).toEqual([[0x90, 60, 127]]); // no blinking, still lit
    fireEvent.click(within(dialog).getByRole('button', { name: 'Light it again' }));
    expect(send.mock.calls.map(([b]) => b)).toEqual([[0x90, 60, 127], [0x80, 60, 0], [0x90, 60, 127]]);
    act(() => { vi.advanceTimersByTime(9_000); }); // the first probe's old deadline has passed
    expect(send).toHaveBeenCalledTimes(3);
    act(() => { vi.advanceTimersByTime(1_000); }); // safety net
    expect(send).toHaveBeenLastCalledWith([0x80, 60, 0], 'out-1');
    expect(within(dialog).getByText(/It went dark to be safe/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Light it again' }));
    expect(send).toHaveBeenLastCalledWith([0x90, 60, 127], 'out-1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(queryByRole('dialog')).toBeNull();
    expect(send).toHaveBeenLastCalledWith([0x80, 60, 0], 'out-1');
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(send).toHaveBeenLastCalledWith([0x80, 60, 0], 'out-1');
  });

  it('"Find my channel": after channel 16 it says so kindly and can start over from channel 1', async () => {
    const { services, getByLabelText, getByRole } = renderWithApp(<SettingsScreen />, { services: servicesWithPiano() });
    await settle();
    fireEvent.change(getByLabelText('Output'), { target: { value: 'out-1' } });
    const send = vi.spyOn(services.midi, 'send');
    fireEvent.click(getByRole('button', { name: 'Find my channel' }));
    const dialog = getByRole('dialog', { name: 'Find my channel' });
    await settle(); // the first probe waits a macrotask (so StrictMode's double mount sends it once)
    for (let i = 0; i < 16; i++) fireEvent.click(within(dialog).getByRole('button', { name: 'No' }));
    expect(within(dialog).getByText('No luck on any channel this time.')).toBeTruthy();
    const ons = send.mock.calls.filter(([b]) => (b[0] & 0xf0) === 0x90).map(([b]) => (b[0] & 0x0f) + 1);
    expect(ons).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(send).toHaveBeenLastCalledWith([0x8f, 60, 0], 'out-1'); // channel 16 turned off
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again from channel 1' }));
    expect(send).toHaveBeenLastCalledWith([0x90, 60, 127], 'out-1');
  });

  it('a saved lights output that is unplugged can\'t be tested or probed, and says so kindly', async () => {
    const { services, profile, getByRole, getByText } = renderWithApp(<SettingsScreen />, { services: servicesWithPiano() });
    await settle();
    act(() => {
      services.profiles.update(profile!.id, p => ({ ...p, settings: { ...p.settings, lights: { ...p.settings.lights, outputId: 'gone' } } }));
    });
    expect((getByRole('button', { name: 'Find my channel' }) as HTMLButtonElement).disabled).toBe(true);
    expect((getByRole('button', { name: /Test lights/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(getByText(/isn't connected right now/)).toBeTruthy();
  });

  it('shows a waiting note (not "unavailable") while the MIDI permission prompt is open', async () => {
    const services = createTestServices();
    services.midi = new MidiManager({ requestMIDIAccess: () => new Promise<MIDIAccess>(() => undefined) });
    const nav = navigator as Navigator & { requestMIDIAccess?: unknown };
    Object.defineProperty(nav, 'requestMIDIAccess', { value: () => new Promise(() => undefined), configurable: true });
    try {
      const { getByText, queryByText } = renderWithApp(<SettingsScreen />, { services });
      await settle();
      expect(getByText(/Looking for your piano/)).toBeTruthy();
      expect(queryByText(/isn't available here/)).toBeNull();
    } finally {
      delete (nav as { requestMIDIAccess?: unknown }).requestMIDIAccess;
    }
  });

  it('switch profile goes to the profiles screen', async () => {
    const { getByRole } = renderWithApp(<SettingsScreen />);
    await settle();
    expect(getByRole('button', { name: 'Export backup (JSON)' })).toBeTruthy();
    // Navigation is handled by App; clicking must not throw.
    fireEvent.click(getByRole('button', { name: 'Switch profile' }));
  });

  it('Export backup includes the recordings, like the profiles screen', async () => {
    const services = createTestServices();
    const sam = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(sam.id);
    await services.recordings.save({ id: 'rec-1', profileId: sam.id, songId: 'song-1', createdAt: '2026-11-01T10:00:00.000Z', bpm: 90, notes: [] });
    const blobs: Blob[] = [];
    const names: string[] = [];
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: (b: Blob) => { blobs.push(b); return 'blob:test'; } });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    const { getByRole } = renderWithApp(<SettingsScreen />, { services, withProfile: false });
    await settle();
    await act(async () => { fireEvent.click(getByRole('button', { name: 'Export backup (JSON)' })); });
    await settle();
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^piano-tutor-sam-.*\.json$/);
    const parsed = JSON.parse(await readFileText(blobs[0])) as { profile: { id: string }; recordings?: { id: string }[] };
    expect(parsed.profile.id).toBe(sam.id);
    expect(parsed.recordings?.map(r => r.id)).toEqual(['rec-1']);
  });
});
