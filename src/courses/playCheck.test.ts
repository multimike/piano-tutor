import { describe, it, expect } from 'vitest';
import type { PlaySpec } from './types';
import { PlayChecker, chordAccepts, playCorrect, playRange, playScore, type PlayInput } from './playCheck';
import { parseChordSymbol } from '../core/theory';

type Src = PlayInput['source'];
let clock = 0;
const on = (c: PlayChecker, midi: number, source: Src = 'midi') => c.input({ type: 'on', midi, timeMs: (clock += 50), source });
const off = (c: PlayChecker, midi: number, source: Src = 'midi') => c.input({ type: 'off', midi, timeMs: (clock += 50), source });
/** Press and release (an on-screen click). */
const tap = (c: PlayChecker, midi: number, source: Src = 'screen') => {
  const r = on(c, midi, source);
  off(c, midi, source);
  return r;
};
const spec = (target: PlaySpec['target'], extra: Partial<PlaySpec> = {}): PlaySpec => ({ prompt: 'Play', target, ...extra });

describe('PlayChecker: simple targets', () => {
  it('any: the first key completes', () => {
    const c = new PlayChecker(spec({ kind: 'any' }));
    expect(c.state()).toMatchObject({ status: 'listening', done: 0, total: 1, misses: 0 });
    expect(on(c, 30)?.status).toBe('done');
    expect(on(c, 31)).toBeNull();
  });

  it('zone: wrong side nudges without a miss', () => {
    const low = new PlayChecker(spec({ kind: 'zone', below: 'C3' }));
    expect(on(low, 60)?.message).toBe('A bit further left');
    expect(on(low, 48, 'keyboard')?.message).toMatch(/A bit further left.*Z/);
    expect(low.state().misses).toBe(0);
    expect(on(low, 47)?.status).toBe('done');
    const high = new PlayChecker(spec({ kind: 'zone', above: 'C5' }));
    expect(on(high, 72)?.message).toBe('A bit further right');
    expect(on(high, 73)?.status).toBe('done');
  });

  it('note: exact needs the octave, any takes the pitch class', () => {
    const exact = new PlayChecker(spec({ kind: 'note', note: 'C4', octave: 'exact' }));
    expect(on(exact, 72)?.status).toBe('miss');
    expect(on(exact, 60)?.status).toBe('done');
    expect(exact.state().misses).toBe(1);
    const any = new PlayChecker(spec({ kind: 'note', note: 'C4' }));
    expect(on(any, 48)?.status).toBe('done');
  });

  it('computer-key input in another octave counts for an exact note; screen input does not', () => {
    const k = new PlayChecker(spec({ kind: 'note', note: 'C4', octave: 'exact' }));
    expect(on(k, 72, 'keyboard')?.status).toBe('done');
    const s = new PlayChecker(spec({ kind: 'note', note: 'C4', octave: 'exact' }));
    expect(on(s, 72, 'screen')?.status).toBe('miss');
  });

  it('pitch with distinct keys: repeats are neutral, progress counts', () => {
    const c = new PlayChecker(spec({ kind: 'pitch', pitch: 'C', distinct: 3 }));
    expect(c.state()).toMatchObject({ done: 0, total: 3 });
    expect(on(c, 60)).toMatchObject({ status: 'progress', done: 1 });
    off(c, 60);
    expect(on(c, 60)?.message).toBe('You found that one — try another C');
    expect(c.state().misses).toBe(0);
    expect(on(c, 62)).toMatchObject({ status: 'miss', message: 'That’s D — we need C.' });
    expect(on(c, 48)).toMatchObject({ done: 2 }); // found keys survive a miss
    expect(on(c, 72)?.status).toBe('done');
  });

  it('interval: the starting key is neutral', () => {
    const c = new PlayChecker(spec({ kind: 'interval', from: 'C4', semitones: 12 }));
    expect(on(c, 60)?.message).toMatch(/starting key/);
    expect(c.state().misses).toBe(0);
    expect(on(c, 72)?.status).toBe('done');
    const k = new PlayChecker(spec({ kind: 'interval', from: 'C4', semitones: 12 }));
    expect(on(k, 60, 'keyboard')?.status).not.toBe('done');
    expect(on(k, 84, 'keyboard')?.status).toBe('done');
    const m3 = new PlayChecker(spec({ kind: 'interval', from: 'D4', semitones: 4 }));
    expect(on(m3, 65)?.status).toBe('miss');
    expect(on(m3, 66)?.status).toBe('done');
  });

  it('higher-lower: against the target, or the nearest instance (ties go higher)', () => {
    const exact = new PlayChecker(spec({ kind: 'note', note: 'G4', octave: 'exact' }, { feedback: 'higher-lower' }));
    expect(on(exact, 79)?.message).toBe('Lower');
    expect(on(exact, 60)?.message).toBe('Higher');
    expect(exact.state().misses).toBe(0);
    const any = new PlayChecker(spec({ kind: 'note', note: 'C4' }, { feedback: 'higher-lower' }));
    expect(on(any, 62)?.message).toBe('Lower'); // nearest C to D4 is C4
    expect(on(any, 70)?.message).toBe('Higher'); // nearest C to B♭4 is C5
    const tie = new PlayChecker(spec({ kind: 'note', note: 'C4' }, { feedback: 'higher-lower' }));
    expect(on(tie, 66)?.message).toBe('Higher'); // F♯4: C4 and C5 are equally near → higher
    expect(on(tie, 66)).toBeNull(); // nothing changed
    const pitch = new PlayChecker(spec({ kind: 'pitch', pitch: 'A' }, { feedback: 'higher-lower' }));
    expect(on(pitch, 67)?.message).toBe('Higher');
    expect(on(pitch, 69)?.status).toBe('done');
  });
});

describe('PlayChecker: chords', () => {
  it('a chord built one note at a time with gaps over 1 s completes', () => {
    const c = new PlayChecker(spec({ kind: 'chord', chord: 'C' }));
    expect(c.input({ type: 'on', midi: 60, timeMs: 0, source: 'screen' })?.status).toBe('progress');
    c.input({ type: 'off', midi: 60, timeMs: 200, source: 'screen' });
    c.input({ type: 'on', midi: 64, timeMs: 1600, source: 'screen' });
    c.input({ type: 'off', midi: 64, timeMs: 1800, source: 'screen' });
    expect(c.input({ type: 'on', midi: 67, timeMs: 3500, source: 'screen' })?.status).toBe('done');
    expect(c.state().misses).toBe(0);
  });

  it('a held MIDI chord completes in any inversion and any octave', () => {
    const c = new PlayChecker(spec({ kind: 'chord', chord: 'Am' }));
    on(c, 64);
    on(c, 69);
    expect(on(c, 72)?.status).toBe('done');
  });

  it('an outside note is a miss with a helpful message, and collection resets', () => {
    const c = new PlayChecker(spec({ kind: 'chord', chord: 'C' }));
    tap(c, 64);
    tap(c, 67);
    const miss = tap(c, 69);
    expect(miss?.status).toBe('miss');
    expect(miss?.message).toBe('That’s A — not in this chord.'); // E G A is not a chord
    // After the reset, C alone is not enough; the whole chord is needed again.
    expect(tap(c, 60)?.status).toBe('progress');
    tap(c, 64);
    expect(tap(c, 67)?.status).toBe('done');
    expect(c.state().misses).toBe(1);
  });

  it('names the wrong chord: "That\'s Am (A C E). C major needs G instead of A."', () => {
    const c = new PlayChecker(spec({ kind: 'chord', chord: 'C' }));
    tap(c, 60);
    tap(c, 64);
    expect(tap(c, 69)?.message).toBe('That’s Am (A C E). C major needs G instead of A.');
    const d = new PlayChecker(spec({ kind: 'chord', chord: 'C' }));
    expect(tap(d, 62)?.message).toBe('That’s D — not in this chord.');
  });

  it('a wrong bass for a slash chord or inversion is a miss with a message', () => {
    const slash = new PlayChecker(spec({ kind: 'chord', chord: 'C/E' }));
    on(slash, 60);
    on(slash, 64);
    const miss = on(slash, 67);
    expect(miss).toMatchObject({ status: 'miss', message: 'Right notes — now put E at the bottom.' });
    on(slash, 52);
    on(slash, 60);
    expect(on(slash, 67)?.status).toBe('done');

    const inv = new PlayChecker(spec({ kind: 'chord', chord: 'C', inversion: 2 }));
    tap(inv, 64);
    tap(inv, 67);
    expect(tap(inv, 72)?.message).toBe('Right notes — now put G at the bottom.');
    tap(inv, 67);
    tap(inv, 72);
    expect(tap(inv, 76)?.status).toBe('done');
  });

  it('C9 is accepted without the 5th (C E B♭ D), and with it', () => {
    expect(chordAccepts(parseChordSymbol('C9')).map((s) => [...s].sort((a, b) => a - b))).toEqual([
      [0, 2, 4, 7, 10],
      [0, 2, 4, 10],
    ]);
    expect(chordAccepts(parseChordSymbol('C'))).toHaveLength(1);
    const c = new PlayChecker(spec({ kind: 'chord', chord: 'C9' }));
    on(c, 48);
    on(c, 64);
    on(c, 70);
    expect(on(c, 74)?.status).toBe('done');
  });

  it('MIDI only: letting go of every key after 2+ notes without a match is a miss', () => {
    const c = new PlayChecker(spec({ kind: 'chord', chord: 'F' }));
    on(c, 65);
    on(c, 69);
    off(c, 65);
    expect(off(c, 69)).toMatchObject({ status: 'miss', message: 'Almost — F major also needs C.' });
    const screen = new PlayChecker(spec({ kind: 'chord', chord: 'F' }));
    tap(screen, 65);
    tap(screen, 69);
    expect(screen.state().misses).toBe(0);
  });
});

describe('PlayChecker: keys and sequences', () => {
  it('keys: all of them, any order; an outside key starts again', () => {
    const c = new PlayChecker(spec({ kind: 'keys', notes: ['F#4', 'G#4', 'A#4'] }));
    expect(c.state()).toMatchObject({ done: 0, total: 3 });
    expect(tap(c, 68)).toMatchObject({ status: 'progress', done: 1 });
    expect(tap(c, 66)).toMatchObject({ done: 2 });
    expect(tap(c, 67)).toMatchObject({ status: 'miss', done: 0, message: 'Not that one — start again' });
    tap(c, 54); // any octave
    tap(c, 56);
    expect(tap(c, 58)?.status).toBe('done');
  });

  it('keys exact: both Cs, MIDI needs the written octaves', () => {
    const c = new PlayChecker(spec({ kind: 'keys', notes: ['C3', 'C4'], octave: 'exact' }));
    on(c, 48);
    expect(on(c, 72)?.status).toBe('miss');
    on(c, 48);
    expect(on(c, 60)?.status).toBe('done');
    const k = new PlayChecker(spec({ kind: 'keys', notes: ['C3', 'C4'], octave: 'exact' }));
    on(k, 60, 'keyboard');
    expect(on(k, 72, 'keyboard')?.status).toBe('done');
  });

  it('sequence: in order; a miss stays on the same item', () => {
    const c = new PlayChecker(spec({ kind: 'sequence', items: [{ note: 'C4' }, { note: 'D4' }, { note: 'E4' }] }));
    expect(c.state()).toMatchObject({ done: 0, total: 3 });
    expect(tap(c, 60)).toMatchObject({ status: 'progress', done: 1 });
    expect(tap(c, 64)).toMatchObject({ status: 'miss', done: 1, misses: 1 });
    expect(tap(c, 62)).toMatchObject({ done: 2 });
    expect(tap(c, 64)?.status).toBe('done');
  });

  it('sequence of chords: a note held across the change still counts', () => {
    const c = new PlayChecker(spec({ kind: 'sequence', items: [{ chord: 'C' }, { chord: 'Am' }] }));
    on(c, 60);
    on(c, 64);
    expect(on(c, 67)).toMatchObject({ status: 'progress', done: 1 });
    off(c, 67); // keep C and E down, add A
    expect(on(c, 57)?.status).toBe('done');
  });

  it('sequence of dyads (boogie left hand)', () => {
    const c = new PlayChecker(spec({ kind: 'sequence', items: [{ notes: ['C2', 'G2'] }, { notes: ['C2', 'A2'] }], octave: 'exact' }));
    on(c, 36);
    expect(on(c, 43)?.done).toBe(1);
    off(c, 43);
    expect(on(c, 45)?.status).toBe('done');
  });
});

describe('answerKeys, playScore, playRange', () => {
  it('answerKeys lights only the current item, inside the range', () => {
    const chord = new PlayChecker(spec({ kind: 'chord', chord: 'C' }));
    expect(chord.answerKeys(48, 83)).toEqual([60, 64, 67]);
    const inv = new PlayChecker(spec({ kind: 'chord', chord: 'C/E' }));
    expect(inv.answerKeys(48, 83)).toEqual([64, 67, 72]);
    expect(new PlayChecker(spec({ kind: 'chord', chord: 'Am' })).answerKeys(48, 83)).toEqual([57, 60, 64]);
    const seq = new PlayChecker(spec({ kind: 'sequence', items: [{ note: 'C4' }, { note: 'D4' }] }));
    expect(seq.answerKeys(48, 71)).toEqual([60]);
    tap(seq, 60);
    expect(seq.answerKeys(48, 71)).toEqual([62]);
    tap(seq, 62);
    expect(seq.answerKeys(48, 71)).toEqual([]);
    const pitch = new PlayChecker(spec({ kind: 'pitch', pitch: 'C', distinct: 2 }));
    expect(pitch.answerKeys(48, 72)).toEqual([60, 72]);
    tap(pitch, 60);
    expect(pitch.answerKeys(48, 72)).toEqual([72]);
    const keys = new PlayChecker(spec({ kind: 'keys', notes: ['C#4', 'D#4'] }));
    tap(keys, 61);
    expect(keys.answerKeys(48, 72)).toEqual([63]);
    const low = new PlayChecker(spec({ kind: 'zone', below: 'C3' }));
    const lit = low.answerKeys(36, 60);
    expect(lit).toHaveLength(1);
    expect(lit[0]).toBeLessThan(48);
    const exact = new PlayChecker(spec({ kind: 'note', note: 'C6', octave: 'exact' }));
    expect(exact.answerKeys(48, 72)).toEqual([72]);
    const c9 = new PlayChecker(spec({ kind: 'chord', chord: 'C9' }));
    expect(c9.answerKeys(36, 84)).toEqual([60, 64, 70, 74]);
  });

  it('reset starts over', () => {
    const c = new PlayChecker(spec({ kind: 'sequence', items: [{ note: 'C4' }, { note: 'D4' }] }));
    tap(c, 60);
    tap(c, 61);
    c.reset();
    expect(c.state()).toEqual({ status: 'listening', done: 0, total: 2, misses: 0, retries: 0 });
  });

  it('playScore and playCorrect', () => {
    expect(playScore(5, false, 'lit')).toBe(1);
    expect(playScore(0, true, 'hint')).toBe(0.5);
    expect(playScore(0, false, 'hint')).toBe(1);
    expect(playScore(2, false, undefined)).toBe(0.7);
    expect(playScore(3, false, 'none')).toBe(0.4);
    expect(playCorrect(true, 1, false)).toBe(true);
    expect(playCorrect(true, 2, false)).toBe(false);
    expect(playCorrect(true, 0, true)).toBe(false);
    expect(playCorrect(false, 0, false)).toBe(false);
  });

  it('playRange: given range, else target ±7 snapped to C…B, 1 to 2/3 octaves, inside C2–C7', () => {
    expect(playRange(spec({ kind: 'any' }, { range: ['C2', 'C4'] }), true)).toEqual([36, 60]);
    expect(playRange(spec({ kind: 'note', note: 'C4' }), false)).toEqual([48, 71]);
    expect(playRange(spec({ kind: 'chord', chord: 'C' }), false)).toEqual([48, 83]);
    expect(playRange(spec({ kind: 'chord', chord: 'C' }), true)).toEqual([48, 72]);
    const low = playRange(spec({ kind: 'zone', below: 'C3' }), true);
    expect(low[0]).toBe(36);
    expect(low[0]).toBeLessThan(48);
    const high = playRange(spec({ kind: 'zone', above: 'C5' }), true);
    expect(high[1]).toBeGreaterThan(72);
    expect(high[1] - high[0]).toBeLessThanOrEqual(24);
    const wide = playRange(spec({ kind: 'sequence', items: [{ note: 'C2' }, { note: 'C6' }] }), false);
    expect(wide[1] - wide[0]).toBeLessThanOrEqual(36);
    expect(wide[0]).toBeGreaterThanOrEqual(36);
    for (const narrow of [true, false]) {
      const [lo, hi] = playRange(spec({ kind: 'pitch', pitch: 'C', distinct: 3 }), narrow);
      expect(hi - lo).toBeGreaterThanOrEqual(11);
      expect(hi - lo).toBeLessThanOrEqual(narrow ? 24 : 36);
      expect(lo % 12).toBe(0);
    }
  });
});

describe('a keyboard under 61 keys', () => {
  const K37 = [48, 84] as const; // C3–C6
  const K61 = [36, 96] as const;

  it('a written note the keyboard does not have is judged by pitch class; one it has stays exact', () => {
    const low = new PlayChecker(spec({ kind: 'note', note: 'C2', octave: 'exact' }), K37);
    expect(on(low, 48)?.status).toBe('done');
    const onKeys = new PlayChecker(spec({ kind: 'note', note: 'C4', octave: 'exact' }), K37);
    expect(on(onKeys, 72)?.status).toBe('miss');
    expect(on(onKeys, 60)?.status).toBe('done');
  });

  it('61 keys and up: unchanged (C2 needs C2)', () => {
    const c = new PlayChecker(spec({ kind: 'note', note: 'C2', octave: 'exact' }), K61);
    expect(on(c, 48)?.status).toBe('miss');
    expect(on(c, 36)?.status).toBe('done');
  });

  it('a boogie bass sequence (C2 G2, C2 A2) works an octave up', () => {
    const c = new PlayChecker(spec({ kind: 'sequence', items: [{ notes: ['C2', 'G2'] }, { notes: ['C2', 'A2'] }], octave: 'exact' }), K37);
    on(c, 48); on(c, 55); off(c, 48); off(c, 55);
    on(c, 48);
    expect(on(c, 57)?.status).toBe('done');
    expect(c.state().misses).toBe(0);
  });

  it('"a low key" below C3 means the bottom octave of a keyboard that starts at C3', () => {
    const low = new PlayChecker(spec({ kind: 'zone', below: 'C3' }), K37);
    expect(on(low, 60)?.message).toBe('A bit further left');
    expect(on(low, 50)?.status).toBe('done');
    const big = new PlayChecker(spec({ kind: 'zone', below: 'C3' }), K61);
    expect(on(big, 50)?.message).toBe('A bit further left');
  });
});
