/**
 * A static rhythm picture of one bar of an arrangement (for the Jam screen's PatternGrid): which
 * pitches each hand plays, when, and for how long, plus a plain-English summary for screen readers.
 *
 * Rows are letter names without octaves, high → low. The same letter in two octaves (an LH octave) is one
 * row. At most 4 RH rows and 3 LH rows: when a bar has more, the closest rows are merged. Times come from
 * the arrangement itself, so swung offbeats sit where they sound (0.66 for a shuffle).
 * Pure: no audio, no lights, no animation.
 */
import type { Arrangement, Hand, NoteEvent } from './types';
import { noteName } from './theory';

export interface PictureNote { hand: 'L' | 'R'; row: number; start: number; beats: number; accent: boolean }
export interface PatternPicture {
  beatsPerBar: number; columns: number;            // columns = beatsPerBar * 2 (8ths)
  rhRows: string[]; lhRows: string[];              // pitch letter names (no octave), high → low; ≤ 4 RH rows, ≤ 3 LH rows (extra pitches fold into the nearest row)
  notes: PictureNote[];                            // start/beats relative to the bar start, already swung (taken from the arrangement)
  summary: string;                                 // the aria-label
}

const EPS = 1e-6;
const MAX_ROWS: Record<Hand, number> = { R: 4, L: 3 };
/** Velocity at or above which a note counts as accented. */
const ACCENT_VELOCITY = 72;

const round3 = (x: number): number => Math.round(x * 1000) / 1000;

interface RowGroup { label: string; midis: number[]; count: number }

/**
 * Rows for one hand: one per letter name, high → low (by the group's highest pitch); then, while there are
 * too many, the two neighbouring rows closest in pitch merge (the busier row's label wins, ties → higher).
 * Returns the labels and a midi → row index map.
 */
function rowsFor(notes: NoteEvent[], label: (m: number) => string, max: number): { labels: string[]; rowOf: Map<number, number> } {
  const byLabel = new Map<string, RowGroup>();
  for (const n of notes) {
    const l = label(n.midi);
    const g = byLabel.get(l) ?? { label: l, midis: [], count: 0 };
    if (!g.midis.includes(n.midi)) g.midis.push(n.midi);
    g.count++;
    byLabel.set(l, g);
  }
  const groups = [...byLabel.values()].sort((a, b) => Math.max(...b.midis) - Math.max(...a.midis));
  while (groups.length > max) {
    let best = 0;
    let bestGap = Infinity;
    for (let i = 0; i + 1 < groups.length; i++) {
      const gap = Math.min(...groups[i].midis) - Math.max(...groups[i + 1].midis);
      if (gap < bestGap) { bestGap = gap; best = i; }
    }
    const [hi, lo] = [groups[best], groups[best + 1]];
    const merged: RowGroup = {
      label: lo.count > hi.count ? lo.label : hi.label,
      midis: [...hi.midis, ...lo.midis],
      count: hi.count + lo.count,
    };
    groups.splice(best, 2, merged);
  }
  const rowOf = new Map<number, number>();
  groups.forEach((g, i) => g.midis.forEach((m) => rowOf.set(m, i)));
  return { labels: groups.map((g) => g.label), rowOf };
}

/** "3" or "2.5". */
const fmt = (x: number): string => String(Math.round(x * 100) / 100);

/** 1-based count name for a time in the bar: whole beats are "1", "2"…; anything between is the "and". */
function countName(t: number): string {
  const b = Math.floor(t + EPS);
  return t - b < 0.25 ? `${b + 1}` : `the "and" of ${b + 1}`;
}

/** Singular or plural, by count. */
const noun = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/**
 * What kind of thing a hand plays at its onsets: 'chords' (every onset has ≥ 2 letter names), 'single
 * notes' (one note each), 'octaves' (one letter name in two or more octaves each, e.g. a held LH octave),
 * or a mix ('notes and octaves' / 'notes and chords').
 */
function onsetKind(groups: NoteEvent[][], letter: (m: number) => string): string {
  const n = groups.length;
  const letters = groups.map((g) => new Set(g.map((x) => letter(x.midi))).size);
  const pitches = groups.map((g) => new Set(g.map((x) => x.midi)).size);
  if (letters.every((l) => l >= 2)) return noun(n, 'chord', 'chords');
  if (pitches.every((p) => p === 1)) return noun(n, 'single note', 'single notes');
  if (letters.every((l) => l === 1)) return pitches.every((p) => p >= 2) ? noun(n, 'octave', 'octaves') : 'notes and octaves';
  return 'notes and chords';
}

/** "Right hand: 4 chords, on every beat." */
function handSummary(hand: Hand, notes: NoteEvent[], barStart: number, bpb: number, letter: (m: number) => string): string {
  const who = hand === 'R' ? 'Right hand' : 'Left hand';
  const onsets = new Map<number, NoteEvent[]>();
  for (const n of notes) {
    const t = round3(n.startBeat - barStart);
    onsets.set(t, [...(onsets.get(t) ?? []), n]);
  }
  const times = [...onsets.keys()].sort((a, b) => a - b);
  if (times.length === 0) return `${who}: rests.`;
  const n = times.length;
  const kind = onsetKind(times.map((t) => onsets.get(t)!), letter);

  const names = times.map(countName);
  const onBeat = (i: number): string => `${i + 1}`;
  const andOf = (i: number): string => `the "and" of ${i + 1}`;
  let phrase: string;
  const len = Math.max(...onsets.get(times[0])!.map((x) => Math.min(x.beats, bpb - times[0])));
  if (n === bpb && names.every((x, i) => x === onBeat(i))) phrase = 'on every beat';
  else if (n === bpb * 2 && names.every((x, i) => x === (i % 2 === 0 ? onBeat(i / 2) : andOf((i - 1) / 2)))) phrase = 'on every half beat';
  else if (n === 1 && len >= 2 - 0.25) phrase = `held for ${fmt(Math.round(len * 2) / 2)} beats`; // re-strike gaps round away
  else phrase = `on ${names.join(', ')}`;
  return `${who}: ${n} ${kind}, ${phrase}.`;
}

/** Bar `bar` (default 0) of an arrangement as a static rhythm picture. Pure. */
export function patternPicture(arr: Arrangement, bar = 0): PatternPicture {
  const { key, mode } = arr.chart;
  const beatsPerBar = arr.chart.beatsPerBar > 0 ? arr.chart.beatsPerBar : 4;
  const barStart = Math.max(0, Math.floor(bar)) * beatsPerBar;
  const barEnd = barStart + beatsPerBar;
  const inBar = arr.notes.filter((n) => n.startBeat >= barStart - EPS && n.startBeat < barEnd - EPS);
  const letter = (m: number): string => noteName(m, key, mode).replace(/-?\d+$/, '');

  const byHand: Record<Hand, NoteEvent[]> = { R: [], L: [] };
  for (const n of inBar) byHand[n.hand].push(n);
  const rh = rowsFor(byHand.R, letter, MAX_ROWS.R);
  const lh = rowsFor(byHand.L, letter, MAX_ROWS.L);

  // One block per hand × row × onset (an LH octave is one block), longest length, accented if any note is.
  const blocks = new Map<string, PictureNote>();
  for (const n of inBar) {
    const row = (n.hand === 'R' ? rh : lh).rowOf.get(n.midi) ?? 0;
    const start = round3(n.startBeat - barStart);
    const beats = round3(Math.max(0, Math.min(n.beats, barEnd - n.startBeat)));
    const accent = n.velocity >= ACCENT_VELOCITY;
    const id = `${n.hand}:${row}:${start}`;
    const prev = blocks.get(id);
    if (prev) {
      prev.beats = Math.max(prev.beats, beats);
      prev.accent = prev.accent || accent;
    } else {
      blocks.set(id, { hand: n.hand, row, start, beats, accent });
    }
  }
  const notes = [...blocks.values()].sort((a, b) =>
    a.start - b.start || (a.hand === b.hand ? a.row - b.row : a.hand === 'R' ? -1 : 1));

  const summary = `${handSummary('R', byHand.R, barStart, beatsPerBar, letter)} ${handSummary('L', byHand.L, barStart, beatsPerBar, letter)}`;
  return { beatsPerBar, columns: beatsPerBar * 2, rhRows: rh.labels, lhRows: lh.labels, notes, summary };
}
