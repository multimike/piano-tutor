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
  /** The steps between neighbouring marked keys, low to high (only when the diagram asks for `steps`). */
  steps: DiagramStep[];
}

/** One step between two neighbouring marked keys, in half steps (1 = half, 2 = whole). */
export interface DiagramStep { from: Midi; to: Midi; halfSteps: number }

/** The word for a step under the picture: "whole", "half", or the number of half steps. */
export function stepWord(halfSteps: number, short = false): string {
  if (halfSteps === 2) return short ? 'W' : 'whole';
  if (halfSteps === 1) return short ? 'H' : 'half';
  return String(halfSteps);
}

/**
 * Resolve a KeyboardDiagram to MIDI numbers for the on-screen keyboard. The picture always runs from a C
 * to a C (the C at or below `from` up to the C at or above `to`), so the groups of two and three black
 * keys are always there to find your way: A3–E4 is shown as C3–C5.
 */
export function diagramView(d: KeyboardDiagram): DiagramView {
  let lo = parseNoteName(d.from);
  let hi = parseNoteName(d.to);
  if (lo > hi) [lo, hi] = [hi, lo];
  const keysLo = lo;
  const keysHi = hi;
  lo = Math.max(0, lo - pc(lo));
  hi = Math.min(127, hi + ((12 - pc(hi)) % 12));
  const marked = new Set<Midi>();
  const annotations: Record<number, string> = {};
  for (const k of d.keys ?? []) {
    const midi = parseNoteName(k.note);
    if (midi < keysLo || midi > keysHi) continue;
    marked.add(midi);
    if (k.label !== undefined && k.label !== '') annotations[midi] = k.label;
  }
  const pitches = new Set((d.pitches ?? []).map(parsePitchClass));
  // Pitch and black-key marks cover the range the content asked for, not the widened edges.
  for (let m = keysLo; m <= keysHi; m++) {
    if (pitches.has(pc(m)) || (d.blackKeys && BLACK_PCS.has(pc(m)))) marked.add(m);
  }
  const sorted = [...marked].sort((a, b) => a - b);
  const steps: DiagramStep[] = d.steps
    ? sorted.slice(1).map((to, i) => ({ from: sorted[i], to, halfSteps: to - sorted[i] }))
    : [];
  return {
    lo,
    hi,
    marked: sorted,
    steps,
    annotations,
    labels: d.labels ?? 'lit',
    keyName: d.keyName ?? 'C',
  };
}
