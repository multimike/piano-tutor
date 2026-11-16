/**
 * Light output drivers. The lesson logic produces GuideFrames; drivers turn them into lights.
 * Single-colour lit keyboards: steady = now, blink = next, quick flash = correction.
 */
import type { GuideFrame, LightConfig, Midi } from '../core/types';
import { fitFrameToRange } from './guide';

/**
 * What the drivers need from MIDI output (MidiManager satisfies it). `send` returns false when the
 * bytes were dropped (no access yet / port unplugged); `void` (simple fakes) counts as delivered.
 */
export interface LightMidiOut {
  send(bytes: number[], outputId?: string): boolean | void;
}

export interface LightDriver {
  readonly id: string;
  readonly label: string;
  render(frame: GuideFrame): void;
  clear(): void;
  /** Left-to-right sweep across the range. */
  celebrate(): void;
  dispose(): void;
}

export const DEFAULT_LIGHT_CONFIG: LightConfig = {
  enabled: false, channel: 1, velocity: 100, muteChannel: true, lowest: 36, highest: 96, blinkMs: 400,
};

/** How long a correction flash stays lit. */
export const FLASH_MS = 250;
/** `colour` lights use this fraction of the configured velocity, `safe` lights this one. */
export const COLOUR_VELOCITY_FACTOR = 0.5;
export const SAFE_VELOCITY_FACTOR = 0.25;
/** Shortest on/off half-period for blinking (protects the MIDI link from floods). */
export const MIN_BLINK_HALF_MS = 50;
/** MIDI default channel volume, restored when the driver stops muting a channel. */
export const DEFAULT_CHANNEL_VOLUME = 100;
/** Celebration sweep: number of keys lit at once and total sweep duration target. */
export const CELEBRATE_TRAIL = 4;
export const CELEBRATE_TARGET_MS = 900;

export interface LightTimers {
  setTimeout: typeof setTimeout;
  clearTimeout: typeof clearTimeout;
}
type TimerHandle = ReturnType<typeof setTimeout>;

const EMPTY: GuideFrame = { now: [], next: [], colour: [], safe: [], flash: [] };

/** Keep only the keys to press now (and the one-off end-of-session celebration). */
export function keysToPressOnly(frame: GuideFrame): GuideFrame {
  return frame.celebrate ? { ...EMPTY, now: frame.now, celebrate: true } : { ...EMPTY, now: frame.now };
}

function clampInt(n: number, lo: number, hi: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/** Sanitise a config (channel 1–16, velocity 1–127, notes 0–127, sane blink). */
function normalizeConfig(c: LightConfig): LightConfig {
  const lowest = clampInt(c.lowest, 0, 127, DEFAULT_LIGHT_CONFIG.lowest);
  const highest = clampInt(c.highest, 0, 127, DEFAULT_LIGHT_CONFIG.highest);
  const out: LightConfig = {
    enabled: !!c.enabled,
    channel: clampInt(c.channel, 1, 16, 1),
    velocity: clampInt(c.velocity, 1, 127, DEFAULT_LIGHT_CONFIG.velocity),
    muteChannel: !!c.muteChannel,
    lowest: Math.min(lowest, highest),
    highest: Math.max(lowest, highest),
    blinkMs: Number.isFinite(c.blinkMs) && c.blinkMs > 0 ? Math.max(2 * MIN_BLINK_HALF_MS, c.blinkMs) : DEFAULT_LIGHT_CONFIG.blinkMs,
  };
  if (c.outputId !== undefined) out.outputId = c.outputId;
  return out;
}

interface Route {
  channel: number;
  outputId?: string;
}

function sameRoute(a: Route | null, b: Route | null): boolean {
  if (a === null || b === null) return a === b;
  return a.channel === b.channel && a.outputId === b.outputId;
}

/**
 * Generic "lit keys via note-on on a MIDI channel" driver (common on keyboards with key lighting).
 * - Diffs frames: only sends note-on/off for changes.
 * - `now` steady; `next` blinks with blinkMs (timer); `flash` lights 250ms; `colour`/`safe` steady at
 *   lower velocity (if keyboard ignores velocity it just lights).
 * - Out-of-range notes are octave-shifted into range (fitToRange).
 * - If muteChannel: sends CC7=0 on the channel on start; a mute that could not be delivered (MIDI not
 *   ready yet, piano switched off) is retried before the next lights go out, and resync() re-sends it
 *   (plus the lit keys) after the piano is plugged back in or switched on.
 * - clear(): note-off for everything it lit, and CC123 (all notes off) on the channel; the frame is
 *   forgotten. release() (page hidden) turns the keys off the same way but keeps the frame for resync().
 * Uses an injectable clock (setTimeout/clearTimeout) for testability.
 *
 * Interpretation details:
 * - `blinkMs` is the full blink period: `next` lights toggle every blinkMs/2, starting "on".
 *   During the "off" phase a `next` note falls back to a lower layer (colour/safe) if it is in one.
 * - When a note is in several layers it gets the highest velocity (flash/now/next = velocity,
 *   colour = 50 %, safe = 25 %). A velocity change on a lit key is sent as a new note-on.
 * - Flash is edge-triggered: a note starts a 250 ms flash when it newly appears in `frame.flash`
 *   (re-rendering the same frame does not keep it lit). `frame.celebrate` likewise triggers once.
 * - Notes that still don't fit the range (range narrower than an octave) are dropped.
 * - Muting follows the config: CC7=0 when enabled+muteChannel, CC7=100 (MIDI default) is sent
 *   back when the driver stops muting that channel (config change or dispose).
 * - A disabled config makes render()/celebrate() no-ops.
 */
export class MidiChannelLightDriver implements LightDriver {
  readonly id = 'midi-channel';
  readonly label = 'Lit keys (MIDI channel)';

  private readonly midi: LightMidiOut;
  private readonly timers: LightTimers | undefined;
  private config: LightConfig;
  private disposed = false;

  /** Last frame as rendered (unfitted, so a range change can refit it). */
  private frame: GuideFrame = EMPTY;
  /** What the keyboard currently shows: note → velocity. */
  private readonly lit = new Map<Midi, number>();
  private mutedRoute: Route | null = null;

  private blinkOn = true;
  private blinkTimer: TimerHandle | null = null;
  private readonly flashing = new Map<Midi, TimerHandle>();
  private prevFlash = new Set<Midi>();
  private prevCelebrate = false;
  private sweepTimer: TimerHandle | null = null;
  private sweepNotes = new Set<Midi>();

  constructor(midi: LightMidiOut, config: LightConfig, timers?: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout }) {
    this.midi = midi;
    this.timers = timers;
    this.config = normalizeConfig(config);
    this.syncMute();
  }

  updateConfig(config: LightConfig): void {
    if (this.disposed) return;
    const old = this.config;
    const next = normalizeConfig(config);
    const routeChanged = old.channel !== next.channel || old.outputId !== next.outputId;
    if (routeChanged || (old.enabled && !next.enabled)) {
      // Turn off what we lit on the old route before moving.
      this.offAll(old);
      this.stopSweep();
    }
    const blinkChanged = old.blinkMs !== next.blinkMs;
    this.config = next;
    this.syncMute();
    if (!next.enabled) {
      this.stopBlink();
      this.stopFlashes();
      return;
    }
    if (blinkChanged) this.stopBlink();
    this.updateBlink();
    this.apply();
  }

  render(input: GuideFrame): void {
    if (this.disposed || !this.config.enabled) return;
    // The physical keys show ONLY what to press right now — steady lights, nothing else. No blinking
    // "next" keys, no correction flashes, no colour/safe layers: learners found anything more confusing,
    // and single-colour key LEDs can't tell the layers apart anyway.
    const frame = keysToPressOnly(input);
    const { lowest, highest } = this.config;
    const fitted = fitFrameToRange(frame, lowest, highest);

    const flashNow = new Set(fitted.flash);
    for (const m of flashNow) if (!this.prevFlash.has(m)) this.startFlash(m);
    this.prevFlash = flashNow;

    this.frame = frame;
    this.updateBlink();
    this.apply();

    const celebrate = frame.celebrate === true;
    if (celebrate && !this.prevCelebrate) this.celebrate();
    this.prevCelebrate = celebrate;
  }

  clear(): void {
    if (this.disposed) return;
    this.stopBlink();
    this.stopFlashes();
    this.stopSweep();
    this.frame = EMPTY;
    this.prevFlash = new Set();
    this.prevCelebrate = false;
    this.offAll(this.config);
  }

  celebrate(): void {
    if (this.disposed || !this.config.enabled) return;
    this.stopSweep();
    const { lowest, highest } = this.config;
    const count = highest - lowest + 1;
    const stepMs = clampInt(CELEBRATE_TARGET_MS / count, 8, 30, 15);
    let head = lowest;
    const tick = (): void => {
      this.sweepTimer = null;
      this.sweepNotes = new Set();
      for (let m = Math.max(lowest, head - CELEBRATE_TRAIL + 1); m <= Math.min(highest, head); m++) this.sweepNotes.add(m);
      this.apply();
      head++;
      if (head - CELEBRATE_TRAIL + 1 <= highest) {
        this.sweepTimer = this.schedule(tick, stepMs);
      } else if (this.sweepNotes.size > 0) {
        this.sweepTimer = this.schedule(() => {
          this.sweepTimer = null;
          this.sweepNotes = new Set();
          this.apply();
        }, stepMs);
      }
    };
    tick();
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
    this.syncMute();
  }

  /**
   * The output may have (re)appeared — MIDI access granted, piano switched on or re-plugged — or the
   * page is back from the back/forward cache after release(). A re-powered piano forgets the channel
   * mute and its lit keys, so send the mute again (when muting) and re-light the current frame
   * (nothing after clear(); nothing once disposed). Harmless when nothing changed (same messages again).
   */
  resync(): void {
    if (this.disposed || !this.config.enabled) return;
    this.mutedRoute = null;
    this.syncMute();
    this.lit.clear();
    this.updateBlink();
    this.apply();
  }

  /**
   * Leave the keyboard as we found it without disposing (page hidden / unloading): lights off and
   * the channel volume restored. Unlike clear(), the frame is kept: when the page comes back from
   * the back/forward cache, resync() mutes and lights it again (the screen may not render a new
   * frame until its step changes). A screen that cleared its lights stays dark (its frame is empty).
   */
  release(): void {
    if (this.disposed) return;
    this.stopBlink();
    this.stopFlashes();
    this.stopSweep();
    this.offAll(this.config);
    if (this.mutedRoute) {
      const r = this.mutedRoute;
      this.sendTo(r, [0xb0 | (r.channel - 1), 7, DEFAULT_CHANNEL_VOLUME]);
      this.mutedRoute = null;
    }
  }

  /**
   * Re-light keys the keyboard switched off by itself. On lit-key keyboards such as the Casio LK-280
   * the key light also follows the player's own hands: releasing a key turns its LED off even when the
   * app has it lit (e.g. G4 played in C, then needed again for G). For each given key that should be
   * lit, send note-off + note-on so the light comes back (off first: some keyboards ignore a repeated
   * note-on for a note they still think is on). Keys that are not lit are left alone.
   */
  relight(midis: Midi[]): void {
    if (this.disposed || !this.config.enabled) return;
    const ch = this.config.channel - 1;
    const route: Route = this.config;
    for (const m of [...new Set(midis)].sort((a, b) => a - b)) {
      const v = this.lit.get(m);
      if (v === undefined) continue;
      this.sendTo(route, [0x80 | ch, m, 0]);
      if (!this.sendTo(route, [0x90 | ch, m, v])) this.lit.delete(m);
    }
  }

  // ─── internals ───────────────────────────────────────────────────────────────

  private schedule(fn: () => void, ms: number): TimerHandle {
    const st = this.timers?.setTimeout ?? globalThis.setTimeout;
    return st(fn, ms);
  }

  private cancel(h: TimerHandle): void {
    const ct = this.timers?.clearTimeout ?? globalThis.clearTimeout;
    ct(h);
  }

  /** Returns false when the message was dropped (see LightMidiOut). */
  private sendTo(route: Route, bytes: number[]): boolean {
    return this.midi.send(bytes, route.outputId) !== false;
  }

  /**
   * Make the channel volume match what the config asks for (mute / restore). `mutedRoute` only
   * records a mute that actually reached the port, so a dropped one is sent again next time.
   */
  private syncMute(): void {
    const c = this.config;
    const desired: Route | null =
      !this.disposed && c.enabled && c.muteChannel ? { channel: c.channel, outputId: c.outputId } : null;
    if (sameRoute(desired, this.mutedRoute)) return;
    if (this.mutedRoute) {
      const r = this.mutedRoute;
      this.sendTo(r, [0xb0 | (r.channel - 1), 7, DEFAULT_CHANNEL_VOLUME]);
    }
    const delivered = desired ? this.sendTo(desired, [0xb0 | (desired.channel - 1), 7, 0]) : true;
    this.mutedRoute = delivered ? desired : null;
  }

  /** Note-off for everything lit + CC123 on the given route. */
  private offAll(route: LightConfig): void {
    const ch = route.channel - 1;
    for (const m of [...this.lit.keys()].sort((a, b) => a - b)) this.sendTo(route, [0x80 | ch, m, 0]);
    this.lit.clear();
    this.sendTo(route, [0xb0 | ch, 123, 0]);
  }

  private startFlash(m: Midi): void {
    const existing = this.flashing.get(m);
    if (existing !== undefined) this.cancel(existing);
    const h = this.schedule(() => {
      this.flashing.delete(m);
      this.apply();
    }, FLASH_MS);
    this.flashing.set(m, h);
  }

  private stopFlashes(): void {
    for (const h of this.flashing.values()) this.cancel(h);
    this.flashing.clear();
  }

  private stopSweep(): void {
    if (this.sweepTimer !== null) this.cancel(this.sweepTimer);
    this.sweepTimer = null;
    this.sweepNotes = new Set();
  }

  private hasNext(): boolean {
    return this.frame.next.length > 0;
  }

  /** Start the blink timer when `next` lights exist, stop it when they are gone. */
  private updateBlink(): void {
    if (!this.hasNext()) {
      this.stopBlink();
      return;
    }
    if (this.blinkTimer !== null) return;
    this.blinkOn = true;
    const half = Math.max(MIN_BLINK_HALF_MS, this.config.blinkMs / 2);
    const tick = (): void => {
      this.blinkTimer = null;
      if (this.disposed || !this.hasNext()) {
        this.blinkOn = true;
        return;
      }
      this.blinkOn = !this.blinkOn;
      this.apply();
      this.blinkTimer = this.schedule(tick, half);
    };
    this.blinkTimer = this.schedule(tick, half);
  }

  private stopBlink(): void {
    if (this.blinkTimer !== null) this.cancel(this.blinkTimer);
    this.blinkTimer = null;
    this.blinkOn = true;
  }

  /** What the keyboard should show right now. */
  private desired(): Map<Midi, number> {
    const { velocity, lowest, highest } = this.config;
    const fitted = fitFrameToRange(this.frame, lowest, highest);
    const d = new Map<Midi, number>();
    const set = (m: Midi, v: number): void => {
      if (!Number.isInteger(m) || m < lowest || m > highest) return;
      const cur = d.get(m);
      if (cur === undefined || v > cur) d.set(m, v);
    };
    const colourVel = Math.max(1, Math.round(velocity * COLOUR_VELOCITY_FACTOR));
    const safeVel = Math.max(1, Math.round(velocity * SAFE_VELOCITY_FACTOR));
    for (const m of fitted.safe) set(m, safeVel);
    for (const m of fitted.colour) set(m, colourVel);
    if (this.blinkOn) for (const m of fitted.next) set(m, velocity);
    for (const m of fitted.now) set(m, velocity);
    for (const m of this.flashing.keys()) set(m, velocity);
    for (const m of this.sweepNotes) set(m, velocity);
    return d;
  }

  /** Diff desired vs lit and send only the changes (offs first, then ons, ascending). */
  private apply(): void {
    if (this.disposed || !this.config.enabled) return;
    this.syncMute(); // no-op once muted; retries a mute that was dropped (e.g. before MIDI was ready)
    const want = this.desired();
    const ch = this.config.channel - 1;
    const route: Route = this.config;
    const offs = [...this.lit.keys()].filter((m) => !want.has(m)).sort((a, b) => a - b);
    for (const m of offs) {
      this.sendTo(route, [0x80 | ch, m, 0]);
      this.lit.delete(m);
    }
    const ons = [...want.entries()].filter(([m, v]) => this.lit.get(m) !== v).sort((a, b) => a[0] - b[0]);
    for (const [m, v] of ons) {
      // A dropped note-on is not remembered as lit, so the next apply()/resync() lights it.
      if (this.sendTo(route, [0x90 | ch, m, v])) this.lit.set(m, v);
      else this.lit.delete(m);
    }
  }
}

/** Default probe note (middle C). */
export const PROBE_NOTE = 60;
/**
 * Probes stay lit (steady, no blinking) until the learner answers — this is only the safety net
 * that turns a forgotten probe off by itself.
 */
export const PROBE_HOLD_MS = 10_000;

/** Ends a probe early: cancels its scheduled note-off and sends the note-off now (once). */
export type StopProbe = () => void;

/**
 * Probe helper for the channel finder: light `note` on `channel` (1–16), steadily, until the
 * returned stop is called — or, as a safety net, until `ms` have passed (then `onExpire` runs).
 * Used to find which channel lights the keys on the user's model.
 * Invalid channels/notes are ignored (the returned stop is then a no-op). `timers` is injectable.
 * Call the returned stop when the learner answers, before probing again (so the earlier probe's
 * pending note-off can't cut the new one short), and when the finder goes away.
 */
export function probeChannel(
  midi: LightMidiOut,
  outputId: string,
  channel: number,
  note: Midi = PROBE_NOTE,
  ms: number = PROBE_HOLD_MS,
  timers?: LightTimers,
  onExpire?: () => void,
): StopProbe {
  if (!Number.isInteger(channel) || channel < 1 || channel > 16) return () => undefined;
  if (!Number.isInteger(note) || note < 0 || note > 127) return () => undefined;
  const ch = channel - 1;
  const duration = Number.isFinite(ms) && ms > 0 ? ms : PROBE_HOLD_MS;
  midi.send([0x90 | ch, note, 127], outputId);
  let done = false;
  const off = (): void => {
    if (done) return;
    done = true;
    midi.send([0x80 | ch, note, 0], outputId);
  };
  const st = timers?.setTimeout ?? globalThis.setTimeout;
  const ct = timers?.clearTimeout ?? globalThis.clearTimeout;
  const handle = st(() => {
    off();
    onExpire?.();
  }, duration);
  return () => {
    if (done) return;
    ct(handle);
    off();
  };
}

/**
 * Light `notes` steadily through a temporary MidiChannelLightDriver with `config` (lit keys need not
 * be switched on), for `ms` — then, or when the returned stop is called, turn them off, send all
 * notes off and give the channel its volume back (when the config mutes it). `onEnd` runs only when
 * the time runs out. Used for "Test lights" and the onboarding check.
 * Pass `muteChannel: false` when the app's own driver already mutes this channel, so the channel
 * isn't un-muted under it afterwards.
 */
export function holdChord(
  midi: LightMidiOut,
  config: LightConfig,
  notes: Midi[],
  ms: number,
  onEnd?: () => void,
  timers?: LightTimers,
): StopProbe {
  const driver = new MidiChannelLightDriver(midi, { ...config, enabled: true }, timers);
  driver.render({ now: notes, next: [], colour: [], safe: [], flash: [] });
  let done = false;
  const end = (): void => {
    if (done) return;
    done = true;
    driver.dispose(); // clears (note-offs + all notes off), then restores the volume if it muted
  };
  const st = timers?.setTimeout ?? globalThis.setTimeout;
  const ct = timers?.clearTimeout ?? globalThis.clearTimeout;
  const handle = st(() => {
    end();
    onEnd?.();
  }, Number.isFinite(ms) && ms > 0 ? ms : PROBE_HOLD_MS);
  return () => {
    if (done) return;
    ct(handle);
    end();
  };
}

/**
 * Light-off messages (note-off, all notes off, channel volume back) that could not be delivered
 * because the output was unplugged — kept per MIDI out and output, so they can be sent once the
 * keyboard is back (a USB keyboard on its own power keeps its keys lit while unplugged).
 */
const droppedOffs = new WeakMap<LightMidiOut, Map<string, number[][]>>();
/** At most this many dropped messages are kept per output (oldest go first). */
export const MAX_DROPPED_OFFS = 64;

function isLightOff(bytes: number[]): boolean {
  const status = bytes[0] & 0xf0;
  if (status === 0x80) return true;
  if (status === 0x90) return bytes[2] === 0;
  // CC123 all notes off, or CC7 giving a muted channel its volume back.
  return status === 0xb0 && (bytes[1] === 123 || (bytes[1] === 7 && bytes[2] > 0));
}

/**
 * Wrap `midi` so light-off messages it drops (send returned false) are remembered for
 * resendDroppedOffs. Everything else passes straight through.
 */
export function rememberDroppedOffs(midi: LightMidiOut): LightMidiOut {
  return {
    send(bytes, outputId) {
      const delivered = midi.send(bytes, outputId);
      if (delivered === false && outputId && isLightOff(bytes)) {
        let byOutput = droppedOffs.get(midi);
        if (!byOutput) {
          byOutput = new Map();
          droppedOffs.set(midi, byOutput);
        }
        const list = byOutput.get(outputId) ?? [];
        list.push([...bytes]);
        if (list.length > MAX_DROPPED_OFFS) list.splice(0, list.length - MAX_DROPPED_OFFS);
        byOutput.set(outputId, list);
      }
      return delivered;
    },
  };
}

/**
 * Send the remembered light-offs (in order) to the outputs that are back. Call when the device
 * list changes, before anything lights the keyboard again. Messages to outputs still missing stay.
 */
export function resendDroppedOffs(midi: LightMidiOut): void {
  const byOutput = droppedOffs.get(midi);
  if (!byOutput) return;
  for (const [outputId, list] of [...byOutput]) {
    let i = 0;
    while (i < list.length && midi.send(list[i], outputId) !== false) i++;
    if (i === list.length) byOutput.delete(outputId);
    else byOutput.set(outputId, list.slice(i));
  }
}
