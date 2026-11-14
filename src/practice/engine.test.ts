import { describe, it, expect } from 'vitest';
import type { Arrangement, ChordChart, HandsMode, Midi, NoteEvent, NoteInput } from '../core/types';
import { arrange, buildSteps } from '../core/patterns';
import { chartFromNumerals, chartFromSymbols } from '../core/theory';
import { PracticeEngine, type EngineConfig, type EngineEvent } from './engine';

// ─── Fixtures ────────────────────────────────────────────────────────────────

const chart = (): ChordChart => chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C', bpm: 60 });
const WHOLE = arrange(chart(), 'whole');
const PULSE = arrange(chart(), 'pulse');

// Concrete voicings (asserted below so the tests notice if the arranger changes).
const C_ALL = [36, 48, 60, 64, 67];
const G_ALL = [43, 55, 59, 62, 67];
const AM_ALL = [45, 57, 60, 64, 69];
const F_ALL = [41, 53, 60, 65, 69];
const C_RH = [60, 64, 67];
const G_RH = [59, 62, 67];

const on = (midi: Midi, timeMs: number, velocity = 80): NoteInput => ({ type: 'on', midi, velocity, timeMs, source: 'midi' });
const off = (midi: Midi, timeMs: number): NoteInput => ({ type: 'off', midi, velocity: 0, timeMs, source: 'midi' });

function engine(arrangement: Arrangement, over: Partial<EngineConfig> = {}): PracticeEngine {
  return new PracticeEngine({ arrangement, mode: 'wait', hands: 'both', tempoFactor: 1, loop: false, ...over });
}

function press(e: PracticeEngine, midis: Midi[], t: number, velocity = 80): EngineEvent[] {
  return midis.flatMap((m) => e.input(on(m, t, velocity)));
}

function release(e: PracticeEngine, midis: Midi[], t: number): EngineEvent[] {
  return midis.flatMap((m) => e.input(off(m, t)));
}

/** Press, then release (a struck chord). */
function strike(e: PracticeEngine, midis: Midi[], t: number, velocity = 80): EngineEvent[] {
  const ev = press(e, midis, t, velocity);
  release(e, midis, t + 1);
  return ev;
}

const types = (evs: EngineEvent[]): string[] => evs.map((x) => x.type);
const midisOf = (a: Arrangement, i: number): Midi[] => a.steps[i].notes.map((n) => n.midi).sort((x, y) => x - y);

describe('fixtures', () => {
  it('whole and pulse arrangements of C–G–Am–F at 60 bpm have the expected voicings', () => {
    expect(WHOLE.steps.map((s) => s.startBeat)).toEqual([0, 4, 8, 12]);
    expect([0, 1, 2, 3].map((i) => midisOf(WHOLE, i))).toEqual([C_ALL, G_ALL, AM_ALL, F_ALL]);
    expect(WHOLE.steps.every((s) => s.isChordChange)).toBe(true);
    expect(PULSE.steps).toHaveLength(16);
    expect(midisOf(PULSE, 0)).toEqual(C_ALL);
    expect(midisOf(PULSE, 1)).toEqual(C_RH);
    expect(midisOf(PULSE, 4)).toEqual(G_ALL);
    expect(PULSE.steps.filter((s) => s.isChordChange).map((s) => s.index)).toEqual([0, 4, 8, 12]);
  });
});

// ─── Construction / misc ─────────────────────────────────────────────────────

describe('PracticeEngine basics', () => {
  it('is idle before start and ignores notes (but tracks held keys)', () => {
    const e = engine(WHOLE);
    expect(e.getState().status).toBe('idle');
    expect(e.input(on(60, 0))).toEqual([]);
    expect(e.getState().held).toEqual([60]);
    expect(e.getState().stats.stepsTotal).toBe(0);
    expect(e.getState().stats.durationMs).toBe(0);
  });

  it('bpm() = chart bpm × tempoFactor', () => {
    expect(engine(WHOLE, { tempoFactor: 0.7 }).bpm()).toBeCloseTo(42);
    const e = engine(WHOLE);
    e.setTempoFactor(1.5, 0);
    expect(e.bpm()).toBe(90);
  });

  it('rejects invalid tempo factors', () => {
    expect(() => engine(WHOLE, { tempoFactor: 0 })).toThrow(RangeError);
    expect(() => engine(WHOLE).setTempoFactor(-1, 0)).toThrow(RangeError);
    expect(() => engine(WHOLE).setTempoFactor(Number.NaN, 0)).toThrow(RangeError);
  });

  it('treats a note-on with velocity 0 as a note-off', () => {
    const e = engine(WHOLE);
    e.start(0);
    e.input(on(60, 10));
    expect(e.getState().held).toEqual([60]);
    e.input({ type: 'on', midi: 60, velocity: 0, timeMs: 20, source: 'keyboard' });
    expect(e.getState().held).toEqual([]);
    expect(e.getState().stats.velocityStdDev).toBe(0);
  });

  it('start() twice is ignored', () => {
    const e = engine(WHOLE);
    e.start(0);
    strike(e, C_ALL, 500);
    e.start(10_000);
    expect(e.getState().stepIndex).toBe(1);
  });

  it('an empty arrangement finishes immediately (event delivered on next call)', () => {
    const empty: Arrangement = { ...WHOLE, notes: [], steps: [] };
    const e = engine(empty);
    e.start(0);
    expect(e.getState().status).toBe('finished');
    expect(types(e.tick(5))).toEqual(['finished']);
    expect(e.tick(6)).toEqual([]);
  });
});

// ─── Wait mode ───────────────────────────────────────────────────────────────

describe('wait mode', () => {
  it('starts on step 0 expecting the whole C chord', () => {
    const e = engine(WHOLE);
    e.start(1000);
    const s = e.getState();
    expect(s.status).toBe('running');
    expect(s.stepIndex).toBe(0);
    expect(s.expected).toEqual(C_ALL);
    expect(s.beat).toBe(0);
    expect(s.results).toEqual(['pending', 'pending', 'pending', 'pending']);
  });

  it('waits for every note, then completes and moves on (the first step after start is untimed)', () => {
    const e = engine(WHOLE);
    e.start(1000);
    expect(press(e, [36, 48, 60, 64], 1400)).toEqual([]);
    expect(e.getState().expected).toEqual([67]);
    const ev = e.input(on(67, 1600));
    expect(ev).toEqual([{ type: 'stepComplete', stepIndex: 0, played: C_ALL, loop: 0 }]);
    expect(e.getState().stats.timingErrorsMs).toEqual([]);
    expect(e.getState().stats.stepsHit).toBe(1);
    const s = e.getState();
    expect(s.stepIndex).toBe(1);
    // Still holding the C chord: its G4 (67) carries over as a common tone.
    expect(s.expected).toEqual([43, 55, 59, 62]);
    expect(s.beat).toBe(4);
    expect(s.results[0]).toBe('hit');
  });

  it('notes may be rolled / released before the chord is complete', () => {
    const e = engine(WHOLE);
    e.start(0);
    for (const [i, m] of C_ALL.entries()) {
      e.input(on(m, 100 * i));
      e.input(off(m, 100 * i + 50));
    }
    expect(e.getState().stepIndex).toBe(1);
  });

  it('plays a whole pass: chord-change gaps under transition keys, accuracy, duration', () => {
    const e = engine(WHOLE);
    e.start(0);
    strike(e, C_ALL, 300); // C activated at 0 → 300 (first step: settling in, not timed)
    const g = strike(e, G_ALL, 500); // G activated at 300 → 200 gap
    expect(types(g)).toEqual(['stepComplete', 'chordChange']);
    expect(g[1]).toMatchObject({ type: 'chordChange', stepIndex: 1, ms: 200, transition: 'C→G' });
    strike(e, AM_ALL, 900); // 400
    const last = strike(e, F_ALL, 1000); // 100
    expect(types(last)).toEqual(['stepComplete', 'chordChange', 'finished']);
    const s = e.getState();
    expect(s.status).toBe('finished');
    expect(s.stats.stepsTotal).toBe(4);
    expect(s.stats.stepsHit).toBe(4);
    expect(s.stats.accuracy).toBe(1);
    expect(s.stats.timingErrorsMs).toEqual([200, 400, 100]);
    expect(s.stats.transitions).toEqual([
      { key: 'C→G', gapsMs: [200] },
      { key: 'G→Am', gapsMs: [400] },
      { key: 'Am→F', gapsMs: [100] },
    ]);
    // The first chord has no transition. Finish time is the session end even if stop() is later.
    expect(e.stop(5000).durationMs).toBe(1000);
    expect(e.input(on(60, 6000))).toEqual([]);
  });

  it('a held common tone counts on a chord change (C→G keeps G4 = 67)', () => {
    const e = engine(WHOLE);
    e.start(0);
    press(e, C_ALL, 100);
    release(e, [36, 48, 60, 64], 150); // keep holding 67
    expect(e.getState().expected).toEqual([43, 55, 59, 62]);
    const ev = press(e, [43, 55, 59, 62], 400);
    expect(ev[0]).toMatchObject({ type: 'stepComplete', stepIndex: 1, ms: 300 });
    expect(ev[0].played).toEqual(G_ALL);
    expect(e.getState().stepIndex).toBe(2);
  });

  it('Am→F: holding C4 (60) and A4 (69) across the change counts', () => {
    const e = engine(WHOLE);
    e.start(0);
    strike(e, C_ALL, 100);
    strike(e, G_ALL, 200);
    press(e, AM_ALL, 300);
    release(e, [45, 57, 64], 350);
    expect(e.getState().expected).toEqual([41, 53, 65]);
    press(e, [41, 53, 65], 600);
    expect(e.getState().status).toBe('finished');
    expect(e.getState().stats.transitions.find((t) => t.key === 'Am→F')?.gapsMs).toEqual([300]);
  });

  it('a held note that is not a common tone does not count, and releasing a carried note un-counts it', () => {
    const e = engine(WHOLE);
    e.start(0);
    press(e, C_ALL, 100); // all held
    expect(e.getState().expected).toEqual([43, 55, 59, 62]); // only 67 carried
    e.input(off(67, 200));
    expect(e.getState().expected).toEqual(G_ALL);
    press(e, [43, 55, 59, 62], 300);
    expect(e.getState().stepIndex).toBe(1);
    e.input(on(67, 400));
    expect(e.getState().stepIndex).toBe(2);
  });

  it('pulse: held notes do NOT count within one chord — each beat must be re-struck', () => {
    const e = engine(PULSE);
    e.start(0);
    press(e, C_ALL, 100); // hold everything
    let s = e.getState();
    expect(s.stepIndex).toBe(1);
    expect(s.expected).toEqual(C_RH);
    release(e, C_RH, 500);
    expect(e.getState().stepIndex).toBe(1);
    const ev = press(e, C_RH, 700);
    expect(ev[0]).toMatchObject({ type: 'stepComplete', stepIndex: 1, ms: 600 });
    expect(types(ev)).toEqual(['stepComplete']); // no chord change inside C
    s = e.getState();
    expect(s.stepIndex).toBe(2);
    expect(s.beat).toBe(2);
  });

  it('a step cannot be completed by held notes alone (C→C7, left hand only)', () => {
    const a = arrange(chartFromSymbols(['C', 'C7'], { key: 'C', bpm: 60 }), 'whole');
    expect(a.steps.map((s) => s.notes.filter((n) => n.hand === 'L').map((n) => n.midi))).toEqual([
      [36, 48],
      [36, 48],
    ]);
    const e = engine(a, { hands: 'left' });
    e.start(0);
    press(e, [36, 48], 100);
    let s = e.getState();
    expect(s.stepIndex).toBe(1);
    expect(s.expected).toEqual([36, 48]); // must be struck again
    e.input(off(36, 200));
    const ev = e.input(on(36, 250));
    expect(ev.map((x) => [x.type, x.transition ?? '', x.ms])).toEqual([
      ['stepComplete', '', 150],
      ['chordChange', 'C→C7', 150],
      ['finished', '', undefined],
    ]);
    s = e.getState();
    expect(s.status).toBe('finished');
  });

  it('wrong notes are counted but never block; ≤ 1 wrong note is still a hit', () => {
    const e = engine(WHOLE);
    e.start(0);
    const ev = press(e, [61], 50);
    expect(ev).toEqual([{ type: 'wrongNote', stepIndex: 0, midi: 61 }]);
    const done = press(e, C_ALL, 100);
    expect(done[0].played).toEqual([36, 48, 60, 61, 64, 67]);
    expect(e.getState().results[0]).toBe('hit');
    release(e, [...C_ALL, 61], 150);
    // Two wrong notes on G (playing the old C chord's E and C): partial.
    press(e, [64, 60], 200);
    expect(e.getState().stats.wrongNotes).toBe(3);
    strike(e, G_ALL, 300);
    const s = e.getState();
    expect(s.results.slice(0, 2)).toEqual(['hit', 'partial']);
    expect(s.stats.stepsTotal).toBe(2);
    expect(s.stats.stepsHit).toBe(1);
    expect(s.stats.accuracy).toBe(0.5);
    // Hesitation still recorded for the partial step (the first step is untimed).
    expect(s.stats.timingErrorsMs).toEqual([200]);
    expect(s.stats.transitions).toEqual([{ key: 'C→G', gapsMs: [200] }]);
  });

  it("hands 'right': only RH notes are expected; LH notes played along are not wrong", () => {
    const e = engine(WHOLE, { hands: 'right' });
    e.start(0);
    expect(e.getState().expected).toEqual(C_RH);
    expect(press(e, [36, 48], 50)).toEqual([]);
    press(e, C_RH, 100);
    expect(e.getState().expected).toEqual([59, 62]); // 67 held over
    release(e, C_RH, 150);
    expect(e.getState().expected).toEqual(G_RH);
    expect(e.getState().stats.wrongNotes).toBe(0);
  });

  it("hands 'left' with pulse: RH-only beats auto-complete and don't count", () => {
    const e = engine(PULSE, { hands: 'left' });
    e.start(0);
    expect(e.getState().expected).toEqual([36, 48]);
    const ev = press(e, [36, 48], 200);
    expect(types(ev)).toEqual(['stepComplete']);
    let s = e.getState();
    expect(s.stepIndex).toBe(4);
    expect(s.expected).toEqual([43, 55]);
    expect(s.results.slice(0, 5)).toEqual(['hit', 'hit', 'hit', 'hit', 'pending']);
    expect(s.stats.stepsTotal).toBe(1);
    // RH chord tones played along are not wrong.
    expect(press(e, G_RH, 300)).toEqual([]);
    const g = press(e, [43, 55], 500);
    expect(g[1]).toMatchObject({ type: 'chordChange', stepIndex: 4, ms: 300, transition: 'C→G' });
    s = e.getState();
    expect(s.stepIndex).toBe(8);
    expect(s.stats.stepsTotal).toBe(2);
  });

  it('loops: restarts at step 0, records F→C, stats accumulate', () => {
    const e = engine(WHOLE, { loop: true });
    e.start(0);
    strike(e, C_ALL, 100);
    strike(e, G_ALL, 200);
    strike(e, AM_ALL, 300);
    const ev = strike(e, F_ALL, 400);
    expect(types(ev)).toEqual(['stepComplete', 'chordChange', 'loop']);
    let s = e.getState();
    expect(s.status).toBe('running');
    expect(s.loops).toBe(1);
    expect(s.stepIndex).toBe(0);
    expect(s.results).toEqual(['pending', 'pending', 'pending', 'pending']);
    const c = strike(e, C_ALL, 650);
    expect(c[1]).toMatchObject({ type: 'chordChange', stepIndex: 0, ms: 250, transition: 'F→C' });
    s = e.getState();
    expect(s.stats.stepsTotal).toBe(5);
    expect(s.stats.transitions.map((t) => t.key)).toEqual(['C→G', 'G→Am', 'Am→F', 'F→C']);
    expect(s.results[0]).toBe('hit');
  });

  it('loops with a common tone across the loop seam (F→C keeps C4 = 60)', () => {
    const e = engine(WHOLE, { loop: true });
    e.start(0);
    strike(e, C_ALL, 100);
    strike(e, G_ALL, 200);
    strike(e, AM_ALL, 300);
    press(e, F_ALL, 400);
    release(e, [41, 53, 65, 69], 450);
    expect(e.getState().expected).toEqual([36, 48, 64, 67]);
  });

  it('finishes instead of spinning when the chosen hand has nothing to play (looping)', () => {
    const notes: NoteEvent[] = [0, 1, 2].map((b) => ({ midi: 60, startBeat: b, beats: 0.9, hand: 'R' as const, velocity: 80 }));
    const c = chartFromSymbols(['C'], { key: 'C', bpm: 60, beats: 3 });
    const a: Arrangement = { id: 'x', title: 'x', chart: c, styleId: 'test', level: 1, notes, steps: buildSteps(notes, c), totalBeats: 3 };
    const e = engine(a, { hands: 'left', loop: true });
    e.start(0);
    expect(e.getState().status).toBe('finished');
    expect(e.getState().stats.stepsTotal).toBe(0);
  });

  it('tick() updates msSinceStepActive', () => {
    const e = engine(WHOLE);
    e.start(1000);
    e.tick(1750);
    expect(e.getState().msSinceStepActive).toBe(750);
    strike(e, C_ALL, 2000);
    e.tick(2300);
    expect(e.getState().msSinceStepActive).toBe(300);
  });

  it('stop(): an attempted step in progress counts (not hit); an untouched one does not', () => {
    const e = engine(WHOLE);
    e.start(0);
    strike(e, C_ALL, 100);
    press(e, [43], 200);
    const st = e.stop(1000);
    expect(st.stepsTotal).toBe(2);
    expect(st.stepsHit).toBe(1);
    expect(st.accuracy).toBe(0.5);
    expect(st.durationMs).toBe(1000);
    expect(e.getState().status).toBe('finished');
    expect(e.getState().results[1]).toBe('partial');

    const e2 = engine(WHOLE);
    e2.start(0);
    strike(e2, C_ALL, 100);
    expect(e2.stop(400).stepsTotal).toBe(1);
  });

  it('velocityStdDev is the population std-dev of the player note-ons', () => {
    const e = engine(WHOLE);
    e.start(0);
    e.input(on(36, 10, 60));
    e.input(on(48, 10, 80));
    e.input(on(60, 10, 100));
    expect(e.getState().stats.velocityStdDev).toBeCloseTo(Math.sqrt(800 / 3), 6);
    const even = engine(WHOLE);
    even.start(0);
    press(even, C_ALL, 10, 70);
    expect(even.getState().stats.velocityStdDev).toBe(0);
  });

  it('spells transitions in the chart key (Db major: Db→Ab→Bbm→Gb)', () => {
    const a = arrange(chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'Db', bpm: 60 }), 'whole');
    const e = engine(a);
    e.start(0);
    a.steps.forEach((s, i) => strike(e, s.notes.map((n) => n.midi), 100 * (i + 1)));
    expect(e.getState().stats.transitions.map((t) => t.key)).toEqual(['Db→Ab', 'Ab→Bbm', 'Bbm→Gb']);
  });
});

// ─── Playalong mode ──────────────────────────────────────────────────────────

function play(arr: Arrangement, over: Partial<EngineConfig> = {}): PracticeEngine {
  return engine(arr, { mode: 'playalong', ...over });
}

/** Play every step of `arr` exactly on time (relative offsets per note optional). */
function playStep(e: PracticeEngine, arr: Arrangement, i: number, due: number, hands: HandsMode = 'both', offset = 0): EngineEvent[] {
  const ms = arr.steps[i].notes
    .filter((n) => hands === 'both' || n.hand === (hands === 'left' ? 'L' : 'R'))
    .map((n) => n.midi);
  return strike(e, ms, due + offset);
}

describe('playalong mode', () => {
  it('beat 0 is due at start(); beats follow the tempo', () => {
    const e = play(WHOLE);
    e.start(1000);
    expect(e.beatToMs(0)).toBe(1000);
    expect(e.beatToMs(4)).toBe(5000);
    expect(e.msToBeat(3500)).toBe(2.5);
    const slow = play(WHOLE, { tempoFactor: 0.5 });
    slow.start(0);
    expect(slow.beatToMs(4)).toBe(8000);
  });

  it('on-time playing hits every step with zero timing error and finishes after the last step', () => {
    const e = play(WHOLE);
    e.start(0);
    const evs: EngineEvent[] = [];
    [0, 4000, 8000, 12000].forEach((due, i) => {
      evs.push(...e.tick(due - 500));
      evs.push(...playStep(e, WHOLE, i, due));
    });
    expect(types(evs)).toEqual([
      'stepComplete',
      'stepComplete', 'chordChange',
      'stepComplete', 'chordChange',
      'stepComplete', 'chordChange',
      'finished',
    ]);
    const s = e.getState();
    expect(s.status).toBe('finished');
    expect(s.stats.accuracy).toBe(1);
    expect(s.stats.timingErrorsMs).toEqual([0, 0, 0, 0]);
    expect(s.stats.transitions).toEqual([
      { key: 'C→G', gapsMs: [0] },
      { key: 'G→Am', gapsMs: [0] },
      { key: 'Am→F', gapsMs: [0] },
    ]);
    expect(e.stop(20_000).durationMs).toBe(12_000);
  });

  it('timing error = mean |onset − due|; chord-change gap = signed error of the last note to land', () => {
    const e = play(WHOLE);
    e.start(0);
    strike(e, C_ALL, 0);
    e.tick(3900);
    // G due at 4000: notes at −40, −20, +10, +60, +100.
    const offs = [-40, -20, 10, 60, 100];
    const evs = G_ALL.flatMap((m, i) => e.input(on(m, 4000 + offs[i])));
    expect(evs[0]).toMatchObject({ type: 'stepComplete', stepIndex: 1, ms: 46, played: G_ALL });
    expect(evs[1]).toMatchObject({ type: 'chordChange', stepIndex: 1, ms: 100, transition: 'C→G' });
    // Early change: Am all 120 ms early → gap −120.
    release(e, G_ALL, 4200);
    e.tick(7800);
    const am = press(e, AM_ALL, 7880);
    expect(am[1]).toMatchObject({ type: 'chordChange', ms: -120, transition: 'G→Am' });
    expect(e.getState().stats.timingErrorsMs).toEqual([0, 46, 120]);
  });

  it('notes outside the window do not hit; the step is missed after the window', () => {
    const e = play(WHOLE);
    e.start(0);
    strike(e, C_ALL, 0);
    // G at 4000: played 200 ms late (window 180) → not hits, and right notes late are not "wrong".
    expect(press(e, G_ALL, 4200)).toMatchObject([{ type: 'stepMissed', stepIndex: 1, played: [] }]);
    const s = e.getState();
    expect(s.results[1]).toBe('missed');
    expect(s.stats.wrongNotes).toBe(0);
    expect(s.stats.stepsTotal).toBe(2);
    expect(s.stats.stepsHit).toBe(1);
    expect(s.stats.transitions).toEqual([]);
  });

  it('a step expires via tick() exactly after due + window', () => {
    const e = play(WHOLE);
    e.start(0);
    expect(e.tick(180)).toEqual([]);
    expect(e.tick(181)).toMatchObject([{ type: 'stepMissed', stepIndex: 0, played: [] }]);
  });

  it('window edges are inclusive; windowMs is configurable', () => {
    const e = play(WHOLE);
    e.start(0);
    press(e, C_ALL, 180);
    expect(e.getState().results[0]).toBe('hit');
    expect(e.getState().stats.timingErrorsMs).toEqual([180]);
    release(e, C_ALL, 300);
    press(e, G_ALL, 4000 - 180);
    expect(e.getState().results[1]).toBe('hit');

    const tight = play(WHOLE, { windowMs: 100 });
    tight.start(0);
    press(tight, C_ALL, 120);
    expect(tight.getState().results[0]).toBe('missed');
  });

  it('a step with some notes hit is partial when the window closes', () => {
    const e = play(WHOLE);
    e.start(0);
    press(e, [36, 48, 60], 20);
    const ev = e.tick(500);
    expect(ev).toMatchObject([{ type: 'stepMissed', stepIndex: 0, played: [36, 48, 60] }]);
    expect(e.getState().results[0]).toBe('partial');
    expect(e.getState().stats.accuracy).toBe(0);
  });

  it('wrong pitches near a step are wrong notes; they do not prevent the hit', () => {
    const e = play(WHOLE);
    e.start(0);
    const ev = press(e, [61, ...C_ALL], 10);
    expect(ev[0]).toEqual({ type: 'wrongNote', stepIndex: 0, midi: 61 });
    expect(ev[1]).toMatchObject({ type: 'stepComplete', stepIndex: 0, played: [36, 48, 60, 61, 64, 67] });
    expect(e.getState().stats.wrongNotes).toBe(1);
    // Holding on to the old chord shape at the change: E4 and C4 are wrong on G.
    release(e, [...C_ALL, 61], 100);
    e.tick(3950);
    const g = press(e, [60, 64, 67], 4000);
    expect(g).toEqual([
      { type: 'wrongNote', stepIndex: 1, midi: 60 },
      { type: 'wrongNote', stepIndex: 1, midi: 64 },
    ]);
    expect(e.getState().expected).toEqual([43, 55, 59, 62]);
  });

  it('getState() reports the next due step, its missing notes and ms relative to due', () => {
    const e = play(WHOLE);
    e.start(0);
    let s = e.getState();
    expect(s.stepIndex).toBe(0);
    expect(s.expected).toEqual(C_ALL);
    press(e, [36, 48], 50);
    s = e.getState();
    expect(s.expected).toEqual([60, 64, 67]);
    expect(s.msSinceStepActive).toBe(50);
    press(e, [60, 64, 67], 60);
    e.tick(2500);
    s = e.getState();
    expect(s.stepIndex).toBe(1);
    expect(s.expected).toEqual(G_ALL);
    expect(s.msSinceStepActive).toBe(-1500);
    expect(s.beat).toBeCloseTo(2.5);
  });

  it("hands 'left' on pulse: only LH chord-change steps are scored", () => {
    const e = play(PULSE, { hands: 'left' });
    e.start(0);
    [0, 4000, 8000, 12000].forEach((due, i) => {
      e.tick(due - 300);
      playStep(e, PULSE, i * 4, due, 'left', 30);
    });
    e.tick(20_000);
    const s = e.getState();
    expect(s.status).toBe('finished');
    expect(s.stats.stepsTotal).toBe(4);
    expect(s.stats.stepsHit).toBe(4);
    expect(s.stats.timingErrorsMs).toEqual([30, 30, 30, 30]);
    expect(s.stats.transitions.map((t) => [t.key, t.gapsMs[0]])).toEqual([
      ['C→G', 30],
      ['G→Am', 30],
      ['Am→F', 30],
    ]);
    expect(s.results.every((r) => r === 'hit')).toBe(true);
  });

  it("hands 'right' on pulse: every beat counts, LH notes are not wrong", () => {
    const e = play(PULSE, { hands: 'right' });
    e.start(0);
    expect(press(e, [36, 48], 0)).toEqual([]);
    for (let b = 0; b < 16; b++) {
      e.tick(b * 1000 - 200);
      playStep(e, PULSE, b, b * 1000, 'right');
    }
    const st = e.getState().stats;
    expect(st.stepsTotal).toBe(16);
    expect(st.accuracy).toBe(1);
    expect(st.wrongNotes).toBe(0);
  });

  it('missing a whole pass of pulse at once (big tick) marks every step missed in order', () => {
    const e = play(PULSE);
    e.start(0);
    const ev = e.tick(100_000);
    expect(ev.filter((x) => x.type === 'stepMissed').map((x) => x.stepIndex)).toEqual([...Array(16).keys()]);
    expect(ev[ev.length - 1].type).toBe('finished');
    expect(e.getState().stats.accuracy).toBe(0);
    expect(e.getState().stats.stepsTotal).toBe(16);
  });

  it('loops: pass 2 starts at beat 16, F→C is recorded, results reset', () => {
    const e = play(WHOLE, { loop: true });
    e.start(0);
    [0, 4000, 8000, 12000].forEach((due, i) => {
      e.tick(due - 300);
      playStep(e, WHOLE, i, due);
    });
    expect(e.getState().results).toEqual(['hit', 'hit', 'hit', 'hit']);
    expect(e.beatToMs(16)).toBe(16_000);
    const ev = e.tick(15_900);
    expect(ev).toEqual([{ type: 'loop', stepIndex: 0 }]);
    let s = e.getState();
    expect(s.loops).toBe(1);
    expect(s.results).toEqual(['pending', 'pending', 'pending', 'pending']);
    expect(s.stepIndex).toBe(0);
    const c = playStep(e, WHOLE, 0, 16_000, 'both', 50);
    expect(c[1]).toMatchObject({ type: 'chordChange', stepIndex: 0, ms: 50, transition: 'F→C' });
    e.tick(18_000);
    s = e.getState();
    expect(s.status).toBe('running');
    expect(s.beat).toBeCloseTo(2);
    expect(s.stats.stepsTotal).toBe(5);
    // Pass 2 G step at 20 s.
    expect(playStep(e, WHOLE, 1, 20_000)[0]).toMatchObject({ type: 'stepComplete', stepIndex: 1 });
    expect(e.stop(21_000).durationMs).toBe(21_000);
  });

  it('tempo change mid-session keeps the beat position and re-times future steps', () => {
    const e = play(WHOLE);
    e.start(0);
    playStep(e, WHOLE, 0, 0);
    e.tick(2000); // beat 2
    e.setTempoFactor(2, 2000); // 120 bpm from beat 2
    expect(e.bpm()).toBe(120);
    expect(e.beatToMs(2)).toBe(2000);
    expect(e.beatToMs(4)).toBe(3000);
    expect(e.beatToMs(8)).toBe(5000);
    expect(e.msToBeat(2500)).toBe(3);
    const g = playStep(e, WHOLE, 1, 3000, 'both', 20);
    expect(g[1]).toMatchObject({ type: 'chordChange', stepIndex: 1, ms: 20, transition: 'C→G' });
    // Slow down again at beat 6 (4000 ms): 60 bpm → beat 8 at 6000.
    e.setTempoFactor(1, 4000);
    expect(e.beatToMs(8)).toBe(6000);
    expect(e.getState().beat).toBeCloseTo(6);
    playStep(e, WHOLE, 2, 6000);
    expect(e.getState().results.slice(0, 3)).toEqual(['hit', 'hit', 'hit']);
  });

  it('tempo change re-times a step whose window is already open but not yet due', () => {
    const e = play(WHOLE);
    e.start(0);
    playStep(e, WHOLE, 0, 0);
    e.tick(3900); // G window open (due 4000)
    e.setTempoFactor(0.5, 3900); // beat 3.9 → beat 4 now at 3900 + 200
    expect(e.beatToMs(4)).toBeCloseTo(4100, 6);
    const g = press(e, G_ALL, 4100);
    expect(g[0]).toMatchObject({ type: 'stepComplete', stepIndex: 1 });
    expect(g[0].ms).toBeCloseTo(0, 6);
  });

  it('a tempo change does not move a step that is already due', () => {
    const e = play(PULSE, { hands: 'right' });
    e.start(0);
    playStep(e, PULSE, 0, 0, 'right');
    playStep(e, PULSE, 1, 1000, 'right');
    e.tick(2050); // step 2 due at 2000, window open
    e.setTempoFactor(2, 2050);
    const ev = press(e, C_RH, 2100);
    expect(ev[0]).toMatchObject({ type: 'stepComplete', stepIndex: 2, ms: 100 });
    // Next step (beat 3) is now 0.95 beat × 500 ms after 2050.
    expect(e.beatToMs(3)).toBeCloseTo(2525, 6);
  });

  it('with overlapping windows (fast tempo) a note goes to the nearest open step needing it', () => {
    const e = play(PULSE, { tempoFactor: 5, hands: 'right' }); // 300 bpm: 200 ms per beat
    e.start(0);
    e.tick(0);
    // 120 ms: step 0 (due 0, err 120) vs step 1 (due 200, err 80) → step 1.
    press(e, C_RH, 120);
    let s = e.getState();
    expect(s.results[1]).toBe('hit');
    expect(s.stats.timingErrorsMs).toEqual([80]);
    release(e, C_RH, 130);
    expect(e.tick(181)).toMatchObject([{ type: 'stepMissed', stepIndex: 0, played: [] }]);
    // A repeated chord at 190: step 0 is resolved, step 1 already hit, step 2 (due 400) is out of
    // reach → right notes at the wrong time / a double strike, not wrong notes.
    expect(press(e, C_RH, 190)).toEqual([]);
    s = e.getState();
    expect(s.stats.wrongNotes).toBe(0);
    expect(s.stats.stepsTotal).toBe(2);
  });

  it('stop() resolves expired steps and counts a started step as attempted', () => {
    const e = play(WHOLE);
    e.start(0);
    playStep(e, WHOLE, 0, 0);
    e.tick(3950);
    press(e, [43, 55], 4000);
    const st = e.stop(4050);
    expect(st.stepsTotal).toBe(2);
    expect(st.stepsHit).toBe(1);
    expect(e.getState().results[1]).toBe('partial');
    expect(st.durationMs).toBe(4050);

    const e2 = play(WHOLE);
    e2.start(0);
    playStep(e2, WHOLE, 0, 0);
    const st2 = e2.stop(9000); // G (4000) and Am (8000) windows closed unplayed
    expect(st2.stepsTotal).toBe(3);
    expect(st2.stepsHit).toBe(1);
    expect(e2.getState().results).toEqual(['hit', 'missed', 'missed', 'pending']);
  });

  it('a note after the session finished is ignored', () => {
    const e = play(WHOLE);
    e.start(0);
    e.tick(13_000);
    expect(e.getState().status).toBe('finished');
    expect(e.input(on(60, 13_100))).toEqual([]);
    expect(e.getState().stats.velocityStdDev).toBe(0);
  });
});

describe('tempo clamp (agrees with the audio engine)', () => {
  it('clamps the effective bpm to 20–400 like audio/tempoMap safeBpm', () => {
    const fast = arrange(chartFromNumerals(['I', 'V'], { key: 'C', bpm: 1000 }), 'whole');
    const slow = arrange(chartFromNumerals(['I', 'V'], { key: 'C', bpm: 10 }), 'whole');
    const ef = engine(fast, { tempoFactor: 1 });
    expect(ef.bpm()).toBe(400);
    ef.start(0);
    expect(ef.beatToMs(4)).toBeCloseTo(600, 6); // 4 beats at 400 bpm
    expect(engine(slow, { tempoFactor: 0.5 }).bpm()).toBe(20);
    expect(engine(WHOLE, { tempoFactor: 0.75 }).bpm()).toBeCloseTo(45, 9);
  });
});
