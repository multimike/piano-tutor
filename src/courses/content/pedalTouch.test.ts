/**
 * Pedal & Touch: the course does what its copy says.
 * - Every practice step can be passed WITHOUT a piano (computer keys in wait mode, the virtual pedal for
 *   pedal goals, touch waived) — and its goal really bites when the pedal is used the wrong way.
 * - Every touch task can be passed on a touch-sensitive piano by playing what the prompt asks, and is
 *   not passed by a flat touch.
 * - The copy matches the styles' feel records (which patterns want a pedal change, which want none).
 */
import { describe, expect, it } from 'vitest';
import { findSong } from '../../core/curriculum';
import { arrange, playerNotes, styleFeel } from '../../core/patterns';
import type { Arrangement, NoteInput, SessionStats, SessionSummary } from '../../core/types';
import { PracticeEngine } from '../../practice/engine';
import { practiceHands, practicePassed } from '../model';
import { PlayChecker, playRange } from '../playCheck';
import { CATALOG } from '../registry';
import { songForStep } from '../songs';
import type { LessonRef, PlaySpec, PracticeStep, Step } from '../types';

const course = CATALOG.getCourse('pedal-touch')!;
const refs = CATALOG.lessonsOf(course);
const NO_PIANO = { midi: false };
const PIANO = { midi: true };

const practiceSteps = refs.flatMap((ref) => ref.lesson.steps.filter((s): s is PracticeStep => s.kind === 'practice').map((step) => ({ ref, step })));
const playSpecs: { path: string; play: PlaySpec }[] = refs.flatMap((ref) => [
  ...ref.lesson.steps.flatMap((s: Step) => (s.kind === 'play' ? [{ path: `${ref.lesson.id} › ${s.id}`, play: s.play }] : [])),
  ...ref.lesson.recap.flatMap((c) => (c.kind === 'play' ? [{ path: `${ref.lesson.id} › recap ${c.id}`, play: c.play }] : [])),
]);

function arrangementFor(ref: LessonRef, step: PracticeStep): Arrangement {
  const song = songForStep(ref, step, (id) => findSong(id));
  return arrange(song.chart, step.styleId, { simplify: step.simplify, lhSimple: step.lhSimple });
}

type PedalUse = 'none' | 'clean' | 'held';

/**
 * Play a practice step in wait mode, every note right, for `loops` passes — a chord every 2.5 s.
 * `velocity(hand, beatInBar)` gives the touch; `pedal` is how the (virtual) pedal is used.
 */
function playStep(
  ref: LessonRef,
  step: PracticeStep,
  opts: { midi: boolean; pedal: PedalUse; velocity?: (hand: 'L' | 'R', pos: number) => number; loops?: number },
): { summary: SessionSummary; hands: PracticeStep['hands'] } {
  const hands = practiceHands(step, { midi: opts.midi });
  const arr = arrangementFor(ref, step);
  const engine = new PracticeEngine({ arrangement: arr, mode: 'wait', hands, tempoFactor: 0.7, loop: true });
  const source: NoteInput['source'] = opts.midi ? 'midi' : 'keyboard';
  const bpb = arr.chart.beatsPerBar;
  let t = 0;
  if (opts.pedal === 'held') engine.sustain(true, t);
  engine.start(t);
  if (opts.pedal === 'clean') engine.sustain(true, t + 1);
  let prevChord = -1;
  for (let loop = 0; loop < (opts.loops ?? 2); loop++) {
    for (const s of arr.steps) {
      const notes = playerNotes(s, hands);
      if (notes.length === 0) continue;
      t += 2500;
      const change = prevChord !== -1 && s.chordIndex !== prevChord;
      prevChord = s.chordIndex;
      if (change && opts.pedal === 'clean') engine.sustain(false, t); // up as the new chord sounds …
      const pos = ((s.startBeat % bpb) + bpb) % bpb;
      const seen = new Set<number>();
      for (const n of notes) {
        if (seen.has(n.midi)) continue;
        seen.add(n.midi);
        engine.input({ type: 'on', midi: n.midi, velocity: opts.velocity ? opts.velocity(n.hand, pos) : 80, timeMs: t, source });
      }
      if (change && opts.pedal === 'clean') engine.sustain(true, t + 140); // … and straight back down
      for (const m of seen) engine.input({ type: 'off', midi: m, velocity: 0, timeMs: t + 300, source });
    }
  }
  const stats: SessionStats = engine.stop(t + 1000);
  // With a piano the goal's mode and tempo count too; the touch and pedal measures are the same in both
  // modes, so the wait-mode run stands in for the mode the goal asks for.
  const summary: SessionSummary = {
    id: 's', songId: 'x', styleId: arr.styleId, mode: opts.midi ? step.goal.mode ?? 'wait' : 'wait', handsMode: hands,
    tempoFactor: opts.midi ? Math.max(0.7, step.goal.minTempo ?? 0) : 0.7, guideLevel: 0,
    startedAt: '2026-11-18T10:00:00.000Z', stats,
  };
  return { summary, hands };
}

describe('Pedal & Touch: every practice step can be passed without a piano', () => {
  it('has practice steps with pedal and touch goals to check', () => {
    expect(practiceSteps.length).toBeGreaterThanOrEqual(6);
    expect(practiceSteps.some((x) => x.step.goal.pedal === 'dry')).toBe(true);
    expect(practiceSteps.some((x) => typeof x.step.goal.pedal === 'object')).toBe(true);
    expect(practiceSteps.some((x) => x.step.goal.touch !== undefined)).toBe(true);
  });

  for (const { ref, step } of practiceSteps) {
    const pedal: PedalUse = typeof step.goal.pedal === 'object' ? 'clean' : 'none';
    it(`${ref.lesson.id} › ${step.id}: computer keys${pedal === 'clean' ? ' and the virtual pedal' : ''}`, () => {
      const { summary } = playStep(ref, step, { midi: false, pedal });
      expect(summary.stats.accuracy).toBe(1);
      expect(summary.stats.touch).toBeUndefined(); // nothing to judge on computer keys
      const res = practicePassed(step.goal, summary, NO_PIANO, step.hands);
      expect(res.hint).toBeUndefined();
      expect(res.passed).toBe(true);
      if (step.goal.touch) expect(res).toMatchObject({ waived: true, touchWaived: true });
      if (typeof step.goal.pedal === 'object') {
        expect(summary.stats.pedal?.changes).toBeGreaterThanOrEqual(3);
        expect(summary.stats.pedal?.clean).toBe(summary.stats.pedal?.changes);
      }
    });
  }
});

describe('Pedal & Touch: the goals really check the sound', () => {
  for (const { ref, step } of practiceSteps) {
    if (typeof step.goal.pedal === 'object') {
      it(`${ref.lesson.id} › ${step.id}: the pedal held straight through does not pass, kindly`, () => {
        const { summary } = playStep(ref, step, { midi: false, pedal: 'held' });
        const res = practicePassed(step.goal, summary, NO_PIANO, step.hands);
        expect(summary.stats.pedal?.blurred).toBe(summary.stats.pedal?.changes);
        expect(res.passed).toBe(false);
        expect(res.hint).toMatch(/^Nearly — 0 of \d+ pedal changes were clean\. Lift just as you play each new chord/);
      });
      it(`${ref.lesson.id} › ${step.id}: no pedal at all asks for it, and names the virtual pedal`, () => {
        const { summary } = playStep(ref, step, { midi: false, pedal: 'none' });
        expect(practicePassed(step.goal, summary, NO_PIANO, step.hands).hint).toMatch(/hold it down and change it with each chord \(no pedal\? Hold Space or V\)/);
      });
    }
    if (step.goal.pedal === 'dry') {
      it(`${ref.lesson.id} › ${step.id}: a pedalled groove does not pass as dry`, () => {
        const { summary } = playStep(ref, step, { midi: false, pedal: 'clean' });
        expect(practicePassed(step.goal, summary, NO_PIANO, step.hands)).toMatchObject({ passed: false, hint: expect.stringMatching(/Leave the pedal alone/) });
      });
    }
    if (step.goal.touch) {
      const pedal: PedalUse = typeof step.goal.pedal === 'object' ? 'clean' : 'none';
      const accents = styleFeel(step.styleId)?.accents ?? [];
      const leaning = (hand: 'L' | 'R', pos: number): number => {
        const firm = step.goal.touch === 'bass' ? hand === 'L' : accents.some((a) => Math.abs(a - pos) < 0.1);
        // A little human variation, so the keyboard is clearly touch-sensitive.
        return (firm ? 96 : 60) + (Math.round(pos * 2) % 3);
      };
      it(`${ref.lesson.id} › ${step.id}: on a piano, the right touch passes and is checked`, () => {
        const { summary } = playStep(ref, step, { midi: true, pedal, velocity: leaning, loops: 3 });
        expect(summary.stats.touch).toBeDefined();
        expect(practicePassed(step.goal, summary, PIANO, step.hands)).toEqual({ passed: true, waived: false, touchWaived: false });
      });
      it(`${ref.lesson.id} › ${step.id}: on a piano, a flat touch gets a kind "nearly"`, () => {
        const flat = (_hand: 'L' | 'R', pos: number): number => 70 + (Math.round(pos * 2) % 3);
        const { summary } = playStep(ref, step, { midi: true, pedal, velocity: flat, loops: 3 });
        const res = practicePassed(step.goal, summary, PIANO, step.hands);
        expect(res).toMatchObject({ passed: false, touchWaived: false });
        expect(res.hint).toMatch(/^Nearly — /);
      });
      it(`${ref.lesson.id} › ${step.id}: a keyboard with one fixed velocity is waived, not failed`, () => {
        const { summary } = playStep(ref, step, { midi: true, pedal, velocity: () => 100, loops: 3 });
        expect(summary.stats.touch).toBeUndefined();
        expect(practicePassed(step.goal, summary, PIANO, step.hands)).toMatchObject({ passed: true, touchWaived: true });
      });
    }
  }
});

// ─── Play tasks with a touch rule, on a touch-sensitive piano ────────────────

/** Velocity for item `i` of `n` that does what the rule asks (`right`) or plays every item alike. */
function velocityFor(play: PlaySpec, i: number, n: number, right: boolean): number {
  const wobble = i % 3; // never one single value: that would look like a fixed-velocity keyboard
  if (!right || !play.touch) return 70 + wobble;
  if (play.touch.kind === 'louder') return 40 + Math.round((70 * i) / Math.max(1, n - 1));
  if (play.touch.kind === 'even') return 70 + wobble;
  return (i % play.touch.every === 0 ? 100 : 56) + wobble;
}

function playOnPiano(play: PlaySpec, right: boolean): ReturnType<PlayChecker['state']> {
  const [lo, hi] = playRange(play, false);
  const checker = new PlayChecker(play);
  const n = play.target.kind === 'sequence' ? play.target.items.length : 1;
  let t = 1000;
  for (let i = 0; i < n; i++) {
    const keys = checker.answerKeys(lo, hi);
    for (const midi of keys) checker.input({ type: 'on', midi, timeMs: (t += 60), source: 'midi', velocity: velocityFor(play, i, n, right) });
    for (const midi of keys) checker.input({ type: 'off', midi, timeMs: (t += 60), source: 'midi' });
    if (checker.state().retries > 0 || checker.state().status === 'done') break;
  }
  return checker.state();
}

describe('Pedal & Touch: touch tasks on a touch-sensitive piano', () => {
  const touchTasks = playSpecs.filter((x) => x.play.touch && !x.play.pedal && !x.play.length);

  it('there are touch tasks of every kind', () => {
    expect(new Set(touchTasks.map((x) => x.play.touch?.kind))).toEqual(new Set(['louder', 'even', 'lean']));
  });

  for (const { path, play } of touchTasks) {
    it(`${path}: playing what the prompt asks passes, and the touch is checked`, () => {
      expect(playOnPiano(play, true)).toMatchObject({ status: 'done', misses: 0, retries: 0, touch: 'checked' });
    });
    if (play.touch?.kind !== 'even') {
      it(`${path}: a flat touch is a kind retry, never a miss`, () => {
        const st = playOnPiano(play, false);
        expect(st).toMatchObject({ misses: 0, retries: 1 });
        expect(st.status).not.toBe('done');
        expect(st.message).toMatch(/^Right notes — /);
      });
    }
    it(`${path}: has a "Hear it" example, so it teaches without a piano`, () => {
      expect(play.sound).toBeDefined();
    });
  }
});

// ─── Copy vs. the feel records ───────────────────────────────────────────────

describe('Pedal & Touch: the copy matches the styles\' feel records', () => {
  it('pedal-change goals use patterns whose advice is "change with each chord"; dry goals use "leave it alone"', () => {
    for (const { ref, step } of practiceSteps) {
      const advice = styleFeel(step.styleId)?.pedal;
      if (typeof step.goal.pedal === 'object') expect(advice, `${ref.lesson.id} › ${step.id}`).toBe('change');
      if (step.goal.pedal === 'dry') expect(advice, `${ref.lesson.id} › ${step.id}`).toBe('none');
    }
  });

  it('"When to leave it alone" names only patterns whose advice is no pedal', () => {
    const text = CATALOG.findLesson('pt-leave-it')!.lesson.steps.flatMap((s) => (s.kind === 'read' ? s.text : [])).join(' ');
    expect(text).toMatch(/reggae skank, shuffle and boogie, swing, bossa nova/);
    for (const id of ['reggae', 'shuffle', 'boogie-shuffle', 'boogie-walk', 'boogie-riff', 'swing', 'bossa']) expect(styleFeel(id)?.pedal, id).toBe('none');
    expect(text).toContain('Pedal: leave it alone'); // the words the practice screen shows
  });

  it('the waltz and ballad lessons describe the lean their style really asks for', () => {
    expect(styleFeel('waltz')).toMatchObject({ accents: [0], balance: 'bass' });
    expect(styleFeel('pulse')?.accents).toEqual([0, 2]);
    const waltz = CATALOG.findLesson('pt-waltz-feel')!.lesson.steps.flatMap((s) => (s.kind === 'read' ? s.text : [])).join(' ');
    expect(waltz).toMatch(/bass note on 1, firmly/);
    expect(waltz).toMatch(/chord on 2 and on 3, lightly/);
    const ballad = CATALOG.findLesson('pt-ballad-feel')!.lesson.steps.flatMap((s) => (s.kind === 'read' ? s.text : [])).join(' ');
    expect(ballad).toMatch(/lean on beat 1 \(and a little on 3\)/);
    expect(styleFeel('reggae')?.length).toBe('short');
  });

  it('every lesson that uses the pedal says how to do it without one', () => {
    for (const ref of refs) {
      const usesPedal = ref.lesson.steps.some((s) => s.kind === 'play' && s.play.pedal);
      if (!usesPedal) continue;
      const words = ref.lesson.steps.flatMap((s) => (s.kind === 'read' ? s.text : s.kind === 'play' ? [s.play.prompt, ...(s.play.hints ?? [])] : [])).join(' ');
      expect(words, ref.lesson.id).toMatch(/Space/);
    }
  });

  it('never shames', () => {
    const all = JSON.stringify(course);
    expect(all).not.toMatch(/\b(wrong|bad|sloppy|lazy|careless|terrible|stupid)\b/i);
  });
});
