/**
 * Web Audio synthesis (no samples): a soft piano-like voice, bass, pad, drums, metronome click,
 * scheduled backing tracks (lookahead scheduler), recording playback, celebration jingle.
 * Must not throw if AudioContext is unavailable (tests/SSR): becomes a silent no-op.
 *
 * Structure
 * - voices.ts           instrument / drum voice builders (pure Web Audio graph code)
 * - backingTimeline.ts  arrangement + options → timed events of one pass (pure, unit-tested)
 * - backingScheduler.ts lookahead scheduler (25 ms timer, 0.12 s lookahead), looping, tempo changes
 * - tempoMap.ts         beat ↔ clock mapping that survives tempo changes
 *
 * Signal flow: notes/live/backing buses → mix → gentle compressor → master gain → destination.
 * Polyphony is capped at MAX_VOICES; the oldest voice is stolen (quick fade) when the cap is hit.
 * The AudioContext is created lazily (first resume() or first sound).
 *
 * Without an AudioContext every sound method is a no-op; promises from playNotes/playRecording still
 * resolve after the music's duration, and startBacking still runs on the performance.now() clock
 * (onBeat/onEnd fire, currentBeat/beatToPerfMs work), so practice screens work silently.
 */
import { accompanimentNotes, getStyle } from '../core/patterns';
import type { Arrangement, HandsMode, NoteEvent, Recording, Step } from '../core/types';
import { BackingRun, type BackingSink, type ScheduledSound } from './backingScheduler';
import { buildBackingTimeline, grooveHitAt, resolveDrumStyleId } from './backingTimeline';
import { safeBpm } from './tempoMap';
import { drumVoice, instrumentVoice, makeNoiseBuffer, type NoteParams, type SynthKit, type Voice } from './voices';

export type Instrument = 'piano' | 'bass' | 'pad';
export type DrumKind = 'kick' | 'snare' | 'hat' | 'rim' | 'click' | 'clickAccent';

export interface BackingOptions {
  arrangement: Arrangement;
  bpm: number;
  hands: HandsMode;
  /** Which parts the app plays. `accompaniment` = the hand(s) the player is NOT practising. */
  parts: { drums: boolean; bass: boolean; accompaniment: boolean; guide: boolean; click: boolean };
  /** Drum pattern style id (core/patterns getStyle(id).drums); 'reference' falls back to 'pulse'. */
  styleId: string;
  loop: boolean;
  /** Seconds of count-in clicks (one bar) before beat 0. Default true. */
  countIn?: boolean;
  /** Called (on the main thread, approximately on time) at each beat with the current beat number. */
  onBeat?: (beat: number) => void;
  onEnd?: () => void;
}

export interface BackingHandle {
  stop(): void;
  /** Current position in beats (can be negative during count-in). */
  currentBeat(): number;
  setBpm(bpm: number): void;
  /** AudioContext time (s) → performance.now() offset helper for scoring. Beat → performance.now() ms. */
  beatToPerfMs(beat: number): number;
}

/** Maximum simultaneous voices (oldest is stolen beyond this). */
export const MAX_VOICES = 48;
/** Small delay before "play now" phrases so the first note is not clipped. */
const PHRASE_LEAD_SEC = 0.05;
const DEFAULT_MASTER = 0.8;

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

function audioContextCtor(): AudioContextCtor | undefined {
  const g = globalThis as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext;
}

function perfNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

interface Graph {
  ctx: AudioContext;
  kit: SynthKit;
  master: GainNode;
  mix: GainNode;
  notesBus: GainNode;
  liveBus: GainNode;
  backingBus: GainNode;
}

interface Pending {
  timer: ReturnType<typeof setTimeout>;
  resolve: () => void;
}

export class AudioEngine {
  private graph: Graph | null = null;
  private failed = false;
  private masterVolume = DEFAULT_MASTER;
  private backingVolume = 1;
  private voices: Voice[] = [];
  private readonly live = new Map<number, Voice>();
  private readonly backings = new Set<BackingRun>();
  private readonly pending = new Set<Pending>();
  /** Voices started by playNotes/playRecording (so stopPhrases can silence only those). */
  private readonly phraseVoices = new Set<Voice>();

  /** Cheap: the AudioContext is created lazily on first use. */
  constructor() {}

  /** Must be called from a user gesture before sound plays. */
  async resume(): Promise<void> {
    const g = this.ensure();
    if (!g || g.ctx.state === 'running') return;
    try {
      await g.ctx.resume();
    } catch {
      /* autoplay policy: will work after the next user gesture */
    }
  }

  isAvailable(): boolean {
    return !this.failed && audioContextCtor() !== undefined;
  }

  /** 0–1. */
  setMasterVolume(v: number): void {
    if (!Number.isFinite(v)) return;
    this.masterVolume = clamp01(v);
    const g = this.graph;
    if (g) g.master.gain.setTargetAtTime(this.masterVolume, g.ctx.currentTime, 0.02);
  }

  /** 0–1: level of backing tracks and wait-mode accompaniment (ProfileSettings.backingVolume). */
  setBackingVolume(v: number): void {
    if (!Number.isFinite(v)) return;
    this.backingVolume = clamp01(v);
    const g = this.graph;
    if (g) g.backingBus.gain.setTargetAtTime(this.backingVolume, g.ctx.currentTime, 0.02);
  }

  /** One-shot note. `when` in AudioContext seconds (default now). */
  playNote(midi: number, velocity: number, durSec: number, opts?: { when?: number; instrument?: Instrument }): void {
    const g = this.ensure();
    if (!g) return;
    this.sound(g, g.notesBus, opts?.instrument ?? 'piano', {
      midi,
      velocity,
      when: opts?.when ?? g.ctx.currentTime,
      durSec: Number.isFinite(durSec) ? Math.max(0.02, durSec) : 0.5,
    });
  }

  /** Live monitoring for virtual inputs. Velocity 0 is treated as note-off (MIDI convention). */
  noteOn(midi: number, velocity: number): void {
    if (velocity <= 0) {
      this.noteOff(midi);
      return;
    }
    const g = this.ensure();
    if (!g) return;
    const key = Math.round(midi);
    const prev = this.live.get(key);
    if (prev) {
      prev.release(g.ctx.currentTime);
      this.live.delete(key);
    }
    const v = this.sound(g, g.liveBus, 'piano', { midi: key, velocity, when: g.ctx.currentTime });
    if (v) this.live.set(key, v);
  }

  noteOff(midi: number): void {
    const key = Math.round(midi);
    const v = this.live.get(key);
    if (!v) return;
    this.live.delete(key);
    const g = this.graph;
    if (g) v.release(g.ctx.currentTime);
  }

  playDrum(kind: DrumKind, when?: number, velocity = 100): void {
    const g = this.ensure();
    if (!g) return;
    this.drum(g, g.notesBus, kind, when ?? g.ctx.currentTime, velocity);
  }

  /**
   * Play a list of notes (beats) at bpm, e.g. memory-game phrases or "listen first". Resolves when done.
   * The phrase starts right away: times are taken relative to the earliest note (a leading rest is
   * not waited out). Resolves early if stopAll() is called.
   */
  playNotes(notes: NoteEvent[], bpm: number, opts?: { instrument?: Instrument }): Promise<void> {
    if (notes.length === 0) return Promise.resolve();
    const spb = 60 / safeBpm(bpm);
    const start = Math.min(...notes.map((n) => n.startBeat));
    const end = Math.max(...notes.map((n) => n.startBeat + Math.max(0, n.beats)));
    const g = this.ensure();
    if (g) {
      const t0 = g.ctx.currentTime + PHRASE_LEAD_SEC;
      for (const n of notes) {
        this.phrase(this.sound(g, g.notesBus, opts?.instrument ?? 'piano', {
          midi: n.midi,
          velocity: n.velocity,
          when: t0 + (n.startBeat - start) * spb,
          durSec: Math.max(0.05, n.beats * spb),
        }));
      }
    }
    return this.wait(((end - start) * spb + PHRASE_LEAD_SEC) * 1000);
  }

  /** Wait mode: when a step is completed, play the app's part of that step + a soft groove hit. */
  playStepAccompaniment(step: Step, hands: HandsMode, bpm: number, styleId: string): void {
    const g = this.ensure();
    if (!g) return;
    const spb = 60 / safeBpm(bpm);
    const t = g.ctx.currentTime + 0.005;
    for (const n of accompanimentNotes(step, hands)) {
      // Wait mode can pause for a long time on the next step: cap the ring so it doesn't drone.
      this.sound(g, g.backingBus, 'piano', { midi: n.midi, velocity: n.velocity, when: t, durSec: Math.min(Math.max(0.1, n.beats * spb), 4) });
    }
    const drumStyle = resolveDrumStyleId(styleId);
    for (const kind of grooveHitAt(drumStyle, step.startBeat, getStyle(drumStyle).beatsPerBar)) {
      this.drum(g, g.backingBus, kind, t, kind === 'hat' ? 55 : 50);
    }
  }

  /**
   * Sustained pad of a chord (pitch classes voiced around C3–C4) for colour lab / improvise loops.
   * Each pitch class sounds once, at MIDI 48 + pc (C3–B3), with the first pc (the root) doubled an
   * octave below for body. (This doc comment sat above startBacking in the original stub; the pad is
   * provided as its own method.)
   */
  playPad(pitchClasses: number[], durSec: number, opts?: { when?: number; velocity?: number }): void {
    const g = this.ensure();
    if (!g) return;
    const pcs = [...new Set(pitchClasses.filter(Number.isFinite).map((p) => ((Math.round(p) % 12) + 12) % 12))];
    if (pcs.length === 0) return;
    const when = opts?.when ?? g.ctx.currentTime;
    const dur = Number.isFinite(durSec) ? Math.max(0.2, durSec) : 2;
    const vel = opts?.velocity ?? 70;
    const midis = [36 + pcs[0], ...pcs.map((p) => 48 + p)];
    for (const m of midis) this.sound(g, g.backingBus, 'pad', { midi: m, velocity: vel, when, durSec: dur });
  }

  /** Start a backing track (drums, bass, accompaniment, guide, click) — see backingTimeline.ts. */
  startBacking(opts: BackingOptions): BackingHandle {
    const tl = buildBackingTimeline(opts);
    const g = this.ensure();
    let sink: BackingSink;
    if (g) {
      if (g.ctx.state !== 'running') void g.ctx.resume().catch(() => undefined);
      // Fallback clock mapping (no getOutputTimestamp): capture both clocks now.
      const latencyMs = ((g.ctx.outputLatency || 0) + (g.ctx.baseLatency || 0)) * 1000;
      const offsetMs = perfNow() - g.ctx.currentTime * 1000 + latencyMs;
      sink = {
        clock: () => g.ctx.currentTime,
        perfNow,
        toPerfMs: (t) => this.audioTimeToPerfMs(t, offsetMs),
        play: (e, when, spb): ScheduledSound | null => {
          if (e.type === 'drum') {
            // Clicks go to the main bus so they stay audible when the backing is turned down.
            const bus = e.part === 'drums' ? g.backingBus : g.notesBus;
            return this.drum(g, bus, e.drum, when, e.velocity);
          }
          return this.sound(g, g.backingBus, e.instrument, { midi: e.midi, velocity: e.velocity, when, durSec: Math.max(0.05, e.beats * spb), gain: e.gain });
        },
      };
    } else {
      sink = { clock: () => perfNow() / 1000, perfNow, toPerfMs: (t) => t * 1000, play: () => null };
    }
    const run = new BackingRun(sink, tl, {
      bpm: opts.bpm,
      loop: opts.loop,
      onBeat: opts.onBeat,
      onEnd: opts.onEnd,
      onStop: () => this.backings.delete(run),
    });
    this.backings.add(run);
    run.start();
    return run;
  }

  /**
   * Play back a recording. Note times are taken relative to the earliest note (works for both
   * session-relative and absolute performance.now() timestamps). Resolves when done (or on stopAll).
   */
  playRecording(rec: Recording): Promise<void> {
    const notes = rec.notes.filter((n) => Number.isFinite(n.startMs));
    if (notes.length === 0) return Promise.resolve();
    const start = Math.min(...notes.map((n) => n.startMs));
    const end = Math.max(...notes.map((n) => n.startMs + Math.max(0, n.durMs)));
    const g = this.ensure();
    if (g) {
      const t0 = g.ctx.currentTime + PHRASE_LEAD_SEC;
      for (const n of notes) {
        this.phrase(this.sound(g, g.notesBus, 'piano', {
          midi: n.midi,
          velocity: n.velocity,
          when: t0 + (n.startMs - start) / 1000,
          durSec: Math.max(0.05, n.durMs / 1000),
        }));
      }
    }
    return this.wait(end - start + PHRASE_LEAD_SEC * 1000);
  }

  /** Stop backings, silence every voice and resolve pending playNotes/playRecording promises. */
  stopAll(): void {
    for (const run of [...this.backings]) run.stop();
    this.backings.clear();
    const g = this.graph;
    if (g) {
      const now = g.ctx.currentTime;
      for (const v of [...this.voices]) v.kill(now);
    }
    this.voices = [];
    this.live.clear();
    this.phraseVoices.clear();
    this.resolvePending();
  }

  /**
   * Stop only the phrases started by playNotes/playRecording and resolve their promises. Backing
   * tracks and live monitored notes keep sounding (e.g. a memory-game "I've got it" skip).
   */
  stopPhrases(): void {
    const g = this.graph;
    if (g) {
      const now = g.ctx.currentTime;
      for (const v of this.phraseVoices) v.kill(now);
    }
    if (this.phraseVoices.size) this.voices = this.voices.filter((v) => !this.phraseVoices.has(v));
    this.phraseVoices.clear();
    this.resolvePending();
  }

  /** A short, bright "well done" sparkle: rising C-major arpeggio into a ringing chord. */
  celebrate(): void {
    const g = this.ensure();
    if (!g) return;
    const t = g.ctx.currentTime + 0.02;
    const arp = [72, 76, 79, 84];
    arp.forEach((m, i) => {
      this.sound(g, g.notesBus, 'piano', { midi: m, velocity: 78 + i * 8, when: t + i * 0.07, durSec: 0.35 });
      this.drum(g, g.notesBus, 'hat', t + i * 0.07, 40);
    });
    const tc = t + arp.length * 0.07 + 0.02;
    for (const m of [72, 76, 79, 84, 88]) this.sound(g, g.notesBus, 'piano', { midi: m, velocity: 72, when: tc, durSec: 1.2 });
    for (const m of [48, 55, 64]) this.sound(g, g.notesBus, 'pad', { midi: m, velocity: 70, when: tc, durSec: 1.0 });
    this.drum(g, g.notesBus, 'rim', tc, 60);
  }

  /** AudioContext.currentTime or 0. */
  now(): number {
    return this.graph ? this.graph.ctx.currentTime : 0;
  }

  /**
   * AudioContext time (s) → performance.now() ms of when it is heard. Uses getOutputTimestamp when the
   * browser provides a usable one, else `fallbackOffsetMs` (perf − audio clock, captured by the caller),
   * else a mapping captured now. Without audio, the identity mapping t·1000.
   */
  audioTimeToPerfMs(t: number, fallbackOffsetMs?: number): number {
    const g = this.graph;
    if (!g) return t * 1000;
    const ctx = g.ctx;
    if (typeof ctx.getOutputTimestamp === 'function') {
      const ts = ctx.getOutputTimestamp();
      if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0 && ts.contextTime > 0) {
        return ts.performanceTime + (t - ts.contextTime) * 1000;
      }
    }
    const offset = fallbackOffsetMs ?? perfNow() - ctx.currentTime * 1000;
    return offset + t * 1000;
  }

  /** Number of voices currently tracked (for diagnostics/tests). */
  activeVoices(): number {
    return this.voices.length;
  }

  // ─── internals ──────────────────────────────────────────────────────────

  private ensure(): Graph | null {
    if (this.graph) return this.graph;
    if (this.failed) return null;
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor({ latencyHint: 'interactive' });
      const master = ctx.createGain();
      master.gain.value = this.masterVolume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 10;
      comp.ratio.value = 3;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      const mix = ctx.createGain();
      mix.gain.value = 0.8;
      const notesBus = ctx.createGain();
      const liveBus = ctx.createGain();
      const backingBus = ctx.createGain();
      backingBus.gain.value = this.backingVolume;
      notesBus.connect(mix);
      liveBus.connect(mix);
      backingBus.connect(mix);
      mix.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);
      this.graph = { ctx, kit: { ctx, noise: makeNoiseBuffer(ctx) }, master, mix, notesBus, liveBus, backingBus };
      return this.graph;
    } catch {
      this.failed = true;
      return null;
    }
  }

  private sound(g: Graph, dest: AudioNode, instrument: Instrument, p: NoteParams): Voice | null {
    if (!Number.isFinite(p.midi) || !Number.isFinite(p.when) || !(p.velocity > 0)) return null;
    const params: NoteParams = { ...p, midi: Math.min(127, Math.max(0, p.midi)), velocity: Math.min(127, p.velocity) };
    try {
      return this.track(g, instrumentVoice(instrument, g.kit, dest, params));
    } catch {
      return null;
    }
  }

  private drum(g: Graph, dest: AudioNode, kind: DrumKind, when: number, velocity: number): Voice | null {
    if (!Number.isFinite(when) || !(velocity > 0)) return null;
    try {
      return this.track(g, drumVoice(kind, g.kit, dest, Math.max(when, g.ctx.currentTime), Math.min(127, velocity)));
    } catch {
      return null;
    }
  }

  /** Register a voice, enforcing the polyphony cap (steal the oldest). */
  private track(g: Graph, v: Voice): Voice {
    const now = g.ctx.currentTime;
    if (this.voices.length >= MAX_VOICES) this.voices = this.voices.filter((x) => x.end > now);
    while (this.voices.length >= MAX_VOICES) {
      let oldest = 0;
      for (let i = 1; i < this.voices.length; i++) if (this.voices[i].start < this.voices[oldest].start) oldest = i;
      const [victim] = this.voices.splice(oldest, 1);
      victim.kill(now);
      for (const [k, lv] of this.live) if (lv === victim) this.live.delete(k);
    }
    this.voices.push(v);
    v.onEnded(() => {
      const i = this.voices.indexOf(v);
      if (i >= 0) this.voices.splice(i, 1);
      for (const [k, lv] of this.live) if (lv === v) this.live.delete(k);
    });
    return v;
  }

  private phrase(v: Voice | null): void {
    if (!v) return;
    this.phraseVoices.add(v);
    v.onEnded(() => this.phraseVoices.delete(v));
  }

  private resolvePending(): void {
    for (const p of [...this.pending]) {
      clearTimeout(p.timer);
      p.resolve();
    }
    this.pending.clear();
  }

  private wait(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const p: Pending = {
        resolve,
        timer: setTimeout(() => {
          this.pending.delete(p);
          resolve();
        }, Math.max(0, ms)),
      };
      this.pending.add(p);
    });
  }
}
