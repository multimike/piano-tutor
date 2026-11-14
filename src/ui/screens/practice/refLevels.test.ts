import { describe, expect, it } from 'vitest';
import { asRefLevel, defaultRefLevel, REF_LEVELS, refLevelLabel } from './helpers';

describe('the accompaniment ladder for imported parts', () => {
  it('has three levels, named the same everywhere', () => {
    expect(REF_LEVELS.map(l => [l.value, l.label])).toEqual([
      [1, 'Right-hand pattern'],
      [2, '+ bass'],
      [3, 'Full part'],
    ]);
    expect(REF_LEVELS.every(l => l.hint.length > 0)).toBe(true);
    expect(refLevelLabel(2)).toBe('+ bass');
  });

  it('starts by stage: chords → 1, pattern → 2, later stages → the full part', () => {
    expect(defaultRefLevel('chords')).toBe(1);
    expect(defaultRefLevel('pattern')).toBe(2);
    expect(defaultRefLevel('noLights')).toBe(3);
    expect(defaultRefLevel('singer')).toBe(3);
    expect(defaultRefLevel('done')).toBe(3);
  });

  it('reads levels from links and older versions (an old level 4 is the full part)', () => {
    expect(asRefLevel(1)).toBe(1);
    expect(asRefLevel(2)).toBe(2);
    expect(asRefLevel(3)).toBe(3);
    expect(asRefLevel(4)).toBe(3);
    expect(asRefLevel(undefined)).toBeUndefined();
    expect(asRefLevel(0)).toBeUndefined();
    expect(asRefLevel(Number.NaN)).toBeUndefined();
  });
});
