/**
 * Song-id prefixes for exercise songs that are generated on the fly (never stored, never in the Library):
 * - `path-<stepId>`: learning-path exercises;
 * - `course-<lessonId>--<stepId>`: course lesson steps.
 * Exercise songs never take an active-song slot and are never offered for repertoire.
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
