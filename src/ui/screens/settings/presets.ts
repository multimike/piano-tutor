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

/**
 * Common keyboard sizes (lowest/highest key as on most models: 37 keys C3–C6, 49 keys C2–C6). Under 61
 * keys the songs are fitted onto the keyboard (core/keyboardFit).
 */
export const KEYBOARD_PRESETS: RangePreset[] = [
  { id: '37', label: '37 keys', lowest: 48, highest: 84 },
  { id: '49', label: '49 keys', lowest: 36, highest: 84 },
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

/** Known lit-key keyboards. Choosing one fills in the channel, mute and range. */
export interface LightDevicePreset {
  id: string;
  label: string;
  /** Matches the MIDI output name this keyboard shows up as. */
  outputPattern: RegExp;
  channel: number;
  muteChannel: boolean;
  lowest: Midi;
  highest: Midi;
  /** Short setup note shown under the picker. */
  help: string;
  /** One line for when the test chord didn't light (onboarding), before searching every channel. */
  noLightHint?: string;
}

/**
 * Casio LK series (LK-280, LK-S250, …): keys light for notes received on the "navigate" channels.
 * The right-hand navigate channel defaults to 4 (left = 3) and goes back to the default every time
 * the keyboard is switched off (FUNCTION → MIDI → "Navi. Ch"). LK-280: 61 keys, C2–C7. It shows up
 * as "CASIO USB-MIDI".
 */
export const LIGHT_DEVICE_PRESETS: LightDevicePreset[] = [
  {
    id: 'casio-lk',
    label: 'Casio LK-280 / LK series',
    outputPattern: /casio/i,
    channel: 4,
    muteChannel: true,
    lowest: 36,
    highest: 96,
    help: 'Lights use the keyboard\'s "Navigate" channel (FUNCTION → MIDI → Navi. Ch), which is 04 after every power-on. ' +
      'If the lit notes still sound, press PART SELECT until both navigate channels are silent.',
    noLightHint: 'Its Navigate channel must be 04 — check FUNCTION → MIDI → Navi. Ch on the keyboard.',
  },
];

/** The preset whose settings match the current light config, if any. */
export function matchLightDevice(cfg: { channel: number; lowest: Midi; highest: Midi }): LightDevicePreset | undefined {
  return LIGHT_DEVICE_PRESETS.find(p => p.channel === cfg.channel && p.lowest === cfg.lowest && p.highest === cfg.highest);
}

/** A preset that fits one of the connected outputs (e.g. "CASIO USB-MIDI" → Casio LK). */
export function suggestLightDevice(outputNames: string[]): LightDevicePreset | undefined {
  return LIGHT_DEVICE_PRESETS.find(p => outputNames.some(n => p.outputPattern.test(n)));
}

/**
 * The output lit keys most likely go to: one matching a known lit-key keyboard, else the main output
 * (when connected), else the only one connected. Undefined when it's anyone's guess.
 */
export function likelyLightOutput(outputs: { id: string; name: string }[], mainOutputId?: string): string | undefined {
  const known = outputs.find(o => suggestLightDevice([o.name]));
  if (known) return known.id;
  if (mainOutputId && outputs.some(o => o.id === mainOutputId)) return mainOutputId;
  return outputs.length === 1 ? outputs[0].id : undefined;
}
