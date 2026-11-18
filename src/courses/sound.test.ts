import { describe, it, expect } from 'vitest';
import type { NoteEvent, Song } from '../core/types';
import { arrange } from '../core/patterns';
import { soundNotes } from './sound';
import { chartForSpec } from './songs';

const none = (): Song | undefined => undefined;
const end = (notes: NoteEvent[]): number => Math.max(...notes.map((x) => x.startBeat + x.beats));

describe('soundNotes', () => {
  it('notes: one after another, 1 beat each; together = one block of 2 beats', () => {
    const apart = soundNotes({ kind: 'notes', notes: ['C3', 'C4', 'C5'] }, none);
    expect(apart.bpm).toBe(80);
    expect(apart.notes.map((x) => [x.midi, x.startBeat, x.beats, x.hand])).toEqual([
      [48, 0, 1, 'L'],
      [60, 1, 1, 'R'],
      [72, 2, 1, 'R'],
    ]);
    const slow = soundNotes({ kind: 'notes', notes: ['C2', 'C6'], beats: 2, bpm: 60 }, none);
    expect(slow.notes.map((x) => x.startBeat)).toEqual([0, 2]);
    expect(slow.bpm).toBe(60);
    const block = soundNotes({ kind: 'notes', notes: ['C4', 'E4'], together: true }, none);
    expect(block.notes.every((x) => x.startBeat === 0 && x.beats === 2)).toBe(true);
  });

  it('chords: RH voicing plus bass from C3, 2 beats each; broken staggers the RH', () => {
    const { notes } = soundNotes({ kind: 'chords', chords: ['C', 'G/B'] }, none);
    const first = notes.filter((x) => x.startBeat === 0);
    expect(first.filter((x) => x.hand === 'L').map((x) => x.midi)).toEqual([48]);
    expect(new Set(first.filter((x) => x.hand === 'R').map((x) => x.midi % 12))).toEqual(new Set([0, 4, 7]));
    const second = notes.filter((x) => x.startBeat === 2);
    expect(second.find((x) => x.hand === 'L')?.midi).toBe(59); // B3: the slash bass
    expect(end(notes)).toBe(4);
    const broken = soundNotes({ kind: 'chords', chords: ['Am'], broken: true }, none).notes.filter((x) => x.hand === 'R');
    expect(broken.map((x) => x.startBeat)).toEqual([0, 0.5, 1]);
    expect(broken.every((x) => x.startBeat + x.beats === 2)).toBe(true);
  });

  it('groove: the arrangement cut to the first bars, filtered by hand, at the chart tempo', () => {
    const spec = { from: 'numerals' as const, numerals: ['I', 'V', 'vi', 'IV'], key: 'C' as const };
    const all = soundNotes({ kind: 'groove', chart: spec, styleId: 'pulse' }, none);
    const chart = chartForSpec(spec, 'pulse', none);
    expect(all.bpm).toBe(chart.bpm);
    expect(end(all.notes)).toBeLessThanOrEqual(8);
    const expected = arrange(chart, 'pulse').notes.filter((x) => x.startBeat < 8);
    expect(all.notes).toHaveLength(expected.length);
    const left = soundNotes({ kind: 'groove', chart: spec, styleId: 'pulse', bars: 1, hands: 'left' }, none);
    expect(left.notes.length).toBeGreaterThan(0);
    expect(left.notes.every((x) => x.hand === 'L' && x.startBeat < 4)).toBe(true);
    const waltz = soundNotes({ kind: 'groove', chart: { ...spec, beatsPerBar: 3 }, styleId: 'waltz', bars: 2 }, none);
    expect(end(waltz.notes)).toBeLessThanOrEqual(6);
    expect(soundNotes({ kind: 'groove', chart: spec, styleId: 'pulse', bpm: 100 }, none).bpm).toBe(100);
  });

  it('sequence: parts back to back with a 1-beat gap, one flat tempo', () => {
    const seq = soundNotes(
      { kind: 'sequence', parts: [{ kind: 'notes', notes: ['C4', 'E4'] }, { kind: 'chords', chords: ['C'] }] },
      none,
    );
    expect(seq.bpm).toBe(80);
    // notes take beats 0–2, gap 1, chord at beat 3 for 2 beats
    expect(seq.notes.filter((x) => x.startBeat === 3).length).toBe(4);
    expect(end(seq.notes)).toBe(5);
    const gapless = soundNotes({ kind: 'sequence', parts: [{ kind: 'notes', notes: ['C4'] }, { kind: 'notes', notes: ['D4'] }], gapBeats: 0, bpm: 120 }, none);
    expect(gapless.notes.map((x) => x.startBeat)).toEqual([0, 1]);
    expect(gapless.bpm).toBe(120);
    const groovy = soundNotes(
      { kind: 'sequence', parts: [{ kind: 'notes', notes: ['C4'] }, { kind: 'groove', chart: { from: 'numerals', numerals: ['I'], key: 'C', bpm: 96 }, styleId: 'whole', bars: 1 }] },
      none,
    );
    expect(groovy.bpm).toBe(96);
    expect(Math.min(...groovy.notes.filter((x) => x.midi !== 60).map((x) => x.startBeat))).toBe(2);
  });
});

describe('soundNotes: touch and pedal examples', () => {
  const resolve = (): undefined => undefined;

  it('velocity plays notes and chords softer or louder (the bass a touch firmer than the right hand)', () => {
    const soft = soundNotes({ kind: 'notes', notes: ['C4', 'E4'], together: true, velocity: 40 }, resolve).notes;
    expect(soft.map((n) => n.velocity)).toEqual([40, 40]);
    const usual = soundNotes({ kind: 'chords', chords: ['C'] }, resolve).notes;
    const loud = soundNotes({ kind: 'chords', chords: ['C'], velocity: 110 }, resolve).notes;
    expect(loud.map((n) => n.midi)).toEqual(usual.map((n) => n.midi));
    expect(loud.filter((n) => n.hand === 'R').every((n) => n.velocity === 110)).toBe(true);
    expect(loud.find((n) => n.hand === 'L')?.velocity).toBe(114);
    expect(usual.find((n) => n.hand === 'R')?.velocity).toBeLessThan(110);
    // Clamped to the MIDI range.
    expect(soundNotes({ kind: 'chords', chords: ['C'], velocity: 500 }, resolve).notes.every((n) => n.velocity === 127)).toBe(true);
    expect(soundNotes({ kind: 'notes', notes: ['C4'], velocity: -3 }, resolve).notes[0].velocity).toBe(1);
  });

  it('a sequence can go from soft to loud', () => {
    const { notes } = soundNotes({
      kind: 'sequence',
      parts: [{ kind: 'chords', chords: ['C'], velocity: 38 }, { kind: 'chords', chords: ['C'], velocity: 112 }],
    }, resolve);
    const first = notes.filter((n) => n.startBeat === 0 && n.hand === 'R');
    const second = notes.filter((n) => n.startBeat > 0 && n.hand === 'R');
    expect(first.every((n) => n.velocity === 38)).toBe(true);
    expect(second.every((n) => n.velocity === 112)).toBe(true);
  });

  it('blur lets every chord ring to the end of the part (a pedal held straight through)', () => {
    const clean = soundNotes({ kind: 'chords', chords: ['C', 'G'], beats: 3 }, resolve).notes;
    const blurred = soundNotes({ kind: 'chords', chords: ['C', 'G'], beats: 3, blur: true }, resolve).notes;
    expect(clean.every((n) => n.beats === 3)).toBe(true);
    expect(blurred.filter((n) => n.startBeat === 0).every((n) => n.beats === 6)).toBe(true);
    expect(blurred.filter((n) => n.startBeat === 3).every((n) => n.beats === 3)).toBe(true);
    expect(blurred.map((n) => [n.midi, n.startBeat])).toEqual(clean.map((n) => [n.midi, n.startBeat]));
  });
});
