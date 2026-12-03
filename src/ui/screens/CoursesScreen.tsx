/**
 * Courses — every course in one place: what level we think you are (and why), recap cards that are
 * ready, one recommended course, then all courses in a gentle order (yours first, carols in season,
 * a good fit before review or stretch). Nothing here lights keys or makes sound.
 * Styles: CoursesScreen.css (prefix .co-, shared with CourseScreen).
 */
import { useEffect, useMemo } from 'react';
import { estimateLevel, orderCourses, recapDue, missingCardKeys, recommendedCourse, summarizeCourse, type CourseSummary, type PlayerLevel } from '../../courses/model';
import { CATALOG } from '../../courses/registry';
import type { Course, CourseIcon } from '../../courses/types';
import { useApp, useProfile } from '../AppContext';
import { EmptyState, ProgressBar } from '../components/common';
import { useToday } from '../hooks';
import { LEVEL_ARTICLE, LEVEL_NAME, levelSpan, seasonStartLabel } from './courses/courseNav';
import './CoursesScreen.css';

export function CoursesScreen(): JSX.Element {
  const { navigate, unlockAudio, services } = useApp();
  const profile = useProfile();
  const today = useToday();

  // Reconcile once on arrival: finished lessons whose recap cards were never scheduled (e.g. content
  // added after the lesson was done) get their cards now. A no-op when nothing is missing.
  useEffect(() => {
    const p = services.profiles.get(profile.id);
    if (!p) return;
    const missing = missingCardKeys(p, CATALOG);
    if (missing.length > 0) services.profiles.scheduleCards(p.id, missing, today);
    // Only on mount (and when the profile changes): the store write re-renders this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, profile.id]);

  const level = useMemo(() => estimateLevel(profile, CATALOG), [profile]);
  const ordered = useMemo(() => orderCourses(CATALOG, profile, level, today), [profile, level, today]);
  const summaries = useMemo(() => {
    const out = new Map<string, CourseSummary>();
    for (const c of CATALOG.courses) out.set(c.id, summarizeCourse(c, profile, level, today, CATALOG));
    return out;
  }, [profile, level, today]);
  const recId = CATALOG.courses.length > 0 ? recommendedCourse(CATALOG, profile, level, today) : null;
  const recCourse = recId ? CATALOG.getCourse(recId) : undefined;
  const due = recapDue(profile, CATALOG, today).length;

  const openCourse = (courseId: string) => navigate({ name: 'course', courseId });
  const startRecap = () => {
    void unlockAudio(); // inside the click: the recap plays sounds
    navigate({ name: 'recap' });
  };

  return (
    <div className="co stack-lg">
      <header className="co-page-head">
        <h1>Courses</h1>
        <p className="muted co-page-sub">
          Short lessons, one idea at a time. Every lesson is open — start wherever suits you.
        </p>
      </header>

      <LevelCard level={level} />

      {due > 0 && (
        <section className="card-flat co-recap" aria-label="Recap">
          <p className="co-recap-text">
            <span aria-hidden="true">🔁 </span>
            <strong>{due} recap card{due === 1 ? '' : 's'} ready</strong>
            <span className="muted"> — a minute or two to keep what you learned.</span>
          </p>
          <button type="button" className="btn btn-sm btn-primary" onClick={startRecap}>Start recap</button>
        </section>
      )}

      {CATALOG.courses.length === 0 ? (
        <EmptyState icon="📚" title="Courses are on their way" text="Check back soon — the first lessons are being written." />
      ) : (
        <>
          {recCourse && (
            <section className="co-section" aria-labelledby="co-rec-h">
              <h2 id="co-rec-h">Recommended for you</h2>
              <CourseCard course={recCourse} summary={summaries.get(recCourse.id)!} hero onOpen={openCourse} />
            </section>
          )}

          <section className="co-section" aria-labelledby="co-all-h">
            <h2 id="co-all-h">All courses</h2>
            <ol className="co-grid">
              {ordered.map(course => (
                <li key={course.id}>
                  <CourseCard course={course} summary={summaries.get(course.id)!} onOpen={openCourse} />
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}

// ─── Level card ──────────────────────────────────────────────────────────────

function LevelCard({ level }: { level: PlayerLevel }): JSX.Element {
  if (level.beginner) {
    return (
      <section className="card co-level" aria-label="Your level">
        <p className="co-level-title">Brand new? Perfect — start with First Steps.</p>
        <p className="muted small co-level-sub">No music reading needed. A piano, your computer keys or the keys on screen all work.</p>
      </section>
    );
  }
  const reasons = level.reasons.slice(0, 2);
  return (
    <section className="card co-level" aria-label="Your level">
      <p className="co-level-title">
        We think you're {LEVEL_ARTICLE[level.level]}<strong>{LEVEL_NAME[level.level]}</strong>
      </p>
      {reasons.length > 0 && (
        <ul className="co-reasons small">
          {reasons.map(r => <li key={r}>{r}</li>)}
        </ul>
      )}
      <p className="muted small co-level-sub">Courses adapt: start where it suits you, or take a quick Check to skip what you know.</p>
    </section>
  );
}

// ─── Course card ─────────────────────────────────────────────────────────────

export const COURSE_ICON: Record<CourseIcon, string> = {
  keys: '🎹', theory: '🧩', colour: '🎨', boogie: '🕺', rhythm: '🥁', ear: '👂', carol: '🎄', pedal: '🦶', loops: '🔁',
};

const FIT_CHIP: Record<CourseSummary['fit'], { text: string; cls: string }> = {
  fit: { text: 'Good fit', cls: 'chip-good' },
  after: { text: 'Best after First Steps', cls: '' }, // the course is named from summary.afterCourseId
  review: { text: 'Mostly review', cls: 'chip-teal' },
  stretch: { text: 'A stretch — try First Steps first', cls: 'chip-warn' },
};

function CourseCard({ course, summary, hero = false, onOpen }: {
  course: Course;
  summary: CourseSummary;
  hero?: boolean;
  onOpen: (courseId: string) => void;
}): JSX.Element {
  const titleId = `co-${hero ? 'rec' : 'card'}-${course.id}`;
  const fit = summary.fit === 'after'
    ? { ...FIT_CHIP.after, text: `Best after ${CATALOG.getCourse(summary.afterCourseId ?? '')?.title ?? 'First Steps'}` }
    : FIT_CHIP[summary.fit];
  const label = course.id === 'first-steps' ? 'Open First Steps' : 'Open course';
  return (
    <article
      className={hero ? 'hero co-card co-rec' : 'card interactive co-card'}
      data-course={hero ? undefined : course.id}
      data-recommended={hero ? course.id : undefined}
      aria-labelledby={titleId}
      onClick={e => {
        if ((e.target as HTMLElement).closest('button')) return;
        onOpen(course.id);
      }}
    >
      <div className="co-card-top">
        <span className="co-icon" aria-hidden="true">{COURSE_ICON[course.icon]}</span>
        <div className="co-card-titles">
          <h3 id={titleId} className="co-card-title">{course.title}</h3>
          <p className="co-tagline">{course.tagline}</p>
        </div>
      </div>
      {hero && <p className="co-desc">{course.description}</p>}
      <ul className="co-chips" aria-label="About this course">
        <li className="chip">{levelSpan(summary.levels)}</li>
        {summary.fraction < 1 && <li className={fit.cls ? `chip ${fit.cls}` : 'chip'}>{fit.text}</li>}
        {course.season && (summary.inSeason
          ? <li className="chip chip-accent">Seasonal</li>
          : <li className="chip">{seasonStartLabel(course.season)}</li>)}
        {summary.fraction >= 1 && summary.total > 0 && <li className="chip chip-good">✓ Complete</li>}
      </ul>
      <ProgressBar value={summary.fraction} label={`${summary.done} of ${summary.total} lessons`} />
      <div className="co-card-foot">
        <button
          type="button"
          className={`btn ${hero ? 'btn-primary' : 'btn-sm'}`}
          onClick={() => onOpen(course.id)}
          aria-describedby={titleId}
        >
          {label}
        </button>
      </div>
    </article>
  );
}
