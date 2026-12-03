/**
 * Lesson player — one course lesson, step by step (read, play, quiz, practice, memory, colour).
 *
 * - Starts at the route's stepId, else where the learner left off (course progress `current`), else 0.
 * - Writes nothing on mount: the first write is the first Next or the first finished step
 *   (saveLessonStep, which also creates the course entry).
 * - After the last step: completeLesson (schedules the lesson's recap cards) and a completion panel
 *   (with "Today's session: next — …" while a plan for today is stored).
 * - Lights: only play steps (useSteadyLights) and practice steps (the practice hook) light keys, steady.
 *   No celebration lights; a short sound (audio.celebrate) is fine.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { findSong } from '../../core/curriculum';
import { lessonScore, nextLessonAfter, starsFor } from '../../courses/model';
import { CATALOG } from '../../courses/registry';
import type { Lesson, LessonRef } from '../../courses/types';
import { useApp, useProfile } from '../AppContext';
import { EmptyState, ProgressBar } from '../components/common';
import { TodayNext } from '../components/TodayNext';
import { useToday } from '../hooks';
import type { Screen } from '../services';
import { NoMidiHint } from './lesson/NoMidiHint';
import { KEY_STEPS, LEVEL_NAMES, onDayText, StepView } from './lesson/stepViews';
import './LessonScreen.css';

export interface LessonScreenProps {
  courseId: string;
  lessonId: string;
  stepId?: string;
}

/** Extra lesson-specific pointers on the completion panel. */
const COMPLETION_POINTERS: Record<string, { text: string; label?: string; to?: Screen }> = {
  'fs-first-play-along': {
    text: 'Play this loop in any key and any rhythm in Jam, or carry on here.',
    label: 'Open Jam',
    to: { name: 'jam', progressionId: 'pop-axis' },
  },
  'cl-pop-axis': {
    text: 'Take the Pop Axis anywhere: any key, any rhythm, in Jam.',
    label: 'Jam with the Pop Axis',
    to: { name: 'jam', progressionId: 'pop-axis' },
  },
};

/**
 * The new lesson frame (goal line, step track with stars, star total) is a trial: only lessons that set
 * `achievement` use it; every other lesson keeps the plain progress bar until the trial is approved.
 */
export function usesStarFrame(lesson: Lesson): boolean {
  return lesson.achievement !== undefined;
}

/** The stars a step's result earns (practice steps score accuracy; the rest score tries). */
export function stepStars(step: Lesson['steps'][number], score: number | undefined): 0 | 1 | 2 | 3 {
  return step.kind === 'read' ? 0 : starsFor(score, step.kind === 'practice' ? 'practice' : 'task');
}

/** Stars earned over a lesson's steps. */
export function lessonStars(lesson: Lesson, results: Record<string, number>): number {
  return lesson.steps.reduce((sum, s) => sum + stepStars(s, results[s.id]), 0);
}

/** The goal is met when every required practice step was played (a lesson without practice: when finished). */
function achievementMet(lesson: Lesson, results: Record<string, number>): boolean {
  return lesson.steps.every(s => s.kind !== 'practice' || s.optional === true || (results[s.id] ?? 0) > 0);
}

export function LessonScreen({ courseId, lessonId, stepId }: LessonScreenProps): JSX.Element {
  const { navigate } = useApp();
  const ref = CATALOG.findLesson(lessonId);
  if (!ref) {
    return (
      <div className="ls stack-lg">
        <h1>Lesson</h1>
        <EmptyState
          icon="📖"
          title="We couldn't find that lesson"
          text="It may have moved. The course page lists every lesson."
          action={(
            <button type="button" className="btn btn-primary" onClick={() => navigate(CATALOG.getCourse(courseId) ? { name: 'course', courseId } : { name: 'courses' })}>
              {CATALOG.getCourse(courseId) ? 'Back to course' : 'See all courses'}
            </button>
          )}
        />
      </div>
    );
  }
  return <LessonPlayer lessonRef={ref} routeStepId={stepId} />;
}

interface Completion { score: number; due: string | null; stars: number; met: boolean; results: Record<string, number> }

function scoreLine(score: number): string {
  if (score >= 0.85) return 'Lovely work.';
  if (score >= 0.6) return 'Nicely done.';
  return 'Done — the recap will bring this back so it sticks.';
}

function LessonPlayer({ lessonRef, routeStepId }: { lessonRef: LessonRef; routeStepId?: string }): JSX.Element {
  const { services, navigate, toast, unlockAudio, screen } = useApp();
  const profile = useProfile();
  const today = useToday();
  const { course, unit, lesson, unitIndex } = lessonRef;
  const steps = lesson.steps;
  const n = steps.length;
  const run = screen.name === 'lesson' ? screen.run ?? 0 : 0;

  const current = profile.courses[course.id]?.current;
  const sameLesson = current?.lessonId === lesson.id;

  const [index, setIndex] = useState(() => {
    const byRoute = routeStepId ? steps.findIndex(s => s.id === routeStepId) : -1;
    if (byRoute >= 0) return byRoute;
    const byCurrent = sameLesson && current ? steps.findIndex(s => s.id === current.stepId) : -1;
    return byCurrent >= 0 ? byCurrent : 0;
  });
  const [localResults, setLocalResults] = useState<Record<string, number>>({});
  const [screenUsed, setScreenUsed] = useState(false);
  const [completion, setCompletion] = useState<Completion | null>(null);

  const stored = sameLesson && current ? current.results : {};
  const results: Record<string, number> = { ...stored };
  for (const [k, v] of Object.entries(localResults)) results[k] = Math.max(v, results[k] ?? 0);
  const screenFlag = screenUsed || (sameLesson && current?.screen === true);

  const step = steps[Math.min(index, n - 1)];
  const isLast = index >= n - 1;
  const complete = step.kind === 'read' || results[step.id] !== undefined;

  // Focus the new step's heading when the step changes (not on first mount).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    headingRef.current?.focus();
  }, [index]);
  useEffect(() => { if (completion) doneRef.current?.focus(); }, [completion]);

  const save = (resumeAt: string, result?: { stepId: string; score: number; screen?: boolean }) => {
    try {
      services.profiles.saveLessonStep(profile.id, course.id, lesson.id, resumeAt, today, result);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save your progress.', 'warn');
    }
  };

  const onDone = (score: number, opts?: { screen?: boolean }) => {
    const s = Math.round(Math.max(0, Math.min(1, score)) * 100) / 100;
    setLocalResults(r => ({ ...r, [step.id]: Math.max(s, r[step.id] ?? 0) }));
    if (opts?.screen) setScreenUsed(true);
    save(step.id, { stepId: step.id, score: s, ...(opts?.screen ? { screen: true } : {}) });
  };

  const finish = (final: Record<string, number>) => {
    const score = lessonScore(lesson, final);
    const keys = CATALOG.lessonCardKeys(lesson);
    let due: string | null = null;
    try {
      const after = services.profiles.completeLesson(profile.id, course.id, lesson.id, score, today, keys, screenFlag ? { via: 'screen' } : undefined);
      const dues = keys.map(k => after.recap[k]?.due).filter((d): d is string => typeof d === 'string').sort();
      due = dues[0] ?? null;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save your progress.', 'warn');
    }
    // Keep the results the lesson finished with: completing it clears the stored ones.
    setCompletion({ score, due, stars: lessonStars(lesson, final), met: achievementMet(lesson, final), results: { ...final } });
    services.audio.celebrate();
  };

  const advance = (final: Record<string, number>, skippedResult?: { stepId: string; score: number }) => {
    if (isLast) { finish(final); return; }
    const next = steps[index + 1];
    save(next.id, skippedResult);
    setIndex(index + 1);
  };

  const goNext = () => { if (complete) advance(results); };
  const skip = () => {
    if (!step.optional && step.kind !== 'read' && results[step.id] === undefined) {
      setLocalResults(r => ({ ...r, [step.id]: 0 }));
      advance({ ...results, [step.id]: 0 }, { stepId: step.id, score: 0 });
    } else {
      advance(results);
    }
  };
  const goBack = () => { if (index > 0) setIndex(index - 1); };

  const positionInUnit = unit.lessons.findIndex(l => l.id === lesson.id);
  const eyebrow = `Unit ${unitIndex + 1} · Lesson ${positionInUnit + 1} · ${LEVEL_NAMES[lesson.level]}`;
  const backToCourse = () => navigate({ name: 'course', courseId: course.id });

  if (completion) {
    return (
      <div className="ls stack-lg">
        <LessonHead eyebrow={eyebrow} title={lesson.title} courseTitle={course.title} onBack={backToCourse} label={`Step ${n} of ${n}`} lesson={lesson} results={completion.results} current={n} />
        <CompletionPanel
          lessonRef={lessonRef}
          completion={completion}
          today={today}
          headingRef={doneRef}
          onAgain={() => { void unlockAudio().catch(() => undefined); navigate({ name: 'lesson', courseId: course.id, lessonId: lesson.id, stepId: steps[0].id, run: run + 1 }); }}
          onCourse={backToCourse}
          onNext={id => { void unlockAudio().catch(() => undefined); navigate({ name: 'lesson', courseId: course.id, lessonId: id }); }}
        />
      </div>
    );
  }

  return (
    <div className="ls stack-lg">
      <LessonHead
        eyebrow={eyebrow}
        title={lesson.title}
        summary={lesson.summary}
        achievement={lesson.achievement}
        courseTitle={course.title}
        onBack={backToCourse}
        label={`Step ${index + 1} of ${n}`}
        lesson={lesson}
        results={results}
        current={index}
      />

      <section className="card ls-step" aria-labelledby="ls-step-h" data-step-kind={step.kind}>
        <div className="ls-step-head">
          <h2 id="ls-step-h" ref={headingRef} tabIndex={-1}>{step.title}</h2>
          {step.optional && <span className="chip chip-teal">{usesStarFrame(lesson) && isLast && step.kind === 'practice' ? 'Encore' : 'Stretch'} — optional</span>}
          {usesStarFrame(lesson) && stepStars(step, results[step.id]) > 0 && (
            <span className="ls-step-stars" role="img" aria-label={`${stepStars(step, results[step.id])} of 3 stars`}>
              {'★'.repeat(stepStars(step, results[step.id]))}
            </span>
          )}
        </div>
        {KEY_STEPS.has(step.kind) && <NoMidiHint />}
        <StepView key={`${step.id}-${run}`} lessonRef={lessonRef} step={step} result={results[step.id]} isLast={isLast} onDone={onDone} />
      </section>

      <nav className="ls-nav" aria-label="Lesson steps">
        <button type="button" className="btn" onClick={goBack} disabled={index === 0}>Back</button>
        <span className="spacer" />
        {!complete && <button type="button" className="btn btn-ghost" onClick={skip}>Skip for now</button>}
        <button type="button" className="btn btn-primary" onClick={goNext} disabled={!complete}>
          {isLast ? 'Finish lesson' : 'Next'}
        </button>
      </nav>
    </div>
  );
}

interface HeadProps {
  eyebrow: string;
  title: string;
  summary?: string;
  /** "You can …": the lesson's goal, shown under the title. */
  achievement?: string;
  courseTitle: string;
  onBack(): void;
  label: string;
  lesson: Lesson;
  results: Record<string, number>;
  /** Index of the step on screen (steps.length once the lesson is complete). */
  current: number;
}

function LessonHead({ eyebrow, title, summary, achievement, courseTitle, onBack, label, lesson, results, current }: HeadProps): JSX.Element {
  return (
    <header className="ls-head">
      <button type="button" className="btn btn-ghost btn-sm ls-back" onClick={onBack}>
        <span aria-hidden="true">← </span>{courseTitle}
      </button>
      <p className="ls-eyebrow">{eyebrow}</p>
      <h1 className="ls-title">{title}</h1>
      {achievement ? (
        <p className="ls-achievement"><span className="ls-achievement-label">Your goal</span> {achievement}</p>
      ) : summary && <p className="muted ls-summary">{summary}</p>}
      {usesStarFrame(lesson)
        ? <StepTrack lesson={lesson} results={results} current={current} label={label} />
        : <ProgressBar value={Math.min(n(lesson), current + 1) / n(lesson)} label={label} />}
    </header>
  );
}

/**
 * The lesson's steps as a row of segments (the progress bar): done ones fill, the one on screen is
 * marked, and each finished step shows its stars. Screen only — never the piano's lights.
 */
const n = (lesson: Lesson): number => Math.max(1, lesson.steps.length);

function StepTrack({ lesson, results, current, label }: { lesson: Lesson; results: Record<string, number>; current: number; label: string }): JSX.Element {
  const n = lesson.steps.length;
  const pct = Math.round((Math.min(n, current + 1) / Math.max(1, n)) * 100);
  return (
    <div className="ls-track-wrap">
      <div className="ls-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
        {lesson.steps.map((s, i) => {
          // A skipped step (a 0 result) is passed, not done: it does not fill.
          const done = (results[s.id] ?? 0) > 0 || (s.kind === 'read' && i < current);
          const skipped = !done && results[s.id] === 0;
          const stars = stepStars(s, results[s.id]);
          return (
            <span
              key={s.id}
              className={`ls-seg${done ? ' is-done' : ''}${skipped ? ' is-skipped' : ''}${i === current ? ' is-current' : ''}${s.optional ? ' is-optional' : ''}`}
              aria-hidden="true"
            >
              {stars > 0 && <span className="ls-seg-stars">{'★'.repeat(stars)}</span>}
            </span>
          );
        })}
      </div>
      <p className="small muted ls-track-label" aria-hidden="true">{label}</p>
    </div>
  );
}

interface CompletionProps {
  lessonRef: LessonRef;
  completion: Completion;
  today: string;
  headingRef: RefObject<HTMLHeadingElement>;
  onAgain(): void;
  onCourse(): void;
  onNext(lessonId: string): void;
}

function CompletionPanel({ lessonRef, completion, today, headingRef, onAgain, onCourse, onNext }: CompletionProps): JSX.Element {
  const { services, toast, navigate } = useApp();
  const profile = useProfile();
  const { course, lesson } = lessonRef;
  const next = nextLessonAfter(course, lesson.id);
  const song = lesson.song ? findSong(lesson.song, profile) : undefined;
  const songActive = song ? profile.activeSongIds.includes(song.id) : false;
  const pointer = COMPLETION_POINTERS[lesson.id];

  const addSong = () => {
    if (!song) return;
    try {
      services.profiles.addActiveSong(profile.id, song.id);
      toast(`“${song.title}” is one of your songs now.`, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not add the song.', 'warn');
    }
  };

  return (
    <section className="card ls-done" role="status" aria-labelledby="ls-done-h">
      <p className="ls-done-mark" aria-hidden="true">✓</p>
      <h2 id="ls-done-h" ref={headingRef} tabIndex={-1}>Lesson complete</h2>
      {usesStarFrame(lesson) && completion.stars > 0 && (
        <p className="ls-done-stars" role="img" aria-label={`${completion.stars} stars`}>
          <span aria-hidden="true">★</span> {completion.stars} <span className="muted">stars</span>
        </p>
      )}
      {lesson.achievement && (completion.met
        ? <p className="ls-done-achievement"><span aria-hidden="true">✓ </span>{lesson.achievement}</p>
        : <p className="small muted">Play the band steps next time to reach your goal: {lesson.achievement}</p>)}
      <p className="ls-done-line">{scoreLine(completion.score)}</p>
      {completion.due && <p className="small muted">We'll check in on this {onDayText(completion.due, today)}.</p>}
      {pointer && (
        <p className="card-flat small ls-pointer">
          {pointer.text}{' '}
          {pointer.label && pointer.to && (
            <button type="button" className="btn btn-sm" onClick={() => navigate(pointer.to!)}>{pointer.label}</button>
          )}
        </p>
      )}
      <TodayNext here={{ name: 'lesson', lessonId: lesson.id }} />
      <div className="row ls-done-actions">
        {next && (
          <button type="button" className="btn btn-primary" onClick={() => onNext(next.id)}>
            Next lesson: “{next.title}”
          </button>
        )}
        <button type="button" className={`btn${next ? '' : ' btn-primary'}`} onClick={onCourse}>Back to course</button>
        <button type="button" className="btn btn-ghost" onClick={onAgain}>Do this lesson again</button>
        {song && !songActive && (
          <button type="button" className="btn" onClick={addSong}>Add “{song.title}” to my songs</button>
        )}
        {song && songActive && <span className="small muted">“{song.title}” is in your songs.</span>}
      </div>
    </section>
  );
}
