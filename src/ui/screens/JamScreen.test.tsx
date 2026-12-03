// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Profile, SongProgress } from '../../core/types';
import type { LightDriver } from '../../lights/drivers';
import { useApp } from '../AppContext';
import { createTestServices, renderWithApp, settle } from '../testUtils';
import { JamScreen, type JamScreenProps } from './JamScreen';

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as Record<string, unknown>;
const ui = (props: JamScreenProps = {}) => <><JamScreen {...props} /><ScreenProbe /></>;

function fakeLights() {
  const render = vi.fn();
  const clear = vi.fn();
  const lights: LightDriver = { id: 'fake', label: 'Fake', render, clear, celebrate: () => undefined, dispose: () => undefined };
  return { lights, render, clear };
}

function progress(songId: string, over: Partial<SongProgress> = {}): SongProgress {
  return {
    songId, stage: 'pattern', bestAccuracy: 0.72, bestTempoFactor: 0.8, tempoFactor: 0.8, guideLevel: 1,
    transitionHistory: {}, sessions: 3, lastPracticed: '2026-11-10T10:00:00.000Z', ...over,
  };
}

/** A profile with the given fields, rendered on the Jam screen. */
function renderSeeded(seed: (p: Profile) => Profile, props: JamScreenProps = {}) {
  const services = createTestServices();
  const p = services.profiles.create('Robin', '🎸');
  services.profiles.setLastProfileId(p.id);
  services.profiles.update(p.id, seed);
  const r = renderWithApp(ui(props), { services, withProfile: false });
  return { ...r, profileId: p.id };
}

const keyButton = (label: string) =>
  within(screen.getByRole('group', { name: 'Key' })).getAllByRole('button').find((b) => b.querySelector('.jm-key-name')?.textContent === label)!;
const card = (heading: string) => screen.getByRole('heading', { name: heading }).closest('section') as HTMLElement;

describe('JamScreen', () => {
  it('opens on the sheet pattern over the sheets’ own loop in G', () => {
    renderWithApp(ui());
    expect(screen.getByRole('heading', { level: 1, name: 'Jam' })).toBeTruthy();
    const chords = card('1 · Chords');
    expect(within(chords).getByText('The Pop Axis')).toBeTruthy();
    expect(within(chords).getByText('G – D – Em – C')).toBeTruthy();
    expect(within(chords).getByText('I – V – vi – IV')).toBeTruthy();
    const pattern = card('2 · Pattern');
    expect(within(pattern).getByText('Broken over octaves')).toBeTruthy();
    expect(within(pattern).getByText('From the sheets')).toBeTruthy();
    expect(within(pattern).getByRole('img').getAttribute('aria-label')).toMatch(/^Right hand: /);
    expect(screen.getByText('As written on your sheet')).toBeTruthy();
    expect(keyButton('G').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/New combo\. You'll start in Wait for me at 59 bpm; the coach speeds you up towards 84 bpm\./)).toBeTruthy();
  });

  it('shows the empty copy for recent jams and progress on a fresh profile', () => {
    renderWithApp(ui());
    expect(screen.getByText('No jams yet. Your first one is ready above: a pattern from the sheets on G – D – Em – C.')).toBeTruthy();
    expect(screen.getByText('Play a jam and your patterns and progressions show up here.')).toBeTruthy();
  });

  it('a progression preset in a minor key presses Em', () => {
    renderWithApp(ui({ progressionId: 'minor-sway' }));
    expect(within(card('1 · Chords')).getByText('Minor Sway')).toBeTruthy();
    expect(within(card('1 · Chords')).getByText('Em – D – C – D')).toBeTruthy();
    const em = keyButton('Em');
    expect(em.getAttribute('aria-pressed')).toBe('true');
    expect(em.getAttribute('aria-label')).toMatch(/^E minor/);
    expect(within(card('2 · Pattern')).getByText('Broken over octaves')).toBeTruthy();
  });

  it('choosing a minor progression in the picker moves G to Em and keeps the pattern; nothing is saved', () => {
    const { services, profile } = renderWithApp(ui());
    const before = JSON.stringify(services.profiles.get(profile!.id));
    fireEvent.click(screen.getByRole('button', { name: 'Change the chords' }));
    const dialog = screen.getByRole('dialog', { name: 'Choose the chords' });
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Two-chord vamps', 'Four-chord pop', 'Rock & borrowed chords', 'Folk, soul & classics', 'Minor moods', 'Jazz & blues',
    ]);
    expect(within(dialog).getAllByRole('button', { pressed: true }).some((b) => b.getAttribute('data-progression-id') === 'pop-axis')).toBe(true);
    const sway = dialog.querySelector('[data-progression-id="minor-sway"]') as HTMLElement;
    expect(sway.textContent).toContain('Em – D – C – D');
    expect(sway.textContent).toContain('Heard in: folk-rock and psychedelic rock');
    expect(sway.textContent).toContain('Sounds great with: Kick-drum bass, Rocking 8ths, Pop drive');
    fireEvent.click(sway);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(card('1 · Chords')).getByText('Minor Sway')).toBeTruthy();
    expect(keyButton('Em').getAttribute('aria-pressed')).toBe('true');
    expect(within(card('2 · Pattern')).getByText('Broken over octaves')).toBeTruthy();
    expect(JSON.stringify(services.profiles.get(profile!.id))).toBe(before);
  });

  it('the chords filter shows only progressions with known chords, or the empty copy', () => {
    renderWithApp(ui());
    fireEvent.click(screen.getByRole('button', { name: 'Change the chords' }));
    const dialog = screen.getByRole('dialog', { name: 'Choose the chords' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chords I know' }));
    expect(within(dialog).getByText('None yet — play a few jams and more chords count as known.')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('known chords: ✓ keys, the "you know" chip, and "New chords" in other keys', () => {
    renderSeeded((p) => ({ ...p, chordsKnown: ['G', 'D', 'Em', 'C'] }));
    expect(screen.getByText('You know these chords ✓')).toBeTruthy();
    expect(keyButton('G').getAttribute('aria-label')).toBe('G major, you know every chord');
    expect(keyButton('D').getAttribute('aria-label')).toBe('D major');
    fireEvent.click(keyButton('D'));
    expect(screen.getByText('New chords: A, Bm')).toBeTruthy();
    expect(screen.queryByText('As written on your sheet')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Change the chords' }));
    const dialog = screen.getByRole('dialog', { name: 'Choose the chords' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chords I know' }));
    const ids = [...dialog.querySelectorAll('[data-progression-id]')].map((b) => b.getAttribute('data-progression-id'));
    expect(ids).toContain('pop-axis');
    expect(ids).toContain('sad-axis');
    expect(ids).not.toContain('blues');
  });

  it('the pattern picker groups patterns, keeps chords and key, and the sheet chip follows the voicing', () => {
    renderWithApp(ui());
    fireEvent.click(screen.getByRole('button', { name: 'Change the pattern' }));
    const dialog = screen.getByRole('dialog', { name: 'Choose a pattern' });
    const groups = within(dialog).getAllByRole('heading', { level: 3 });
    expect(groups[0].textContent).toContain('Pop piano patterns');
    expect(within(groups[0]).getByText('From the sheets')).toBeTruthy();
    expect(groups).toHaveLength(6);
    expect(within(dialog).getAllByRole('button', { name: /Hear/ }).length).toBe(22);
    expect((dialog.querySelector('[data-style-id="waltz"]') as HTMLElement).textContent).toContain('3/4');
    fireEvent.click(dialog.querySelector('[data-style-id="cascade"]') as HTMLElement);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(card('2 · Pattern')).getByText('Falling cascade')).toBeTruthy();
    expect(within(card('1 · Chords')).getByText('The Pop Axis')).toBeTruthy();
    expect(screen.getByText('As written on your sheet')).toBeTruthy();
    fireEvent.click(keyButton('D'));
    expect(screen.queryByText('As written on your sheet')).toBeNull();
    expect(within(card('2 · Pattern')).getByText('Falling cascade')).toBeTruthy();
  });

  it('the key picker is a group of 12 and arrow keys move focus', () => {
    renderWithApp(ui());
    const buttons = within(screen.getByRole('group', { name: 'Key' })).getAllByRole('button');
    expect(buttons.map((b) => b.querySelector('.jm-key-name')?.textContent)).toEqual(
      ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']);
    buttons[7].focus();
    fireEvent.keyDown(buttons[7], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[8]);
    fireEvent.keyDown(buttons[8], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(buttons[2]);
    fireEvent.keyDown(buttons[2], { key: 'End' });
    expect(document.activeElement).toBe(buttons[11]);
  });

  it('Play it unlocks audio and opens Practice on the jam id', () => {
    const { services } = renderWithApp(ui());
    const resume = vi.spyOn(services.audio, 'resume').mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Play it' }));
    expect(resume).toHaveBeenCalled();
    expect(current()).toEqual({ name: 'practice', songId: 'jam-pop-axis--G--broken-octave' });
  });

  it('Hear it plays once and never lights a key (only clear)', async () => {
    const services = createTestServices();
    const a = fakeLights();
    services.lights = a.lights;
    const playNotes = vi.spyOn(services.audio, 'playNotes').mockImplementation(() => new Promise<void>(() => undefined));
    vi.spyOn(services.audio, 'resume').mockResolvedValue(undefined);
    const { unmount } = renderWithApp(ui(), { services });
    await settle();
    expect(a.clear).toHaveBeenCalled();

    const b = fakeLights();
    services.lights = b.lights;
    fireEvent.click(screen.getByRole('button', { name: 'Hear it' }));
    expect(playNotes).toHaveBeenCalledTimes(1);
    const [notes, bpm] = playNotes.mock.calls[0];
    expect(bpm).toBe(84);
    expect(Math.max(...notes.map((n) => n.startBeat))).toBeLessThan(16);
    expect(Math.max(...notes.map((n) => n.startBeat))).toBeGreaterThanOrEqual(12);

    fireEvent.click(screen.getByRole('button', { name: 'Change the pattern' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Rocking 8ths' })).getByRole('button', { name: /Hear/ }));
    expect(playNotes).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document, { key: 'Escape' });

    unmount();
    expect(a.render).not.toHaveBeenCalled();
    expect(b.render).not.toHaveBeenCalled();
    expect(b.clear).toHaveBeenCalled();
  });

  it('one preview at a time: a new Hear stops the old one; a new key stops Hear it and shows its label again', async () => {
    const services = createTestServices();
    const playNotes = vi.spyOn(services.audio, 'playNotes').mockImplementation(() => new Promise<void>(() => undefined));
    const stop = vi.spyOn(services.audio, 'stopPhrases');
    vi.spyOn(services.audio, 'resume').mockResolvedValue(undefined);
    renderWithApp(ui(), { services });
    await settle();

    fireEvent.click(screen.getByRole('button', { name: 'Hear it' }));
    expect(screen.getByRole('button', { name: /Playing/ })).toBeTruthy();
    stop.mockClear();
    fireEvent.click(keyButton('D'));
    expect(stop).toHaveBeenCalled();
    const hear = screen.getByRole('button', { name: 'Hear it' });
    expect(hear.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(hear);
    expect(playNotes).toHaveBeenCalledTimes(2);

    // Pattern rows: starting a second row's Hear stops the phrase already playing first.
    fireEvent.click(screen.getByRole('button', { name: 'Change the pattern' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Rocking 8ths' })).getByRole('button', { name: /Hear/ }));
    stop.mockClear();
    fireEvent.click(within(screen.getByRole('group', { name: 'Falling cascade' })).getByRole('button', { name: /Hear/ }));
    expect(stop).toHaveBeenCalled();
    expect(stop.mock.invocationCallOrder[0]).toBeLessThan(playNotes.mock.invocationCallOrder[3]);
  });

  it('lists a seeded jam under Recent jams, opens with it, and Play / Edit work', () => {
    const sway = 'jam-minor-sway--E--rocking';
    const older = 'jam-pop-axis--D--cascade';
    renderSeeded((p) => ({
      ...p,
      songProgress: {
        ...p.songProgress,
        [sway]: progress(sway, { lastPracticed: '2026-11-12T10:00:00.000Z' }),
        [older]: progress(older, { stage: 'chords', bestAccuracy: 0.5, sessions: 1, lastPracticed: '2026-11-01T10:00:00.000Z' }),
      },
      patternMastery: { ...p.patternMastery, rocking: 0.42 },
    }));
    // The newest jam is the starting combo.
    expect(within(card('1 · Chords')).getByText('Minor Sway')).toBeTruthy();
    expect(keyButton('Em').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/Best 72% · 3 sessions ·/)).toBeTruthy();
    expect(screen.getByText(/next time 85 of 106 bpm/)).toBeTruthy();

    const recent = card('Recent jams');
    const rows = recent.querySelectorAll('.jm-recent-row');
    expect([...rows].map((r) => r.getAttribute('data-song-id'))).toEqual([sway, older]);
    expect(rows[0].querySelector('.jm-recent-title')?.textContent).toBe('Minor Sway in Em · Rocking 8ths');
    expect(within(rows[0] as HTMLElement).getByText('Best 72%')).toBeTruthy();

    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: /^Edit/ }));
    expect(within(card('1 · Chords')).getByText('The Pop Axis')).toBeTruthy();
    expect(keyButton('D').getAttribute('aria-pressed')).toBe('true');
    expect(within(card('2 · Pattern')).getByText('Falling cascade')).toBeTruthy();

    fireEvent.click(within(rows[0] as HTMLElement).getByRole('button', { name: /^Play/ }));
    expect(current()).toEqual({ name: 'practice', songId: sway });
  });

  it('the progress board shows patterns and progressions and loads them into the pickers', () => {
    const a = 'jam-minor-sway--E--rocking';
    const b = 'jam-minor-sway--A--cascade';
    renderSeeded((p) => ({
      ...p,
      songProgress: {
        ...p.songProgress,
        [a]: progress(a, { lastPracticed: '2026-11-12T10:00:00.000Z', stage: 'noLights' }),
        [b]: progress(b, { lastPracticed: '2026-11-11T10:00:00.000Z' }),
      },
      patternMastery: { ...p.patternMastery, rocking: 0.42, cascade: 0.1, 'kick-bass': 0.3 },
    }));
    const board = card('Your progress');
    expect(within(board).getByText('42% mastered')).toBeTruthy();
    expect(within(board).getAllByText('on 1 progression')).toHaveLength(2);
    // Mastery from a course lesson, with no jam on that pattern yet: no "on 0 progressions".
    expect(within(board).getByText('not in a jam yet')).toBeTruthy();
    expect(within(board).queryByText(/on 0 progressions/)).toBeNull();
    fireEvent.click(within(board).getByRole('button', { name: /^Falling cascade/ }));
    expect(within(card('2 · Pattern')).getByText('Falling cascade')).toBeTruthy();

    fireEvent.click(within(board).getByRole('button', { name: 'Progressions' }));
    expect(within(board).getByText('2 patterns · Em, Am')).toBeTruthy();
    expect(within(board).getByText('From memory')).toBeTruthy();
  });

  it('Edit focuses the heading so keyboard users land back at the pickers', () => {
    const id = 'jam-pop-axis--G--rocking';
    renderSeeded((p) => ({ ...p, songProgress: { ...p.songProgress, [id]: progress(id) } }));
    act(() => { fireEvent.click(screen.getByRole('button', { name: /^Edit/ })); });
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Jam' }));
  });

  it('← Home goes home', () => {
    renderWithApp(ui());
    fireEvent.click(screen.getByRole('button', { name: '← Home' }));
    expect(current()).toEqual({ name: 'home' });
  });
});
