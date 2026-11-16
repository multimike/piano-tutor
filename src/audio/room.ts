/**
 * Room sound: a small, synthesized stereo impulse response for the engine's ConvolverNode send
 * (audioEngine.ts). No file: the IR is generated deterministically, so every session sounds the same.
 *
 * Decorrelated L/R noise (two LCG streams) after a short pre-delay, an exponential decay with an RT60 of
 * ≈ 1.2 s (a living room / small studio, not a hall), and a tail that darkens as it decays (a one-pole
 * lowpass whose corner falls from ≈ 9 kHz to ≈ 1.2 kHz — walls and air soak up the highs first). Each
 * channel is normalised to unit energy (Σx² = 1), so the wet level equals the send gain for a broadband
 * signal: the send gain alone sets how much room there is.
 */

export interface RoomImpulseOptions {
  /** Silence before the first reflection (s). */
  preDelaySec?: number;
  /** Time for the tail to decay by 60 dB (s); the IR is this long after the pre-delay. */
  rt60Sec?: number;
  /** Lowpass corner of the tail at its start and its end (Hz). */
  brightHz?: number;
  darkHz?: number;
  seed?: number;
}

export const ROOM_PRE_DELAY_SEC = 0.01;
export const ROOM_RT60_SEC = 1.2;

/**
 * Send levels into the room: the piano (notes + live) at -21 dB, the backing a little drier at -25 dB
 * (so drums and bass don't wash over the learner's piano). Measured offline (the decoded C3–C6 recordings
 * convolved with this IR), a run of recorded-piano notes then has its wet energy ≈ 17 dB under the dry,
 * short or held (more than the send: the IR's bright start passes a piano's spectrum almost whole, and the
 * tail outlasts each note).
 */
export const ROOM_SEND_PIANO_DB = -21;
export const ROOM_SEND_BACKING_DB = -25;

/** The IR's two channels (L, R) at `sampleRate`. Pure and deterministic. */
export function roomImpulse(sampleRate: number, opts: RoomImpulseOptions = {}): [Float32Array, Float32Array] {
  const sr = sampleRate > 0 && Number.isFinite(sampleRate) ? sampleRate : 44100;
  const pre = Math.max(0, opts.preDelaySec ?? ROOM_PRE_DELAY_SEC);
  const rt60 = Math.max(0.05, opts.rt60Sec ?? ROOM_RT60_SEC);
  const top = 0.45 * sr;
  const bright = Math.min(top, opts.brightHz ?? 9000);
  const dark = Math.min(bright, opts.darkHz ?? 1200);
  const preN = Math.round(pre * sr);
  const tailN = Math.max(1, Math.round(rt60 * sr));
  const len = preN + tailN;
  const out: [Float32Array, Float32Array] = [new Float32Array(len), new Float32Array(len)];
  // -60 dB (×0.001) at rt60: amplitude e^(-ln(1000)·t/rt60).
  const k = Math.log(1000) / rt60;
  const fade = Math.max(1, Math.round(0.002 * sr)); // 2 ms fade-in: no click at the first reflection
  for (let c = 0; c < 2; c++) {
    const ch = out[c];
    let seed = (opts.seed ?? 7177) + c * 104729;
    let y = 0;
    for (let i = 0; i < tailN; i++) {
      // 32-bit integer multiply: in float64 the product passes 2^53, its low bits round away and the
      // generator collapses into a ~10k-value cycle (a periodic tail, R a time-shifted copy of L).
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      const noise = seed / 0x3fffffff - 1;
      const t = i / sr;
      const frac = i / tailN;
      // The corner falls on a log scale over the tail.
      const fc = bright * Math.pow(dark / bright, frac);
      const a = Math.exp((-2 * Math.PI * fc) / sr);
      y = (1 - a) * noise + a * y;
      const env = Math.exp(-k * t) * Math.min(1, (i + 1) / fade);
      ch[preN + i] = y * env;
    }
    let e = 0;
    for (let i = 0; i < len; i++) e += ch[i] * ch[i];
    const norm = e > 0 ? 1 / Math.sqrt(e) : 0;
    for (let i = 0; i < len; i++) ch[i] *= norm;
  }
  return out;
}

/** The room IR as an AudioBuffer of `ctx` (for ConvolverNode.buffer). */
export function makeRoomImpulseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const [l, r] = roomImpulse(ctx.sampleRate);
  const buf = ctx.createBuffer(2, l.length, ctx.sampleRate);
  buf.getChannelData(0).set(l);
  buf.getChannelData(1).set(r);
  return buf;
}

export const dbToGain = (db: number): number => Math.pow(10, db / 20);
