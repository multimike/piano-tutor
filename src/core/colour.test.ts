import { describe, it, expect } from 'vitest';
import { COLOUR_TECHNIQUES, applyColour, colourMap, describePlayed, getTechnique, techniqueForKey } from './colour';
import { chartFromNumerals, chartFromSymbols, chordSymbol, parseChordSymbol } from './theory';
import type { ChordChart, ColourCategory } from './types';

const POP = (): ChordChart => chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C' });

/** "Symbol:beats" list, e.g. ['C:4','G:2','E7:2',…]. */
function layout(chart: ChordChart): string[] {
  return chart.events.map((e) => `${chordSymbol(e.chord, chart.key, chart.mode)}:${e.beats}`);
}

function expectContiguous(chart: ChordChart, totalBeats: number): void {
  let beat = 0;
  for (const e of chart.events) {
    expect(e.startBeat).toBeCloseTo(beat, 9);
    expect(e.beats).toBeGreaterThan(0);
    beat += e.beats;
  }
  expect(beat).toBeCloseTo(totalBeats, 9);
  expect(chart.totalBeats).toBe(totalBeats);
}

const ALL_IDS = [
  'inversions', 'open-voicing', 'top-line',
  'add9', 'maj7', 'm7', 'sus4-resolve', 'sus2', 'six',
  'walking-bass', 'pedal', 'inner-line',
  'dominant7', 'secondary-dominant', 'borrowed-iv', 'passing-dim', 'two-five',
  'anticipation', 'fill', 'turnaround',
];

describe('COLOUR_TECHNIQUES', () => {
  it('contains every required technique with the documented level and category', () => {
    const expected: Record<string, [number, ColourCategory]> = {
      inversions: [1, 'voicing'], 'open-voicing': [1, 'voicing'], 'top-line': [2, 'voicing'],
      add9: [1, 'added-notes'], maj7: [2, 'added-notes'], m7: [2, 'added-notes'],
      'sus4-resolve': [2, 'added-notes'], sus2: [1, 'added-notes'], six: [2, 'added-notes'],
      'walking-bass': [3, 'movement'], pedal: [3, 'movement'], 'inner-line': [3, 'movement'],
      dominant7: [3, 'tension'], 'secondary-dominant': [4, 'tension'], 'borrowed-iv': [4, 'tension'],
      'passing-dim': [4, 'tension'], 'two-five': [5, 'tension'],
      anticipation: [3, 'rhythm'], fill: [4, 'rhythm'], turnaround: [5, 'rhythm'],
    };
    expect(COLOUR_TECHNIQUES.map((t) => t.id).sort()).toEqual(Object.keys(expected).sort());
    for (const t of COLOUR_TECHNIQUES) {
      expect([t.level, t.category]).toEqual(expected[t.id]);
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.description.length).toBeGreaterThan(10);
      expect(t.tip.length).toBeGreaterThan(10);
    }
  });

  it('has unique ids and the sus4-resolve tip in plain language', () => {
    expect(new Set(COLOUR_TECHNIQUES.map((t) => t.id)).size).toBe(COLOUR_TECHNIQUES.length);
    expect(getTechnique('sus4-resolve').tip).toBe('Hold the 4th, then let it fall to the 3rd — tension and release in miniature.');
  });

  it('getTechnique finds by id and throws for unknown ids', () => {
    expect(getTechnique('maj7').name).toBe('Major 7th');
    expect(() => getTechnique('nope')).toThrow();
  });
});

describe('applyColour — general rules', () => {
  it('never mutates the input and always preserves total beats', () => {
    for (const id of ALL_IDS) {
      const chart = POP();
      const before = JSON.stringify(chart);
      const out = applyColour(chart, id);
      expect(JSON.stringify(chart)).toBe(before);
      expect(out).not.toBe(chart);
      expect(out.events).not.toBe(chart.events);
      expectContiguous(out, 16);
    }
  });

  it('preserves total beats on longer, 3/4 and two-bars-per-chord charts too', () => {
    const charts = [
      chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'G', repeats: 3 }),
      chartFromNumerals(['I', 'IV', 'V', 'I'], { key: 'F', beatsPerBar: 3 }),
      chartFromNumerals(['I', 'vi', 'ii', 'V'], { key: 'D', barsPerChord: 2 }),
      chartFromNumerals(['i', 'VI', 'III', 'VII'], { key: 'A', mode: 'minor' }),
    ];
    for (const chart of charts) {
      for (const id of ALL_IDS) expectContiguous(applyColour(chart, id), chart.totalBeats);
    }
  });

  it('voicing/rhythm-only techniques return the chart unchanged', () => {
    for (const id of ['inversions', 'open-voicing', 'top-line', 'anticipation', 'fill']) {
      expect(layout(applyColour(POP(), id))).toEqual(['C:4', 'G:4', 'Am:4', 'F:4']);
    }
  });

  it('throws for an unknown technique', () => {
    expect(() => applyColour(POP(), 'kazoo')).toThrow();
  });

  it('handles an empty chart', () => {
    const empty: ChordChart = { key: 'C', mode: 'major', beatsPerBar: 4, bpm: 90, events: [], totalBeats: 0 };
    for (const id of ALL_IDS) expect(applyColour(empty, id).events).toEqual([]);
  });
});

describe('applyColour — added notes', () => {
  it("'maj7' colours I and IV: Cmaj7 G Am Fmaj7", () => {
    const out = applyColour(POP(), 'maj7');
    expect(layout(out)).toEqual(['Cmaj7:4', 'G:4', 'Am:4', 'Fmaj7:4']);
  });

  it("'m7' colours the minor chords: Am7 (and Dm7, Em7)", () => {
    expect(layout(applyColour(POP(), 'm7'))).toEqual(['C:4', 'G:4', 'Am7:4', 'F:4']);
    const out = applyColour(chartFromSymbols(['C', 'Dm', 'Em', 'Am'], { key: 'C' }), 'm7');
    expect(layout(out)).toEqual(['C:4', 'Dm7:4', 'Em7:4', 'Am7:4']);
  });

  it("'add9' on I and IV; 'six' and 'sus2' on I only", () => {
    expect(layout(applyColour(POP(), 'add9'))).toEqual(['Cadd9:4', 'G:4', 'Am:4', 'Fadd9:4']);
    expect(layout(applyColour(POP(), 'six'))).toEqual(['C6:4', 'G:4', 'Am:4', 'F:4']);
    expect(layout(applyColour(POP(), 'sus2'))).toEqual(['Csus2:4', 'G:4', 'Am:4', 'F:4']);
  });

  it("'sus4-resolve' splits V into Vsus4 then V", () => {
    const out = applyColour(POP(), 'sus4-resolve');
    expect(layout(out)).toEqual(['C:4', 'Gsus4:2', 'G:2', 'Am:4', 'F:4']);
    expect(out.events[1]).toMatchObject({ startBeat: 4, beats: 2, chord: { root: 7, quality: 'sus4' } });
    expect(out.events[2]).toMatchObject({ startBeat: 6, beats: 2, chord: { root: 7, quality: 'maj' } });
  });

  it("'sus4-resolve' turns G7 into G7sus4 → G7 and splits a 3/4 bar 2 + 1", () => {
    expect(layout(applyColour(chartFromSymbols(['C', 'G7'], { key: 'C' }), 'sus4-resolve'))).toEqual(['C:4', 'G7sus4:2', 'G7:2']);
    expect(layout(applyColour(chartFromSymbols(['C', 'G'], { key: 'C', beatsPerBar: 3 }), 'sus4-resolve'))).toEqual(['C:3', 'Gsus4:2', 'G:1']);
  });

  it('works in other keys (G major: Gmaj7 D Em Cmaj7)', () => {
    const out = applyColour(chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'G' }), 'maj7');
    expect(out.events.map((e) => [e.chord.root, e.chord.quality])).toEqual([[7, 'maj7'], [2, 'maj'], [4, 'min'], [0, 'maj7']]);
  });

  it('minor keys: maj7 on III/VI, m7 on i/iv/v, add9 → madd9 on i', () => {
    const am = chartFromNumerals(['i', 'iv', 'v', 'VI', 'III'], { key: 'A', mode: 'minor' });
    expect(layout(applyColour(am, 'maj7'))).toEqual(['Am:4', 'Dm:4', 'Em:4', 'Fmaj7:4', 'Cmaj7:4']);
    expect(layout(applyColour(am, 'm7'))).toEqual(['Am7:4', 'Dm7:4', 'Em7:4', 'F:4', 'C:4']);
    expect(applyColour(am, 'add9').events[0].chord).toEqual({ root: 9, quality: 'madd9' });
    expect(applyColour(am, 'six').events[0].chord).toEqual({ root: 9, quality: 'm6' });
  });

  it('keeps a slash bass when changing quality (C/E → Cmaj7/E)', () => {
    const out = applyColour(chartFromSymbols(['C/E', 'F'], { key: 'C' }), 'maj7');
    expect(out.events[0].chord).toEqual({ root: 0, quality: 'maj7', bass: 4 });
  });

  it('targetIndex limits the change to one event', () => {
    expect(layout(applyColour(POP(), 'maj7', { targetIndex: 3 }))).toEqual(['C:4', 'G:4', 'Am:4', 'Fmaj7:4']);
    expect(layout(applyColour(POP(), 'maj7', { targetIndex: 1 }))).toEqual(['C:4', 'G:4', 'Am:4', 'F:4']);
  });
});

describe('applyColour — tension', () => {
  it("'dominant7' turns V into V7: C G7 Am F", () => {
    const out = applyColour(POP(), 'dominant7');
    expect(layout(out)).toEqual(['C:4', 'G7:4', 'Am:4', 'F:4']);
    expect(out.events[1].chord).toEqual({ root: 7, quality: '7' });
  });

  it("'dominant7' in A minor: Em → E7 (harmonic minor)", () => {
    const out = applyColour(chartFromNumerals(['i', 'iv', 'v', 'i'], { key: 'A', mode: 'minor' }), 'dominant7');
    expect(out.events[2].chord).toEqual({ root: 4, quality: '7' });
  });

  it("'dominant7' also catches a chromatic major resolving down a 5th (E → Am)", () => {
    const out = applyColour(chartFromSymbols(['C', 'E', 'Am', 'F'], { key: 'C' }), 'dominant7');
    expect(layout(out)).toEqual(['C:4', 'E7:4', 'Am:4', 'F:4']);
  });

  it("'secondary-dominant' inserts E7 in the last two beats before Am", () => {
    const out = applyColour(POP(), 'secondary-dominant');
    expect(layout(out)).toEqual(['C:4', 'G:2', 'E7:2', 'Am:4', 'F:4']);
    expect(out.events[2]).toEqual({ chord: { root: 4, quality: '7' }, startBeat: 6, beats: 2 });
    expect(out.events[3].startBeat).toBe(8);
  });

  it("'secondary-dominant' with targetIndex: D7 before G (V/V)", () => {
    const out = applyColour(POP(), 'secondary-dominant', { targetIndex: 1 });
    expect(layout(out)).toEqual(['C:2', 'D7:2', 'G:4', 'Am:4', 'F:4']);
  });

  it("'secondary-dominant' turns an existing E into E7 instead of inserting", () => {
    const out = applyColour(chartFromSymbols(['C', 'E', 'Am', 'F'], { key: 'C' }), 'secondary-dominant');
    expect(layout(out)).toEqual(['C:4', 'E7:4', 'Am:4', 'F:4']);
  });

  it('tension techniques apply at most once per 4 bars', () => {
    const twice = chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C', repeats: 2 });
    const out = applyColour(twice, 'secondary-dominant');
    expect(out.events.filter((e) => e.chord.quality === '7')).toHaveLength(2);
    expect(layout(out)).toEqual(['C:4', 'G:2', 'E7:2', 'Am:4', 'F:4', 'C:4', 'G:2', 'E7:2', 'Am:4', 'F:4']);

    const busy = chartFromSymbols(['C', 'G', 'C', 'G'], { key: 'C' });
    expect(layout(applyColour(busy, 'dominant7'))).toEqual(['C:4', 'G7:4', 'C:4', 'G:4']);
    // …but an explicit targetIndex always applies.
    expect(layout(applyColour(busy, 'dominant7', { targetIndex: 3 }))).toEqual(['C:4', 'G:4', 'C:4', 'G7:4']);
  });

  it("'borrowed-iv' splits the IV bar: F then Fm before I", () => {
    const out = applyColour(POP(), 'borrowed-iv');
    expect(layout(out)).toEqual(['C:4', 'G:4', 'Am:4', 'F:2', 'Fm:2']);
    expect(out.events[4]).toEqual({ chord: { root: 5, quality: 'min' }, startBeat: 14, beats: 2 });
  });

  it("'borrowed-iv' prefers the IV that goes to I", () => {
    const out = applyColour(chartFromSymbols(['F', 'G', 'F', 'C'], { key: 'C' }), 'borrowed-iv');
    expect(layout(out)).toEqual(['F:4', 'G:4', 'F:2', 'Fm:2', 'C:4']);
  });

  it("'borrowed-iv' does nothing in a minor key", () => {
    const am = chartFromNumerals(['i', 'iv', 'v', 'i'], { key: 'A', mode: 'minor' });
    expect(layout(applyColour(am, 'borrowed-iv'))).toEqual(layout(am));
  });

  it("'passing-dim' between I and ii: C → C#dim → Dm", () => {
    const out = applyColour(chartFromSymbols(['C', 'Dm', 'G', 'C'], { key: 'C' }), 'passing-dim');
    expect(out.events.map((e) => [e.chord.root, e.chord.quality, e.beats])).toEqual([
      [0, 'maj', 2], [1, 'dim', 2], [2, 'min', 4], [7, 'maj', 4], [0, 'maj', 4],
    ]);
  });

  it("'passing-dim' on I–V–vi–IV goes between G and Am (G#dim)", () => {
    const out = applyColour(POP(), 'passing-dim');
    expect(out.events.map((e) => [e.chord.root, e.chord.quality, e.beats])).toEqual([
      [0, 'maj', 4], [7, 'maj', 2], [8, 'dim', 2], [9, 'min', 4], [5, 'maj', 4],
    ]);
  });

  it("'passing-dim' prefers I → ii over other whole steps in the same 4 bars", () => {
    const out = applyColour(chartFromSymbols(['F', 'G', 'C', 'Dm'], { key: 'C' }), 'passing-dim');
    expect(out.events.map((e) => [e.chord.root, e.chord.quality])).toEqual([
      [5, 'maj'], [7, 'maj'], [0, 'maj'], [1, 'dim'], [2, 'min'],
    ]);
  });

  it("'two-five' before I: last half of F becomes Dm7 G7 (loop back to C)", () => {
    const out = applyColour(POP(), 'two-five');
    expect(layout(out)).toEqual(['C:4', 'G:4', 'Am:4', 'F:2', 'Dm7:1', 'G7:1']);
  });

  it("'two-five' turns a V before I into ii7–V7", () => {
    const out = applyColour(chartFromSymbols(['C', 'Am', 'F', 'G', 'C'], { key: 'C', beats: 4 }), 'two-five');
    expect(layout(out)).toEqual(['C:4', 'Am:4', 'F:4', 'Dm7:2', 'G7:2', 'C:4']);
  });

  it("'two-five' in A minor uses Bm7b5 – E7", () => {
    const out = applyColour(chartFromSymbols(['Am', 'F', 'Dm', 'Am'], { key: 'A', mode: 'minor' }), 'two-five');
    expect(out.events.slice(2, 5).map((e) => [e.chord.root, e.chord.quality, e.beats])).toEqual([
      [2, 'min', 2], [11, 'm7b5', 1], [4, '7', 1],
    ]);
  });

  it("'two-five' needs a chord before I (no loop → unchanged when I is first)", () => {
    const chart = POP();
    const notLooping: ChordChart = { ...chart, totalBeats: 20 };
    expect(layout(applyColour(notLooping, 'two-five'))).toEqual(['C:4', 'G:4', 'Am:4', 'F:4']);
    expect(applyColour(notLooping, 'two-five').totalBeats).toBe(20);
  });
});

describe('applyColour — movement', () => {
  it("'walking-bass' puts G/B between C and Am", () => {
    const out = applyColour(chartFromSymbols(['C', 'Am', 'F', 'G'], { key: 'C' }), 'walking-bass');
    expect(layout(out)).toEqual(['C:2', 'G/B:2', 'Am:2', 'G:2', 'F:4', 'G:4']);
    expect(out.events[1].chord).toEqual({ root: 7, quality: 'maj', bass: 11 });
  });

  it("'walking-bass' on I–V–vi–IV walks Am – G – F", () => {
    expect(layout(applyColour(POP(), 'walking-bass'))).toEqual(['C:4', 'G:4', 'Am:2', 'G:2', 'F:4']);
  });

  it("'walking-bass' uses C/E between F and Dm, and follows slash basses", () => {
    // Charts loop, so Dm → F (back to the start) also walks D–E–F.
    expect(layout(applyColour(chartFromSymbols(['F', 'Dm'], { key: 'C' }), 'walking-bass'))).toEqual(['F:2', 'C/E:2', 'Dm:2', 'C/E:2']);
    // Bass E (C/E) down to C (Am/C): passing D.
    const out = applyColour(chartFromSymbols(['C/E', 'Am/C'], { key: 'C' }), 'walking-bass');
    expect(out.events.map((e) => (e.chord.bass ?? e.chord.root)).slice(0, 3)).toEqual([4, 2, 0]);
  });

  it("'pedal' puts every chord over the tonic: C G/C Am/C F/C", () => {
    const out = applyColour(POP(), 'pedal');
    expect(layout(out)).toEqual(['C:4', 'G/C:4', 'Am/C:4', 'F/C:4']);
    expect(out.events[3].chord).toEqual({ root: 5, quality: 'maj', bass: 0 });
    expect(out.events[0].chord.bass).toBeUndefined();
  });

  it("'pedal' resets an inverted tonic to root position", () => {
    const out = applyColour(chartFromSymbols(['C/E', 'F'], { key: 'C' }), 'pedal');
    expect(layout(out)).toEqual(['C:4', 'F/C:4']);
  });

  it("'inner-line' moves a voice inside I and vi", () => {
    const out = applyColour(POP(), 'inner-line');
    expect(layout(out)).toEqual(['C:2', 'Caug:1', 'C6:1', 'G:4', 'Am:2', 'Am7:1', 'Am6:1', 'F:4']);
  });

  it("'inner-line' goes C – Cmaj7 – C7 when heading to IV", () => {
    const out = applyColour(chartFromSymbols(['C', 'F'], { key: 'C' }), 'inner-line');
    expect(layout(out)).toEqual(['C:2', 'Cmaj7:1', 'C7:1', 'F:4']);
  });
});

describe('applyColour — turnaround', () => {
  it('ending on I: I vi7 ii7 V7 in the last bar', () => {
    const out = applyColour(chartFromSymbols(['C', 'F', 'G', 'C'], { key: 'C' }), 'turnaround');
    expect(layout(out)).toEqual(['C:4', 'F:4', 'G:4', 'C:1', 'Am7:1', 'Dm7:1', 'G7:1']);
  });

  it('ending elsewhere: the second half becomes V7 of the first chord', () => {
    expect(layout(applyColour(POP(), 'turnaround'))).toEqual(['C:4', 'G:4', 'Am:4', 'F:2', 'G7:2']);
  });

  it('ending on V: V → V7', () => {
    expect(layout(applyColour(chartFromSymbols(['C', 'Am', 'F', 'G'], { key: 'C' }), 'turnaround'))).toEqual([
      'C:4', 'Am:4', 'F:4', 'G7:4',
    ]);
  });
});

describe('colourMap', () => {
  it('C major in C: 9, maj7, 6; safe = major pentatonic', () => {
    const m = colourMap(parseChordSymbol('C'), 'C');
    expect(m.chordTones).toEqual([0, 4, 7]);
    expect(m.colourTones).toEqual([
      { pc: 2, label: '9' },
      { pc: 11, label: 'maj7' },
      { pc: 9, label: '6' },
    ]);
    expect(m.safe).toEqual([0, 2, 4, 7, 9]);
    expect(m.tensions).toEqual([{ pc: 5, resolvesTo: 4, label: 'sus4' }]);
  });

  it('F (IV) in C: maj7 is E', () => {
    const m = colourMap(parseChordSymbol('F'), 'C');
    expect(m.colourTones.map((c) => c.label)).toEqual(['9', 'maj7', '6']);
    expect(m.colourTones.find((c) => c.label === 'maj7')?.pc).toBe(4);
    expect(m.safe).toEqual([0, 2, 4, 5, 7, 9]);
  });

  it('G (V) in C: 7 instead of maj7, plus sus4; C is not safe over B', () => {
    const m = colourMap(parseChordSymbol('G'), 'C');
    expect(m.colourTones).toEqual([
      { pc: 9, label: '9' },
      { pc: 5, label: '7' },
      { pc: 4, label: '6' },
      { pc: 0, label: 'sus4' },
    ]);
    expect(m.safe).toEqual([2, 4, 7, 9, 11]);
    expect(m.tensions).toEqual([{ pc: 0, resolvesTo: 11, label: 'sus4' }]);
  });

  it('Am in C: 7 and 9', () => {
    const m = colourMap(parseChordSymbol('Am'), 'C');
    expect(m.chordTones).toEqual([9, 0, 4]);
    expect(m.colourTones).toEqual([{ pc: 7, label: '7' }, { pc: 11, label: '9' }]);
    expect(m.safe).toEqual([0, 2, 4, 7, 9]);
  });

  it('Em in C: the 9th (F#) is out of key, so only the 7th', () => {
    const m = colourMap(parseChordSymbol('Em'), 'C');
    expect(m.colourTones).toEqual([{ pc: 2, label: '7' }]);
    expect(m.safe).not.toContain(0); // C is a half step above B
  });

  it('a chord that already has the 7th only offers the remaining colours', () => {
    const m = colourMap(parseChordSymbol('Cmaj7'), 'C');
    expect(m.chordTones).toEqual([0, 4, 7, 11]);
    expect(m.colourTones.map((c) => c.label)).toEqual(['9', '6']);
  });

  it('E7 in C (secondary dominant): safe drops G (wrong third) and A, C (half step above)', () => {
    const m = colourMap(parseChordSymbol('E7'), 'C');
    expect(m.chordTones).toEqual([4, 8, 11, 2]);
    expect(m.safe).toEqual([2, 4, 8, 11]);
    expect(m.colourTones.map((c) => c.label)).toEqual(['9', '6', 'sus4']);
  });

  it('minor key uses the minor pentatonic', () => {
    const m = colourMap(parseChordSymbol('Am'), 'A', 'minor');
    expect(m.safe).toEqual([0, 2, 4, 7, 9]); // A C D E G
    expect(m.colourTones).toEqual([{ pc: 7, label: '7' }, { pc: 11, label: '9' }]);
  });

  it('sus4 chord: the 4th resolves to the 3rd', () => {
    const m = colourMap(parseChordSymbol('Gsus4'), 'C');
    expect(m.chordTones).toEqual([7, 0, 2]);
    expect(m.tensions).toEqual([{ pc: 0, resolvesTo: 11, label: 'sus4' }]);
    expect(m.colourTones[0]).toEqual({ pc: 5, label: '7' });
  });

  it('slash chord includes its bass in chord tones', () => {
    expect(colourMap(parseChordSymbol('C/D'), 'C').chordTones).toEqual([0, 4, 7, 2]);
  });

  it('safe always includes every chord tone', () => {
    for (const s of ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim', 'E7', 'Bb', 'Fm']) {
      const m = colourMap(parseChordSymbol(s), 'C');
      for (const t of m.chordTones) expect(m.safe).toContain(t);
    }
  });
});

describe('describePlayed', () => {
  const C = parseChordSymbol('C');
  const Am = parseChordSymbol('Am');
  const G = parseChordSymbol('G');

  it('returns null for the plain chord in root position', () => {
    expect(describePlayed(C, [60, 64, 67], 'C')).toBeNull();
    expect(describePlayed(Am, [57, 60, 64], 'C')).toBeNull();
    expect(describePlayed(C, [], 'C')).toBeNull();
  });

  it("returns null when it doesn't fit (wrong chord or wrong third)", () => {
    expect(describePlayed(C, [62, 65, 69], 'C')).toBeNull(); // Dm
    expect(describePlayed(C, [60, 63, 67], 'C')).toBeNull(); // Cm
    expect(describePlayed(C, [60, 61, 64, 67], 'C')).toBeNull(); // with Db
  });

  it('names an added 7th on a minor chord', () => {
    expect(describePlayed(Am, [57, 60, 64, 67], 'C')).toEqual({ message: 'You added the 7th — Am7. Warmer!', techniqueId: 'm7' });
  });

  it('names maj7, 9, 6 and dominant 7', () => {
    expect(describePlayed(C, [60, 64, 67, 71], 'C')).toEqual({ message: 'Major 7th — Cmaj7. Dreamy!', techniqueId: 'maj7' });
    expect(describePlayed(C, [60, 62, 64, 67], 'C')).toEqual({ message: 'You added the 9th — Cadd9. Sparkly!', techniqueId: 'add9' });
    expect(describePlayed(C, [60, 64, 67, 69], 'C')?.techniqueId).toBe('six');
    expect(describePlayed(C, [60, 64, 67, 69], 'C')?.message).toContain('C6');
    const g7 = describePlayed(G, [55, 59, 62, 65], 'C');
    expect(g7?.techniqueId).toBe('dominant7');
    expect(g7?.message).toContain('G7');
  });

  it('names several added tones at once (Am9)', () => {
    const r = describePlayed(Am, [57, 60, 64, 67, 71], 'C');
    expect(r?.message).toBe('You added the 7th and the 9th — Am9. Lush!');
    expect(r?.techniqueId).toBe('m7');
  });

  it('does not call an expected colour "added" (Cmaj7 expected and played)', () => {
    expect(describePlayed(parseChordSymbol('Cmaj7'), [60, 64, 67, 71], 'C')).toBeNull();
    const r = describePlayed(parseChordSymbol('Cmaj7'), [60, 64, 67, 71, 74], 'C');
    expect(r?.message).toBe('You added the 9th — Cmaj9. Sparkly!');
  });

  it('detects sus4 → 3 resolution using the previous notes', () => {
    const r = describePlayed(G, [55, 59, 62], 'C', [55, 60, 62]);
    expect(r).toEqual({ message: 'Sus4 resolving to the 3rd — tension and release!', techniqueId: 'sus4-resolve' });
  });

  it('does not mistake F → C for a sus4 resolution', () => {
    expect(describePlayed(C, [60, 64, 67], 'C', [60, 65, 69])).toBeNull();
  });

  it('names a sus4 or sus2 played in place of the triad', () => {
    expect(describePlayed(G, [55, 60, 62], 'C')?.techniqueId).toBe('sus4-resolve');
    expect(describePlayed(G, [55, 60, 62], 'C')?.message).toContain('Gsus4');
    expect(describePlayed(C, [60, 62, 67], 'C')).toEqual({ message: 'Sus2 — Csus2. Open and airy!', techniqueId: 'sus2' });
  });

  it('names inversions', () => {
    expect(describePlayed(C, [52, 55, 60], 'C')).toEqual({ message: 'First inversion — smooth voice leading.', techniqueId: 'inversions' });
    expect(describePlayed(C, [55, 60, 64], 'C')?.message).toMatch(/^Second inversion/);
    expect(describePlayed(G, [59, 62, 67], 'C')?.message).toBe('First inversion — smooth voice leading.');
  });

  it('does not report an inversion the chart asked for (C/E)', () => {
    expect(describePlayed(parseChordSymbol('C/E'), [52, 55, 60], 'C')).toBeNull();
  });

  it('names open voicing (span > 12)', () => {
    expect(describePlayed(C, [48, 55, 64], 'C')).toEqual({ message: 'Open voicing — spread out wide. Big, rich sound!', techniqueId: 'open-voicing' });
    expect(describePlayed(C, [48, 52, 55, 60], 'C')).toBeNull(); // exactly an octave: not open
    expect(describePlayed(C, [60, 64, 67, 72, 76], 'C')).toBeNull(); // close position with doublings
    expect(describePlayed(Am, [57, 60, 64, 67, 71], 'C')?.message).not.toContain('spread'); // close Am9
  });

  it('combines a colour with an inversion and open voicing', () => {
    const r = describePlayed(Am, [48, 57, 64, 67], 'C'); // C2 A3 E4 G4: Am7/C, spread
    expect(r?.techniqueId).toBe('m7');
    expect(r?.message).toBe('You added the 7th — Am7/C. Warmer! Nice first inversion, too. Nicely spread out, too.');
  });

  it('third inversion: the 7th in the bass', () => {
    const r = describePlayed(Am, [55, 57, 60, 64], 'C'); // G3 A3 C4 E4
    expect(r?.message).toBe('You added the 7th — Am7/G. Warmer! Nice third inversion, too.');
  });
});

describe('music review regressions', () => {
  it("'two-five' on an existing ii–V–I adds nothing new and never shortens the V", () => {
    const jazz = chartFromSymbols(['Dm7', 'G7', 'Cmaj7', 'Cmaj7'], { key: 'C' });
    expect(layout(applyColour(jazz, 'two-five'))).toEqual(['Dm7:4', 'G7:4', 'Cmaj7:4', 'Cmaj7:4']);
    // A plain V after ii only becomes V7.
    const plain = chartFromSymbols(['Dm', 'G', 'C', 'C'], { key: 'C' });
    expect(layout(applyColour(plain, 'two-five'))).toEqual(['Dm:4', 'G7:4', 'C:4', 'C:4']);
  });

  it("'passing-dim' is spelled like its technique text: C → C#dim → Dm, F → F#dim → Gm", () => {
    const c = chartFromSymbols(['C', 'Dm', 'G', 'Am'], { key: 'C' });
    expect(layout(applyColour(c, 'passing-dim'))[1]).toBe('C#dim:2');
    const f = chartFromSymbols(['F', 'Gm', 'C', 'F'], { key: 'F' });
    expect(layout(applyColour(f, 'passing-dim'))[1]).toBe('F#dim:2');
  });

  it('describePlayed names chords in the minor key (Bbmaj7 in D minor, not A#maj7)', () => {
    const bb = parseChordSymbol('Bb');
    const fb = describePlayed(bb, [58, 62, 65, 69], 'D', undefined, 'minor');
    expect(fb?.message).toContain('Bbmaj7');
    expect(fb?.message).not.toContain('A#');
    const eb = describePlayed(parseChordSymbol('Eb'), [51, 55, 58, 61], 'G', undefined, 'minor');
    expect(eb?.message).toContain('Eb7');
  });

  it('technique tips follow the song key (Db: "On D♭ just add E♭"); C keeps the library text', () => {
    for (const t of COLOUR_TECHNIQUES) {
      const c = techniqueForKey(t, 'C');
      expect(c.tip).toBe(t.tip);
      expect(c.description).toBe(t.description);
    }
    const db = (id: string) => techniqueForKey(getTechnique(id), 'Db');
    expect(db('add9').tip).toMatch(/^On D♭ just add E♭\./);
    expect(db('maj7').tip).toMatch(/^On D♭ add C, on G♭ add F\./);
    expect(db('pedal').tip).toMatch(/^Hold the low D♭ /);
    expect(db('pedal').description).toContain('(G♭/D♭, A♭/D♭)');
    expect(db('secondary-dominant').tip).toMatch(/^F7 has an A that leans right into the B♭ of B♭m\./);
    expect(db('two-five').tip).toMatch(/^E♭m7 → A♭7 → D♭: /);
    const am = (id: string) => techniqueForKey(getTechnique(id), 'A', 'minor');
    expect(am('add9').tip).toMatch(/^On Am just add B\./);
    expect(am('dominant7').tip).toMatch(/^On E add D\. That D really wants to fall to C/);
    // No C-major example leaks into another key.
    for (const t of COLOUR_TECHNIQUES) {
      const x = techniqueForKey(t, 'Db');
      expect(x.tip).not.toMatch(/\bOn C\b|\bAm\b|E7|G♯/);
    }
  });
});
