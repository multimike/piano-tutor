// @vitest-environment jsdom
import { act, fireEvent, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidiManager, type MidiNavigatorLike } from '../../midi/midiIO';
import { createTestServices, renderWithApp, settle } from '../testUtils';
import { SettingsScreen } from './SettingsScreen';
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
    for (const name of ['Settings', 'Piano connection', 'Your keyboard', 'Practice', 'Lit keys', 'Computer keyboard', 'Profile']) {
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

  it('"Find my channel" flashes channel 1, then 2, and saves the channel on Yes', async () => {
    const { services, profile, getByLabelText, getByRole, findByRole } = renderWithApp(<SettingsScreen />, { services: servicesWithPiano() });
    await settle();
    const send = vi.spyOn(services.midi, 'send');
    fireEvent.change(getByLabelText('Output'), { target: { value: 'out-1' } });
    fireEvent.click(getByRole('button', { name: 'Find my channel' }));

    const dialog = await findByRole('dialog', { name: 'Find my channel' });
    expect(send).toHaveBeenCalledWith([0x90, 60, 127], 'out-1');
    expect(within(dialog).getByText('Did middle C light up?')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'No' }));
    expect(send).toHaveBeenCalledWith([0x91, 60, 127], 'out-1');
    const onCalls = send.mock.calls.filter(([bytes]) => (bytes[0] & 0xf0) === 0x90).map(([bytes]) => bytes[0] & 0x0f);
    expect(onCalls).toEqual([0, 1]);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Flash again' }));
    expect(send.mock.calls.filter(([bytes]) => bytes[0] === 0x91)).toHaveLength(2);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, it lit up' }));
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

  it('switch profile goes to the profiles screen', async () => {
    const { getByRole } = renderWithApp(<SettingsScreen />);
    await settle();
    expect(getByRole('button', { name: 'Export backup (JSON)' })).toBeTruthy();
    // Navigation is handled by App; clicking must not throw.
    fireEvent.click(getByRole('button', { name: 'Switch profile' }));
  });
});
