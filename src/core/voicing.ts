/**
 * Voicing with smooth voice leading. Right hand: close-position chords around a centre note.
 * Left hand: bass notes. Pure functions.
 *
 * How RH voicings are chosen
 * - Tones: the chord's tones are ranked by how characteristic they are (root, third/sus tone,
 *   7th/6th/9th, then the 5th). A voicing of `size` notes takes the top-ranked tones, so e.g. a 7th
 *   chord with size 3 drops the 5th (C7 → C E Bb) and add9 with size 3 keeps the 9th (C D E).
 *   Exception: m7b5 / dim7 with size 3 keep the diminished triad (root b3 b5) — the b5 is what tells
 *   them apart from m7 / m6. If size exceeds the number of distinct tones, the bottom note is
 *   doubled an octave higher (C E G C, E G C E…).
 * - Candidates: every close-position inversion of those tones at every octave.
 * - Cost: total semitone movement from the previous voicing (sorted voices matched in order; if the
 *   sizes differ, the nearest-note distance in both directions, halved) + a small pull towards the
 *   centre (0.5 per semitone of the voicing's mean) + a strong pull of the top note to `topTarget`
 *   (2 per semitone, "as close as possible") + penalties for notes outside the range, for a cluster
 *   (< 3 semitones) at the bottom below C3, and (lightly) for doubling the third.
 * - A whole chart is voiced with dynamic programming (minimum total cost over the whole sequence),
 *   which keeps the hand from drifting; `voiceChord` is the single-step (greedy) version.
 */
import type { Chord, ChordChart, ChordQuality, Midi, PitchClass } from './types';
import { pc } from './theory';

export interface VoiceOptions {
  /** Previous RH voicing; the new voicing minimises total movement from it. */
  previous?: Midi[];
  /** Target centre when there is no previous voicing. Default 62 (D4). */
  centre?: Midi;
  /** Number of notes (1–4). Default 3. For 4-note chords (7ths) default 4 if quality has 4 tones. */
  size?: number;
  /** Allowed range for the RH. Default [53, 79]. */
  range?: [Midi, Midi];
  /** Keep the top note as close as possible to this (for top-line melodies). */
  topTarget?: Midi;
}

export const DEFAULT_CENTRE: Midi = 62;
export const DEFAULT_RH_RANGE: [Midi, Midi] = [53, 79];
/**
 * Lowest default LH note: C2, the lowest key of a 61-key keyboard (the smallest size the arrangements
 * are written for; smaller keyboards are fitted by core/keyboardFit), so every default arrangement can
 * be played on it.
 */
export const DEFAULT_BASS_LOWEST: Midi = 36;

const CENTRE_WEIGHT = 0.5;
const TOP_TARGET_WEIGHT = 2;
const OUT_OF_RANGE_PENALTY = 1000;
const LOW_CLUSTER_PENALTY = 50;
const LOW_CLUSTER_LIMIT: Midi = 48; // C3
const DOUBLED_THIRD_PENALTY = 1;

function mod12(n: number): PitchClass {
  return ((n % 12) + 12) % 12;
}

/**
 * Chord-tone intervals (0–14) in priority order: most characteristic first.
 * The first `size` entries form a voicing of that size.
 */
const TONE_PRIORITY: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7': [0, 4, 10, 7],
  maj7: [0, 4, 11, 7],
  m7: [0, 3, 10, 7],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  add9: [0, 4, 14, 7],
  madd9: [0, 3, 14, 7],
  '6': [0, 4, 9, 7],
  m6: [0, 3, 9, 7],
  '9': [0, 4, 10, 14, 7],
  maj9: [0, 4, 11, 14, 7],
  m9: [0, 3, 10, 14, 7],
  '7sus4': [0, 5, 10, 7],
};

/** Number of distinct RH chord tones of a quality (slash bass not counted). */
function toneCount(chord: Chord): number {
  return new Set(TONE_PRIORITY[chord.quality].map(mod12)).size;
}

/** Default RH size: 3 for triads, 4 for chords with 4+ tones. */
export function defaultVoicingSize(chord: Chord): number {
  return Math.min(4, Math.max(3, toneCount(chord)));
}

function clampSize(size: number | undefined, chord: Chord): number {
  const s = size ?? defaultVoicingSize(chord);
  if (!Number.isFinite(s)) return defaultVoicingSize(chord);
  return Math.max(1, Math.min(4, Math.round(s)));
}

/**
 * The pitch classes a voicing of `size` notes uses (most characteristic tones), ordered by their
 * interval above the root within one octave (the close-position stacking order).
 */
export function voicingTones(chord: Chord, size?: number): PitchClass[] {
  const n = clampSize(size, chord);
  const chosen: number[] = [];
  for (const iv of TONE_PRIORITY[chord.quality]) {
    if (chosen.length >= n) break;
    if (!chosen.some((c) => mod12(c) === mod12(iv))) chosen.push(iv);
  }
  return chosen
    .map((iv) => mod12(iv))
    .sort((a, b) => a - b)
    .map((iv) => mod12(chord.root + iv));
}

/** Close-position stack: first tone at `lowest`, every next tone the nearest pitch above. */
function stack(lowest: Midi, pcs: PitchClass[]): Midi[] {
  const out: Midi[] = [lowest];
  for (let i = 1; i < pcs.length; i++) {
    const prev = out[out.length - 1];
    let d = mod12(pcs[i] - pc(prev));
    if (d === 0) d = 12;
    out.push(prev + d);
  }
  return out;
}

/** Each inversion (rotation) of the tones as a pitch-class order, starting with root position. */
function rotations(tones: PitchClass[]): PitchClass[][] {
  const out: PitchClass[][] = [];
  for (let r = 0; r < tones.length; r++) out.push([...tones.slice(r), ...tones.slice(0, r)]);
  return out;
}

/** All close-position voicings of the chord (with `size` notes) whose bottom lies within [lo-12, hi]. */
function generateCandidates(chord: Chord, size: number, lo: Midi, hi: Midi): Midi[][] {
  const distinct = voicingTones(chord, size);
  const out: Midi[][] = [];
  for (const rot of rotations(distinct)) {
    for (let base = lo - 12; base <= hi; base++) {
      if (pc(base) !== rot[0]) continue;
      const v = stack(base, rot);
      // Doubling when size exceeds the distinct tones: continue the stack cyclically.
      while (v.length < size) v.push(v[v.length - distinct.length] + 12);
      out.push(v);
    }
  }
  out.sort((a, b) => a[0] - b[0] || a.length - b.length);
  return out;
}

function mean(v: Midi[]): number {
  return v.reduce((s, x) => s + x, 0) / v.length;
}

/** Total semitone movement between two voicings (see module comment). */
export function voiceMovement(from: Midi[], to: Midi[]): number {
  if (from.length === 0 || to.length === 0) return 0;
  const a = [...from].sort((x, y) => x - y);
  const b = [...to].sort((x, y) => x - y);
  if (a.length === b.length) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s;
  }
  const nearest = (x: Midi, set: Midi[]): number => Math.min(...set.map((y) => Math.abs(x - y)));
  let s = 0;
  for (const x of b) s += nearest(x, a);
  for (const x of a) s += nearest(x, b);
  return s / 2;
}

interface CostContext {
  chord: Chord;
  lo: Midi;
  hi: Midi;
  centre: Midi;
  topTarget?: Midi;
}

/** Cost of a voicing on its own (no movement term). */
function staticCost(v: Midi[], ctx: CostContext): number {
  let c = 0;
  for (const n of v) if (n < ctx.lo || n > ctx.hi) c += OUT_OF_RANGE_PENALTY + Math.max(ctx.lo - n, n - ctx.hi);
  if (v.length > 1 && v[0] < LOW_CLUSTER_LIMIT && v[1] - v[0] < 3) c += LOW_CLUSTER_PENALTY;
  c += CENTRE_WEIGHT * Math.abs(mean(v) - ctx.centre);
  if (ctx.topTarget !== undefined) c += TOP_TARGET_WEIGHT * Math.abs(v[v.length - 1] - ctx.topTarget);
  // Lightly discourage doubling the third (sounds heavy).
  const third = TONE_PRIORITY[ctx.chord.quality].find((iv) => iv === 3 || iv === 4);
  if (third !== undefined) {
    const tpc = mod12(ctx.chord.root + third);
    if (v.filter((n) => pc(n) === tpc).length > 1) c += DOUBLED_THIRD_PENALTY;
  }
  return c;
}

/** Candidates restricted to those fully in range, if any exist. */
function candidatesFor(chord: Chord, size: number, lo: Midi, hi: Midi): Midi[][] {
  const all = generateCandidates(chord, size, lo, hi + 12);
  const inRange = all.filter((v) => v[0] >= lo && v[v.length - 1] <= hi);
  return inRange.length > 0 ? inRange : all;
}

export interface VoiceSequenceOptions extends VoiceOptions {
  /**
   * Optional per-chord lower limit for the RH (e.g. one above the LH's highest note so the hands
   * never share a key). The effective range for chord i is [max(range[0], floors[i]), range[1]].
   */
  floors?: (Midi | undefined)[];
  /** Optional per-chord sizes (overrides `size`). */
  sizes?: (number | undefined)[];
  /**
   * Treat the chords as a loop: the movement from the last voicing back to the first counts too, so
   * a repeated progression can use the same voicings every time round. Ignored with `previous`.
   */
  cyclic?: boolean;
}

/**
 * Voice a sequence of chords with minimal total cost (dynamic programming over all candidates).
 * `previous` (if given) is the voicing sounding before the first chord.
 */
export function voiceSequence(chords: Chord[], opts: VoiceSequenceOptions = {}): Midi[][] {
  if (chords.length === 0) return [];
  const [rLo, rHi] = opts.range ?? DEFAULT_RH_RANGE;
  const lo0 = Math.min(rLo, rHi);
  const hi = Math.max(rLo, rHi);
  const centre = opts.centre ?? DEFAULT_CENTRE;

  const cands: Midi[][][] = [];
  const stat: number[][] = [];
  chords.forEach((chord, i) => {
    const floor = opts.floors?.[i];
    const lo = floor !== undefined ? Math.max(lo0, floor) : lo0;
    const size = clampSize(opts.sizes?.[i] ?? opts.size, chord);
    const list = candidatesFor(chord, size, lo, hi);
    cands.push(list);
    const ctx: CostContext = { chord, lo, hi, centre, topTarget: opts.topTarget };
    stat.push(list.map((v) => staticCost(v, ctx)));
  });

  const prev = opts.previous && opts.previous.length > 0 ? opts.previous : undefined;
  const n = chords.length;

  /** Chain DP; `start` (if given) fixes chord 0's candidate; `ring` adds the last → first movement. */
  const solve = (start: number | undefined, ring: boolean): { cost: number; path: number[] } => {
    let dp = cands[0].map((v, k) =>
      start !== undefined && k !== start ? Infinity : stat[0][k] + (prev ? voiceMovement(prev, v) : 0),
    );
    const back: number[][] = [cands[0].map(() => -1)];
    for (let i = 1; i < n; i++) {
      const next: number[] = [];
      const bk: number[] = [];
      for (let k = 0; k < cands[i].length; k++) {
        let best = Infinity;
        let bj = 0;
        for (let j = 0; j < cands[i - 1].length; j++) {
          if (!Number.isFinite(dp[j])) continue;
          const c = dp[j] + voiceMovement(cands[i - 1][j], cands[i][k]);
          if (c < best - 1e-9) {
            best = c;
            bj = j;
          }
        }
        next.push(best + stat[i][k]);
        bk.push(bj);
      }
      dp = next;
      back.push(bk);
    }
    const total = dp.map((c, k) => (ring && start !== undefined ? c + voiceMovement(cands[n - 1][k], cands[0][start]) : c));
    let k = 0;
    for (let j = 1; j < total.length; j++) if (total[j] < total[k] - 1e-9) k = j;
    const path = new Array<number>(n);
    const cost = total[k];
    for (let i = n - 1; i >= 0; i--) {
      path[i] = k;
      k = back[i][k];
    }
    return { cost, path };
  };

  let path: number[];
  if (opts.cyclic && !prev && n > 1) {
    // Ring: try every voicing of the first chord as the loop's anchor.
    let best: { cost: number; path: number[] } | undefined;
    for (let s0 = 0; s0 < cands[0].length; s0++) {
      const r = solve(s0, true);
      if (!best || r.cost < best.cost - 1e-9) best = r;
    }
    path = (best ?? solve(undefined, false)).path;
  } else {
    path = solve(undefined, false).path;
  }
  return path.map((k, i) => [...cands[i][k]]);
}

/** Right-hand voicing, ascending MIDI numbers. Always contains the root, third (if any) unless size<3. */
export function voiceChord(chord: Chord, opts: VoiceOptions = {}): Midi[] {
  return voiceSequence([chord], opts)[0];
}

export interface BassOptions {
  /** Lowest allowed bass note. Default 36 (C2). Bass note placed in [lowest, lowest+11]. */
  lowest?: Midi;
  /** Add the octave above. Default false. */
  octave?: boolean;
  /** Previous bass note; prefer the closer octave if within range. */
  previous?: Midi;
}

/**
 * Bass note(s) for a chord (uses chord.bass for slash chords), ascending.
 *
 * The bass note normally sits in [lowest, lowest+11]. With `previous` (and no `octave`), the note
 * an octave higher is used instead when it is strictly closer to `previous` and still at most
 * lowest+18 (a fifth above the window) — this is how "prefer the closer octave" is realised, giving
 * stepwise bass lines (e.g. B2 → C3 rather than B2 → C2) without drifting into the RH register.
 */
export function bassNotes(chord: Chord, opts: BassOptions = {}): Midi[] {
  const lowest = Math.round(opts.lowest ?? DEFAULT_BASS_LOWEST);
  const bpc = mod12(chord.bass ?? chord.root);
  let note = lowest + mod12(bpc - pc(lowest));
  if (opts.previous !== undefined && !opts.octave) {
    const up = note + 12;
    if (up <= lowest + 18 && Math.abs(up - opts.previous) < Math.abs(note - opts.previous)) note = up;
  }
  return opts.octave ? [note, note + 12] : [note];
}

/** Voice a whole chart: per chord event, RH voicing (voice-led) and LH bass notes. */
export function voiceChart(
  chart: ChordChart,
  opts: { rh?: VoiceOptions; lh?: BassOptions } = {},
): { rh: Midi[][]; lh: Midi[][] } {
  const chords = chart.events.map((e) => e.chord);
  const rh = voiceSequence(chords, opts.rh ?? {});
  const lh: Midi[][] = [];
  let prevBass = opts.lh?.previous;
  for (const chord of chords) {
    const notes = bassNotes(chord, { ...opts.lh, previous: prevBass });
    lh.push(notes);
    prevBass = notes[0];
  }
  return { rh, lh };
}

/**
 * All inversions of a triad/7th around a centre (for teaching inversion shapes / memory game).
 * Returns [root position, 1st inversion, 2nd inversion, (3rd inversion)] — inversion i has the i-th
 * chord tone (in root-position order) at the bottom — each placed at the octave whose mean is
 * closest to `centre` (default 60, ties → lower). Uses the default voicing size (triads: 3 notes,
 * 7ths/6ths/add9: 4 notes; 9ths drop the 5th). Slash basses are ignored.
 */
export function inversions(chord: Chord, centre: Midi = 60): Midi[][] {
  const tones = voicingTones(chord);
  return rotations(tones).map((rot) => {
    let best: Midi[] = [];
    let bestD = Infinity;
    for (let base = centre - 24; base <= centre + 12; base++) {
      if (pc(base) !== rot[0]) continue;
      const v = stack(base, rot);
      const d = Math.abs(mean(v) - centre);
      if (d < bestD - 1e-9) {
        bestD = d;
        best = v;
      }
    }
    return best;
  });
}
