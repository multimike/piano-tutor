/**
 * One course: a header with a recommended place to start (and why), then units and lessons as a
 * vertical journey. Lessons are never locked; the level only suggests. A unit Check or a lesson's
 * Quick check lets you skip what you already know. Nothing here lights keys or makes sound.
 * Styles: CoursesScreen.css (prefix .co-).
 */
import { useMemo, useRef, useState, type Ref } from 'react';
import {
  estimateLevel, isLessonDone, lessonState, offerQuickCheck, recapDue, recommendedStart,
  type LessonState, type PlayerLevel, type StartReason,
} from '../../courses/model';
import { CATALOG } from '../../courses/registry';
import type { Course, Lesson, Unit } from '../../courses/types';
import type { Profile } from '../../core/types';
import { useApp, useProfile } from '../AppContext';
import { EmptyState, Modal, ProgressBar } from '../components/common';
import { useToday } from '../hooks';
import type { Screen } from '../services';
import { LEVEL_NAME, needsAudio } from './courses/courseNav';
import './CoursesScreen.css';

export interface CourseScreenProps {
  courseId: string;
}

export function CourseScreen({ courseId }: CourseScreenProps): JSX.Element {
  const { navigate } = useApp();
  const course = CATALOG.getCourse(courseId);
  if (!course) {
    return (
      <div className="co stack-lg">
        <h1 className="co-sr">Course not found</h1>
        <EmptyState
          icon="📚"
          title="We couldn't find that course"
          text="It may have moved. All the courses are one click away."
          action={<button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'courses' })}>See all courses</button>}
        />
      </div>
    );
  }
  return <CourseView course={course} />;
}

const REASON_TEXT: Record<StartReason, string> = {
  new: 'a good first lesson',
  'known-skipped': 'you probably know the lessons before it',
  placement: 'you passed the Check',
  next: 'the next lesson after your last one',
  remaining: "one you haven't done yet",
  current: 'where you left off',
};

function CourseView({ course }: { course: Course }): JSX.Element {
  const { navigate, unlockAudio, services, toast } = useApp();
  const profile = useProfile();
  const today = useToday();
  const [confirmReset, setConfirmReset] = useState(false);
  const recRef = useRef<HTMLLIElement>(null);

  const level = useMemo(() => estimateLevel(profile, CATALOG), [profile]);
  const refs = useMemo(() => CATALOG.lessonsOf(course), [course]);
  const start = recommendedStart(course, profile);
  const recId = start?.lessonId ?? null;
  const startLesson = recId ? CATALOG.findLesson(recId)?.lesson : undefined;
  const done = refs.filter(r => isLessonDone(profile, r.lesson.id)).length;
  const total = refs.length;
  const due = recapDue(profile, CATALOG, today, course.id).length;
  const recUnitId = recId ? CATALOG.findLesson(recId)?.unit.id : undefined;
  const hasProgress = done > 0 || profile.courses[course.id] !== undefined
    || refs.some(r => CATALOG.lessonCardKeys(r.lesson).some(k => profile.recap[k] !== undefined));

  const go = (s: Screen) => {
    if (needsAudio(s)) void unlockAudio(); // must run inside the click
    navigate(s);
  };
  const openLesson = (lessonId: string) => {
    // Content may have moved between courses: the lesson's own course wins.
    const owner = CATALOG.findLesson(lessonId)?.course.id ?? course.id;
    go({ name: 'lesson', courseId: owner, lessonId });
  };

  const jumpToRecommended = () => {
    const el = recRef.current;
    if (!el) return;
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.querySelector<HTMLButtonElement>('button.co-go')?.focus({ preventScroll: true });
  };

  const reset = () => {
    try {
      services.profiles.resetCourse(
        profile.id,
        course.id,
        refs.map(r => r.lesson.id),
        refs.flatMap(r => CATALOG.lessonCardKeys(r.lesson)),
      );
      toast(`“${course.title}” is fresh again — start wherever you like.`, 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not reset this course.', 'warn');
    }
    setConfirmReset(false);
  };

  return (
    <div className="co stack-lg">
      <header className="hero co-head">
        <div className="co-head-text">
          <button type="button" className="btn btn-ghost btn-sm co-back" onClick={() => navigate({ name: 'courses' })}>
            <span aria-hidden="true">←</span> All courses
          </button>
          <p className="co-eyebrow">Course</p>
          <h1>{course.title}</h1>
          <p className="muted co-head-sub">{course.description}</p>
        </div>
        <div className="co-head-progress">
          <ProgressBar value={total ? done / total : 0} label={`${done} of ${total} lessons`} />
          {start && startLesson ? (
            <>
              <p className="co-rec-line small">
                Recommended start: “{startLesson.title}” — {REASON_TEXT[start.reason]}
              </p>
              <div className="row co-head-actions">
                <button type="button" className="btn btn-primary" onClick={() => openLesson(startLesson.id)}>
                  {start.reason === 'current' ? 'Resume' : 'Start'} “{startLesson.title}”
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={jumpToRecommended}>
                  Show me where
                </button>
              </div>
            </>
          ) : (
            <div className="stack">
              <p className="co-finished" role="status">Course complete — your recap cards will keep it fresh.</p>
              {due > 0 && (
                <div>
                  <button type="button" className="btn btn-primary" onClick={() => go({ name: 'recap', courseId: course.id })}>
                    Start recap
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <ol className="co-units" aria-label="Units">
        {course.units.map((unit, ui) => (
          <UnitSection
            key={unit.id}
            course={course}
            unit={unit}
            number={ui + 1}
            profile={profile}
            level={level}
            recId={recId}
            primaryCheck={level.level >= 2 && unit.id === recUnitId}
            firstNumber={refs.findIndex(r => r.unit.id === unit.id) + 1}
            recRef={recRef}
            onOpen={openLesson}
            onGo={go}
          />
        ))}
      </ol>

      {hasProgress && (
        <footer className="co-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(true)}>
            Reset this course
          </button>
        </footer>
      )}

      {confirmReset && (
        <Modal
          title="Reset this course?"
          onClose={() => setConfirmReset(false)}
          footer={(
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>Keep my progress</button>
              <button type="button" className="btn btn-danger" onClick={reset}>Reset course</button>
            </>
          )}
        >
          <p>This clears your progress and recap cards for this course.</p>
          <p className="small muted">Your songs, practice history and the rest of the app stay as they are.</p>
        </Modal>
      )}
    </div>
  );
}

// ─── Unit ────────────────────────────────────────────────────────────────────

function UnitSection({ course, unit, number, profile, level, recId, primaryCheck, firstNumber, recRef, onOpen, onGo }: {
  course: Course;
  unit: Unit;
  number: number;
  profile: Profile;
  level: PlayerLevel;
  recId: string | null;
  primaryCheck: boolean;
  firstNumber: number;
  recRef: Ref<HTMLLIElement>;
  onOpen: (lessonId: string) => void;
  onGo: (s: Screen) => void;
}): JSX.Element {
  const headingId = `co-unit-${unit.id}`;
  const unitDone = unit.lessons.filter(l => isLessonDone(profile, l.id)).length;
  const complete = unitDone === unit.lessons.length;
  return (
    <li className="co-unit" data-unit={unit.id}>
      <section aria-labelledby={headingId}>
        <div className="co-unit-head">
          <span className="co-unit-no" aria-hidden="true">{number}</span>
          <div className="co-unit-text">
            <h2 id={headingId}>
              <span className="co-sr">Unit {number}: </span>{unit.title}
            </h2>
            <p className="muted small co-unit-sum">{unit.summary}</p>
          </div>
          <span className={`chip ${complete ? 'chip-good' : ''} co-unit-count`}>
            {complete ? '✓ ' : ''}{unitDone}/{unit.lessons.length}
            <span className="co-sr"> lessons done</span>
          </span>
          {unit.check && !complete && (
            <div className="co-unit-check">
              <button
                type="button"
                className={`btn btn-sm ${primaryCheck ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => onGo({ name: 'check', courseId: course.id, unitId: unit.id })}
                aria-describedby={headingId}
              >
                Take the Check to skip ahead
              </button>
            </div>
          )}
        </div>
        <ol className="co-lessons">
          {unit.lessons.map((lesson, li) => {
            const state = lessonState(course, lesson, profile, recId);
            const isRec = lesson.id === recId;
            return (
              <LessonItem
                key={lesson.id}
                course={course}
                lesson={lesson}
                number={firstNumber + li}
                state={state}
                profile={profile}
                quickCheck={offerQuickCheck(lesson, profile, level)}
                itemRef={isRec ? recRef : undefined}
                onOpen={onOpen}
                onGo={onGo}
              />
            );
          })}
        </ol>
      </section>
    </li>
  );
}

// ─── Lesson ──────────────────────────────────────────────────────────────────

const BUTTON_LABEL: Record<LessonState, string> = {
  done: 'Play it again', current: 'Resume', recommended: 'Start', known: 'Try it', open: 'Try it',
};

/** A finished lesson the learner started again and has not finished yet (opening it resumes there). */
function replaying(course: Course, lesson: Lesson, profile: Profile): boolean {
  return isLessonDone(profile, lesson.id) && profile.courses[course.id]?.current?.lessonId === lesson.id;
}

function stateText(state: LessonState, course: Course, lesson: Lesson, profile: Profile): string {
  switch (state) {
    case 'done': {
      const rec = profile.lessons[lesson.id];
      const pct = Math.round((rec?.score ?? 0) * 100);
      const via = rec?.via === 'check' ? ' · tested out' : rec?.via === 'screen' ? ' · on-screen keys' : '';
      const replay = replaying(course, lesson, profile) ? ' · going through it again' : '';
      return `Done · ${pct}%${via}${replay}`;
    }
    case 'current': return 'In progress';
    case 'recommended': return 'Recommended';
    case 'known': return 'Probably known — skip or try it';
    default: return 'Open';
  }
}

function LessonItem({ course, lesson, number, state, profile, quickCheck, itemRef, onOpen, onGo }: {
  course: Course;
  lesson: Lesson;
  number: number;
  state: LessonState;
  profile: Profile;
  quickCheck: boolean;
  itemRef?: Ref<HTMLLIElement>;
  onOpen: (lessonId: string) => void;
  onGo: (s: Screen) => void;
}): JSX.Element {
  const titleId = `co-lesson-${lesson.id}`;
  const primary = state === 'recommended' || state === 'current';
  const helpful = (lesson.helpfulFirst ?? [])
    .map(id => CATALOG.findLesson(id))
    .filter((r): r is NonNullable<typeof r> => r !== undefined);
  return (
    <li
      ref={itemRef}
      className={`co-lesson co-${state}`}
      data-lesson={lesson.id}
      data-lesson-state={state}
      aria-current={state === 'recommended' || state === 'current' ? 'step' : undefined}
      onClick={e => {
        if ((e.target as HTMLElement).closest('button')) return;
        onOpen(lesson.id);
      }}
    >
      <span className="co-dot" aria-hidden="true">{state === 'done' ? '✓' : number}</span>
      <article className="co-lesson-card" aria-labelledby={titleId}>
        <div className="co-lesson-top">
          <div className="co-lesson-titles">
            <span className="co-state small">
              <span className="co-sr">Lesson {number}, </span>{state === 'done' && <span aria-hidden="true">✓ </span>}
              {stateText(state, course, lesson, profile)}
            </span>
            <h3 id={titleId} className="co-lesson-title">{lesson.title}</h3>
          </div>
          <button
            type="button"
            className={`btn ${primary ? 'btn-primary' : 'btn-sm'} ${state === 'open' || state === 'known' ? 'btn-ghost' : ''} co-go`}
            onClick={() => onOpen(lesson.id)}
            aria-describedby={titleId}
          >
            {state === 'done' && replaying(course, lesson, profile) ? 'Resume' : BUTTON_LABEL[state]}
          </button>
        </div>
        <p className="co-lesson-sum">{lesson.summary}</p>
        <div className="co-lesson-meta small">
          <span className="chip">{LEVEL_NAME[lesson.level]}</span>
          <span className="muted">~{lesson.minutes} min</span>
        </div>
        {helpful.length > 0 && (
          <p className="co-helpful small">
            Helpful first:{' '}
            {helpful.map((r, i) => (
              <span key={r.lesson.id}>
                {i > 0 && ', '}
                <button type="button" className="co-link" onClick={() => onOpen(r.lesson.id)}>{r.lesson.title}</button>
              </span>
            ))}
          </p>
        )}
        {quickCheck && (
          <div className="co-lesson-extra">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onGo({ name: 'check', courseId: course.id, lessonId: lesson.id })}
              aria-describedby={titleId}
            >
              Know this already? Quick check (1 min)
            </button>
          </div>
        )}
      </article>
    </li>
  );
}
