import { describe, expect, it } from 'vitest';
import { arrange } from '../../../core/patterns';
import { chartFromSymbols } from '../../../core/theory';
import type { Arrangement, NoteEvent } from '../../../core/types';
import { foldComputerKey, keyboardRange, practiceRange } from './helpers';

/** A one-step arrangement with these left- and right-hand notes (enough for the range helpers). */
function arrWith(left: number[], right: number[]): Arrangement {
  const base = arrange(chartFromSymbols(['C'], { key: 'C' }), 'whole');
  const notes: NoteEvent[] = [
    ...left.map(midi => ({ midi, startBeat: 0, beats: 4, hand: 'L' as const, velocity: 80 })),
    ...right.map(midi => ({ midi, startBeat: 0, beats: 4, hand: 'R' as const, velocity: 80 })),
  ];
  return { ...base, notes };
}

describe('practiceRange (lesson practice keyboard)', () => {
  // Like Silent Night's right-hand step: the band's left hand is low, the learner plays D4..F5.
  const arr = arrWith([36, 43, 48], [62, 65, 69, 72, 77]);

  it('right hand only: the learner\'s notes, not the band\'s left-hand register', () => {
    expect(keyboardRange(arr, 36)).toEqual({ lo: 36, hi: 84 });
    expect(practiceRange(arr, 'right', 36, false)).toEqual({ lo: 60, hi: 84 });
  });

  it('is narrower at phone width (ends on the B above the top note)', () => {
    const r = practiceRange(arr, 'right', 36, true);
    expect(r).toEqual({ lo: 60, hi: 83 });
    expect(r.hi - r.lo).toBeLessThanOrEqual(24);
  });

  it('left hand only and both hands', () => {
    expect(practiceRange(arr, 'left', 36, false)).toEqual({ lo: 36, hi: 60 });
    expect(practiceRange(arr, 'left', 36, true)).toEqual({ lo: 36, hi: 59 });
    expect(practiceRange(arr, 'both', 36, false)).toEqual({ lo: 36, hi: 84 });
  });

  it('falls back to keyboardRange when that hand has nothing', () => {
    const rhOnly = arrWith([], [60, 64, 67]);
    expect(practiceRange(rhOnly, 'left', 36, false)).toEqual(keyboardRange(rhOnly, 36));
  });
});

describe('foldComputerKey (computer keys judged by letter in lesson practice)', () => {
  it('moves a note to the nearest wanted note of the same letter', () => {
    // Octave +1 (A = C5): E5 counts as the wanted E4.
    expect(foldComputerKey(76, [60, 64, 67], 66)).toBe(64);
    // Octave 0, left-hand step wanting C2: C4 counts as C2.
    expect(foldComputerKey(60, [36, 43], 40)).toBe(36);
    // The nearest of two same-letter targets.
    expect(foldComputerKey(84, [60, 72], 66)).toBe(72);
  });

  it('a letter nobody wants goes to the player\'s register (still a wrong note)', () => {
    expect(foldComputerKey(85, [60, 64, 67], 66)).toBe(61);
    expect(foldComputerKey(37, [60, 64, 67], 66)).toBe(61);
  });
});
