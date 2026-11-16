// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidiManager } from '../../../midi/midiIO';
import { useApp } from '../../AppContext';
import type { Services } from '../../services';
import { createTestServices, renderWithApp, settle } from '../../testUtils';
import { OnboardingScreen } from '../OnboardingScreen';
import { LIT_STATUS_DELAY_MS } from './LitKeysSetup';

vi.mock('../../../courses/registry', async () => (await import('../courses/testCourses')).testRegistry());

interface FakeOut { id: string; name: string; manufacturer: string; type: 'output'; state: 'connected' | 'disconnected'; send: (b: number[]) => void }

/** Web MIDI fake whose outputs can be plugged in and out (fires onstatechange like Chrome). */
function fakeMidi(outputs: { id: string; name: string }[]) {
  const mk = (o: { id: string; name: string }): FakeOut => ({ ...o, manufacturer: '', type: 'output', state: 'connected', send: () => undefined });
  const access = {
    sysexEnabled: false,
    inputs: new Map(),
    outputs: new Map<string, FakeOut>(outputs.map(o => [o.id, mk(o)])),
    onstatechange: null as null | (() => void),
  };
  return {
    nav: { requestMIDIAccess: () => Promise.resolve(access as unknown as MIDIAccess) },
    plug(o: { id: string; name: string }) {
      act(() => {
        access.outputs.set(o.id, mk(o));
        access.onstatechange?.();
      });
    },
    unplug(id: string) {
      act(() => {
        const port = access.outputs.get(id);
        if (port) port.state = 'disconnected';
        access.onstatechange?.();
      });
    },
  };
}

/** The app's routing for onboarding → home, as App.tsx does it. */
function Harness(): JSX.Element {
  const { screen: s, navigate } = useApp();
  useEffect(() => { navigate({ name: 'onboarding' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <output data-testid="screen">{s.name}</output>
      {s.name === 'onboarding' && <OnboardingScreen />}
    </>
  );
}

const CASIO = { id: 'casio', name: 'CASIO USB-MIDI' };
const PIANO = { id: 'piano', name: 'Test Piano' };

async function start(outputs: { id: string; name: string }[]) {
  const services: Services = createTestServices();
  const fake = fakeMidi(outputs);
  services.midi = new MidiManager(fake.nav);
  const { profile } = renderWithApp(<Harness />, { services });
  await settle();
  const send = vi.spyOn(services.midi, 'send');
  const sent = () => send.mock.calls.splice(0).map(([b]) => b);
  fireEvent.click(screen.getByRole('button', { name: /^Next/ }));
  expect(screen.getByRole('heading', { level: 1, name: 'Your keyboard' })).toBeTruthy();
  const lights = () => services.profiles.get(profile!.id)!.settings.lights;
  const settings = () => services.profiles.get(profile!.id)!.settings;
  const yesLit = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Yes, it lights up' }));
    await appear();
  };
  return { services, fake, send, sent, lights, settings, yesLit };
}

/** The panel just appeared: its first light waits a macrotask, its status text LIT_STATUS_DELAY_MS. */
const appear = () => act(async () => { await new Promise(r => setTimeout(r, LIT_STATUS_DELAY_MS)); });
const litStatus = () => document.querySelector('.ob-lit-status') as HTMLElement;
const ons = (bytes: number[][]) => bytes.filter(b => (b[0] & 0xf0) === 0x90);

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Onboarding: lit keys set up right away', () => {
  it('Casio: picks its output, lights C E G steadily on the Navigate channel, and Yes switches lit keys on (they work at "Let\'s play")', async () => {
    const { services, sent, lights, yesLit } = await start([CASIO]);
    await yesLit();
    expect(screen.getByText('Using CASIO USB-MIDI.')).toBeTruthy();
    expect(within(litStatus()).getByText('Did C, E and G light up?')).toBeTruthy();
    expect(sent()).toEqual([[0xb3, 7, 0], [0x93, 60, 100], [0x93, 64, 100], [0x93, 67, 100]]);
    expect(lights().enabled).toBe(false); // not until the learner says it worked

    const yes = screen.getByRole('button', { name: 'Yes, they lit up' });
    yes.focus(); // as a real click would
    fireEvent.click(yes);
    expect(lights()).toMatchObject({ enabled: true, outputId: 'casio', channel: 4, muteChannel: true, lowest: 36, highest: 96 });
    expect(within(litStatus()).getByText('Lit keys are on — channel 4.')).toBeTruthy();
    expect(document.activeElement).toBe(litStatus()); // the button went away: focus lands on the result
    // The check chord is turned off (volume back), then the app's own driver mutes the channel.
    expect(sent()).toEqual([[0x83, 60, 0], [0x83, 64, 0], [0x83, 67, 0], [0xb3, 123, 0], [0xb3, 7, 100], [0xb3, 7, 0]]);
    await settle();
    expect(services.lights).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 1, name: "Let's play" })).toBeTruthy();
    sent();
    services.lights!.render({ now: [60], next: [62], colour: [], safe: [], flash: [] });
    expect(sent()).toEqual([[0x93, 60, 100]]); // steady, keys to press only
  });

  it('Casio "No": the Navi. Ch hint and Try again, then the channel search finds it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { sent, lights, yesLit } = await start([CASIO]);
    await yesLit();
    sent();
    fireEvent.click(screen.getByRole('button', { name: "No, they didn't" }));
    expect(within(litStatus()).getByText(/Navigate channel must be 04 — check FUNCTION → MIDI → Navi\. Ch/)).toBeTruthy();
    expect(ons(sent())).toEqual([]); // chord off while reading the hint

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(ons(sent())).toEqual([[0x93, 60, 100], [0x93, 64, 100], [0x93, 67, 100]]);
    fireEvent.click(screen.getByRole('button', { name: "No, they didn't" }));
    fireEvent.click(screen.getByRole('button', { name: 'Search every channel' }));
    expect(within(litStatus()).getByText('Is middle C lit?')).toBeTruthy();
    expect(within(litStatus()).getByText('Channel 1 of 16')).toBeTruthy();
    expect(ons(sent())).toEqual([[0x90, 60, 127]]);

    fireEvent.click(screen.getByRole('button', { name: 'No — next channel' }));
    expect(sent()).toEqual([[0x80, 60, 0], [0x91, 60, 127]]);
    fireEvent.click(screen.getByRole('button', { name: "Yes, it's lit" }));
    expect(sent()[0]).toEqual([0x81, 60, 0]);
    expect(lights()).toMatchObject({ enabled: true, outputId: 'casio', channel: 2, muteChannel: true, lowest: 21, highest: 108 });
    expect(within(litStatus()).getByText('Lit keys are on — channel 2.')).toBeTruthy();

    // A short, steady C E G on the new channel (after the app's driver has muted it), then dark.
    act(() => { vi.advanceTimersByTime(1); });
    expect(ons(sent())).toEqual([[0x91, 60, 100], [0x91, 64, 100], [0x91, 67, 100]]);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(sent()).toEqual([[0x81, 60, 0], [0x81, 64, 0], [0x81, 67, 0], [0xb1, 123, 0]]); // mute stays on
  });

  it('an unknown keyboard goes straight to the channel search; Yes on channel 3 switches lit keys on, and the lit range follows the size', async () => {
    const { sent, lights, yesLit } = await start([PIANO]);
    await yesLit();
    expect(screen.getByText('Using Test Piano.')).toBeTruthy();
    expect(sent()).toEqual([[0x90, 60, 127]]);
    fireEvent.click(screen.getByRole('button', { name: 'No — next channel' }));
    fireEvent.click(screen.getByRole('button', { name: 'No — next channel' }));
    expect(within(litStatus()).getByText('Channel 3 of 16')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: "Yes, it's lit" }));
    expect(lights()).toMatchObject({ enabled: true, outputId: 'piano', channel: 3, muteChannel: true, lowest: 21, highest: 108 });
    fireEvent.click(screen.getByRole('button', { name: '61 keys' }));
    expect(lights()).toMatchObject({ enabled: true, channel: 3, lowest: 36, highest: 96 });
  });

  it('16 channels without luck: the friendly note, Try again from channel 1, or Set up later', async () => {
    const { sent, lights, yesLit } = await start([PIANO]);
    await yesLit();
    for (let i = 0; i < 16; i++) fireEvent.click(screen.getByRole('button', { name: 'No — next channel' }));
    expect(within(litStatus()).getByText('No luck on any channel this time.')).toBeTruthy();
    expect(within(litStatus()).getByText(/models differ.*on-screen guide always works/)).toBeTruthy();
    expect(sent().at(-1)).toEqual([0x8f, 60, 0]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(sent()).toEqual([[0x90, 60, 127]]);
    for (let i = 0; i < 16; i++) fireEvent.click(screen.getByRole('button', { name: 'No — next channel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set up later' }));
    expect(lights()).toMatchObject({ enabled: false, outputId: 'piano' });
  });

  it('no keyboard yet: a waiting line, then it carries on by itself when the keyboard is plugged in', async () => {
    const { fake, sent, yesLit } = await start([]);
    await yesLit();
    expect(screen.getByText(/Plug your keyboard in and switch it on — we'll set up the lights as soon as it shows up/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set up later' })).toBeTruthy();
    expect(sent()).toEqual([]);
    fake.plug(CASIO);
    expect(screen.getByText('Using CASIO USB-MIDI.')).toBeTruthy();
    expect(within(litStatus()).getByText('Did C, E and G light up?')).toBeTruthy();
    expect(ons(sent())).toEqual([[0x93, 60, 100], [0x93, 64, 100], [0x93, 67, 100]]);
  });

  it('unplugged mid-search: waits, and lights the same channel again when it is back', async () => {
    const { fake, sent, yesLit } = await start([PIANO]);
    await yesLit();
    fireEvent.click(screen.getByRole('button', { name: 'No — next channel' }));
    sent();
    fake.unplug('piano');
    expect(screen.getByText(/Plug your keyboard in and switch it on/)).toBeTruthy();
    fake.plug(PIANO);
    expect(within(litStatus()).getByText('Channel 2 of 16')).toBeTruthy();
    expect(ons(sent())).toEqual([[0x91, 60, 127]]);
  });

  it('several outputs: a small select; the chosen one is used and saved', async () => {
    const { sent, lights, yesLit } = await start([PIANO, { id: 'synth', name: 'Synth' }]);
    await yesLit();
    const select = screen.getByLabelText('Which one is your keyboard?') as HTMLSelectElement;
    expect(sent()).toEqual([]);
    select.focus();
    fireEvent.change(select, { target: { value: 'synth' } });
    expect(lights().outputId).toBe('synth');
    expect(sent()).toEqual([[0x90, 60, 127]]);
    expect((screen.getByLabelText('Lights go to') as HTMLSelectElement).value).toBe('synth');
    expect(document.activeElement).toBe(select); // the select is still there: focus stays on it
    fireEvent.change(select, { target: { value: 'piano' } });
    expect(document.activeElement).toBe(select);
  });

  it('"Set up later" keeps lit keys off (as before), says where to find them, and is remembered across Back/Next', async () => {
    const { sent, lights, yesLit } = await start([CASIO]);
    await yesLit();
    sent();
    fireEvent.click(screen.getByRole('button', { name: 'Set up later' }));
    expect(lights()).toMatchObject({ enabled: false, outputId: 'casio' });
    expect(sent()).toEqual([[0x83, 60, 0], [0x83, 64, 0], [0x83, 67, 0], [0xb3, 123, 0], [0xb3, 7, 100]]);
    expect(within(litStatus()).getByText(/any time in Settings → Lit keys/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await appear();
    expect(within(litStatus()).getByText(/any time in Settings → Lit keys/)).toBeTruthy();
    expect(sent()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Set them up now' }));
    expect(ons(sent())).toHaveLength(3);
  });

  it('nothing stays lit: Back, Next, Skip setup, "No" and page hide all turn the probe off', async () => {
    const { sent, yesLit } = await start([PIANO]);
    await yesLit();
    sent();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(sent()).toEqual([[0x80, 60, 0]]);

    fireEvent.click(screen.getByRole('button', { name: /^Next/ }));
    await appear();
    expect(sent()).toEqual([[0x90, 60, 127]]); // still "yes": the search picks up again
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(sent()).toEqual([[0x80, 60, 0]]);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await appear();
    sent();

    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(sent()).toEqual([[0x80, 60, 0]]);
    const again = screen.getByRole('button', { name: 'Light it again' });
    again.focus(); // as a real click would
    fireEvent.click(again);
    expect(sent()).toEqual([[0x90, 60, 127]]);
    expect(screen.queryByRole('button', { name: 'Light it again' })).toBeNull();
    expect(document.activeElement).toBe(litStatus()); // the button went away: focus lands on the question

    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(sent()).toEqual([[0x80, 60, 0]]);
    await yesLit();
    expect(sent()).toEqual([[0x90, 60, 127]]);

    fireEvent.click(screen.getByRole('button', { name: 'Skip setup' }));
    expect(screen.getByTestId('screen').textContent).toBe('home');
    expect(sent()).toEqual([[0x80, 60, 0]]);
  });

  it('the Casio check chord goes dark after the safety timeout and can be lit again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { sent, yesLit } = await start([CASIO]);
    await yesLit();
    sent();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(ons(sent())).toEqual([]);
    expect(within(litStatus()).getByText(/They went dark to be safe/)).toBeTruthy();
    const again = screen.getByRole('button', { name: 'Light them again' });
    again.focus(); // as a real click would
    fireEvent.click(again);
    expect(ons(sent())).toHaveLength(3);
    expect(document.activeElement).toBe(litStatus());
  });

  it('the first question is announced: the status region appears empty and gets its text a moment later', async () => {
    const { sent } = await start([CASIO]);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, it lights up' }));
    expect(litStatus().getAttribute('aria-live')).toBe('polite');
    expect(litStatus().textContent).toBe('');
    expect(sent()).toEqual([]); // the first light waits a macrotask too (StrictMode sends it once)
    await appear();
    expect(within(litStatus()).getByText('Did C, E and G light up?')).toBeTruthy();
    expect(ons(sent())).toHaveLength(3);
  });

  it('the channel search says middle C may sound too', async () => {
    const { yesLit } = await start([PIANO]);
    await yesLit();
    expect(within(litStatus()).getByText(/stays lit until you answer\.\s+You might hear it too; that's fine\./)).toBeTruthy();
  });

  it('Casio chord lit, then Back or page hide: C E G off, all notes off, volume back on channel 4', async () => {
    const { sent, yesLit } = await start([CASIO]);
    await yesLit();
    sent();
    const off = [[0x83, 60, 0], [0x83, 64, 0], [0x83, 67, 0], [0xb3, 123, 0], [0xb3, 7, 100]];
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(sent()).toEqual(off);
    fireEvent.click(screen.getByRole('button', { name: /^Next/ }));
    await appear();
    sent();
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(sent()).toEqual(off);
  });

  it('Casio unplugged mid-check, then "Set up later": the turn-offs are sent once it is plugged back in', async () => {
    const { fake, sent, yesLit } = await start([CASIO]);
    await yesLit();
    sent();
    fake.unplug('casio'); // the clean-up can't reach it
    fireEvent.click(screen.getByRole('button', { name: 'Set up later' }));
    sent();
    fake.plug(CASIO);
    expect(sent()).toEqual([[0x83, 60, 0], [0x83, 64, 0], [0x83, 67, 0], [0xb3, 123, 0], [0xb3, 7, 100]]);
    fake.unplug('casio');
    fake.plug(CASIO);
    expect(sent()).toEqual([]); // only once
  });

  it('unknown keyboard unplugged mid-search, then Next: middle C is turned off once it is back', async () => {
    const { fake, sent, yesLit } = await start([PIANO]);
    await yesLit();
    fireEvent.click(screen.getByRole('button', { name: 'No — next channel' }));
    sent();
    fake.unplug('piano');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    sent();
    fake.plug(PIANO);
    expect(sent()).toEqual([[0x81, 60, 0]]);
  });
});

describe('Onboarding: leaving the Casio check forward means "Yes"', () => {
  const PRESET = { enabled: true, outputId: 'casio', channel: 4, muteChannel: true, lowest: 36, highest: 96 };
  const CHORD_OFF_THEN_MUTE = [[0x83, 60, 0], [0x83, 64, 0], [0x83, 67, 0], [0xb3, 123, 0], [0xb3, 7, 100], [0xb3, 7, 0]];
  const playLine = () => document.querySelector('.ob-play-lit') as HTMLElement | null;

  it('C E G lit, then Next: lit keys are on with the preset, the chord is cleaned up first, and "Let\'s play" says so', async () => {
    const { services, sent, lights, yesLit } = await start([CASIO]);
    await yesLit();
    expect(ons(sent())).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(lights()).toMatchObject(PRESET);
    // Same order as "Yes, they lit up": the check's driver turns its chord off and gives the volume
    // back, then the app's own driver mutes the channel.
    expect(sent()).toEqual(CHORD_OFF_THEN_MUTE);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: "Let's play" })).toBeTruthy();
    expect(services.lights).not.toBeNull();
    expect(within(playLine()!).getByText('Lit keys are on — channel 4.')).toBeTruthy();
    services.lights!.render({ now: [60], next: [], colour: [], safe: [], flash: [] });
    expect(sent()).toEqual([[0x93, 60, 100]]);
  });

  it('C E G lit, then "Skip setup": lit keys are on with the preset when the learner gets home', async () => {
    const { services, sent, lights, yesLit } = await start([CASIO]);
    await yesLit();
    sent();
    fireEvent.click(screen.getByRole('button', { name: 'Skip setup' }));
    expect(screen.getByTestId('screen').textContent).toBe('home');
    expect(lights()).toMatchObject(PRESET);
    expect(sent()).toEqual(CHORD_OFF_THEN_MUTE);
    await settle();
    expect(services.lights).not.toBeNull();
  });

  it('the chord went dark after the safety timeout, then Next: still "Yes" (they saw it light)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { lights, yesLit } = await start([CASIO]);
    await yesLit();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(within(litStatus()).getByText(/They went dark to be safe/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(lights()).toMatchObject(PRESET);
  });

  it('Back does not mean "Yes": lit keys stay off and the check is asked again', async () => {
    const { sent, lights, yesLit } = await start([CASIO]);
    await yesLit();
    sent();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(lights().enabled).toBe(false);
    expect(sent()).toEqual(CHORD_OFF_THEN_MUTE.slice(0, -1)); // off, volume back, no mute
    fireEvent.click(screen.getByRole('button', { name: /^Next/ }));
    await appear();
    expect(within(litStatus()).getByText('Did C, E and G light up?')).toBeTruthy();
    expect(lights().enabled).toBe(false);
  });

  it('C E G lit, then "No" (no lit keys) and Next: the set-up is gone, so lit keys stay off', async () => {
    const { lights, yesLit } = await start([CASIO]);
    await yesLit();
    expect(within(litStatus()).getByText('Did C, E and G light up?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 1, name: "Let's play" })).toBeTruthy();
    expect(lights().enabled).toBe(false);
  });

  it('C E G lit, then Back and "Skip setup" from the first step: lit keys stay off', async () => {
    const { lights, yesLit } = await start([CASIO]);
    await yesLit();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip setup' }));
    expect(screen.getByTestId('screen').textContent).toBe('home');
    expect(lights().enabled).toBe(false);
  });

  it('nothing was lit yet (the first light waits a moment), then Next: lit keys stay off', async () => {
    const { sent, lights } = await start([CASIO]);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, it lights up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await appear();
    expect(lights().enabled).toBe(false);
    expect(ons(sent())).toEqual([]);
  });

  it('Next during the channel search, after the Casio hint, while waiting or after "Set up later": lit keys stay off', async () => {
    // Channel search (unknown keyboard).
    let s = await start([PIANO]);
    await s.yesLit();
    expect(within(litStatus()).getByText('Is middle C lit?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(s.lights().enabled).toBe(false);
    cleanup();

    // Casio "No" → the hint.
    s = await start([CASIO]);
    await s.yesLit();
    fireEvent.click(screen.getByRole('button', { name: "No, they didn't" }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(s.lights().enabled).toBe(false);
    cleanup();

    // Casio "No" → hint → search every channel.
    s = await start([CASIO]);
    await s.yesLit();
    fireEvent.click(screen.getByRole('button', { name: "No, they didn't" }));
    fireEvent.click(screen.getByRole('button', { name: 'Search every channel' }));
    expect(within(litStatus()).getByText('Is middle C lit?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip setup' }));
    expect(s.lights().enabled).toBe(false);
    cleanup();

    // No keyboard yet ('waiting').
    s = await start([]);
    await s.yesLit();
    expect(screen.getByText(/Plug your keyboard in/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(s.lights().enabled).toBe(false);
    cleanup();

    // "Set up later" on the Casio check.
    s = await start([CASIO]);
    await s.yesLit();
    fireEvent.click(screen.getByRole('button', { name: 'Set up later' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(s.lights()).toMatchObject({ enabled: false, outputId: 'casio' });
  });

  it('"Let\'s play" after "Yes, it lights up" but lit keys still off: "Set them up" goes back to the Keyboard step', async () => {
    const { lights, yesLit } = await start([PIANO]);
    await yesLit();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(lights().enabled).toBe(false);
    const line = playLine()!;
    expect(line.textContent).toBe("Lit keys aren't on yet. Set them up — or any time in Settings → Lit keys.");
    fireEvent.click(within(line).getByRole('button', { name: 'Set them up' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Your keyboard' })).toBeTruthy();
    await appear();
    expect(within(litStatus()).getByText('Is middle C lit?')).toBeTruthy();
  });

  it('"Let\'s play" after "Set up later": "Set them up" goes back to the Casio check itself, not the "later" note', async () => {
    const { lights, yesLit } = await start([CASIO]);
    await yesLit();
    fireEvent.click(screen.getByRole('button', { name: 'Set up later' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const line = playLine()!;
    expect(line.textContent).toBe("Lit keys aren't on yet. Set them up — or any time in Settings → Lit keys.");
    fireEvent.click(within(line).getByRole('button', { name: 'Set them up' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Your keyboard' })).toBeTruthy();
    await appear();
    expect(within(litStatus()).getByText('Did C, E and G light up?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Set them up now' })).toBeNull();
    // Back from "Let's play" still keeps the "later" choice.
    fireEvent.click(screen.getByRole('button', { name: 'Set up later' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Set them up now' })).toBeTruthy();
    expect(lights().enabled).toBe(false);
  });

  it('"Let\'s play" says nothing about lit keys after "No" or without an answer', async () => {
    await start([CASIO]);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 1, name: "Let's play" })).toBeTruthy();
    expect(playLine()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 1, name: "Let's play" })).toBeTruthy();
    expect(playLine()).toBeNull();
    expect(screen.queryByText(/Lit keys/)).toBeNull();
  });
});
