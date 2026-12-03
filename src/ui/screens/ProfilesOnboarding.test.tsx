// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidiManager } from '../../midi/midiIO';
import { useApp } from '../AppContext';
import { createTestServices, pressKey, renderWithApp, settle } from '../testUtils';
import { OnboardingScreen } from './OnboardingScreen';
import { ProfilesScreen } from './ProfilesScreen';
import { PlayStep } from './onboarding/steps';
import { exportFileName, readFileText } from './profiles/profileFiles';

// Courses come from a small fixture (it has a First Steps course) so this test does not depend on real content.
vi.mock('../../courses/registry', async () => (await import('./courses/testCourses')).testRegistry());

/** Mirrors App.tsx routing for the two screens under test and exposes the current screen. */
function Harness(): JSX.Element {
  const { screen: s, profile } = useApp();
  return (
    <>
      <output data-testid="screen">{JSON.stringify(s)}</output>
      {(!profile || s.name === 'profiles') && <ProfilesScreen />}
      {profile && s.name === 'onboarding' && <OnboardingScreen />}
    </>
  );
}

const currentScreen = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as { name: string; songId?: string };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ProfilesScreen + OnboardingScreen', () => {
  it('creates a profile, walks through onboarding and lands on the first practice loop', async () => {
    const { services } = renderWithApp(<Harness />, { withProfile: false });
    await settle();

    expect(screen.getByRole('heading', { level: 1, name: 'Welcome to Piano Tutor' })).toBeTruthy();
    expect(screen.getByText(/Profiles are saved on this computer/)).toBeTruthy();

    // Blank name → friendly inline error, no profile.
    fireEvent.click(screen.getByRole('button', { name: 'Create & start' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Type a name/);
    expect(services.profiles.list()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Robin' } });
    fireEvent.click(screen.getByLabelText('Avatar 🦊'));
    fireEvent.click(screen.getByLabelText('Green'));
    fireEvent.click(screen.getByRole('button', { name: 'Create & start' }));

    const [created] = services.profiles.list();
    expect(created).toMatchObject({ name: 'Robin', avatar: '🦊', color: '#2bb673' });
    expect(currentScreen().name).toBe('onboarding');

    // Step 1: connect — no Web MIDI in jsdom, so the Chrome/Edge note shows; a key press is detected.
    expect(screen.getByRole('heading', { level: 1, name: 'Connect your piano' })).toBeTruthy();
    expect(screen.getByText(/USB pianos need Chrome or Edge/)).toBeTruthy();
    expect(screen.getByText('Press any key on your piano')).toBeTruthy();
    pressKey(services, 60);
    pressKey(services, 60, false);
    expect(screen.getByText(/Got it — C4/)).toBeTruthy();
    expect(screen.getByText(/from your computer keyboard/)).toBeTruthy();
    // Computer-keyboard map opened by itself after a computer-keyboard note.
    expect(screen.getByRole('img', { name: /Computer keyboard map/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    // Step 2: keyboard size + lit keys.
    expect(screen.getByRole('heading', { level: 1, name: 'Your keyboard' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '88 keys' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '61 keys' }));
    expect(services.profiles.get(created.id)?.settings).toMatchObject({ keyboardLowest: 36, keyboardHighest: 96 });
    expect(services.profiles.get(created.id)?.settings.lights).toMatchObject({ lowest: 36, highest: 96 });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, it lights up' }));
    // The answer doesn't pull the learner out of onboarding…
    expect(screen.queryByRole('button', { name: /Settings/ })).toBeNull();
    // No MIDI here: the lit-keys set-up waits for the keyboard (and can be left for later).
    expect(screen.getByText(/we'll set up the lights as soon as it shows up/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set up later' })).toBeTruthy();
    expect(currentScreen().name).toBe('onboarding');
    expect(services.profiles.get(created.id)?.settings.lights.enabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    // …and it is still there after going back a step.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Yes, it lights up' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    // Step 3: play.
    expect(screen.getByRole('heading', { level: 1, name: "Let's play" })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Have you played the piano before?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Never' }));
    const resume = vi.spyOn(services.audio, 'resume');
    fireEvent.click(screen.getByRole('button', { name: /Start First Steps/ }));
    expect(resume).toHaveBeenCalled();
    expect(currentScreen()).toEqual({ name: 'lesson', courseId: 'first-steps', lessonId: 'fs-setup' });
  });

  it('a lit-keys "yes" picks the piano as the lights output (lights stay off until the check says they work)', async () => {
    const services = createTestServices();
    const output = { id: 'out-1', name: 'Test Piano', manufacturer: 'Acme', type: 'output', state: 'connected', send: () => undefined };
    const access = { sysexEnabled: false, inputs: new Map(), outputs: new Map([[output.id, output]]), onstatechange: null };
    services.midi = new MidiManager({ requestMIDIAccess: () => Promise.resolve(access as unknown as MIDIAccess) });
    renderWithApp(<Harness />, { withProfile: false, services });
    await settle();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create & start' }));
    const [created] = services.profiles.list();
    fireEvent.click(screen.getByRole('button', { name: /^Next/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, it lights up' }));
    expect(services.profiles.get(created.id)?.settings.lights).toMatchObject({ enabled: false, outputId: 'out-1' });
    expect(await screen.findByText('Is middle C lit?')).toBeTruthy(); // an unknown keyboard: the channel search starts
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(services.profiles.get(created.id)?.settings.lights.outputId).toBeUndefined();
  });

  it('does not call the browser unsupported while the MIDI permission prompt is open', async () => {
    const services = createTestServices();
    services.midi = new MidiManager({ requestMIDIAccess: () => new Promise<MIDIAccess>(() => undefined) });
    const nav = navigator as Navigator & { requestMIDIAccess?: unknown };
    const had = Object.prototype.hasOwnProperty.call(nav, 'requestMIDIAccess');
    Object.defineProperty(nav, 'requestMIDIAccess', { value: () => new Promise(() => undefined), configurable: true });
    try {
      renderWithApp(<Harness />, { withProfile: false, services });
      await settle();
      fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lee' } });
      fireEvent.click(screen.getByRole('button', { name: 'Create & start' }));
      expect(screen.queryByText(/USB pianos need Chrome or Edge/)).toBeNull();
      expect(screen.getByText(/choose Allow/)).toBeTruthy();
    } finally {
      if (!had) delete (nav as { requestMIDIAccess?: unknown }).requestMIDIAccess;
    }
  });

  it('skip setup goes home', async () => {
    renderWithApp(<Harness />, { withProfile: false });
    await settle();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kai' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create & start' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip setup' }));
    expect(currentScreen().name).toBe('home');
  });

  it('lists profiles; renames, exports, imports and deletes', async () => {
    const services = createTestServices();
    const sam = services.profiles.create('Sam', '🎹');
    const lee = services.profiles.create('Lee Ann', '🌻');
    const removeRecs = vi.spyOn(services.recordings, 'removeAllForProfile');
    renderWithApp(<Harness />, { services, withProfile: false });
    await settle();

    expect(screen.getByRole('heading', { level: 1, name: "Who's playing?" })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play as Sam' })).toBeTruthy();
    expect(screen.getAllByText('A fresh week — ready when you are')).toHaveLength(2);

    // Rename via the menu.
    fireEvent.click(screen.getByRole('button', { name: 'More for Sam' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    fireEvent.change(screen.getByLabelText('New name'), { target: { value: 'Samira' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(services.profiles.get(sam.id)?.name).toBe('Samira');
    expect(screen.getByRole('button', { name: 'Play as Samira' })).toBeTruthy();

    // Export: a Blob download named after the profile.
    const created: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: (b: Blob) => { created.push(b); return 'blob:test'; } });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloads.push(this.download); });
    fireEvent.click(screen.getByRole('button', { name: 'More for Lee Ann' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export backup' }));
    await waitFor(() => expect(downloads).toEqual(['piano-tutor-lee-ann.json'])); // export reads recordings first
    expect(created).toHaveLength(1);
    const exported = await readFileText(created[0]);
    expect(JSON.parse(exported).profile.name).toBe('Lee Ann');

    // Import the exported file back (id clash → "(imported)").
    const file = new File([exported], 'piano-tutor-lee-ann.json', { type: 'application/json' });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Import profile file'), { target: { files: [file] } });
    });
    await waitFor(() => expect(services.profiles.list()).toHaveLength(3));
    expect(screen.getByRole('button', { name: 'Play as Lee Ann (imported)' })).toBeTruthy();

    // Delete with a confirmation dialog.
    fireEvent.click(screen.getByRole('button', { name: 'More for Lee Ann' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete…' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Lee Ann?' });
    expect(within(dialog).getByText(/progress, practice history and recordings/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Lee Ann' }));
    expect(services.profiles.get(lee.id)).toBeUndefined();
    expect(removeRecs).toHaveBeenCalledWith(lee.id);
    expect(screen.queryByRole('dialog')).toBeNull();

    // Picking a profile selects it (→ home).
    fireEvent.click(screen.getByRole('button', { name: 'Play as Samira' }));
    expect(currentScreen().name).toBe('home');
  });

  it('opens the new-player form from the list', async () => {
    const services = createTestServices();
    services.profiles.create('Sam', '🎹');
    renderWithApp(<Harness />, { services, withProfile: false });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'New player' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Jo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create & start' }));
    expect(services.profiles.list().map(p => p.name)).toEqual(['Sam', 'Jo']);
    expect(currentScreen().name).toBe('onboarding');
  });

  it('makes friendly export file names', () => {
    expect(exportFileName('Sam')).toBe('piano-tutor-sam.json');
    expect(exportFileName('Zoë & Max!')).toBe('piano-tutor-zoe-max.json');
    expect(exportFileName('🎹')).toBe('piano-tutor-profile.json');
  });

  it('the last onboarding step asks about experience: courses and Jam for anyone who has played before', () => {
    function Probe(): JSX.Element {
      const { screen: s } = useApp();
      return <output data-testid="screen">{JSON.stringify(s)}</output>;
    }
    renderWithApp(<><PlayStep headingId="ob-h" /><Probe /></>);
    // Nothing to press until the question is answered.
    expect(screen.queryByRole('button', { name: /Start First Steps|See the courses/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Never' }));
    expect(screen.getByRole('button', { name: /Start First Steps/ }).className).toContain('btn-primary');
    fireEvent.click(screen.getByRole('button', { name: 'A little' }));
    expect(screen.queryByRole('button', { name: /Start First Steps/ })).toBeNull();
    expect(screen.getByRole('button', { name: /See the courses/ }).className).toContain('btn-primary');
    fireEvent.click(screen.getByRole('button', { name: 'Open Jam' }));
    expect(currentScreen()).toEqual({ name: 'jam' });
  });
});
