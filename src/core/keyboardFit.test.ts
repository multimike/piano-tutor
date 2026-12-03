import { describe, expect, it } from 'vitest';
import { BUILTIN_SONGS } from './curriculum';
import { fitNotesToKeyboard, foldIntoKeyboard, isSmallKeyboard, type KeyboardRange } from './keyboardFit';
import { arrange, STYLES } from './patterns';
import type { NoteEvent } from './types';

const K37: KeyboardRange = [48, 84]; // C3–C6
const K49: KeyboardRange = [36, 84]; // C2–C6
const LARGE: KeyboardRange[] = [[36, 96], [28, 103], [21, 108]];
const n = (midi: number, startBeat: number, hand: 'L' | 'R' = 'R', beats = 1): NoteEvent => ({ midi, startBeat, beats, hand, velocity: 80 });

describe('isSmallKeyboard / foldIntoKeyboard', () => {
  it('under 61 keys is small; 61, 76 and 88 are not', () => {
    expect(isSmallKeyboard(K37)).toBe(true);
    expect(isSmallKeyboard(K49)).toBe(true);
    for (const kb of LARGE) expect(isSmallKeyboard(kb)).toBe(false);
    expect(isSmallKeyboard(undefined)).toBe(false);
  });

  it('moves a note by octaves onto the keyboard', () => {
    expect(foldIntoKeyboard(36, 48, 84)).toBe(48);
    expect(foldIntoKeyboard(43, 48, 84)).toBe(55);
    expect(foldIntoKeyboard(91, 48, 84)).toBe(79);
    expect(foldIntoKeyboard(60, 48, 84)).toBe(60);
  });
});

describe('fitNotesToKeyboard', () => {
  it('is a no-op on a large keyboard; notes that fit and do not collide keep their values', () => {
    const notes = [n(30, 0, 'L'), n(100, 0)];
    expect(fitNotesToKeyboard(notes, [21, 108])).toBe(notes);
    const inside = [n(50, 0, 'L'), n(70, 0)];
    expect(fitNotesToKeyboard(inside, K37)).toEqual(inside);
  });

  it('folds, keeps one note per key (the LH one), and ends a held note before the key strikes again', () => {
    // C2 + C3 bass octave → both C3: one note. G2 → G3 lands on the RH's G3: the LH keeps it.
    const out = fitNotesToKeyboard([n(36, 0, 'L', 2), n(48, 0, 'L', 2), n(43, 2, 'L'), n(55, 2, 'R'), n(36, 1, 'L', 1)], K37);
    expect(out.map(x => [x.midi, x.startBeat, x.hand])).toEqual([[48, 0, 'L'], [48, 1, 'L'], [55, 2, 'L']]);
    expect(out[0].beats).toBeCloseTo(0.95);
  });
});

describe('arrange with the player\'s keyboard', () => {
  const songs = BUILTIN_SONGS;
  const styles = STYLES.map(s => s.id);

  it('61, 76 and 88 keys: exactly the arrangement without it (id included)', () => {
    for (const s of songs) for (const st of styles) {
      const plain = arrange(s.chart, st);
      for (const keyboard of LARGE) expect(arrange(s.chart, st, { keyboard })).toEqual(plain);
    }
  });

  it('49 keys (C2–C6): the built-in songs play the same notes as on 61', () => {
    for (const s of songs) for (const st of styles) {
      expect(arrange(s.chart, st, { keyboard: K49 }).notes).toEqual(arrange(s.chart, st).notes);
    }
  });

  it('37 keys (C3–C6): every note is on the keyboard, one note per key at a time', () => {
    for (const s of songs) for (const st of styles) {
      for (const simplify of [false, true]) {
        const a = arrange(s.chart, st, { keyboard: K37, simplify });
        for (const x of a.notes) expect(x.midi >= 48 && x.midi <= 84, `${s.id}/${st}: ${x.midi}`).toBe(true);
        for (const step of a.steps) {
          const keys = step.notes.map(x => x.midi);
          expect(new Set(keys).size, `${s.id}/${st} step ${step.index}`).toBe(keys.length);
        }
        expect(a.notes.some(x => x.hand === 'L')).toBe(true);
      }
    }
  });

  it('a custom keyboard that ends low (C2–F5): the RH stays under its top key', () => {
    const kb: KeyboardRange = [36, 77];
    for (const s of songs.slice(0, 20)) for (const st of styles) {
      for (const x of arrange(s.chart, st, { keyboard: kb }).notes) expect(x.midi).toBeLessThanOrEqual(77);
    }
  });
});
