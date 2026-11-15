/**
 * Generated quiz questions (drills and drill recap cards). Deterministic: the same generator and
 * seed always give the same question. Pure; no lights (diagrams use the static colour layer only).
 */
import type { KeyName } from '../core/types';
import { INTERVAL_NAMES, chordSymbol, keyToPc, noteName, parseNoteName, pc, romanToChord } from '../core/theory';
import { getStyle, hasStyle } from '../core/patterns';
import { fnv1a32 } from '../core/hash';
import { mulberry32 } from '../practice/memoryGame';
import type { GeneratedQuiz, QuizSpec, RefSound, SoundSpec } from './types';

/** Seed for a generated question from any text (lesson + step + attempt + round, card key + date…). */
export function seedOf(text: string): number {
  return fnv1a32(text);
}

type Rng = () => number;

const int = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))];

function shuffled<T>(rng: Rng, xs: readonly T[]): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** White keys C3..C6 as MIDI numbers. */
const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const WHITE_KEYS: number[] = [];
for (let m = 48; m <= 84; m++) if (WHITE_PCS.includes(pc(m))) WHITE_KEYS.push(m);

const n = (midi: number): string => noteName(midi, 'C');

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function firstSentence(text: string): string {
  const i = text.indexOf('. ');
  const s = i >= 0 ? text.slice(0, i) : text.replace(/\.$/, '');
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** Pretty accidentals for learner text: 'Bb' → 'B♭'. */
function pretty(s: string): string {
  return s.replace(/([A-G])#/g, '$1♯').replace(/([A-G])b/g, '$1♭');
}

// ─── Generators ─────────────────────────────────────────────────────────────

function highLow(rng: Rng): QuizSpec {
  const d = int(rng, 5, 19);
  const up = rng() < 0.5;
  const a = up ? int(rng, 48, 84 - d) : int(rng, 48 + d, 84);
  const b = up ? a + d : a - d;
  return {
    question: 'Listen to the two notes. Is the second one higher or lower than the first?',
    options: ['Higher', 'Lower'],
    answer: up ? 0 : 1,
    explain: up
      ? 'The second note was higher — further to the right on the keyboard.'
      : 'The second note was lower — further to the left on the keyboard.',
    sound: { kind: 'notes', notes: [n(a), n(b)], beats: 1.5 },
    shuffle: false,
  };
}

const UP_DOWN_OPTIONS = ['Going up', 'Going down', 'Up, then down', 'Down, then up'];

function upDown(rng: Rng): QuizSpec {
  const len = int(rng, 3, 4);
  const shape = int(rng, 0, 3);
  const steps: number[] =
    shape === 0
      ? Array.from({ length: len }, (_, i) => i)
      : shape === 1
        ? Array.from({ length: len }, (_, i) => -i)
        : shape === 2
          ? len === 3 ? [0, 1, 0] : [0, 1, 2, 1]
          : len === 3 ? [0, -1, 0] : [0, -1, -2, -1];
  const lo = Math.min(...steps);
  const hi = Math.max(...steps);
  // Start inside C4..C5 so the tune sits in the middle of the keyboard.
  const c4 = WHITE_KEYS.indexOf(60);
  const start = int(rng, Math.max(c4 - lo, 0), Math.min(c4 + 7 - hi, WHITE_KEYS.length - 1 - hi));
  const notes = steps.map((s) => n(WHITE_KEYS[start + s]));
  const explain = [
    'Each note was higher than the one before, so the tune goes up.',
    'Each note was lower than the one before, so the tune goes down.',
    'The tune climbed and then came back down.',
    'The tune dipped down and then came back up.',
  ][shape];
  return { question: 'Which way does the tune go?', options: UP_DOWN_OPTIONS, answer: shape, explain, sound: { kind: 'notes', notes }, shuffle: false };
}

function sameDifferent(rng: Rng): QuizSpec {
  const c4 = WHITE_KEYS.indexOf(60);
  const first: number[] = [int(rng, c4, c4 + 4)];
  for (let i = 1; i < 3; i++) {
    let next = first[i - 1] + pick(rng, [-2, -1, 1, 2]);
    next = Math.max(c4 - 2, Math.min(c4 + 7, next));
    first.push(next);
  }
  const different = rng() < 0.5;
  const second = [...first];
  if (different) {
    const i = int(rng, 1, 2);
    const moves = shuffled(rng, [-2, -1, 1, 2]);
    for (const mv of moves) {
      const x = second[i] + mv;
      if (x >= 0 && x < WHITE_KEYS.length && x !== first[i]) {
        second[i] = x;
        break;
      }
    }
  }
  const toNames = (xs: number[]): string[] => xs.map((x) => n(WHITE_KEYS[x]));
  return {
    question: 'Listen to the two short tunes. Are they the same or different?',
    options: ['Same', 'Different'],
    answer: different ? 1 : 0,
    explain: different ? 'One note moved in the second tune, so they were different.' : 'Both tunes had exactly the same notes.',
    sound: { kind: 'sequence', parts: [{ kind: 'notes', notes: toNames(first) }, { kind: 'notes', notes: toNames(second) }], gapBeats: 1 },
    shuffle: false,
  };
}

function majorMinor(rng: Rng, roots: string[] | undefined): QuizSpec {
  const pool = roots && roots.length ? roots : ['C', 'D', 'E', 'F', 'G', 'A'];
  const root = pick(rng, pool);
  const minor = rng() < 0.5;
  const symbol = `${root}${minor ? 'm' : ''}`;
  const name = pretty(root);
  return {
    question: 'Is this chord major or minor?',
    options: ['Major (bright)', 'Minor (darker)'],
    answer: minor ? 1 : 0,
    explain: minor
      ? `${name} minor sounds darker — its middle note is only 3 half steps above the root.`
      : `${name} major sounds bright — its middle note is 4 half steps above the root.`,
    sound: { kind: 'sequence', parts: [{ kind: 'chords', chords: [symbol] }, { kind: 'chords', chords: [symbol], broken: true }] },
    shuffle: false,
  };
}

const INTERVAL_DEFAULTS = [3, 4, 5, 7, 12];

function interval(rng: Rng, semitones: number[]): QuizSpec {
  let sizes = [...new Set(semitones.filter((s) => Number.isInteger(s) && s >= 1 && s <= 12))].sort((a, b) => a - b);
  for (const d of INTERVAL_DEFAULTS) if (sizes.length < 2 && !sizes.includes(d)) sizes.push(d);
  sizes.sort((a, b) => a - b);
  const answerSize = pick(rng, sizes);
  if (sizes.length > 5) {
    const others = shuffled(rng, sizes.filter((s) => s !== answerSize)).slice(0, 4);
    sizes = [answerSize, ...others].sort((a, b) => a - b);
  }
  const base = pick(rng, [60, 62, 64, 65, 67]);
  const top = base + answerSize;
  const name = INTERVAL_NAMES[answerSize].name;
  return {
    question: 'How far apart are the two notes?',
    options: sizes.map((s) => capitalise(INTERVAL_NAMES[s].name)),
    answer: sizes.indexOf(answerSize),
    explain: answerSize === 12 ? 'They were 12 half steps apart — an octave.' : `They were ${answerSize} half step${answerSize > 1 ? 's' : ''} apart — ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}.`,
    sound: { kind: 'sequence', parts: [{ kind: 'notes', notes: [n(base), n(top)] }, { kind: 'notes', notes: [n(base), n(top)], together: true }] },
    shuffle: false,
  };
}

const NAME_EXPLAIN: Record<string, string> = {
  C: 'C is the white key just left of the two black keys.',
  D: 'D is the white key between the two black keys.',
  E: 'E is the white key just right of the two black keys.',
  F: 'F is the white key just left of the three black keys.',
  G: 'G is the first white key inside the group of three black keys.',
  A: 'A is the second white key inside the group of three black keys.',
  B: 'B is the white key just right of the three black keys.',
};
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const BLACK_NAMES: Record<number, string> = { 1: 'C♯/D♭', 3: 'D♯/E♭', 6: 'F♯/G♭', 8: 'G♯/A♭', 10: 'A♯/B♭' };

function keyLabel(p: number): string {
  return BLACK_NAMES[p] ?? LETTERS[WHITE_PCS.indexOf(p)];
}

function noteNameQuiz(rng: Rng, from: string | undefined, to: string | undefined, whiteOnly: boolean): QuizSpec {
  let lo = parseNoteName(from ?? 'C4');
  let hi = parseNoteName(to ?? 'B4');
  if (lo > hi) [lo, hi] = [hi, lo];
  const keys: number[] = [];
  for (let m = lo; m <= hi; m++) if (!whiteOnly || WHITE_PCS.includes(pc(m))) keys.push(m);
  if (!keys.length) keys.push(60);
  const target = pick(rng, keys);
  const answer = keyLabel(pc(target));
  const pool = (whiteOnly ? WHITE_PCS : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]).map(keyLabel).filter((l) => l !== answer);
  const options = shuffled(rng, [answer, ...shuffled(rng, pool).slice(0, 3)]);
  const black = !WHITE_PCS.includes(pc(target));
  const letter = LETTERS[WHITE_PCS.indexOf(pc(target - 1))];
  // Diagram ends must be white keys.
  const dLo = WHITE_PCS.includes(pc(lo)) ? lo : lo - 1;
  const dHi = WHITE_PCS.includes(pc(hi)) ? hi : hi + 1;
  return {
    question: 'What is the name of the marked key?',
    options,
    answer: options.indexOf(answer),
    explain: black ? `${answer} is the black key just right of ${letter}.` : NAME_EXPLAIN[answer],
    diagram: { from: n(dLo), to: n(dHi), keys: [{ note: n(target), label: '?' }], labels: 'none' },
    shuffle: false,
  };
}

const FUNCTION_WORDS: Record<string, string> = {
  I: 'it is the home chord',
  ii: 'it is a gentle step away from home',
  iii: 'it is a soft, in-between chord',
  IV: 'it floats away from home',
  V: 'it wants to go back home',
  V7: 'it really wants to go back home',
  vi: 'it is the sad cousin of the home chord',
};

function chordFunction(rng: Rng, key: KeyName, numerals: string[]): QuizSpec {
  const list = [...new Set(numerals.length ? numerals : ['I', 'IV', 'V'])];
  if (list.length < 2) for (const d of ['I', 'IV', 'V']) if (!list.includes(d) && list.length < 2) list.push(d);
  const symbolOf = (num: string): string => chordSymbol(romanToChord(num, key), key);
  const target = pick(rng, list);
  const label = (num: string): string => (num === 'I' ? 'I (home)' : num);
  const refs: RefSound[] = list.map((num) => ({ label: `Hear ${num}`, sound: { kind: 'chords', chords: [symbolOf(num)] } }));
  const words = FUNCTION_WORDS[target];
  return {
    question: 'After the home chord, which chord is this?',
    options: list.map(label),
    answer: list.indexOf(target),
    explain: `It was ${target} (${pretty(symbolOf(target))} in ${pretty(key)})${words ? ` — ${words}` : ''}.`,
    sound: { kind: 'chords', chords: [symbolOf('I'), symbolOf(target)], beats: 2 },
    refs,
    shuffle: false,
  };
}

function styleName(id: string): string {
  return hasStyle(id) ? getStyle(id).name : id;
}

function styleQuiz(rng: Rng, styleIds: string[]): QuizSpec {
  const ids = [...new Set(styleIds)].slice(0, 5);
  if (!ids.length) ids.push('whole', 'pulse');
  const target = pick(rng, ids);
  const sound: SoundSpec = {
    kind: 'groove',
    chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' },
    styleId: target,
    bars: 2,
  };
  const name = styleName(target);
  const why = hasStyle(target) ? `: ${firstSentence(getStyle(target).description)}` : '';
  return {
    question: 'Which pattern is the piano playing?',
    options: ids.map(styleName),
    answer: ids.indexOf(target),
    explain: `That was ${name}${why}.`,
    sound,
    shuffle: false,
  };
}

function swingOrStraight(rng: Rng): QuizSpec {
  const swung = rng() < 0.5;
  return {
    question: 'Are the 8th notes swung or straight?',
    options: ['Swung (long-short)', 'Straight (even)'],
    answer: swung ? 0 : 1,
    explain: swung
      ? 'The pairs of 8ths went long-short, like hump-ty dump-ty — that is swing.'
      : 'The pairs of 8ths were all even — that is straight.',
    sound: {
      kind: 'groove',
      chart: { from: 'numerals', numerals: ['I', 'IV'], key: 'C' },
      styleId: swung ? 'shuffle' : 'pop8',
      bars: 2,
    },
    shuffle: false,
  };
}

const CADENCE_LABELS = ['Finished (V–I)', 'Amen (IV–I)', 'Unfinished (I–V)'];
const CADENCE_EXPLAIN = [
  'The V chord pulled back home to I, so it sounds finished.',
  'IV falling to I is the soft “Amen” ending.',
  'Stopping on V leaves the music hanging, like a comma.',
];

function cadence(rng: Rng): QuizSpec {
  const key = pick<KeyName>(rng, ['C', 'G', 'F']);
  const kind = int(rng, 0, 2);
  const pair = [['V7', 'I'], ['IV', 'I'], ['I', 'V']][kind];
  const chords = pair.map((num) => chordSymbol(romanToChord(num, key), key));
  return {
    question: 'How does this ending sound?',
    options: CADENCE_LABELS,
    answer: kind,
    explain: CADENCE_EXPLAIN[kind],
    sound: { kind: 'chords', chords, beats: 2 },
    shuffle: false,
  };
}

/** One generated question for `g`, deterministic in `seed`. Options come in a fixed order (shuffle: false). */
export function generateQuiz(g: GeneratedQuiz, seed: number): QuizSpec {
  const rng = mulberry32(seed >>> 0);
  switch (g.gen) {
    case 'high-low':
      return highLow(rng);
    case 'up-down':
      return upDown(rng);
    case 'same-different':
      return sameDifferent(rng);
    case 'major-minor':
      return majorMinor(rng, g.roots);
    case 'interval':
      return interval(rng, g.semitones);
    case 'note-name':
      return noteNameQuiz(rng, g.from, g.to, g.whiteOnly ?? true);
    case 'chord-function':
      keyToPc(g.key); // throws early on a bad key
      return chordFunction(rng, g.key, g.numerals);
    case 'style':
      return styleQuiz(rng, g.styleIds);
    case 'swing-or-straight':
      return swingOrStraight(rng);
    case 'cadence':
      return cadence(rng);
  }
}

function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (x !== null && typeof x === 'object') {
    const entries = Object.entries(x as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(x);
}

/**
 * A stable signature of a generator (key order and undefined fields ignored), for recap dedupe.
 * Without a seed it identifies the generator; with one, a single question.
 */
export function generatorSignature(g: GeneratedQuiz, seed?: number): string {
  return seed === undefined ? `gen:${canonical(g)}` : `gen:${canonical(g)}#${seed >>> 0}`;
}
