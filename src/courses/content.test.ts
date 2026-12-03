/**
 * Course content validation. Every registered course (and the unregistered _template) must pass every
 * rule here. Each rule collects human-readable problems with a path, so a failure lists exactly what
 * to fix, e.g. `first-steps › fs-c-chord › p2: hints need show 'hint'`.
 * The rules are documented in docs/COURSES.md.
 */
import { describe, expect, it } from 'vitest';
import type { Chord, ChordChart, Song } from '../core/types';
import { chordPitchClasses, chordSymbol, parseChordSymbol, parseNoteName, parsePitchClass, pc, romanToChord, KEYS } from '../core/theory';
import { arrange, getStyle, hasStyle, playerNotes, styleFeel } from '../core/patterns';
import { isAccentPos } from '../practice/touch';
import { applyColour, getTechnique } from '../core/colour';
import { findSong } from '../core/curriculum';
import { hasPlayerNotes } from '../practice/engine';
import { courseSongId } from '../core/songIds';
import { CATALOG, COURSES } from './registry';
import { diagramView } from './diagram';
import { TECHNIQUE_TIPS } from './tipsLibrary';
import { TEMPLATE_COURSE } from './content/_template';
import { FIRST_STEPS } from './content/first-steps';
import { chartBars, chartForSpec } from './songs';
import { soundNotes } from './sound';
import { generateQuiz } from './generators';
import { PlayChecker, playRange } from './playCheck';
import { easyChart } from '../core/easyChords';
import type {
  ChartSpec,
  ChordSymbol,
  Course,
  GeneratedQuiz,
  KeyboardDiagram,
  KnownIf,
  Lesson,
  PlaySpec,
  PlayTarget,
  PracticeGoal,
  QuizSpec,
  RecapCard,
  RefSound,
  SeasonWindow,
  SoundSpec,
  Step,
  TipAction,
  Unit,
} from './types';

// ─── Shared helpers ──────────────────────────────────────────────────────────

/** Id prefix per course (lessons and units carry it). Add an entry when you add a course. */
const COURSE_PREFIX: Record<string, string> = {
  'first-steps': 'fs-',
  'rhythm-patterns': 'rp-',
  'chord-loops': 'cl-',
  'theory-basics': 'th-',
  'play-by-ear': 'ear-',
  'colour-chords': 'cc-',
  'boogie-woogie': 'bw-',
  'christmas-carols': 'xm-',
  'pedal-touch': 'pt-',
  template: 'tpl-',
};

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Octave note names such as C4, F#3 or B♭2. Digits 6, 7 and 9 are allowed: G7, C6 and C9 are chord names. */
const OCTAVE_NAME = /\b[A-G][#b♯♭]?[0-58]\b/;
const RECAP_BANNED = [/\shere\b/i, /\bthis one\b/i, /\bthe same\b/i];
const HOME_LABELS = [/^Continue/, /Play .* again/, /^Play the memory game$/, /^See the whole path$/, /^Add from Library$/];
/** Techniques describePlayed reports (colour.ts), so a colour step using them is detectable on any chart. */
const DESCRIBED_TECHNIQUES = new Set(['sus4-resolve', 'sus2', 'm7', 'dominant7', 'maj7', 'add9', 'six', 'inversions', 'open-voicing']);
const INTERVAL_GEN_SEMITONES = new Set([1, 2, 3, 4, 5, 7, 12]);
const START_TEMPO: Record<1 | 2 | 3, number> = { 1: 0.6, 2: 0.7, 3: 0.85 };
const BLACK_PCS = new Set([1, 3, 6, 8, 10]);

const resolve = (id: string): Song | undefined => findSong(id);
const ALL_COURSES: readonly Course[] = [...COURSES, TEMPLATE_COURSE];
const isRegistered = (c: Course): boolean => COURSES.includes(c);

/** Run fn; return the thrown message, or null when it succeeds. */
function fails(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

function chordKey(sym: ChordSymbol): string {
  return chordSymbol(parseChordSymbol(sym));
}

function isMidiOk(m: number): boolean {
  return Number.isInteger(m) && m >= 21 && m <= 108;
}

interface Where {
  course: Course;
  unit: Unit;
  lesson?: Lesson; // absent for unit-check items
  path: string;
}

/** Every play/quiz card-like thing a lesson or unit holds, with a path and its role. */
type Item =
  | { where: Where; role: 'step'; step: Step }
  | { where: Where; role: 'recap' | 'check'; card: RecapCard };

function* walk(course: Course): Generator<Item> {
  for (const unit of course.units) {
    for (const lesson of unit.lessons) {
      for (const step of lesson.steps) {
        yield { where: { course, unit, lesson, path: `${course.id} › ${lesson.id} › ${step.id}` }, role: 'step', step };
      }
      for (const card of lesson.recap) {
        yield { where: { course, unit, lesson, path: `${course.id} › ${lesson.id} › recap ${card.id}` }, role: 'recap', card };
      }
    }
    for (const card of unit.check?.items ?? []) {
      yield { where: { course, unit, path: `${course.id} › ${unit.id} › check ${card.id}` }, role: 'check', card };
    }
  }
}

function lessonsOf(course: Course): { unit: Unit; lesson: Lesson }[] {
  return course.units.flatMap((unit) => unit.lessons.map((lesson) => ({ unit, lesson })));
}

/** The PlaySpec / QuizSpec / GeneratedQuiz an item carries (a fixed quiz step yields its spec). */
function playOf(item: Item): PlaySpec | undefined {
  if (item.role === 'step') return item.step.kind === 'play' ? item.step.play : undefined;
  return item.card.kind === 'play' ? item.card.play : undefined;
}
function quizOf(item: Item): QuizSpec | undefined {
  if (item.role === 'step') return item.step.kind === 'quiz' && item.step.quiz.type === 'fixed' ? item.step.quiz.spec : undefined;
  return item.card.kind === 'quiz' ? item.card.quiz : undefined;
}
function genOf(item: Item): GeneratedQuiz | undefined {
  if (item.role === 'step') return item.step.kind === 'quiz' && item.step.quiz.type === 'drill' ? item.step.quiz.gen : undefined;
  return item.card.kind === 'drill' ? item.card.gen : undefined;
}

/** Learner-facing strings of an item. */
function textsOf(item: Item): string[] {
  const out: string[] = [];
  const play = playOf(item);
  const quiz = quizOf(item);
  const refLabels = (refs?: RefSound[]) => (refs ?? []).map((r) => r.label);
  if (play) out.push(play.prompt, ...(play.hints ?? []), play.success ?? '', ...refLabels(play.refs));
  if (quiz) out.push(quiz.question, ...quiz.options, quiz.explain, ...refLabels(quiz.refs));
  if (item.role === 'step') {
    const s = item.step;
    out.push(s.title);
    if (s.kind === 'read') out.push(...s.text, ...refLabels(s.refs));
    if (s.kind === 'practice' || s.kind === 'memory' || s.kind === 'colour' || s.kind === 'band') out.push(s.text);
    if (s.kind === 'intro') out.push(s.mood, ...s.text, s.story ?? '', ...s.rhythms.map((r) => r.note));
  }
  return out.filter((t) => t !== '');
}

/** Every SoundSpec an item uses (its own sound plus reference buttons). */
function soundsOf(item: Item): SoundSpec[] {
  const out: SoundSpec[] = [];
  const add = (s?: SoundSpec, refs?: RefSound[]) => {
    if (s) out.push(s);
    for (const r of refs ?? []) out.push(r.sound);
  };
  const play = playOf(item);
  const quiz = quizOf(item);
  if (play) add(play.sound, play.refs);
  if (quiz) add(quiz.sound, quiz.refs);
  if (item.role === 'step' && item.step.kind === 'read') add(item.step.sound, item.step.refs);
  return out;
}

function diagramsOf(item: Item): KeyboardDiagram[] {
  const out: KeyboardDiagram[] = [];
  const quiz = quizOf(item);
  if (quiz?.diagram) out.push(quiz.diagram);
  if (item.role === 'step' && item.step.kind === 'read' && item.step.diagram) out.push(item.step.diagram);
  return out;
}

/** Chord symbols a play target demands. */
function targetChords(t: PlayTarget): ChordSymbol[] {
  if (t.kind === 'chord') return [t.chord];
  if (t.kind === 'sequence') return t.items.flatMap((i) => ('chord' in i ? [i.chord] : []));
  return [];
}

/** Note names a target mentions, with whether the exact MIDI note is required. */
function targetNoteNames(t: PlayTarget): { note: string; exact: boolean }[] {
  switch (t.kind) {
    case 'note':
      return [{ note: t.note, exact: t.octave === 'exact' }];
    case 'interval':
      return [{ note: t.from, exact: true }];
    case 'keys':
      return t.notes.map((note) => ({ note, exact: t.octave === 'exact' }));
    case 'sequence':
      return t.items.flatMap((i) => {
        if ('note' in i) return [{ note: i.note, exact: t.octave === 'exact' }];
        if ('notes' in i) return i.notes.map((note) => ({ note, exact: t.octave === 'exact' }));
        return [];
      });
    case 'zone':
      return [t.below, t.above].filter((n): n is string => n !== undefined).map((note) => ({ note, exact: true }));
    default:
      return [];
  }
}

/** Every chart spec (with its style) a lesson's song steps use. */
function chartsOf(lesson: Lesson): { stepId: string; chart: ChartSpec; styleId: string | undefined }[] {
  return lesson.steps.flatMap((s): { stepId: string; chart: ChartSpec; styleId: string | undefined }[] =>
    s.kind === 'practice'
      ? [{ stepId: s.id, chart: s.chart, styleId: s.styleId }]
      : s.kind === 'memory' || s.kind === 'colour'
        ? [{ stepId: s.id, chart: s.chart, styleId: undefined }]
        : [],
  );
}

function soundChartSpecs(s: SoundSpec): { chart: ChartSpec; styleId: string }[] {
  const parts = s.kind === 'sequence' ? s.parts : [s];
  return parts.flatMap((p) => (p.kind === 'groove' ? [{ chart: p.chart, styleId: p.styleId }] : []));
}

function chartSpecProblems(spec: ChartSpec, styleId: string | undefined, path: string): string[] {
  const out: string[] = [];
  if (spec.from === 'numerals') {
    if (!(KEYS as string[]).includes(spec.key)) out.push(`${path}: unknown key ${spec.key}`);
    for (const n of spec.numerals) {
      const err = fails(() => romanToChord(n, spec.key, spec.mode ?? 'major'));
      if (err) out.push(`${path}: numeral "${n}" — ${err}`);
    }
  }
  if (spec.from === 'bars' && !(KEYS as string[]).includes(spec.key)) out.push(`${path}: unknown key ${spec.key}`);
  if (spec.from === 'song' && !resolve(spec.songId)) out.push(`${path}: unknown song ${spec.songId}`);
  const err = fails(() => chartForSpec(spec, styleId, resolve));
  if (err) out.push(`${path}: chart does not build — ${err}`);
  return out;
}

function safeChart(spec: ChartSpec, styleId: string | undefined): ChordChart | null {
  try {
    return chartForSpec(spec, styleId, resolve);
  } catch {
    return null;
  }
}

function seasonProblems(season: SeasonWindow | undefined, path: string): string[] {
  if (!season) return [];
  const ok = (s: string) => {
    const m = /^(\d\d)-(\d\d)$/.exec(s);
    if (!m) return false;
    const month = Number(m[1]);
    const day = Number(m[2]);
    return month >= 1 && month <= 12 && day >= 1 && day <= 31;
  };
  return ok(season.from) && ok(season.to) ? [] : [`${path}: season must be 'MM-DD' to 'MM-DD'`];
}

function knownIfProblems(k: KnownIf | undefined, path: string): string[] {
  if (!k) return [];
  const out: string[] = [];
  for (const c of k.chords ?? []) if (fails(() => parseChordSymbol(c))) out.push(`${path}: knownIf chord "${c}" does not parse`);
  for (const s of k.styles ?? []) {
    if (!hasStyle(s.styleId)) out.push(`${path}: knownIf style "${s.styleId}" is unknown`);
    if (!(s.mastery > 0 && s.mastery <= 1)) out.push(`${path}: knownIf mastery must be in (0, 1]`);
  }
  for (const l of k.lessons ?? []) if (!CATALOG.findLesson(l)) out.push(`${path}: knownIf lesson "${l}" does not exist`);
  return out;
}

/**
 * Play the task with its own answer keys ("Show me" / the hint ladder / show 'lit') on the on-screen
 * keyboard, item by item. Throws unless that completes the task with no misses.
 *
 * Tasks with a pedal or length rule are played the way the rule asks, still WITHOUT a piano: the pedal is
 * the virtual one (checker.pedal), a 'held' item is held its time, a 'short' item is tapped key by key,
 * a 'ring' task lifts the keys and then the pedal, a 'change' task lifts the pedal with each new chord and
 * presses it again right after. A touch rule needs nothing: on-screen keys have no velocity, so it is
 * waived. Such a task must also finish without a retry.
 */
function solveWithAnswerKeys(play: PlaySpec, narrow: boolean): void {
  const [lo, hi] = playRange(play, narrow);
  const checker = new PlayChecker(play);
  let time = 1000;
  const on = (midi: number): void => void checker.input({ type: 'on', midi, timeMs: (time += 200), source: 'screen' });
  const off = (midi: number): void => void checker.input({ type: 'off', midi, timeMs: (time += 200), source: 'screen' });
  if (play.pedal) checker.pedal(true, (time += 200)); // pedal down first
  for (let round = 0; round < 40; round++) {
    const keys = checker.answerKeys(lo, hi);
    if (keys.length === 0) throw new Error(`no answer keys to light (item ${checker.state().done + 1}${narrow ? ', phone range' : ''})`);
    if (play.length?.kind === 'short') {
      // Tap each key: down and straight up again, well inside the limit.
      for (const midi of keys) {
        checker.input({ type: 'on', midi, timeMs: (time += 200), source: 'screen' });
        checker.input({ type: 'off', midi, timeMs: (time += Math.min(100, play.length.ms / 2)), source: 'screen' });
      }
    } else {
      const change = play.pedal?.kind === 'change' && round > 0;
      keys.forEach((midi, i) => {
        if (change && i === 0) checker.pedal(false, time + 200); // up as the new chord starts …
        on(midi);
      });
      if (change) checker.pedal(true, (time += 100)); // … and down again right after
      if (play.length?.kind === 'held') checker.tick((time += play.length.ms + 50));
      keys.forEach(off);
      if (play.pedal?.kind === 'ring') checker.pedal(false, (time += 200));
    }
    const st = checker.state();
    if (st.misses > 0) throw new Error(`the answer keys count as a miss${narrow ? ' (phone range)' : ''}: ${st.message ?? ''}`);
    if (st.retries > 0) throw new Error(`playing it as asked still needs a retry${narrow ? ' (phone range)' : ''}: ${st.message ?? ''}`);
    if (st.status === 'done') return;
  }
  throw new Error('never finished');
}

// ─── Chords taught ───────────────────────────────────────────────────────────

/** Chords a lesson teaches: its read-step `chords` plus every chord it uses as a play target. */
function chordsTaughtIn(lesson: Lesson): Set<string> {
  const out = new Set<string>();
  const add = (s: string) => {
    const k = fails(() => chordKey(s)) ? s : chordKey(s);
    out.add(k);
  };
  for (const s of lesson.steps) {
    if (s.kind === 'read') (s.chords ?? []).forEach(add);
    if (s.kind === 'intro') s.chords.forEach(add);
    if (s.kind === 'play') targetChords(s.play.target).forEach(add);
  }
  return out;
}

const FIRST_STEPS_CHORDS = new Set(lessonsOf(FIRST_STEPS).flatMap(({ lesson }) => [...chordsTaughtIn(lesson)]));

/**
 * For each lesson: chords available = its own read-step chords + chords taught in earlier lessons of the
 * course + all of First Steps + its helpfulFirst lessons. Unit checks may use any chord taught up to the
 * end of their unit.
 */
function chordsTaughtProblems(course: Course): string[] {
  const out: string[] = [];
  const earlier = new Set<string>();
  const ownReadChords = (lesson: Lesson) =>
    new Set(
      lesson.steps
        .flatMap((s) => (s.kind === 'read' ? (s.chords ?? []) : s.kind === 'intro' ? s.chords : []))
        .map((c) => (fails(() => chordKey(c)) ? c : chordKey(c))),
    );
  for (const unit of course.units) {
    for (const lesson of unit.lessons) {
      const available = new Set([...earlier, ...FIRST_STEPS_CHORDS, ...ownReadChords(lesson)]);
      for (const id of lesson.helpfulFirst ?? []) {
        const ref = CATALOG.findLesson(id);
        if (ref) chordsTaughtIn(ref.lesson).forEach((c) => available.add(c));
      }
      const demanded = [
        ...lesson.steps.flatMap((s) => (s.kind === 'play' ? targetChords(s.play.target) : [])),
        ...lesson.recap.flatMap((c) => (c.kind === 'play' ? targetChords(c.play.target) : [])),
      ];
      for (const c of demanded) {
        if (fails(() => chordKey(c))) continue; // reported by the parse rule
        if (!available.has(chordKey(c))) {
          out.push(`${course.id} › ${lesson.id}: plays ${c} before it is taught — add it to a read step's chords`);
        }
      }
      chordsTaughtIn(lesson).forEach((c) => earlier.add(c));
    }
    for (const card of unit.check?.items ?? []) {
      if (card.kind !== 'play') continue;
      for (const c of targetChords(card.play.target)) {
        if (fails(() => chordKey(c))) continue;
        if (!earlier.has(chordKey(c)) && !FIRST_STEPS_CHORDS.has(chordKey(c))) {
          out.push(`${course.id} › ${unit.id} › check ${card.id}: plays ${c}, which the unit never teaches`);
        }
      }
    }
  }
  return out;
}

// ─── Rules ───────────────────────────────────────────────────────────────────

type Rule = (course: Course) => string[];

const idRules: Rule = (course) => {
  const out: string[] = [];
  const prefix = COURSE_PREFIX[course.id];
  if (!KEBAB.test(course.id)) out.push(`${course.id}: course id must be kebab-case without '--'`);
  if (!prefix) out.push(`${course.id}: add the course's id prefix to COURSE_PREFIX in content.test.ts`);
  for (const unit of course.units) {
    if (!KEBAB.test(unit.id)) out.push(`${unit.id}: unit id must be kebab-case without '--'`);
    if (prefix && !unit.id.startsWith(prefix)) out.push(`${unit.id}: unit id must start with ${prefix}`);
    const checkIds = (unit.check?.items ?? []).map((c) => c.id);
    if (new Set(checkIds).size !== checkIds.length) out.push(`${unit.id}: check item ids must be unique`);
    for (const id of checkIds) if (!KEBAB.test(id)) out.push(`${unit.id} › check ${id}: item id must be kebab-case`);
    for (const lesson of unit.lessons) {
      const p = `${course.id} › ${lesson.id}`;
      if (!KEBAB.test(lesson.id)) out.push(`${p}: lesson id must be kebab-case without '--'`);
      if (prefix && !lesson.id.startsWith(prefix)) out.push(`${p}: lesson id must start with ${prefix}`);
      const stepIds = lesson.steps.map((s) => s.id);
      const cardIds = lesson.recap.map((c) => c.id);
      if (new Set(stepIds).size !== stepIds.length) out.push(`${p}: step ids must be unique`);
      if (new Set(cardIds).size !== cardIds.length) out.push(`${p}: recap card ids must be unique`);
      for (const id of [...stepIds, ...cardIds]) if (!KEBAB.test(id)) out.push(`${p} › ${id}: id must be kebab-case without '--'`);
    }
  }
  return out;
};

const levelRules: Rule = (course) => {
  const out: string[] = [];
  for (const unit of course.units) {
    let prev = 1;
    for (const lesson of unit.lessons) {
      if (![1, 2, 3].includes(lesson.level)) out.push(`${lesson.id}: level must be 1, 2 or 3`);
      if (lesson.level < prev) out.push(`${unit.id} › ${lesson.id}: levels must not go down within a unit`);
      prev = lesson.level;
    }
  }
  if (course.forBeginners && lessonsOf(course).some(({ lesson }) => lesson.level !== 1)) {
    out.push(`${course.id}: a forBeginners course must be all Level 1`);
  }
  return out;
};

const shapeRules: Rule = (course) => {
  const out: string[] = [];
  for (const s of [course.title, course.tagline, course.description]) if (!s.trim()) out.push(`${course.id}: empty title/tagline/description`);
  if (course.units.length === 0) out.push(`${course.id}: a course needs at least one unit`);
  out.push(...seasonProblems(course.season, course.id));
  for (const unit of course.units) {
    if (!unit.title.trim() || !unit.summary.trim()) out.push(`${unit.id}: empty title or summary`);
    if (unit.lessons.length === 0) out.push(`${unit.id}: a unit needs at least one lesson`);
    if (unit.check) {
      const n = unit.check.items.length;
      if (n < 2 || n > 6) out.push(`${unit.id}: a check needs 2–6 items (has ${n})`);
      const pass = unit.check.pass ?? 0.8;
      if (!(pass > 0 && pass <= 1)) out.push(`${unit.id}: check pass must be in (0, 1]`);
      if (!unit.check.intro.trim()) out.push(`${unit.id}: check intro is empty`);
    }
    for (const lesson of unit.lessons) {
      const p = `${course.id} › ${lesson.id}`;
      if (!lesson.title.trim() || !lesson.summary.trim()) out.push(`${p}: empty title or summary`);
      if (!Number.isInteger(lesson.minutes) || lesson.minutes < 2 || lesson.minutes > 15) out.push(`${p}: minutes must be 2–15`);
      if (lesson.recap.length < 1 || lesson.recap.length > 3) out.push(`${p}: needs 1–3 recap cards (has ${lesson.recap.length})`);
      if (lesson.steps.length < 2) out.push(`${p}: needs at least 2 steps`);
      if (!lesson.steps.some((s) => s.kind !== 'read')) out.push(`${p}: needs at least one step that is not a read step`);
      for (const s of lesson.steps) {
        if (!s.title.trim()) out.push(`${p} › ${s.id}: empty step title`);
        if (s.kind === 'read') {
          if (s.text.length < 1 || s.text.length > 3) out.push(`${p} › ${s.id}: read steps need 1–3 paragraphs`);
          for (const t of s.text) if (!t.trim() || t.length > 400) out.push(`${p} › ${s.id}: paragraphs must be 1–400 chars (${t.length})`);
        }
        if ((s.kind === 'practice' || s.kind === 'memory' || s.kind === 'colour' || s.kind === 'band') && !s.text.trim()) out.push(`${p} › ${s.id}: empty text`);
      }
      for (const id of lesson.helpfulFirst ?? []) if (!CATALOG.findLesson(id)) out.push(`${p}: helpfulFirst "${id}" does not exist`);
      out.push(...knownIfProblems(lesson.knownIf, p));
    }
  }
  return out;
};

const musicRules: Rule = (course) => {
  const out: string[] = [];
  for (const item of walk(course)) {
    const p = item.where.path;
    // Diagrams
    for (const d of diagramsOf(item)) {
      const lo = fails(() => parseNoteName(d.from)) ? null : parseNoteName(d.from);
      const hi = fails(() => parseNoteName(d.to)) ? null : parseNoteName(d.to);
      if (lo === null || hi === null) {
        out.push(`${p}: diagram ends must be note names`);
        continue;
      }
      if (BLACK_PCS.has(pc(lo)) || BLACK_PCS.has(pc(hi))) out.push(`${p}: diagram must start and end on white keys`);
      if (hi < lo || hi - lo + 1 > 49) out.push(`${p}: diagram spans ${hi - lo + 1} keys (max 49)`);
      if (!isMidiOk(lo) || !isMidiOk(hi)) out.push(`${p}: diagram outside the piano`);
      for (const k of d.keys ?? []) {
        if (fails(() => parseNoteName(k.note))) {
          out.push(`${p}: diagram key "${k.note}" does not parse`);
          continue;
        }
        const m = parseNoteName(k.note);
        if (m < lo || m > hi) out.push(`${p}: diagram key ${k.note} is outside ${d.from}–${d.to}`);
        if (BLACK_PCS.has(pc(m)) && !k.label) out.push(`${p}: black diagram key ${k.note} needs a label`);
        if (k.label !== undefined && k.label.length > 3) out.push(`${p}: diagram label "${k.label}" is longer than 3 chars`);
      }
      for (const x of d.pitches ?? []) if (fails(() => parsePitchClass(x))) out.push(`${p}: diagram pitch "${x}" does not parse`);
      if (d.steps && (d.keys?.length ?? 0) + (d.pitches?.length ?? 0) + (d.blackKeys ? 2 : 0) < 2) out.push(`${p}: a diagram with steps needs 2 or more marked keys`);
      // The step row lines up with the keys only while the keyboard fits without scrolling: at most three
      // octaves once widened to whole octaves (22 white keys), which still fits a phone.
      if (d.steps && !fails(() => diagramView(d))) {
        const v = diagramView(d);
        let whites = 0;
        for (let m = v.lo; m <= v.hi; m++) if (!BLACK_PCS.has(pc(m))) whites++;
        if (whites > 22) out.push(`${p}: a diagram with steps may span at most three octaves (it has ${whites} white keys)`);
      }
      if (d.keyName && !(KEYS as string[]).includes(d.keyName)) out.push(`${p}: diagram keyName ${d.keyName} is not a key`);
    }
    // Sounds
    for (const s of soundsOf(item)) {
      for (const g of soundChartSpecs(s)) {
        if (!hasStyle(g.styleId)) out.push(`${p}: sound style "${g.styleId}" is unknown`);
        out.push(...chartSpecProblems(g.chart, g.styleId, `${p} (sound)`));
      }
      const err = fails(() => {
        const r = soundNotes(s, resolve);
        if (r.notes.length === 0) throw new Error('no notes');
        for (const n of r.notes) if (!isMidiOk(n.midi)) throw new Error(`note ${n.midi} outside the piano`);
      });
      if (err) out.push(`${p}: sound does not play — ${err}`);
    }
    // Play targets
    const play = playOf(item);
    if (play) {
      const t = play.target;
      for (const c of targetChords(t)) {
        const err = fails(() => parseChordSymbol(c));
        if (err) out.push(`${p}: chord "${c}" — ${err}`);
      }
      if (t.kind === 'pitch' && fails(() => parsePitchClass(t.pitch))) out.push(`${p}: pitch "${t.pitch}" does not parse`);
      const named = targetNoteNames(t);
      for (const n of named) {
        const err = fails(() => parseNoteName(n.note));
        if (err) out.push(`${p}: note "${n.note}" — ${err}`);
        else if (!isMidiOk(parseNoteName(n.note))) out.push(`${p}: note ${n.note} is outside the piano`);
      }
      if (play.range) {
        for (const r of play.range) if (fails(() => parseNoteName(r))) out.push(`${p}: range note "${r}" does not parse`);
      }
      const err = fails(() => {
        for (const narrow of [false, true]) {
          const [lo, hi] = playRange(play, narrow);
          const inRange = (m: number) => m >= lo && m <= hi;
          const where = narrow ? 'the phone range' : 'the range';
          for (const n of named.filter((x) => x.exact && t.kind !== 'zone')) {
            if (!inRange(parseNoteName(n.note))) throw new Error(`${n.note} is outside ${where}`);
          }
          if (t.kind === 'interval' && !inRange(parseNoteName(t.from) + t.semitones)) throw new Error(`the interval target is outside ${where}`);
          if (t.kind === 'zone') {
            const b = t.below !== undefined ? parseNoteName(t.below) : undefined;
            const a = t.above !== undefined ? parseNoteName(t.above) : undefined;
            if (b !== undefined && lo >= b) throw new Error(`no key below ${t.below} in ${where}`);
            if (a !== undefined && hi <= a) throw new Error(`no key above ${t.above} in ${where}`);
          }
          if (t.kind === 'pitch') {
            let count = 0;
            for (let m = lo; m <= hi; m++) if (pc(m) === parsePitchClass(t.pitch)) count++;
            if (count < (t.distinct ?? 1)) throw new Error(`${where} has too few ${t.pitch} keys`);
          }
        }
      });
      if (err) out.push(`${p}: ${err}`);
      const solved = fails(() => {
        for (const narrow of [false, true]) solveWithAnswerKeys(play, narrow);
      });
      if (solved) out.push(`${p}: pressing the lit answer keys does not complete the task — ${solved}`);
    }
  }
  // Charts, styles, arrangements, song steps
  for (const { lesson } of lessonsOf(course)) {
    for (const { stepId, chart, styleId } of chartsOf(lesson)) {
      out.push(...chartSpecProblems(chart, styleId, `${course.id} › ${lesson.id} › ${stepId}`));
    }
    for (const s of lesson.steps) {
      const p = `${course.id} › ${lesson.id} › ${s.id}`;
      if (s.kind === 'practice') {
        if (!hasStyle(s.styleId)) {
          out.push(`${p}: style "${s.styleId}" is unknown`);
          continue;
        }
        const chart = safeChart(s.chart, s.styleId);
        if (!chart) continue;
        const err = fails(() => {
          const arr = arrange(chart, s.styleId, { simplify: s.simplify, lhSimple: s.lhSimple });
          if (!hasPlayerNotes(arr, s.hands)) throw new Error(`no notes for hands '${s.hands}'`);
          if (s.hands === 'both' && !hasPlayerNotes(arr, 'right')) throw new Error("no right-hand notes (the no-MIDI fallback)");
        });
        if (err) out.push(`${p}: ${err}`);
      }
      if (s.kind === 'colour') {
        const err = fails(() => getTechnique(s.technique));
        if (err) out.push(`${p}: technique "${s.technique}" — ${err}`);
      }
      if ((s.kind === 'practice' || s.kind === 'memory' || s.kind === 'colour') && isRegistered(course)) {
        if (!findSong(courseSongId(lesson.id, s.id))) out.push(`${p}: findSong cannot resolve the step's song`);
      }
    }
    if (lesson.song) {
      const song = resolve(lesson.song);
      if (!song) out.push(`${course.id} › ${lesson.id}: song "${lesson.song}" does not resolve`);
    }
    for (const s of lesson.steps) {
      if (s.kind === 'read') {
        for (const c of s.chords ?? []) {
          const err = fails(() => parseChordSymbol(c));
          if (err) out.push(`${course.id} › ${lesson.id} › ${s.id}: chord chip "${c}" — ${err}`);
        }
      }
    }
  }
  return out;
};

function quizSpecProblems(q: QuizSpec, p: string): string[] {
  const out: string[] = [];
  if (!q.question.trim()) out.push(`${p}: empty question`);
  if (q.options.length < 2 || q.options.length > 5) out.push(`${p}: quizzes need 2–5 options`);
  if (new Set(q.options).size !== q.options.length) out.push(`${p}: quiz options must be unique`);
  if (q.options.some((o) => !o.trim())) out.push(`${p}: empty quiz option`);
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) out.push(`${p}: answer index out of range`);
  if (!q.explain.trim()) out.push(`${p}: explain is empty`);
  if ((q.refs?.length ?? 0) > 4) out.push(`${p}: at most 4 reference sounds`);
  return out;
}

function generatorProblems(g: GeneratedQuiz, p: string): string[] {
  const out: string[] = [];
  switch (g.gen) {
    case 'interval':
      if (g.semitones.length === 0 || g.semitones.some((n) => !INTERVAL_GEN_SEMITONES.has(n))) {
        out.push(`${p}: interval drills use semitones from 1,2,3,4,5,7,12`);
      }
      break;
    case 'note-name':
      {
        const { from, to } = g;
        for (const n of [from, to]) if (n !== undefined && fails(() => parseNoteName(n))) out.push(`${p}: note "${n}" does not parse`);
        if (out.length === 0 && from && to && parseNoteName(from) >= parseNoteName(to)) out.push(`${p}: note-name 'from' must be below 'to'`);
      }
      break;
    case 'chord-function':
      if (!(KEYS as string[]).includes(g.key)) out.push(`${p}: unknown key ${g.key}`);
      if (g.numerals.length < 2) out.push(`${p}: chord-function needs at least 2 numerals`);
      for (const n of g.numerals) if (fails(() => romanToChord(n, g.key))) out.push(`${p}: numeral "${n}" does not parse`);
      break;
    case 'style':
      if (g.styleIds.length < 2) out.push(`${p}: style drills need at least 2 styles`);
      for (const s of g.styleIds) if (!hasStyle(s)) out.push(`${p}: style "${s}" is unknown`);
      break;
    case 'major-minor':
      for (const r of g.roots ?? []) if (fails(() => parsePitchClass(r))) out.push(`${p}: root "${r}" does not parse`);
      break;
    default:
      break;
  }
  if (out.length === 0) {
    for (let seed = 0; seed < 20; seed++) {
      const err = fails(() => {
        const q = generateQuiz(g, seed * 7919 + 1);
        const probs = quizSpecProblems(q, '');
        if (probs.length) throw new Error(probs.join('; '));
      });
      if (err) {
        out.push(`${p}: generated question (seed ${seed}) is invalid — ${err}`);
        break;
      }
    }
  }
  return out;
}

const quizRules: Rule = (course) => {
  const out: string[] = [];
  for (const item of walk(course)) {
    const p = item.where.path;
    const q = quizOf(item);
    if (q) out.push(...quizSpecProblems(q, p));
    const g = genOf(item);
    if (g) out.push(...generatorProblems(g, p));
    if (item.role === 'step' && item.step.kind === 'quiz' && item.step.quiz.type === 'drill') {
      const { count, pass } = item.step.quiz;
      if (!(Number.isInteger(count) && Number.isInteger(pass) && pass >= 1 && pass <= count && count <= 10)) {
        out.push(`${p}: drills need 1 ≤ pass ≤ count ≤ 10`);
      }
    }
  }
  return out;
};

const playRules: Rule = (course) => {
  const out: string[] = [];
  for (const item of walk(course)) {
    const play = playOf(item);
    if (!play) continue;
    const p = item.where.path;
    const t = play.target;
    if (!play.prompt.trim()) out.push(`${p}: empty prompt`);
    if (play.hints && play.hints.length > 0 && (play.show ?? 'hint') !== 'hint') out.push(`${p}: hints need show 'hint'`);
    if (play.hints && play.hints.length > 0 && play.show === undefined) out.push(`${p}: write show: 'hint' explicitly when giving hints`);
    if (item.role !== 'step' && play.show === 'lit') out.push(`${p}: recap and check cards must not use show 'lit'`);
    if ((play.refs?.length ?? 0) > 4) out.push(`${p}: at most 4 reference sounds`);
    if (play.feedback === 'higher-lower' && !['note', 'interval', 'pitch'].includes(t.kind)) {
      out.push(`${p}: higher-lower feedback needs a single-note target`);
    }
    if (t.kind === 'chord') {
      if (!fails(() => parseChordSymbol(t.chord))) {
        const chord: Chord = parseChordSymbol(t.chord);
        if (chord.bass !== undefined && t.inversion !== undefined) out.push(`${p}: a chord target cannot have both a slash bass and an inversion`);
      }
      if (t.inversion !== undefined && !fails(() => parseChordSymbol(t.chord))) {
        const n = chordPitchClasses(parseChordSymbol(t.chord)).length;
        if (t.inversion >= n) out.push(`${p}: ${t.chord} has no inversion ${t.inversion}`);
      }
    }
    if ((t.kind === 'keys' && t.notes.length < 2) || (t.kind === 'sequence' && t.items.length < 2)) {
      out.push(`${p}: keys and sequence targets need at least 2 items`);
    }
    if (t.kind === 'sequence') {
      for (const i of t.items) if ('notes' in i && i.notes.length < 2) out.push(`${p}: a {notes} item needs at least 2 notes`);
    }
    if (t.kind === 'zone' && (t.below === undefined) === (t.above === undefined)) out.push(`${p}: a zone needs exactly one of below/above`);
    if (t.kind === 'pitch' && t.distinct !== undefined && !(Number.isInteger(t.distinct) && t.distinct >= 1 && t.distinct <= 7)) {
      out.push(`${p}: distinct must be 1–7`);
    }
    if (t.kind === 'interval' && !(Number.isInteger(t.semitones) && t.semitones !== 0 && Math.abs(t.semitones) <= 24)) {
      out.push(`${p}: interval semitones must be a non-zero whole number up to 24`);
    }
    out.push(...soundRuleProblems(play, p));
  }
  return out;
};

/** How-it-sounds rules of a play task (touch / pedal / length), see docs/COURSES.md. */
function soundRuleProblems(play: PlaySpec, p: string): string[] {
  const out: string[] = [];
  const t = play.target;
  const items = t.kind === 'sequence' ? t.items.length : 1;
  if (play.touch) {
    // Without a touch-sensitive piano the rule is waived, so the example has to teach it.
    if (!play.sound) out.push(`${p}: a touch rule needs a "Hear it" sound that shows the touch`);
    if (play.touch.kind === 'louder' && items < 2) out.push(`${p}: touch 'louder' needs a sequence (soft first, then loud)`);
    if (play.touch.kind === 'lean') {
      const every = play.touch.every;
      if (!(Number.isInteger(every) && every >= 2 && every <= 4)) out.push(`${p}: touch 'lean' needs every 2–4`);
      else if (items <= every - 1 || items < 2) out.push(`${p}: touch 'lean' needs a sequence with firm and light items`);
    }
    if (t.kind === 'any' || t.kind === 'zone') out.push(`${p}: a touch rule needs a real target, not '${t.kind}'`);
  }
  if (play.pedal && play.length) out.push(`${p}: a play task takes a pedal rule or a length rule, not both`);
  if (play.pedal?.kind === 'ring' && t.kind === 'sequence') out.push(`${p}: pedal 'ring' needs a single target, not a sequence`);
  if (play.pedal?.kind === 'change' && !(t.kind === 'sequence' && t.items.length >= 2 && t.items.every((i) => 'chord' in i || 'notes' in i))) {
    out.push(`${p}: pedal 'change' needs a sequence of at least 2 chords`);
  }
  if (play.length) {
    const { kind, ms } = play.length;
    const [lo, hi] = kind === 'held' ? [500, 5000] : [150, 1000];
    if (!(Number.isFinite(ms) && ms >= lo && ms <= hi)) out.push(`${p}: length '${kind}' needs ms ${lo}–${hi}`);
  }
  return out;
}

const wordingRules: Rule = (course) => {
  const out: string[] = [];
  for (const item of walk(course)) {
    const p = item.where.path;
    const texts = textsOf(item);
    const l1 = item.where.lesson ? item.where.lesson.level === 1 : item.where.unit.lessons.every((l) => l.level === 1);
    if (l1) {
      for (const t of texts) {
        const m = OCTAVE_NAME.exec(t);
        if (m) out.push(`${p}: Level 1 text uses the octave name "${m[0]}": "${t}"`);
      }
    }
    if (item.role === 'recap') {
      for (const t of texts) {
        for (const re of RECAP_BANNED) if (re.test(t)) out.push(`${p}: recap cards must stand alone — avoid "${re.source}" in "${t}"`);
      }
    }
  }
  for (const { lesson } of lessonsOf(course)) {
    if (lesson.level !== 1) continue;
    for (const t of [lesson.title, lesson.summary]) {
      const m = OCTAVE_NAME.exec(t);
      if (m) out.push(`${course.id} › ${lesson.id}: Level 1 title/summary uses the octave name "${m[0]}"`);
    }
  }
  return out;
};

const goalRules: Rule = (course) => {
  const out: string[] = [];
  for (const { lesson } of lessonsOf(course)) {
    for (const s of lesson.steps) {
      const p = `${course.id} › ${lesson.id} › ${s.id}`;
      if (s.kind === 'practice') {
        const g = s.goal;
        if (!(g.accuracy >= 0.5 && g.accuracy <= 0.95)) out.push(`${p}: accuracy must be 0.5–0.95`);
        if (g.minTempo !== undefined && !(g.minTempo >= 0.5 && g.minTempo <= 1)) out.push(`${p}: minTempo must be 0.5–1`);
        if (g.minGuideLevel !== undefined && !(Number.isInteger(g.minGuideLevel) && g.minGuideLevel >= 0 && g.minGuideLevel <= 4)) {
          out.push(`${p}: minGuideLevel must be 0–4`);
        }
        if (g.loops !== undefined && !(Number.isInteger(g.loops) && g.loops >= 1 && g.loops <= 8)) out.push(`${p}: loops must be 1–8`);
        out.push(...soundGoalProblems(s, p));
        if (!['both', 'left', 'right'].includes(s.hands)) out.push(`${p}: hands must be both/left/right`);
        // Time budget: one practice step must fit in the lesson's minutes at the starting tempo.
        const chart = hasStyle(s.styleId) ? safeChart(s.chart, s.styleId) : null;
        if (chart) {
          const tempo = Math.max(START_TEMPO[lesson.level], g.minTempo ?? 0.5);
          const loops = g.loops ?? (chartBars(chart) >= 16 ? 1 : 2);
          const style = getStyle(s.styleId);
          const beats = style.beatsPerBar === 3 && chart.beatsPerBar !== 3 ? (chart.totalBeats / chart.beatsPerBar) * 3 : chart.totalBeats;
          const minutes = (beats / (chart.bpm * tempo)) * loops;
          if (minutes > lesson.minutes) out.push(`${p}: about ${minutes.toFixed(1)} min of playing, but the lesson says ${lesson.minutes}`);
        }
      }
      if (s.kind === 'memory') {
        if (!(Number.isInteger(s.goal.roundsWon) && s.goal.roundsWon >= 1 && s.goal.roundsWon <= 5)) out.push(`${p}: roundsWon must be 1–5`);
        if (s.startLevel !== undefined && ![1, 2, 3, 4, 5].includes(s.startLevel)) out.push(`${p}: startLevel must be 1–5`);
      }
      if (s.kind === 'colour') {
        if (!(Number.isInteger(s.goal.tries) && s.goal.tries >= 1 && s.goal.tries <= 5)) out.push(`${p}: tries must be 1–5`);
        const chart = safeChart(s.chart, undefined);
        if (chart && !fails(() => getTechnique(s.technique))) {
          let changed = false;
          try {
            changed = JSON.stringify(applyColour(chart, s.technique).events) !== JSON.stringify(chart.events);
          } catch {
            changed = false;
          }
          if (!changed && !DESCRIBED_TECHNIQUES.has(s.technique)) {
            out.push(`${p}: colour technique "${s.technique}" is not detectable on this chart`);
          }
        }
      }
    }
  }
  return out;
};

/**
 * Pedal and touch goals of a practice step. A touch goal must be something the step's own arrangement
 * can show: 'lean' needs both accented and other strikes for the hands that play, 'bass' needs both
 * hands, 'even' needs a style whose feel has no accents.
 */
function soundGoalProblems(s: Extract<Step, { kind: 'practice' }>, p: string): string[] {
  const out: string[] = [];
  const g = s.goal;
  if (g.pedal !== undefined && g.pedal !== 'dry' && !(g.pedal.clean >= 0.5 && g.pedal.clean <= 1)) {
    out.push(`${p}: pedal goal must be 'dry' or { clean: 0.5–1 }`);
  }
  if (g.touch === undefined || !hasStyle(s.styleId)) return out;
  const feel = styleFeel(s.styleId);
  const chart = safeChart(s.chart, s.styleId);
  if (!feel) return [...out, `${p}: touch goal on a style without a feel record`];
  if (!chart) return out;
  const arr = arrange(chart, s.styleId, { simplify: s.simplify, lhSimple: s.lhSimple });
  const bpb = arr.chart.beatsPerBar;
  const strikes = arr.steps.flatMap((st) => {
    const notes = playerNotes(st, s.hands);
    const pos = ((st.startBeat % bpb) + bpb) % bpb;
    return [...new Set(notes.map((n) => n.hand))].map((hand) => ({ hand, accent: isAccentPos(pos, feel.accents) }));
  });
  if (g.touch === 'lean' && !(strikes.some((x) => x.accent) && strikes.some((x) => !x.accent))) {
    out.push(`${p}: touch 'lean' needs accented and other beats for hands '${s.hands}' in style ${s.styleId}`);
  }
  if (g.touch === 'bass' && !(s.hands === 'both' && strikes.some((x) => x.hand === 'L') && strikes.some((x) => x.hand === 'R'))) {
    out.push(`${p}: touch 'bass' needs a both-hands step with notes in each hand`);
  }
  if (g.touch === 'even' && feel.accents.length > 0) out.push(`${p}: touch 'even' needs a style whose feel has no accents (${s.styleId} leans)`);
  return out;
}

const seasonalRules: Rule = (course) => {
  const out: string[] = [];
  for (const unit of course.units) {
    for (const lesson of unit.lessons) {
      if (lesson.song) {
        const song = resolve(lesson.song);
        if (song && !song.tags.includes('christmas') && course.id === 'christmas-carols') {
          out.push(`${course.id} › ${lesson.id}: song ${lesson.song} is not tagged 'christmas'`);
        }
      }
      if (unit.id !== 'xm-first') continue;
      for (const s of lesson.steps) {
        if (s.kind !== 'practice' || s.optional) continue;
        const chart = hasStyle(s.styleId) ? safeChart(s.chart, s.styleId) : null;
        const bad = chart?.events.find((e) => (e.chord.quality !== 'maj' && e.chord.quality !== 'min') || e.chord.bass !== undefined);
        if (bad) out.push(`${course.id} › ${lesson.id} › ${s.id}: xm-first practice charts use plain major/minor triads only (found ${chordSymbol(bad.chord)})`);
      }
    }
  }
  return out;
};

/** Intro pages and band steps (Chord loops, Christmas carols). */
const introBandRules: Rule = (course) => {
  const out: string[] = [];
  for (const { lesson } of lessonsOf(course)) {
    for (const s of lesson.steps) {
      const p = `${course.id} › ${lesson.id} › ${s.id}`;
      if (s.kind === 'intro') {
        if (!s.mood.trim()) out.push(`${p}: an intro needs a mood`);
        if (s.text.length < 1 || s.text.length > 2) out.push(`${p}: an intro needs 1–2 short paragraphs`);
        for (const t of s.text) if (!t.trim() || t.length > 300) out.push(`${p}: intro paragraphs must be 1–300 chars (${t.length})`);
        if (s.chords.length < 2 || s.chords.length > 8) out.push(`${p}: an intro shows 2–8 chord chips`);
        for (const c of s.chords) if (fails(() => parseChordSymbol(c))) out.push(`${p}: chip "${c}" does not parse`);
        if (s.rhythms.length < 1 || s.rhythms.length > 4) out.push(`${p}: an intro suggests 1–4 rhythms`);
        for (const r of s.rhythms) {
          if (!hasStyle(r.styleId)) out.push(`${p}: unknown rhythm ${r.styleId}`);
          if (!r.note.trim() || r.note.length > 40) out.push(`${p}: rhythm notes are 1–40 chars`);
        }
        if (s.styleId !== undefined && !hasStyle(s.styleId)) out.push(`${p}: unknown style ${s.styleId}`);
        if ((s.heardIn?.length ?? 0) > 6) out.push(`${p}: at most 6 famous songs`);
        for (const h of s.heardIn ?? []) if (!h.title.trim() || !h.artist.trim()) out.push(`${p}: a famous song needs a title and an artist`);
        if (s.story !== undefined && (!s.story.trim() || s.story.length > 240)) out.push(`${p}: a story is one sentence (≤ 240 chars)`);
        out.push(...chartSpecProblems(s.chart, s.styleId ?? s.rhythms[0]?.styleId, p));
      }
      if (s.kind === 'band') {
        const song = resolve(s.song);
        if (!song) out.push(`${p}: unknown song ${s.song}`);
        for (const id of s.styles ?? []) if (!hasStyle(id)) out.push(`${p}: unknown rhythm ${id}`);
        // The intro shows exactly the chords the band step plays (as written).
        const intro = lesson.steps.find((x) => x.kind === 'intro');
        if (song && intro && intro.kind === 'intro') {
          const own = [...new Set(song.chart.events.map((e) => chordSymbol(e.chord, song.chart.key, song.chart.mode)))].sort();
          const shown = [...new Set(intro.chords)].sort();
          if (own.join(' ') !== shown.join(' ')) out.push(`${p}: the intro shows ${shown.join(' ')} but ${s.song} plays ${own.join(' ')}`);
        }
        // First carols: with easy chords (levels 1–2) every chord is a plain triad.
        if (song && course.id === 'christmas-carols' && lesson.level === 1) {
          const bad = easyChart(song.chart).events.find((e) => !['maj', 'min', 'dim'].includes(e.chord.quality));
          if (bad) out.push(`${p}: with easy chords ${s.song} still has ${chordSymbol(bad.chord)}`);
        }
      }
    }
  }
  return out;
};

const RULES: [string, Rule][] = [
  ['ids are kebab-case, prefixed and unique within a lesson', idRules],
  ['levels are valid and never go down within a unit', levelRules],
  ['lessons, units and checks have the right shape', shapeRules],
  ['notes, chords, charts, styles, sounds and diagrams are valid', musicRules],
  ['quizzes and drills are valid', quizRules],
  ['play tasks follow the hint, check and target rules', playRules],
  ['wording: no octave names at Level 1; recap cards stand alone', wordingRules],
  ['chords are taught before they are played', chordsTaughtProblems],
  ['practice, memory and colour goals are reachable and fit the time', goalRules],
  ['seasonal content: carols resolve, first carols use triads', seasonalRules],
  ['intro pages and band steps are valid', introBandRules],
];

// ─── Tests ───────────────────────────────────────────────────────────────────

describe.each(ALL_COURSES.map((c) => [c.id, c] as const))('course %s', (_id, course) => {
  it.each(RULES)('%s', (_name, rule) => {
    expect(rule(course)).toEqual([]);
  });
});

describe('the catalog', () => {
  it('has unique course, unit and lesson ids across all courses', () => {
    const ids = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i);
    expect(ids(COURSES.map((c) => c.id))).toEqual([]);
    expect(ids(COURSES.flatMap((c) => c.units.map((u) => u.id)))).toEqual([]);
    expect(ids(COURSES.flatMap((c) => lessonsOf(c).map(({ lesson }) => lesson.id)))).toEqual([]);
    expect(CATALOG.courses.length).toBe(COURSES.length);
  });

  it('lists First Steps first, for beginners', () => {
    expect(COURSES[0].id).toBe('first-steps');
    expect(FIRST_STEPS.forBeginners).toBe(true);
  });

  it('keeps the template out of the registry', () => {
    expect(COURSES.some((c) => c.id === TEMPLATE_COURSE.id)).toBe(false);
  });

  it('marks every First Steps lesson Level 1 with no octave note names anywhere', () => {
    for (const { lesson } of lessonsOf(FIRST_STEPS)) expect(lesson.level).toBe(1);
  });
});

describe('the validator itself', () => {
  // A tiny broken course proves the rules catch what they claim to catch.
  const broken: Course = {
    id: 'template',
    title: 'Broken',
    tagline: 'x',
    description: 'x',
    icon: 'keys',
    units: [
      {
        id: 'tpl-u',
        title: 'U',
        summary: 'S',
        lessons: [
          {
            id: 'tpl-bad',
            title: 'Bad',
            level: 1,
            minutes: 5,
            summary: 'S',
            steps: [
              { id: 'r1', kind: 'read', title: 'R', text: ['Play C4 now.'] },
              {
                id: 'p1',
                kind: 'play',
                title: 'P',
                play: { prompt: 'Play it.', target: { kind: 'chord', chord: 'Ebmaj7' }, show: 'none', hints: ['nope'] },
              },
            ],
            recap: [
              { id: 'k1', kind: 'play', play: { prompt: 'Play the same chord here.', target: { kind: 'chord', chord: 'C' }, show: 'lit' } },
            ],
          },
        ],
      },
    ],
  };

  it('reports octave names at Level 1 and non-standalone recap wording', () => {
    const probs = wordingRules(broken).join('\n');
    expect(probs).toMatch(/octave name "C4"/);
    expect(probs).toMatch(/stand alone/);
  });

  it('reports hints without show hint and lit recap cards', () => {
    const probs = playRules(broken).join('\n');
    expect(probs).toMatch(/hints need show 'hint'/);
    expect(probs).toMatch(/must not use show 'lit'/);
  });

  it('reports chords played before they are taught', () => {
    expect(chordsTaughtProblems(broken).join('\n')).toMatch(/plays Ebmaj7 before it is taught/);
  });

  it('solves play tasks with their own answer keys', () => {
    expect(() => solveWithAnswerKeys({ prompt: 'x', target: { kind: 'chord', chord: 'C', inversion: 1 } }, true)).not.toThrow();
    expect(() => solveWithAnswerKeys({ prompt: 'x', target: { kind: 'pitch', pitch: 'C', distinct: 3 } }, true)).not.toThrow();
  });

  it('reports sound rules that cannot work: touch without an example, pedal with length, odd targets and times', () => {
    const C2: PlayTarget = { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'C' }] };
    const sound: SoundSpec = { kind: 'chords', chords: ['C'] };
    expect(soundRuleProblems({ prompt: 'x', target: C2, touch: { kind: 'louder' }, sound }, 'p')).toEqual([]);
    expect(soundRuleProblems({ prompt: 'x', target: C2, touch: { kind: 'louder' } }, 'p').join()).toMatch(/needs a "Hear it" sound/);
    expect(soundRuleProblems({ prompt: 'x', target: { kind: 'chord', chord: 'C' }, touch: { kind: 'louder' }, sound }, 'p').join()).toMatch(/'louder' needs a sequence/);
    expect(soundRuleProblems({ prompt: 'x', target: C2, touch: { kind: 'lean', every: 3 }, sound }, 'p').join()).toMatch(/firm and light items/);
    expect(soundRuleProblems({ prompt: 'x', target: C2, touch: { kind: 'lean', every: 7 }, sound }, 'p').join()).toMatch(/every 2–4/);
    expect(soundRuleProblems({ prompt: 'x', target: { kind: 'any' }, touch: { kind: 'even' }, sound }, 'p').join()).toMatch(/needs a real target/);
    expect(soundRuleProblems({ prompt: 'x', target: C2, pedal: { kind: 'ring' } }, 'p').join()).toMatch(/'ring' needs a single target/);
    expect(soundRuleProblems({ prompt: 'x', target: { kind: 'chord', chord: 'C' }, pedal: { kind: 'change' } }, 'p').join()).toMatch(/at least 2 chords/);
    expect(soundRuleProblems({ prompt: 'x', target: { kind: 'chord', chord: 'C' }, pedal: { kind: 'ring' }, length: { kind: 'held', ms: 2000 } }, 'p').join()).toMatch(/not both/);
    expect(soundRuleProblems({ prompt: 'x', target: C2, length: { kind: 'held', ms: 100 } }, 'p').join()).toMatch(/ms 500–5000/);
    expect(soundRuleProblems({ prompt: 'x', target: C2, length: { kind: 'short', ms: 5000 } }, 'p').join()).toMatch(/ms 150–1000/);
  });

  it('solves pedal and length tasks the way their rule asks, without a piano', () => {
    const C: PlayTarget = { kind: 'chord', chord: 'C' };
    const CG: PlayTarget = { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'G' }, { chord: 'Am' }] };
    for (const narrow of [false, true]) {
      expect(() => solveWithAnswerKeys({ prompt: 'x', target: C, pedal: { kind: 'ring' } }, narrow)).not.toThrow();
      expect(() => solveWithAnswerKeys({ prompt: 'x', target: CG, pedal: { kind: 'change' } }, narrow)).not.toThrow();
      expect(() => solveWithAnswerKeys({ prompt: 'x', target: C, length: { kind: 'held', ms: 2500 } }, narrow)).not.toThrow();
      expect(() => solveWithAnswerKeys({ prompt: 'x', target: CG, length: { kind: 'short', ms: 300 } }, narrow)).not.toThrow();
      expect(() => solveWithAnswerKeys({ prompt: 'x', target: CG, touch: { kind: 'louder' }, sound: { kind: 'chords', chords: ['C'] } }, narrow)).not.toThrow();
    }
  });

  it('reports pedal and touch goals the step cannot show', () => {
    const step = (styleId: string, hands: 'both' | 'left' | 'right', goal: PracticeGoal): Extract<Step, { kind: 'practice' }> => ({
      id: 'pr1', kind: 'practice', title: 'T', text: 'x', styleId, hands, goal,
      chart: styleId === 'waltz'
        ? { from: 'numerals', numerals: ['I', 'IV', 'I', 'V'], key: 'C', beatsPerBar: 3 }
        : { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' },
    });
    expect(soundGoalProblems(step('waltz', 'both', { accuracy: 0.8, touch: 'lean' }), 'p')).toEqual([]);
    expect(soundGoalProblems(step('waltz', 'both', { accuracy: 0.8, touch: 'bass' }), 'p')).toEqual([]);
    expect(soundGoalProblems(step('broken', 'right', { accuracy: 0.8, touch: 'even', pedal: { clean: 0.6 } }), 'p')).toEqual([]);
    expect(soundGoalProblems(step('reggae', 'right', { accuracy: 0.8, pedal: 'dry' }), 'p')).toEqual([]);
    // The right hand of a waltz only plays beats 2 and 3: nothing leans.
    expect(soundGoalProblems(step('waltz', 'right', { accuracy: 0.8, touch: 'lean' }), 'p').join()).toMatch(/needs accented and other beats/);
    expect(soundGoalProblems(step('waltz', 'right', { accuracy: 0.8, touch: 'bass' }), 'p').join()).toMatch(/both-hands step/);
    expect(soundGoalProblems(step('waltz', 'both', { accuracy: 0.8, touch: 'even' }), 'p').join()).toMatch(/no accents/);
    expect(soundGoalProblems(step('broken', 'right', { accuracy: 0.8, pedal: { clean: 0.2 } }), 'p').join()).toMatch(/clean: 0\.5–1/);
  });

  it('allows chord names like G7 and C9 at Level 1', () => {
    expect(OCTAVE_NAME.test("'7' adds a 7th: G7")).toBe(false);
    expect(OCTAVE_NAME.test('end on C9')).toBe(false);
    expect(OCTAVE_NAME.test('Play F♯4')).toBe(true);
    expect(OCTAVE_NAME.test('Play Bb2')).toBe(true);
  });
});

describe('technique tips', () => {
  const courseIds = new Set(COURSES.map((c) => c.id));

  function actionProblems(target: TipAction): string[] {
    switch (target.to) {
      case 'course':
        return courseIds.has(target.courseId) ? [] : [`course ${target.courseId} does not exist`];
      case 'lesson': {
        const ref = CATALOG.findLesson(target.lessonId);
        if (!ref) return [`lesson ${target.lessonId} does not exist`];
        return ref.course.id === target.courseId ? [] : [`lesson ${target.lessonId} is not in ${target.courseId}`];
      }
      case 'practice':
        return [
          ...(findSong(target.songId) ? [] : [`song ${target.songId} does not resolve`]),
          ...(target.styleId && !hasStyle(target.styleId) ? [`style ${target.styleId} is unknown`] : []),
        ];
      case 'memory':
      case 'colour':
        return findSong(target.songId) ? [] : [`song ${target.songId} does not resolve`];
      default:
        return [];
    }
  }

  it('have unique ids and valid fields', () => {
    const ids = TECHNIQUE_TIPS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const probs: string[] = [];
    for (const t of TECHNIQUE_TIPS) {
      if (!KEBAB.test(t.id)) probs.push(`${t.id}: id must be kebab-case`);
      if (![1, 2, 3].includes(t.level)) probs.push(`${t.id}: level must be 1–3`);
      if (!t.title.trim() || t.title.length > 40) probs.push(`${t.id}: title must be 1–40 chars`);
      if (!t.text.trim() || t.text.length > 160) probs.push(`${t.id}: text must be 1–160 chars`);
      probs.push(...seasonProblems(t.season, t.id));
      probs.push(...knownIfProblems(t.requires, t.id));
    }
    expect(probs).toEqual([]);
  });

  it('point at existing courses, lessons and songs', () => {
    const probs = TECHNIQUE_TIPS.flatMap((t) => (t.action ? actionProblems(t.action.target).map((m) => `${t.id}: ${m}`) : []));
    expect(probs).toEqual([]);
  });

  it('use labels that never collide with the Home screen buttons', () => {
    for (const t of TECHNIQUE_TIPS) {
      if (!t.action) continue;
      expect(t.action.label.trim()).not.toBe('');
      for (const re of HOME_LABELS) expect(t.action.label, t.id).not.toMatch(re);
    }
  });

  it('include a tip for every level and the carol season', () => {
    for (const level of [1, 2, 3]) expect(TECHNIQUE_TIPS.some((t) => t.level === level && !t.season)).toBe(true);
    expect(TECHNIQUE_TIPS.find((t) => t.id === 'carol-season')?.season).toEqual({ from: '11-15', to: '01-06' });
  });
});
