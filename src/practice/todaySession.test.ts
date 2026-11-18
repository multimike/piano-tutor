import { describe, expect, it } from 'vitest';
import { LEARNING_PATH } from '../core/curriculum';
import type { CourseProgress, Profile, SessionSummary, SongProgress, TodayItem, TodayPlan } from '../core/types';
import { FIXTURE_CATALOG, fixtureProfile } from '../courses/testFixtures';
import { newSongProgress } from './coach';
import {
  buildPlan, FIRST_LOOP_WHY, isItemDone, itemExists, KIND_LABEL, lessonSignature, planFlow, planMinutes, planStatus,
  practiceNudge, sameTarget, todaysPlan,
} from './todaySession';

const TODAY = '2026-07-08'; // outside the carol season (11-15..01-06)
const TOMORROW = '2026-07-09';
const IN_SEASON = '2026-12-01';
const at = (date: string, hour = 10): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, hour, 0, 0).toISOString();
};
const PATH = (i: number): string => `path-${LEARNING_PATH[i].id}`;
const JAM = 'jam-pop-axis--G--pulse';

function session(songId: string, startedAt: string): SessionSummary {
  return {
    id: `s-${songId}-${startedAt}`, songId, styleId: 'pulse', mode: 'wait', handsMode: 'both', tempoFactor: 0.7, guideLevel: 0, startedAt,
    stats: { stepsTotal: 16, stepsHit: 14, wrongNotes: 1, timingErrorsMs: [], transitions: [], accuracy: 0.88, velocityStdDev: 5, durationMs: 60_000 },
  };
}
const prog = (songId: string, bestAccuracy: number, lastPracticed?: string, extra: Partial<SongProgress> = {}): SongProgress =>
  ({ ...newSongProgress(songId, 0), bestAccuracy, sessions: lastPracticed ? 2 : 0, lastPracticed, ...extra });
const course = (lastActive: string, extra: Partial<CourseProgress> = {}): CourseProgress => ({ startedAt: '2026-06-01', lastActive, checks: {}, ...extra });
const withMinutes = (p: Profile, sessionMinutes: number): Profile => ({ ...p, settings: { ...p.settings, sessionMinutes } });

const kinds = (plan: TodayPlan): string[] => plan.items.map((i) => i.kind);
const item = (plan: TodayPlan, kind: string): TodayItem => {
  const found = plan.items.find((i) => i.kind === kind);
  if (!found) throw new Error(`no ${kind} item`);
  return found;
};

/** Three active songs: a stretch (lowest), a fun one and a comfort (highest, ≥ 0.85). */
const THREE_SONGS: Partial<Profile> = {
  activeSongIds: ['prog-pop-axis', 'prog-sad-axis', 'someone-you-loved-chords'],
  songProgress: {
    'prog-pop-axis': prog('prog-pop-axis', 0.92, at('2026-07-05')),
    'prog-sad-axis': prog('prog-sad-axis', 0.6, at('2026-07-07')),
    'someone-you-loved-chords': prog('someone-you-loved-chords', 0.3, at('2026-07-06')),
  },
  sessions: [session('prog-pop-axis', at('2026-07-05')), session('someone-you-loved-chords', at('2026-07-06')), session('prog-sad-axis', at('2026-07-07'))],
  pathCompleted: [LEARNING_PATH[0].id],
};

describe('planMinutes', () => {
  it('5 → new + song only; 10 → 2/4/4/2; 15 and 20 → the same four with a longer song', () => {
    expect(planMinutes(5)).toEqual({ warmup: 0, new: 3, song: 2, high: 0 });
    expect(planMinutes(10)).toEqual({ warmup: 2, new: 3, song: 3, high: 2 });
    expect(planMinutes(8)).toEqual({ warmup: 2, new: 2, song: 2, high: 2 });
    expect(planMinutes(15)).toEqual({ warmup: 2, new: 4, song: 7, high: 2 });
    expect(planMinutes(20)).toEqual({ warmup: 2, new: 4, song: 12, high: 2 });
  });

  it('an odd stored value counts as 10 minutes', () => {
    expect(planMinutes(Number.NaN)).toEqual(planMinutes(10));
    expect(planMinutes(0)).toEqual(planMinutes(10));
  });
});

describe('buildPlan: who gets what', () => {
  it('a brand-new learner: only "Your first chord loop" — no warm-up, no song, no comfort', () => {
    const plan = buildPlan(fixtureProfile(), FIXTURE_CATALOG, TODAY);
    expect(plan.date).toBe(TODAY);
    expect(plan.done).toEqual([]);
    expect(plan.first).toBe(true);
    expect(plan.items).toEqual([
      { id: 'new', kind: 'new', title: 'Your first chord loop', why: FIRST_LOOP_WHY, minutes: 3, target: { name: 'practice', songId: PATH(0) } },
    ]);
  });

  it('a learner with recap cards due warms up with the recap', () => {
    const p = fixtureProfile({
      lessons: { 'fs-fx-hello': { done: '2026-07-01', score: 1, attempts: 1 } },
      courses: { 'first-steps': course('2026-07-01') },
      recap: { 'fs-fx-hello:q1': { box: 1, due: TODAY, lapses: 0, reviews: 0 } },
      sessions: [session(PATH(0), at('2026-07-07'))],
    });
    const plan = buildPlan(p, FIXTURE_CATALOG, TODAY);
    expect(item(plan, 'warmup')).toMatchObject({ title: 'Quick recap', minutes: 2, target: { name: 'recap' } });
    expect(plan.first).toBeUndefined();
  });

  it('without due cards the warm-up is the memory game on the song practised most recently', () => {
    const p = fixtureProfile({
      sessions: [session('prog-pop-axis', at('2026-07-06')), session(PATH(0), at('2026-07-07')), session('course-fs-fx-loop--pr1', at('2026-07-07', 12))],
    });
    const plan = buildPlan(p, FIXTURE_CATALOG, TODAY);
    // The lesson exercise played last is passed over: it has no memory game of its own.
    expect(item(plan, 'warmup')).toMatchObject({ title: 'Memory game: Your first chord loop', target: { name: 'memory', songId: PATH(0) } });
  });

  it('a mid-course learner gets the lesson in progress as the one new thing', () => {
    const p = fixtureProfile({
      lessons: { 'fs-fx-hello': { done: '2026-07-01', score: 1, attempts: 1 } },
      courses: { 'first-steps': course('2026-07-07', { current: { lessonId: 'fs-fx-c-chord', stepId: 'p1', results: { r1: 1 } } }) },
    });
    const fresh = item(buildPlan(p, FIXTURE_CATALOG, TODAY), 'new');
    expect(fresh).toEqual({
      id: 'new', kind: 'new', title: 'The C chord', why: 'Pick up where you left off in First Steps.', minutes: 3,
      target: { name: 'lesson', courseId: 'first-steps', lessonId: 'fs-fx-c-chord' }, from: 'p1:1',
    });
  });

  it('a started course offers its next lesson; the most recently active course wins; a seasonal one only in season', () => {
    const p = fixtureProfile({
      lessons: { 'fs-fx-hello': { done: '2026-07-01', score: 1, attempts: 1 } },
      courses: { 'first-steps': course('2026-07-01'), 'christmas-carols': course('2026-07-05') },
    });
    // July: the carol course is out of season, so First Steps carries on.
    expect(item(buildPlan(p, FIXTURE_CATALOG, TODAY), 'new')).toMatchObject({
      title: 'The C chord', why: 'The next lesson in First Steps.', target: { name: 'lesson', courseId: 'first-steps', lessonId: 'fs-fx-c-chord' }, from: '',
    });
    // December: it is in season and was active more recently.
    expect(item(buildPlan(p, FIXTURE_CATALOG, IN_SEASON), 'new').target).toEqual({ name: 'lesson', courseId: 'christmas-carols', lessonId: 'xm-fx-four' });
  });

  it('a path-only learner gets the next path step, and yesterday\'s step as the song', () => {
    const p = fixtureProfile({
      pathCompleted: [LEARNING_PATH[0].id],
      sessions: [session(PATH(0), at('2026-07-06')), session(PATH(1), at('2026-07-07'))],
      songProgress: { [PATH(0)]: prog(PATH(0), 0.9, at('2026-07-06')), [PATH(1)]: prog(PATH(1), 0.5, at('2026-07-07')) },
    });
    const plan = buildPlan(p, FIXTURE_CATALOG, TODAY);
    expect(kinds(plan)).toEqual(['warmup', 'new', 'song']);
    expect(item(plan, 'new')).toMatchObject({ title: LEARNING_PATH[1].title, why: 'The next step on your learning path.', target: { name: 'practice', songId: PATH(1) } });
    // The most recent path song is the new step itself, so the song is the one before it.
    expect(item(plan, 'song').target).toEqual({ name: 'practice', songId: PATH(0) });
    expect(item(plan, 'warmup').target).toEqual({ name: 'memory', songId: PATH(1) });
  });

  it('with the path walked and no course started, the recommended course\'s start is the new thing', () => {
    const p = fixtureProfile({ pathCompleted: LEARNING_PATH.map((s) => s.id), sessions: [session('prog-pop-axis', at('2026-07-01'))] });
    const fresh = item(buildPlan(p, FIXTURE_CATALOG, TODAY), 'new');
    expect(fresh.target.name).toBe('lesson');
    expect(fresh.target).toMatchObject({ courseId: 'first-steps' });
    expect(fresh.why).toBe('A lesson from First Steps.');
  });

  it('nothing new left: the plan is just what there is (here: nothing at all)', () => {
    const lessons = Object.fromEntries(FIXTURE_CATALOG.allLessons().map((r) => [r.lesson.id, { done: '2026-06-01', score: 1, attempts: 1 }]));
    const p = fixtureProfile({ pathCompleted: LEARNING_PATH.map((s) => s.id), lessons });
    expect(buildPlan(p, FIXTURE_CATALOG, TODAY).items).toEqual([]);
    expect(planStatus(p, FIXTURE_CATALOG, TODAY)).toMatchObject({ entries: [], next: null, allDone: false, minutes: 0 });
  });
});

describe('buildPlan: songs', () => {
  it('with active songs: the Stretch one is "your song" and the best one (≥ 0.85) ends the session', () => {
    const plan = buildPlan(fixtureProfile(THREE_SONGS), FIXTURE_CATALOG, TODAY);
    expect(kinds(plan)).toEqual(['warmup', 'new', 'song', 'high']);
    expect(item(plan, 'song')).toMatchObject({ title: 'Someone You Loved (chord loop)', why: 'Your stretch song — a little further each day.', target: { name: 'practice', songId: 'someone-you-loved-chords' } });
    expect(item(plan, 'high')).toMatchObject({ minutes: 2, target: { name: 'practice', songId: 'prog-pop-axis' } });
    expect(plan.items.map((i) => i.minutes)).toEqual([2, 3, 3, 2]);
  });

  it('a done Stretch song is passed over for the one practised longest ago', () => {
    const p = fixtureProfile({
      ...THREE_SONGS,
      songProgress: {
        ...THREE_SONGS.songProgress,
        'someone-you-loved-chords': prog('someone-you-loved-chords', 0.3, at('2026-07-06'), { stage: 'done' }),
      },
    });
    const song = item(buildPlan(p, FIXTURE_CATALOG, TODAY), 'song');
    // pop-axis (5 July) was played longer ago than sad-axis (7 July).
    expect(song.target).toEqual({ name: 'practice', songId: 'prog-pop-axis' });
    expect(song.why).toBe('The one you haven’t played for the longest.');
  });

  it('one active song: it is the song, and it is never offered twice (no comfort item from the same song)', () => {
    const p = fixtureProfile({
      activeSongIds: ['prog-pop-axis'],
      songProgress: { 'prog-pop-axis': prog('prog-pop-axis', 0.95, at('2026-07-07')) },
      sessions: [session('prog-pop-axis', at('2026-07-07'))],
      pathCompleted: [LEARNING_PATH[0].id],
    });
    const plan = buildPlan(p, FIXTURE_CATALOG, TODAY);
    expect(kinds(plan)).toEqual(['warmup', 'new', 'song']);
    expect(item(plan, 'song').target).toEqual({ name: 'practice', songId: 'prog-pop-axis' });
    const songIds = plan.items.filter((i) => i.target.name === 'practice').map((i) => (i.target as { songId: string }).songId);
    expect(new Set(songIds).size).toBe(songIds.length);
  });

  it('a repertoire song can be the comfortable ending; nothing at 0.85 or better → no ending item', () => {
    const base = fixtureProfile({
      activeSongIds: ['prog-sad-axis'],
      repertoire: [{ songId: 'prog-pop-axis', completedAt: at('2026-06-01') }],
      songProgress: { 'prog-sad-axis': prog('prog-sad-axis', 0.5, at('2026-07-07')), 'prog-pop-axis': prog('prog-pop-axis', 0.97, at('2026-06-01'), { stage: 'done' }) },
      sessions: [session('prog-sad-axis', at('2026-07-07'))],
      pathCompleted: [LEARNING_PATH[0].id],
    });
    expect(item(buildPlan(base, FIXTURE_CATALOG, TODAY), 'high').target).toEqual({ name: 'practice', songId: 'prog-pop-axis' });
    const shaky = { ...base, songProgress: { ...base.songProgress, 'prog-pop-axis': prog('prog-pop-axis', 0.84, at('2026-06-01'), { stage: 'done' }) } };
    expect(kinds(buildPlan(shaky, FIXTURE_CATALOG, TODAY))).toEqual(['warmup', 'new', 'song']);
  });

  it('no active songs: the most recent path / jam song that is not done; a plain library song is not picked', () => {
    const p = fixtureProfile({
      pathCompleted: [LEARNING_PATH[0].id],
      sessions: [session(JAM, at('2026-07-05')), session('prog-folk', at('2026-07-07'))],
      songProgress: { [JAM]: prog(JAM, 0.7, at('2026-07-05')) },
    });
    expect(item(buildPlan(p, FIXTURE_CATALOG, TODAY), 'song')).toMatchObject({ why: 'One more go at a song you played lately.', target: { name: 'practice', songId: JAM } });
    const done = { ...p, songProgress: { [JAM]: prog(JAM, 0.95, at('2026-07-05'), { stage: 'done' }) } };
    expect(kinds(buildPlan(done, FIXTURE_CATALOG, TODAY))).toEqual(['warmup', 'new']);
  });

  it('when the only recent path song IS the new item, the song item is dropped', () => {
    const p = fixtureProfile({ sessions: [session(PATH(0), at('2026-07-07'))], songProgress: { [PATH(0)]: prog(PATH(0), 0.5, at('2026-07-07')) } });
    const plan = buildPlan(p, FIXTURE_CATALOG, TODAY);
    expect(item(plan, 'new').target).toEqual({ name: 'practice', songId: PATH(0) });
    expect(kinds(plan)).toEqual(['warmup', 'new']);
  });
});

describe('buildPlan: minutes follow settings.sessionMinutes', () => {
  const p = fixtureProfile(THREE_SONGS);
  it('5 minutes: two items, new + song', () => {
    const plan = buildPlan(withMinutes(p, 5), FIXTURE_CATALOG, TODAY);
    expect(plan.items.map((i) => [i.kind, i.minutes])).toEqual([['new', 3], ['song', 2]]);
  });
  it('10 minutes: up to four items', () => {
    expect(buildPlan(withMinutes(p, 10), FIXTURE_CATALOG, TODAY).items.map((i) => [i.kind, i.minutes])).toEqual([['warmup', 2], ['new', 3], ['song', 3], ['high', 2]]);
  });
  it('20 minutes: the same four with a longer song', () => {
    const ten = buildPlan(withMinutes(p, 10), FIXTURE_CATALOG, TODAY);
    const twenty = buildPlan(withMinutes(p, 20), FIXTURE_CATALOG, TODAY);
    expect(twenty.items.map((i) => [i.kind, i.minutes])).toEqual([['warmup', 2], ['new', 4], ['song', 12], ['high', 2]]);
    expect(twenty.items.map((i) => i.target)).toEqual(ten.items.map((i) => i.target));
    expect(planStatus(withMinutes(p, 20), FIXTURE_CATALOG, TODAY).minutes).toBe(20);
  });
});

describe('todaysPlan: fixed for the day, new the next day', () => {
  it('returns the stored plan while its date is today, whatever happened since', () => {
    const before = fixtureProfile(THREE_SONGS);
    const stored = buildPlan(before, FIXTURE_CATALOG, TODAY);
    // Played the stretch song and the path step today, and added a session: a fresh plan would differ.
    const after: Profile = {
      ...before,
      today: stored,
      pathCompleted: [LEARNING_PATH[0].id, LEARNING_PATH[1].id],
      sessions: [...before.sessions, session(PATH(1), at(TODAY)), session('prog-pop-axis', at(TODAY, 11))],
      songProgress: { ...before.songProgress, 'someone-you-loved-chords': prog('someone-you-loved-chords', 0.99, at(TODAY)) },
    };
    expect(buildPlan({ ...after, today: undefined }, FIXTURE_CATALOG, TODAY).items).not.toEqual(stored.items);
    expect(todaysPlan(after, FIXTURE_CATALOG, TODAY)).toBe(stored);
  });

  it('the next day the stored plan is replaced by a fresh one', () => {
    const before = fixtureProfile(THREE_SONGS);
    const p: Profile = { ...before, today: { ...buildPlan(before, FIXTURE_CATALOG, TODAY), done: ['warmup'] } };
    const next = todaysPlan(p, FIXTURE_CATALOG, TOMORROW);
    expect(next.date).toBe(TOMORROW);
    expect(next.done).toEqual([]);
    expect(next).toEqual(buildPlan(p, FIXTURE_CATALOG, TOMORROW));
  });
});

describe('done detection', () => {
  const base = fixtureProfile(THREE_SONGS);
  const plan = buildPlan(base, FIXTURE_CATALOG, TODAY);
  const stored = (extra: Partial<Profile> = {}, done: string[] = []): Profile => ({ ...base, today: { ...plan, done }, ...extra });

  it('practice items (new, song, high): a session on that song today — not yesterday, not another song', () => {
    const song = item(plan, 'song');
    expect(isItemDone(song, plan, stored(), FIXTURE_CATALOG, TODAY)).toBe(false); // last played 6 July
    const other = stored({ sessions: [...base.sessions, session('prog-sad-axis', at(TODAY))] });
    expect(isItemDone(song, plan, other, FIXTURE_CATALOG, TODAY)).toBe(false);
    const played = stored({ sessions: [...base.sessions, session('someone-you-loved-chords', at(TODAY))] });
    expect(isItemDone(song, plan, played, FIXTURE_CATALOG, TODAY)).toBe(true);
    expect(isItemDone(item(plan, 'high'), plan, played, FIXTURE_CATALOG, TODAY)).toBe(false);
    expect(isItemDone(item(plan, 'new'), plan, stored({ sessions: [...base.sessions, session(PATH(1), at(TODAY))] }), FIXTURE_CATALOG, TODAY)).toBe(true);
  });

  it('the memory game leaves no record: only its mark counts', () => {
    const warm = item(plan, 'warmup');
    expect(warm.target.name).toBe('memory');
    expect(isItemDone(warm, plan, stored(), FIXTURE_CATALOG, TODAY)).toBe(false);
    const marked = stored({}, ['warmup']);
    expect(isItemDone(warm, marked.today!, marked, FIXTURE_CATALOG, TODAY)).toBe(true);
  });

  it('recap: done when nothing is due any more, or when a finished run marked it', () => {
    const p = fixtureProfile({
      lessons: { 'fs-fx-hello': { done: '2026-07-01', score: 1, attempts: 1 }, 'fs-fx-c-chord': { done: '2026-07-01', score: 1, attempts: 1 } },
      courses: { 'first-steps': course('2026-07-01') },
      recap: {
        'fs-fx-hello:q1': { box: 1, due: TODAY, lapses: 0, reviews: 0 },
        'fs-fx-c-chord:c2': { box: 1, due: TODAY, lapses: 0, reviews: 0 },
      },
    });
    const recapPlan = buildPlan(p, FIXTURE_CATALOG, TODAY);
    const warm = item(recapPlan, 'warmup');
    expect(isItemDone(warm, recapPlan, p, FIXTURE_CATALOG, TODAY)).toBe(false);
    const oneLeft: Profile = { ...p, recap: { ...p.recap, 'fs-fx-hello:q1': { box: 2, due: '2026-07-11', lapses: 0, reviews: 1, lastSeen: TODAY } } };
    expect(isItemDone(warm, recapPlan, oneLeft, FIXTURE_CATALOG, TODAY)).toBe(false);
    expect(isItemDone(warm, { ...recapPlan, done: ['warmup'] }, oneLeft, FIXTURE_CATALOG, TODAY)).toBe(true);
    const noneLeft: Profile = { ...oneLeft, recap: { ...oneLeft.recap, 'fs-fx-c-chord:c2': { box: 2, due: '2026-07-11', lapses: 0, reviews: 1, lastSeen: TODAY } } };
    expect(isItemDone(warm, recapPlan, noneLeft, FIXTURE_CATALOG, TODAY)).toBe(true);
  });

  it('lesson: finished today, or its step or results moved today', () => {
    const p = fixtureProfile({
      lessons: { 'fs-fx-hello': { done: '2026-07-01', score: 1, attempts: 1 } },
      courses: { 'first-steps': course('2026-07-07', { current: { lessonId: 'fs-fx-c-chord', stepId: 'p1', results: { r1: 1 } } }) },
    });
    const lessonPlan = buildPlan(p, FIXTURE_CATALOG, TODAY);
    const lesson = item(lessonPlan, 'new');
    const check = (q: Profile): boolean => isItemDone(lesson, lessonPlan, q, FIXTURE_CATALOG, TODAY);
    expect(lessonSignature(p, 'first-steps', 'fs-fx-c-chord')).toBe('p1:1');
    expect(check(p)).toBe(false);
    // Opened today but nothing moved: still to do.
    expect(check({ ...p, courses: { 'first-steps': { ...p.courses['first-steps'], lastActive: TODAY } } })).toBe(false);
    // A step further today.
    expect(check({ ...p, courses: { 'first-steps': course(TODAY, { current: { lessonId: 'fs-fx-c-chord', stepId: 'p2', results: { r1: 1 } } }) } })).toBe(true);
    // Same step, one more result today.
    expect(check({ ...p, courses: { 'first-steps': course(TODAY, { current: { lessonId: 'fs-fx-c-chord', stepId: 'p1', results: { r1: 1, p1: 1 } } }) } })).toBe(true);
    // Finished today (the course's `current` is cleared).
    expect(check({ ...p, lessons: { ...p.lessons, 'fs-fx-c-chord': { done: TODAY, score: 0.9, attempts: 1 } }, courses: { 'first-steps': course(TODAY) } })).toBe(true);
    // Finished on another day does not tick today's item.
    expect(check({ ...p, lessons: { ...p.lessons, 'fs-fx-c-chord': { done: '2026-07-07', score: 0.9, attempts: 1 } }, courses: { 'first-steps': course('2026-07-07') } })).toBe(false);
  });

  it('planStatus: ticks, the next item, minutes and the all-done state', () => {
    const fresh = planStatus(stored(), FIXTURE_CATALOG, TODAY);
    expect(fresh.entries.map((e) => [e.item.kind, e.done, e.next])).toEqual([
      ['warmup', false, true], ['new', false, false], ['song', false, false], ['high', false, false],
    ]);
    expect(fresh).toMatchObject({ doneCount: 0, allDone: false, minutes: 10, first: false });
    expect(fresh.next?.kind).toBe('warmup');

    // The warm-up and the song are done: the next one is the new thing, in plan order.
    const some = stored({ sessions: [...base.sessions, session('someone-you-loved-chords', at(TODAY))] }, ['warmup']);
    const going = planStatus(some, FIXTURE_CATALOG, TODAY);
    expect(going.entries.map((e) => e.done)).toEqual([true, false, true, false]);
    expect(going.next?.kind).toBe('new');
    expect(going.doneCount).toBe(2);

    const all = stored({
      sessions: [...base.sessions, session('someone-you-loved-chords', at(TODAY)), session(PATH(1), at(TODAY, 11)), session('prog-pop-axis', at(TODAY, 12))],
    }, ['warmup']);
    expect(planStatus(all, FIXTURE_CATALOG, TODAY)).toMatchObject({ allDone: true, next: null, doneCount: 4 });
  });
});

describe('missing targets are skipped', () => {
  it('a removed song and a retired lesson drop out of the plan; the rest carries on', () => {
    const plan: TodayPlan = {
      date: TODAY,
      done: [],
      items: [
        { id: 'warmup', kind: 'warmup', title: 'Memory game: Gone', why: '', minutes: 2, target: { name: 'memory', songId: 'imported-gone' } },
        { id: 'new', kind: 'new', title: 'A retired lesson', why: '', minutes: 4, target: { name: 'lesson', courseId: 'first-steps', lessonId: 'fs-fx-retired' } },
        { id: 'song', kind: 'song', title: 'The Pop Axis loop', why: '', minutes: 4, target: { name: 'practice', songId: 'prog-pop-axis' } },
        { id: 'high', kind: 'high', title: 'Gone too', why: '', minutes: 2, target: { name: 'practice', songId: 'jam-no-such--C--pulse' } },
      ],
    };
    const p = fixtureProfile({ today: plan });
    expect(plan.items.map((i) => itemExists(i, p, FIXTURE_CATALOG))).toEqual([false, false, true, false]);
    const status = planStatus(p, FIXTURE_CATALOG, TODAY);
    expect(status.entries.map((e) => e.item.id)).toEqual(['song']);
    expect(status.next?.id).toBe('song');
    expect(status.minutes).toBe(4);
    // A lesson that moved to another course no longer matches either.
    const moved: TodayItem = { id: 'new', kind: 'new', title: 'Hello', why: '', minutes: 4, target: { name: 'lesson', courseId: 'christmas-carols', lessonId: 'fs-fx-hello' } };
    expect(itemExists(moved, p, FIXTURE_CATALOG)).toBe(false);
  });
});

describe('flowing through the plan', () => {
  const base = fixtureProfile(THREE_SONGS);
  const plan = buildPlan(base, FIXTURE_CATALOG, TODAY);

  it('no stored plan for today → nothing to show', () => {
    expect(planFlow(base, FIXTURE_CATALOG, TODAY, { name: 'practice', songId: 'prog-pop-axis' })).toBeNull();
    expect(planFlow({ ...base, today: plan }, FIXTURE_CATALOG, TOMORROW, { name: 'practice', songId: 'prog-pop-axis' })).toBeNull();
  });

  it('points at the next item that is not done and is not this screen\'s own', () => {
    const p: Profile = { ...base, today: { ...plan, done: ['warmup'] } };
    const onNew = planFlow(p, FIXTURE_CATALOG, TODAY, { name: 'practice', songId: PATH(1) });
    expect(onNew?.current?.kind).toBe('new');
    expect(onNew?.next?.kind).toBe('song');
    expect(onNew?.finished).toBe(false);
    // A screen that is not part of the plan still shows what is next.
    const elsewhere = planFlow(p, FIXTURE_CATALOG, TODAY, { name: 'practice', songId: 'prog-folk' });
    expect(elsewhere).toMatchObject({ current: null, finished: false });
    expect(elsewhere?.next?.kind).toBe('new');
  });

  it('after the last item: finished on a plan screen, nothing on any other screen', () => {
    const p: Profile = {
      ...base,
      today: { ...plan, done: ['warmup'] },
      sessions: [...base.sessions, session(PATH(1), at(TODAY)), session('someone-you-loved-chords', at(TODAY, 11)), session('prog-pop-axis', at(TODAY, 12))],
    };
    expect(planFlow(p, FIXTURE_CATALOG, TODAY, { name: 'practice', songId: 'prog-pop-axis' })).toMatchObject({ next: null, finished: true });
    expect(planFlow(p, FIXTURE_CATALOG, TODAY, { name: 'practice', songId: 'prog-folk' })).toBeNull();
  });

  it('sameTarget matches by screen kind and its song or lesson', () => {
    expect(sameTarget({ name: 'practice', songId: 'a' }, { name: 'practice', songId: 'a' })).toBe(true);
    expect(sameTarget({ name: 'practice', songId: 'a' }, { name: 'memory', songId: 'a' })).toBe(false);
    expect(sameTarget({ name: 'lesson', courseId: 'c', lessonId: 'l' }, { name: 'lesson', lessonId: 'l' })).toBe(true);
    expect(sameTarget({ name: 'recap' }, { name: 'recap' })).toBe(true);
  });

  it('the practice nudge: the whole session outside the plan, the item\'s minutes (and the next item) inside it', () => {
    expect(practiceNudge(10, null, null)).toEqual({ minutes: 10, text: "That's your 10 minutes — and that last time through was lovely. End on a high?" });
    const song = item(plan, 'song');
    const high = item(plan, 'high');
    expect(practiceNudge(10, song, high)).toEqual({ minutes: 3, text: "That's your 3 minutes on this one — and that last time through was lovely. Ready for The Pop Axis loop?" });
    expect(practiceNudge(10, high, null)).toEqual({ minutes: 2, text: "That's your 2 minutes on this one — and that last time through was lovely. End on a high?" });
  });

  it('every kind has a plain label', () => {
    expect(KIND_LABEL).toEqual({ warmup: 'Warm up', new: 'Something new', song: 'Your song', high: 'End on a high' });
  });
});
