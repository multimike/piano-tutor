import { describe, it, expect } from 'vitest';
import {
  PIANO_AFTERSOUND,
  PIANO_HAMMER_SEC,
  PIANO_MAX_HARMONICS,
  PIANO_WAVE_SCALE,
  SUSTAIN_LEVEL,
  midiToFreq,
  pianoFilterGain,
  pianoHammerOffset,
  pianoPartials,
  pianoShape,
  pianoVelocityGain,
  pianoWaveBucket,
  pianoWaveCoefficients,
} from './voices';

const VELS = [15, 30, 50, 70, 90, 110, 127];
const dB = (x: number): number => 20 * Math.log10(x);

/** The harmonics a note's oscillator actually plays: its bucket's wave. */
function waveOf(midi: number, sampleRate = 44100): number[] {
  const b = pianoWaveBucket(midi);
  return pianoPartials(b.topMidi, sampleRate, b.topMidi);
}

/** A note's harmonic amplitudes at the blow (its wave through both filters at the velocity's tone). */
function toneOf(midi: number, velocity: number, cutoff?: number): number[] {
  const s = pianoShape(midi, velocity);
  const f = midiToFreq(midi);
  return waveOf(midi).map((a, i) => a * pianoFilterGain(f * (i + 1), cutoff ?? s.cutTone, s.hpFreq));
}

/** Energy of harmonics 2–10 over harmonics 1–10 (the brightness measure the voice was tuned with). */
function brightness(amps: readonly number[]): number {
  const a = amps.slice(0, 10);
  const all = a.reduce((s, x) => s + x * x, 0);
  return (all - a[0] * a[0]) / all;
}

/** RMS level (dB) of a note at the blow: its peak × its filtered wave. */
function levelOf(midi: number, velocity: number): number {
  const amps = toneOf(midi, velocity).map((a) => a * PIANO_WAVE_SCALE);
  return dB(pianoShape(midi, velocity).peak * Math.sqrt(amps.reduce((s, x) => s + (x * x) / 2, 0)));
}

describe('piano tone: pianoPartials (the cached wave)', () => {
  it('starts at the fundamental (= 1) and falls off, like a struck string', () => {
    for (let m = 21; m <= 108; m++) {
      const a = pianoPartials(m, 44100);
      expect(a[0]).toBe(1);
      expect(a.every((x) => Number.isFinite(x) && x > 0)).toBe(true);
      expect(Math.max(...a.slice(1))).toBeLessThan(1);
    }
  });

  it('keeps every partial below Nyquist (and 14 kHz) for the highest note of its bucket', () => {
    for (const sr of [22050, 44100, 48000, 96000]) {
      for (let m = 0; m <= 127; m++) {
        const b = pianoWaveBucket(m);
        expect(b.topMidi).toBeGreaterThanOrEqual(m);
        const a = pianoPartials(b.topMidi, sr, b.topMidi);
        expect(a.length).toBeLessThanOrEqual(PIANO_MAX_HARMONICS);
        if (a.length > 1) expect(a.length * midiToFreq(b.topMidi)).toBeLessThanOrEqual(Math.min(14000, 0.45 * sr));
      }
    }
    expect(waveOf(21).length).toBe(PIANO_MAX_HARMONICS);
    expect(waveOf(108).length).toBeLessThanOrEqual(3);
  });
});

describe('piano tone: pianoWaveBucket / pianoWaveCoefficients (cached waves)', () => {
  it('uses one wave per pitch bucket whatever the velocity, and few waves in all (≈ ½ MB each)', () => {
    expect(pianoWaveBucket(60).key).toBe(pianoWaveBucket(61).key);
    expect(pianoWaveBucket(55).key).not.toBe(pianoWaveBucket(56).key);
    const piano = new Set<number>();
    for (let m = 21; m <= 108; m++) piano.add(pianoWaveBucket(m).key);
    expect(piano.size).toBeLessThanOrEqual(16);
    const all = new Set<number>();
    for (let m = -5; m <= 200; m++) all.add(pianoWaveBucket(m).key);
    expect(all.size).toBeLessThanOrEqual(22);
  });

  it('gives every bucket the same partial levels (no level or tone step between buckets)', () => {
    let prev: Float32Array | null = null;
    for (let m = 21; m <= 108; m++) {
      const { real, imag, peak } = pianoWaveCoefficients(waveOf(m));
      expect(real[0]).toBe(0);
      expect(imag[0]).toBe(0);
      expect(peak).toBeGreaterThan(0);
      const mags = new Float32Array(real.length);
      for (let k = 1; k < real.length; k++) mags[k] = Math.hypot(real[k], imag[k]);
      expect(mags[1]).toBeCloseTo(PIANO_WAVE_SCALE, 6);
      if (prev) for (let k = 1; k < Math.min(prev.length, mags.length); k++) expect(mags[k]).toBeCloseTo(prev[k], 6);
      prev = mags;
    }
  });

  it('reports the waveform peak it has', () => {
    for (const m of [21, 60, 100]) {
      const { real, imag, peak } = pianoWaveCoefficients(waveOf(m));
      const N = 4096;
      let max = 0;
      for (let i = 0; i < N; i++) {
        const w = (2 * Math.PI * i) / N;
        let x = 0;
        for (let k = 1; k < real.length; k++) x += real[k] * Math.cos(k * w) + imag[k] * Math.sin(k * w);
        max = Math.max(max, Math.abs(x));
      }
      expect(max / peak).toBeGreaterThan(0.98);
      expect(max / peak).toBeLessThan(1.02);
    }
  });
});

describe('piano tone: velocity', () => {
  it('v110 is at least 2.5× as bright as v30 in the middle of the keyboard, monotonic', () => {
    for (const m of [48, 60, 72]) {
      const b = VELS.map((v) => brightness(toneOf(m, v)));
      for (let i = 1; i < b.length; i++) expect(b[i]).toBeGreaterThan(b[i - 1]);
      expect(brightness(toneOf(m, 110)) / brightness(toneOf(m, 30))).toBeGreaterThanOrEqual(2.5);
    }
  });

  it('changes tone smoothly: no velocity step brightens by more than 15 %, and a harder key is never quieter', () => {
    for (let m = 21; m <= 108; m += 3) {
      for (let v = 2; v <= 127; v++) {
        const b0 = brightness(toneOf(m, v - 1));
        const b1 = brightness(toneOf(m, v));
        expect(b1).toBeGreaterThanOrEqual(b0 - 1e-12);
        expect(b1 / b0).toBeLessThan(1.15);
        expect(levelOf(m, v)).toBeGreaterThan(levelOf(m, v - 1));
      }
    }
  });

  it('soft notes keep a piano tone, not a sine: h2/h3 within ≈ 12 / 21 dB in the middle and treble', () => {
    for (const m of [60, 72, 84]) {
      for (const v of [15, 20, 30]) {
        const a = toneOf(m, v);
        expect(dB(a[1] / a[0])).toBeGreaterThan(-12.5);
        expect(dB(a[2] / a[0])).toBeGreaterThan(-21.5);
      }
    }
  });

  it('bass notes: the fundamental is thinned, most of the sound sits in the upper partials', () => {
    for (const m of [21, 24, 28]) {
      for (const v of [30, 80]) {
        const a = toneOf(m, v);
        // The fundamental is ≥ 5 dB under the loudest partial…
        expect(Math.max(...a.slice(1, 8))).toBeGreaterThan(a[0] * 1.8);
        // …and ≥ 40 % of the energy is above 200 Hz (what laptop/phone speakers can play; was ≈ 1–7 %).
        const f = midiToFreq(m);
        const e = a.map((x) => x * x);
        const above = e.filter((_, i) => f * (i + 1) > 200).reduce((s, x) => s + x, 0);
        expect(above / e.reduce((s, x) => s + x, 0)).toBeGreaterThan(0.4);
      }
    }
  });

  it('level and tone move smoothly across the keyboard (no extra step at a wave-bucket edge)', () => {
    for (const v of [30, 80, 120]) {
      const bStep = (m: number): number => Math.log(brightness(toneOf(m, v)) / brightness(toneOf(m - 1, v)));
      const lStep = (m: number): number => levelOf(m, v) - levelOf(m - 1, v);
      for (let m = 22; m <= 108; m++) {
        // (In the top notes a last harmonic of ≈ 10–14 kHz drops out now and then.)
        expect(Math.abs(lStep(m))).toBeLessThan(m >= 100 ? 0.5 : 0.2);
        expect(Math.abs(bStep(m))).toBeLessThan(m >= 100 ? 0.4 : 0.2);
        if (m < 100 && pianoWaveBucket(m).key !== pianoWaveBucket(m - 1).key) {
          // Crossing into the next cached wave changes nothing the semitone before didn't.
          expect(Math.abs(bStep(m) - bStep(m - 1))).toBeLessThan(0.06);
          expect(Math.abs(lStep(m) - lStep(m - 1))).toBeLessThan(0.2); // was 0.5–0.8 dB
        }
      }
    }
  });
});

describe('piano envelope: pianoShape', () => {
  it('rings longer in the bass, shorter in the treble, very short in the undamped top octaves', () => {
    let prev = Infinity;
    for (let m = 21; m <= 108; m++) {
      const t = pianoShape(m, 80).decayTau;
      expect(t).toBeLessThanOrEqual(prev);
      prev = t;
    }
    expect(pianoShape(36, 80).decayTau).toBeGreaterThan(3);
    expect(pianoShape(60, 80).decayTau).toBeGreaterThan(1.5);
    expect(pianoShape(96, 80).decayTau).toBeLessThan(0.3);
  });

  it('is two-stage: a prompt drop much faster than the aftersound that follows', () => {
    for (let m = 21; m <= 88; m++) {
      const s = pianoShape(m, 80);
      expect(s.promptTau * 3).toBeLessThan(s.decayTau);
      expect(s.aftersoundAt).toBeGreaterThan(s.promptTau);
    }
    expect(dB(PIANO_AFTERSOUND)).toBeLessThan(-6);
    expect(pianoShape(60, 80).promptTau).toBeLessThan(0.2);
  });

  it('damps quickly on release, without a click', () => {
    for (let m = 21; m <= 108; m++) {
      const { relTau, attack } = pianoShape(m, 100);
      expect(relTau).toBeGreaterThanOrEqual(0.05);
      expect(relTau).toBeLessThanOrEqual(0.25);
      expect(attack).toBeGreaterThanOrEqual(0.0015);
    }
  });

  it('starts brighter the harder the blow, then darkens; never above Nyquist', () => {
    for (const sr of [22050, 44100]) {
      for (let m = 21; m <= 108; m += 3) {
        let prevTone = 0;
        for (const v of VELS) {
          const s = pianoShape(m, v, sr);
          expect(s.cutStart).toBeGreaterThanOrEqual(s.cutTone);
          expect(s.cutTone).toBeGreaterThanOrEqual(s.cutEnd);
          expect(s.cutStart).toBeLessThanOrEqual(0.45 * sr);
          expect(s.hammerFreq).toBeLessThanOrEqual(0.45 * sr);
          expect(s.cutTone).toBeGreaterThanOrEqual(prevTone);
          prevTone = s.cutTone;
        }
      }
    }
  });

  it('low and middle notes darken while they ring, not only the highs', () => {
    for (const m of [30, 36, 48, 60, 72]) {
      const s = pianoShape(m, 80);
      expect(s.cutTau).toBeLessThanOrEqual(0.5);
      // Overtone share (harmonics above the 6th) a second in: well under that at the blow.
      const share = (cut: number): number => {
        const e = toneOf(m, 80, cut).map((x) => x * x);
        return e.slice(6).reduce((a, x) => a + x, 0) / e.reduce((a, x) => a + x, 0);
      };
      const at1s = s.cutEnd + (s.cutTone - s.cutEnd) * Math.exp(-(1 - 0.06) / s.cutTau);
      expect(dB(Math.sqrt(share(at1s) / share(s.cutTone)))).toBeLessThan(-4);
    }
  });

  it('has a hammer that is louder (relatively) for harder blows and dies within a few ms', () => {
    const soft = pianoShape(60, 20);
    const hard = pianoShape(60, 120);
    expect(hard.hammerLevel).toBeGreaterThan(soft.hammerLevel * 4);
    expect(hard.hammerTau).toBeLessThan(0.01);
    expect(soft.hammerTau).toBeLessThan(0.012);
  });

  it('has no equal-amplitude detuned pair: the second string is quiet and only slightly sharp', () => {
    for (let m = 21; m <= 108; m++) {
      const { unisonGain, unisonCents } = pianoShape(m, 80);
      expect(dB((1 + unisonGain) / (1 - unisonGain))).toBeLessThan(2.5);
      expect(unisonCents).toBeGreaterThan(0);
      expect(unisonCents).toBeLessThanOrEqual(4);
      expect(midiToFreq(m) * (Math.pow(2, unisonCents / 1200) - 1)).toBeLessThanOrEqual(0.351);
    }
  });
});

describe('piano hammer noise: pianoHammerOffset', () => {
  it('reads a different, in-range part of the shared noise for each key, so a chord’s bursts differ', () => {
    const offsets = new Set<number>();
    for (let m = 21; m <= 108; m++) {
      const o = pianoHammerOffset(m, 1);
      expect(o).toBeGreaterThanOrEqual(0);
      expect(o + PIANO_HAMMER_SEC).toBeLessThanOrEqual(1);
      offsets.add(Math.round(o * 1000));
    }
    expect(offsets.size).toBeGreaterThan(80);
    // Neighbouring keys are far apart in the buffer (no overlapping bursts).
    for (let m = 21; m < 108; m++) expect(Math.abs(pianoHammerOffset(m + 1, 1) - pianoHammerOffset(m, 1))).toBeGreaterThan(PIANO_HAMMER_SEC);
    expect(pianoHammerOffset(60, 0)).toBe(0);
  });
});

describe('piano level', () => {
  it('velocity curve: monotonic, full at 127, ≈ 21 dB of gain from v15 (less than velocityToGain)', () => {
    let prev = 0;
    for (let v = 1; v <= 127; v++) {
      const g = pianoVelocityGain(v);
      expect(g).toBeGreaterThan(prev);
      prev = g;
    }
    expect(pianoVelocityGain(127)).toBe(1);
    expect(pianoVelocityGain(0)).toBe(0);
    // Its tone darkens too, so the rendered range from v15 to v127 is ≈ 22–23 dB.
    const range = levelOf(60, 127) - levelOf(60, 15);
    expect(range).toBeGreaterThan(20);
    expect(range).toBeLessThan(28);
  });

  it('a voice at full velocity cannot clip: filtered wave + twin + hammer stay under 0.9', () => {
    const q = Math.pow(10, -4 / 20);
    for (let m = 21; m <= 108; m++) {
      const s = pianoShape(m, 127);
      const { real, imag } = pianoWaveCoefficients(waveOf(m));
      // The wave through both filters at their brightest (cutStart), phase included, then its peak.
      const f = midiToFreq(m);
      const re: number[] = [];
      const im: number[] = [];
      for (let k = 1; k < real.length; k++) {
        const rl = (f * k) / s.cutStart;
        const rh = (f * k) / s.hpFreq;
        // H = HP · LP for the 2nd-order analogue prototypes: −rh² / (1 − rh² + j·rh/q) · 1 / (1 − rl² + j·rl/q).
        const [ar, ai] = [1 - rh * rh, rh / q];
        const [br, bi] = [1 - rl * rl, rl / q];
        const [dr, di] = [ar * br - ai * bi, ar * bi + ai * br];
        const den = dr * dr + di * di;
        const [hr, hi] = [(-rh * rh * dr) / den, (rh * rh * di) / den];
        // a·cos + b·sin = Re{(a − j·b)·e^{jkw}}: multiply that phasor by H.
        re.push(real[k] * hr + imag[k] * hi);
        im.push(imag[k] * hr - real[k] * hi);
      }
      let peak = 0;
      for (let i = 0; i < 2048; i++) {
        const w = (2 * Math.PI * i) / 2048;
        let x = 0;
        for (let k = 0; k < re.length; k++) x += re[k] * Math.cos((k + 1) * w) + im[k] * Math.sin((k + 1) * w);
        peak = Math.max(peak, Math.abs(x));
      }
      // Worst case: the twin in phase, and the band-passed ±1 noise at its own peak (≤ ≈ 1.1) at the
      // same instant. Rendered (OfflineAudioContext), the loudest single v127 voice peaks at ≈ 0.7.
      expect(s.peak * (peak * (1 + s.unisonGain) + 1.1 * s.hammerLevel)).toBeLessThan(0.9);
    }
  });

  it('SUSTAIN_LEVEL.piano is above the band + singer budgets backingTimeline keeps under it', () => {
    expect(SUSTAIN_LEVEL.piano).toBeGreaterThan(0.11 * 0.5 + 0.14 * 0.85 * 0.6);
    expect(SUSTAIN_LEVEL.piano).toBeCloseTo(0.176, 3);
  });
});
