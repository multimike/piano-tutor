import { describe, it, expect } from 'vitest';
import type { RecordedNote } from '../core/types';
import { chartSymbols } from '../core/theory';
import { reduceReference } from './midiFile';
import { analyseSnippet, snippetToSong, type SnippetAnalysis } from './snippet';

// ─── A tiny "human" performer ───────────────────────────────────────────────
// Scores are written in beats (beat 0 = first downbeat, pickups negative) and played in ms with
// seeded timing jitter, rolled chords, velocity variation, legato gaps and a slow tempo drift.

/** mulberry32: small seeded PRNG so every humanised take is reproducible. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Hit {
  midi: number;
  beat: number;
  beats: number;
  vel?: number;
}

interface Perform {
  bpm: number;
  seed: number;
  /** ± timing jitter per onset (ms); default: 15–30 picked by the seed. */
  jitterMs?: number;
  /** Total tempo drift over the take (fraction, ramp or wobble around the nominal tempo). */
  drift?: number;
  /** Silence before the first note (ms). */
  leadMs?: number;
}

function perform(score: Hit[], p: Perform): RecordedNote[] {
  const rand = prng(p.seed);
  const jitter = p.jitterMs ?? 15 + 15 * rand();
  const drift = p.drift ?? 0.03;
  const lead = p.leadMs ?? 400 + 1500 * rand();
  const first = Math.min(...score.map((h) => h.beat));
  const last = Math.max(...score.map((h) => h.beat + h.beats));
  const span = Math.max(1, last - first);
  const shape = rand();
  const wobblePhase = rand() * Math.PI * 2;
  // Tempo factor along the take: a ramp up, a ramp down, or a slow wobble; mean ≈ 1.
  const factor = (b: number): number => {
    const u = (b - first) / span;
    if (shape < 0.33) return 1 + drift * (u - 0.5);
    if (shape < 0.66) return 1 - drift * (u - 0.5);
    return 1 + (drift / 2) * Math.sin(2 * Math.PI * u + wobblePhase);
  };
  const timeAt = (beat: number): number => {
    let t = lead;
    const dB = 1 / 32;
    for (let b = first; b < beat - 1e-9; b += dB) t += (Math.min(dB, beat - b) * 60000) / (p.bpm * factor(b));
    return t;
  };
  const onsetJitter = new Map<number, number>();
  const out: RecordedNote[] = [];
  for (const h of score) {
    if (!onsetJitter.has(h.beat)) onsetJitter.set(h.beat, (rand() * 2 - 1) * jitter);
    const start = timeAt(h.beat) + (onsetJitter.get(h.beat) as number) + (rand() * 2 - 1) * 8;
    const end = timeAt(h.beat + h.beats) - (10 + 50 * rand()) + (rand() * 2 - 1) * 15;
    out.push({
      midi: h.midi,
      velocity: Math.max(1, Math.min(127, Math.round((h.vel ?? 78) + (rand() * 2 - 1) * 12))),
      startMs: Math.max(0, start),
      durMs: Math.max(40, end - start),
    });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

/** Share of score notes found at their exact beat (same pitch) in the analysis. */
function gridAccuracy(score: Hit[], a: SnippetAnalysis, scale = 1): number {
  const found = score.filter((h) =>
    a.notes.some((n) => n.midi === h.midi && Math.abs(n.startBeat - h.beat * scale) < 1e-3));
  return found.length / score.length;
}

function expectTempo(a: SnippetAnalysis, bpm: number): void {
  expect(a.bpm).toBeGreaterThanOrEqual(bpm * 0.96);
  expect(a.bpm).toBeLessThanOrEqual(bpm * 1.04);
}

// ─── Score builders (generic progressions and made-up tunes only) ──────────

const C = { bass: 48, rh: [60, 64, 67] };
const G = { bass: 43, rh: [59, 62, 67] };
const Am = { bass: 45, rh: [60, 64, 69] };
const F = { bass: 41, rh: [60, 65, 69] };
type Voicing = { bass: number; rh: number[] };

/** LH root held for the bar, RH block chord on every beat (downbeat a little louder). */
function blockChords(chords: Voicing[], bars: number): Hit[] {
  const out: Hit[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const c = chords[bar % chords.length];
    const b0 = bar * 4;
    out.push({ midi: c.bass, beat: b0, beats: 4, vel: 88 });
    for (let k = 0; k < 4; k++) for (const m of c.rh) out.push({ midi: m, beat: b0 + k, beats: 1, vel: k === 0 ? 88 : 74 });
  }
  return out;
}

/** Pop 8ths: LH root on 1 and 3, RH triad on every 8th (on-beats louder, off-beats short). */
function popEighths(chords: Voicing[], bars: number): Hit[] {
  const out: Hit[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const c = chords[bar % chords.length];
    const b0 = bar * 4;
    out.push({ midi: c.bass, beat: b0, beats: 2, vel: 90 }, { midi: c.bass, beat: b0 + 2, beats: 2, vel: 82 });
    for (let e = 0; e < 8; e++) {
      for (const m of c.rh) out.push({ midi: m, beat: b0 + e / 2, beats: 0.5, vel: e % 2 === 0 ? 84 : 64 });
    }
  }
  return out;
}

/** Broken chords: LH root held for the bar, RH arpeggio in 8ths (root, 5th, octave, 3rd, ...). */
function brokenChords(chords: { root: number; third: number }[], bars: number): Hit[] {
  const out: Hit[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const { root, third } = chords[bar % chords.length];
    const b0 = bar * 4;
    out.push({ midi: root - 12, beat: b0, beats: 4, vel: 86 });
    const shape = [0, 7, 12, 12 + third, 12, 7, 12, 7];
    shape.forEach((iv, e) => out.push({ midi: root + iv, beat: b0 + e / 2, beats: 0.5, vel: e === 0 ? 84 : 70 }));
  }
  return out;
}

/** 3/4 waltz: bass on 1, chord on 2 and 3. */
function waltz(chords: Voicing[], bars: number): Hit[] {
  const out: Hit[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const c = chords[bar % chords.length];
    const b0 = bar * 3;
    out.push({ midi: c.bass, beat: b0, beats: 1, vel: 90 });
    for (const k of [1, 2]) for (const m of c.rh) out.push({ midi: m, beat: b0 + k, beats: 0.8, vel: 68 });
  }
  return out;
}

/** [midi, beats] pairs laid end to end from `start` (a rest is midi 0). */
function line(start: number, notes: [number, number][], vel = 76): Hit[] {
  const out: Hit[] = [];
  let b = start;
  for (const [midi, beats] of notes) {
    if (midi > 0) out.push({ midi, beat: b, beats, vel: Math.abs(b - Math.round(b / 4) * 4) < 1e-9 ? vel + 12 : vel });
    b += beats;
  }
  return out;
}

// A made-up tune in G major with quarters, halves, 8ths, a dotted quarter and a whole note.
const G4 = 67, A4 = 69, B4 = 71, C5 = 72, D5 = 74, D4 = 62, E4 = 64, Fs4 = 66;
const melodyInG = line(0, [
  [G4, 1], [B4, 1], [D5, 2],
  [C5, 0.5], [B4, 0.5], [A4, 1], [G4, 1], [A4, 1],
  [B4, 1.5], [A4, 0.5], [G4, 2],
  [D4, 1], [E4, 0.5], [Fs4, 0.5], [G4, 2],
  [B4, 1], [C5, 1], [D5, 1], [B4, 1],
  [A4, 2], [G4, 0.5], [A4, 0.5], [B4, 1],
  [C5, 1], [A4, 1], [Fs4, 1], [D4, 1],
  [G4, 4],
]);

// A made-up tune in D major that starts with a one-beat pickup.
const A4d = 69, B4d = 71, Cs5 = 73, D5d = 74, E5 = 76, Fs5 = 78, Fs4d = 66, G4d = 67;
const pickupMelody = line(-1, [
  [A4d, 1],
  [D5d, 2], [Cs5, 1], [B4d, 1],
  [A4d, 3], [Fs4d, 1],
  [G4d, 2], [B4d, 1], [G4d, 1],
  [A4d, 3], [A4d, 1],
  [D5d, 2], [E5, 1], [Fs5, 1],
  [E5, 2], [D5d, 1], [Cs5, 1],
  [D5d, 4],
]);

/** Dotted rhythms over LH chords on 1 and 3: dotted quarter + 8th, and dotted 8th + 16th. */
function dottedTune(): Hit[] {
  const chords: Voicing[] = [C, F, G, C];
  const out: Hit[] = [];
  const tops = [[76, 74, 72, 74], [77, 76, 74, 72], [74, 71, 74, 79], [76, 72, 67, 72]];
  for (let bar = 0; bar < 8; bar++) {
    const c = chords[bar % 4];
    const b0 = bar * 4;
    for (const k of [0, 2]) for (const m of [c.bass, ...c.rh.map((x) => x - 12)]) out.push({ midi: m, beat: b0 + k, beats: 2, vel: k === 0 ? 86 : 76 });
    const t = tops[bar % 4];
    const rhythm: [number, number][] = bar % 2 === 0
      ? [[0, 1.5], [1.5, 0.5], [2, 1], [3, 1]]
      : [[0, 0.75], [0.75, 0.25], [1, 0.75], [1.75, 0.25], [2, 2]];
    rhythm.forEach(([at, len], i) => out.push({ midi: t[i % 4], beat: b0 + at, beats: len, vel: at === 0 ? 86 : 72 }));
  }
  return out;
}

const SEEDS = [1, 2, 3];

// ─── Tempo, metre and grid ──────────────────────────────────────────────────

describe('analyseSnippet: block chords on every beat', () => {
  const score = blockChords([C, G, Am, F], 8);
  for (const bpm of [60, 92, 120, 150]) {
    for (const seed of SEEDS) {
      it(`${bpm} bpm (seed ${seed}): tempo, 4/4, downbeat and every note on its beat`, () => {
        const notes = perform(score, { bpm, seed });
        const a = analyseSnippet(notes);
        expectTempo(a, bpm);
        expect(a.beatsPerBar).toBe(4);
        expect(a.pickupBeats).toBe(0);
        expect(a.kind).toBe('chords');
        expect(a.grid).toBe('straight');
        expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
        // Beat 0 is the first chord, measured from the recording start (leading silence skipped).
        expect(Math.abs(a.downbeatMs - Math.min(...notes.map((n) => n.startMs)))).toBeLessThan(60);
        expect(a.tempoConfidence).toBeGreaterThan(0.3);
      });
    }
  }
});

describe('analyseSnippet: 8th-note patterns', () => {
  it('pop 8ths at 100 bpm (G D Em C): tempo, 4/4, grid', () => {
    const D = { bass: 50, rh: [62, 66, 69] };
    const Em = { bass: 52, rh: [64, 67, 71] };
    const Cc = { bass: 48, rh: [64, 67, 72] };
    const Gg = { bass: 43, rh: [62, 67, 71] };
    const score = popEighths([Gg, D, Em, Cc], 8);
    for (const seed of SEEDS) {
      const a = analyseSnippet(perform(score, { bpm: 100, seed }));
      expectTempo(a, 100);
      expect(a.beatsPerBar).toBe(4);
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
      expect(a.alternatives).toContainEqual({ bpm: 200, beatsPerBar: 4 });
    }
  });

  it('pop 8ths at 80 bpm stay at 80, not 160: the player leans on the beats', () => {
    // Triads on every 8th look exactly like triads on every beat at double speed; only the touch
    // (on-beats louder than the 8ths between) tells them apart. 160 is still offered.
    const score = popEighths([C, Am, F, G], 8);
    for (const seed of SEEDS) {
      const a = analyseSnippet(perform(score, { bpm: 80, seed }));
      expectTempo(a, 80);
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
      expect(a.alternatives).toContainEqual({ bpm: a.bpm * 2, beatsPerBar: 4 });
    }
  });

  it('broken chords at 84 bpm (F C Dm Bb): tempo, 4/4, grid', () => {
    const score = brokenChords([{ root: 65, third: 4 }, { root: 60, third: 4 }, { root: 62, third: 3 }, { root: 58, third: 4 }], 8);
    for (const seed of SEEDS) {
      const a = analyseSnippet(perform(score, { bpm: 84, seed }));
      expectTempo(a, 84);
      expect(a.beatsPerBar).toBe(4);
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
      // An arpeggio over a held bass is accompaniment, not one melodic line.
      expect(a.kind).toBe('mixed');
    }
  });

  it('even 8ths in one hand (no bass, no accents) start on the beat, not half a beat early', () => {
    // A made-up RH line, a tone higher every other bar, every note at the same loudness.
    const shape = [67, 71, 74, 72, 71, 69, 67, 66];
    const score: Hit[] = [];
    for (let bar = 0; bar < 6; bar++) shape.forEach((m, e) => score.push({ midi: m + (bar % 2) * 2, beat: bar * 4 + e / 2, beats: 0.5, vel: 76 }));
    for (let seed = 1; seed <= 10; seed++) {
      const a = analyseSnippet(perform(score, { bpm: 90, seed, jitterMs: 20 }));
      expectTempo(a, 90);
      expect(a.pickupBeats).toBe(0);
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
    }
  });
});

describe('analyseSnippet: metre', () => {
  const Dd = { bass: 50, rh: [66, 69, 74] };
  const A7 = { bass: 45, rh: [67, 69, 73] };
  const Gw = { bass: 43, rh: [67, 71, 74] };
  const score = waltz([Dd, A7, A7, Dd, Gw, Dd, A7, Dd], 12);
  for (const bpm of [96, 132, 160]) {
    it(`a 3/4 waltz at ${bpm} bpm is heard in 3`, () => {
      for (const seed of SEEDS) {
        const a = analyseSnippet(perform(score, { bpm, seed }));
        expectTempo(a, bpm);
        expect(a.beatsPerBar).toBe(3);
        expect(a.pickupBeats).toBe(0);
        expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
        expect(a.alternatives).toContainEqual({ bpm: a.bpm, beatsPerBar: 4 });
      }
    });
  }
});

describe('analyseSnippet: melodies', () => {
  it('a melody with mixed note lengths at 96 bpm', () => {
    for (const seed of SEEDS) {
      const a = analyseSnippet(perform(melodyInG, { bpm: 96, seed }));
      expectTempo(a, 96);
      expect(a.beatsPerBar).toBe(4);
      expect(a.kind).toBe('melody');
      expect(gridAccuracy(melodyInG, a)).toBeGreaterThanOrEqual(0.95);
      // Lengths survive: the dotted quarter and the final whole note.
      expect(a.notes.find((n) => Math.abs(n.startBeat - 8) < 1e-6)?.beats).toBe(1.5);
      expect(a.notes[a.notes.length - 1].beats).toBeGreaterThanOrEqual(3.5);
    }
  });

  it('a melody that starts with a one-beat pickup', () => {
    for (const seed of SEEDS) {
      const notes = perform(pickupMelody, { bpm: 108, seed });
      const a = analyseSnippet(notes);
      expectTempo(a, 108);
      expect(a.beatsPerBar).toBe(4);
      expect(a.pickupBeats).toBe(1);
      expect(a.notes[0].startBeat).toBe(-1);
      expect(gridAccuracy(pickupMelody, a)).toBeGreaterThanOrEqual(0.95);
      // Beat 0 is the second note (the first downbeat), not the first one.
      expect(Math.abs(a.downbeatMs - notes[1].startMs)).toBeLessThan(60);
      expect(a.firstGridBeat).toBeLessThanOrEqual(-1);
      expect(Math.abs(a.beatTimesMs[-a.firstGridBeat] - a.downbeatMs)).toBeLessThan(1);
    }
  });

  it('a melody that starts with an 8th-note pickup keeps it as a half-beat pickup', () => {
    const score = line(-0.5, [[62, 0.5], [67, 1], [71, 1], [74, 2], [72, 0.5], [71, 0.5], [69, 1], [67, 1], [69, 1], [71, 1.5], [69, 0.5], [67, 2], [62, 1], [64, 0.5], [66, 0.5], [67, 2]]);
    for (const seed of [1, 4, 7, 8]) {
      const a = analyseSnippet(perform(score, { bpm: 96, seed }));
      expect(a.pickupBeats).toBe(0.5);
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('dotted rhythms (dotted quarter + 8th, dotted 8th + 16th) at 90 bpm', () => {
    const score = dottedTune();
    for (const seed of SEEDS) {
      const a = analyseSnippet(perform(score, { bpm: 90, seed, jitterMs: 20 }));
      expectTempo(a, 90);
      expect(a.beatsPerBar).toBe(4);
      expect(a.grid).toBe('straight');
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
      expect(a.kind).toBe('mixed');
    }
  });

  it('a swung (triplet) 8ths line is quantised to triplets', () => {
    const score: Hit[] = [];
    for (let bar = 0; bar < 6; bar++) {
      const b0 = bar * 4;
      score.push({ midi: 48 + (bar % 2) * 5, beat: b0, beats: 4, vel: 86 });
      for (let k = 0; k < 4; k++) {
        score.push({ midi: 67, beat: b0 + k, beats: 2 / 3, vel: 82 }, { midi: 64, beat: b0 + k + 2 / 3, beats: 1 / 3, vel: 66 });
      }
    }
    for (const seed of SEEDS) {
      const a = analyseSnippet(perform(score, { bpm: 88, seed, jitterMs: 15 }));
      expectTempo(a, 88);
      expect(a.grid).toBe('triplet');
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
    }
  });
});

describe('analyseSnippet: options', () => {
  const score = blockChords([C, G, Am, F], 8);

  it('opts.bpm forces the tempo (e.g. double time from the picker)', () => {
    const a = analyseSnippet(perform(score, { bpm: 92, seed: 4 }), { bpm: 184 });
    expectTempo(a, 184);
    // Every chord now sits on an even beat of the faster grid.
    expect(gridAccuracy(score, a, 2)).toBeGreaterThanOrEqual(0.95);
    expect(a.tempoConfidence).toBe(1);
  });

  it('opts.bpm close to what was played is the tempo saved, and the rhythm stays as played', () => {
    const notes = perform(score, { bpm: 110, seed: 4, drift: 0.01 });
    expectTempo(analyseSnippet(notes), 110);
    for (const bpm of [90, 100, 104, 118, 125]) {
      const a = analyseSnippet(notes, { bpm });
      expect(a.bpm).toBe(bpm);
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('opts.beatsPerBar forces the metre', () => {
    const a = analyseSnippet(perform(score, { bpm: 92, seed: 5 }), { beatsPerBar: 3 });
    expect(a.beatsPerBar).toBe(3);
    expect(a.alternatives.every((alt) => alt.beatsPerBar === 3)).toBe(true);
  });

  it('clickBpm: exact tempo, beat 0 after the one-bar count-in, count-in notes are a pickup', () => {
    // Played with the click at 100 bpm: count-in is beats 0–3 (2400 ms), the pickup on its last beat.
    const withPickup: Hit[] = [{ midi: 67, beat: -1, beats: 1 }, ...score];
    const notes = perform(withPickup, { bpm: 100, seed: 6, drift: 0, leadMs: 1800 });
    const a = analyseSnippet(notes, { clickBpm: 100 });
    expect(a.bpm).toBe(100);
    expect(a.beatsPerBar).toBe(4);
    expect(a.downbeatMs).toBeCloseTo(2400, 6);
    expect(a.pickupBeats).toBe(1);
    expect(a.tempoConfidence).toBe(1);
    expect(a.alternatives).toEqual([]);
    expect(gridAccuracy(withPickup, a)).toBeGreaterThanOrEqual(0.95);
  });

  it('clickBpm: a steady lead or lag on the click (anticipation, sound delay) stays on the beat', () => {
    // Block chords on every beat at 150 bpm, the player steadily 40 ms ahead of (or behind) the click.
    const period = 400;
    for (const lead of [-55, -40, 40]) {
      let off = 0;
      let total = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const rand = prng(seed);
        const notes: RecordedNote[] = [];
        for (let b = 0; b < 16; b++) {
          const at = (4 + b) * period + lead + (rand() + rand() + rand() - 1.5) * 40; // ≈ ±20 ms spread
          for (const m of [48, 60, 64, 67]) notes.push({ midi: m, velocity: 80, startMs: at + (rand() * 2 - 1) * 5, durMs: period * 0.8 });
        }
        const a = analyseSnippet(notes, { clickBpm: 150 });
        expect(a.downbeatMs).toBeCloseTo(4 * period, 6);
        const bass = a.notes.filter((n) => n.midi === 48).map((n) => n.startBeat);
        total += bass.length;
        off += bass.filter((x, i) => Math.abs(x - i) > 1e-6).length;
      }
      expect(off / total).toBeLessThanOrEqual(0.02);
    }
  });

  it('clickBpm: empty bars after the count-in are skipped', () => {
    // Starts in the second bar after the count-in (beat 8 of the recording).
    const notes = perform(score, { bpm: 120, seed: 7, drift: 0, leadMs: 4000 });
    const a = analyseSnippet(notes, { clickBpm: 120, beatsPerBar: 4 });
    expect(a.downbeatMs).toBeCloseTo(4000, 6);
    expect(a.notes[0].startBeat).toBe(0);
    expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
  });
});

describe('analyseSnippet: robustness', () => {
  it('throws a friendly error for fewer than four notes', () => {
    const three: RecordedNote[] = [0, 500, 1000].map((t) => ({ midi: 60, velocity: 80, startMs: t, durMs: 400 }));
    expect(() => analyseSnippet(three)).toThrow(/at least four notes/);
    expect(() => analyseSnippet([])).toThrow(/at least four notes/);
  });

  it('throws when everything was played at once (no beat to hear)', () => {
    const chord: RecordedNote[] = [60, 64, 67, 72].map((m) => ({ midi: m, velocity: 80, startMs: 100, durMs: 2000 }));
    expect(() => analyseSnippet(chord)).toThrow(/few notes one after another/);
  });

  it('ignores notes after a pause of more than 8 seconds, and says so', () => {
    const score = blockChords([C, G, Am, F], 4);
    const notes = perform(score, { bpm: 100, seed: 8 });
    const end = Math.max(...notes.map((n) => n.startMs + n.durMs));
    const stray: RecordedNote[] = [0, 300, 900].map((d, i) => ({ midi: 80 + i, velocity: 60, startMs: end + 9000 + d, durMs: 200 }));
    const a = analyseSnippet([...notes, ...stray]);
    expect(a.warnings.some((w) => /pause/.test(w))).toBe(true);
    expect(a.notes.some((n) => n.midi >= 80)).toBe(false);
    expectTempo(a, 100);
  });

  describe('a pause part-way that the player did not count through', () => {
    /** `bars` of C / G block chords (bass + triad on every beat, 540 ms each) at 100 bpm, a pause, then the same again. */
    function twoPhrases(bars: number, pauseMs: number, jitterMs: number, seed: number): RecordedNote[] {
      const rand = prng(seed);
      const notes: RecordedNote[] = [];
      let t = 500;
      const phrase = () => {
        for (let b = 0; b < bars * 4; b++) {
          const ch = b % 8 < 4 ? [48, 60, 64, 67] : [43, 59, 62, 67];
          const at = t + b * 600 + (rand() * 2 - 1) * jitterMs;
          for (const m of ch) notes.push({ midi: m, velocity: b % 4 === 0 ? 88 : 74, startMs: at, durMs: 540 });
        }
      };
      phrase();
      t += (bars * 4 - 1) * 600 + 540 + pauseMs;
      phrase();
      return notes;
    }

    for (const [bars, pause] of [[3, 1500], [3, 3500], [3, 7000], [2, 3300]] as const) {
      it(`${bars} bars, a ${pause / 1000} s pause, ${bars} bars: both halves on the beat, the second on a bar line`, () => {
        for (const jitter of [0, 20]) {
          const a = analyseSnippet(twoPhrases(bars, pause, jitter, 30 + jitter));
          expectTempo(a, 100);
          expect(a.beatsPerBar).toBe(4);
          expect(a.pickupBeats).toBe(0);
          // Every chord on a beat, and the bass of each half on its bar lines.
          expect(a.notes.every((n) => Math.abs(n.startBeat - Math.round(n.startBeat)) < 1e-6)).toBe(true);
          const bass = a.notes.filter((n) => n.midi < 50).map((n) => n.startBeat);
          const half = bars * 4;
          expect(bass.slice(0, half)).toEqual(Array.from({ length: half }, (_, i) => i));
          const resume = bass[half];
          expect(resume % 4).toBe(0);
          expect(resume).toBeGreaterThan(half - 1);
          expect(bass.slice(half)).toEqual(Array.from({ length: half }, (_, i) => resume + i));
          expect(a.warnings.some((w) => /paused part-way/.test(w))).toBe(true);
        }
      });
    }

    it('rests the player counts through are kept as they are, with no warning', () => {
      // A made-up tune with half-bar rests: the player keeps time through them.
      const score = line(0, [[67, 1], [71, 1], [0, 2], [72, 1], [71, 1], [0, 2], [69, 1], [67, 1], [69, 1], [71, 1], [67, 2], [0, 2], [64, 1], [66, 1], [67, 2]]);
      for (const seed of SEEDS) {
        const a = analyseSnippet(perform(score, { bpm: 96, seed }));
        expectTempo(a, 96);
        expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
        expect(a.warnings.some((w) => /paused/.test(w))).toBe(false);
      }
    });
  });

  it('copes with a strong speeding up or slowing down (20% over the take)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const a = analyseSnippet(perform(melodyInG, { bpm: 99, seed, drift: 0.2 }));
      expectTempo(a, 99);
      expect(gridAccuracy(melodyInG, a)).toBeGreaterThanOrEqual(0.9);
    }
  });

  it('keeps at most 3 minutes, and says so', () => {
    // 100 bars at 120 bpm = 200 s.
    const score = blockChords([C, G, Am, F], 100);
    const a = analyseSnippet(perform(score, { bpm: 120, seed: 9, jitterMs: 15, drift: 0.01 }));
    expect(a.warnings.some((w) => /3 minutes/.test(w))).toBe(true);
    const lastBeat = Math.max(...a.notes.map((n) => n.startBeat));
    expect(lastBeat).toBeLessThanOrEqual(361);
    expect(lastBeat).toBeGreaterThan(350);
    expectTempo(a, 120);
  });

  it('copes with a sloppier take (±35 ms, 6% drift)', () => {
    const score = brokenChords([{ root: 60, third: 4 }, { root: 57, third: 3 }, { root: 65, third: 4 }, { root: 55, third: 4 }], 8);
    for (const seed of [21, 22, 23, 24]) {
      const a = analyseSnippet(perform(score, { bpm: 110, seed, jitterMs: 35, drift: 0.06 }));
      expectTempo(a, 110);
      expect(a.pickupBeats).toBe(0);
      expect(gridAccuracy(score, a)).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('whole-bar chords carry no beat: low confidence and a gentle warning', () => {
    const score: Hit[] = [];
    [C, G, Am, F, C, G, Am, F].forEach((c, bar) => {
      for (const m of [c.bass, ...c.rh]) score.push({ midi: m, beat: bar * 4, beats: 4 });
    });
    const a = analyseSnippet(perform(score, { bpm: 80, seed: 25 }));
    expect(a.tempoConfidence).toBeLessThan(0.15);
    expect(a.warnings.some((w) => /click/.test(w))).toBe(true);
  });

  it('ignores broken input (NaN times) and still finds the beat', () => {
    const score = blockChords([C, G, Am, F], 4);
    const notes = perform(score, { bpm: 110, seed: 10 });
    const a = analyseSnippet([...notes, { midi: 60, velocity: 80, startMs: Number.NaN, durMs: 100 }]);
    expectTempo(a, 110);
  });

  it('a melody over a held bass note per bar is mixed (the bass stays in the left hand)', () => {
    const score: Hit[] = [];
    for (let bar = 0; bar < 6; bar++) {
      score.push({ midi: bar % 2 ? 43 : 48, beat: bar * 4, beats: 4 });
      for (let k = 0; k < 4; k++) score.push({ midi: 72 + ((bar + k) % 4) * 2, beat: bar * 4 + k, beats: 1 });
    }
    const a = analyseSnippet(perform(score, { bpm: 92, seed: 19 }));
    expect(a.kind).toBe('mixed');
    expect(a.notes.filter((n) => n.midi < 50).every((n) => n.hand === 'L')).toBe(true);
  });

  it('flags a melody over held chords as mixed', () => {
    const score: Hit[] = [];
    for (let bar = 0; bar < 4; bar++) {
      for (const m of [48, 55, 64]) score.push({ midi: m, beat: bar * 4, beats: 4 });
      for (let k = 0; k < 4; k++) score.push({ midi: 72 + ((bar + k) % 3) * 2, beat: bar * 4 + k, beats: 1 });
    }
    expect(analyseSnippet(perform(score, { bpm: 90, seed: 11 })).kind).toBe('mixed');
  });
});

// ─── snippetToSong ──────────────────────────────────────────────────────────

describe('snippetToSong', () => {
  const recordedAt = '2026-11-14T10:00:00.000Z';

  it('detects key and chords through the MIDI import pipeline', () => {
    const score = blockChords([C, G, Am, F], 8);
    const a = analyseSnippet(perform(score, { bpm: 92, seed: 12 }));
    const song = snippetToSong(a, { title: 'My loop', recordedAt });
    expect(song.source).toBe('recorded');
    expect(song.id).toMatch(/^snippet-my-loop-[0-9a-f]{8}$/);
    expect(song.tags).toEqual(['snippet']);
    expect(song.defaultStyleId).toBe('reference');
    expect(song.snippet).toEqual({ recordedAt, kind: 'chords', tempoConfidence: a.tempoConfidence });
    expect(song.chart.key).toBe('C');
    expect(song.chart.mode).toBe('major');
    expect(song.chart.beatsPerBar).toBe(4);
    expect(song.chart.bpm).toBe(a.bpm);
    expect(chartSymbols(song.chart).slice(0, 4)).toEqual(['C', 'G', 'Am', 'F']);
    expect(song.chart.events.map((e) => e.startBeat).slice(0, 4)).toEqual([0, 4, 8, 12]);
    expect(song.notes).toBe(`Recorded snippet: ${a.bpm} bpm, 4/4, chords.`);
    // Hands come from the import's split: the bass is left hand, the triads right hand.
    expect(song.reference?.filter((n) => n.midi < 50).every((n) => n.hand === 'L')).toBe(true);
    expect(song.reference?.filter((n) => n.midi >= 59).every((n) => n.hand === 'R')).toBe(true);
  });

  it('a waltz in D comes out in 3/4 with its chords', () => {
    const Dd = { bass: 50, rh: [66, 69, 74] };
    const A7 = { bass: 45, rh: [67, 69, 73] };
    const Gw = { bass: 43, rh: [67, 71, 74] };
    const a = analyseSnippet(perform(waltz([Dd, A7, Gw, Dd], 8), { bpm: 132, seed: 13 }));
    const song = snippetToSong(a, { title: 'Waltz', recordedAt });
    expect(song.chart.beatsPerBar).toBe(3);
    expect(song.chart.key).toBe('D');
    expect(chartSymbols(song.chart).slice(0, 4)).toEqual(['D', 'A7', 'G', 'D']);
    expect(song.notes).toMatch(/3\/4, chords\.$/);
  });

  it('pads a pickup into a bar of its own and keeps our downbeat', () => {
    const a = analyseSnippet(perform(pickupMelody, { bpm: 108, seed: 14 }));
    const song = snippetToSong(a, { title: 'Pickup tune', recordedAt });
    const ref = song.reference ?? [];
    // One padded bar of 4: the pickup sits on beat 3, the first downbeat on beat 4.
    expect(ref[0].startBeat).toBe(3);
    expect(ref[1].startBeat).toBe(4);
    expect(song.chart.key).toBe('D');
    expect(song.notes).toBe(`Recorded snippet: ${a.bpm} bpm, 4/4, melody, 1-beat pickup.`);
  });

  it('honours a key / mode override and an empty title', () => {
    const a = analyseSnippet(perform(blockChords([Am, F, C, G], 4), { bpm: 100, seed: 15 }));
    const song = snippetToSong(a, { title: '  ', recordedAt, key: 'A', mode: 'minor' });
    expect(song.title).toBe('Recorded snippet');
    expect(song.id).toMatch(/^snippet-recorded-snippet-/);
    expect(song.chart.key).toBe('A');
    expect(song.chart.mode).toBe('minor');
    expect(chartSymbols(song.chart).slice(0, 4)).toEqual(['Am', 'F', 'C', 'G']);
  });

  it('gives different takes different ids', () => {
    const score = blockChords([C, G, Am, F], 4);
    const a1 = analyseSnippet(perform(score, { bpm: 100, seed: 16 }));
    const a2 = analyseSnippet(perform(score, { bpm: 100, seed: 16 }));
    const s1 = snippetToSong(a1, { title: 'Loop', recordedAt });
    const s2 = snippetToSong(a2, { title: 'Loop', recordedAt: '2026-11-14T11:00:00.000Z' });
    expect(s1.id).not.toBe(s2.id);
  });

  it('is practised on the level ladder like an import: level 1 is the RH, the app has the LH', () => {
    const a = analyseSnippet(perform(blockChords([C, G, Am, F], 4), { bpm: 96, seed: 17 }));
    const song = snippetToSong(a, { title: 'Ladder', recordedAt });
    const ref = song.reference ?? [];
    const l1 = reduceReference(song, 1);
    expect(l1.styleId).toBe('reference');
    expect(l1.notes.length).toBeGreaterThan(0);
    expect(l1.notes.every((n) => n.hand === 'R')).toBe(true);
    expect(l1.backingNotes?.length).toBeGreaterThan(0);
    expect(l1.backingNotes?.every((n) => n.hand === 'L')).toBe(true);
    // Nothing lost, nothing doubled: the learner's part + what the app plays = the take.
    expect(l1.notes.length + (l1.backingNotes?.length ?? 0)).toBe(ref.length);
    expect(l1.steps.some((st) => (st.backing ?? []).length > 0)).toBe(true);
    // The lit / scored steps hold only the learner's notes.
    expect(l1.steps.flatMap((st) => st.notes).every((n) => n.hand === 'R')).toBe(true);
    const l3 = reduceReference(song, 3);
    expect(l3.notes).toHaveLength(ref.length);
    expect(l3.backingNotes).toBeUndefined();
  });

  it('broken-chord accompaniment keeps its bass in the left hand, so level 1 has the app play it', () => {
    const score = brokenChords([{ root: 65, third: 4 }, { root: 60, third: 4 }, { root: 62, third: 3 }, { root: 58, third: 4 }], 4);
    const a = analyseSnippet(perform(score, { bpm: 84, seed: 1 }));
    const song = snippetToSong(a, { title: 'Arpeggios', recordedAt });
    expect(song.snippet?.kind).toBe('mixed');
    const bass = (song.reference ?? []).filter((n) => n.midi < 55);
    expect(bass).toHaveLength(4);
    expect(bass.every((n) => n.hand === 'L')).toBe(true);
    const l1 = reduceReference(song, 1);
    // Every bass note is the app's at level 1 (the pitch split may give it a low arpeggio note too).
    expect(bass.every((n) => l1.backingNotes?.some((b) => b.midi === n.midi && b.startBeat === n.startBeat))).toBe(true);
    expect(l1.notes.length).toBeGreaterThan(0);
  });

  it('keeps a melody in one hand, even where it dips below middle C', () => {
    // A made-up tune in C from G3 up to E5: the pitch split alone would give its low notes to the LH.
    const G3 = 55, A3 = 57, B3 = 59, C4 = 60, D4c = 62, E4c = 64, G4c = 67, C5c = 72, E5c = 76;
    const low = line(0, [
      [G3, 1], [A3, 1], [B3, 1], [C4, 1],
      [E4c, 1], [G4c, 1], [C5c, 2],
      [E5c, 1], [C5c, 1], [G4c, 1], [E4c, 1],
      [D4c, 1], [B3, 1], [G3, 2],
      [A3, 1], [C4, 1], [E4c, 1], [G4c, 1],
      [C4, 4],
    ]);
    const a = analyseSnippet(perform(low, { bpm: 100, seed: 18 }));
    expect(a.kind).toBe('melody');
    const song = snippetToSong(a, { title: 'Low tune', recordedAt });
    expect(song.reference?.every((n) => n.hand === 'R')).toBe(true);
    // So level 1 is the whole line, and the app plays none of it.
    const l1 = reduceReference(song, 1);
    expect(l1.notes).toHaveLength(song.reference!.length);
    expect(l1.backingNotes).toBeUndefined();
  });
});
