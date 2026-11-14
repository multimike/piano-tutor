import { describe, it, expect } from 'vitest';
import { arrange, buildSteps } from '../core/patterns';
import { chartFromSymbols } from '../core/theory';
import type { Arrangement, NoteEvent } from '../core/types';
import type { BackingOptions } from './audioEngine';
import {
  GUIDE_GAIN,
  bassRegister,
  buildBackingTimeline,
  grooveHitAt,
  lowerBound,
  resolveDrumStyleId,
  swingPosition,
  swungDrumPattern,
  type TimelineEvent,
} from './backingTimeline';

const ALL = { drums: true, bass: true, accompaniment: true, guide: true, click: true };
const NONE = { drums: false, bass: false, accompaniment: false, guide: false, click: false };

function axisWhole(): Arrangement {
  // I–V–vi–IV in C, one bar each.
  return arrange(chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C' }), 'whole');
}

type Opts = Pick<BackingOptions, 'arrangement' | 'hands' | 'parts' | 'styleId' | 'countIn'>;
const tl = (o: Partial<Opts> & { arrangement: Arrangement }) =>
  buildBackingTimeline({ hands: 'both', parts: NONE, styleId: 'whole', ...o });

type NoteEv = Extract<TimelineEvent, { type: 'note' }>;
type DrumEv = Extract<TimelineEvent, { type: 'drum' }>;
const notesOf = (evs: TimelineEvent[], part: NoteEv['part']): NoteEv[] =>
  evs.filter((e): e is NoteEv => e.type === 'note' && e.part === part);
const drumsOf = (evs: TimelineEvent[], drum: DrumEv['drum']): number[] =>
  evs.filter((e): e is DrumEv => e.type === 'drum' && e.drum === drum).map((e) => e.beat);

describe('helpers', () => {
  it('resolveDrumStyleId: reference and unknown fall back to pulse', () => {
    expect(resolveDrumStyleId('reference')).toBe('pulse');
    expect(resolveDrumStyleId('no-such-style')).toBe('pulse');
    expect(resolveDrumStyleId('swing')).toBe('swing');
    expect(resolveDrumStyleId('waltz')).toBe('waltz');
  });

  it('swingPosition moves only offbeat 8ths', () => {
    expect(swingPosition(1.5, 0.66)).toBeCloseTo(1.66);
    expect(swingPosition(0.5, 0.5)).toBe(0.5);
    expect(swingPosition(2, 0.66)).toBe(2);
    expect(swingPosition(0.25, 0.66)).toBe(0.25);
    expect(swingPosition(3.66, 0.66)).toBe(3.66);
  });

  it('bassRegister folds into E1–B2 (28–47) by octaves', () => {
    expect(bassRegister(36)).toBe(36); // C2
    expect(bassRegister(48)).toBe(36); // C3 → C2
    expect(bassRegister(60)).toBe(36); // C4 → C2
    expect(bassRegister(47)).toBe(47); // B2 stays
    expect(bassRegister(26)).toBe(38); // D1 → D2
    expect(bassRegister(28)).toBe(28);
  });

  it('swungDrumPattern: pulse straight, swing unchanged (already swung), 3/4 cut', () => {
    expect(swungDrumPattern('pulse', 4).hat).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(swungDrumPattern('swing', 4).hat).toEqual([0, 1, 1.66, 2, 3, 3.66]);
    const p3 = swungDrumPattern('pulse', 3);
    expect(p3.kick).toEqual([0, 2]);
    expect(p3.snare).toEqual([1]);
    expect(p3.hat).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
    expect(swungDrumPattern('reference', 4)).toEqual(swungDrumPattern('pulse', 4));
  });

  it('grooveHitAt picks the style drum at that bar position', () => {
    expect(grooveHitAt('pulse', 0, 4)).toEqual(['kick']);
    expect(grooveHitAt('pulse', 1, 4)).toEqual(['snare']);
    expect(grooveHitAt('pulse', 5, 4)).toEqual(['snare']); // bar 2, beat 2
    expect(grooveHitAt('pulse', 1.5, 4)).toEqual(['hat']);
    expect(grooveHitAt('whole', 1, 4)).toEqual(['hat']); // hat + rim on 2 → hat wins
    expect(grooveHitAt('swing', 1.66, 4)).toEqual(['hat']);
    expect(grooveHitAt('bossa', 1.5, 4)).toEqual(['kick']);
    expect(grooveHitAt('reference', 2, 4)).toEqual(['kick']);
  });

  it('lowerBound finds the first event at/after a beat', () => {
    const evs: TimelineEvent[] = [0, 1, 1, 2.5].map((beat) => ({ type: 'drum', part: 'drums', beat, drum: 'hat', velocity: 1 }));
    expect(lowerBound(evs, 0)).toBe(0);
    expect(lowerBound(evs, 1)).toBe(1);
    expect(lowerBound(evs, 1.1)).toBe(3);
    expect(lowerBound(evs, 3)).toBe(4);
  });
});

describe('buildBackingTimeline', () => {
  it('events are sorted and inside one pass', () => {
    const t = tl({ arrangement: axisWhole(), hands: 'right', parts: ALL, styleId: 'pulse' });
    expect(t.totalBeats).toBe(16);
    expect(t.beatsPerBar).toBe(4);
    for (let i = 1; i < t.events.length; i++) expect(t.events[i].beat).toBeGreaterThanOrEqual(t.events[i - 1].beat);
    expect(t.events.every((e) => e.beat >= 0 && e.beat < 16)).toBe(true);
  });

  it('count-in: one bar of clicks before beat 0, accent first; none when countIn=false', () => {
    const t = tl({ arrangement: axisWhole() });
    expect(t.countIn.map((e) => e.beat)).toEqual([-4, -3, -2, -1]);
    expect(t.countIn.map((e) => (e.type === 'drum' ? e.drum : ''))).toEqual(['clickAccent', 'click', 'click', 'click']);
    expect(tl({ arrangement: axisWhole(), countIn: false }).countIn).toEqual([]);
  });

  it('drums: pulse pattern on every bar', () => {
    const t = tl({ arrangement: axisWhole(), parts: { ...NONE, drums: true }, styleId: 'pulse' });
    expect(drumsOf(t.events, 'kick')).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(drumsOf(t.events, 'snare')).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    expect(drumsOf(t.events, 'hat')).toHaveLength(32);
    expect(t.events.every((e) => e.type === 'drum' && e.part === 'drums')).toBe(true);
  });

  it("drums: 'reference' uses pulse; swing hats follow the swung offbeats", () => {
    const ref = tl({ arrangement: axisWhole(), parts: { ...NONE, drums: true }, styleId: 'reference' });
    expect(ref.drumStyleId).toBe('pulse');
    expect(drumsOf(ref.events, 'snare')).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    const sw = tl({ arrangement: axisWhole(), parts: { ...NONE, drums: true }, styleId: 'swing' });
    expect(drumsOf(sw.events, 'hat').slice(0, 6)).toEqual([0, 1, 1.66, 2, 3, 3.66]);
    // Offbeat hats are softer than on-beat hats.
    const hats = sw.events.filter((e): e is DrumEv => e.type === 'drum' && e.drum === 'hat');
    expect(hats.find((h) => h.beat === 1.66)!.velocity).toBeLessThan(hats.find((h) => h.beat === 1)!.velocity);
  });

  it('drums: a 4/4 style on a 3/4 chart is cut to 3-beat bars', () => {
    const chart = chartFromSymbols(['C', 'F'], { key: 'C', beatsPerBar: 3 });
    const a = arrange(chart, 'whole');
    const t = tl({ arrangement: a, parts: { ...NONE, drums: true }, styleId: 'pulse' });
    expect(t.beatsPerBar).toBe(3);
    expect(drumsOf(t.events, 'kick')).toEqual([0, 2, 3, 5]);
    expect(drumsOf(t.events, 'snare')).toEqual([1, 4]);
    expect(t.countIn.map((e) => e.beat)).toEqual([-3, -2, -1]);
  });

  it('click: every beat, accent on beat 1', () => {
    const t = tl({ arrangement: axisWhole(), parts: { ...NONE, click: true } });
    expect(drumsOf(t.events, 'clickAccent')).toEqual([0, 4, 8, 12]);
    expect(drumsOf(t.events, 'click')).toEqual([1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15]);
  });

  it('hands=right: app plays the LH (accompaniment), bass doubles the LH line, guide = RH quietly', () => {
    const t = tl({ arrangement: axisWhole(), hands: 'right', parts: ALL });
    const acc = notesOf(t.events, 'accompaniment');
    expect(acc.map((n) => [n.midi, n.beat])).toEqual([
      [36, 0], [48, 0], [43, 4], [55, 4], [45, 8], [57, 8], [41, 12], [53, 12],
    ]);
    expect(acc.every((n) => n.instrument === 'piano' && n.gain === 1)).toBe(true);
    const bass = notesOf(t.events, 'bass');
    expect(bass.map((n) => [n.midi, n.beat, n.beats])).toEqual([[36, 0, 4], [43, 4, 4], [45, 8, 4], [41, 12, 4]]);
    expect(bass.every((n) => n.instrument === 'bass')).toBe(true);
    const guide = notesOf(t.events, 'guide');
    expect(guide.map((n) => n.midi)).toEqual([60, 64, 67, 59, 62, 67, 60, 64, 69, 60, 65, 69]);
    expect(guide.every((n) => n.gain === GUIDE_GAIN && GUIDE_GAIN < 0.5)).toBe(true);
  });

  it('hands=left: app plays the RH, bass = lowest LH note per chord (C2 G2 A2 F2)', () => {
    const t = tl({ arrangement: axisWhole(), hands: 'left', parts: ALL });
    expect(notesOf(t.events, 'accompaniment').map((n) => n.midi)).toEqual([60, 64, 67, 59, 62, 67, 60, 64, 69, 60, 65, 69]);
    expect(notesOf(t.events, 'bass').map((n) => [n.midi, n.beat])).toEqual([[36, 0], [43, 4], [45, 8], [41, 12]]);
    expect(notesOf(t.events, 'guide').map((n) => n.midi)).toEqual([36, 48, 43, 55, 45, 57, 41, 53]);
  });

  it('hands=both: no accompaniment, guide = everything', () => {
    const a = axisWhole();
    const t = tl({ arrangement: a, hands: 'both', parts: ALL });
    expect(notesOf(t.events, 'accompaniment')).toEqual([]);
    expect(notesOf(t.events, 'guide')).toHaveLength(a.notes.length);
    expect(notesOf(t.events, 'bass')).toHaveLength(4);
  });

  it('parts off → nothing', () => {
    const t = tl({ arrangement: axisWhole(), hands: 'left', parts: NONE });
    expect(t.events).toEqual([]);
  });

  it('bass is re-struck on each bar of a long chord and follows slash basses (G/B → B2)', () => {
    const a = arrange(chartFromSymbols(['C', 'G/B', 'Am', 'F'], { key: 'C', barsPerChord: 2 }), 'pulse');
    const t = tl({ arrangement: a, hands: 'both', parts: { ...NONE, bass: true } });
    const bass = notesOf(t.events, 'bass');
    // Default LH floor is C2 (36, lowest key of a 61-key keyboard): B and A sit in the C2 octave.
    expect(bass.map((n) => [n.midi, n.beat])).toEqual([
      [36, 0], [36, 4], [47, 8], [47, 12], [45, 16], [45, 20], [41, 24], [41, 28],
    ]);
    expect(bass[0].velocity).toBeGreaterThan(bass[1].velocity);
    // Each note ends a hair before the re-strike.
    expect(bass.every((n) => n.beats < 4 && n.beats > 3.9)).toBe(true);
  });

  it('bass falls back to the chord bass when an event has no LH notes', () => {
    const chart = chartFromSymbols(['C', 'G/B'], { key: 'C' });
    const notes: NoteEvent[] = [
      { midi: 64, startBeat: 0, beats: 4, hand: 'R', velocity: 70 },
      { midi: 62, startBeat: 4, beats: 4, hand: 'R', velocity: 70 },
    ];
    const a: Arrangement = { id: 'x', title: 'x', chart, styleId: 'reference', level: 1, notes, steps: buildSteps(notes, chart), totalBeats: 8 };
    const t = tl({ arrangement: a, hands: 'right', parts: { ...NONE, bass: true } });
    // App does not play the LH here (accompaniment off) → per-event bass from the chord: C2, B2.
    expect(notesOf(t.events, 'bass').map((n) => [n.midi, n.beat])).toEqual([[36, 0], [47, 4]]);
  });

  it('empty arrangement does not throw', () => {
    const chart = { key: 'C' as const, mode: 'major' as const, beatsPerBar: 4, bpm: 90, events: [], totalBeats: 0 };
    const a: Arrangement = { id: 'e', title: 'e', chart, styleId: 'whole', level: 1, notes: [], steps: [], totalBeats: 0 };
    const t = tl({ arrangement: a, parts: ALL });
    expect(t.events).toEqual([]);
    expect(t.totalBeats).toBe(0);
  });
});
