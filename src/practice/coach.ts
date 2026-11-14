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
 * - applySession: the stage advances at most ONE step per session. Tempo adapts from the tempo actually
 *   played (summary.tempoFactor). The guide level adapts from progress.guideLevel via
 *   lights/guide.suggestGuideLevel; because SongProgress keeps no accuracy history, callers may pass the
 *   earlier sessions' accuracies for this song; without them the best accuracy so far stands in for
 *   "the previous session". bestTempoFactor only counts tempos played with accuracy ≥ 0.85.
 *   lastPracticed is the session's ISO start timestamp.
 */
import type { GuideLevel, Profile, SessionStats, SessionSummary, Song, SongProgress, SongStage, Struggle } from '../core/types';
import { suggestGuideLevel } from '../lights/guide';

export const MIN_TEMPO = 0.5;
export const MAX_TEMPO = 1.0;
export const START_TEMPO = 0.7;
/** One tempo adjustment step. */
export const TEMPO_STEP = 0.05;
/** Days of history kept per transition. */
export const MAX_HISTORY_DAYS = 60;
/** Accuracy needed for a tempo to count as "best tempo". */
export const BEST_TEMPO_MIN_ACCURACY = 0.85;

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
 * "Overnight effect": compare the latest day's median per transition with the previous practice day.
 * Returns improvements (positive deltaMs = faster now), best first. Messages like
 * "G→Am: 200 ms yesterday → 120 ms today".
 *
 * "Latest day" is the most recent date found anywhere in the song's transition history; only
 * transitions practised on that day are compared, each with its own previous practice day. When that
 * day is not the calendar day before, the message says "last time" instead of "yesterday".
 */
export function overnightEffect(
  progress: SongProgress,
): { key: string; beforeMs: number; afterMs: number; deltaMs: number; message: string }[] {
  const entries = Object.entries(progress.transitionHistory);
  let latest = '';
  for (const [, hist] of entries) for (const h of hist) if (h.date > latest) latest = h.date;
  if (!latest) return [];

  const out: { key: string; beforeMs: number; afterMs: number; deltaMs: number; message: string }[] = [];
  for (const [key, hist] of entries) {
    const sorted = [...hist].filter((h) => Number.isFinite(h.medianMs)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const today = sorted.filter((h) => h.date === latest).pop();
    const prev = sorted.filter((h) => h.date < latest).pop();
    if (!today || !prev) continue;
    const beforeMs = Math.round(prev.medianMs);
    const afterMs = Math.round(today.medianMs);
    const deltaMs = beforeMs - afterMs;
    if (deltaMs <= 0) continue;
    const when = daysBetween(prev.date, latest) === 1 ? 'yesterday' : 'last time';
    out.push({ key, beforeMs, afterMs, deltaMs, message: `${key}: ${beforeMs} ms ${when} → ${afterMs} ms today` });
  }
  return out.sort((a, b) => b.deltaMs - a.deltaMs || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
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

/** The next stage if this session meets the current stage's goal (one step at most). */
export function nextStage(stage: SongStage, summary: SessionSummary): SongStage {
  const acc = accuracyOf(summary.stats);
  const tempo = summary.tempoFactor;
  const play = summary.mode === 'playalong';
  if (summary.stats.stepsTotal <= 0) return stage;
  switch (stage) {
    case 'chords':
      return acc >= 0.85 - EPS && summary.mode === 'wait' && summary.guideLevel <= 1 ? 'pattern' : stage;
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
 * summary.startedAt), sessions count, and stage:
 *  chords → pattern: accuracy ≥ 0.85 in wait mode with guide ≤ 1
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
  const attempted = stats.stepsTotal > 0;

  const started = new Date(summary.startedAt);
  const date = Number.isNaN(started.getTime()) ? undefined : localDate(started);

  // Transition history.
  const history: Record<string, { date: string; medianMs: number }[]> = {};
  for (const [k, v] of Object.entries(progress.transitionHistory)) history[k] = v.map((h) => ({ ...h }));
  if (date) {
    for (const t of transitionReport(stats)) {
      const list = history[t.key] ?? [];
      const same = list.find((h) => h.date === date);
      if (same) same.medianMs = Math.round((same.medianMs + t.medianMs) / 2);
      else list.push({ date, medianMs: t.medianMs });
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      history[t.key] = list.slice(-MAX_HISTORY_DAYS);
    }
  }

  // Guide fade.
  const prior = previousAccuracies ?? (progress.sessions > 0 ? [progress.bestAccuracy] : []);
  const hesitation = median(stats.timingErrorsMs.filter((x) => Number.isFinite(x)).map((x) => Math.abs(x)));
  const guideLevel = attempted
    ? suggestGuideLevel(progress.guideLevel, [...prior, acc], hesitation)
    : progress.guideLevel;

  const playedTempo = Number.isFinite(summary.tempoFactor) ? summary.tempoFactor : progress.tempoFactor;

  const next: SongProgress = {
    ...progress,
    stage: nextStage(progress.stage, summary),
    bestAccuracy: attempted ? Math.max(progress.bestAccuracy, acc) : progress.bestAccuracy,
    bestTempoFactor:
      attempted && acc >= BEST_TEMPO_MIN_ACCURACY - EPS
        ? Math.max(progress.bestTempoFactor, round2(playedTempo))
        : progress.bestTempoFactor,
    tempoFactor: attempted ? suggestTempo(playedTempo, stats) : progress.tempoFactor,
    guideLevel,
    transitionHistory: history,
    sessions: progress.sessions + 1,
    lastPracticed: summary.startedAt,
  };
  return next;
}

export const STAGE_INFO: Record<SongStage, { title: string; goal: string }> = {
  chords: { title: 'Learn the chords', goal: 'Play the changes with the lights' },
  pattern: { title: 'Get the groove', goal: 'Play along with the band at a comfortable tempo' },
  noLights: { title: 'Lights off', goal: 'Play it from memory, close to full speed' },
  singer: { title: 'Ready for a singer', goal: 'Full tempo, both hands, no lights — steady enough to sing over' },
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
 * change, steady timing, even touch, hardest change to target) is added, and the wording variant is
 * picked from a hash of the stats. Works whether `progress` is before or after applySession.
 */
export function encouragement(stats: SessionStats, progress: SongProgress): string {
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
  } else if (stats.velocityStdDev > 0 && stats.velocityStdDev < 8) {
    detail = 'Lovely even touch, too.';
  } else if (report.length > 0) {
    detail = `${report[0].key} is the one to polish next — you're close.`;
  } else {
    detail = 'Keep it up!';
  }
  return `${opener} ${detail}`;
}
