/**
 * Today's session — one short plan for the day instead of many doors (pure; no React, no browser APIs).
 *
 * A plan has up to four items, in this order (a slot with nothing sensible to offer is left out):
 *  1. warm up        — Recap when cards are due; otherwise the memory game on the song practised most
 *                      recently; a brand-new learner has no warm-up.
 *  2. something new  — ONE thing: the next lesson of a course the learner has started and not finished
 *                      (most recently active course first; a seasonal course only in season); otherwise
 *                      the next Learning path step ("Your first chord loop" for a brand-new learner);
 *                      otherwise the recommended course's start.
 *  3. your song      — an active song that is not done: the "Stretch" one, else the one practised longest
 *                      ago. No active song to offer → the most recent path / jam song that is not done.
 *                      Never the same song as item 2.
 *  4. end on a high  — the active / repertoire song with the best accuracy (at least 0.85) that is not
 *                      item 2 or 3. Never the hardest thing last; nothing comfortable yet → left out.
 *
 * Minutes follow `settings.sessionMinutes` ({@link planMinutes}): a short session (under 8 minutes) is
 * just "new" + "song"; from 8 minutes up all four slots are offered and extra time goes to the song.
 *
 * The plan is fixed for the day once made: Home stores it on the profile (`Profile.today`, with its
 * date) and {@link todaysPlan} returns the stored one until the date changes. "Done" is derived from
 * what the profile already records ({@link isItemDone}); the memory game and a finished recap run leave
 * no such record, so their screens mark the item (`TodayPlan.done`). An item whose target no longer
 * exists (a removed song, a retired lesson) is skipped by {@link planStatus}.
 *
 * Nothing here cuts anything off, counts streaks or locks a screen: the plan only suggests.
 */
import { findSong, nextPathStep } from '../core/curriculum';
import { isCourseSongId, isJamSongId, isPathSongId } from '../core/songIds';
import type { Profile, Song, TodayItem, TodayItemKind, TodayPlan, TodayTarget } from '../core/types';
import { estimateLevel, inSeason, isLessonDone, recapDue, recommendedCourse, recommendedStart } from '../courses/model';
import type { Catalog, Course } from '../courses/types';
import { activeSongIds, pathSongId, songRoles } from '../ui/screens/home/homeModel';
import { localDate } from './coach';

/** A song is "comfortable" (fit to end on) from this best accuracy. */
export const COMFORT_MIN_ACCURACY = 0.85;
/** Sessions shorter than this many minutes are just "something new" + "your song". */
export const SHORT_SESSION_BELOW = 8;

export const KIND_ORDER: readonly TodayItemKind[] = ['warmup', 'new', 'song', 'high'];

export const KIND_LABEL: Record<TodayItemKind, string> = {
  warmup: 'Warm up',
  new: 'Something new',
  song: 'Your song',
  high: 'End on a high',
};

/** The old Home welcome, kept word for word for a brand-new learner's first item. */
export const FIRST_LOOP_WHY = 'Four chords on the white keys. The lights show you where, and the band plays along with you.';

// ─── Minutes ─────────────────────────────────────────────────────────────────

/**
 * Minutes per slot for a session length (0 = the slot is not offered):
 *  - under 8 min (the 5-minute setting): new ⌈60%⌉ (at least 2) + song the rest (at least 2) → 5 = 3 + 2;
 *  - 8 min and up: warm-up 2, end on a high 2, and the rest shared — new gets half of it (4 at most), the
 *    song the remainder → 8 = 2 + 2 + 2 + 2, 10 = 2 + 3 + 3 + 2, 15 = 2 + 4 + 7 + 2, 20 = 2 + 4 + 12 + 2.
 *    So a full plan adds up to the session length.
 * A missing or odd value counts as 10.
 */
export function planMinutes(sessionMinutes: number): Record<TodayItemKind, number> {
  const m = Number.isFinite(sessionMinutes) && sessionMinutes > 0 ? Math.round(sessionMinutes) : 10;
  if (m < SHORT_SESSION_BELOW) {
    const fresh = Math.max(2, Math.ceil(m * 0.6));
    return { warmup: 0, new: fresh, song: Math.max(2, m - fresh), high: 0 };
  }
  // The four parts add up to the session: 2 to warm up, 2 to end on, the rest shared (the song gets the extra).
  const rest = m - 4;
  const fresh = Math.min(4, Math.floor(rest / 2));
  return { warmup: 2, new: fresh, song: rest - fresh, high: 2 };
}

// ─── Small helpers ───────────────────────────────────────────────────────────

/** A brand-new learner: no sessions, no path step and no course started (Home's welcome). */
function isBrandNew(profile: Profile): boolean {
  return profile.sessions.length === 0 && profile.pathCompleted.length === 0 && Object.keys(profile.courses).length === 0;
}

function sessionDate(iso: string): string | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : localDate(d);
}

function playedToday(profile: Profile, songId: string, today: string): boolean {
  return profile.sessions.some((s) => s.songId === songId && sessionDate(s.startedAt) === today);
}

/** lastPracticed as a sortable time; never practised (or unreadable) = oldest. */
function practisedAt(profile: Profile, songId: string): number {
  const iso = profile.songProgress[songId]?.lastPracticed;
  const t = iso !== undefined ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? -Infinity : t;
}

function isDone(profile: Profile, songId: string): boolean {
  return profile.songProgress[songId]?.stage === 'done';
}

/** Where a lesson stands in its course progress: `<stepId>:<results>`, '' when it is not in progress. */
export function lessonSignature(profile: Profile, courseId: string, lessonId: string): string {
  const cur = profile.courses[courseId]?.current;
  if (!cur || cur.lessonId !== lessonId) return '';
  return `${cur.stepId}:${Object.keys(cur.results).length}`;
}

function lessonsOf(course: Course): string[] {
  return course.units.flatMap((u) => u.lessons.map((l) => l.id));
}

/** True when both point at the same place (the same song in the same kind of screen, the same lesson, the recap). */
export function sameTarget(a: TodayTarget, b: { name: string; songId?: string; lessonId?: string }): boolean {
  if (a.name !== b.name) return false;
  switch (a.name) {
    case 'recap': return true;
    case 'memory':
    case 'practice': return a.songId === b.songId;
    case 'lesson': return a.lessonId === b.lessonId;
  }
}

// ─── The four slots ──────────────────────────────────────────────────────────

type Draft = Omit<TodayItem, 'id' | 'kind' | 'minutes'>;

function warmUp(profile: Profile, catalog: Catalog, today: string): Draft | null {
  if (recapDue(profile, catalog, today).length > 0) {
    return { title: 'Quick recap', why: 'A few quick cards from lessons you’ve finished.', target: { name: 'recap' } };
  }
  // The song practised most recently (lesson exercises have no memory game of their own).
  for (let i = profile.sessions.length - 1; i >= 0; i--) {
    const id = profile.sessions[i].songId;
    if (isCourseSongId(id)) continue;
    const song = findSong(id, profile);
    if (song) {
      return { title: `Memory game: ${song.title}`, why: 'Listen to a little phrase, then play it back.', target: { name: 'memory', songId: id } };
    }
  }
  return null;
}

function nextLesson(profile: Profile, catalog: Catalog, today: string): Draft | null {
  const started = catalog.courses
    .map((course, order) => ({ course, order, cp: profile.courses[course.id] }))
    .filter((c) => c.cp !== undefined && inSeason(c.course.season, today))
    .sort((a, b) => (a.cp!.lastActive < b.cp!.lastActive ? 1 : a.cp!.lastActive > b.cp!.lastActive ? -1 : a.order - b.order));
  for (const { course } of started) {
    const start = recommendedStart(course, profile);
    const ref = start ? catalog.findLesson(start.lessonId) : undefined;
    if (!start || !ref || isLessonDone(profile, start.lessonId)) continue;
    return {
      title: ref.lesson.title,
      why: start.reason === 'current' ? `Pick up where you left off in ${course.title}.` : `The next lesson in ${course.title}.`,
      target: { name: 'lesson', courseId: course.id, lessonId: start.lessonId },
      from: lessonSignature(profile, course.id, start.lessonId),
    };
  }
  return null;
}

function nextOnPath(profile: Profile): Draft | null {
  const step = nextPathStep(profile);
  if (!step) return null;
  const songId = pathSongId(step);
  if (!findSong(songId, profile)) return null;
  return {
    title: step.title,
    why: isBrandNew(profile) ? FIRST_LOOP_WHY : 'The next step on your learning path.',
    target: { name: 'practice', songId },
  };
}

function courseToStart(profile: Profile, catalog: Catalog, today: string): Draft | null {
  const course = catalog.getCourse(recommendedCourse(catalog, profile, estimateLevel(profile, catalog), today));
  if (!course || lessonsOf(course).every((id) => isLessonDone(profile, id))) return null;
  const start = recommendedStart(course, profile);
  const ref = start ? catalog.findLesson(start.lessonId) : undefined;
  if (!start || !ref) return null;
  return {
    title: ref.lesson.title,
    why: `A lesson from ${course.title}.`,
    target: { name: 'lesson', courseId: course.id, lessonId: start.lessonId },
    from: lessonSignature(profile, course.id, start.lessonId),
  };
}

function somethingNew(profile: Profile, catalog: Catalog, today: string): Draft | null {
  return nextLesson(profile, catalog, today) ?? nextOnPath(profile) ?? courseToStart(profile, catalog, today);
}

function yourSong(profile: Profile, taken: ReadonlySet<string>): Draft | null {
  const candidates = activeSongIds(profile)
    .map((id, order) => ({ id, order, song: findSong(id, profile) }))
    .filter((c): c is { id: string; order: number; song: Song } => c.song !== undefined && !isDone(profile, c.id) && !taken.has(c.id));
  if (candidates.length > 0) {
    const roles = songRoles(profile);
    const stretch = candidates.find((c) => roles[c.id] === 'Stretch');
    if (stretch) {
      return { title: stretch.song.title, why: 'Your stretch song — a little further each day.', target: { name: 'practice', songId: stretch.id } };
    }
    const oldest = [...candidates].sort((a, b) => practisedAt(profile, a.id) - practisedAt(profile, b.id) || a.order - b.order)[0];
    const never = practisedAt(profile, oldest.id) === -Infinity;
    return {
      title: oldest.song.title,
      why: never ? 'Not played yet — the first go is the fun one.' : candidates.length > 1 ? 'The one you haven’t played for the longest.' : 'A little more time with your song.',
      target: { name: 'practice', songId: oldest.id },
    };
  }
  // No active song to offer: the most recent path / jam song that is not done.
  for (let i = profile.sessions.length - 1; i >= 0; i--) {
    const id = profile.sessions[i].songId;
    if (!(isPathSongId(id) || isJamSongId(id)) || taken.has(id) || isDone(profile, id)) continue;
    const song = findSong(id, profile);
    if (song) return { title: song.title, why: 'One more go at a song you played lately.', target: { name: 'practice', songId: id } };
  }
  return null;
}

function comfortSong(profile: Profile, taken: ReadonlySet<string>): Draft | null {
  const ids = [...new Set([...activeSongIds(profile), ...profile.repertoire.map((r) => r.songId)])];
  const best = ids
    .map((id, order) => ({ id, order, acc: profile.songProgress[id]?.bestAccuracy ?? 0, song: findSong(id, profile) }))
    .filter((c): c is { id: string; order: number; acc: number; song: Song } =>
      c.song !== undefined && !taken.has(c.id) && Number.isFinite(c.acc) && c.acc >= COMFORT_MIN_ACCURACY - 1e-9)
    .sort((a, b) => b.acc - a.acc || practisedAt(profile, b.id) - practisedAt(profile, a.id) || a.order - b.order)[0];
  if (!best) return null;
  return { title: best.song.title, why: 'Finish with one that already feels good under your fingers.', target: { name: 'practice', songId: best.id } };
}

// ─── The plan ────────────────────────────────────────────────────────────────

const songOf = (d: Draft | null): string | null => (d && d.target.name === 'practice' ? d.target.songId : null);

/** A fresh plan for `today` (local 'YYYY-MM-DD') from the profile as it is now. Ignores any stored plan. */
export function buildPlan(profile: Profile, catalog: Catalog, today: string): TodayPlan {
  const minutes = planMinutes(profile.settings.sessionMinutes);
  const drafts: Partial<Record<TodayItemKind, Draft | null>> = {};
  if (minutes.warmup > 0) drafts.warmup = warmUp(profile, catalog, today);
  drafts.new = somethingNew(profile, catalog, today);
  const taken = new Set<string>();
  const take = (d: Draft | null | undefined): void => {
    const id = songOf(d ?? null);
    if (id) taken.add(id);
  };
  take(drafts.new);
  drafts.song = yourSong(profile, taken);
  take(drafts.song);
  if (minutes.high > 0) drafts.high = comfortSong(profile, taken);

  const items: TodayItem[] = [];
  for (const kind of KIND_ORDER) {
    const d = drafts[kind];
    if (d) items.push({ id: kind, kind, title: d.title, why: d.why, minutes: minutes[kind], target: d.target, ...(d.from !== undefined ? { from: d.from } : {}) });
  }
  const plan: TodayPlan = { date: today, items, done: [] };
  if (isBrandNew(profile) && items.some((i) => i.kind === 'new' && i.target.name === 'practice')) plan.first = true;
  return plan;
}

/** Today's plan: the stored one while its date is `today` (so it never reshuffles), else a fresh one. */
export function todaysPlan(profile: Profile, catalog: Catalog, today: string): TodayPlan {
  return profile.today && profile.today.date === today ? profile.today : buildPlan(profile, catalog, today);
}

/** False when an item's target is gone: a removed song, a lesson that left the catalog. */
export function itemExists(item: TodayItem, profile: Profile, catalog: Catalog): boolean {
  const t = item.target;
  switch (t.name) {
    case 'recap': return true;
    case 'memory':
    case 'practice': return findSong(t.songId, profile) !== undefined;
    case 'lesson': {
      const ref = catalog.findLesson(t.lessonId);
      return ref !== undefined && ref.course.id === t.courseId;
    }
  }
}

/**
 * Whether an item of `plan` is finished today:
 *  - any item its screen marked (`plan.done`);
 *  - recap: nothing is due any more;
 *  - lesson: finished today, or its in-progress step or results moved today (compared with `item.from`);
 *  - practice (new / song / high): a session on that song today;
 *  - memory game: only by its mark (the game keeps no session record).
 */
export function isItemDone(item: TodayItem, plan: TodayPlan, profile: Profile, catalog: Catalog, today: string): boolean {
  if (plan.done.includes(item.id)) return true;
  const t = item.target;
  switch (t.name) {
    case 'recap': return recapDue(profile, catalog, today).length === 0;
    case 'memory': return false;
    case 'practice': return playedToday(profile, t.songId, today);
    case 'lesson': {
      if (profile.lessons[t.lessonId]?.done === today) return true;
      const cp = profile.courses[t.courseId];
      const sig = lessonSignature(profile, t.courseId, t.lessonId);
      return cp?.lastActive === today && sig !== '' && sig !== (item.from ?? '');
    }
  }
}

export interface PlanEntry {
  item: TodayItem;
  done: boolean;
  /** The first item not done yet (what the primary button opens). */
  next: boolean;
}

export interface PlanStatus {
  plan: TodayPlan;
  /** The plan's items that still exist, in order. */
  entries: PlanEntry[];
  next: TodayItem | null;
  doneCount: number;
  /** Every item is done (false for an empty plan). */
  allDone: boolean;
  /** Minutes of the items shown. */
  minutes: number;
  /** A brand-new learner's plan. */
  first: boolean;
}

/** The plan with each item's state; items whose target no longer exists are left out. */
export function planStatus(profile: Profile, catalog: Catalog, today: string): PlanStatus {
  const plan = todaysPlan(profile, catalog, today);
  const present = plan.items.filter((item) => itemExists(item, profile, catalog));
  const states = present.map((item) => ({ item, done: isItemDone(item, plan, profile, catalog, today) }));
  const next = states.find((s) => !s.done)?.item ?? null;
  const entries = states.map((s) => ({ ...s, next: s.item === next }));
  const doneCount = entries.filter((e) => e.done).length;
  return {
    plan,
    entries,
    next,
    doneCount,
    allDone: entries.length > 0 && doneCount === entries.length,
    minutes: entries.reduce((sum, e) => sum + e.item.minutes, 0),
    first: plan.first === true,
  };
}

// ─── Flowing through the plan ────────────────────────────────────────────────

export interface PlanFlow {
  /** The item this screen is (done or not). */
  current: TodayItem;
  /** The next item not done yet, other than this screen's own. */
  next: TodayItem | null;
  /** This screen is a plan item and nothing else is left. */
  finished: boolean;
}

/**
 * What a screen that just finished something shows about today's session. Only a plan the profile has
 * stored for `today` counts (Home makes it), and only on a screen that is one of its items: a lesson or
 * song started outside the plan shows nothing new (null), so its own buttons are the only way on.
 */
export function planFlow(profile: Profile, catalog: Catalog, today: string, here: { name: string; songId?: string; lessonId?: string }): PlanFlow | null {
  if (!profile.today || profile.today.date !== today) return null;
  const status = planStatus(profile, catalog, today);
  const current = status.entries.find((e) => sameTarget(e.item.target, here))?.item ?? null;
  const next = status.entries.find((e) => !e.done && e.item !== current)?.item ?? null;
  if (!current) return null;
  return { current, next, finished: next === null };
}

/**
 * Practice's gentle "that's your time" nudge. Opened as a plan item (`item`), it waits for the item's
 * minutes and points at the next item; outside the plan it is the whole session length, worded as before.
 */
export function practiceNudge(sessionMinutes: number, item: TodayItem | null, next: TodayItem | null): { minutes: number; text: string } {
  if (!item) {
    return { minutes: sessionMinutes, text: `That's your ${sessionMinutes} minutes — and that last time through was lovely. End on a high?` };
  }
  const span = `${item.minutes} minute${item.minutes === 1 ? '' : 's'}`;
  if (next) {
    return { minutes: item.minutes, text: `That's your ${span} on this one — and that last time through was lovely. Ready for ${next.title}?` };
  }
  return { minutes: item.minutes, text: `That's your ${span} on this one — and that last time through was lovely. End on a high?` };
}
