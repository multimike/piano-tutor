/**
 * Keyboard diagrams for read steps and quizzes. The marked keys feed the PianoKeyboard's STATIC
 * `colour` layer only: never `now`, `next` or `flash`, and never the LK-280. Pure.
 */
import type { KeyName, Midi } from '../core/types';
import { parseNoteName, parsePitchClass, pc } from '../core/theory';
import type { KeyboardDiagram } from './types';

const BLACK_PCS = new Set([1, 3, 6, 8, 10]);

export interface DiagramView {
  lo: Midi;
  hi: Midi;
  /** Keys to mark (ascending, unique, inside lo..hi). */
  marked: Midi[];
  /** midi → short label shown on the marked key. */
  annotations: Record<number, string>;
  labels: 'none' | 'c' | 'lit';
  keyName: KeyName;
}

/** Resolve a KeyboardDiagram to MIDI numbers for the on-screen keyboard. */
export function diagramView(d: KeyboardDiagram): DiagramView {
  let lo = parseNoteName(d.from);
  let hi = parseNoteName(d.to);
  if (lo > hi) [lo, hi] = [hi, lo];
  const marked = new Set<Midi>();
  const annotations: Record<number, string> = {};
  for (const k of d.keys ?? []) {
    const midi = parseNoteName(k.note);
    if (midi < lo || midi > hi) continue;
    marked.add(midi);
    if (k.label !== undefined && k.label !== '') annotations[midi] = k.label;
  }
  const pitches = new Set((d.pitches ?? []).map(parsePitchClass));
  for (let m = lo; m <= hi; m++) {
    if (pitches.has(pc(m)) || (d.blackKeys && BLACK_PCS.has(pc(m)))) marked.add(m);
  }
  return {
    lo,
    hi,
    marked: [...marked].sort((a, b) => a - b),
    annotations,
    labels: d.labels ?? 'lit',
    keyName: d.keyName ?? 'C',
  };
}
