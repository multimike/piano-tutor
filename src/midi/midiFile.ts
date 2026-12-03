/**
 * Standard MIDI File read/write + import of a reference part into a Song.
 *
 * Pure TypeScript (no DOM). Times inside the app are in beats (quarter notes); ticks are converted
 * with the file's ticksPerQuarter, so tempo changes never move notes relative to the beat grid.
 */
import type {
  Arrangement, BackingTrack, Chord, ChordChart, ChordEvent, Hand, KeyName, Midi, Mode, NoteEvent, PitchClass, Song,
  Step, TrackRole, TrackSound,
} from '../core/types';
import { chordsEqual, chordsEqualIgnoringBass, detectKey, identifyChord, keyToPc, noteName, pc, pcToKey } from '../core/theory';
import { buildSteps } from '../core/patterns';
import { fitNotesToKeyboard, type KeyboardRange } from '../core/keyboardFit';

export interface ParsedMidi {
  format: number;
  ticksPerQuarter: number;
  /** First tempo (default 120). */
  bpm: number;
  /** The song's meter: the time signature covering most of it (default 4/4). */
  timeSignature: [number, number];
  /** Every time-signature change (beats from the start), when the file has any. */
  timeSignatures?: { startBeat: number; timeSignature: [number, number] }[];
  /**
   * Beats before the first full bar, when the file writes its pickup (anacrusis) as a short time
   * signature of its own (e.g. 1/4 at the start, then 4/4). Absent otherwise.
   */
  pickupBeats?: number;
  /** Key signature if present. */
  keySignature?: { sharpsFlats: number; minor: boolean };
  /**
   * `program`: the first program change (0-based General MIDI) on the track's channel, looked up in
   * the track's own chunk first, then anywhere in the file (some files set every program in the
   * conductor track). null when there is none, and for tracks without notes.
   */
  tracks: { name: string; channel: number | null; program: number | null; notes: NoteEvent[] }[];
}

// ─── Byte reader ────────────────────────────────────────────────────────────

class Reader {
  pos: number;
  constructor(readonly bytes: Uint8Array, start = 0, readonly end = bytes.length) {
    this.pos = start;
  }
  get remaining(): number {
    return this.end - this.pos;
  }
  u8(): number {
    if (this.pos >= this.end) throw new RangeError('Unexpected end of MIDI data');
    return this.bytes[this.pos++];
  }
  peek(): number {
    if (this.pos >= this.end) throw new RangeError('Unexpected end of MIDI data');
    return this.bytes[this.pos];
  }
  u16(): number {
    return (this.u8() << 8) | this.u8();
  }
  u32(): number {
    return ((this.u8() << 24) >>> 0) + (this.u8() << 16) + (this.u8() << 8) + this.u8();
  }
  str(n: number): string {
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8());
    return s;
  }
  /** Variable-length quantity (max 4 bytes per the spec; we tolerate up to 5). */
  vlq(): number {
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.u8();
      v = v * 128 + (b & 0x7f);
      if ((b & 0x80) === 0) return v;
    }
    throw new RangeError('Invalid variable-length quantity');
  }
  take(n: number): Uint8Array {
    const len = Math.max(0, Math.min(n, this.remaining));
    const out = this.bytes.subarray(this.pos, this.pos + len);
    this.pos += len;
    if (len < n) throw new RangeError('Unexpected end of MIDI data');
    return out;
  }
}

function toBytes(data: ArrayBuffer | Uint8Array): Uint8Array {
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return new Uint8Array(data);
}

function findTag(bytes: Uint8Array, tag: string, from: number): number {
  const t = [...tag].map((c) => c.charCodeAt(0));
  outer: for (let i = from; i + t.length <= bytes.length; i++) {
    for (let j = 0; j < t.length; j++) if (bytes[i + j] !== t[j]) continue outer;
    return i;
  }
  return -1;
}

function decodeText(b: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/\0+$/, '').trim();
  } catch {
    // Most old files use Latin-1.
    let s = '';
    for (const x of b) s += String.fromCharCode(x);
    return s.replace(/\0+$/, '').trim();
  }
}

// ─── Parser ─────────────────────────────────────────────────────────────────

const DRUM_CHANNEL = 10; // human numbering

interface RawNote {
  midi: Midi;
  velocity: number;
  startTick: number;
  endTick: number;
  /** 1–16 */
  channel: number;
}

interface RawTrack {
  name: string;
  notes: RawNote[];
  /** First program change per channel (1–16) in this chunk. */
  programs: Map<number, number>;
}

interface ParseState {
  /** First program change per channel (1–16) in the whole file (fallback for tracks without one). */
  programs: Map<number, number>;
  tempoUs?: number;
  /** Time-signature events of every track, in file order (absolute ticks). */
  timeSigs: { tick: number; ts: [number, number] }[];
  keySignature?: { sharpsFlats: number; minor: boolean };
}

/** Bytes following a channel status (by high nibble). */
function channelDataLength(status: number): number {
  const hi = status & 0xf0;
  return hi === 0xc0 || hi === 0xd0 ? 1 : 2;
}

/** Bytes following a system-common / realtime status (F1–FE, excluding F0/F7/FF). */
function systemDataLength(status: number): number {
  switch (status) {
    case 0xf1:
    case 0xf3:
      return 1;
    case 0xf2:
      return 2;
    default:
      return 0;
  }
}

function parseTrack(r: Reader, state: ParseState): RawTrack {
  let tick = 0;
  let running = 0;
  let name = '';
  let instrumentName = '';
  const notes: RawNote[] = [];
  const programs = new Map<number, number>();
  // FIFO queues of open notes per (channel, note): a note-off closes the OLDEST open instance.
  const open = new Map<number, { startTick: number; velocity: number }[]>();

  const noteOn = (ch: number, midi: number, vel: number): void => {
    const k = ch * 128 + midi;
    let q = open.get(k);
    if (!q) open.set(k, (q = []));
    q.push({ startTick: tick, velocity: vel });
  };
  const noteOff = (ch: number, midi: number): void => {
    const q = open.get(ch * 128 + midi);
    const first = q?.shift();
    if (first) notes.push({ midi, velocity: first.velocity, startTick: first.startTick, endTick: tick, channel: ch + 1 });
  };

  try {
    while (r.remaining > 0) {
      tick += r.vlq();
      let status = r.peek();
      if (status < 0x80) {
        // Running status: reuse the previous channel status; a stray data byte without one is skipped.
        if (running === 0) {
          r.u8();
          continue;
        }
        status = running;
      } else {
        r.u8();
      }

      if (status === 0xff) {
        const type = r.u8();
        const len = r.vlq();
        const d = r.take(len);
        if (type === 0x2f) break; // end of track
        if (type === 0x51 && d.length >= 3 && state.tempoUs === undefined) {
          const us = (d[0] << 16) | (d[1] << 8) | d[2];
          if (us > 0) state.tempoUs = us;
        } else if (type === 0x58 && d.length >= 2) {
          const num = d[0];
          const den = 2 ** Math.min(d[1], 6);
          if (num > 0) state.timeSigs.push({ tick, ts: [num, den] });
        } else if (type === 0x59 && d.length >= 2 && state.keySignature === undefined) {
          const sf = d[0] > 127 ? d[0] - 256 : d[0];
          state.keySignature = { sharpsFlats: Math.max(-7, Math.min(7, sf)), minor: d[1] === 1 };
        } else if (type === 0x03 && !name) {
          name = decodeText(d);
        } else if (type === 0x04 && !instrumentName) {
          instrumentName = decodeText(d);
        }
        // Lenient: meta events do not cancel running status (compliant files never rely on either).
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        r.take(r.vlq()); // sysex / escape: skip payload
        continue;
      }
      if (status > 0xf0) {
        r.take(systemDataLength(status)); // not valid in SMF, but skip safely
        continue;
      }

      running = status;
      const ch = status & 0x0f;
      const hi = status & 0xf0;
      const a = r.u8() & 0x7f;
      const b = channelDataLength(status) === 2 ? r.u8() & 0x7f : 0;
      if (hi === 0x90 && b > 0) noteOn(ch, a, b);
      else if (hi === 0x80 || hi === 0x90) noteOff(ch, a); // note-on with velocity 0 = note-off
      else if (hi === 0xc0) {
        if (!programs.has(ch + 1)) programs.set(ch + 1, a);
        if (!state.programs.has(ch + 1)) state.programs.set(ch + 1, a);
      }
    }
  } catch (e) {
    // Truncated track: keep what we have (robust import); rethrow anything unexpected.
    if (!(e instanceof RangeError)) throw e;
  }

  // Close unterminated notes at the end of the track (at least 1 tick long).
  for (const [k, q] of open) {
    for (const n of q) {
      notes.push({
        midi: k % 128,
        velocity: n.velocity,
        startTick: n.startTick,
        endTick: Math.max(tick, n.startTick + 1),
        channel: Math.floor(k / 128) + 1,
      });
    }
  }
  return { name: name || instrumentName, notes, programs };
}

function rawToNote(n: RawNote, tpq: number): NoteEvent {
  const durTicks = Math.max(1, n.endTick - n.startTick);
  return {
    midi: n.midi,
    startBeat: n.startTick / tpq,
    beats: durTicks / tpq,
    hand: n.midi >= 60 ? 'R' : 'L',
    velocity: Math.max(1, Math.min(127, n.velocity)),
  };
}

function sortNotes(notes: NoteEvent[]): NoteEvent[] {
  return notes.sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
}

/**
 * Parse SMF type 0/1 (running status, meta, sysex). Notes are converted to beats (quarter notes)
 * using ticksPerQuarter (tempo changes don't affect beats). hand = 'R' if midi >= 60 else 'L'
 * (re-split later). Channel 10 (drums) tracks are excluded.
 *
 * Details:
 * - A RIFF/RMID wrapper or leading junk is tolerated (the parser looks for "MThd"); unknown chunks
 *   are skipped; truncated tracks keep the notes read so far.
 * - Only the FIRST tempo / key signature (across all tracks) is reported. `timeSignature` is the
 *   meter that covers most of the song; `timeSignatures` lists every change; a short first time
 *   signature that only covers a pickup (e.g. 1/4, then 4/4) is reported as `pickupBeats`.
 * - `channel` uses human numbering 1–16 (null for tracks without notes). A track chunk containing
 *   notes on several channels (typical of type 0) is split into one entry per channel, named
 *   "<name> (ch N)"; channel-10 notes are dropped, and a chunk with only drum notes is excluded.
 *   Tracks without notes (e.g. a type-1 conductor track) are kept with `notes: []`.
 * - SMPTE time division is converted to ticks per quarter using the first tempo.
 * - Overlapping notes of the same pitch/channel are matched FIFO; zero-length notes get 1 tick.
 */
export function parseMidiFile(data: ArrayBuffer | Uint8Array): ParsedMidi {
  const bytes = toBytes(data);
  const hdrAt = findTag(bytes, 'MThd', 0);
  if (hdrAt < 0) throw new Error('Not a Standard MIDI File (missing MThd header)');
  const r = new Reader(bytes, hdrAt + 4);
  let format: number;
  let division: number;
  try {
    const hlen = r.u32();
    if (hlen < 6) throw new Error('Invalid MIDI header');
    const hstart = r.pos;
    format = r.u16();
    r.u16(); // declared track count (we read every MTrk chunk present instead)
    division = r.u16();
    r.pos = hstart + hlen;
  } catch (e) {
    if (e instanceof RangeError) throw new Error('Truncated MIDI header');
    throw e;
  }

  const state: ParseState = { timeSigs: [], programs: new Map() };
  const rawTracks: RawTrack[] = [];
  while (r.pos + 8 <= bytes.length) {
    const id = r.str(4);
    const len = r.u32();
    const start = r.pos;
    const end = Math.min(bytes.length, start + len);
    if (id === 'MTrk') rawTracks.push(parseTrack(new Reader(bytes, start, end), state));
    r.pos = end;
  }

  const tempoUs = state.tempoUs ?? 500_000;
  let tpq: number;
  if (division & 0x8000) {
    // SMPTE: -fps in the high byte, ticks per frame in the low byte.
    const fps = 256 - (division >> 8) === 29 ? 29.97 : 256 - (division >> 8);
    const ticksPerSecond = fps * (division & 0xff);
    tpq = Math.max(1, (ticksPerSecond * tempoUs) / 1_000_000);
  } else {
    tpq = division > 0 ? division : 480;
  }

  const tracks: ParsedMidi['tracks'] = [];
  for (const t of rawTracks) {
    const byChannel = new Map<number, RawNote[]>();
    for (const n of t.notes) {
      let list = byChannel.get(n.channel);
      if (!list) byChannel.set(n.channel, (list = []));
      list.push(n);
    }
    if (byChannel.size === 0) {
      tracks.push({ name: t.name, channel: null, program: null, notes: [] });
      continue;
    }
    const channels = [...byChannel.keys()].filter((c) => c !== DRUM_CHANNEL).sort((a, b) => a - b);
    const split = byChannel.size > 1;
    for (const ch of channels) {
      const notes = sortNotes(byChannel.get(ch)!.map((n) => rawToNote(n, tpq)));
      const name = split ? `${t.name || 'Track'} (ch ${ch})` : t.name;
      const program = t.programs.get(ch) ?? state.programs.get(ch) ?? null;
      tracks.push({ name, channel: ch, program, notes });
    }
  }

  const bpm = Math.round((60_000_000 / tempoUs) * 1000) / 1000;
  const endTick = rawTracks.reduce((m, t) => t.notes.reduce((mm, n) => Math.max(mm, n.endTick), m), 0);
  const meter = analyseMeter(state.timeSigs, endTick, tpq);
  const parsed: ParsedMidi = {
    format,
    ticksPerQuarter: tpq,
    bpm,
    timeSignature: meter.main,
    tracks,
  };
  if (meter.changes.length > 0) parsed.timeSignatures = meter.changes;
  if (meter.pickupBeats !== undefined) parsed.pickupBeats = meter.pickupBeats;
  if (state.keySignature) parsed.keySignature = state.keySignature;
  return parsed;
}

const sameTs = (a: [number, number], b: [number, number]): boolean => a[0] === b[0] && a[1] === b[1];

/**
 * The song's main meter (longest-covering time signature up to the last note), the list of changes,
 * and a pickup written as its own short time signature: the first signature differs from the main
 * one and lasts less than one main bar before the next change.
 */
function analyseMeter(
  events: { tick: number; ts: [number, number] }[],
  endTick: number,
  tpq: number,
): { main: [number, number]; changes: { startBeat: number; timeSignature: [number, number] }[]; pickupBeats?: number } {
  // Sorted by tick; at equal ticks the first one written wins (type-1 tracks often repeat them).
  const sorted = events.map((e, i) => ({ ...e, i })).sort((a, b) => a.tick - b.tick || a.i - b.i);
  const list: { tick: number; ts: [number, number] }[] = [];
  for (const e of sorted) {
    const last = list[list.length - 1];
    if (last && last.tick === e.tick) continue;
    if (last && sameTs(last.ts, e.ts)) continue; // repeated, not a change
    list.push({ tick: e.tick, ts: e.ts });
  }
  if (list.length === 0) return { main: [4, 4], changes: [] };
  const changes = list.map((e) => ({ startBeat: e.tick / tpq, timeSignature: e.ts }));
  if (list.length === 1) return { main: list[0].ts, changes };

  const end = Math.max(endTick, list[list.length - 1].tick);
  const cover = new Map<string, { ts: [number, number]; ticks: number; first: number }>();
  list.forEach((e, i) => {
    const segEnd = i + 1 < list.length ? list[i + 1].tick : end;
    const key = `${e.ts[0]}/${e.ts[1]}`;
    const c = cover.get(key) ?? { ts: e.ts, ticks: 0, first: i };
    c.ticks += Math.max(0, segEnd - Math.max(e.tick, 0));
    cover.set(key, c);
  });
  const main = [...cover.values()].sort((a, b) => b.ticks - a.ticks || a.first - b.first)[0].ts;

  let pickupBeats: number | undefined;
  const [first, second] = list;
  const firstLen = (second.tick - first.tick) / tpq;
  if (first.tick === 0 && !sameTs(first.ts, main) && firstLen > EPS && firstLen < beatsPerBarFor(main) - EPS) {
    pickupBeats = firstLen;
  }
  return pickupBeats === undefined ? { main, changes } : { main, changes, pickupBeats };
}

// ─── Writer ─────────────────────────────────────────────────────────────────

function vlqBytes(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const out = [v & 0x7f];
  v = Math.floor(v / 128);
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  return out;
}

/** Time signature for a beats-per-bar value (quarter beats): 4 → 4/4, 3 → 3/4, 1.5 → 3/8. */
function timeSigFor(beatsPerBar: number): [number, number] {
  let num = beatsPerBar > 0 && Number.isFinite(beatsPerBar) ? beatsPerBar : 4;
  let den = 4;
  while (Math.abs(num - Math.round(num)) > 1e-6 && den < 32) {
    num *= 2;
    den *= 2;
  }
  return [Math.max(1, Math.min(255, Math.round(num))), den];
}

/**
 * Write a type-0 SMF (piano program 0) from notes in beats.
 * All notes go to channel 1 (status 0x90/0x80). At equal ticks note-offs precede note-ons, so a
 * repeated note re-strikes correctly. Pitches/velocities are clamped to MIDI range; negative start
 * beats clamp to 0; every note lasts at least 1 tick. Invalid bpm falls back to 120.
 */
export function writeMidiFile(notes: NoteEvent[], bpm: number, beatsPerBar = 4, ticksPerQuarter = 480): Uint8Array {
  const tpq = Math.max(1, Math.min(0x7fff, Math.round(ticksPerQuarter) || 480));
  const tempo = bpm > 0 && Number.isFinite(bpm) ? bpm : 120;
  const usPerQuarter = Math.max(1, Math.min(0xffffff, Math.round(60_000_000 / tempo)));
  const [num, den] = timeSigFor(beatsPerBar);

  // (tick, order, bytes) — order 0 = off, 1 = on.
  const msgs: { tick: number; order: number; seq: number; data: number[] }[] = [];
  let seq = 0;
  for (const n of notes) {
    if (!Number.isFinite(n.midi) || !Number.isFinite(n.startBeat)) continue;
    const midi = Math.max(0, Math.min(127, Math.round(n.midi)));
    const vel = Math.max(1, Math.min(127, Math.round(n.velocity)));
    const start = Math.max(0, Math.round(n.startBeat * tpq));
    const dur = Math.max(1, Math.round((Number.isFinite(n.beats) ? n.beats : 0) * tpq));
    msgs.push({ tick: start, order: 1, seq: seq++, data: [0x90, midi, vel] });
    msgs.push({ tick: start + dur, order: 0, seq: seq++, data: [0x80, midi, 0x40] });
  }
  msgs.sort((a, b) => a.tick - b.tick || a.order - b.order || a.seq - b.seq);

  const track: number[] = [];
  track.push(0, 0xff, 0x51, 0x03, (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff);
  track.push(0, 0xff, 0x58, 0x04, num, Math.round(Math.log2(den)), 24, 8);
  track.push(0, 0xc0, 0x00); // Acoustic Grand Piano
  let last = 0;
  for (const m of msgs) {
    track.push(...vlqBytes(m.tick - last), ...m.data);
    last = m.tick;
  }
  track.push(0, 0xff, 0x2f, 0x00);

  const out = new Uint8Array(14 + 8 + track.length);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (tpq >> 8) & 0xff, tpq & 0xff];
  out.set(header, 0);
  const len = track.length;
  out.set([0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff], 14);
  out.set(track, 22);
  return out;
}

// ─── Import helpers ─────────────────────────────────────────────────────────

export interface ImportOptions {
  title: string;
  artist?: string;
  /** Track indexes to learn (default: all non-drum tracks with notes). */
  tracks?: number[];
  /**
   * Other tracks heard in play-along as the band ('backing') or the singer ('singer'). Never lit,
   * scored or used for detection. A track that is also in `tracks` is learnt (ignored here); an
   * index listed twice keeps its first entry. `sound` defaults to trackSoundFor; singers always
   * sound as 'voice'.
   */
  backing?: { index: number; role: 'backing' | 'singer'; sound?: TrackSound }[];
  /** Override detected key. */
  key?: Song['chart']['key'];
  mode?: Song['chart']['mode'];
  /** Chord detection window in beats (default: 1 bar; uses half bars if harmonic change detected). */
  chordWindowBeats?: number;
}

const EPS = 1e-6;
const ONSET_TOLERANCE = 0.05; // same as buildSteps' default
const GRID_TOLERANCE = 0.06;

function snap(beat: number): number {
  for (const grid of [0.25, 1 / 3, 1 / 6]) {
    const q = Math.round(beat / grid) * grid;
    if (Math.abs(q - beat) <= GRID_TOLERANCE) return Math.round(q * 1e6) / 1e6;
  }
  return Math.round(beat * 1e6) / 1e6;
}

/**
 * Light quantisation: starts and ends snap to the nearest 1/16 when within 0.06 beat (≈1/64), else
 * to the 8th-/16th-triplet grid when within the same tolerance, else are left untouched (rubato
 * stays). Durations never drop below 1/16 (or the original duration if that was shorter).
 */
export function quantiseNotes(notes: NoteEvent[]): NoteEvent[] {
  return notes.map((n) => {
    const start = Math.max(0, snap(n.startBeat));
    let end = snap(n.startBeat + n.beats);
    const minDur = Math.min(0.25, n.beats);
    if (end - start < minDur - EPS) end = start + minDur;
    return { ...n, startBeat: start, beats: Math.max(EPS, Math.round((end - start) * 1e6) / 1e6) };
  });
}

/**
 * Hand split heuristic (simple, documented):
 * 1. Pitches are clustered into bass and treble with an exact 1-D 2-means (the cut of the sorted
 *    pitches with the least within-cluster squared error).
 * 2. Each candidate split s in 48..67 (notes < s → L) costs: notes on the wrong side of their
 *    cluster + 2 × hand stretches (an onset group whose notes for one hand span more than an
 *    octave — a hand can't reach that, so the split must be wrong there).
 * 3. Ties prefer the split closest to the middle of the gap between the clusters, then to 60.
 * When the music has no clear two-hand structure (range under an octave, or cluster centres less
 * than an octave apart) the default 60 is used. `startBeat` is optional (without it no stretch
 * check is made).
 */
export function chooseSplitPoint(notes: { midi: Midi; startBeat?: number }[]): Midi {
  if (notes.length === 0) return 60;
  const pitches = notes.map((n) => n.midi).sort((a, b) => a - b);
  const lo = pitches[0];
  const hi = pitches[pitches.length - 1];
  if (hi - lo < 12) return 60;

  // Exact 1-D 2-means via prefix sums: low cluster = pitches[0..k), high = pitches[k..).
  const len = pitches.length;
  const pre = [0];
  const pre2 = [0];
  for (const p of pitches) {
    pre.push(pre[pre.length - 1] + p);
    pre2.push(pre2[pre2.length - 1] + p * p);
  }
  const sse = (a: number, b: number): number => {
    const cnt = b - a;
    const sum = pre[b] - pre[a];
    return pre2[b] - pre2[a] - (sum * sum) / cnt;
  };
  let bestK = 1;
  let bestSse = Infinity;
  for (let k = 1; k < len; k++) {
    if (pitches[k] === pitches[k - 1]) continue; // never split equal pitches
    const e = sse(0, k) + sse(k, len);
    if (e < bestSse - EPS) {
      bestSse = e;
      bestK = k;
    }
  }
  const cLow = pre[bestK] / bestK;
  const cHigh = (pre[len] - pre[bestK]) / (len - bestK);
  if (cHigh - cLow < 12) return 60;
  const bassMax = pitches[bestK - 1];
  const trebleMin = pitches[bestK];
  const gapMid = (bassMax + trebleMin + 1) / 2; // ideal s: bassMax < s <= trebleMin

  // Onset groups for the stretch check.
  const groups = new Map<number, Midi[]>();
  for (const n of notes) {
    if (n.startBeat === undefined) continue;
    const k = Math.round(n.startBeat * 20); // 0.05-beat buckets
    let g = groups.get(k);
    if (!g) groups.set(k, (g = []));
    g.push(n.midi);
  }

  let best = 60;
  let bestCost: [number, number, number] = [Infinity, Infinity, Infinity];
  for (let s = 48; s <= 67; s++) {
    let cost = 0;
    for (const p of pitches) if (p <= bassMax !== p < s) cost++;
    for (const g of groups.values()) {
      const left = g.filter((m) => m < s);
      const right = g.filter((m) => m >= s);
      if (left.length > 1 && Math.max(...left) - Math.min(...left) > 12) cost += 2;
      if (right.length > 1 && Math.max(...right) - Math.min(...right) > 12) cost += 2;
    }
    const c: [number, number, number] = [cost, Math.abs(s - gapMid), Math.abs(s - 60)];
    if (
      c[0] < bestCost[0] ||
      (c[0] === bestCost[0] && (c[1] < bestCost[1] - EPS || (Math.abs(c[1] - bestCost[1]) <= EPS && c[2] < bestCost[2])))
    ) {
      best = s;
      bestCost = c;
    }
  }
  return best;
}

function assignHands(notes: NoteEvent[], split: Midi): NoteEvent[] {
  return notes.map((n) => ({ ...n, hand: (n.midi < split ? 'L' : 'R') as Hand }));
}

/** Quarter-note beats per bar for a time signature (6/8 → 3). */
export function beatsPerBarFor(timeSignature: [number, number]): number {
  const [num, den] = timeSignature;
  const v = (num * 4) / (den || 4);
  return v > 0 && Number.isFinite(v) ? v : 4;
}

function detectSongKey(notes: NoteEvent[], keySig: ParsedMidi['keySignature']): { key: KeyName; mode: Mode } {
  const det = detectKey(
    notes.map((n) => pc(n.midi)),
    notes.map((n) => n.beats),
  );
  if (keySig && keySig.sharpsFlats !== 0) {
    // When the signature and the detection agree on the scale (same relative major), trust the
    // signature's mode.
    const sigMajor = (((keySig.sharpsFlats * 7) % 12) + 12) % 12;
    const detMajor = det.mode === 'major' ? keyToPc(det.key) : (keyToPc(det.key) + 3) % 12;
    if (sigMajor === detMajor) {
      return keySig.minor ? { key: pcToKey(sigMajor + 9), mode: 'minor' } : { key: pcToKey(sigMajor), mode: 'major' };
    }
  }
  return det;
}

/**
 * Midis to feed identifyChord for a window: one note per prominent pitch class, arranged so the
 * lowest is the bass at the window's first onset (the downbeat bass decides inversion, not a
 * passing low note later in the window). Pitch classes with less than a quarter of the strongest
 * one's sounding time are treated as passing notes and ignored.
 */
function windowMidis(notes: NoteEvent[], start: number, end: number): Midi[] {
  const weight = new Map<PitchClass, number>();
  const inWindow: NoteEvent[] = [];
  for (const n of notes) {
    const overlap = Math.min(end, n.startBeat + n.beats) - Math.max(start, n.startBeat);
    if (overlap <= EPS) continue;
    inWindow.push(n);
    const p = pc(n.midi);
    weight.set(p, (weight.get(p) ?? 0) + overlap);
  }
  if (inWindow.length === 0) return [];
  const firstOnset = Math.min(...inWindow.map((n) => Math.max(start, n.startBeat)));
  const atFirst = inWindow.filter((n) => Math.max(start, n.startBeat) <= firstOnset + ONSET_TOLERANCE);
  const bass = Math.min(...atFirst.map((n) => n.midi));
  const max = Math.max(...weight.values());
  const out: Midi[] = [bass];
  for (const [p, w] of weight) {
    if (p === pc(bass) || w < max * 0.25 - EPS) continue;
    out.push(bass + ((p - pc(bass) + 12) % 12));
  }
  return out.sort((a, b) => a - b);
}

function chordIn(
  notes: NoteEvent[], start: number, end: number, hint: Chord | undefined, key: KeyName, mode: Mode,
): Chord | null {
  const midis = windowMidis(notes, start, end);
  if (new Set(midis.map(pc)).size < 2) return null;
  const m = identifyChord(midis, hint, key, mode); // the mode spells minor songs right (Bb, not A#)
  return m ? m.chord : null;
}

/**
 * Detect a chord chart from notes. Windows of `windowBeats` (default one bar). With the default
 * window and an even number of beats per bar, a bar is split into halves when both halves name
 * different chords and the whole bar's best chord matches neither (a real mid-bar change rather
 * than passing notes). Windows with fewer than 2 pitch classes, or no recognisable chord, extend
 * the previous chord (leading ones are absorbed by the first chord). Adjacent identical chords are
 * merged. With no chord found at all, the tonic triad spans the whole piece.
 */
export function detectChordChart(
  notes: NoteEvent[],
  opts: { key: KeyName; mode: Mode; beatsPerBar: number; bpm: number; windowBeats?: number },
): ChordChart {
  const bpb = opts.beatsPerBar > 0 ? opts.beatsPerBar : 4;
  const lastEnd = notes.reduce((m, n) => Math.max(m, n.startBeat + n.beats), 0);
  const totalBeats = Math.max(1, Math.ceil(lastEnd / bpb - EPS)) * bpb;
  const customWindow = opts.windowBeats !== undefined && opts.windowBeats > 0;
  const win = customWindow ? (opts.windowBeats as number) : bpb;
  const halfBars = !customWindow && Math.round(bpb) === bpb && bpb % 2 === 0;

  const slots: { start: number; chord: Chord | null }[] = [];
  let prev: Chord | undefined;
  const push = (start: number, chord: Chord | null): void => {
    slots.push({ start, chord });
    if (chord) prev = chord;
  };
  for (let s = 0; s < totalBeats - EPS; s += win) {
    const e = Math.min(totalBeats, s + win);
    const whole = chordIn(notes, s, e, prev, opts.key, opts.mode);
    if (halfBars) {
      const mid = s + (e - s) / 2;
      const h1 = chordIn(notes, s, mid, prev, opts.key, opts.mode);
      const h2 = chordIn(notes, mid, e, h1 ?? prev, opts.key, opts.mode);
      if (
        h1 &&
        h2 &&
        !chordsEqualIgnoringBass(h1, h2) &&
        !(whole && (chordsEqualIgnoringBass(whole, h1) || chordsEqualIgnoringBass(whole, h2)))
      ) {
        push(s, h1);
        push(mid, h2);
        continue;
      }
    }
    push(s, whole);
  }

  const events: ChordEvent[] = [];
  for (const slot of slots) {
    if (!slot.chord) continue;
    const last = events[events.length - 1];
    if (last && chordsEqual(last.chord, slot.chord)) continue;
    events.push({ chord: slot.chord, startBeat: events.length === 0 ? 0 : slot.start, beats: 0 });
  }
  if (events.length === 0) {
    events.push({ chord: { root: keyToPc(opts.key), quality: opts.mode === 'minor' ? 'min' : 'maj' }, startBeat: 0, beats: 0 });
  }
  events.forEach((ev, i) => {
    const next = i + 1 < events.length ? events[i + 1].startBeat : totalBeats;
    ev.beats = Math.round((next - ev.startBeat) * 1e6) / 1e6;
  });
  return { key: opts.key, mode: opts.mode, beatsPerBar: bpb, bpm: opts.bpm, events, totalBeats };
}

// ─── Pickup (anacrusis) ─────────────────────────────────────────────────────

/** How well a chart sits on the bar grid: chord changes, plus those that fall mid-bar. Lower = better. */
function gridCost(chart: ChordChart): number {
  const bpb = chart.beatsPerBar;
  const offBar = chart.events.filter((ev) => {
    const r = ev.startBeat % bpb;
    return r > EPS && bpb - r > EPS;
  }).length;
  return chart.events.length + offBar;
}

function shiftNotes(notes: NoteEvent[], beats: number): NoteEvent[] {
  if (beats === 0) return notes;
  return notes.map((n) => ({ ...n, startBeat: Math.round((n.startBeat + beats) * 1e6) / 1e6 }));
}

/**
 * Metric accent of offset `o`: how much sounding weight starts on the bar lines of a grid whose
 * first downbeat is at `o` (notes starting together add up; each note weighs its length, capped at
 * a bar). Downbeats carry the chords and basses, so the true grid collects the most.
 */
function downbeatAccent(notes: NoteEvent[], o: number, bpb: number): number {
  let total = 0;
  for (const n of notes) {
    const r = (((n.startBeat - o) % bpb) + bpb) % bpb;
    if (r <= ONSET_TOLERANCE || bpb - r <= ONSET_TOLERANCE) total += Math.min(n.beats, bpb);
  }
  return total;
}

/**
 * Estimate a pickup from the music itself: the first downbeat is the offset (whole beats, or
 * eighths in x/8 meters) whose bar lines carry clearly the most metric weight (at least 1.5× that
 * of "no pickup"), and only when the chord chart on that grid is no messier than on the plain one
 * (chord changes + mid-bar changes). Songs that start on the downbeat — or whose bars are
 * symmetrical, like two chords per bar — are left alone. Returns 0 for no pickup.
 */
export function estimatePickupBeats(
  notes: NoteEvent[],
  opts: { key: KeyName; mode: Mode; beatsPerBar: number; bpm: number; windowBeats?: number; beatUnit?: number },
): number {
  const bpb = opts.beatsPerBar > 0 ? opts.beatsPerBar : 4;
  if (notes.length === 0 || bpb <= 1) return 0;
  const unit = opts.beatUnit && opts.beatUnit > 0 ? opts.beatUnit : 1;
  const base = downbeatAccent(notes, 0, bpb);
  let best = 0;
  let bestAccent = base;
  for (let o = unit; o < bpb - EPS; o += unit) {
    const a = downbeatAccent(notes, o, bpb);
    if (a > bestAccent + EPS) {
      best = o;
      bestAccent = a;
    }
  }
  if (best === 0 || bestAccent < base * 1.5 - EPS) return 0;
  const chartOpts = { key: opts.key, mode: opts.mode, beatsPerBar: bpb, bpm: opts.bpm, windowBeats: opts.windowBeats };
  const plain = gridCost(detectChordChart(notes, chartOpts));
  const shifted = gridCost(detectChordChart(shiftNotes(notes, bpb - best), chartOpts));
  return shifted <= plain ? best : 0;
}

// ─── Hands from the file's own parts ────────────────────────────────────────

const RIGHT_NAME = /(^|[^a-z])(right|rh|r\.h\.|treble|upper)([^a-z]|$)/i;
const LEFT_NAME = /(^|[^a-z])(left|lh|l\.h\.|bass|lower)([^a-z]|$)/i;
/** Two parts whose average pitches are at least this far apart are treated as "upper" and "lower". */
const PART_SEPARATION = 7;

function handFromName(name: string): Hand | null {
  const r = RIGHT_NAME.test(name);
  const l = LEFT_NAME.test(name);
  return r === l ? null : r ? 'R' : 'L';
}

/**
 * When exactly two parts (tracks / channels) are imported and they are a right and a left hand —
 * named so (Right/Left, RH/LH, Treble/Bass, Upper/Lower) or clearly higher/lower on average — each
 * part keeps its hand, so a left-hand note above middle C never pushes the melody aside.
 * Returns null otherwise (then the pitch split is used).
 */
export function handsFromParts(parts: { name: string; notes: { midi: Midi }[] }[]): [Hand, Hand] | null {
  if (parts.length !== 2 || parts.some((p) => p.notes.length === 0)) return null;
  const [a, b] = parts.map((p) => handFromName(p.name));
  if (a && b && a !== b) return [a, b];
  if (a && !b) return [a, a === 'R' ? 'L' : 'R'];
  if (b && !a) return [b === 'R' ? 'L' : 'R', b];
  const mean = (p: { notes: { midi: Midi }[] }) => p.notes.reduce((t, n) => t + n.midi, 0) / p.notes.length;
  const ma = mean(parts[0]);
  const mb = mean(parts[1]);
  if (Math.abs(ma - mb) < PART_SEPARATION) return null;
  return ma > mb ? ['R', 'L'] : ['L', 'R'];
}

// ─── Track roles (learn / backing / singer) ─────────────────────────────────

type ParsedTrack = ParsedMidi['tracks'][number];

/** Most notes kept across all backing and singer tracks of one song (storage and synth load). */
export const MAX_BACKING_NOTES = 20000;

/**
 * Lower-case words of a track name, without the " (ch N)" suffix that channel splitting adds
 * (so "Voice (ch 2)" reads as "voice"). Splitting on anything that is not a letter also copes
 * with "Piano_RH", "Strings1" and "E.Piano".
 */
function nameWords(name: string): string[] {
  return name
    .replace(/\s*\(ch \d+\)\s*$/i, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 0);
}

const hasWord = (words: string[], re: RegExp): boolean => words.some((w) => re.test(w));

/** Piano words win over everything: "Piano LH", "Synth Keys" and "Piano Bass" are all to learn. */
const PIANO_WORD = /^(piano\w*|pno|keys|keyboards?|epiano|rhodes|grand)$/;
/** Words that say a track is sung. */
const SINGER_WORD = /^(vocals?|voices?|vox|sing|singer|singing|lyrics?)$/;
/**
 * "Melody" is the sung line in a band file, but just as often a piano score's right hand ("Melody" /
 * "Accompaniment"), so it only means the singer in a band context — see suggestTrackRoles.
 */
const MELODY_WORD = /^melody$/;
const BACKING_WORD =
  /^(pads?|strings?|synths?|organs?|choir|bass|guitars?|gtr|brass|horns?|ensemble|orchestra\w*|backing|band)$/;
/** Drum-part words. The app has no drum sounds for a file's own drum part (it plays its own drums). */
const DRUM_WORD = /^(drums?|drumkit|drumset|perc\w*|cymbals?|hihats?|snares?|kicks?|toms?)$/;
const HAND_WORD = /^(rh|lh|right|left|treble|upper|lower|accomp\w*)$/;
/** Hand words that name the right hand: their presence makes a "Bass" track the piano's left hand. */
const RIGHT_HAND_WORD = /^(rh|right|treble|upper)$/;

const isPianoProgram = (p: number | null): boolean => p !== null && p >= 0 && p <= 7;

/**
 * True for a drum or percussion part that is not on channel 10 (channel 10 is dropped by the parser):
 * named so (Drums, Perc, Kick, Toms…) or on a percussive General MIDI program (115–119: woodblock,
 * taiko, melodic tom, synth drum, reverse cymbal). A piano word in the name wins ("Piano Drums" is
 * unlikely but would be a piano). Such tracks are left out by default: played by a pitched sound, a
 * kick and snare would drone as low notes under the app's own drums.
 */
export function isDrumTrack(track: Pick<ParsedTrack, 'name' | 'program'>): boolean {
  const w = nameWords(track.name);
  if (hasWord(w, PIANO_WORD)) return false;
  const p = track.program;
  return hasWord(w, DRUM_WORD) || (p !== null && p >= 115 && p <= 119);
}

/** Role from the General MIDI program alone, or null when the program says nothing useful. */
function roleFromProgram(p: number | null): TrackRole | null {
  if (p === null) return null;
  if (isPianoProgram(p)) return 'learn';
  if ((p >= 52 && p <= 54) || p === 85) return 'singer'; // choir aahs / voice oohs / synth voice, voice lead
  if ((p >= 16 && p <= 51) || (p >= 88 && p <= 95)) return 'backing'; // organ, guitar, bass, strings, pads
  return null;
}

/**
 * Suggested role for each track (index-aligned), so a band file ("Piano", "Voice", "Pads") opens
 * with the piano to learn and the rest as play-along. The player can change every role; this only
 * has to be a good first guess.
 *
 * - Tracks without notes → 'skip'.
 * - The name decides first, in this order: piano words (piano, keys, keyboard…) → learn; drum words
 *   (drums, perc, kick… or a percussive program, see isDrumTrack) → skip; singer words (vocal, voice,
 *   vox, sing, lyric…) → singer, unless the name also has a hand word ("Voice RH") → learn;
 *   "melody" → learn when it has a hand word ("Right Hand Melody") or a piano program, or when it has
 *   no program and no other track is named as a piano (a piano score's "Melody" / "Accompaniment");
 *   otherwise (next to a named "Piano", or on a non-piano program) → singer; band words (pad,
 *   strings, synth, organ, choir, bass, guitar, brass…) → backing; hand words (RH, LH, right, left,
 *   treble, upper, lower, accomp) → learn. One exception: "Bass" is the piano's left hand — learn —
 *   when its program is a piano, or when another track is named as the right hand (the classic
 *   "Treble" / "Bass" piano score; a learnt "Melody" counts as the right hand).
 * - A name that says nothing falls back on the General MIDI program: pianos → learn; organ,
 *   guitar, bass, strings/ensemble, pads → backing; choir/voice, voice lead → singer.
 * - Still unknown: learn when no other track is learn (an unnamed piano file stays fully learnable,
 *   as before), else backing. A "Melody" learnt only for lack of a program does not count here, so
 *   "Melody" / "Chords" stays a two-hand piano file.
 * - At least one track is learn whenever any track has notes: the non-singer, non-drum track with
 *   the most notes, or else the busiest track of all.
 */
export function suggestTrackRoles(tracks: ParsedMidi['tracks']): TrackRole[] {
  const words = tracks.map((t) => nameWords(t.name));
  const namedPiano = words.some((w) => hasWord(w, PIANO_WORD));
  // A "Melody" that is the piano's right hand (see above); `weak` when only the missing program says so.
  const melody = tracks.map((t, i) => {
    const w = words[i];
    if (!hasWord(w, MELODY_WORD) || hasWord(w, PIANO_WORD) || hasWord(w, SINGER_WORD)) return null;
    if (hasWord(w, HAND_WORD) || isPianoProgram(t.program)) return 'learn';
    return t.program === null && !namedPiano ? 'weak' : 'singer';
  });
  const namedRight = words.map((w, i) => hasWord(w, RIGHT_HAND_WORD) || melody[i] === 'learn' || melody[i] === 'weak');
  const known: (TrackRole | null)[] = tracks.map((t, i) => {
    if (t.notes.length === 0) return 'skip';
    const w = words[i];
    if (hasWord(w, PIANO_WORD)) return 'learn';
    if (isDrumTrack(t)) return 'skip';
    if (hasWord(w, SINGER_WORD)) return hasWord(w, HAND_WORD) ? 'learn' : 'singer';
    const m = melody[i];
    if (m !== null) return m === 'singer' ? 'singer' : 'learn';
    if (hasWord(w, BACKING_WORD)) {
      const pianoBass =
        w.includes('bass') &&
        !hasWord(w.filter((x) => x !== 'bass'), BACKING_WORD) &&
        (isPianoProgram(t.program) || namedRight.some((r, j) => r && j !== i));
      return pianoBass ? 'learn' : 'backing';
    }
    if (hasWord(w, HAND_WORD)) return 'learn';
    return roleFromProgram(t.program);
  });
  const anyLearn = known.some((r, i) => r === 'learn' && melody[i] !== 'weak');
  const roles: TrackRole[] = known.map((r) => r ?? (anyLearn ? 'backing' : 'learn'));

  if (!roles.includes('learn')) {
    const withNotes = tracks.map((t, i) => ({ i, count: t.notes.length })).filter((x) => x.count > 0);
    const pool = withNotes.filter((x) => roles[x.i] !== 'singer' && roles[x.i] !== 'skip');
    const pick = (pool.length > 0 ? pool : withNotes).reduce<{ i: number; count: number } | null>(
      (best, x) => (best === null || x.count > best.count ? x : best),
      null,
    );
    if (pick) roles[pick.i] = 'learn';
  }
  return roles;
}

/**
 * How the app sounds a backing track: the name first, then the General MIDI program, else a pad
 * (a soft sustained tone is the least intrusive guess under the player's piano). Organs sound as a
 * pad: they sustain, and a piano's decay would chop their long chords. Singer tracks always sound
 * as 'voice' whatever this returns (importSongFromMidi enforces it).
 */
export function trackSoundFor(track: Pick<ParsedTrack, 'name' | 'program'>): TrackSound {
  const w = nameWords(track.name);
  if (w.includes('bass')) return 'bass';
  if (hasWord(w, /^(vocals?|voices?|vox|sing|singer|singing|melody|lead|flutes?|choir|lyrics?)$/)) return 'voice';
  if (hasWord(w, /^(piano\w*|pno|keys|keyboards?|epiano|rhodes|guitars?|gtr|mallets?|marimba|vibes|xylophone|harp|pluck\w*)$/)) {
    return 'piano';
  }
  if (hasWord(w, /^(pads?|strings?|synths?|ensemble|brass|horns?|organs?)$/)) return 'pad';
  const p = track.program;
  if (p === null) return 'pad';
  if (p >= 32 && p <= 39) return 'bass';
  if ((p >= 52 && p <= 54) || (p >= 64 && p <= 87)) return 'voice'; // choir, reeds, pipes, synth leads
  if (p <= 15 || (p >= 24 && p <= 31) || p === 45 || p === 46 || (p >= 104 && p <= 108)) return 'piano'; // pianos, mallets, guitars, pizzicato, harp, plucked
  return 'pad';
}

/**
 * The backing / singer tracks of an import, on the song's grid: the same light quantisation and
 * the same pickup shift as the learn part (so a backing note played at the same tick as a reference
 * note lands on the same beat). Nothing is cut at the end of the learn part: a band or singer that
 * plays on (an outro) makes the song longer instead (see importSongFromMidi). Hands are neutralised
 * to 'R' — backing notes never take part in anything hand-related. Tracks left empty are dropped.
 *
 * `end` = where the last of these notes ends, before the cap below (0 when none).
 *
 * Over MAX_BACKING_NOTES in all, the earliest notes across all tracks are kept (one time cut-off for
 * the whole band), so the band plays together up to the same point instead of one instrument
 * vanishing early. `cutBeat` = the start of the first note left out (null when nothing was), so the
 * import can say so.
 */
function buildBackingTracks(
  parsed: ParsedMidi,
  picks: { index: number; role: 'backing' | 'singer'; sound?: TrackSound }[],
  shift: number,
): { tracks: { index: number; track: BackingTrack }[]; end: number; cutBeat: number | null } {
  const built = picks.map((p) => {
    const t = parsed.tracks[p.index];
    const notes = sortNotes(
      shiftNotes(quantiseNotes(t.notes), shift)
        .filter((n) => n.startBeat >= -EPS)
        .map((n) => ({ ...n, startBeat: Math.max(0, n.startBeat), hand: 'R' as Hand, beats: Math.max(EPS, Math.round(n.beats * 1e6) / 1e6) })),
    );
    const sound: TrackSound = p.role === 'singer' ? 'voice' : p.sound ?? trackSoundFor(t);
    return { index: p.index, track: { name: t.name || `Track ${p.index + 1}`, role: p.role, sound, notes } };
  });
  const end = built.reduce((m, b) => b.track.notes.reduce((e, n) => Math.max(e, n.startBeat + n.beats), m), 0);

  let cutBeat: number | null = null;
  const total = built.reduce((m, b) => m + b.track.notes.length, 0);
  if (total > MAX_BACKING_NOTES) {
    const all = built.flatMap((b, k) => b.track.notes.map((n, j) => ({ k, j, start: n.startBeat })));
    all.sort((a, b) => a.start - b.start || a.k - b.k || a.j - b.j);
    cutBeat = all[MAX_BACKING_NOTES].start;
    const keep = built.map(() => 0);
    for (const x of all.slice(0, MAX_BACKING_NOTES)) keep[x.k]++;
    // Each track is sorted by start, so its kept notes are a prefix.
    built.forEach((b, k) => (b.track.notes = b.track.notes.slice(0, keep[k])));
  }
  return { tracks: built.filter((b) => b.track.notes.length > 0), end, cutBeat };
}

/**
 * The chart made long enough to reach `end` (in beats, rounded up to a whole bar): the last chord
 * carries on over the added bars, the way a window without notes extends the previous chord in
 * detectChordChart. Unchanged when it is already long enough.
 */
function extendChart(chart: ChordChart, end: number): ChordChart {
  const bpb = chart.beatsPerBar > 0 ? chart.beatsPerBar : 4;
  const total = Math.ceil(end / bpb - EPS) * bpb;
  if (!(total > chart.totalBeats + EPS) || chart.events.length === 0) return chart;
  const events = chart.events.map((ev) => ({ ...ev }));
  const last = events[events.length - 1];
  last.beats = Math.round((total - last.startBeat) * 1e6) / 1e6;
  return { ...chart, events, totalBeats: total };
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "1-beat", "1.5-beat" (a pickup's length in the notes line). Shared with midi/snippet. */
export function fmtBeats(b: number): string {
  const r = Math.round(b * 100) / 100;
  return `${r}-beat`;
}

/** A short id-safe slug of a title ("Someone You Loved" → "someone-you-loved"). Shared with midi/snippet. */
export function slugify(s: string, fallback = 'song'): string {
  const slug = s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || fallback;
}

/** FNV-1a 32-bit hash as 8 hex chars (song ids). Shared with midi/snippet. */
export function hashBytes(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (const b of bytes) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Turn a MIDI file into a Song: detect key (core/theory detectKey), split hands, quantise lightly
 * to 1/16, find the first downbeat, detect chords per window (core/theory identifyChord, merging
 * repeated chords), and store the notes as `reference`.
 * source = 'imported', defaultStyleId = 'reference', id = `import-<slug>-<hash>`.
 *
 * Hands: when exactly two parts are imported and they are a right and a left hand (handsFromParts),
 * each keeps its hand; otherwise the split point that best separates bass and treble (default 60).
 * bpm = the file's first tempo (rounded to 0.01); beatsPerBar from the song's main time signature
 * (quarter beats, 6/8 → 3). Pickup: from a short first time signature (parsed.pickupBeats), else
 * estimated from the harmony (estimatePickupBeats). A pickup is padded into a bar of its own (the
 * notes move later by `beatsPerBar − pickup`), so the chart's bars, the backing and the count-in all
 * start on a real downbeat. Key: duration-weighted detectKey over all notes; a non-C key
 * signature that agrees on the scale decides major vs relative minor. `opts.key` / `opts.mode`
 * override. The hash covers the file bytes and the selected (Learn) tracks. Throws when the selection has no notes.
 *
 * Backing / singer tracks (`opts.backing`) only ride along: they are left out of the hands, key,
 * chord and pickup detection, get the learn part's quantisation and pickup shift, and are stored as
 * `song.backingTracks` (absent when none has notes left). See buildBackingTracks. When they play on
 * after the learn part ends (an outro), the song is made that much longer (whole bars; the last
 * chord carries on) so the play-along loop doesn't wrap before the file ends, and `song.notes` says
 * so; it also says when the MAX_BACKING_NOTES cap stopped them early. Their roles are NOT part of the
 * id: re-importing the same file with the same Learn tracks but other Backing / Singer / Leave-out
 * choices replaces the song (and keeps its progress) instead of adding a copy.
 */
export function importSongFromMidi(data: ArrayBuffer | Uint8Array, opts: ImportOptions): Song {
  const bytes = toBytes(data);
  const parsed = parseMidiFile(bytes);
  const indexes =
    opts.tracks ?? parsed.tracks.map((t, i) => (t.notes.length > 0 ? i : -1)).filter((i) => i >= 0);
  const chosen = [...new Set(indexes)].filter((i) => Number.isInteger(i) && i >= 0 && i < parsed.tracks.length);
  const parts = chosen.map((i) => parsed.tracks[i]).filter((t) => t.notes.length > 0);
  const raw = parts.flatMap((t) => t.notes);
  if (raw.length === 0) throw new Error('No notes found in the selected MIDI tracks');

  const partHands = handsFromParts(parts);
  const split = partHands ? null : chooseSplitPoint(raw);
  const handed = partHands
    ? parts.flatMap((t, k) => t.notes.map((n) => ({ ...n, hand: partHands[k] })))
    : assignHands(raw, split ?? 60);
  let notes = sortNotes(quantiseNotes(handed));
  const detected = detectSongKey(notes, parsed.keySignature);
  const key = opts.key ?? detected.key;
  const mode = opts.mode ?? detected.mode;
  const beatsPerBar = beatsPerBarFor(parsed.timeSignature);
  const bpm = Math.round(parsed.bpm * 100) / 100;
  const chartOpts = { key, mode, beatsPerBar, bpm, windowBeats: opts.chordWindowBeats };
  const pickup =
    parsed.pickupBeats ??
    estimatePickupBeats(notes, { ...chartOpts, beatUnit: parsed.timeSignature[1] >= 8 ? 0.5 : 1 });
  const shift = pickup > EPS && pickup < beatsPerBar - EPS ? beatsPerBar - pickup : 0;
  notes = shiftNotes(notes, shift);
  const learnChart = detectChordChart(notes, chartOpts);
  const learnSet = new Set(chosen);
  const seen = new Set<number>();
  const picks = (opts.backing ?? []).filter((b) => {
    const ok =
      Number.isInteger(b.index) && b.index >= 0 && b.index < parsed.tracks.length &&
      (b.role === 'backing' || b.role === 'singer') && !learnSet.has(b.index) && !seen.has(b.index);
    if (ok) seen.add(b.index);
    return ok;
  });
  const built = buildBackingTracks(parsed, picks, shift);
  const backingTracks = built.tracks.map((b) => b.track);
  const chart = backingTracks.length > 0 ? extendChart(learnChart, built.end) : learnChart;
  const handsText = partHands
    ? `hands from the parts “${parts[partHands.indexOf('R')].name || 'upper'}” (right) and “${parts[partHands.indexOf('L')].name || 'lower'}” (left)`
    : `hands split at ${noteName(split ?? 60, key, mode)}`;
  const pickupText = pickup > EPS && pickup < beatsPerBar - EPS ? `, ${fmtBeats(pickup)} pickup before bar 1` : '';

  const title = opts.title.trim() || 'Imported song';
  // File + Learn tracks only: the play-along roles and sounds can change on a re-import without
  // making a second copy of the song (same id → replaced, progress kept).
  const idHash = hashBytes(new Uint8Array([...bytes, ...chosen.flatMap((i) => [i & 0xff, (i >> 8) & 0xff])]));
  const song: Song = {
    id: `import-${slugify(title)}-${idHash}`,
    title,
    source: 'imported',
    chart,
    defaultStyleId: 'reference',
    reference: notes,
    tags: ['imported'],
    notes: `Imported from MIDI: ${notes.length} notes, ${handsText}${pickupText}.`,
  };
  if (backingTracks.length > 0) {
    song.backingTracks = backingTracks;
    const names = (role: 'backing' | 'singer') =>
      backingTracks.filter((b) => b.role === role).map((b) => `“${b.name}”`).join(', ');
    const band = names('backing');
    const singer = names('singer');
    song.notes += ` Play-along: ${[band && `band ${band}`, singer && `singer ${singer}`].filter(Boolean).join('; ')}.`;
    const bpb = chart.beatsPerBar;
    const extra = Math.round((chart.totalBeats - learnChart.totalBeats) / bpb);
    if (extra > 0) song.notes += ` It plays on for ${plural(extra, 'bar')} after the part to learn ends.`;
    if (built.cutBeat !== null) {
      // Bar numbers as the player counts them: a padded pickup bar comes before bar 1.
      const barOf = (beat: number) => Math.floor(beat / bpb + EPS) + (shift > 0 ? 0 : 1);
      song.notes +=
        ` The file has more play-along notes than we can keep (${MAX_BACKING_NOTES}), so the band and singer stop` +
        ` in bar ${barOf(built.cutBeat)} of ${Math.round(chart.totalBeats / bpb) - (shift > 0 ? 1 : 0)}.`;
    }
  }
  if (opts.artist?.trim()) song.artist = opts.artist.trim();
  return song;
}

// ─── Reduction levels ───────────────────────────────────────────────────────

/** Groups notes that start together (within tolerance of the group's first note). */
function onsetGroups(notes: NoteEvent[]): NoteEvent[][] {
  const sorted = [...notes].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
  const groups: NoteEvent[][] = [];
  for (const n of sorted) {
    const g = groups[groups.length - 1];
    if (g && n.startBeat - g[0].startBeat <= ONSET_TOLERANCE + 1e-9) g.push(n);
    else groups.push([n]);
  }
  return groups;
}

/** The lowest note of each onset (a bass line out of a fuller left hand). */
function bottomNotes(notes: NoteEvent[]): NoteEvent[] {
  return onsetGroups(notes).map((g) => g.reduce((a, b) => (b.midi < a.midi ? b : a)));
}

/** The lowest note of the first LH onset inside each chord event. */
function bassOnChordChanges(lh: NoteEvent[], chart: ChordChart): NoteEvent[] {
  const groups = onsetGroups(lh);
  const out: NoteEvent[] = [];
  let gi = 0;
  chart.events.forEach((ev, i) => {
    const start = ev.startBeat - ONSET_TOLERANCE;
    const end = i + 1 < chart.events.length ? chart.events[i + 1].startBeat - ONSET_TOLERANCE : Infinity;
    while (gi < groups.length && groups[gi][0].startBeat < start - 1e-9) gi++;
    if (gi < groups.length && groups[gi][0].startBeat < end - 1e-9) {
      out.push(groups[gi].reduce((a, b) => (b.midi < a.midi ? b : a)));
      gi++;
    }
  });
  return out;
}

/** Reduction levels of an imported reference part (see reduceReference). */
export type RefLevel = 1 | 2 | 3;

/** Same order as buildSteps: by start, LH first, then by pitch. */
function byStartHandPitch(a: NoteEvent, b: NoteEvent): number {
  return a.startBeat - b.startBeat || (a.hand === b.hand ? 0 : a.hand === 'L' ? -1 : 1) || a.midi - b.midi;
}

/**
 * Hands each step the backing notes that fall in its window: from the step's start up to the next
 * step's start, so in wait mode the app can play them in rhythm after the learner plays the step.
 * A note that starts within the onset tolerance before a step belongs to that step (it is heard with
 * it, never early); notes after the last step go to the last step.
 *
 * Wait mode loops (every `loopBeats`), so notes before the first step (a left-hand intro or pickup
 * ahead of the learner's first note) lead into the NEXT pass: they go to the last step with
 * `startBeat + loopBeats`, i.e. at their real distance after it across the loop, instead of being
 * piled onto the first step as one cluster. Every step gets a (possibly empty) `backing` array.
 * Pure: returns new step objects (and new note objects for the moved notes).
 */
export function assignStepBacking(steps: Step[], backing: NoteEvent[], loopBeats: number): Step[] {
  const out = steps.map((s) => ({ ...s, backing: [] as NoteEvent[] }));
  if (out.length === 0) return out;
  const first = out[0].startBeat;
  const last = out[out.length - 1];
  const loop = Number.isFinite(loopBeats) && loopBeats > last.startBeat ? loopBeats : last.startBeat + 1;
  const leadIn: NoteEvent[] = [];
  let k = 0;
  for (const n of [...backing].sort(byStartHandPitch)) {
    if (n.startBeat + ONSET_TOLERANCE + 1e-9 < first) {
      leadIn.push({ ...n, startBeat: n.startBeat + loop });
      continue;
    }
    while (k + 1 < out.length && out[k + 1].startBeat <= n.startBeat + ONSET_TOLERANCE + 1e-9) k++;
    out[k].backing.push(n);
  }
  last.backing.push(...leadIn);
  return out;
}

/**
 * The accompaniment ladder for an imported reference. The learner plays less, never something
 * different, and the app plays what the level leaves out (Arrangement.backingNotes, Step.backing), so
 * every level still sounds like the whole song:
 *  1 "Right-hand pattern" = every RH note in its real rhythm; the app plays the left hand
 *  2 "+ bass"             = level 1 + the LH's lowest note on each chord change; the app plays the rest of the LH
 *  3 "Full part"          = the whole reference (nothing left for the app)
 * A part with no RH notes (a bass-only or left-hand-only track) climbs the left hand instead:
 * level 1 = the lowest note of each LH onset, level 2 = the whole LH. Anything above 3 (an old
 * level-4 link) is the full part.
 *
 * Notes keep their original timing, duration and velocity (detail is only moved to the app's part).
 * The learner's notes and backingNotes together are exactly the reference: no note lost, none doubled.
 * Steps via core/patterns buildSteps (learner's notes only, so lights and scoring never see the
 * backing). styleId = 'reference'; id = `<song.id>-ref<level>`.
 *
 * `keyboard`: on a keyboard under 61 keys the learner's notes move by octaves onto it (core/keyboardFit
 * fitNotesToKeyboard; the backing the app plays is left as written). On 61 keys and up it changes nothing.
 */
export function reduceReference(song: Song, level: RefLevel, keyboard?: KeyboardRange): Arrangement {
  const ref = song.reference ?? [];
  const rh = ref.filter((n) => n.hand === 'R');
  const lh = ref.filter((n) => n.hand === 'L');
  let kept: NoteEvent[];
  if (level >= 3) kept = ref;
  else if (rh.length === 0) kept = level === 1 ? bottomNotes(lh) : lh;
  else kept = level === 1 ? rh : [...rh, ...bassOnChordChanges(lh, song.chart)];
  // Kept notes are the reference's own objects, so identity tells kept from left out exactly (two
  // identical notes in the file stay two notes).
  const keptSet = new Set(kept);
  const notes = fitNotesToKeyboard(kept.map((n) => ({ ...n })).sort(byStartHandPitch), keyboard);
  const backingNotes = ref.filter((n) => !keptSet.has(n)).map((n) => ({ ...n })).sort(byStartHandPitch);
  const lastEnd = ref.reduce((m, n) => Math.max(m, n.startBeat + n.beats), 0);
  const steps = buildSteps(notes, song.chart);
  const totalBeats = Math.max(song.chart.totalBeats, lastEnd);
  const arr: Arrangement = {
    id: `${song.id}-ref${level}`,
    title: song.title,
    chart: song.chart,
    styleId: 'reference',
    level,
    notes,
    // The practice engine loops every totalBeats (it is at least the learner's last note end).
    steps: backingNotes.length > 0 ? assignStepBacking(steps, backingNotes, totalBeats) : steps,
    totalBeats,
  };
  if (backingNotes.length > 0) arr.backingNotes = backingNotes;
  return arr;
}
