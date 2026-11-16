/**
 * Lookahead scheduler for backing tracks ("A Tale of Two Clocks" pattern): a 25 ms setInterval timer
 * schedules every timeline event falling in the next 0.12 s of the clock onto the audio graph, with
 * sample-accurate start times. Positions are tracked UNWRAPPED (−beatsPerBar … ∞ while looping); the
 * song position is the unwrapped one modulo totalBeats, so loops wrap seamlessly.
 *
 * The clock is injected through a `BackingSink` (AudioContext.currentTime normally; performance.now()
 * when there is no audio, so visual practice and scoring still run silently).
 */
import type { BackingHandle } from './audioEngine';
import { lowerBound, type BackingTimeline, type TimelineEvent } from './backingTimeline';
import { TempoMap } from './tempoMap';

export const LOOKAHEAD_SEC = 0.12;
export const TIMER_MS = 25;
/** Gap between startBacking() and the first scheduled event, so nothing starts late. */
export const START_LEAD_SEC = 0.1;
/** If the timer was starved (background tab) for longer than this, skip ahead instead of bursting. */
const LATE_SKIP_SEC = 0.2;

export interface ScheduledSound {
  readonly end: number;
  kill(): void;
}

export interface BackingSink {
  /** Current clock time in seconds. */
  clock(): number;
  /** Clock time (s) → performance.now() milliseconds of when it is heard. */
  toPerfMs(t: number): number;
  /** Current performance.now() (ms). */
  perfNow(): number;
  /** Sound one event at clock time `when`; `spb` = seconds per beat for its duration. */
  play(e: TimelineEvent, when: number, spb: number): ScheduledSound | null;
}

export interface BackingRunOptions {
  bpm: number;
  loop: boolean;
  onBeat?: (beat: number) => void;
  onEnd?: () => void;
  /** Called once when the run stops (manually or at the end). */
  onStop?: () => void;
}

type Timer = ReturnType<typeof setTimeout>;

export class BackingRun implements BackingHandle {
  private readonly tempo: TempoMap;
  private readonly startPos: number;
  private readonly total: number;
  private readonly looping: boolean;
  /** Everything before this unwrapped position has been scheduled. */
  private horizon: number;
  private interval: ReturnType<typeof setInterval> | null = null;
  private readonly timeouts = new Set<Timer>();
  private sounds: ScheduledSound[] = [];
  private stopped = false;
  private reachedEnd = false;
  private frozenPos: number | null = null;

  constructor(
    private readonly sink: BackingSink,
    private readonly tl: BackingTimeline,
    private readonly opts: BackingRunOptions,
  ) {
    this.total = tl.totalBeats;
    this.looping = opts.loop && tl.totalBeats > 0;
    // A bar early with a count-in; a beat or so early for a pickup lead-in alone (BackingTimeline.leadBeats).
    this.startPos = tl.leadBeats > 0 ? -tl.leadBeats : 0;
    this.horizon = this.startPos;
    this.tempo = new TempoMap(this.startPos, sink.clock() + START_LEAD_SEC, opts.bpm);
  }

  start(): void {
    if (this.stopped || this.interval !== null) return;
    this.tick();
    if (!this.stopped && !this.reachedEnd) this.interval = setInterval(() => this.tick(), TIMER_MS);
  }

  stop(): void {
    if (this.stopped) return;
    this.frozenPos = this.unwrappedNow();
    this.stopped = true;
    this.clearTimers();
    for (const s of this.sounds) s.kill();
    this.sounds = [];
    this.opts.onStop?.();
  }

  isStopped(): boolean {
    return this.stopped;
  }

  currentBeat(): number {
    let pos = this.frozenPos ?? this.unwrappedNow();
    pos = Math.max(pos, this.startPos);
    if (!this.looping) pos = Math.min(pos, this.total);
    return this.songBeat(pos);
  }

  /** Takes effect at the scheduling horizon (≤ 0.12 s ahead); the song position is kept. */
  setBpm(bpm: number): void {
    if (this.stopped) return;
    const at = Math.max(this.horizon, this.unwrappedNow());
    this.tempo.setBpm(at, bpm);
  }

  get bpm(): number {
    return this.tempo.bpm;
  }

  /**
   * Song beat → performance.now() ms. Negative beats are count-in beats. While looping, the occurrence
   * of `beat` (taken modulo the song length) nearest to the current position is used, so a step just
   * played or coming up next maps to the right pass. Future beats assume the current tempo.
   */
  beatToPerfMs(beat: number): number {
    if (!Number.isFinite(beat)) return this.sink.perfNow();
    let pos = beat;
    if (beat >= 0 && this.looping) {
      const b = beat % this.total;
      const cur = Math.max(this.unwrappedNow(), 0);
      const k = Math.max(0, Math.round((cur - b) / this.total));
      pos = b + k * this.total;
    }
    return this.sink.toPerfMs(this.tempo.timeOf(pos));
  }

  // ─── internals ──────────────────────────────────────────────────────────

  private unwrappedNow(): number {
    return this.tempo.posAt(this.sink.clock());
  }

  private songBeat(pos: number): number {
    if (pos < 0) return pos;
    if (this.looping) return ((pos % this.total) + this.total) % this.total;
    return pos;
  }

  private clearTimers(): void {
    if (this.interval !== null) clearInterval(this.interval);
    this.interval = null;
    for (const t of this.timeouts) clearTimeout(t);
    this.timeouts.clear();
  }

  private later(atClock: number, fn: () => void): void {
    const delay = Math.max(0, this.sink.toPerfMs(atClock) - this.sink.perfNow());
    const t: Timer = setTimeout(() => {
      this.timeouts.delete(t);
      if (!this.stopped || this.reachedEnd) fn();
    }, delay);
    this.timeouts.add(t);
  }

  private tick(): void {
    if (this.stopped || this.reachedEnd) return;
    const now = this.sink.clock();
    this.sounds = this.sounds.filter((s) => s.end > now);

    // Starved timer (e.g. background tab): don't burst-play the missed events, jump to now.
    if (this.tempo.timeOf(this.horizon) < now - LATE_SKIP_SEC) this.horizon = this.tempo.posAt(now);

    let until = this.tempo.posAt(now + LOOKAHEAD_SEC);
    if (!this.looping) until = Math.min(until, this.total);
    if (until > this.horizon) {
      this.scheduleWindow(this.horizon, until, now);
      this.horizon = until;
    }

    if (!this.looping && this.horizon >= this.total) {
      this.reachedEnd = true;
      if (this.interval !== null) clearInterval(this.interval);
      this.interval = null;
      this.later(this.tempo.timeOf(this.total), () => {
        if (this.stopped) return;
        this.frozenPos = this.total;
        this.stopped = true;
        this.clearTimers();
        this.opts.onStop?.();
        this.opts.onEnd?.();
      });
    }
  }

  /** Schedule everything in the unwrapped window [from, to). */
  private scheduleWindow(from: number, to: number, now: number): void {
    for (const e of this.tl.countIn) if (e.beat >= from && e.beat < to) this.playAt(e, e.beat, now);
    // A pickup is played once, before the first pass (looping returns to it through the pass's own end).
    for (const e of this.tl.pickup) if (e.beat >= from && e.beat < to) this.playAt(e, e.beat, now);

    if (to > 0 && this.total > 0) {
      const a = Math.max(from, 0);
      if (this.looping) {
        for (let k = Math.floor(a / this.total); k * this.total < to; k++) {
          const base = k * this.total;
          this.playRange(Math.max(a - base, 0), Math.min(to - base, this.total), base, now);
        }
      } else {
        this.playRange(a, Math.min(to, this.total), 0, now);
      }
    }

    if (this.opts.onBeat) {
      const onBeat = this.opts.onBeat;
      for (let n = Math.ceil(from); n < to; n++) {
        if (!this.looping && n >= this.total) break;
        const beat = this.songBeat(n);
        this.later(this.tempo.timeOf(n), () => onBeat(beat));
      }
    }
  }

  private playRange(lo: number, hi: number, base: number, now: number): void {
    if (hi <= lo) return;
    const ev = this.tl.events;
    for (let i = lowerBound(ev, lo); i < ev.length && ev[i].beat < hi; i++) this.playAt(ev[i], base + ev[i].beat, now);
  }

  private playAt(e: TimelineEvent, pos: number, now: number): void {
    const when = Math.max(this.tempo.timeOf(pos), now);
    const s = this.sink.play(e, when, this.tempo.spbAt(pos));
    if (s) this.sounds.push(s);
  }
}
