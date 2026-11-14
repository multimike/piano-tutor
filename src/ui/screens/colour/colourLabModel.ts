/**
 * Pure helpers for the Colour lab screen: phrase windows for A/B listening, where to light colour
 * tones, live naming of what the learner plays, and the ear-training order.
 */
import { colourMap, describePlayed } from '../../../core/colour';
import { chordAtBeat, chordPitchClasses, chordSymbol, chordToneName, chordsEqualIgnoringBass, identifyChord, pc } from '../../../core/theory';
import type { Arrangement, Chord, ChordChart, ColourTechniqueInfo, KeyName, Midi, Mode, NoteEvent, PitchClass } from '../../../core/types';

const mod12 = (n: number): number => ((n % 12) + 12) % 12;

// ─── Palette ─────────────────────────────────────────────────────────────────

export const LEVEL_NAMES: Record<number, string> = {
  1: 'First colours',
  2: 'Warmer chords',
  3: 'Movement',
  4: 'Borrowed & passing',
  5: 'Jazz moves',
};

export const CATEGORY_LABEL: Record<ColourTechniqueInfo['category'], string> = {
  voicing: 'Voicing',
  'added-notes': 'Added notes',
  movement: 'Movement',
  tension: 'Tension',
  rhythm: 'Rhythm',
};

export const CATEGORY_CHIP: Record<ColourTechniqueInfo['category'], string> = {
  voicing: 'chip-teal',
  'added-notes': 'chip-accent',
  movement: 'chip-good',
  tension: 'chip-warn',
  rhythm: '',
};

/** Techniques grouped by level, ascending, keeping the library order inside a level. */
export function groupByLevel(techniques: ColourTechniqueInfo[]): { level: number; items: ColourTechniqueInfo[] }[] {
  const map = new Map<number, ColourTechniqueInfo[]>();
  for (const t of techniques) map.set(t.level, [...(map.get(t.level) ?? []), t]);
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([level, items]) => ({ level, items }));
}

// ─── Chart comparison ────────────────────────────────────────────────────────

function sameChord(a: Chord, b: Chord): boolean {
  return a.root === b.root && a.quality === b.quality && (a.bass ?? a.root) === (b.bass ?? b.root);
}

/** True when the two charts have the same chords at the same times. */
export function chartsEqual(a: ChordChart, b: ChordChart): boolean {
  if (a.events.length !== b.events.length) return false;
  return a.events.every((e, i) => {
    const f = b.events[i];
    return e.startBeat === f.startBeat && e.beats === f.beats && sameChord(e.chord, f.chord);
  });
}

/** Start beat of the first coloured event that differs from the plain chord sounding then; -1 if none. */
export function firstDifferenceBeat(plain: ChordChart, coloured: ChordChart): number {
  for (const e of coloured.events) {
    const p = chordAtBeat(plain, e.startBeat);
    if (!p || !sameChord(p.event.chord, e.chord) || p.event.startBeat !== e.startBeat) return e.startBeat;
  }
  return -1;
}

/** The plain-chart event index sounding when coloured event `colouredIndex` starts. */
export function plainIndexFor(plain: ChordChart, coloured: ChordChart, colouredIndex: number): number {
  const ev = coloured.events[colouredIndex];
  if (!ev) return -1;
  return chordAtBeat(plain, ev.startBeat)?.index ?? -1;
}

/**
 * A listening window `[start, end)` in beats: `bars` bars starting at the bar block that holds the
 * first coloured difference (blocks of `bars` bars), clamped to the chart.
 */
export function phraseWindow(plain: ChordChart, coloured: ChordChart, bars: number): [number, number] {
  const bpb = coloured.beatsPerBar > 0 ? coloured.beatsPerBar : 4;
  const len = bars * bpb;
  const diff = firstDifferenceBeat(plain, coloured);
  const start = diff < 0 ? 0 : Math.floor(diff / len) * len;
  const end = Math.min(coloured.totalBeats, start + len);
  return [Math.max(0, Math.min(start, end - bpb)), end];
}

/** Notes of an arrangement that start inside the window, clipped to its end. */
export function notesInWindow(arr: Arrangement, [start, end]: [number, number]): NoteEvent[] {
  return arr.notes
    .filter(n => n.startBeat >= start - 1e-6 && n.startBeat < end - 1e-6)
    .map(n => ({ ...n, beats: Math.min(n.beats, end - n.startBeat) }));
}

// ─── Lights ──────────────────────────────────────────────────────────────────

/** The midi with pitch class `p` in [lo, hi] closest to `centre` (ties → higher), skipping `avoid`. */
export function placeNear(p: PitchClass, centre: number, lo: Midi, hi: Midi, avoid: Set<Midi>): Midi | null {
  let best: Midi | null = null;
  let bestDist = Infinity;
  for (let m = lo + mod12(p - lo); m <= hi; m += 12) {
    if (avoid.has(m)) continue;
    const d = Math.abs(m - centre);
    if (d < bestDist || (d === bestDist && best !== null && m > best)) {
      best = m;
      bestDist = d;
    }
  }
  return best;
}

const INTERVAL_LABEL: Record<number, string> = { 0: 'R', 1: '♭9', 2: '9', 3: '3', 4: '3', 5: '4', 6: '♭5', 7: '5', 8: '♯5', 9: '6', 10: '7', 11: '7' };

/** Chord-tone label of a note relative to a chord root ('R', '3', '5', '7', '9'…). */
export function intervalLabel(midi: Midi, root: PitchClass): string {
  return INTERVAL_LABEL[mod12(midi - root)] ?? '';
}

export interface ColourFrameParts {
  now: Midi[];
  colour: Midi[];
  safe: Midi[];
  annotations: Record<number, string>;
}

/**
 * What to light for a coloured chord: the voicing (now), its colour tones placed near the voicing
 * (colour) and — when improvising — every safe note in range (safe).
 */
export function colourFrameParts(
  chord: Chord, voicing: Midi[], key: KeyName, mode: Mode, lo: Midi, hi: Midi, improvise: boolean,
): ColourFrameParts {
  const map = colourMap(chord, key, mode);
  const now = voicing.filter(m => m >= lo && m <= hi);
  const avoid = new Set(now);
  const centre = now.length ? now.reduce((s, m) => s + m, 0) / now.length : 62;
  const annotations: Record<number, string> = {};
  for (const m of now) annotations[m] = intervalLabel(m, chord.root);
  const colour: Midi[] = [];
  for (const t of map.colourTones) {
    const m = placeNear(t.pc, centre, lo, hi, avoid);
    if (m === null) continue;
    colour.push(m);
    avoid.add(m);
    annotations[m] = t.label === 'maj7' ? 'M7' : t.label;
  }
  const safe: Midi[] = [];
  if (improvise) {
    const safeSet = new Set(map.safe);
    for (let m = lo; m <= hi; m++) if (safeSet.has(pc(m)) && !avoid.has(m)) safe.push(m);
  }
  return { now, colour: colour.sort((a, b) => a - b), safe, annotations };
}

// ─── Live naming ─────────────────────────────────────────────────────────────

/**
 * True when the held notes are this chord: identifyChord agrees on root + quality and every chord
 * tone is present (the 5th may be left out of 4-note chords, as pianists do).
 */
export function playsChord(held: Midi[], chord: Chord, key: KeyName, mode: Mode = 'major'): boolean {
  const pcs = new Set(held.map(pc));
  if (pcs.size < 3) return false;
  const match = identifyChord(held, chord, key, mode);
  if (!match || !chordsEqualIgnoringBass(match.chord, chord)) return false;
  const tones = chordPitchClasses({ root: chord.root, quality: chord.quality });
  const fifth = mod12(chord.root + 7);
  return tones.every(t => pcs.has(t) || (t === fifth && tones.length >= 4));
}

export interface LiveFeedback {
  /** What the learner is holding, e.g. "Cmaj7" (empty when unclear). */
  symbol: string;
  message: string;
  tone: 'colour' | 'match' | 'hint';
  /** Techniques to mark as tried. */
  tried: string[];
}

export interface LiveContext {
  held: Midi[];
  previous?: Midi[];
  plain: Chord;
  coloured: Chord;
  key: KeyName;
  mode: Mode;
  /** The technique currently picked in the palette. */
  techniqueId: string;
}

/**
 * Name what was played against the coloured chord (and the plain one it decorates). Returns null when
 * there is nothing useful to say (fewer than 2 notes, or an unclear shape) — the last message stays.
 */
export function liveFeedback(ctx: LiveContext): LiveFeedback | null {
  const { held, previous, plain, coloured, key, mode, techniqueId } = ctx;
  if (held.length < 2) return null;
  const colouredSym = chordSymbol(coloured, key, mode);
  const plainSym = chordSymbol(plain, key, mode);
  const changed = !chordsEqualIgnoringBass(plain, coloured);
  const match = identifyChord(held, coloured, key, mode);
  const symbol = match && new Set(held.map(pc)).size >= 3 ? match.symbol : '';

  // 1. Exactly the coloured chord.
  if (playsChord(held, coloured, key, mode)) {
    const vsPlain = changed ? describePlayed(plain, held, key, previous, mode) : null;
    const own = describePlayed(coloured, held, key, previous, mode);
    const tried: string[] = [];
    if (changed) tried.push(techniqueId);
    if (own?.techniqueId) tried.push(own.techniqueId);
    let message: string;
    if (vsPlain) message = vsPlain.message;
    else if (own) message = own.message;
    else if (changed) message = `${colouredSym} — that's the colour. Hear how it leans?`;
    else message = `${colouredSym} — clean and steady.`;
    return { symbol: symbol || colouredSym, message, tone: changed || own ? 'colour' : 'match', tried: [...new Set(tried)] };
  }

  // 2. A colour of the learner's own that still fits this spot.
  const own = describePlayed(coloured, held, key, previous, mode) ?? (changed ? describePlayed(plain, held, key, previous, mode) : null);
  if (own) {
    return { symbol, message: own.message, tone: 'colour', tried: own.techniqueId ? [own.techniqueId] : [] };
  }

  // 3. The plain chord where a coloured one is waiting.
  if (changed && playsChord(held, plain, key, mode)) {
    const pcs = new Set(held.map(pc));
    const missing = chordPitchClasses({ root: coloured.root, quality: coloured.quality })
      .filter(t => !pcs.has(t))
      .map(t => chordToneName(coloured, t, key, mode));
    const add = missing.length ? `Add ${missing.join(' and ')} for ${colouredSym}.` : `Try ${colouredSym} here.`;
    return { symbol: plainSym, message: `${plainSym} — the plain version. ${add}`, tone: 'hint', tried: [] };
  }

  // 4. Something else, clearly a chord.
  if (symbol) {
    return { symbol, message: `That's ${symbol}. This spot is ${colouredSym} — have a go at that shape.`, tone: 'hint', tried: [] };
  }
  return null;
}

// ─── Ear training ────────────────────────────────────────────────────────────

/** A fixed, irregular-feeling order (true = coloured plays first). Indexed by a round counter. */
const EAR_ORDER = [false, true, true, false, true, false, false, true, false, true];

export function colouredFirst(round: number): boolean {
  return EAR_ORDER[((round % EAR_ORDER.length) + EAR_ORDER.length) % EAR_ORDER.length];
}
