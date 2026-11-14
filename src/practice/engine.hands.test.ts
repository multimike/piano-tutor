import { describe, expect, it } from 'vitest';
import { arrange, playerNotes } from '../core/patterns';
import { chartFromNumerals } from '../core/theory';
import type { Arrangement, HandsMode, Midi, NoteInput } from '../core/types';
import { hasPlayerNotes, playerChordChanges, PracticeEngine, type EngineEvent } from './engine';

const chart = () => chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C', bpm: 60 });
const on = (midi: Midi, timeMs: number): NoteInput => ({ type: 'on', midi, velocity: 80, timeMs, source: 'midi' });
const off = (midi: Midi, timeMs: number): NoteInput => ({ type: 'off', midi, velocity: 0, timeMs, source: 'midi' });
const notesOf = (a: Arrangement, i: number, hands: HandsMode): Midi[] =>
  [...new Set(playerNotes(a.steps[i], hands).map((n) => n.midi))].sort((x, y) => x - y);

function strike(e: PracticeEngine, ms: Midi[], t: number): EngineEvent[] {
  const ev = ms.flatMap((m) => e.input(on(m, t)));
  ms.forEach((m) => e.input(off(m, t + 1)));
  return ev;
}

/** Play every player step of a wait-mode engine in order, `gap` ms apart, for one pass. */
function playPass(e: PracticeEngine, a: Arrangement, hands: HandsMode, t0: number, gap: number): EngineEvent[] {
  const out: EngineEvent[] = [];
  let t = t0;
  for (let n = 0; n < a.steps.length * 2 && e.getState().status === 'running'; n++) {
    const idx = e.getState().stepIndex;
    t += gap;
    out.push(...strike(e, notesOf(a, idx, hands), t));
    if (out.some((x) => x.type === 'loop' || x.type === 'finished')) break;
  }
  return out;
}

describe('wait mode: the first step after start() is not hesitation', () => {
  it('a learner who takes 20 s to begin gets no 20 s "pause" in the stats', () => {
    const a = arrange(chart(), 'whole');
    const e = new PracticeEngine({ arrangement: a, mode: 'wait', hands: 'both', tempoFactor: 1, loop: false });
    e.start(0);
    const first = strike(e, notesOf(a, 0, 'both'), 19_895);
    expect(first).toEqual([{ type: 'stepComplete', stepIndex: 0, played: notesOf(a, 0, 'both'), loop: 0 }]);
    const second = strike(e, notesOf(a, 1, 'both'), 20_195);
    expect(second.map((x) => [x.type, x.ms])).toEqual([['stepComplete', 300], ['chordChange', 300]]);
    const st = e.getState().stats;
    expect(st.stepsTotal).toBe(2);
    expect(st.stepsHit).toBe(2);
    expect(st.timingErrorsMs).toEqual([300]);
  });

  it('applies only once: the first step of the next pass is timed (F→C)', () => {
    const a = arrange(chart(), 'whole');
    const e = new PracticeEngine({ arrangement: a, mode: 'wait', hands: 'both', tempoFactor: 1, loop: true });
    e.start(0);
    playPass(e, a, 'both', 0, 100);
    const c = strike(e, notesOf(a, 0, 'both'), 1000);
    expect(c.find((x) => x.type === 'chordChange')).toMatchObject({ transition: 'F→C', loop: 1 });
    expect(e.getState().stats.timingErrorsMs).toHaveLength(4);
  });
});

describe("chord changes are judged for the player's hands", () => {
  for (const style of ['waltz', 'reggae']) {
    it(`${style}, right hand only: transitions are measured`, () => {
      const a = arrange(chart(), style);
      const flags = playerChordChanges(a, 'right');
      // One change per chord for the right hand.
      expect(flags.filter(Boolean)).toHaveLength(4);
      const e = new PracticeEngine({ arrangement: a, mode: 'wait', hands: 'right', tempoFactor: 1, loop: false });
      e.start(0);
      const ev = playPass(e, a, 'right', 0, 100);
      expect(ev.filter((x) => x.type === 'chordChange').map((x) => x.transition)).toEqual(['C→G', 'G→Am', 'Am→F']);
      expect(e.getState().stats.transitions.map((t) => t.key)).toEqual(['C→G', 'G→Am', 'Am→F']);
    });

    it(`${style}, right hand only, play-along: transitions are measured`, () => {
      const a = arrange(chart(), style);
      const e = new PracticeEngine({ arrangement: a, mode: 'playalong', hands: 'right', tempoFactor: 1, loop: false });
      e.start(0);
      const evs: EngineEvent[] = [];
      a.steps.forEach((s, i) => {
        const ms = notesOf(a, i, 'right');
        if (ms.length) evs.push(...strike(e, ms, e.beatToMs(s.startBeat)));
      });
      evs.push(...e.tick(e.beatToMs(a.totalBeats) + 1000));
      expect(evs.filter((x) => x.type === 'chordChange').map((x) => x.transition)).toEqual(['C→G', 'G→Am', 'Am→F']);
    });
  }

  it("with hands 'both' it equals Step.isChordChange", () => {
    for (const style of ['whole', 'pulse', 'waltz', 'reggae']) {
      const a = arrange(chart(), style);
      expect(playerChordChanges(a, 'both')).toEqual(a.steps.map((s) => s.isChordChange));
    }
  });

  it('waltz RH: a common tone held from the previous RH chord carries over the LH-only downbeat', () => {
    const a = arrange(chart(), 'waltz');
    const e = new PracticeEngine({ arrangement: a, mode: 'wait', hands: 'right', tempoFactor: 1, loop: false });
    e.start(0);
    // Play the C bar's RH chords; keep the last one held.
    let t = 0;
    let lastRh: Midi[] = [];
    while (a.steps[e.getState().stepIndex].chordIndex === 0) {
      const ms = notesOf(a, e.getState().stepIndex, 'right');
      t += 100;
      ms.forEach((m) => e.input(on(m, t)));
      lastRh = ms;
      if (a.steps[e.getState().stepIndex].chordIndex === 0) ms.forEach((m) => e.input(off(m, t + 1)));
    }
    const firstG = e.getState().stepIndex;
    const common = notesOf(a, firstG, 'right').filter((m) => lastRh.includes(m));
    expect(common.length).toBeGreaterThan(0);
    expect(e.getState().expected).toEqual(notesOf(a, firstG, 'right').filter((m) => !common.includes(m)));
  });

  it('hasPlayerNotes is false when the chosen hand has nothing', () => {
    const a = arrange(chart(), 'whole');
    const rhOnly: Arrangement = { ...a, steps: a.steps.map((s) => ({ ...s, notes: s.notes.filter((n) => n.hand === 'R') })) };
    expect(hasPlayerNotes(rhOnly, 'left')).toBe(false);
    expect(hasPlayerNotes(rhOnly, 'right')).toBe(true);
  });
});

describe('playalong clock sync', () => {
  it('syncClock re-anchors future steps to an external clock; due steps keep their time', () => {
    const a = arrange(chart(), 'whole'); // steps at beats 0, 4, 8, 12; 60 bpm
    const e = new PracticeEngine({ arrangement: a, mode: 'playalong', hands: 'both', tempoFactor: 1, loop: false });
    e.start(1000);
    strike(e, notesOf(a, 0, 'both'), 1000);
    // The audio clock says beat 4 is really heard at 5120 (audio started late / drifted).
    e.syncClock(4, 5120, 3000);
    expect(e.beatToMs(4)).toBe(5120);
    expect(e.beatToMs(8)).toBe(9120);
    const ev = strike(e, notesOf(a, 1, 'both'), 5120);
    expect(ev[0]).toMatchObject({ type: 'stepComplete', stepIndex: 1, ms: 0 });
  });

  it('is ignored in wait mode and before start', () => {
    const a = arrange(chart(), 'whole');
    const e = new PracticeEngine({ arrangement: a, mode: 'playalong', hands: 'both', tempoFactor: 1, loop: false });
    e.syncClock(0, 500, 0);
    expect(e.beatToMs(0)).toBe(0);
    const w = new PracticeEngine({ arrangement: a, mode: 'wait', hands: 'both', tempoFactor: 1, loop: false });
    w.start(0);
    w.syncClock(0, 500, 0);
    expect(w.beatToMs(0)).toBe(0);
  });
});
