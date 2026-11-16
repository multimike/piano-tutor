// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LEARNING_PATH } from '../../core/curriculum';
import type { Profile, SessionSummary, SongProgress } from '../../core/types';
import { localDate } from '../../practice/coach';
import { useApp } from '../AppContext';
import { createTestServices, renderWithApp } from '../testUtils';
import { HomeScreen } from './HomeScreen';
import { activeSongIds, chordPreview, continueTarget, songRoles, weekDays } from './home/homeModel';

// Courses come from a small fixture so the tip card does not depend on the real (growing) content.
vi.mock('../../courses/registry', async () => (await import('./courses/testCourses')).testRegistry());

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as { name: string; songId?: string };

const ui = <><HomeScreen /><ScreenProbe /></>;

function summary(songId: string, startedAt: string): SessionSummary {
  return {
    id: `s-${songId}-${startedAt}`, songId, styleId: 'pulse', mode: 'wait', handsMode: 'both', tempoFactor: 0.7,
    guideLevel: 0, startedAt,
    stats: { stepsTotal: 10, stepsHit: 8, wrongNotes: 1, timingErrorsMs: [], transitions: [], accuracy: 0.8, velocityStdDev: 5, durationMs: 60000 },
  };
}
function progress(songId: string, bestAccuracy: number, lastPracticed?: string): SongProgress {
  return {
    songId, stage: 'pattern', bestAccuracy, bestTempoFactor: 0.7, tempoFactor: 0.7, guideLevel: 1,
    transitionHistory: {}, sessions: 2, lastPracticed,
  };
}

describe('HomeScreen', () => {
  it('greets a first-time profile and starts the first chord loop', () => {
    renderWithApp(ui);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Sam');
    expect(screen.getByRole('heading', { name: 'Play your first chord loop — takes a minute' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Add from Library' })).toHaveLength(3);
    expect(screen.getByText(/A fresh week/)).toBeTruthy();
    expect(screen.getByText(`0 of ${LEARNING_PATH.length} steps`)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Start playing/ }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[0].id}` });
  });

  it('continues the most recent active song, shows roles and removes a song after confirming', () => {
    const services = createTestServices();
    const p = services.profiles.create('Robin', '🎸');
    services.profiles.setLastProfileId(p.id);
    const now = new Date();
    const earlier = new Date(now.getTime() - 86_400_000).toISOString();
    services.profiles.update(p.id, (q: Profile) => ({
      ...q,
      activeSongIds: ['prog-pop-axis', 'prog-sad-axis', 'someone-you-loved-chords'],
      sessions: [summary('prog-pop-axis', earlier), summary('prog-sad-axis', now.toISOString())],
      songProgress: {
        'prog-pop-axis': progress('prog-pop-axis', 0.9, earlier),
        'prog-sad-axis': progress('prog-sad-axis', 0.6, now.toISOString()),
        'someone-you-loved-chords': progress('someone-you-loved-chords', 0.3),
      },
      pathCompleted: ['pop-whole-c'],
      chordsKnown: ['C', 'G', 'Am', 'F'],
      practiceLog: [{ date: localDate(now), minutes: 10, sessions: 1 }],
    }));
    renderWithApp(ui, { services, withProfile: false });

    // Hero resumes the most recently practised active song.
    const hero = screen.getByRole('heading', { name: 'The Sad Axis loop', level: 2 }).closest('section') as HTMLElement;
    fireEvent.click(within(hero).getByRole('button', { name: /Continue/ }));
    expect(current()).toEqual({ name: 'practice', songId: 'prog-sad-axis' });

    // Roles: lowest = Stretch, highest = Comfort, middle = Fun.
    const card = (id: string) => document.querySelector(`[data-song="${id}"]`) as HTMLElement;
    expect(within(card('someone-you-loved-chords')).getByText('Stretch')).toBeTruthy();
    expect(within(card('prog-pop-axis')).getByText('Comfort')).toBeTruthy();
    expect(within(card('prog-sad-axis')).getByText('Fun')).toBeTruthy();
    expect(within(card('prog-pop-axis')).getAllByRole('listitem').map(li => li.textContent)).toEqual(['C', 'G', 'Am', 'F']);
    expect(within(card('someone-you-loved-chords')).getByText(/This loop also appears in/)).toBeTruthy();

    // Card actions navigate.
    fireEvent.click(within(card('prog-pop-axis')).getByRole('button', { name: 'Memory game' }));
    expect(current()).toEqual({ name: 'memory', songId: 'prog-pop-axis' });
    fireEvent.click(within(card('prog-pop-axis')).getByRole('button', { name: 'Colour lab' }));
    expect(current()).toEqual({ name: 'colour', songId: 'prog-pop-axis' });

    // Week + progressions.
    expect(screen.getByText(/You played today/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /You can now play \d+ progression/ })).toBeTruthy();

    // Remove with confirm (Keep it first, then Remove).
    fireEvent.click(screen.getByRole('button', { name: 'Remove The Pop Axis loop from your active songs' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(services.profiles.get(p.id)?.activeSongIds).toContain('prog-pop-axis');

    fireEvent.click(screen.getByRole('button', { name: 'Remove The Pop Axis loop from your active songs' }));
    act(() => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' })); });
    expect(services.profiles.get(p.id)?.activeSongIds).toEqual(['prog-sad-axis', 'someone-you-loved-chords']);
    expect(screen.getAllByRole('button', { name: 'Add from Library' })).toHaveLength(1);
  });

  it('falls back to the next path step and lists the repertoire', () => {
    const services = createTestServices();
    const p = services.profiles.create('Ada');
    services.profiles.setLastProfileId(p.id);
    services.profiles.completePathStep(p.id, LEARNING_PATH[0].id);
    services.profiles.update(p.id, q => ({ ...q, repertoire: [{ songId: 'prog-folk', completedAt: new Date().toISOString() }] }));
    renderWithApp(ui, { services, withProfile: false });

    expect(screen.getByText('Next on your path')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[1].id}` });

    fireEvent.click(screen.getByRole('button', { name: /Play .* again/ }));
    expect(current()).toEqual({ name: 'practice', songId: 'prog-folk' });

    fireEvent.click(screen.getByRole('button', { name: 'Play the memory game' }));
    expect(current()).toEqual({ name: 'memory', songId: `path-${LEARNING_PATH[1].id}` });

    fireEvent.click(screen.getByRole('button', { name: 'See the whole path' }));
    expect(current()).toEqual({ name: 'path' });
  });
});

describe('HomeScreen: today\'s tip and First Steps', () => {
  const tipCard = () => screen.getByRole('region', { name: "Today's tip" });

  it('renders the tip card right after the Jam card on the board; a newcomer is pointed to First Steps', () => {
    renderWithApp(ui);
    const tip = tipCard();
    expect(tip.classList.contains('hm-tip')).toBe(true);
    expect(tip.parentElement?.classList.contains('hm-board')).toBe(true);
    expect(tip.parentElement?.firstElementChild?.classList.contains('hm-jam')).toBe(true);
    expect(tip.previousElementSibling).toBe(tip.parentElement?.firstElementChild);
    expect(within(tip).getByText('Course')).toBeTruthy();
    expect(within(tip).getByText('New here? Start with First Steps')).toBeTruthy();
    fireEvent.click(within(tip).getByRole('button', { name: 'Open First Steps' }));
    expect(current()).toEqual({ name: 'course', courseId: 'first-steps' });
  });

  it('shows a recap tip when a card is due and starts the recap', () => {
    const services = createTestServices();
    const p = services.profiles.create('Robin');
    services.profiles.setLastProfileId(p.id);
    const today = localDate(new Date());
    services.profiles.update(p.id, q => ({
      ...q,
      lessons: { 'fs-setup': { done: today, score: 1, attempts: 1 } },
      recap: { 'fs-setup:c1': { box: 1, due: today, lapses: 0, reviews: 0 } },
    }));
    renderWithApp(ui, { services, withProfile: false });
    const tip = tipCard();
    expect(within(tip).getByText('Recap')).toBeTruthy();
    expect(within(tip).getByText('Quick recap')).toBeTruthy();
    expect(within(tip).getByText(/^1 card ready/)).toBeTruthy();
    fireEvent.click(within(tip).getByRole('button', { name: 'Start recap' }));
    expect(current()).toEqual({ name: 'recap' });
  });

  it('the first-time hero also offers the First Steps course', () => {
    renderWithApp(ui);
    const hero = screen.getByRole('heading', { name: 'Play your first chord loop — takes a minute' }).closest('section') as HTMLElement;
    fireEvent.click(within(hero).getByRole('button', { name: 'Or start the First Steps course' }));
    expect(current()).toEqual({ name: 'course', courseId: 'first-steps' });
  });

  it('never shows course songs as active songs', () => {
    const services = createTestServices();
    const base = services.profiles.create('T');
    const p: Profile = { ...base, activeSongIds: ['course-fs-setup--q1', 'prog-pop-axis', 'path-x'] };
    expect(activeSongIds(p)).toEqual(['prog-pop-axis']);
  });
});

describe('home model', () => {
  it('Continue and roles ignore path exercises left in activeSongIds by older versions', () => {
    const services = createTestServices();
    const base = services.profiles.create('T');
    const step = LEARNING_PATH[0];
    const pathId = `path-${step.id}`;
    const p: Profile = {
      ...base,
      activeSongIds: [pathId, 'prog-pop-axis'],
      sessions: [summary('prog-pop-axis', '2026-11-10T10:00:00.000Z'), summary(pathId, '2026-11-12T10:00:00.000Z')],
      songProgress: { [pathId]: progress(pathId, 0.2), 'prog-pop-axis': progress('prog-pop-axis', 0.9) },
    };
    expect(songRoles(p)).toEqual({});
    expect(continueTarget(p)).toMatchObject({ kind: 'song', songId: 'prog-pop-axis' });
  });

  it('previews one pass of a repeating loop', () => {
    expect(chordPreview(['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F'])).toEqual({ chords: ['C', 'G', 'Am', 'F'], more: false });
    expect(chordPreview(Array.from({ length: 12 }, (_, i) => `X${i}`)).more).toBe(true);
    expect(chordPreview(['C', 'F', 'C', 'F']).chords).toEqual(['C', 'F', 'C', 'F']);
  });

  it('computes roles and week days', () => {
    const services = createTestServices();
    const p = services.profiles.create('T');
    expect(songRoles(p)).toEqual({});
    expect(continueTarget(p).kind).toBe('first');
    const days = weekDays(p, new Date(2026, 10, 14)); // a Saturday
    expect(days.map(d => d.short)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(days[5].isToday).toBe(true);
    expect(days[6].isFuture).toBe(true);
  });
});

describe('HomeScreen: Jam', () => {
  const jamCard = () => document.querySelector('.hm-board > .hm-jam') as HTMLElement;
  const JAM_ID = 'jam-pop-axis--G--broken-octave';

  it('first run: the Jam card (first on the board) invites you to start jamming', () => {
    renderWithApp(ui);
    const card = jamCard();
    expect(card).toBeTruthy();
    expect(card.parentElement?.firstElementChild).toBe(card);
    expect(within(card).getByRole('heading', { level: 2, name: 'Jam with your patterns' })).toBeTruthy();
    expect(within(card).getByText(/Put a pattern from the sheets on a chord progression, in any key\./)).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Jam again' })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Start jamming' }));
    expect(current()).toEqual({ name: 'jam' });
  });

  it('with a jam played: "Jam again" opens it in Practice and "New jam" opens Jam', () => {
    const services = createTestServices();
    const p = services.profiles.create('Robin');
    services.profiles.setLastProfileId(p.id);
    const resume = vi.spyOn(services.audio, 'resume');
    const now = Date.now();
    const older = 'jam-minor-sway--E--rocking';
    services.profiles.update(p.id, q => ({
      ...q,
      songProgress: {
        [older]: progress(older, 0.5, new Date(now - 2 * 86_400_000).toISOString()),
        [JAM_ID]: { ...progress(JAM_ID, 0.874, new Date(now - 3_600_000).toISOString()), stage: 'chords' },
      },
    }));
    renderWithApp(ui, { services, withProfile: false });
    const card = jamCard();
    expect(within(card).getByRole('heading', { level: 2, name: 'Jam' })).toBeTruthy();
    expect(card.textContent).toContain('Last: The Pop Axis in G · Broken over octaves');
    expect(within(card).getByText('best 87%')).toBeTruthy();
    expect(card.querySelector('[data-stage="chords"]')).toBeTruthy();
    expect(within(card).queryByText('Start jamming')).toBeNull();

    fireEvent.click(within(card).getByRole('button', { name: 'Jam again' }));
    expect(current()).toEqual({ name: 'practice', songId: JAM_ID });
    expect(resume).toHaveBeenCalled(); // audio unlocked inside the click
    fireEvent.click(within(jamCard()).getByRole('button', { name: 'New jam' }));
    expect(current()).toEqual({ name: 'jam' });
  });

  it('a stored jam that no longer resolves falls back to the first-run card', () => {
    const services = createTestServices();
    const p = services.profiles.create('Robin');
    services.profiles.setLastProfileId(p.id);
    const gone = 'jam-no-such-progression--G--pulse';
    services.profiles.update(p.id, q => ({
      ...q, songProgress: { [gone]: progress(gone, 0.9, new Date().toISOString()) },
    }));
    renderWithApp(ui, { services, withProfile: false });
    expect(within(jamCard()).getByRole('button', { name: 'Start jamming' })).toBeTruthy();
  });

  it('each progression you can play is a button that opens Jam with it', () => {
    const services = createTestServices();
    const p = services.profiles.create('Robin');
    services.profiles.setLastProfileId(p.id);
    services.profiles.update(p.id, q => ({ ...q, chordsKnown: ['C', 'G', 'Am', 'F'] }));
    renderWithApp(ui, { services, withProfile: false });
    // Heading and copy unchanged.
    const card = screen.getByRole('heading', { name: /You can now play \d+ progressions/ }).closest('section') as HTMLElement;
    const list = within(card).getByRole('list', { name: 'Progressions you can play' });
    const items = within(list).getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(1);
    for (const li of items) {
      expect(li.classList.contains('chip')).toBe(true);
      expect(li.classList.contains('chip-accent')).toBe(true);
      expect(within(li).getByRole('button').className).toBe('hm-chip-btn');
    }
    const pop = within(list).getByRole('button', { name: 'Jam with The Pop Axis' });
    expect(pop.textContent).toContain('I–V–vi–IV');
    fireEvent.click(pop);
    expect(current()).toEqual({ name: 'jam', progressionId: 'pop-axis' });
    // "Browse the Library" is unchanged.
    fireEvent.click(within(card).getByRole('button', { name: 'Browse the Library' }));
    expect(current()).toEqual({ name: 'library' });
  });

  it('never renders lights from Home: only clear()', () => {
    const services = createTestServices();
    const render = vi.fn();
    const clear = vi.fn();
    services.lights = { id: 'spy', label: 'Spy', render, clear, celebrate: vi.fn(), dispose: vi.fn() };
    const p = services.profiles.create('Robin');
    services.profiles.setLastProfileId(p.id);
    services.profiles.update(p.id, q => ({
      ...q,
      chordsKnown: ['C', 'G', 'Am', 'F'],
      songProgress: { [JAM_ID]: progress(JAM_ID, 0.9, new Date().toISOString()) },
    }));
    renderWithApp(ui, { services, withProfile: false });
    fireEvent.click(within(jamCard()).getByRole('button', { name: 'New jam' }));
    expect(clear).toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });
});
