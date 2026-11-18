import { describe, expect, it } from 'vitest';
import type { Arrangement, ChordChart, Midi, NoteInput, SessionStats } from '../core/types';
import { arrange } from '../core/patterns';
import { chartFromNumerals } from '../core/theory';
import { PracticeEngine, type EngineConfig } from './engine';
import {
  classifyPedalChange, isAccentPos, isFixedVelocity, pedalDownAt, SoundTracker, touchGroup,
  PEDAL_POST_MS, PEDAL_PRE_MS, PEDAL_REPRESS_MS, TOUCH_MIN_NOTES, type PedalEvent, type PedalTimeline, type TrackedNoteOn,
} from './touch';

const line = (events: [number, boolean][], initialDown = false): PedalTimeline => ({
  initialDown,
  events: events.map(([timeMs, down]): PedalEvent => ({ timeMs, down })),
});
const up = (t: number): [number, boolean] => [t, false];
const down = (t: number): [number, boolean] => [t, true];

describe('pedalDownAt', () => {
  it('reads the state at a time, counting an event at exactly that time', () => {
    const l = line([down(100), up(300)]);
    expect(pedalDownAt(l, 99)).toBe(false);
    expect(pedalDownAt(l, 100)).toBe(true);
    expect(pedalDownAt(l, 299)).toBe(true);
    expect(pedalDownAt(l, 300)).toBe(false);
    expect(pedalDownAt(line([], true), 0)).toBe(true);
  });
});

describe('classifyPedalChange', () => {
  const T = 1000;

  it('uses a window from 120 ms before to 250 ms after the chord, re-press within 600 ms', () => {
    expect([PEDAL_PRE_MS, PEDAL_POST_MS, PEDAL_REPRESS_MS]).toEqual([120, 250, 600]);
  });

  it('clean: up as the chord sounds, down again soon after', () => {
    expect(classifyPedalChange(line([up(1010), down(1150)], true), T)).toBe('clean');
  });

  it('blurred: held straight through the change', () => {
    expect(classifyPedalChange(line([], true), T)).toBe('blurred');
    expect(classifyPedalChange(line([down(200)]), T)).toBe('blurred');
  });

  it('dry: not down at all', () => {
    expect(classifyPedalChange(line([]), T)).toBe('dry');
  });

  it('dry: lifted and not pressed again in time', () => {
    expect(classifyPedalChange(line([up(1000)], true), T)).toBe('dry');
    expect(classifyPedalChange(line([up(1000), down(1601)], true), T)).toBe('dry');
  });

  it('edge: the lift counts from 120 ms before the chord …', () => {
    // Lifted 119 ms early: inside the window. Lifted 121 ms early: already up when the window opens (still clean).
    expect(classifyPedalChange(line([up(881), down(1100)], true), T)).toBe('clean');
    expect(classifyPedalChange(line([up(879), down(1100)], true), T)).toBe('clean');
    // Lifted and pressed again BEFORE the window opens: down straight through it → blurred.
    expect(classifyPedalChange(line([up(700), down(870)], true), T)).toBe('blurred');
  });

  it('edge: … to 250 ms after it (inclusive)', () => {
    expect(classifyPedalChange(line([up(1250), down(1400)], true), T)).toBe('clean');
    expect(classifyPedalChange(line([up(1251), down(1400)], true), T)).toBe('blurred');
  });

  it('edge: the pedal must be down again within 600 ms of the chord (inclusive)', () => {
    expect(classifyPedalChange(line([up(1000), down(1600)], true), T)).toBe('clean');
    expect(classifyPedalChange(line([up(1000), down(1601)], true), T)).toBe('dry');
  });

  it('a first press around the chord (pedal up before) is clean, not blurred', () => {
    expect(classifyPedalChange(line([down(1100)]), T)).toBe('clean');
    expect(classifyPedalChange(line([down(950)]), T)).toBe('clean');
  });

  it('a chord built one key at a time: the window runs from its first to its last note', () => {
    // First note at 1000, last at 1900. Up at 1500 is between them; down at 2400 is within 600 ms of the last.
    expect(classifyPedalChange(line([up(1500), down(2400)], true), 1000, 1900)).toBe('clean');
    expect(classifyPedalChange(line([up(1500), down(2400)], true), 1000)).toBe('blurred');
    expect(classifyPedalChange(line([up(2151), down(2300)], true), 1000, 1900)).toBe('blurred');
  });
});

describe('isFixedVelocity', () => {
  it('needs at least 8 notes to tell', () => {
    expect(isFixedVelocity([100, 100, 100, 100, 100, 100, 100])).toBe(false);
    expect(isFixedVelocity(Array<number>(8).fill(100))).toBe(true);
  });

  it('one or two values are fixed; three or more are a real touch', () => {
    expect(isFixedVelocity([64, 64, 100, 64, 100, 64, 64, 100])).toBe(true);
    expect(isFixedVelocity([64, 70, 100, 64, 100, 64, 64, 100])).toBe(false);
  });
});

describe('isAccentPos', () => {
  it('matches beats on the straight grid, and swung off-beats as the "and"', () => {
    expect(isAccentPos(0, [0])).toBe(true);
    expect(isAccentPos(1, [0])).toBe(false);
    expect(isAccentPos(2, [0, 2])).toBe(true);
    expect(isAccentPos(3.5, [0, 3.5])).toBe(true);
    expect(isAccentPos(2.66, [2.5])).toBe(true);
    expect(isAccentPos(2.5, [2])).toBe(false);
    expect(isAccentPos(1.99999, [2])).toBe(true);
    expect(isAccentPos(0, [])).toBe(false);
  });
});

describe('touchGroup', () => {
  it('gives the mean, the population spread and the size', () => {
    expect(touchGroup([])).toBeUndefined();
    expect(touchGroup([60, 80])).toEqual({ mean: 70, sd: 10, n: 2 });
    expect(touchGroup([64, 64, 64])).toEqual({ mean: 64, sd: 0, n: 3 });
  });
});

// ─── The tracker ─────────────────────────────────────────────────────────────

const note = (over: Partial<TrackedNoteOn>): TrackedNoteOn => ({
  midi: 60, velocity: 80, source: 'midi', hand: 'R', strike: 0, pos: 0, timeMs: 0, writtenMs: 1000, beatMs: 1000, ...over,
});

describe('SoundTracker: pedal', () => {
  it('reports nothing when the pedal was never down', () => {
    const t = new SoundTracker();
    t.begin();
    t.change('C→G', 1000, 1000);
    expect(t.stats().pedal).toBeUndefined();
  });

  it('counts clean, blurred and dry changes and names the transitions that blurred', () => {
    const t = new SoundTracker();
    t.begin();
    t.pedal(true, 100);
    t.change('C→G', 1000, 1000); // held through → blurred
    t.pedal(false, 2000);
    t.pedal(true, 2150);
    t.change('G→Am', 2000, 2000); // clean
    t.change('Am→F', 3000, 3000); // held through → blurred
    t.change('C→G', 4000, 4000); // blurred again
    t.pedal(false, 5000);
    t.change('F→C', 5000, 5000); // lifted, never pressed again → dry
    expect(t.stats().pedal).toEqual({
      changes: 5, clean: 1, blurred: 3, dry: 1,
      blurredTransitions: [{ key: 'C→G', count: 2 }, { key: 'Am→F', count: 1 }],
    });
  });

  it('a pedal that is already down when the session starts counts as used', () => {
    const t = new SoundTracker();
    t.pedal(true, -500);
    t.begin();
    t.change('C→G', 1000, 1000);
    expect(t.stats().pedal).toMatchObject({ changes: 1, blurred: 1 });
  });

  it('ignores repeated identical pedal messages', () => {
    const t = new SoundTracker();
    t.begin();
    t.pedal(true, 100);
    t.pedal(true, 990);
    t.change('C→G', 1000, 1000);
    expect(t.stats().pedal?.blurred).toBe(1);
  });
});

describe('SoundTracker: touch', () => {
  const waltzFeel = { accents: [0], pedal: 'light' as const, text: '' };

  /** `bars` waltz bars: a left-hand note on 1, right-hand chords (3 notes) on 2 and 3. */
  function waltz(t: SoundTracker, bars: number, firm: number, light: number, source: NoteInput['source'] = 'midi'): void {
    let strike = 0;
    for (let b = 0; b < bars; b++) {
      t.noteOn(note({ midi: 36, hand: 'L', pos: 0, strike: strike++, velocity: firm, source }));
      for (const pos of [1, 2]) {
        for (const midi of [60, 64, 67]) t.noteOn(note({ midi, hand: 'R', pos, strike, velocity: light, source }));
        strike++;
      }
    }
  }

  it('means on the accented beats vs the others, and left vs right hand, one strike per chord', () => {
    const t = new SoundTracker(waltzFeel);
    t.begin();
    waltz(t, 4, 96, 60);
    // Vary one note so the keyboard is clearly touch-sensitive.
    t.noteOn(note({ midi: 36, hand: 'L', pos: 0, strike: 100, velocity: 100 }));
    const touch = t.stats().touch;
    expect(touch?.accent).toEqual({ mean: 96.8, sd: 1.6, n: 5 });
    expect(touch?.other).toEqual({ mean: 60, sd: 0, n: 8 });
    expect(touch?.left).toEqual(touch?.accent);
    expect(touch?.right).toEqual(touch?.other);
  });

  it('is not judged without velocity: computer keys and on-screen keys', () => {
    for (const source of ['keyboard', 'screen'] as const) {
      const t = new SoundTracker(waltzFeel);
      t.begin();
      waltz(t, 6, 80, 80, source);
      expect(t.stats().touch).toBeUndefined();
    }
  });

  it('is not judged for a keyboard that sends one fixed velocity', () => {
    const t = new SoundTracker(waltzFeel);
    t.begin();
    waltz(t, 6, 100, 100);
    expect(t.stats().touch).toBeUndefined();
  });

  it(`is not judged on fewer than ${TOUCH_MIN_NOTES} notes`, () => {
    const t = new SoundTracker(waltzFeel);
    t.begin();
    waltz(t, 1, 96, 60);
    t.noteOn(note({ midi: 36, hand: 'L', velocity: 90 }));
    expect(t.stats().touch).toBeUndefined();
  });

  it('with no accent plan every strike is in "other", so its spread is the evenness', () => {
    const t = new SoundTracker({ accents: [], pedal: 'change', text: '' });
    t.begin();
    [60, 62, 64, 66, 68, 70, 72, 74, 60, 62, 64, 66].forEach((velocity, i) => t.noteOn(note({ velocity, strike: i, pos: (i % 8) / 2 })));
    const touch = t.stats().touch;
    expect(touch?.accent).toBeUndefined();
    expect(touch?.other?.n).toBe(12);
    expect(touch?.other?.sd).toBeGreaterThan(0);
  });
});

describe('SoundTracker: note lengths', () => {
  it('held = at least 70% of the written length; short = at most 0.6 of a beat', () => {
    const t = new SoundTracker({ accents: [], length: 'held', pedal: 'change', text: '' });
    t.begin();
    // Written 2 beats (2000 ms) at 1000 ms per beat.
    const play = (midi: Midi, on: number, offAt: number) => {
      t.noteOn(note({ midi, timeMs: on, writtenMs: 2000, source: 'keyboard' }));
      t.noteOff(midi, offAt);
    };
    play(60, 0, 1400); // exactly 70% → held
    play(62, 0, 1399); // just under → neither
    play(64, 0, 600); // exactly 0.6 beat → short
    play(65, 0, 601); // neither
    expect(t.stats().length).toEqual({ notes: 4, held: 1, short: 1 });
  });

  it('a note let go under the pedal rang on: held, never short', () => {
    const t = new SoundTracker({ accents: [], length: 'held', pedal: 'change', text: '' });
    t.begin();
    t.pedal(true, 0);
    t.noteOn(note({ midi: 60, timeMs: 10, writtenMs: 4000 }));
    t.noteOff(60, 200);
    expect(t.stats().length).toEqual({ notes: 1, held: 1, short: 0 });
  });

  it('leaves out notes still held at the end, and has no stats without notes', () => {
    const t = new SoundTracker();
    t.begin();
    expect(t.stats().length).toBeUndefined();
    t.noteOn(note({ midi: 60 }));
    expect(t.stats().length).toBeUndefined();
  });

  it('in a short style only the notes written shorter than a beat are measured', () => {
    const t = new SoundTracker({ accents: [], length: 'short', pedal: 'none', text: '' });
    t.begin();
    t.noteOn(note({ midi: 36, writtenMs: 1500 })); // the bass note
    t.noteOff(36, 1500);
    t.noteOn(note({ midi: 60, writtenMs: 350 }));
    t.noteOff(60, 200);
    expect(t.stats().length).toEqual({ notes: 1, held: 0, short: 1 });
  });
});

// ─── Through the engine ──────────────────────────────────────────────────────

const chart = (): ChordChart => chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C', bpm: 60 });
const WHOLE = arrange(chart(), 'whole');
const WALTZ = arrange(chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C', bpm: 60, beatsPerBar: 3 }), 'waltz');

const on = (midi: Midi, timeMs: number, velocity = 80, source: NoteInput['source'] = 'midi'): NoteInput =>
  ({ type: 'on', midi, velocity, timeMs, source });
const off = (midi: Midi, timeMs: number): NoteInput => ({ type: 'off', midi, velocity: 0, timeMs, source: 'midi' });
const stepMidis = (a: Arrangement, i: number): Midi[] => [...new Set(a.steps[i].notes.map((n) => n.midi))].sort((x, y) => x - y);

function engine(arrangement: Arrangement, over: Partial<EngineConfig> = {}): PracticeEngine {
  return new PracticeEngine({ arrangement, mode: 'wait', hands: 'both', tempoFactor: 1, loop: false, ...over });
}

describe('PracticeEngine: how it sounded', () => {
  it('wait mode: pedal changes are judged at each chord the learner plays', () => {
    const e = engine(WHOLE);
    e.sustain(true, -100); // already down before the start
    e.start(0);
    let t = 1000;
    for (let i = 0; i < 4; i++) {
      const midis = stepMidis(WHOLE, i);
      if (i === 2) e.sustain(false, t); // lift exactly with the third chord …
      midis.forEach((m) => e.input(on(m, t)));
      if (i === 2) e.sustain(true, t + 150); // … and catch it
      midis.forEach((m) => e.input(off(m, t + 900)));
      t += 2000;
    }
    const stats = e.stop(t);
    // Three chord changes (the first chord has none): C→G blurred, G→Am clean, Am→F blurred.
    expect(stats.pedal).toEqual({ changes: 3, clean: 1, blurred: 2, dry: 0, blurredTransitions: [{ key: 'Am→F', count: 1 }, { key: 'C→G', count: 1 }] });
    // Released under the pedal: every note rang on.
    expect(stats.length).toEqual({ notes: 20, held: 20, short: 0 });
  });

  it('play-along: pedal, touch and length are filled for a fully played loop', () => {
    const e = engine(WALTZ, { mode: 'playalong' });
    e.start(0);
    const msPerBeat = 1000;
    for (const step of WALTZ.steps) {
      const due = step.startBeat * msPerBeat;
      const firm = step.startBeat % 3 === 0;
      if (firm && step.startBeat > 0) e.sustain(false, due);
      for (const n of step.notes) e.input(on(n.midi, due + 5, firm ? 100 + (step.startBeat % 2) : 58 + (step.index % 5)));
      if (firm) e.sustain(true, due + 120);
      for (const n of step.notes) e.input(off(n.midi, due + 800));
    }
    const stats = e.stop(WALTZ.totalBeats * msPerBeat + 500);
    expect(stats.accuracy).toBe(1);
    expect(stats.pedal).toMatchObject({ changes: 3, clean: 3, blurred: 0, dry: 0, blurredTransitions: [] });
    expect(stats.touch?.accent?.n).toBe(4);
    expect(stats.touch?.other?.n).toBe(8);
    expect((stats.touch?.accent?.mean ?? 0) - (stats.touch?.other?.mean ?? 0)).toBeGreaterThan(30);
    expect(stats.touch?.left?.n).toBe(4);
    expect(stats.touch?.right?.n).toBe(8);
    expect(stats.length?.notes).toBe(WALTZ.notes.length);
  });

  it('nothing is judged without velocity, and the pedal is left out when it was not used', () => {
    const e = engine(WHOLE);
    e.start(0);
    let t = 500;
    for (let i = 0; i < 4; i++) {
      for (const m of stepMidis(WHOLE, i)) e.input(on(m, t, 80, 'keyboard'));
      for (const m of stepMidis(WHOLE, i)) e.input({ ...off(m, t + 3500), source: 'keyboard' });
      t += 4000;
    }
    const stats = e.stop(t);
    expect(stats.accuracy).toBe(1);
    expect(stats.touch).toBeUndefined();
    expect(stats.pedal).toBeUndefined();
    expect(stats.length).toEqual({ notes: 20, held: 20, short: 0 });
  });

  it('the live state leaves the sound stats out; they never change the score', () => {
    const run = (pedal: boolean): SessionStats => {
      const e = engine(WHOLE);
      if (pedal) e.sustain(true, -1);
      e.start(0);
      stepMidis(WHOLE, 0).forEach((m) => e.input(on(m, 100)));
      stepMidis(WHOLE, 1).forEach((m) => e.input(on(m, 2100)));
      const live = e.getState().stats;
      expect(live.pedal).toBeUndefined();
      expect(live.touch).toBeUndefined();
      expect(live.length).toBeUndefined();
      return e.stop(3000);
    };
    const withPedal = run(true);
    const without = run(false);
    expect(withPedal.pedal?.changes).toBe(1);
    expect(without.pedal).toBeUndefined();
    const core = (s: SessionStats) => ({ ...s, pedal: undefined, touch: undefined, length: undefined });
    expect(core(withPedal)).toEqual(core(without));
  });

  it('pedal changes after the session finished are ignored', () => {
    const e = engine(WHOLE);
    e.start(0);
    e.stop(10);
    expect(() => e.sustain(true, 20)).not.toThrow();
  });
});
