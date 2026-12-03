// @vitest-environment jsdom
/**
 * Today's session, flowing through the plan: the "next" strip where an item finishes (practice summary,
 * lesson completion, recap end, memory game) and Practice's time nudge inside a plan.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findSong } from '../../core/curriculum';
import { arrange, playerNotes } from '../../core/patterns';
import type { NoteEvent, TodayItem, TodayPlan } from '../../core/types';
import { addDays } from '../../courses/recap';
import { localDate } from '../../profile/store';
import { useApp } from '../AppContext';
import type { Services } from '../services';
import { createTestServices, playChord, renderWithApp, settle } from '../testUtils';
import { LessonScreen } from './LessonScreen';
import { MemoryGameScreen } from './MemoryGameScreen';
import { PracticeScreen } from './PracticeScreen';
import { RecapScreen } from './RecapScreen';

vi.mock('../../courses/registry', async () => (await import('./lesson/testCourse')).mockRegistry());

const PATH_SONG = 'path-pop-whole-c';
const POP = 'prog-pop-axis';
const today = () => localDate(new Date());

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const probe = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}');

const ITEMS: Record<string, TodayItem> = {
  recap: { id: 'warmup', kind: 'warmup', title: 'Quick recap', why: 'A few quick cards.', minutes: 2, target: { name: 'recap' } },
  memory: { id: 'warmup', kind: 'warmup', title: 'Memory game: The Pop Axis loop', why: 'Listen, then play it back.', minutes: 2, target: { name: 'memory', songId: POP } },
  lesson: { id: 'new', kind: 'new', title: 'Basics', why: 'The next lesson in Test Course.', minutes: 4, target: { name: 'lesson', courseId: 'tc', lessonId: 'tc-basics' }, from: '' },
  path: { id: 'new', kind: 'new', title: 'Your first chord loop', why: 'The next step on your learning path.', minutes: 4, target: { name: 'practice', songId: PATH_SONG } },
  song: { id: 'song', kind: 'song', title: 'The Pop Axis loop', why: 'A little more time with your song.', minutes: 4, target: { name: 'practice', songId: POP } },
};
const plan = (...items: TodayItem[]): TodayPlan => ({ date: today(), items, done: [] });

/** A profile (with `todayPlan` stored when given) and the screen under test. */
function setup(ui: ReactElement, todayPlan?: TodayPlan, prep?: (services: Services, id: string) => void) {
  const services = createTestServices();
  const p = services.profiles.create('Sam', '🎹');
  services.profiles.setLastProfileId(p.id);
  if (todayPlan) services.profiles.setTodayPlan(p.id, todayPlan);
  prep?.(services, p.id);
  const r = renderWithApp(<>{ui}<ScreenProbe /></>, { services, withProfile: false });
  return { ...r, services, id: p.id };
}

const nextButton = (title: string, minutes: number) => screen.getByRole('button', { name: `Today’s session: next — ${title} (${minutes} min)` });
const noStrip = () => {
  expect(screen.queryByRole('group', { name: "Today's session" })).toBeNull();
  expect(screen.queryByRole('button', { name: /Today’s session: next/ })).toBeNull();
};

// ─── Practice ────────────────────────────────────────────────────────────────

function stepMidis(stepIndex: number): number[] {
  const song = findSong(PATH_SONG)!;
  const arr = arrange(song.chart, song.defaultStyleId);
  return [...new Set(playerNotes(arr.steps[stepIndex % arr.steps.length], 'both').map(n => n.midi))];
}

/** Move performance.now() (the session's clock) forward. */
let clockOffset = 0;
function useFakeClock(): void {
  clockOffset = 0;
  const real = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => real() + clockOffset);
}
afterEach(() => { vi.restoreAllMocks(); });

/** Start, play one clean loop (the 5th chord closes it), then `minutes` later one more chord. */
function playFor(services: Services, minutes: number): void {
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  useFakeClock();
  for (let i = 0; i < 5; i++) {
    clockOffset += 3000;
    playChord(services, stepMidis(i));
  }
  clockOffset += minutes * 60_000;
  playChord(services, stepMidis(5));
}

describe("Today's session: practice", () => {
  it('opened as a plan item, the time nudge uses the item\'s minutes and points at the next item; the summary goes straight there', async () => {
    const { services, id } = setup(<PracticeScreen songId={PATH_SONG} />, plan(ITEMS.path, ITEMS.song));
    await settle();
    playFor(services, 4);
    const nudge = screen.getByRole('status', { name: 'End on a high' });
    expect(nudge.textContent).toContain("That's your 4 minutes on this one — and that last time through was lovely. Ready for The Pop Axis loop?");
    expect(screen.getByRole('button', { name: 'Keep playing' })).toBeTruthy(); // never cut off

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Finish here' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    expect(services.profiles.get(id)!.sessions).toHaveLength(1);
    // Every existing exit is still there, plus the one way on.
    expect(screen.getByRole('button', { name: 'Home' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Memory warm-up' })).toBeTruthy();
    fireEvent.click(nextButton('The Pop Axis loop', 4));
    expect(probe()).toEqual({ name: 'practice', songId: POP });
  });

  it('outside the plan nothing changes: the nudge waits for the whole session length, and the summary has no strip', async () => {
    const { services } = setup(<PracticeScreen songId={PATH_SONG} />);
    await settle();
    playFor(services, 4);
    expect(screen.queryByRole('status', { name: 'End on a high' })).toBeNull();
    clockOffset += 6 * 60_000;
    playChord(services, stepMidis(6));
    expect(screen.getByRole('status', { name: 'End on a high' }).textContent)
      .toContain("That's your 10 minutes — and that last time through was lovely. End on a high?");
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Finish here' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    noStrip();
  });

  it('a song that is not in the plan keeps the usual nudge, and its summary offers nothing from the plan', async () => {
    const { services } = setup(<PracticeScreen songId={PATH_SONG} />, plan(ITEMS.song));
    await settle();
    playFor(services, 4);
    expect(screen.queryByRole('status', { name: 'End on a high' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    noStrip();
  });

  it('after the last item: "That\'s today\'s session done." with a way home', async () => {
    const { services } = setup(<PracticeScreen songId={PATH_SONG} />, plan(ITEMS.path));
    await settle();
    playFor(services, 4);
    // The last item: its own minutes, the old closing words.
    expect(screen.getByRole('status', { name: 'End on a high' }).textContent)
      .toContain("That's your 4 minutes on this one — and that last time through was lovely. End on a high?");
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Finish here' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    expect(screen.getByText('That’s today’s session done.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Today’s session: next/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }));
    expect(probe()).toEqual({ name: 'home' });
  });
});

// ─── Lesson ──────────────────────────────────────────────────────────────────

describe("Today's session: lesson completion", () => {
  const finishLesson = () => {
    fireEvent.click(document.querySelector('.ls-opt') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
    fireEvent.click(document.querySelector('.ls-opt') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Finish lesson' }));
  };

  it('the completion panel offers the plan\'s next item next to the existing buttons', async () => {
    const { services, id } = setup(<LessonScreen courseId="tc" lessonId="tc-basics" stepId="d1" />, plan(ITEMS.lesson, ITEMS.song));
    await settle();
    noStrip();
    finishLesson();
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeTruthy();
    expect(services.profiles.get(id)!.lessons['tc-basics'].done).toBe(today());
    expect(screen.getByRole('button', { name: /^Next lesson:/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to course' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Do this lesson again' })).toBeTruthy();
    fireEvent.click(nextButton('The Pop Axis loop', 4));
    expect(probe()).toEqual({ name: 'practice', songId: POP });
  });

  it('without a plan for today the panel is as before', async () => {
    setup(<LessonScreen courseId="tc" lessonId="tc-basics" stepId="d1" />, { ...plan(ITEMS.lesson, ITEMS.song), date: addDays(today(), -1) });
    await settle();
    finishLesson();
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeTruthy();
    noStrip();
  });

  it('a lesson started outside today\'s plan: only the lesson\'s own buttons', async () => {
    setup(<LessonScreen courseId="tc" lessonId="tc-basics" stepId="d1" />, plan(ITEMS.song));
    await settle();
    finishLesson();
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Next lesson:/ })).toBeTruthy();
    noStrip();
  });
});

// ─── Recap ───────────────────────────────────────────────────────────────────

describe("Today's session: recap end", () => {
  it('a finished run ticks the warm-up (even with a card still due) and offers the next item', async () => {
    const { services, id } = setup(<RecapScreen />, plan(ITEMS.recap, ITEMS.path), (s, pid) => {
      s.profiles.scheduleCards(pid, ['tc-basics:c1', 'tc-basics:c2'], addDays(today(), -3), 1);
    });
    await settle();
    expect(screen.getByRole('heading', { name: 'Card 1 of 2' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Press it now/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next card' }));
    fireEvent.click(screen.getByRole('button', { name: "Skip — can't play now" }));
    noStrip();
    expect(services.profiles.get(id)!.today?.done).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));

    expect(screen.getByRole('heading', { name: 'All done' })).toBeTruthy();
    // The skipped play card is still due, so only the mark can tell the run is finished.
    expect(services.profiles.get(id)!.recap['tc-basics:c2'].due <= today()).toBe(true);
    expect(services.profiles.get(id)!.today?.done).toEqual(['warmup']);
    expect(screen.getByRole('button', { name: 'Back to courses' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Home' })).toBeTruthy();
    fireEvent.click(nextButton('Your first chord loop', 4));
    expect(probe()).toEqual({ name: 'practice', songId: PATH_SONG });
  });

  it('a practice run ("Practise a few anyway") changes nothing in the plan', async () => {
    const { services, id } = setup(<RecapScreen />, plan(ITEMS.memory, ITEMS.path), (s, pid) => {
      s.profiles.scheduleCards(pid, ['tc-basics:c1'], today(), 2); // due in 3 days
    });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Practise a few anyway' }));
    fireEvent.click(screen.getByRole('button', { name: /Press it now/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(screen.getByRole('heading', { name: 'All done' })).toBeTruthy();
    expect(services.profiles.get(id)!.today?.done).toEqual([]);
    // Not a plan item (the plan has no recap), so nothing from the plan is offered.
    noStrip();
  });
});

// ─── Memory game ─────────────────────────────────────────────────────────────

function shapes(notes: NoteEvent[]): number[][] {
  const byBeat = new Map<number, number[]>();
  for (const n of notes) byBeat.set(n.startBeat, [...(byBeat.get(n.startBeat) ?? []), n.midi]);
  return [...byBeat.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
}

describe("Today's session: memory game", () => {
  async function winARound(todayPlan?: TodayPlan) {
    const phrases: NoteEvent[][] = [];
    const r = setup(<MemoryGameScreen songId={POP} />, todayPlan, s => {
      vi.spyOn(s.audio, 'playNotes').mockImplementation(notes => { phrases.push(notes); return Promise.resolve(); });
    });
    await settle();
    noStrip();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /listen/i })); });
    await settle();
    noStrip(); // nothing while the round is still to play
    for (const shape of shapes(phrases[0])) playChord(r.services, shape);
    expect(screen.getByRole('heading', { name: /one chunk!/ })).toBeTruthy();
    return r;
  }

  it('a round won ticks the warm-up and offers the next item; the game carries on as before', async () => {
    const { services, id } = await winARound(plan(ITEMS.memory, ITEMS.path));
    expect(services.profiles.get(id)!.today?.done).toEqual(['warmup']);
    expect(screen.getByRole('button', { name: /next round/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    fireEvent.click(nextButton('Your first chord loop', 4));
    expect(probe()).toEqual({ name: 'practice', songId: PATH_SONG });
  });

  it('as the last item it closes the session; without a plan it shows nothing new', async () => {
    const last = await winARound(plan(ITEMS.memory));
    expect(screen.getByText('That’s today’s session done.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }));
    expect(probe()).toEqual({ name: 'home' });
    last.unmount();

    await winARound();
    noStrip();
  });
});
