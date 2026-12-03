/**
 * The lesson player's step components, chosen through an exhaustive map (a new StepKind fails to
 * compile until it has a view), plus small shared helpers for lesson, check and recap screens.
 */
import type { Level, LessonRef, RecapCard, Step, StepKind } from '../../../courses/types';
import { NoMidiHint } from './NoMidiHint';
import { StepBand } from './StepBand';
import { StepIntro } from './StepIntro';
import { StepLaunch } from './StepLaunch';
import { StepPlay, type ItemMode } from './StepPlay';
import { StepPractice } from './StepPractice';
import { StepQuiz } from './StepQuiz';
import { StepRead } from './StepRead';

export interface StepViewProps<K extends StepKind> {
  lessonRef: LessonRef;
  step: Extract<Step, { kind: K }>;
  /** The step's saved result (0–1), if any. */
  result: number | undefined;
  /** This is the lesson's last step (the forward button reads "Finish lesson"). */
  isLast?: boolean;
  /** The step is finished with this score; `screen` = passed with no-MIDI waivers. */
  onDone(score: number, opts?: { screen?: boolean }): void;
}

export const STEP_VIEWS: { [K in StepKind]: (p: StepViewProps<K>) => JSX.Element } = {
  read: ({ step }) => <StepRead step={step} />,
  // `waived` = a touch rule that could not be checked (no velocity): recorded like the other no-piano waivers.
  play: ({ step, onDone }) => (
    <StepPlay spec={step.play} mode="lesson" onDone={(score, _correct, _skipped, waived) => onDone(score, waived ? { screen: true } : undefined)} />
  ),
  quiz: ({ lessonRef, step, onDone }) => (
    <StepQuiz source={step.quiz} seedText={`${lessonRef.lesson.id}${step.id}`} mode="lesson" onDone={score => onDone(score)} />
  ),
  practice: ({ lessonRef, step, onDone }) => (
    <StepPractice lessonRef={lessonRef} step={step} onDone={(score, waived) => onDone(score, { screen: waived })} />
  ),
  memory: ({ lessonRef, step, result, isLast }) => <StepLaunch lessonRef={lessonRef} step={step} result={result} isLast={isLast} />,
  colour: ({ lessonRef, step, result, isLast }) => <StepLaunch lessonRef={lessonRef} step={step} result={result} isLast={isLast} />,
  intro: ({ step }) => <StepIntro step={step} />,
  band: ({ lessonRef, step, result }) => <StepBand lessonRef={lessonRef} step={step} result={result} />,
};

/** Render the view for any step (the cast is safe: STEP_VIEWS is keyed by the step's own kind). */
export function StepView<K extends StepKind>(p: StepViewProps<K>): JSX.Element {
  const View = STEP_VIEWS[p.step.kind as K] as (props: StepViewProps<K>) => JSX.Element;
  return View(p);
}

export interface CardViewProps {
  card: RecapCard;
  /** Seed text for generated questions and option order (recap: key + today). */
  seedText: string;
  mode: Exclude<ItemMode, 'lesson'>;
  onDone(score: number, correct: boolean, skipped?: boolean): void;
}

/** One recap card / Check item: a quiz, one generated question, or a play item (with the no-piano hint). */
export function CardView({ card, seedText, mode, onDone }: CardViewProps): JSX.Element {
  switch (card.kind) {
    case 'quiz':
      return <StepQuiz source={{ type: 'fixed', spec: card.quiz }} seedText={seedText} mode={mode} onDone={onDone} />;
    case 'drill':
      return <StepQuiz source={{ type: 'drill', gen: card.gen, count: 1, pass: 1 }} seedText={seedText} mode={mode} onDone={onDone} />;
    case 'play':
      return (
        <div className="stack">
          <NoMidiHint />
          <StepPlay spec={card.play} mode={mode} onDone={onDone} />
        </div>
      );
  }
}

/** Steps that need input from the keys (they show the no-piano hint). */
export const KEY_STEPS: ReadonlySet<StepKind> = new Set<StepKind>(['play', 'practice']);

export const LEVEL_NAMES: Record<Level, string> = { 1: 'Beginner', 2: 'Improver', 3: 'Advanced' };

function parseDay(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

/** Whole days from a to b (local YYYY-MM-DD dates). */
function dayGap(a: string, b: string): number {
  const da = parseDay(a);
  const db = parseDay(b);
  if (!da || !db) return NaN;
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

/** "today", "tomorrow", "Thursday" (within a week) or "Thursday 3 December". */
export function dayText(date: string, today: string): string {
  const gap = dayGap(today, date);
  const d = parseDay(date);
  if (!d || Number.isNaN(gap)) return date;
  if (gap <= 0) return 'today';
  if (gap === 1) return 'tomorrow';
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  if (gap < 7) return weekday;
  return `${weekday} ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`;
}

/** "on Thursday" / "tomorrow" / "today", for "We'll check in on this …". */
export function onDayText(date: string, today: string): string {
  const t = dayText(date, today);
  return t === 'today' || t === 'tomorrow' ? t : `on ${t}`;
}
