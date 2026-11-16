/**
 * Lit-key checks shared by Settings ("Find my channel") and onboarding:
 * - useChannelProbe: lights middle C on channel 1, 2, … 16 — steadily, until the learner answers.
 * - useHeldChord: lights a chord (e.g. C E G) steadily through a temporary driver.
 *
 * Whatever they light is turned off again when the answer comes, when the channel or output changes,
 * when the output is unplugged, when the component goes away (Back, Next, Skip setup, closing a
 * modal), when the page is hidden, and — as a safety net — after PROBE_HOLD_MS. Turn-offs that
 * can't reach an unplugged keyboard are kept and sent when it is back (rememberDroppedOffs; the
 * app sends them on the next device change, see AppContext).
 *
 * The first light after mounting waits one macrotask, so StrictMode's mount → unmount → mount
 * (dev) cancels it before anything is sent: one probe, one count. Later changes light at once.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { LightConfig, Midi } from '../../../core/types';
import {
  holdChord, PROBE_HOLD_MS, PROBE_NOTE, probeChannel, rememberDroppedOffs, type LightMidiOut, type LightTimers,
  type StopProbe,
} from '../../../lights/drivers';

export const PROBE_CHANNELS = 16;

export type ProbePhase = 'asking' | 'found' | 'exhausted';

export interface ChannelProbe {
  /** The channel being asked about (1–16). */
  channel: number;
  phase: ProbePhase;
  /** Middle C is lit right now (false before it is sent, after the safety timeout, or while unplugged). */
  lit: boolean;
  /** How many times middle C has been lit (for screen-reader feedback). */
  sent: number;
  /** "No": turn the note off and move to the next channel (after 16: exhausted). */
  next(): void;
  /** Light the current channel again (e.g. after the safety timeout). */
  again(): void;
  /** Start over from channel 1. */
  restart(): void;
  /** "Yes": turn the note off and return the channel. */
  found(): number;
}

export interface ChannelProbeOptions {
  midi: LightMidiOut;
  outputId: string | undefined;
  /** Whether the output is plugged in right now (nothing is sent while it isn't). */
  connected: boolean;
  /** Probing only happens while active (default true). */
  active?: boolean;
  holdMs?: number;
  timers?: LightTimers;
}

/**
 * Sets `ref` true once the component's first commit has finished, false again on (StrictMode's
 * simulated) unmount. Call it AFTER the effect that reads `ref`, so that effect sees false on mount.
 */
function useMarkMounted(ref: MutableRefObject<boolean>): void {
  useEffect(() => {
    ref.current = true;
    return () => { ref.current = false; };
  }, [ref]);
}

/** Run `start` now, or after `delayMs` (null when it ran now). */
function startAfter(start: () => void, delayMs: number | undefined, timers?: LightTimers): ReturnType<typeof setTimeout> | null {
  if (delayMs === undefined) { start(); return null; }
  return (timers?.setTimeout ?? globalThis.setTimeout)(start, delayMs);
}

/** Turn whatever `stop` lit off when the page is hidden (tab closed, reloaded, sent to the bfcache). */
function usePageHide(onHide: () => void): void {
  const ref = useRef(onHide);
  ref.current = onHide;
  useEffect(() => {
    const h = () => ref.current();
    window.addEventListener('pagehide', h);
    return () => window.removeEventListener('pagehide', h);
  }, []);
}

export function useChannelProbe({
  midi, outputId, connected, active = true, holdMs = PROBE_HOLD_MS, timers,
}: ChannelProbeOptions): ChannelProbe {
  const [channel, setChannel] = useState(1);
  const [phase, setPhase] = useState<ProbePhase>('asking');
  const [attempt, setAttempt] = useState(0);
  const [lit, setLit] = useState(false);
  const [sent, setSent] = useState(0);
  const stopRef = useRef<StopProbe | null>(null);
  const channelRef = useRef(channel);
  channelRef.current = channel;
  const out = useMemo(() => rememberDroppedOffs(midi), [midi]);
  const mountedRef = useRef(false);

  const stop = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
  }, []);

  // One steady middle C for the current channel. Any change below (answer, next channel, output,
  // unplugged, inactive, unmount) runs the cleanup first, so the previous note is off before the next.
  useEffect(() => {
    if (!active || !connected || !outputId || phase !== 'asking') return undefined;
    let mine: StopProbe | null = null;
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
      mine = probeChannel(out, outputId, channel, PROBE_NOTE, holdMs, timers, () => {
        if (stopRef.current === mine) stopRef.current = null;
        setLit(false);
      });
      stopRef.current = mine;
      setLit(true);
      setSent(n => n + 1);
    };
    const wait = startAfter(start, mountedRef.current ? undefined : 0, timers);
    return () => {
      cancelled = true;
      if (wait !== null) (timers?.clearTimeout ?? globalThis.clearTimeout)(wait);
      mine?.();
      if (stopRef.current === mine) stopRef.current = null;
      setLit(false);
    };
  }, [out, outputId, connected, active, phase, channel, attempt, holdMs, timers]);
  useMarkMounted(mountedRef);

  usePageHide(() => {
    stop();
    setLit(false);
  });

  const next = useCallback(() => {
    stop();
    if (channelRef.current >= PROBE_CHANNELS) { setPhase('exhausted'); return; }
    setChannel(c => Math.min(PROBE_CHANNELS, c + 1));
  }, [stop]);

  const again = useCallback(() => {
    stop();
    setPhase('asking');
    setAttempt(a => a + 1);
  }, [stop]);

  const restart = useCallback(() => {
    stop();
    setChannel(1);
    setPhase('asking');
    setAttempt(a => a + 1);
  }, [stop]);

  const found = useCallback(() => {
    stop();
    setPhase('found');
    return channelRef.current;
  }, [stop]);

  return { channel, phase, lit, sent, next, again, restart, found };
}

export interface HeldChordOptions {
  midi: LightMidiOut;
  /** Light config to show it with (channel, range, mute, outputId). Lit keys need not be on. */
  config: LightConfig;
  notes: Midi[];
  /** Light only while active (and connected — pass `false` while the output is unplugged). */
  active: boolean;
  /** How long it stays lit at most (default: the probe safety net). */
  holdMs?: number;
  /**
   * Wait this long before lighting (ms). Used right after lit keys are switched on, so the app's own
   * driver mutes the channel before the chord is sent.
   */
  delayMs?: number;
  /** Runs when the time runs out (not when stopped early). */
  onEnd?: () => void;
  timers?: LightTimers;
}

export interface HeldChord {
  /** The chord is lit right now. */
  lit: boolean;
  /** How many times it has been lit. */
  sent: number;
  again(): void;
}

export function useHeldChord({
  midi, config, notes, active, holdMs = PROBE_HOLD_MS, delayMs, onEnd, timers,
}: HeldChordOptions): HeldChord {
  const [attempt, setAttempt] = useState(0);
  const [lit, setLit] = useState(false);
  const [sent, setSent] = useState(0);
  const stopRef = useRef<StopProbe | null>(null);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const configRef = useRef(config);
  configRef.current = config;
  const notesKey = notes.join(',');
  const { outputId, channel, muteChannel, lowest, highest } = config;
  const out = useMemo(() => rememberDroppedOffs(midi), [midi]);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!active || !outputId) return undefined;
    let mine: StopProbe | null = null;
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
      mine = holdChord(out, configRef.current, notesKey.split(',').map(Number), holdMs, () => {
        if (stopRef.current === mine) stopRef.current = null;
        setLit(false);
        onEndRef.current?.();
      }, timers);
      stopRef.current = mine;
      setLit(true);
      setSent(n => n + 1);
    };
    const wait = startAfter(start, delayMs ?? (mountedRef.current ? undefined : 0), timers);
    return () => {
      cancelled = true;
      if (wait !== null) (timers?.clearTimeout ?? globalThis.clearTimeout)(wait);
      mine?.();
      if (stopRef.current === mine) stopRef.current = null;
      setLit(false);
    };
  }, [out, active, outputId, channel, muteChannel, lowest, highest, notesKey, holdMs, delayMs, attempt, timers]);
  useMarkMounted(mountedRef);

  usePageHide(() => {
    stopRef.current?.();
    stopRef.current = null;
    setLit(false);
  });

  const again = useCallback(() => setAttempt(a => a + 1), []);
  return { lit, sent, again };
}
