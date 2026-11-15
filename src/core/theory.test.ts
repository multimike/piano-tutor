import { describe, it, expect } from 'vitest';
import { INTERVAL_NAMES, intervalName, bluesScale, majorPentatonic, minorPentatonic } from './theory';
import {
  KEYS,
  CHORD_INTERVALS,
  CHORD_QUALITIES,
  pc,
  keyToPc,
  pcToKey,
  usesFlats,
  pcName,
  noteName,
  parseNoteName,
  parsePitchClass,
  chordPitchClasses,
  chordSymbol,
  parseChordSymbol,
  chordsEqual,
  chordsEqualIgnoringBass,
  transposeChord,
  romanToChord,
  chordToRoman,
  chartFromNumerals,
  chartFromSymbols,
  transposeChart,
  chordAtBeat,
  chartSymbols,
  identifyChord,
  detectKey,
  detectKeyFromChords,
  scalePitchClasses,
  chordRootName,
  chordToneName,
} from './theory';
import type { Chord, ChordQuality, KeyName, Mode } from './types';

const C = (root: number, quality: ChordQuality, bass?: number): Chord =>
  bass === undefined ? { root, quality } : { root, quality, bass };

describe('pitch classes and keys', () => {
  it('pc wraps any midi into 0–11', () => {
    expect(pc(60)).toBe(0);
    expect(pc(61)).toBe(1);
    expect(pc(71)).toBe(11);
    expect(pc(0)).toBe(0);
    expect(pc(127)).toBe(7);
  });

  it('keyToPc / pcToKey round-trip over KEYS', () => {
    KEYS.forEach((k, i) => {
      expect(keyToPc(k)).toBe(i);
      expect(pcToKey(i)).toBe(k);
    });
    expect(pcToKey(13)).toBe('Db');
    expect(pcToKey(-1)).toBe('B');
  });

  it('usesFlats follows the key signature', () => {
    for (const k of ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'] as KeyName[]) expect(usesFlats(k)).toBe(true);
    for (const k of ['G', 'D', 'A', 'E', 'B'] as KeyName[]) expect(usesFlats(k)).toBe(false);
    for (const k of ['D', 'G', 'C', 'F', 'Bb', 'Eb'] as KeyName[]) expect(usesFlats(k, 'minor')).toBe(true);
    for (const k of ['E', 'B', 'Gb', 'Db'] as KeyName[]) expect(usesFlats(k, 'minor')).toBe(false);
    expect(usesFlats('C')).toBe(true);
    expect(usesFlats('A', 'minor')).toBe(true);
  });

  it('pcName spells by key', () => {
    expect(pcName(6, 'G')).toBe('F#');
    expect(pcName(10, 'F')).toBe('Bb');
    expect(pcName(1, 'E')).toBe('C#');
    expect(pcName(1, 'Ab')).toBe('Db');
    expect(pcName(3, 'B')).toBe('D#');
    // C major / A minor pop spelling
    expect([1, 3, 6, 8, 10].map((p) => pcName(p))).toEqual(['Db', 'Eb', 'F#', 'Ab', 'Bb']);
    // …except A minor's raised leading tone, which is G# (harmonic minor), not Ab
    expect([1, 3, 6, 8, 10].map((p) => pcName(p, 'A', 'minor'))).toEqual(['Db', 'Eb', 'F#', 'G#', 'Bb']);
    // minor keys spell like their relative major
    expect(pcName(6, 'E', 'minor')).toBe('F#');
    expect(pcName(6, 'Gb', 'minor')).toBe('F#');
    expect(pcName(1, 'Db', 'minor')).toBe('C#');
    expect(pcName(10, 'D', 'minor')).toBe('Bb');
    expect(pcName(8, 'C', 'minor')).toBe('Ab');
    // Gb major: Cb spelled as B
    expect(pcName(11, 'Gb')).toBe('B');
    expect(pcName(6, 'Gb')).toBe('Gb');
  });

  it('minor keys spell the raised leading tone as a sharp (regression)', () => {
    expect(pcName(8, 'A', 'minor')).toBe('G#');
    expect(pcName(1, 'D', 'minor')).toBe('C#');
    expect(pcName(6, 'G', 'minor')).toBe('F#');
    expect(pcName(11, 'C', 'minor')).toBe('B');
    expect(pcName(4, 'F', 'minor')).toBe('E');
    expect(pcName(3, 'E', 'minor')).toBe('D#');
    expect(noteName(56, 'A', 'minor')).toBe('G#3');
    // the relative major keeps its own spelling
    expect(pcName(8, 'C')).toBe('Ab');
    expect(pcName(1, 'F')).toBe('Db');
  });

  it('noteName uses C4 = 60 and key spelling', () => {
    expect(noteName(60)).toBe('C4');
    expect(noteName(70, 'Db')).toBe('Bb4');
    expect(noteName(70, 'E')).toBe('A#4');
    expect(noteName(21)).toBe('A0');
    expect(noteName(0)).toBe('C-1');
    expect(noteName(59)).toBe('B3');
    expect(noteName(66, 'G')).toBe('F#4');
    expect(noteName(66, 'Db')).toBe('Gb4');
  });

  it('parseNoteName / parsePitchClass', () => {
    expect(parseNoteName('C4')).toBe(60);
    expect(parseNoteName('Db4')).toBe(61);
    expect(parseNoteName('C#3')).toBe(49);
    expect(parseNoteName('Bb1')).toBe(34);
    expect(parseNoteName('A0')).toBe(21);
    expect(parseNoteName('Cb4')).toBe(59);
    expect(parseNoteName('B#3')).toBe(60);
    expect(parseNoteName('C-1')).toBe(0);
    expect(() => parseNoteName('H4')).toThrow();
    expect(() => parseNoteName('C')).toThrow();
    expect(() => parseNoteName('G#9')).toThrow(); // 128 out of range
    expect(parseNoteName('G9')).toBe(127);
    expect(parsePitchClass('Db')).toBe(1);
    expect(parsePitchClass('C#')).toBe(1);
    expect(parsePitchClass('Bb')).toBe(10);
    expect(parsePitchClass('Cb')).toBe(11);
    expect(parsePitchClass('E#')).toBe(5);
    expect(parsePitchClass('f#')).toBe(6);
    expect(() => parsePitchClass('X')).toThrow();
    expect(() => parsePitchClass('C4')).toThrow();
  });

  it('noteName ↔ parseNoteName round-trip for all MIDI notes and keys', () => {
    for (const k of KEYS) for (let m = 0; m < 128; m++) expect(parseNoteName(noteName(m, k))).toBe(m);
  });

  it('scalePitchClasses', () => {
    expect(scalePitchClasses('C')).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(scalePitchClasses('A', 'minor')).toEqual([9, 11, 0, 2, 4, 5, 7]);
    expect(scalePitchClasses('Db')).toEqual([1, 3, 5, 6, 8, 10, 0]);
  });
});

describe('chords', () => {
  it('CHORD_INTERVALS covers every quality', () => {
    expect(Object.keys(CHORD_INTERVALS).sort()).toEqual([...CHORD_QUALITIES].sort());
    expect(CHORD_INTERVALS.maj).toEqual([0, 4, 7]);
    expect(CHORD_INTERVALS.m7b5).toEqual([0, 3, 6, 10]);
    expect(CHORD_INTERVALS.dim7).toEqual([0, 3, 6, 9]);
    expect(CHORD_INTERVALS['9']).toEqual([0, 4, 7, 10, 14]);
  });

  it('chordPitchClasses', () => {
    expect(chordPitchClasses(C(0, 'maj'))).toEqual([0, 4, 7]);
    expect(chordPitchClasses(C(9, 'min'))).toEqual([9, 0, 4]);
    expect(chordPitchClasses(C(7, '7'))).toEqual([7, 11, 2, 5]);
    expect(chordPitchClasses(C(0, 'add9'))).toEqual([0, 4, 7, 2]);
    expect(chordPitchClasses(C(11, 'm7b5'))).toEqual([11, 2, 5, 9]);
    expect(chordPitchClasses(C(7, 'maj', 11))).toEqual([7, 11, 2]);
    expect(chordPitchClasses(C(0, 'maj', 2))).toEqual([0, 4, 7, 2]); // C/D
  });

  it('chordSymbol for every quality', () => {
    const expected: Record<ChordQuality, string> = {
      maj: 'C', min: 'Cm', dim: 'Cdim', aug: 'Caug', sus2: 'Csus2', sus4: 'Csus4',
      '7': 'C7', maj7: 'Cmaj7', m7: 'Cm7', m7b5: 'Cm7b5', dim7: 'Cdim7',
      add9: 'Cadd9', madd9: 'Cmadd9', '6': 'C6', m6: 'Cm6', '9': 'C9', maj9: 'Cmaj9', m9: 'Cm9', '7sus4': 'C7sus4',
    };
    for (const q of CHORD_QUALITIES) expect(chordSymbol(C(0, q))).toBe(expected[q]);
  });

  it('chordSymbol spelling and slash', () => {
    expect(chordSymbol(C(10, 'min'), 'Db')).toBe('Bbm');
    expect(chordSymbol(C(7, 'maj', 11))).toBe('G/B');
    expect(chordSymbol(C(6, 'maj', 10), 'Db')).toBe('Gb/Bb');
    expect(chordSymbol(C(1, 'dim'), 'D')).toBe('C#dim');
    expect(chordSymbol(C(11, 'm7b5'))).toBe('Bm7b5');
    expect(chordSymbol(C(0, 'maj', 0))).toBe('C'); // bass == root
    expect(chordSymbol(C(6, 'min'), 'E', 'minor')).toBe('F#m');
  });

  it('parseChordSymbol with aliases', () => {
    expect(parseChordSymbol('C')).toEqual(C(0, 'maj'));
    expect(parseChordSymbol('Bbm')).toEqual(C(10, 'min'));
    expect(parseChordSymbol('Gb/Bb')).toEqual(C(6, 'maj', 10));
    expect(parseChordSymbol('G/B')).toEqual(C(7, 'maj', 11));
    expect(parseChordSymbol('Cmaj7')).toEqual(C(0, 'maj7'));
    expect(parseChordSymbol('CM7')).toEqual(C(0, 'maj7'));
    expect(parseChordSymbol('CΔ7')).toEqual(C(0, 'maj7'));
    expect(parseChordSymbol('Cm7')).toEqual(C(0, 'm7'));
    expect(parseChordSymbol('C-7')).toEqual(C(0, 'm7'));
    expect(parseChordSymbol('Cmin')).toEqual(C(0, 'min'));
    expect(parseChordSymbol('C-')).toEqual(C(0, 'min'));
    expect(parseChordSymbol('B°')).toEqual(C(11, 'dim'));
    expect(parseChordSymbol('Bdim')).toEqual(C(11, 'dim'));
    expect(parseChordSymbol('Bø')).toEqual(C(11, 'm7b5'));
    expect(parseChordSymbol('Bbm7b5')).toEqual(C(10, 'm7b5'));
    expect(parseChordSymbol('B°7')).toEqual(C(11, 'dim7'));
    expect(parseChordSymbol('Gsus')).toEqual(C(7, 'sus4'));
    expect(parseChordSymbol('Gsus2')).toEqual(C(7, 'sus2'));
    expect(parseChordSymbol('G7sus4')).toEqual(C(7, '7sus4'));
    expect(parseChordSymbol('C+')).toEqual(C(0, 'aug'));
    expect(parseChordSymbol('Caug')).toEqual(C(0, 'aug'));
    expect(parseChordSymbol('C(add9)')).toEqual(C(0, 'add9'));
    expect(parseChordSymbol('Am(add9)')).toEqual(C(9, 'madd9'));
    expect(parseChordSymbol('CMaj7')).toEqual(C(0, 'maj7'));
    expect(parseChordSymbol('CM6')).toEqual(C(0, '6'));
    expect(parseChordSymbol('Cm6')).toEqual(C(0, 'm6'));
    expect(parseChordSymbol('F#m')).toEqual(C(6, 'min'));
    expect(parseChordSymbol('C/C')).toEqual(C(0, 'maj'));
    expect(() => parseChordSymbol('Cxyz')).toThrow();
    expect(() => parseChordSymbol('H')).toThrow();
    expect(() => parseChordSymbol('C/Q')).toThrow();
    expect(() => parseChordSymbol('Cconstructor')).toThrow();
  });

  it('chordSymbol ↔ parseChordSymbol round-trip', () => {
    for (const q of CHORD_QUALITIES)
      for (let r = 0; r < 12; r++)
        for (const k of ['C', 'E', 'Db'] as KeyName[]) {
          const ch = C(r, q, (r + 4) % 12);
          expect(parseChordSymbol(chordSymbol(ch, k))).toEqual(ch);
        }
  });

  it('chordsEqual / chordsEqualIgnoringBass / transposeChord', () => {
    expect(chordsEqual(C(0, 'maj'), C(0, 'maj', 0))).toBe(true);
    expect(chordsEqual(C(0, 'maj'), C(12, 'maj'))).toBe(true);
    expect(chordsEqual(C(0, 'maj'), C(0, 'maj', 4))).toBe(false);
    expect(chordsEqual(C(0, 'maj'), C(0, 'min'))).toBe(false);
    expect(chordsEqualIgnoringBass(C(0, 'maj'), C(0, 'maj', 4))).toBe(true);
    expect(transposeChord(C(7, 'maj', 11), 3)).toEqual(C(10, 'maj', 2));
    expect(transposeChord(C(10, 'min'), 3)).toEqual(C(1, 'min'));
  });
});

describe('roman numerals', () => {
  const r = (n: string, k: KeyName, m?: Mode) => romanToChord(n, k, m);

  it('diatonic triads in C and Db', () => {
    expect(['I', 'ii', 'iii', 'IV', 'V', 'vi'].map((n) => chordSymbol(r(n, 'C')))).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am']);
    expect(r('vi', 'Db')).toEqual(C(10, 'min'));
    expect(chordSymbol(r('vi', 'Db'), 'Db')).toBe('Bbm');
    expect(['I', 'V', 'vi', 'IV'].map((n) => chordSymbol(r(n, 'Db'), 'Db'))).toEqual(['Db', 'Ab', 'Bbm', 'Gb']);
    expect(r('vii°', 'C')).toEqual(C(11, 'dim'));
    expect(r('viidim', 'C')).toEqual(C(11, 'dim'));
  });

  it('suffixes', () => {
    expect(r('ii7', 'C')).toEqual(C(2, 'm7'));
    expect(r('Imaj7', 'C')).toEqual(C(0, 'maj7'));
    expect(r('IM7', 'C')).toEqual(C(0, 'maj7'));
    expect(r('V7', 'C')).toEqual(C(7, '7'));
    expect(r('Vsus4', 'C')).toEqual(C(7, 'sus4'));
    expect(r('Vsus2', 'C')).toEqual(C(7, 'sus2'));
    expect(r('V7sus4', 'C')).toEqual(C(7, '7sus4'));
    expect(r('Iadd9', 'C')).toEqual(C(0, 'add9'));
    expect(r('viadd9', 'C')).toEqual(C(9, 'madd9'));
    expect(r('I6', 'C')).toEqual(C(0, '6'));
    expect(r('ii6', 'C')).toEqual(C(2, 'm6'));
    expect(r('V9', 'C')).toEqual(C(7, '9'));
    expect(r('ii9', 'C')).toEqual(C(2, 'm9'));
    expect(r('IVmaj9', 'C')).toEqual(C(5, 'maj9'));
    expect(r('viiø7', 'C')).toEqual(C(11, 'm7b5'));
    expect(r('vii°7', 'C')).toEqual(C(11, 'dim7'));
    expect(r('III+', 'C')).toEqual(C(4, 'aug'));
    expect(r('IIm7', 'C')).toEqual(C(2, 'm7'));
  });

  it('accidentals and borrowed chords', () => {
    expect(r('bVII', 'C')).toEqual(C(10, 'maj'));
    expect(r('bVI', 'C')).toEqual(C(8, 'maj'));
    expect(r('bIII', 'C')).toEqual(C(3, 'maj'));
    expect(r('iv', 'C')).toEqual(C(5, 'min'));
    expect(r('#iv°', 'C')).toEqual(C(6, 'dim'));
    expect(r('♭VII', 'G')).toEqual(C(5, 'maj'));
  });

  it('secondary chords', () => {
    expect(r('V/vi', 'C')).toEqual(C(4, 'maj'));
    expect(r('V7/ii', 'C')).toEqual(C(9, '7'));
    expect(r('V/V', 'C')).toEqual(C(2, 'maj'));
    expect(r('V7/IV', 'C')).toEqual(C(0, '7'));
    expect(r('vii°/V', 'C')).toEqual(C(6, 'dim'));
    expect(r('V/V/V', 'C')).toEqual(C(9, 'maj'));
    expect(r('V7/vi', 'Db')).toEqual(C(5, '7'));
  });

  it('slash bass as scale degree', () => {
    expect(r('I/3', 'C')).toEqual(C(0, 'maj', 4));
    expect(chordSymbol(r('I/3', 'C'))).toBe('C/E');
    expect(r('I/5', 'C')).toEqual(C(0, 'maj', 7));
    expect(r('V/7', 'C')).toEqual(C(7, 'maj', 11));
    expect(r('I/1', 'C')).toEqual(C(0, 'maj'));
    expect(r('I/b7', 'C')).toEqual(C(0, 'maj', 10));
    expect(r('V/vi/5', 'C')).toEqual(C(4, 'maj', 7)); // bass is the KEY's 5th degree (G), not the chord's
    expect(r('IV/1', 'C')).toEqual(C(5, 'maj', 0));
  });

  it('minor mode', () => {
    expect(r('i', 'A', 'minor')).toEqual(C(9, 'min'));
    expect(r('iv', 'A', 'minor')).toEqual(C(2, 'min'));
    expect(r('v', 'A', 'minor')).toEqual(C(4, 'min'));
    expect(r('V', 'A', 'minor')).toEqual(C(4, 'maj'));
    expect(r('V7', 'A', 'minor')).toEqual(C(4, '7'));
    expect(r('VI', 'A', 'minor')).toEqual(C(5, 'maj'));
    expect(r('VII', 'A', 'minor')).toEqual(C(7, 'maj'));
    expect(r('III', 'A', 'minor')).toEqual(C(0, 'maj'));
    expect(r('ii°', 'A', 'minor')).toEqual(C(11, 'dim'));
    expect(r('vii°', 'A', 'minor')).toEqual(C(8, 'dim')); // raised leading tone
    expect(r('vii°7', 'A', 'minor')).toEqual(C(8, 'dim7'));
    expect(['i', 'VI', 'III', 'VII'].map((n) => chordSymbol(r(n, 'E', 'minor'), 'E', 'minor'))).toEqual(['Em', 'C', 'G', 'D']);
    expect(r('I/3', 'A', 'minor')).toEqual(C(9, 'maj', 0));
  });

  it('rejects invalid numerals', () => {
    expect(() => r('X', 'C')).toThrow();
    expect(() => r('Iq', 'C')).toThrow();
    expect(() => r('', 'C')).toThrow();
    expect(() => r('V/', 'C')).toThrow();
    expect(() => r('iMaj7x', 'C')).toThrow();
    expect(() => r('Iconstructor', 'C')).toThrow();
  });

  it('chordToRoman: diatonic, secondary, borrowed, slash', () => {
    const t = (ch: Chord, k: KeyName = 'C', m?: Mode) => chordToRoman(ch, k, m);
    expect(t(C(0, 'maj'))).toBe('I');
    expect(t(C(2, 'min'))).toBe('ii');
    expect(t(C(9, 'min'))).toBe('vi');
    expect(t(C(11, 'dim'))).toBe('vii°');
    expect(t(C(7, '7'))).toBe('V7');
    expect(t(C(2, 'm7'))).toBe('ii7');
    expect(t(C(0, 'maj7'))).toBe('Imaj7');
    expect(t(C(11, 'm7b5'))).toBe('viiø7');
    expect(t(C(4, 'maj'))).toBe('V/vi');
    expect(t(C(9, '7'))).toBe('V7/ii');
    expect(t(C(2, 'maj'))).toBe('V/V');
    expect(t(C(0, '7'))).toBe('I7'); // blues tonic, not V7/IV
    expect(t(C(5, '7'))).toBe('IV7');
    expect(t(C(6, 'dim'))).toBe('vii°/V');
    expect(t(C(10, 'maj'))).toBe('bVII');
    expect(t(C(8, 'maj'))).toBe('bVI');
    expect(t(C(3, 'maj'))).toBe('bIII');
    expect(t(C(5, 'min'))).toBe('iv');
    expect(t(C(0, 'maj', 4))).toBe('I/3');
    expect(t(C(7, 'maj', 11))).toBe('V/7');
    expect(t(C(0, 'maj', 10))).toBe('I/b7');
    expect(t(C(10, 'min'), 'Db')).toBe('vi');
    expect(t(C(9, 'min'), 'A', 'minor')).toBe('i');
    expect(t(C(4, 'maj'), 'A', 'minor')).toBe('V');
    expect(t(C(4, 'min'), 'A', 'minor')).toBe('v');
    expect(t(C(7, 'maj'), 'A', 'minor')).toBe('VII');
    expect(t(C(8, 'dim'), 'A', 'minor')).toBe('vii°');
    expect(t(C(2, 'maj'), 'A', 'minor')).toBe('IV');
    expect(t(C(7, 'dim'), 'A', 'minor')).toBe('Gdim'); // no numeral round-trips → symbol
  });

  it('chordToRoman round-trips through romanToChord for all chords in several keys', () => {
    for (const [k, m] of [['C', 'major'], ['Eb', 'major'], ['A', 'minor'], ['Gb', 'minor']] as [KeyName, Mode][])
      for (const q of CHORD_QUALITIES)
        for (let root = 0; root < 12; root++)
          for (const bass of [undefined, (root + 4) % 12, (root + 1) % 12]) {
            const ch = C(root, q, bass);
            const n = chordToRoman(ch, k, m);
            let back: Chord;
            try {
              back = romanToChord(n, k, m);
            } catch {
              back = parseChordSymbol(n); // symbol fallback
            }
            expect(chordsEqual(back, ch), `${n} in ${k} ${m}`).toBe(true);
          }
  });
});

describe('charts', () => {
  it('chartFromNumerals defaults and timing', () => {
    const chart = chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C' });
    expect(chart.mode).toBe('major');
    expect(chart.beatsPerBar).toBe(4);
    expect(chart.bpm).toBe(90);
    expect(chart.totalBeats).toBe(16);
    expect(chart.events.map((e) => e.startBeat)).toEqual([0, 4, 8, 12]);
    expect(chart.events.every((e) => e.beats === 4)).toBe(true);
    expect(chartSymbols(chart)).toEqual(['C', 'G', 'Am', 'F']);
  });

  it('chartFromNumerals options', () => {
    const chart = chartFromNumerals(['i', 'VI', 'III', 'VII'], { key: 'A', mode: 'minor', beatsPerBar: 3, bpm: 120, barsPerChord: 2, repeats: 2 });
    expect(chart.events).toHaveLength(8);
    expect(chart.events[1].startBeat).toBe(6);
    expect(chart.events[4].startBeat).toBe(24);
    expect(chart.totalBeats).toBe(48);
    expect(chart.bpm).toBe(120);
    expect(chartSymbols(chart)).toEqual(['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G']);
    const half = chartFromNumerals(['I', 'IV'], { key: 'C', beats: 2 });
    expect(half.events.map((e) => [e.startBeat, e.beats])).toEqual([[0, 2], [2, 2]]);
    expect(half.totalBeats).toBe(4);
    const empty = chartFromNumerals([], { key: 'C' });
    expect(empty.events).toEqual([]);
    expect(empty.totalBeats).toBe(0);
  });

  it('chartFromSymbols spells in the key', () => {
    const chart = chartFromSymbols(['Db', 'Ab', 'Bbm', 'Gb'], { key: 'Db' });
    expect(chart.events[2].chord).toEqual(C(10, 'min'));
    expect(chartSymbols(chart)).toEqual(['Db', 'Ab', 'Bbm', 'Gb']);
    expect(chart.totalBeats).toBe(16);
    const sharp = chartFromSymbols(['C#m', 'A'], { key: 'E', barsPerChord: 2 });
    expect(chartSymbols(sharp)).toEqual(['C#m', 'A']);
    expect(sharp.totalBeats).toBe(16);
  });

  it('events are independent copies when repeating', () => {
    const chart = chartFromNumerals(['I'], { key: 'C', repeats: 2 });
    chart.events[0].chord.root = 5;
    expect(chart.events[1].chord.root).toBe(0);
  });

  it('transposeChart', () => {
    const chart = chartFromSymbols(['C', 'G/B', 'Am', 'F'], { key: 'C' });
    const t = transposeChart(chart, 'Db');
    expect(t.key).toBe('Db');
    expect(chartSymbols(t)).toEqual(['Db', 'Ab/C', 'Bbm', 'Gb']);
    expect(chartSymbols(chart)).toEqual(['C', 'G/B', 'Am', 'F']); // original untouched
    expect(chartSymbols(transposeChart(chart, 'E'))).toEqual(['E', 'B/D#', 'C#m', 'A']);
    const down = transposeChart(chart, 'A');
    expect(down.events[0].chord.root).toBe(9);
    expect(down.totalBeats).toBe(16);
  });

  it('chordAtBeat', () => {
    const chart = chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C' });
    expect(chordAtBeat(chart, 0)?.index).toBe(0);
    expect(chordAtBeat(chart, 3.99)?.index).toBe(0);
    expect(chordAtBeat(chart, 4)?.index).toBe(1);
    expect(chordAtBeat(chart, 15.5)?.event.chord).toEqual(C(5, 'maj'));
    expect(chordAtBeat(chart, 16)).toBeUndefined();
    expect(chordAtBeat(chart, -1)).toBeUndefined();
    const gappy = { ...chart, events: [{ chord: C(0, 'maj'), startBeat: 0, beats: 2 }, { chord: C(7, 'maj'), startBeat: 4, beats: 4 }], totalBeats: 8 };
    expect(chordAtBeat(gappy, 3)).toBeUndefined();
    expect(chordAtBeat(gappy, 5)?.index).toBe(1);
  });
});

describe('identifyChord', () => {
  it('root-position triads', () => {
    const m = identifyChord([60, 64, 67]);
    expect(m?.chord).toEqual(C(0, 'maj'));
    expect(m?.symbol).toBe('C');
    expect(m?.inversion).toBe(0);
    expect(m?.colourTones).toEqual([]);
    expect(identifyChord([57, 60, 64])?.symbol).toBe('Am');
    expect(identifyChord([59, 62, 65])?.symbol).toBe('Bdim');
    expect(identifyChord([60, 64, 68])?.symbol).toBe('Caug');
    expect(identifyChord([55, 59, 62, 67])?.symbol).toBe('G'); // doubled root
  });

  it('inversions set bass and inversion number', () => {
    const first = identifyChord([64, 67, 72]);
    expect(first?.chord.root).toBe(0);
    expect(first?.chord.quality).toBe('maj');
    expect(first?.chord.bass).toBe(4);
    expect(first?.inversion).toBe(1);
    expect(first?.symbol).toBe('C/E');
    const second = identifyChord([55, 60, 64]);
    expect(second?.inversion).toBe(2);
    expect(second?.symbol).toBe('C/G');
    expect(identifyChord([47, 62, 67])?.symbol).toBe('G/B');
  });

  it('seventh chords and colour tones', () => {
    const am7 = identifyChord([57, 60, 64, 67]);
    expect(am7?.symbol).toBe('Am7');
    expect(am7?.colourTones).toEqual(['7']);
    expect(identifyChord([55, 59, 62, 65])?.symbol).toBe('G7');
    const cmaj7 = identifyChord([60, 64, 67, 71]);
    expect(cmaj7?.symbol).toBe('Cmaj7');
    expect(cmaj7?.colourTones).toEqual(['maj7']);
    expect(identifyChord([59, 62, 65, 69])?.symbol).toBe('Bm7b5');
    expect(identifyChord([48, 64, 70])?.symbol).toBe('C7'); // shell voicing, no fifth
    const c9 = identifyChord([48, 64, 70, 74]);
    expect(c9?.symbol).toBe('C9');
    expect(c9?.colourTones).toEqual(['7', '9']);
    const add9 = identifyChord([60, 62, 64, 67]);
    expect(add9?.symbol).toBe('Cadd9');
    expect(add9?.colourTones).toEqual(['add9']);
    const sus = identifyChord([55, 60, 62]);
    expect(sus?.symbol).toBe('Gsus4');
    expect(sus?.colourTones).toEqual(['sus4']);
    expect(identifyChord([60, 64, 67, 69])?.symbol).toBe('C6');
    expect(identifyChord([55, 60, 62, 65])?.symbol).toBe('G7sus4');
  });

  it('hint breaks ties (C6 vs Am7)', () => {
    const withHint = identifyChord([57, 60, 64, 67], C(0, 'maj'));
    expect(withHint?.chord.root).toBe(0);
    expect(withHint?.chord.quality).toBe('6');
    expect(withHint?.symbol).toBe('C6/A');
    expect(withHint?.colourTones).toEqual(['6']);
  });

  it('two pitch classes need a hint', () => {
    expect(identifyChord([60, 67])).toBeNull();
    expect(identifyChord([60, 72, 67])).toBeNull();
    const c5 = identifyChord([60, 67], C(0, 'maj'));
    expect(c5?.chord).toEqual(C(0, 'maj'));
    expect(c5?.symbol).toBe('C');
    const full = identifyChord([60, 64, 67], C(0, 'maj'));
    expect(c5!.score).toBeLessThan(full!.score);
    expect(identifyChord([60, 66], C(0, 'maj'))).toBeNull(); // F# not in C
    expect(identifyChord([64, 67], C(0, 'maj'))?.symbol).toBe('C/E');
    expect(identifyChord([60], C(0, 'maj'))?.chord.root).toBe(0);
    expect(identifyChord([])).toBeNull();
    expect(identifyChord([], C(0, 'maj'))).toBeNull();
  });

  it('extra notes are penalised; clusters return null', () => {
    const wrong = identifyChord([60, 64, 66, 67]); // C major + stray F#
    expect(wrong?.chord.root).toBe(0);
    expect(wrong!.score).toBeLessThan(identifyChord([60, 64, 67])!.score);
    expect(identifyChord([60, 61, 62])).toBeNull();
  });

  it('spells the symbol in the key and slash with foreign bass', () => {
    expect(identifyChord([58, 61, 65], undefined, 'Db')?.symbol).toBe('Bbm');
    expect(identifyChord([61, 64, 68], undefined, 'E')?.symbol).toBe('C#m');
    expect(identifyChord([50, 60, 64, 67])?.symbol).toBe('Cadd9/D');
    expect(identifyChord([42, 62, 66, 69], undefined, 'D')?.symbol).toBe('D/F#');
    expect(identifyChord([40, 60, 64, 67])?.symbol).toBe('C/E');
    expect(identifyChord([46, 60, 64, 67])?.symbol).toBe('C7/Bb');
  });

  it('works for every root and triad quality in root position', () => {
    for (let r = 0; r < 12; r++)
      for (const q of ['maj', 'min', 'dim'] as ChordQuality[]) {
        const notes = CHORD_INTERVALS[q].map((i) => 48 + r + i);
        expect(identifyChord(notes)?.chord, `${r} ${q}`).toEqual(C(r, q));
      }
  });
});

describe('detectKey', () => {
  const pcsOf = (symbols: string[]) => symbols.flatMap((s) => chordPitchClasses(parseChordSymbol(s)));

  it('major scales', () => {
    expect(detectKey([0, 2, 4, 5, 7, 9, 11, 0, 4, 7])).toEqual({ key: 'C', mode: 'major' });
    expect(detectKey(scalePitchClasses('G').concat([7, 7, 2]))).toEqual({ key: 'G', mode: 'major' });
    expect(detectKey(pcsOf(['Db', 'Ab', 'Bbm', 'Gb', 'Db']))).toEqual({ key: 'Db', mode: 'major' });
  });

  it('pop progression is major, minor progression is minor', () => {
    expect(detectKey(pcsOf(['C', 'G', 'Am', 'F', 'C']))).toEqual({ key: 'C', mode: 'major' });
    expect(detectKey(pcsOf(['Am', 'Dm', 'E', 'Am', 'Am']))).toEqual({ key: 'A', mode: 'minor' });
  });

  it('weights tilt the result', () => {
    // C major and A minor share pitches; weighting A/C/E heavily tips towards A minor.
    const pcs = [9, 0, 4, 2, 5, 7, 11, 8];
    const w = [6, 3, 4, 1, 1, 1, 1, 2];
    expect(detectKey(pcs, w)).toEqual({ key: 'A', mode: 'minor' });
  });

  it('empty or flat input defaults to C major', () => {
    expect(detectKey([])).toEqual({ key: 'C', mode: 'major' });
    expect(detectKey([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toEqual({ key: 'C', mode: 'major' });
  });

  it('detectKeyFromChords', () => {
    expect(detectKeyFromChords(['G', 'D', 'Em', 'C'].map(parseChordSymbol))).toEqual({ key: 'G', mode: 'major' });
    expect(detectKeyFromChords(['Em', 'C', 'D', 'B7', 'Em'].map(parseChordSymbol))).toEqual({ key: 'E', mode: 'minor' });
  });
});

describe('chord spelling by function (regression)', () => {
  const ch = (root: number, quality: ChordQuality, bass?: number): Chord =>
    bass === undefined ? { root, quality } : { root, quality, bass };

  it('passing / leading-tone diminished chords take the letter below their resolution', () => {
    expect(chordSymbol(ch(8, 'dim'), 'C')).toBe('G#dim'); // G → G#dim → Am
    expect(chordSymbol(ch(1, 'dim'), 'C')).toBe('C#dim'); // C → C#dim → Dm
    expect(chordSymbol(ch(3, 'dim'), 'C')).toBe('D#dim'); // Dm7 → D#dim → Em
    expect(chordSymbol(ch(6, 'dim'), 'F')).toBe('F#dim'); // F → F#dim → Gm
    expect(chordSymbol(ch(1, 'dim7'), 'C')).toBe('C#dim7');
    expect(chordSymbol(ch(6, 'm7b5'), 'C')).toBe('F#m7b5');
    expect(chordSymbol(ch(11, 'dim'), 'C')).toBe('Bdim'); // diatonic vii°
  });

  it('borrowed flat-side roots are flats even in sharp keys', () => {
    expect(chordSymbol(romanToChord('bVI', 'G'), 'G')).toBe('Eb');
    expect(chordSymbol(romanToChord('bIII', 'G'), 'G')).toBe('Bb');
    expect(chordSymbol(romanToChord('bVII', 'D'), 'D')).toBe('C');
    expect(chordSymbol(romanToChord('bVI', 'C'), 'C')).toBe('Ab');
    // diatonic roots keep the key's spelling
    expect(chordSymbol(ch(6, 'min'), 'D')).toBe('F#m');
    expect(chordSymbol(ch(1, 'maj'), 'Db')).toBe('Db');
  });

  it('minor keys: V and vii° use the raised leading tone', () => {
    expect(chordSymbol(romanToChord('vii°', 'A', 'minor'), 'A', 'minor')).toBe('G#dim');
    expect(chordSymbol(romanToChord('vii°', 'D', 'minor'), 'D', 'minor')).toBe('C#dim');
    expect(chordSymbol(ch(10, 'maj'), 'D', 'minor')).toBe('Bb');
    expect(chordSymbol(ch(3, 'maj'), 'G', 'minor')).toBe('Eb');
    expect(chordToneName(ch(4, 'maj'), 8, 'A', 'minor')).toBe('G#');
    expect(chordToneName(ch(9, 'maj'), 1, 'D', 'minor')).toBe('C#');
    expect(chordToneName(ch(2, 'maj'), 6, 'G', 'minor')).toBe('F#');
  });

  it('chord tones and slash basses are spelled from the chord root', () => {
    expect(chordToneName(ch(4, '7'), 8, 'C')).toBe('G#'); // E7's third
    expect(chordToneName(ch(5, 'min'), 8, 'C')).toBe('Ab'); // Fm's third
    expect(chordSymbol(ch(4, 'maj', 8), 'C')).toBe('E/G#');
    expect(chordSymbol(ch(2, 'maj', 6), 'C')).toBe('D/F#');
    expect(chordSymbol(ch(7, 'maj', 0), 'C')).toBe('G/C'); // pedal: not a chord tone
    expect(chordSymbol(ch(0, 'maj', 10), 'C')).toBe('C/Bb');
    expect(chordRootName(ch(1, 'dim'), 'C')).toBe('C#');
  });

  it('identifyChord names chords in the minor key (Bb in D minor, not A#)', () => {
    expect(identifyChord([58, 62, 65, 69], { root: 10, quality: 'maj' }, 'D', 'minor')?.symbol).toBe('Bbmaj7');
    expect(identifyChord([58, 62, 65], undefined, 'D', 'minor')?.symbol).toBe('Bb');
    expect(identifyChord([51, 55, 58], undefined, 'G', 'minor')?.symbol).toBe('Eb');
    expect(identifyChord([64, 68, 71], undefined, 'A', 'minor')?.symbol).toBe('E');
  });

  it('chordToRoman: tonic dominant 7ths and Picardy thirds read as I', () => {
    const blues = ['C7', 'F7', 'C7', 'G7'].map(parseChordSymbol);
    expect(blues.map((c) => chordToRoman(c, 'C'))).toEqual(['I7', 'IV7', 'I7', 'V7']);
    expect(chordToRoman(parseChordSymbol('C9'), 'C')).toBe('I9');
    expect(chordToRoman(parseChordSymbol('A'), 'A', 'minor')).toBe('I');
    expect(chordToRoman(parseChordSymbol('A7'), 'A', 'minor')).toBe('I7');
    // other secondary dominants are unchanged
    expect(chordToRoman(parseChordSymbol('E7'), 'C')).toBe('V7/vi');
  });
});

describe('intervals and extra scales (courses)', () => {
  it('INTERVAL_NAMES lists 0..12 in order with the documented names', () => {
    expect(INTERVAL_NAMES.map((i) => i.semitones)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(INTERVAL_NAMES.map((i) => i.short)).toEqual(['P1', 'm2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8']);
    expect(INTERVAL_NAMES[1].name).toBe('minor 2nd (half step)');
    expect(INTERVAL_NAMES[2].name).toBe('major 2nd (whole step)');
    expect(INTERVAL_NAMES[5].name).toBe('4th');
    expect(INTERVAL_NAMES[7].name).toBe('5th');
  });

  it('intervalName folds by octave, ignores direction, and names 12 as an octave', () => {
    expect(intervalName(0)).toBe('unison');
    expect(intervalName(4)).toBe('major 3rd');
    expect(intervalName(-3)).toBe('minor 3rd');
    expect(intervalName(7)).toBe('5th');
    expect(intervalName(12)).toBe('octave');
    expect(intervalName(-12)).toBe('octave');
    expect(intervalName(24)).toBe('octave');
    expect(intervalName(16)).toBe('major 3rd');
    expect(() => intervalName(Number.NaN)).toThrow();
  });

  it('blues and pentatonic scales', () => {
    expect(bluesScale('C')).toEqual([0, 3, 5, 6, 7, 10]);
    expect(bluesScale('F')).toEqual([5, 8, 10, 11, 0, 3]);
    expect(majorPentatonic('C')).toEqual([0, 2, 4, 7, 9]);
    expect(majorPentatonic('G')).toEqual([7, 9, 11, 2, 4]);
    expect(minorPentatonic('A')).toEqual([9, 0, 2, 4, 7]);
    expect(minorPentatonic('C')).toEqual([0, 3, 5, 7, 10]);
  });
});
