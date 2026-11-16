import { describe, expect, it } from 'vitest';
import { CAROL_INFO, CHRISTMAS_SONGS } from './carols';
import { CAROL_TUNES, parseTune, tuneNotes } from './carolTunes';
import { chordAtBeat, chordSymbol, parseNoteName } from './theory';
import { noteStart as at, offChordNotes, trackOverlaps, tuneShapeProblems } from './tuneTestUtils';
import type { NoteEvent, Song } from './types';

const LOWEST = parseNoteName('G3');
const g4 = parseNoteName('G4');
const c5 = parseNoteName('C5');
const HIGHEST = parseNoteName('A5');

/**
 * Non-chord tones on a beat 1 or a chord change, judged normal (each checked against three
 * public-domain scores; the chart stays). Key: `carol@bar:beat` (bar 1-based, beat 0-based).
 * We Wish bar 6 beat 2 (G4 over Am, its 7th) was judged too, but it is not on a beat 1 or a chord
 * change, so the rule below never asks about it.
 */
const JUDGED_NON_CHORD_TONES: Record<string, string> = {
  // F held over from bar 21, resolving to E: a suspension over C.
  'carol-jingle-bells@22:0': 'F5 over C',
  'carol-jingle-bells@30:0': 'F5 over C',
  // Upper neighbour / appoggiatura to D (the bar runs E D D E).
  'carol-jingle-bells@23:0': 'E5 over D7',
  // Appoggiatura over the tonic, resolving to E.
  'carol-christmas-tree@12:0': 'F4 over C',
};

const songOf = (id: string): Song => {
  const s = CHRISTMAS_SONGS.find((x) => x.id === id);
  if (!s) throw new Error(`no carol ${id}`);
  return s;
};
const tuneOf = (s: Song) => parseTune(CAROL_TUNES[s.id], s.chart.beatsPerBar);
const passBeats = (s: Song) => tuneOf(s).bars * s.chart.beatsPerBar;

describe('carol tunes', () => {
  it('every shipped carol has a tune, and every tune belongs to a shipped carol', () => {
    expect(Object.keys(CAROL_TUNES).sort()).toEqual(CHRISTMAS_SONGS.map((s) => s.id).sort());
  });

  it('one pass of each tune covers one pass of its chart, with a pickup only for pickup carols', () => {
    for (const s of CHRISTMAS_SONGS) {
      const t = tuneOf(s);
      const repeats = s.chart.totalBeats / passBeats(s);
      expect(Number.isInteger(repeats) && repeats >= 1, s.id).toBe(true);
      expect(t.pickupBeats > 0, s.id).toBe(CAROL_INFO.find((c) => c.id === s.id)!.pickup);
    }
    const pickup = (id: string) => tuneOf(songOf(id)).notes.filter((n) => n.bar === 0);
    expect(pickup('carol-we-wish')).toEqual([{ pitch: 'G4', bar: 0, beat: 2, beats: 1 }]);
    expect(pickup('carol-christmas-tree')).toEqual([{ pitch: 'G3', bar: 0, beat: 2.5, beats: 0.5 }]);
  });

  it('notes stay inside the pass (the pickup ends on bar 1), in order, never overlapping', () => {
    for (const s of CHRISTMAS_SONGS) expect(tuneShapeProblems(s, CAROL_TUNES[s.id]), s.id).toEqual([]);
  });

  it('stays in a hummable range: G3 to A5', () => {
    for (const s of CHRISTMAS_SONGS) {
      for (const n of tuneOf(s).notes) {
        const midi = parseNoteName(n.pitch);
        expect(midi, `${s.id} ${n.pitch}`).toBeGreaterThanOrEqual(LOWEST);
        expect(midi, `${s.id} ${n.pitch}`).toBeLessThanOrEqual(HIGHEST);
      }
    }
  });

  it('fits the chart: the note on every beat 1 and every chord change is a chord tone, apart from the judged ones', () => {
    const found: string[] = [];
    for (const s of CHRISTMAS_SONGS) {
      for (const { key, what } of offChordNotes(s, CAROL_TUNES[s.id])) {
        expect(JUDGED_NON_CHORD_TONES[key], `${key}: ${what}`).toBeDefined();
        found.push(key);
      }
    }
    // The allow-list stays honest: every entry is still a non-chord tone.
    expect(found.sort()).toEqual(Object.keys(JUDGED_NON_CHORD_TONES).sort());
  });

  it('the chart fixes make bar 9 of O Christmas Tree and bar 15 of Jolly Old fit (A over F, D over Dm)', () => {
    const chordAt = (id: string, bar: number, beat: number) => {
      const s = songOf(id);
      const e = chordAtBeat(s.chart, (bar - 1) * s.chart.beatsPerBar + beat + 1e-6)!.event;
      return chordSymbol(e.chord, s.chart.key);
    };
    expect(chordAt('carol-christmas-tree', 9, 1)).toBe('F');
    expect(chordAt('carol-jolly-old', 15, 0)).toBe('Dm');
  });
});

describe('tuneNotes (the singer track)', () => {
  const track = (id: string): NoteEvent[] => songOf(id).backingTracks![0].notes;

  it('never overlaps itself, pickups and loop ends included', () => {
    for (const s of CHRISTMAS_SONGS) expect(trackOverlaps(track(s.id)), s.id).toEqual([]);
  });

  it('We Wish: pickup in the count-in, then identical passes (one per verse), each ending C5 (2 beats) + the G4 pickup', () => {
    const notes = track('carol-we-wish');
    const passes = CHRISTMAS_SONGS.find((s) => s.id === 'carol-we-wish')!.chart.totalBeats / 24;
    expect(passes).toBeGreaterThanOrEqual(3);
    expect(notes[0]).toMatchObject({ midi: g4, startBeat: -1, beats: 1 });
    const pass = (k: number) => notes.filter((n) => n.startBeat >= 24 * k - 1 && n.startBeat < 24 * k + 23).map((n) => [n.midi, n.startBeat - 24 * k, n.beats]);
    for (let k = 1; k < passes; k++) expect(pass(k)).toEqual(pass(0));
    for (let k = 0; k < passes; k++) {
      const end = 24 * (k + 1);
      expect(notes.filter((n) => n.startBeat >= end - 3 && n.startBeat < end).map((n) => [n.midi, n.startBeat, n.beats])).toEqual([
        [c5, end - 3, 2],
        [g4, end - 1, 1],
      ]);
    }
    expect(notes.at(-1)!.startBeat + notes.at(-1)!.beats).toBe(24 * passes);
  });

  it('O Christmas Tree: G3 eighth in the count-in, and at the end the last C4 is shortened for the G3 back into bar 1', () => {
    const notes = track('carol-christmas-tree');
    const g3 = parseNoteName('G3');
    expect(notes[0]).toMatchObject({ midi: g3, startBeat: -0.5, beats: 0.5 });
    const end = CHRISTMAS_SONGS.find((s) => s.id === 'carol-christmas-tree')!.chart.totalBeats; // whole 48-beat passes
    expect(end % 48).toBe(0);
    expect(notes.slice(-2).map((n) => [n.midi, n.startBeat, n.beats])).toEqual([
      [parseNoteName('C4'), end - 2, 1.5],
      [g3, end - 0.5, 0.5],
    ]);
  });

  it('carols without a pickup are their transcription, note for note, and nothing extra', () => {
    for (const s of CHRISTMAS_SONGS.filter((x) => tuneOf(x).pickupBeats === 0)) {
      const bpb = s.chart.beatsPerBar;
      const passes = s.chart.totalBeats / passBeats(s);
      const want = Array.from({ length: passes }, (_, k) =>
        tuneOf(s).notes.map((n) => [parseNoteName(n.pitch), k * passBeats(s) + at(n, bpb), n.beats]),
      ).flat();
      expect(track(s.id).map((n) => [n.midi, n.startBeat, n.beats]), s.id).toEqual(want);
    }
  });

  it('leans gently on each bar\'s first beat', () => {
    const notes = track('carol-jolly-old');
    const v = (beat: number) => notes.find((n) => n.startBeat === beat)!.velocity;
    expect(v(0)).toBeGreaterThan(v(1));
    expect(Math.abs(v(0) - v(1))).toBeLessThanOrEqual(12);
  });
});

describe('parseTune', () => {
  it('reads notes, rests, default lengths, ties across the bar line and outer bar lines', () => {
    const { notes, pickupBeats, bars } = parseTune({ pickup: 'G3:.5', bars: '| C4 r D4:.5 E4:.5 | F4:3~ | F4:1 E4:.25 D4:.75 r |' }, 3);
    expect(pickupBeats).toBe(0.5);
    expect(bars).toBe(3);
    expect(notes).toEqual([
      { pitch: 'G3', bar: 0, beat: 2.5, beats: 0.5 },
      { pitch: 'C4', bar: 1, beat: 0, beats: 1 },
      { pitch: 'D4', bar: 1, beat: 2, beats: 0.5 },
      { pitch: 'E4', bar: 1, beat: 2.5, beats: 0.5 },
      { pitch: 'F4', bar: 2, beat: 0, beats: 4 },
      { pitch: 'E4', bar: 3, beat: 1, beats: 0.25 },
      { pitch: 'D4', bar: 3, beat: 1.25, beats: 0.75 },
    ]);
  });

  it('throws on a bar of the wrong length, a broken tie, a bad token or a whole-bar pickup', () => {
    expect(() => parseTune({ pickup: '', bars: 'C4 D4' }, 3)).toThrow(/bar 1 has 2 beats/);
    expect(() => parseTune({ pickup: '', bars: 'C4:3~ | D4:3' }, 3)).toThrow(/tie/);
    expect(() => parseTune({ pickup: '', bars: 'C4:3~' }, 3)).toThrow(/tied to nothing/);
    expect(() => parseTune({ pickup: '', bars: 'H4:3' }, 3)).toThrow(/can't read/);
    expect(() => parseTune({ pickup: 'G3:3', bars: 'C4:3' }, 3)).toThrow(/pickup/);
  });

  it('tuneNotes repeats the pickup before every pass and at the loop end', () => {
    const notes = tuneNotes({ pickup: 'G4', bars: 'C5:3 | E5:3' }, 3, 2);
    expect(notes.map((n) => [n.midi, n.startBeat, n.beats])).toEqual([
      [g4, -1, 1], [c5, 0, 3], [parseNoteName('E5'), 3, 2], [g4, 5, 1],
      [c5, 6, 3], [parseNoteName('E5'), 9, 2], [g4, 11, 1],
    ]);
  });
});
