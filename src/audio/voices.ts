/**
 * Web Audio voice builders: piano (a recorded grand — sampledPianoVoice, see pianoSamples.ts — with the
 * oscillator piano, pianoVoice, as its fallback and the "Classic synth" choice), bass, pad, a soft
 * singing lead ('voice') and drum/metronome sounds; everything but the recorded piano is synthesised.
 * Every builder schedules its whole sound at creation and returns a `Voice` handle so the engine can
 * cap polyphony (steal oldest), release live notes and silence everything on stop.
 *
 * The voices need an AudioContext; the piano's pure helpers (pianoPartials, pianoShape, …) are unit-tested in
 * node (voices.test.ts).
 */
import type { DrumKind, Instrument } from './audioEngine';
import {
  PIANO_SAMPLE_END_FADE_SEC, pianoSampleCutoff, pianoSampleReleaseTau, pianoSampleVelocityGain, type SampledPianoNote,
} from './pianoSamples';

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
 * Envelope peak of a piano voice at full velocity and unit gain (out-gain units; its wave's fundamental
 * is PIANO_WAVE_SCALE). pianoShape adds the make-up gain for what its filters take off soft/bass notes.
 */
export const PIANO_PEAK = 0.28;
/** Level the piano envelope's prompt drop heads for, as a fraction of its peak. */
export const PIANO_AFTERSOUND = 0.4;

/**
 * Roughly how loud each pitched voice is once its attack is over, per unit of gain at full velocity, in
 * the units of a waveform of peak ≈ 1 times its envelope level. Bass 0.42 settling to 70 %, pad 0.11
 * held, voice 0.14 settling to 85 %. The piano has no plateau (it decays from its prompt drop on), so its
 * figure is its approximate level just after the attack, measured on a rendered v127 middle C: twice
 * its RMS over 0.15–0.22 s ≈ 0.176 (the same yardstick gives the earlier triangle piano 0.135, its
 * nominal 0.3 × 45 %; the new voice starts as loud but drops less abruptly). Used to keep the
 * imported band and singer under the learner's own piano note (backingTimeline.ts). Keep in step with
 * the builders. The recorded piano is calibrated to the same figure (pianoSamples.ts PIANO_SAMPLE_SCALE:
 * a v127 middle C, twice its L/R RMS over 0.15–0.22 s), so the balance holds for either piano sound.
 */
export const SUSTAIN_LEVEL: Readonly<Record<Instrument, number>> = {
  piano: 0.176,
  bass: 0.42 * 0.7,
  pad: 0.11,
  voice: 0.14 * 0.85,
};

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

/**
 * A buffer source that plays from `offset` seconds into its buffer and has its own, earlier stop: a
 * release or kill of the voice may stop it sooner, never later (the last stop() call wins).
 */
interface BufferSourceSpec {
  node: AudioBufferSourceNode;
  offset: number;
  stopAt: number;
}

class NodeVoice implements Voice {
  private stopAt: number;
  private releaseStart: number;
  private done = false;
  private endedCbs: (() => void)[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  /** Each source's current stop time. */
  private readonly sourceStops: number[] = [];

  /** `sources[0]` must be the one that ends last (its end disconnects the voice). */
  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: GainNode,
    sources: (AudioScheduledSourceNode | BufferSourceSpec)[],
    private readonly nodes: AudioNode[],
    readonly start: number,
    stopAt: number,
    private readonly releaseTau: number,
    releaseAt: number | undefined,
  ) {
    this.stopAt = stopAt;
    this.releaseStart = releaseAt ?? Infinity;
    for (const src of sources) {
      const spec = 'node' in src ? src : null;
      const s = spec ? spec.node : (src as AudioScheduledSourceNode);
      const stop = spec ? Math.max(start, Math.min(stopAt, spec.stopAt)) : stopAt;
      this.sources.push(s);
      this.sourceStops.push(stop);
      try {
        if (spec) spec.node.start(start, spec.offset);
        else s.start(start);
        s.stop(stop);
      } catch {
        /* ignore: a node in an odd state must never break playback */
      }
    }
    const first = this.sources[0];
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
    this.sources.forEach((s, i) => {
      if (t >= this.sourceStops[i]) return; // already stopping sooner (e.g. the piano's hammer noise)
      this.sourceStops[i] = t;
      try {
        s.stop(t);
      } catch {
        /* already stopped */
      }
    });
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

/** Where the piano voice finds its recordings (pianoSamples.ts PianoSampleBank). */
export interface PianoSampleSource {
  /** The recording for a key, or null when it isn't loaded (the synth piano plays instead). */
  lookup(midi: number): SampledPianoNote | null;
}

/** Shared resources a builder needs. */
export interface SynthKit {
  ctx: BaseAudioContext;
  noise: AudioBuffer;
  /** The recorded piano, when it is the chosen piano sound; absent/null = the synth piano. */
  pianoSamples?: PianoSampleSource | null;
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

/** Most harmonics in one piano wave. */
export const PIANO_MAX_HARMONICS = 64;
/** Harmonics stay under this (Hz) and under 45 % of the sample rate. */
const PIANO_TOP_HZ = 14000;
/**
 * Semitones per cached piano wave, and from which note up they halve. The wave depends on pitch only
 * (velocity's tone is the lowpass), so 15 waves cover A0–C8 (21 the whole MIDI range): each custom
 * PeriodicWave costs ≈ ½ MB of native band-limited tables in Chromium. In the top octaves a wave has only
 * a few harmonics, so smaller buckets keep the next one from dropping out several notes early.
 */
export const PIANO_PITCH_BUCKET = 8;
const PIANO_FINE_FROM = 88;
/** Harmonic k of the piano wave is k^-PIANO_ROLLOFF (a struck string: ≈ 1/k, a touch brighter). */
const PIANO_ROLLOFF = 0.9;
/** Scale of the wave's harmonics (fundamental = this): every bucket's wave has the same partial levels. */
export const PIANO_WAVE_SCALE = 0.55;

/**
 * Velocity 0–127 → linear gain for the piano. Flatter than velocityToGain: a soft note is also darker
 * (pianoShape's lowpass), so it needs less level drop to sound soft, and it must stay audible.
 */
export function pianoVelocityGain(velocity: number): number {
  const v = clamp(velocity / 127, 0, 1);
  return Math.pow(v, 1.15);
}

/**
 * Relative amplitudes of harmonics 1…n of the piano wave: ≈ 1/k (k^-0.9, a struck string) with a mild
 * dip near the 8th harmonic (the hammer strikes ≈ 1/8 along the string). Velocity-independent and in harmonic numbers,
 * not Hz: velocity's tone, the weak bass fundamental and the darkening as a note rings are all done by
 * pianoVoice's filters, continuously in pitch and velocity, so neighbouring keys or a harder blow never
 * jump between differently-voiced waves. Harmonics stop below min(14 kHz, 0.45 × sampleRate) at `topMidi`
 * (the highest note that will use the wave), so nothing aliases. Index 0 is the fundamental (= 1).
 */
export function pianoPartials(midi: number, sampleRate: number, topMidi = midi): number[] {
  const limit = Math.min(PIANO_TOP_HZ, 0.45 * sampleRate);
  const n = clamp(Math.floor(limit / midiToFreq(Math.max(midi, topMidi))), 1, PIANO_MAX_HARMONICS);
  const strike = (k: number): number => 0.8 + 0.2 * Math.abs(Math.sin((Math.PI * k) / 8.3));
  const raw: number[] = [];
  for (let k = 1; k <= n; k++) raw.push(strike(k) * Math.pow(k, -PIANO_ROLLOFF));
  return raw.map((a) => a / raw[0]);
}

/**
 * The PeriodicWave coefficients for a set of harmonic amplitudes: fixed Schroeder-style phases (a low
 * crest factor) and each harmonic at amps[k] × `scale`, so every bucket's wave has the same partial
 * levels (no level or tone step between buckets). Returns arrays for
 * createPeriodicWave(…, {disableNormalization: true}) and `peak`, the resulting waveform's peak.
 */
export function pianoWaveCoefficients(amps: readonly number[], scale = PIANO_WAVE_SCALE): { real: Float32Array; imag: Float32Array; peak: number } {
  const n = amps.length;
  const real = new Float32Array(n + 1);
  const imag = new Float32Array(n + 1);
  const ph = (k: number): number => (Math.PI * k * (k - 1)) / Math.max(1, n);
  for (let k = 1; k <= n; k++) {
    real[k] = scale * amps[k - 1] * Math.cos(ph(k));
    imag[k] = scale * amps[k - 1] * Math.sin(ph(k));
  }
  // Waveform x(t) = Σ real·cos + imag·sin; find its peak on a fine grid.
  const N = Math.max(256, 16 * n);
  let peak = 0;
  for (let i = 0; i < N; i++) {
    const w = (2 * Math.PI * i) / N;
    let x = 0;
    for (let k = 1; k <= n; k++) x += real[k] * Math.cos(k * w) + imag[k] * Math.sin(k * w);
    peak = Math.max(peak, Math.abs(x));
  }
  return { real, imag, peak };
}

/** Which cached wave a note uses: its pitch bucket (velocity plays no part) and the bucket's top note. */
export function pianoWaveBucket(midi: number): { key: number; topMidi: number } {
  const m = clamp(Math.round(midi), 0, 127);
  const coarse = PIANO_FINE_FROM / PIANO_PITCH_BUCKET;
  if (m < PIANO_FINE_FROM) {
    const b = Math.floor(m / PIANO_PITCH_BUCKET);
    return { key: b, topMidi: b * PIANO_PITCH_BUCKET + PIANO_PITCH_BUCKET - 1 };
  }
  const fine = PIANO_PITCH_BUCKET / 2;
  const b = Math.floor((m - PIANO_FINE_FROM) / fine);
  return { key: coarse + b, topMidi: PIANO_FINE_FROM + b * fine + fine - 1 };
}

const pianoWaves = new WeakMap<BaseAudioContext, Map<number, PeriodicWave>>();

/** The (cached, per context) PeriodicWave for a piano note, or null where PeriodicWave is unsupported. */
function pianoWave(ctx: BaseAudioContext, midi: number): PeriodicWave | null {
  if (typeof ctx.createPeriodicWave !== 'function') return null;
  let byKey = pianoWaves.get(ctx);
  if (!byKey) {
    byKey = new Map();
    pianoWaves.set(ctx, byKey);
  }
  const bucket = pianoWaveBucket(midi);
  let wave = byKey.get(bucket.key);
  if (!wave) {
    const { real, imag } = pianoWaveCoefficients(pianoPartials(bucket.topMidi, ctx.sampleRate, bucket.topMidi));
    wave = ctx.createPeriodicWave(real, imag, { disableNormalization: true });
    byKey.set(bucket.key, wave);
  }
  return wave;
}

/** Envelope, filter, hammer and unison settings of one piano note (all times in seconds, freqs in Hz). */
export interface PianoShape {
  /** Envelope peak for this note at unit gain (velocity, and the level lost to its filters, included). */
  peak: number;
  attack: number;
  /** Time constant of the prompt drop from the peak to PIANO_AFTERSOUND × peak. */
  promptTau: number;
  /** When (after the attack) the slow aftersound decay takes over. */
  aftersoundAt: number;
  /** Time constant of the aftersound (much longer for low notes, short for the undamped top octaves). */
  decayTau: number;
  /** Damper time constant on release. */
  relTau: number;
  /**
   * Lowpass corners: `cutStart` the blow's brief extra brightness, `cutTone` the velocity's tone (a soft
   * note keeps a few harmonics, a hard one most of them), then down to `cutEnd` with `cutTau` as it rings.
   */
  cutStart: number;
  cutTone: number;
  cutEnd: number;
  cutTau: number;
  /** Highpass corner: thins the bass fundamental, the way a real piano's bass is mostly upper partials. */
  hpFreq: number;
  /** Hammer noise burst: level relative to the note's peak (`peak`), band centre and decay time constant. */
  hammerLevel: number;
  hammerFreq: number;
  hammerTau: number;
  /** A quiet second "string" a fraction of a cent to a few cents sharp (slow, shallow beating). */
  unisonGain: number;
  unisonCents: number;
}

/** The hammer noise only sounds this long (s) after the blow. */
export const PIANO_HAMMER_SEC = 0.08;

/** Q (dB) of the piano's filters: -4 dB (linear ≈ 0.63, under Butterworth's 0.707) has no resonant bump. */
export const PIANO_FILTER_Q_DB = -4;

/**
 * Magnitude response at `freq` of the piano's filter pair: the highpass at `hpCut` and the lowpass at
 * `lpCut` (both 2nd order, Q PIANO_FILTER_Q_DB; the analogue prototypes, which BiquadFilterNode matches
 * closely well below Nyquist).
 */
export function pianoFilterGain(freq: number, lpCut: number, hpCut: number): number {
  const q = Math.pow(10, PIANO_FILTER_Q_DB / 20);
  const rl = freq / lpCut;
  const rh = freq / hpCut;
  const lp = 1 / Math.sqrt((1 - rl * rl) ** 2 + (rl / q) ** 2);
  const hp = (rh * rh) / Math.sqrt((1 - rh * rh) ** 2 + (rh / q) ** 2);
  return lp * hp;
}

/**
 * Everything one piano note does, from its pitch and velocity: continuous in both (no lookup tables), so
 * neighbouring keys and velocities sound alike.
 */
export function pianoShape(midi: number, velocity: number, sampleRate = 44100): PianoShape {
  const f = midiToFreq(midi);
  const v = clamp(velocity / 127, 0, 1);
  const nyq = 0.45 * sampleRate;
  const attack = 0.0015 + 0.003 * (1 - v);
  const promptTau = clamp(0.13 * Math.pow(2, (60 - midi) / 30), 0.05, 0.25);
  // Aftersound: ≈ 2.2 s time constant at middle C, doubling every 20 semitones down; above E6 the
  // strings have no dampers on a real piano and simply die away fast.
  const top = midi > 84 ? Math.pow(2, -(midi - 84) / 6) : 1;
  const decayTau = clamp(2.2 * Math.pow(2, (60 - midi) / 20) * top, 0.1, 4);
  const relTau = clamp(0.1 * Math.pow(2, (60 - midi) / 36), 0.05, 0.25);
  // Velocity's tone: a soft note's corner sits ≈ 1.7 × f (h2 ≈ -8 dB, h3 ≈ -15 dB: a soft piano, not
  // a sine), a hard blow opens it to several kHz. Below B♭2 a floor (fading in continuously, 450 Hz from
  // C1 down) keeps soft bass notes' 150–600 Hz partials: the part of a bass note small speakers can play.
  const bx = clamp((46 - midi) / 24, 0, 1);
  const bassFloor = 450 * bx * bx * (3 - 2 * bx);
  const cutTone = clamp(f * (1.1 + 5 * v * v) + 40 + bassFloor + 6000 * Math.pow(v, 3.5), f * 1.2, nyq);
  const cutStart = clamp(cutTone * (1.2 + 1.3 * v * v), cutTone, nyq);
  const cutEnd = Math.min(cutTone, f * 1.2 + 120);
  // Upper partials die away faster than the fundamental at every pitch (a clangy blow, a round tail).
  const cutTau = clamp(0.35 * Math.pow(2, (60 - midi) / 72), 0.2, 0.5);
  // Thin the bass fundamental (and, at the very bottom, the next few partials): a real piano's lowest
  // notes are mostly partials of 100–600 Hz.
  const hpFreq = 70 + 70 * clamp((40 - midi) / 19, 0, 1);
  // Make up most of the level the filters take off this note at the blow, continuously in pitch and
  // velocity (≈ RMS of the 1/k wave through both filters at cutTone), so soft and bass notes keep their
  // place in the mix instead of dropping by their lost harmonics.
  const n = clamp(Math.floor(Math.min(PIANO_TOP_HZ, nyq) / f), 1, PIANO_MAX_HARMONICS);
  let e = 0;
  let e0 = 0;
  for (let k = 1; k <= n; k++) {
    const a = Math.pow(k, -PIANO_ROLLOFF);
    e0 += a * a;
    e += (a * pianoFilterGain(f * k, cutTone, hpFreq)) ** 2;
  }
  const loss = Math.sqrt(e / e0);
  const makeUp = clamp(Math.pow(loss, -0.6), 1, 2.5);
  return {
    peak: PIANO_PEAK * pianoVelocityGain(velocity) * makeUp,
    attack,
    promptTau,
    aftersoundAt: 2.5 * promptTau,
    decayTau,
    relTau,
    cutStart,
    cutTone,
    cutEnd,
    cutTau,
    hpFreq,
    hammerLevel: (0.13 + 0.8 * v * v) / makeUp, // the blow's level depends on velocity only
    hammerFreq: Math.min(nyq, 1500 + 3000 * v + f * 0.5),
    hammerTau: 0.004 + 0.006 * (1 - v),
    unisonGain: 0.12,
    unisonCents: Math.min(4, 1200 * Math.log2(1 + 0.35 / f)),
  };
}

/** Where (s) a note's hammer burst starts in the shared noise buffer: per key, so a chord's bursts differ. */
export function pianoHammerOffset(midi: number, bufferSec: number): number {
  const span = Math.max(0, bufferSec - PIANO_HAMMER_SEC - 0.01);
  const x = (Math.round(midi) * 0.6180339887) % 1;
  return span * x;
}

/**
 * Piano voice: one oscillator playing a cached PeriodicWave of piano harmonics (1/k) plus a quiet,
 * barely-detuned copy (a second string: slow, shallow beating — never two equal partials swelling
 * against each other), through a fixed highpass (a thin bass fundamental) and a lowpass that carries the
 * velocity's tone (dark when soft, bright when hard), opens a little wider for the blow itself and then
 * darkens as the note rings; a short band-passed noise burst from kit.noise is the hammer.
 * Envelope: 1.5–4.5 ms attack, a prompt drop to 40 % (≈ 0.13 s time constant at middle C), then a slow
 * aftersound — long in the bass, short in the treble, very short in the undamped top octaves.
 * Nine nodes per voice.
 */
export function pianoVoice(kit: SynthKit, dest: AudioNode, p: NoteParams): Voice {
  const { ctx } = kit;
  const f = midiToFreq(p.midi);
  const s = pianoShape(p.midi, p.velocity, ctx.sampleRate);
  const peak = s.peak * (p.gain ?? 1);
  const t0 = p.when;
  const afterAt = t0 + s.attack + s.aftersoundAt;
  const naturalEnd = afterAt + s.decayTau * 7;
  const releaseAt = p.durSec !== undefined ? t0 + Math.max(0.03, p.durSec) : undefined;
  const stopAt = releaseAt !== undefined ? Math.min(naturalEnd, releaseAt + s.relTau * 6) : naturalEnd;

  const out = gainNode(ctx, 0);
  const g = out.gain;
  g.setValueAtTime(0, t0);
  g.linearRampToValueAtTime(peak, t0 + s.attack);
  g.setTargetAtTime(peak * PIANO_AFTERSOUND, t0 + s.attack, s.promptTau);
  if (releaseAt === undefined || afterAt < releaseAt) g.setTargetAtTime(0, afterAt, s.decayTau);
  if (releaseAt !== undefined) g.setTargetAtTime(0, releaseAt, s.relTau);

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.Q.value = PIANO_FILTER_Q_DB;
  hp.frequency.value = s.hpFreq;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  // A lowpass's Q is in dB here: no resonant bump, so no partial is boosted, or swells, as it sweeps.
  lp.Q.value = PIANO_FILTER_Q_DB;
  lp.frequency.setValueAtTime(s.cutStart, t0);
  lp.frequency.setTargetAtTime(s.cutTone, t0, 0.02);
  lp.frequency.setTargetAtTime(s.cutEnd, t0 + 0.06, s.cutTau);

  const wave = pianoWave(ctx, p.midi);
  const main = ctx.createOscillator();
  const twin = ctx.createOscillator();
  for (const o of [main, twin]) {
    if (wave) o.setPeriodicWave(wave);
    else o.type = 'triangle';
    o.frequency.value = f;
  }
  twin.detune.value = s.unisonCents;
  const twinGain = gainNode(ctx, s.unisonGain);

  const hammer = ctx.createBufferSource();
  hammer.buffer = kit.noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = s.hammerFreq;
  bp.Q.value = 0.8;
  const hg = gainNode(ctx, 0);
  hg.gain.setValueAtTime(0, t0);
  hg.gain.linearRampToValueAtTime(s.hammerLevel, t0 + 0.001);
  hg.gain.setTargetAtTime(0, t0 + 0.001, s.hammerTau);

  main.connect(hp);
  twin.connect(twinGain).connect(hp);
  hp.connect(lp).connect(out).connect(dest);
  hammer.connect(bp).connect(hg).connect(out);
  const noiseSec = kit.noise.length / kit.noise.sampleRate;
  // The noise is only needed for the blow: it stops PIANO_HAMMER_SEC in (a release or kill can only
  // stop it earlier, never later), from a per-key place in the shared buffer.
  const hammerSrc = { node: hammer, offset: pianoHammerOffset(p.midi, Number.isFinite(noiseSec) ? noiseSec : 0), stopAt: t0 + PIANO_HAMMER_SEC };
  return new NodeVoice(ctx, out, [main, twin, hammerSrc], [main, twin, twinGain, hp, lp, hammer, bp, hg, out], t0, stopAt, s.relTau, releaseAt);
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

/** Attack ramp of a recorded piano note (s): the recording has its own attack; this only avoids a click. */
export const SAMPLED_PIANO_ATTACK_SEC = 0.0015;

/**
 * Recorded piano voice: the key's recording (an AudioBufferSourceNode at the key's playbackRate, started
 * at the recording's onset so it sounds exactly at `p.when`) → a lowpass carrying the velocity's tone
 * (one recorded layer, so a soft blow is darker as well as quieter; fully open from v110) → an end fade
 * → the voice's output gain. The output gain does a 1.5 ms attack ramp, then holds while the recording
 * decays by itself, and the damper release (pianoSampleReleaseTau) on note-off; the end fade, a separate
 * gain so it never fights the release automation, takes the last PIANO_SAMPLE_END_FADE_SEC of the
 * (rate-scaled) recording to silence: the trimmed files end mid-sound. Four nodes per voice.
 */
export function sampledPianoVoice(kit: SynthKit, dest: AudioNode, p: NoteParams, s: SampledPianoNote): Voice {
  const { ctx } = kit;
  const t0 = p.when;
  const rate = s.rate > 0 && Number.isFinite(s.rate) ? s.rate : 1;
  const level = s.gain * pianoSampleVelocityGain(p.velocity) * (p.gain ?? 1);
  const relTau = pianoSampleReleaseTau(p.midi);
  // What is left of the recording after its onset, at this playback rate.
  const bufEnd = t0 + Math.max(0.05, (s.buffer.duration - s.offset) / rate);
  const releaseAt = p.durSec !== undefined ? t0 + Math.max(0.03, p.durSec) : undefined;
  const stopAt = releaseAt !== undefined ? Math.min(bufEnd, releaseAt + relTau * 6) : bufEnd;

  const out = gainNode(ctx, 0);
  const g = out.gain;
  g.setValueAtTime(0, t0);
  g.linearRampToValueAtTime(level, t0 + SAMPLED_PIANO_ATTACK_SEC);
  if (releaseAt !== undefined) g.setTargetAtTime(0, Math.max(releaseAt, t0 + SAMPLED_PIANO_ATTACK_SEC), relTau);

  const fade = gainNode(ctx, 1);
  const fadeAt = Math.max(t0 + SAMPLED_PIANO_ATTACK_SEC, bufEnd - PIANO_SAMPLE_END_FADE_SEC);
  if (fadeAt < stopAt) {
    fade.gain.setValueAtTime(1, fadeAt);
    fade.gain.linearRampToValueAtTime(0, bufEnd);
  }

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  // Q in dB, as for the synth piano: no resonant bump at the corner.
  lp.Q.value = PIANO_FILTER_Q_DB;
  lp.frequency.value = pianoSampleCutoff(p.midi, p.velocity, ctx.sampleRate);

  const src = ctx.createBufferSource();
  src.buffer = s.buffer;
  src.playbackRate.value = rate;
  src.connect(lp).connect(fade).connect(out).connect(dest);
  return new NodeVoice(ctx, out, [{ node: src, offset: Math.max(0, s.offset), stopAt }], [src, lp, fade, out], t0, stopAt, relTau, releaseAt);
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
    default: {
      // The recorded grand when its recording for this key is loaded; else (loading, failed, out of
      // range, or "Classic synth" chosen) the synth piano.
      const sample = kit.pianoSamples?.lookup(p.midi) ?? null;
      return sample ? sampledPianoVoice(kit, dest, p, sample) : pianoVoice(kit, dest, p);
    }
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
