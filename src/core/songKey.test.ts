import { describe, expect, it } from 'vitest';
import { findSong } from './curriculum';
import { chartSymbols, chartFromSymbols } from './theory';
import { chosenKey, keyChoiceApplies, keyRangeOf, keyShift, songInKey, type KeyRange } from './songKey';
import type { NoteEvent, Song } from './types';

const FULL: KeyRange = { lowest: 21, highest: 108 };

const note = (midi: number, startBeat = 0): NoteEvent => ({ midi, startBeat, beats: 1, hand: 'R', velocity: 80 });

function importedSong(reference: number[], over: Partial<Song> = {}): Song {
  return {
    id: 'import-mine-abc',
    title: 'Mine',
    source: 'imported',
    chart: chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', beatsPerBar: 4, bpm: 100 }),
    defaultStyleId: 'reference',
    reference: reference.map((m, i) => note(m, i)),
    backingTracks: [
      { name: 'Band', role: 'backing', sound: 'bass', notes: [note(36), note(43, 2)] },
      { name: 'Voice', role: 'singer', sound: 'voice', notes: [note(72, -1), note(76)] },
    ],
    tags: ['imported'],
    ...over,
  };
}

const tune = (s: Song): NoteEvent[] => s.backingTracks!.find(t => t.name === 'Tune')!.notes;

describe('songInKey: identity', () => {
  it('returns the very same song for no key, the written key, a jam or an exercise', () => {
    const carol = findSong('carol-jingle-bells')!;
    expect(songInKey(carol, undefined, FULL)).toBe(carol);
    expect(songInKey(carol, 'C', FULL)).toBe(carol);
    const jam = findSong('jam-pop-axis--G--pulse')!;
    expect(songInKey(jam, 'D', FULL)).toBe(jam);
    const exercise = findSong('course-fs-first-play-along--pr1')!;
    expect(songInKey(exercise, 'G', FULL)).toBe(exercise);
    expect(keyChoiceApplies('carol-jingle-bells')).toBe(true);
    expect(keyChoiceApplies('jam-pop-axis--G--pulse')).toBe(false);
    expect(keyChoiceApplies('course-fs-first-play-along--pr1')).toBe(false);
    expect(chosenKey(carol, 'C')).toBeUndefined();
    expect(chosenKey(carol, 'G')).toBe('G');
  });
});

describe('songInKey: chart-only songs', () => {
  it('moves the chart (same id, title, style; mode kept) and leaves the written song alone', () => {
    const prog = findSong('prog-pop-axis')!;
    const g = songInKey(prog, 'G', FULL);
    expect(g).not.toBe(prog);
    expect({ id: g.id, title: g.title, style: g.defaultStyleId, progressionId: g.progressionId })
      .toEqual({ id: prog.id, title: prog.title, style: prog.defaultStyleId, progressionId: prog.progressionId });
    expect(g.chart.key).toBe('G');
    expect(g.chart.mode).toBe(prog.chart.mode);
    expect([...new Set(chartSymbols(g.chart))]).toEqual(['G', 'D', 'Em', 'C']);
    expect(prog.chart.key).toBe('C');
    expect(g.reference).toBeUndefined();
  });

  it("re-spells text that names the written key's chords (a prog-* loop, Someone You Loved)", () => {
    const g = songInKey(findSong('prog-pop-axis')!, 'G', FULL);
    expect(g.notes).toMatch(/in G major/);
    expect(g.notes).toMatch(/Your chords: G – D – Em – C/);
    const syl = findSong('someone-you-loved-chords')!;
    expect(syl.notes).toMatch(/^This is only the chord loop \(Db – Gb – Ab – Bbm, one chord per bar\).*in Db major\./);
    const c = songInKey(syl, 'C', FULL);
    expect(c.notes).toMatch(/\(C – F – G – Am, one chord per bar\)/);
    expect(c.notes).toMatch(/moved from Db major to C major/);
    expect(c.notes).not.toMatch(/Db – Gb/);
  });

  it("a carol's tune (pickup included) moves the smaller way with the chart, down on a tritone", () => {
    const carol = findSong('carol-we-wish')!;
    const written = tune(carol);
    expect(written.some(n => n.startBeat < 0)).toBe(true); // the pickup, sung with the count-in
    const cases: [Parameters<typeof songInKey>[1], number][] = [['G', -5], ['F', 5], ['D', 2], ['Bb', -2], ['Gb', -6]];
    for (const [key, s] of cases) {
      const moved = songInKey(carol, key, FULL);
      expect(moved.chart.key).toBe(key);
      expect(tune(moved).map(n => n.midi)).toEqual(written.map(n => n.midi + s));
      expect(tune(moved).map(n => n.startBeat)).toEqual(written.map(n => n.startBeat));
      expect(keyShift(carol, key!, FULL)).toBe(s);
    }
    // The keyboard range never decides for a chart-only song.
    expect(keyShift(carol, 'G', { lowest: 60, highest: 62 })).toBe(-5);
  });
});

describe('songInKey: imported and recorded songs', () => {
  it('moves the reference and every track by one interval, the way that keeps the part on the keyboard', () => {
    // C → D: up 2 or down 10. Up puts 107 at 109, off an 88-key piano; down keeps everything on it.
    const song = importedSong([100, 104, 107]);
    const d = songInKey(song, 'D', FULL);
    expect(d.reference!.map(n => n.midi)).toEqual([90, 94, 97]);
    expect(d.backingTracks!.map(t => t.notes.map(n => n.midi))).toEqual([[26, 33], [62, 66]]);
    expect(d.backingTracks![1].notes[0].startBeat).toBe(-1); // a pickup stays a pickup
    expect(d.chart.key).toBe('D');
    expect(d.id).toBe(song.id);
    // The stored song is untouched.
    expect(song.reference!.map(n => n.midi)).toEqual([100, 104, 107]);
  });

  it('a short keyboard decides the other way too', () => {
    // C → Bb: down 2 or up 10. A 61-key keyboard (36–96) only holds the low part going up.
    const song = importedSong([36, 38, 40]);
    expect(keyShift(song, 'Bb', { lowest: 36, highest: 96 })).toBe(10);
    expect(songInKey(song, 'Bb', { lowest: 36, highest: 96 }).reference!.map(n => n.midi)).toEqual([46, 48, 50]);
  });

  it('then the lit keys, then the smaller move (down on a tritone)', () => {
    const song = importedSong([60, 64, 67]);
    // Both ways fit the piano; the lit range (48–72) only holds the part going down 5 (G = C + 7).
    expect(keyShift(song, 'G', { ...FULL, litLowest: 48, litHighest: 72 })).toBe(-5);
    expect(keyShift(song, 'G', { ...FULL, litLowest: 60, litHighest: 84 })).toBe(7);
    // Everything fits: the smaller move.
    expect(keyShift(song, 'G', FULL)).toBe(-5);
    expect(keyShift(song, 'E', FULL)).toBe(4);
    expect(keyShift(song, 'Gb', FULL)).toBe(-6);
  });

  it('a recorded snippet moves its notes the same way', () => {
    const snippet = importedSong([60, 62], { id: 'snippet-x-1', source: 'recorded', backingTracks: undefined });
    const moved = songInKey(snippet, 'A', FULL);
    expect(moved.reference!.map(n => n.midi)).toEqual([57, 59]);
    expect(moved.backingTracks).toBeUndefined();
    expect(moved.chart.key).toBe('A');
  });

  it('notes never leave MIDI 0–127 (folded by an octave)', () => {
    const song = importedSong([60], { backingTracks: [{ name: 'Low', role: 'backing', sound: 'bass', notes: [note(1)] }] });
    const moved = songInKey(song, 'Bb', FULL); // down 2
    expect(moved.backingTracks![0].notes[0].midi).toBe(11);
  });

  it("re-spells an imported song's split note where its hands now divide", () => {
    const notes = 'Imported from MIDI: 3 notes, hands split at C4, 1 beat pickup before bar 1.';
    const song = importedSong([100, 104, 107], { notes });
    // C → D goes down 10 here (see above), so the split moves from C4 to D3.
    expect(songInKey(song, 'D', FULL).notes).toBe('Imported from MIDI: 3 notes, hands split at D3, 1 beat pickup before bar 1.');
    expect(songInKey(importedSong([60, 64, 67], { notes }), 'Eb', FULL).notes).toContain('hands split at Eb4,');
    expect(songInKey(song, 'C', FULL).notes).toBe(notes);
  });
});

describe('keyRangeOf', () => {
  it('uses the lit range only while the lights are on', () => {
    const lights = { enabled: false, channel: 1, velocity: 1, muteChannel: true, lowest: 36, highest: 96, blinkMs: 400 };
    expect(keyRangeOf({ keyboardLowest: 21, keyboardHighest: 108, lights })).toEqual({ lowest: 21, highest: 108 });
    expect(keyRangeOf({ keyboardLowest: 21, keyboardHighest: 108, lights: { ...lights, enabled: true } }))
      .toEqual({ lowest: 21, highest: 108, litLowest: 36, litHighest: 96 });
  });
});
