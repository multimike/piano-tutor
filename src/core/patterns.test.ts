import { describe, it, expect } from 'vitest';
import type { ChordChart, KeyName, NoteEvent, Step } from './types';
import { chartFromSymbols, chordAtBeat, noteName, parseChordSymbol, pc, transposeChart } from './theory';
import {
  STYLES,
  STYLE_LADDER,
  accompanimentNotes,
  arrange,
  buildSteps,
  drumPatternFor,
  getStyle,
  hasStyle,
  playerNotes,
  retimeChart,
} from './patterns';

const REQUIRED = [
  'whole', 'half', 'pulse', 'broken', 'pop8', 'ballad-push', 'arpeggio',
  'waltz', 'reggae', 'alberti', 'swing', 'bossa', 'gospel',
  'shuffle', 'boogie-shuffle', 'boogie-walk', 'boogie-riff',
  'broken-octave', 'rocking', 'cascade', 'ballad-sync', 'kick-bass',
];
const SWUNG = new Set(['swing', 'shuffle', 'boogie-shuffle', 'boogie-walk', 'boogie-riff']);

const dbLoop = (): ChordChart => chartFromSymbols(['Db', 'Gb', 'Ab', 'Bbm'], { key: 'Db', bpm: 110 });
const names = (ns: NoteEvent[]): string[] => ns.map((n) => noteName(n.midi, 'Db'));
const byHand = (ns: NoteEvent[], h: 'L' | 'R'): NoteEvent[] => ns.filter((n) => n.hand === h);
const frac = (x: number): number => Math.round((x - Math.floor(x)) * 1000) / 1000;

/** Same-hand identical notes never overlap (re-strikes end before the next start). */
function assertNoSameNoteOverlap(notes: NoteEvent[]): void {
  const groups = new Map<string, NoteEvent[]>();
  for (const n of notes) {
    const k = `${n.hand}${n.midi}`;
    groups.set(k, [...(groups.get(k) ?? []), n]);
  }
  for (const g of groups.values()) {
    g.sort((a, b) => a.startBeat - b.startBeat);
    for (let i = 0; i + 1 < g.length; i++) {
      expect(g[i].startBeat + g[i].beats).toBeLessThan(g[i + 1].startBeat);
    }
  }
}

describe('style library', () => {
  it('defines all 22 required styles with sane metadata', () => {
    expect(REQUIRED).toHaveLength(22);
    expect(STYLES.map((s) => s.id).sort()).toEqual([...REQUIRED].sort());
    for (const s of STYLES) {
      expect(s.difficulty).toBeGreaterThanOrEqual(1);
      expect(s.difficulty).toBeLessThanOrEqual(5);
      expect(s.bpmRange[0]).toBeLessThan(s.bpmRange[1]);
      expect(s.newSkill.length).toBeGreaterThan(5);
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.description.length).toBeGreaterThan(10);
      expect(typeof s.singerFriendly).toBe('boolean');
      expect(s.swing).toBeGreaterThanOrEqual(0.5);
      expect(s.swing).toBeLessThan(0.75);
      for (const hits of [s.drums.kick, s.drums.snare, s.drums.hat, s.drums.rim ?? []]) {
        for (const h of hits) {
          expect(h).toBeGreaterThanOrEqual(0);
          expect(h).toBeLessThan(s.beatsPerBar);
        }
      }
      expect(s.drums.kick.length + s.drums.hat.length).toBeGreaterThan(0);
    }
  });

  it('documented difficulties', () => {
    const d = Object.fromEntries(STYLES.map((s) => [s.id, s.difficulty]));
    expect(d).toEqual({
      whole: 1, half: 1, pulse: 2, broken: 2, pop8: 3, 'ballad-push': 3, arpeggio: 3,
      waltz: 2, reggae: 3, alberti: 3, swing: 4, bossa: 4, gospel: 5,
      shuffle: 3, 'boogie-shuffle': 3, 'boogie-walk': 4, 'boogie-riff': 5,
      'broken-octave': 2, rocking: 2, cascade: 3, 'ballad-sync': 3, 'kick-bass': 3,
    });
  });

  it('waltz is 3/4, swing and the shuffles are swung, the rest straight', () => {
    expect(getStyle('waltz').beatsPerBar).toBe(3);
    for (const s of STYLES) if (s.id !== 'waltz') expect(s.beatsPerBar).toBe(4);
    for (const s of STYLES) {
      if (SWUNG.has(s.id)) {
        expect(s.swing).toBeCloseTo(0.66, 2);
        expect(s.swing).toBeLessThan(0.75);
      } else expect(s.swing).toBe(0.5);
    }
  });

  it('STYLE_LADDER lists every style once, easiest first', () => {
    expect([...STYLE_LADDER].sort()).toEqual([...REQUIRED].sort());
    expect(STYLE_LADDER[0]).toBe('whole');
    expect(STYLE_LADDER[STYLE_LADDER.length - 1]).toBe('gospel');
    const diffs = STYLE_LADDER.map((id) => getStyle(id).difficulty);
    for (let i = 1; i < diffs.length; i++) expect(diffs[i]).toBeGreaterThanOrEqual(diffs[i - 1]);
    expect(STYLE_LADDER).toEqual([
      'whole', 'half', 'pulse', 'broken', 'broken-octave', 'rocking', 'waltz', 'ballad-push', 'ballad-sync', 'pop8',
      'cascade', 'kick-bass', 'shuffle', 'arpeggio', 'reggae', 'alberti', 'boogie-shuffle', 'swing', 'bossa',
      'boogie-walk', 'boogie-riff', 'gospel',
    ]);
    expect(diffs).toEqual([1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 5, 5]);
  });

  it('getStyle / hasStyle', () => {
    expect(getStyle('pulse').name).toBe('Ballad pulse');
    expect(hasStyle('pulse')).toBe(true);
    expect(hasStyle('polka')).toBe(false);
    expect(() => getStyle('polka')).toThrow();
  });

  it('drumPatternFor cuts hits to the bar', () => {
    const d = drumPatternFor('pulse', 3);
    expect(Math.max(...d.hat)).toBeLessThan(3);
    expect(d.snare).toEqual([1]);
  });
});

describe('arrange: the Db Gb Ab Bbm loop', () => {
  it('works with every style', () => {
    for (const id of REQUIRED) {
      const a = arrange(dbLoop(), id);
      expect(a.styleId).toBe(id);
      expect(a.notes.length).toBeGreaterThan(0);
      expect(a.steps.length).toBeGreaterThan(0);
      expect(a.level).toBe(getStyle(id).difficulty);
      expect(byHand(a.notes, 'L').length).toBeGreaterThan(0);
      expect(byHand(a.notes, 'R').length).toBeGreaterThan(0);
      assertNoSameNoteOverlap(a.notes);
      for (const n of a.notes) {
        expect(n.beats).toBeGreaterThan(0);
        expect(n.startBeat).toBeGreaterThanOrEqual(0);
        expect(n.startBeat + n.beats).toBeLessThanOrEqual(a.totalBeats + 1e-9);
        expect(n.velocity).toBeGreaterThanOrEqual(1);
        expect(n.velocity).toBeLessThanOrEqual(127);
        if (n.hand === 'R') {
          expect(n.midi).toBeGreaterThanOrEqual(53);
          expect(n.midi).toBeLessThanOrEqual(79);
        } else expect(n.midi).toBeGreaterThanOrEqual(33);
      }
      // Steps ordered, chord change exactly on bar starts (one chord per bar) — except the ballad
      // push, which changes chord an eighth early (on the "and" of 4, the seam pushing into chord 0).
      const bpb = a.chart.beatsPerBar;
      const push = id === 'ballad-push' ? 0.5 : 0;
      a.steps.forEach((s, i) => {
        expect(s.index).toBe(i);
        if (i > 0) expect(s.startBeat).toBeGreaterThan(a.steps[i - 1].startBeat);
        const at = s.startBeat + push;
        const onBar = Math.abs(at / bpb - Math.round(at / bpb)) < 1e-9;
        expect(s.isChordChange).toBe(onBar || s.startBeat === 0);
        const bar = Math.floor(at / bpb + 1e-9);
        expect(s.chordIndex).toBe(s.startBeat === 0 ? 0 : bar % 4);
      });
      expect(a.steps.filter((s) => s.isChordChange)).toHaveLength(push ? 5 : 4);
    }
  });

  it('the hands never share a key at the same time', () => {
    for (const id of REQUIRED) {
      const a = arrange(dbLoop(), id);
      const lhMax = Math.max(...byHand(a.notes, 'L').map((n) => n.midi));
      const rhNotes = byHand(a.notes, 'R');
      for (const r of rhNotes) {
        const clash = a.notes.some(
          (l) => l.hand === 'L' && l.midi === r.midi && l.startBeat < r.startBeat + r.beats && r.startBeat < l.startBeat + l.beats,
        );
        expect(clash).toBe(false);
      }
      expect(lhMax).toBeLessThan(60);
    }
  });

  it("'whole': 4 steps of 5 notes (LH octave + 3-note RH)", () => {
    const a = arrange(dbLoop(), 'whole');
    expect(a.steps).toHaveLength(4);
    expect(a.steps.map((s) => s.startBeat)).toEqual([0, 4, 8, 12]);
    for (const s of a.steps) {
      expect(s.notes).toHaveLength(5);
      const lh = byHand(s.notes, 'L');
      const rh = byHand(s.notes, 'R');
      expect(lh).toHaveLength(2);
      expect(lh[1].midi - lh[0].midi).toBe(12);
      expect(rh).toHaveLength(3);
      expect(s.isChordChange).toBe(true);
    }
    expect(a.steps.map((s) => names(byHand(s.notes, 'L')))).toEqual([
      ['Db2', 'Db3'], ['Gb2', 'Gb3'], ['Ab2', 'Ab3'], ['Bb2', 'Bb3'],
    ]);
    // RH: Db / Gb / Ab / Bbm triads, voice-led as a loop (Bbm leads smoothly back to Db), above the LH octave.
    expect(a.steps.map((s) => names(byHand(s.notes, 'R')))).toEqual([
      ['Db4', 'F4', 'Ab4'], ['Db4', 'Gb4', 'Bb4'], ['C4', 'Eb4', 'Ab4'], ['Db4', 'F4', 'Bb4'],
    ]);
    // Whole notes ring for the bar (a held common tone is re-struck, so it ends just before).
    for (const n of a.notes) expect(n.beats).toBeGreaterThan(3.9);
  });

  it("'pulse': 16 steps, one per beat; LH only on beat 1", () => {
    const a = arrange(dbLoop(), 'pulse');
    expect(a.steps).toHaveLength(16);
    expect(a.steps.map((s) => s.startBeat)).toEqual([...Array(16).keys()]);
    for (const s of a.steps) {
      expect(byHand(s.notes, 'R')).toHaveLength(3);
      expect(byHand(s.notes, 'L')).toHaveLength(s.startBeat % 4 === 0 ? 2 : 0);
    }
    // beat 1 accented
    const v = a.steps.slice(0, 4).map((s) => byHand(s.notes, 'R')[0].velocity);
    expect(v[0]).toBeGreaterThan(Math.max(v[1], v[2], v[3]));
  });

  it("'half': RH on 1 and 3, LH whole", () => {
    const a = arrange(dbLoop(), 'half');
    expect(a.steps.map((s) => s.startBeat)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(byHand(a.notes, 'L').every((n) => n.beats === 4)).toBe(true);
  });

  it("'broken': 1-3-5-3 single RH notes in 8ths, LH root on 1", () => {
    const a = arrange(dbLoop(), 'broken');
    const bar1 = byHand(a.notes, 'R').filter((n) => n.startBeat < 4);
    expect(bar1.map((n) => n.startBeat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(names(bar1)).toEqual(['Ab3', 'Db4', 'F4', 'Db4', 'Ab3', 'Db4', 'F4', 'Db4']);
    expect(names(byHand(a.notes, 'L'))).toEqual(['Db2', 'Gb2', 'Ab2', 'Bb2']);
  });

  it("'pop8': 8 RH chords per bar, LH octaves on 1 and 3, on-beats louder", () => {
    const a = arrange(dbLoop(), 'pop8');
    const rhStarts = [...new Set(byHand(a.notes, 'R').filter((n) => n.startBeat < 4).map((n) => n.startBeat))];
    expect(rhStarts).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    const lh = byHand(a.notes, 'L').filter((n) => n.startBeat < 4);
    expect(lh.map((n) => n.startBeat)).toEqual([0, 0, 2, 2]);
    const v = (b: number): number => a.notes.find((n) => n.hand === 'R' && n.startBeat === b)!.velocity;
    expect(v(1)).toBeGreaterThan(v(1.5));
    expect(v(0)).toBeGreaterThan(v(1));
  });

  it("'ballad-push': LH octave on 1, fifth on 3, accented push on the and of 4", () => {
    const a = arrange(dbLoop(), 'ballad-push');
    const lh = byHand(a.notes, 'L').filter((n) => n.startBeat < 4);
    expect(names(lh)).toEqual(['Db2', 'Db3', 'Ab2']);
    expect(lh.map((n) => n.startBeat)).toEqual([0, 0, 2]);
    const rh = byHand(a.notes, 'R').filter((n) => n.startBeat < 4);
    expect([...new Set(rh.map((n) => n.startBeat))]).toEqual([0, 1, 2, 3.5]);
    const push = rh.find((n) => n.startBeat === 3.5)!;
    expect(push.velocity).toBeGreaterThan(Math.max(...rh.filter((n) => n.startBeat < 3).map((n) => n.velocity)));
  });

  it("'arpeggio': LH root-5-8 then RH up and down, one note per 8th", () => {
    const a = arrange(dbLoop(), 'arpeggio');
    const bar1 = a.notes.filter((n) => n.startBeat < 4);
    expect(bar1.map((n) => n.startBeat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(bar1.map((n) => n.hand).join('')).toBe('LLLRRRRR');
    expect(names(bar1)).toEqual(['Db2', 'Ab2', 'Db3', 'Db4', 'F4', 'Ab4', 'F4', 'Db4']);
  });

  it("'reggae': short accented RH chords on 2 and 4, LH root on 1 and 3", () => {
    const a = arrange(dbLoop(), 'reggae');
    const rh = byHand(a.notes, 'R').filter((n) => n.startBeat < 4);
    expect([...new Set(rh.map((n) => n.startBeat))]).toEqual([1, 3]);
    for (const n of rh) expect(n.beats).toBeLessThanOrEqual(0.5);
    const lh = byHand(a.notes, 'L').filter((n) => n.startBeat < 4);
    expect(lh.map((n) => n.startBeat)).toEqual([0, 2]);
    expect(Math.min(...rh.map((n) => n.velocity))).toBeGreaterThan(Math.max(...lh.map((n) => n.velocity)));
    expect(lh[0].velocity).toBeGreaterThan(lh[1].velocity);
  });

  it("'alberti': low-high-middle-high", () => {
    const a = arrange(dbLoop(), 'alberti');
    const bar1 = byHand(a.notes, 'R').filter((n) => n.startBeat < 2);
    expect(names(bar1)).toEqual(['Ab3', 'F4', 'Db4', 'F4']);
    expect(byHand(a.notes, 'L').map((n) => n.beats)).toEqual([4, 4, 4, 4]);
  });

  it("'swing': offbeat 8ths land at .66, LH root/fifth on 1 and 3", () => {
    const a = arrange(dbLoop(), 'swing');
    const rhStarts = [...new Set(byHand(a.notes, 'R').map((n) => n.startBeat))];
    const offbeats = rhStarts.filter((b) => frac(b) !== 0);
    expect(offbeats.length).toBe(4);
    for (const b of offbeats) expect(frac(b)).toBeCloseTo(0.66, 5);
    expect(rhStarts.filter((b) => b < 4)).toEqual([1, 2.66]);
    const comp = a.notes.find((n) => n.hand === 'R' && n.startBeat === 1)!;
    expect(comp.beats).toBeCloseTo(0.66, 5); // a swung 8th lasts 2/3 of the beat
    expect(names(byHand(a.notes, 'L').filter((n) => n.startBeat < 4))).toEqual(['Db2', 'Ab2']);
    expect(a.steps.some((s) => Math.abs(frac(s.startBeat) - 0.66) < 1e-9)).toBe(true);
  });

  it('swing can be overridden (0.5 → straight)', () => {
    const a = arrange(dbLoop(), 'swing', { swing: 0.5 });
    expect(byHand(a.notes, 'R').some((n) => n.startBeat === 2.5)).toBe(true);
  });

  it("'bossa': stabs on 1, and-of-2, and-of-3; LH root then fifth", () => {
    const a = arrange(dbLoop(), 'bossa');
    const rh = byHand(a.notes, 'R').filter((n) => n.startBeat < 4);
    expect([...new Set(rh.map((n) => n.startBeat))]).toEqual([0, 1.5, 2.5]);
    expect(names(byHand(a.notes, 'L').filter((n) => n.startBeat < 4))).toEqual(['Db2', 'Ab2']);
  });

  it("'waltz' on a 4/4 chart re-times to 3/4", () => {
    const a = arrange(dbLoop(), 'waltz');
    expect(a.chart.beatsPerBar).toBe(3);
    expect(a.chart.events.map((e) => [e.startBeat, e.beats])).toEqual([[0, 3], [3, 3], [6, 3], [9, 3]]);
    expect(a.totalBeats).toBe(12);
    expect(a.chart.totalBeats).toBe(12);
    expect(a.steps).toHaveLength(12);
    const bar1 = a.notes.filter((n) => n.startBeat < 3);
    expect(byHand(bar1, 'L').map((n) => n.startBeat)).toEqual([0]);
    expect([...new Set(byHand(bar1, 'R').map((n) => n.startBeat))]).toEqual([1, 2]);
    expect(a.steps.filter((s) => s.isChordChange).map((s) => s.startBeat)).toEqual([0, 3, 6, 9]);
  });

  it("'gospel': octave bass and a passing diminished chord on beat 4 leading up into the next chord", () => {
    const a = arrange(dbLoop(), 'gospel');
    const beat4 = (bar: number): NoteEvent[] => a.notes.filter((n) => n.startBeat === bar * 4 + 3);
    // Db → Gb: approach F2 with F°7 (F Ab B[Cb]) → Gb
    expect(names(byHand(beat4(0), 'L'))).toEqual(['F2']);
    const pass0 = byHand(beat4(0), 'R').map((n) => pc(n.midi));
    for (const p of pass0) expect([5, 8, 11, 2]).toContain(p);
    // Gb → Ab: G°7 over G2; Ab → Bbm: A°7 over A2; Bbm → Db (loop): C°7 over C3 (or B approach)
    expect(names(byHand(beat4(1), 'L'))).toEqual(['G2']);
    expect(names(byHand(beat4(2), 'L'))).toEqual(['A2']);
    const lastApproach = byHand(beat4(3), 'L')[0].midi;
    expect(pc(lastApproach)).toBe(0); // C → Db
    // Each approach note resolves up a semitone into the next bass note.
    const bassAt = (b: number): number => Math.min(...byHand(a.notes.filter((n) => n.startBeat === b), 'L').map((n) => n.midi));
    expect(bassAt(4) - byHand(beat4(0), 'L')[0].midi).toBe(1);
    expect(bassAt(8) - byHand(beat4(1), 'L')[0].midi).toBe(1);
    // Octave bass on 1
    const one = byHand(a.notes.filter((n) => n.startBeat === 0), 'L');
    expect(one[1].midi - one[0].midi).toBe(12);
  });

  it('gospel with the same bass repeated plays no passing chord', () => {
    const a = arrange(chartFromSymbols(['C', 'C'], { key: 'C' }), 'gospel');
    const beat4 = a.notes.filter((n) => n.startBeat === 3);
    expect(byHand(beat4, 'L').map((n) => pc(n.midi))).toEqual([0, 0]);
    expect(new Set(byHand(beat4, 'R').map((n) => pc(n.midi)))).toEqual(new Set([0, 4, 7]));
  });

  it('id = style-key-hash; stable and chart-dependent', () => {
    const a = arrange(dbLoop(), 'pulse');
    expect(a.id).toMatch(/^pulse-Db-[0-9a-z]+$/);
    expect(arrange(dbLoop(), 'pulse').id).toBe(a.id);
    const other = chartFromSymbols(['Db', 'Gb', 'Ab', 'Gb'], { key: 'Db', bpm: 110 });
    expect(arrange(other, 'pulse').id).not.toBe(a.id);
    expect(arrange(dbLoop(), 'pulse', { simplify: true }).id).not.toBe(a.id);
    expect(arrange(dbLoop(), 'pulse', { title: 'Loop' }).title).toBe('Loop');
    expect(a.title).toContain('Db');
    expect(a.chart.key).toBe('Db');
  });
});

describe('arrange: timing edge cases', () => {
  it('two chords per bar: each change is struck on time', () => {
    const chart = chartFromSymbols(['C', 'Am', 'F', 'G'], { key: 'C', beats: 2 });
    for (const id of ['whole', 'pulse', 'pop8', 'broken', 'arpeggio', 'swing', 'gospel', 'reggae']) {
      const a = arrange(chart, id);
      assertNoSameNoteOverlap(a.notes);
      expect(a.steps.filter((s) => s.isChordChange).map((s) => s.startBeat)).toEqual([0, 2, 4, 6]);
      // every note lies inside its chord's event
      for (const n of a.notes) {
        const ev = chordAtBeat(a.chart, n.startBeat)!;
        expect(n.startBeat + n.beats).toBeLessThanOrEqual(ev.event.startBeat + ev.event.beats + 1e-9);
      }
    }
    const whole = arrange(chart, 'whole');
    expect(whole.steps.map((s) => s.startBeat)).toEqual([0, 2, 4, 6]);
    expect(whole.steps.every((s) => s.notes.length === 5)).toBe(true);
    for (const n of whole.notes) expect(n.beats).toBeLessThanOrEqual(2);
    // Am at beat 2 contains A C E
    expect(new Set(byHand(whole.steps[1].notes, 'R').map((n) => pc(n.midi)))).toEqual(new Set([9, 0, 4]));
  });

  it('chords longer than a bar repeat the bar pattern', () => {
    const chart = chartFromSymbols(['C', 'G'], { key: 'C', barsPerChord: 2 });
    const a = arrange(chart, 'pulse');
    expect(a.steps).toHaveLength(16);
    expect(a.steps.filter((s) => s.isChordChange).map((s) => s.startBeat)).toEqual([0, 8]);
    expect(a.steps.filter((s) => byHand(s.notes, 'L').length > 0).map((s) => s.startBeat)).toEqual([0, 4, 8, 12]);
    const g = arrange(chart, 'gospel');
    // no passing chord in the middle of a held chord (beat 4 of bar 1 is still C)
    expect(byHand(g.notes.filter((n) => n.startBeat === 3), 'L').map((n) => pc(n.midi))).toEqual([0, 0]);
    expect(byHand(g.notes.filter((n) => n.startBeat === 7), 'L').map((n) => pc(n.midi))).toEqual([6]); // F# → G
  });

  it('chord starting off the bar grid re-strikes the sounding pattern', () => {
    const chart: ChordChart = {
      key: 'C', mode: 'major', beatsPerBar: 4, bpm: 90, totalBeats: 8,
      events: [
        { chord: parseChordSymbol('C'), startBeat: 0, beats: 3 },
        { chord: parseChordSymbol('F'), startBeat: 3, beats: 5 },
      ],
    };
    const a = arrange(chart, 'whole');
    expect(a.steps.map((s) => s.startBeat)).toEqual([0, 3, 4]);
    expect(a.steps[1].notes).toHaveLength(5);
    expect(a.steps[1].isChordChange).toBe(true);
    expect(a.steps[2].isChordChange).toBe(false);
    for (const x of byHand(a.steps[1].notes, 'R')) {
      expect(x.beats).toBeLessThanOrEqual(1); // until the bar line, where the pattern strikes again
      expect(x.beats).toBeGreaterThan(0.9);
    }
    assertNoSameNoteOverlap(a.notes);
  });

  it('notes are truncated at the end of the chart', () => {
    const chart: ChordChart = {
      key: 'C', mode: 'major', beatsPerBar: 4, bpm: 90, totalBeats: 6,
      events: [{ chord: parseChordSymbol('C'), startBeat: 0, beats: 6 }],
    };
    const a = arrange(chart, 'whole');
    for (const n of a.notes) expect(n.startBeat + n.beats).toBeLessThanOrEqual(6);
    expect(a.steps.map((s) => s.startBeat)).toEqual([0, 4]);
  });

  it('a 3/4 chart works with 4/4 styles', () => {
    const chart = chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', beatsPerBar: 3 });
    for (const id of REQUIRED) {
      const a = arrange(chart, id);
      expect(a.chart.beatsPerBar).toBe(3);
      expect(a.totalBeats).toBe(12);
      for (const n of a.notes) expect(n.startBeat).toBeLessThan(12);
      const changes = id === 'ballad-push' ? [0, 2.5, 5.5, 8.5, 11.5] : [0, 3, 6, 9];
      expect(a.steps.filter((s) => s.isChordChange).map((s) => s.startBeat)).toEqual(changes);
      assertNoSameNoteOverlap(a.notes);
    }
  });

  it('empty chart → empty arrangement', () => {
    const a = arrange({ key: 'C', mode: 'major', beatsPerBar: 4, bpm: 90, events: [], totalBeats: 0 }, 'pulse');
    expect(a.notes).toEqual([]);
    expect(a.steps).toEqual([]);
  });

  it('unknown style throws', () => {
    expect(() => arrange(dbLoop(), 'polka')).toThrow(/Unknown style/);
  });

  it('7th chords get 4-note RH voicings', () => {
    const a = arrange(chartFromSymbols(['Cmaj7', 'Am7', 'Dm7', 'G7'], { key: 'C' }), 'whole');
    for (const s of a.steps) expect(byHand(s.notes, 'R')).toHaveLength(4);
    expect(new Set(byHand(a.steps[3].notes, 'R').map((n) => pc(n.midi)))).toEqual(new Set([7, 11, 2, 5]));
  });

  it('slash chords put the slash bass in the LH', () => {
    const a = arrange(chartFromSymbols(['C', 'G/B', 'Am'], { key: 'C' }), 'whole');
    expect(pc(byHand(a.steps[1].notes, 'L')[0].midi)).toBe(11);
    expect(new Set(byHand(a.steps[1].notes, 'R').map((n) => pc(n.midi)))).toEqual(new Set([7, 11, 2]));
  });

  it('respects rhRange and lhLowest', () => {
    const a = arrange(dbLoop(), 'pulse', { rhRange: [60, 76], lhLowest: 36 });
    for (const n of byHand(a.notes, 'R')) {
      expect(n.midi).toBeGreaterThanOrEqual(60);
      expect(n.midi).toBeLessThanOrEqual(76);
    }
    for (const n of byHand(a.notes, 'L')) expect(n.midi).toBeGreaterThanOrEqual(36);
  });
});

describe('simplify', () => {
  it('RH plays the top two notes, LH single notes', () => {
    const full = arrange(dbLoop(), 'whole');
    const a = arrange(dbLoop(), 'whole', { simplify: true });
    expect(a.steps).toHaveLength(4);
    a.steps.forEach((s, i) => {
      expect(byHand(s.notes, 'L')).toHaveLength(1);
      const rh = byHand(s.notes, 'R');
      expect(rh).toHaveLength(2);
      const fullRh = byHand(full.steps[i].notes, 'R');
      expect(pc(byHand(s.notes, 'L')[0].midi)).toBe(pc(byHand(full.steps[i].notes, 'L')[0].midi));
      // top two of a voicing of the same chord
      expect(rh[1].midi - rh[0].midi).toBeLessThan(12);
      expect(fullRh.length).toBe(3);
    });
  });

  it('every style still works simplified', () => {
    for (const id of REQUIRED) {
      const a = arrange(dbLoop(), id, { simplify: true });
      for (const s of a.steps) {
        expect(byHand(s.notes, 'R').length).toBeLessThanOrEqual(2);
        expect(byHand(s.notes, 'L').length).toBeLessThanOrEqual(1);
      }
      assertNoSameNoteOverlap(a.notes);
    }
  });
});

describe('retimeChart', () => {
  it('maps half-bar chords onto the half beat', () => {
    const chart = chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', beats: 2 });
    const r = retimeChart(chart, 3);
    expect(r.beatsPerBar).toBe(3);
    expect(r.events.map((e) => [e.startBeat, e.beats])).toEqual([[0, 1.5], [1.5, 1.5], [3, 1.5], [4.5, 1.5]]);
    expect(r.totalBeats).toBe(6);
  });
  it('is a copy when the bar length already matches', () => {
    const chart = dbLoop();
    const r = retimeChart(chart, 4);
    expect(r).toEqual(chart);
    expect(r.events[0]).not.toBe(chart.events[0]);
  });
  it('waltz on half-bar chords keeps every chord', () => {
    const a = arrange(chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', beats: 2 }), 'waltz');
    expect(a.chart.events).toHaveLength(4);
    expect(a.steps.filter((s) => s.isChordChange).map((s) => s.startBeat)).toEqual([0, 1.5, 3, 4.5]);
  });
});

describe('buildSteps', () => {
  const chart = chartFromSymbols(['C', 'G'], { key: 'C' });
  const n = (midi: number, startBeat: number, hand: 'L' | 'R' = 'R'): NoteEvent => ({ midi, startBeat, beats: 1, hand, velocity: 80 });

  it('groups notes within the tolerance, ordered LH first then pitch', () => {
    const steps = buildSteps([n(64, 0.02), n(60, 0), n(36, 0.01, 'L'), n(67, 1), n(55, 4), n(43, 4, 'L')], chart);
    expect(steps).toHaveLength(3);
    expect(steps[0].notes.map((x) => x.midi)).toEqual([36, 60, 64]);
    expect(steps[0].startBeat).toBe(0);
    expect(steps.map((s) => s.chordIndex)).toEqual([0, 0, 1]);
    expect(steps.map((s) => s.isChordChange)).toEqual([true, false, true]);
    expect(steps.map((s) => s.index)).toEqual([0, 1, 2]);
  });

  it('custom tolerance', () => {
    expect(buildSteps([n(60, 0), n(64, 0.1)], chart, 0.2)).toHaveLength(1);
    expect(buildSteps([n(60, 0), n(64, 0.1)], chart, 0.05)).toHaveLength(2);
  });

  it('a slightly early note belongs to the coming chord', () => {
    const steps = buildSteps([n(60, 0), n(55, 3.98)], chart);
    expect(steps[1].chordIndex).toBe(1);
    expect(steps[1].isChordChange).toBe(true);
  });

  it('chord change goes to the first step after the event start when no note lands on it', () => {
    const steps = buildSteps([n(60, 0), n(62, 2), n(55, 5)], chart);
    expect(steps.map((s) => s.isChordChange)).toEqual([true, false, true]);
  });

  it('empty input', () => {
    expect(buildSteps([], chart)).toEqual([]);
  });
});

describe('playerNotes / accompanimentNotes', () => {
  const step: Step = {
    index: 0, startBeat: 0, chordIndex: 0, isChordChange: true,
    notes: [
      { midi: 36, startBeat: 0, beats: 4, hand: 'L', velocity: 80 },
      { midi: 60, startBeat: 0, beats: 4, hand: 'R', velocity: 80 },
      { midi: 64, startBeat: 0, beats: 4, hand: 'R', velocity: 80 },
    ],
  };
  it('splits by hands mode', () => {
    expect(playerNotes(step, 'both').map((x) => x.midi)).toEqual([36, 60, 64]);
    expect(playerNotes(step, 'left').map((x) => x.midi)).toEqual([36]);
    expect(playerNotes(step, 'right').map((x) => x.midi)).toEqual([60, 64]);
    expect(accompanimentNotes(step, 'both')).toEqual([]);
    expect(accompanimentNotes(step, 'left').map((x) => x.midi)).toEqual([60, 64]);
    expect(accompanimentNotes(step, 'right').map((x) => x.midi)).toEqual([36]);
  });
  it('player + accompaniment = all notes', () => {
    for (const h of ['both', 'left', 'right'] as const) {
      expect(playerNotes(step, h).length + accompanimentNotes(step, h).length).toBe(3);
    }
  });
});

describe('arrange: regressions (music review)', () => {
  it('default arrangements stay on a 61-key keyboard (lowest LH note ≥ C2 = 36)', async () => {
    const { LEARNING_PATH, BUILTIN_SONGS, songForPathStep } = await import('./curriculum');
    const songs = [...LEARNING_PATH.map(songForPathStep), ...BUILTIN_SONGS];
    for (const song of songs) {
      for (const id of REQUIRED) {
        const a = arrange(song.chart, id);
        for (const n of a.notes) {
          expect(n.midi).toBeGreaterThanOrEqual(36);
          if (n.hand === 'R') expect(n.midi).toBeLessThanOrEqual(79);
        }
      }
    }
  });

  it('a repeated loop uses the same voicings on every pass (RH shape and LH octave)', () => {
    const chart = chartFromSymbols(['C', 'F', 'G', 'Am'], { key: 'C', repeats: 4 });
    for (const id of ['whole', 'pulse', 'ballad-push', 'arpeggio']) {
      const a = arrange(chart, id);
      const pass = (k: number): string[] =>
        a.notes.filter((n) => n.startBeat >= k * 16 && n.startBeat < (k + 1) * 16)
          .map((n) => `${n.hand}${n.midi}@${(n.startBeat - k * 16).toFixed(2)}`)
          .sort();
      // Pass 1 has no push into its first beat (the song starts there); compare passes 2–4 to each
      // other and their chord shapes to pass 1.
      expect(pass(2)).toEqual(pass(1));
      expect(pass(3)).toEqual(pass(1));
      const shapes = (k: number): string[] =>
        a.steps.filter((s) => s.startBeat >= k * 16 && s.startBeat < (k + 1) * 16 && s.isChordChange)
          .map((s) => s.notes.map((n) => n.midi).join(','));
      if (id === 'whole') expect(shapes(0)).toEqual(shapes(1));
    }
  });

  it("'ballad-push' anticipates the next chord on the 'and' of 4 and ties it over the bar line", () => {
    const a = arrange(chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C' }), 'ballad-push');
    const rhAt = (beat: number): NoteEvent[] => byHand(a.notes, 'R').filter((n) => Math.abs(n.startBeat - beat) < 1e-9);
    // C → G: the push at 3.5 is already G (B D G), held through beat 1 of the G bar (no re-strike at 4).
    expect(rhAt(3.5).map((n) => pc(n.midi)).sort((x, y) => x - y)).toEqual([2, 7, 11]);
    expect(rhAt(4)).toEqual([]);
    for (const n of rhAt(3.5)) expect(n.beats).toBeGreaterThan(1.2);
    // The push step is the chord change to G.
    const step = a.steps.find((s) => Math.abs(s.startBeat - 3.5) < 1e-9);
    expect(step?.chordIndex).toBe(1);
    expect(step?.isChordChange).toBe(true);
    expect(a.steps.find((s) => s.startBeat === 4)?.isChordChange).toBe(false);
    // The first beat of the chart still has its RH strike.
    expect(rhAt(0).length).toBe(3);
    // A chord that lasts two bars re-strikes itself on the inner push and anticipates only at the change.
    const long = arrange(chartFromSymbols(['C', 'G'], { key: 'C', barsPerChord: 2 }), 'ballad-push');
    const inner = byHand(long.notes, 'R').filter((n) => n.startBeat === 3.5).map((n) => pc(n.midi)).sort((x, y) => x - y);
    expect(inner).toEqual([0, 4, 7]);
    const change = byHand(long.notes, 'R').filter((n) => n.startBeat === 7.5).map((n) => pc(n.midi)).sort((x, y) => x - y);
    expect(change).toEqual([2, 7, 11]);
  });

  it("pedal point: the LH 'fifth' stays on the pedal instead of following the chord's fifth", () => {
    const chart = chartFromSymbols(['C', 'G/C', 'Am/C', 'F/C'], { key: 'C' });
    for (const id of ['ballad-push', 'swing', 'bossa', 'arpeggio']) {
      const lh = byHand(arrange(chart, id).notes, 'L');
      // Every LH note is a C or (over C and G/C) the G a fifth above the pedal — never D under G/C
      // or E under Am/C.
      for (const n of lh) {
        const ev = Math.floor(n.startBeat / 4);
        expect(ev <= 1 ? [0, 7] : [0]).toContain(pc(n.midi));
      }
    }
    // Inversions keep the bass line: C/E plays E then E an octave up (not G).
    const inv = byHand(arrange(chartFromSymbols(['C/E'], { key: 'C' }), 'swing').notes, 'L');
    expect(inv.map((n) => pc(n.midi))).toEqual([4, 4]);
  });

  it('simplify keeps the root and the third, so major and minor stay distinct', () => {
    const chart = chartFromSymbols(['C', 'G', 'Am', 'F', 'Dm', 'E'], { key: 'C' });
    const a = arrange(chart, 'whole', { simplify: true });
    const chords = ['C', 'G', 'Am', 'F', 'Dm', 'E'].map(parseChordSymbol);
    a.steps.forEach((s, i) => {
      const rh = byHand(s.notes, 'R').map((n) => pc(n.midi)).sort((x, y) => x - y);
      const c = chords[i];
      const third = (c.root + (c.quality === 'min' ? 3 : 4)) % 12;
      expect(rh).toHaveLength(2);
      expect(rh).toEqual([c.root, third].sort((x, y) => x - y));
    });
  });
});

describe('shuffle and boogie styles', () => {
  const C = (ns: NoteEvent[]): string[] => ns.map((n) => noteName(n.midi, 'C'));
  const NAMES: KeyName[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  /** A 12-bar blues with dominant 7ths: I I I I / IV IV I I / V IV I V. */
  const bluesC = (): ChordChart =>
    chartFromSymbols(['C7', 'C7', 'C7', 'C7', 'F7', 'F7', 'C7', 'C7', 'G7', 'F7', 'C7', 'G7'], { key: 'C', bpm: 100 });
  const bluesIn = (key: KeyName): ChordChart => transposeChart(bluesC(), key);
  const r3 = (xs: number[]): number[] => xs.map((x) => Math.round(x * 1000) / 1000);
  const bar = (ns: NoteEvent[], b: number, bpb = 4): NoteEvent[] =>
    ns.filter((n) => n.startBeat >= b * bpb - 1e-9 && n.startBeat < (b + 1) * bpb - 1e-9);

  it("'shuffle': swung 8th RH chords (long-short), LH octaves on 1 and 3", () => {
    const a = arrange(dbLoop(), 'shuffle');
    const rh = byHand(a.notes, 'R').filter((n) => n.startBeat < 4);
    expect(r3([...new Set(rh.map((n) => n.startBeat))])).toEqual([0, 0.66, 1, 1.66, 2, 2.66, 3, 3.66]);
    const long = rh.find((n) => n.startBeat === 0)!;
    const short = rh.find((n) => n.startBeat === 0.66)!;
    expect(long.beats).toBeGreaterThan(short.beats);
    expect(long.velocity).toBeGreaterThan(short.velocity);
    const lh = byHand(a.notes, 'L').filter((n) => n.startBeat < 4);
    expect(names(lh)).toEqual(['Db2', 'Db3', 'Db2', 'Db3']);
    expect(lh.map((n) => n.startBeat)).toEqual([0, 0, 2, 2]);
    assertNoSameNoteOverlap(a.notes);
  });

  it("'boogie-shuffle': swung LH dyads root+5, root+5, root+6, root+6; RH on 2 and 4", () => {
    const a = arrange(chartFromSymbols(['C7', 'F7'], { key: 'C' }), 'boogie-shuffle');
    const lh = byHand(a.notes, 'L');
    const starts = [...new Set(bar(lh, 0).map((n) => n.startBeat))];
    expect(r3(starts)).toEqual([0, 0.66, 1, 1.66, 2, 2.66, 3, 3.66]);
    const dyads = (b: number): string[] =>
      [...new Set(bar(lh, b).map((n) => n.startBeat))].map((t) => C(lh.filter((n) => n.startBeat === t)).join('+'));
    expect(dyads(0)).toEqual(['C2+G2', 'C2+G2', 'C2+A2', 'C2+A2', 'C2+G2', 'C2+G2', 'C2+A2', 'C2+A2']);
    expect(dyads(1)).toEqual(['F2+C3', 'F2+C3', 'F2+D3', 'F2+D3', 'F2+C3', 'F2+C3', 'F2+D3', 'F2+D3']);
    // the upper note alternates the 5th and the 6th of the chord
    const tops = bar(lh, 0).filter((n) => pc(n.midi) !== 0).map((n) => n.midi - 36);
    expect(tops).toEqual([7, 7, 9, 9, 7, 7, 9, 9]);
    // on-beats accented
    expect(lh.find((n) => n.startBeat === 0)!.velocity).toBeGreaterThan(lh.find((n) => n.startBeat === 0.66)!.velocity);
    expect([...new Set(bar(byHand(a.notes, 'R'), 0).map((n) => n.startBeat))]).toEqual([1, 3]);
    assertNoSameNoteOverlap(a.notes);
  });

  it("'boogie-walk': C7 walks C E G A B♭ A G E in every bar", () => {
    const chart = chartFromSymbols(['C7', 'C7', 'C7', 'C7'], { key: 'C' });
    const a = arrange(chart, 'boogie-walk');
    const lh = byHand(a.notes, 'L');
    for (let b = 0; b < 4; b++) {
      expect(bar(lh, b).map((n) => noteName(n.midi, 'F').replace(/\d/, ''))).toEqual(['C', 'E', 'G', 'A', 'Bb', 'A', 'G', 'E']);
    }
    expect(C(bar(lh, 0))).toEqual(['C2', 'E2', 'G2', 'A2', 'Bb2', 'A2', 'G2', 'E2']);
    expect(r3(bar(lh, 0).map((n) => n.startBeat))).toEqual([0, 0.66, 1, 1.66, 2, 2.66, 3, 3.66]);
    // RH stabs on 2 and 4, with the whole C7 chord
    const rh = bar(byHand(a.notes, 'R'), 0);
    expect([...new Set(rh.map((n) => n.startBeat))]).toEqual([1, 3]);
    expect(new Set(rh.map((n) => pc(n.midi)))).toEqual(new Set([0, 4, 7, 10]));
    assertNoSameNoteOverlap(a.notes);
  });

  it("'boogie-walk' over Am7 uses the minor 3rd (C)", () => {
    const a = arrange(chartFromSymbols(['Am7'], { key: 'C' }), 'boogie-walk');
    const pcs = byHand(a.notes, 'L').map((n) => pc(n.midi));
    expect(pcs).toEqual([9, 0, 4, 6, 7, 6, 4, 0]); // A C E F# G F# E C
    expect(pcs).not.toContain(1);
  });

  it("'boogie-riff': over F7 the riff is A♭ A C | F E♭ C", () => {
    const a = arrange(chartFromSymbols(['F7'], { key: 'F' }), 'boogie-riff');
    const rh = byHand(a.notes, 'R');
    expect(rh.map((n) => noteName(n.midi, 'Bb').replace(/\d/, ''))).toEqual(['Ab', 'A', 'C', 'F', 'Eb', 'C']);
    expect(r3(rh.map((n) => n.startBeat))).toEqual([0, 0.66, 1, 2, 2.66, 3]);
    const c = arrange(chartFromSymbols(['C7'], { key: 'C' }), 'boogie-riff');
    expect(C(byHand(c.notes, 'R'))).toEqual(['Eb4', 'E4', 'G4', 'C5', 'Bb4', 'G4']);
    // the LH is the boogie shuffle
    expect(byHand(c.notes, 'L').filter((n) => n.startBeat === 0).map((n) => n.midi)).toEqual([36, 43]);
  });

  it('the boogie riff keeps its shape and stays in range on all 12 roots (blues in every key)', () => {
    const contour = [0, 1, 4, 9, 7, 4];
    for (const key of NAMES) {
      const a = arrange(bluesIn(key), 'boogie-riff');
      const rh = byHand(a.notes, 'R');
      for (const n of rh) {
        expect(n.midi).toBeGreaterThanOrEqual(53);
        expect(n.midi).toBeLessThanOrEqual(79);
      }
      for (let b = 0; b < 12; b++) {
        const ns = bar(rh, b);
        expect(ns).toHaveLength(6);
        expect(ns.map((n) => n.midi - ns[0].midi)).toEqual(contour);
        // first note = flat 3rd of the bar's chord
        const ev = chordAtBeat(a.chart, b * 4)!.event;
        expect(pc(ns[0].midi)).toBe((ev.chord.root + 3) % 12);
      }
      // hands never share a key
      for (const r of rh) {
        expect(
          a.notes.some((l) => l.hand === 'L' && l.midi === r.midi && l.startBeat < r.startBeat + r.beats && r.startBeat < l.startBeat + l.beats),
        ).toBe(false);
      }
      assertNoSameNoteOverlap(a.notes);
    }
  });

  it('every event of the C blues gets an RH voicing in boogie-walk, above the walking bass', () => {
    const a = arrange(bluesC(), 'boogie-walk');
    a.chart.events.forEach((ev, i) => {
      const rh = byHand(a.notes, 'R').filter((n) => n.startBeat >= ev.startBeat && n.startBeat < ev.startBeat + ev.beats);
      expect(rh.length, `event ${i}`).toBeGreaterThanOrEqual(2 * 3);
      expect(new Set(rh.map((n) => pc(n.midi)))).toEqual(new Set([0, 4, 7, 10].map((x) => (x + ev.chord.root) % 12)));
      const lhMax = Math.max(...byHand(a.notes, 'L').filter((n) => n.startBeat >= ev.startBeat && n.startBeat < ev.startBeat + ev.beats).map((n) => n.midi));
      expect(Math.min(...rh.map((n) => n.midi))).toBeGreaterThan(lhMax);
    });
    // one event per bar → a chord change on every bar line, nowhere else
    expect(a.steps.filter((s) => s.isChordChange).map((s) => s.startBeat)).toEqual([...Array(12).keys()].map((b) => b * 4));
  });

  it('the boogie styles stay on a 61-key keyboard in every key', () => {
    for (const id of ['shuffle', 'boogie-shuffle', 'boogie-walk', 'boogie-riff']) {
      for (const key of NAMES) {
        const a = arrange(bluesIn(key), id);
        for (const n of a.notes) {
          expect(n.midi).toBeGreaterThanOrEqual(36);
          if (n.hand === 'R') expect(n.midi).toBeLessThanOrEqual(79);
          else expect(n.midi).toBeLessThan(65);
        }
        assertNoSameNoteOverlap(a.notes);
      }
    }
  });

  it('swing can be overridden to straight 8ths for the boogie styles', () => {
    const a = arrange(chartFromSymbols(['C7'], { key: 'C' }), 'boogie-walk', { swing: 0.5 });
    expect(byHand(a.notes, 'L').map((n) => n.startBeat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
  });

  it('simplify keeps one LH note per step in the boogie dyads (the root)', () => {
    const a = arrange(chartFromSymbols(['C7'], { key: 'C' }), 'boogie-shuffle', { simplify: true });
    const lh = byHand(a.notes, 'L');
    expect(lh.map((n) => n.midi)).toEqual([36, 36, 36, 36, 36, 36, 36, 36]);
  });
});

describe('lhSimple', () => {
  it("one LH note per cell for 'whole' and 'pulse' (the root), RH unchanged in size", () => {
    for (const id of ['whole', 'pulse']) {
      const full = arrange(dbLoop(), id);
      const a = arrange(dbLoop(), id, { lhSimple: true });
      const lhSteps = a.steps.filter((s) => byHand(s.notes, 'L').length > 0);
      expect(lhSteps).toHaveLength(4);
      for (const s of lhSteps) expect(byHand(s.notes, 'L')).toHaveLength(1);
      expect(names(byHand(a.notes, 'L'))).toEqual(['Db2', 'Gb2', 'Ab2', 'Bb2']);
      a.steps.forEach((s, i) => expect(byHand(s.notes, 'R')).toHaveLength(byHand(full.steps[i].notes, 'R').length));
      assertNoSameNoteOverlap(a.notes);
    }
  });

  it("'octave' cells play the root; other selectors are unchanged", () => {
    const arp = byHand(arrange(dbLoop(), 'arpeggio', { lhSimple: true }).notes, 'L').filter((n) => n.startBeat < 4);
    expect(names(arp)).toEqual(['Db2', 'Ab2', 'Db2']);
    const walk = arrange(chartFromSymbols(['C7'], { key: 'C' }), 'boogie-walk', { lhSimple: true });
    expect(byHand(walk.notes, 'L').map((n) => n.midi)).toEqual([36, 40, 43, 45, 46, 45, 43, 40]);
  });

  it('gives a different arrangement id', () => {
    expect(arrange(dbLoop(), 'whole', { lhSimple: true }).id).not.toBe(arrange(dbLoop(), 'whole').id);
    expect(arrange(dbLoop(), 'whole', { lhSimple: true }).id).not.toBe(arrange(dbLoop(), 'whole', { simplify: true }).id);
  });
});
