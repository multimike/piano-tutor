/**
 * Course logic: player level, where to start, lesson states, course order, scores, Checks and
 * practice-step settings. Pure functions of (content, profile, today); dates are local 'YYYY-MM-DD'.
 *
 * The player level never skips lessons on its own: skipping needs evidence (knownIf, a passed unit
 * Check or a lesson Quick check). The level drives order, fit chips, practice starting settings,
 * the tip pool and offers to skip.
 *
 * Nothing curriculum imports may import this module.
 */
import type { GuideLevel, Profile, SessionStats, SessionSummary } from '../core/types';
import { parseChordSymbol, chordsEqual } from '../core/theory';
import { getStyle, hasStyle, styleFeel } from '../core/patterns';
import { accentWords, isMeaningfulSession } from '../practice/coach';
import { TOUCH_BASS_MIN, TOUCH_LEAN_MIN, TOUCH_MIN_STRIKES } from '../practice/touch';
import { GUIDE_LEVELS } from '../lights/guide';
import { generatorSignature } from './generators';
import { daysBetween, dueKeys, MAX_RECAP_SESSION } from './recap';
import type { Catalog, Course, KnownIf, Lesson, LessonRef, Level, PracticeGoal, PracticeStep, RecapCard, SeasonWindow, Step, Unit } from './types';

// ─── Level ──────────────────────────────────────────────────────────────────

export interface PlayerLevel {
  level: Level;
  beginner: boolean;
  reasons: string[];
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function allLessonsOf(course: Course): Lesson[] {
  return course.units.flatMap((u) => u.lessons);
}

/** Estimate the learner's level from chords, styles and course lessons (not from Checks). */
export function estimateLevel(profile: Profile, catalog: Catalog): PlayerLevel {
  const chords = profile.chordsKnown.length;
  const mastered = Object.entries(profile.patternMastery).filter(([id, m]) => hasStyle(id) && m >= 0.7).map(([id]) => id);
  const advanced = mastered.filter((id) => getStyle(id).difficulty >= 3).length;
  const played = catalog.allLessons().filter((r) => {
    const rec = profile.lessons[r.lesson.id];
    return !!rec && rec.via !== 'check';
  });
  const doneAt = (l: Level): number => played.filter((r) => r.lesson.level >= l).length;

  let level: Level = 1;
  if ((chords >= 14 && advanced >= 2) || doneAt(3) >= 6) level = 3;
  else if (chords >= 6 || mastered.length >= 2 || doneAt(2) >= 4) level = 2;

  const fs = catalog.getCourse('first-steps');
  const fsLessons = fs ? allLessonsOf(fs) : [];
  const allFirstStepsDone = fsLessons.length > 0 && fsLessons.every((l) => isLessonDone(profile, l.id));
  const beginner = level === 1 && profile.sessions.length < 5 && !allFirstStepsDone;

  const reasons: string[] = [];
  if (chords > 0) reasons.push(`You know ${plural(chords, 'chord')}`);
  if (mastered.length > 0) reasons.push(`You're comfortable with ${plural(mastered.length, 'accompaniment style')}`);
  if (played.length > 0) reasons.push(`You've finished ${plural(played.length, 'course lesson')}`);
  return { level, beginner, reasons: reasons.slice(0, 3) };
}

// ─── Lessons ────────────────────────────────────────────────────────────────

function chordKnown(symbol: string, known: readonly string[]): boolean {
  if (known.includes(symbol)) return true;
  let target;
  try {
    target = parseChordSymbol(symbol);
  } catch {
    return false;
  }
  return known.some((k) => {
    try {
      return chordsEqual(parseChordSymbol(k), target);
    } catch {
      return false;
    }
  });
}

/** True when `k` lists at least one condition and every listed condition holds. */
export function knownIfHolds(k: KnownIf | undefined, profile: Profile): boolean {
  if (!k) return false;
  const lists = [k.chords, k.styles, k.lessons];
  if (lists.every((x) => x === undefined || x.length === 0)) return false;
  if (k.chords && !k.chords.every((c) => chordKnown(c, profile.chordsKnown))) return false;
  if (k.styles && !k.styles.every((s) => (profile.patternMastery[s.styleId] ?? 0) >= s.mastery)) return false;
  if (k.lessons && !k.lessons.every((id) => isLessonDone(profile, id))) return false;
  return true;
}

/** "Probably known": the lesson has `knownIf` and every listed condition holds. */
export function isProbablyKnown(lesson: Lesson, profile: Profile): boolean {
  return knownIfHolds(lesson.knownIf, profile);
}

/** A lesson is done when it has a record (played, tested out by a Check, or passed on screen). */
export function isLessonDone(profile: Profile, lessonId: string): boolean {
  return Object.prototype.hasOwnProperty.call(profile.lessons, lessonId);
}

export type StartReason = 'current' | 'placement' | 'new' | 'known-skipped' | 'next' | 'remaining';

/**
 * Where to start in a course (the player level is never an input):
 * 1. the lesson in progress → 'current' — unless that lesson is already done (an unfinished replay
 *    of a finished lesson never takes over the recommendation; its own row offers "Resume");
 * 2. a placement (from a passed unit Check) → first not-done lesson at or after it, wrapping → 'placement';
 * 3. nothing done yet → first lesson neither done nor probably known ('known-skipped' if any were skipped,
 *    else 'new'; if every lesson is probably known, the first lesson, 'new');
 * 4. else the first not-done lesson after the last done one → 'next'; then any not-done → 'remaining';
 *    else null.
 * Rules 2 and 4 prefer lessons that are not probably known (the same evidence rule 3 skips on), and
 * fall back to a probably-known one only when nothing else is left.
 */
export function recommendedStart(course: Course, profile: Profile): { lessonId: string; reason: StartReason } | null {
  const lessons = allLessonsOf(course);
  if (!lessons.length) return null;
  const cp = profile.courses[course.id];
  const done = (l: Lesson): boolean => isLessonDone(profile, l.id);
  const fresh = (l: Lesson): boolean => !done(l) && !isProbablyKnown(l, profile);

  const current = cp?.current?.lessonId;
  if (current && !isLessonDone(profile, current) && lessons.some((l) => l.id === current)) {
    return { lessonId: current, reason: 'current' };
  }

  const pi = cp?.placement ? lessons.findIndex((l) => l.id === cp.placement) : -1;
  if (pi >= 0) {
    const order = [...lessons.slice(pi), ...lessons.slice(0, pi)];
    const after = order.find(fresh) ?? order.find((l) => !done(l));
    if (after) return { lessonId: after.id, reason: 'placement' };
  }

  if (!lessons.some(done)) {
    const i = lessons.findIndex((l) => !isProbablyKnown(l, profile));
    if (i < 0) return { lessonId: lessons[0].id, reason: 'new' };
    return { lessonId: lessons[i].id, reason: i > 0 ? 'known-skipped' : 'new' };
  }

  let last = -1;
  lessons.forEach((l, i) => {
    if (done(l)) last = i;
  });
  const later = lessons.slice(last + 1);
  const next = later.find(fresh);
  if (next) return { lessonId: next.id, reason: 'next' };
  const remaining = lessons.find(fresh);
  if (remaining) return { lessonId: remaining.id, reason: 'remaining' };
  const knownNext = later.find((l) => !done(l));
  if (knownNext) return { lessonId: knownNext.id, reason: 'next' };
  const knownRemaining = lessons.find((l) => !done(l));
  if (knownRemaining) return { lessonId: knownRemaining.id, reason: 'remaining' };
  return null;
}

export type LessonState = 'done' | 'current' | 'recommended' | 'known' | 'open';

/** done → current → recommended → known (probably known) → open. */
export function lessonState(course: Course, lesson: Lesson, profile: Profile, recommendedId: string | null): LessonState {
  if (isLessonDone(profile, lesson.id)) return 'done';
  if (profile.courses[course.id]?.current?.lessonId === lesson.id) return 'current';
  if (recommendedId === lesson.id) return 'recommended';
  if (isProbablyKnown(lesson, profile)) return 'known';
  return 'open';
}

/** Offer "Know this already? Quick check" for a not-done lesson below the player's level (or probably known). */
export function offerQuickCheck(lesson: Lesson, profile: Profile, level: PlayerLevel): boolean {
  if (isLessonDone(profile, lesson.id) || lesson.recap.length === 0) return false;
  return lesson.level < level.level || isProbablyKnown(lesson, profile);
}

/** The lesson after `lessonId` in course order (across units), or null. */
export function nextLessonAfter(course: Course, lessonId: string): Lesson | null {
  const lessons = allLessonsOf(course);
  const i = lessons.findIndex((l) => l.id === lessonId);
  return i >= 0 && i + 1 < lessons.length ? lessons[i + 1] : null;
}

// ─── Courses ────────────────────────────────────────────────────────────────

/**
 * 'fit': the player's level is inside the course's span (and nothing it builds on is missing);
 * 'after': it would fit, but the lesson it starts with points to lessons not done yet (helpfulFirst,
 * e.g. Colour Your Chords → First Steps' "F, G and A minor"); 'review': below the player's level;
 * 'stretch': above it.
 */
export type CourseFit = 'fit' | 'after' | 'review' | 'stretch';

export interface CourseSummary {
  courseId: string;
  done: number;
  total: number;
  fraction: number;
  levels: [Level, Level];
  fit: CourseFit;
  /** fit 'after': the course holding the first lesson to do before this one (e.g. 'first-steps'). */
  afterCourseId?: string;
  /** True for a seasonal course in its window, and for every course without a season. */
  inSeason: boolean;
  started: boolean;
  recommendedLessonId: string | null;
  /** Recap cards of this course due today (all of them, not capped at a session; duplicates once). */
  dueCards: number;
}

/** Inclusive MM-DD window check; `from > to` wraps the year end. No season = always in season. */
export function inSeason(season: SeasonWindow | undefined, today: string): boolean {
  if (!season) return true;
  const md = today.slice(5, 10);
  if (season.from <= season.to) return md >= season.from && md <= season.to;
  return md >= season.from || md <= season.to;
}

function levelSpan(course: Course): [Level, Level] {
  const levels = allLessonsOf(course).map((l) => l.level);
  if (!levels.length) return [1, 1];
  return [Math.min(...levels) as Level, Math.max(...levels) as Level];
}

function fitOf(levels: [Level, Level], level: Level): CourseFit {
  if (level > levels[1]) return 'review';
  if (level < levels[0]) return 'stretch';
  return 'fit';
}

/**
 * The first lesson the course's starting lesson (recommendedStart, else its first) points to as
 * helpful first that is neither done nor probably known; undefined when there is none.
 */
function missingFirst(course: Course, profile: Profile, catalog: Catalog): LessonRef | undefined {
  const lessons = allLessonsOf(course);
  const startId = recommendedStart(course, profile)?.lessonId;
  const start = lessons.find((l) => l.id === startId) ?? lessons[0];
  for (const id of start?.helpfulFirst ?? []) {
    const ref = catalog.findLesson(id);
    if (ref && !isLessonDone(profile, id) && !isProbablyKnown(ref.lesson, profile)) return ref;
  }
  return undefined;
}

/** The course's fit for this player: by level, then 'after' when a 'fit' still misses a lesson it builds on. */
function courseFit(course: Course, profile: Profile, level: Level, catalog: Catalog): { fit: CourseFit; afterCourseId?: string } {
  const byLevel = fitOf(levelSpan(course), level);
  if (byLevel !== 'fit') return { fit: byLevel };
  const missing = missingFirst(course, profile, catalog);
  return missing ? { fit: 'after', afterCourseId: missing.course.id } : { fit: 'fit' };
}

function courseDueKeys(profile: Profile, catalog: Catalog, today: string, courseId: string | undefined, limit?: number): string[] {
  return dueKeys(
    profile.recap,
    today,
    (k) => {
      const c = catalog.findCard(k);
      return !!c && (!courseId || c.ref.course.id === courseId);
    },
    limit,
  );
}

export function summarizeCourse(course: Course, profile: Profile, level: PlayerLevel, today: string, catalog: Catalog): CourseSummary {
  const lessons = allLessonsOf(course);
  const done = lessons.filter((l) => isLessonDone(profile, l.id)).length;
  const total = lessons.length;
  const levels = levelSpan(course);
  return {
    courseId: course.id,
    done,
    total,
    fraction: total ? done / total : 0,
    levels,
    ...courseFit(course, profile, level.level, catalog),
    inSeason: inSeason(course.season, today),
    started: Object.prototype.hasOwnProperty.call(profile.courses, course.id),
    recommendedLessonId: recommendedStart(course, profile)?.lessonId ?? null,
    dueCards: dedupeRecapKeys(courseDueKeys(profile, catalog, today, course.id, Infinity), catalog).length,
  };
}

/**
 * Courses in display order:
 * 1. a beginner's First Steps; 2. courses active in the last 30 days (most recent first);
 * 3. seasonal courses in season; 4. unfinished courses, 'fit' first, then after/review/stretch;
 * 5. finished courses; 6. seasonal courses out of season. Registry order within each group.
 */
export function orderCourses(catalog: Catalog, profile: Profile, level: PlayerLevel, today: string): Course[] {
  const groups: Course[][] = [[], [], [], [], [], [], []];
  const recent: { course: Course; lastActive: string }[] = [];
  for (const course of catalog.courses) {
    const cp = profile.courses[course.id];
    const lessons = allLessonsOf(course);
    const complete = lessons.length > 0 && lessons.every((l) => isLessonDone(profile, l.id));
    let age = Infinity;
    if (cp) {
      try {
        age = daysBetween(cp.lastActive, today);
      } catch {
        age = Infinity;
      }
    }
    if (level.beginner && course.id === 'first-steps') groups[0].push(course);
    else if (cp && age <= 30) recent.push({ course, lastActive: cp.lastActive });
    else if (course.season && inSeason(course.season, today)) groups[2].push(course);
    else if (course.season) groups[6].push(course);
    else if (!complete) groups[courseFit(course, profile, level.level, catalog).fit === 'fit' ? 3 : 4].push(course);
    else groups[5].push(course);
  }
  // Stable sort keeps registry order for equal dates.
  recent.sort((a, b) => (a.lastActive < b.lastActive ? 1 : a.lastActive > b.lastActive ? -1 : 0));
  groups[1] = recent.map((r) => r.course);
  return groups.flat();
}

/** The first course in display order that is not finished; the first course when all are; '' when there are none. */
export function recommendedCourse(catalog: Catalog, profile: Profile, level: PlayerLevel, today: string): string {
  const order = orderCourses(catalog, profile, level, today);
  const open = order.find((c) => {
    const lessons = allLessonsOf(c);
    return !(lessons.length > 0 && lessons.every((l) => isLessonDone(profile, l.id)));
  });
  return (open ?? order[0])?.id ?? '';
}

// ─── Scores and Checks ──────────────────────────────────────────────────────

const round2 = (x: number): number => Math.round(x * 100) / 100;

function isScored(step: Step): boolean {
  switch (step.kind) {
    case 'read':
      return false;
    case 'play':
    case 'quiz':
    case 'practice':
    case 'memory':
    case 'colour':
      return true;
    default: {
      const never: never = step;
      return never;
    }
  }
}

/**
 * Gentle stars for a finished step's score (0–1). Finishing always earns ★; no score (or 0, a skipped
 * step) = none. Practice steps score their accuracy: 85% ★★, 95% ★★★. Play, quiz and game steps score
 * by tries (play: no miss 1, one or two misses 0.7; quiz and order game: first go 1, second go 0.7), so
 * one slip still earns ★★. Stars only describe a result; nothing is ever taken away.
 */
export function starsFor(score: number | undefined, kind: 'practice' | 'task' = 'task'): 0 | 1 | 2 | 3 {
  if (score === undefined || !Number.isFinite(score) || score <= 0) return 0;
  if (score >= 0.95 - 1e-9) return 3;
  if (score >= (kind === 'practice' ? 0.85 : 0.65) - 1e-9) return 2;
  return 1;
}

/**
 * Mean step score over non-read steps (2 dp). An optional step without a result is left out; a
 * required step without a result counts 0. A lesson with nothing scored gets 1.
 */
export function lessonScore(lesson: Lesson, results: Record<string, number>): number {
  const scores: number[] = [];
  for (const step of lesson.steps) {
    if (!isScored(step)) continue;
    const r = results[step.id];
    if (r === undefined || !Number.isFinite(r)) {
      if (step.optional) continue;
      scores.push(0);
    } else scores.push(Math.max(0, Math.min(1, r)));
  }
  if (!scores.length) return 1;
  return round2(scores.reduce((s, x) => s + x, 0) / scores.length);
}

/** A unit Check's result: score, pass (default 0.8), the unit's lessons with their card keys, and where to go next. */
export function checkOutcome(
  course: Course,
  unit: Unit,
  itemScores: number[],
  catalog: Catalog,
): { score: number; passed: boolean; lessons: { lessonId: string; cardKeys: string[] }[]; placement: string | null } {
  const score = itemScores.length ? round2(itemScores.reduce((s, x) => s + x, 0) / itemScores.length) : 0;
  const passed = itemScores.length > 0 && score >= (unit.check?.pass ?? 0.8);
  const lessons = unit.lessons.map((l) => ({ lessonId: l.id, cardKeys: catalog.lessonCardKeys(l) }));
  const ui = course.units.findIndex((u) => u.id === unit.id);
  const nextUnit = ui >= 0 ? course.units.slice(ui + 1).find((u) => u.lessons.length > 0) : undefined;
  return { score, passed, lessons, placement: nextUnit ? nextUnit.lessons[0].id : null };
}

/** A lesson Quick check: score = right / total; passed only when every item is right. */
export function lessonCheckOutcome(lesson: Lesson, itemCorrect: boolean[]): { score: number; passed: boolean } {
  void lesson;
  const total = itemCorrect.length;
  const right = itemCorrect.filter(Boolean).length;
  return { score: total ? round2(right / total) : 0, passed: total > 0 && right === total };
}

// ─── Practice steps ─────────────────────────────────────────────────────────

export interface PracticeSettings {
  mode: 'wait' | 'playalong';
  tempoFactor: number;
  guideLevel: GuideLevel;
}

export interface InputCtx {
  midi: boolean;
}

const BASE_TEMPO: Record<Level, number> = { 1: 0.6, 2: 0.7, 3: 0.85 };
const BASE_GUIDE: Record<Level, GuideLevel> = { 1: 0, 2: 1, 3: 2 };

const clampTempo = (t: number): number => round2(Math.max(0.5, Math.min(1, t)));
const clampGuide = (g: number): GuideLevel => Math.max(0, Math.min(4, Math.round(g))) as GuideLevel;

/**
 * Starting settings for a practice step. Without MIDI the mode is always 'wait'. After a failed
 * attempt: 5% slower and one guide level more help (never below the goal's minimums), mode kept.
 * After a passed attempt the previous settings are kept.
 */
export function practiceStart(
  goal: PracticeGoal,
  level: Level,
  ctx: InputCtx,
  previous?: { passed: boolean; settings: PracticeSettings },
): PracticeSettings {
  if (previous) {
    const p = previous.settings;
    if (previous.passed) return { mode: p.mode, tempoFactor: clampTempo(p.tempoFactor), guideLevel: clampGuide(p.guideLevel) };
    return {
      mode: p.mode,
      tempoFactor: clampTempo(Math.max(goal.minTempo ?? 0.5, p.tempoFactor - 0.05)),
      guideLevel: clampGuide(Math.max(goal.minGuideLevel ?? 0, p.guideLevel - 1)),
    };
  }
  return {
    mode: ctx.midi ? goal.mode ?? (level === 1 ? 'wait' : 'playalong') : 'wait',
    tempoFactor: clampTempo(Math.max(BASE_TEMPO[level], goal.minTempo ?? 0.5)),
    guideLevel: clampGuide(Math.max(BASE_GUIDE[level], goal.minGuideLevel ?? 0)),
  };
}

const MODE_LABEL: Record<'wait' | 'playalong', string> = { wait: 'Wait for me', playalong: 'Play along' };
const MIN_PRACTICE_STEPS = 16;

function guideName(level: GuideLevel): string {
  return GUIDE_LEVELS.find((g) => g.level === level)?.name ?? String(level);
}

const pct = (x: number): number => Math.round(x * 100);

/** A pedal goal needs at least this many chord changes before it is judged. */
export const PEDAL_GOAL_MIN_CHANGES = 3;
/** A touch goal of 'even' passes when the spread (std-dev) of the strikes is at most this. */
export const TOUCH_GOAL_EVEN_SD = 10;

/** No-pedal hint shared by the pedal goals. */
const VIRTUAL_PEDAL_HINT = 'no pedal? Hold Space or V';

/** The pedal part of a goal: a hint when it is not met, else undefined. The pedal can be real or virtual. */
function pedalGoalHint(goal: PracticeGoal, stats: SessionStats): string | undefined {
  const p = stats.pedal;
  if (goal.pedal === undefined) return undefined;
  if (goal.pedal === 'dry') {
    return p && p.clean + p.blurred > 0 ? 'Leave the pedal alone for this one — the short chords need the gaps between them.' : undefined;
  }
  if (!p) return `This one is about the pedal: hold it down and change it with each chord (${VIRTUAL_PEDAL_HINT}).`;
  if (p.changes < PEDAL_GOAL_MIN_CHANGES) return 'Keep going a little longer — play the loop through.';
  if (p.clean / p.changes < goal.pedal.clean - 1e-9) {
    return `Nearly — ${p.clean} of ${p.changes} pedal changes were clean. Lift just as you play each new chord, then press again.`;
  }
  return undefined;
}

/**
 * The touch part of a goal. `waived` = it could not be judged: no touch stats (computer or on-screen keys,
 * a keyboard with one fixed velocity) or too few strikes in a group to compare.
 */
function touchGoal(goal: PracticeGoal, s: SessionSummary): { waived: boolean; hint?: string } {
  if (goal.touch === undefined) return { waived: false };
  const t = s.stats.touch;
  if (!t) return { waived: true };
  const enough = (g: { n: number } | undefined): g is { n: number; mean: number; sd: number } => g !== undefined && g.n >= TOUCH_MIN_STRIKES;
  if (goal.touch === 'lean') {
    const feel = styleFeel(s.styleId);
    if (!feel || !enough(t.accent) || !enough(t.other)) return { waived: true };
    if (t.accent.mean - t.other.mean >= TOUCH_LEAN_MIN) return { waived: false };
    const bpb = hasStyle(s.styleId) ? getStyle(s.styleId).beatsPerBar : 4;
    const { lead, rest } = accentWords(feel.accents, bpb);
    return { waived: false, hint: `Nearly — ${rest} were as loud as ${lead}. Try them lighter.` };
  }
  if (goal.touch === 'bass') {
    if (!enough(t.left) || !enough(t.right)) return { waived: true };
    return t.left.mean - t.right.mean >= TOUCH_BASS_MIN
      ? { waived: false }
      : { waived: false, hint: 'Nearly — the right hand was as loud as the bass. Let the left hand lead a little.' };
  }
  const all = t.other;
  if (!enough(all)) return { waived: true };
  return all.sd <= TOUCH_GOAL_EVEN_SD
    ? { waived: false }
    : { waived: false, hint: 'Nearly — some notes came out louder than others. Aim for the same gentle weight on each.' };
}

/**
 * Whether a practice run passes the step's goal. Always needed: a meaningful session with ≥ 16 steps,
 * accuracy ≥ goal and guide level ≥ goal.minGuideLevel. With MIDI also the mode and tempo.
 * A pedal goal is always judged (the virtual pedal works without a piano). A touch goal is judged only
 * when the session has touch stats; otherwise it is waived, exactly like mode and tempo without MIDI.
 * `waived` = no MIDI and the goal asked for a mode or a tempo, or the step is a 'both' hands step
 * (pass the step's `hands` as `stepHands`; practiceHands reduces it to the right hand without MIDI),
 * or a touch goal that could not be judged (`touchWaived`, also true with a fixed-velocity MIDI keyboard).
 * `hint` = friendly text for the first unmet condition.
 */
export function practicePassed(
  goal: PracticeGoal,
  s: SessionSummary,
  ctx: InputCtx,
  stepHands?: PracticeStep['hands'],
): { passed: boolean; waived: boolean; touchWaived: boolean; hint?: string } {
  const touch = touchGoal(goal, s);
  const waived = (!ctx.midi && (goal.mode !== undefined || goal.minTempo !== undefined || stepHands === 'both')) || touch.waived;
  const stats = s.stats;
  const accuracy = Number.isFinite(stats.accuracy) ? stats.accuracy : 0;
  let hint: string | undefined;
  if (!isMeaningfulSession(stats) || stats.stepsTotal < MIN_PRACTICE_STEPS) {
    hint = 'Keep going a little longer — play the loop through.';
  } else if (accuracy < goal.accuracy) {
    hint = `Nearly — ${pct(accuracy)}% of chords. Try a little slower.`;
  } else if (s.guideLevel < (goal.minGuideLevel ?? 0)) {
    hint = `Turn the guide down to '${guideName(goal.minGuideLevel ?? 0)}' or less.`;
  } else if (ctx.midi && goal.mode && s.mode !== goal.mode) {
    hint = `This one passes in ${MODE_LABEL[goal.mode]} mode.`;
  } else if (ctx.midi && s.tempoFactor < (goal.minTempo ?? 0) - 1e-9) {
    hint = `Try it at ${pct(goal.minTempo ?? 0)}% speed or faster.`;
  } else {
    hint = pedalGoalHint(goal, stats) ?? touch.hint;
  }
  const touchWaived = touch.waived;
  return hint === undefined ? { passed: true, waived, touchWaived } : { passed: false, waived, touchWaived, hint };
}

/** Hands to practise: as written, except a 'both' step falls back to the right hand without MIDI. */
export function practiceHands(step: PracticeStep, ctx: InputCtx): 'both' | 'left' | 'right' {
  return ctx.midi || step.hands !== 'both' ? step.hands : 'right';
}

/** One line describing the pass rule, e.g. "Pass: 80% of chords · Play along · at least 70% speed". */
export function goalLine(goal: PracticeGoal, ctx: InputCtx): string {
  const parts = [`Pass: ${pct(goal.accuracy)}% of chords`];
  if (ctx.midi) {
    if (goal.mode) parts.push(MODE_LABEL[goal.mode]);
    if (goal.minTempo !== undefined) parts.push(`at least ${pct(goal.minTempo)}% speed`);
  }
  if (goal.minGuideLevel !== undefined && goal.minGuideLevel > 0) parts.push(`guide '${guideName(goal.minGuideLevel)}' or less`);
  if (goal.pedal === 'dry') parts.push('no pedal');
  else if (goal.pedal) parts.push(`${pct(goal.pedal.clean)}% of pedal changes clean`);
  if (goal.touch && ctx.midi) parts.push(TOUCH_GOAL_TEXT[goal.touch]);
  let line = parts.join(' · ');
  if (!ctx.midi && (goal.mode !== undefined || goal.minTempo !== undefined)) line += ' (on-screen keys: Wait for me is fine)';
  if (!ctx.midi && goal.touch) line += ' (touch is checked when a piano is connected)';
  return line;
}

const TOUCH_GOAL_TEXT: Record<NonNullable<PracticeGoal['touch']>, string> = {
  lean: 'the leaning beats clearly firmer',
  bass: 'the bass firmer than the chords',
  even: 'an even touch',
};

// ─── Recap ──────────────────────────────────────────────────────────────────

/**
 * Content signature of a recap card, for dedupe: the generator (without a seed) for drills, the
 * question text for quizzes. Play cards are never duplicates (null).
 */
export function recapCardSignature(card: RecapCard): string | null {
  switch (card.kind) {
    case 'drill': return generatorSignature(card.gen);
    case 'quiz': return `quiz:${card.quiz.question.trim().toLowerCase()}`;
    case 'play': return null;
  }
}

/** Keep the first key of each content signature (unknown keys are dropped). */
export function dedupeRecapKeys(keys: readonly string[], catalog: Catalog): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const k of keys) {
    const found = catalog.findCard(k);
    if (!found) continue;
    const sig = recapCardSignature(found.card);
    if (sig !== null) {
      if (seen.has(sig)) continue;
      seen.add(sig);
    }
    out.push(k);
  }
  return out;
}

/**
 * Other cards due today (any course) with the same content as `key`. A recap session shows one of
 * them and answers them all, so the twin does not come back the same day.
 */
export function recapTwins(key: string, profile: Profile, catalog: Catalog, today: string): string[] {
  const found = catalog.findCard(key);
  const sig = found ? recapCardSignature(found.card) : null;
  if (sig === null) return [];
  return courseDueKeys(profile, catalog, today, undefined, Infinity).filter((k) => {
    if (k === key) return false;
    const c = catalog.findCard(k);
    return !!c && recapCardSignature(c.card) === sig;
  });
}

/**
 * Due recap keys for known cards, optionally only one course's: deduped by content (as a recap session
 * shows them) and at most one session's worth, so the counts match what a session will show.
 */
export function recapDue(profile: Profile, catalog: Catalog, today: string, courseId?: string): string[] {
  return dedupeRecapKeys(courseDueKeys(profile, catalog, today, courseId, Infinity), catalog).slice(0, MAX_RECAP_SESSION);
}

/** Card keys of done lessons that have no recap entry yet (to schedule on the Courses or Recap screen). */
export function missingCardKeys(profile: Profile, catalog: Catalog): string[] {
  const out: string[] = [];
  for (const ref of catalog.allLessons()) {
    if (!isLessonDone(profile, ref.lesson.id)) continue;
    for (const key of catalog.lessonCardKeys(ref.lesson)) {
      if (!Object.prototype.hasOwnProperty.call(profile.recap, key)) out.push(key);
    }
  }
  return out;
}
