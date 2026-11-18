/**
 * Recap — a few spaced-repetition cards from finished lessons (Leitner boxes, see courses/recap).
 *
 * On mount: cards of done lessons that have no schedule yet are scheduled (reconciliation), then the
 * due keys are captured once (they never shift mid-session). Cards with the same content (the same
 * generator, or the same question text) appear once per session, and answering one answers its due
 * twins too (so the same drill does not come back the same day). Each answer is saved with
 * answerRecap; a skipped play card ("can't play now") and "Practise a few anyway" write nothing.
 * Lights: play cards only (keys to press now, steady); quiz cards light nothing.
 * Today's session: finishing a (real) run marks the plan's recap item, and the end shows its next item.
 */
import { useEffect, useRef, useState } from 'react';
import { dedupeRecapKeys, missingCardKeys, recapCardSignature, recapDue, recapTwins } from '../../courses/model';
import { MAX_RECAP_SESSION, nextDue } from '../../courses/recap';
import { CATALOG } from '../../courses/registry';
import type { RecapCard } from '../../courses/types';
import type { Profile } from '../../core/types';
import { useApp, useProfile } from '../AppContext';
import { EmptyState } from '../components/common';
import { TodayNext } from '../components/TodayNext';
import { useToday } from '../hooks';
import { CardView, dayText, onDayText } from './lesson/stepViews';
import './LessonScreen.css';
import './RecapScreen.css';

export interface RecapScreenProps {
  courseId?: string;
}

/** Content signature of a card, for same-session dedupe (null = never a duplicate). */
export function cardSignature(card: RecapCard): string | null {
  return recapCardSignature(card);
}

/** Keep the first card of each content signature. */
export function dedupeKeys(keys: readonly string[]): string[] {
  return dedupeRecapKeys(keys, CATALOG);
}

function knownIn(courseId?: string) {
  return (key: string): boolean => {
    const c = CATALOG.findCard(key);
    return !!c && (!courseId || c.ref.course.id === courseId);
  };
}

/** Due today (known cards, this course if given), deduped, at most MAX_RECAP_SESSION. */
function sessionKeys(p: Profile, today: string, courseId?: string): string[] {
  return recapDue(p, CATALOG, today, courseId);
}

/** The soonest cards whatever their due date (for "Practise a few anyway"). */
function soonestKeys(p: Profile, courseId?: string): string[] {
  const isKnown = knownIn(courseId);
  const keys = Object.keys(p.recap).filter(isKnown).sort((a, b) => {
    const x = p.recap[a];
    const y = p.recap[b];
    return x.due < y.due ? -1 : x.due > y.due ? 1 : x.box - y.box || (a < b ? -1 : a > b ? 1 : 0);
  });
  return dedupeKeys(keys).slice(0, MAX_RECAP_SESSION);
}

interface Session { keys: string[]; practice: boolean }
interface Tally { remembered: number; answered: number; skipped: number }

export function RecapScreen({ courseId }: RecapScreenProps): JSX.Element {
  const { services, navigate, toast } = useApp();
  const profile = useProfile();
  const today = useToday();
  const course = courseId ? CATALOG.getCourse(courseId) : undefined;
  const [session, setSession] = useState<Session | null>(null);
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [tally, setTally] = useState<Tally>({ remembered: 0, answered: 0, skipped: 0 });
  const [over, setOver] = useState(false);
  const started = useRef(false);
  const cardHeading = useRef<HTMLHeadingElement>(null);
  const summaryHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // Keyboard and screen-reader users follow the session: focus the new card's heading (not on the
  // first card), and the summary at the end.
  useEffect(() => {
    if (!moved.current) return;
    (over ? summaryHeading : cardHeading).current?.focus();
  }, [index, over, session]);

  // Reconcile, then capture the session's keys once.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let p = services.profiles.get(profile.id) ?? profile;
    const missing = missingCardKeys(p, CATALOG);
    if (missing.length > 0) {
      try { p = services.profiles.scheduleCards(profile.id, missing, today); } catch { /* still show what is due */ }
    }
    setSession({ keys: sessionKeys(p, today, courseId), practice: false });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const heading = <h1 className="rc-title">Recap</h1>;
  const sub = course ? <p className="muted rc-sub">{course.title}</p> : <p className="muted rc-sub">A few quick cards from lessons you've finished — it keeps them fresh.</p>;

  if (!session) return <div className="rc stack-lg"><header className="rc-head">{heading}{sub}</header></div>;

  const { keys, practice } = session;
  // Read the store directly: the mount-time reconciliation may land before the app re-renders.
  const live = services.profiles.get(profile.id) ?? profile;
  const upcoming = nextDue(live.recap, knownIn(courseId));

  if (keys.length === 0) {
    const practiceKeys = soonestKeys(live, courseId);
    return (
      <div className="rc stack-lg">
        <header className="rc-head">{heading}{sub}</header>
        <EmptyState
          icon="✨"
          title="Nothing to recap today"
          text={upcoming ? `Your next cards are due ${onDayText(upcoming, today)}.` : 'Finish a lesson and its key ideas will come back here.'}
          action={practiceKeys.length > 0 ? (
            <button type="button" className="btn btn-primary" onClick={() => { moved.current = true; setIndex(0); setAnswered(false); setOver(false); setSession({ keys: practiceKeys, practice: true }); }}>
              Practise a few anyway
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'courses' })}>See the courses</button>
          )}
        />
      </div>
    );
  }

  if (over) {
    const later = upcoming ? dayText(upcoming, today) : null;
    return (
      <div className="rc stack-lg">
        <header className="rc-head">{heading}{sub}</header>
        <section className="card rc-summary" role="status" aria-labelledby="rc-sum-h">
          <h2 id="rc-sum-h" ref={summaryHeading} tabIndex={-1}>All done</h2>
          <p className="rc-sum-line">
            {tally.answered > 0 ? `${tally.remembered} of ${tally.answered} remembered.` : 'Nothing answered this time — that is fine.'}
            {practice
              ? ' This was a practice run — your schedule has not changed.'
              : later ? (later === 'today' ? ' More cards are ready — come back any time today.' : ` Next recap: ${later}.`) : ''}
          </p>
          {tally.skipped > 0 && <p className="small muted">Skipped cards stay as they were and will come back.</p>}
          <TodayNext here={{ name: 'recap' }} />
          <div className="row rc-actions">
            <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'courses' })}>Back to courses</button>
            <button type="button" className="btn" onClick={() => navigate({ name: 'home' })}>Home</button>
          </div>
        </section>
      </div>
    );
  }

  const key = keys[index];
  const found = CATALOG.findCard(key);
  const isLast = index >= keys.length - 1;

  const onDone = (_score: number, correct: boolean, skipped?: boolean) => {
    if (answered) return;
    setAnswered(true);
    if (skipped) { setTally(t => ({ ...t, skipped: t.skipped + 1 })); return; }
    setTally(t => ({ ...t, answered: t.answered + 1, remembered: t.remembered + (correct ? 1 : 0) }));
    if (practice) return;
    try {
      const now = services.profiles.get(profile.id) ?? profile;
      const twins = recapTwins(key, now, CATALOG, today);
      services.profiles.answerRecap(profile.id, key, correct, today);
      for (const twin of twins) services.profiles.answerRecap(profile.id, twin, correct, today);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save that answer.', 'warn');
    }
  };
  const next = () => {
    moved.current = true;
    if (isLast) {
      // Today's session: a finished recap run ticks its warm-up, even when more cards are still due.
      if (!practice) {
        const item = live.today?.date === today ? live.today.items.find(i => i.target.name === 'recap') : undefined;
        if (item) { try { services.profiles.markTodayDone(profile.id, item.id, today); } catch { /* the plan is only a suggestion */ } }
      }
      setOver(true);
      return;
    }
    setIndex(i => i + 1);
    setAnswered(false);
  };

  return (
    <div className="rc stack-lg">
      <header className="rc-head">{heading}{sub}</header>
      {practice && <p className="card-flat small rc-practice">Practice run — nothing is saved, your schedule stays the same.</p>}
      <section className="card rc-card" aria-labelledby="rc-card-h">
        <div className="rc-card-head">
          <h2 id="rc-card-h" ref={cardHeading} tabIndex={-1}>Card {index + 1} of {keys.length}</h2>
          {found && <p className="small muted rc-from">From: {found.ref.course.title} · {found.ref.lesson.title}</p>}
        </div>
        {found ? (
          <CardView key={`${key}-${practice ? 'p' : 'r'}`} card={found.card} seedText={`${key}${today}`} mode="recap" onDone={onDone} />
        ) : (
          <p className="muted">This card is no longer in the course.</p>
        )}
      </section>
      <nav className="ls-nav" aria-label="Recap">
        <span className="spacer" />
        <button type="button" className="btn btn-primary" onClick={next} disabled={!answered && !!found}>
          {isLast ? 'Finish' : 'Next card'}
        </button>
      </nav>
    </div>
  );
}
