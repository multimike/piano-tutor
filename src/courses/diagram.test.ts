import { describe, it, expect } from 'vitest';
import { diagramView, stepWord } from './diagram';

describe('diagramView', () => {
  it('resolves the range, marked keys and labels', () => {
    const v = diagramView({ from: 'C4', to: 'C5', keys: [{ note: 'C4', label: '1' }, { note: 'E4', label: '3' }, { note: 'G4', label: '5' }] });
    expect(v).toEqual({ lo: 60, hi: 72, marked: [60, 64, 67], annotations: { 60: '1', 64: '3', 67: '5' }, labels: 'lit', keyName: 'C', steps: [] });
  });

  it('marks every key of listed pitch classes, and black keys', () => {
    expect(diagramView({ from: 'C3', to: 'C6', pitches: ['C'] }).marked).toEqual([48, 60, 72, 84]);
    const black = diagramView({ from: 'C4', to: 'B4', blackKeys: true, labels: 'none', keyName: 'F' });
    expect(black.marked).toEqual([61, 63, 66, 68, 70]);
    expect(black.labels).toBe('none');
    expect(black.keyName).toBe('F');
  });

  it('ignores keys outside the range and merges duplicates', () => {
    const v = diagramView({ from: 'C4', to: 'E4', keys: [{ note: 'C#4', label: 'C♯' }, { note: 'G4' }], pitches: ['C#'] });
    expect(v.marked).toEqual([61]);
    expect(v.annotations).toEqual({ 61: 'C♯' });
  });

  it('always shows whole octaves, C to C, so the black-key groups are there to find your way', () => {
    const v = diagramView({ from: 'A3', to: 'E4', keys: [{ note: 'A3', label: '1' }, { note: 'C4', label: '3' }, { note: 'E4', label: '5' }] });
    expect([v.lo, v.hi]).toEqual([48, 72]); // C3–C5
    expect(v.marked).toEqual([57, 60, 64]);
    // Pitch marks cover the range asked for, not the widened edges.
    expect(diagramView({ from: 'D4', to: 'A4', pitches: ['C'] }).marked).toEqual([]);
  });

  it('names the steps between neighbouring marked keys when asked: whole, half, or a number', () => {
    const scale = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'].map((note, i) => ({ note, label: String(i + 1) }));
    const v = diagramView({ from: 'C4', to: 'C5', keys: scale, steps: true });
    expect(v.steps.map(s => stepWord(s.halfSteps))).toEqual(['whole', 'whole', 'half', 'whole', 'whole', 'whole', 'half']);
    expect(v.steps[2]).toEqual({ from: 64, to: 65, halfSteps: 1 });
    expect(diagramView({ from: 'C4', to: 'C5', keys: scale }).steps).toEqual([]);
    expect(stepWord(2, true)).toBe('W');
    expect(stepWord(1, true)).toBe('H');
    expect(stepWord(3)).toBe('3');
  });
});
