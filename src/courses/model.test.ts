import { describe, it, expect } from 'vitest';
import type { CourseProgress, LessonRecord, Profile, SessionStats, SessionSummary } from '../core/types';
import { LEARNING_PATH } from '../core/curriculum';
import {
  checkOutcome,
  estimateLevel,
  goalLine,
  inSeason,
  isLessonDone,
  isProbablyKnown,
  lessonCheckOutcome,
  lessonScore,
  lessonState,
  missingCardKeys,
  nextLessonAfter,
  offerQuickCheck,
  orderCourses,
  practiceHands,
  practicePassed,
  practiceStart,
  recapDue,
  recapTwins,
  recommendedCourse,
  recommendedStart,
  summarizeCourse,
  type PlayerLevel,
} from './model';
import { FIXTURE_CAROLS, FIXTURE_CATALOG, FIXTURE_FIRST_STEPS, fixtureProfile } from './testFixtures';
import type { Lesson, PracticeGoal, PracticeStep } from './types';
import { makeCatalog } from './catalog';

const TODAY = '2026-11-20';
const rec = (extra: Partial<LessonRecord> = {}): LessonRecord => ({ done: '2026-11-01', score: 0.9, attempts: 1, ...extra });
const course = (extra: Partial<CourseProgress> = {}): CourseProgress => ({ startedAt: '2026-11-01', lastActive: '2026-11-19', checks: {}, ...extra });
const lvl = (level: 1 | 2 | 3, beginner = false): PlayerLevel => ({ level, beginner, reasons: [] });
const lesson = (id: string): Lesson => FIXTURE_CATALOG.findLesson(id)!.lesson;
const FS_IDS = ['fs-fx-hello', 'fs-fx-c-chord', 'fs-fx-loop', 'fs-fx-ear'];

function stats(s: Partial<SessionStats> = {}): SessionStats {
  return { stepsTotal: 24, stepsHit: 22, wrongNotes: 1, timingErrorsMs: [], transitions: [], accuracy: 0.9, velocityStdDev: 5, durationMs: 60_000, ...s };
}
function summary(s: Partial<SessionSummary> = {}, st: Partial<SessionStats> = {}): SessionSummary {
  return {
    id: 's',
    songId: 'course-x--pr1',
    styleId: 'whole',
    mode: 'playalong',
    handsMode: 'right',
    tempoFactor: 0.8,
    guideLevel: 1,
    startedAt: '2026-11-20T10:00:00.000Z',
    stats: stats(st),
    ...s,
  };
}

/** A catalog with many lessons at a given level, for the doneAt rules. */
function bigCatalog(level: 1 | 2 | 3, n: number) {
  const base = FIXTURE_FIRST_STEPS.units[0].lessons[0];
  const lessons = Array.from({ length: n }, (_, i) => ({ ...base, id: `bg-l${i}`, level }));
  return makeCatalog([{ ...FIXTURE_FIRST_STEPS, id: 'big', units: [{ id: 'bg-u', title: 'U', summary: 'S', lessons }] }]);
}

describe('estimateLevel', () => {
  it('a fresh profile is a level-1 beginner with no reasons', () => {
    expect(estimateLevel(fixtureProfile(), FIXTURE_CATALOG)).toEqual({ level: 1, beginner: true, reasons: [] });
  });

  it('level 2 from path steps, chords, mastered styles or level-2 lessons', () => {
    const path6 = LEARNING_PATH.slice(0, 6).map((s) => s.id);
    expect(estimateLevel(fixtureProfile({ pathCompleted: path6 }), FIXTURE_CATALOG).level).toBe(2);
    expect(estimateLevel(fixtureProfile({ pathCompleted: [...path6.slice(0, 5), 'not-a-step'] }), FIXTURE_CATALOG).level).toBe(1);
    expect(estimateLevel(fixtureProfile({ chordsKnown: ['C', 'G', 'Am', 'F', 'Dm', 'Em'] }), FIXTURE_CATALOG).level).toBe(2);
    expect(estimateLevel(fixtureProfile({ patternMastery: { whole: 0.7, pulse: 0.8, bogus: 1 } }), FIXTURE_CATALOG).level).toBe(2);
    expect(estimateLevel(fixtureProfile({ patternMastery: { whole: 0.7, bogus: 1 } }), FIXTURE_CATALOG).level).toBe(1);
    const cat = bigCatalog(2, 4);
    const four = Object.fromEntries(['bg-l0', 'bg-l1', 'bg-l2', 'bg-l3'].map((id) => [id, rec()]));
    expect(estimateLevel(fixtureProfile({ lessons: four }), cat).level).toBe(2);
  });

  it('level 3 from 18 path steps, chords + advanced styles, or 6 level-3 lessons', () => {
    const path18 = LEARNING_PATH.slice(0, 18).map((s) => s.id);
    expect(estimateLevel(fixtureProfile({ pathCompleted: path18 }), FIXTURE_CATALOG).level).toBe(3);
    const chords = ['C', 'G', 'Am', 'F', 'Dm', 'Em', 'D', 'A', 'E', 'Bb', 'Eb', 'Gm', 'Cm', 'Fm'];
    expect(estimateLevel(fixtureProfile({ chordsKnown: chords, patternMastery: { arpeggio: 0.8, swing: 0.75 } }), FIXTURE_CATALOG).level).toBe(3);
    expect(estimateLevel(fixtureProfile({ chordsKnown: chords, patternMastery: { whole: 0.8, pulse: 0.75 } }), FIXTURE_CATALOG).level).toBe(2);
    const cat = bigCatalog(3, 6);
    const six = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`bg-l${i}`, rec()]));
    expect(estimateLevel(fixtureProfile({ lessons: six }), cat).level).toBe(3);
  });

  it('lessons tested out by a Check never raise the level', () => {
    const cat = bigCatalog(3, 6);
    const six = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`bg-l${i}`, rec({ via: 'check', attempts: 0 })]));
    expect(estimateLevel(fixtureProfile({ lessons: six }), cat).level).toBe(1);
    const screen = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`bg-l${i}`, rec({ via: 'screen' })]));
    expect(estimateLevel(fixtureProfile({ lessons: screen }), cat).level).toBe(3);
  });

  it('beginner flag: level 1, < 3 path steps, < 5 sessions, First Steps not all done', () => {
    const path2 = LEARNING_PATH.slice(0, 2).map((s) => s.id);
    expect(estimateLevel(fixtureProfile({ pathCompleted: path2 }), FIXTURE_CATALOG).beginner).toBe(true);
    const path3 = LEARNING_PATH.slice(0, 3).map((s) => s.id);
    expect(estimateLevel(fixtureProfile({ pathCompleted: path3 }), FIXTURE_CATALOG).beginner).toBe(false);
    const sessions = Array.from({ length: 5 }, (_, i) => summary({ id: `s${i}` }));
    expect(estimateLevel(fixtureProfile({ sessions }), FIXTURE_CATALOG).beginner).toBe(false);
    const allFs = Object.fromEntries(FS_IDS.map((id) => [id, rec()]));
    expect(estimateLevel(fixtureProfile({ lessons: allFs }), FIXTURE_CATALOG)).toMatchObject({ level: 1, beginner: false });
  });

  it('reasons are short, pluralised and at most 3', () => {
    const p = fixtureProfile({
      pathCompleted: LEARNING_PATH.slice(0, 7).map((s) => s.id),
      chordsKnown: ['C'],
      patternMastery: { whole: 0.9 },
      lessons: { 'fs-fx-hello': rec() },
    });
    expect(estimateLevel(p, FIXTURE_CATALOG).reasons).toEqual([
      "You've finished 7 learning-path steps",
      'You know 1 chord',
      "You're comfortable with 1 accompaniment style",
    ]);
  });
});

describe('knownIf, recommendedStart, lessonState', () => {
  it('isProbablyKnown needs every listed condition', () => {
    expect(isProbablyKnown(lesson('fs-fx-c-chord'), fixtureProfile())).toBe(false);
    expect(isProbablyKnown(lesson('fs-fx-c-chord'), fixtureProfile({ chordsKnown: ['C'] }))).toBe(true);
    expect(isProbablyKnown(lesson('fs-fx-loop'), fixtureProfile({ pathCompleted: ['pop-whole-c'] }))).toBe(true);
    expect(isProbablyKnown(lesson('xm-fx-three'), fixtureProfile({ patternMastery: { waltz: 0.79 } }))).toBe(false);
    expect(isProbablyKnown(lesson('xm-fx-three'), fixtureProfile({ patternMastery: { waltz: 0.8 } }))).toBe(true);
    expect(isProbablyKnown(lesson('fs-fx-hello'), fixtureProfile({ chordsKnown: ['C'] }))).toBe(false); // no knownIf
  });

  it('a new course starts at the first lesson', () => {
    expect(recommendedStart(FIXTURE_FIRST_STEPS, fixtureProfile())).toEqual({ lessonId: 'fs-fx-hello', reason: 'new' });
  });

  it('knownIf skips leading lessons only (never the level)', () => {
    // fs-fx-hello has no knownIf, so it is still first.
    expect(recommendedStart(FIXTURE_FIRST_STEPS, fixtureProfile({ chordsKnown: ['C'] }))?.lessonId).toBe('fs-fx-hello');
    // In carols, xm-fx-four has no knownIf either.
    const carols = { ...FIXTURE_CAROLS, units: [FIXTURE_CAROLS.units[1], FIXTURE_CAROLS.units[0]] };
    expect(recommendedStart(carols, fixtureProfile({ patternMastery: { waltz: 0.9 } }))).toEqual({ lessonId: 'xm-fx-four', reason: 'known-skipped' });
    // Every lesson probably known → the first lesson.
    const known = { ...FIXTURE_CAROLS, units: [FIXTURE_CAROLS.units[1]] };
    expect(recommendedStart(known, fixtureProfile({ patternMastery: { waltz: 0.9 } }))).toEqual({ lessonId: 'xm-fx-three', reason: 'new' });
  });

  it('the level never moves the start', () => {
    const expert = fixtureProfile({ pathCompleted: LEARNING_PATH.map((s) => s.id), sessions: [] });
    expect(estimateLevel(expert, FIXTURE_CATALOG).level).toBe(3);
    expect(recommendedStart(FIXTURE_FIRST_STEPS, expert)).toEqual({ lessonId: 'fs-fx-hello', reason: 'new' });
  });

  it('current wins, then placement (wrapping), then next, then remaining', () => {
    const current = fixtureProfile({ courses: { 'first-steps': course({ current: { lessonId: 'fs-fx-loop', stepId: 'pr1', results: {} } }) } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, current)).toEqual({ lessonId: 'fs-fx-loop', reason: 'current' });
    const stale = fixtureProfile({ courses: { 'first-steps': course({ current: { lessonId: 'xm-fx-four', stepId: 'r1', results: {} } }) } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, stale)?.reason).toBe('new');

    const placed = fixtureProfile({ courses: { 'first-steps': course({ placement: 'fs-fx-loop' }) }, lessons: { 'fs-fx-loop': rec() } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, placed)).toEqual({ lessonId: 'fs-fx-ear', reason: 'placement' });
    const wrap = fixtureProfile({
      courses: { 'first-steps': course({ placement: 'fs-fx-loop' }) },
      lessons: { 'fs-fx-loop': rec(), 'fs-fx-ear': rec() },
    });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, wrap)).toEqual({ lessonId: 'fs-fx-hello', reason: 'placement' });

    const next = fixtureProfile({ lessons: { 'fs-fx-hello': rec(), 'fs-fx-c-chord': rec() } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, next)).toEqual({ lessonId: 'fs-fx-loop', reason: 'next' });
    const remaining = fixtureProfile({ lessons: { 'fs-fx-ear': rec() } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, remaining)).toEqual({ lessonId: 'fs-fx-hello', reason: 'remaining' });
    const all = fixtureProfile({ lessons: Object.fromEntries(FS_IDS.map((id) => [id, rec()])) });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, all)).toBeNull();
  });

  it('an unfinished replay of a done lesson never takes over the recommendation', () => {
    const replay = fixtureProfile({
      lessons: { 'fs-fx-hello': rec() },
      courses: { 'first-steps': course({ current: { lessonId: 'fs-fx-hello', stepId: 'p1', results: {} } }) },
    });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, replay)).toEqual({ lessonId: 'fs-fx-c-chord', reason: 'next' });
    // Every lesson done and a replay open: still nothing to recommend.
    const all = fixtureProfile({
      lessons: Object.fromEntries(FS_IDS.map((id) => [id, rec()])),
      courses: { 'first-steps': course({ current: { lessonId: 'fs-fx-loop', stepId: 'r1', results: {} } }) },
    });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, all)).toBeNull();
  });

  it('after the first done lesson, next and placement still skip probably-known lessons', () => {
    // fs-fx-c-chord is probably known (C), so the next one is fs-fx-loop.
    const next = fixtureProfile({ chordsKnown: ['C'], lessons: { 'fs-fx-hello': rec() } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, next)).toEqual({ lessonId: 'fs-fx-loop', reason: 'next' });
    expect(lessonState(FIXTURE_FIRST_STEPS, lesson('fs-fx-c-chord'), next, 'fs-fx-loop')).toBe('known');
    const both = fixtureProfile({ chordsKnown: ['C'], pathCompleted: ['pop-whole-c'], lessons: { 'fs-fx-hello': rec() } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, both)).toEqual({ lessonId: 'fs-fx-ear', reason: 'next' });
    // Only probably-known lessons left: fall back to them.
    const left = fixtureProfile({ chordsKnown: ['C'], pathCompleted: ['pop-whole-c'], lessons: { 'fs-fx-hello': rec(), 'fs-fx-ear': rec() } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, left)).toEqual({ lessonId: 'fs-fx-c-chord', reason: 'remaining' });
    const placed = fixtureProfile({ chordsKnown: ['C'], courses: { 'first-steps': course({ placement: 'fs-fx-c-chord' }) } });
    expect(recommendedStart(FIXTURE_FIRST_STEPS, placed)).toEqual({ lessonId: 'fs-fx-loop', reason: 'placement' });
  });

  it('lessonState: done → current → recommended → known → open', () => {
    const p = fixtureProfile({
      chordsKnown: ['C'],
      lessons: { 'fs-fx-hello': rec() },
      courses: { 'first-steps': course({ current: { lessonId: 'fs-fx-hello', stepId: 'r1', results: {} } }) },
    });
    expect(lessonState(FIXTURE_FIRST_STEPS, lesson('fs-fx-hello'), p, 'fs-fx-hello')).toBe('done');
    const q = fixtureProfile({ chordsKnown: ['C'], courses: { 'first-steps': course({ current: { lessonId: 'fs-fx-c-chord', stepId: 'r1', results: {} } }) } });
    expect(lessonState(FIXTURE_FIRST_STEPS, lesson('fs-fx-c-chord'), q, 'fs-fx-c-chord')).toBe('current');
    const r = fixtureProfile({ chordsKnown: ['C'] });
    expect(lessonState(FIXTURE_FIRST_STEPS, lesson('fs-fx-c-chord'), r, 'fs-fx-c-chord')).toBe('recommended');
    expect(lessonState(FIXTURE_FIRST_STEPS, lesson('fs-fx-c-chord'), r, 'fs-fx-hello')).toBe('known');
    expect(lessonState(FIXTURE_FIRST_STEPS, lesson('fs-fx-ear'), r, 'fs-fx-hello')).toBe('open');
  });

  it('offerQuickCheck: not done, and below the level or probably known', () => {
    expect(offerQuickCheck(lesson('fs-fx-hello'), fixtureProfile(), lvl(1))).toBe(false);
    expect(offerQuickCheck(lesson('fs-fx-hello'), fixtureProfile(), lvl(2))).toBe(true);
    expect(offerQuickCheck(lesson('fs-fx-hello'), fixtureProfile({ lessons: { 'fs-fx-hello': rec() } }), lvl(2))).toBe(false);
    expect(offerQuickCheck(lesson('fs-fx-c-chord'), fixtureProfile({ chordsKnown: ['C'] }), lvl(1))).toBe(true);
    expect(offerQuickCheck(lesson('xm-fx-three'), fixtureProfile(), lvl(3))).toBe(false);
  });

  it('nextLessonAfter crosses units', () => {
    expect(nextLessonAfter(FIXTURE_FIRST_STEPS, 'fs-fx-c-chord')?.id).toBe('fs-fx-loop');
    expect(nextLessonAfter(FIXTURE_FIRST_STEPS, 'fs-fx-ear')).toBeNull();
    expect(nextLessonAfter(FIXTURE_FIRST_STEPS, 'nope')).toBeNull();
    expect(isLessonDone(fixtureProfile({ lessons: { a: rec() } }), 'a')).toBe(true);
  });
});

describe('courses: season, fit, summary, order', () => {
  it('inSeason is inclusive and wraps the year end', () => {
    const s = { from: '11-15', to: '01-06' };
    expect(inSeason(s, '2026-12-31')).toBe(true);
    expect(inSeason(s, '2027-01-06')).toBe(true);
    expect(inSeason(s, '2026-11-15')).toBe(true);
    expect(inSeason(s, '2026-11-14')).toBe(false);
    expect(inSeason(s, '2027-01-07')).toBe(false);
    expect(inSeason({ from: '06-01', to: '06-30' }, '2026-06-15')).toBe(true);
    expect(inSeason({ from: '06-01', to: '06-30' }, '2026-07-01')).toBe(false);
    expect(inSeason(undefined, '2026-07-01')).toBe(true);
  });

  it('summarizeCourse: progress, level span, fit, season and due cards', () => {
    const p = fixtureProfile({
      lessons: { 'fs-fx-hello': rec() },
      courses: { 'first-steps': course() },
      recap: {
        'fs-fx-hello:q1': { box: 1, due: '2026-11-19', lapses: 0, reviews: 0 },
        'fs-fx-c-chord:c1': { box: 1, due: '2026-11-25', lapses: 0, reviews: 0 },
        'xm-fx-four:q1': { box: 1, due: '2026-11-01', lapses: 0, reviews: 0 },
      },
    });
    expect(summarizeCourse(FIXTURE_FIRST_STEPS, p, lvl(1), TODAY, FIXTURE_CATALOG)).toEqual({
      courseId: 'first-steps',
      done: 1,
      total: 4,
      fraction: 0.25,
      levels: [1, 1],
      fit: 'fit',
      inSeason: true,
      started: true,
      recommendedLessonId: 'fs-fx-c-chord',
      dueCards: 1,
    });
    expect(summarizeCourse(FIXTURE_FIRST_STEPS, p, lvl(2), TODAY, FIXTURE_CATALOG).fit).toBe('review');
    const carols = summarizeCourse(FIXTURE_CAROLS, p, lvl(1), '2026-07-01', FIXTURE_CATALOG);
    expect(carols).toMatchObject({ levels: [2, 3], fit: 'stretch', inSeason: false, started: false });
  });

  it('summarizeCourse: a fit by level is "after" while its first lesson\'s helpful-first lessons are not done', () => {
    // The carols start with xm-fx-four, which points to First Steps' fs-fx-loop.
    const before = summarizeCourse(FIXTURE_CAROLS, fixtureProfile({}), lvl(2), TODAY, FIXTURE_CATALOG);
    expect(before).toMatchObject({ fit: 'after', afterCourseId: 'first-steps' });
    const after = summarizeCourse(FIXTURE_CAROLS, fixtureProfile({ lessons: { 'fs-fx-loop': rec() } }), lvl(2), TODAY, FIXTURE_CATALOG);
    expect(after.fit).toBe('fit');
    expect(after.afterCourseId).toBeUndefined();
    // Out of level stays out of level: stretch and review are not turned into "after".
    expect(summarizeCourse(FIXTURE_CAROLS, fixtureProfile({}), lvl(1), TODAY, FIXTURE_CATALOG).fit).toBe('stretch');
  });

  it('orderCourses: beginner First Steps, recent, in season, fit, review, complete, out of season', () => {
    const big = makeCatalog([
      { ...FIXTURE_CAROLS, id: 'carols-a', units: FIXTURE_CAROLS.units.map((u) => ({ ...u, id: `a-${u.id}`, lessons: u.lessons.map((l) => ({ ...l, id: `a-${l.id}` })) })) },
      { ...FIXTURE_FIRST_STEPS, id: 'review-me', season: undefined, units: [{ id: 'rv-u', title: 'U', summary: 'S', lessons: [{ ...lesson('fs-fx-hello'), id: 'rv-l' }] }] },
      { ...FIXTURE_FIRST_STEPS, id: 'done-me', units: [{ id: 'dn-u', title: 'U', summary: 'S', lessons: [{ ...lesson('fs-fx-hello'), id: 'dn-l', level: 2 }] }] },
      { ...FIXTURE_FIRST_STEPS, id: 'fit-me', units: [{ id: 'ft-u', title: 'U', summary: 'S', lessons: [{ ...lesson('fs-fx-hello'), id: 'ft-l', level: 2 }] }] },
      { ...FIXTURE_FIRST_STEPS, id: 'recent', units: [{ id: 'rc-u', title: 'U', summary: 'S', lessons: [{ ...lesson('fs-fx-hello'), id: 'rc-l', level: 3 }] }] },
      FIXTURE_FIRST_STEPS,
    ]);
    const p = fixtureProfile({ lessons: { 'dn-l': rec() }, courses: { recent: course({ lastActive: '2026-11-01' }) } });
    const ids = (today: string, level: PlayerLevel) => orderCourses(big, p, level, today).map((c) => c.id);
    expect(ids(TODAY, lvl(2))).toEqual(['recent', 'carols-a', 'fit-me', 'review-me', 'first-steps', 'done-me']);
    expect(ids(TODAY, lvl(1, true))).toEqual(['first-steps', 'recent', 'carols-a', 'review-me', 'fit-me', 'done-me']);
    expect(ids('2027-07-01', lvl(2))).toEqual(['fit-me', 'review-me', 'recent', 'first-steps', 'done-me', 'carols-a']);
    // Recent ones sort by lastActive desc.
    const two = fixtureProfile({ courses: { 'review-me': course({ lastActive: '2026-11-10' }), 'fit-me': course({ lastActive: '2026-11-18' }) } });
    expect(orderCourses(big, two, lvl(2), TODAY).map((c) => c.id).slice(0, 2)).toEqual(['fit-me', 'review-me']);
  });

  it('recommendedCourse: first not complete in that order, else the first', () => {
    const p = fixtureProfile();
    expect(recommendedCourse(FIXTURE_CATALOG, p, lvl(1, true), TODAY)).toBe('first-steps');
    const fsDone = fixtureProfile({ lessons: Object.fromEntries(FS_IDS.map((id) => [id, rec()])) });
    expect(recommendedCourse(FIXTURE_CATALOG, fsDone, lvl(2), TODAY)).toBe('christmas-carols');
    const allDone = fixtureProfile({ lessons: Object.fromEntries(FIXTURE_CATALOG.allLessons().map((r) => [r.lesson.id, rec()])) });
    expect(recommendedCourse(FIXTURE_CATALOG, allDone, lvl(2), TODAY)).toBe('christmas-carols');
    expect(recommendedCourse(makeCatalog([]), p, lvl(1), TODAY)).toBe('');
  });
});

describe('scores and checks', () => {
  it('lessonScore: mean of scored steps; optional without result left out; missing required = 0', () => {
    const loop = lesson('fs-fx-loop'); // r1, pr1, pr2 (optional)
    expect(lessonScore(loop, { pr1: 0.9 })).toBe(0.9);
    expect(lessonScore(loop, { pr1: 0.9, pr2: 0.5 })).toBe(0.7);
    expect(lessonScore(loop, {})).toBe(0);
    const chord = lesson('fs-fx-c-chord'); // r1, p1, p2, q1
    expect(lessonScore(chord, { p1: 1, p2: 0.7, q1: 0.5 })).toBe(0.73);
    expect(lessonScore(chord, { p1: 1 })).toBe(0.33);
    const readOnly: Lesson = { ...chord, steps: [chord.steps[0]] };
    expect(lessonScore(readOnly, {})).toBe(1);
  });

  it('checkOutcome: mean score, pass threshold, lessons with card keys, next-unit placement', () => {
    const unit = FIXTURE_FIRST_STEPS.units[0];
    const out = checkOutcome(FIXTURE_FIRST_STEPS, unit, [1, 0.5], FIXTURE_CATALOG);
    expect(out).toEqual({
      score: 0.75,
      passed: false,
      lessons: [
        { lessonId: 'fs-fx-hello', cardKeys: ['fs-fx-hello:q1'] },
        { lessonId: 'fs-fx-c-chord', cardKeys: ['fs-fx-c-chord:c1', 'fs-fx-c-chord:c2'] },
      ],
      placement: 'fs-fx-loop',
    });
    expect(checkOutcome(FIXTURE_FIRST_STEPS, unit, [1, 1], FIXTURE_CATALOG).passed).toBe(true);
    const last = FIXTURE_CAROLS.units[1]; // pass 0.5, no next unit
    expect(checkOutcome(FIXTURE_CAROLS, last, [1, 0], FIXTURE_CATALOG)).toMatchObject({ score: 0.5, passed: true, placement: null });
  });

  it('lessonCheckOutcome: right / total, pass only when all right', () => {
    const l = lesson('fs-fx-c-chord');
    expect(lessonCheckOutcome(l, [true, true])).toEqual({ score: 1, passed: true });
    expect(lessonCheckOutcome(l, [true, false])).toEqual({ score: 0.5, passed: false });
    expect(lessonCheckOutcome(l, [])).toEqual({ score: 0, passed: false });
  });
});

describe('practice steps', () => {
  const goal: PracticeGoal = { accuracy: 0.8 };
  const midi = { midi: true };
  const screen = { midi: false };

  it('practiceStart: base tempo, guide and mode by level', () => {
    expect(practiceStart(goal, 1, midi)).toEqual({ mode: 'wait', tempoFactor: 0.6, guideLevel: 0 });
    expect(practiceStart(goal, 2, midi)).toEqual({ mode: 'playalong', tempoFactor: 0.7, guideLevel: 1 });
    expect(practiceStart(goal, 3, midi)).toEqual({ mode: 'playalong', tempoFactor: 0.85, guideLevel: 2 });
    expect(practiceStart({ ...goal, mode: 'playalong', minTempo: 0.7, minGuideLevel: 1 }, 1, midi)).toEqual({ mode: 'playalong', tempoFactor: 0.7, guideLevel: 1 });
    expect(practiceStart({ ...goal, mode: 'wait' }, 3, midi).mode).toBe('wait');
  });

  it('practiceStart: no MIDI always starts in Wait for me', () => {
    expect(practiceStart({ ...goal, mode: 'playalong' }, 3, screen).mode).toBe('wait');
    expect(practiceStart(goal, 2, screen).mode).toBe('wait');
  });

  it('practiceStart: a failed attempt slows down and adds help, within the goal; a pass keeps settings', () => {
    const settings = { mode: 'playalong' as const, tempoFactor: 0.7, guideLevel: 2 as const };
    expect(practiceStart(goal, 2, midi, { passed: false, settings })).toEqual({ mode: 'playalong', tempoFactor: 0.65, guideLevel: 1 });
    expect(practiceStart({ ...goal, minTempo: 0.7, minGuideLevel: 2 }, 2, midi, { passed: false, settings })).toEqual({
      mode: 'playalong',
      tempoFactor: 0.7,
      guideLevel: 2,
    });
    expect(practiceStart(goal, 2, midi, { passed: false, settings: { mode: 'wait', tempoFactor: 0.5, guideLevel: 0 } })).toEqual({
      mode: 'wait',
      tempoFactor: 0.5,
      guideLevel: 0,
    });
    expect(practiceStart(goal, 2, midi, { passed: true, settings })).toEqual(settings);
    expect(practiceStart({ ...goal, minTempo: 1.2 }, 1, midi).tempoFactor).toBe(1);
  });

  it('practicePassed: passes, and each hint in order', () => {
    const g: PracticeGoal = { accuracy: 0.8, mode: 'playalong', minTempo: 0.7, minGuideLevel: 1 };
    expect(practicePassed(g, summary(), midi)).toEqual({ passed: true, waived: false, touchWaived: false });
    expect(practicePassed(g, summary({}, { stepsTotal: 15 }), midi).hint).toBe('Keep going a little longer — play the loop through.');
    expect(practicePassed(g, summary({}, { durationMs: 10_000 }), midi).hint).toBe('Keep going a little longer — play the loop through.');
    expect(practicePassed(g, summary({}, { accuracy: 0.76 }), midi)).toEqual({ passed: false, waived: false, touchWaived: false, hint: 'Nearly — 76% of chords. Try a little slower.' });
    expect(practicePassed(g, summary({ guideLevel: 0 }), midi).hint).toBe("Turn the guide down to 'Chord changes' or less.");
    expect(practicePassed(g, summary({ mode: 'wait' }), midi).hint).toBe('This one passes in Play along mode.');
    expect(practicePassed(g, summary({ tempoFactor: 0.65 }), midi).hint).toBe('Try it at 70% speed or faster.');
    expect(practicePassed({ accuracy: 0.8, mode: 'wait' }, summary({ mode: 'playalong' }), midi).hint).toBe('This one passes in Wait for me mode.');
  });

  it('practicePassed: without MIDI, mode and tempo are waived (accuracy and length still count)', () => {
    const g: PracticeGoal = { accuracy: 0.8, mode: 'playalong', minTempo: 0.7 };
    expect(practicePassed(g, summary({ mode: 'wait', tempoFactor: 0.5 }), screen)).toEqual({ passed: true, waived: true, touchWaived: false });
    expect(practicePassed(g, summary({ mode: 'wait' }, { accuracy: 0.5 }), screen)).toMatchObject({ passed: false, waived: true });
    expect(practicePassed(g, summary({}, { stepsTotal: 12 }), screen).passed).toBe(false);
    expect(practicePassed({ accuracy: 0.8 }, summary(), screen)).toEqual({ passed: true, waived: false, touchWaived: false });
    expect(practicePassed({ accuracy: 0.8 }, summary(), screen, 'both')).toEqual({ passed: true, waived: true, touchWaived: false });
    expect(practicePassed({ accuracy: 0.8 }, summary(), screen, 'right')).toEqual({ passed: true, waived: false, touchWaived: false });
    expect(practicePassed({ accuracy: 0.8 }, summary(), midi, 'both')).toEqual({ passed: true, waived: false, touchWaived: false });
  });

  it('practiceHands: both falls back to the right hand without MIDI', () => {
    const step = FIXTURE_FIRST_STEPS.units[1].lessons[0].steps[2] as PracticeStep;
    expect(step.hands).toBe('both');
    expect(practiceHands(step, midi)).toBe('both');
    expect(practiceHands(step, screen)).toBe('right');
    expect(practiceHands({ ...step, hands: 'left' }, screen)).toBe('left');
  });

  it('goalLine', () => {
    const g: PracticeGoal = { accuracy: 0.8, mode: 'playalong', minTempo: 0.7 };
    expect(goalLine(g, midi)).toBe('Pass: 80% of chords · Play along · at least 70% speed');
    expect(goalLine(g, screen)).toBe('Pass: 80% of chords (on-screen keys: Wait for me is fine)');
    expect(goalLine({ accuracy: 0.75 }, screen)).toBe('Pass: 75% of chords');
    expect(goalLine({ accuracy: 0.75, minGuideLevel: 4 }, midi)).toBe("Pass: 75% of chords · guide 'No lights' or less");
  });
});

describe('recap helpers', () => {
  const p: Profile = fixtureProfile({
    lessons: { 'fs-fx-hello': rec(), 'fs-fx-c-chord': rec(), 'gone-lesson': rec() },
    recap: {
      'fs-fx-hello:q1': { box: 1, due: '2026-11-19', lapses: 0, reviews: 0 },
      'xm-fx-four:q1': { box: 2, due: '2026-11-18', lapses: 0, reviews: 0 },
      'gone-lesson:x': { box: 1, due: '2026-11-01', lapses: 0, reviews: 0 },
      'fs-fx-c-chord:old-card': { box: 1, due: '2026-11-01', lapses: 0, reviews: 0 },
    },
  });

  it('recapDue keeps only known cards, optionally per course', () => {
    expect(recapDue(p, FIXTURE_CATALOG, TODAY)).toEqual(['xm-fx-four:q1', 'fs-fx-hello:q1']);
    expect(recapDue(p, FIXTURE_CATALOG, TODAY, 'first-steps')).toEqual(['fs-fx-hello:q1']);
    expect(recapDue(p, FIXTURE_CATALOG, '2026-11-17')).toEqual([]);
  });

  it('recapDue, dueCards and recapTwins count same-content cards once, like a recap session', () => {
    const four = lesson('xm-fx-four');
    const twinCourse = {
      ...FIXTURE_CAROLS,
      units: [{ ...FIXTURE_CAROLS.units[0], lessons: [{ ...four, id: 'xm-fx-twin', recap: [{ id: 'd1', kind: 'drill' as const, gen: { gen: 'high-low' as const } }] }] }],
    };
    const catalog = makeCatalog([FIXTURE_FIRST_STEPS, twinCourse]);
    const due = { box: 1, due: '2026-11-19', lapses: 0, reviews: 0 };
    const q = fixtureProfile({ recap: { 'fs-fx-ear:d1': due, 'xm-fx-twin:d1': { ...due, due: '2026-11-18' }, 'fs-fx-loop:d1': due } });
    expect(recapDue(q, catalog, TODAY)).toEqual(['xm-fx-twin:d1', 'fs-fx-loop:d1']);
    expect(recapTwins('xm-fx-twin:d1', q, catalog, TODAY)).toEqual(['fs-fx-ear:d1']);
    expect(recapTwins('fs-fx-loop:d1', q, catalog, TODAY)).toEqual([]);
    // Per course, each course still has its own card.
    expect(recapDue(q, catalog, TODAY, 'first-steps')).toEqual(['fs-fx-ear:d1', 'fs-fx-loop:d1']);
    expect(summarizeCourse(FIXTURE_FIRST_STEPS, q, lvl(1), TODAY, catalog).dueCards).toBe(2);
    // A twin that is not due yet is not touched.
    const later = fixtureProfile({ recap: { 'fs-fx-ear:d1': due, 'xm-fx-twin:d1': { ...due, due: '2026-11-25' } } });
    expect(recapTwins('fs-fx-ear:d1', later, catalog, TODAY)).toEqual([]);
  });

  it('missingCardKeys lists cards of done lessons without a recap entry', () => {
    expect(missingCardKeys(p, FIXTURE_CATALOG)).toEqual(['fs-fx-c-chord:c1', 'fs-fx-c-chord:c2']);
    expect(missingCardKeys(fixtureProfile(), FIXTURE_CATALOG)).toEqual([]);
  });
});

describe('practice steps: pedal and touch goals', () => {
  const midi = { midi: true };
  const screen = { midi: false };
  const g = (mean: number, sd = 4, n = 8) => ({ mean, sd, n });
  const pedal = (clean: number, blurred: number, dry: number) => ({ changes: clean + blurred + dry, clean, blurred, dry, blurredTransitions: [] });

  it('pedal clean: judged with or without a piano (the virtual pedal counts)', () => {
    const goal: PracticeGoal = { accuracy: 0.7, pedal: { clean: 0.6 } };
    for (const ctx of [midi, screen]) {
      expect(practicePassed(goal, summary({}, { pedal: pedal(5, 2, 0) }), ctx)).toEqual({ passed: true, waived: false, touchWaived: false });
      expect(practicePassed(goal, summary({}, { pedal: pedal(4, 3, 0) }), ctx)).toEqual({
        passed: false, waived: false, touchWaived: false,
        hint: 'Nearly — 4 of 7 pedal changes were clean. Lift just as you play each new chord, then press again.',
      });
      expect(practicePassed(goal, summary(), ctx).hint).toMatch(/This one is about the pedal.*Space or V/);
    }
    expect(practicePassed(goal, summary({}, { pedal: pedal(2, 0, 0) }), midi).hint).toMatch(/Keep going a little longer/);
    // Exactly at the goal passes (3 of 5 = 60%).
    expect(practicePassed(goal, summary({}, { pedal: pedal(3, 2, 0) }), midi).passed).toBe(true);
  });

  it('pedal dry: passes untouched, a pedalled change gets a gentle hint', () => {
    const goal: PracticeGoal = { accuracy: 0.7, pedal: 'dry' };
    expect(practicePassed(goal, summary(), screen).passed).toBe(true);
    expect(practicePassed(goal, summary({}, { pedal: pedal(0, 0, 6) }), midi).passed).toBe(true);
    expect(practicePassed(goal, summary({}, { pedal: pedal(1, 1, 4) }), midi).hint).toMatch(/Leave the pedal alone/);
  });

  it('accuracy still comes first', () => {
    const goal: PracticeGoal = { accuracy: 0.8, pedal: { clean: 0.6 } };
    expect(practicePassed(goal, summary({}, { accuracy: 0.5, pedal: pedal(0, 7, 0) }), midi).hint).toMatch(/50% of chords/);
  });

  it('touch lean: the accented beats lead by enough, in the words of the style', () => {
    const goal: PracticeGoal = { accuracy: 0.8, touch: 'lean' };
    const waltz = (touch: SessionStats['touch']) => summary({ styleId: 'waltz', handsMode: 'both' }, { touch });
    expect(practicePassed(goal, waltz({ accent: g(90), other: g(70) }), midi)).toEqual({ passed: true, waived: false, touchWaived: false });
    expect(practicePassed(goal, waltz({ accent: g(72), other: g(70) }), midi)).toEqual({
      passed: false, waived: false, touchWaived: false, hint: 'Nearly — beats 2 and 3 were as loud as beat 1. Try them lighter.',
    });
    expect(practicePassed(goal, summary({ styleId: 'pulse' }, { touch: { accent: g(70), other: g(70) } }), midi).hint)
      .toBe('Nearly — beats 2 and 4 were as loud as beats 1 and 3. Try them lighter.');
  });

  it('touch is waived when there is nothing to judge — exactly like mode and tempo without MIDI', () => {
    const goal: PracticeGoal = { accuracy: 0.8, touch: 'lean' };
    // No piano: on-screen keys have no velocity.
    expect(practicePassed(goal, summary({ styleId: 'waltz' }), screen)).toEqual({ passed: true, waived: true, touchWaived: true });
    // A piano that sends one fixed velocity: the session has no touch stats either.
    expect(practicePassed(goal, summary({ styleId: 'waltz' }), midi)).toEqual({ passed: true, waived: true, touchWaived: true });
    // Too few strikes in a group to compare.
    expect(practicePassed(goal, summary({ styleId: 'waltz' }, { touch: { accent: g(90, 4, 2), other: g(60) } }), midi).touchWaived).toBe(true);
    // No touch goal: nothing waived.
    expect(practicePassed({ accuracy: 0.8 }, summary({ styleId: 'waltz' }), midi).touchWaived).toBe(false);
  });

  it('touch bass and even', () => {
    const bass: PracticeGoal = { accuracy: 0.8, touch: 'bass' };
    expect(practicePassed(bass, summary({}, { touch: { left: g(84), right: g(70) } }), midi).passed).toBe(true);
    expect(practicePassed(bass, summary({}, { touch: { left: g(71), right: g(70) } }), midi).hint).toMatch(/the right hand was as loud as the bass/);
    expect(practicePassed(bass, summary({}, { touch: { right: g(70) } }), midi)).toEqual({ passed: true, waived: true, touchWaived: true });
    const even: PracticeGoal = { accuracy: 0.8, touch: 'even' };
    expect(practicePassed(even, summary({}, { touch: { other: g(70, 9, 30) } }), midi).passed).toBe(true);
    expect(practicePassed(even, summary({}, { touch: { other: g(70, 15, 30) } }), midi).hint).toMatch(/same gentle weight/);
  });

  it('pedal is checked before touch, and both can be asked for', () => {
    const goal: PracticeGoal = { accuracy: 0.8, pedal: { clean: 0.7 }, touch: 'lean' };
    const s = (p: ReturnType<typeof pedal>, lean: number) => summary({ styleId: 'pulse' }, { pedal: p, touch: { accent: g(70 + lean), other: g(70) } });
    expect(practicePassed(goal, s(pedal(2, 5, 0), 0), midi).hint).toMatch(/2 of 7 pedal changes/);
    expect(practicePassed(goal, s(pedal(7, 0, 0), 0), midi).hint).toMatch(/as loud as beats 1 and 3/);
    expect(practicePassed(goal, s(pedal(7, 0, 0), 12), midi).passed).toBe(true);
  });

  it('goalLine names the pedal goal always and the touch goal only when it can be checked', () => {
    expect(goalLine({ accuracy: 0.7, pedal: { clean: 0.6 } }, screen)).toBe('Pass: 70% of chords · 60% of pedal changes clean');
    expect(goalLine({ accuracy: 0.7, pedal: 'dry' }, midi)).toBe('Pass: 70% of chords · no pedal');
    expect(goalLine({ accuracy: 0.8, touch: 'lean' }, midi)).toBe('Pass: 80% of chords · the leaning beats clearly firmer');
    expect(goalLine({ accuracy: 0.8, touch: 'bass' }, screen)).toBe('Pass: 80% of chords (touch is checked when a piano is connected)');
  });
});
