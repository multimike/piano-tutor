import { describe, it, expect, vi, afterEach } from 'vitest';
import { arrange, buildSteps } from '../core/patterns';
import { chartFromSymbols } from '../core/theory';
import type { Arrangement, NoteEvent } from '../core/types';
import type { BackingOptions, BackingTrackPart } from './audioEngine';
import { BackingRun, START_LEAD_SEC, type BackingSink } from './backingScheduler';
import { importSongFromMidi, reduceReference } from '../midi/midiFile';
import { CHRISTMAS_SONGS } from '../core/carols';
import {
  BAND_BUDGET,
  REST_BUDGET,
  REST_GAIN,
  restGains,
  restPlaysBass,
  BAND_GAIN,
  GUIDE_GAIN,
  PLAYER_LEVEL,
  SINGER_BUDGET,
  SINGER_GAIN,
  bandBassEnd,
  bandPlaysBass,
  heardLevel,
  importedGains,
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

type Opts = Pick<BackingOptions, 'arrangement' | 'hands' | 'parts' | 'styleId' | 'countIn' | 'tracks' | 'leadIn'>;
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

// ─── Imported band / singer tracks ──────────────────────────────────────────

const note = (midi: number, startBeat: number, beats: number, velocity = 80): NoteEvent => ({ midi, startBeat, beats, hand: 'R', velocity });
const track = (part: BackingTrackPart['part'], sound: BackingTrackPart['sound'], notes: NoteEvent[], gain = 1): BackingTrackPart => ({ part, sound, gain, notes });

describe('buildBackingTimeline: imported tracks', () => {
  it('band and singer notes land on their beats, unchanged, with their instrument and scaled gain', () => {
    const tracks = [
      track('band', 'pad', [note(48, 0, 4, 70), note(52, 4, 4, 60)], 0.8),
      track('singer', 'voice', [note(67, 1.5, 0.5, 90), note(69, 2, 2, 100)], 0.5),
    ];
    // Swing style: generated parts are swung, imported notes must NOT be (1.5 stays 1.5).
    const t = tl({ arrangement: axisWhole(), parts: NONE, styleId: 'swing', tracks });
    const band = notesOf(t.events, 'band');
    expect(band.map((n) => [n.midi, n.beat, n.beats, n.velocity, n.instrument])).toEqual([
      [48, 0, 4, 70, 'pad'],
      [52, 4, 4, 60, 'pad'],
    ]);
    expect(band.every((n) => n.gain === 0.8 * BAND_GAIN)).toBe(true);
    const singer = notesOf(t.events, 'singer');
    expect(singer.map((n) => [n.midi, n.beat, n.beats, n.velocity, n.instrument])).toEqual([
      [67, 1.5, 0.5, 90, 'voice'],
      [69, 2, 2, 100, 'voice'],
    ]);
    expect(singer.every((n) => n.gain === 0.5 * SINGER_GAIN)).toBe(true);
  });

  it('base gains keep the imported tracks under the learner (accompaniment / monitor at 1)', () => {
    expect(BAND_GAIN).toBeGreaterThan(0);
    expect(BAND_GAIN).toBeLessThanOrEqual(0.6);
    expect(SINGER_GAIN).toBeGreaterThan(0);
    expect(SINGER_GAIN).toBeLessThanOrEqual(0.7);
    // A mix level above 1 is clamped, so a track can never exceed its base gain.
    const t = tl({ arrangement: axisWhole(), tracks: [track('singer', 'voice', [note(67, 0, 1)], 5)] });
    expect(notesOf(t.events, 'singer')[0].gain).toBe(SINGER_GAIN);
  });

  it('gain 0 (or negative / NaN) → no events', () => {
    const notes = [note(60, 0, 1), note(62, 1, 1)];
    for (const gain of [0, -1, Number.NaN]) {
      const t = tl({ arrangement: axisWhole(), tracks: [track('band', 'piano', notes, gain), track('singer', 'voice', notes, gain)] });
      expect(t.events).toEqual([]);
    }
  });

  it('notes are clipped to the pass: before 0 / at or after totalBeats dropped, lengths cut at totalBeats', () => {
    const t = tl({
      arrangement: axisWhole(), // 16 beats
      tracks: [track('band', 'bass', [note(40, -1, 2), note(41, 14, 4), note(42, 15.5, 0.25), note(43, 16, 1), note(44, 20, 1)])],
    });
    const band = notesOf(t.events, 'band');
    expect(band.map((n) => [n.midi, n.beat, n.beats])).toEqual([[41, 14, 2], [42, 15.5, 0.25]]);
    expect(t.events.every((e) => e.beat >= 0 && e.beat < t.totalBeats)).toBe(true);
  });

  it('generated bass is skipped only while an audible band bass track plays', () => {
    const bassLine = [note(36, 0, 4), note(43, 4, 4)];
    const run = (tracks?: BackingTrackPart[]) => notesOf(tl({ arrangement: axisWhole(), hands: 'left', parts: { ...NONE, bass: true }, tracks }).events, 'bass');
    expect(run()).toHaveLength(4);
    const fullBass = [note(36, 0, 4), note(43, 4, 4), note(45, 8, 4), note(41, 12, 4)];
    expect(run([track('band', 'bass', fullBass)])).toEqual([]);
    expect(run([track('band', 'bass', bassLine, 0)])).toHaveLength(4); // muted band bass: keep ours
    expect(run([track('band', 'bass', [])])).toHaveLength(4); // empty track: nothing to replace it
    expect(run([track('band', 'pad', bassLine)])).toHaveLength(4);
    expect(run([track('singer', 'bass', bassLine)])).toHaveLength(4);
    expect(bandPlaysBass([track('band', 'piano', bassLine), track('band', 'bass', bassLine, 0.3)])).toBe(true);
    expect(bandPlaysBass(undefined)).toBe(false);
  });

  it('a band bass that stops early hands the rest of the pass back to the generated bass', () => {
    // Regression: the band's bass covers bars 1–2 of 4 (it drops out, or the band was cut at import).
    const run = (tracks?: BackingTrackPart[]) =>
      notesOf(tl({ arrangement: axisWhole(), hands: 'left', parts: { ...NONE, bass: true }, tracks }).events, 'bass');
    expect(run([track('band', 'bass', [note(36, 0, 4), note(43, 4, 3.5)])]).map((n) => n.beat)).toEqual([8, 12]);
    expect(bandBassEnd([track('band', 'bass', [note(36, 0, 4), note(43, 4, 3.5)])], 4)).toBe(8);
    expect(bandBassEnd([track('band', 'bass', [note(36, 0, 4)], 0)], 4)).toBe(0); // muted: no band bass
    expect(bandBassEnd([track('band', 'pad', [note(36, 0, 16)])], 4)).toBe(0);
  });

  it('a full band (chords on several tracks + bass) stays under the learner\'s note at full mix', () => {
    // Regression: Pads and Strings re-strike sustained 4-note chords every bar, plus a band bass and a
    // singer, all at 100 %. Per-note gains used to add up to ~4× a learner's note.
    const chord = (root: number, bar: number) => [0, 4, 7, 12].map((i) => note(root + i, bar * 4, 4));
    const pads = [0, 1, 2, 3].flatMap((b) => chord([48, 55, 57, 53][b], b));
    const strings = [0, 1, 2, 3].flatMap((b) => chord([60, 67, 69, 65][b], b));
    const bass = [0, 1, 2, 3].map((b) => note([36, 43, 45, 41][b], b * 4, 4));
    const singer = [note(72, 0, 8), note(74, 8, 2), note(76, 8, 4)]; // even a two-note harmony
    const tracks = [track('band', 'pad', pads), track('band', 'pad', strings), track('band', 'bass', bass), track('singer', 'voice', singer)];
    const t = tl({ arrangement: axisWhole(), tracks });
    const heardAt = (part: NoteEv['part'], beat: number) =>
      notesOf(t.events, part)
        .filter((n) => n.beat <= beat && beat < n.beat + n.beats)
        .reduce((sum, n) => sum + heardLevel(n.instrument) * n.gain, 0);
    for (let b = 0; b < 16; b += 0.25) {
      expect(heardAt('band', b)).toBeLessThanOrEqual(BAND_BUDGET + 1e-12);
      expect(heardAt('singer', b)).toBeLessThanOrEqual(SINGER_BUDGET + 1e-12);
      expect(heardAt('band', b) + heardAt('singer', b)).toBeLessThan(PLAYER_LEVEL);
    }
    expect(BAND_BUDGET + SINGER_BUDGET).toBeLessThan(PLAYER_LEVEL);
    // A lone note keeps its full gain; the mix level still scales everything.
    const lone = tl({ arrangement: axisWhole(), tracks: [track('band', 'pad', [note(48, 0, 4)], 0.7)] });
    expect(notesOf(lone.events, 'band')[0].gain).toBeCloseTo(0.7 * BAND_GAIN, 12);
    const half = tl({ arrangement: axisWhole(), tracks: tracks.map((x) => ({ ...x, gain: 0.5 })) });
    const full = notesOf(t.events, 'band').map((n) => n.gain);
    notesOf(half.events, 'band').forEach((n, i) => expect(n.gain).toBeCloseTo(full[i] * 0.5, 12));
  });

  it('importedGains: a long note spanning many changes takes the busiest moment', () => {
    const notes = [
      { beat: 0, beats: 100, weight: 1, level: 1 },
      ...Array.from({ length: 50 }, (_, i) => ({ beat: i * 2, beats: 1, weight: 1, level: 1 })),
      { beat: 40, beats: 1, weight: 1, level: 1 },
    ];
    const g = importedGains(notes, 1, 1);
    expect(g[0]).toBeCloseTo(1 / 3, 12); // at beat 40 three notes sound together
    expect(g[1]).toBeCloseTo(1 / 2, 12);
    expect(g[21]).toBeCloseTo(1 / 3, 12);
    expect(importedGains([], 1, 1)).toEqual([]);
    expect(importedGains([{ beat: 3, beats: 0, weight: 2, level: 1 }], 1, 1)).toEqual([0.5]);
  });

  it('drums are unchanged by a band bass track', () => {
    const base = tl({ arrangement: axisWhole(), parts: { ...NONE, drums: true }, styleId: 'pulse' });
    const withBand = tl({ arrangement: axisWhole(), parts: { ...NONE, drums: true }, styleId: 'pulse', tracks: [track('band', 'bass', [note(36, 0, 4)])] });
    expect(withBand.events.filter((e) => e.type === 'drum')).toEqual(base.events);
  });

  it('events stay sorted by beat with every part and both kinds of track', () => {
    const tracks = [
      track('band', 'pad', [note(55, 13.25, 2), note(48, 0.1, 8), note(50, 7.75, 1)]),
      track('singer', 'voice', [note(72, 9.9, 1), note(71, 0, 0.5), note(74, 3.33, 1)], 0.4),
    ];
    const t = tl({ arrangement: axisWhole(), hands: 'right', parts: ALL, styleId: 'swing', tracks });
    for (let i = 1; i < t.events.length; i++) expect(t.events[i].beat).toBeGreaterThanOrEqual(t.events[i - 1].beat);
    expect(notesOf(t.events, 'band')).toHaveLength(3);
    expect(notesOf(t.events, 'singer')).toHaveLength(3);
  });
});

describe('buildBackingTimeline: a pickup before beat 0 (a carol tune)', () => {
  const we = CHRISTMAS_SONGS.find((x) => x.id === 'carol-we-wish')!;
  const tree = CHRISTMAS_SONGS.find((x) => x.id === 'carol-christmas-tree')!;
  const carolTl = (song: typeof we, o: Partial<Opts> = {}) =>
    tl({ arrangement: arrange(song.chart, song.defaultStyleId), parts: { ...NONE, click: true }, tracks: [track('singer', 'voice', song.backingTracks![0].notes, 0.8)], ...o });

  it('with the count-in: the pickup is sung at its negative beats, the clicks unchanged, the run starts a bar early', () => {
    const t = carolTl(we);
    expect(t.countIn.map((e) => [e.beat, e.type === 'drum' && e.drum])).toEqual([[-3, 'clickAccent'], [-2, 'click'], [-1, 'click']]);
    expect(t.pickup.map((e) => [e.type, e.type === 'note' && e.part, e.beat, e.type === 'note' && e.midi, e.type === 'note' && e.beats])).toEqual([
      ['note', 'singer', -1, 67, 1],
    ]);
    expect(t.leadBeats).toBe(3);
    expect(t.events.every((e) => e.beat >= 0 && e.beat < t.totalBeats)).toBe(true);
    // O Christmas Tree: the G3 eighth on the last half-beat of the count-in.
    const tt = carolTl(tree);
    expect(tt.pickup.map((e) => [e.beat, e.type === 'note' && e.midi])).toEqual([[-0.5, 55]]);
    expect(tt.countIn.map((e) => e.beat)).toEqual([-3, -2, -1]);
  });

  it('with countIn off: no pickup, the run starts on beat 0', () => {
    const t = carolTl(we, { countIn: false });
    expect(t.countIn).toEqual([]);
    expect(t.pickup).toEqual([]);
    expect(t.leadBeats).toBe(0);
    expect(t.events.every((e) => e.beat >= 0)).toBe(true);
  });

  it('a lead-in without a count-in (Listen): the pickup alone, from its first whole beat', () => {
    const t = carolTl(tree, { countIn: false, leadIn: true });
    expect(t.countIn).toEqual([]);
    expect(t.pickup.map((e) => e.beat)).toEqual([-0.5]);
    expect(t.leadBeats).toBe(1);
    expect(carolTl(we, { countIn: false, leadIn: true }).leadBeats).toBe(1);
    // Nothing to lead in with: the run starts on beat 0 as before.
    expect(tl({ arrangement: axisWhole(), countIn: false, leadIn: true }).leadBeats).toBe(0);
  });

  it('the pickup back into bar 1 is in the pass itself, so every loop has it', () => {
    const t = carolTl(tree);
    const singer = notesOf(t.events, 'singer');
    const end = tree.chart.totalBeats; // whole 48-beat passes (one per verse)
    expect(singer.slice(-2).map((n) => [n.midi, n.beat, n.beats])).toEqual([[60, end - 2, 1.5], [55, end - 0.5, 0.5]]);
    const w = notesOf(carolTl(we).events, 'singer');
    const passes = we.chart.totalBeats / 24;
    expect(w.filter((n) => n.midi === 67 && n.beat % 24 === 23).map((n) => n.beat)).toEqual(Array.from({ length: passes }, (_, k) => 24 * k + 23));
  });

  it('a pickup more than a bar early is left out', () => {
    const t = tl({ arrangement: axisWhole(), tracks: [track('singer', 'voice', [note(60, -5, 1), note(62, -1, 1), note(64, 0, 1)])] });
    expect(t.pickup.map((e) => e.beat)).toEqual([-1]);
    expect(notesOf(t.events, 'singer').map((n) => n.beat)).toEqual([0]);
  });
});

describe('imported tracks follow the session tempo (BackingRun)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('after setBpm, track notes stay on the same clock times as the drums on their beats', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
    const tracks = [track('singer', 'voice', Array.from({ length: 16 }, (_, b) => note(60, b, 1))), track('band', 'pad', [note(48, 8, 8)])];
    const t = tl({ arrangement: axisWhole(), parts: { ...NONE, click: true }, countIn: false, tracks });
    const played: { e: TimelineEvent; when: number; spb: number }[] = [];
    const sink: BackingSink = {
      clock: () => performance.now() / 1000,
      perfNow: () => performance.now(),
      toPerfMs: (x) => x * 1000,
      play: (e, when, spb) => {
        played.push({ e, when, spb });
        return { end: when + 10, kill: () => undefined };
      },
    };
    const t0 = sink.clock();
    const run = new BackingRun(sink, t, { bpm: 60, loop: false });
    run.start();
    vi.advanceTimersByTime(100 + 2000); // beat 2 at 60 bpm
    run.setBpm(120);
    vi.advanceTimersByTime(20_000);
    expect(run.isStopped()).toBe(true);

    const singer = played.filter((p) => p.e.type === 'note' && p.e.part === 'singer');
    const clicks = played.filter((p) => p.e.type === 'drum' && p.e.part === 'click');
    expect(singer).toHaveLength(16);
    // Each singer note sounds exactly with the click of its beat, before and after the change.
    for (const s of singer) {
      const c = clicks.find((x) => x.e.beat === s.e.beat)!;
      expect(s.when).toBeCloseTo(c.when, 9);
    }
    // Before the change: 1 s per beat; well after it: 0.5 s per beat (and durations scale too).
    expect(singer[1].when - singer[0].when).toBeCloseTo(1, 9);
    expect(singer[0].when).toBeCloseTo(t0 + START_LEAD_SEC, 9);
    expect(singer[10].when - singer[9].when).toBeCloseTo(0.5, 9);
    expect(singer[10].spb).toBe(0.5);
    const pad = played.find((p) => p.e.type === 'note' && p.e.part === 'band')!;
    expect(pad.when).toBeCloseTo(clicks.find((x) => x.e.beat === 8)!.when, 9);
    expect(pad.spb).toBe(0.5);
  });
});

// ─── The rest of an imported part (what the level leaves out) ───────────────

// node:fs without @types/node: import through a variable specifier and type it locally.
interface FsLike {
  readFileSync(path: URL): Uint8Array;
}
const fsModule = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsModule)) as FsLike;
/** The project's own generated chord accompaniment (single piano track, split into hands by pitch). */
const ballad = importSongFromMidi(fs.readFileSync(new URL('../../prototype/out/someone_you_loved_Db_level3.mid', import.meta.url)), { title: 'Ballad' });

describe('buildBackingTimeline: the rest of an imported part', () => {
  const key = (x: { hand?: string; midi: number; beat: number }): string => `${x.midi}@${x.beat}`;
  const refKeys = (notes: NoteEvent[]): string[] => notes.map((x) => key({ midi: x.midi, beat: x.startBeat })).sort();

  it('plays every left-out note on its beat, on the piano, below the learner', () => {
    for (const level of [1, 2] as const) {
      const a = reduceReference(ballad, level);
      const t = tl({ arrangement: a, parts: { ...NONE, rest: true } });
      const rest = notesOf(t.events, 'rest');
      expect(rest.map((x) => key(x)).sort()).toEqual(refKeys(a.backingNotes!));
      expect(rest.every((x) => x.instrument === 'piano' && x.gain > 0 && x.gain <= REST_GAIN && x.gain < 1)).toBe(true);
      const first = a.backingNotes![0];
      expect(rest[0]).toMatchObject({ beat: first.startBeat, beats: first.beats, midi: first.midi, velocity: first.velocity });
    }
  });

  it('is on by default, off with parts.rest = false, and absent at the full part', () => {
    const a1 = reduceReference(ballad, 1);
    expect(notesOf(tl({ arrangement: a1, parts: NONE }).events, 'rest').length).toBe(a1.backingNotes!.length);
    expect(notesOf(tl({ arrangement: a1, parts: { ...NONE, rest: false } }).events, 'rest')).toEqual([]);
    expect(notesOf(tl({ arrangement: reduceReference(ballad, 3), parts: NONE }).events, 'rest')).toEqual([]);
  });

  it('notes sounding together share a budget under one learner note', () => {
    const gains = restGains([{ beat: 0, beats: 2 }, { beat: 0, beats: 2 }, { beat: 0, beats: 2 }, { beat: 4, beats: 1 }]);
    expect(gains[3]).toBeCloseTo(REST_GAIN);
    const sum = gains.slice(0, 3).reduce((x, y) => x + y, 0) * heardLevel('piano');
    expect(sum).toBeLessThanOrEqual(REST_BUDGET + 1e-9);
    expect(REST_BUDGET).toBeLessThan(PLAYER_LEVEL);
  });

  it('leaves the generated bass out while the rest holds the real left hand', () => {
    const bassParts = { ...NONE, bass: true };
    for (const level of [1, 2] as const) {
      const a = reduceReference(ballad, level);
      expect(restPlaysBass(a, bassParts)).toBe(true);
      expect(notesOf(tl({ arrangement: a, parts: bassParts }).events, 'bass')).toEqual([]);
      // With the rest turned off, the generated bass is back.
      expect(notesOf(tl({ arrangement: a, parts: { ...bassParts, rest: false } }).events, 'bass').length).toBeGreaterThan(0);
    }
    expect(notesOf(tl({ arrangement: reduceReference(ballad, 3), parts: bassParts }).events, 'bass').length).toBeGreaterThan(0);
    // A rest of right-hand notes only (e.g. a part with no left hand) keeps the generated bass.
    expect(restPlaysBass({ backingNotes: [{ midi: 72, startBeat: 0, beats: 1, hand: 'R', velocity: 80 }] }, bassParts)).toBe(false);
  });

  it('with hands = right, the app plays the left hand once: kept LH as accompaniment, the rest as rest', () => {
    const ref = ballad.reference!;
    for (const level of [1, 2, 3] as const) {
      const a = reduceReference(ballad, level);
      const t = tl({ arrangement: a, hands: 'right', parts: { ...NONE, accompaniment: true, bass: true } });
      const app = [...notesOf(t.events, 'accompaniment'), ...notesOf(t.events, 'rest')];
      const learner = a.steps.flatMap((st) => st.notes.filter((x) => x.hand === 'R'));
      const heard = [...app.map((x) => key(x)), ...learner.map((x) => key({ midi: x.midi, beat: x.startBeat }))].sort();
      expect(heard).toEqual(refKeys(ref));
      // The generated bass never doubles the real one when the app has the real LH.
      if (level < 3) expect(notesOf(t.events, 'bass')).toEqual([]);
    }
  });
});
