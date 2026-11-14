/**
 * Standard MIDI File read/write + import of a reference part into a Song.
 *
 * Pure TypeScript (no DOM). Times inside the app are in beats (quarter notes); ticks are converted
 * with the file's ticksPerQuarter, so tempo changes never move notes relative to the beat grid.
 */
import type { Arrangement, Chord, ChordChart, ChordEvent, Hand, KeyName, Midi, Mode, NoteEvent, PitchClass, Song } from '../core/types';
import { chordsEqual, chordsEqualIgnoringBass, detectKey, identifyChord, keyToPc, noteName, pc, pcToKey } from '../core/theory';
import { buildSteps } from '../core/patterns';

export interface ParsedMidi {
  format: number;
  ticksPerQuarter: number;
  /** First tempo (default 120). */
  bpm: number;
  timeSignature: [number, number];
  /** Key signature if present. */
  keySignature?: { sharpsFlats: number; minor: boolean };
  tracks: { name: string; channel: number | null; notes: NoteEvent[] }[];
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
}

interface ParseState {
  tempoUs?: number;
  timeSignature?: [number, number];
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
        } else if (type === 0x58 && d.length >= 2 && state.timeSignature === undefined) {
          const num = d[0];
          const den = 2 ** Math.min(d[1], 6);
          if (num > 0) state.timeSignature = [num, den];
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
  return { name: name || instrumentName, notes };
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
 * - Only the FIRST tempo / time signature / key signature (across all tracks) is reported.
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

  const state: ParseState = {};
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
      tracks.push({ name: t.name, channel: null, notes: [] });
      continue;
    }
    const channels = [...byChannel.keys()].filter((c) => c !== DRUM_CHANNEL).sort((a, b) => a - b);
    const split = byChannel.size > 1;
    for (const ch of channels) {
      const notes = sortNotes(byChannel.get(ch)!.map((n) => rawToNote(n, tpq)));
      const name = split ? `${t.name || 'Track'} (ch ${ch})` : t.name;
      tracks.push({ name, channel: ch, notes });
    }
  }

  const bpm = Math.round((60_000_000 / tempoUs) * 1000) / 1000;
  const parsed: ParsedMidi = {
    format,
    ticksPerQuarter: tpq,
    bpm,
    timeSignature: state.timeSignature ?? [4, 4],
    tracks,
  };
  if (state.keySignature) parsed.keySignature = state.keySignature;
  return parsed;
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
  /** Track indexes to include (default: all non-drum tracks with notes). */
  tracks?: number[];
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

function chordIn(notes: NoteEvent[], start: number, end: number, hint: Chord | undefined, key: KeyName): Chord | null {
  const midis = windowMidis(notes, start, end);
  if (new Set(midis.map(pc)).size < 2) return null;
  const m = identifyChord(midis, hint, key);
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
    const whole = chordIn(notes, s, e, prev, opts.key);
    if (halfBars) {
      const mid = s + (e - s) / 2;
      const h1 = chordIn(notes, s, mid, prev, opts.key);
      const h2 = chordIn(notes, mid, e, h1 ?? prev, opts.key);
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

function slugify(s: string): string {
  const slug = s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || 'song';
}

/** FNV-1a 32-bit hash as 8 hex chars. */
function hashBytes(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (const b of bytes) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Turn a MIDI file into a Song: detect key (core/theory detectKey), split hands (split point that
 * best separates bass and treble; default 60), quantise lightly to 1/16, detect chords per window
 * (core/theory identifyChord, merging repeated chords), and store the notes as `reference`.
 * source = 'imported', defaultStyleId = 'reference', id = `import-<slug>-<hash>`.
 *
 * bpm = the file's first tempo (rounded to 0.01); beatsPerBar from the first time signature
 * (quarter beats, 6/8 → 3). Key: duration-weighted detectKey over all notes; a non-C key
 * signature that agrees on the scale decides major vs relative minor. `opts.key` / `opts.mode`
 * override. The hash covers the file bytes and the selected tracks. Throws when the selection has
 * no notes.
 */
export function importSongFromMidi(data: ArrayBuffer | Uint8Array, opts: ImportOptions): Song {
  const bytes = toBytes(data);
  const parsed = parseMidiFile(bytes);
  const indexes =
    opts.tracks ?? parsed.tracks.map((t, i) => (t.notes.length > 0 ? i : -1)).filter((i) => i >= 0);
  const chosen = [...new Set(indexes)].filter((i) => Number.isInteger(i) && i >= 0 && i < parsed.tracks.length);
  const raw = chosen.flatMap((i) => parsed.tracks[i].notes);
  if (raw.length === 0) throw new Error('No notes found in the selected MIDI tracks');

  const split = chooseSplitPoint(raw);
  const notes = sortNotes(assignHands(quantiseNotes(raw), split));
  const detected = detectSongKey(notes, parsed.keySignature);
  const key = opts.key ?? detected.key;
  const mode = opts.mode ?? detected.mode;
  const beatsPerBar = beatsPerBarFor(parsed.timeSignature);
  const bpm = Math.round(parsed.bpm * 100) / 100;
  const chart = detectChordChart(notes, { key, mode, beatsPerBar, bpm, windowBeats: opts.chordWindowBeats });

  const title = opts.title.trim() || 'Imported song';
  const idHash = hashBytes(new Uint8Array([...bytes, ...chosen.flatMap((i) => [i & 0xff, (i >> 8) & 0xff])]));
  const song: Song = {
    id: `import-${slugify(title)}-${idHash}`,
    title,
    source: 'imported',
    chart,
    defaultStyleId: 'reference',
    reference: notes,
    tags: ['imported'],
    notes: `Imported from MIDI: ${notes.length} notes, hands split at ${noteName(split, key, mode)}.`,
  };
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

function topNotes(notes: NoteEvent[]): NoteEvent[] {
  return onsetGroups(notes).map((g) => g.reduce((a, b) => (b.midi > a.midi ? b : a)));
}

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

/**
 * Simplified versions of an imported reference that keep what makes it recognisable:
 *  1 = rhythm + top note of the RH only
 *  2 = RH top note + LH lowest note (bass) on chord changes
 *  3 = full RH, LH bass reduced to the lowest note of each LH onset
 *  4 = full reference
 * Steps via core/patterns buildSteps. styleId = 'reference'.
 *
 * Notes keep their original timing, duration and velocity (detail is only removed). If the
 * reference has no RH notes, levels 1–2 use the LH's lowest notes as the "melody" line instead so
 * there is always something to play. id = `<song.id>-ref<level>`.
 */
export function reduceReference(song: Song, level: 1 | 2 | 3 | 4): Arrangement {
  const ref = song.reference ?? [];
  const rh = ref.filter((n) => n.hand === 'R');
  const lh = ref.filter((n) => n.hand === 'L');
  let notes: NoteEvent[];
  switch (level) {
    case 1:
      notes = rh.length > 0 ? topNotes(rh) : bottomNotes(lh);
      break;
    case 2:
      notes = rh.length > 0 ? [...topNotes(rh), ...bassOnChordChanges(lh, song.chart)] : bottomNotes(lh);
      break;
    case 3:
      notes = [...rh, ...bottomNotes(lh)];
      break;
    default:
      notes = [...ref];
  }
  notes = notes
    .map((n) => ({ ...n }))
    .sort((a, b) => a.startBeat - b.startBeat || (a.hand === b.hand ? 0 : a.hand === 'L' ? -1 : 1) || a.midi - b.midi);
  const lastEnd = notes.reduce((m, n) => Math.max(m, n.startBeat + n.beats), 0);
  return {
    id: `${song.id}-ref${level}`,
    title: song.title,
    chart: song.chart,
    styleId: 'reference',
    level,
    notes,
    steps: buildSteps(notes, song.chart),
    totalBeats: Math.max(song.chart.totalBeats, lastEnd),
  };
}
