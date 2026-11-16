/**
 * The five pop patterns from the G-major sheets (misc/rythm-patterns) and the sheet voicing:
 * G–D–Em–C in G must come out note for note as written; elsewhere the normal voice-leading applies.
 */
import { describe, it, expect } from 'vitest';
import type { Arrangement, ChordChart, KeyName, NoteEvent } from './types';
import { KEYS, chartFromNumerals, chartFromSymbols, noteName, pc } from './theory';
import {
  SHEET_STYLE_IDS,
  STYLES,
  STYLE_GROUPS,
  STYLE_LADDER,
  arrange,
  drumPatternFor,
  getStyle,
  sheetVoicingApplies,
} from './patterns';
import { ALL_PROGRESSIONS, jamSong } from './curriculum';

const SHEET = ['broken-octave', 'rocking', 'cascade', 'ballad-sync', 'kick-bass'];
const axisG = (repeats = 4): ChordChart => chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'G', repeats });

const nm = (m: number): string => noteName(m, 'G');
const hand = (a: Arrangement, h: 'L' | 'R'): NoteEvent[] => a.notes.filter((n) => n.hand === h);

/** Onsets in bar `bar` for one hand: [beat within the bar, 'B3+D4+G4'], in time order. */
function bar(a: Arrangement, b: number, h: 'L' | 'R'): [number, string][] {
  const bpb = a.chart.beatsPerBar;
  const s = b * bpb;
  const at = new Map<number, number[]>();
  for (const n of hand(a, h)) {
    if (n.startBeat < s - 1e-6 || n.startBeat >= s + bpb - 1e-6) continue;
    const k = Math.round((n.startBeat - s) * 100) / 100;
    at.set(k, [...(at.get(k) ?? []), n.midi]);
  }
  return [...at.entries()].sort((x, y) => x[0] - y[0]).map(([k, ms]) => [k, ms.sort((x, y) => x - y).map(nm).join('+')]);
}
const notesOf = (rows: [number, string][]): string[] => rows.map((r) => r[1]);
const onsetsOf = (rows: [number, string][]): number[] => rows.map((r) => r[0]);
const EIGHTHS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];

function expectOnsets(actual: number[], expected: number[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((x, i) => expect(Math.abs(x - expected[i])).toBeLessThanOrEqual(0.01));
}

/** Notes starting in a bar and how long they last. */
const lengthsIn = (a: Arrangement, b: number, h: 'L' | 'R'): number[] => {
  const bpb = a.chart.beatsPerBar;
  return hand(a, h).filter((n) => n.startBeat >= b * bpb - 1e-6 && n.startBeat < (b + 1) * bpb - 1e-6).map((n) => n.beats);
};

describe('the sheets, note for note (G – D – Em – C in G)', () => {
  const x2 = (xs: string[]): string[] => [...xs, ...xs];

  it('cascade (sheet P1): falls top-middle-bottom in 3 + 3 + 2 over a held LH note', () => {
    const a = arrange(axisG(), 'cascade');
    expect(sheetVoicingApplies(axisG(), 'cascade')).toBe(true);
    const rh = [
      ['G4', 'D4', 'B3', 'G4', 'D4', 'B3', 'G4', 'D4'],
      ['A4', 'F#4', 'D4', 'A4', 'F#4', 'D4', 'A4', 'F#4'],
      ['G4', 'E4', 'B3', 'G4', 'E4', 'B3', 'G4', 'E4'],
      ['G4', 'E4', 'C4', 'G4', 'E4', 'C4', 'G4', 'E4'],
    ];
    const lh = ['G3', 'D3', 'E3', 'C3'];
    for (let b = 0; b < 4; b++) {
      expect(notesOf(bar(a, b, 'R'))).toEqual(rh[b]);
      expectOnsets(onsetsOf(bar(a, b, 'R')), EIGHTHS);
      for (const len of lengthsIn(a, b, 'R')) expect(len).toBeGreaterThanOrEqual(0.45);
      expect(bar(a, b, 'L')).toEqual([[0, lh[b]]]);
      expect(lengthsIn(a, b, 'L')[0]).toBeGreaterThan(3.9);
    }
    // Accents on the high notes of each group: 1, the "and" of 2, 4.
    const vel = hand(a, 'R').filter((n) => n.startBeat < 4).map((n) => n.velocity);
    const loud = vel.map((v, i) => (v >= 72 ? EIGHTHS[i] : -1)).filter((x) => x >= 0);
    expect(loud).toEqual([0, 1.5, 3]);
  });

  it('rocking (sheet P2): [upper two together] then the bottom note, four times a bar', () => {
    const a = arrange(axisG(), 'rocking');
    const pairs = [['D4+G4', 'B3'], ['F#4+A4', 'D4'], ['E4+G4', 'B3'], ['E4+G4', 'C4']];
    const lh = ['G3', 'D3', 'E3', 'C3'];
    for (let b = 0; b < 4; b++) {
      expect(notesOf(bar(a, b, 'R'))).toEqual([...pairs[b], ...pairs[b], ...pairs[b], ...pairs[b]]);
      expectOnsets(onsetsOf(bar(a, b, 'R')), EIGHTHS);
      for (const len of lengthsIn(a, b, 'R')) expect(len).toBeGreaterThanOrEqual(0.45);
      expect(bar(a, b, 'L')).toEqual([[0, lh[b]]]);
    }
  });

  it('broken-octave (sheet P3): bottom-middle-top-middle twice over a whole-bar LH octave', () => {
    const a = arrange(axisG(), 'broken-octave');
    const rh = [['B3', 'D4', 'G4', 'D4'], ['D4', 'F#4', 'A4', 'F#4'], ['B3', 'E4', 'G4', 'E4'], ['C4', 'E4', 'G4', 'E4']];
    const lh = ['G2+G3', 'D2+D3', 'E2+E3', 'C2+C3'];
    for (let b = 0; b < 4; b++) {
      expect(notesOf(bar(a, b, 'R'))).toEqual(x2(rh[b]));
      expectOnsets(onsetsOf(bar(a, b, 'R')), EIGHTHS);
      for (const len of lengthsIn(a, b, 'R')) expect(len).toBeGreaterThanOrEqual(0.45);
      expect(bar(a, b, 'L')).toEqual([[0, lh[b]]]);
      for (const len of lengthsIn(a, b, 'L')) expect(len).toBeGreaterThan(3.9);
    }
  });

  it('ballad-sync (sheet P4): RH on 1, the "and" of 2 (held through 3) and 4; LH root, fifth, held octave', () => {
    const a = arrange(axisG(), 'ballad-sync');
    const triads = ['B3+D4+G4', 'D4+F#4+A4', 'B3+E4+G4', 'C4+E4+G4'];
    const lh = [['G2', 'D3', 'G3'], ['D2', 'A2', 'D3'], ['E2', 'B2', 'E3'], ['C2', 'G2', 'C3']];
    for (let b = 0; b < 4; b++) {
      expect(bar(a, b, 'R')).toEqual([[0, triads[b]], [1.5, triads[b]], [3, triads[b]]]);
      const rhLens = hand(a, 'R').filter((n) => Math.abs(n.startBeat - (b * 4 + 1.5)) < 1e-6).map((n) => n.beats);
      for (const len of rhLens) expect(len).toBeGreaterThanOrEqual(1.4); // tied over beat 3
      expect(bar(a, b, 'L')).toEqual([[0, lh[b][0]], [0.5, lh[b][1]], [1, lh[b][2]]]);
      const held = hand(a, 'L').find((n) => Math.abs(n.startBeat - (b * 4 + 1)) < 1e-6)!;
      expect(held.beats).toBeCloseTo(3, 5);
    }
  });

  it('kick-bass (sheet P5): RH triads on every beat; LH root on 1, the "and" of 3, the "and" of 4 (G2 / D3 E3 C3)', () => {
    const a = arrange(axisG(), 'kick-bass');
    const triads = ['B3+D4+G4', 'D4+F#4+A4', 'B3+E4+G4', 'C4+E4+G4'];
    const lh = ['G2', 'D3', 'E3', 'C3'];
    for (let b = 0; b < 4; b++) {
      expect(bar(a, b, 'R')).toEqual([0, 1, 2, 3].map((x) => [x, triads[b]]));
      expect(bar(a, b, 'L')).toEqual([[0, lh[b]], [2.5, lh[b]], [3.5, lh[b]]]);
    }
  });

  it('pass 1 equals pass 4 for every sheet style', () => {
    for (const id of SHEET) {
      const a = arrange(axisG(), id);
      const pass = (k: number): string[] =>
        a.notes.filter((n) => n.startBeat >= k * 16 - 1e-6 && n.startBeat < (k + 1) * 16 - 1e-6)
          .map((n) => `${n.hand}${n.midi}@${(n.startBeat - k * 16).toFixed(2)}`)
          .sort();
      expect(pass(3)).toEqual(pass(0));
    }
  });

  it('kick-bass drums: the kick plays exactly with the left hand', () => {
    const a = arrange(axisG(1), 'kick-bass');
    const lhOnsets = hand(a, 'L').filter((n) => n.startBeat < 4).map((n) => n.startBeat);
    expect(drumPatternFor('kick-bass', 4).kick).toEqual(lhOnsets);
  });
});

describe('when the sheet voicing applies', () => {
  it('the Sad Axis in G (Em C G D) uses the sheet shapes; kick-bass LH E3, C3, G2, D3', () => {
    const sad = chartFromNumerals(['vi', 'IV', 'I', 'V'], { key: 'G', repeats: 2 });
    expect(sheetVoicingApplies(sad, 'kick-bass')).toBe(true);
    const a = arrange(sad, 'kick-bass');
    expect([0, 1, 2, 3].map((b) => bar(a, b, 'R')[0][1])).toEqual(['B3+E4+G4', 'C4+E4+G4', 'B3+D4+G4', 'D4+F#4+A4']);
    expect([0, 1, 2, 3].map((b) => bar(a, b, 'L')[0][1])).toEqual(['E3', 'C3', 'G2', 'D3']);
  });

  it('C–G–Am–F in C is voice-led as before (cascade bar 1: G4 E4 C4 …, LH C3)', () => {
    const c = chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C' });
    expect(sheetVoicingApplies(c, 'cascade')).toBe(false);
    const a = arrange(c, 'cascade');
    expect(notesOf(bar(a, 0, 'R'))).toEqual(['G4', 'E4', 'C4', 'G4', 'E4', 'C4', 'G4', 'E4']);
    expect(notesOf(bar(a, 0, 'L'))).toEqual(['C3']);
  });

  it('sheetVoicing: false gives the voice-led D (A3 D4 F#4) and a different id', () => {
    const off = arrange(axisG(), 'cascade', { sheetVoicing: false });
    expect(sheetVoicingApplies(axisG(), 'cascade', { sheetVoicing: false })).toBe(false);
    expect(notesOf(bar(off, 1, 'R'))).toEqual(['F#4', 'D4', 'A3', 'F#4', 'D4', 'A3', 'F#4', 'D4']);
    const bo = arrange(axisG(), 'broken-octave', { sheetVoicing: false });
    expect(notesOf(bar(bo, 1, 'R')).slice(0, 4)).toEqual(['A3', 'D4', 'F#4', 'D4']);
    expect(off.id).not.toBe(arrange(axisG(), 'cascade').id);
    expect(arrange(axisG(), 'cascade', { sheetVoicing: true }).id).toBe(arrange(axisG(), 'cascade').id);
  });

  it('sheetVoicing never changes the id or notes of a default non-sheet arrangement', () => {
    const db = chartFromSymbols(['Db', 'Gb', 'Ab', 'Bbm'], { key: 'Db', bpm: 110 });
    expect(arrange(db, 'pulse', { sheetVoicing: true }).id).toBe(arrange(db, 'pulse').id);
    expect(arrange(axisG(), 'pulse').notes).toEqual(arrange(axisG(), 'pulse', { sheetVoicing: false }).notes);
  });

  it('sheetVoicingApplies is false for D/F#, simplify, sheetVoicing:false, a non-sheet style and an empty chart', () => {
    const slash = chartFromSymbols(['G', 'D/F#', 'Em', 'C'], { key: 'G' });
    expect(sheetVoicingApplies(slash, 'cascade')).toBe(false);
    expect(sheetVoicingApplies(axisG(), 'cascade', { simplify: true })).toBe(false);
    expect(sheetVoicingApplies(axisG(), 'cascade', { sheetVoicing: false })).toBe(false);
    expect(sheetVoicingApplies(axisG(), 'pulse')).toBe(false);
    expect(sheetVoicingApplies(axisG(), 'constructor')).toBe(false);
    expect(sheetVoicingApplies({ ...axisG(), events: [], totalBeats: 0 }, 'cascade')).toBe(false);
    // Chord-based, not key-based: one or two of the four chords is enough.
    expect(sheetVoicingApplies(chartFromSymbols(['G'], { key: 'G' }), 'rocking')).toBe(true);
    expect(sheetVoicingApplies(chartFromSymbols(['Em', 'D'], { key: 'E', mode: 'minor' }), 'rocking')).toBe(true);
    expect(sheetVoicingApplies(chartFromSymbols(['G7', 'C'], { key: 'C' }), 'rocking')).toBe(false);
  });

  it('whenever it applies, every RH note is the sheet shape (any order of G, D, Em, C; 1 or 2 bars per chord; lhSimple)', () => {
    const shape: Record<number, number[]> = { 7: [59, 62, 67], 2: [62, 66, 69], 4: [59, 64, 67], 0: [60, 64, 67] };
    const nums = ['I', 'V', 'vi', 'IV'];
    const loops: string[][] = [];
    const grow = (p: string[]): void => {
      if (p.length) loops.push(p);
      if (p.length < 4) for (const n of nums) grow([...p, n]);
    };
    grow([]);
    const bad: string[] = [];
    for (const loop of loops) {
      for (const barsPerChord of [1, 2]) {
        const chart = chartFromNumerals(loop, { key: 'G', repeats: 2, barsPerChord });
        for (const id of SHEET) {
          const label = `${id} ${loop.join(' ')} ×${barsPerChord}`;
          if (!sheetVoicingApplies(chart, id)) bad.push(`${label}: does not apply`);
          for (const lhSimple of [false, true]) {
            const a = arrange(chart, id, { lhSimple });
            for (const n of a.notes) {
              const ev = a.chart.events.find((e) => n.startBeat >= e.startBeat - 1e-6 && n.startBeat < e.startBeat + e.beats - 1e-6)!;
              if (n.hand === 'R' && !shape[ev.chord.root].includes(n.midi)) bad.push(`${label}: RH ${nm(n.midi)}`);
              if (n.hand === 'L' && (n.midi < 36 || n.midi >= 59)) bad.push(`${label}: LH ${nm(n.midi)}`);
            }
          }
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });
});

describe('sheet styles off the sheet', () => {
  it("simplify: no sheet voicing; cascade keeps its 3 + 3 + 2 shape, rocking alternates top and bottom", () => {
    const c = arrange(axisG(), 'cascade', { simplify: true });
    expect(notesOf(bar(c, 0, 'R'))).toEqual(['G4', 'B3', 'B3', 'G4', 'B3', 'B3', 'G4', 'B3']);
    const r = arrange(axisG(), 'rocking', { simplify: true });
    expect(notesOf(bar(r, 0, 'R'))).toEqual(['G4', 'B3', 'G4', 'B3', 'G4', 'B3', 'G4', 'B3']);
    for (const id of SHEET) {
      const a = arrange(axisG(), id, { simplify: true });
      for (const s of a.steps) {
        expect(s.notes.filter((n) => n.hand === 'R').length).toBeLessThanOrEqual(2);
        expect(s.notes.filter((n) => n.hand === 'L').length).toBeLessThanOrEqual(1);
      }
    }
  });

  it("7th chords: rocking's 'upper' plays the top three (D4 F#4 G4 over B3), cascade plays G4 F#4 B3", () => {
    const sev = chartFromNumerals(['Imaj7', 'V7', 'vi7', 'IVmaj7'], { key: 'G' });
    expect(sheetVoicingApplies(sev, 'rocking')).toBe(false);
    const r = arrange(sev, 'rocking');
    expect(notesOf(bar(r, 0, 'R')).slice(0, 2)).toEqual(['D4+F#4+G4', 'B3']);
    const c = arrange(sev, 'cascade');
    expect(notesOf(bar(c, 0, 'R')).slice(0, 3)).toEqual(['G4', 'F#4', 'B3']);
  });

  it("'upper' and 'second' on 2-, 3- and 4-note voicings", () => {
    // 3 notes (B3 D4 G4): upper = D4+G4, second = D4 (the middle).
    const tri = arrange(axisG(1), 'rocking');
    expect(bar(tri, 0, 'R')[0][1]).toBe('D4+G4');
    expect(notesOf(bar(arrange(axisG(1), 'cascade'), 0, 'R'))[1]).toBe('D4');
    // 2 notes (simplified B3 G4): upper = the top note, second = the bottom note.
    expect(bar(arrange(axisG(1), 'rocking', { simplify: true }), 0, 'R')[0][1]).toBe('G4');
    expect(notesOf(bar(arrange(axisG(1), 'cascade', { simplify: true }), 0, 'R'))[1]).toBe('B3');
    // 4 notes (Gmaj7 B3 D4 F#4 G4): upper = v[1..3], second = v[2].
    const sev = chartFromNumerals(['Imaj7'], { key: 'G' });
    expect(bar(arrange(sev, 'rocking'), 0, 'R')[0][1]).toBe('D4+F#4+G4');
    expect(notesOf(bar(arrange(sev, 'cascade'), 0, 'R'))[1]).toBe('F#4');
  });

  it('3/4 charts: fit truncates each pattern to three beats', () => {
    const w = chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'G', beatsPerBar: 3 });
    expect(notesOf(bar(arrange(w, 'cascade'), 0, 'R'))).toEqual(['G4', 'D4', 'B3', 'G4', 'D4', 'B3']);
    expect(notesOf(bar(arrange(w, 'rocking'), 0, 'R'))).toEqual(['D4+G4', 'B3', 'D4+G4', 'B3', 'D4+G4', 'B3']);
    expect(notesOf(bar(arrange(w, 'broken-octave'), 0, 'R'))).toEqual(['B3', 'D4', 'G4', 'D4', 'B3', 'D4']);
    const bs = arrange(w, 'ballad-sync');
    expect(onsetsOf(bar(bs, 0, 'R'))).toEqual([0, 1.5]);
    const bsLens = lengthsIn(bs, 0, 'R');
    expect(Math.min(...bsLens)).toBeGreaterThanOrEqual(1.45 - 1e-9);
    expect(notesOf(bar(bs, 0, 'L'))).toEqual(['G2', 'D3', 'G3']);
    const kb = arrange(w, 'kick-bass');
    expect(onsetsOf(bar(kb, 0, 'R'))).toEqual([0, 1, 2]);
    expect(onsetsOf(bar(kb, 0, 'L'))).toEqual([0, 2.5]);
  });

  it("lhSimple: 'octave' and 'bass' become the single root (ballad-sync G2 D3 G2)", () => {
    expect(notesOf(bar(arrange(axisG(), 'ballad-sync', { lhSimple: true }), 0, 'L'))).toEqual(['G2', 'D3', 'G2']);
    expect(notesOf(bar(arrange(axisG(), 'broken-octave', { lhSimple: true }), 0, 'L'))).toEqual(['G2']);
    expect(notesOf(bar(arrange(axisG(), 'cascade', { lhSimple: true }), 0, 'L'))).toEqual(['G2']);
    // The RH keeps the sheet shapes.
    expect(notesOf(bar(arrange(axisG(), 'cascade', { lhSimple: true }), 1, 'R'))[0]).toBe('A4');
  });

  it('all 12 keys, major and minor, plain and 7th loops, every option: both hands play and never cross', () => {
    const loops: { nums: string[]; mode: 'major' | 'minor' }[] = [
      { nums: ['I', 'V', 'vi', 'IV'], mode: 'major' },
      { nums: ['I', 'IV', 'V', 'I'], mode: 'major' },
      { nums: ['I', 'V/7', 'vi', 'IV'], mode: 'major' },
      { nums: ['Imaj7', 'vi7', 'ii7', 'V7'], mode: 'major' },
      { nums: ['i', 'VII', 'VI', 'VII'], mode: 'minor' },
      { nums: ['iiø7', 'V7', 'i7', 'i7'], mode: 'minor' },
    ];
    const bad: string[] = [];
    for (const key of KEYS as KeyName[]) {
      for (const { nums, mode } of loops) {
        for (const bpb of [4, 3]) {
          const chart = chartFromNumerals(nums, { key, mode, repeats: 2, beatsPerBar: bpb });
          for (const id of SHEET) {
            for (const opts of [{}, { simplify: true }, { lhSimple: true }, { sheetVoicing: false }]) {
              const label = `${id} ${key} ${mode} ${nums.join(' ')} ${bpb}/4 ${JSON.stringify(opts)}`;
              const a = arrange(chart, id, opts);
              const R = hand(a, 'R');
              const L = hand(a, 'L');
              if (!R.length || !L.length) bad.push(`${label}: empty hand`);
              for (const r of R) {
                if (r.midi < 53 || r.midi > 79) bad.push(`${label}: RH out of range ${r.midi}`);
                for (const l of L) {
                  const overlap = l.startBeat < r.startBeat + r.beats && r.startBeat < l.startBeat + l.beats;
                  if (overlap && r.midi <= l.midi) bad.push(`${label}: RH ${r.midi} not above LH ${l.midi}`);
                }
              }
              for (const l of L) if (l.midi < 36) bad.push(`${label}: LH below C2`);
              // One chord per bar: every chord change is struck on the bar line.
              const changes = a.steps.filter((s) => s.isChordChange).map((s) => s.startBeat);
              if (changes.join() !== a.chart.events.map((e) => e.startBeat).join()) bad.push(`${label}: chord changes ${changes.join()}`);
            }
          }
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('in other keys the sheet styles keep their shape (cascade in D: high, middle, low)', () => {
    const d = arrange(chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'D' }), 'cascade');
    const first = hand(d, 'R').filter((n) => n.startBeat < 1.5).map((n) => n.midi);
    expect(first[0]).toBeGreaterThan(first[1]);
    expect(first[1]).toBeGreaterThan(first[2]);
    expect(pc(hand(d, 'L')[0].midi)).toBe(2);
  });
});

describe('style catalogue for the pickers', () => {
  it('STYLE_GROUPS covers every style exactly once; the sheet group is SHEET_STYLE_IDS', () => {
    const all = STYLE_GROUPS.flatMap((g) => g.styleIds);
    expect([...all].sort()).toEqual(STYLES.map((s) => s.id).sort());
    expect(new Set(all).size).toBe(all.length);
    expect(STYLE_GROUPS.map((g) => g.id)).toEqual(['sheet', 'long', 'broken', 'pop', 'feels', 'boogie']);
    expect(STYLE_GROUPS[0].styleIds).toEqual([...SHEET_STYLE_IDS]);
    expect([...SHEET_STYLE_IDS]).toEqual(SHEET);
    for (const g of STYLE_GROUPS) {
      expect(g.title.length).toBeGreaterThan(0);
      expect(g.blurb.length).toBeGreaterThan(0);
    }
  });

  it('no style id contains "--" (jam song ids use it as the separator)', () => {
    for (const s of STYLES) {
      expect(s.id).not.toContain('--');
      expect(s.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it('the sheet styles: 4/4, straight, on the ladder in difficulty order', () => {
    for (const id of SHEET) {
      const s = getStyle(id);
      expect(s.beatsPerBar).toBe(4);
      expect(s.swing).toBe(0.5);
      expect(STYLE_LADDER).toContain(id);
    }
    expect(STYLES.slice(-5).map((s) => s.id)).toEqual(SHEET);
  });
});

describe('LH register outside the sheet keys', () => {
  it("rocking and cascade: the single held LH note stays at or below A3 for every progression in every key", () => {
    const bad: string[] = [];
    for (const p of ALL_PROGRESSIONS) {
      for (const key of KEYS as KeyName[]) {
        for (const styleId of ['rocking', 'cascade']) {
          const a = arrange(jamSong({ progressionId: p.id, key, styleId }).chart, styleId);
          const L = hand(a, 'L');
          if (!L.length) bad.push(`${p.id} ${key} ${styleId}: no LH`);
          for (const l of L) if (l.midi > 57 || l.midi < 36) bad.push(`${p.id} ${key} ${styleId}: LH ${l.midi}`);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('rocking in D minor and cascade in A keep a bass under the RH (was D4 / F#4)', () => {
    const sway = arrange(jamSong({ progressionId: 'minor-sway', key: 'D', styleId: 'rocking' }).chart, 'rocking');
    expect(hand(sway, 'L').slice(0, 4).map((n) => noteName(n.midi, 'F'))).toEqual(['D3', 'C3', 'Bb2', 'C3']);
    const flip = arrange(jamSong({ progressionId: 'four-flip', key: 'A', styleId: 'cascade' }).chart, 'cascade');
    for (const l of hand(flip, 'L')) expect(l.midi).toBeLessThanOrEqual(57);
  });

  it('the sheets themselves are unchanged: held LH G3 D3 E3 C3', () => {
    for (const id of ['rocking', 'cascade']) {
      expect([0, 1, 2, 3].map((b) => notesOf(bar(arrange(axisG(), id), b, 'L'))[0])).toEqual(['G3', 'D3', 'E3', 'C3']);
    }
  });
});

describe('ballad-sync over slash chords', () => {
  it('G/B, Am/G and C/E: the middle 8th is a chord tone, not the octave struck twice', () => {
    const lhBars = (progressionId: string): string[][] => {
      const a = arrange(jamSong({ progressionId, key: 'C', styleId: 'ballad-sync' }).chart, 'ballad-sync');
      const n = a.chart.events.length;
      return Array.from({ length: n }, (_x, b) => notesOf(bar(a, b, 'L')));
    };
    const walk = lhBars('walking-down');
    expect(walk).toContainEqual(['B2', 'D3', 'B3']);
    expect(walk).toContainEqual(['G2', 'E3', 'G3']);
    expect(walk).toContainEqual(['E2', 'G2', 'E3']);
  });

  it('never re-strikes the same LH key back to back, for every progression in every key', () => {
    const bad: string[] = [];
    for (const p of ALL_PROGRESSIONS) {
      for (const key of KEYS as KeyName[]) {
        const a = arrange(jamSong({ progressionId: p.id, key, styleId: 'ballad-sync' }).chart, 'ballad-sync');
        const L = hand(a, 'L');
        for (let i = 1; i < L.length; i++) {
          const prev = L[i - 1];
          const cur = L[i];
          // Within one bar: the 'and' of 1 and beat 2 must differ.
          if (cur.midi === prev.midi && Math.floor(cur.startBeat / 4 + 1e-6) === Math.floor(prev.startBeat / 4 + 1e-6)) {
            bad.push(`${p.id} ${key} @${prev.startBeat}: ${prev.midi} twice`);
          }
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });
});
