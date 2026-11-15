/**
 * Spaced-repetition maths for recap cards (a 5-box Leitner system). Pure; imports only core/types.
 * Dates are local calendar dates 'YYYY-MM-DD'; arithmetic goes through Date.UTC so DST never shifts a day.
 */
import type { RecapCardState } from '../core/types';

/** Days until the next review for box 1..5. */
export const RECAP_INTERVALS = [1, 3, 7, 16, 35] as const;
/** Days until the next review after a correct answer while already in box 5. */
export const GRADUATED_DAYS = 90;
/** Cards offered in one recap session. */
export const MAX_RECAP_SESSION = 5;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function toUtcDay(date: string): number {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
}

function fromUtcDay(day: number): string {
  const d = new Date(day * DAY_MS);
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

/** `date` plus `n` days (n may be negative). Throws on a malformed date. */
export function addDays(date: string, n: number): string {
  return fromUtcDay(toUtcDay(date) + Math.round(n));
}

/** Whole days from `a` to `b` (b − a). Throws on a malformed date. */
export function daysBetween(a: string, b: string): number {
  return Math.round(toUtcDay(b) - toUtcDay(a));
}

function clampBox(box: number): number {
  if (!Number.isFinite(box)) return 1;
  return Math.max(1, Math.min(RECAP_INTERVALS.length, Math.round(box)));
}

/** A freshly scheduled card in `box` (default 1), due after that box's interval. */
export function scheduleNew(today: string, box = 1): RecapCardState {
  const b = clampBox(box);
  return { box: b, due: addDays(today, RECAP_INTERVALS[b - 1]), lapses: 0, reviews: 0 };
}

/**
 * The state after an answer.
 * - correct: box 5 stays 5 and is due in GRADUATED_DAYS; otherwise box + 1, due after the new box's interval.
 * - wrong: back to box 1, due tomorrow, lapses + 1.
 * Always reviews + 1 and lastSeen = today.
 */
export function answerCard(s: RecapCardState, correct: boolean, today: string): RecapCardState {
  const box = clampBox(s.box);
  const reviews = s.reviews + 1;
  if (!correct) return { box: 1, due: addDays(today, 1), lapses: s.lapses + 1, reviews, lastSeen: today };
  if (box >= RECAP_INTERVALS.length) {
    return { box, due: addDays(today, GRADUATED_DAYS), lapses: s.lapses, reviews, lastSeen: today };
  }
  const next = box + 1;
  return { box: next, due: addDays(today, RECAP_INTERVALS[next - 1]), lapses: s.lapses, reviews, lastSeen: today };
}

/**
 * Keys due on or before `today` that `isKnown` accepts, sorted by due date, then box, then key;
 * the first `limit` (default MAX_RECAP_SESSION; pass Infinity for all).
 */
export function dueKeys(
  recap: Record<string, RecapCardState>,
  today: string,
  isKnown: (key: string) => boolean,
  limit: number = MAX_RECAP_SESSION,
): string[] {
  const due = Object.entries(recap).filter(([key, s]) => s.due <= today && isKnown(key));
  due.sort(([ka, a], [kb, b]) => {
    if (a.due !== b.due) return a.due < b.due ? -1 : 1;
    if (a.box !== b.box) return a.box - b.box;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  const n = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : due.length;
  return due.slice(0, n).map(([key]) => key);
}

/** The earliest due date among known cards (today or earlier when cards are already due); null when none. */
export function nextDue(recap: Record<string, RecapCardState>, isKnown: (key: string) => boolean): string | null {
  let best: string | null = null;
  for (const [key, s] of Object.entries(recap)) {
    if (!isKnown(key)) continue;
    if (best === null || s.due < best) best = s.due;
  }
  return best;
}
