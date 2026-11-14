import { describe, expect, it } from 'vitest';
import { chartFromNumerals } from '../../../core/theory';
import { soundingChordAt } from './helpers';

describe('soundingChordAt (what the band is playing)', () => {
  const chart = chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C' }); // one bar each, 16 beats
  it('follows the beat, not the next chord to play', () => {
    expect(soundingChordAt(chart, 0, 16)).toBe(0);    // C
    expect(soundingChordAt(chart, 3.9, 16)).toBe(0);  // still C at the end of bar 1
    expect(soundingChordAt(chart, 4, 16)).toBe(1);    // G
    expect(soundingChordAt(chart, 15.5, 16)).toBe(3); // F
  });
  it('wraps on later passes of the loop', () => {
    expect(soundingChordAt(chart, 16, 16)).toBe(0);
    expect(soundingChordAt(chart, 37, 16)).toBe(1);
  });
  it('is null during the count-in', () => {
    expect(soundingChordAt(chart, -2, 16)).toBeNull();
  });
});
