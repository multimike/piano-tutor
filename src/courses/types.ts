/**
 * Course content model. Courses are data: one file per course in src/courses/content, registered in
 * src/courses/registry.ts. Progress types live in core/types (re-exported here).
 * Content files import only this module, type-only.
 */
import type { GuideLevel, KeyName, Mode } from '../core/types';
export type { CourseProgress, LessonRecord, LessonInProgress, RecapCardState } from '../core/types';

export type Level = 1 | 2 | 3;               // 1 Beginner, 2 Improver, 3 Advanced
/** 'C4' (C4 = MIDI 60), 'F#3', 'Bb2' — theory.parseNoteName. Never shown to learners at L1. */
export type NoteName = string;
/** 'C', 'F#', 'Bb' — theory.parsePitchClass. */
export type PitchName = string;
/** 'C', 'Am', 'G7', 'F/C', 'Csus4', 'Cadd9', 'C9' — theory.parseChordSymbol. */
export type ChordSymbol = string;
/** Inclusive 'MM-DD' window; may wrap the year end ('11-15' → '01-06'). */
export interface SeasonWindow { from: string; to: string }

/** On-screen picture. Marked keys use the STATIC `colour` layer (never `now`), and never reach the LK-280. */
export interface KeyboardDiagram {
  from: NoteName;                                  // white key
  to: NoteName;                                    // white key, span ≤ 49 keys
  keys?: { note: NoteName; label?: string }[];     // label ≤ 3 chars; black keys MUST carry a label ('C♯','E♭')
  pitches?: PitchName[];                           // also mark every key of these pitch classes
  blackKeys?: boolean;                             // also mark every black key
  labels?: 'none' | 'c' | 'lit';                   // default 'lit'
  keyName?: KeyName;                               // spelling of generated labels (default 'C')
  /**
   * Under the picture, name the step between each marked key and the next one up: "whole" (2 half steps)
   * or "half" (1); any other distance shows its number of half steps. Needs 2 or more marked keys.
   */
  steps?: boolean;
}

export type ChartSpec =
  | { from: 'numerals'; numerals: string[]; key: KeyName; mode?: Mode; beatsPerBar?: 3 | 4;
      barsPerChord?: number; repeats?: number; bpm?: number }
  | { from: 'bars'; bars: string; key: KeyName; mode?: Mode; beatsPerBar: 3 | 4; repeats?: number; bpm?: number }
  | { from: 'song'; songId: string; bpm?: number };   // built-in song's chart (carol-*, prog-*); bpm overrides

/**
 * `velocity` (1–127) plays a part softer or louder than usual, so "Hear it" can show touch. `blur` lets
 * every chord ring on to the end of the part: what a pedal held straight through sounds like.
 */
export type SoundPart =
  | { kind: 'notes'; notes: NoteName[]; together?: boolean; beats?: number; velocity?: number }
  | { kind: 'chords'; chords: ChordSymbol[]; beats?: number; broken?: boolean; velocity?: number; blur?: boolean }
  | { kind: 'groove'; chart: ChartSpec; styleId: string; bars?: number; hands?: 'both' | 'left' | 'right' };
export type SoundSpec =
  | (SoundPart & { bpm?: number })
  | { kind: 'sequence'; parts: SoundPart[]; gapBeats?: number; bpm?: number };   // flat, one bpm
export interface RefSound { label: string; sound: SoundSpec }   // extra "Hear I" / "Hear the bass" buttons

export type PlayItem = { note: NoteName } | { notes: NoteName[] } | { chord: ChordSymbol };
/** 'any' (default) = pitch class; 'exact' = this MIDI note (judged by pitch class for computer-keyboard input). */
export type OctaveRule = 'any' | 'exact';

export type PlayTarget =
  | { kind: 'any' }                                              // any key at all
  | { kind: 'zone'; below?: NoteName; above?: NoteName }         // any key strictly below/above (exactly one given)
  | { kind: 'note'; note: NoteName; octave?: OctaveRule }
  | { kind: 'pitch'; pitch: PitchName; distinct?: number }       // "any C"; distinct = n different keys
  | { kind: 'chord'; chord: ChordSymbol; inversion?: 0 | 1 | 2 | 3 }   // not both slash bass and inversion
  | { kind: 'interval'; from: NoteName; semitones: number }      // learner plays from+semitones
  | { kind: 'keys'; notes: NoteName[]; octave?: OctaveRule }     // ≥ 2; all of them, any order
  | { kind: 'sequence'; items: PlayItem[]; octave?: OctaveRule };// ≥ 2; in order

/**
 * HOW a play task should sound (Pedal & Touch). The right keys always come first; these rules never
 * count as misses and never light a key — a try that misses the rule gets a friendly line and another go.
 *
 * Touch needs a touch-sensitive MIDI keyboard. On the computer keyboard, the on-screen keys or a keyboard
 * that sends one fixed velocity it is waived: any touch passes, and the step says a connected piano lets
 * the app check it. So a task with a touch rule must carry a `sound` ("Hear it") that shows the touch.
 * - 'louder': a sequence whose LAST item is clearly louder than its FIRST (soft, then loud).
 * - 'even': every item about the same strength.
 * - 'lean': a sequence where items 1, 1 + every, 1 + 2·every … are firm and the others lighter
 *   (every 3 = firm-light-light; every 2 with a bass note then a chord = bass under, chords over).
 */
export type TouchRule = { kind: 'louder' } | { kind: 'even' } | { kind: 'lean'; every: number };
/**
 * The sustain pedal in a play task — a real pedal or the virtual one (hold Space or V, or the on-screen
 * Pedal control), so it works without a piano.
 * - 'ring': pedal down, play the target, let go of every key (it rings on), then lift the pedal.
 * - 'change': a sequence of chords: the first under the pedal, each next one with a clean pedal change
 *   (up as you play it, down again right after — the clean / blurred / dry rule of practice/touch).
 */
export type PedalRule = { kind: 'ring' } | { kind: 'change' };
/**
 * Note length in a play task (any input). 'held': the last key that completes an item stays down for at
 * least `ms` (500–5000). 'short': every key of an item is let go within `ms` (150–1000) of being pressed.
 */
export type LengthRule = { kind: 'held'; ms: number } | { kind: 'short'; ms: number };

export interface PlaySpec {
  prompt: string;
  target: PlayTarget;
  /** How it should be struck (waived without a touch-sensitive piano). Needs `sound`. */
  touch?: TouchRule;
  /** What the pedal should do. Not together with `length`. */
  pedal?: PedalRule;
  /** How long the notes should last. Not together with `pedal`. */
  length?: LengthRule;
  /** 'lit' = target lit from the start; 'hint' (default) = hint ladder; 'none' = test (no hints; "Show me" still available). */
  show?: 'lit' | 'hint' | 'none';
  hints?: string[];                                // only allowed when show is 'hint' (validated)
  /** 'higher-lower': a wrong note on a single-note target answers "Higher"/"Lower" and is not a miss. */
  feedback?: 'right-wrong' | 'higher-lower';
  range?: [NoteName, NoteName];                    // overrides the computed range
  sound?: SoundSpec;                               // "Hear it"
  refs?: RefSound[];                               // extra reference buttons (≤ 4)
  success?: string;
}

export interface QuizSpec {
  question: string;
  options: string[];          // 2–5, unique
  answer: number;             // index into options as written
  explain: string;            // one plain sentence, shown after answering
  sound?: SoundSpec;
  refs?: RefSound[];
  diagram?: KeyboardDiagram;
  shuffle?: boolean;          // default true (seeded)
}


export type GeneratedQuiz =
  | { gen: 'high-low' }
  | { gen: 'up-down' }
  | { gen: 'same-different' }
  | { gen: 'major-minor'; roots?: PitchName[] }
  | { gen: 'interval'; semitones: number[] }                     // subset of 1,2,3,4,5,7,12
  | { gen: 'note-name'; from?: NoteName; to?: NoteName; whiteOnly?: boolean }
  | { gen: 'chord-function'; key: KeyName; numerals: string[] }
  | { gen: 'style'; styleIds: string[] }
  | { gen: 'swing-or-straight' }
  | { gen: 'cadence' };

export type QuizSource =
  | { type: 'fixed'; spec: QuizSpec }
  | { type: 'drill'; gen: GeneratedQuiz; count: number; pass: number };   // 1 ≤ pass ≤ count ≤ 10

export interface PracticeGoal {
  accuracy: number;                    // 0.5–0.95
  mode?: 'wait' | 'playalong';         // required mode (absent = either); waived without MIDI
  minTempo?: number;                   // tempoFactor 0.5–1; waived without MIDI
  /** Least help allowed: 0 Full guide … 4 No lights. Absent = any. Pass needs guideLevel ≥ this. */
  minGuideLevel?: GuideLevel;
  /** Auto-check after this many loops; default 1 when the chart is ≥ 16 bars, else 2. */
  loops?: number;
  /**
   * The pedal (real or virtual, so it also works without a piano): `{ clean: 0.6 }` = at least that share
   * (0.5–1) of the pedal changes clean; `'dry'` = no pedal at all.
   */
  pedal?: { clean: number } | 'dry';
  /**
   * Touch: 'lean' = the style's accented beats lead (the style must have accents); 'bass' = the left hand
   * sits a little firmer than the right (a 'both' hands step); 'even' = an even touch. Waived without a
   * touch-sensitive piano, exactly like mode and tempo without MIDI.
   */
  touch?: 'lean' | 'bass' | 'even';
}

interface StepBase {
  id: string;           // kebab-case, unique within the lesson, no '--'
  title: string;
  /** Stretch step: may be skipped without lowering the lesson score. */
  optional?: boolean;
}
/** A drawn picture a read step can show instead of (or with) a keyboard diagram. */
export type LessonPicture =
  | 'finger-numbers'     // both hands, fingers numbered 1 (thumb) to 5
  | 'circle-of-fifths';  // the twelve keys round a clock, sharps going one way and flats the other
export interface ReadStep extends StepBase {
  kind: 'read'; text: string[];                    // 1–3 paragraphs, ≤ 400 chars each
  diagram?: KeyboardDiagram; picture?: LessonPicture; sound?: SoundSpec; refs?: RefSound[]; chords?: ChordSymbol[];
}
export interface PlayStep extends StepBase { kind: 'play'; play: PlaySpec }
export interface QuizStep extends StepBase { kind: 'quiz'; quiz: QuizSource }
export interface PracticeStep extends StepBase {
  kind: 'practice'; text: string; chart: ChartSpec; styleId: string;
  hands: 'both' | 'left' | 'right'; goal: PracticeGoal;
  /** "Listen first": one time through the loop with the band, before Start. Sound only — no keys light. */
  listenFirst?: boolean;
  simplify?: boolean;     // RH reduced to 2 notes (existing ArrangeOptions.simplify)
  lhSimple?: boolean;     // LH single roots instead of octaves (new ArrangeOptions.lhSimple)
}
export interface MemoryStep extends StepBase {
  kind: 'memory'; text: string; chart: ChartSpec; startLevel?: 1 | 2 | 3 | 4 | 5; goal: { roundsWon: number };
  /** By ear: no lights (screen or LK-280) during the Listen phase. */
  byEar?: boolean;
}
export interface ColourStep extends StepBase {
  kind: 'colour'; text: string; chart: ChartSpec; technique: string; goal: { tries: number };
}
/**
 * An introduction page for a chord loop or a song (Chord loops, Christmas carols): its chords as chips you
 * hear AND see (tap one: it plays, and the keyboard below shows its keys — on screen only, never the lit
 * keys), the mood, a few lines on why it sounds the way it does, famous songs that use it (titles only),
 * or the song's story, and the rhythms that suit it (each with ▶ on the chart). One sound for the whole
 * page ("Hear it"). Nothing to answer: read, listen, look, then Next.
 */
export interface IntroStep extends StepBase {
  kind: 'intro';
  /** Chord numbers, e.g. 'I – V – vi – IV'. */
  numerals?: string;
  /** A few mood words, e.g. 'uplifting, anthemic'. */
  mood: string;
  text: string[];                                  // 1–2 short paragraphs, ≤ 300 chars each
  chords: ChordSymbol[];                           // 2–8 chips; they count as taught
  chart: ChartSpec;                                // the loop or song (for "Hear it" and the rhythm previews)
  /** The rhythm "Hear it" plays (the first of `rhythms` when absent). */
  styleId?: string;
  /** Famous songs built on this loop (title and artist only — never words or melody). 0–6. */
  heardIn?: { title: string; artist: string; year?: number }[];
  /** A song's story in one sentence (carols). */
  story?: string;
  /** Rhythms that suit it: 1–4, each with one short note ("the classic"). */
  rhythms: { styleId: string; note: string }[];
}

/**
 * Play it with the band, at your level: opens the full Practice screen on `song` (rhythm, level, key,
 * speed, hands and Wait for me all to hand there) with a "Back to lesson" banner. The step is done when
 * you play it through once at any level (a meaningful session at 70% or better).
 */
export interface BandStep extends StepBase {
  kind: 'band';
  text: string;
  /** A built-in song (`prog-*`, `carol-*`, `jul-*`). */
  song: string;
  /** Rhythms to choose from (first = suggested); absent = the song's own feel only. */
  styles?: string[];
}

export type Step = ReadStep | PlayStep | QuizStep | PracticeStep | MemoryStep | ColourStep | IntroStep | BandStep;
export type StepKind = Step['kind'];
export type SongStep = PracticeStep | MemoryStep | ColourStep;

/** Recap cards, unit-Check items and lesson Quick-check items share one shape. */
export type RecapCard =
  | { id: string; kind: 'quiz'; quiz: QuizSpec }
  | { id: string; kind: 'drill'; gen: GeneratedQuiz }            // one generated question
  | { id: string; kind: 'play'; play: PlaySpec };                // show must not be 'lit'

/** "Probably known" when ALL listed conditions hold (absent → never). */
export interface KnownIf {
  chords?: ChordSymbol[];                          // all in profile.chordsKnown
  styles?: { styleId: string; mastery: number }[]; // patternMastery ≥ mastery
  lessons?: string[];                              // all done (profile.lessons)
}

export interface Lesson {
  id: string;            // globally unique, kebab, course prefix (fs-, th-, cc-, bw-, rp-, ear-, xm-, pt-), no '--'
  title: string;
  level: Level;
  minutes: number;       // 2–15
  summary: string;       // one line
  steps: Step[];         // ≥ 2, at least one non-read
  recap: RecapCard[];    // 1–3; also the lesson's Quick check
  knownIf?: KnownIf;
  /** Lessons that help first (soft pointer, never a lock). Ids must exist. */
  helpfulFirst?: string[];
  /** A built-in song this lesson teaches (carols): the completion panel offers "Add to my songs". */
  song?: string;
}
export interface UnitCheck { intro: string; items: RecapCard[]; pass?: number }   // 2–6 items, pass default 0.8
export interface Unit {
  id: string;            // globally unique, course prefix, no '--'
  title: string; summary: string; lessons: Lesson[]; check?: UnitCheck;
}
export type CourseIcon = 'keys' | 'theory' | 'colour' | 'boogie' | 'rhythm' | 'ear' | 'carol' | 'pedal' | 'loops';
export interface Course {
  id: string; title: string; tagline: string; description: string; icon: CourseIcon;
  units: Unit[]; season?: SeasonWindow; forBeginners?: boolean;
}

export interface LessonRef { course: Course; unit: Unit; lesson: Lesson; index: number; unitIndex: number }
export interface Catalog {
  courses: readonly Course[];                                     // registry order
  getCourse(id: string): Course | undefined;
  findUnit(unitId: string): { course: Course; unit: Unit; unitIndex: number } | undefined;
  findLesson(lessonId: string): LessonRef | undefined;
  lessonsOf(course: Course): LessonRef[];                         // flattened, in order
  allLessons(): LessonRef[];
  cardKey(lessonId: string, cardId: string): string;              // `${lessonId}:${cardId}`
  lessonCardKeys(lesson: Lesson): string[];
  findCard(key: string): { ref: LessonRef; card: RecapCard } | undefined;
}

// Tips
export type TipAction =
  | { to: 'recap' } | { to: 'course'; courseId: string } | { to: 'lesson'; courseId: string; lessonId: string }
  | { to: 'practice'; songId: string; styleId?: string } | { to: 'memory'; songId: string }
  | { to: 'colour'; songId: string } | { to: 'library' } | { to: 'jam' };
export interface TechniqueTip {
  id: string; level: Level; title: string; text: string;          // title ≤ 40, text ≤ 160 chars
  action?: { label: string; target: TipAction }; season?: SeasonWindow; requires?: KnownIf;
  /** About the lit-key keyboard's lights: shown only to learners who have one set up. */
  litKeys?: boolean;
}
export interface Tip {
  id: string;
  kind: 'recap' | 'start' | 'lesson' | 'technique' | 'freshen' | 'seasonal';
  title: string; text: string; action?: { label: string; target: TipAction };
}
