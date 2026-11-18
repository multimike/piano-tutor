/**
 * Pure helpers behind the Home screen (no React, no browser APIs) so they are easy to test.
 */
import { LEARNING_PATH, findSong, nextPathStep } from '../../../core/curriculum';
import type { PathStep, Profile, Song, SongStage } from '../../../core/types';
import { isExerciseSongId } from '../../../core/songIds';
import { localDate } from '../../../practice/coach';

// ─── Continue target ─────────────────────────────────────────────────────────

export type ContinueTarget =
  | { kind: 'first'; step: PathStep; songId: string }
  | { kind: 'song'; song: Song; songId: string; lastPracticed?: string }
  | { kind: 'path'; step: PathStep; songId: string }
  | { kind: 'library' };

export const pathSongId = (step: PathStep): string => `path-${step.id}`;

/** Active song ids without exercise songs (`path-` and `course-` ids never take an active slot). */
export function activeSongIds(profile: Profile): string[] {
  return profile.activeSongIds.filter(id => !isExerciseSongId(id));
}

/**
 * Where "carry on" leads (Home's top card is Today's session now — practice/todaySession — which plans
 * with nextPathStep and the active songs directly; this stays as the plain "what was I doing" answer):
 *  - brand-new profile (no sessions, nothing completed) → the first path step;
 *  - otherwise the most recently practised song that is still active;
 *  - otherwise the next learning-path step;
 *  - otherwise (path finished, nothing active) → the library.
 */
export function continueTarget(profile: Profile): ContinueTarget {
  if (profile.sessions.length === 0 && profile.pathCompleted.length === 0 && LEARNING_PATH.length > 0) {
    const step = LEARNING_PATH[0];
    return { kind: 'first', step, songId: pathSongId(step) };
  }
  const active = new Set(activeSongIds(profile));
  for (let i = profile.sessions.length - 1; i >= 0; i--) {
    const id = profile.sessions[i].songId;
    if (!active.has(id)) continue;
    const song = findSong(id, profile);
    if (song) return { kind: 'song', song, songId: id, lastPracticed: profile.songProgress[id]?.lastPracticed ?? profile.sessions[i].startedAt };
  }
  const step = nextPathStep(profile);
  if (step) return { kind: 'path', step, songId: pathSongId(step) };
  return { kind: 'library' };
}

// ─── Active song roles ───────────────────────────────────────────────────────

export type SongRole = 'Stretch' | 'Comfort' | 'Fun';

/**
 * Roles for the active songs: lowest best accuracy = Stretch, highest = Comfort, anything between = Fun.
 * Ties keep the order of activeSongIds. A single active song gets no role (there is nothing to compare).
 */
export function songRoles(profile: Profile): Record<string, SongRole> {
  const ids = activeSongIds(profile);
  const out: Record<string, SongRole> = {};
  if (ids.length < 2) return out;
  const ranked = ids
    .map((id, order) => ({ id, order, acc: profile.songProgress[id]?.bestAccuracy ?? 0 }))
    .sort((a, b) => a.acc - b.acc || a.order - b.order);
  ranked.forEach((r, i) => {
    out[r.id] = i === 0 ? 'Stretch' : i === ranked.length - 1 ? 'Comfort' : 'Fun';
  });
  return out;
}

export const ROLE_HINT: Record<SongRole, string> = {
  Stretch: 'The one that stretches you',
  Comfort: 'Feels good under your fingers',
  Fun: 'Just for the joy of it',
};

// ─── Stages ──────────────────────────────────────────────────────────────────

const STAGE_ORDER: SongStage[] = ['chords', 'pattern', 'noLights', 'singer', 'done'];

/** 0 (chords) … 4 (done). */
export function stageIndex(stage: SongStage): number {
  return Math.max(0, STAGE_ORDER.indexOf(stage));
}

// ─── Chord preview ───────────────────────────────────────────────────────────

/**
 * A short preview of a chart's chords: one pass of the loop when it repeats within 8 chords
 * (e.g. C G Am F), otherwise the first 8 with `more = true`.
 */
export function chordPreview(symbols: string[]): { chords: string[]; more: boolean } {
  if (symbols.length === 0) return { chords: [], more: false };
  const max = Math.min(8, symbols.length);
  for (let p = 1; p <= max; p++) {
    if (symbols.every((s, i) => s === symbols[i % p])) {
      // A one- or two-chord vamp still reads better shown at least twice up to 4 chords.
      const n = Math.min(symbols.length, Math.max(p, p < 4 ? Math.ceil(4 / p) * p : p));
      return { chords: symbols.slice(0, Math.min(n, 8)), more: false };
    }
  }
  return { chords: symbols.slice(0, 8), more: symbols.length > 8 };
}

// ─── This week ───────────────────────────────────────────────────────────────

export interface WeekDay {
  date: string;
  /** Short label, e.g. "Mon". */
  short: string;
  long: string;
  played: boolean;
  isToday: boolean;
  isFuture: boolean;
}

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The current week Monday → Sunday with practiced days marked (from practiceLog). */
export function weekDays(profile: Profile, today: Date): WeekDay[] {
  const dow = (today.getDay() + 6) % 7;
  const played = new Set(profile.practiceLog.filter(d => d.sessions > 0 || d.minutes > 0).map(d => d.date));
  const todayStr = localDate(today);
  return SHORT.map((short, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dow + i);
    const date = localDate(d);
    return { date, short, long: LONG[i], played: played.has(date), isToday: date === todayStr, isFuture: date > todayStr };
  });
}

/** Gentle words for days played this week (never about losing anything). */
export function weekMessage(days: number, playedToday: boolean): string {
  if (days === 0) return 'A fresh week. Any day you sit down to play lights up a dot.';
  if (days === 1) return playedToday ? 'You played today — that counts. 🌱' : 'One day at the piano so far this week. Lovely start.';
  if (days <= 3) return `${days} days at the piano this week. A nice, easy rhythm.`;
  if (days <= 5) return `${days} days this week — your hands are starting to remember on their own.`;
  return `${days} days this week. That's a real habit now.`;
}

// ─── Dates ───────────────────────────────────────────────────────────────────

/** "today", "yesterday", "3 days ago", "on 4 Mar" for an ISO timestamp. */
export function relativeDay(iso: string | undefined, today: Date): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const days = Math.round((b - a) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return `on ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

/** Time-of-day greeting. */
export function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 5) return 'Hello';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/** "A, B and C". */
export function joinTitles(titles: string[]): string {
  if (titles.length <= 1) return titles.join('');
  return `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;
}
