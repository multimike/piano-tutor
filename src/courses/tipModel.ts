/**
 * Today's tip for the Home screen. Pure and deterministic: the same profile state on the same date
 * always gives the same tip (the date and profile id seed the choice through dayHash), so the card
 * doesn't jump around on re-render; it changes when the state changes (for example, once the due
 * recap cards are answered) or on another day.
 *
 * Rules, first match wins: due recap cards → a new beginner's First Steps → the course in progress →
 * the carol season (1 day in 3) → a freshen-up song or a technique tip → "Little and often".
 *
 * Action labels never start with "Continue" and never match /Play .* again/ (Home test strings).
 */
import type { Profile } from '../core/types';
import { fnv1a32 } from '../core/hash';
import { findSong } from '../core/curriculum';
import { isCourseSongId } from '../core/songIds';
import { localDate } from '../practice/coach';
import { daysBetween } from './recap';
import { estimateLevel, inSeason, knownIfHolds, recapDue, recommendedStart } from './model';
import type { Catalog, SeasonWindow, TechniqueTip, Tip } from './types';
import { hasLitKeys } from '../lights/guide';

/** The carol season (inclusive, wraps the year end). */
export const CAROL_SEASON: SeasonWindow = { from: '11-15', to: '01-06' };

export function dayHash(profileId: string, today: string): number {
  return fnv1a32(`${profileId}|${today}`);
}

function safeDays(a: string, b: string): number {
  try {
    return daysBetween(a, b);
  } catch {
    return Infinity;
  }
}

function freshenTip(profile: Profile, today: string): Tip | null {
  let best: { songId: string; time: number; days: number; title: string } | null = null;
  for (const [songId, p] of Object.entries(profile.songProgress)) {
    if (p.sessions < 2 || !p.lastPracticed || isCourseSongId(songId)) continue;
    const time = Date.parse(p.lastPracticed);
    if (!Number.isFinite(time)) continue;
    const days = safeDays(localDate(new Date(time)), today);
    if (!(days >= 10) || !Number.isFinite(days)) continue;
    const song = findSong(songId, profile);
    if (!song) continue;
    if (song.tags.includes('christmas') && !inSeason(CAROL_SEASON, today)) continue;
    if (!best || time < best.time || (time === best.time && songId < best.songId)) best = { songId, time, days, title: song.title };
  }
  if (!best) return null;
  return {
    id: `freshen-${best.songId}`,
    kind: 'freshen',
    title: `Freshen up: ${best.title}`,
    text: `Last played ${best.days} days ago. One relaxed run-through keeps it in your fingers.`,
    action: { label: 'Play it now', target: { to: 'practice', songId: best.songId } },
  };
}

function techniqueTip(profile: Profile, today: string, level: number, tips: readonly TechniqueTip[], h: number): Tip | null {
  const levels = new Set([Math.max(1, level - 1), level]);
  const pool = tips
    .filter((t) => levels.has(t.level))
    .filter((t) => !t.requires || knownIfHolds(t.requires, profile))
    .filter((t) => !t.litKeys || hasLitKeys(profile.settings.lights))
    .filter((t) => !t.season || inSeason(t.season, today))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!pool.length) return null;
  // Math.floor(h / 6), not h: the seasonal (h % 3) and freshen (h % 2) rules already used the low
  // residues, so h % n would skip half of an even-sized pool on days that reach this branch.
  const t = pool[Math.floor(h / 6) % pool.length];
  const tip: Tip = { id: t.id, kind: 'technique', title: t.title, text: t.text };
  if (t.action) tip.action = t.action;
  return tip;
}

export function todaysTip(profile: Profile, today: string, catalog: Catalog, tips: readonly TechniqueTip[]): Tip {
  // 1. Due recap cards.
  const n = recapDue(profile, catalog, today).length;
  if (n > 0) {
    return {
      id: 'recap',
      kind: 'recap',
      title: 'Quick recap',
      text: `${n} card${n > 1 ? 's' : ''} ready — about ${Math.max(1, Math.round(n * 0.4))} min.`,
      action: { label: 'Start recap', target: { to: 'recap' } },
    };
  }

  const level = estimateLevel(profile, catalog);

  // 2. A beginner who hasn't started First Steps.
  if (level.beginner && !profile.courses['first-steps']) {
    return {
      id: 'start-first-steps',
      kind: 'start',
      title: 'New here? Start with First Steps',
      text: 'Find your way around the keys and play your first chords — no music reading needed.',
      action: { label: 'Open First Steps', target: { to: 'course', courseId: 'first-steps' } },
    };
  }

  // 3. The most recently active course (within 21 days) with somewhere to go.
  const active = catalog.courses
    .map((course, i) => ({ course, i, cp: profile.courses[course.id] }))
    .filter((x) => x.cp && safeDays(x.cp.lastActive, today) <= 21)
    .sort((a, b) => (a.cp!.lastActive < b.cp!.lastActive ? 1 : a.cp!.lastActive > b.cp!.lastActive ? -1 : a.i - b.i));
  for (const { course } of active) {
    const start = recommendedStart(course, profile);
    if (!start) continue;
    const ref = catalog.findLesson(start.lessonId);
    if (!ref) continue;
    return {
      id: `lesson-${start.lessonId}`,
      kind: 'lesson',
      title: 'Pick up your course',
      text: `${course.title}: ${ref.lesson.title}`,
      action: { label: 'Open lesson', target: { to: 'lesson', courseId: course.id, lessonId: start.lessonId } },
    };
  }

  const h = dayHash(profile.id, today);

  // 4. The carol season, one day in three, for a learner who hasn't started the seasonal course.
  const seasonal = catalog.courses.find((c) => c.season && inSeason(c.season, today) && !profile.courses[c.id]);
  if (seasonal && h % 3 === 0) {
    return {
      id: 'seasonal-carols',
      kind: 'seasonal',
      title: "It's carol season",
      text: 'Accompany Christmas carols with chords you already know.',
      action: { label: 'See the carols', target: { to: 'course', courseId: seasonal.id } },
    };
  }

  // 5. Freshen-up (even days of the hash) or a technique tip.
  const freshen = freshenTip(profile, today);
  if (h % 2 === 0 && freshen) return freshen;
  const technique = techniqueTip(profile, today, level.level, tips, h);
  if (technique) return technique;
  if (freshen) return freshen;
  return {
    id: 'fallback-little-often',
    kind: 'technique',
    title: 'Little and often',
    text: 'Ten relaxed minutes most days beats one long session a week.',
  };
}
