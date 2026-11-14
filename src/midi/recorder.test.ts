import { describe, it, expect, vi, afterEach } from 'vitest';
import type { NoteInput, Recording } from '../core/types';
import { SessionRecorder, recordingToMidi } from './recorder';
import { parseMidiFile } from './midiFile';

const on = (midi: number, timeMs: number, velocity = 80): NoteInput => ({ type: 'on', midi, velocity, timeMs, source: 'midi' });
const off = (midi: number, timeMs: number): NoteInput => ({ type: 'off', midi, velocity: 0, timeMs, source: 'midi' });

afterEach(() => {
  vi.useRealTimers();
});

describe('SessionRecorder', () => {
  it('records on/off pairs relative to start', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-01T10:00:00.000Z'));
    const r = new SessionRecorder('p1', 'song1', 100);
    expect(r.isRecording()).toBe(false);
    r.start(1000);
    expect(r.isRecording()).toBe(true);
    r.record(on(60, 1100, 90));
    r.record(on(64, 1100, 70));
    r.record(off(60, 1600));
    r.record(off(64, 1700));
    const rec = r.stop(2000)!;
    expect(r.isRecording()).toBe(false);
    expect(rec.profileId).toBe('p1');
    expect(rec.songId).toBe('song1');
    expect(rec.bpm).toBe(100);
    expect(rec.createdAt).toBe('2026-03-01T10:00:00.000Z');
    expect(typeof rec.id).toBe('string');
    expect(rec.id.length).toBeGreaterThan(0);
    expect(rec.notes).toEqual([
      { midi: 60, velocity: 90, startMs: 100, durMs: 500 },
      { midi: 64, velocity: 70, startMs: 100, durMs: 600 },
    ]);
  });

  it('honours the sustain pedal: keys released under the pedal sound until pedal up', () => {
    const r = new SessionRecorder('p', 's', 120);
    r.sustain(true, 900); // pedal already down before recording starts
    r.start(1000);
    r.record(on(48, 1000));
    r.record(off(48, 1200)); // released under the pedal
    r.sustain(false, 1500); // ends here
    r.record(on(60, 1600));
    r.sustain(true, 1650);
    r.record(off(60, 1700)); // held by the pedal…
    r.record(on(60, 1900)); // …until the same key is struck again
    r.record(off(60, 2000));
    r.record(on(64, 2000));
    r.sustain(false, 2400); // 64 still held by the finger: stays open
    r.record(off(64, 2600));
    r.record(on(67, 2700));
    r.sustain(true, 2750);
    r.record(off(67, 2800));
    const rec = r.stop(3000)!; // still sounding under the pedal at stop
    expect(rec.notes).toEqual([
      { midi: 48, velocity: 80, startMs: 0, durMs: 500 },
      { midi: 60, velocity: 80, startMs: 600, durMs: 300 },
      { midi: 60, velocity: 80, startMs: 900, durMs: 500 }, // released at 2000 under the pedal, up at 2400
      { midi: 64, velocity: 80, startMs: 1000, durMs: 600 },
      { midi: 67, velocity: 80, startMs: 1700, durMs: 300 },
    ]);
  });

  it('closes unterminated notes at stop', () => {
    const r = new SessionRecorder('p', 's', 120);
    r.start(0);
    r.record(on(48, 200));
    expect(r.stop(1200)!.notes).toEqual([{ midi: 48, velocity: 80, startMs: 200, durMs: 1000 }]);
  });

  it('treats note-on with velocity 0 as note-off and matches repeated notes FIFO', () => {
    const r = new SessionRecorder('p', 's', 120);
    r.start(0);
    r.record(on(60, 0, 50));
    r.record(on(60, 100, 60)); // re-strike while held (e.g. sustain / double input)
    r.record(on(60, 300, 0)); // closes the first
    r.record(off(60, 500)); // closes the second
    expect(r.stop(1000)!.notes).toEqual([
      { midi: 60, velocity: 50, startMs: 0, durMs: 300 },
      { midi: 60, velocity: 60, startMs: 100, durMs: 400 },
    ]);
  });

  it('returns null when nothing was played, and ignores stray offs', () => {
    const r = new SessionRecorder('p', 's', 120);
    r.start(0);
    r.record(off(60, 10));
    expect(r.stop(100)).toBeNull();
    expect(r.isRecording()).toBe(false);
  });

  it('ignores input when not recording and stop() without start()', () => {
    const r = new SessionRecorder('p', 's', 120);
    r.record(on(60, 0));
    expect(r.stop(10)).toBeNull();
    r.start(100);
    r.record(on(62, 150));
    r.stop(200);
    r.record(on(64, 300));
    expect(r.stop(400)).toBeNull();
  });

  it('restarting discards the previous take and clamps early events to 0', () => {
    const r = new SessionRecorder('p', 's', 120);
    r.start(0);
    r.record(on(60, 10));
    r.start(1000);
    r.record(on(62, 990)); // slightly before start (input latency)
    r.record(off(62, 1500));
    r.record(off(60, 1500)); // belongs to the discarded take: ignored
    expect(r.stop(2000)!.notes).toEqual([{ midi: 62, velocity: 80, startMs: 0, durMs: 500 }]);
  });

  it('records every input source and sorts notes by time', () => {
    const r = new SessionRecorder('p', 's', 120);
    r.start(0);
    r.record({ type: 'on', midi: 67, velocity: 100, timeMs: 300, source: 'keyboard' });
    r.record({ type: 'on', midi: 55, velocity: 100, timeMs: 100, source: 'screen' });
    const rec = r.stop(400)!;
    expect(rec.notes.map((x) => x.midi)).toEqual([55, 67]);
  });

  it('falls back to 120 bpm for invalid tempo', () => {
    const r = new SessionRecorder('p', 's', 0);
    r.start(0);
    r.record(on(60, 0));
    expect(r.stop(10)!.bpm).toBe(120);
  });

  it('gives each recording a distinct id', () => {
    const ids = new Set<string>();
    const r = new SessionRecorder('p', 's', 120);
    for (let i = 0; i < 5; i++) {
      r.start(0);
      r.record(on(60, 0));
      ids.add(r.stop(10)!.id);
    }
    expect(ids.size).toBe(5);
  });
});

describe('recordingToMidi', () => {
  const rec: Recording = {
    id: 'r',
    profileId: 'p',
    songId: 's',
    createdAt: '2026-01-01T00:00:00.000Z',
    bpm: 120, // 500 ms per beat
    notes: [
      { midi: 48, velocity: 70, startMs: 0, durMs: 2000 },
      { midi: 64, velocity: 90, startMs: 500, durMs: 250 },
      { midi: 67, velocity: 100, startMs: 1000, durMs: 0 },
    ],
  };

  it('converts ms to beats via rec.bpm', () => {
    const p = parseMidiFile(recordingToMidi(rec));
    expect(p.format).toBe(0);
    expect(p.bpm).toBe(120);
    const notes = p.tracks[0].notes;
    expect(notes.map((x) => [x.midi, x.startBeat, x.beats, x.velocity])).toEqual([
      [48, 0, 4, 70],
      [64, 1, 0.5, 90],
      [67, 2, 1 / 480, 100], // zero-length → 1 tick
    ]);
  });

  it('uses the recording tempo for both timing and the tempo meta', () => {
    const p = parseMidiFile(recordingToMidi({ ...rec, bpm: 60, notes: [{ midi: 60, velocity: 80, startMs: 3000, durMs: 1500 }] }));
    expect(p.bpm).toBe(60);
    expect(p.tracks[0].notes[0]).toMatchObject({ startBeat: 3, beats: 1.5 });
  });

  it('roundtrips a recorder take', () => {
    const r = new SessionRecorder('p', 's', 90);
    r.start(0);
    const beatMs = 60000 / 90;
    r.record(on(60, 0));
    r.record(off(60, beatMs));
    r.record(on(62, beatMs));
    r.record(off(62, 2 * beatMs));
    const p = parseMidiFile(recordingToMidi(r.stop(3 * beatMs)!));
    expect(p.tracks[0].notes.map((x) => [x.midi, x.startBeat, x.beats])).toEqual([
      [60, 0, 1],
      [62, 1, 1],
    ]);
  });
});
