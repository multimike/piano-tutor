/**
 * Shown above the Memory game / Colour lab when a course lesson launched it: the task, how much is
 * left (not saved if you leave early) and "Back to lesson" (primary once the task is done).
 * `useLessonTask` resolves the launching step, counts progress and saves the step result (score 1)
 * once the goal is met, with the toast "Lesson task done".
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { CATALOG } from '../../../courses/registry';
import type { ColourStep, MemoryStep } from '../../../courses/types';
import { useApp, useProfile } from '../../AppContext';
import { useToday } from '../../hooks';
import type { LessonLink } from '../../services';
import { launchGoal } from './StepLaunch';
import '../LessonScreen.css';

export interface LessonTaskBannerProps {
  link: LessonLink;
  /** E.g. "Win 2 rounds". */
  goal: string;
  /** E.g. "2 more rounds". */
  progress: string;
  done: boolean;
  lessonTitle?: string;
}

export function LessonTaskBanner({ link, goal, progress, done, lessonTitle }: LessonTaskBannerProps): JSX.Element {
  const { navigate, unlockAudio } = useApp();
  const back = () => {
    void unlockAudio().catch(() => undefined);
    navigate({ name: 'lesson', courseId: link.courseId, lessonId: link.lessonId, stepId: link.stepId });
  };
  return (
    <section className={`card ls-banner${done ? ' is-done' : ''}`} aria-label="Lesson task">
      <div className="ls-banner-text">
        <p className="ls-eyebrow">Lesson task{lessonTitle ? ` · ${lessonTitle}` : ''}</p>
        <p className="ls-banner-goal"><strong>{goal}</strong></p>
        <p className="small muted" aria-live="polite">
          {done ? <><span aria-hidden="true">✓ </span>Task done — head back to your lesson.</> : `${progress} · progress isn't saved if you leave early`}
        </p>
      </div>
      <button
        type="button"
        className={`btn ${done ? 'btn-primary' : 'btn-ghost'}`}
        onClick={back}
      >
        Back to lesson
      </button>
    </section>
  );
}

type TaskKind = 'memory' | 'colour';
type TaskStep<K extends TaskKind> = K extends 'memory' ? MemoryStep : ColourStep;

export interface LessonTask<K extends TaskKind> {
  step: TaskStep<K>;
  lessonTitle: string;
  count: number;
  target: number;
  done: boolean;
  /** One more round won / coloured chord played. */
  bump(): void;
  /** Ready-made banner props. */
  banner: LessonTaskBannerProps;
}

/** The lesson step behind a `lesson` route link (null when there is none, or it no longer exists). */
export function useLessonTask<K extends TaskKind>(link: LessonLink | undefined, kind: K): LessonTask<K> | null {
  const { services, toast } = useApp();
  const profile = useProfile();
  const today = useToday();
  const ref = link ? CATALOG.findLesson(link.lessonId) : undefined;
  const found = link && ref ? ref.lesson.steps.find(s => s.id === link.stepId) : undefined;
  const step = found && found.kind === kind ? (found as TaskStep<K>) : undefined;
  const target = step ? (step.kind === 'memory' ? step.goal.roundsWon : step.goal.tries) : 0;
  const [count, setCount] = useState(0);
  const saved = useRef(false);
  const done = !!step && count >= target;

  useEffect(() => {
    if (!done || saved.current || !link) return;
    saved.current = true;
    try {
      services.profiles.saveLessonStep(profile.id, link.courseId, link.lessonId, link.stepId, today, { stepId: link.stepId, score: 1 });
      toast('Lesson task done', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the lesson task.', 'warn');
    }
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const bump = useCallback(() => setCount(c => c + 1), []);
  if (!link || !ref || !step) return null;
  const left = Math.max(0, target - count);
  const unit = step.kind === 'memory' ? (left === 1 ? 'round' : 'rounds') : (left === 1 ? 'try' : 'tries');
  return {
    step, lessonTitle: ref.lesson.title, count, target, done, bump,
    banner: { link, goal: launchGoal(step), progress: `${left} more ${unit}`, done, lessonTitle: ref.lesson.title },
  };
}
