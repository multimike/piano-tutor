/** Settings screen: keyboard-size presets, blink speeds and small helpers (pure). */
import type { Midi } from '../../../core/types';
import { noteName } from '../../../core/theory';
import { isBlackKey } from '../../components/PianoKeyboard';

export interface RangePreset {
  id: string;
  label: string;
  lowest: Midi;
  highest: Midi;
}

/** Common keyboard sizes (lowest/highest key as on most models). */
export const KEYBOARD_PRESETS: RangePreset[] = [
  { id: '61', label: '61 keys', lowest: 36, highest: 96 },
  { id: '76', label: '76 keys', lowest: 28, highest: 103 },
  { id: '88', label: '88 keys', lowest: 21, highest: 108 },
];

/** Lowest and highest note offered in the custom-range selects (A0–C8, the piano's range). */
export const RANGE_MIN: Midi = 21;
export const RANGE_MAX: Midi = 108;
/** The keyboard must span at least this many semitones (an octave). */
export const MIN_SPAN = 12;

export function matchPreset(lowest: Midi, highest: Midi): RangePreset | undefined {
  return KEYBOARD_PRESETS.find(p => p.lowest === lowest && p.highest === highest);
}

/** "C2–C7 · 61 keys" */
export function describeRange(lowest: Midi, highest: Midi): string {
  return `${noteName(lowest)}–${noteName(highest)} · ${highest - lowest + 1} keys`;
}

/** White-key notes in [lo, hi] (plus `keep`, so a saved black-key value still shows). */
export function noteOptions(lo: Midi, hi: Midi, keep: Midi): { value: Midi; label: string }[] {
  const out: { value: Midi; label: string }[] = [];
  for (let m = lo; m <= hi; m++) {
    if (!isBlackKey(m) || m === keep) out.push({ value: m, label: noteName(m) });
  }
  if (keep < lo || keep > hi) {
    out.push({ value: keep, label: noteName(keep) });
    out.sort((a, b) => a.value - b.value);
  }
  return out;
}

export const BLINK_SPEEDS: { value: number; label: string }[] = [
  { value: 800, label: 'Slow' },
  { value: 400, label: 'Medium' },
  { value: 240, label: 'Quick' },
];

export const SESSION_LENGTHS = [5, 10, 15, 20] as const;

/** Lit-keys wizard / test constants. */
export const TEST_CHORD: Midi[] = [60, 64, 67];
export const TEST_LIGHTS_MS = 1500;
export const CHANNELS: number[] = Array.from({ length: 16 }, (_, i) => i + 1);

/** File name for a profile backup, e.g. "piano-tutor-sam-2026-11-14.json". */
export function exportFileName(name: string, date: Date = new Date()): string {
  const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'profile';
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `piano-tutor-${slug}-${y}-${mo}-${d}.json`;
}
