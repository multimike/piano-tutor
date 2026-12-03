/**
 * "Today's session" on the screens where a plan item finishes (practice summary, lesson completion,
 * recap end, memory game): one compact, tinted button straight to the next item ("Today's session: next —
 * <item> (N min)"; never a second primary button), or a warm closing line with a way home after the last one. It shows only while the profile holds a plan for today (Home makes it) and
 * the screen is one of its items (a lesson or song started on its own shows nothing),
 * it is an extra — every existing button on those screens stays — and it never touches the lights.
 */
import { CATALOG } from '../../courses/registry';
import { planFlow } from '../../practice/todaySession';
import { useApp, useProfile } from '../AppContext';
import { useToday } from '../hooks';
import { needsAudio } from '../screens/courses/courseNav';
import './components.css';

export interface TodayNextProps {
  /** The screen that just finished something (matched against the plan's items). */
  here: { name: 'practice' | 'memory'; songId: string } | { name: 'lesson'; lessonId: string } | { name: 'recap' };
}

export function TodayNext({ here }: TodayNextProps): JSX.Element | null {
  const { navigate, unlockAudio } = useApp();
  const profile = useProfile();
  const today = useToday();
  const flow = planFlow(profile, CATALOG, today, here);
  if (!flow) return null;

  if (flow.next) {
    const next = flow.next;
    return (
      <div className="cm-today" role="group" aria-label="Today's session">
        <button
          type="button"
          className="btn cm-today-btn"
          onClick={() => {
            if (needsAudio(next.target)) void unlockAudio(); // must run inside the click
            navigate(next.target);
          }}
        >
          <span>Today’s session: next — <strong>{next.title}</strong> ({next.minutes} min)</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    );
  }
  if (!flow.finished) return null;
  return (
    <div className="cm-today cm-today-done" role="group" aria-label="Today's session">
      <p className="cm-today-text"><span aria-hidden="true">✓ </span>That’s today’s session done.</p>
      <button type="button" className="btn" onClick={() => navigate({ name: 'home' })}>Back to Home</button>
    </div>
  );
}
