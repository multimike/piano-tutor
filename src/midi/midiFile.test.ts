import { describe, it, expect } from 'vitest';
import type { ChordChart, NoteEvent, Song } from '../core/types';
import { chartSymbols, chordSymbol } from '../core/theory';
import {
  beatsPerBarFor,
  chooseSplitPoint,
  detectChordChart,
  handsFromParts,
  importSongFromMidi,
  parseMidiFile,
  quantiseNotes,
  assignStepBacking,
  reduceReference,
  writeMidiFile,
  type RefLevel,
} from './midiFile';
import { buildSteps } from '../core/patterns';

// node:fs without @types/node: import through a variable specifier and type it locally.
interface FsLike {
  readFileSync(path: URL): Uint8Array;
}
const fsModule = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsModule)) as FsLike;

function fixture(name: string): Uint8Array {
  return fs.readFileSync(new URL(`../../prototype/out/${name}`, import.meta.url));
}

// ─── Small SMF builder for hand-made test files ─────────────────────────────

function vlq(v: number): number[] {
  const out = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return out;
}

function chunk(id: string, body: number[]): number[] {
  const len = body.length;
  return [...[...id].map((c) => c.charCodeAt(0)), (len >>> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff, ...body];
}

function smf(format: number, tpq: number, tracks: number[][]): Uint8Array {
  const header = chunk('MThd', [0, format, 0, tracks.length, (tpq >> 8) & 0xff, tpq & 0xff]);
  return new Uint8Array([...header, ...tracks.flatMap((t) => chunk('MTrk', t))]);
}

const EOT = [0, 0xff, 0x2f, 0];

function n(midi: number, startBeat: number, beats: number, velocity = 80, hand: 'L' | 'R' = midi >= 60 ? 'R' : 'L'): NoteEvent {
  return { midi, startBeat, beats, velocity, hand };
}

// ─── Parser ─────────────────────────────────────────────────────────────────

describe('parseMidiFile', () => {
  it('parses the prototype fixture (Db, level 1)', () => {
    const p = parseMidiFile(fixture('someone_you_loved_Db_level1.mid'));
    expect(p.format).toBe(0);
    expect(p.ticksPerQuarter).toBe(480);
    expect(p.bpm).toBeCloseTo(110, 2);
    expect(p.timeSignature).toEqual([4, 4]);
    expect(p.keySignature).toBeUndefined();
    expect(p.tracks).toHaveLength(1);
    expect(p.tracks[0].channel).toBe(1);
    const notes = p.tracks[0].notes;
    // 16 bars × (2 LH + 3 RH) whole notes
    expect(notes).toHaveLength(80);
    const first = notes.filter((x) => x.startBeat === 0).map((x) => x.midi);
    expect(first).toEqual([37, 49, 56, 61, 65]); // Db2 Db3 | Ab3 Db4 F4
    expect(notes.every((x) => x.beats === 4)).toBe(true);
    const bar2 = notes.filter((x) => x.startBeat === 4).map((x) => x.midi);
    expect(bar2).toEqual([30, 42, 58, 61, 66]); // Gb1 Gb2 | Bb3 Db4 Gb4
    expect(notes.find((x) => x.midi === 37)!.velocity).toBe(70);
    expect(notes.find((x) => x.midi === 65)!.velocity).toBe(62);
    // provisional hands by middle C
    expect(notes.find((x) => x.midi === 56)!.hand).toBe('L');
    expect(notes.find((x) => x.midi === 61)!.hand).toBe('R');
  });

  it('parses level 2 and 3 fixture rhythms', () => {
    const l2 = parseMidiFile(fixture('someone_you_loved_Db_level2.mid')).tracks[0].notes;
    expect(l2).toHaveLength(16 * (2 + 4 * 3));
    const rh = l2.filter((x) => x.midi >= 56);
    expect(rh[0].beats).toBeCloseTo(440 / 480, 9);
    const l3 = parseMidiFile(fixture('someone_you_loved_Db_level3.mid')).tracks[0].notes;
    // per bar: LH 2 + 2, RH 5 onsets × 3
    expect(l3).toHaveLength(16 * (4 + 15));
    const push = l3.filter((x) => x.startBeat === 3.5).map((x) => x.midi);
    expect(push).toEqual([56, 61, 65]);
  });

  it('parses the C fixture', () => {
    const p = parseMidiFile(fixture('someone_you_loved_C_level1.mid'));
    expect(p.tracks[0].notes.filter((x) => x.startBeat === 0).map((x) => x.midi)).toEqual([36, 48, 55, 60, 64]);
  });

  it('handles running status, note-on velocity 0 as note-off, meta and sysex', () => {
    const track = [
      0, 0xff, 0x03, 5, ...[...'Piano'].map((c) => c.charCodeAt(0)), // track name
      0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, // 500000 us → 120 bpm
      0, 0xff, 0x58, 4, 3, 2, 24, 8, // 3/4
      0, 0xff, 0x59, 2, 0xfd, 1, // 3 flats, minor
      0, 0xf0, 3, 0x7e, 0x7f, 0xf7, // sysex
      0, 0x91, 60, 100, // note on ch2
      0, 64, 90, // running status note on
      ...vlq(480), 60, 0, // running status note-on vel 0 = off (C4 1 beat)
      0, 0xf7, 2, 0x01, 0x02, // escape sysex
      ...vlq(480), 0x81, 64, 0, // explicit note off ch2 (E4 2 beats)
      ...EOT,
    ];
    const p = parseMidiFile(smf(0, 480, [track]));
    expect(p.bpm).toBe(120);
    expect(p.timeSignature).toEqual([3, 4]);
    expect(p.keySignature).toEqual({ sharpsFlats: -3, minor: true });
    expect(p.tracks).toHaveLength(1);
    expect(p.tracks[0].name).toBe('Piano');
    expect(p.tracks[0].channel).toBe(2);
    expect(p.tracks[0].notes).toEqual([
      { midi: 60, startBeat: 0, beats: 1, hand: 'R', velocity: 100 },
      { midi: 64, startBeat: 0, beats: 2, hand: 'R', velocity: 90 },
    ]);
  });

  it('matches overlapping same-note on/offs FIFO', () => {
    const track = [
      0, 0x90, 60, 50, // A on at 0
      ...vlq(240), 0x90, 60, 70, // B on at 0.5
      ...vlq(240), 0x80, 60, 0, // off at 1 → closes A
      ...vlq(480), 0x80, 60, 0, // off at 2 → closes B
      ...EOT,
    ];
    const notes = parseMidiFile(smf(0, 480, [track])).tracks[0].notes;
    expect(notes).toEqual([
      { midi: 60, startBeat: 0, beats: 1, hand: 'R', velocity: 50 },
      { midi: 60, startBeat: 0.5, beats: 1.5, hand: 'R', velocity: 70 },
    ]);
  });

  it('closes unterminated notes at track end', () => {
    const track = [0, 0x90, 48, 80, ...vlq(960), 0x90, 52, 80, ...vlq(960), 0x80, 52, 0, ...vlq(480), 0xff, 0x2f, 0];
    const notes = parseMidiFile(smf(0, 480, [track])).tracks[0].notes;
    expect(notes).toEqual([
      { midi: 48, startBeat: 0, beats: 5, hand: 'L', velocity: 80 },
      { midi: 52, startBeat: 2, beats: 2, hand: 'L', velocity: 80 },
    ]);
  });

  it('survives a truncated track (keeps notes read so far)', () => {
    const track = [0, 0x90, 60, 80, ...vlq(480), 0x80, 60, 0, 0, 0x90, 62];
    const bytes = smf(0, 480, [track]);
    const notes = parseMidiFile(bytes).tracks[0].notes;
    expect(notes[0]).toEqual({ midi: 60, startBeat: 0, beats: 1, hand: 'R', velocity: 80 });
  });

  it('type 1: keeps conductor track, excludes drum track, defaults tempo/time signature', () => {
    const conductor = [0, 0xff, 0x03, 4, ...[...'Cond'].map((c) => c.charCodeAt(0)), ...EOT];
    const piano = [0, 0x90, 60, 80, ...vlq(480), 0x80, 60, 0, ...EOT];
    const drums = [0, 0x99, 36, 100, ...vlq(120), 0x89, 36, 0, ...EOT];
    const p = parseMidiFile(smf(1, 96, [conductor, piano, drums]));
    expect(p.format).toBe(1);
    expect(p.bpm).toBe(120);
    expect(p.timeSignature).toEqual([4, 4]);
    expect(p.tracks).toHaveLength(2);
    expect(p.tracks[0]).toEqual({ name: 'Cond', channel: null, program: null, notes: [] });
    expect(p.tracks[1].channel).toBe(1);
    expect(p.tracks[1].notes).toEqual([{ midi: 60, startBeat: 0, beats: 5, hand: 'R', velocity: 80 }]);
  });

  it('splits a multi-channel track by channel and drops channel 10', () => {
    const track = [
      0, 0xff, 0x03, 3, 0x41, 0x6c, 0x6c, // "All"
      0, 0x90, 40, 80,
      0, 0x91, 72, 80,
      0, 0x99, 42, 80,
      ...vlq(480), 0x80, 40, 0,
      0, 0x81, 72, 0,
      0, 0x89, 42, 0,
      ...EOT,
    ];
    const p = parseMidiFile(smf(0, 480, [track]));
    expect(p.tracks.map((t) => [t.name, t.channel, t.notes.map((x) => x.midi)])).toEqual([
      ['All (ch 1)', 1, [40]],
      ['All (ch 2)', 2, [72]],
    ]);
  });

  it('tolerates a RIFF/RMID wrapper and unknown chunks', () => {
    const inner = smf(0, 480, [[0, 0x90, 60, 80, ...vlq(480), 0x80, 60, 0, ...EOT]]);
    const junk = chunk('XFIH', [1, 2, 3]);
    const wrapped = new Uint8Array([...[...'RIFF'].map((c) => c.charCodeAt(0)), 0, 0, 0, 0, ...inner.slice(0, 14), ...junk, ...inner.slice(14)]);
    const p = parseMidiFile(wrapped.buffer);
    expect(p.tracks[0].notes).toHaveLength(1);
  });

  it('converts SMPTE division using the tempo', () => {
    // -25 fps, 40 ticks/frame = 1000 ticks/s; 120 bpm → 500 ticks per quarter
    const track = [0, 0x90, 60, 80, ...vlq(1000), 0x80, 60, 0, ...EOT];
    const bytes = smf(0, 0, [track]);
    bytes[12] = 0xe7;
    bytes[13] = 40;
    const p = parseMidiFile(bytes);
    expect(p.ticksPerQuarter).toBe(500);
    expect(p.tracks[0].notes[0].beats).toBe(2);
  });

  it('rejects non-MIDI data', () => {
    expect(() => parseMidiFile(new Uint8Array([1, 2, 3, 4]))).toThrow(/MIDI/);
  });

  it('only reports the first tempo (tempo changes do not move beats)', () => {
    const track = [
      0, 0xff, 0x51, 3, 0x09, 0x27, 0xc0, // 600000 → 100 bpm
      0, 0x90, 60, 80,
      ...vlq(480), 0xff, 0x51, 3, 0x07, 0xa1, 0x20, // → 120
      0, 0x80, 60, 0,
      0, 0x90, 62, 80, ...vlq(480), 0x80, 62, 0,
      ...EOT,
    ];
    const p = parseMidiFile(smf(0, 480, [track]));
    expect(p.bpm).toBe(100);
    expect(p.tracks[0].notes.map((x) => [x.midi, x.startBeat, x.beats])).toEqual([
      [60, 0, 1],
      [62, 1, 1],
    ]);
  });
});

// ─── Writer ─────────────────────────────────────────────────────────────────

describe('writeMidiFile', () => {
  it('writes a type-0 file with tempo, time signature and piano program', () => {
    const bytes = writeMidiFile([n(60, 0, 1)], 90, 3);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('MThd');
    expect([...bytes.slice(8, 14)]).toEqual([0, 0, 0, 1, 0x01, 0xe0]);
    expect(String.fromCharCode(...bytes.slice(14, 18))).toBe('MTrk');
    const body = [...bytes.slice(22)];
    expect(body.slice(0, 7)).toEqual([0, 0xff, 0x51, 3, 0x0a, 0x2c, 0x2b]); // 666667 us
    expect(body.slice(7, 15)).toEqual([0, 0xff, 0x58, 4, 3, 2, 24, 8]);
    expect(body.slice(15, 18)).toEqual([0, 0xc0, 0]);
    expect(body.slice(-4)).toEqual([0, 0xff, 0x2f, 0]);
    const p = parseMidiFile(bytes);
    expect(p.format).toBe(0);
    expect(p.bpm).toBe(90);
    expect(p.timeSignature).toEqual([3, 4]);
  });

  it('roundtrips notes (write → parse)', () => {
    const notes: NoteEvent[] = [
      n(36, 0, 4, 70),
      n(64, 0, 0.5, 90),
      n(67, 0.5, 0.25, 100),
      n(60, 1, 1, 50),
      n(60, 2, 1, 55), // repeated note immediately after
      n(72, 3.75, 2.25, 127),
    ];
    const p = parseMidiFile(writeMidiFile(notes, 110, 4, 480));
    expect(p.bpm).toBeCloseTo(110, 2);
    const sorted = [...notes].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
    expect(p.tracks[0].notes).toEqual(sorted);
  });

  it('roundtrips the prototype fixture', () => {
    const orig = parseMidiFile(fixture('someone_you_loved_Db_level3.mid'));
    const again = parseMidiFile(writeMidiFile(orig.tracks[0].notes, orig.bpm, 4));
    expect(again.tracks[0].notes).toEqual(orig.tracks[0].notes);
    expect(again.bpm).toBeCloseTo(110, 2);
  });

  it('clamps out-of-range values and handles odd meters', () => {
    const p = parseMidiFile(writeMidiFile([n(130, -1, 0, 200), n(-5, 1, 1, 0)], -5, 1.5, 96));
    expect(p.bpm).toBe(120);
    expect(p.timeSignature).toEqual([3, 8]);
    expect(p.ticksPerQuarter).toBe(96);
    expect(p.tracks[0].notes).toEqual([
      { midi: 127, startBeat: 0, beats: 1 / 96, hand: 'R', velocity: 127 },
      { midi: 0, startBeat: 1, beats: 1, hand: 'L', velocity: 1 },
    ]);
  });

  it('writes an empty but valid file', () => {
    const p = parseMidiFile(writeMidiFile([], 100));
    expect(p.tracks).toEqual([{ name: '', channel: null, program: null, notes: [] }]);
  });

  it('encodes long deltas as multi-byte VLQs', () => {
    const p = parseMidiFile(writeMidiFile([n(60, 1000, 300)], 120));
    expect(p.tracks[0].notes[0]).toMatchObject({ startBeat: 1000, beats: 300 });
  });
});

// ─── Helpers ────────────────────────────────────────────────────────────────

describe('quantiseNotes', () => {
  it('snaps near-grid timings to 1/16 and leaves rubato alone', () => {
    const q = quantiseNotes([n(60, 0.98, 1.03), n(62, 1.4, 0.2), n(64, 2.333, 0.334)]);
    expect(q[0]).toMatchObject({ startBeat: 1, beats: 1 });
    expect(q[1].startBeat).toBeCloseTo(1.4, 9); // 0.15 from the 1/16 grid, not a triplet: kept
    expect(q[2].startBeat).toBeCloseTo(7 / 3, 6); // triplet grid
  });
  it('never makes notes shorter than a 16th unless they already were', () => {
    const q = quantiseNotes([n(60, 1.01, 0.05), n(62, 0, 0.2)]);
    expect(q[0].startBeat).toBe(1);
    expect(q[0].beats).toBeGreaterThanOrEqual(0.05 - 1e-9);
    expect(q[0].beats).toBeLessThan(0.25);
    expect(q[1].beats).toBe(0.25); // end 0.2 is within tolerance of the 16th grid
  });
});

describe('chooseSplitPoint', () => {
  it('finds the gap between bass and treble clusters (fixture voicings)', () => {
    const notes = [37, 49, 56, 61, 65, 30, 42, 58, 61, 66, 32, 44, 56, 60, 63].map((m) => ({ midi: m }));
    const s = chooseSplitPoint(notes);
    expect(s).toBeGreaterThan(49);
    expect(s).toBeLessThanOrEqual(56);
  });
  it('lets a high LH go to the left hand and a low RH to the right', () => {
    const notes = [62, 64, 65, 74, 76, 79, 81, 79, 77].map((m) => ({ midi: m }));
    const s = chooseSplitPoint(notes);
    expect(s).toBeGreaterThan(65);
    expect(s).toBeLessThanOrEqual(67);
  });
  it('defaults to 60 when there is no two-hand structure', () => {
    expect(chooseSplitPoint([])).toBe(60);
    expect(chooseSplitPoint([60, 62, 64, 65, 67].map((m) => ({ midi: m })))).toBe(60);
  });
  it('stays within 48..67', () => {
    expect(chooseSplitPoint([20, 22, 24, 100, 102, 104].map((m) => ({ midi: m })))).toBeGreaterThanOrEqual(48);
    expect(chooseSplitPoint([20, 22, 24, 100, 102, 104].map((m) => ({ midi: m })))).toBeLessThanOrEqual(67);
  });
});

describe('beatsPerBarFor', () => {
  it('converts time signatures to quarter beats', () => {
    expect(beatsPerBarFor([4, 4])).toBe(4);
    expect(beatsPerBarFor([3, 4])).toBe(3);
    expect(beatsPerBarFor([6, 8])).toBe(3);
    expect(beatsPerBarFor([2, 2])).toBe(4);
  });
});

describe('detectChordChart', () => {
  it('judges chords against the song\'s mode (D minor: C–D–A over C is F6/C, not "no chord")', () => {
    const n = (midi: number, startBeat: number): NoteEvent => ({ midi, startBeat, beats: 4, velocity: 80, hand: 'L' });
    const notes = [n(50, 0), n(53, 0), n(57, 0), n(48, 4), n(50, 4), n(57, 4)];
    const chart = detectChordChart(notes, { key: 'D', mode: 'minor', beatsPerBar: 4, bpm: 90 });
    expect(chart.events.map(e => e.chord)).toEqual([{ root: 2, quality: 'min' }, { root: 5, quality: '6', bass: 0 }]);
  });

  const opts = { key: 'C' as const, mode: 'major' as const, beatsPerBar: 4, bpm: 100 };
  const triad = (ms: number[], start: number, beats: number): NoteEvent[] => ms.map((m) => n(m, start, beats));

  it('detects one chord per bar and merges repeats', () => {
    const notes = [
      ...triad([48, 64, 67, 72], 0, 4),
      ...triad([48, 64, 67, 72], 4, 4), // C again → merged
      ...triad([43, 62, 67, 71], 8, 4),
      ...triad([45, 60, 64, 69], 12, 4),
    ];
    const c = detectChordChart(notes, opts);
    expect(chartSymbols(c)).toEqual(['C', 'G', 'Am']);
    expect(c.events.map((e) => [e.startBeat, e.beats])).toEqual([
      [0, 8],
      [8, 4],
      [12, 4],
    ]);
    expect(c.totalBeats).toBe(16);
  });

  it('extends the previous chord over windows with fewer than 2 pitch classes', () => {
    const notes = [...triad([48, 64, 67], 0, 4), n(72, 4, 4), ...triad([41, 65, 69, 72], 8, 4)];
    const c = detectChordChart(notes, opts);
    expect(chartSymbols(c)).toEqual(['C', 'F']);
    expect(c.events[0].beats).toBe(8);
  });

  it('a leading empty/ambiguous window is absorbed by the first chord', () => {
    const notes = [n(67, 0, 4), ...triad([43, 62, 67, 71], 4, 4)];
    const c = detectChordChart(notes, opts);
    expect(chartSymbols(c)).toEqual(['G']);
    expect(c.events[0]).toMatchObject({ startBeat: 0, beats: 8 });
  });

  it('splits a bar into halves on a real mid-bar change', () => {
    const notes = [...triad([48, 64, 67, 72], 0, 2), ...triad([45, 60, 64, 69], 2, 2), ...triad([41, 65, 69, 72], 4, 4)];
    const c = detectChordChart(notes, opts);
    expect(chartSymbols(c)).toEqual(['C', 'Am', 'F']);
    expect(c.events.map((e) => e.startBeat)).toEqual([0, 2, 4]);
  });

  it('does not split for a bass movement within the same chord', () => {
    const notes = [...triad([48, 64, 67, 72], 0, 2), ...triad([43, 64, 67, 72], 2, 2)];
    const c = detectChordChart(notes, opts);
    expect(c.events).toHaveLength(1);
    expect(chordSymbol(c.events[0].chord)).toBe('C');
  });

  it('ignores short passing notes', () => {
    const notes = [...triad([48, 64, 67], 0, 4), n(74, 1, 0.25), n(77, 1.25, 0.25)];
    expect(chartSymbols(detectChordChart(notes, opts))).toEqual(['C']);
  });

  it('honours a custom window', () => {
    const notes = [...triad([48, 64, 67], 0, 1), ...triad([53, 60, 65, 69], 1, 1)];
    const c = detectChordChart(notes, { ...opts, windowBeats: 1 });
    expect(chartSymbols(c)).toEqual(['C', 'F']);
    expect(c.totalBeats).toBe(4);
  });

  it('falls back to the tonic when nothing is recognisable', () => {
    const c = detectChordChart([n(62, 0, 1)], { ...opts, key: 'A', mode: 'minor' });
    expect(c.events).toEqual([{ chord: { root: 9, quality: 'min' }, startBeat: 0, beats: 4 }]);
  });
});

// ─── Import + reduction ─────────────────────────────────────────────────────

describe('importSongFromMidi', () => {
  for (const level of [1, 2, 3]) {
    it(`imports the Db fixture level ${level}: key, chords, tempo, hands`, () => {
      const song = importSongFromMidi(fixture(`someone_you_loved_Db_level${level}.mid`), { title: 'Loop in Db' });
      expect(song.chart.key).toBe('Db');
      expect(song.chart.mode).toBe('major');
      expect(song.chart.bpm).toBe(110);
      expect(song.chart.beatsPerBar).toBe(4);
      expect(song.chart.totalBeats).toBe(64);
      const syms = chartSymbols(song.chart);
      expect(syms.slice(0, 4)).toEqual(['Db', 'Gb', 'Ab', 'Bbm']);
      expect(syms).toHaveLength(16);
      expect(song.chart.events.every((e, i) => e.startBeat === i * 4 && e.beats === 4)).toBe(true);
      // hands: LH octaves (≤ Db3) left, RH triads (≥ Ab3) right
      const ref = song.reference!;
      expect(ref.filter((x) => x.midi <= 49).every((x) => x.hand === 'L')).toBe(true);
      expect(ref.filter((x) => x.midi >= 56).every((x) => x.hand === 'R')).toBe(true);
      expect(song.source).toBe('imported');
      expect(song.defaultStyleId).toBe('reference');
      expect(song.id).toMatch(/^import-loop-in-db-[0-9a-f]{8}$/);
      expect(song.title).toBe('Loop in Db');
    });
  }

  it('imports the C fixture', () => {
    const song = importSongFromMidi(fixture('someone_you_loved_C_level2.mid'), { title: 'Loop in C', artist: ' Me ' });
    expect(song.chart.key).toBe('C');
    expect(song.chart.mode).toBe('major');
    expect(chartSymbols(song.chart).slice(0, 4)).toEqual(['C', 'F', 'G', 'Am']);
    expect(song.artist).toBe('Me');
  });

  it('respects key/mode overrides and track selection', () => {
    const data = fixture('someone_you_loved_Db_level1.mid');
    const song = importSongFromMidi(data, { title: 'X', key: 'Bb', mode: 'minor' });
    expect(song.chart.key).toBe('Bb');
    expect(song.chart.mode).toBe('minor');
    expect(() => importSongFromMidi(data, { title: 'X', tracks: [5] })).toThrow(/No notes/);
  });

  it('ids are stable for the same file and differ between files', () => {
    const a1 = importSongFromMidi(fixture('someone_you_loved_Db_level1.mid'), { title: 'Song!' });
    const a2 = importSongFromMidi(fixture('someone_you_loved_Db_level1.mid'), { title: 'Song!' });
    const b = importSongFromMidi(fixture('someone_you_loved_Db_level2.mid'), { title: 'Song!' });
    expect(a1.id).toBe(a2.id);
    expect(a1.id).not.toBe(b.id);
    expect(a1.id.startsWith('import-song-')).toBe(true);
  });

  it('uses the time signature for beatsPerBar and a key signature for the mode', () => {
    // A minor arpeggios in 3/4 with a 0-sharps minor key signature → bars of 3 beats.
    const ev: number[] = [0, 0xff, 0x58, 4, 3, 2, 24, 8, 0, 0xff, 0x59, 2, 0, 1];
    const bar = (ms: number[]): number[] => [
      ...ms.flatMap((m) => [0, 0x90, m, 80]),
      ...vlq(1440), 0x80, ms[0], 0,
      ...ms.slice(1).flatMap((m) => [0, 0x80, m, 0]),
    ];
    ev.push(...bar([45, 69, 72, 76]), ...bar([40, 68, 71, 76]), ...bar([45, 69, 72, 76]), ...EOT);
    const song = importSongFromMidi(smf(0, 480, [ev]), { title: 'Waltz' });
    expect(song.chart.beatsPerBar).toBe(3);
    expect(song.chart.key).toBe('A');
    expect(song.chart.mode).toBe('minor');
    expect(chartSymbols(song.chart)).toEqual(['Am', 'E', 'Am']);
    expect(song.chart.totalBeats).toBe(9);
  });
});

describe('reduceReference', () => {
  const songs: Record<string, Song> = {};
  const load = (level: number): Song =>
    (songs[level] ??= importSongFromMidi(fixture(`someone_you_loved_Db_level${level}.mid`), { title: `L${level}` }));
  const key = (x: NoteEvent): string => `${x.hand}:${x.midi}@${x.startBeat}+${x.beats}v${x.velocity}`;
  const sortedKeys = (notes: NoteEvent[]): string[] => notes.map(key).sort();
  const LEVELS: RefLevel[] = [1, 2, 3];

  for (const fileLevel of [1, 2, 3]) {
    it(`every level: the learner's notes + the app's notes are exactly the part (fixture level ${fileLevel})`, () => {
      const song = load(fileLevel);
      const ref = song.reference!;
      for (const level of LEVELS) {
        const a = reduceReference(song, level);
        // No note lost, none doubled.
        expect(sortedKeys([...a.notes, ...(a.backingNotes ?? [])])).toEqual(sortedKeys(ref));
        // The steps hold the learner's notes only.
        expect(sortedKeys(a.steps.flatMap((s) => s.notes))).toEqual(sortedKeys(a.notes));
      }
    });
  }

  it('level 1 is the whole right hand in its real rhythm; the app plays the left hand', () => {
    const song = load(3);
    const ref = song.reference!;
    const a1 = reduceReference(song, 1);
    expect(sortedKeys(a1.notes)).toEqual(sortedKeys(ref.filter((x) => x.hand === 'R')));
    expect(sortedKeys(a1.backingNotes!)).toEqual(sortedKeys(ref.filter((x) => x.hand === 'L')));
    expect(a1.steps[0].notes.map((x) => x.midi)).toEqual([56, 61, 65]); // Ab3 Db4 F4, the whole chord
  });

  it('level 2 adds the bass on each chord change, which the app then does not also play', () => {
    const song = load(3);
    const a2 = reduceReference(song, 2);
    const lh2 = a2.notes.filter((x) => x.hand === 'L');
    expect(lh2.map((x) => x.startBeat)).toEqual(song.chart.events.map((e) => e.startBeat));
    expect(lh2.slice(0, 4).map((x) => x.midi)).toEqual([37, 30, 32, 34]); // Db2 Gb1 Ab1 Bb1
    const kept = new Set(lh2.map((x) => `${x.midi}@${x.startBeat}:${x.hand}`));
    expect(a2.backingNotes!.some((x) => kept.has(`${x.midi}@${x.startBeat}:${x.hand}`))).toBe(false);
    // Bar 1: the learner has Db2 on beat 1; the octave above it and the fifth + octave on beat 3 are the app's.
    expect(a2.backingNotes!.filter((x) => x.startBeat < 4).map((x) => [x.startBeat, x.midi])).toEqual([[0, 49], [2, 44], [2, 49]]);
  });

  it('level 3 is the full part with nothing left for the app', () => {
    const song = load(3);
    const a3 = reduceReference(song, 3);
    expect(a3.notes).toHaveLength(song.reference!.length);
    expect(a3.backingNotes).toBeUndefined();
    expect(a3.steps.every((s) => s.backing === undefined)).toBe(true);
  });

  it('levels share the chart, styleId and length, with distinct ids', () => {
    const song = load(3);
    const all = LEVELS.map((l) => reduceReference(song, l));
    expect(all[0].notes.length).toBeLessThan(all[1].notes.length);
    expect(all[1].notes.length).toBeLessThan(all[2].notes.length);
    for (const a of all) {
      expect(a.styleId).toBe('reference');
      expect(a.chart).toBe(song.chart);
      expect(a.totalBeats).toBe(64);
      expect(a.steps[0].isChordChange).toBe(true);
    }
    expect(all.map((a) => a.level)).toEqual([1, 2, 3]);
    expect(new Set(all.map((a) => a.id)).size).toBe(3);
  });

  it('each step carries the left-out notes of its own window, in order', () => {
    const song = load(3);
    for (const level of [1, 2] as const) {
      const a = reduceReference(song, level);
      const steps = a.steps;
      steps.forEach((s, i) => {
        for (const x of s.backing!) {
          if (i > 0) expect(x.startBeat).toBeGreaterThanOrEqual(s.startBeat - 0.05);
          if (i + 1 < steps.length) expect(x.startBeat).toBeLessThan(steps[i + 1].startBeat - 0.05 + 1e-9);
        }
      });
      expect(steps.flatMap((s) => s.backing!).map(key)).toEqual(a.backingNotes!.map(key));
    }
    // Level 1, bar 1: the LH's Db2+Db3 (beat 1) and Ab2+Db3 (beat 3) each land on the step they start with.
    const a1 = reduceReference(song, 1);
    expect(a1.steps[0].backing!.map((x) => x.midi)).toEqual([37, 49]);
    const beat3 = a1.steps.find((s) => s.startBeat === 2)!;
    expect(beat3.backing!.map((x) => x.midi)).toEqual([44, 49]);
  });

  it('chord-change steps follow the chart', () => {
    const a = reduceReference(load(2), 1);
    const changes = a.steps.filter((s) => s.isChordChange).map((s) => s.startBeat);
    expect(changes).toEqual(load(2).chart.events.map((e) => e.startBeat));
  });

  it('handles a song without reference, and climbs the left hand when there is no right hand', () => {
    const chart: ChordChart = { key: 'C', mode: 'major', beatsPerBar: 4, bpm: 90, events: [{ chord: { root: 0, quality: 'maj' }, startBeat: 0, beats: 4 }], totalBeats: 4 };
    const base: Song = { id: 's', title: 'S', source: 'imported', chart, defaultStyleId: 'reference', tags: [] };
    expect(reduceReference(base, 1).notes).toEqual([]);
    expect(reduceReference(base, 1).backingNotes).toBeUndefined();
    const lhOnly: Song = { ...base, reference: [n(36, 0, 1, 80, 'L'), n(43, 0, 1, 80, 'L'), n(40, 1, 1, 80, 'L')] };
    const l1 = reduceReference(lhOnly, 1);
    expect(l1.notes.map((x) => x.midi)).toEqual([36, 40]);
    expect(l1.backingNotes!.map((x) => x.midi)).toEqual([43]);
    expect(l1.steps[0].backing!.map((x) => x.midi)).toEqual([43]);
    const l2 = reduceReference(lhOnly, 2);
    expect(l2.notes).toHaveLength(3);
    expect(l2.backingNotes).toBeUndefined();
    expect(reduceReference(lhOnly, 3).notes).toHaveLength(3);
  });

  it('two identical notes in the part stay two notes', () => {
    const chart: ChordChart = { key: 'C', mode: 'major', beatsPerBar: 4, bpm: 90, events: [{ chord: { root: 0, quality: 'maj' }, startBeat: 0, beats: 4 }], totalBeats: 4 };
    const song: Song = {
      id: 'd', title: 'D', source: 'imported', chart, defaultStyleId: 'reference', tags: [],
      reference: [n(60, 0, 1, 80, 'R'), n(48, 1, 1, 80, 'L'), n(48, 1, 1, 80, 'L')],
    };
    const a = reduceReference(song, 1);
    expect(a.backingNotes).toHaveLength(2);
  });

  it('does not mutate the song reference', () => {
    const song = load(1);
    const before = JSON.stringify(song.reference);
    const a = reduceReference(song, 3);
    a.notes[0].midi = 0;
    const b = reduceReference(song, 1);
    b.backingNotes![0].midi = 0;
    expect(JSON.stringify(song.reference)).toBe(before);
  });
});

describe('assignStepBacking', () => {
  const chart: ChordChart = { key: 'C', mode: 'major', beatsPerBar: 4, bpm: 90, events: [{ chord: { root: 0, quality: 'maj' }, startBeat: 0, beats: 8 }], totalBeats: 8 };
  const steps = buildSteps([n(60, 1, 1, 80, 'R'), n(62, 3, 1, 80, 'R'), n(64, 5, 1, 80, 'R')], chart);

  it('splits the backing into the windows between steps', () => {
    const before = n(36, 0, 1, 80, 'L');
    const out = assignStepBacking(steps, [before, n(40, 1.5, 1, 80, 'L'), n(43, 2.98, 1, 80, 'L'), n(47, 4, 1, 80, 'L'), n(48, 7, 1, 80, 'L')], 8);
    // Just before a step (within the onset tolerance) → that step; after the last → the last; before
    // the first → the last too, leading into the next pass of the loop (beat 0 + 8).
    expect(out.map((s) => s.backing!.map((x) => x.midi))).toEqual([[40], [43, 47], [48, 36]]);
    expect(out[2].backing!.map((x) => x.startBeat)).toEqual([7, 8]);
    expect(out.map((s) => s.startBeat)).toEqual([1, 3, 5]);
    expect(steps[0].backing).toBeUndefined(); // the input steps are untouched
    expect(before.startBeat).toBe(0); // and so are the notes
  });

  it('a left-hand intro before the first step keeps its rhythm, leading into the next pass', () => {
    // LH plays a bar on its own (beats 0–3), the learner's RH comes in on beat 4; the loop is 12 beats.
    const rhSteps = buildSteps([n(60, 4, 1, 80, 'R'), n(62, 8, 1, 80, 'R')], { ...chart, totalBeats: 12 });
    const intro = [0, 1, 2, 3].map((b) => n(36 + b, b, 1, 80, 'L'));
    const out = assignStepBacking(rhSteps, [...intro, n(48, 4, 1, 80, 'L')], 12);
    // Step 0 only holds the note that starts with it: no cluster of the whole intro.
    expect(out[0].backing!.map((x) => x.startBeat)).toEqual([4]);
    // The intro follows the last step (beat 8) at its real distance: 4, 5, 6 and 7 beats later.
    expect(out[1].backing!.map((x) => x.startBeat - out[1].startBeat)).toEqual([4, 5, 6, 7]);
    expect(out[1].backing!.map((x) => x.midi)).toEqual([36, 37, 38, 39]);
  });

  it('gives every step an array, and no steps stay no steps', () => {
    expect(assignStepBacking(steps, [], 8).map((s) => s.backing)).toEqual([[], [], []]);
    expect(assignStepBacking([], [n(36, 0, 1, 80, 'L')], 8)).toEqual([]);
  });
});

// ─── Pickups and hand parts ─────────────────────────────────────────────────

/** Absolute-tick events → one track chunk body (sorted; note-offs before note-ons at equal ticks). */
function trackFrom(events: { tick: number; bytes: number[] }[], name?: string): number[] {
  const order = (b: number[]): number => ((b[0] & 0xf0) === 0x80 ? 0 : 1);
  const sorted = [...events].sort((a, b) => a.tick - b.tick || order(a.bytes) - order(b.bytes));
  const out: number[] = name ? [0, 0xff, 0x03, name.length, ...[...name].map((c) => c.charCodeAt(0))] : [];
  let last = 0;
  for (const e of sorted) {
    out.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  return [...out, ...EOT];
}

const TPQ = 480;
const noteEv = (midi: number, beat: number, beats: number, ch = 0) => [
  { tick: Math.round(beat * TPQ), bytes: [0x90 | ch, midi, 80] },
  { tick: Math.round((beat + beats) * TPQ), bytes: [0x80 | ch, midi, 0] },
];
const timeSig = (beat: number, num: number, den: number) => ({ tick: beat * TPQ, bytes: [0xff, 0x58, 4, num, Math.log2(den), 24, 8] });

/** C – G – Am – F, one whole-note chord per bar (bass + triad), starting at `from`. */
const CHORDS = [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]];
const progression = (from: number) => CHORDS.flatMap((c, i) => c.flatMap((m) => noteEv(m, from + 4 * i, 4)));

describe('importSongFromMidi: pickups (anacrusis)', () => {
  it('a 1-beat melodic pickup does not shift the chord grid', () => {
    const song = importSongFromMidi(smf(0, TPQ, [trackFrom([...noteEv(67, 0, 1), ...progression(1)])]), { title: 'Up' });
    expect(chartSymbols(song.chart)).toEqual(['C', 'G', 'Am', 'F']);
    // The pickup is padded into a bar of its own: chords change on bar lines.
    expect(song.chart.events.map((e) => e.startBeat)).toEqual([0, 8, 12, 16]);
    expect(song.chart.beatsPerBar).toBe(4);
    expect(song.reference!.find((x) => x.midi === 67 && x.beats === 1)!.startBeat).toBe(3);
    expect(song.notes).toMatch(/1-beat pickup/);
  });

  it('a 2-beat pickup is found too', () => {
    const song = importSongFromMidi(
      smf(0, TPQ, [trackFrom([...noteEv(64, 0, 1), ...noteEv(65, 1, 1), ...progression(2)])]),
      { title: 'Up' },
    );
    expect(chartSymbols(song.chart)).toEqual(['C', 'G', 'Am', 'F']);
    expect(song.chart.events.every((e) => e.startBeat % 4 === 0)).toBe(true);
  });

  it('a pickup written as its own time signature (1/4, then 4/4) keeps 4/4 as the meter', () => {
    const data = smf(0, TPQ, [trackFrom([timeSig(0, 1, 4), timeSig(1, 4, 4), ...noteEv(67, 0, 1), ...progression(1)])]);
    const parsed = parseMidiFile(data);
    expect(parsed.timeSignature).toEqual([4, 4]);
    expect(parsed.pickupBeats).toBe(1);
    expect(parsed.timeSignatures).toEqual([
      { startBeat: 0, timeSignature: [1, 4] },
      { startBeat: 1, timeSignature: [4, 4] },
    ]);
    const song = importSongFromMidi(data, { title: 'Up' });
    expect(song.chart.beatsPerBar).toBe(4);
    expect(chartSymbols(song.chart)).toEqual(['C', 'G', 'Am', 'F']);
    expect(song.chart.events.map((e) => e.startBeat)).toEqual([0, 8, 12, 16]);
  });

  it('songs that start on the downbeat are left alone (also with two chords per bar)', () => {
    const plain = importSongFromMidi(smf(0, TPQ, [trackFrom(progression(0))]), { title: 'Down' });
    expect(plain.chart.events.map((e) => e.startBeat)).toEqual([0, 4, 8, 12]);
    expect(plain.notes).not.toMatch(/pickup/);
    const halves = CHORDS.flatMap((c, i) => c.flatMap((m) => noteEv(m, 2 * i, 2)));
    const two = importSongFromMidi(smf(0, TPQ, [trackFrom([...halves, ...halves.map((e) => ({ ...e, tick: e.tick + 8 * TPQ }))])]), { title: 'Two' });
    expect(two.reference!.find((x) => x.midi === 48)!.startBeat).toBe(0);
    expect(chartSymbols(two.chart)).toEqual(['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F']);
  });

  it('the main meter is the one that covers most of the song', () => {
    const data = smf(0, TPQ, [trackFrom([timeSig(0, 3, 4), timeSig(3, 4, 4), ...progression(3)])]);
    expect(parseMidiFile(data).timeSignature).toEqual([4, 4]);
  });
});

describe('importSongFromMidi: hands from the file\'s parts', () => {
  // Melody C4 D4 E4 F4 G4 F4 E4 D4 with dips to B3/A3; LH broken chord C3-G3-E4 under it.
  const melody = [60, 62, 64, 65, 67, 65, 64, 62, 60, 59, 57, 59, 60, 62, 64, 60];
  const rh = melody.flatMap((m, i) => noteEv(m, i, 1));
  const lh = melody.flatMap((_, i) => noteEv([48, 55, 64, 55][i % 4], i, 1, 1));

  it('two tracks named Right/Left keep their hands (an LH E4 never replaces the melody)', () => {
    const song = importSongFromMidi(smf(1, TPQ, [trackFrom(rh, 'Right'), trackFrom(lh, 'Left')]), { title: 'Hands' });
    const right = song.reference!.filter((x) => x.hand === 'R').map((x) => x.midi);
    expect(right).toEqual(melody);
    const level1 = reduceReference(song, 1).notes.map((x) => x.midi);
    expect(level1).toEqual(melody);
    expect(song.notes).toMatch(/“Right” \(right\) and “Left” \(left\)/);
  });

  it('unnamed upper/lower parts are told apart by their range', () => {
    expect(handsFromParts([{ name: 'Piano', notes: lh.filter((_, i) => i % 2 === 0).map(() => ({ midi: 50 })) }, { name: 'Piano', notes: [{ midi: 64 }] }]))
      .toEqual(['L', 'R']);
    expect(handsFromParts([{ name: 'Treble', notes: [{ midi: 50 }] }, { name: 'Piano', notes: [{ midi: 52 }] }])).toEqual(['R', 'L']);
    // Two parts in the same range, or a single mixed part: the pitch split decides.
    expect(handsFromParts([{ name: 'A', notes: [{ midi: 64 }] }, { name: 'B', notes: [{ midi: 67 }] }])).toBeNull();
    expect(handsFromParts([{ name: 'Piano', notes: [{ midi: 48 }, { midi: 72 }] }])).toBeNull();
  });
});
