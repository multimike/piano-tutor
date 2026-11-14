/**
 * Piecewise-linear map between an unwrapped beat position and clock time (seconds), so the tempo can
 * change mid-playback without moving the position: each setBpm adds a segment that starts where the
 * previous one left off.
 */
export interface TempoSegment {
  /** Unwrapped position (beats) where the segment starts. */
  pos: number;
  /** Clock time (s) at `pos`. */
  time: number;
  /** Seconds per beat. */
  spb: number;
}

/** Slowest / fastest tempo the audio engine plays. */
export const MIN_BPM = 20;
export const MAX_BPM = 400;

/**
 * Guard against nonsense tempi (0, negative, NaN): clamp to a playable MIN_BPM–MAX_BPM. Every sound the
 * engine makes (backings, playNotes, wait-mode accompaniment) uses this, so code that times visuals or
 * scoring against the audio must clamp its bpm with the same function or the two drift apart.
 */
export function safeBpm(bpm: number, fallback = 90): number {
  if (!Number.isFinite(bpm) || bpm <= 0) return fallback;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, bpm));
}

export class TempoMap {
  private segs: TempoSegment[];

  constructor(pos: number, time: number, bpm: number) {
    this.segs = [{ pos, time, spb: 60 / safeBpm(bpm) }];
  }

  get secondsPerBeat(): number {
    return this.segs[this.segs.length - 1].spb;
  }

  get bpm(): number {
    return 60 / this.secondsPerBeat;
  }

  /** Clock time (s) of an unwrapped position. Positions before the first segment extrapolate it. */
  timeOf(pos: number): number {
    const s = this.segmentForPos(pos);
    return s.time + (pos - s.pos) * s.spb;
  }

  /** Unwrapped position at clock time `t` (extrapolates before the first segment). */
  posAt(t: number): number {
    const s = this.segmentForTime(t);
    return s.pos + (t - s.time) / s.spb;
  }

  /** Seconds per beat in effect at a position. */
  spbAt(pos: number): number {
    return this.segmentForPos(pos).spb;
  }

  /**
   * Change tempo from position `pos` onwards (keeps that position at the same time).
   * Segments after `pos` are dropped. At most 16 segments are kept (old ones are pruned).
   */
  setBpm(pos: number, bpm: number): void {
    const time = this.timeOf(pos);
    this.segs = this.segs.filter((s) => s.pos < pos - 1e-9);
    this.segs.push({ pos, time, spb: 60 / safeBpm(bpm) });
    if (this.segs.length > 16) this.segs = this.segs.slice(-16);
  }

  private segmentForPos(pos: number): TempoSegment {
    let s = this.segs[0];
    for (const seg of this.segs) if (seg.pos <= pos + 1e-12) s = seg;
    return s;
  }

  private segmentForTime(t: number): TempoSegment {
    let s = this.segs[0];
    for (const seg of this.segs) if (seg.time <= t + 1e-12) s = seg;
    return s;
  }
}
