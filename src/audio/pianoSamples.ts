/**
 * The recorded grand piano: Salamander Grand Piano V3 (Alexander Holm, CC BY 3.0, a Yamaha C5), as the
 * 30 MP3s of the Tone.js audio repo — A0…C8 every 3 semitones, one velocity layer (moderately loud),
 * 1.1 MB in all — served from public/samples/piano (same origin; nothing is fetched from anywhere
 * else). They load once, when the engine first builds its audio graph, and the browser caches them.
 *
 * - Pure helpers (unit-tested in node): the sample table, nearest sample + playback rate per key, onset
 *   detection, the per-sample level table, the velocity → gain / lowpass curves.
 * - PianoSampleBank: fetch + decodeAudioData per sample, a status for the UI, `lookup(midi)` for the
 *   piano voice (voices.ts sampledPianoVoice). Any sample that is missing (still loading, failed, no
 *   fetch / decodeAudioData) makes its keys fall back to the synth piano — playback never waits or throws.
 */

/** One recording of the set: its file name (`Ds1` = D♯1) and MIDI note. */
export interface PianoSampleInfo {
  readonly name: string;
  readonly midi: number;
  /**
   * Measured loudness of its blow (dBFS): RMS of the L/R channels (power average, not their mid — the
   * spaced mics are weakly, sometimes negatively, correlated) over the first 100 ms after the onset.
   */
  readonly blowDb: number;
}

/** Lowest and highest recorded notes (A0, C8) and the spacing between recordings (semitones). */
export const PIANO_SAMPLE_LOW = 21;
export const PIANO_SAMPLE_HIGH = 108;
export const PIANO_SAMPLE_STEP = 3;
/**
 * Beyond this many semitones from the edge sample (below A0 / above C8) a key plays the synth instead:
 * a recording pitched further than a fifth sounds obviously stretched (and, upwards, very short).
 */
export const PIANO_SAMPLE_MAX_SHIFT = 7;

const NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];

/** File name of a MIDI note in the set's spelling (C4 = 60, sharps as `s`). */
export function pianoSampleName(midi: number): string {
  return `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/**
 * Measured with ffmpeg (decode to 44.1 kHz stereo float, onset = first sample above 5 % of the peak).
 * A3 (-21.7) and Ds6 (-19.0) are the outliers the level table evens out.
 */
const BLOW_DB: readonly number[] = [
  -19.3, -19.3, -17.2, -18.2, -18.7, -18.1, -16.5, -16.4, -19.9, -17.0, -17.9, -19.3, -21.7, -17.4, -19.0,
  -19.9, -18.0, -19.1, -21.0, -18.1, -22.0, -23.5, -19.0, -24.7, -24.2, -25.4, -29.5, -29.1, -32.6, -30.7,
];

/** The 30 recordings, A0 (21) … C8 (108), every PIANO_SAMPLE_STEP semitones. */
export const PIANO_SAMPLES: readonly PianoSampleInfo[] = BLOW_DB.map((blowDb, i) => {
  const midi = PIANO_SAMPLE_LOW + i * PIANO_SAMPLE_STEP;
  return { name: pianoSampleName(midi), midi, blowDb };
});

/**
 * Which recording plays a key and how fast. Within A0–C8 every key is 0 or 1 semitone from a recording:
 * a key one above a recording plays it 1 semitone up, one below plays it 1 semitone down (with 3-semitone
 * spacing there is never a tie). Keys outside the range use the edge recording (A0 / C8), shifted by up to
 * PIANO_SAMPLE_MAX_SHIFT semitones; `null` beyond that (the synth plays them).
 */
export function nearestPianoSample(midi: number): { sampleMidi: number; rate: number } | null {
  if (!Number.isFinite(midi)) return null;
  const m = Math.round(midi);
  const sampleMidi = Math.min(
    PIANO_SAMPLE_HIGH,
    Math.max(PIANO_SAMPLE_LOW, PIANO_SAMPLE_LOW + Math.round((m - PIANO_SAMPLE_LOW) / PIANO_SAMPLE_STEP) * PIANO_SAMPLE_STEP),
  );
  const shift = m - sampleMidi;
  if (Math.abs(shift) > PIANO_SAMPLE_MAX_SHIFT) return null;
  return { sampleMidi, rate: Math.pow(2, shift / 12) };
}

/** Level of a sample's onset threshold, as a fraction of its peak, and the pre-roll kept before it (s). */
export const ONSET_THRESHOLD = 0.05;
export const ONSET_PREROLL_SEC = 0.0015;

/**
 * Where the sound starts in a decoded sample (seconds): the first frame where any channel exceeds
 * ONSET_THRESHOLD of the buffer's peak, minus ONSET_PREROLL_SEC (≥ 0). The MP3s carry no LAME/Xing header,
 * so a decoded buffer opens with ≈ 36–40 ms of encoder priming and pre-onset silence (browsers differ);
 * every note starts this far into its buffer so it sounds exactly when scheduled. 0 for a silent buffer.
 */
export function findOnset(channels: readonly Float32Array[], sampleRate: number): number {
  let peak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
  if (!(peak > 0) || !(sampleRate > 0)) return 0;
  const th = peak * ONSET_THRESHOLD;
  let first = Infinity;
  for (const ch of channels) {
    const n = Math.min(ch.length, first);
    for (let i = 0; i < n; i++) {
      if (Math.abs(ch[i]) > th) {
        first = i;
        break;
      }
    }
  }
  if (!Number.isFinite(first)) return 0;
  return Math.max(0, first / sampleRate - ONSET_PREROLL_SEC);
}

/**
 * The piano's natural level across the keyboard (dB, the blowDb yardstick): a robust (bisquare-weighted)
 * quadratic fit of the 30 measured blows against MIDI. It keeps the recording's tilt — a plateau through
 * the bass and middle, falling ≈ 13 dB over the top three octaves (thinner strings; the ear is more
 * sensitive up there) — without any one recording's quirks.
 */
export function pianoLevelTrendDb(midi: number): number {
  const u = midi - 60;
  return -18.18915 - 0.10683 * u - 0.00353 * u * u;
}

/** Largest correction the level table applies to one recording (dB). */
export const PIANO_SAMPLE_MAX_CORRECTION_DB = 6;

/**
 * Gain (dB) that brings a recording onto pianoLevelTrendDb, so neighbouring keys never jump in level
 * (A3 was recorded ≈ 4 dB quieter than its neighbours, Ds6 ≈ 4.6 dB louder). Precomputed from the
 * measurements above (deterministic: nothing is measured at load time). 0 for a MIDI note with no recording.
 */
export function pianoSampleGainDb(sampleMidi: number): number {
  const info = PIANO_SAMPLES.find((s) => s.midi === sampleMidi);
  if (!info) return 0;
  const g = pianoLevelTrendDb(sampleMidi) - info.blowDb;
  return Math.min(PIANO_SAMPLE_MAX_CORRECTION_DB, Math.max(-PIANO_SAMPLE_MAX_CORRECTION_DB, g));
}

/**
 * Middle C's recorded level once its attack is over: RMS of its L/R channels over 0.15–0.22 s after the
 * onset (the yardstick of SUSTAIN_LEVEL in voices.ts), measured as for blowDb.
 */
export const PIANO_C4_SUSTAIN_RMS = 0.1026;
/** SUSTAIN_LEVEL.piano (voices.ts): twice the RMS of a v127 middle C over 0.15–0.22 s. Kept in step by a test. */
const PIANO_SUSTAIN_TARGET = 0.176;

/**
 * Global scale of the recorded piano: a v127 middle C (its level-table gain included, lowpass fully
 * open) sits at SUSTAIN_LEVEL.piano, exactly where the synth piano does — so the band / singer balance
 * of backingTimeline.ts holds for both sounds. ≈ 0.94.
 */
export const PIANO_SAMPLE_SCALE = PIANO_SUSTAIN_TARGET / 2 / (PIANO_C4_SUSTAIN_RMS * Math.pow(10, pianoSampleGainDb(60) / 20));

/** Linear gain of a recording: its level-table correction times PIANO_SAMPLE_SCALE. */
export function pianoSampleGain(sampleMidi: number): number {
  return PIANO_SAMPLE_SCALE * Math.pow(10, pianoSampleGainDb(sampleMidi) / 20);
}

/** Quietest gain of the recorded piano's velocity curve (v → 0): ≈ -26 dB, so the softest notes stay audible. */
export const PIANO_SAMPLE_MIN_GAIN = 0.05;

/**
 * Velocity 0–127 → linear gain for the recorded piano (one recorded layer, played moderately loud). Like
 * pianoVelocityGain, flatter than a plain power law: a soft note is also darker (pianoSampleCutoff), so it
 * needs less level drop to sound soft, and it must stay audible. v64 ≈ -7 dB, v30 ≈ -14 dB, v10 ≈ -21 dB.
 */
export function pianoSampleVelocityGain(velocity: number): number {
  const v = Math.min(1, Math.max(0, velocity / 127));
  return PIANO_SAMPLE_MIN_GAIN + (1 - PIANO_SAMPLE_MIN_GAIN) * Math.pow(v, 1.3);
}

/** From this velocity up the recorded piano's lowpass is fully open (the recording as it is). */
export const PIANO_SAMPLE_OPEN_VELOCITY = 110;

/**
 * Lowpass corner (Hz) for a recorded note: one recorded layer, so a soft blow is made darker as well as
 * quieter. At the softest the corner sits ≈ 2.5 × the fundamental + 400 Hz (a few harmonics: a mellow
 * piano, not a sine; bass notes keep their 400–600 Hz partials, the part small speakers can play); it opens
 * on a log scale with velocity to Nyquist at PIANO_SAMPLE_OPEN_VELOCITY and above (a 2nd-order lowpass at
 * Nyquist passes everything). Continuous and monotonic in pitch and velocity.
 */
export function pianoSampleCutoff(midi: number, velocity: number, sampleRate: number): number {
  const nyq = sampleRate / 2;
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const soft = Math.min(nyq, 2.5 * f + 400);
  const t = Math.pow(Math.min(1, Math.max(0, velocity / PIANO_SAMPLE_OPEN_VELOCITY)), 1.5);
  // Exactly Nyquist when open (no rounding just under it), so the filter is a true pass-through.
  return t >= 1 ? nyq : Math.min(nyq, soft * Math.pow(nyq / soft, t));
}

/**
 * Damper time constant (s) of a recorded note on release: ≈ 0.11 s at middle C, longer in the bass (a
 * heavy bass string takes a moment to stop: up to 0.27 s at A0), shorter in the treble.
 */
export function pianoSampleReleaseTau(midi: number): number {
  return Math.min(0.3, Math.max(0.06, 0.11 * Math.pow(2, (60 - midi) / 30)));
}

/** The last this-many seconds of a (rate-scaled) recording fade out: the trimmed files end mid-sound. */
export const PIANO_SAMPLE_END_FADE_SEC = 0.4;

// ─── Loader ──────────────────────────────────────────────────────────────────

/** 'partial' = some recordings failed (their keys use the synth); 'failed' = none could be loaded. */
export type PianoSampleStatus = 'idle' | 'loading' | 'ready' | 'partial' | 'failed';

/** One recording ready to play: its decoded buffer and where its sound starts (findOnset). */
export interface LoadedPianoSample {
  buffer: AudioBuffer;
  onset: number;
}

/** What the piano voice needs for one key: the recording, its start offset, playback rate and gain. */
export interface SampledPianoNote {
  buffer: AudioBuffer;
  offset: number;
  rate: number;
  gain: number;
}

/** The decoding part of an AudioContext (both the promise and Safari's legacy callback forms). */
type DecodingContext = Pick<BaseAudioContext, 'decodeAudioData'>;

type FetchLike = (url: string) => Promise<{ ok: boolean; status?: number; arrayBuffer(): Promise<ArrayBuffer> }>;

/** decodeAudioData as a promise, whichever form the browser has (older Safari only calls back). */
function decode(ctx: DecodingContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    try {
      const p = ctx.decodeAudioData(
        data,
        (b) => resolve(b),
        (e) => reject(e ?? new Error('decodeAudioData failed')),
      ) as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    } catch (err) {
      reject(err);
    }
  });
}

/** Default base URL of the sample files (Vite's BASE_URL: same origin, under the app's own path). */
function defaultBaseUrl(): string {
  let base = '/';
  try {
    base = import.meta.env.BASE_URL ?? '/';
  } catch {
    /* not bundled by Vite */
  }
  return `${base.endsWith('/') ? base : `${base}/`}samples/piano/`;
}

/**
 * The recorded piano's samples for one AudioContext. `load(ctx)` fetches and decodes every recording
 * (middle C outwards, so the most-played keys are ready first); each is independent — a failure leaves
 * that one missing (one console.warn for the whole set) and its keys fall back to the synth. Without
 * fetch or decodeAudioData (node tests, old browsers) loading is a no-op and the status is 'failed'.
 */
export class PianoSampleBank {
  private readonly samples = new Map<number, LoadedPianoSample>();
  private state: PianoSampleStatus = 'idle';
  private readonly listeners = new Set<(s: PianoSampleStatus) => void>();
  private loadingCtx: DecodingContext | null = null;

  constructor(
    private readonly opts: { baseUrl?: string; fetch?: FetchLike; warn?: (msg: string) => void } = {},
  ) {}

  status(): PianoSampleStatus {
    return this.state;
  }

  /** Calls `cb` on every status change; returns the unsubscribe function. */
  subscribe(cb: (s: PianoSampleStatus) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  /** Whether this recording is loaded. */
  has(sampleMidi: number): boolean {
    return this.samples.has(sampleMidi);
  }

  /** Add a decoded recording (the loader's own path; also how tests inject buffers). */
  set(sampleMidi: number, buffer: AudioBuffer): void {
    const channels: Float32Array[] = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
    this.samples.set(sampleMidi, { buffer, onset: findOnset(channels, buffer.sampleRate) });
  }

  /** The recording, offset, rate and gain for a key, or null (synth) when its recording isn't loaded. */
  lookup(midi: number): SampledPianoNote | null {
    const near = nearestPianoSample(midi);
    if (!near) return null;
    const s = this.samples.get(near.sampleMidi);
    if (!s) return null;
    return { buffer: s.buffer, offset: s.onset, rate: near.rate, gain: pianoSampleGain(near.sampleMidi) };
  }

  /**
   * Start loading every recording into `ctx` (once; later calls are no-ops). Resolves when all have
   * loaded or failed; never rejects.
   */
  load(ctx: DecodingContext): Promise<void> {
    if (this.loadingCtx || this.state === 'ready') return Promise.resolve();
    const fetchFn = this.opts.fetch ?? globalFetch();
    if (!fetchFn || typeof ctx.decodeAudioData !== 'function') {
      // Nothing can be loaded here; only recordings added with set() (if any) can play.
      const n = this.samples.size;
      this.setStatus(n === 0 ? 'failed' : n >= PIANO_SAMPLES.length ? 'ready' : 'partial');
      return Promise.resolve();
    }
    this.loadingCtx = ctx;
    this.setStatus('loading');
    const base = this.opts.baseUrl ?? defaultBaseUrl();
    const order = [...PIANO_SAMPLES].sort((a, b) => Math.abs(a.midi - 60) - Math.abs(b.midi - 60));
    const failed: string[] = [];
    const one = async (info: PianoSampleInfo): Promise<void> => {
      if (this.samples.has(info.midi)) return;
      try {
        const res = await fetchFn(`${base}${info.name}.mp3`);
        if (!res.ok) throw new Error(`HTTP ${res.status ?? '?'}`);
        const buf = await decode(ctx, await res.arrayBuffer());
        this.set(info.midi, buf);
      } catch {
        failed.push(info.name);
      }
    };
    return Promise.all(order.map(one)).then(() => {
      if (failed.length > 0) {
        const warn = this.opts.warn ?? ((msg: string) => console.warn(msg));
        warn(`Piano samples: couldn't load ${failed.join(', ')} — those keys use the built-in piano sound.`);
      }
      this.setStatus(failed.length === 0 ? 'ready' : failed.length >= PIANO_SAMPLES.length ? 'failed' : 'partial');
    });
  }

  private setStatus(s: PianoSampleStatus): void {
    if (s === this.state) return;
    this.state = s;
    for (const cb of [...this.listeners]) {
      try {
        cb(s);
      } catch {
        /* a listener must never break loading */
      }
    }
  }
}

function globalFetch(): FetchLike | null {
  const f = (globalThis as { fetch?: unknown }).fetch;
  return typeof f === 'function' ? (url: string) => (f as (u: string) => ReturnType<FetchLike>).call(globalThis, url) : null;
}
