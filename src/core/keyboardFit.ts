/**
 * Keyboards smaller than 61 keys (49, 37 or a custom range). Pure.
 *
 * The app's arrangements are written for 61 keys and up, and on such a keyboard nothing here changes
 * anything: every function below is a no-op unless the keyboard has fewer than {@link FULL_SIZE_KEYS}
 * keys. On a smaller one:
 * - arrange() keeps the bass at or above the keyboard's lowest key and the RH under its highest
 *   (ArrangeOptions.keyboard), then fits whatever is left over with fitNotesToKeyboard;
 * - an imported part is fitted the same way (midiFile reduceReference);
 * - lessons accept a note an octave away when the written one is not on the keyboard, and "a low key" /
 *   "a high key" means the keyboard's own bottom / top octave (courses/playCheck).
 * The lit keys already fold onto the lit range on every keyboard (lights/guide fitFrameToRange).
 */
import type { Midi, NoteEvent } from './types';

/** The smallest keyboard the app's own arrangements are written for. */
export const FULL_SIZE_KEYS = 61;

export type KeyboardRange = readonly [lowest: Midi, highest: Midi];

/** True for a keyboard with fewer than 61 keys (at least an octave, as Settings allows). */
export function isSmallKeyboard(kb: KeyboardRange | undefined): kb is KeyboardRange {
  return !!kb && kb[1] - kb[0] + 1 < FULL_SIZE_KEYS && kb[1] - kb[0] >= 11;
}

/** `m` moved by whole octaves into [lowest, highest] (unchanged when it already is). */
export function foldIntoKeyboard(m: Midi, lowest: Midi, highest: Midi): Midi {
  let x = m;
  while (x < lowest) x += 12;
  while (x > highest) x -= 12;
  return x < lowest ? m : x; // a range under an octave cannot hold every pitch: leave it
}

const EPS = 1e-6;
/** Same gap arrange() leaves between a note's end and the same key striking again. */
const RESTRIKE_GAP = 0.05;

const byStartHandPitch = (a: NoteEvent, b: NoteEvent): number =>
  a.startBeat - b.startBeat || (a.hand === b.hand ? 0 : a.hand === 'L' ? -1 : 1) || a.midi - b.midi;

/**
 * Notes for a small keyboard: every note outside it moves by octaves onto it. Where that puts two notes
 * on one key at once, only one is kept (the left hand's, so the bass line stays whole), and a held
 * note ends just before the same key is struck again (also for notes that were already on it: with the
 * bass raised, both hands can reach for one key). Returns new objects, sorted as arrange() sorts;
 * returns `notes` itself when the keyboard is not small.
 */
export function fitNotesToKeyboard(notes: NoteEvent[], kb: KeyboardRange | undefined): NoteEvent[] {
  if (!isSmallKeyboard(kb)) return notes;
  const [lo, hi] = kb;
  const byKey = new Map<Midi, NoteEvent[]>();
  for (const n of notes) {
    const f = { ...n, midi: foldIntoKeyboard(n.midi, lo, hi) };
    const g = byKey.get(f.midi);
    if (g) g.push(f);
    else byKey.set(f.midi, [f]);
  }
  const out: NoteEvent[] = [];
  for (const g of byKey.values()) {
    g.sort(byStartHandPitch); // at one start, the LH note comes first and is the one kept
    const kept: NoteEvent[] = [];
    for (const n of g) {
      const last = kept[kept.length - 1];
      if (last && Math.abs(last.startBeat - n.startBeat) < EPS) {
        last.beats = Math.max(last.beats, n.beats);
        last.velocity = Math.max(last.velocity, n.velocity);
        continue;
      }
      // Same hand only, as arrange() does (one hand holding a key while the other strikes it is left
      // as on a full-size keyboard).
      const prev = [...kept].reverse().find((k) => k.hand === n.hand);
      if (prev && prev.startBeat + prev.beats > n.startBeat - RESTRIKE_GAP) {
        const room = n.startBeat - prev.startBeat;
        prev.beats = Math.max(room - RESTRIKE_GAP, room * 0.5);
      }
      kept.push(n);
    }
    out.push(...kept);
  }
  return out.sort(byStartHandPitch);
}
