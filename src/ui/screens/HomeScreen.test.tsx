// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LEARNING_PATH } from '../../core/curriculum';
import type { Profile, SessionSummary, SongProgress } from '../../core/types';
import { localDate } from '../../practice/coach';
import { useApp } from '../AppContext';
import { createTestServices, renderWithApp } from '../testUtils';
import { TEST_COURSES } from './courses/testCourses';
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

const todayCard = () => screen.getByRole('region', { name: /^Today’s session/ });
const more = () => screen.getByRole('region', { name: 'More to play' });
/** The checklist as [item id, state] pairs. */
const checklist = (): [string, string][] => within(within(todayCard()).getByRole('list', { name: "Today's plan" })).getAllByRole('listitem')
  .map(li => [li.getAttribute('data-item') ?? '', li.classList.contains('is-done') ? 'done' : li.classList.contains('is-next') ? 'next' : 'todo']);

describe('HomeScreen', () => {
  it('greets a first-time profile and starts the first chord loop', () => {
    renderWithApp(ui);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Sam');
    // The first day's plan reads like the old welcome.
    const card = todayCard();
    expect(within(card).getByText('Welcome')).toBeTruthy();
    expect(within(card).getByText('Play your first chord loop — takes a minute')).toBeTruthy();
    expect(within(card).getByText('Your first chord loop')).toBeTruthy();
    expect(within(card).getByText(/Four chords on the white keys\. The lights show you where/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Add from Library' })).toHaveLength(3);
    expect(screen.getByText(/A fresh week/)).toBeTruthy();
    expect(screen.getByText(`0 of ${LEARNING_PATH.length} steps`)).toBeTruthy();

    fireEvent.click(within(card).getByRole('button', { name: 'Start' }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[0].id}` });
  });

  it('starts today\'s session, shows roles and removes a song after confirming', () => {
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

    // Today's session: warm up on the song played last, the next path step, the stretch song, the comfort song.
    expect(checklist()).toEqual([['warmup', 'next'], ['new', 'todo'], ['song', 'todo'], ['high', 'todo']]);
    expect(within(todayCard()).getByText('Memory game: The Sad Axis loop')).toBeTruthy();
    expect(within(todayCard()).getByText('Someone You Loved (chord loop)')).toBeTruthy();
    expect(within(todayCard()).getByText('The Pop Axis loop')).toBeTruthy();
    fireEvent.click(within(todayCard()).getByRole('button', { name: 'Start' }));
    expect(current()).toEqual({ name: 'memory', songId: 'prog-sad-axis' });

    // Roles: lowest = Stretch, highest = Comfort, middle = Fun.
    const card = (id: string) => document.querySelector(`[data-song="${id}"]`) as HTMLElement;
    expect(within(card('someone-you-loved-chords')).getByText('Stretch')).toBeTruthy();
    expect(within(card('prog-pop-axis')).getByText('Comfort')).toBeTruthy();
    expect(within(card('prog-sad-axis')).getByText('Fun')).toBeTruthy();
    expect(within(card('prog-pop-axis')).getAllByRole('listitem').map(li => li.textContent)).toEqual(['C', 'G', 'Am', 'F']);
    expect(within(card('someone-you-loved-chords')).getByText(/This loop also appears in/)).toBeTruthy();

    // Card actions navigate.
    fireEvent.click(within(card('prog-sad-axis')).getByRole('button', { name: 'Practise' }));
    expect(current()).toEqual({ name: 'practice', songId: 'prog-sad-axis' });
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
    // The plan made this morning stays as it was (the removed song is still a song you can play).
    expect(checklist().map(([id]) => id)).toEqual(['warmup', 'new', 'song', 'high']);
  });

  it('plans the next path step and lists the repertoire', () => {
    const services = createTestServices();
    const p = services.profiles.create('Ada');
    services.profiles.setLastProfileId(p.id);
    services.profiles.completePathStep(p.id, LEARNING_PATH[0].id);
    services.profiles.update(p.id, q => ({ ...q, repertoire: [{ songId: 'prog-folk', completedAt: new Date().toISOString() }] }));
    renderWithApp(ui, { services, withProfile: false });

    expect(checklist()).toEqual([['new', 'next']]);
    expect(within(todayCard()).getByText('The next step on your learning path.')).toBeTruthy();
    expect(within(todayCard()).queryByText('Welcome')).toBeNull();
    fireEvent.click(within(todayCard()).getByRole('button', { name: 'Start' }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[1].id}` });

    fireEvent.click(screen.getByRole('button', { name: /Play .* again/ }));
    expect(current()).toEqual({ name: 'practice', songId: 'prog-folk' });

    // The path card still starts the step and opens the whole path.
    fireEvent.click(screen.getByRole('button', { name: 'Start this step' }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[1].id}` });
    fireEvent.click(screen.getByRole('button', { name: 'See the whole path' }));
    expect(current()).toEqual({ name: 'path' });
  });
});

describe('HomeScreen: Today\'s session', () => {
  const todayIso = (hour: number): string => { const d = new Date(); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
  const yesterdayIso = (): string => new Date(Date.now() - 86_400_000).toISOString();

  /** Three active songs, one path step done, played yesterday: a full four-item plan. */
  function settled(sessionMinutes = 10) {
    const services = createTestServices();
    const p = services.profiles.create('Robin');
    services.profiles.setLastProfileId(p.id);
    const earlier = yesterdayIso();
    services.profiles.update(p.id, q => ({
      ...q,
      settings: { ...q.settings, sessionMinutes },
      activeSongIds: ['prog-pop-axis', 'prog-sad-axis', 'someone-you-loved-chords'],
      sessions: [summary('prog-sad-axis', earlier)],
      songProgress: {
        'prog-pop-axis': progress('prog-pop-axis', 0.9, earlier),
        'prog-sad-axis': progress('prog-sad-axis', 0.6, earlier),
        'someone-you-loved-chords': progress('someone-you-loved-chords', 0.3),
      },
      pathCompleted: ['pop-whole-c'],
    }));
    return { services, id: p.id };
  }
  const play = (services: ReturnType<typeof createTestServices>, id: string, songId: string, hour: number) =>
    act(() => { services.profiles.update(id, q => ({ ...q, sessions: [...q.sessions, summary(songId, todayIso(hour))] })); });

  it('is the one card at the top: a checklist with minutes, the next item highlighted, one primary button', () => {
    const { services } = settled();
    const { container } = renderWithApp(ui, { services, withProfile: false });
    const card = todayCard();
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Today’s session · about 10 min');
    // Right under the greeting, before everything else.
    expect(card.previousElementSibling?.classList.contains('hm-greet')).toBe(true);

    const items = within(within(card).getByRole('list', { name: "Today's plan" })).getAllByRole('listitem');
    expect(items.map(li => li.querySelector('.hm-today-kind')?.textContent)).toEqual([
      'Warm up · 2 min', 'Something new · 3 min', 'Your song · 3 min', 'End on a high · 2 min',
    ]);
    expect(items.map(li => li.querySelector('.hm-today-name')?.textContent)).toEqual([
      'Memory game: The Sad Axis loop', LEARNING_PATH[1].title, 'Someone You Loved (chord loop)', 'The Pop Axis loop',
    ]);
    // The next item is marked in words and for assistive tech, and is the only one with its reason.
    expect(items[0].getAttribute('aria-current')).toBe('step');
    expect(within(items[0]).getByText('Next')).toBeTruthy();
    expect(within(items[0]).getByText('Listen to a little phrase, then play it back.')).toBeTruthy();
    expect(within(items[1]).getByText('Still to come')).toBeTruthy();
    expect(card.querySelectorAll('.hm-today-why')).toHaveLength(1);

    // One primary button on the whole of Home.
    const primary = container.querySelectorAll('.btn-primary');
    expect(primary).toHaveLength(1);
    expect(primary[0].textContent).toContain('Start');
    expect(card.contains(primary[0])).toBe(true);
  });

  it('stores the plan on arrival, so finishing an item ticks it instead of reshuffling', () => {
    const { services, id } = settled();
    expect(services.profiles.get(id)?.today).toBeUndefined();
    renderWithApp(ui, { services, withProfile: false });
    const stored = services.profiles.get(id)?.today;
    expect(stored?.date).toBe(localDate(new Date()));
    expect(stored?.items.map(i => i.kind)).toEqual(['warmup', 'new', 'song', 'high']);

    // Play the stretch song until it is the best of the three: a fresh plan would pick another song.
    act(() => {
      services.profiles.update(id, q => ({
        ...q,
        sessions: [...q.sessions, summary('someone-you-loved-chords', todayIso(9))],
        songProgress: { ...q.songProgress, 'someone-you-loved-chords': progress('someone-you-loved-chords', 0.99, todayIso(9)) },
      }));
    });
    expect(services.profiles.get(id)?.today).toEqual(stored);
    expect(checklist()).toEqual([['warmup', 'next'], ['new', 'todo'], ['song', 'done'], ['high', 'todo']]);
    expect(within(todayCard()).getByText('Someone You Loved (chord loop)')).toBeTruthy();
  });

  it('the button goes from "Start" to "Continue: <item>" to a warm finish line', () => {
    const { services, id } = settled();
    renderWithApp(ui, { services, withProfile: false });
    const button = () => within(todayCard()).getByRole('button');

    expect(button().textContent).toContain('Start');
    fireEvent.click(button());
    expect(current()).toEqual({ name: 'memory', songId: 'prog-sad-axis' });

    // The warm-up is ticked by its screen; the rest by the sessions the profile records.
    act(() => { services.profiles.markTodayDone(id, 'warmup', localDate(new Date())); });
    expect(checklist()).toEqual([['warmup', 'done'], ['new', 'next'], ['song', 'todo'], ['high', 'todo']]);
    expect(within(todayCard()).getByText('Done')).toBeTruthy(); // in words, not colour only
    expect(button().textContent).toContain(`Continue: ${LEARNING_PATH[1].title}`);
    fireEvent.click(button());
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[1].id}` });

    play(services, id, `path-${LEARNING_PATH[1].id}`, 9);
    expect(button().textContent).toContain('Continue: Someone You Loved (chord loop)');
    fireEvent.click(button());
    expect(current()).toEqual({ name: 'practice', songId: 'someone-you-loved-chords' });

    play(services, id, 'someone-you-loved-chords', 10);
    expect(button().textContent).toContain('Continue: The Pop Axis loop');
    fireEvent.click(button());
    expect(current()).toEqual({ name: 'practice', songId: 'prog-pop-axis' });

    play(services, id, 'prog-pop-axis', 11);
    expect(checklist().map(([, state]) => state)).toEqual(['done', 'done', 'done', 'done']);
    expect(within(todayCard()).getByText('That’s today done — lovely.')).toBeTruthy();
    expect(within(todayCard()).queryByRole('button')).toBeNull();
    expect(within(todayCard()).getAllByText('Done')).toHaveLength(4);
    // The rest of Home is still there for more.
    expect(within(more()).getAllByRole('button', { name: 'Practise' })).toHaveLength(3);
  });

  it('a 5-minute session is just something new and your song', () => {
    const { services } = settled(5);
    renderWithApp(ui, { services, withProfile: false });
    expect(within(todayCard()).getByRole('heading', { level: 2 }).textContent).toBe('Today’s session · about 5 min');
    expect(checklist()).toEqual([['new', 'next'], ['song', 'todo']]);
  });

  it('a due recap is the warm-up', () => {
    const services = createTestServices();
    const p = services.profiles.create('Robin');
    services.profiles.setLastProfileId(p.id);
    const today = localDate(new Date());
    services.profiles.update(p.id, q => ({
      ...q,
      lessons: { 'fs-setup': { done: today, score: 1, attempts: 1 } },
      courses: { 'first-steps': { startedAt: today, lastActive: today, checks: {} } },
      recap: { 'fs-setup:c1': { box: 1, due: today, lapses: 0, reviews: 0 } },
    }));
    renderWithApp(ui, { services, withProfile: false });
    expect(checklist()).toEqual([['warmup', 'next'], ['new', 'todo']]);
    expect(within(todayCard()).getByText('Quick recap')).toBeTruthy();
    // Mid-course: the one new thing is the next lesson, not the path.
    expect(within(todayCard()).getByText('The C chord')).toBeTruthy();
    fireEvent.click(within(todayCard()).getByRole('button', { name: 'Start' }));
    expect(current()).toEqual({ name: 'recap' });
    // Answering the card (nothing due any more) ticks the warm-up; the lesson is next.
    act(() => { services.profiles.answerRecap(p.id, 'fs-setup:c1', true, today); });
    expect(checklist()).toEqual([['warmup', 'done'], ['new', 'next']]);
    fireEvent.click(within(todayCard()).getByRole('button', { name: 'Continue: The C chord' }));
    expect(current()).toEqual({ name: 'lesson', courseId: 'first-steps', lessonId: 'fs-c-chord' });
  });

  it('the first day: welcome wording until the loop is played, then the finish line', () => {
    const { services, profile } = renderWithApp(ui);
    const card = todayCard();
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Today’s session · about 3 min');
    expect(checklist()).toEqual([['new', 'next']]);
    expect(within(card).getByRole('button', { name: 'Or start the First Steps course' })).toBeTruthy();
    expect(services.profiles.get(profile!.id)?.today?.first).toBe(true);

    act(() => {
      services.profiles.update(profile!.id, q => ({ ...q, sessions: [summary(`path-${LEARNING_PATH[0].id}`, todayIso(9))] }));
    });
    expect(within(todayCard()).getByText('That’s today done — lovely.')).toBeTruthy();
    expect(within(todayCard()).queryByText('Welcome')).toBeNull();
    expect(within(todayCard()).queryByRole('button')).toBeNull();
  });

  it('an item whose song is gone is left out of the card', () => {
    const { services, id } = settled();
    const today = localDate(new Date());
    services.profiles.update(id, q => ({
      ...q,
      today: {
        date: today, done: [],
        items: [
          { id: 'new', kind: 'new', title: 'A song that left', why: '', minutes: 4, target: { name: 'practice', songId: 'imported-gone' } },
          { id: 'song', kind: 'song', title: 'The Sad Axis loop', why: 'A little more time with your song.', minutes: 4, target: { name: 'practice', songId: 'prog-sad-axis' } },
        ],
      },
    }));
    renderWithApp(ui, { services, withProfile: false });
    expect(checklist()).toEqual([['song', 'next']]);
    expect(within(todayCard()).queryByText('A song that left')).toBeNull();
    expect(within(todayCard()).getByRole('heading', { level: 2 }).textContent).toBe('Today’s session · about 4 min');
  });

  it('nothing to plan: the card points at the Library', () => {
    const services = createTestServices();
    const p = services.profiles.create('Robin');
    services.profiles.setLastProfileId(p.id);
    const done = { done: '2026-01-01', score: 1, attempts: 1 };
    services.profiles.update(p.id, q => ({
      ...q,
      pathCompleted: LEARNING_PATH.map(s => s.id),
      lessons: Object.fromEntries(TEST_COURSES.flatMap(c => c.units.flatMap(u => u.lessons.map(l => [l.id, done])))),
    }));
    renderWithApp(ui, { services, withProfile: false });
    expect(within(todayCard()).queryByRole('list')).toBeNull();
    expect(within(todayCard()).getByText('Pick your next song')).toBeTruthy();
    fireEvent.click(within(todayCard()).getByRole('button', { name: /Open the Library/ }));
    expect(current()).toEqual({ name: 'library' });
    expect(services.profiles.get(p.id)?.today).toBeUndefined(); // an empty plan is never stored
  });

  it('everything else is still on Home, under "More to play"; the week stays near the top', () => {
    const { services } = settled();
    renderWithApp(ui, { services, withProfile: false });
    const rest = more();
    expect(within(rest).getByRole('heading', { level: 2, name: 'More to play' })).toBeTruthy();
    for (const name of ['Your songs', 'Jam with your patterns', "Today's tip", 'Learning path', /You can now play|Your first progression/, 'Repertoire']) {
      expect(within(rest).getByRole('heading', { level: 3, name })).toBeTruthy();
    }
    // The week's dots sit between the plan and the rest.
    const week = screen.getByRole('region', { name: 'This week' });
    expect(week.previousElementSibling).toBe(todayCard());
    expect(week.nextElementSibling).toBe(rest);
    expect(within(week).getByRole('list', { name: /Days played this week/ })).toBeTruthy();
    // The old hero and the separate warm-up card are gone: they are plan items now.
    expect(screen.queryByText('Pick up where you left off')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Warm-up' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Play the memory game' })).toBeNull();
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

  it('the first-day plan also offers the First Steps course', () => {
    renderWithApp(ui);
    const hero = screen.getByText('Play your first chord loop — takes a minute').closest('section') as HTMLElement;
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
    expect(within(card).getByRole('heading', { level: 3, name: 'Jam with your patterns' })).toBeTruthy();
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
    expect(within(card).getByRole('heading', { level: 3, name: 'Jam' })).toBeTruthy();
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
