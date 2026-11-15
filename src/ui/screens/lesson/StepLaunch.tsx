/**
 * A memory or colour step: explains the task and opens the existing Memory game / Colour lab with a
 * `lesson` link. Those screens show a task banner, save the step result when the goal is met and offer
 * "Back to lesson". When the task was done (a result above 0) this step shows "Done ✓"; a step the
 * learner skipped (score 0) says so and keeps the open button primary.
 */
import { courseSongId } from '../../../courses/songs';
import type { ColourStep, LessonRef, MemoryStep } from '../../../courses/types';
import { useApp, useProfile } from '../../AppContext';
import { useToday } from '../../hooks';

export const MEMORY_SHAPE_TEXT = 'Play back the same shape — the lowest note matters.';

export function launchGoal(step: MemoryStep | ColourStep): string {
  if (step.kind === 'memory') {
    const n = step.goal.roundsWon;
    return `Win ${n} round${n === 1 ? '' : 's'}`;
  }
  const n = step.goal.tries;
  return `Play the coloured chord ${n} time${n === 1 ? '' : 's'}`;
}

export interface StepLaunchProps {
  lessonRef: LessonRef;
  step: MemoryStep | ColourStep;
  /** This step's saved result, if any (0 = skipped for now). */
  result?: number;
  /** The lesson's last step: the forward button reads "Finish lesson", not "Next". */
  isLast?: boolean;
}

export function StepLaunch({ lessonRef, step, result, isLast = false }: StepLaunchProps): JSX.Element {
  const { services, navigate, unlockAudio, toast } = useApp();
  const profile = useProfile();
  const today = useToday();
  const { course, lesson } = lessonRef;
  const done = result !== undefined && result > 0;
  const skipped = result !== undefined && !done;
  const forward = isLast ? 'Finish lesson' : 'Next';
  const isMemory = step.kind === 'memory';

  const open = () => {
    try {
      services.profiles.saveLessonStep(profile.id, course.id, lesson.id, step.id, today);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save your place.', 'warn');
    }
    void unlockAudio().catch(() => undefined);
    navigate({
      name: step.kind,
      songId: courseSongId(lesson.id, step.id),
      lesson: { courseId: course.id, lessonId: lesson.id, stepId: step.id },
    });
  };

  return (
    <div className="stack ls-launch">
      <p className="ls-para">{step.text}</p>
      {isMemory && <p className="ls-para">{MEMORY_SHAPE_TEXT}</p>}
      {isMemory && step.byEar && <p className="small muted">By ear: the keys stay dark while you listen.</p>}
      <div className="card-flat ls-task">
        <p className="ls-task-goal"><span className="ls-label">Your task</span> {launchGoal(step)}</p>
        {done ? (
          <p className="ls-feedback is-good" role="status">Done ✓ <span className="small muted">— press {forward} to carry on.</span></p>
        ) : skipped ? (
          <p className="ls-feedback" role="status">Skipped for now <span className="small muted">— you can still do it, or press {forward} to carry on.</span></p>
        ) : null}
        <button type="button" className={`btn ${done ? '' : 'btn-primary'}`} onClick={open}>
          {isMemory ? 'Open the memory game' : 'Open the Colour lab'}
        </button>
      </div>
    </div>
  );
}
