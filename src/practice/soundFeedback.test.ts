import { describe, expect, it } from 'vitest';
import type { LengthStats, PedalStats, SessionStats, TouchGroup, TouchStats } from '../core/types';
import { accentWords, encouragement, newSongProgress, nextStage, soundFeedback, touchDetail } from './coach';

function stats(p: Partial<SessionStats> = {}): SessionStats {
  return {
    stepsTotal: 24, stepsHit: 20, wrongNotes: 1, timingErrorsMs: [150, 160, 170, 180], transitions: [],
    accuracy: 20 / 24, velocityStdDev: 5, durationMs: 120000, ...p,
  };
}
const g = (mean: number, sd = 4, n = 8): TouchGroup => ({ mean, sd, n });
const pedal = (clean: number, blurred: number, dry: number, keys: string[] = []): PedalStats => ({
  changes: clean + blurred + dry, clean, blurred, dry,
  blurredTransitions: keys.map((key, i) => ({ key, count: keys.length - i })),
});
const touch = (t: TouchStats): TouchStats => t;
const len = (notes: number, held: number, short: number): LengthStats => ({ notes, held, short });

describe('accentWords', () => {
  it('names the leaning beats and the rest in plain words', () => {
    expect(accentWords([0], 3)).toEqual({ lead: 'beat 1', rest: 'beats 2 and 3' });
    expect(accentWords([0, 2], 4)).toEqual({ lead: 'beats 1 and 3', rest: 'beats 2 and 4' });
    expect(accentWords([0], 4)).toEqual({ lead: 'beat 1', rest: 'the other beats' });
    expect(accentWords([0, 1, 2, 3], 4)).toEqual({ lead: 'the beats', rest: 'the off-beats' });
    expect(accentWords([0, 3.5], 4)).toEqual({ lead: 'the leaning notes', rest: 'the other notes' });
  });
});

describe('soundFeedback', () => {
  it('says nothing when there is nothing to say', () => {
    expect(soundFeedback(stats(), 'waltz')).toEqual([]);
    expect(soundFeedback(stats(), 'reference')).toEqual([]);
    expect(soundFeedback(stats(), undefined)).toEqual([]);
    // An old session (velocityStdDev only) gets no touch line either.
    expect(soundFeedback(stats({ velocityStdDev: 2 }), 'broken')).toEqual([]);
  });

  it('good: clean pedal and a bar led by beat 1', () => {
    const s = stats({ pedal: pedal(8, 0, 0), touch: touch({ accent: g(92), other: g(64) }) });
    expect(soundFeedback(s, 'pulse')).toEqual(['Pedal: all 8 changes clean (nice).', 'Touch: beats 1 and 3 led the bar (nice).']);
    expect(soundFeedback(stats({ touch: touch({ accent: g(92), other: g(64) }) }), 'waltz')).toEqual(['Touch: beat 1 led the bar (nice).']);
  });

  it('blurred: counts the clean changes and names the change that blurred most', () => {
    const s = stats({ pedal: pedal(6, 2, 0, ['G→Am']) });
    expect(soundFeedback(s, 'broken')).toEqual(['Pedal: 6 of 8 changes clean. G→Am blurred — lift just as you play the new chord.']);
  });

  it('too even: the other beats were as loud as beat 1', () => {
    const s = stats({ touch: touch({ accent: g(72), other: g(70), left: g(72), right: g(70) }) });
    expect(soundFeedback(s, 'waltz')).toEqual(['Touch: beats 2 and 3 were as loud as beat 1 — try them lighter.']);
    expect(soundFeedback(stats({ touch: touch({ accent: g(70), other: g(71) }) }), 'pop8')).toEqual([
      'Touch: the off-beats were as loud as the beats — try them lighter.',
    ]);
  });

  it('at most two lines, a tip before praise, pedal before touch before length', () => {
    const s = stats({
      pedal: pedal(4, 0, 0),
      touch: touch({ accent: g(70), other: g(70) }),
      length: len(40, 10, 0),
    });
    expect(soundFeedback(s, 'pulse')).toEqual([
      'Touch: beats 2 and 4 were as loud as beats 1 and 3 — try them lighter.',
      'Length: some notes were let go early — hold them (or use the pedal) so the chords ring.',
    ]);
  });

  it('even touch is praised where even is the goal, and only there', () => {
    const even = stats({ touch: touch({ other: g(70, 5, 30) }) });
    expect(soundFeedback(even, 'broken')).toEqual(['Touch: lovely and even.']);
    expect(soundFeedback(even, 'arpeggio')).toEqual(['Touch: lovely and even.']);
    expect(soundFeedback(even, 'waltz')).toEqual([]); // no accent strikes to compare: nothing to say
    const bumpy = stats({ touch: touch({ other: g(70, 16, 30) }) });
    expect(soundFeedback(bumpy, 'broken')).toEqual(['Touch: a few notes jumped out — aim for the same gentle weight on each.']);
    expect(soundFeedback(stats({ touch: touch({ other: g(70, 10, 30) }) }), 'broken')).toEqual([]);
  });

  it('bass under the chords, where the style asks for it', () => {
    const led = stats({ touch: touch({ left: g(90), right: g(66) }) });
    expect(soundFeedback(led, 'boogie-shuffle')).toEqual(['Touch: the bass sat firmly under the chords (nice).']);
    const flat = stats({ touch: touch({ left: g(70), right: g(70) }) });
    expect(soundFeedback(flat, 'boogie-shuffle')).toEqual(['Touch: the right hand was as loud as the bass — let the left hand lead a little.']);
    expect(soundFeedback(flat, 'pulse')).toEqual([]); // pulse has no balance goal
  });

  it('too few strikes in a group: no touch verdict', () => {
    expect(soundFeedback(stats({ touch: touch({ accent: g(70, 3, 3), other: g(70) }) }), 'waltz')).toEqual([]);
  });

  it('a style that wants no pedal: a gentle note when it was used', () => {
    expect(soundFeedback(stats({ pedal: pedal(3, 1, 0, ['C→G']) }), 'reggae')).toEqual([
      'Pedal: this pattern sounds best without the pedal — the gaps between the chords are the groove.',
    ]);
    expect(soundFeedback(stats({ pedal: pedal(0, 0, 4) }), 'reggae')).toEqual([]);
  });

  it('dry changes in a pedal style, and plain counts otherwise', () => {
    expect(soundFeedback(stats({ pedal: pedal(2, 0, 4) }), 'broken')).toEqual([
      'Pedal: 2 of 6 changes clean. On the others the new chord had no pedal — press it again right after you play.',
    ]);
    expect(soundFeedback(stats({ pedal: pedal(5, 0, 1) }), 'broken')).toEqual(['Pedal: 5 of 6 changes clean.']);
    // Pedal pressed, but no chord change measured yet.
    expect(soundFeedback(stats({ pedal: pedal(0, 0, 0) }), 'broken')).toEqual([]);
  });

  it('an imported part only gets the pedal line', () => {
    const s = stats({ pedal: pedal(3, 1, 0, ['F→C']), touch: touch({ other: g(70, 2, 30) }), length: len(40, 2, 0) });
    expect(soundFeedback(s, 'reference')).toEqual(['Pedal: 3 of 4 changes clean. F→C blurred — lift just as you play the new chord.']);
  });

  it('note length follows the style: held for a ballad, short for reggae', () => {
    expect(soundFeedback(stats({ length: len(40, 38, 0) }), 'broken')).toEqual(['Length: the notes rang for their full length.']);
    expect(soundFeedback(stats({ length: len(40, 30, 0) }), 'broken')).toEqual([]);
    expect(soundFeedback(stats({ length: len(16, 16, 15) }), 'reggae')).toEqual(['Length: short and crisp — just right.']);
    expect(soundFeedback(stats({ length: len(16, 16, 4) }), 'reggae')).toEqual(['Length: the chords rang a little long — let go quickly, short and crisp.']);
    expect(soundFeedback(stats({ length: len(40, 2, 0) }), 'waltz')).toEqual([]); // waltz asks for no particular length
    expect(soundFeedback(stats({ length: len(4, 0, 0) }), 'broken')).toEqual([]); // too few notes to say
  });

  it('never shames', () => {
    const worst = stats({ pedal: pedal(0, 9, 0, ['C→G']), touch: touch({ accent: g(40), other: g(90) }), length: len(60, 0, 0) });
    for (const id of ['waltz', 'pulse', 'broken', 'reggae', 'boogie-walk']) {
      for (const line of soundFeedback(worst, id)) expect(line).not.toMatch(/wrong|bad|poor|fail|sloppy|mistake|too loud|careless/i);
    }
  });
});

describe('encouragement: touch that fits the style', () => {
  const progress = newSongProgress('song', 0);

  it('no blanket "even touch" praise from the overall spread any more', () => {
    const s = stats({ velocityStdDev: 2 });
    for (const id of [undefined, 'waltz', 'broken', 'reference']) expect(encouragement(s, progress, id)).not.toMatch(/even touch/i);
  });

  it('even touch is still praised where even is the goal', () => {
    const s = stats({ touch: touch({ other: g(70, 4, 30) }) });
    expect(touchDetail(s, 'broken')).toBe('Lovely even touch, too.');
    expect(encouragement(s, progress, 'broken')).toMatch(/Lovely even touch, too\.$/);
    expect(encouragement(s, progress, 'waltz')).not.toMatch(/even touch/i);
  });

  it('a waltz is praised for a firm beat 1, not for being even', () => {
    const s = stats({ touch: touch({ accent: g(96), other: g(60) }) });
    expect(touchDetail(s, 'waltz')).toBe('Beat 1 led the bar — just the feel for this pattern.');
    expect(encouragement(s, progress, 'waltz')).toMatch(/Beat 1 led the bar/);
  });

  it('never criticises touch in the one-liner, and stays quiet when touch was not judged', () => {
    expect(touchDetail(stats({ touch: touch({ accent: g(70), other: g(70) }) }), 'waltz')).toBeNull();
    expect(touchDetail(stats(), 'waltz')).toBeNull();
    expect(touchDetail(stats({ touch: touch({ other: g(70, 4, 30) }) }), undefined)).toBeNull();
  });
});

describe('stages are not gated on pedal or touch', () => {
  it('a blurred, flat session advances exactly like a clean one', () => {
    const base = {
      id: 's', songId: 'song', styleId: 'waltz', mode: 'wait' as const, handsMode: 'both' as const, tempoFactor: 0.7,
      guideLevel: 0 as const, startedAt: new Date(2026, 10, 10).toISOString(),
    };
    const good = stats({ stepsHit: 23, accuracy: 23 / 24 });
    const rough = { ...good, pedal: pedal(0, 9, 0, ['C→G']), touch: touch({ accent: g(60), other: g(90) }), length: len(60, 0, 0) };
    expect(nextStage('chords', { ...base, stats: good })).toBe('pattern');
    expect(nextStage('chords', { ...base, stats: rough })).toBe('pattern');
  });
});
