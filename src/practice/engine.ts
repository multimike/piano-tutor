/**
 * Practice engine — pure and deterministic: the caller passes timestamps (performance.now() ms).
 *
 * WAIT mode: the current step waits until all player notes of the step are pressed (pressed since the
 *   step became active; notes may already be held from before only if they are tied/sustained — simplest
 *   rule: a note counts if it was pressed (note-on) after the previous step completed, OR it is held and
 *   also belonged to the previous step's player notes (allows holding a common tone)). Extra wrong notes
 *   are counted but don't block. Hesitation = completion time − activation time.
 *   Chord-change gap = hesitation of chord-change steps, recorded under transition "PrevSym→NextSym".
 *   Steps with no player notes (e.g. other hand only) auto-complete.
 * PLAYALONG mode: time advances by tempo from start(); a step is due at beatToMs(step.startBeat).
 *   A note-on within ±windowMs (default 180) of a due step's expected note counts as a hit for that note;
 *   a step is hit if all its player notes are hit; timing error = mean |onset − due|. Steps more than
 *   windowMs in the past with missing notes are marked missed. Chord-change gap = onset error of the
 *   chord-change step (late = positive).
 * Looping: if config.loop, after the last step it restarts at step 0 (stats keep accumulating; `loops` counts).
 *
 * Implementation decisions (where the contract leaves room):
 * - Clock: beat 0 is due exactly at the `start(nowMs)` time. The count-in is the UI's job — it calls
 *   start() at the moment the count-in ends (i.e. when beat 1 of the first bar should sound).
 *   beatToMs(beat) = anchorMs + (beat − anchorBeat) × 60000 / bpm(), with the anchor (startMs, 0) at
 *   start and re-anchored to (nowMs, current beat) by setTempoFactor so the beat position is continuous.
 *   Beats passed to beatToMs are SESSION beats: on loop pass L a step is due at
 *   beatToMs(L × loopBeats + step.startBeat). `state.beat` is the position inside the arrangement.
 * - Chord changes are judged FOR THE PLAYER'S HANDS: a step is a chord change for the player when it has
 *   player notes and its chord differs from the previous step that has player notes (see
 *   playerChordChanges). Step.isChordChange is computed from all notes, so e.g. in 'waltz' (LH root on 1,
 *   RH chord on 2 and 3) the right hand's first chord of a bar would otherwise never count as a change.
 *   "The previous step" of a transition and of a held common tone is likewise the previous step the
 *   player played, not a step the app played for the other hand.
 * - Wait-mode held common tones: a note held over from the previous step only counts on a CHORD-CHANGE
 *   step (that is where holding a common tone is good technique). Within one chord (e.g. the 'pulse'
 *   style re-striking the chord every beat) every note must be struck again. In addition a step is
 *   never completed by held notes alone: at least one note has to be freshly pressed (so C→C7 played
 *   with the left hand alone still needs the bass re-struck). A carried-over note that is released
 *   before the step completes stops counting until it is pressed again.
 * - Wait-mode scoring: a step is 'hit' when completed with ≤ 1 wrong note during it, else 'partial'.
 *   Hesitation is recorded for every completed step (hit or not) in timingErrorsMs, and chord-change
 *   hesitation additionally under its transition — EXCEPT the first step played after start(): the time
 *   before it is the learner getting settled (hands to the keys, a look at the lights), not hesitation.
 *   That step still counts as attempted / hit, but its 'stepComplete' carries no `ms` and it records no
 *   timing or transition.
 * - Wrong notes: a note that is neither a player note of the relevant step nor a note of the hand the
 *   app is playing (hands ≠ 'both' — playing along with the other hand is not "wrong"). In playalong,
 *   a right note at the wrong time (outside the window) or a repeated strike is not a wrong note either;
 *   the step's miss already accounts for it. Wrong notes never block progress.
 * - Steps with no player notes (for the chosen hands) are marked 'hit' in `results` but are not
 *   attempted: they don't count in stepsTotal and emit no events. If NO step has player notes, a looping
 *   wait-mode session finishes instead of spinning forever.
 * - Transitions: key = `${chordSymbol(prev)}→${chordSymbol(next)}` (symbols spelled in the chart key)
 *   where prev is the chord of the step played just before (on a loop, the last step of the previous
 *   pass). The very first step of the session has no transition; same-symbol "changes" are skipped.
 *   A 'chordChange' event (ms = gap, transition = key) follows the step's 'stepComplete' event.
 *   Playalong gap = signed onset error of the LAST note of the chord to land (when the chord was
 *   complete), so it may be negative when the change was early. Only fully hit steps record a gap.
 * - Results: `results[i]` is the result of step i in the current pass; all reset to 'pending' at each
 *   'loop' event. In playalong a step is set 'pending' when its window opens, and a step of the
 *   previous pass whose window is still open when the new pass starts writes its result when resolved.
 *   The 'loop' event (and `loops` increment) fires when step 0 of the new pass becomes active (wait) or
 *   its timing window opens (playalong).
 * - stop(): a step in progress counts as attempted (not hit, marked 'partial') only if the player
 *   struck at least one of its notes / any note during it (wait), or got at least one note of it
 *   (playalong). In playalong, stop() first resolves steps whose window already closed.
 * - durationMs = (stop time, or the natural finish time if the session finished before stop) − start.
 *   While running it is lastSeenTime − start.
 * - velocityStdDev = population std-dev of the velocities of every note-on received while running.
 * - A note-on with velocity 0 is treated as a note-off (MIDI running-status convention).
 * - Playalong clock sync: syncClock(sessionBeat, perfMs, now) re-anchors the beat clock to an external
 *   clock (the audio backing) so drift / a late audio start is absorbed; steps not yet due are re-timed.
 * - Events of a step ('stepComplete', 'stepMissed', 'chordChange') carry `loop`, the pass the step
 *   belongs to (playalong events may resolve slightly out of order around a pass boundary).
 * - start() on an engine that is not idle is ignored. Events produced by start() or setTempoFactor()
 *   (which return void) are queued and returned by the next input()/tick() call.
 * - How it sounds (practice/touch SoundTracker): every matched player note (velocity, hand, bar position,
 *   written length), every key release and every pedal change (sustain()) is collected in both modes,
 *   plus each chord change the learner played (wait: every completed chord-change step; play-along: every
 *   fully hit one), from its first to its last note. stop() adds the result to the stats as the optional
 *   `pedal`, `touch` and `length` fields; getState().stats leaves them out while playing. They never
 *   change accuracy, results or events.
 */
import type { Arrangement, Hand, HandsMode, Midi, NoteInput, PracticeMode, SessionStats, StyleFeel, TransitionStat } from '../core/types';
import { accompanimentNotes, playerNotes, styleFeel } from '../core/patterns';
import { chordSymbol } from '../core/theory';
import { safeBpm } from '../audio/tempoMap';
import { SoundTracker } from './touch';

export const DEFAULT_WINDOW_MS = 180;

export interface EngineConfig {
  arrangement: Arrangement;
  mode: PracticeMode;
  hands: HandsMode;
  /** Multiplies chart bpm. */
  tempoFactor: number;
  loop: boolean;
  windowMs?: number;
  /** The feel the touch is measured against (accent plan). Default: the arrangement's style's own feel. */
  feel?: StyleFeel;
}

export type StepResult = 'pending' | 'hit' | 'partial' | 'missed';

export interface EngineEvent {
  type: 'stepComplete' | 'stepMissed' | 'wrongNote' | 'loop' | 'finished' | 'chordChange';
  stepIndex: number;
  midi?: Midi;
  /** For stepComplete: hesitation (wait) or timing error (playalong) in ms. For chordChange: the gap. */
  ms?: number;
  /** Notes the player pressed for this step (for colour feedback). */
  played?: Midi[];
  /** For chordChange: the transition key, e.g. "G→Am". */
  transition?: string;
  /** For stepComplete / stepMissed / chordChange: the loop pass (0-based) the step belongs to. */
  loop?: number;
}

export interface EngineState {
  status: 'idle' | 'running' | 'finished';
  stepIndex: number;
  /** Player notes still needed for the current step (wait mode) / next due step (playalong). */
  expected: Midi[];
  held: Midi[];
  /** Fractional beat position (playalong: from clock; wait: start beat of current step). */
  beat: number;
  /** ms since current step became active (wait) or since it was due (playalong, may be negative). */
  msSinceStepActive: number;
  results: StepResult[];
  loops: number;
  stats: SessionStats;
}

// ─── Internal state ─────────────────────────────────────────────────────────

interface WaitStep {
  activatedMs: number;
  /** Notes that currently count (fresh presses + held carry-overs). */
  satisfied: Set<Midi>;
  /** Notes struck during this step. */
  fresh: Set<Midi>;
  /** Notes carried over (held) from the previous step and not struck again yet. */
  carried: Set<Midi>;
  wrong: number;
  played: Midi[];
  /** Any note-on happened during this step. */
  touched: boolean;
  /** When the first note of this step was struck (the start of the chord, for the pedal window). */
  firstOnMs?: number;
}

interface PlayInstance {
  stepIndex: number;
  loop: number;
  absBeat: number;
  dueMs: number;
  needed: Set<Midi>;
  /** midi → onset ms */
  hits: Map<Midi, number>;
  played: Midi[];
}

interface Pointer {
  loop: number;
  idx: number;
}

const RECENT_KEEP = 4;

/** Indices of the steps that have player notes for `hands`. */
function playerStepIndices(arrangement: Arrangement, hands: HandsMode): number[] {
  const out: number[] = [];
  arrangement.steps.forEach((s, i) => {
    if (playerNotes(s, hands).length > 0) out.push(i);
  });
  return out;
}

/**
 * Chord-change flag per step FOR THE PLAYER: true when the step has player notes (for `hands`) and it is
 * the first such step of the arrangement or its chord differs from the previous step with player notes.
 * Steps without player notes are false. With hands 'both' this equals Step.isChordChange for every
 * step with notes.
 */
export function playerChordChanges(arrangement: Arrangement, hands: HandsMode): boolean[] {
  const out = arrangement.steps.map(() => false);
  let prevChord: number | null = null;
  for (const i of playerStepIndices(arrangement, hands)) {
    const c = arrangement.steps[i].chordIndex;
    out[i] = prevChord === null || c !== prevChord;
    prevChord = c;
  }
  return out;
}

/** True when at least one step has notes for the player's hands. */
export function hasPlayerNotes(arrangement: Arrangement, hands: HandsMode): boolean {
  return arrangement.steps.some((s) => playerNotes(s, hands).length > 0);
}

function uniqueSorted(xs: Iterable<Midi>): Midi[] {
  return [...new Set(xs)].sort((a, b) => a - b);
}

function stdDev(xs: number[]): number {
  if (xs.length === 0) return 0;
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  const v = xs.reduce((s, x) => s + (x - mean) * (x - mean), 0) / xs.length;
  return Math.sqrt(v);
}

export class PracticeEngine {
  private readonly cfg: EngineConfig;
  private readonly windowMs: number;
  /** Unique, sorted player notes per step. */
  private readonly player: Midi[][];
  /** Notes of the hand the app plays, per step. */
  private readonly accomp: Set<Midi>[];
  /** Chord symbol per chart event. */
  private readonly symbols: string[];
  /** Chord change for the player's hands, per step (see playerChordChanges). */
  private readonly changes: boolean[];
  /** Previous step with player notes, per step (null for the first one of the arrangement). */
  private readonly prevPlayer: (number | null)[];
  /** Last step with player notes (the predecessor of the first one on a loop). */
  private readonly lastPlayer: number | null;
  /** Length of one pass in beats. */
  private readonly loopBeats: number;
  /** Hand and written length (beats) of each player note, per step. */
  private readonly playerInfo: Map<Midi, { hand: Hand; beats: number }>[];
  /** Pedal, touch and note lengths (see practice/touch). */
  private readonly sound: SoundTracker;

  private status: 'idle' | 'running' | 'finished' = 'idle';
  private startMs: number | undefined;
  private stopMs: number | undefined;
  private finishedMs: number | undefined;
  private lastNow = 0;

  private factor: number;
  private anchorMs = 0;
  private anchorBeat = 0;

  private readonly held = new Set<Midi>();
  private results: StepResult[];
  private loops = 0;
  private queued: EngineEvent[] = [];

  // Stats accumulators.
  private stepsTotal = 0;
  private stepsHit = 0;
  private wrongNotes = 0;
  private readonly timingErrors: number[] = [];
  private readonly transitions = new Map<string, number[]>();
  private readonly velocities: number[] = [];

  // Wait mode.
  private stepIndex = 0;
  private prevIndex: number | null = null;
  private ws: WaitStep | null = null;
  /** The next completed step is the first one after start(): its timing is not hesitation. */
  private untimedNext = false;

  // Playalong mode.
  private next: Pointer | null = null;
  private open: PlayInstance[] = [];
  private recent: PlayInstance[] = [];

  constructor(config: EngineConfig) {
    const bpm = config.arrangement.chart.bpm;
    if (!(bpm > 0) || !Number.isFinite(bpm)) throw new RangeError(`Invalid chart bpm: ${bpm}`);
    PracticeEngine.checkFactor(config.tempoFactor);
    this.cfg = config;
    this.factor = config.tempoFactor;
    this.windowMs = Math.max(0, config.windowMs ?? DEFAULT_WINDOW_MS);
    const { arrangement, hands } = config;
    this.player = arrangement.steps.map((s) => uniqueSorted(playerNotes(s, hands).map((n) => n.midi)));
    this.accomp = arrangement.steps.map((s) => new Set(accompanimentNotes(s, hands).map((n) => n.midi)));
    this.playerInfo = arrangement.steps.map((s) => {
      const info = new Map<Midi, { hand: Hand; beats: number }>();
      for (const n of playerNotes(s, hands)) if (!info.has(n.midi)) info.set(n.midi, { hand: n.hand, beats: n.beats });
      return info;
    });
    this.sound = new SoundTracker(config.feel ?? styleFeel(arrangement.styleId));
    this.changes = playerChordChanges(arrangement, hands);
    const playable = playerStepIndices(arrangement, hands);
    this.prevPlayer = arrangement.steps.map(() => null);
    playable.forEach((i, k) => {
      this.prevPlayer[i] = k > 0 ? playable[k - 1] : null;
    });
    this.lastPlayer = playable.length ? playable[playable.length - 1] : null;
    const chart = arrangement.chart;
    this.symbols = chart.events.map((e) => chordSymbol(e.chord, chart.key, chart.mode));
    const noteEnd = arrangement.notes.reduce((m, n) => Math.max(m, n.startBeat + n.beats), 0);
    const lastStart = arrangement.steps.reduce((m, s) => Math.max(m, s.startBeat), 0);
    let lb = Math.max(arrangement.totalBeats, chart.totalBeats, noteEnd);
    if (!(lb > lastStart)) lb = lastStart + 1;
    this.loopBeats = lb;
    this.results = arrangement.steps.map(() => 'pending');
  }

  private static checkFactor(f: number): void {
    if (!(f > 0) || !Number.isFinite(f)) throw new RangeError(`Invalid tempo factor: ${f}`);
  }

  private get steps() {
    return this.cfg.arrangement.steps;
  }

  /** Beat 0 is due at `nowMs` (call it when the UI's count-in ends). Ignored unless idle. */
  start(nowMs: number): void {
    if (this.status !== 'idle') return;
    this.status = 'running';
    this.startMs = nowMs;
    this.lastNow = nowMs;
    this.anchorMs = nowMs;
    this.anchorBeat = 0;
    this.sound.begin();
    const out: EngineEvent[] = [];
    if (this.steps.length === 0) {
      this.finish(nowMs, out);
    } else if (this.cfg.mode === 'wait') {
      this.untimedNext = true;
      this.waitActivate(0, null, nowMs, out);
    } else {
      this.next = { loop: 0, idx: 0 };
      this.advance(nowMs, out);
    }
    this.queued.push(...out);
  }

  /** Feed every note input (from any source). Returns events produced. */
  input(e: NoteInput): EngineEvent[] {
    const out = this.takeQueued();
    const isOn = e.type === 'on' && e.velocity > 0;
    if (this.status === 'running') this.lastNow = Math.max(this.lastNow, e.timeMs);
    if (!isOn) {
      this.held.delete(e.midi);
      if (this.status !== 'idle') this.sound.noteOff(e.midi, e.timeMs); // also a last chord let go after the finish
      if (this.status === 'running' && this.cfg.mode === 'wait') this.waitNoteOff(e.midi);
      if (this.status === 'running' && this.cfg.mode === 'playalong') this.advance(e.timeMs, out);
      return out;
    }
    this.held.add(e.midi);
    if (this.status !== 'running') return out;
    if (this.cfg.mode === 'playalong') this.advance(e.timeMs, out);
    // The session may have just finished (playalong, past the last step).
    if (this.status !== 'running') return out;
    this.velocities.push(e.velocity);
    if (this.cfg.mode === 'wait') this.waitNoteOn(e, out);
    else this.playNoteOn(e, out);
    return out;
  }

  /**
   * The sustain pedal went down or came up (real CC64 or the virtual pedal, see MidiManager.onSustain).
   * Call it for every change, and once before start() if the pedal is already down. Measured only.
   */
  sustain(down: boolean, timeMs: number): void {
    if (this.status === 'finished') return;
    this.sound.pedal(down, timeMs);
  }

  /** Advance time (playalong: marks missed steps; both: updates msSinceStepActive). */
  tick(nowMs: number): EngineEvent[] {
    const out = this.takeQueued();
    if (this.status !== 'running') return out;
    this.lastNow = Math.max(this.lastNow, nowMs);
    if (this.cfg.mode === 'playalong') this.advance(nowMs, out);
    return out;
  }

  stop(nowMs: number): SessionStats {
    if (this.status === 'running') {
      this.lastNow = Math.max(this.lastNow, nowMs);
      if (this.cfg.mode === 'playalong') this.advance(nowMs, this.queued);
    }
    if (this.status === 'running') {
      if (this.cfg.mode === 'wait') {
        if (this.ws && this.ws.touched) {
          this.stepsTotal++;
          this.results[this.stepIndex] = 'partial';
        }
      } else {
        for (const inst of this.open) {
          if (inst.needed.size > 0 && inst.hits.size > 0) {
            this.stepsTotal++;
            this.results[inst.stepIndex] = 'partial';
          }
        }
      }
    }
    if (this.stopMs === undefined) this.stopMs = this.startMs === undefined ? nowMs : Math.max(nowMs, this.startMs);
    this.status = 'finished';
    this.ws = null;
    this.open = [];
    this.next = null;
    return this.stats(true);
  }

  getState(): EngineState {
    const base = {
      status: this.status,
      held: uniqueSorted(this.held),
      results: [...this.results],
      loops: this.loops,
      stats: this.stats(),
    };
    if (this.cfg.mode === 'wait') {
      const step = this.steps[this.stepIndex];
      const ws = this.status === 'running' ? this.ws : null;
      return {
        ...base,
        stepIndex: this.stepIndex,
        expected: ws ? this.waitExpected(ws) : [],
        beat: step ? step.startBeat : 0,
        msSinceStepActive: ws ? this.lastNow - ws.activatedMs : 0,
      };
    }
    // Playalong.
    const beat = this.playBeat();
    if (this.status !== 'running') {
      return { ...base, stepIndex: this.lastStepIndex(), expected: [], beat, msSinceStepActive: 0 };
    }
    const focus = this.open.find((i) => i.needed.size > 0);
    if (focus) {
      return {
        ...base,
        stepIndex: focus.stepIndex,
        expected: [...focus.needed].filter((m) => !focus.hits.has(m)).sort((a, b) => a - b),
        beat,
        msSinceStepActive: this.lastNow - focus.dueMs,
      };
    }
    const up = this.peekPlayable();
    if (up) {
      return {
        ...base,
        stepIndex: up.idx,
        expected: [...this.player[up.idx]],
        beat,
        msSinceStepActive: this.lastNow - this.beatToMs(this.absBeat(up)),
      };
    }
    return { ...base, stepIndex: this.lastStepIndex(), expected: [], beat, msSinceStepActive: 0 };
  }

  /**
   * Effective bpm (chart bpm × tempoFactor), clamped like the audio engine (audio/tempoMap safeBpm,
   * 20–400) so due times, lights and sound agree for imports with extreme file tempos.
   */
  bpm(): number {
    return safeBpm(this.cfg.arrangement.chart.bpm * this.factor);
  }

  /**
   * For playalong: performance.now() ms when a (session) beat is due. Beat 0 = start() time; on loop
   * pass L, step s is at beat L × loopLengthBeats() + s.startBeat. Before start() beat 0 is at 0 ms.
   */
  beatToMs(beat: number): number {
    return this.anchorMs + ((beat - this.anchorBeat) * 60000) / this.bpm();
  }

  /** Inverse of beatToMs: the session beat at a given time. */
  msToBeat(ms: number): number {
    return this.anchorBeat + ((ms - this.anchorMs) * this.bpm()) / 60000;
  }

  /** Length of one pass through the arrangement in beats (used to place looped steps). */
  loopLengthBeats(): number {
    return this.loopBeats;
  }

  /** Change tempo mid-session (keeps current beat position). */
  setTempoFactor(f: number, nowMs: number): void {
    PracticeEngine.checkFactor(f);
    if (this.status === 'running') {
      this.lastNow = Math.max(this.lastNow, nowMs);
      // Settle what was already due at the old tempo.
      if (this.cfg.mode === 'playalong') this.advance(nowMs, this.queued);
      const beatNow = this.msToBeat(nowMs);
      this.anchorMs = nowMs;
      this.anchorBeat = beatNow;
      this.factor = f;
      // Steps already due keep their due time; future ones follow the new tempo.
      for (const inst of this.open) {
        if (inst.absBeat > beatNow) inst.dueMs = this.beatToMs(inst.absBeat);
      }
    } else {
      this.factor = f;
    }
  }

  /**
   * Playalong: re-anchor the beat clock so session beat `sessionBeat` is due at `perfMs` (e.g. the
   * backing's beatToPerfMs, which follows the audio device clock). Steps already due keep their due
   * time; later ones are re-timed. Ignored unless running in playalong or for non-finite input.
   */
  syncClock(sessionBeat: number, perfMs: number, nowMs: number): void {
    if (this.status !== 'running' || this.cfg.mode !== 'playalong') return;
    if (!Number.isFinite(sessionBeat) || !Number.isFinite(perfMs) || !Number.isFinite(nowMs)) return;
    this.lastNow = Math.max(this.lastNow, nowMs);
    this.advance(nowMs, this.queued);
    if (this.status !== 'running') return;
    this.anchorBeat = sessionBeat;
    this.anchorMs = perfMs;
    for (const inst of this.open) {
      if (inst.dueMs > nowMs) inst.dueMs = this.beatToMs(inst.absBeat);
    }
  }

  // ─── Shared helpers ───────────────────────────────────────────────────────

  private takeQueued(): EngineEvent[] {
    const q = this.queued;
    this.queued = [];
    return q;
  }

  /** `full` adds how it sounded (pedal, touch, note lengths); the live state leaves it out. */
  private stats(full = false): SessionStats {
    const transitions: TransitionStat[] = [...this.transitions].map(([key, gaps]) => ({ key, gapsMs: [...gaps] }));
    let durationMs = 0;
    if (this.startMs !== undefined) {
      const end =
        this.finishedMs !== undefined
          ? Math.min(this.finishedMs, this.stopMs ?? Infinity)
          : this.stopMs ?? this.lastNow;
      durationMs = Math.max(0, end - this.startMs);
    }
    return {
      stepsTotal: this.stepsTotal,
      stepsHit: this.stepsHit,
      wrongNotes: this.wrongNotes,
      timingErrorsMs: [...this.timingErrors],
      transitions,
      accuracy: this.stepsTotal > 0 ? this.stepsHit / this.stepsTotal : 0,
      velocityStdDev: stdDev(this.velocities),
      durationMs,
      ...(full ? this.sound.stats() : {}),
    };
  }

  /** Hand the matched player note to the sound tracker. */
  private trackNote(e: NoteInput, stepIndex: number, loop: number): void {
    const info = this.playerInfo[stepIndex].get(e.midi);
    const step = this.steps[stepIndex];
    if (!info || !step) return;
    const bpb = this.cfg.arrangement.chart.beatsPerBar > 0 ? this.cfg.arrangement.chart.beatsPerBar : 4;
    const beatMs = 60000 / this.bpm();
    const pos = ((step.startBeat % bpb) + bpb) % bpb;
    this.sound.noteOn({
      midi: e.midi,
      velocity: e.velocity,
      source: e.source,
      hand: info.hand,
      strike: loop * this.steps.length + stepIndex,
      pos,
      timeMs: e.timeMs,
      writtenMs: info.beats * beatMs,
      beatMs,
    });
  }

  private finish(at: number, out: EngineEvent[]): void {
    if (this.status !== 'running') return;
    this.status = 'finished';
    this.finishedMs = at;
    out.push({ type: 'finished', stepIndex: this.lastStepIndex() });
  }

  private lastStepIndex(): number {
    return Math.max(0, this.steps.length - 1);
  }

  private resetResults(): void {
    this.results = this.steps.map(() => 'pending');
  }

  /** Transition key from step `prev` to step `cur`, or null if there is no real chord change. */
  private transitionKey(prev: number | null, cur: number): string | null {
    if (prev === null) return null;
    const step = this.steps[cur];
    if (!this.changes[cur]) return null;
    const a = this.symbols[this.steps[prev].chordIndex];
    const b = this.symbols[step.chordIndex];
    if (a === undefined || b === undefined || a === b) return null;
    return `${a}→${b}`;
  }

  private recordTransition(key: string, ms: number): void {
    const list = this.transitions.get(key);
    if (list) list.push(ms);
    else this.transitions.set(key, [ms]);
  }

  // ─── Wait mode ────────────────────────────────────────────────────────────

  /** Next step index after `i`, handling loop / finish. Null when finished. */
  private waitNext(i: number, now: number, out: EngineEvent[]): number | null {
    if (i + 1 < this.steps.length) return i + 1;
    if (this.cfg.loop) {
      this.loops++;
      this.resetResults();
      out.push({ type: 'loop', stepIndex: 0 });
      return 0;
    }
    this.finish(now, out);
    return null;
  }

  /** Make step `idx` current (auto-completing steps without player notes). */
  private waitActivate(idx: number, prev: number | null, now: number, out: EngineEvent[]): void {
    let i = idx;
    let p = prev;
    let skipped = 0;
    for (;;) {
      this.stepIndex = i;
      this.prevIndex = p;
      const needed = this.player[i];
      if (needed.length > 0) {
        const ws: WaitStep = {
          activatedMs: now,
          satisfied: new Set(),
          fresh: new Set(),
          carried: new Set(),
          wrong: 0,
          played: [],
          touched: false,
        };
        if (p !== null && this.changes[i]) {
          const prevNotes = this.player[p];
          for (const m of needed) {
            if (this.held.has(m) && prevNotes.includes(m)) {
              ws.carried.add(m);
              ws.satisfied.add(m);
              ws.played.push(m);
            }
          }
        }
        this.ws = ws;
        return;
      }
      this.ws = null;
      this.results[i] = 'hit';
      skipped++;
      if (skipped > this.steps.length) {
        // Nothing to play for these hands: don't loop forever.
        this.finish(now, out);
        return;
      }
      const n = this.waitNext(i, now, out);
      if (n === null) return;
      // `p` stays the last step the player played: a skipped (other hand) step is not "previous".
      i = n;
    }
  }

  /** Notes still to press; when only held carry-overs remain, those must be struck again. */
  private waitExpected(ws: WaitStep): Midi[] {
    const needed = this.player[this.stepIndex];
    const missing = needed.filter((m) => !ws.satisfied.has(m));
    return missing.length === 0 && ws.fresh.size === 0 ? [...needed] : missing;
  }

  private waitNoteOn(e: NoteInput, out: EngineEvent[]): void {
    const ws = this.ws;
    if (!ws) return;
    const m = e.midi;
    const t = e.timeMs;
    const idx = this.stepIndex;
    ws.touched = true;
    ws.played.push(m);
    if (this.player[idx].includes(m)) {
      if (ws.firstOnMs === undefined) ws.firstOnMs = t;
      this.trackNote(e, idx, this.loops);
      ws.fresh.add(m);
      ws.carried.delete(m);
      ws.satisfied.add(m);
    } else if (!this.accomp[idx].has(m)) {
      ws.wrong++;
      this.wrongNotes++;
      out.push({ type: 'wrongNote', stepIndex: idx, midi: m });
    }
    if (ws.satisfied.size === this.player[idx].length && ws.fresh.size > 0) this.waitComplete(t, out);
  }

  private waitNoteOff(m: Midi): void {
    const ws = this.ws;
    if (ws && ws.carried.has(m)) {
      ws.carried.delete(m);
      ws.satisfied.delete(m);
    }
  }

  private waitComplete(t: number, out: EngineEvent[]): void {
    const ws = this.ws;
    if (!ws) return;
    const idx = this.stepIndex;
    const hesitation = Math.max(0, t - ws.activatedMs);
    const timed = !this.untimedNext;
    this.untimedNext = false;
    const hit = ws.wrong <= 1;
    const loop = this.loops;
    this.results[idx] = hit ? 'hit' : 'partial';
    this.stepsTotal++;
    if (hit) this.stepsHit++;
    const played = uniqueSorted(ws.played);
    if (timed) {
      this.timingErrors.push(hesitation);
      out.push({ type: 'stepComplete', stepIndex: idx, ms: hesitation, played, loop });
      const key = this.transitionKey(this.prevIndex, idx);
      if (key) {
        this.recordTransition(key, hesitation);
        this.sound.change(key, ws.firstOnMs ?? t, t);
        out.push({ type: 'chordChange', stepIndex: idx, ms: hesitation, transition: key, loop });
      }
    } else {
      out.push({ type: 'stepComplete', stepIndex: idx, played, loop });
    }
    this.ws = null;
    const n = this.waitNext(idx, t, out);
    if (n !== null) this.waitActivate(n, idx, t, out);
  }

  // ─── Playalong mode ───────────────────────────────────────────────────────

  private absBeat(p: Pointer): number {
    return p.loop * this.loopBeats + this.steps[p.idx].startBeat;
  }

  private advancePointer(p: Pointer): Pointer | null {
    if (p.idx + 1 < this.steps.length) return { loop: p.loop, idx: p.idx + 1 };
    return this.cfg.loop ? { loop: p.loop + 1, idx: 0 } : null;
  }

  /** The next not-yet-open step that has player notes (looks at most one pass ahead). */
  private peekPlayable(): Pointer | null {
    let p = this.next;
    for (let n = 0; p && n <= this.steps.length; n++) {
      if (this.player[p.idx].length > 0) return p;
      p = this.advancePointer(p);
    }
    return null;
  }

  /** Position inside the arrangement for the state. */
  private playBeat(): number {
    if (this.startMs === undefined) return 0;
    const abs = Math.max(0, this.msToBeat(this.lastNow));
    return this.cfg.loop ? abs % this.loopBeats : abs;
  }

  /** Process openings and expiries up to `now` in chronological order. */
  private advance(now: number, out: EngineEvent[]): void {
    if (this.status !== 'running') return;
    const w = this.windowMs;
    for (;;) {
      const openAt = this.next ? this.beatToMs(this.absBeat(this.next)) - w : Infinity;
      let exp: PlayInstance | undefined;
      let expAt = Infinity;
      for (const inst of this.open) {
        const at = inst.needed.size === 0 ? inst.dueMs : inst.dueMs + w;
        if (at < expAt) {
          expAt = at;
          exp = inst;
        }
      }
      const canOpen = openAt <= now;
      const canExpire = exp !== undefined && (exp.needed.size === 0 ? now >= expAt : now > expAt);
      if (!canOpen && !canExpire) break;
      if (canOpen && (!canExpire || openAt <= expAt)) this.openNext(out);
      else if (exp) this.resolveExpired(exp, out);
    }
    if (this.next === null && this.open.length === 0) this.finish(now, out);
  }

  private openNext(out: EngineEvent[]): void {
    const p = this.next;
    if (!p) return;
    if (p.loop > this.loops) {
      this.loops = p.loop;
      this.resetResults();
      out.push({ type: 'loop', stepIndex: 0 });
    }
    const absBeat = this.absBeat(p);
    this.open.push({
      stepIndex: p.idx,
      loop: p.loop,
      absBeat,
      dueMs: this.beatToMs(absBeat),
      needed: new Set(this.player[p.idx]),
      hits: new Map(),
      played: [],
    });
    this.results[p.idx] = 'pending';
    this.next = this.advancePointer(p);
  }

  private retire(inst: PlayInstance): void {
    this.open = this.open.filter((x) => x !== inst);
    this.recent.push(inst);
    if (this.recent.length > RECENT_KEEP) this.recent.shift();
  }

  private resolveExpired(inst: PlayInstance, out: EngineEvent[]): void {
    this.retire(inst);
    if (inst.needed.size === 0) {
      this.results[inst.stepIndex] = 'hit';
      return;
    }
    this.results[inst.stepIndex] = inst.hits.size > 0 ? 'partial' : 'missed';
    this.stepsTotal++;
    out.push({ type: 'stepMissed', stepIndex: inst.stepIndex, played: uniqueSorted(inst.played), loop: inst.loop });
  }

  private resolveHit(inst: PlayInstance, out: EngineEvent[]): void {
    this.retire(inst);
    this.results[inst.stepIndex] = 'hit';
    this.stepsTotal++;
    this.stepsHit++;
    const onsets = [...inst.hits.values()];
    const err = onsets.reduce((s, t) => s + Math.abs(t - inst.dueMs), 0) / onsets.length;
    this.timingErrors.push(err);
    out.push({ type: 'stepComplete', stepIndex: inst.stepIndex, ms: err, played: uniqueSorted(inst.played), loop: inst.loop });
    // The previous step the player played (on the first one of a later pass: the last one of the pass before).
    const before = this.prevPlayer[inst.stepIndex];
    const prev = before !== null ? before : inst.loop > 0 ? this.lastPlayer : null;
    const key = this.transitionKey(prev, inst.stepIndex);
    if (key) {
      const gap = Math.max(...onsets) - inst.dueMs;
      this.recordTransition(key, gap);
      this.sound.change(key, Math.min(...onsets), Math.max(...onsets));
      out.push({ type: 'chordChange', stepIndex: inst.stepIndex, ms: gap, transition: key, loop: inst.loop });
    }
  }

  private playNoteOn(e: NoteInput, out: EngineEvent[]): void {
    const m = e.midi;
    const t = e.timeMs;
    const w = this.windowMs;
    let best: PlayInstance | undefined;
    let bestErr = Infinity;
    for (const inst of this.open) {
      if (!inst.needed.has(m) || inst.hits.has(m)) continue;
      const err = Math.abs(t - inst.dueMs);
      if (err <= w && err < bestErr) {
        bestErr = err;
        best = inst;
      }
    }
    if (best) {
      best.hits.set(m, t);
      best.played.push(m);
      this.trackNote(e, best.stepIndex, best.loop);
      if (best.hits.size === best.needed.size) {
        this.resolveHit(best, out);
        if (this.next === null && this.open.length === 0) this.finish(t, out);
      }
      return;
    }
    // Not a hit: find the step nearest in time to judge whether it is a wrong pitch.
    let refIdx: number | undefined;
    let refInst: PlayInstance | undefined;
    let refErr = Infinity;
    for (const inst of [...this.recent, ...this.open]) {
      const err = Math.abs(t - inst.dueMs);
      if (err < refErr) {
        refErr = err;
        refIdx = inst.stepIndex;
        refInst = this.open.includes(inst) ? inst : undefined;
      }
    }
    const up = this.peekPlayable();
    if (up) {
      const err = Math.abs(t - this.beatToMs(this.absBeat(up)));
      if (err < refErr) {
        refIdx = up.idx;
        refInst = undefined;
      }
    }
    if (refInst) refInst.played.push(m);
    const idx = refIdx ?? 0;
    if (refIdx !== undefined && (this.player[idx].includes(m) || this.accomp[idx].has(m))) return;
    this.wrongNotes++;
    out.push({ type: 'wrongNote', stepIndex: idx, midi: m });
  }
}
