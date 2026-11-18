/**
 * How the playing SOUNDS — pure measures of the pedal, the touch and the note lengths of a session.
 * No DOM, no timers: the caller passes times (performance.now() ms). The practice engine feeds a
 * {@link SoundTracker}; lesson play checks reuse {@link classifyPedalChange} and {@link isFixedVelocity}.
 *
 * Nothing here gates a stage, changes a score or touches the lit keys: it only describes.
 *
 * PEDAL, per chord change. A change is the moment the learner plays a new chord: from its first note
 * (`fromMs`) to its last (`toMs`; the same moment for a chord pressed together). The window around it
 * runs from {@link PEDAL_PRE_MS} before `fromMs` to {@link PEDAL_POST_MS} after `toMs`.
 * - 'blurred': the pedal was down when the window opened and never came up inside it — the old chord
 *   rings on under the new one.
 * - 'clean': the pedal was up at some moment inside the window (it came up, or was already up) AND it
 *   went down after that, no later than {@link PEDAL_REPRESS_MS} after `toMs` — the old chord is
 *   cleared and the new one is caught.
 * - 'dry': everything else — the new chord got no pedal in time (never pressed, or lifted and not
 *   pressed again).
 * Window edges are inclusive. Pedal stats are only reported when the pedal was down at some point in
 * the session.
 *
 * TOUCH. Only notes from a MIDI keyboard count (computer and on-screen keys have no touch), at least
 * {@link TOUCH_MIN_NOTES} of them, and not from a keyboard that sends one fixed velocity
 * ({@link isFixedVelocity}). Otherwise touch is simply not judged (no `touch` stats at all).
 * A "strike" is one hand's notes of one step, so a three-note chord counts once (its mean velocity).
 * Strikes are grouped as accent / other (by the style's accent plan, {@link isAccentPos}) and as
 * left / right hand; each group keeps its mean, its spread (population std-dev) and its size, so
 * "even" can be judged inside the group where even is the goal.
 *
 * LENGTH. Every player note that was let go before the session stopped: 'held' when it lasted at least
 * {@link LENGTH_HELD_RATIO} of its written length or the pedal was down when it was released (it rang
 * on); 'short' when it lasted at most {@link LENGTH_SHORT_BEATS} of a beat and the pedal was up.
 * In a style whose feel is 'short' (reggae) only the notes written shorter than a beat are measured —
 * the off-beat chords, not the bass notes under them.
 */
import type {
  Hand, InputSource, LengthStats, Midi, PedalChange, PedalStats, StyleFeel, TouchGroup, TouchStats,
} from '../core/types';

/** The pedal window opens this long before the new chord's first note. */
export const PEDAL_PRE_MS = 120;
/** … and closes this long after its last note. */
export const PEDAL_POST_MS = 250;
/** A lifted pedal must be down again this soon after the new chord's last note. */
export const PEDAL_REPRESS_MS = 600;

/** Fewest MIDI notes before touch is judged at all. */
export const TOUCH_MIN_NOTES = 12;
/** Fewest notes before a keyboard can be called fixed-velocity. */
export const FIXED_VELOCITY_MIN_NOTES = 8;
/** A fixed-velocity keyboard sends at most this many different velocity values. */
export const FIXED_VELOCITY_MAX_VALUES = 2;
/** Fewest strikes in a group before it is compared with another group. */
export const TOUCH_MIN_STRIKES = 4;
/** The accented beats "lead" when their mean is at least this far above the others (MIDI velocity). */
export const TOUCH_LEAN_MIN = 6;
/** The bass "sits under" the chords when the left hand's mean is at least this far above the right's. */
export const TOUCH_BASS_MIN = 4;
/** A group is "even" when its spread (std-dev) is below this. */
export const TOUCH_EVEN_SD = 8;

/** A note is 'held' when it lasts at least this share of its written length. */
export const LENGTH_HELD_RATIO = 0.7;
/** A note is 'short' when it lasts at most this share of one beat (with the pedal up). */
export const LENGTH_SHORT_BEATS = 0.6;
/** Fewest measured notes before note length is commented on. */
export const LENGTH_MIN_NOTES = 8;

// ─── Pedal ──────────────────────────────────────────────────────────────────

export interface PedalEvent {
  timeMs: number;
  down: boolean;
}

/** The pedal over time: its state before the first event, then every change in time order. */
export interface PedalTimeline {
  initialDown: boolean;
  events: readonly PedalEvent[];
}

/** Whether the pedal is down at `timeMs` (an event at exactly `timeMs` has already happened). */
export function pedalDownAt(line: PedalTimeline, timeMs: number): boolean {
  let down = line.initialDown;
  for (const e of line.events) {
    if (e.timeMs > timeMs) break;
    down = e.down;
  }
  return down;
}

/**
 * Classify the pedal at one chord change (see the module notes for the rule). `fromMs` / `toMs` are the
 * first and last note-on of the new chord; `toMs` defaults to `fromMs`.
 */
export function classifyPedalChange(line: PedalTimeline, fromMs: number, toMs: number = fromMs): PedalChange {
  const last = Math.max(fromMs, toMs);
  const open = fromMs - PEDAL_PRE_MS;
  const close = last + PEDAL_POST_MS;
  const deadline = last + PEDAL_REPRESS_MS;
  // The first moment inside the window at which the pedal is up.
  let upAt: number | null = pedalDownAt(line, open) ? null : open;
  if (upAt === null) {
    for (const e of line.events) {
      if (e.timeMs <= open) continue;
      if (e.timeMs > close) break;
      if (!e.down) {
        upAt = e.timeMs;
        break;
      }
    }
  }
  if (upAt === null) return 'blurred';
  for (const e of line.events) {
    if (e.timeMs < upAt || e.timeMs <= open) continue;
    if (e.timeMs > deadline) break;
    if (e.down) return 'clean';
  }
  return 'dry';
}

// ─── Touch ──────────────────────────────────────────────────────────────────

/**
 * True when a keyboard sends (nearly) one velocity for every note: at least
 * {@link FIXED_VELOCITY_MIN_NOTES} notes with at most {@link FIXED_VELOCITY_MAX_VALUES} different
 * values. Fewer notes can't tell (false).
 */
export function isFixedVelocity(velocities: readonly number[]): boolean {
  if (velocities.length < FIXED_VELOCITY_MIN_NOTES) return false;
  return new Set(velocities).size <= FIXED_VELOCITY_MAX_VALUES;
}

/**
 * Whether a bar position is one of the style's accented beats. Positions are beats from the bar's
 * start; a swung off-beat (x.66) counts as the straight "and" (x.5) the accent plan is written on.
 */
export function isAccentPos(pos: number, accents: readonly number[]): boolean {
  const whole = Math.floor(pos + 1e-9);
  const frac = pos - whole;
  const straight = frac > 0.4 && frac < 0.8 ? whole + 0.5 : pos;
  return accents.some((a) => Math.abs(straight - a) < 0.13);
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Mean, population std-dev and size of a list (undefined when empty). */
export function touchGroup(xs: readonly number[]): TouchGroup | undefined {
  if (xs.length === 0) return undefined;
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) * (x - mean), 0) / xs.length);
  return { mean: round1(mean), sd: round1(sd), n: xs.length };
}

// ─── Tracker ────────────────────────────────────────────────────────────────

/** One player note as the engine matched it. */
export interface TrackedNoteOn {
  midi: Midi;
  /** MIDI velocity 1–127. */
  velocity: number;
  source: InputSource;
  hand: Hand;
  /** Which strike it belongs to: one number per step instance (e.g. loop × steps + step index). */
  strike: number;
  /** Beat position inside the bar (0 = beat 1). */
  pos: number;
  timeMs: number;
  /** The note's written length at the current tempo, ms. */
  writtenMs: number;
  /** One beat at the current tempo, ms. */
  beatMs: number;
}

interface Tracked extends TrackedNoteOn {
  offMs?: number;
  /** The pedal was down when the key came up (the note rang on). */
  sustained?: boolean;
}

export interface SoundStats {
  pedal?: PedalStats;
  touch?: TouchStats;
  length?: LengthStats;
}

/**
 * Collects what the engine sees during a session and turns it into {@link SoundStats}.
 * `feel` is the style's feel record (its accent plan); without one no strike is an accent.
 */
export class SoundTracker {
  private readonly accents: readonly number[];
  /** A 'short' style: only notes written shorter than a beat are measured for length. */
  private readonly shortOnly: boolean;
  private initialDown = false;
  private down = false;
  private started = false;
  private readonly events: PedalEvent[] = [];
  private readonly notes: Tracked[] = [];
  private readonly open = new Map<Midi, Tracked[]>();
  private readonly changes: { key: string; fromMs: number; toMs: number }[] = [];

  constructor(feel?: StyleFeel) {
    this.accents = feel ? [...feel.accents] : [];
    this.shortOnly = feel?.length === 'short';
  }

  /** The session starts now; the pedal may already be down. */
  begin(): void {
    this.started = true;
    this.initialDown = this.down;
    this.events.length = 0;
  }

  /** A pedal change (real or virtual). Before begin() only the state is kept. */
  pedal(down: boolean, timeMs: number): void {
    if (down === this.down) return;
    this.down = down;
    if (!this.started) return;
    const prev = this.events[this.events.length - 1];
    this.events.push({ timeMs: prev ? Math.max(prev.timeMs, timeMs) : timeMs, down });
  }

  noteOn(n: TrackedNoteOn): void {
    const t: Tracked = { ...n };
    this.notes.push(t);
    const q = this.open.get(n.midi);
    if (q) q.push(t);
    else this.open.set(n.midi, [t]);
  }

  /** A key came up: closes the oldest tracked note still open on it (other keys are ignored). */
  noteOff(midi: Midi, timeMs: number): void {
    const q = this.open.get(midi);
    const t = q?.shift();
    if (!t) return;
    if (q && q.length === 0) this.open.delete(midi);
    t.offMs = Math.max(t.timeMs, timeMs);
    t.sustained = this.down;
  }

  /** The learner played a new chord: `key` is the transition ("G→Am"), from its first to its last note. */
  change(key: string, fromMs: number, toMs: number): void {
    this.changes.push({ key, fromMs: Math.min(fromMs, toMs), toMs: Math.max(fromMs, toMs) });
  }

  stats(): SoundStats {
    const out: SoundStats = {};
    const pedal = this.pedalStats();
    if (pedal) out.pedal = pedal;
    const touch = this.touchStats();
    if (touch) out.touch = touch;
    const length = this.lengthStats();
    if (length) out.length = length;
    return out;
  }

  private pedalStats(): PedalStats | undefined {
    const used = this.initialDown || this.events.some((e) => e.down);
    if (!used) return undefined;
    const line: PedalTimeline = { initialDown: this.initialDown, events: this.events };
    const stats: PedalStats = { changes: 0, clean: 0, blurred: 0, dry: 0, blurredTransitions: [] };
    const blurred = new Map<string, number>();
    for (const c of this.changes) {
      const kind = classifyPedalChange(line, c.fromMs, c.toMs);
      stats.changes++;
      stats[kind]++;
      if (kind === 'blurred') blurred.set(c.key, (blurred.get(c.key) ?? 0) + 1);
    }
    stats.blurredTransitions = [...blurred]
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return stats;
  }

  private touchStats(): TouchStats | undefined {
    const midi = this.notes.filter((n) => n.source === 'midi');
    if (midi.length < TOUCH_MIN_NOTES) return undefined;
    if (isFixedVelocity(midi.map((n) => n.velocity))) return undefined;
    // One strike per hand per step: a chord counts once, at its mean velocity.
    const strikes = new Map<string, { hand: Hand; pos: number; vels: number[] }>();
    for (const n of midi) {
      const k = `${n.strike}:${n.hand}`;
      const s = strikes.get(k);
      if (s) s.vels.push(n.velocity);
      else strikes.set(k, { hand: n.hand, pos: n.pos, vels: [n.velocity] });
    }
    const groups: Record<'accent' | 'other' | 'left' | 'right', number[]> = { accent: [], other: [], left: [], right: [] };
    for (const s of strikes.values()) {
      const v = s.vels.reduce((a, b) => a + b, 0) / s.vels.length;
      groups[isAccentPos(s.pos, this.accents) ? 'accent' : 'other'].push(v);
      groups[s.hand === 'L' ? 'left' : 'right'].push(v);
    }
    const out: TouchStats = {};
    for (const name of ['accent', 'other', 'left', 'right'] as const) {
      const g = touchGroup(groups[name]);
      if (g) out[name] = g;
    }
    return out;
  }

  private lengthStats(): LengthStats | undefined {
    const stats: LengthStats = { notes: 0, held: 0, short: 0 };
    for (const n of this.notes) {
      if (n.offMs === undefined) continue; // still down when the session stopped: not a length yet
      if (this.shortOnly && n.writtenMs >= n.beatMs - 1e-6) continue;
      const dur = n.offMs - n.timeMs;
      stats.notes++;
      if (n.sustained || dur >= LENGTH_HELD_RATIO * n.writtenMs - 1e-6) stats.held++;
      if (!n.sustained && dur <= LENGTH_SHORT_BEATS * n.beatMs + 1e-6) stats.short++;
    }
    return stats.notes > 0 ? stats : undefined;
  }
}
