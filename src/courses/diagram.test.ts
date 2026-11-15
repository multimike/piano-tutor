import { describe, it, expect } from 'vitest';
import { diagramView } from './diagram';

describe('diagramView', () => {
  it('resolves the range, marked keys and labels', () => {
    const v = diagramView({ from: 'C4', to: 'C5', keys: [{ note: 'C4', label: '1' }, { note: 'E4', label: '3' }, { note: 'G4', label: '5' }] });
    expect(v).toEqual({ lo: 60, hi: 72, marked: [60, 64, 67], annotations: { 60: '1', 64: '3', 67: '5' }, labels: 'lit', keyName: 'C' });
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
});
