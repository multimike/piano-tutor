import { describe, it, expect } from 'vitest';
import type { GeneratedQuiz, QuizSpec, SoundSpec } from './types';
import { generateQuiz, generatorSignature, seedOf } from './generators';
import { soundNotes } from './sound';
import { diagramView } from './diagram';
import { hasStyle } from '../core/patterns';
import { fnv1a32 } from '../core/hash';

const GENS: GeneratedQuiz[] = [
  { gen: 'high-low' },
  { gen: 'up-down' },
  { gen: 'same-different' },
  { gen: 'major-minor' },
  { gen: 'major-minor', roots: ['F#', 'Bb'] },
  { gen: 'interval', semitones: [3, 4, 7, 12] },
  { gen: 'interval', semitones: [1, 2, 3, 4, 5, 7, 12] },
  { gen: 'interval', semitones: [4] },
  { gen: 'note-name' },
  { gen: 'note-name', from: 'C4', to: 'E4' },
  { gen: 'note-name', from: 'C3', to: 'B4', whiteOnly: false },
  { gen: 'chord-function', key: 'C', numerals: ['I', 'IV', 'V'] },
  { gen: 'chord-function', key: 'G', numerals: ['I', 'IV', 'V', 'vi'] },
  { gen: 'style', styleIds: ['whole', 'half', 'pulse'] },
  { gen: 'style', styleIds: ['waltz', 'pulse'] },
  { gen: 'swing-or-straight' },
  { gen: 'cadence' },
];

/** Sounds whose styles exist in this build (new styles may land separately). */
function playable(sound: SoundSpec): boolean {
  if (sound.kind === 'groove') return hasStyle(sound.styleId);
  if (sound.kind === 'sequence') return sound.parts.every((p) => p.kind !== 'groove' || hasStyle(p.styleId));
  return true;
}

function checkSpec(q: QuizSpec): void {
  expect(q.question.length).toBeGreaterThan(5);
  expect(q.options.length).toBeGreaterThanOrEqual(2);
  expect(q.options.length).toBeLessThanOrEqual(5);
  expect(new Set(q.options).size).toBe(q.options.length);
  expect(Number.isInteger(q.answer)).toBe(true);
  expect(q.answer).toBeGreaterThanOrEqual(0);
  expect(q.answer).toBeLessThan(q.options.length);
  expect(q.explain.trim().length).toBeGreaterThan(5);
  expect(q.explain.trim()).toMatch(/[.!]$/);
  // One plain sentence.
  expect(q.explain.trim().slice(0, -1)).not.toMatch(/[.!?] [A-Z]/);
  for (const s of [q.sound, ...(q.refs ?? []).map((r) => r.sound)]) {
    if (s && playable(s)) expect(soundNotes(s, () => undefined).notes.length).toBeGreaterThan(0);
  }
  if (q.diagram) {
    const v = diagramView(q.diagram);
    expect([0, 2, 4, 5, 7, 9, 11]).toContain(v.lo % 12);
    expect([0, 2, 4, 5, 7, 9, 11]).toContain(v.hi % 12);
    expect(v.marked).toHaveLength(1);
    expect(v.annotations[v.marked[0]]).toBeTruthy();
  }
}

describe('generateQuiz', () => {
  for (const g of GENS) {
    it(`${generatorSignature(g)}: 50 seeds give valid questions`, () => {
      const answers = new Set<number>();
      for (let seed = 1; seed <= 50; seed++) {
        const q = generateQuiz(g, seedOf(`seed-${seed}`));
        checkSpec(q);
        answers.add(q.answer);
      }
      // Answers vary across seeds (no generator is stuck on one answer).
      expect(answers.size).toBeGreaterThan(1);
    });
  }

  it('is deterministic for a seed', () => {
    for (const g of GENS) expect(generateQuiz(g, 1234)).toEqual(generateQuiz(g, 1234));
  });

  it('high-low notes are in C3..C6 and 5–19 half steps apart', () => {
    for (let seed = 0; seed < 50; seed++) {
      const q = generateQuiz({ gen: 'high-low' }, seed);
      const { notes } = soundNotes(q.sound!, () => undefined);
      const [a, b] = notes.map((x) => x.midi);
      expect(Math.min(a, b)).toBeGreaterThanOrEqual(48);
      expect(Math.max(a, b)).toBeLessThanOrEqual(84);
      expect(Math.abs(a - b)).toBeGreaterThanOrEqual(5);
      expect(Math.abs(a - b)).toBeLessThanOrEqual(19);
      expect(q.answer).toBe(b > a ? 0 : 1);
    }
  });

  it('interval options are the listed sizes; the sound matches the answer', () => {
    for (let seed = 0; seed < 30; seed++) {
      const q = generateQuiz({ gen: 'interval', semitones: [3, 4, 7, 12] }, seed);
      expect(q.options).toEqual(['Minor 3rd', 'Major 3rd', '5th', 'Octave']);
      const first = q.sound!.kind === 'sequence' ? q.sound!.parts[0] : q.sound!;
      if (first.kind !== 'notes') throw new Error('expected notes');
      const [lo, hi] = soundNotes(first, () => undefined).notes.map((x) => x.midi);
      expect(hi - lo).toBe([3, 4, 7, 12][q.answer]);
    }
  });

  it('chord-function includes one "Hear" ref per numeral and plays I first', () => {
    const q = generateQuiz({ gen: 'chord-function', key: 'G', numerals: ['I', 'IV', 'V', 'vi'] }, 7);
    expect(q.question).toBe('After the home chord, which chord is this?');
    expect(q.options).toEqual(['I (home)', 'IV', 'V', 'vi']);
    expect(q.refs?.map((r) => r.label)).toEqual(['Hear I', 'Hear IV', 'Hear V', 'Hear vi']);
    expect(q.refs?.[1].sound).toEqual({ kind: 'chords', chords: ['C'] });
    expect(q.sound).toMatchObject({ kind: 'chords', chords: ['G', expect.any(String)], beats: 2 });
  });

  it('note-name marks one key without giving its name away', () => {
    const q = generateQuiz({ gen: 'note-name' }, 3);
    expect(q.sound).toBeUndefined();
    expect(q.options).toHaveLength(4);
    expect(q.diagram?.labels).toBe('none');
    expect(q.diagram?.keys?.[0].label).toBe('?');
    const answer = q.options[q.answer];
    const v = diagramView(q.diagram!);
    expect('CDEFGAB'['CDEFGAB'.indexOf(answer)]).toBe(answer);
    expect([0, 2, 4, 5, 7, 9, 11][['C', 'D', 'E', 'F', 'G', 'A', 'B'].indexOf(answer)]).toBe(v.marked[0] % 12);
  });

  it('swing-or-straight and style use grooves in C', () => {
    const q = generateQuiz({ gen: 'swing-or-straight' }, 5);
    expect(q.sound).toMatchObject({ kind: 'groove', styleId: q.answer === 0 ? 'shuffle' : 'pop8', bars: 2 });
    const s = generateQuiz({ gen: 'style', styleIds: ['whole', 'pulse'] }, 5);
    expect(s.options).toEqual(['Whole notes', 'Ballad pulse']);
    expect(s.sound).toMatchObject({ kind: 'groove', styleId: ['whole', 'pulse'][s.answer], bars: 2 });
  });

  it('cadence labels are fixed', () => {
    const q = generateQuiz({ gen: 'cadence' }, 11);
    expect(q.options).toEqual(['Finished (V–I)', 'Amen (IV–I)', 'Unfinished (I–V)']);
  });
});

describe('seedOf / generatorSignature', () => {
  it('seedOf is fnv1a32', () => {
    expect(seedOf('abc')).toBe(fnv1a32('abc'));
  });

  it('signature ignores key order and undefined fields; the seed is optional', () => {
    const a: GeneratedQuiz = { gen: 'note-name', from: 'C4', to: 'E4' };
    const b: GeneratedQuiz = { to: 'E4', gen: 'note-name', from: 'C4', whiteOnly: undefined } as GeneratedQuiz;
    expect(generatorSignature(a)).toBe(generatorSignature(b));
    expect(generatorSignature(a, 5)).not.toBe(generatorSignature(a, 6));
    expect(generatorSignature(a)).not.toBe(generatorSignature({ gen: 'note-name' }));
  });
});
