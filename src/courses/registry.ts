/**
 * The course registry. Course order is the array order (there is no `order` field).
 * To add a course: add a file in ./content, one import here and one array entry — then run
 * `UPDATE_IDS_SNAPSHOT=1 npx vitest run src/courses/ids.test.ts` once (see docs/COURSES.md).
 * Only courses that pass src/courses/content.test.ts belong here.
 */
import { makeCatalog } from './catalog';
import { BOOGIE_WOOGIE } from './content/boogie-woogie';
import { CHORD_LOOPS } from './content/chord-loops';
import { CHRISTMAS_CAROLS } from './content/christmas-carols';
import { COLOUR_CHORDS } from './content/colour-chords';
import { FIRST_STEPS } from './content/first-steps';
import { PEDAL_TOUCH } from './content/pedal-touch';
import { PLAY_BY_EAR } from './content/play-by-ear';
import { RHYTHM_PATTERNS } from './content/rhythm-patterns';
import { THEORY_BASICS } from './content/theory-basics';
import type { Catalog, Course } from './types';

export const COURSES: readonly Course[] = [
  FIRST_STEPS,
  RHYTHM_PATTERNS,
  CHORD_LOOPS,
  PEDAL_TOUCH,
  THEORY_BASICS,
  PLAY_BY_EAR,
  COLOUR_CHORDS,
  BOOGIE_WOOGIE,
  CHRISTMAS_CAROLS,
];
export const CATALOG: Catalog = makeCatalog(COURSES);
/**
 * Ids removed on purpose (saved progress for them is ignored). Format 'lesson:<id>' | 'unit:<id>' |
 * 'course:<id>' | 'card:<key>' | 'step:<lessonId>:<stepId>'. Never reuse a retired id.
 */
export const RETIRED_IDS: readonly string[] = [];
