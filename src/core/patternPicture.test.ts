import { describe, it, expect } from 'vitest';
import type { Arrangement } from './types';
import { findSong } from './curriculum';
import { STYLES, arrange } from './patterns';
import { chartFromNumerals } from './theory';
import { patternPicture } from './patternPicture';

/** The jam's arrangement, exactly as the Jam screen builds it. */
function jamArr(songId: string): Arrangement {
  const song = findSong(songId);
  if (!song) throw new Error(`no song ${songId}`);
  return arrange(song.chart, song.defaultStyleId);
}

const starts = (xs: { start: number }[]): number[] => xs.map((x) => x.start);

describe('patternPicture', () => {
  it('draws the falling cascade on the sheet loop', () => {
    const pic = patternPicture(jamArr('jam-pop-axis--G--cascade'));
    expect(pic.beatsPerBar).toBe(4);
    expect(pic.columns).toBe(8);
    expect(pic.rhRows).toEqual(['G', 'D', 'B']);
    const rh = pic.notes.filter((n) => n.hand === 'R');
    expect(rh).toHaveLength(8);
    expect(starts(rh)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(rh.map((n) => n.row)).toEqual([0, 1, 2, 0, 1, 2, 0, 1]); // high, middle, low ×2, high, middle
    expect(starts(rh.filter((n) => n.accent))).toEqual([0, 1.5, 3]);
    expect(pic.lhRows).toEqual(['G']);
    const lh = pic.notes.filter((n) => n.hand === 'L');
    expect(lh).toHaveLength(1);
    expect(lh[0]).toMatchObject({ row: 0, start: 0 });
    expect(lh[0].beats).toBeCloseTo(4, 2);
  });

  it('draws another bar when asked', () => {
    const pic = patternPicture(jamArr('jam-pop-axis--G--cascade'), 1);
    expect(pic.rhRows).toEqual(['A', 'F#', 'D']); // the sheets' D = D4 F#4 A4
    expect(pic.lhRows).toEqual(['D']);
    expect(Math.min(...starts(pic.notes))).toBe(0);
  });

  it('folds an LH octave into one row and one block', () => {
    const pic = patternPicture(jamArr('jam-pop-axis--G--broken-octave'));
    expect(pic.lhRows).toEqual(['G']);
    expect(pic.notes.filter((n) => n.hand === 'L')).toHaveLength(1);
    expect(pic.rhRows).toEqual(['G', 'D', 'B']);
    expect(pic.summary).toBe('Right hand: 8 single notes, on every half beat. Left hand: 1 octave, held for 4 beats.');
  });

  it('uses 6 columns for a waltz', () => {
    const pic = patternPicture(jamArr('jam-pop-axis--G--waltz'));
    expect(pic.beatsPerBar).toBe(3);
    expect(pic.columns).toBe(6);
    expect(pic.notes.every((n) => n.start < 3)).toBe(true);
  });

  it('places swung offbeats where they sound', () => {
    const pic = patternPicture(jamArr('jam-pop-axis--G--shuffle'));
    const offbeats = [...new Set(pic.notes.filter((n) => n.hand === 'R' && n.start % 1 !== 0).map((n) => n.start))];
    expect(offbeats).toHaveLength(4);
    for (const x of offbeats) expect(x % 1).toBeCloseTo(0.66, 2);
    expect(pic.summary.startsWith('Right hand: 8 chords, on every half beat.')).toBe(true);
  });

  it('summarises kick-drum bass in plain words', () => {
    expect(patternPicture(jamArr('jam-pop-axis--G--kick-bass')).summary).toBe(
      'Right hand: 4 chords, on every beat. Left hand: 3 single notes, on 1, the "and" of 3, the "and" of 4.',
    );
  });

  it('summarises held chords and syncopation', () => {
    expect(patternPicture(jamArr('jam-pop-axis--G--whole')).summary).toBe(
      'Right hand: 1 chord, held for 4 beats. Left hand: 1 octave, held for 4 beats.',
    );
    expect(patternPicture(jamArr('jam-pop-axis--G--ballad-sync')).summary).toBe(
      'Right hand: 3 chords, on 1, the "and" of 2, 4. Left hand: 3 single notes, on 1, the "and" of 1, 2.',
    );
    expect(patternPicture(jamArr('jam-pop-axis--G--rocking')).summary).toBe(
      'Right hand: 8 notes and chords, on every half beat. Left hand: 1 single note, held for 4 beats.',
    );
  });

  it('spells notes for the key (flats in flat minor keys)', () => {
    // Minor Fall in D minor: Dm – C – Bb – A; bar 3 is Bb, never A#.
    const pic = patternPicture(jamArr('jam-minor-fall--D--pulse'), 2);
    expect(pic.rhRows).toContain('Bb');
    expect(pic.lhRows).toEqual(['Bb']);
    expect([...pic.rhRows, ...pic.lhRows].some((r) => r.includes('#'))).toBe(false);
  });

  it('marks accents from velocity', () => {
    const pic = patternPicture(jamArr('jam-pop-axis--G--kick-bass'));
    const rhStarts = [...new Set(pic.notes.filter((n) => n.hand === 'R' && n.accent).map((n) => n.start))];
    expect(rhStarts).toEqual([0]); // RH 80 on 1, then 66 / 70 / 66
    expect(pic.notes.filter((n) => n.hand === 'L').every((n) => n.accent)).toBe(true); // 84, 72, 72
  });

  it('stays inside its limits for every style, chart and bar', () => {
    const charts = [
      chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'G', repeats: 2 }),
      chartFromNumerals(['Imaj7', 'vi7', 'ii7', 'V7'], { key: 'Eb', repeats: 2 }),
      chartFromNumerals(['i7', 'iv7', 'VI7', 'V7'], { key: 'B', mode: 'minor', repeats: 2 }),
      chartFromNumerals(['I', 'V/7', 'vi', 'vi/5', 'IV', 'I/3', 'ii', 'V'], { key: 'C', beatsPerBar: 3 }),
    ];
    for (const chart of charts) {
      for (const style of STYLES) {
        const arr = arrange(chart, style.id);
        for (const bar of [0, 1, 3]) {
          const pic = patternPicture(arr, bar);
          const ctx = `${style.id} ${chart.key} bar ${bar}`;
          expect(pic.columns, ctx).toBe(pic.beatsPerBar * 2);
          expect(pic.rhRows.length, ctx).toBeGreaterThan(0);
          expect(pic.rhRows.length, ctx).toBeLessThanOrEqual(4);
          expect(pic.lhRows.length, ctx).toBeGreaterThan(0);
          expect(pic.lhRows.length, ctx).toBeLessThanOrEqual(3);
          expect(new Set(pic.rhRows).size, ctx).toBe(pic.rhRows.length);
          expect(new Set(pic.lhRows).size, ctx).toBe(pic.lhRows.length);
          for (const r of [...pic.rhRows, ...pic.lhRows]) expect(r, ctx).toMatch(/^[A-G][#b]?$/);
          for (const n of pic.notes) {
            expect(n.row, ctx).toBeLessThan((n.hand === 'R' ? pic.rhRows : pic.lhRows).length);
            expect(n.start, ctx).toBeGreaterThanOrEqual(0);
            expect(n.start, ctx).toBeLessThan(pic.beatsPerBar);
            expect(n.beats, ctx).toBeGreaterThan(0);
            expect(n.start + n.beats, ctx).toBeLessThanOrEqual(pic.beatsPerBar + 1e-6);
          }
          expect(pic.summary, ctx).toMatch(/^Right hand: .+\. Left hand: .+\.$/);
          expect(pic.summary, ctx).not.toMatch(/\d-?\d*[A-G]|[A-G]#?\d/); // no octave numbers
        }
      }
    }
  });

  it('is pure: the same input gives the same picture and the arrangement is untouched', () => {
    const arr = jamArr('jam-pop-axis--G--cascade');
    const before = JSON.stringify(arr);
    expect(patternPicture(arr)).toEqual(patternPicture(arr));
    expect(JSON.stringify(arr)).toBe(before);
  });

  it('copes with an empty arrangement', () => {
    const arr = jamArr('jam-pop-axis--G--cascade');
    const pic = patternPicture({ ...arr, notes: [] });
    expect(pic).toMatchObject({ beatsPerBar: 4, columns: 8, rhRows: [], lhRows: [], notes: [] });
    expect(pic.summary).toBe('Right hand: rests. Left hand: rests.');
  });
});
