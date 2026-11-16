/**
 * Small, pure navigation helpers shared by the course screens and Home's tip card.
 * No React here, so it is easy to test and safe to import anywhere in the UI.
 */
import type { Level, SeasonWindow, TipAction } from '../../../courses/types';
import type { Screen } from '../../services';

/** Plain-English level names (never shown as numbers to learners). */
export const LEVEL_NAME: Record<Level, string> = { 1: 'Beginner', 2: 'Improver', 3: 'Advanced' };

/** The Screen a tip's action opens. */
export function tipScreen(t: TipAction): Screen {
  switch (t.to) {
    case 'recap': return { name: 'recap' };
    case 'course': return { name: 'course', courseId: t.courseId };
    case 'lesson': return { name: 'lesson', courseId: t.courseId, lessonId: t.lessonId };
    case 'practice': return t.styleId ? { name: 'practice', songId: t.songId, styleId: t.styleId } : { name: 'practice', songId: t.songId };
    case 'memory': return { name: 'memory', songId: t.songId };
    case 'colour': return { name: 'colour', songId: t.songId };
    case 'library': return { name: 'library' };
    case 'path': return { name: 'path' };
    default: {
      const never: never = t;
      throw new Error(`Unknown tip action ${JSON.stringify(never)}`);
    }
  }
}

const AUDIO_SCREENS: ReadonlySet<Screen['name']> = new Set<Screen['name']>(['lesson', 'check', 'recap', 'practice', 'memory', 'colour', 'jam']);

/** True for screens that make sound: call `unlockAudio()` inside the click before navigating there. */
export function needsAudio(s: Screen): boolean {
  return AUDIO_SCREENS.has(s.name);
}

/** "Beginner", or "Beginner → Advanced" for a course spanning levels. */
export function levelSpan([lo, hi]: readonly [Level, Level]): string {
  return lo === hi ? LEVEL_NAME[lo] : `${LEVEL_NAME[lo]} → ${LEVEL_NAME[hi]}`;
}

/** The word before the level name on the level card: "a Beginner", "an Improver", "Advanced". */
export const LEVEL_ARTICLE: Record<Level, string> = { 1: 'a ', 2: 'an ', 3: '' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "In season from mid-November" for {from: '11-15'}. */
export function seasonStartLabel(season: SeasonWindow): string {
  const [mm, dd] = season.from.split('-').map(Number);
  const month = MONTHS[(mm || 1) - 1] ?? 'the season';
  const when = !dd || dd <= 10 ? `early ${month}` : dd <= 20 ? `mid-${month}` : `late ${month}`;
  return `In season from ${when}`;
}
