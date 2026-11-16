import { describe, it, expect, vi } from 'vitest';
import {
  ONSET_PREROLL_SEC,
  PIANO_C4_SUSTAIN_RMS,
  PIANO_SAMPLE_HIGH,
  PIANO_SAMPLE_LOW,
  PIANO_SAMPLE_MAX_CORRECTION_DB,
  PIANO_SAMPLE_MAX_SHIFT,
  PIANO_SAMPLE_OPEN_VELOCITY,
  PIANO_SAMPLES,
  PianoSampleBank,
  findOnset,
  nearestPianoSample,
  pianoLevelTrendDb,
  pianoSampleCutoff,
  pianoSampleGain,
  pianoSampleGainDb,
  pianoSampleName,
  pianoSampleReleaseTau,
  pianoSampleVelocityGain,
  type PianoSampleStatus,
} from './pianoSamples';
import { SUSTAIN_LEVEL, pianoVelocityGain } from './voices';

const dB = (x: number): number => 20 * Math.log10(x);

describe('piano sample table', () => {
  it('covers A0–C8 every 3 semitones with the Tone.js file names', () => {
    expect(PIANO_SAMPLES).toHaveLength(30);
    expect(PIANO_SAMPLES[0]).toMatchObject({ name: 'A0', midi: 21 });
    expect(PIANO_SAMPLES[29]).toMatchObject({ name: 'C8', midi: 108 });
    PIANO_SAMPLES.forEach((s, i) => {
      expect(s.midi).toBe(21 + 3 * i);
      expect(s.name).toBe(pianoSampleName(s.midi));
      expect(s.name).toMatch(/^(A|C|Ds|Fs)[0-8]$/);
    });
    expect(PIANO_SAMPLES.slice(0, 5).map((s) => s.name)).toEqual(['A0', 'C1', 'Ds1', 'Fs1', 'A1']);
    expect(pianoSampleName(60)).toBe('C4');
    expect(pianoSampleName(63)).toBe('Ds4');
  });

  it('every MIDI note 0–127 maps to the nearest recording; 21–108 within ±1 semitone', () => {
    for (let m = 0; m <= 127; m++) {
      const n = nearestPianoSample(m);
      const edge = Math.min(PIANO_SAMPLE_HIGH, Math.max(PIANO_SAMPLE_LOW, m));
      if (Math.abs(m - edge) > PIANO_SAMPLE_MAX_SHIFT) {
        expect(n).toBeNull();
        continue;
      }
      expect(n).not.toBeNull();
      const { sampleMidi, rate } = n!;
      expect(PIANO_SAMPLES.some((s) => s.midi === sampleMidi)).toBe(true);
      // The rate shifts the recording exactly onto the key.
      expect(12 * Math.log2(rate)).toBeCloseTo(m - sampleMidi, 9);
      if (m >= 21 && m <= 108) {
        expect(Math.abs(m - sampleMidi)).toBeLessThanOrEqual(1);
        // No recording is closer.
        for (const s of PIANO_SAMPLES) expect(Math.abs(m - s.midi)).toBeGreaterThanOrEqual(Math.abs(m - sampleMidi));
      } else {
        expect(sampleMidi).toBe(m < 21 ? 21 : 108);
      }
    }
    // Consistent choice: a key above a recording plays it up, a key below the next one plays that down.
    expect(nearestPianoSample(61)).toEqual({ sampleMidi: 60, rate: Math.pow(2, 1 / 12) });
    expect(nearestPianoSample(62)).toEqual({ sampleMidi: 63, rate: Math.pow(2, -1 / 12) });
    expect(nearestPianoSample(60)).toEqual({ sampleMidi: 60, rate: 1 });
    expect(nearestPianoSample(14)).not.toBeNull();
    expect(nearestPianoSample(13)).toBeNull();
    expect(nearestPianoSample(115)).not.toBeNull();
    expect(nearestPianoSample(116)).toBeNull();
    expect(nearestPianoSample(Number.NaN)).toBeNull();
  });
});

describe('findOnset', () => {
  const SR = 44100;
  /** Silence, then quiet encoder priming noise, then a decaying attack at `attackAt` seconds. */
  function synthetic(attackAt: number, opts: { primingLevel?: number; lateChannel?: number; lateIndex?: number } = {}): Float32Array[] {
    const len = Math.round(SR * 0.5);
    const at = Math.round(attackAt * SR);
    const chans = [new Float32Array(len), new Float32Array(len)];
    let seed = 1;
    chans.forEach((ch, c) => {
      for (let i = 0; i < len; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const noise = seed / 0x3fffffff - 1;
        if (i > 200 && i < at) ch[i] = noise * (opts.primingLevel ?? 0.004);
        const start = at + (c === (opts.lateIndex ?? 1) ? (opts.lateChannel ?? 0) : 0);
        if (i >= start) ch[i] = 0.4 * Math.exp(-(i - start) / (0.3 * SR)) * Math.sin((2 * Math.PI * 261.6 * (i - start)) / SR + 0.3);
      }
    });
    return chans;
  }

  it('finds the attack after the priming noise, with a short pre-roll', () => {
    for (const at of [0.036, 0.04, 0.052]) {
      const t = findOnset(synthetic(at), SR);
      expect(t).toBeGreaterThan(at - ONSET_PREROLL_SEC - 0.0005);
      expect(t).toBeLessThan(at);
    }
  });

  it('takes the earliest channel and never goes below 0', () => {
    const t = findOnset(synthetic(0.04, { lateChannel: 400 }), SR);
    expect(t).toBeLessThan(0.04);
    // The earliest attack on the second channel: a channel-0-only (or first-found) scan would be ≈ 9 ms late.
    const t2 = findOnset(synthetic(0.04, { lateChannel: 400, lateIndex: 0 }), SR);
    expect(Math.abs(t2 - (0.04 - ONSET_PREROLL_SEC))).toBeLessThan(0.0005);
    expect(findOnset(synthetic(0.0005), SR)).toBe(0);
  });

  it('ignores priming noise under 5 % of the peak, and is 0 for silence', () => {
    expect(findOnset(synthetic(0.04, { primingLevel: 0.015 }), SR)).toBeGreaterThan(0.038);
    expect(findOnset([new Float32Array(1000), new Float32Array(1000)], SR)).toBe(0);
    expect(findOnset([], SR)).toBe(0);
  });
});

describe('recorded piano levels', () => {
  it('evens out each recording onto a smooth trend (outliers like A3 and Ds6 corrected)', () => {
    const corrected = PIANO_SAMPLES.map((s) => s.blowDb + pianoSampleGainDb(s.midi));
    // No correction reaches the clamp, so every recording lands exactly on the trend.
    PIANO_SAMPLES.forEach((s, i) => expect(corrected[i]).toBeCloseTo(pianoLevelTrendDb(s.midi), 9));
    // The corrections themselves (pins the measured level table, A0 → C8).
    const expected = [
      -0.09, 0.38, -1.31, 0.04, 0.82, 0.44, -1.0, -1.01, 2.52, -0.42, 0.39, 1.63, 3.8, -0.79, 0.46, 0.94, -1.44, -0.88,
      0.41, -3.16, 0.01, 0.71, -4.65, 0.13, -1.36, -1.21, 1.78, 0.2, 2.46, -0.75,
    ];
    PIANO_SAMPLES.forEach((s, i) => expect(pianoSampleGainDb(s.midi)).toBeCloseTo(expected[i], 1));
    // Neighbouring recordings never jump: at most ≈ 1.3 dB apart (the top octaves' natural fall).
    for (let i = 1; i < corrected.length; i++) expect(Math.abs(corrected[i] - corrected[i - 1])).toBeLessThan(1.5);
    // A3 was recorded ≈ 4 dB quiet: after correction it sits with its neighbours.
    const i = PIANO_SAMPLES.findIndex((s) => s.name === 'A3');
    expect(PIANO_SAMPLES[i].blowDb).toBeLessThan((PIANO_SAMPLES[i - 1].blowDb + PIANO_SAMPLES[i + 1].blowDb) / 2 - 2);
    expect(Math.abs(corrected[i] - (corrected[i - 1] + corrected[i + 1]) / 2)).toBeLessThan(0.5);
    expect(pianoSampleGainDb(57)).toBeGreaterThan(3);
    expect(pianoSampleGainDb(87)).toBeLessThan(-3); // Ds6, recorded loud
    for (const s of PIANO_SAMPLES) expect(Math.abs(pianoSampleGainDb(s.midi))).toBeLessThanOrEqual(PIANO_SAMPLE_MAX_CORRECTION_DB);
    expect(pianoSampleGainDb(61)).toBe(0); // no recording there
  });

  it('keeps the natural bass-to-treble tilt: a plateau through the middle, the top octaves quieter', () => {
    expect(Math.abs(pianoLevelTrendDb(21) - pianoLevelTrendDb(60))).toBeLessThan(2);
    expect(pianoLevelTrendDb(108)).toBeLessThan(pianoLevelTrendDb(60) - 10);
    // Monotonic from the middle up.
    for (let m = 48; m < 108; m++) expect(pianoLevelTrendDb(m + 1)).toBeLessThan(pianoLevelTrendDb(m));
  });

  it("PIANO_SUSTAIN_TARGET stays in step with SUSTAIN_LEVEL.piano (a v127 middle C sits there); C4's measured RMS keeps its gain near 1", () => {
    expect(2 * PIANO_C4_SUSTAIN_RMS * pianoSampleGain(60) * pianoSampleVelocityGain(127)).toBeCloseTo(SUSTAIN_LEVEL.piano, 6);
    expect(pianoSampleGain(60)).toBeGreaterThan(0.8);
    expect(pianoSampleGain(60)).toBeLessThan(1.1);
  });

  it('velocity gain: monotonic, continuous, 1 at v127, soft notes audible (like pianoVelocityGain)', () => {
    let prev = pianoSampleVelocityGain(0);
    expect(prev).toBeGreaterThan(0.03);
    for (let v = 0.5; v <= 127; v += 0.5) {
      const g = pianoSampleVelocityGain(v);
      expect(g).toBeGreaterThan(prev);
      expect(g - prev).toBeLessThan(0.01);
      prev = g;
    }
    expect(pianoSampleVelocityGain(127)).toBeCloseTo(1, 9);
    expect(pianoSampleVelocityGain(200)).toBeCloseTo(1, 9);
    // A usable dynamic range: v20 at least 14 dB under v127, v64 within a few dB of the synth's curve.
    expect(dB(pianoSampleVelocityGain(20))).toBeLessThan(-14);
    expect(dB(pianoSampleVelocityGain(20))).toBeGreaterThan(-24);
    expect(Math.abs(dB(pianoSampleVelocityGain(64)) - dB(pianoVelocityGain(64)))).toBeLessThan(2);
  });

  it('velocity lowpass: fully open from v110, darker when soft, monotonic and continuous in velocity and pitch', () => {
    const SR = 48000;
    for (let m = 21; m <= 108; m += 1) {
      expect(pianoSampleCutoff(m, PIANO_SAMPLE_OPEN_VELOCITY, SR)).toBe(SR / 2);
      expect(pianoSampleCutoff(m, 127, SR)).toBe(SR / 2);
      let prev = pianoSampleCutoff(m, 1, SR);
      for (let v = 2; v <= 127; v++) {
        const c = pianoSampleCutoff(m, v, SR);
        expect(c).toBeGreaterThanOrEqual(prev);
        expect(c / prev).toBeLessThan(1.35); // no jumps between neighbouring velocities
        prev = c;
      }
      // Neighbouring keys at the same velocity: close corners.
      for (const v of [10, 50, 90]) {
        const ratio = pianoSampleCutoff(m + 1, v, SR) / pianoSampleCutoff(m, v, SR);
        expect(ratio).toBeGreaterThanOrEqual(1);
        expect(ratio).toBeLessThan(1.07);
      }
    }
    // A soft middle C is clearly mellow (a few harmonics), a medium one brighter.
    expect(pianoSampleCutoff(60, 20, SR)).toBeLessThan(1500);
    expect(pianoSampleCutoff(60, 64, SR)).toBeGreaterThan(2500);
    // Never above Nyquist at a low sample rate.
    expect(pianoSampleCutoff(108, 10, 8000)).toBeLessThanOrEqual(4000);
  });

  it('release: a damper of 0.06–0.3 s, longer in the bass', () => {
    expect(pianoSampleReleaseTau(60)).toBeCloseTo(0.11, 6);
    expect(pianoSampleReleaseTau(21)).toBeGreaterThan(pianoSampleReleaseTau(60));
    expect(pianoSampleReleaseTau(21)).toBeLessThanOrEqual(0.3);
    expect(pianoSampleReleaseTau(108)).toBeGreaterThanOrEqual(0.06);
  });
});

// ─── Loader ──────────────────────────────────────────────────────────────────

/** A decoded-buffer stand-in: stereo, `sec` long, sound from `onsetSec`. */
function fakeBuffer(sec = 2, onsetSec = 0.04, sampleRate = 8000): AudioBuffer {
  const len = Math.round(sec * sampleRate);
  const data = new Float32Array(len);
  for (let i = Math.round(onsetSec * sampleRate); i < len; i++) data[i] = 0.3 * Math.sin(i * 0.2);
  return {
    duration: len / sampleRate,
    length: len,
    sampleRate,
    numberOfChannels: 2,
    getChannelData: () => data,
  } as unknown as AudioBuffer;
}

function fakeFetch(fail: (name: string) => boolean = () => false) {
  const urls: string[] = [];
  const fn = vi.fn(async (url: string) => {
    urls.push(url);
    const name = url.split('/').pop()!.replace('.mp3', '');
    return { ok: !fail(name), status: fail(name) ? 404 : 200, arrayBuffer: async () => new ArrayBuffer(8) };
  });
  return { fn, urls };
}

describe('PianoSampleBank', () => {
  it('loads every recording from the same-origin samples folder (middle C first) and reports ready', async () => {
    const { fn, urls } = fakeFetch();
    const bank = new PianoSampleBank({ fetch: fn, baseUrl: '/app/samples/piano/' });
    const seen: PianoSampleStatus[] = [];
    bank.subscribe((s) => seen.push(s));
    expect(bank.status()).toBe('idle');
    const ctx = { decodeAudioData: () => Promise.resolve(fakeBuffer()) };
    await bank.load(ctx as unknown as BaseAudioContext);
    expect(urls).toHaveLength(30);
    expect(urls[0]).toBe('/app/samples/piano/C4.mp3');
    expect(urls.every((u) => u.startsWith('/app/samples/piano/') && u.endsWith('.mp3'))).toBe(true);
    expect(seen).toEqual(['loading', 'ready']);
    // Loaded once: a second load is a no-op.
    await bank.load(ctx as unknown as BaseAudioContext);
    expect(fn).toHaveBeenCalledTimes(30);
    const n = bank.lookup(62)!;
    expect(n.rate).toBeCloseTo(Math.pow(2, -1 / 12), 9);
    expect(n.offset).toBeGreaterThan(0.035);
    expect(n.offset).toBeLessThan(0.04);
    expect(n.gain).toBeCloseTo(pianoSampleGain(63), 9);
  });

  it('the default URL is relative to Vite BASE_URL (never another host)', async () => {
    const { fn, urls } = fakeFetch();
    const bank = new PianoSampleBank({ fetch: fn });
    await bank.load({ decodeAudioData: () => Promise.resolve(fakeBuffer()) } as unknown as BaseAudioContext);
    expect(urls.every((u) => u.startsWith(`${import.meta.env.BASE_URL}samples/piano/`) && !/^[a-z]+:/i.test(u))).toBe(true);
  });

  it("supports Safari's callback-only decodeAudioData", async () => {
    const { fn } = fakeFetch();
    const bank = new PianoSampleBank({ fetch: fn });
    const ctx = {
      decodeAudioData: (_d: ArrayBuffer, ok: (b: AudioBuffer) => void) => {
        setTimeout(() => ok(fakeBuffer()), 0);
        return undefined;
      },
    };
    await bank.load(ctx as unknown as BaseAudioContext);
    expect(bank.status()).toBe('ready');
    expect(bank.has(21) && bank.has(108)).toBe(true);
  });

  it('a failed recording is left out (one warning) and the status is partial; all failing = failed', async () => {
    const warn = vi.fn();
    const { fn } = fakeFetch((name) => name === 'A3');
    const bank = new PianoSampleBank({ fetch: fn, warn });
    let decodes = 0;
    const ctx = {
      decodeAudioData: () => (++decodes === 2 ? Promise.reject(new Error('bad mp3')) : Promise.resolve(fakeBuffer())),
    };
    await bank.load(ctx as unknown as BaseAudioContext);
    expect(bank.status()).toBe('partial');
    expect(bank.has(57)).toBe(false);
    expect(bank.lookup(57)).toBeNull();
    expect(bank.lookup(56)).toBeNull(); // A3's neighbours played it
    expect(bank.lookup(60)).not.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/A3/);

    const none = new PianoSampleBank({ fetch: fakeFetch(() => true).fn, warn: () => undefined });
    await none.load(ctx as unknown as BaseAudioContext);
    expect(none.status()).toBe('failed');
  });

  it('is a no-op without fetch or decodeAudioData (never throws)', async () => {
    const { fn } = fakeFetch();
    const bank = new PianoSampleBank({ fetch: fn });
    await expect(bank.load({} as BaseAudioContext)).resolves.toBeUndefined();
    expect(fn).not.toHaveBeenCalled();
    expect(bank.status()).toBe('failed');
    expect(bank.lookup(60)).toBeNull();
    // A throwing fetch or decoder is a failed sample, not an exception.
    const throwing = new PianoSampleBank({ fetch: () => { throw new Error('offline'); }, warn: () => undefined });
    await expect(throwing.load({ decodeAudioData: () => { throw new Error('x'); } } as unknown as BaseAudioContext)).resolves.toBeUndefined();
    expect(throwing.status()).toBe('failed');
  });

  it('set() detects the onset of an injected buffer; a listener that throws never breaks loading', async () => {
    const bank = new PianoSampleBank({ fetch: fakeFetch().fn });
    bank.set(60, fakeBuffer(1, 0.05));
    expect(bank.lookup(60)!.offset).toBeCloseTo(0.05 - ONSET_PREROLL_SEC, 3);
    bank.subscribe(() => {
      throw new Error('listener');
    });
    await expect(bank.load({ decodeAudioData: () => Promise.resolve(fakeBuffer()) } as unknown as BaseAudioContext)).resolves.toBeUndefined();
    expect(bank.status()).toBe('ready');
  });
});
