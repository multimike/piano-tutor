import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { arrange } from '../core/patterns';
import { chartFromSymbols } from '../core/theory';
import { BackingRun, LOOKAHEAD_SEC, START_LEAD_SEC, type BackingSink } from './backingScheduler';
import { buildBackingTimeline, type TimelineEvent } from './backingTimeline';
import { TempoMap, safeBpm } from './tempoMap';

describe('TempoMap', () => {
  it('maps positions and times linearly', () => {
    const m = new TempoMap(-4, 10, 120);
    expect(m.secondsPerBeat).toBe(0.5);
    expect(m.timeOf(-4)).toBe(10);
    expect(m.timeOf(0)).toBe(12);
    expect(m.posAt(12)).toBe(0);
    expect(m.posAt(9)).toBe(-6); // extrapolates backwards
  });

  it('setBpm keeps the position at the change point and changes the rate after it', () => {
    const m = new TempoMap(0, 0, 60);
    m.setBpm(4, 120);
    expect(m.timeOf(4)).toBe(4);
    expect(m.timeOf(8)).toBe(6);
    expect(m.posAt(5)).toBe(6);
    expect(m.posAt(2)).toBe(2); // before the change: old tempo
    expect(m.bpm).toBe(120);
    expect(m.spbAt(2)).toBe(1);
    expect(m.spbAt(5)).toBe(0.5);
  });

  it('safeBpm guards nonsense', () => {
    expect(safeBpm(0)).toBe(90);
    expect(safeBpm(Number.NaN)).toBe(90);
    expect(safeBpm(-3)).toBe(90);
    expect(safeBpm(5)).toBe(20);
    expect(safeBpm(1000)).toBe(400);
    expect(safeBpm(100)).toBe(100);
  });
});

interface Played {
  e: TimelineEvent;
  when: number;
  spb: number;
}

function fakeSink(clockOffset = { s: 0 }): { sink: BackingSink; played: Played[]; killed: { n: number } } {
  const played: Played[] = [];
  const killed = { n: 0 };
  const sink: BackingSink = {
    clock: () => performance.now() / 1000 + clockOffset.s,
    perfNow: () => performance.now() + clockOffset.s * 1000,
    toPerfMs: (t) => t * 1000,
    play: (e, when, spb) => {
      played.push({ e, when, spb });
      return { end: when + 10, kill: () => killed.n++ };
    },
  };
  return { sink, played, killed };
}

const ALL = { drums: true, bass: true, accompaniment: true, guide: false, click: true };

describe('BackingRun (fake clock)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const arrangement = arrange(chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C' }), 'pulse');

  it('schedules count-in then the song, each event exactly once per pass, looping seamlessly', () => {
    const tl = buildBackingTimeline({ arrangement, hands: 'left', parts: ALL, styleId: 'pulse' });
    const { sink, played } = fakeSink();
    const t0 = sink.clock();
    const beats: number[] = [];
    const run = new BackingRun(sink, tl, { bpm: 120, loop: true, onBeat: (b) => beats.push(b) });
    run.start();
    // Count-in (2 s) + two passes (2 × 8 s) + a bit.
    vi.advanceTimersByTime(18_500);
    run.stop();

    const start = t0 + START_LEAD_SEC;
    const countIn = played.filter((p) => p.e.type === 'drum' && p.e.part === 'countIn');
    expect(countIn.map((p) => p.when)).toEqual([0, 0.5, 1, 1.5].map((x) => start + x));

    const pass = tl.events.length;
    const song = played.filter((p) => !(p.e.type === 'drum' && p.e.part === 'countIn'));
    expect(song.length).toBeGreaterThanOrEqual(pass * 2);
    // Pass 2 repeats pass 1 shifted by 16 beats (8 s): seamless wrap.
    for (let i = 0; i < pass; i++) {
      expect(song[i].e).toBe(tl.events[i]);
      expect(song[i].when).toBeCloseTo(start + 2 + tl.events[i].beat * 0.5, 9);
      expect(song[pass + i].e).toBe(tl.events[i]);
      expect(song[pass + i].when).toBeCloseTo(song[i].when + 8, 9);
    }
    // Every event is scheduled ahead of (or at) its time, never more than the lookahead early.
    expect(beats.slice(0, 22)).toEqual([-4, -3, -2, -1, ...Array.from({ length: 16 }, (_, i) => i), 0, 1]);
  });

  it('currentBeat is negative during count-in, then advances; beatToPerfMs matches the clock', () => {
    const tl = buildBackingTimeline({ arrangement, hands: 'both', parts: ALL, styleId: 'pulse' });
    const { sink } = fakeSink();
    const t0 = sink.clock();
    const run = new BackingRun(sink, tl, { bpm: 120, loop: true });
    run.start();
    expect(run.currentBeat()).toBe(-4);
    vi.advanceTimersByTime(100 + 500); // lead + one beat
    expect(run.currentBeat()).toBeCloseTo(-3, 6);
    vi.advanceTimersByTime(2000);
    expect(run.currentBeat()).toBeCloseTo(1, 6);
    expect(run.beatToPerfMs(0)).toBeCloseTo((t0 + START_LEAD_SEC + 2) * 1000, 6);
    expect(run.beatToPerfMs(-4)).toBeCloseTo((t0 + START_LEAD_SEC) * 1000, 6);
    expect(run.beatToPerfMs(4) - run.beatToPerfMs(2)).toBeCloseTo(1000, 6);
    // After wrapping (pos 15 → 17 = beat 1 of pass 2), beat 0 refers to the pass-2 occurrence.
    vi.advanceTimersByTime(8000);
    expect(run.currentBeat()).toBeCloseTo(1, 6);
    expect(run.beatToPerfMs(0)).toBeCloseTo((t0 + START_LEAD_SEC + 2 + 8) * 1000, 6);
    // Beat 15 is nearer in pass 1 (just played) than in pass 2.
    expect(run.beatToPerfMs(15)).toBeCloseTo((t0 + START_LEAD_SEC + 2 + 7.5) * 1000, 6);
    run.stop();
  });

  it('setBpm keeps the position and changes the speed', () => {
    const tl = buildBackingTimeline({ arrangement, hands: 'both', parts: ALL, styleId: 'pulse', countIn: false });
    const { sink, played } = fakeSink();
    const run = new BackingRun(sink, tl, { bpm: 60, loop: true });
    run.start();
    vi.advanceTimersByTime(100 + 2000);
    const before = run.currentBeat();
    expect(before).toBeCloseTo(2, 6);
    run.setBpm(120);
    expect(run.currentBeat()).toBeCloseTo(before, 6);
    expect(run.bpm).toBe(120);
    played.length = 0;
    vi.advanceTimersByTime(1000);
    // 1 s at 120 bpm ≈ 2 beats (the change takes effect at the ≤0.12 s scheduling horizon).
    const after = run.currentBeat();
    expect(after - before).toBeGreaterThan(1.8);
    expect(after - before).toBeLessThanOrEqual(2.0001);
    expect(played.some((p) => p.spb === 0.5)).toBe(true);
    run.stop();
  });

  it('non-loop: plays one pass, calls onEnd once, then stops', () => {
    const tl = buildBackingTimeline({ arrangement, hands: 'both', parts: ALL, styleId: 'pulse', countIn: false });
    const { sink, played } = fakeSink();
    const onEnd = vi.fn();
    const onStop = vi.fn();
    const run = new BackingRun(sink, tl, { bpm: 240, loop: false, onEnd, onStop });
    run.start();
    vi.advanceTimersByTime(10_000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(played.length).toBe(tl.events.length);
    expect(run.currentBeat()).toBe(16);
    expect(run.isStopped()).toBe(true);
    run.stop(); // idempotent
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('stop(): kills scheduled sounds, freezes the position, no more events or beats', () => {
    const tl = buildBackingTimeline({ arrangement, hands: 'both', parts: ALL, styleId: 'pulse' });
    const { sink, played, killed } = fakeSink();
    const onBeat = vi.fn();
    const onEnd = vi.fn();
    const run = new BackingRun(sink, tl, { bpm: 120, loop: false, onBeat, onEnd });
    run.start();
    vi.advanceTimersByTime(3000);
    run.stop();
    const n = played.length;
    const calls = onBeat.mock.calls.length;
    const pos = run.currentBeat();
    expect(killed.n).toBeGreaterThan(0);
    vi.advanceTimersByTime(20_000);
    expect(played.length).toBe(n);
    expect(onBeat.mock.calls.length).toBe(calls);
    expect(run.currentBeat()).toBe(pos);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('a pickup is sung once with the count-in, the clicks keep their exact times, and every loop ends with it', () => {
    // A 4-bar loop in 4/4 with a one-beat pickup (G4 at -1) and the same pickup at the end of the pass.
    const pickup = (startBeat: number) => ({ midi: 67, startBeat, beats: 1, hand: 'R' as const, velocity: 76 });
    const notes = [pickup(-1), { midi: 72, startBeat: 0, beats: 3, hand: 'R' as const, velocity: 84 }, pickup(15)];
    const tl = buildBackingTimeline({
      arrangement, hands: 'both', parts: ALL, styleId: 'pulse', tracks: [{ part: 'singer', sound: 'voice', gain: 1, notes }],
    });
    const { sink, played } = fakeSink();
    const t0 = sink.clock();
    const run = new BackingRun(sink, tl, { bpm: 120, loop: true });
    run.start();
    vi.advanceTimersByTime(18_500); // count-in + two passes
    run.stop();
    const start = t0 + START_LEAD_SEC;
    const clicks = played.filter((p) => p.e.type === 'drum' && p.e.part === 'countIn');
    expect(clicks.map((p) => p.when)).toEqual([0, 0.5, 1, 1.5].map((x) => start + x));
    const g4 = played.filter((p) => p.e.type === 'note' && p.e.part === 'singer' && p.e.midi === 67).map((p) => p.when - start);
    // Beat -1 (with the last click), then beat 15 of each pass (2 s count-in + 7.5 s, + 8 s).
    expect(g4[0]).toBeCloseTo(1.5, 9);
    expect(g4[1]).toBeCloseTo(2 + 7.5, 9);
    expect(g4[2]).toBeCloseTo(2 + 15.5, 9);
    expect(g4).toHaveLength(3);
  });

  it('a lead-in alone (no count-in) starts on the pickup\'s beat, with no clicks', () => {
    const notes = [{ midi: 55, startBeat: -0.5, beats: 0.5, hand: 'R' as const, velocity: 76 }, { midi: 60, startBeat: 0, beats: 1, hand: 'R' as const, velocity: 84 }];
    const tl = buildBackingTimeline({
      arrangement, hands: 'both', parts: ALL, styleId: 'pulse', countIn: false, leadIn: true,
      tracks: [{ part: 'singer', sound: 'voice', gain: 1, notes }],
    });
    const { sink, played } = fakeSink();
    const t0 = sink.clock();
    const run = new BackingRun(sink, tl, { bpm: 120, loop: false });
    run.start();
    expect(run.currentBeat()).toBe(-1);
    vi.advanceTimersByTime(10_000);
    const start = t0 + START_LEAD_SEC;
    expect(played.some((p) => p.e.type === 'drum' && p.e.part === 'countIn')).toBe(false);
    const singer = played.filter((p) => p.e.type === 'note' && p.e.part === 'singer');
    expect(singer).toHaveLength(2);
    expect(singer[0].when - start).toBeCloseTo(0.25, 9);
    expect(singer[1].when - start).toBeCloseTo(0.5, 9);
    // The song's own beat 0 is one beat after the start.
    const firstDrum = played.find((p) => p.e.type === 'drum' && p.e.part === 'drums')!;
    expect(firstDrum.when - start).toBeCloseTo(0.5, 9);
  });

  it('a starved timer skips ahead instead of burst-playing late events', () => {
    const tl = buildBackingTimeline({ arrangement, hands: 'both', parts: ALL, styleId: 'pulse', countIn: false });
    const offset = { s: 0 };
    const { sink, played } = fakeSink(offset);
    const run = new BackingRun(sink, tl, { bpm: 120, loop: true });
    run.start();
    vi.advanceTimersByTime(1000);
    offset.s = 3; // the clock jumped 3 s without timer ticks
    played.length = 0;
    vi.advanceTimersByTime(25);
    const now = sink.clock();
    expect(played.length).toBeGreaterThan(0);
    expect(played.length).toBeLessThan(12); // ~0.15 s worth, not 3 s worth
    expect(played.every((p) => p.when >= now - 1e-9 && p.when <= now + LOOKAHEAD_SEC + 0.03)).toBe(true);
    run.stop();
  });
});
