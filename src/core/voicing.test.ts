import { describe, it, expect } from 'vitest';
import type { Chord, Midi } from './types';
import { chartFromSymbols, noteName, parseChordSymbol, pc } from './theory';
import {
  bassNotes,
  defaultVoicingSize,
  inversions,
  voiceChart,
  voiceChord,
  voiceMovement,
  voiceSequence,
  voicingTones,
} from './voicing';

const C = (s: string): Chord => parseChordSymbol(s);
const names = (v: Midi[], key: Parameters<typeof noteName>[1] = 'Db'): string[] => v.map((m) => noteName(m, key));
const pcs = (v: Midi[]): number[] => [...new Set(v.map(pc))].sort((a, b) => a - b);
const ascending = (v: Midi[]): boolean => v.every((x, i) => i === 0 || x > v[i - 1]);
const maxVoiceMove = (a: Midi[], b: Midi[]): number => Math.max(...a.map((x, i) => Math.abs(x - b[i])));

describe('voicingTones', () => {
  it('keeps triads intact', () => {
    expect(voicingTones(C('C'))).toEqual([0, 4, 7]);
    expect(voicingTones(C('Bbm'))).toEqual([10, 1, 5]);
  });
  it('7th chords with size 3 drop the 5th', () => {
    expect(voicingTones(C('C7'), 3).sort((a, b) => a - b)).toEqual([0, 4, 10]);
    expect(voicingTones(C('Cmaj7'), 3).sort((a, b) => a - b)).toEqual([0, 4, 11]);
    expect(voicingTones(C('Am7'), 3).sort((a, b) => a - b)).toEqual([0, 7, 9]); // A C G
  });
  it('add9 with size 3 keeps the 9th, sus keeps the sus tone', () => {
    expect(voicingTones(C('Cadd9'), 3).sort((a, b) => a - b)).toEqual([0, 2, 4]);
    expect(voicingTones(C('Gsus4'), 3).sort((a, b) => a - b)).toEqual([0, 2, 7]); // G C D
    expect(voicingTones(C('Dsus2'), 3).sort((a, b) => a - b)).toEqual([2, 4, 9]); // D E A
  });
  it('9th chords default to 4 tones without the 5th', () => {
    expect(defaultVoicingSize(C('C9'))).toBe(4);
    expect(voicingTones(C('C9')).sort((a, b) => a - b)).toEqual([0, 2, 4, 10]);
  });
  it('size 2 = root + third, size 1 = root', () => {
    expect(voicingTones(C('E'), 2).sort((a, b) => a - b)).toEqual([4, 8]);
    expect(voicingTones(C('E'), 1)).toEqual([4]);
  });
});

describe('voiceChord', () => {
  it('defaults: C major near D4 → C4-E4-G4', () => {
    const v = voiceChord(C('C'));
    expect(v).toHaveLength(3);
    expect(pcs(v)).toEqual([0, 4, 7]);
    expect(ascending(v)).toBe(true);
    // mean closest to 62: C4 E4 G4 (63.67) beats G3 C4 E4 (59.67)
    expect(v).toEqual([60, 64, 67]);
  });

  it('Db default centre → Ab3 Db4 F4', () => {
    expect(names(voiceChord(C('Db')))).toEqual(['Ab3', 'Db4', 'F4']);
  });

  it('4-tone chords default to 4 notes, all chord tones', () => {
    const v = voiceChord(C('Cmaj7'));
    expect(v).toHaveLength(4);
    expect(pcs(v)).toEqual([0, 4, 7, 11]);
  });

  it('respects size and always contains root and third', () => {
    for (const sym of ['C', 'Am', 'G7', 'Fmaj7', 'Dm7', 'Bdim', 'Eaug', 'Cadd9', 'A9']) {
      const chord = C(sym);
      for (const size of [2, 3, 4]) {
        const v = voiceChord(chord, { size });
        expect(v).toHaveLength(size);
        expect(ascending(v)).toBe(true);
        const set = new Set(v.map(pc));
        expect(set.has(chord.root)).toBe(true);
        const third = ['min', 'm7', 'madd9', 'm6', 'm9'].includes(chord.quality) ? 3 : 4;
        if (!['dim', 'm7b5', 'dim7'].includes(chord.quality)) expect(set.has((chord.root + third) % 12)).toBe(true);
      }
    }
  });

  it('size 4 on a triad doubles the bottom note an octave up', () => {
    const v = voiceChord(C('C'), { size: 4, centre: 66 });
    expect(v).toHaveLength(4);
    expect(v[3] - v[0]).toBe(12);
    expect(pcs(v)).toEqual([0, 4, 7]);
  });

  it('size 1 → a single root', () => {
    expect(voiceChord(C('F'), { size: 1, centre: 65 })).toEqual([65]);
  });

  it('minimises movement from the previous voicing (common tones held)', () => {
    // C (G3 C4 E4) → F: C4 F4 A4 keeps C; F3 A3 C4 also keeps C. Best total movement: A3 C4 F4 (2+0+1=3)
    const v = voiceChord(C('F'), { previous: [55, 60, 64] });
    expect(v).toEqual([57, 60, 65]);
    expect(voiceMovement([55, 60, 64], v)).toBe(3);
  });

  it('stays within the range', () => {
    for (const sym of ['C', 'F#', 'Bb7', 'Ebmaj7', 'G#m']) {
      const v = voiceChord(C(sym), { range: [60, 72], centre: 66 });
      expect(Math.min(...v)).toBeGreaterThanOrEqual(60);
      expect(Math.max(...v)).toBeLessThanOrEqual(72);
    }
  });

  it('returns the nearest thing when the range is too narrow', () => {
    const v = voiceChord(C('C'), { range: [60, 62] });
    expect(v).toHaveLength(3);
    expect(pcs(v)).toEqual([0, 4, 7]);
  });

  it('topTarget pulls the top note', () => {
    expect(voiceChord(C('C'), { topTarget: 72 })[2]).toBe(72);
    expect(voiceChord(C('C'), { topTarget: 67 })[2]).toBe(67);
    expect(voiceChord(C('C'), { topTarget: 64 })[2]).toBe(64);
  });

  it('avoids a narrow cluster at the bottom below C3', () => {
    // Cadd9 in a low range: C-D at the bottom below C3 is avoided.
    const v = voiceChord(C('Cadd9'), { range: [36, 60], centre: 42 });
    expect(v[0] >= 48 || v[1] - v[0] >= 3).toBe(true);
    expect(v).toEqual([40, 43, 48, 50]); // E2 G2 C3 D3 rather than D2 E2 G2 C3
  });
});

describe('voiceChart / voiceSequence', () => {
  const dbLoop = chartFromSymbols(['Db', 'Gb', 'Ab', 'Bbm'], { key: 'Db', bpm: 110 });

  it('Db I–IV–V–vi is smooth: Ab3-Db4-F4 → Bb3-Db4-Gb4 → Ab3-C4-Eb4 → Bb3-Db4-F4', () => {
    const { rh } = voiceChart(dbLoop);
    expect(rh.map((v) => names(v))).toEqual([
      ['Ab3', 'Db4', 'F4'],
      ['Bb3', 'Db4', 'Gb4'],
      ['Ab3', 'C4', 'Eb4'],
      ['Bb3', 'Db4', 'F4'],
    ]);
  });

  it('max per-voice movement ≤ 3 semitones for the Db loop (including the wrap back)', () => {
    const { rh } = voiceChart(dbLoop);
    for (let i = 0; i < rh.length; i++) {
      const next = rh[(i + 1) % rh.length];
      expect(maxVoiceMove(rh[i], next)).toBeLessThanOrEqual(3);
    }
  });

  it('keeps the I–V–vi–IV loop in C smooth too, each voicing correct', () => {
    const chart = chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C' });
    const { rh, lh } = voiceChart(chart);
    expect(rh.map(pcs)).toEqual([[0, 4, 7], [2, 7, 11], [0, 4, 9], [0, 5, 9]]);
    for (let i = 0; i + 1 < rh.length; i++) expect(maxVoiceMove(rh[i], rh[i + 1])).toBeLessThanOrEqual(3);
    expect(lh).toEqual([[36], [43], [45], [41]]); // C2 G2 A2 F2
  });

  it('uses rh.previous as the starting point', () => {
    const [first] = voiceSequence([C('C')], { previous: [64, 67, 72] });
    expect(first).toEqual([64, 67, 72]);
  });

  it('floors keep a chord above a given note', () => {
    const r = voiceSequence([C('Ab'), C('Bbm')], { floors: [57, 59] });
    expect(r[0][0]).toBeGreaterThanOrEqual(57);
    expect(r[1][0]).toBeGreaterThanOrEqual(59);
    expect(pcs(r[0])).toEqual([0, 3, 8]);
  });

  it('handles empty charts', () => {
    const { rh, lh } = voiceChart({ ...dbLoop, events: [], totalBeats: 0 });
    expect(rh).toEqual([]);
    expect(lh).toEqual([]);
  });

  it('passes LH options', () => {
    const { lh } = voiceChart(dbLoop, { lh: { octave: true } });
    expect(lh).toEqual([[37, 49], [42, 54], [44, 56], [46, 58]]); // Bb2: the lowest Bb ≥ C2
  });
});

describe('bassNotes', () => {
  it('places the root in [lowest, lowest+11]', () => {
    expect(bassNotes(C('Db'))).toEqual([37]); // Db2
    expect(bassNotes(C('A'))).toEqual([45]); // A2 (the default floor is C2 = 36)
    expect(bassNotes(C('C'))).toEqual([36]); // C2, lowest key of a 61-key keyboard
    expect(bassNotes(C('G#'))).toEqual([44]); // G#2
    expect(bassNotes(C('C'), { lowest: 40 })).toEqual([48]);
  });
  it('uses the slash bass', () => {
    expect(bassNotes(C('G/B'))).toEqual([47]);
    expect(bassNotes(C('G/B'), { lowest: 33 })).toEqual([35]);
    expect(bassNotes(C('C/E'), { lowest: 36 })).toEqual([40]);
  });
  it('adds the octave', () => {
    expect(bassNotes(C('F'), { octave: true })).toEqual([41, 53]);
  });
  it('prefers the closer octave to the previous note (within a fifth above the window)', () => {
    // B2 (47) → C: C2 (36) is 11 away, C3 (48) is 1 away and ≤ 33+18.
    expect(bassNotes(C('C'), { previous: 47 })).toEqual([48]);
    // No previous → window note.
    expect(bassNotes(C('C'))).toEqual([36]);
    // Octave above beyond lowest+18 → stays in the window.
    expect(bassNotes(C('G'), { previous: 55 })).toEqual([43]);
  });
});

describe('inversions', () => {
  it('C major around C4: root position, 1st, 2nd', () => {
    expect(inversions(C('C'))).toEqual([
      [60, 64, 67],
      [52, 55, 60],
      [55, 60, 64],
    ]);
  });
  it('7th chords have four inversions with the right bottom notes', () => {
    const inv = inversions(C('G7'), 62);
    expect(inv).toHaveLength(4);
    expect(inv.map((v) => pc(v[0]))).toEqual([7, 11, 2, 5]);
    for (const v of inv) {
      expect(pcs(v)).toEqual([2, 5, 7, 11]);
      expect(v[3] - v[0]).toBeLessThan(12);
    }
  });
});

describe('voiceSequence cyclic (regression: loops keep the same shapes)', () => {
  it('voices a loop so the wrap-around is as smooth as any other change', () => {
    const loop = ['C', 'F', 'G', 'Am'].map(C);
    const once = voiceSequence(loop, { cyclic: true });
    // Voicing the loop twice in a row with the end of pass 1 as `previous` gives the same shapes.
    const again = voiceSequence(loop, { previous: once[once.length - 1] });
    expect(again).toEqual(once);
    expect(maxVoiceMove(once[3], once[0])).toBeLessThanOrEqual(5);
  });
  it('is the same as the chain DP for one chord', () => {
    expect(voiceSequence([C('C')], { cyclic: true })).toEqual(voiceSequence([C('C')]));
  });
});
