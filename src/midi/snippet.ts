/**
 * "Record a snippet": work out the tempo, beat grid, metre, pickup and rhythm of something the
 * learner played freely (a melody, chords, or both), usually without a metronome, and turn it into
 * a Song (source 'recorded') that can be practised like an imported part.
 *
 * Pure TypeScript (no DOM). Input times are ms relative to the start of the recording (as
 * SessionRecorder writes them; sustain-pedal-held notes arrive already lengthened). Output times are
 * beats with beat 0 = the first downbeat; pickup notes have negative beats.
 *
 * The pipeline, in order:
 *  1. Clean up: drop broken notes, stop at a long silence (> SNIPPET_MAX_GAP_MS), keep at most
 *     SNIPPET_MAX_MS. Leading silence never matters: the grid is found from the notes.
 *  2. Onsets: notes starting within ONSET_GROUP_MS of each other are one onset (a chord). Each onset
 *     gets a weight (chords, bass notes, long and loud notes weigh more) and a "heaviness" — how
 *     strongly it should sit on a beat rather than between beats.
 *  3. Tempo: candidate beat periods come from an inter-onset-interval histogram (peaks and their
 *     simple multiples / fractions in 50–200 bpm), each refined ±4%. A candidate is scored by how well
 *     the onsets fit a grid of that beat split into 2, 4 (and 3 for triplets) with the best phase,
 *     per ~8 s window (so a little drift doesn't spoil the fit): on-beat onsets count fully, off-beat
 *     ones less (heavy ones much less — chords and long notes belong on beats), and beats with nothing
 *     on them count against it (that's what rules out double time). A mild prior prefers 70–130 bpm.
 *     Confidence = how clearly the winner beats the best clearly different tempo.
 *  4. Beat tracking: a phase-locked loop follows the beat from the opening (fitted on its own), then
 *     the beat times are re-fitted with a local weighted regression (±6 beats, robust to outliers)
 *     a few times, so a player who speeds up or slows down a little still lands on the right grid
 *     positions. Onsets snap to the simplest grid position that fits (beat, then 8th, then 16th).
 *     When nothing tells the on- and off-beat phases apart (even 8ths), the first note is on a beat.
 *     A pause the player didn't count through (after it, the old grid fits clearly worse than a
 *     fresh one) splits the take: each part is tracked on its own, and they are joined a whole
 *     number of beats apart, with the later part's bar lines on the take's (trackTake).
 *  5. Grid: straight 16ths, or triplet 8ths when the off-beat onsets clearly fit that better.
 *  6. Metre and downbeat: per beat an accent from harmonic change, bass notes, long notes, loud notes;
 *     3 or 4 beats per bar and the bar phase are the ones whose bar starts collect the most accent.
 *     Starting on a downbeat (the first note's beat, or the beat after a note between beats) is
 *     preferred (a pickup has to be clearly heard); 4 is the default when unclear.
 *  7. Notes: each onset's notes start at its quantised position; ends are quantised to the same grid
 *     (at least one grid step long), so legato stays legato and staccato stays short.
 *
 * With the app's click (opts.clickBpm) the tempo is known and so is the bar line: the recording
 * starts with a one-bar count-in, so beat 0 = recording start + beatsPerBar beats. The player's
 * steady lead or lag on the click (up to 120 ms) is measured and taken out before snapping. Notes
 * played during the count-in are a pickup; whole empty bars after it are skipped.
 */
import type { Hand, KeyName, Mode, NoteEvent, RecordedNote, SnippetInfo, Song } from '../core/types';
import { chooseSplitPoint, detectChordChart, fmtBeats, hashBytes, importSongFromMidi, slugify, writeMidiFile } from './midiFile';

// ─── Public API ─────────────────────────────────────────────────────────────

/** Fewest notes we try to find a beat in. */
export const MIN_SNIPPET_NOTES = 4;
/** Longest snippet analysed (ms from the first note); later notes are left out with a warning. */
export const SNIPPET_MAX_MS = 180_000;
/**
 * A silence longer than this (from the end of everything sounding to the next note) ends the
 * snippet: the learner has most likely stopped and is noodling or reaching for the mouse.
 */
export const SNIPPET_MAX_GAP_MS = 8_000;
/** Notes starting within this many ms of an onset's first note belong to that onset (a chord). */
export const ONSET_GROUP_MS = 45;
/** Below this tempo confidence the analysis warns that the beat wasn't clear. */
export const LOW_TEMPO_CONFIDENCE = 0.15;
/** The tempo range searched (bpm). Forced tempos (opts.bpm) may lie outside it. */
export const SNIPPET_BPM_RANGE: [number, number] = [50, 200];

export interface SnippetOptions {
  /**
   * Force the tempo (the UI's override, e.g. from `alternatives`). It picks the beat the grid is
   * found at (so double or half time re-reads the rhythm) and is the tempo reported and saved; the
   * grid itself still follows what was played, so the rhythm stays right.
   */
  bpm?: number;
  /** Force the metre (beats per bar, 2–12). */
  beatsPerBar?: number;
  /**
   * Recorded with the app's click at this tempo: the tempo is exact, the grid doesn't drift, and
   * beat 0 = recording start + one count-in bar (beatsPerBar beats, default 4). Wins over `bpm`.
   */
  clickBpm?: number;
}

export interface SnippetAlternative {
  bpm: number;
  beatsPerBar: number;
}

export interface SnippetAnalysis {
  /** Average tempo over the take, rounded to a whole bpm. */
  bpm: number;
  beatsPerBar: number;
  /** Time of beat 0 (the first downbeat), ms from the recording start. */
  downbeatMs: number;
  /**
   * The tracked beat times (ms from the recording start): beatTimesMs[i] is beat `firstGridBeat + i`
   * (firstGridBeat <= 0, so pickup beats are included). Follows the player's drift.
   */
  beatTimesMs: number[];
  firstGridBeat: number;
  /** 0–1: how clearly the chosen tempo beat the next best (1 with the click). */
  tempoConfidence: number;
  /** 0–1: how clearly the metre was heard (low = 4 was a default). */
  metreConfidence: number;
  kind: SnippetInfo['kind'];
  /** Beats before the first downbeat (0 = started on the downbeat). */
  pickupBeats: number;
  /** The quantisation grid used: 16ths, or triplet 8ths. */
  grid: 'straight' | 'triplet';
  /** In beats, quantised; beat 0 = first downbeat (pickup notes are negative). Hands split by pitch. */
  notes: NoteEvent[];
  /** Other readings worth offering in a picker (half / double time, the other metre), likeliest first. */
  alternatives: SnippetAlternative[];
  /** Plain-English notes about what was left out or unsure. */
  warnings: string[];
}

/**
 * Analyse a freely played snippet (see the module doc for the method). Throws a friendly Error
 * when there is too little to find a beat in (fewer than MIN_SNIPPET_NOTES notes, or everything
 * played at once without the click).
 */
export function analyseSnippet(notes: RecordedNote[], opts: SnippetOptions = {}): SnippetAnalysis {
  const { notes: clean, warnings } = prepare(notes);
  if (clean.length < MIN_SNIPPET_NOTES) {
    throw new Error('That was a bit short to find the beat. Play at least four notes and try again.');
  }
  const onsets = buildOnsets(clean);
  const forcedBpb = validBpb(opts.beatsPerBar);
  const click = opts.clickBpm !== undefined && opts.clickBpm > 0 && Number.isFinite(opts.clickBpm) ? opts.clickBpm : null;

  if (click !== null) return analyseWithClick(onsets, click, forcedBpb ?? 4, warnings);

  if (onsets.length < 3) {
    throw new Error('We need a few notes one after another to hear the beat. Try playing a little more.');
  }
  const forcedBpm = opts.bpm !== undefined && opts.bpm > 0 && Number.isFinite(opts.bpm) ? opts.bpm : null;
  const tempo = searchTempo(onsets, forcedBpm === null ? null : 60000 / forcedBpm);
  const tracked = trackTake(onsets, tempo.period, forcedBpb);
  if (tracked.resynced) {
    warnings.push('You paused part-way, so we picked the beat up again after the pause. Have a listen to check it.');
  }
  const q = snapAll(tracked.x, tracked.beats, tracked.step);
  const metre = chooseMetre(onsets, q, tracked.beats, tracked.step, forcedBpb);
  const kDown = firstDownbeat(q[0], metre.beatsPerBar, metre.phase);
  // A forced tempo is the one the song gets (the beat grid still follows what was played).
  const bpm = forcedBpm !== null
    ? Math.round(forcedBpm)
    : averageBpm(tracked.beats, q[0], q[q.length - 1], tempo.period, tracked.pauses);

  const tempoConfidence = forcedBpm === null ? tempo.confidence : 1;
  // Low enough that a clear take with a plausible half/double-time reading doesn't nag.
  if (forcedBpm === null && tempoConfidence < LOW_TEMPO_CONFIDENCE) {
    warnings.push("The beat wasn't very clear, so check the tempo (or record with the click).");
  }
  const alternatives = forcedBpm === null || forcedBpb === null
    ? buildAlternatives(bpm, metre, tempo, forcedBpm !== null, forcedBpb !== null)
    : [];

  return finish({
    onsets, q, beats: tracked.beats, step: tracked.step, kDown, bpm,
    beatsPerBar: metre.beatsPerBar, tempoConfidence, metreConfidence: forcedBpb === null ? metre.confidence : 1,
    alternatives, warnings,
  });
}

export interface SnippetMeta {
  title: string;
  /** ISO timestamp of the recording. */
  recordedAt: string;
  /** Override the detected key / mode. */
  key?: KeyName;
  mode?: Mode;
}

/**
 * Turn an analysis into a practisable Song. The notes go through writeMidiFile + importSongFromMidi
 * so the hand split, key and chord detection are exactly those of a MIDI import. A pickup is padded
 * into a bar of its own (like import does). Our own downbeat wins: when the import's pickup guess
 * disagrees, the reference is moved back onto our bar lines and the chart re-detected. A melody
 * (kind 'melody') stays in the right hand as a whole, so the ladder's level 1 is the whole line.
 *
 * id = `snippet-<slug>-<hash>` (hash of the notes, tempo, metre and recording time), source
 * 'recorded', tags ['snippet'], `snippet` info, and a short `notes` line.
 */
export function snippetToSong(analysis: SnippetAnalysis, meta: SnippetMeta): Song {
  const bpb = analysis.beatsPerBar;
  if (analysis.notes.length === 0) throw new Error('This snippet has no notes to practise.');
  const minStart = Math.min(...analysis.notes.map((n) => n.startBeat));
  const pad = minStart < -EPS ? bpb * Math.ceil(-minStart / bpb - EPS) : 0;
  const padded = analysis.notes.map((n) => ({ ...n, startBeat: round6(n.startBeat + pad) }));
  const bytes = writeMidiFile(padded, analysis.bpm, bpb);
  const title = meta.title.trim() || 'Recorded snippet';
  const imported = importSongFromMidi(bytes, { title, key: meta.key, mode: meta.mode });

  let reference = imported.reference ?? [];
  let chart = imported.chart;
  const ourFirst = Math.min(...padded.map((n) => n.startBeat));
  const theirFirst = reference.length > 0 ? Math.min(...reference.map((n) => n.startBeat)) : ourFirst;
  if (Math.abs(theirFirst - ourFirst) > EPS) {
    const back = ourFirst - theirFirst;
    reference = reference.map((n) => ({ ...n, startBeat: round6(n.startBeat + back) }));
    chart = detectChordChart(reference, { key: chart.key, mode: chart.mode, beatsPerBar: bpb, bpm: analysis.bpm });
  }
  chart = { ...chart, bpm: analysis.bpm, beatsPerBar: bpb };
  // A melody is one line, played by one hand: the pitch split would hand its low notes to the left
  // hand, and the ladder would then give them to the app at level 1. Keep the whole line together.
  if (analysis.kind === 'melody') reference = reference.map((n) => (n.hand === 'R' ? n : { ...n, hand: 'R' as Hand }));

  const kindText = analysis.kind === 'mixed' ? 'melody and chords' : analysis.kind;
  const pickupText = analysis.pickupBeats > EPS ? `, ${fmtBeats(analysis.pickupBeats)} pickup` : '';
  const hashInput = new Uint8Array([...bytes, ...[...meta.recordedAt].map((c) => c.charCodeAt(0) & 0xff)]);
  return {
    id: `snippet-${slugify(title, 'snippet')}-${hashBytes(hashInput)}`,
    title,
    source: 'recorded',
    chart,
    defaultStyleId: 'reference',
    reference,
    tags: ['snippet'],
    notes: `Recorded snippet: ${analysis.bpm} bpm, ${bpb}/4, ${kindText}${pickupText}.`,
    snippet: { recordedAt: meta.recordedAt, kind: analysis.kind, tempoConfidence: analysis.tempoConfidence },
  };
}

// ─── Small helpers ──────────────────────────────────────────────────────────

const EPS = 1e-6;
const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const mod = (a: number, m: number): number => ((a % m) + m) % m;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function validBpb(v: number | undefined): number | null {
  return v !== undefined && Number.isInteger(v) && v >= 2 && v <= 12 ? v : null;
}

function quantise(x: number, step: number): number {
  return round6(Math.round(x / step) * step);
}

/** Timing spread assumed when snapping an onset to the grid (ms). */
const SNAP_SIGMA_MS = 30;

/**
 * Snap an onset's beat position to the grid, preferring simpler positions: cost = (timing error /
 * 30 ms)² + 0 on a beat, 0.5 on an 8th, 1.5 on a 16th (0.8 on a triplet 8th). So a chord played
 * 45 ms late at a fast tempo stays on its beat instead of becoming a 16th, while real 16ths (a few
 * ms off their spot) are kept. `periodMs` is the local beat length.
 */
function snapOnset(x: number, step: number, periodMs: number): number {
  const levels: [number, number][] = step < 0.3 ? [[1, 0], [0.5, 0.5], [0.25, 1.5]] : [[1, 0], [1 / 3, 0.8]];
  let best = { q: quantise(x, step), cost: Infinity };
  for (const [unit, penalty] of levels) {
    const q = Math.round(x / unit) * unit;
    const cost = (((x - q) * periodMs) / SNAP_SIGMA_MS) ** 2 + penalty;
    if (cost < best.cost - EPS) best = { q: round6(q), cost };
  }
  return best.q;
}

/** snapOnset for every onset position on a beat map. */
function snapAll(x: number[], beats: number[], step: number): number[] {
  return x.map((v) => {
    const k = clamp(Math.floor(v), 0, beats.length - 2);
    return snapOnset(v, step, beats[k + 1] - beats[k]);
  });
}

// ─── 1. Clean-up ────────────────────────────────────────────────────────────

/** Notes shorter than this (or with no length) are treated as this long: a key tap still has a length. */
const MIN_NOTE_MS = 30;

function prepare(input: RecordedNote[]): { notes: RecordedNote[]; warnings: string[] } {
  const warnings: string[] = [];
  const sorted = input
    .filter((n) => Number.isFinite(n.midi) && Number.isFinite(n.startMs))
    .map((n) => ({
      midi: clamp(Math.round(n.midi), 0, 127),
      velocity: clamp(Math.round(Number.isFinite(n.velocity) ? n.velocity : 64), 1, 127),
      startMs: Math.max(0, n.startMs),
      durMs: Number.isFinite(n.durMs) && n.durMs > MIN_NOTE_MS ? n.durMs : MIN_NOTE_MS,
    }))
    .sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);
  if (sorted.length === 0) return { notes: [], warnings };

  let cut = sorted.length;
  let soundingUntil = -Infinity;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].startMs - soundingUntil > SNIPPET_MAX_GAP_MS) {
      cut = i;
      warnings.push('You paused for a long time, so only the part before the pause was kept.');
      break;
    }
    soundingUntil = Math.max(soundingUntil, sorted[i].startMs + sorted[i].durMs);
  }
  const t0 = sorted[0].startMs;
  const kept = sorted.slice(0, cut).filter((n) => n.startMs - t0 <= SNIPPET_MAX_MS);
  if (kept.length < cut) warnings.push('Snippets can be up to 3 minutes long, so the rest was left out.');
  return { notes: kept, warnings };
}

// ─── 2. Onsets ──────────────────────────────────────────────────────────────

interface Onset {
  /** Mean start time of its notes, ms. */
  t: number;
  notes: RecordedNote[];
  /** Evidence weight for the beat search (about 0.8–2.6). */
  w: number;
  /** 0–1: how much this onset wants to be on a beat (chords, bass and long notes do). */
  heavy: number;
  /** Contains a note of the lower (left-hand) part. */
  bass: boolean;
  /** Loudest velocity. */
  vel: number;
}

function buildOnsets(notes: RecordedNote[]): Onset[] {
  const groups: RecordedNote[][] = [];
  for (const n of notes) {
    const g = groups[groups.length - 1];
    if (g && n.startMs - g[0].startMs <= ONSET_GROUP_MS) g.push(n);
    else groups.push([n]);
  }
  const times = groups.map((g) => g.reduce((s, n) => s + n.startMs, 0) / g.length);
  const medIoi = median(times.slice(1).map((t, i) => t - times[i])) || 500;
  // A bass part exists when the pitches clearly fall into a lower and an upper part.
  const split = chooseSplitPoint(notes);
  const below = notes.filter((n) => n.midi < split).length;
  const pitches = notes.map((n) => n.midi);
  const twoParts =
    below >= notes.length * 0.1 && notes.length - below >= notes.length * 0.1 &&
    Math.max(...pitches) - Math.min(...pitches) >= 12;
  const meanVel = notes.reduce((s, n) => s + n.velocity, 0) / notes.length;

  return groups.map((g, i) => {
    const size = clamp((new Set(g.map((n) => n.midi)).size - 1) / 2, 0, 1);
    const bass = twoParts && Math.min(...g.map((n) => n.midi)) < split;
    const ioi = i + 1 < groups.length ? times[i + 1] - times[i] : Math.max(...g.map((n) => n.durMs));
    const long = clamp(ioi / (2 * medIoi), 0, 1);
    const vel = Math.max(...g.map((n) => n.velocity));
    const accent = clamp((vel - meanVel) / 40, -0.5, 0.5);
    return {
      t: times[i],
      notes: g,
      w: 1 + 0.6 * size + 0.4 * (bass ? 1 : 0) + 0.4 * long + 0.4 * accent,
      heavy: clamp(0.7 * size + 0.5 * (bass ? 1 : 0) + 0.4 * long, 0, 1),
      bass,
      vel,
    };
  });
}

// ─── 3. Tempo search ────────────────────────────────────────────────────────

const MIN_PERIOD = 60000 / SNIPPET_BPM_RANGE[1];
const MAX_PERIOD = 60000 / SNIPPET_BPM_RANGE[0];
/** Timing spread tolerated around a grid point (ms); a human is easily ±30 ms. */
const SIGMA_MS = 35;
const WINDOW_MS = 8000;

/** Mild tempo prior: flat in 70–130 bpm, falling off by a log-Gaussian (half an octave) outside. */
function tempoPrior(period: number): number {
  const bpm = 60000 / period;
  const d = bpm < 70 ? Math.log2(70 / bpm) : bpm > 130 ? Math.log2(bpm / 130) : 0;
  return Math.exp((-d * d) / (2 * 0.5 * 0.5));
}

/**
 * How well an onset at beat fraction `r` (−0.5..0.5) fits the grid: 1 on the beat, less on an 8th,
 * a 16th or a triplet — and heavy onsets (chords, bass, long notes) lose more off the beat, which is
 * what makes the beat line up with the chords rather than with whatever is busiest.
 */
function levelFit(r: number, period: number, sigma: number, heavy: number): number {
  const g = (distBeats: number): number => Math.exp(-0.5 * ((distBeats * period) / sigma) ** 2);
  const dist = (sub: number): number => Math.abs(r * sub - Math.round(r * sub)) / sub;
  return Math.max(
    g(Math.abs(r)),
    (0.65 - 0.25 * heavy) * g(dist(2)),
    (0.4 - 0.2 * heavy) * g(dist(4)),
    (0.45 - 0.2 * heavy) * g(dist(3)),
  );
}

/**
 * Fitness of a fixed grid (period, phase = time of some beat) for a run of onsets:
 * E (weighted share of onsets explained, see levelFit) × (0.5 + 0.5 × share of beats with an onset)
 * × a touch accent bonus. The occupancy term is what stops double time from winning: half its
 * beats would be empty. The accent bonus is what tells "8ths at 80" from "quarters at 160": players
 * lean on the beat, so when the onsets on beats are clearly louder than those on the 8ths in
 * between (at least 3 of each), that grid gains up to 25% (and loses up to 10% the other way round).
 */
function gridFitness(onsets: Onset[], period: number, phase: number): number {
  const sigma = Math.min(SIGMA_MS, 0.1 * period);
  let num = 0;
  let den = 0;
  const occupied = new Set<number>();
  let onVel = 0;
  let nOn = 0;
  let offVel = 0;
  let nOff = 0;
  for (const o of onsets) {
    const x = (o.t - phase) / period;
    const k = Math.round(x);
    const r = x - k;
    num += o.w * levelFit(r, period, sigma, o.heavy);
    den += o.w;
    const ms = Math.abs(r) * period;
    if (ms <= 2.5 * sigma) {
      occupied.add(k);
      onVel += o.vel;
      nOn++;
    } else if (Math.abs(ms - period / 2) <= 2 * sigma) {
      offVel += o.vel;
      nOff++;
    }
  }
  const k0 = Math.round((onsets[0].t - phase) / period);
  const k1 = Math.round((onsets[onsets.length - 1].t - phase) / period);
  const occupancy = Math.min(1, occupied.size / Math.max(1, k1 - k0 + 1));
  const lean = nOn >= 3 && nOff >= 3 ? (onVel / nOn - offVel / nOff) / 20 : 0;
  const accent = 1 + (lean >= 0 ? 0.25 * Math.min(1, lean) : 0.1 * Math.max(-1, lean));
  return den > 0 ? (num / den) * (0.5 + 0.5 * occupancy) * accent : 0;
}

/** One Newton-ish step: move the phase by the weighted mean timing error of the onsets near the 8th grid. */
function refinePhase(onsets: Onset[], period: number, phase: number): number {
  const sigma = Math.min(SIGMA_MS, 0.1 * period);
  let sum = 0;
  let wsum = 0;
  for (const o of onsets) {
    const x = (o.t - phase) / period;
    const errMs = (x - Math.round(x * 2) / 2) * period;
    if (Math.abs(errMs) > 2 * sigma) continue;
    sum += o.w * errMs;
    wsum += o.w;
  }
  return wsum > 0 ? phase + sum / wsum : phase;
}

/** Best phase for a fixed period: "beat through one of the heavier onsets", then refined. */
function bestPhase(onsets: Onset[], period: number): { fitness: number; phase: number } {
  const anchors = [...onsets].sort((a, b) => b.w - a.w || a.t - b.t).slice(0, 24);
  let best = { fitness: -1, phase: onsets[0].t };
  for (const a of anchors) {
    const f = gridFitness(onsets, period, a.t);
    if (f > best.fitness) best = { fitness: f, phase: a.t };
  }
  const refined = refinePhase(onsets, period, best.phase);
  const f = gridFitness(onsets, period, refined);
  return f >= best.fitness ? { fitness: f, phase: refined } : best;
}

/** Split the take into ~8 s windows (a short take is one window). */
function windowsOf(onsets: Onset[]): Onset[][] {
  const span = onsets[onsets.length - 1].t - onsets[0].t;
  if (span <= WINDOW_MS * 1.5) return [onsets];
  const out: Onset[][] = [];
  let cur: Onset[] = [];
  let start = onsets[0].t;
  for (const o of onsets) {
    if (o.t - start >= WINDOW_MS && cur.length >= 4) {
      out.push(cur);
      cur = [];
      start = o.t;
    }
    cur.push(o);
  }
  const last = out[out.length - 1];
  if (cur.length < 4 || cur[cur.length - 1].t - cur[0].t < WINDOW_MS / 2) last.push(...cur);
  else out.push(cur);
  return out;
}

/**
 * Candidate beat periods from the inter-onset-interval histogram (all onset pairs up to 2.4 s apart,
 * weighted by both onsets' weights, 1.5% log bins, lightly smoothed): the strongest peaks and their
 * simple multiples and fractions (×1, 2, 3, 4, ½, ⅓, ¼, ⅔, 3⁄2) inside the searched range.
 */
function ioiCandidates(onsets: Onset[]): number[] {
  const lo = 100;
  const ratio = 1.015;
  const nBins = Math.ceil(Math.log(2400 / lo) / Math.log(ratio)) + 1;
  const hist = new Array<number>(nBins).fill(0);
  for (let i = 0; i < onsets.length; i++) {
    for (let j = i + 1; j < onsets.length; j++) {
      const d = onsets[j].t - onsets[i].t;
      if (d > 2400) break;
      if (d < lo) continue;
      hist[Math.round(Math.log(d / lo) / Math.log(ratio))] += onsets[i].w * onsets[j].w;
    }
  }
  const smooth = hist.map((_, i) =>
    [-2, -1, 0, 1, 2].reduce((s, k) => s + (hist[i + k] ?? 0) * (3 - Math.abs(k)), 0));
  const max = Math.max(...smooth);
  const peaks = smooth
    .map((v, i) => ({ v, i }))
    .filter(({ v, i }) => v > 0.1 * max && v >= (smooth[i - 1] ?? 0) && v > (smooth[i + 1] ?? 0))
    .sort((a, b) => b.v - a.v)
    .slice(0, 10)
    .map(({ i }) => lo * ratio ** i);
  const out: number[] = [];
  for (const p of peaks) {
    for (const m of [1, 2, 3, 4, 1 / 2, 1 / 3, 1 / 4, 2 / 3, 3 / 2]) {
      const c = p * m;
      if (c < MIN_PERIOD * 0.98 || c > MAX_PERIOD * 1.02) continue;
      if (!out.some((o) => Math.abs(Math.log(o / c)) < Math.log(1.02))) out.push(c);
    }
  }
  if (out.length < 3) {
    // Too little structure for the histogram: fall back to a coarse sweep of the whole range.
    for (let c = MIN_PERIOD; c <= MAX_PERIOD; c *= 1.04) out.push(c);
  }
  return out;
}

interface TempoResult {
  period: number;
  confidence: number;
  /** Prior-weighted score of any period (memoised), for ranking alternatives. */
  scoreOf: (period: number) => number;
  bestScore: number;
}

function searchTempo(onsets: Onset[], forcedPeriod: number | null): TempoResult {
  const windows = windowsOf(onsets);
  const wWeights = windows.map((w) => w.reduce((s, o) => s + o.w, 0));
  const wTotal = wWeights.reduce((a, b) => a + b, 0);
  const memo = new Map<number, number>();
  const fitness = (period: number): number => {
    const key = Math.round(period * 10);
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const f = windows.reduce((s, w, i) => s + wWeights[i] * bestPhase(w, period).fitness, 0) / wTotal;
    memo.set(key, f);
    return f;
  };
  const scoreOf = (period: number): number => fitness(period) * (forcedPeriod === null ? tempoPrior(period) : 1);

  const seeds = forcedPeriod === null ? ioiCandidates(onsets) : [forcedPeriod];
  const spread = forcedPeriod === null ? 0.04 : 0.03;
  let best = { period: seeds[0], score: -1 };
  const scored: { period: number; score: number }[] = [];
  for (const seed of seeds) {
    for (let s = -spread; s <= spread + EPS; s += 0.005) {
      const p = seed * (1 + s);
      const score = scoreOf(p);
      scored.push({ period: p, score });
      if (score > best.score) best = { period: p, score };
    }
  }
  // Confidence: the winner against the best clearly different tempo (> 8% away), times how well
  // the winner explains the notes at all.
  const runnerUp = scored
    .filter((c) => Math.abs(Math.log(c.period / best.period)) > Math.log(1.08))
    .reduce((m, c) => Math.max(m, c.score), 0);
  const margin = best.score > 0 ? (best.score - runnerUp) / best.score : 0;
  const confidence = forcedPeriod === null
    ? Math.round(clamp(margin / 0.35, 0, 1) * clamp(fitness(best.period) / 0.7, 0, 1) * 100) / 100
    : 1;
  return {
    period: best.period,
    confidence,
    scoreOf,
    bestScore: best.score,
  };
}

// ─── 4. Beat tracking ───────────────────────────────────────────────────────

/** Continuous beat position of time t on a beat map (piecewise linear, extrapolated at the ends). */
function posOf(beats: number[], t: number): number {
  const n = beats.length;
  if (t <= beats[0]) return (t - beats[0]) / (beats[1] - beats[0]);
  if (t >= beats[n - 1]) return n - 1 + (t - beats[n - 1]) / (beats[n - 1] - beats[n - 2]);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - beats[lo]) / (beats[hi] - beats[lo]);
}

/** Time of continuous beat position x on a beat map. */
function timeOf(beats: number[], x: number): number {
  const n = beats.length;
  if (x <= 0) return beats[0] + x * (beats[1] - beats[0]);
  if (x >= n - 1) return beats[n - 1] + (x - (n - 1)) * (beats[n - 1] - beats[n - 2]);
  const k = Math.floor(x);
  return beats[k] + (x - k) * (beats[k + 1] - beats[k]);
}

/**
 * Straight 16ths, or triplet 8ths when the off-beat onsets fit that clearly better (at least 3 of
 * them, and less than 40% of the squared error).
 */
function chooseStep(onsets: Onset[], x: number[]): number {
  let e4 = 0;
  let e3 = 0;
  let off = 0;
  x.forEach((v, i) => {
    if (Math.abs(v - Math.round(v)) < 0.1) return;
    off++;
    const d4 = Math.abs(v * 4 - Math.round(v * 4)) / 4;
    const d3 = Math.abs(v * 3 - Math.round(v * 3)) / 3;
    e4 += onsets[i].w * d4 * d4;
    e3 += onsets[i].w * d3 * d3;
  });
  return off >= 3 && e3 < 0.4 * e4 ? 1 / 3 : 1 / 4;
}

const TRACK_HALF_WINDOW = 6;
const TRACK_ROUNDS = 5;

/**
 * Follow the player's drift. Starting from followBeats' first guess, every onset gets a grid
 * position; then each beat's time is re-estimated by a weighted linear regression of onset time on
 * grid position over the neighbouring ±6 beats (tricube taper; on-beat onsets count most; bisquare
 * down-weighting of onsets far off their grid point, so a misheard note can't drag the beat). Two
 * coarse rounds on the 8th grid, then three on the final grid (16ths or triplets, chosen then).
 */
function trackBeats(onsets: Onset[], period: number): { beats: number[]; x: number[]; step: number } {
  let beats = followBeats(onsets, period);
  const K = beats.length - 1;
  let x = onsets.map((o) => posOf(beats, o.t));
  let step = 0.25;

  for (let iter = 0; iter < TRACK_ROUNDS; iter++) {
    // Coarse rounds first: on the 8th grid an onset may be up to ¼ beat off and still be assigned
    // right, so drift the first guess missed is caught before the fine grid is trusted.
    const coarse = iter < 2;
    if (iter === 2) step = chooseStep(onsets, x);
    const fitStep = coarse ? 0.5 : step;
    const cutoff = coarse ? 0.3 : 0.2;
    const q = coarse ? x.map((v) => quantise(v, fitStep)) : snapAll(x, beats, step);
    const pts = onsets.map((o, i) => {
      const res = x[i] - q[i];
      const level = Math.abs(q[i] - Math.round(q[i])) < EPS ? 1 : Math.abs(q[i] * 2 - Math.round(q[i] * 2)) < EPS ? 0.7 : 0.4;
      const robust = Math.abs(res) < cutoff ? (1 - (res / cutoff) ** 2) ** 2 : 0;
      return { q: q[i], t: o.t, w: o.w * level * robust };
    });
    const next = new Array<number>(K + 1);
    for (let k = 0; k <= K; k++) {
      const localPeriod = k < K ? beats[k + 1] - beats[k] : beats[k] - beats[k - 1];
      let fitted: number | null = null;
      for (let h = TRACK_HALF_WINDOW; h <= 4 * TRACK_HALF_WINDOW && fitted === null; h *= 2) {
        fitted = localFit(pts, k, h, period, localPeriod);
      }
      next[k] = fitted ?? beats[k];
    }
    for (let k = 1; k <= K; k++) next[k] = Math.max(next[k], next[k - 1] + 0.5 * period);
    beats = next;
    x = onsets.map((o) => posOf(beats, o.t));
  }
  return { beats, x, step };
}

/**
 * First guess of the beat times, following the player from the start like a phase-locked loop:
 * the grid's phase and period come from the first ~8 beats alone (period within ±13% of the take's
 * average, so a player who speeds up or slows down a lot still starts on the opening's own tempo), then each next beat is predicted one period on and
 * nudged towards the onsets around it (within ±0.3 beat, Gaussian-weighted so 16ths barely count
 * and 8ths not at all; wide enough to catch a beat played very late without losing the thread);
 * the period follows a fifth of each error.
 * Continuity keeps the beat count right even where half the beats are empty. Beat 0 is one beat
 * before the beat nearest the first onset; the beats run on to two past the last onset.
 */
/** How far from a predicted beat (in beats) onsets still pull it, and the Gaussian width of the pull. */
const PLL_REACH = 0.3;
const PLL_SIGMA = 0.12;
/** The grid through the first note wins when it fits within this share of the best grid. */
const FIRST_ON_BEAT_SLACK = 0.05;

function followBeats(onsets: Onset[], period: number): number[] {
  const t0 = onsets[0].t;
  const head = onsets.filter((o) => o.t < t0 + 8 * period);
  // The opening's own tempo may differ from the take's average by a few percent: fit it too.
  let start = { fitness: -1, phase: t0, period };
  for (let f = 0.87; f <= 1.13 + EPS; f += 0.005) {
    const b = bestPhase(head.length >= 3 ? head : onsets, period * f);
    if (b.fitness > start.fitness + EPS || (Math.abs(b.fitness - start.fitness) <= EPS && Math.abs(f - 1) < Math.abs(start.period / period - 1))) {
      start = { ...b, period: period * f };
    }
  }
  // Evenly played 8ths with no bass and no lean fit the on- and off-beat phases about equally: then
  // take the first note to be on a beat (a take starts on the beat unless it clearly doesn't).
  const h = head.length >= 3 ? head : onsets;
  const x0 = (t0 - start.phase) / start.period;
  if (Math.abs(x0 - Math.round(x0)) * start.period > Math.min(SIGMA_MS, 0.1 * start.period)) {
    for (const cand of [t0, refinePhase(h, start.period, t0)]) {
      const f = gridFitness(h, start.period, cand);
      if (f >= start.fitness * (1 - FIRST_ON_BEAT_SLACK)) {
        start = { fitness: f, phase: cand, period: start.period };
        break;
      }
    }
  }
  const phase = start.phase;
  const beats = [phase + (Math.floor((t0 - phase) / start.period + 0.5) - 1) * start.period];
  const end = onsets[onsets.length - 1].t + 2 * period;
  let p = start.period;
  let i = 0;
  while (beats[beats.length - 1] < end) {
    const pred = beats[beats.length - 1] + p;
    while (i < onsets.length && onsets[i].t < pred - PLL_REACH * p) i++;
    let sw = 0;
    let se = 0;
    for (let j = i; j < onsets.length && onsets[j].t <= pred + PLL_REACH * p; j++) {
      const e = onsets[j].t - pred;
      const g = onsets[j].w * Math.exp(-0.5 * (e / (PLL_SIGMA * p)) ** 2);
      sw += g;
      se += g * e;
    }
    if (sw > 0.05) {
      const e = se / sw;
      beats.push(pred + 0.6 * e);
      p = clamp(p + 0.2 * e, 0.8 * period, 1.25 * period);
    } else beats.push(pred);
  }
  return beats;
}

/** Weighted local linear fit t ≈ a + b(q − k) around beat k; null when too little is nearby. */
function localFit(
  pts: { q: number; t: number; w: number }[], k: number, h: number, period: number, localPeriod: number,
): number | null {
  let sw = 0;
  let sq = 0;
  let st = 0;
  let n = 0;
  const ws: number[] = [];
  for (const p of pts) {
    const d = Math.abs(p.q - k) / (h + 1);
    const w = d < 1 && p.w > 0 ? p.w * (1 - d ** 3) ** 3 : 0;
    ws.push(w);
    if (w <= 0) continue;
    sw += w;
    sq += w * p.q;
    st += w * p.t;
    n++;
  }
  if (n < 2 || sw <= EPS) return null;
  const mq = sq / sw;
  const mt = st / sw;
  let sqq = 0;
  let sqt = 0;
  pts.forEach((p, i) => {
    if (ws[i] <= 0) return;
    sqq += ws[i] * (p.q - mq) ** 2;
    sqt += ws[i] * (p.q - mq) * (p.t - mt);
  });
  // With all nearby onsets on (almost) one grid point the slope is unknown: keep the local period.
  const slope = sqq / sw > 0.25 ? clamp(sqt / sqq, 0.8 * period, 1.25 * period) : localPeriod;
  return mt + slope * (k - mq);
}

/** Mean beat length from the first to the last onset's beat, leaving out pauses (beat ranges). */
function averageBpm(
  beats: number[], qFirst: number, qLast: number, fallbackPeriod: number, pauses: [number, number][] = [],
): number {
  const a = Math.floor(qFirst + EPS);
  const b = Math.max(a + 1, Math.ceil(qLast - EPS));
  let ms = timeOf(beats, b) - timeOf(beats, a);
  let n = b - a;
  for (const [from, to] of pauses) {
    const lo = Math.max(a, from);
    const hi = Math.min(b, to);
    if (hi <= lo) continue;
    ms -= timeOf(beats, hi) - timeOf(beats, lo);
    n -= hi - lo;
  }
  const period = ms > 0 && n > 0 ? ms / n : fallbackPeriod;
  return Math.round(60000 / period);
}

// ─── 4b. Pauses ─────────────────────────────────────────────────────────────

/** A silence at least this long (in beats, and in ms) may be a pause the player didn't count through. */
const PAUSE_BEATS = 0.9;
const PAUSE_MIN_MS = 400;
/** Fewest onsets on each side of a pause for the beat to be picked up again after it. */
const RESYNC_MIN_ONSETS = 4;
/** After a pause the old grid, carried on, must fit what follows this well (vs its own best grid). */
const CARRY_ON_FIT = 0.85;
/** A part's own bar phase must beat its next best by this much before it is moved onto the bar lines. */
const BAR_SNAP_MARGIN = 0.15;

interface Tracked {
  beats: number[];
  x: number[];
  step: number;
  /** The take was split at a pause the player didn't count through, and re-synced after it. */
  resynced: boolean;
  /** Beat-index ranges [from, to] of those pauses (left out of the average tempo). */
  pauses: [number, number][];
}

/**
 * Beat tracking for the whole take, allowing for pauses. The phase-locked loop can't find its way
 * back after a silence that wasn't a whole number of beats (it only reaches ±0.3 beat), so the take
 * is split where, after a silence of about a beat or more, carrying the grid on fits the next few
 * beats clearly worse than a fresh grid does. Each part is tracked on its own, and the parts are
 * joined a whole number of beats apart; with the metre known, a part whose own bar lines are clear
 * is moved (by the fewest beats) so they land on the take's bar lines — after a pause the player
 * starts again at the top of a bar, not halfway through one.
 */
function trackTake(onsets: Onset[], period: number, forcedBpb: number | null): Tracked {
  const groups = splitAtPauses(onsets, period);
  if (groups.length === 1) return { ...trackBeats(onsets, period), resynced: false, pauses: [] };
  const tracks = groups.map((g) => trackBeats(g, period));
  const rounded = joinGroups(groups, tracks, period, null);
  let bpb = forcedBpb;
  if (bpb === null) {
    const q = snapAll(rounded.x, rounded.beats, rounded.step);
    bpb = chooseMetre(onsets, q, rounded.beats, rounded.step, null).beatsPerBar;
  }
  return joinGroups(groups, tracks, period, bpb);
}

function noteEnd(o: Onset): number {
  return Math.max(...o.notes.map((n) => n.startMs + n.durMs));
}

/** The take's onsets in runs, split at pauses the player didn't count through (see trackTake). */
function splitAtPauses(onsets: Onset[], period: number): Onset[][] {
  const groups: Onset[][] = [];
  let cur: Onset[] = [];
  let soundingUntil = -Infinity;
  const minSilence = Math.max(PAUSE_MIN_MS, PAUSE_BEATS * period);
  onsets.forEach((o, i) => {
    if (cur.length >= RESYNC_MIN_ONSETS && o.t - soundingUntil >= minSilence) {
      const head = onsets.slice(i).filter((h) => h.t < o.t + 8 * period);
      if (head.length >= RESYNC_MIN_ONSETS && !carriesOn(cur, head, period)) {
        groups.push(cur);
        cur = [];
      }
    }
    cur.push(o);
    soundingUntil = Math.max(soundingUntil, noteEnd(o));
  });
  groups.push(cur);
  return groups;
}

/** Does the beat of `before`, carried on through the pause, fit `head` about as well as its own best grid? */
function carriesOn(before: Onset[], head: Onset[], period: number): boolean {
  const beats = trackBeats(before, period).beats;
  const j = clamp(Math.ceil(posOf(beats, before[before.length - 1].t) - EPS), 1, beats.length - 1);
  const p = beats[j] - beats[j - 1];
  const phase = beats[j];
  const carried = Math.max(gridFitness(head, p, phase), gridFitness(head, p, refinePhase(head, p, phase)));
  return carried >= CARRY_ON_FIT * bestPhase(head, p).fitness;
}

/**
 * The bar phase (beat index mod bpb, on the part's own beat map) a part's own accents clearly ask
 * for, or null when it isn't clear.
 */
function ownBarPhase(onsets: Onset[], t: { beats: number[]; x: number[]; step: number }, bpb: number): number | null {
  const q = snapAll(t.x, t.beats, t.step);
  const score = metreScorer(onsets, q, t.beats, t.step);
  const scores = Array.from({ length: bpb }, (_, r) => score(bpb, r));
  const order = scores.map((v, r) => ({ v, r })).sort((a, b) => b.v - a.v);
  return order[0].v - order[1].v >= BAR_SNAP_MARGIN ? order[0].r : null;
}

/**
 * One beat map for the whole take from the parts' own maps: each part keeps its beats (the earlier
 * part up to the beat after its last onset, the later from the beat before its first), and the pause
 * between gets a whole number of beats — the nearest to the time that passed, or, with `bpb`, the
 * nearest that puts the later part's clear bar lines on the take's.
 */
function joinGroups(
  groups: Onset[][], tracks: { beats: number[]; step: number }[], period: number, bpb: number | null,
): Tracked {
  let comb = [...tracks[0].beats];
  const pauses: [number, number][] = [];
  let refPhase: number | null = null;
  if (bpb !== null) refPhase = ownBarPhase(groups[0], { ...tracks[0], x: groups[0].map((o) => posOf(tracks[0].beats, o.t)) }, bpb);
  for (let g = 1; g < groups.length; g++) {
    const prev = groups[g - 1];
    const tb = tracks[g].beats;
    const jA = clamp(Math.ceil(posOf(comb, prev[prev.length - 1].t) - EPS), 1, comb.length - 1);
    comb = comb.slice(0, jA + 1);
    const t0 = comb[jA];
    const pA = comb[jA] - comb[jA - 1];
    let iB = clamp(Math.floor(posOf(tb, groups[g][0].t) + EPS), 0, tb.length - 2);
    while (iB + 2 < tb.length && tb[iB] <= t0 + 0.25 * period) iB++;
    const t1 = tb[iB];
    const dc = posOf(comb, t1) - iB;
    const dMin = jA + 1 - iB;
    let d = Math.max(dMin, Math.round(dc));
    if (bpb !== null) {
      const local = { beats: tb, step: tracks[g].step, x: groups[g].map((o) => posOf(tb, o.t)) };
      const own = ownBarPhase(groups[g], local, bpb);
      if (own !== null && refPhase === null) refPhase = mod(own + d, bpb);
      else if (own !== null && refPhase !== null) {
        const base = refPhase - own;
        let k = base + bpb * Math.round((dc - base) / bpb);
        if (k < dMin) k += bpb * Math.ceil((dMin - k) / bpb);
        d = k;
      }
    }
    // The pause: carry on at the earlier part's beat (its ringing notes end at its tempo), never
    // running into the later part's first beat.
    const n = iB + d - jA;
    pauses.push([jA, jA + n]);
    const room = t1 - t0;
    for (let k = 1; k < n; k++) {
      const even = t0 + (room * k) / n;
      const carried = Math.min(t0 + k * pA, t1 - (n - k) * 0.25 * pA);
      comb.push(room > n * 0.25 * pA && carried > comb[comb.length - 1] ? carried : even);
    }
    comb.push(...tb.slice(iB));
  }
  for (let k = 1; k < comb.length; k++) if (!(comb[k] > comb[k - 1])) comb[k] = comb[k - 1] + 0.05 * period;
  const x = groups.flat().map((o) => posOf(comb, o.t));
  return { beats: comb, x, step: chooseStep(groups.flat(), x), resynced: true, pauses };
}

// ─── 6. Metre and downbeat ──────────────────────────────────────────────────

interface MetreResult {
  beatsPerBar: number;
  /** Beat index (mod beatsPerBar) of the bar lines. */
  phase: number;
  confidence: number;
  /** Best score of the other metre (3 ↔ 4), for alternatives. */
  otherBeatsPerBar: number;
}

/** Bar-start bonus for starting right on the downbeat: a pickup has to be clearly heard. */
const NO_PICKUP_BONUS = 0.4;

/**
 * Scores a metre and bar phase. Per-beat accent = harmonic change from the previous beat (1 − cosine of the sounding pitch-class
 * durations) + a bass note on the beat (0.8) + an agogic accent (time to the next onset, 0.6 at two
 * beats) + loudness (0.4) + any onset on the beat (0.3). For 3 and 4 beats per bar and each bar
 * phase, the score is the mean accent on bar starts minus the mean elsewhere (+ NO_PICKUP_BONUS when
 * the first note's beat — or the next beat, for a note between beats — is on that phase).
 */
function metreScorer(onsets: Onset[], q: number[], beats: number[], step: number): (m: number, r: number) => number {
  const kA = Math.floor(q[0] + EPS);
  const kB = Math.floor(q[q.length - 1] + EPS);
  const nBeats = kB - kA + 1;
  const hist = Array.from({ length: nBeats + 1 }, () => new Array<number>(12).fill(0));
  onsets.forEach((o, i) => {
    for (const n of o.notes) {
      const s = q[i];
      const e = Math.max(s + step, quantise(posOf(beats, n.startMs + n.durMs), step));
      for (let k = Math.max(kA, Math.floor(s)); k < Math.min(kB + 1, Math.ceil(e)); k++) {
        const overlap = Math.min(e, k + 1) - Math.max(s, k);
        if (overlap > 0) hist[k - kA][n.midi % 12] += overlap;
      }
    }
  });
  const novelty = hist.slice(0, nBeats).map((h, j) => {
    if (j === 0) return NaN;
    const p = hist[j - 1];
    const nh = Math.hypot(...h);
    const np = Math.hypot(...p);
    if (nh === 0) return 0;
    if (np === 0) return 1;
    return 1 - h.reduce((s, v, c) => s + v * p[c], 0) / (nh * np);
  });
  const known = novelty.filter((v) => !Number.isNaN(v));
  const meanNovelty = known.length > 0 ? known.reduce((a, b) => a + b, 0) / known.length : 0;
  const meanVel = onsets.reduce((s, o) => s + o.vel, 0) / onsets.length;

  const accent = new Array<number>(nBeats).fill(0);
  novelty.forEach((v, j) => (accent[j] += Number.isNaN(v) ? meanNovelty : v));
  onsets.forEach((o, i) => {
    if (Math.abs(q[i] - Math.round(q[i])) > EPS) return;
    const j = Math.round(q[i]) - kA;
    if (j < 0 || j >= nBeats) return;
    const nextQ = i + 1 < onsets.length ? q[i + 1] : q[i] + Math.max(...o.notes.map((n) => n.durMs)) / (beats[1] - beats[0]);
    accent[j] += 0.8 * (o.bass ? 1 : 0) + 0.6 * clamp((nextQ - q[i]) / 2, 0, 1) +
      0.4 * clamp((o.vel - meanVel) / 20, -1, 1) + 0.3;
  });

  const score = (m: number, r: number): number => {
    let on = 0;
    let nOn = 0;
    let rest = 0;
    let nRest = 0;
    accent.forEach((a, j) => {
      if (mod(j + kA, m) === r) {
        on += a;
        nOn++;
      } else {
        rest += a;
        nRest++;
      }
    });
    const contrast = (nOn ? on / nOn : 0) - (nRest ? rest / nRest : 0);
    // The first note's beat (or, for a note between beats, the next beat) is the likeliest downbeat.
    const firstOnPhase = mod(Math.ceil(q[0] - EPS), m) === r;
    return contrast + (firstOnPhase ? NO_PICKUP_BONUS : 0);
  };
  return score;
}

/** The metre and bar phase whose bar starts score best (metreScorer): 3 only when clearly ahead, else 4. */
function chooseMetre(
  onsets: Onset[], q: number[], beats: number[], step: number, forcedBpb: number | null,
): MetreResult {
  const score = metreScorer(onsets, q, beats, step);
  const best = (m: number): { phase: number; score: number } => {
    let b = { phase: 0, score: -Infinity };
    for (let r = 0; r < m; r++) {
      const v = score(m, r);
      if (v > b.score + EPS) b = { phase: r, score: v };
    }
    return b;
  };

  if (forcedBpb !== null) {
    return { beatsPerBar: forcedBpb, phase: best(forcedBpb).phase, confidence: 1, otherBeatsPerBar: forcedBpb === 3 ? 4 : 3 };
  }
  const four = best(4);
  const three = best(3);
  const confidence = Math.round(clamp(Math.abs(three.score - four.score) / 0.6, 0, 1) * 100) / 100;
  if (three.score > four.score + 0.2 && three.score > 0.15) {
    return { beatsPerBar: 3, phase: three.phase, confidence, otherBeatsPerBar: 4 };
  }
  return { beatsPerBar: 4, phase: four.phase, confidence: four.score >= three.score ? confidence : 0, otherBeatsPerBar: 3 };
}

/** First beat index at or after the first onset whose index is on the bar phase. */
function firstDownbeat(qFirst: number, bpb: number, phase: number): number {
  let k = Math.ceil(qFirst - EPS);
  while (mod(k, bpb) !== phase) k++;
  return k;
}

function buildAlternatives(
  bpm: number, metre: MetreResult, tempo: TempoResult, bpmForced: boolean, bpbForced: boolean,
): SnippetAlternative[] {
  const out: { alt: SnippetAlternative; likelihood: number }[] = [];
  if (!bpbForced) {
    out.push({ alt: { bpm, beatsPerBar: metre.otherBeatsPerBar }, likelihood: 1 - metre.confidence });
  }
  if (!bpmForced) {
    for (const f of [0.5, 2]) {
      const alt = Math.round(bpm * f);
      if (alt < 40 || alt > 240) continue;
      const likelihood = tempo.bestScore > 0 ? tempo.scoreOf(60000 / alt) / tempo.bestScore : 0;
      out.push({ alt: { bpm: alt, beatsPerBar: metre.beatsPerBar }, likelihood });
    }
  }
  return out.sort((a, b) => b.likelihood - a.likelihood).map((o) => o.alt);
}

// ─── 5 + 7. Kind, notes, and the result ─────────────────────────────────────

/**
 * 'chords' when at least half the onsets are chords (3+ different notes struck together); 'melody'
 * when under 15% are chords and under 1.6 notes sound at once on average (one line, little overlap);
 * otherwise 'mixed' — a tune over chords, or broken-chord accompaniment (an arpeggio over a held
 * bass), whose hands are then split by pitch like any part.
 */
function kindOf(onsets: Onset[]): SnippetInfo['kind'] {
  if (onsets.length === 0) return 'melody';
  const chordShare = onsets.filter((o) => new Set(o.notes.map((n) => n.midi)).size >= 3).length / onsets.length;
  if (chordShare >= 0.5) return 'chords';
  const notes = onsets.flatMap((o) => o.notes).sort((a, b) => a.startMs - b.startMs);
  const total = notes.reduce((s, n) => s + n.durMs, 0);
  // Length of the union of sounding time.
  let union = 0;
  let curStart = notes[0].startMs;
  let curEnd = notes[0].startMs + notes[0].durMs;
  for (const n of notes) {
    if (n.startMs > curEnd) {
      union += curEnd - curStart;
      curStart = n.startMs;
      curEnd = n.startMs + n.durMs;
    } else curEnd = Math.max(curEnd, n.startMs + n.durMs);
  }
  union += curEnd - curStart;
  const polyphony = union > 0 ? total / union : 1;
  if (chordShare < 0.15 && polyphony < 1.6) return 'melody';
  return 'mixed';
}

interface FinishInput {
  onsets: Onset[];
  q: number[];
  beats: number[];
  step: number;
  kDown: number;
  bpm: number;
  beatsPerBar: number;
  tempoConfidence: number;
  metreConfidence: number;
  alternatives: SnippetAlternative[];
  warnings: string[];
}

function finish(f: FinishInput): SnippetAnalysis {
  const raw: NoteEvent[] = [];
  f.onsets.forEach((o, i) => {
    const start = f.q[i];
    for (const n of o.notes) {
      const end = Math.max(start + f.step, quantise(posOf(f.beats, n.startMs + n.durMs), f.step));
      raw.push({
        midi: n.midi,
        startBeat: round6(start - f.kDown),
        beats: round6(end - start),
        hand: 'R',
        velocity: n.velocity,
      });
    }
  });
  const split = chooseSplitPoint(raw);
  const notes = raw
    .map((n) => ({ ...n, hand: (n.midi < split ? 'L' : 'R') as Hand }))
    .sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
  return {
    bpm: f.bpm,
    beatsPerBar: f.beatsPerBar,
    downbeatMs: Math.round(timeOf(f.beats, f.kDown) * 10) / 10,
    beatTimesMs: f.beats.map((t) => Math.round(t * 10) / 10),
    firstGridBeat: -f.kDown,
    tempoConfidence: f.tempoConfidence,
    metreConfidence: f.metreConfidence,
    kind: kindOf(f.onsets),
    pickupBeats: round6(Math.max(0, -notes[0].startBeat)),
    grid: Math.abs(f.step - 1 / 3) < EPS ? 'triplet' : 'straight',
    notes,
    alternatives: f.alternatives,
    warnings: f.warnings,
  };
}

/**
 * The click case: a fixed grid at the click's tempo with beat 0 = recording start + one count-in bar.
 * Notes in the count-in bar are a pickup; whole empty bars after the count-in are skipped (beat 0
 * moves to the bar the playing starts in).
 */
function analyseWithClick(played: Onset[], clickBpm: number, bpb: number, warnings: string[]): SnippetAnalysis {
  const period = 60000 / clickBpm;
  // Players sit a little ahead of a click (or behind it, with the sound's own delay): measure that
  // steady lead or lag and take it out, so it can't push every chord off its beat onto a 16th.
  const off = clickOffset(played, period);
  const onsets = off === 0 ? played : played.map((o) => ({
    ...o, t: o.t - off, notes: o.notes.map((n) => ({ ...n, startMs: n.startMs - off })),
  }));
  const x0 = onsets.map((o) => o.t / period);
  const step = chooseStep(onsets, x0);
  // Beat map from recording start (beat 0 of the map = time 0) to past the last note.
  const lastBeat = Math.ceil(x0[x0.length - 1] + 2);
  const beats = Array.from({ length: Math.max(2, lastBeat + 1) }, (_, k) => k * period);
  const q = snapAll(x0, beats, step);
  const firstBarBeat = q[0] >= bpb - EPS ? bpb * Math.floor((q[0] + EPS) / bpb) : bpb;
  return finish({
    onsets, q, beats, step, kDown: firstBarBeat, bpm: Math.round(clickBpm * 100) / 100, beatsPerBar: bpb,
    tempoConfidence: 1, metreConfidence: 1, alternatives: [], warnings,
  });
}

/** Largest steady lead or lag behind the click that is allowed for (ms; and at most 0.2 beat). */
const CLICK_OFFSET_MAX_MS = 120;

/**
 * The player's steady timing offset from the click (ms, negative = ahead): the median distance of
 * the onsets near a click from it, taken twice (the second time only near the first estimate, so
 * a few real 16ths can't pull it). 0 with fewer than three onsets near a click.
 */
function clickOffset(onsets: Onset[], period: number): number {
  const lim = Math.min(CLICK_OFFSET_MAX_MS, 0.2 * period);
  const errs = onsets.map((o) => o.t - Math.round(o.t / period) * period).filter((e) => Math.abs(e) <= lim);
  if (errs.length < 3) return 0;
  const first = median(errs);
  const near = errs.filter((e) => Math.abs(e - first) <= 0.6 * lim);
  return near.length >= 3 ? median(near) : first;
}
