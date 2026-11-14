/**
 * Web Audio voice builders (no samples): piano-ish, bass, pad, a soft singing lead ('voice') and
 * drum/metronome sounds.
 * Every builder schedules its whole sound at creation and returns a `Voice` handle so the engine can
 * cap polyphony (steal oldest), release live notes and silence everything on stop.
 *
 * Only used when an AudioContext exists; nothing here runs in node tests.
 */
import type { DrumKind, Instrument } from './audioEngine';

export interface Voice {
  /** AudioContext time the sound starts. */
  readonly start: number;
  /** AudioContext time after which every source has stopped (may move earlier on release/kill). */
  readonly end: number;
  /**
   * AudioContext time its release (fade-out tail) starts: the end of a scheduled note's length, the
   * hit itself for drums, Infinity for a live note until release() is called. Once past it the voice is
   * only a fading tail — the first thing the polyphony cap takes.
   */
  readonly releaseAt: number;
  /**
   * Start the release phase at `when` (used by live noteOff). `tau` (seconds) overrides the voice's own
   * release time constant — e.g. a short fade when a held chord gives way to the next one.
   */
  release(when: number, tau?: number): void;
  /** Fade out very quickly (a few ms) from `when` (default: now) and stop. */
  kill(when?: number): void;
  /** Called once, when the voice has finished and its nodes were disconnected. */
  onEnded(cb: () => void): void;
}

/**
 * The level each pitched voice holds once its attack is over, per unit of gain at full velocity (the
 * builders below: piano 0.3 peak settling to 45 %, bass 0.42 settling to 70 %, pad 0.11 held, voice 0.14
 * settling to 85 %). Used to keep the imported band and singer under the learner's own piano note
 * (backingTimeline.ts). Keep in step with the builders.
 */
export const SUSTAIN_LEVEL: Readonly<Record<Instrument, number>> = { piano: 0.3 * 0.45, bass: 0.42 * 0.7, pad: 0.11, voice: 0.14 * 0.85 };

/** MIDI note → frequency in Hz (A4 = 69 = 440 Hz). */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Velocity 0–127 → linear gain 0–1 with a gentle curve (soft notes stay audible). */
export function velocityToGain(velocity: number): number {
  const v = Math.min(1, Math.max(0, velocity / 127));
  return Math.pow(v, 1.6);
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** Freeze an AudioParam at its value at `when`, dropping later automation. */
function holdParam(param: AudioParam, when: number): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(when);
  } else {
    // Firefox: no cancelAndHold. `value` is the current computed value, which is exact for when ≈ now.
    const v = param.value;
    param.cancelScheduledValues(when);
    param.setValueAtTime(v, when);
  }
}

class NodeVoice implements Voice {
  private stopAt: number;
  private releaseStart: number;
  private done = false;
  private endedCbs: (() => void)[] = [];

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: GainNode,
    private readonly sources: AudioScheduledSourceNode[],
    private readonly nodes: AudioNode[],
    readonly start: number,
    stopAt: number,
    private readonly releaseTau: number,
    releaseAt: number | undefined,
  ) {
    this.stopAt = stopAt;
    this.releaseStart = releaseAt ?? Infinity;
    for (const s of sources) {
      try {
        s.start(start);
        s.stop(stopAt);
      } catch {
        /* ignore: a node in an odd state must never break playback */
      }
    }
    const first = sources[0];
    if (first) first.onended = () => this.finish();
  }

  get end(): number {
    return this.stopAt;
  }

  get releaseAt(): number {
    return this.releaseStart;
  }

  release(when: number, tau?: number): void {
    if (this.done) return;
    const t = Math.max(when, this.ctx.currentTime);
    const k = tau !== undefined && Number.isFinite(tau) && tau > 0 ? tau : this.releaseTau;
    this.releaseStart = Math.min(this.releaseStart, t);
    holdParam(this.out.gain, t);
    this.out.gain.setTargetAtTime(0, t, k);
    this.stopSources(t + k * 6);
  }

  kill(when?: number): void {
    if (this.done) return;
    const t = Math.max(when ?? this.ctx.currentTime, this.ctx.currentTime);
    this.releaseStart = Math.min(this.releaseStart, t);
    holdParam(this.out.gain, t);
    this.out.gain.setTargetAtTime(0, t, 0.004);
    // A not-yet-started (scheduled) voice is stopped at its start time: it never sounds.
    this.stopSources(Math.max(t + 0.03, this.start));
  }

  onEnded(cb: () => void): void {
    if (this.done) cb();
    else this.endedCbs.push(cb);
  }

  private stopSources(t: number): void {
    if (t >= this.stopAt) return;
    this.stopAt = t;
    for (const s of this.sources) {
      try {
        s.stop(t);
      } catch {
        /* already stopped */
      }
    }
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    for (const n of this.nodes) {
      try {
        n.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    const cbs = this.endedCbs;
    this.endedCbs = [];
    for (const cb of cbs) cb();
  }
}

export interface NoteParams {
  midi: number;
  velocity: number;
  /** Start time (AudioContext seconds). */
  when: number;
  /** Held duration in seconds; undefined = live note (held until release()). */
  durSec?: number;
  /** Extra gain multiplier (e.g. very quiet guide notes). Default 1. */
  gain?: number;
}

/** Shared resources a builder needs. */
export interface SynthKit {
  ctx: BaseAudioContext;
  noise: AudioBuffer;
}

/** One second of white noise (reused by every drum hit). */
export function makeNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic LCG so every session sounds the same.
  let seed = 22222;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    data[i] = (seed / 0x3fffffff) - 1;
  }
  return buf;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number, detuneCents = 0): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.detune.value = detuneCents;
  return o;
}

function gainNode(ctx: BaseAudioContext, value: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

// ─── Pitched instruments ────────────────────────────────────────────────────

/**
 * Piano-ish voice: two slightly detuned triangles + a sine 2nd harmonic through a lowpass whose cutoff
 * decays (bright attack, mellow tail). Envelope: 4 ms attack, quick drop to ~45 %, then a long
 * exponential decay that is longer for low notes (≈2.4 s time constant at C2, 1.2 s at C4, 0.6 s at C6).
 */
export function pianoVoice(kit: SynthKit, dest: AudioNode, p: NoteParams): Voice {
  const { ctx } = kit;
  const f = midiToFreq(p.midi);
  const v = clamp(p.velocity / 127, 0, 1);
  const peak = 0.3 * velocityToGain(p.velocity) * (p.gain ?? 1);
  const attack = 0.004;
  const tau = clamp(1.2 * Math.pow(2, (60 - p.midi) / 24), 0.35, 3);
  const relTau = clamp(0.1 * Math.pow(2, (60 - p.midi) / 36), 0.05, 0.25);
  const t0 = p.when;
  const decayStart = t0 + attack + 0.22;
  const naturalEnd = decayStart + tau * 7;
  const releaseAt = p.durSec !== undefined ? t0 + Math.max(0.03, p.durSec) : undefined;
  const stopAt = releaseAt !== undefined ? Math.min(naturalEnd, releaseAt + relTau * 6) : naturalEnd;

  const out = gainNode(ctx, 0);
  const g = out.gain;
  g.setValueAtTime(0, t0);
  g.linearRampToValueAtTime(peak, t0 + attack);
  g.setTargetAtTime(peak * 0.45, t0 + attack, 0.08);
  if (releaseAt === undefined || decayStart < releaseAt) g.setTargetAtTime(0.00001, decayStart, tau);
  if (releaseAt !== undefined) g.setTargetAtTime(0, releaseAt, relTau);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.9;
  const startCut = Math.min(16000, f * (3 + 9 * v) + 900);
  const endCut = Math.max(f * 1.6, 350);
  lp.frequency.setValueAtTime(startCut, t0);
  lp.frequency.setTargetAtTime(endCut, t0 + attack, tau * 0.45);

  const o1 = osc(ctx, 'triangle', f, -4);
  const o2 = osc(ctx, 'triangle', f, +4);
  const o3 = osc(ctx, 'sine', f * 2);
  const g1 = gainNode(ctx, 0.5);
  const g2 = gainNode(ctx, 0.45);
  // Less 2nd harmonic in the top register (keeps highs from getting shrill).
  const g3 = gainNode(ctx, p.midi > 84 ? 0.08 : 0.2);
  o1.connect(g1).connect(lp);
  o2.connect(g2).connect(lp);
  o3.connect(g3).connect(lp);
  lp.connect(out).connect(dest);
  return new NodeVoice(ctx, out, [o1, o2, o3], [o1, o2, o3, g1, g2, g3, lp, out], t0, stopAt, relTau, releaseAt);
}

/** Bass: sine + triangle, short attack, round lowpass, medium decay. */
export function bassVoice(kit: SynthKit, dest: AudioNode, p: NoteParams): Voice {
  const { ctx } = kit;
  const f = midiToFreq(p.midi);
  const peak = 0.42 * velocityToGain(p.velocity) * (p.gain ?? 1);
  const attack = 0.008;
  const relTau = 0.05;
  const t0 = p.when;
  const decayStart = t0 + attack + 0.5;
  const naturalEnd = decayStart + 2.2 * 7;
  const releaseAt = p.durSec !== undefined ? t0 + Math.max(0.04, p.durSec) : undefined;
  const stopAt = releaseAt !== undefined ? Math.min(naturalEnd, releaseAt + relTau * 6) : naturalEnd;

  const out = gainNode(ctx, 0);
  const g = out.gain;
  g.setValueAtTime(0, t0);
  g.linearRampToValueAtTime(peak, t0 + attack);
  g.setTargetAtTime(peak * 0.7, t0 + attack, 0.25);
  if (releaseAt === undefined || decayStart < releaseAt) g.setTargetAtTime(0.00001, decayStart, 2.2);
  if (releaseAt !== undefined) g.setTargetAtTime(0, releaseAt, relTau);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.7;
  lp.frequency.value = Math.min(1600, 500 + f * 3);

  const o1 = osc(ctx, 'sine', f);
  const o2 = osc(ctx, 'triangle', f);
  const g1 = gainNode(ctx, 0.75);
  const g2 = gainNode(ctx, 0.35);
  o1.connect(g1).connect(lp);
  o2.connect(g2).connect(lp);
  lp.connect(out).connect(dest);
  return new NodeVoice(ctx, out, [o1, o2], [o1, o2, g1, g2, lp, out], t0, stopAt, relTau, releaseAt);
}

/** Pad: two detuned saws + a triangle an octave down, filtered, slow attack and release. */
export function padVoice(kit: SynthKit, dest: AudioNode, p: NoteParams): Voice {
  const { ctx } = kit;
  const f = midiToFreq(p.midi);
  const peak = 0.11 * velocityToGain(p.velocity) * (p.gain ?? 1);
  const relTau = 0.35;
  const t0 = p.when;
  const attack = p.durSec !== undefined ? clamp(p.durSec * 0.4, 0.05, 0.6) : 0.6;
  const releaseAt = p.durSec !== undefined ? t0 + Math.max(0.1, p.durSec) : undefined;
  // A live pad sustains until released; cap at 10 minutes so a lost noteOff can't drone forever.
  const stopAt = releaseAt !== undefined ? releaseAt + relTau * 6 : t0 + 600;

  const out = gainNode(ctx, 0);
  const g = out.gain;
  g.setValueAtTime(0, t0);
  g.linearRampToValueAtTime(peak, t0 + attack);
  if (releaseAt !== undefined) g.setTargetAtTime(0, Math.max(releaseAt, t0 + attack), relTau);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.6;
  lp.frequency.setValueAtTime(400 + f, t0);
  lp.frequency.linearRampToValueAtTime(Math.min(4000, 900 + f * 2), t0 + attack);

  const o1 = osc(ctx, 'sawtooth', f, -7);
  const o2 = osc(ctx, 'sawtooth', f, +7);
  const o3 = osc(ctx, 'triangle', f / 2);
  const g1 = gainNode(ctx, 0.35);
  const g2 = gainNode(ctx, 0.35);
  const g3 = gainNode(ctx, 0.4);
  o1.connect(g1).connect(lp);
  o2.connect(g2).connect(lp);
  o3.connect(g3).connect(lp);
  lp.connect(out).connect(dest);
  return new NodeVoice(ctx, out, [o1, o2, o3], [o1, o2, o3, g1, g2, g3, lp, out], t0, stopAt, relTau, releaseAt);
}

/** Vibrato of the singing lead: rate (Hz), depth (± cents), and when it starts / reaches full depth. */
export const VOICE_VIBRATO_HZ = 5;
export const VOICE_VIBRATO_CENTS = 14;
export const VOICE_VIBRATO_DELAY_SEC = 0.25;
export const VOICE_VIBRATO_FULL_SEC = 0.6;

/**
 * Singing lead ("the singer" of an imported song): a triangle plus a quiet sine an octave up through a
 * soft lowpass (a vowel-ish, flute-like tone), ~50 ms attack, sustained for the note's length, then a
 * smooth release. A gentle 5 Hz vibrato fades in after 0.25 s, the way a singer holds a long note —
 * short notes stay straight so quick melodies don't wobble.
 *
 * The level is deliberately low (sustained peak ≈ half the piano's attack): it is a guide to sing or
 * follow and must sit UNDER the learner's piano. Three oscillators (one is the LFO), so it stays cheap.
 */
export function singerVoice(kit: SynthKit, dest: AudioNode, p: NoteParams): Voice {
  const { ctx } = kit;
  const f = midiToFreq(p.midi);
  const peak = 0.14 * velocityToGain(p.velocity) * (p.gain ?? 1);
  const relTau = 0.08;
  const t0 = p.when;
  // Very short notes get a shorter attack so they still speak.
  const attack = p.durSec !== undefined ? clamp(p.durSec * 0.3, 0.015, 0.05) : 0.05;
  const releaseAt = p.durSec !== undefined ? t0 + Math.max(0.05, p.durSec) : undefined;
  // A live voice sustains until released; cap at 10 minutes so a lost noteOff can't drone forever.
  const stopAt = releaseAt !== undefined ? releaseAt + relTau * 6 : t0 + 600;

  const out = gainNode(ctx, 0);
  const g = out.gain;
  g.setValueAtTime(0, t0);
  g.linearRampToValueAtTime(peak, t0 + attack);
  // Settle a little below the onset, like a sung note after its consonant.
  g.setTargetAtTime(peak * 0.85, t0 + attack, 0.2);
  if (releaseAt !== undefined) g.setTargetAtTime(0, Math.max(releaseAt, t0 + attack), relTau);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.8;
  lp.frequency.value = Math.min(5000, 700 + f * 3);

  const o1 = osc(ctx, 'triangle', f);
  const o2 = osc(ctx, 'sine', f * 2);
  const g1 = gainNode(ctx, 0.8);
  const g2 = gainNode(ctx, 0.12);
  o1.connect(g1).connect(lp);
  o2.connect(g2).connect(lp);
  lp.connect(out).connect(dest);

  // Vibrato: a 5 Hz sine LFO → depth (cents) → both oscillators' detune, faded in after a short delay.
  const lfo = osc(ctx, 'sine', VOICE_VIBRATO_HZ);
  const depth = gainNode(ctx, 0);
  depth.gain.setValueAtTime(0, t0);
  depth.gain.setValueAtTime(0, t0 + VOICE_VIBRATO_DELAY_SEC);
  depth.gain.linearRampToValueAtTime(VOICE_VIBRATO_CENTS, t0 + VOICE_VIBRATO_FULL_SEC);
  lfo.connect(depth);
  depth.connect(o1.detune);
  depth.connect(o2.detune);

  return new NodeVoice(ctx, out, [o1, o2, lfo], [o1, o2, lfo, g1, g2, depth, lp, out], t0, stopAt, relTau, releaseAt);
}

export function instrumentVoice(instrument: Instrument, kit: SynthKit, dest: AudioNode, p: NoteParams): Voice {
  switch (instrument) {
    case 'bass':
      return bassVoice(kit, dest, p);
    case 'pad':
      return padVoice(kit, dest, p);
    case 'voice':
      return singerVoice(kit, dest, p);
    case 'piano':
    default:
      return pianoVoice(kit, dest, p);
  }
}

// ─── Drums & metronome ──────────────────────────────────────────────────────

/** A percussive envelope: instant attack, exponential decay to silence over `decay` seconds. */
function percEnv(g: AudioParam, t0: number, peak: number, decay: number): void {
  g.setValueAtTime(0, t0);
  g.linearRampToValueAtTime(peak, t0 + 0.001);
  g.exponentialRampToValueAtTime(0.0001, t0 + decay);
}

function noiseSource(kit: SynthKit): AudioBufferSourceNode {
  const s = kit.ctx.createBufferSource();
  s.buffer = kit.noise;
  return s;
}

export function drumVoice(kind: DrumKind, kit: SynthKit, dest: AudioNode, when: number, velocity: number): Voice {
  const { ctx } = kit;
  const amp = velocityToGain(velocity);
  const out = gainNode(ctx, 1);
  out.connect(dest);

  switch (kind) {
    case 'kick': {
      // Sine with a fast pitch sweep 120 → 45 Hz.
      const o = osc(ctx, 'sine', 120);
      o.frequency.setValueAtTime(120, when);
      o.frequency.exponentialRampToValueAtTime(45, when + 0.12);
      const g = gainNode(ctx, 0);
      percEnv(g.gain, when, 0.95 * amp, 0.38);
      o.connect(g).connect(out);
      return new NodeVoice(ctx, out, [o], [o, g, out], when, when + 0.42, 0.02, when);
    }
    case 'snare': {
      const n = noiseSource(kit);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800;
      bp.Q.value = 0.8;
      const gn = gainNode(ctx, 0);
      percEnv(gn.gain, when, 0.55 * amp, 0.18);
      n.connect(bp).connect(gn).connect(out);
      const o = osc(ctx, 'triangle', 190);
      o.frequency.setValueAtTime(190, when);
      o.frequency.exponentialRampToValueAtTime(150, when + 0.08);
      const gt = gainNode(ctx, 0);
      percEnv(gt.gain, when, 0.4 * amp, 0.09);
      o.connect(gt).connect(out);
      return new NodeVoice(ctx, out, [n, o], [n, bp, gn, o, gt, out], when, when + 0.22, 0.02, when);
    }
    case 'hat': {
      const n = noiseSource(kit);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7000;
      const g = gainNode(ctx, 0);
      percEnv(g.gain, when, 0.22 * amp, 0.05);
      n.connect(hp).connect(g).connect(out);
      return new NodeVoice(ctx, out, [n], [n, hp, g, out], when, when + 0.07, 0.01, when);
    }
    case 'rim': {
      const o = osc(ctx, 'square', 1700);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1700;
      bp.Q.value = 3;
      const g = gainNode(ctx, 0);
      percEnv(g.gain, when, 0.35 * amp, 0.03);
      o.connect(bp).connect(g).connect(out);
      return new NodeVoice(ctx, out, [o], [o, bp, g, out], when, when + 0.05, 0.01, when);
    }
    case 'click':
    case 'clickAccent': {
      const accent = kind === 'clickAccent';
      const o = osc(ctx, 'sine', accent ? 1500 : 1000);
      const g = gainNode(ctx, 0);
      percEnv(g.gain, when, (accent ? 0.5 : 0.32) * Math.max(amp, 0.3), 0.035);
      o.connect(g).connect(out);
      return new NodeVoice(ctx, out, [o], [o, g, out], when, when + 0.05, 0.01, when);
    }
  }
}
