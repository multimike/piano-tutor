import { describe, it, expect } from 'vitest';
import { ROOM_PRE_DELAY_SEC, ROOM_RT60_SEC, ROOM_SEND_BACKING_DB, ROOM_SEND_PIANO_DB, roomImpulse } from './room';

const SR = 48000;
const energy = (x: Float32Array, from = 0, to = x.length): number => {
  let e = 0;
  for (let i = from; i < to; i++) e += x[i] * x[i];
  return e;
};

describe('room impulse response', () => {
  const [l, r] = roomImpulse(SR);

  it('is a pre-delay plus an RT60-long tail, with silence before the first reflection', () => {
    expect(ROOM_PRE_DELAY_SEC).toBeGreaterThanOrEqual(0.008);
    expect(ROOM_PRE_DELAY_SEC).toBeLessThanOrEqual(0.012);
    expect(ROOM_RT60_SEC).toBeGreaterThanOrEqual(1);
    expect(ROOM_RT60_SEC).toBeLessThanOrEqual(1.4);
    expect(l.length).toBe(Math.round((ROOM_PRE_DELAY_SEC + ROOM_RT60_SEC) * SR));
    expect(r.length).toBe(l.length);
    const pre = Math.round(ROOM_PRE_DELAY_SEC * SR);
    expect(energy(l, 0, pre)).toBe(0);
    expect(energy(r, 0, pre)).toBe(0);
  });

  it('decays exponentially: ≈ -60 dB over RT60', () => {
    const pre = Math.round(ROOM_PRE_DELAY_SEC * SR);
    const win = Math.round(0.05 * SR);
    const at = (t: number): number => energy(l, pre + Math.round(t * SR), pre + Math.round(t * SR) + win);
    // Energy falls 60 dB per RT60 (plus the tail's darkening, which only takes more off).
    const drop = 10 * Math.log10(at(0.05) / at(0.65));
    expect(drop).toBeGreaterThan(25);
    expect(drop).toBeLessThan(40);
    expect(at(0.3)).toBeLessThan(at(0.1));
    expect(at(1.1)).toBeLessThan(at(0.05) * 1e-4);
  });

  it('gets darker over time (less sample-to-sample change late in the tail)', () => {
    const pre = Math.round(ROOM_PRE_DELAY_SEC * SR);
    const hf = (from: number, to: number): number => {
      let d = 0;
      for (let i = from + 1; i < to; i++) d += (l[i] - l[i - 1]) ** 2;
      return d / energy(l, from, to);
    };
    expect(hf(pre + Math.round(0.8 * SR), pre + Math.round(1.0 * SR))).toBeLessThan(hf(pre, pre + Math.round(0.2 * SR)) * 0.5);
  });

  it('is deterministic, decorrelated left/right and normalised to unit energy per channel', () => {
    const [l2, r2] = roomImpulse(SR);
    expect(l2).toEqual(l);
    expect(r2).toEqual(r);
    expect(energy(l)).toBeCloseTo(1, 5);
    expect(energy(r)).toBeCloseTo(1, 5);
    let lr = 0;
    for (let i = 0; i < l.length; i++) lr += l[i] * r[i];
    expect(Math.abs(lr)).toBeLessThan(0.1); // correlation coefficient (both energies are 1)
    expect(l).not.toEqual(r);
  });

  /** Normalised cross-correlation of a[from..to) with b shifted `lag` samples later. */
  const ncc = (a: Float32Array, b: Float32Array, lag: number, from: number, to: number): number => {
    let s = 0;
    let ea = 0;
    let eb = 0;
    for (let i = Math.max(from, -lag); i < to && i + lag < b.length; i++) {
      s += a[i] * b[i + lag];
      ea += a[i] * a[i];
      eb += b[i + lag] * b[i + lag];
    }
    return ea > 0 && eb > 0 ? s / Math.sqrt(ea * eb) : 0;
  };

  it('is a diffuse tail: L and R are not shifted copies of each other, and neither channel repeats', () => {
    // A broken noise generator (float64 LCG overflow) once made the tail past ≈ 0.13 s one noise
    // sequence: R ≈ L delayed 10 ms (xcorr 0.99997) and both channels periodic every ≈ 218 ms. Check every
    // lag over the body of the tail (the early part's energy would hide it).
    const pre = Math.round(ROOM_PRE_DELAY_SEC * SR);
    const from = pre + Math.round(0.15 * SR);
    const to = pre + Math.round(0.45 * SR);
    const step = 2;
    let xmax = 0;
    for (let lag = -Math.round(0.25 * SR); lag <= Math.round(0.25 * SR); lag += step) xmax = Math.max(xmax, Math.abs(ncc(l, r, lag, from, to)));
    expect(xmax).toBeLessThan(0.2);
    let amax = 0;
    for (let lag = Math.round(0.1 * SR); lag <= Math.round(0.5 * SR); lag += step) {
      amax = Math.max(amax, Math.abs(ncc(l, l, lag, from, to)), Math.abs(ncc(r, r, lag, from, to)));
    }
    expect(amax).toBeLessThan(0.2);
  });

  it('works at any sample rate (corners stay under Nyquist); the sends are a subtle room', () => {
    const [a] = roomImpulse(8000);
    expect(a.every(Number.isFinite)).toBe(true);
    expect(energy(a)).toBeCloseTo(1, 4);
    expect(ROOM_SEND_PIANO_DB).toBeGreaterThanOrEqual(-22);
    expect(ROOM_SEND_PIANO_DB).toBeLessThanOrEqual(-16);
    expect(ROOM_SEND_BACKING_DB).toBeLessThanOrEqual(ROOM_SEND_PIANO_DB);
  });
});
