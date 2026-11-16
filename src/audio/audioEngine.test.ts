import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { arrange } from '../core/patterns';
import { chartFromSymbols } from '../core/theory';
import type { NoteEvent, Recording, Song, Step } from '../core/types';
import { reduceReference } from '../midi/midiFile';
import { AudioEngine, MAX_VOICES, type BackingOptions, type DrumKind } from './audioEngine';
import { PIANO_SAMPLE_END_FADE_SEC, PianoSampleBank, pianoSampleGain, pianoSampleReleaseTau } from './pianoSamples';
import { ROOM_SEND_BACKING_DB, ROOM_SEND_PIANO_DB } from './room';

const arrangement = arrange(chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C' }), 'pulse');
const PARTS = { drums: true, bass: true, accompaniment: true, guide: true, click: true };

const phrase: NoteEvent[] = [
  { midi: 60, startBeat: 0, beats: 1, hand: 'R', velocity: 80 },
  { midi: 64, startBeat: 1, beats: 1, hand: 'R', velocity: 80 },
  { midi: 67, startBeat: 2, beats: 2, hand: 'R', velocity: 80 },
];
const step: Step = arrangement.steps[0];
const recording: Recording = {
  id: 'r',
  profileId: 'p',
  songId: 's',
  createdAt: '2026-01-01T00:00:00Z',
  bpm: 90,
  notes: [
    { midi: 60, velocity: 70, startMs: 1000, durMs: 400 },
    { midi: 64, velocity: 70, startMs: 1500, durMs: 500 },
  ],
};

function backingOpts(over: Partial<BackingOptions> = {}): BackingOptions {
  return { arrangement, bpm: 120, hands: 'left', parts: PARTS, styleId: 'pulse', loop: true, ...over };
}

const FAKE_TIMERS = { toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] as const };

describe('AudioEngine without AudioContext (node): silent no-op', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: [...FAKE_TIMERS.toFake] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('constructs and reports unavailable', () => {
    expect(typeof (globalThis as { AudioContext?: unknown }).AudioContext).toBe('undefined');
    const e = new AudioEngine();
    expect(e.isAvailable()).toBe(false);
    expect(e.now()).toBe(0);
    expect(e.activeVoices()).toBe(0);
  });

  it('every method is callable without throwing', async () => {
    const e = new AudioEngine();
    await expect(e.resume()).resolves.toBeUndefined();
    expect(() => {
      e.setMasterVolume(0.5);
      e.setMasterVolume(Number.NaN);
      e.setBackingVolume(0.3);
      e.playNote(60, 100, 1);
      e.playNote(60, 100, 1, { when: 2, instrument: 'bass' });
      e.playNote(48, 100, 1, { instrument: 'pad' });
      e.playNote(67, 100, 1, { instrument: 'voice' });
      e.startBacking(backingOpts({ tracks: [{ part: 'singer', sound: 'voice', gain: 0.5, notes: phrase }] })).stop();
      e.noteOn(60, 90);
      e.noteOn(60, 0);
      e.noteOff(60);
      e.noteOff(61);
      for (const k of ['kick', 'snare', 'hat', 'rim', 'click', 'clickAccent'] as DrumKind[]) e.playDrum(k);
      e.playDrum('kick', 1, 50);
      e.playStepAccompaniment(step, 'left', 90, 'pulse');
      e.playStepAccompaniment(step, 'both', 90, 'reference');
      e.celebrate();
      e.playPad([0, 4, 7], 2);
      e.playPad([], 2);
      e.stopAll();
    }).not.toThrow();
    expect(e.audioTimeToPerfMs(1.5)).toBe(1500);
  });

  it('playNotes resolves after the phrase duration (not before)', async () => {
    const e = new AudioEngine();
    let done = false;
    const p = e.playNotes(phrase, 120).then(() => {
      done = true;
    });
    // 4 beats at 120 bpm = 2 s (+ small lead).
    await vi.advanceTimersByTimeAsync(1900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
    await p;
  });

  it('playNotes([]) resolves immediately; bad bpm does not hang', async () => {
    const e = new AudioEngine();
    await expect(e.playNotes([], 120)).resolves.toBeUndefined();
    const p = e.playNotes(phrase, 0);
    await vi.advanceTimersByTimeAsync(4000);
    await expect(p).resolves.toBeUndefined();
  });

  it('playRecording resolves after the recording; stopAll resolves pending promises early', async () => {
    const e = new AudioEngine();
    let done = false;
    const p = e.playRecording(recording).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
    await p;

    let early = false;
    const q = e.playNotes(phrase, 30).then(() => {
      early = true;
    });
    e.stopAll();
    await vi.advanceTimersByTimeAsync(0);
    expect(early).toBe(true);
    await q;
    await expect(e.playRecording({ ...recording, notes: [] })).resolves.toBeUndefined();
  });

  it('startBacking runs on the performance clock: count-in, beats, position and perf mapping', () => {
    const e = new AudioEngine();
    const beats: number[] = [];
    const t0 = performance.now();
    const h = e.startBacking(backingOpts({ onBeat: (b) => beats.push(b) }));
    expect(h.currentBeat()).toBe(-4);
    vi.advanceTimersByTime(100);
    expect(h.currentBeat()).toBeCloseTo(-4, 6);
    expect(h.beatToPerfMs(0)).toBeCloseTo(t0 + 100 + 2000, 3);
    expect(h.beatToPerfMs(1) - h.beatToPerfMs(0)).toBeCloseTo(500, 6);
    vi.advanceTimersByTime(3000);
    expect(h.currentBeat()).toBeCloseTo(2, 6);
    expect(beats).toEqual([-4, -3, -2, -1, 0, 1, 2]);
    h.setBpm(60);
    const pos = h.currentBeat();
    expect(pos).toBeCloseTo(2, 6);
    vi.advanceTimersByTime(1000);
    expect(h.currentBeat() - pos).toBeGreaterThan(1);
    expect(h.currentBeat() - pos).toBeLessThan(2);
    h.stop();
    const frozen = h.currentBeat();
    vi.advanceTimersByTime(5000);
    expect(h.currentBeat()).toBe(frozen);
    expect(() => h.stop()).not.toThrow();
  });

  it('startBacking without loop calls onEnd; countIn=false starts at beat 0', () => {
    const e = new AudioEngine();
    const onEnd = vi.fn();
    const h = e.startBacking(backingOpts({ loop: false, countIn: false, bpm: 240, onEnd }));
    expect(h.currentBeat()).toBe(0);
    vi.advanceTimersByTime(4100);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(h.currentBeat()).toBe(16);
  });

  it('stopAll stops running backings', () => {
    const e = new AudioEngine();
    const onBeat = vi.fn();
    const h = e.startBacking(backingOpts({ onBeat }));
    vi.advanceTimersByTime(1000);
    e.stopAll();
    const n = onBeat.mock.calls.length;
    vi.advanceTimersByTime(5000);
    expect(onBeat.mock.calls.length).toBe(n);
    expect(Number.isFinite(h.currentBeat())).toBe(true);
  });

  it("styleId 'reference' and unknown styles do not throw", () => {
    const e = new AudioEngine();
    expect(() => e.startBacking(backingOpts({ styleId: 'reference' })).stop()).not.toThrow();
    expect(() => e.startBacking(backingOpts({ styleId: 'nope' })).stop()).not.toThrow();
  });
});

// ─── A minimal fake Web Audio implementation to exercise the graph code ─────

class FakeParam {
  value: number;
  events: string[] = [];
  /** Target values of linear ramps (e.g. an envelope's attack peak). */
  ramps: number[] = [];
  constructor(v = 0) {
    this.value = v;
  }
  private check(t: number, ...vals: number[]): void {
    if (!Number.isFinite(t) || t < 0) throw new RangeError(`bad time ${t}`);
    for (const v of vals) if (!Number.isFinite(v)) throw new RangeError(`bad value ${v}`);
  }
  setValueAtTime(v: number, t: number): this {
    this.check(t, v);
    this.events.push('set');
    return this;
  }
  linearRampToValueAtTime(v: number, t: number): this {
    this.check(t, v);
    this.events.push('lin');
    this.ramps.push(v);
    return this;
  }
  exponentialRampToValueAtTime(v: number, t: number): this {
    this.check(t, v);
    if (v <= 0) throw new RangeError('exp ramp to <= 0');
    this.events.push('exp');
    return this;
  }
  setTargetAtTime(v: number, t: number, tc: number): this {
    this.check(t, v, tc);
    if (tc <= 0) throw new RangeError('time constant <= 0');
    this.events.push('target');
    return this;
  }
  cancelScheduledValues(t: number): this {
    this.check(t);
    this.events.push('cancel');
    return this;
  }
  cancelAndHoldAtTime(t: number): this {
    this.check(t);
    this.events.push('hold');
    return this;
  }
}

class FakeNode {
  connections: FakeNode[] = [];
  constructor(readonly ctx: FakeContext) {
    ctx.nodes.push(this);
  }
  connect<T extends FakeNode>(n: T): T {
    this.connections.push(n);
    return n;
  }
  disconnect(): void {
    this.connections = [];
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam(1);
}
class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam(350);
  Q = new FakeParam(1);
}
class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}
class FakeSource extends FakeNode {
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  start(t = 0): void {
    if (this.startedAt !== null) throw new Error('InvalidStateError: start twice');
    if (!Number.isFinite(t) || t < 0) throw new RangeError('bad start');
    this.startedAt = t;
  }
  stop(t = 0): void {
    if (this.startedAt === null) throw new Error('InvalidStateError: stop before start');
    if (!Number.isFinite(t) || t < 0) throw new RangeError('bad stop');
    this.stoppedAt = t;
  }
  end(): void {
    this.onended?.();
  }
}
class FakeOsc extends FakeSource {
  type = 'sine';
  frequency = new FakeParam(440);
  detune = new FakeParam(0);
  wave: FakePeriodicWave | null = null;
  setPeriodicWave(w: FakePeriodicWave): void {
    this.type = 'custom';
    this.wave = w;
  }
}
class FakePeriodicWave {
  constructor(
    readonly real: Float32Array,
    readonly imag: Float32Array,
    readonly options?: { disableNormalization?: boolean },
  ) {}
}
class FakeBufferSource extends FakeSource {
  buffer: unknown = null;
  playbackRate = new FakeParam(1);
  /** The offset into the buffer start() was given. */
  offset: number | null = null;
  start(t = 0, offset?: number): void {
    super.start(t);
    this.offset = offset ?? 0;
  }
}
class FakeConvolver extends FakeNode {
  normalize = true;
  buffer: unknown = null;
}

class FakeContext {
  static instances: FakeContext[] = [];
  /** Created without a user gesture, a real context starts 'suspended'. */
  static initialState: 'suspended' | 'running' = 'suspended';
  /** When false, resume() leaves the context suspended (no user gesture yet). */
  static resumable = true;
  nodes: FakeNode[] = [];
  currentTime = 0;
  sampleRate = 8000;
  state: 'suspended' | 'running' | 'closed' = FakeContext.initialState;
  resumeCalls = 0;
  baseLatency = 0.005;
  outputLatency = 0.02;
  destination: FakeNode;
  constructor() {
    FakeContext.instances.push(this);
    this.destination = new FakeNode(this);
  }
  resume(): Promise<void> {
    this.resumeCalls++;
    if (FakeContext.resumable) this.state = 'running';
    return Promise.resolve();
  }
  getOutputTimestamp(): { contextTime: number; performanceTime: number } {
    return { contextTime: this.currentTime, performanceTime: 5000 + this.currentTime * 1000 };
  }
  createGain(): FakeGain {
    return new FakeGain(this);
  }
  createBiquadFilter(): FakeFilter {
    return new FakeFilter(this);
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor(this);
  }
  createOscillator(): FakeOsc {
    return new FakeOsc(this);
  }
  createBufferSource(): FakeBufferSource {
    return new FakeBufferSource(this);
  }
  createConvolver(): FakeConvolver {
    return new FakeConvolver(this);
  }
  periodicWaves: FakePeriodicWave[] = [];
  createPeriodicWave(real: Float32Array, imag: Float32Array, options?: { disableNormalization?: boolean }): FakePeriodicWave {
    const w = new FakePeriodicWave(real, imag, options);
    this.periodicWaves.push(w);
    return w;
  }
  createBuffer(_ch: number, len: number, _sr: number): { getChannelData(i: number): Float32Array } {
    const data = new Float32Array(len);
    return { getChannelData: () => data };
  }
  sources(): FakeSource[] {
    return this.nodes.filter((n): n is FakeSource => n instanceof FakeSource);
  }
}

describe('AudioEngine with a (fake) AudioContext', () => {
  beforeEach(() => {
    FakeContext.instances = [];
    FakeContext.initialState = 'suspended';
    FakeContext.resumable = true;
    vi.stubGlobal('AudioContext', FakeContext);
    vi.useFakeTimers({ toFake: [...FAKE_TIMERS.toFake] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const ctxOf = (): FakeContext => FakeContext.instances[0];

  it('creates the context lazily and resumes it', async () => {
    const e = new AudioEngine();
    expect(e.isAvailable()).toBe(true);
    expect(FakeContext.instances).toHaveLength(0);
    await e.resume();
    expect(FakeContext.instances).toHaveLength(1);
    expect(ctxOf().state).toBe('running');
    await e.resume();
    expect(FakeContext.instances).toHaveLength(1);
  });

  it('plays every instrument and drum without errors (each becomes a voice)', () => {
    const e = new AudioEngine();
    e.playNote(60, 100, 1);
    e.playNote(36, 100, 1, { instrument: 'bass' });
    e.playNote(48, 80, 2, { instrument: 'pad', when: 0.5 });
    expect(e.activeVoices()).toBe(3);
    for (const k of ['kick', 'snare', 'hat', 'rim', 'click', 'clickAccent'] as DrumKind[]) e.playDrum(k, 0.1, 100);
    expect(e.activeVoices()).toBe(9);
    const srcs = ctxOf().sources();
    expect(srcs.every((s) => s.startedAt !== null && s.stoppedAt !== null && s.stoppedAt > s.startedAt)).toBe(true);
    // Velocity 0 / non-finite notes are ignored.
    e.playNote(60, 0, 1);
    e.playNote(Number.NaN, 100, 1);
    expect(e.activeVoices()).toBe(9);
  });

  it("'voice' (singing lead) is one voice: triangle + sine an octave up + a 5 Hz vibrato LFO on their detune", () => {
    const e = new AudioEngine();
    e.playNote(69, 90, 2, { instrument: 'voice', when: 0.5 });
    expect(e.activeVoices()).toBe(1);
    const oscs = ctxOf().sources().filter((s): s is FakeOsc => s instanceof FakeOsc);
    expect(oscs.map((o) => [o.type, Math.round(o.frequency.value)])).toEqual([['triangle', 440], ['sine', 880], ['sine', 5]]);
    // Sustains for the note (2 s), then a short smooth release; all sources share the voice's span.
    expect(oscs.every((o) => o.startedAt === 0.5 && o.stoppedAt! > 2.5 && o.stoppedAt! < 3.5)).toBe(true);
    // The LFO drives a depth gain wired into both pitched oscillators' detune; depth fades in from 0.
    const lfo = oscs[2];
    const depth = lfo.connections[0] as FakeGain;
    expect(depth.connections).toEqual([oscs[0].detune, oscs[1].detune]);
    expect(depth.gain.value).toBe(0);
    expect(depth.gain.events).toEqual(['set', 'set', 'lin']);
    // Its attack peak sits well under the piano's at the same velocity (it must not cover the learner).
    const peakOf = (ctx: FakeContext): number => {
      const lp = ctx.nodes.find((n): n is FakeFilter => n instanceof FakeFilter && n.type === 'lowpass')!;
      return Math.max(...(lp.connections[0] as FakeGain).gain.ramps);
    };
    const voicePeak = peakOf(ctxOf());
    const piano = new AudioEngine();
    piano.playNote(69, 90, 2);
    const pianoPeak = peakOf(FakeContext.instances[1]);
    expect(voicePeak).toBeGreaterThan(0);
    expect(voicePeak).toBeLessThan(pianoPeak * 0.6);
    // Ends and is removed like any other voice.
    oscs[0].end();
    expect(e.activeVoices()).toBe(0);
  });

  it('piano voice: one cached PeriodicWave oscillator + a quiet twin + a hammer burst, ≤ 10 nodes', () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    e.playNote(60, 100, 1, { when: 0.1 });
    const c = ctxOf();
    const before = c.nodes.length;
    e.playNote(61, 30, 1, { when: 0.2 }); // same pitch bucket, another velocity: still the same wave
    const nodes = c.nodes.slice(before);
    expect(nodes.length).toBeLessThanOrEqual(10);
    expect(c.periodicWaves).toHaveLength(1);
    expect(c.periodicWaves[0].options?.disableNormalization).toBe(true);
    const [main, twin, hammer] = nodes.filter((n): n is FakeSource => n instanceof FakeSource);
    expect(main).toBeInstanceOf(FakeOsc);
    expect(twin).toBeInstanceOf(FakeOsc);
    expect(hammer).toBeInstanceOf(FakeBufferSource);
    const [mo, to] = [main as FakeOsc, twin as FakeOsc];
    expect(mo.type).toBe('custom');
    expect(mo.wave).toBe(c.periodicWaves[0]);
    expect(to.wave).toBe(mo.wave);
    expect(Math.round(mo.frequency.value * 100) / 100).toBe(277.18);
    expect(mo.detune.value).toBe(0);
    // The twin is a quiet second string, a fraction of a cent sharp: never two equal detuned partials.
    expect(to.detune.value).toBeGreaterThan(0);
    expect(to.detune.value).toBeLessThan(4);
    expect((to.connections[0] as FakeGain).gain.value).toBeLessThan(0.2);
    // Both go through a fixed highpass (thin bass fundamental), then one non-resonant lowpass (Q in dB,
    // under Butterworth's -3 dB) that carries the velocity's tone and darkens as the note rings.
    const hp = mo.connections[0] as FakeFilter;
    expect(hp.type).toBe('highpass');
    expect((to.connections[0] as FakeGain).connections[0]).toBe(hp);
    const lp = hp.connections[0] as FakeFilter;
    expect(lp.type).toBe('lowpass');
    expect(lp.Q.value).toBeLessThan(-3);
    expect(hp.Q.value).toBeLessThan(-3);
    expect(lp.frequency.events).toEqual(['set', 'target', 'target']);
    const out = lp.connections[0] as FakeGain;
    expect(out.gain.events).toEqual(['set', 'lin', 'target', 'target', 'target']); // attack, prompt drop, aftersound, release
    // The hammer: band-passed noise with its own few-ms envelope into the same output; stops early.
    const bp = hammer.connections[0] as FakeFilter;
    expect(bp.type).toBe('bandpass');
    expect(bp.connections[0].connections[0]).toBe(out);
    expect(hammer.stoppedAt! - hammer.startedAt!).toBeLessThanOrEqual(0.08 + 1e-9);
    // durSec 1 → release at 1.2, then a short damper tail.
    expect(mo.startedAt).toBe(0.2);
    expect(mo.stoppedAt!).toBeGreaterThan(1.2);
    expect(mo.stoppedAt!).toBeLessThan(1.2 + 1);
    // Another pitch bucket gets its own wave; repeats reuse the cache.
    e.playNote(40, 20, 1);
    e.playNote(41, 90, 1);
    expect(c.periodicWaves).toHaveLength(2);
    // A softer note peaks lower.
    const peaks = c.nodes
      .filter((n): n is FakeFilter => n instanceof FakeFilter && n.type === 'lowpass')
      .map((f) => Math.max(...(f.connections[0] as FakeGain).gain.ramps));
    expect(peaks[1]).toBeLessThan(peaks[0] * 0.5);
    // stopAll kills every source (oscillators and hammer) within a few ms.
    c.currentTime = 0.15;
    e.stopAll();
    expect(c.sources().every((s) => s.stoppedAt! <= Math.max(0.15 + 0.03, s.startedAt!) + 1e-9)).toBe(true);
  });

  it('piano: a release or kill never pushes the hammer noise past its own early stop', () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    e.noteOn(60, 90); // starts at currentTime 0
    const c = ctxOf();
    const hammer = c.sources().find((s) => s instanceof FakeBufferSource)!;
    expect(hammer.stoppedAt).toBeCloseTo(0.08, 9);
    c.currentTime = 0.02; // a staccato noteOff while the hammer still sounds
    e.noteOff(60);
    expect(hammer.stoppedAt).toBeCloseTo(0.08, 9);
    const [main] = c.sources();
    expect(main.stoppedAt!).toBeGreaterThan(0.08); // the string itself damps over its release
    // A scheduled voice that is killed before it starts stops everything at its start, hammer included.
    e.playNote(64, 90, 1, { when: 0.5 });
    const later = c.sources().slice(-3);
    e.stopAll();
    expect(later.every((s) => s.stoppedAt === 0.5)).toBe(true);
  });

  it('piano: a held (noteOn) high note dies away much sooner than a low one; noteOff damps both', () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    e.noteOn(36, 90);
    e.noteOn(96, 90);
    const c = ctxOf();
    const [low, , , high] = c.sources();
    expect(low.stoppedAt!).toBeGreaterThan(15);
    expect(high.stoppedAt!).toBeLessThan(2);
    c.currentTime = 0.5;
    e.noteOff(36);
    e.noteOff(96);
    expect(low.stoppedAt!).toBeLessThan(0.5 + 6 * 0.25 + 1e-9);
    expect(high.stoppedAt!).toBeLessThan(0.5 + 6 * 0.05 + 1e-9);
  });

  it("startBacking sounds imported tracks: the singer on 'voice', a band track on its own instrument", () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    const h = e.startBacking(
      backingOpts({
        parts: { drums: false, bass: false, accompaniment: false, guide: false, click: false },
        countIn: false,
        tracks: [
          { part: 'singer', sound: 'voice', gain: 1, notes: [{ midi: 69, startBeat: 0, beats: 1, hand: 'R', velocity: 90 }] },
          { part: 'band', sound: 'bass', gain: 1, notes: [{ midi: 33, startBeat: 0, beats: 1, hand: 'L', velocity: 90 }] },
          { part: 'band', sound: 'pad', gain: 0, notes: [{ midi: 48, startBeat: 0, beats: 1, hand: 'L', velocity: 90 }] },
        ],
      }),
    );
    // Beat 0 is 0.1 s ahead, inside the first lookahead window.
    expect(e.activeVoices()).toBe(2);
    const oscs = ctxOf().sources().filter((s): s is FakeOsc => s instanceof FakeOsc);
    expect(oscs.some((o) => o.frequency.value === 5)).toBe(true); // the singer's vibrato
    expect(oscs.some((o) => Math.round(o.frequency.value) === 55)).toBe(true); // A1 bass
    expect(oscs.some((o) => Math.round(o.frequency.value) === 131)).toBe(false); // muted pad never built
    h.stop();
  });

  it("the polyphony cap spares the learner's held (noteOn) notes while anything else can go", () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    e.noteOn(60, 100); // the learner holds middle C (oldest voice)
    const c = ctxOf();
    const held = c.sources()[0];
    const naturalStop = held.stoppedAt!;
    c.currentTime = 0.01;
    for (let i = 0; i < MAX_VOICES; i++) e.playNote(40 + (i % 40), 90, 3, { when: 0.01, instrument: 'pad' });
    expect(e.activeVoices()).toBe(MAX_VOICES);
    expect(held.stoppedAt).toBe(naturalStop); // not stolen
    // It still releases normally on noteOff (it is still tracked as live).
    c.currentTime = 0.5;
    e.noteOff(60);
    expect(held.stoppedAt!).toBeLessThan(naturalStop);
  });

  it('when only held notes are left, the oldest held note is stolen (cap still holds)', () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    for (let i = 0; i <= MAX_VOICES; i++) e.noteOn(30 + i, 100);
    expect(e.activeVoices()).toBe(MAX_VOICES);
    expect(ctxOf().sources()[0].stoppedAt!).toBeLessThan(0.1);
    expect(() => e.noteOff(30)).not.toThrow(); // its live entry was dropped with the steal
  });

  it('releasePad fades the held chord quickly so it does not clash with the next one', () => {
    const e = new AudioEngine();
    e.playPad([0, 4, 7], 3); // C major pad, would ring for 3 s + release tail
    const before = ctxOf().sources().map((s) => s.stoppedAt ?? Infinity);
    expect(Math.min(...before)).toBeGreaterThan(3);
    e.releasePad(); // learner moved on to G
    const after = ctxOf().sources().map((s) => s.stoppedAt ?? Infinity);
    expect(Math.max(...after)).toBeLessThanOrEqual(0.3);
    // A pad struck after the release is not affected by the earlier release.
    e.playPad([7, 11, 2], 3);
    const g = ctxOf().sources().slice(before.length).map((s) => s.stoppedAt ?? Infinity);
    expect(Math.min(...g)).toBeGreaterThan(3);
    expect(() => e.releasePad()).not.toThrow();
  });

  it('kick sweeps 120 → 45 Hz', () => {
    const e = new AudioEngine();
    e.playDrum('kick', 0);
    const osc = ctxOf().sources().find((s): s is FakeOsc => s instanceof FakeOsc)!;
    expect(osc.frequency.events).toEqual(['set', 'exp']);
  });

  it('caps polyphony at MAX_VOICES by stealing the oldest', () => {
    const e = new AudioEngine();
    for (let i = 0; i < MAX_VOICES + 10; i++) e.playNote(40 + (i % 40), 90, 3, { when: i * 0.001 });
    expect(e.activeVoices()).toBe(MAX_VOICES);
    // The first voices were killed: their sources stop almost immediately.
    const first = ctxOf().sources()[0];
    expect(first.stoppedAt).toBeLessThan(0.1);
  });

  it('ended voices are removed', () => {
    const e = new AudioEngine();
    e.playNote(60, 100, 0.2);
    expect(e.activeVoices()).toBe(1);
    ctxOf().sources()[0].end();
    expect(e.activeVoices()).toBe(0);
  });

  it('noteOn holds until noteOff, which starts the release', () => {
    const e = new AudioEngine();
    e.noteOn(60, 100);
    const ctx = ctxOf();
    const srcs = ctx.sources();
    const naturalStop = srcs[0].stoppedAt!;
    expect(naturalStop).toBeGreaterThan(2);
    ctx.currentTime = 0.5;
    e.noteOff(60);
    expect(srcs[0].stoppedAt!).toBeLessThan(naturalStop);
    expect(srcs[0].stoppedAt!).toBeGreaterThan(0.5);
    // Re-triggering the same key releases the old voice.
    e.noteOn(62, 100);
    e.noteOn(62, 100);
    expect(e.activeVoices()).toBe(3);
  });

  it('master volume is applied to the master gain', () => {
    const e = new AudioEngine();
    e.setMasterVolume(0.3);
    e.playNote(60, 100, 1);
    const ctx = ctxOf();
    const master = ctx.nodes.find((n): n is FakeGain => n instanceof FakeGain && n.connections.includes(ctx.destination))!;
    expect(master.gain.value).toBeCloseTo(0.3);
    e.setMasterVolume(2);
    expect(master.gain.events).toContain('target');
  });

  it('startBacking schedules sounds ahead on the audio clock and stop() silences them', () => {
    const e = new AudioEngine();
    const h = e.startBacking(backingOpts());
    const ctx = ctxOf();
    expect(ctx.state).toBe('running');
    const scheduled = ctx.sources().length;
    expect(scheduled).toBeGreaterThan(0); // count-in click at 0.1 s
    // Advance the audio clock with the timers.
    for (let i = 0; i < 40; i++) {
      ctx.currentTime += 0.025;
      vi.advanceTimersByTime(25);
    }
    expect(ctx.sources().length).toBeGreaterThan(scheduled);
    expect(h.currentBeat()).toBeCloseTo(-4 + (1 - 0.1) * 2, 6);
    // getOutputTimestamp mapping: perf = 5000 + t·1000.
    expect(h.beatToPerfMs(0)).toBeCloseTo(5000 + (0.1 + 2) * 1000, 3);
    h.stop();
    // Sounding voices fade within ~30 ms; future ones are stopped at their start (never sound).
    const live = ctx.sources().filter((s) => (s.stoppedAt ?? 0) > Math.max(ctx.currentTime + 0.05, s.startedAt ?? 0));
    expect(live).toHaveLength(0);
  });

  it('playStepAccompaniment plays the other hand plus a groove hit', () => {
    const e = new AudioEngine();
    const lh = step.notes.filter((n) => n.hand === 'L').length;
    e.playStepAccompaniment(step, 'right', 90, 'pulse');
    expect(e.activeVoices()).toBe(lh + 1);
    e.stopAll();
    expect(e.activeVoices()).toBe(0);
  });

  it('celebrate and playNotes/playRecording create voices; stopAll clears them', async () => {
    const e = new AudioEngine();
    e.celebrate();
    expect(e.activeVoices()).toBeGreaterThan(5);
    const p = e.playNotes(phrase, 120, { instrument: 'pad' });
    const r = e.playRecording(recording);
    e.stopAll();
    await expect(p).resolves.toBeUndefined();
    await expect(r).resolves.toBeUndefined();
    expect(e.activeVoices()).toBe(0);
  });

  it('stopPhrases silences playNotes/playRecording only, keeping live notes', async () => {
    const e = new AudioEngine();
    e.noteOn(60, 90);
    const live = e.activeVoices();
    const p = e.playNotes(phrase, 120);
    const r = e.playRecording(recording);
    // Phrases are scheduled with a short lookahead: run the clock until every note is a voice.
    const ctx = ctxOf();
    for (let i = 0; i < 40; i++) {
      ctx.currentTime += 0.025;
      vi.advanceTimersByTime(25);
    }
    const before = e.activeVoices();
    expect(before).toBe(live + phrase.length + recording.notes.length);
    e.stopPhrases();
    await expect(p).resolves.toBeUndefined();
    await expect(r).resolves.toBeUndefined();
    expect(e.activeVoices()).toBe(live);
    expect(live).toBeGreaterThan(0);
    e.stopAll();
    expect(e.activeVoices()).toBe(0);
  });

  it('playPad voices pitch classes in C3–B3 with the root doubled below, on the pad', () => {
    const e = new AudioEngine();
    e.playPad([9, 0, 4, 16], 2); // Am (16 ≡ 4 is deduplicated)
    expect(e.activeVoices()).toBe(4); // A2 + A3 C3 E3
    const freqs = ctxOf()
      .sources()
      .filter((s): s is FakeOsc => s instanceof FakeOsc && s.type === 'triangle')
      .map((o) => Math.round(o.frequency.value * 2 * 100) / 100); // pad's triangle is an octave down
    expect(freqs).toEqual([110, 220, 130.81, 164.81]);
  });

  /** Advance the fake audio clock and the timers together, in 25 ms steps. */
  async function runClock(ctx: FakeContext, seconds: number): Promise<void> {
    for (let t = 0; t < seconds; t += 0.025) {
      ctx.currentTime += 0.025;
      await vi.advanceTimersByTimeAsync(25);
    }
  }

  /** Piano voices = 3 sources each (the wave oscillator, its quiet detuned twin, the hammer noise); group the sources by voice. */
  const pianoVoiceSources = (ctx: FakeContext): FakeSource[][] => {
    const srcs = ctx.sources();
    const out: FakeSource[][] = [];
    for (let i = 0; i < srcs.length; i += 3) out.push(srcs.slice(i, i + 3));
    return out;
  };

  it('a long recording plays every note: the polyphony cap never silences notes before they start', async () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    // 200 overlapping notes (3 s each, every 50 ms): far more than MAX_VOICES at once.
    const long: Recording = {
      ...recording,
      notes: Array.from({ length: 200 }, (_, i) => ({ midi: 48 + (i % 24), velocity: 70, startMs: 10_000 + i * 50, durMs: 3000 })),
    };
    let done = false;
    const p = e.playRecording(long).then(() => {
      done = true;
    });
    const ctx = ctxOf();
    // Only the notes near "now" are turned into voices up front (no burst of thousands of nodes).
    expect(e.activeVoices()).toBeLessThan(10);
    await runClock(ctx, 10.5);
    const voices = pianoVoiceSources(ctx);
    expect(voices).toHaveLength(200);
    // Every note starts at its own time and sounds (is not stopped at/before its start).
    const starts = voices.map((v) => v[0].startedAt!);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeCloseTo(0.05, 6);
    expect(voices.every((v) => v.every((s) => s.stoppedAt! > s.startedAt!))).toBe(true);
    expect(e.activeVoices()).toBeLessThanOrEqual(MAX_VOICES);
    await vi.advanceTimersByTimeAsync(3000);
    expect(done).toBe(true);
    await p;
  });

  it("playNotes: a loop denser than the cap (e.g. 'Listen' on a 4-bar loop) keeps its first chord", async () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    // 16 beats × 4-note chords = 64 notes, each ringing a whole bar.
    const loop: NoteEvent[] = [];
    for (let b = 0; b < 16; b++) for (const m of [48, 60, 64, 67]) loop.push({ midi: m, startBeat: b, beats: 4, hand: 'R', velocity: 80 });
    const p = e.playNotes(loop, 120);
    const ctx = ctxOf();
    await runClock(ctx, 8.2);
    const voices = pianoVoiceSources(ctx);
    expect(voices).toHaveLength(64);
    const first = voices.slice(0, 4);
    expect(first.every((v) => v[0].startedAt! < 0.1 && v[0].stoppedAt! > 1.5)).toBe(true);
    expect(voices.every((v) => v[0].stoppedAt! > v[0].startedAt!)).toBe(true);
    e.stopAll();
    await p;
  });

  it('the cap steals a started voice first, and never the next scheduled note', () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    // Every voice is in the future: the one starting LAST is stolen, not the one due next.
    for (let i = 1; i <= MAX_VOICES + 1; i++) e.playNote(60, 90, 0.5, { when: i });
    const c = ctxOf();
    const byVoice = pianoVoiceSources(c);
    expect(byVoice[0][0].stoppedAt!).toBeGreaterThan(byVoice[0][0].startedAt!);
    expect(byVoice[MAX_VOICES - 1][0].stoppedAt!).toBe(byVoice[MAX_VOICES - 1][0].startedAt!); // the latest (when = MAX_VOICES s) was stolen
    expect(e.activeVoices()).toBe(MAX_VOICES);
    // Once voices have started, a started one is stolen instead of a future one.
    c.currentTime = 1.2; // only the first voice (when = 1) has started
    e.playNote(62, 90, 0.5, { when: 60 });
    expect(byVoice[0][0].stoppedAt!).toBeLessThan(1.3);
    expect(byVoice[1][0].stoppedAt!).toBeGreaterThan(byVoice[1][0].startedAt!);
  });

  it('the cap takes fading release tails before a long held note (the singer holding a note)', () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    e.playNote(67, 90, 6, { when: 0, instrument: 'voice' }); // the singer holds a 6 s note (oldest voice)
    const c = ctxOf();
    const singer = c.sources()[0];
    const naturalStop = singer.stoppedAt!;
    c.currentTime = 0.05;
    // A dense band: short pad notes whose 2 s tails keep their voices after the notes are over.
    for (let i = 0; i < MAX_VOICES - 1; i++) e.playNote(48 + (i % 24), 80, 0.2, { when: 0.05 + i * 0.001, instrument: 'pad' });
    expect(e.activeVoices()).toBe(MAX_VOICES);
    const firstPad = c.sources()[3];
    c.currentTime = 1; // every pad note is over (only its tail is left); the singer is mid-note
    e.playNote(60, 90, 0.5, { when: 1 });
    expect(e.activeVoices()).toBe(MAX_VOICES);
    expect(singer.stoppedAt).toBe(naturalStop); // the held note keeps sounding
    expect(firstPad.stoppedAt!).toBeLessThan(1.1); // the tail released longest ago went instead
  });

  it('stopPhrases stops the phrase scheduler: no more notes are scheduled', async () => {
    FakeContext.initialState = 'running';
    const e = new AudioEngine();
    const long: Recording = {
      ...recording,
      notes: Array.from({ length: 100 }, (_, i) => ({ midi: 60, velocity: 70, startMs: i * 100, durMs: 80 })),
    };
    const p = e.playRecording(long);
    const ctx = ctxOf();
    await runClock(ctx, 1);
    e.stopPhrases();
    await p;
    const n = ctx.sources().length;
    await runClock(ctx, 2);
    expect(ctx.sources().length).toBe(n);
    expect(n).toBeLessThan(100 * 3);
  });

  describe('suspended context (created without a user gesture, e.g. by a MIDI note)', () => {
    let activation: { isActive: boolean };
    let listeners: Map<string, () => void>;
    beforeEach(() => {
      FakeContext.resumable = false;
      activation = { isActive: false };
      listeners = new Map();
      vi.stubGlobal('navigator', { userActivation: activation });
      vi.stubGlobal('addEventListener', (type: string, fn: () => void) => listeners.set(type, fn));
      vi.stubGlobal('removeEventListener', (type: string) => listeners.delete(type));
    });

    it('drops one-shot sounds instead of queueing them for a burst on resume', async () => {
      const e = new AudioEngine();
      for (let m = 60; m < 72; m++) e.noteOn(m, 90);
      e.playNote(60, 90, 1);
      e.playDrum('kick');
      e.playPad([0, 4, 7], 1);
      e.celebrate();
      e.playStepAccompaniment(step, 'right', 90, 'pulse');
      const p = e.playNotes(phrase, 120);
      expect(e.activeVoices()).toBe(0);
      expect(ctxOf().sources()).toHaveLength(0);
      // The phrase still resolves on time (screens keep their timing).
      await vi.advanceTimersByTimeAsync(2100);
      await expect(p).resolves.toBeUndefined();
      // noteOff of a dropped note is harmless.
      expect(() => e.noteOff(60)).not.toThrow();
    });

    it('plays (and resumes) when a user gesture is active', () => {
      const e = new AudioEngine();
      e.noteOn(60, 90);
      expect(e.activeVoices()).toBe(0);
      activation.isActive = true;
      FakeContext.resumable = true;
      e.noteOn(62, 90);
      expect(e.activeVoices()).toBe(1);
      expect(ctxOf().state).toBe('running');
    });

    it('the first pointer/key gesture anywhere resumes the context, then stops listening', async () => {
      const e = new AudioEngine();
      e.noteOn(60, 90); // creates the context, suspended
      expect([...listeners.keys()].sort()).toEqual(['keydown', 'pointerdown', 'touchend']);
      FakeContext.resumable = true;
      listeners.get('pointerdown')!();
      await vi.advanceTimersByTimeAsync(0);
      expect(ctxOf().state).toBe('running');
      expect(listeners.size).toBe(0);
      e.noteOn(64, 90);
      expect(e.activeVoices()).toBe(1);
    });

    it('a context that starts running does not listen for gestures', () => {
      FakeContext.initialState = 'running';
      const e = new AudioEngine();
      e.noteOn(60, 90);
      expect(e.activeVoices()).toBe(1);
      expect(listeners.size).toBe(0);
    });
  });

  it("playStepAccompaniment: the groove hit follows the chart's bar length when given", () => {
    FakeContext.initialState = 'running';
    const kicks = (bpb?: number): number => {
      FakeContext.instances = [];
      const e = new AudioEngine();
      // Bar 2's downbeat of a 3/4 piece (beat 3); 'reference' uses the 4/4 'pulse' drums.
      e.playStepAccompaniment({ ...step, startBeat: 3 }, 'both', 90, 'reference', bpb);
      return ctxOf()
        .sources()
        .filter((s): s is FakeOsc => s instanceof FakeOsc && s.type === 'sine').length;
    };
    expect(kicks(3)).toBe(1); // downbeat → kick
    expect(kicks()).toBe(0); // style default (4/4): beat 3 → snare
    expect(kicks(Number.NaN)).toBe(0); // invalid → style default
  });

  describe('wait mode: the notes a level leaves out (step.backing)', () => {
    const rh = (midi: number, startBeat: number): NoteEvent => ({ midi, startBeat, beats: 1, hand: 'R', velocity: 80 });
    const lh = (midi: number, startBeat: number, beats = 1): NoteEvent => ({ midi, startBeat, beats, hand: 'L', velocity: 80 });
    // The learner plays an RH chord on beat 4; the app's LH comes on 4, 5 and 6.5 (120 bpm → 0.5 s a beat).
    const imported: Step = {
      index: 0, startBeat: 4, notes: [rh(60, 4), rh(64, 4)], chordIndex: 0, isChordChange: true,
      backing: [lh(36, 4, 2), lh(43, 5), lh(48, 6.5)],
    };
    /** Start times of the piano voices (their PeriodicWave oscillators), sorted. */
    const pianoStarts = (ctx: FakeContext): number[] =>
      ctx.sources()
        .filter((x): x is FakeOsc => x instanceof FakeOsc && x.type === 'custom')
        .map((x) => x.startedAt!)
        .filter((t, i, a) => a.indexOf(t) === i)
        .sort((a, b) => a - b);
    const peaks = (ctx: FakeContext): number[] =>
      ctx.nodes
        .filter((n): n is FakeFilter => n instanceof FakeFilter && n.type === 'lowpass') // not the hammer's bandpass
        .map((lp) => Math.max(...(lp.connections[0] as FakeGain).gain.ramps));

    it('plays each backing note at its offset from the step, in rhythm at the current bpm', () => {
      FakeContext.initialState = 'running';
      const e = new AudioEngine();
      e.playStepAccompaniment(imported, 'both', 120, 'reference', 4);
      // hands = both: the learner plays every note of the step, so only the backing (+ a drum hit) sounds.
      const starts = pianoStarts(ctxOf());
      expect(starts.map((t) => +(t - 0.005).toFixed(6))).toEqual([0, 0.5, 1.25]);
      // A drum hit + three backing notes.
      expect(e.activeVoices()).toBe(4);
    });

    it('a left-hand intro before the learner comes in plays in rhythm after the last step, not as a cluster on step 0', () => {
      FakeContext.initialState = 'running';
      // LH intro on beats 0–3, the learner's RH on 4 and 8, an LH note with each; a 12-beat loop.
      const chart = chartFromSymbols(['C', 'C', 'C'], { key: 'C', beatsPerBar: 4, bpm: 120 });
      const song: Song = {
        id: 'intro', title: 'Intro', source: 'imported', chart, defaultStyleId: 'reference', tags: [],
        reference: [lh(36, 0), lh(38, 1), lh(40, 2), lh(41, 3), lh(43, 4), rh(60, 4), lh(43, 8), rh(64, 8)],
      };
      const arr = reduceReference(song, 1);
      expect(arr.steps.map((s) => s.startBeat)).toEqual([4, 8]);
      const e = new AudioEngine();
      e.playStepAccompaniment(arr.steps[0], 'right', 120, 'reference', 4);
      // Step 0: only its own LH note (beat 4) — the intro isn't stacked on it.
      expect(pianoStarts(ctxOf()).map((t) => +(t - 0.005).toFixed(6))).toEqual([0]);
      e.stopAll();
      const e2 = new AudioEngine();
      e2.playStepAccompaniment(arr.steps[1], 'right', 120, 'reference', 4);
      // Last step (beat 8): its LH note, then the intro of the next pass on beats 12, 13, 14, 15.
      const ctx2 = FakeContext.instances[FakeContext.instances.length - 1];
      expect(ctx2).not.toBe(ctxOf());
      const t0 = ctx2.currentTime + 0.005;
      expect(pianoStarts(ctx2).map((t) => +(t - t0).toFixed(6))).toEqual([0, 2, 2.5, 3, 3.5]);
    });

    it('backing notes sit below the learner: quieter than the hand the app plays for them', () => {
      FakeContext.initialState = 'running';
      const e = new AudioEngine();
      const withLh: Step = { ...imported, notes: [...imported.notes, lh(40, 4)], backing: [lh(40, 5)] };
      e.playStepAccompaniment(withLh, 'right', 120, 'reference', 4);
      // Two piano voices at the same velocity: the accompaniment (gain 1) and the backing note.
      const [acc, back] = peaks(ctxOf());
      expect(back).toBeGreaterThan(0);
      expect(back).toBeLessThan(acc);
    });

    it('rings are capped, and a note before the step (pickup into it) plays with the step, never early', () => {
      FakeContext.initialState = 'running';
      const e = new AudioEngine();
      e.playStepAccompaniment({ ...imported, backing: [lh(36, 3.98, 64)] }, 'both', 120, 'reference', 4);
      const oscs = ctxOf().sources().filter((x): x is FakeOsc => x instanceof FakeOsc && x.type === 'custom');
      expect(oscs.every((o) => o.startedAt! >= 0.005 - 1e-9)).toBe(true);
      expect(oscs.every((o) => o.stoppedAt! - o.startedAt! <= 4 + 1.5)).toBe(true); // 4 s + release tail
    });

    it('the next step drops backing notes still waiting to sound; releasePad fades the rest', () => {
      FakeContext.initialState = 'running';
      const e = new AudioEngine();
      const ctx = (): FakeContext => ctxOf();
      e.playStepAccompaniment(imported, 'both', 120, 'reference', 4);
      const first = ctx().sources().filter((x): x is FakeOsc => x instanceof FakeOsc && x.type === 'custom');
      // The learner plays the next step early, 0.3 s later: the notes due at 0.5 s and 1.25 s never sound.
      ctx().currentTime = 0.3;
      e.playStepAccompaniment({ ...imported, index: 1, startBeat: 8, backing: [] }, 'both', 120, 'reference', 4);
      const future = first.filter((o) => o.startedAt! > 0.3);
      expect(future.length).toBeGreaterThan(0);
      expect(future.every((o) => o.stoppedAt === o.startedAt)).toBe(true);
      // The note already sounding (beat 4, started at 0.005) is left ringing...
      const sounding = first.filter((o) => o.startedAt! < 0.3);
      expect(sounding.every((o) => o.stoppedAt! > 0.5)).toBe(true);
      // ...until the learner moves to a new chord.
      e.releasePad();
      expect(sounding.every((o) => o.stoppedAt! <= 0.3 + 0.25)).toBe(true); // ≈ 0.12 s fade + tail
    });

    it('playNotes plays backing softly on the same clock as the notes', () => {
      FakeContext.initialState = 'running';
      const e = new AudioEngine();
      // The backing starts a beat before the learner's note: the phrase clock starts at the earliest of both.
      void e.playNotes([rh(60, 1)], 120, { backing: [lh(60, 0), lh(48, 1)] });
      ctxOf().currentTime = 0.4; // beat 1 is due at 0.55 s: inside the lookahead, not late
      vi.advanceTimersByTime(100); // let the phrase scheduler reach beat 1
      const first = pianoStarts(ctxOf())[0];
      expect(pianoStarts(ctxOf()).map((t) => +(t - first).toFixed(6))).toEqual([0, 0.5]);
      // Voices in time order: backing C4 (beat 0), the learner's C4 and backing C3 (beat 1).
      const ps = peaks(ctxOf());
      expect(ps).toHaveLength(3);
      expect(ps[0]).toBeLessThan(ps[1]); // same key, same velocity: the backing one is softer
      e.stopAll();
    });

    it('releasePad also silences backing notes that have not started yet', () => {
      FakeContext.initialState = 'running';
      const e = new AudioEngine();
      e.playStepAccompaniment(imported, 'both', 120, 'reference', 4);
      e.releasePad();
      const later = ctxOf().sources().filter((x): x is FakeOsc => x instanceof FakeOsc && x.startedAt! > 0.1);
      expect(later.length).toBeGreaterThan(0);
      expect(later.every((o) => o.stoppedAt! <= o.startedAt!)).toBe(true);
    });
  });

  describe('room (reverb send)', () => {
    it('a parallel send: notes + live at ROOM_SEND_PIANO_DB, backing at ROOM_SEND_BACKING_DB (drier), through one convolver into the mix; the dry path is untouched', () => {
      FakeContext.initialState = 'running';
      const e = new AudioEngine();
      e.playNote(60, 90, 1);
      const c = ctxOf();
      const convs = c.nodes.filter((n): n is FakeConvolver => n instanceof FakeConvolver);
      expect(convs).toHaveLength(1);
      const room = convs[0];
      expect(room.normalize).toBe(false);
      expect(room.buffer).not.toBeNull();
      const gains = c.nodes.filter((n): n is FakeGain => n instanceof FakeGain);
      const sends = gains.filter((g) => g.connections.includes(room));
      expect(sends.map((g) => Math.round(20 * Math.log10(g.gain.value))).sort()).toEqual([ROOM_SEND_PIANO_DB, ROOM_SEND_BACKING_DB].sort());
      const comp = c.nodes.find((n): n is FakeCompressor => n instanceof FakeCompressor)!;
      const mix = gains.find((g) => g.connections.includes(comp))!;
      expect(room.connections).toEqual([mix]);
      // Every bus feeds the mix directly (dry) and one send (wet).
      const buses = gains.filter((g) => g.connections.includes(mix) && g.connections.some((x) => sends.includes(x as FakeGain)));
      expect(buses).toHaveLength(3);
      const pianoSend = sends.find((g) => Math.round(20 * Math.log10(g.gain.value)) === ROOM_SEND_PIANO_DB)!;
      expect(buses.filter((b) => b.connections.includes(pianoSend))).toHaveLength(2);
    });

    it('without ConvolverNode the engine plays dry', () => {
      FakeContext.initialState = 'running';
      class NoConvolver extends FakeContext {
        createConvolver = undefined as unknown as () => FakeConvolver;
      }
      vi.stubGlobal('AudioContext', NoConvolver);
      const e = new AudioEngine();
      expect(() => e.playNote(60, 90, 1)).not.toThrow();
      expect(e.activeVoices()).toBe(1);
    });
  });

  describe('recorded piano (samples injected)', () => {
    /** A stereo decoded-buffer stand-in, `sec` long, its sound starting at `onsetSec`. */
    const fakeBuffer = (sec = 8, onsetSec = 0.04, sampleRate = 8000): AudioBuffer => {
      const len = Math.round(sec * sampleRate);
      const data = new Float32Array(len);
      for (let i = Math.round(onsetSec * sampleRate); i < len; i++) data[i] = 0.3 * Math.sin(i * 0.3);
      return { duration: len / sampleRate, length: len, sampleRate, numberOfChannels: 2, getChannelData: () => data } as unknown as AudioBuffer;
    };
    const bankWith = (...midis: number[]): { bank: PianoSampleBank; buffers: Map<number, AudioBuffer> } => {
      const bank = new PianoSampleBank({ fetch: () => Promise.reject(new Error('no network in tests')), warn: () => undefined });
      const buffers = new Map<number, AudioBuffer>();
      for (const m of midis) {
        const b = fakeBuffer();
        buffers.set(m, b);
        bank.set(m, b);
      }
      return { bank, buffers };
    };
    const bufferSources = (c: FakeContext): FakeBufferSource[] => c.nodes.filter((n): n is FakeBufferSource => n instanceof FakeBufferSource);
    /** src → lowpass → end fade → out. */
    const chain = (src: FakeBufferSource): { lp: FakeFilter; fade: FakeGain; out: FakeGain } => {
      const lp = src.connections[0] as FakeFilter;
      const fade = lp.connections[0] as FakeGain;
      return { lp, fade, out: fade.connections[0] as FakeGain };
    };

    it('a piano note plays its recording from the onset, at the right rate, through ≤ 4 nodes', () => {
      FakeContext.initialState = 'running';
      const { bank, buffers } = bankWith(60, 63);
      const e = new AudioEngine({ pianoSamples: bank });
      e.playNote(60, 127, 0.1, { when: 0.05 }); // builds the graph
      const c = ctxOf();
      const before = c.nodes.length;
      e.playNote(61, 127, 1, { when: 0.2 });
      const nodes = c.nodes.slice(before);
      expect(nodes.length).toBeLessThanOrEqual(4);
      expect(nodes.some((n) => n instanceof FakeOsc)).toBe(false); // no synth
      const [src] = nodes.filter((n): n is FakeBufferSource => n instanceof FakeBufferSource);
      expect(src.buffer).toBe(buffers.get(60));
      expect(src.playbackRate.value).toBeCloseTo(Math.pow(2, 1 / 12), 9);
      expect(src.startedAt).toBe(0.2); // sounds exactly when scheduled...
      expect(src.offset!).toBeCloseTo(0.04 - 0.0015, 3); // ...from the recording's onset, not its priming silence
      const { lp, fade, out } = chain(src);
      expect(lp.type).toBe('lowpass');
      expect(lp.Q.value).toBeLessThan(-3);
      expect(lp.frequency.value).toBe(4000); // v127: fully open (Nyquist of the 8 kHz fake)
      expect(out.gain.events).toEqual(['set', 'lin', 'target']); // attack ramp, then the damper at release
      expect(out.gain.ramps[0]).toBeCloseTo(pianoSampleGain(60), 9);
      // durSec 1 → release at 1.2, then 6 damper time constants.
      expect(src.stoppedAt!).toBeCloseTo(1.2 + 6 * pianoSampleReleaseTau(61), 9);
      expect(fade.gain.events).toEqual([]); // released long before the recording's end: no end fade needed
      // Key 62 plays D♯4 a semitone down.
      e.playNote(62, 127, 1, { when: 0.3 });
      const s62 = bufferSources(c).at(-1)!;
      expect(s62.buffer).toBe(buffers.get(63));
      expect(s62.playbackRate.value).toBeCloseTo(Math.pow(2, -1 / 12), 9);
    });

    it('a soft note is quieter and darker; the p.gain multiplier is honoured', () => {
      FakeContext.initialState = 'running';
      const { bank } = bankWith(60);
      const e = new AudioEngine({ pianoSamples: bank });
      e.playNote(60, 127, 1);
      e.playNote(60, 30, 1);
      const [loud, soft] = bufferSources(ctxOf()).map(chain);
      expect(soft.out.gain.ramps[0]).toBeLessThan(loud.out.gain.ramps[0] * 0.3);
      expect(soft.out.gain.ramps[0]).toBeGreaterThan(loud.out.gain.ramps[0] * 0.05);
      expect(soft.lp.frequency.value).toBeLessThan(loud.lp.frequency.value * 0.6);
      // Backing notes (gain < 1) sit under the learner's at the same key and velocity.
      void e.playNotes([{ midi: 60, startBeat: 1, beats: 1, hand: 'R', velocity: 80 }], 120, { backing: [{ midi: 60, startBeat: 0, beats: 1, hand: 'L', velocity: 80 }] });
      ctxOf().currentTime = 0.4;
      vi.advanceTimersByTime(100);
      const [back, mine] = bufferSources(ctxOf()).slice(2).map(chain);
      expect(back.out.gain.ramps[0]).toBeLessThan(mine.out.gain.ramps[0]);
      e.stopAll();
    });

    it('a live note rings until the recording ends (fading its last 0.4 s), noteOff damps it', () => {
      FakeContext.initialState = 'running';
      const { bank } = bankWith(60);
      const e = new AudioEngine({ pianoSamples: bank });
      e.noteOn(60, 90);
      const c = ctxOf();
      const [src] = bufferSources(c);
      const end = 8 - src.offset!; // rate 1
      expect(src.stoppedAt!).toBeCloseTo(end, 9);
      const { fade } = chain(src);
      expect(fade.gain.events).toEqual(['set', 'lin']);
      expect(fade.gain.ramps).toEqual([0]);
      c.currentTime = 0.5;
      e.noteOff(60);
      expect(src.stoppedAt!).toBeCloseTo(0.5 + 6 * pianoSampleReleaseTau(60), 9);
      // A pitched-up recording is shorter: it ends (and fades) sooner.
      e.noteOn(61, 90);
      const up = bufferSources(c).at(-1)!;
      expect(up.stoppedAt! - up.startedAt!).toBeCloseTo(end / Math.pow(2, 1 / 12), 6);
      expect(PIANO_SAMPLE_END_FADE_SEC).toBeGreaterThanOrEqual(0.3);
    });

    it('stopAll kills sounding notes within a few ms and future ones at their start', () => {
      FakeContext.initialState = 'running';
      const { bank } = bankWith(60);
      const e = new AudioEngine({ pianoSamples: bank });
      e.playNote(60, 90, 2, { when: 0 });
      e.playNote(60, 90, 2, { when: 1 });
      const c = ctxOf();
      c.currentTime = 0.5;
      e.stopAll();
      const [now, later] = bufferSources(c);
      expect(now.stoppedAt!).toBeLessThanOrEqual(0.5 + 0.03 + 1e-9);
      expect(later.stoppedAt).toBe(later.startedAt);
      expect(e.activeVoices()).toBe(0);
    });

    it("the synth plays keys whose recording is missing, keys out of range, and everything with 'synth' chosen", () => {
      FakeContext.initialState = 'running';
      const { bank, buffers } = bankWith(60);
      const e = new AudioEngine({ pianoSamples: bank });
      const synthNotes = (): number => ctxOf().sources().filter((x) => x instanceof FakeOsc && x.type === 'custom').length;
      e.playNote(72, 90, 1); // C5 not loaded (e.g. it failed): synth for that key
      expect(synthNotes()).toBe(2); // wave oscillator + twin
      expect(bufferSources(ctxOf()).some((b) => b.buffer === buffers.get(60))).toBe(false); // C4's recording is not pitched up to stand in
      e.playNote(5, 90, 1); // far below A0: synth
      expect(synthNotes()).toBe(4);
      e.setPianoSound('synth');
      expect(e.getPianoSound()).toBe('synth');
      const n = bufferSources(ctxOf()).length;
      e.playNote(60, 90, 1);
      expect(synthNotes()).toBe(6);
      expect(bufferSources(ctxOf()).length).toBe(n + 1); // only the synth's hammer noise
      e.setPianoSound('recorded');
      e.playNote(60, 90, 1);
      expect(synthNotes()).toBe(6);
      expect((bufferSources(ctxOf()).at(-1)!.buffer as AudioBuffer).duration).toBe(8);
    });
  });

  describe('recorded piano loading', () => {
    const decoded = { duration: 4, length: 32000, sampleRate: 8000, numberOfChannels: 1, getChannelData: () => new Float32Array(32000).fill(0.1) };
    class DecodingContext extends FakeContext {
      static fail = false;
      decodeAudioData(_data: ArrayBuffer): Promise<unknown> {
        return DecodingContext.fail ? Promise.reject(new Error('bad')) : Promise.resolve(decoded);
      }
    }

    it('loads every sample (same origin) when the graph is first built, then plays them; the status follows', async () => {
      FakeContext.initialState = 'running';
      DecodingContext.fail = false;
      vi.stubGlobal('AudioContext', DecodingContext);
      const urls: string[] = [];
      vi.stubGlobal('fetch', (url: string) => {
        urls.push(url);
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)) });
      });
      const e = new AudioEngine();
      const seen: string[] = [];
      e.onPianoSampleStatus((st) => seen.push(st));
      expect(e.pianoSampleStatus()).toBe('idle');
      expect(urls).toHaveLength(0); // nothing is fetched before the audio graph exists
      e.playNote(60, 90, 1); // first sound: the synth (nothing decoded yet)
      expect(e.pianoSampleStatus()).toBe('loading');
      expect(ctxOf().sources().some((x) => x instanceof FakeOsc)).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(e.pianoSampleStatus()).toBe('ready');
      expect(seen).toEqual(['loading', 'ready']);
      expect(urls).toHaveLength(30);
      expect(urls.every((u) => u.startsWith('/samples/piano/') && u.endsWith('.mp3'))).toBe(true);
      e.playNote(64, 90, 1);
      expect(ctxOf().sources().at(-1)).toBeInstanceOf(FakeBufferSource);
      expect((ctxOf().sources().at(-1) as FakeBufferSource).buffer).toBe(decoded);
    });

    it("with 'synth' chosen nothing is fetched until the recorded piano is chosen", async () => {
      FakeContext.initialState = 'running';
      vi.stubGlobal('AudioContext', DecodingContext);
      const fetchSpy = vi.fn(() => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)) }));
      vi.stubGlobal('fetch', fetchSpy);
      const e = new AudioEngine();
      e.setPianoSound('synth');
      e.playNote(60, 90, 1);
      expect(fetchSpy).not.toHaveBeenCalled();
      e.setPianoSound('recorded');
      expect(fetchSpy).toHaveBeenCalledTimes(30);
    });

    it('failed samples (network or decode) never throw: the synth plays and one warning is logged', async () => {
      FakeContext.initialState = 'running';
      DecodingContext.fail = true;
      vi.stubGlobal('AudioContext', DecodingContext);
      vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)) }));
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const e = new AudioEngine();
      e.playNote(60, 90, 1);
      await vi.advanceTimersByTimeAsync(0);
      expect(e.pianoSampleStatus()).toBe('failed');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(() => e.playNote(62, 90, 1)).not.toThrow();
      expect(ctxOf().sources().filter((x) => x instanceof FakeOsc && x.type === 'custom')).toHaveLength(4);
      warn.mockRestore();
      DecodingContext.fail = false;
    });

    it('without decodeAudioData (the plain fake) loading is a no-op and the synth plays', () => {
      FakeContext.initialState = 'running';
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      const e = new AudioEngine();
      expect(() => e.playNote(60, 90, 1)).not.toThrow();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(e.pianoSampleStatus()).toBe('failed');
      expect(ctxOf().sources()[0]).toBeInstanceOf(FakeOsc);
    });
  });

  it('a throwing AudioContext constructor degrades to no-op', () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('blocked');
        }
      },
    );
    const e = new AudioEngine();
    expect(() => e.playNote(60, 100, 1)).not.toThrow();
    expect(e.isAvailable()).toBe(false);
    expect(e.now()).toBe(0);
  });
});

// ─── Transpose: the app's sound moves, the notes it is given do not ─────────

describe('AudioEngine transpose (fake AudioContext)', () => {
  beforeEach(() => {
    FakeContext.instances = [];
    FakeContext.initialState = 'running';
    FakeContext.resumable = true;
    vi.stubGlobal('AudioContext', FakeContext);
    vi.useFakeTimers({ toFake: [...FAKE_TIMERS.toFake] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  type Internals = { sound: (...a: unknown[]) => unknown; drum: (...a: unknown[]) => unknown };
  /** Every pitch the engine sounds (after transpose) and every drum it hits, in order. */
  function listen(e: AudioEngine): { midis: () => number[]; drums: () => string[] } {
    const sound = vi.spyOn(e as unknown as Internals, 'sound');
    const drum = vi.spyOn(e as unknown as Internals, 'drum');
    return {
      midis: () => sound.mock.calls.map((c) => (c[3] as { midi: number }).midi),
      drums: () => drum.mock.calls.map((c) => String(c[2])),
    };
  }
  /** Run the newest engine's fake audio clock and the timers together. */
  async function run(seconds: number): Promise<void> {
    const ctx = FakeContext.instances[FakeContext.instances.length - 1];
    for (let t = 0; t < seconds; t += 0.025) {
      ctx.currentTime += 0.025;
      await vi.advanceTimersByTimeAsync(25);
    }
  }

  it('startBacking: every pitched part (band and singer too) moves; drums and clicks do not', async () => {
    const tracks = [
      { part: 'singer' as const, sound: 'voice' as const, gain: 1, notes: [{ midi: 69, startBeat: -1, beats: 1, hand: 'R' as const, velocity: 90 }, ...phrase] },
      { part: 'band' as const, sound: 'bass' as const, gain: 1, notes: [{ midi: 33, startBeat: 0, beats: 2, hand: 'L' as const, velocity: 90 }] },
    ];
    const plain = new AudioEngine();
    const a = listen(plain);
    const h1 = plain.startBacking(backingOpts({ tracks, loop: false }));
    await run(3.5);
    h1.stop();
    const moved = new AudioEngine();
    const b = listen(moved);
    const h2 = moved.startBacking(backingOpts({ tracks, loop: false, transpose: 3 }));
    await run(3.5);
    h2.stop();
    expect(a.midis().length).toBeGreaterThan(5);
    expect(b.midis()).toEqual(a.midis().map((m) => m + 3));
    expect(b.drums()).toEqual(a.drums());
    expect(a.drums()).toContain('clickAccent'); // the count-in, untouched
  });

  it('playNotes and playRecording move every note; the notes given are not changed', async () => {
    const e = new AudioEngine();
    const l = listen(e);
    const backing = [{ midi: 48, startBeat: 0, beats: 2, hand: 'L' as const, velocity: 60 }];
    const p = e.playNotes(phrase, 120, { backing, transpose: -2 });
    await run(2.5);
    await p;
    expect(l.midis().sort((x, y) => x - y)).toEqual([46, 58, 62, 65]);
    expect(phrase.map((n) => n.midi)).toEqual([60, 64, 67]);
    const before = l.midis().length;
    const r = e.playRecording(recording, { transpose: 5 });
    await run(1.5);
    await r;
    expect(l.midis().slice(before)).toEqual([65, 69]);
    expect(recording.notes.map((n) => n.midi)).toEqual([60, 64]);
  });

  it('playStepAccompaniment moves the notes, not the groove hit; playPad moves the voicing whole', () => {
    const e = new AudioEngine();
    const l = listen(e);
    e.playStepAccompaniment(step, 'right', 90, 'pulse', 4);
    const plain = l.midis();
    const plainDrums = l.drums();
    e.playStepAccompaniment(step, 'right', 90, 'pulse', 4, { transpose: 4 });
    expect(l.midis().slice(plain.length)).toEqual(plain.map((m) => m + 4));
    expect(l.drums().slice(plainDrums.length)).toEqual(plainDrums);
    const n = l.midis().length;
    e.playPad([9, 0, 4], 2, { transpose: -3 }); // Am: A2 + A3 C3 E3, all down 3 (not re-voiced by pitch class)
    expect(l.midis().slice(n)).toEqual([45 - 3, 57 - 3, 48 - 3, 52 - 3]);
  });

  it('noteOn sounds the live transpose; noteOff of the key played still releases it, even after a change', () => {
    const e = new AudioEngine();
    const l = listen(e);
    expect(e.getLiveTranspose()).toBe(0);
    e.setLiveTranspose(2);
    e.noteOn(60, 90);
    expect(l.midis()).toEqual([62]);
    const ctx = FakeContext.instances[0];
    const srcs = ctx.sources();
    const natural = srcs[0].stoppedAt!;
    e.setLiveTranspose(-4); // changed while the key is held
    ctx.currentTime = 0.5;
    e.noteOff(60);
    expect(srcs[0].stoppedAt!).toBeLessThan(natural);
    expect(e.activeVoices()).toBe(1); // releasing, not stuck as a held key
    e.noteOn(60, 90);
    expect(l.midis()[1]).toBe(56);
    e.setLiveTranspose(0);
    e.noteOn(64, 90);
    expect(l.midis()[2]).toBe(64);
    // Only noteOn listens to the live transpose.
    e.setLiveTranspose(5);
    e.playNote(60, 90, 1);
    e.celebrate();
    expect(l.midis().slice(3, 4)).toEqual([60]);
    expect(l.midis().slice(4, 8)).toEqual([72, 76, 79, 84]);
  });

  it('setLiveTranspose takes whole semitones and ignores nonsense', () => {
    const e = new AudioEngine();
    e.setLiveTranspose(2.4);
    expect(e.getLiveTranspose()).toBe(2);
    e.setLiveTranspose(Number.NaN);
    expect(e.getLiveTranspose()).toBe(0);
  });
});
