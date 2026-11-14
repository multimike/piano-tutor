/**
 * Musical memory game built from the song being learned (call & response).
 * Items are 1–3-note shapes taken from the song's chords; phrases are 3–5 items in tempo, landing on
 * the home chord. Difficulty grows in subtlety (shape size → inversions → colour tones), not length.
 * Deterministic given a seed (no Math.random — use a small seeded PRNG).
 *
 * Implementation decisions (where the contract leaves room):
 * - The progression is the chart's chord sequence with repeated neighbours merged (also across the loop
 *   seam), read cyclically. A phrase is `len − 1` contiguous chords from a seeded start, then a landing
 *   item: the next chord of the loop when it is the home chord (fully contiguous), otherwise the home
 *   chord. Starts whose prefix already ends on the home chord are skipped (no "I–I" endings) unless
 *   nothing else is possible. Home = the first chart chord whose root is the key tonic, else the key's
 *   tonic triad.
 * - Shapes are right-hand shapes; slash basses are ignored. Levels 1–4 reduce each chord to its triad
 *   (Am7 → Am). Level 1 = the root (C4–B4); level 2 = root+fifth or root+third (chosen per round),
 *   root at the bottom; level 3 = root-position triads near middle C; level 4 = voice-led triads
 *   (core/voicing.voiceSequence, seeded centre) so inversions appear the way accompanists play them;
 *   level 5 = like 4, but some non-final chords are coloured and voiced as 3-note shapes (5th
 *   dropped). Colour comes from the song: a chart chord's own 7th/extension (C7 in a blues), else
 *   only tones in the key (maj7 on I/IV, V7, m7/madd9, m7b5) — never a B natural against a blues Bb.
 *   The landing chord is always a plain triad.
 * - Matching: levels 1–3 compare the set of pitch classes and the bass pitch class; levels 4–5 compare
 *   the exact set of MIDI notes. Duplicate presses within an item are ignored.
 * - Grouping: an item collects note-ons within `chordWindowMs` of its first note. It is judged as soon
 *   as it holds as many distinct notes (pitch classes for 1–3) as the target, or when a note arrives
 *   after the window closed (that note then starts the next item), or on `tick()` after the window.
 * - Mistakes: the first wrong item of a round lets the player try that item again; the second wrong
 *   item fails the round ("one retry"). `retry()` replays the same round (mistakes reset); level
 *   changes made by a fail take effect from the next new round.
 * - Score: +10 × level per successful round, +5 bonus when it had no mistakes.
 * - Playback: each item lasts 2 beats (3 in 3/4), the landing item a full bar, at the chart tempo
 *   clamped to 60–110 bpm, right hand, velocity 80.
 */
import type { Chord, ChordChart, ChordQuality, Midi, NoteEvent, PitchClass } from '../core/types';
import { chordSymbol, chordToRoman, chordsEqual, keyToPc, pc, pcName, scalePitchClasses } from '../core/theory';
import { voiceSequence, voicingTones } from '../core/voicing';

export interface MemoryItem {
  midis: Midi[];
  /** e.g. "Am" or "Am7 (1st inv)" */
  label: string;
  /** Roman numeral within the song key. */
  roman: string;
}

export interface MemoryRound {
  items: MemoryItem[];
  /** Named chunk, e.g. "I–V–vi–IV" or "the song's loop, first half". */
  chunk: string;
  bpm: number;
  /** For audio playback (each item as notes in beats). */
  notes: NoteEvent[];
}

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 5;
export const DEFAULT_CHORD_WINDOW_MS = 350;
const CENTRE: Midi = 60;

/** mulberry32: a tiny, fast, seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return MIN_LEVEL;
  return Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, Math.floor(level)));
}

/** Phrase length for a level: 3 + floor(level/2), capped at 5. */
export function phraseLength(level: number): number {
  return Math.min(5, 3 + Math.floor(clampLevel(level) / 2));
}

const TRIAD_OF: Record<ChordQuality, ChordQuality> = {
  maj: 'maj', min: 'min', dim: 'dim', aug: 'aug', sus2: 'sus2', sus4: 'sus4',
  '7': 'maj', maj7: 'maj', m7: 'min', m7b5: 'dim', dim7: 'dim',
  add9: 'maj', madd9: 'min', '6': 'maj', m6: 'min', '9': 'maj', maj9: 'maj', m9: 'min', '7sus4': 'sus4',
};

function triadOf(chord: Chord): Chord {
  return { root: chord.root, quality: TRIAD_OF[chord.quality] };
}

function mod12(n: number): PitchClass {
  return ((n % 12) + 12) % 12;
}

/** Chord sequence with neighbouring repeats merged, also across the loop seam. */
function progressionCycle(chart: ChordChart): Chord[] {
  const out: Chord[] = [];
  for (const e of chart.events) {
    const c: Chord = { root: mod12(e.chord.root), quality: e.chord.quality };
    if (out.length === 0 || !chordsEqual(out[out.length - 1], c)) out.push(c);
  }
  while (out.length > 1 && chordsEqual(out[0], out[out.length - 1])) out.pop();
  return out;
}

function homeChord(chart: ChordChart, cycle: Chord[]): Chord {
  const tonic = keyToPc(chart.key);
  const found = cycle.find((c) => c.root === tonic);
  return found ?? { root: tonic, quality: chart.mode === 'minor' ? 'min' : 'maj' };
}

/** Pick the phrase chords (base chords, before level shaping). */
function phraseChords(chart: ChordChart, len: number, rand: () => number): Chord[] {
  const cycle = progressionCycle(chart);
  const home = homeChord(chart, cycle);
  const tonic = home.root;
  if (cycle.length === 0) return new Array<Chord>(len).fill(home);
  const n = cycle.length;
  const build = (s: number): Chord[] => {
    const out: Chord[] = [];
    for (let i = 0; i < len - 1; i++) out.push(cycle[(s + i) % n]);
    const landing = cycle[(s + len - 1) % n];
    out.push(landing.root === tonic ? landing : home);
    return out;
  };
  const valid: number[] = [];
  for (let s = 0; s < n; s++) if (cycle[(s + len - 2) % n].root !== tonic) valid.push(s);
  const starts = valid.length > 0 ? valid : Array.from({ length: n }, (_, i) => i);
  return build(starts[Math.floor(rand() * starts.length)]);
}

/** Root-position close stack of pitch classes (root first), placed so its mean is nearest `centre`. */
function rootPosition(tones: PitchClass[], centre: Midi): Midi[] {
  let best: Midi[] = [];
  let bestD = Infinity;
  for (let base = centre - 12; base <= centre + 12; base++) {
    if (pc(base) !== tones[0]) continue;
    const v: Midi[] = [base];
    for (let i = 1; i < tones.length; i++) {
      const prev = v[v.length - 1];
      let d = mod12(tones[i] - pc(prev));
      if (d === 0) d = 12;
      v.push(prev + d);
    }
    const mean = v.reduce((s, x) => s + x, 0) / v.length;
    const dist = Math.abs(mean - centre);
    if (dist < bestD - 1e-9) {
      bestD = dist;
      best = v;
    }
  }
  return best;
}

/**
 * A colour for a phrase chord, taken from the song: when the chart chord already has a 7th or an
 * extension (C7 in a blues, Am7, Gmaj7), that is the colour. A plain triad only gets tones that are
 * in the key: maj7 when the major 7th is diatonic (I, IV), otherwise a 7th that is (V7, VII7 in
 * minor) or add9; m7 / madd9 likewise; dim → m7b5 or dim7. Returns the triad when nothing fits.
 */
function colourOf(original: Chord, triad: Chord, scale: Set<PitchClass>, rand: () => number): Chord {
  if (original.quality !== triad.quality) return { root: triad.root, quality: original.quality };
  const r = rand();
  const has = (iv: number): boolean => scale.has(mod12(triad.root + iv));
  const pick = (options: ChordQuality[]): Chord =>
    options.length === 0 ? triad : { root: triad.root, quality: options[Math.min(options.length - 1, Math.floor(r * options.length))] };
  switch (triad.quality) {
    case 'maj': {
      const seventh: ChordQuality[] = has(11) ? ['maj7'] : has(10) ? ['7'] : [];
      // V keeps its dominant pull: the 7th only.
      if (seventh[0] === '7') return pick(seventh);
      return pick([...seventh, ...(has(2) ? (['add9'] as ChordQuality[]) : [])]);
    }
    case 'min':
      return pick([...(has(10) ? (['m7'] as ChordQuality[]) : []), ...(has(2) ? (['madd9'] as ChordQuality[]) : [])]);
    case 'dim':
      return has(10) ? { root: triad.root, quality: 'm7b5' } : has(9) ? { root: triad.root, quality: 'dim7' } : triad;
    default:
      return triad;
  }
}

function inversionSuffix(chord: Chord, midis: Midi[], key: ChordChart['key'], mode: ChordChart['mode']): string {
  const bass = pc(Math.min(...midis));
  const iv = mod12(bass - chord.root);
  if (iv === 0) return '';
  if (iv === 3 || iv === 4) return ' (1st inv)';
  if (iv >= 6 && iv <= 8) return ' (2nd inv)';
  if (iv >= 9) return ' (3rd inv)';
  return ` (${pcName(bass, key, mode)} in bass)`;
}

/**
 * level 1: single notes (roots); 2: two-note shapes (root+fifth / root+third); 3: triads root position;
 * 4: triads incl. inversions; 5: with colour tones (7ths/add9) mixed in. Length = 3 + floor(level/2) capped 5.
 * Items follow chord order of the song (contiguous slices of the progression) so they are "chunkable".
 */
export function generateRound(chart: ChordChart, level: number, seed: number): MemoryRound {
  const lv = clampLevel(level);
  const rand = mulberry32(seed);
  const len = phraseLength(lv);
  const { key, mode } = chart;
  const original = phraseChords(chart, len, rand);
  const base = original.map(triadOf);
  const scale = new Set(scalePitchClasses(key, mode));

  let chords: Chord[] = base;
  let shapes: Midi[][];
  if (lv === 1) {
    shapes = base.map((c) => [CENTRE + c.root]);
  } else if (lv === 2) {
    const useFifth = rand() < 0.5;
    shapes = base.map((c) => {
      const tones = voicingTones(c, 3);
      // voicingTones(…, 3) is root-position ordered: [root, third/sus, fifth]
      return rootPosition(useFifth ? [tones[0], tones[2]] : [tones[0], tones[1]], CENTRE);
    });
  } else if (lv === 3) {
    shapes = base.map((c) => rootPosition(voicingTones(c, 3), CENTRE + 2));
  } else {
    if (lv === 5) {
      const colourable = base
        .map((_, i) => i)
        .filter((i) => i < base.length - 1 && colourOf(original[i], base[i], scale, () => 0).quality !== base[i].quality);
      const chosen = new Set(colourable.filter(() => rand() < 0.5));
      if (chosen.size === 0 && colourable.length > 0) chosen.add(colourable[Math.floor(rand() * colourable.length)]);
      chords = base.map((c, i) => (chosen.has(i) ? colourOf(original[i], c, scale, rand) : c));
    }
    const centre = CENTRE + Math.floor(rand() * 9) - 2; // 58–66
    shapes = voiceSequence(chords, { size: 3, centre, range: [53, 76] });
  }

  const items: MemoryItem[] = chords.map((c, i) => {
    const midis = [...shapes[i]].sort((a, b) => a - b);
    const symbol = chordSymbol(c, key, mode);
    let label: string;
    if (lv === 1) label = `${symbol} (root)`;
    else if (lv === 2) label = `${symbol} (${mod12(midis[1] - midis[0]) >= 6 ? 'root+5th' : 'root+3rd'})`;
    else if (lv === 3) label = symbol;
    else label = symbol + inversionSuffix(c, midis, key, mode);
    return { midis, label, roman: chordToRoman(c, key, mode) };
  });

  const beatsPerBar = chart.beatsPerBar > 0 ? chart.beatsPerBar : 4;
  const itemBeats = beatsPerBar === 3 ? 3 : 2;
  const notes: NoteEvent[] = [];
  let beat = 0;
  items.forEach((it, i) => {
    const beats = i === items.length - 1 ? beatsPerBar : itemBeats;
    for (const m of it.midis) notes.push({ midi: m, startBeat: beat, beats, hand: 'R', velocity: 80 });
    beat += beats;
  });

  const bpm = Math.round(Math.max(60, Math.min(110, Number.isFinite(chart.bpm) ? chart.bpm : 90)));
  return { items, chunk: items.map((it) => it.roman).join('–'), bpm, notes };
}

export type MemoryPhase = 'listen' | 'yourTurn' | 'success' | 'fail';

export interface MemoryState {
  phase: MemoryPhase;
  round: MemoryRound;
  /** Index of the item the player is on. */
  position: number;
  /** Notes collected for the current item. */
  collected: Midi[];
  mistakes: number;
  /** Level for the NEXT new round (moves up/down after a success/fail). */
  level: number;
  /** Level the current round was generated at (its judging rules; a retry keeps it). */
  roundLevel: number;
  score: number;
  /** Consecutive successes at this level. */
  streak: number;
}

/** Does a played group match an item at a level? */
export function itemMatches(item: MemoryItem, played: Midi[], level: number): boolean {
  if (played.length === 0 || item.midis.length === 0) return false;
  if (clampLevel(level) >= 4) {
    const a = [...new Set(item.midis)].sort((x, y) => x - y);
    const b = [...new Set(played)].sort((x, y) => x - y);
    return a.length === b.length && a.every((m, i) => m === b[i]);
  }
  const want = new Set(item.midis.map(pc));
  const got = new Set(played.map(pc));
  if (want.size !== got.size || [...want].some((p) => !got.has(p))) return false;
  return pc(Math.min(...item.midis)) === pc(Math.min(...played));
}

/**
 * State machine. Notes are grouped into an item when pressed within `chordWindowMs` (default 350) of
 * the first note of the item; an item is correct when its pitch classes AND bass pitch class match
 * (octave-agnostic for levels 1–3; exact for 4–5). One retry allowed per round (fail after 2 mistakes).
 * After 2 consecutive successes → level up (max 5); after 2 consecutive fails → level down (min 1).
 */
export class MemoryGame {
  private readonly chart: ChordChart;
  private readonly chordWindowMs: number;
  private readonly nextSeed: () => number;
  private state: MemoryState;
  /** Level the current round was generated at (judging rules follow it). */
  private roundLevel: number;
  private itemStartMs: number | null = null;
  private failStreak = 0;

  constructor(chart: ChordChart, startLevel = 1, seed = 1, chordWindowMs = DEFAULT_CHORD_WINDOW_MS) {
    this.chart = chart;
    this.chordWindowMs = Number.isFinite(chordWindowMs) && chordWindowMs >= 0 ? chordWindowMs : DEFAULT_CHORD_WINDOW_MS;
    const seeds = mulberry32(seed);
    this.nextSeed = () => Math.floor(seeds() * 4294967296);
    const level = clampLevel(startLevel);
    this.roundLevel = level;
    this.state = {
      phase: 'listen',
      round: generateRound(chart, level, this.nextSeed()),
      position: 0,
      collected: [],
      mistakes: 0,
      level,
      roundLevel: level,
      score: 0,
      streak: 0,
    };
  }

  getState(): MemoryState {
    return { ...this.state, roundLevel: this.roundLevel, collected: [...this.state.collected] };
  }

  /** Call after the round has been played to the user. */
  beginAnswer(): void {
    if (this.state.phase !== 'listen') return;
    this.state = { ...this.state, phase: 'yourTurn', position: 0, collected: [] };
    this.itemStartMs = null;
  }

  /** Feed note-ons (ignore offs). Returns updated state. */
  input(midi: Midi, timeMs: number): MemoryState {
    if (this.state.phase !== 'yourTurn' || !Number.isFinite(midi)) return this.getState();
    const note = Math.round(midi);
    if (this.itemStartMs !== null && timeMs - this.itemStartMs > this.chordWindowMs) {
      this.judge();
      if (this.state.phase !== 'yourTurn') return this.getState();
    }
    if (this.itemStartMs === null) this.itemStartMs = timeMs;
    if (!this.state.collected.includes(note)) this.state = { ...this.state, collected: [...this.state.collected, note] };

    const item = this.state.round.items[this.state.position];
    const exact = this.roundLevel >= 4;
    const have = exact ? this.state.collected.length : new Set(this.state.collected.map(pc)).size;
    const need = exact ? new Set(item.midis).size : new Set(item.midis.map(pc)).size;
    if (have >= need) this.judge();
    return this.getState();
  }

  /** Optional clock: judges a partial item once its grouping window has passed. */
  tick(timeMs: number): MemoryState {
    if (this.state.phase === 'yourTurn' && this.itemStartMs !== null && timeMs - this.itemStartMs > this.chordWindowMs) {
      this.judge();
    }
    return this.getState();
  }

  /** Start the next round (new phrase). */
  nextRound(): MemoryState {
    this.roundLevel = this.state.level;
    this.startRound(generateRound(this.chart, this.state.level, this.nextSeed()));
    return this.getState();
  }

  /** Repeat the same round after a fail. */
  retry(): MemoryState {
    this.startRound(this.state.round);
    return this.getState();
  }

  private startRound(round: MemoryRound): void {
    this.state = { ...this.state, phase: 'listen', round, position: 0, collected: [], mistakes: 0 };
    this.itemStartMs = null;
  }

  /** Judge the collected notes against the current item. */
  private judge(): void {
    const s = this.state;
    const item = s.round.items[s.position];
    const ok = item !== undefined && itemMatches(item, s.collected, this.roundLevel);
    this.itemStartMs = null;
    if (ok) {
      const position = s.position + 1;
      if (position >= s.round.items.length) this.succeed();
      else this.state = { ...s, position, collected: [] };
      return;
    }
    const mistakes = s.mistakes + 1;
    if (mistakes >= 2) this.fail(mistakes);
    else this.state = { ...s, mistakes, collected: [] };
  }

  private succeed(): void {
    const s = this.state;
    const score = s.score + 10 * this.roundLevel + (s.mistakes === 0 ? 5 : 0);
    this.failStreak = 0;
    let streak = s.streak + 1;
    let level = s.level;
    if (streak >= 2 && level < MAX_LEVEL) {
      level += 1;
      streak = 0; // counts successes at the (new) level
    }
    this.state = { ...s, phase: 'success', position: s.round.items.length, collected: [], score, streak, level };
  }

  private fail(mistakes: number): void {
    const s = this.state;
    this.failStreak += 1;
    let level = s.level;
    if (this.failStreak >= 2 && level > MIN_LEVEL) {
      level -= 1;
      this.failStreak = 0;
    }
    this.state = { ...s, phase: 'fail', collected: [], mistakes, streak: 0, level };
  }
}
