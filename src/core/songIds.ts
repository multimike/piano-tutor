/**
 * Song-id prefixes for exercise songs that are generated on the fly (never stored, never in the Library):
 * - `path-<stepId>`: learning-path exercises;
 * - `course-<lessonId>--<stepId>`: course lesson steps.
 * Exercise songs never take an active-song slot and are never offered for repertoire.
 *
 * And one family of generated songs that are NOT exercises:
 * - `jam-<progressionId>--<key>--<styleId>`: a progression × pattern × key combination. A real song
 *   (can be active/repertoire), not an exercise. Ids are forever: never rename a progression id, style
 *   id or key spelling used in one.
 * This module imports nothing, so anything (store, curriculum, courses) can use it without cycles.
 */
export const PATH_SONG_PREFIX = 'path-';
export const COURSE_SONG_PREFIX = 'course-';
export const isPathSongId = (id: string): boolean => id.startsWith(PATH_SONG_PREFIX);
export const isCourseSongId = (id: string): boolean => id.startsWith(COURSE_SONG_PREFIX);
export const isExerciseSongId = (id: string): boolean => isPathSongId(id) || isCourseSongId(id);

const SEP = '--';

/** `course-${lessonId}--${stepId}`. Lesson and step ids never contain '--'. */
export function courseSongId(lessonId: string, stepId: string): string {
  return `${COURSE_SONG_PREFIX}${lessonId}${SEP}${stepId}`;
}

/** The lesson and step of a course song id; null unless the prefix matches and there is exactly one '--' with non-empty sides. */
export function parseCourseSongId(id: string): { lessonId: string; stepId: string } | null {
  if (!isCourseSongId(id)) return null;
  const rest = id.slice(COURSE_SONG_PREFIX.length);
  const parts = rest.split(SEP);
  if (parts.length !== 2) return null;
  const [lessonId, stepId] = parts;
  if (lessonId === '' || stepId === '') return null;
  return { lessonId, stepId };
}

export const JAM_SONG_PREFIX = 'jam-';
export const isJamSongId = (id: string): boolean => id.startsWith(JAM_SONG_PREFIX);
/** `jam-${progressionId}--${key}--${styleId}`. None of the three ever contains '--'. */
export function jamSongId(progressionId: string, key: string, styleId: string): string {
  return `${JAM_SONG_PREFIX}${progressionId}${SEP}${key}${SEP}${styleId}`;
}
/** null unless the prefix matches and there are exactly 3 non-empty '--'-separated parts. Key NOT validated here. */
export function parseJamSongId(id: string): { progressionId: string; key: string; styleId: string } | null {
  if (!isJamSongId(id)) return null;
  const parts = id.slice(JAM_SONG_PREFIX.length).split(SEP);
  if (parts.length !== 3 || parts.some((p) => p === '')) return null;
  const [progressionId, key, styleId] = parts;
  return { progressionId, key, styleId };
}
