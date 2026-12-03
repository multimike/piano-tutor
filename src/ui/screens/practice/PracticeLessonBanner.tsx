/**
 * Shown above Practice when a lesson's band step opened it: the task and "Back to lesson".
 *
 * A take counts when it is a meaningful session (about one time through, see practice/coach
 * isMeaningfulSession) at 70% or better, at any level: the lesson step is then saved as done (score =
 * its accuracy) with the toast "Lesson task done", and "Back to lesson" becomes the primary button. A
 * finished take that does not count says why, kindly. "Back to lesson" in the middle of a take finishes
 * it first (stopSession), so a take that counts is never lost.
 */
import { useEffect, useRef, useState } from 'react';
import type { SessionSummary } from '../../../core/types';
import { CATALOG } from '../../../courses/registry';
import { isMeaningfulSession } from '../../../practice/coach';
import { levelPlayed, type PlayLevel } from '../../../practice/levels';
import { useApp, useProfile } from '../../AppContext';
import { useToday } from '../../hooks';
import type { LessonLink } from '../../services';
import type { SessionResult } from './usePracticeSession';
import '../LessonScreen.css';

/** A take counts for a band step from this accuracy up. */
export const BAND_STEP_MIN_ACCURACY = 0.7;

/** Why a finished take did not count (null when it counts). */
export function bandTakeProblem(s: SessionSummary): string | null {
  if (!isMeaningfulSession(s.stats)) return 'Keep going a little longer next time — about once through the whole loop.';
  if (!(s.stats.accuracy >= BAND_STEP_MIN_ACCURACY - 1e-9)) {
    return `Nearly — that one was ${Math.round(s.stats.accuracy * 100)}%. A slower level helps.`;
  }
  return null;
}

export interface PracticeLessonBannerProps {
  link: LessonLink;
  songId: string;
  result: SessionResult | null;
  /** Finish a take that is still running (resolves to its result, or null when nothing was running). */
  stopSession?: () => Promise<SessionResult | null>;
}

export function PracticeLessonBanner({ link, songId, result, stopSession }: PracticeLessonBannerProps): JSX.Element | null {
  const { services, toast, navigate, unlockAudio } = useApp();
  const profile = useProfile();
  const today = useToday();
  const ref = CATALOG.findLesson(link.lessonId);
  const step = ref?.lesson.steps.find(s => s.id === link.stepId);
  const stored = profile.courses[link.courseId]?.current;
  const doneBefore = stored?.lessonId === link.lessonId && (stored.results[link.stepId] ?? 0) > 0;
  const [doneNow, setDoneNow] = useState<PlayLevel | null>(null);
  const [notYet, setNotYet] = useState<string | null>(null);
  const saved = useRef(new Set<string>());

  /** Save the step if this take counts; true when it did. */
  const consider = (s: SessionSummary): boolean => {
    if (!step || step.kind !== 'band' || s.songId !== songId || saved.current.has(s.id)) return false;
    saved.current.add(s.id);
    const problem = bandTakeProblem(s);
    if (problem) { setNotYet(problem); return false; }
    const score = Math.round(Math.min(1, s.stats.accuracy) * 100) / 100;
    try {
      services.profiles.saveLessonStep(profile.id, link.courseId, link.lessonId, link.stepId, today, { stepId: link.stepId, score });
      setDoneNow(levelPlayed(s));
      setNotYet(null);
      toast('Lesson task done', 'success');
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the lesson task.', 'warn');
      return false;
    }
  };

  useEffect(() => {
    if (result) consider(result.summary);
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ref || !step || step.kind !== 'band') return null;
  const done = doneNow !== null || doneBefore;
  const back = async () => {
    void unlockAudio().catch(() => undefined);
    const running = stopSession ? await stopSession().catch(() => null) : null;
    if (running) consider(running.summary);
    navigate({ name: 'lesson', courseId: link.courseId, lessonId: link.lessonId, stepId: link.stepId });
  };
  return (
    <section className={`card ls-banner${done ? ' is-done' : ''}`} aria-label="Lesson task">
      <div className="ls-banner-text">
        <p className="ls-eyebrow">Lesson task · {ref.lesson.title}</p>
        <p className="ls-banner-goal"><strong>Play it through with the band at 70% or better — any level.</strong></p>
        <p className="small muted" aria-live="polite">
          {done
            ? <><span aria-hidden="true">✓ </span>Done{doneNow !== null ? ` — you played it at level ${doneNow}` : ''}. Play on, or head back.</>
            : notYet ?? 'Choose a level, press Start and play it through.'}
        </p>
      </div>
      <button type="button" className={`btn ${done ? 'btn-primary' : 'btn-ghost'}`} onClick={() => void back()}>Back to lesson</button>
    </section>
  );
}
