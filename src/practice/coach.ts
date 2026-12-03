/**
 * The coach: adaptive tempo, struggle detection, stage progression, "overnight effect", song switching.
 * Pure functions over stats/progress.
 *
 * Implementation decisions (where the contract leaves room):
 * - Tempo factors are rounded to 2 decimals so repeated ±0.05 steps never drift (0.7 + 0.05 + 0.05 = 0.8,
 *   not 0.7999…). Threshold comparisons use a tiny epsilon for the same reason.
 * - Timing error for the tempo rule is the median of |timingErrorsMs| (wait mode = hesitation,
 *   playalong = onset error). A session with no attempted steps never changes the tempo.
 * - Dates are LOCAL calendar dates (YYYY-MM-DD) via {@link localDate}; this module deliberately does not
 *   import profile/store (which imports the coach).
 * - Transition history keeps one entry per transition per local date. When a transition is practised in
 *   several sessions on the same day, the day's value is the mean of the stored value and the new session
 *   median (a simple running blend; raw gaps of earlier sessions are not kept). At most
 *   {@link MAX_HISTORY_DAYS} days are kept per transition.
 * - Wait-mode and play-along gaps measure different things (hesitation vs. signed onset error), so they are
 *   kept as separate series in transitionHistory: wait mode under the plain key ("G→Am"), play-along under
 *   {@link PLAYALONG_HISTORY_PREFIX} + key ("playalong:G→Am") as the median of |gap|. The overnight effect
 *   only ever compares a series with itself.
 * - A session only moves things forward when it is "meaningful" ({@link isMeaningfulSession}: at least
 *   {@link MEANINGFUL_MIN_STEPS} player steps — about one pass of a 4-chord loop with a little to spare —
 *   and at least {@link MEANINGFUL_MIN_DURATION_MS} at the piano). SessionSummary carries no "steps per loop
 *   pass", so these fixed floors stand in for "one full pass". A shorter session (e.g. one chord, then
 *   Stop) still counts as a session and records its transitions, but changes no stage, best, tempo or guide.
 * - applySession: the stage advances at most ONE step per session. Tempo adapts from the tempo actually
 *   played (summary.tempoFactor) — except when the session was played slower than the recommended tempo
 *   (a "slow try" or a temporary slider override): then the recommendation is kept (it can still drop one
 *   step after a hard session), so a slow pass never drags the adaptive tempo down. The guide level adapts
 *   from the level actually played (summary.guideLevel) via lights/guide.suggestGuideLevel; because
 *   SongProgress keeps no accuracy history, callers may pass the earlier sessions' accuracies for this
 *   song; without them the best accuracy so far stands in for "the previous session". bestTempoFactor
 *   only counts tempos played with accuracy ≥ 0.85.
 *   lastPracticed is the session's ISO start timestamp.
 * - How it sounded ({@link soundFeedback}, {@link touchDetail}): pedal, touch and note length are compared
 *   with the style's feel record (core/patterns styleFeel). They are advice only — no stage, best, tempo
 *   or guide level depends on them (not everyone has a pedal or a touch-sensitive keyboard), and a
 *   session without those stats (older saves, computer keys) simply gets no such line.
 */
import type { GuideLevel, Profile, SessionStats, SessionSummary, Song, SongProgress, SongStage, Struggle, StyleFeel } from '../core/types';
import { hasStyle, getStyle, styleFeel } from '../core/patterns';
import { suggestGuideLevel } from '../lights/guide';
import { LENGTH_MIN_NOTES, TOUCH_BASS_MIN, TOUCH_EVEN_SD, TOUCH_LEAN_MIN, TOUCH_MIN_STRIKES } from './touch';
import { levelPlayed } from './levels';

/** A session counts towards a playing level at this accuracy or better. */
const LEVEL_MIN_ACCURACY = 0.7;

export const MIN_TEMPO = 0.5;
export const MAX_TEMPO = 1.0;
export const START_TEMPO = 0.7;
/** One tempo adjustment step. */
export const TEMPO_STEP = 0.05;
/** Days of history kept per transition. */
export const MAX_HISTORY_DAYS = 60;
/** Accuracy needed for a tempo to count as "best tempo". */
export const BEST_TEMPO_MIN_ACCURACY = 0.85;
/** Minimum player steps for a session to move a song forward (see {@link isMeaningfulSession}). */
export const MEANINGFUL_MIN_STEPS = 8;
/** Minimum time at the piano (ms) for a session to move a song forward. */
export const MEANINGFUL_MIN_DURATION_MS = 20000;
/** transitionHistory key prefix of the play-along series (wait mode uses the plain transition key). */
export const PLAYALONG_HISTORY_PREFIX = 'playalong:';

const EPS = 1e-6;

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

function clampTempo(x: number): number {
  if (!Number.isFinite(x)) return START_TEMPO;
  return round2(Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, x)));
}

function accuracyOf(stats: SessionStats): number {
  if (Number.isFinite(stats.accuracy)) return Math.min(1, Math.max(0, stats.accuracy));
  return stats.stepsTotal > 0 ? stats.stepsHit / stats.stepsTotal : 0;
}

/**
 * True when a session is long enough to count as real evidence of progress: at least
 * {@link MEANINGFUL_MIN_STEPS} player steps AND at least {@link MEANINGFUL_MIN_DURATION_MS} of playing.
 * One chord and then Stop is not meaningful, however accurate. Stage-ups, bests and the
 * adaptive tempo/guide should only react to meaningful sessions (the UI reuses it for its offers).
 */
export function isMeaningfulSession(stats: SessionStats): boolean {
  const steps = Number.isFinite(stats.stepsTotal) ? stats.stepsTotal : 0;
  const duration = Number.isFinite(stats.durationMs) ? stats.durationMs : 0;
  return steps >= MEANINGFUL_MIN_STEPS && duration >= MEANINGFUL_MIN_DURATION_MS;
}

/** Local calendar date YYYY-MM-DD of a Date. */
export function localDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parse a YYYY-MM-DD local date string to a Date at local midnight (undefined if malformed). */
function parseLocalDate(s: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Whole calendar days from a to b (local dates; DST-safe). */
function daysBetween(a: string, b: string): number | undefined {
  const da = parseLocalDate(a);
  const db = parseLocalDate(b);
  if (!da || !db) return undefined;
  const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((ub - ua) / 86400000);
}

/** +0.05 when accuracy ≥ 0.9 and median timing error < 120ms; −0.05 when accuracy < 0.6; clamp [MIN, MAX]. */
export function suggestTempo(current: number, stats: SessionStats): number {
  const base = clampTempo(current);
  if (stats.stepsTotal <= 0) return base;
  const acc = accuracyOf(stats);
  const timing = median(stats.timingErrorsMs.filter((x) => Number.isFinite(x)).map((x) => Math.abs(x)));
  if (acc >= 0.9 - EPS && timing < 120) return clampTempo(base + TEMPO_STEP);
  if (acc < 0.6) return clampTempo(base - TEMPO_STEP);
  return base;
}

/** Improvement needed (accuracy points) for a trend to count as "improving". */
const IMPROVING_DELTA = 0.05;

/**
 * Struggle from recent per-loop/per-attempt accuracies (oldest first) and repeated mistakes:
 *  'fine' (≥0.85 latest), 'productive' (improving trend or ≥0.6), 'unproductive' (≥3 attempts, no
 *  improvement and latest < 0.6, or hesitation rising).
 *
 * Details: non-finite values are ignored; no data → 'fine'. "Improving" = the latest attempt is at least
 * 0.05 above the mean of the (up to) two attempts before it. "Hesitation rising" = at least 3 hesitation
 * values whose last three strictly increase and grow by ≥ 20% overall, while accuracy is below 0.85 and
 * not improving (rising hesitation while accuracy climbs is still productive work). Everything that is
 * neither fine nor unproductive is 'productive' (fewer than 3 attempts never counts as unproductive by
 * accuracy alone — give it a moment).
 */
export function assessStruggle(recentAccuracy: number[], recentMedianHesitationMs?: number[]): Struggle {
  const acc = recentAccuracy.filter((a) => Number.isFinite(a));
  if (acc.length === 0) return 'fine';
  const latest = acc[acc.length - 1];
  if (latest >= 0.85 - EPS) return 'fine';

  const before = acc.slice(-3, -1);
  const improving = before.length > 0 && latest - before.reduce((s, x) => s + x, 0) / before.length >= IMPROVING_DELTA - EPS;

  if (acc.length >= 3 && !improving && latest < 0.6) return 'unproductive';

  const hes = (recentMedianHesitationMs ?? []).filter((h) => Number.isFinite(h));
  if (hes.length >= 3 && !improving) {
    const [a, b, c] = hes.slice(-3);
    if (a < b && b < c && c >= a * 1.2) return 'unproductive';
  }
  return 'productive';
}

/** Median of numbers (0 for empty). */
export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Per-transition median gaps, worst first: [{ key: 'G→Am', medianMs, count }].
 * Entries with the same key are merged; transitions without gaps are left out; medians are rounded to
 * whole ms; ties are ordered by key.
 */
export function transitionReport(stats: SessionStats): { key: string; medianMs: number; count: number }[] {
  const byKey = new Map<string, number[]>();
  for (const t of stats.transitions) {
    const gaps = t.gapsMs.filter((g) => Number.isFinite(g));
    if (gaps.length === 0) continue;
    const list = byKey.get(t.key) ?? [];
    list.push(...gaps);
    byKey.set(t.key, list);
  }
  return [...byKey.entries()]
    .map(([key, gaps]) => ({ key, medianMs: Math.round(median(gaps)), count: gaps.length }))
    .sort((a, b) => b.medianMs - a.medianMs || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * "Overnight effect": compare today's median per transition with the previous practice day.
 * Returns improvements (positive deltaMs = faster now), best first. Messages like
 * "G→Am: 200 ms yesterday → 120 ms today".
 *
 * "Today" is `today` (a Date or YYYY-MM-DD) when given, else the local date of progress.lastPracticed
 * (applySession sets it to the session just played), else the most recent date in the history. Only
 * transitions practised on that day are compared, each with its own previous practice day — so a session
 * that measured no chord changes shows nothing rather than an older pair of days. When the previous day is
 * not the calendar day before, the message says "last time" instead of "yesterday".
 *
 * Wait-mode and play-along series are compared only with themselves (see the module notes); `key` is the
 * plain transition ("G→Am"), and when both series improved on the same day the bigger improvement is kept.
 */
export function overnightEffect(
  progress: SongProgress,
  today?: Date | string,
): { key: string; beforeMs: number; afterMs: number; deltaMs: number; message: string }[] {
  const entries = Object.entries(progress.transitionHistory);
  let day: string | undefined;
  if (today instanceof Date) day = Number.isNaN(today.getTime()) ? undefined : localDate(today);
  else if (typeof today === 'string' && parseLocalDate(today)) day = today;
  if (day === undefined && progress.lastPracticed) {
    const last = new Date(progress.lastPracticed);
    if (!Number.isNaN(last.getTime())) day = localDate(last);
  }
  if (day === undefined) {
    let latest = '';
    for (const [, hist] of entries) for (const h of hist) if (h.date > latest) latest = h.date;
    day = latest || undefined;
  }
  if (!day) return [];
  const current = day;

  const byKey = new Map<string, { key: string; beforeMs: number; afterMs: number; deltaMs: number; message: string }>();
  for (const [seriesKey, hist] of entries) {
    const playalong = seriesKey.startsWith(PLAYALONG_HISTORY_PREFIX);
    const key = playalong ? seriesKey.slice(PLAYALONG_HISTORY_PREFIX.length) : seriesKey;
    const sorted = [...hist].filter((h) => Number.isFinite(h.medianMs)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const todayEntry = sorted.filter((h) => h.date === current).pop();
    const prev = sorted.filter((h) => h.date < current).pop();
    if (!todayEntry || !prev) continue;
    // Wait-mode hesitation is never negative; a negative value is a stray play-along onset error from an
    // older save (before the series were split) and can't be compared.
    if (!playalong && (prev.medianMs < 0 || todayEntry.medianMs < 0)) continue;
    const beforeMs = Math.round(Math.abs(prev.medianMs));
    const afterMs = Math.round(Math.abs(todayEntry.medianMs));
    const deltaMs = beforeMs - afterMs;
    if (deltaMs <= 0) continue;
    const when = daysBetween(prev.date, current) === 1 ? 'yesterday' : 'last time';
    const item = { key, beforeMs, afterMs, deltaMs, message: `${key}: ${beforeMs} ms ${when} → ${afterMs} ms today` };
    const existing = byKey.get(key);
    if (!existing || item.deltaMs > existing.deltaMs) byKey.set(key, item);
  }
  return [...byKey.values()].sort((a, b) => b.deltaMs - a.deltaMs || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function newSongProgress(songId: string, defaultGuide: GuideLevel): SongProgress {
  return {
    songId,
    stage: 'chords',
    bestAccuracy: 0,
    bestTempoFactor: 0,
    tempoFactor: START_TEMPO,
    guideLevel: defaultGuide,
    transitionHistory: {},
    sessions: 0,
  };
}

/**
 * The next stage if this session meets the current stage's goal (one step at most). Sessions that are not
 * {@link isMeaningfulSession meaningful} never advance a stage.
 */
export function nextStage(stage: SongStage, summary: SessionSummary): SongStage {
  const acc = accuracyOf(summary.stats);
  const tempo = summary.tempoFactor;
  const play = summary.mode === 'playalong';
  if (summary.stats.stepsTotal <= 0 || !isMeaningfulSession(summary.stats)) return stage;
  switch (stage) {
    case 'chords':
      // Any guide level counts: playing the changes with LESS help is at least as good as with full lights.
      return acc >= 0.85 - EPS && summary.mode === 'wait' ? 'pattern' : stage;
    case 'pattern':
      return acc >= 0.85 - EPS && play && tempo >= 0.8 - EPS ? 'noLights' : stage;
    case 'noLights':
      return acc >= 0.85 - EPS && play && summary.guideLevel === 4 && tempo >= 0.95 - EPS ? 'singer' : stage;
    case 'singer':
      return acc >= 0.9 - EPS && play && summary.guideLevel === 4 && tempo >= 1.0 - EPS && summary.handsMode === 'both'
        ? 'done'
        : stage;
    case 'done':
      return 'done';
  }
}

/**
 * Update a song's progress with a finished session (returns a NEW object). Updates best values, tempo,
 * guide level (lights/guide.suggestGuideLevel), transition history (by local date YYYY-MM-DD of
 * summary.startedAt; wait and play-along kept apart), sessions count, and stage (meaningful sessions only):
 *  chords → pattern: accuracy ≥ 0.85 in wait mode (any guide level)
 *  pattern → noLights: accuracy ≥ 0.85 in playalong at tempo ≥ 0.8
 *  noLights → singer: accuracy ≥ 0.85 playalong, guide level 4, tempo ≥ 0.95
 *  singer → done: accuracy ≥ 0.9 playalong guide 4 tempo 1.0, both hands
 *
 * @param previousAccuracies optional accuracies of this song's earlier sessions (oldest first), used for
 *   the guide fade. Without it, progress.bestAccuracy stands in for the previous session.
 */
export function applySession(progress: SongProgress, summary: SessionSummary, previousAccuracies?: number[]): SongProgress {
  const stats = summary.stats;
  const acc = accuracyOf(stats);
  // Only a meaningful session (≈ one full loop pass) moves bests, tempo, guide or stage.
  const counts = stats.stepsTotal > 0 && isMeaningfulSession(stats);

  const started = new Date(summary.startedAt);
  const date = Number.isNaN(started.getTime()) ? undefined : localDate(started);

  // Transition history (wait and play-along as separate series).
  const history: Record<string, { date: string; medianMs: number }[]> = {};
  for (const [k, v] of Object.entries(progress.transitionHistory)) history[k] = v.map((h) => ({ ...h }));
  if (date) {
    const playalong = summary.mode === 'playalong';
    const report = playalong
      ? transitionReport({
          ...stats,
          transitions: stats.transitions.map((t) => ({ key: t.key, gapsMs: t.gapsMs.map((g) => Math.abs(g)) })),
        })
      : transitionReport(stats);
    for (const t of report) {
      const seriesKey = playalong ? PLAYALONG_HISTORY_PREFIX + t.key : t.key;
      const list = history[seriesKey] ?? [];
      const same = list.find((h) => h.date === date);
      if (same) same.medianMs = Math.round((same.medianMs + t.medianMs) / 2);
      else list.push({ date, medianMs: t.medianMs });
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      history[seriesKey] = list.slice(-MAX_HISTORY_DAYS);
    }
  }

  // Guide fade, from the level actually played (the learner may have overridden the stored level).
  const playedGuide: GuideLevel =
    Number.isInteger(summary.guideLevel) && summary.guideLevel >= 0 && summary.guideLevel <= 4
      ? summary.guideLevel
      : progress.guideLevel;
  const prior = previousAccuracies ?? (progress.sessions > 0 ? [progress.bestAccuracy] : []);
  const hesitation = median(stats.timingErrorsMs.filter((x) => Number.isFinite(x)).map((x) => Math.abs(x)));
  const guideLevel = counts ? suggestGuideLevel(playedGuide, [...prior, acc], hesitation) : progress.guideLevel;

  // Tempo: adapt from the tempo played, unless it was slower than the recommendation (slow try / override):
  // then keep the recommendation, lowering it one step only after a hard session.
  const playedTempo = Number.isFinite(summary.tempoFactor) ? summary.tempoFactor : progress.tempoFactor;
  const recommended = clampTempo(progress.tempoFactor);
  let tempoFactor = progress.tempoFactor;
  if (counts) {
    tempoFactor =
      playedTempo < recommended - EPS
        ? Math.min(recommended, suggestTempo(recommended, stats))
        : suggestTempo(playedTempo, stats);
  }

  const next: SongProgress = {
    ...progress,
    stage: nextStage(progress.stage, summary),
    bestAccuracy: counts ? Math.max(progress.bestAccuracy, acc) : progress.bestAccuracy,
    bestTempoFactor:
      counts && acc >= BEST_TEMPO_MIN_ACCURACY - EPS
        ? Math.max(progress.bestTempoFactor, round2(playedTempo))
        : progress.bestTempoFactor,
    tempoFactor,
    guideLevel,
    transitionHistory: history,
    sessions: progress.sessions + 1,
    lastPracticed: summary.startedAt,
  };
  // The highest playing level reached (how it was played: hands, mode, speed).
  if (counts && acc >= LEVEL_MIN_ACCURACY - EPS) {
    const lvl = levelPlayed(summary);
    if (lvl > (progress.bestLevel ?? 0)) next.bestLevel = lvl;
  }
  return next;
}

export const STAGE_INFO: Record<SongStage, { title: string; goal: string }> = {
  chords: { title: 'Learn the chords', goal: 'Play the changes with the keys shown' },
  pattern: { title: 'Get the groove', goal: 'Play along with the band at a comfortable tempo' },
  noLights: { title: 'From memory', goal: 'Play it from memory, close to full speed' },
  singer: { title: 'Ready for a singer', goal: 'Full tempo, both hands, from memory — steady enough to sing over' },
  done: { title: 'In your repertoire', goal: 'Yours to keep — come back and play it any time' },
};

/**
 * Suggest switching to another active song: when struggle is 'unproductive', pick the active song with
 * the highest best accuracy (comfort) that isn't the current one. Message suggests one slow try first.
 *
 * Only active songs present in `songs` are candidates (the title is needed); ties keep the order of
 * profile.activeSongIds. Returns null when there is nothing to switch to.
 */
export function suggestSwitch(
  profile: Profile,
  currentSongId: string,
  struggle: Struggle,
  songs: Song[],
): { songId: string; message: string } | null {
  if (struggle !== 'unproductive') return null;
  let best: { song: Song; acc: number } | null = null;
  for (const id of profile.activeSongIds) {
    if (id === currentSongId) continue;
    const song = songs.find((s) => s.id === id);
    if (!song) continue;
    const acc = profile.songProgress[id]?.bestAccuracy ?? 0;
    if (!best || acc > best.acc) best = { song, acc };
  }
  if (!best) return null;
  return {
    songId: best.song.id,
    message:
      `This one is putting up a fight — that's normal. Try it once more, nice and slow, ` +
      `then switch to "${best.song.title}" for a while. Your brain keeps working on the tricky bit in the background.`,
  };
}

/** Days played in the current week (Mon–Sun) — the gentle "streak". */
export function daysPlayedThisWeek(profile: Profile, today: Date): number {
  const dow = (today.getDay() + 6) % 7; // Monday = 0
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dow);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const from = localDate(monday);
  const to = localDate(sunday);
  const days = new Set<string>();
  for (const d of profile.practiceLog) {
    if ((d.sessions > 0 || d.minutes > 0) && d.date >= from && d.date <= to) days.add(d.date);
  }
  return days.size;
}

function pick(options: string[], seed: number): string {
  return options[((seed % options.length) + options.length) % options.length];
}

/**
 * Encouraging one-liner for the end of a session based on stats & progress. Never shaming.
 *
 * Deterministic: the band (by accuracy) decides the tone, one concrete detail (personal best, smoothest
 * change, steady timing, a touch that fits the style, hardest change to target) is added, and the wording
 * variant is picked from a hash of the stats. Works whether `progress` is before or after applySession.
 * `styleId` is the style the session was played in: touch is only praised for what that style asks for
 * (a firm beat 1 in a waltz, an even touch in a broken chord) — see {@link touchDetail}.
 */
export function encouragement(stats: SessionStats, progress: SongProgress, styleId?: string): string {
  const seed =
    Math.abs(stats.stepsHit * 31 + stats.stepsTotal * 17 + stats.wrongNotes * 7 + Math.round((stats.durationMs || 0) / 1000)) +
    progress.sessions;

  if (stats.stepsTotal <= 0) {
    return pick(
      [
        'Every minute at the piano counts — see you next time!',
        'Just sitting down to play is the hardest part. Nice one.',
        'Warming up is practice too. Come back whenever you like.',
      ],
      seed,
    );
  }

  const acc = accuracyOf(stats);
  const pct = Math.round(acc * 100);
  const report = transitionReport(stats);
  const timing = median(stats.timingErrorsMs.filter((x) => Number.isFinite(x)).map((x) => Math.abs(x)));

  let opener: string;
  if (acc >= 0.95) opener = pick([`Spot on — ${pct}% of the chords landed.`, `Beautiful playing: ${pct}%!`, `That was really solid (${pct}%).`], seed);
  else if (acc >= 0.85) opener = pick([`Great session — ${pct}% right.`, `${pct}% — you've got this song under your fingers.`, `Lovely work, ${pct}% of the chords landed.`], seed);
  else if (acc >= 0.6) opener = pick([`Good progress — ${pct}% landed.`, `You're getting there: ${pct}%.`, `${pct}% and climbing — that's how it's done.`], seed);
  else opener = pick(['Tricky stuff is exactly where the learning happens.', 'Hard sessions build the most — your hands are figuring it out.', 'This is the stage where it feels hard, and that is how it gets easy.'], seed);

  let detail: string;
  const isBest = progress.bestAccuracy > 0 && acc >= progress.bestAccuracy - EPS && progress.sessions > 1 && acc >= 0.6;
  if (isBest) {
    detail = 'Your best on this song yet!';
  } else if (acc < 0.6) {
    const worst = report[0];
    detail = worst
      ? `Next time, try looping just ${worst.key} slowly a few times — it will click.`
      : 'A slightly slower tempo next time will make it click.';
  } else if (report.length >= 2 && report[report.length - 1].medianMs < 250) {
    const smooth = report[report.length - 1];
    detail = `Your ${smooth.key} change is down to ${smooth.medianMs} ms — smooth.`;
  } else if (stats.timingErrorsMs.length >= 4 && timing < 80) {
    detail = 'Your timing was rock-steady.';
  } else if (touchDetail(stats, styleId) !== null) {
    detail = touchDetail(stats, styleId) ?? '';
  } else if (report.length > 0) {
    detail = `${report[0].key} is the one to polish next — you're close.`;
  } else {
    detail = 'Keep it up!';
  }
  return `${opener} ${detail}`;
}

// ─── How it sounded: pedal, touch, note length ──────────────────────────────

/** A held / short share below this gets a tip; at or above {@link LENGTH_GOOD_SHARE} it gets a nod. */
const LENGTH_LOW_SHARE = 0.6;
const LENGTH_GOOD_SHARE = 0.85;
/** In a style where even is the goal, a spread at or above this gets a tip. */
const TOUCH_UNEVEN_SD = 14;
/** Fewest strikes before an even touch is commented on. */
const TOUCH_EVEN_MIN_STRIKES = 8;

function feelOf(styleId: string | undefined): { feel: StyleFeel; beatsPerBar: number } | null {
  if (!styleId || !hasStyle(styleId)) return null;
  const feel = styleFeel(styleId);
  return feel ? { feel, beatsPerBar: getStyle(styleId).beatsPerBar } : null;
}

function joinWords(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

/**
 * Plain names for a style's leaning notes and for the rest of the bar: waltz → "beat 1" / "beats 2 and
 * 3"; ballad pulse → "beats 1 and 3" / "beats 2 and 4"; every beat (pop drive, shuffle) → "the beats" /
 * "the off-beats"; anything else → "the leaning notes" / "the other notes".
 */
export function accentWords(accents: readonly number[], beatsPerBar: number): { lead: string; rest: string } {
  const whole = accents.every((a) => Number.isInteger(a));
  if (!whole || accents.length === 0) return { lead: 'the leaning notes', rest: 'the other notes' };
  const beats = Array.from({ length: beatsPerBar }, (_, i) => i);
  const others = beats.filter((b) => !accents.includes(b));
  if (others.length === 0) return { lead: 'the beats', rest: 'the off-beats' };
  const name = (xs: number[]): string => `beat${xs.length === 1 ? '' : 's'} ${joinWords(xs.map((b) => String(b + 1)))}`;
  return { lead: name([...accents].sort((a, b) => a - b)), rest: others.length <= 2 ? name(others) : 'the other beats' };
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

type TouchVerdict = { kind: 'tip' | 'praise'; text: string } | null;

/** How far the accented strikes sit above the others, or null when there are too few of either. */
function leanOf(stats: SessionStats): number | null {
  const t = stats.touch;
  if (!t?.accent || !t.other || t.accent.n < TOUCH_MIN_STRIKES || t.other.n < TOUCH_MIN_STRIKES) return null;
  return t.accent.mean - t.other.mean;
}

function accentVerdict(stats: SessionStats, feel: StyleFeel, beatsPerBar: number): TouchVerdict {
  if (feel.accents.length === 0) return null;
  const lean = leanOf(stats);
  if (lean === null) return null;
  const { lead, rest } = accentWords(feel.accents, beatsPerBar);
  return lean >= TOUCH_LEAN_MIN
    ? { kind: 'praise', text: `${capital(lead)} led the bar (nice).` }
    : { kind: 'tip', text: `${capital(rest)} were as loud as ${lead} — try them lighter.` };
}

function balanceVerdict(stats: SessionStats, feel: StyleFeel): TouchVerdict {
  const t = stats.touch;
  if (feel.balance !== 'bass' || !t?.left || !t.right || t.left.n < TOUCH_MIN_STRIKES || t.right.n < TOUCH_MIN_STRIKES) return null;
  return t.left.mean - t.right.mean >= TOUCH_BASS_MIN
    ? { kind: 'praise', text: 'The bass sat firmly under the chords (nice).' }
    : { kind: 'tip', text: 'The right hand was as loud as the bass — let the left hand lead a little.' };
}

function evenVerdict(stats: SessionStats, feel: StyleFeel): TouchVerdict {
  const all = stats.touch?.other;
  if (feel.accents.length > 0 || !all || all.n < TOUCH_EVEN_MIN_STRIKES) return null;
  if (all.sd < TOUCH_EVEN_SD) return { kind: 'praise', text: 'Lovely and even.' };
  if (all.sd >= TOUCH_UNEVEN_SD) return { kind: 'tip', text: 'A few notes jumped out — aim for the same gentle weight on each.' };
  return null;
}

/** The one thing to say about touch for this style (a tip before praise), or null. */
function touchVerdict(stats: SessionStats, feel: StyleFeel, beatsPerBar: number): TouchVerdict {
  if (!stats.touch) return null;
  const verdicts = [accentVerdict(stats, feel, beatsPerBar), balanceVerdict(stats, feel), evenVerdict(stats, feel)]
    .filter((v): v is NonNullable<TouchVerdict> => v !== null);
  return verdicts.find((v) => v.kind === 'tip') ?? verdicts[0] ?? null;
}

/**
 * Touch praise that fits the style, for {@link encouragement}: the accented beats led (a style with an
 * accent plan), the bass sat under the chords, or the touch was even where even is the goal. Null when
 * touch was not judged (no velocity, a fixed velocity, an older session), when the style is unknown, or
 * when there is nothing to praise — never a criticism.
 */
export function touchDetail(stats: SessionStats, styleId: string | undefined): string | null {
  const f = feelOf(styleId);
  if (!f || !stats.touch) return null;
  const v = touchVerdict(stats, f.feel, f.beatsPerBar);
  if (!v || v.kind !== 'praise') return null;
  if (v.text === 'Lovely and even.') return 'Lovely even touch, too.';
  return v.text.replace(' (nice).', ' — just the feel for this pattern.');
}

function pedalVerdict(stats: SessionStats, feel: StyleFeel | undefined): TouchVerdict {
  const p = stats.pedal;
  if (!p || p.changes <= 0) return null;
  if (feel?.pedal === 'none') {
    return p.clean + p.blurred > 0
      ? { kind: 'tip', text: 'This pattern sounds best without the pedal — the gaps between the chords are the groove.' }
      : null;
  }
  const count = p.clean === p.changes ? `all ${p.changes} changes clean` : `${p.clean} of ${p.changes} changes clean`;
  if (p.blurred > 0) {
    const worst = p.blurredTransitions[0]?.key;
    const what = worst ? `${worst} blurred` : p.blurred === 1 ? 'One blurred' : 'Some blurred';
    return { kind: 'tip', text: `${capital(count)}. ${what} — lift just as you play the new chord.` };
  }
  if (p.dry * 2 >= p.changes && feel?.pedal === 'change') {
    return { kind: 'tip', text: `${capital(count)}. On the others the new chord had no pedal — press it again right after you play.` };
  }
  return { kind: 'praise', text: p.clean === p.changes ? `${capital(count)} (nice).` : `${capital(count)}.` };
}

function lengthVerdict(stats: SessionStats, feel: StyleFeel | undefined): TouchVerdict {
  const l = stats.length;
  if (!l || !feel?.length || l.notes < LENGTH_MIN_NOTES) return null;
  if (feel.length === 'held') {
    const share = l.held / l.notes;
    if (share < LENGTH_LOW_SHARE) return { kind: 'tip', text: 'Some notes were let go early — hold them (or use the pedal) so the chords ring.' };
    return share >= LENGTH_GOOD_SHARE ? { kind: 'praise', text: 'The notes rang for their full length.' } : null;
  }
  const share = l.short / l.notes;
  if (share < LENGTH_LOW_SHARE) return { kind: 'tip', text: 'The chords rang a little long — let go quickly, short and crisp.' };
  return share >= LENGTH_GOOD_SHARE ? { kind: 'praise', text: 'Short and crisp — just right.' } : null;
}

/**
 * The session summary's "Pedal and touch" lines: at most two, the most useful first — a tip before
 * praise, and pedal before touch before note length. Each starts with its label ("Pedal: ", "Touch: ",
 * "Length: "). Empty when there is nothing to say: the pedal was not used, touch could not be judged
 * (computer or on-screen keys, a keyboard with one fixed velocity, an older session) and the style asks
 * for no particular note length. `styleId` picks the feel record; an unknown style (an imported part)
 * only gets the pedal line. Never shaming, never a score.
 */
export function soundFeedback(stats: SessionStats, styleId: string | undefined): string[] {
  const f = feelOf(styleId);
  const items: { kind: 'tip' | 'praise'; text: string }[] = [];
  const add = (label: string, v: TouchVerdict): void => {
    // After the label the sentence starts in lower case ("Touch: beat 1 led the bar").
    if (v) items.push({ kind: v.kind, text: `${label}: ${v.text.charAt(0).toLowerCase()}${v.text.slice(1)}` });
  };
  add('Pedal', pedalVerdict(stats, f?.feel));
  add('Touch', f ? touchVerdict(stats, f.feel, f.beatsPerBar) : null);
  add('Length', lengthVerdict(stats, f?.feel));
  return [...items.filter((i) => i.kind === 'tip'), ...items.filter((i) => i.kind === 'praise')].slice(0, 2).map((i) => i.text);
}
