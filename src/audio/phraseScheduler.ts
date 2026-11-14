/**
 * Lookahead scheduler for "play now" phrases (playNotes / playRecording): only the notes falling in the
 * next PHRASE_LOOKAHEAD_SEC of the clock become audio voices; a TIMER_MS timer walks through the rest.
 *
 * Why not schedule the whole phrase up front: a session recording can hold thousands of notes. Creating
 * a voice for each at once blocks the main thread and fills the polyphony cap with notes that have not
 * started yet, so the cap would steal (silence) the very notes that are about to play.
 *
 * The clock is injected (AudioContext.currentTime normally), so this runs in unit tests.
 */
import { TIMER_MS } from './backingScheduler';

/** How far ahead of the clock phrase notes are turned into voices. */
export const PHRASE_LOOKAHEAD_SEC = 0.25;
/** A note this late (starved timer) is skipped instead of being played in a burst. */
const LATE_SKIP_SEC = 0.2;

export interface PhraseNote {
  /** Seconds after the phrase start. */
  offset: number;
  midi: number;
  velocity: number;
  durSec: number;
}

export interface PhraseSink {
  /** Current clock time in seconds. */
  clock(): number;
  /** Sound one note at clock time `when`. */
  play(n: PhraseNote, when: number): void;
}

export class PhraseRun {
  private readonly notes: PhraseNote[];
  private next = 0;
  private interval: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  /**
   * @param t0 clock time of offset 0.
   * @param onDone called once when every note has been handed to the sink, or on stop().
   */
  constructor(
    private readonly sink: PhraseSink,
    notes: readonly PhraseNote[],
    private readonly t0: number,
    private readonly onDone?: () => void,
  ) {
    this.notes = [...notes].sort((a, b) => a.offset - b.offset);
  }

  start(): void {
    if (this.stopped || this.interval !== null) return;
    this.tick();
    if (!this.stopped) this.interval = setInterval(() => this.tick(), TIMER_MS);
  }

  /** Stops scheduling further notes (already scheduled voices are the caller's to silence). */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.interval !== null) clearInterval(this.interval);
    this.interval = null;
    this.onDone?.();
  }

  isStopped(): boolean {
    return this.stopped;
  }

  /** Number of notes not yet handed to the sink. */
  remaining(): number {
    return this.stopped ? 0 : this.notes.length - this.next;
  }

  private tick(): void {
    if (this.stopped) return;
    const now = this.sink.clock();
    const horizon = now + PHRASE_LOOKAHEAD_SEC;
    while (this.next < this.notes.length) {
      const n = this.notes[this.next];
      const when = this.t0 + n.offset;
      if (when >= horizon) break;
      this.next++;
      if (when < now - LATE_SKIP_SEC) continue;
      this.sink.play(n, Math.max(when, now));
    }
    if (this.next >= this.notes.length) this.stop();
  }
}
