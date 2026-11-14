/** Records every practice session's notes (so learners can hear "Day 1 vs today"). */
import type { NoteEvent, NoteInput, RecordedNote, Recording } from '../core/types';
import { writeMidiFile } from './midiFile';

function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Session recorder. Times in RecordedNote are ms relative to `start(nowMs)` (events earlier than
 * the start clamp to 0). Inputs from every source are recorded. Repeated note-ons of a key that is
 * still held are matched FIFO with their note-offs; a note-on with velocity 0 counts as a note-off;
 * a note-off without a matching note-on is ignored. Events while not recording are ignored.
 * Calling start() again discards anything recorded so far and restarts.
 */
export class SessionRecorder {
  private readonly profileId: string;
  private readonly songId: string;
  private readonly bpm: number;
  private recording = false;
  private startMs = 0;
  private createdAt = '';
  private notes: RecordedNote[] = [];
  private open = new Map<number, { startMs: number; velocity: number }[]>();

  constructor(profileId: string, songId: string, bpm: number) {
    this.profileId = profileId;
    this.songId = songId;
    this.bpm = bpm > 0 && Number.isFinite(bpm) ? bpm : 120;
  }

  start(nowMs: number): void {
    this.recording = true;
    this.startMs = nowMs;
    this.createdAt = new Date().toISOString();
    this.notes = [];
    this.open = new Map();
  }

  /** Feed every NoteInput; on/off pairs become RecordedNote (unterminated notes closed at stop). */
  record(e: NoteInput): void {
    if (!this.recording) return;
    const t = Math.max(0, e.timeMs - this.startMs);
    if (e.type === 'on' && e.velocity > 0) {
      let q = this.open.get(e.midi);
      if (!q) this.open.set(e.midi, (q = []));
      q.push({ startMs: t, velocity: Math.max(1, Math.min(127, Math.round(e.velocity))) });
      return;
    }
    const first = this.open.get(e.midi)?.shift();
    if (first) this.close(e.midi, first, t);
  }

  isRecording(): boolean {
    return this.recording;
  }

  /** Returns null if nothing was played. */
  stop(nowMs: number): Recording | null {
    if (!this.recording) return null;
    this.recording = false;
    const t = Math.max(0, nowMs - this.startMs);
    for (const [midi, q] of this.open) for (const n of q) this.close(midi, n, t);
    this.open = new Map();
    if (this.notes.length === 0) return null;
    const notes = [...this.notes].sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);
    this.notes = [];
    return {
      id: newId(),
      profileId: this.profileId,
      songId: this.songId,
      createdAt: this.createdAt,
      bpm: this.bpm,
      notes,
    };
  }

  private close(midi: number, n: { startMs: number; velocity: number }, endMs: number): void {
    this.notes.push({ midi, velocity: n.velocity, startMs: n.startMs, durMs: Math.max(0, endMs - n.startMs) });
  }
}

/**
 * Convert a recording to an SMF (beats derived from rec.bpm; invalid bpm → 120).
 * Hands are set by pitch (>= 60 → R) — irrelevant for playback; zero-length notes get 1 tick.
 */
export function recordingToMidi(rec: Recording): Uint8Array {
  const bpm = rec.bpm > 0 && Number.isFinite(rec.bpm) ? rec.bpm : 120;
  const msPerBeat = 60_000 / bpm;
  const notes: NoteEvent[] = rec.notes.map((n) => ({
    midi: n.midi,
    startBeat: n.startMs / msPerBeat,
    beats: n.durMs / msPerBeat,
    hand: n.midi >= 60 ? 'R' : 'L',
    velocity: n.velocity,
  }));
  return writeMidiFile(notes, bpm);
}
