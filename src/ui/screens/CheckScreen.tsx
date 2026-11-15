/**
 * Check — a short test to skip ahead. Two kinds:
 * - Unit Check (`unitId`): the unit's check items; passing marks the unit's lessons done (via 'check')
 *   and sets the course placement to the next unit.
 * - Quick check (`lessonId`): the lesson's recap cards; every item right marks that lesson done.
 * Items run one by one (StepPlay / StepQuiz in 'check' mode). Never shaming: every lesson stays open.
 * Lights: play items only, the keys to press now, steady.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { checkOutcome, isLessonDone, lessonCheckOutcome } from '../../courses/model';
import { CATALOG } from '../../courses/registry';
import type { Course, Lesson, RecapCard, Unit } from '../../courses/types';
import { useApp, useProfile } from '../AppContext';
import { EmptyState } from '../components/common';
import { useToday } from '../hooks';
import { CardView } from './lesson/stepViews';
import './LessonScreen.css';

export interface CheckScreenProps {
  courseId: string;
  /** Exactly one of unitId / lessonId. */
  unitId?: string;
  lessonId?: string;
}

type Target =
  | { kind: 'unit'; course: Course; unit: Unit; unitIndex: number; items: RecapCard[]; intro: string }
  | { kind: 'lesson'; course: Course; lesson: Lesson; items: RecapCard[] };

function resolve(unitId?: string, lessonId?: string): Target | null {
  if (unitId) {
    const u = CATALOG.findUnit(unitId);
    if (!u || !u.unit.check || u.unit.check.items.length === 0) return null;
    return { kind: 'unit', course: u.course, unit: u.unit, unitIndex: u.unitIndex, items: u.unit.check.items, intro: u.unit.check.intro };
  }
  if (lessonId) {
    const r = CATALOG.findLesson(lessonId);
    if (!r || r.lesson.recap.length === 0) return null;
    return { kind: 'lesson', course: r.course, lesson: r.lesson, items: r.lesson.recap };
  }
  return null;
}

export function CheckScreen({ courseId, unitId, lessonId }: CheckScreenProps): JSX.Element {
  const { navigate } = useApp();
  const target = resolve(unitId, lessonId);
  if (!target) {
    const known = CATALOG.getCourse(courseId);
    return (
      <div className="ls stack-lg">
        <h1>Check</h1>
        <EmptyState
          icon="📝"
          title="We couldn't find that check"
          text="It may have moved. Every lesson is still open on the course page."
          action={(
            <button type="button" className="btn btn-primary" onClick={() => navigate(known ? { name: 'course', courseId } : { name: 'courses' })}>
              {known ? 'Back to course' : 'See all courses'}
            </button>
          )}
        />
      </div>
    );
  }
  return <CheckRun target={target} />;
}

type Result =
  | { kind: 'unit-pass'; unitNo: number; placement: Lesson | null }
  | { kind: 'unit-fail'; suggest: Lesson | null }
  | { kind: 'lesson-pass' }
  | { kind: 'lesson-fail' };

function CheckRun({ target }: { target: Target }): JSX.Element {
  const { services, navigate, toast, unlockAudio } = useApp();
  const profile = useProfile();
  const today = useToday();
  const { course, items } = target;
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const written = useRef(false);
  const itemHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // Follow the learner: focus the next question's heading, then the result (not on mount).
  useEffect(() => {
    if (!moved.current) return;
    (result ? resultHeading : itemHeading).current?.focus();
  }, [index, result]);

  const answered = answers.length > index;
  const isLast = index >= items.length - 1;
  const title = target.kind === 'unit' ? `Check: ${target.unit.title}` : `Quick check: ${target.lesson.title}`;
  const checkId = target.kind === 'unit' ? target.unit.id : target.lesson.id;
  const item = items[index];

  const onDone = (_score: number, correct: boolean) => {
    setAnswers(a => (a.length > index ? a : [...a, correct]));
  };

  const findLesson = (id: string | null): Lesson | null => (id ? CATALOG.findLesson(id)?.lesson ?? null : null);

  const finish = (all: boolean[]) => {
    if (written.current) return;
    written.current = true;
    try {
      if (target.kind === 'unit') {
        const out = checkOutcome(course, target.unit, all.map(c => (c ? 1 : 0)), CATALOG);
        if (out.passed) {
          services.profiles.passUnitCheck(profile.id, course.id, target.unit.id, out.score, today, out.lessons, out.placement);
          setResult({ kind: 'unit-pass', unitNo: target.unitIndex + 1, placement: findLesson(out.placement) });
        } else {
          const suggest = target.unit.lessons.find(l => !isLessonDone(profile, l.id)) ?? null;
          setResult({ kind: 'unit-fail', suggest });
        }
      } else {
        const out = lessonCheckOutcome(target.lesson, all);
        if (out.passed) {
          services.profiles.completeLesson(profile.id, course.id, target.lesson.id, out.score, today, CATALOG.lessonCardKeys(target.lesson), { via: 'check' });
          setResult({ kind: 'lesson-pass' });
        } else {
          setResult({ kind: 'lesson-fail' });
        }
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the result.', 'warn');
    }
  };

  const next = () => {
    if (!answered) return;
    moved.current = true;
    if (isLast) finish(answers);
    else setIndex(i => i + 1);
  };

  const openLesson = (id: string) => {
    void unlockAudio().catch(() => undefined);
    navigate({ name: 'lesson', courseId: course.id, lessonId: id });
  };
  const toCourse = () => navigate({ name: 'course', courseId: course.id });

  return (
    <div className="ls stack-lg">
      <header className="ls-head">
        <button type="button" className="btn btn-ghost btn-sm ls-back" onClick={toCourse}>
          <span aria-hidden="true">← </span>{course.title}
        </button>
        <p className="ls-eyebrow">{target.kind === 'unit' ? `Unit ${target.unitIndex + 1} check` : 'Quick check · about a minute'}</p>
        <h1 className="ls-title">{title}</h1>
        {target.kind === 'unit' && <p className="ls-check-intro">{target.intro}</p>}
        <p className="muted ls-check-intro">No pressure — every lesson stays open whatever happens.</p>
      </header>

      {result ? (
        <ResultPanel result={result} headingRef={resultHeading} onLesson={openLesson} onCourse={toCourse} lessonId={target.kind === 'lesson' ? target.lesson.id : null} />
      ) : (
        <>
          <section className="card ls-step" aria-labelledby="ls-check-h">
            <div className="ls-step-head">
              <h2 id="ls-check-h" ref={itemHeading} tabIndex={-1}>Question {index + 1} of {items.length}</h2>
            </div>
            <CardView key={`${checkId}-${index}`} card={item} seedText={`${checkId}:${item.id}:${today}`} mode="check" onDone={onDone} />
          </section>
          <nav className="ls-nav" aria-label="Check">
            <span className="spacer" />
            <button type="button" className="btn btn-primary" onClick={next} disabled={!answered}>
              {isLast ? 'See how you did' : 'Next question'}
            </button>
          </nav>
        </>
      )}
    </div>
  );
}

function ResultPanel({ result, headingRef, onLesson, onCourse, lessonId }: {
  result: Result; headingRef: RefObject<HTMLHeadingElement>; onLesson(id: string): void; onCourse(): void; lessonId: string | null;
}): JSX.Element {
  let line: string;
  let actions: JSX.Element;
  switch (result.kind) {
    case 'unit-pass':
      line = `You've tested out of Unit ${result.unitNo} — those lessons are marked done.`;
      actions = (
        <>
          {result.placement && (
            <button type="button" className="btn btn-primary" onClick={() => onLesson(result.placement!.id)}>Start the next unit</button>
          )}
          <button type="button" className={`btn${result.placement ? '' : ' btn-primary'}`} onClick={onCourse}>Back to course</button>
        </>
      );
      break;
    case 'unit-fail':
      line = result.suggest
        ? `Good to know! We suggest starting with “${result.suggest.title}”.`
        : 'Good to know! Every lesson is still open — pick any one.';
      actions = (
        <>
          {result.suggest && (
            <button type="button" className="btn btn-primary" onClick={() => onLesson(result.suggest!.id)}>Start “{result.suggest.title}”</button>
          )}
          <button type="button" className="btn" onClick={onCourse}>Back to course</button>
        </>
      );
      break;
    case 'lesson-pass':
      line = "Marked done — it'll come back in your recap.";
      actions = <button type="button" className="btn btn-primary" onClick={onCourse}>Back to course</button>;
      break;
    case 'lesson-fail':
      line = 'Worth a look — open the lesson?';
      actions = (
        <>
          {lessonId && <button type="button" className="btn btn-primary" onClick={() => onLesson(lessonId)}>Open lesson</button>}
          <button type="button" className="btn" onClick={onCourse}>Back to course</button>
        </>
      );
      break;
  }
  const good = result.kind === 'unit-pass' || result.kind === 'lesson-pass';
  return (
    <section className={`card ls-done${good ? '' : ' is-plain'}`} role="status" aria-labelledby="ls-check-done-h">
      {good && <p className="ls-done-mark" aria-hidden="true">✓</p>}
      <h2 id="ls-check-done-h" ref={headingRef} tabIndex={-1}>{good ? 'Check passed' : 'Thanks for trying it'}</h2>
      <p className="ls-done-line">{line}</p>
      <div className="row ls-done-actions">{actions}</div>
    </section>
  );
}
