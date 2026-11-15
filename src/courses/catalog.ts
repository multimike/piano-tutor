/**
 * A read-only index over a list of courses (registry order). Pure: never imports curriculum.
 */
import type { Catalog, Course, Lesson, LessonRef, RecapCard, Unit } from './types';

/** Build a Catalog. Maps are built once; throws on duplicate course, unit or lesson ids. */
export function makeCatalog(courses: readonly Course[]): Catalog {
  const byCourse = new Map<string, Course>();
  const byUnit = new Map<string, { course: Course; unit: Unit; unitIndex: number }>();
  const byLesson = new Map<string, LessonRef>();
  const lessonsByCourse = new Map<string, LessonRef[]>();
  const all: LessonRef[] = [];

  for (const course of courses) {
    if (byCourse.has(course.id)) throw new Error(`Duplicate course id "${course.id}"`);
    byCourse.set(course.id, course);
    const refs: LessonRef[] = [];
    course.units.forEach((unit, unitIndex) => {
      if (byUnit.has(unit.id)) throw new Error(`Duplicate unit id "${unit.id}"`);
      byUnit.set(unit.id, { course, unit, unitIndex });
      for (const lesson of unit.lessons) {
        if (byLesson.has(lesson.id)) throw new Error(`Duplicate lesson id "${lesson.id}"`);
        const ref: LessonRef = { course, unit, lesson, index: refs.length, unitIndex };
        byLesson.set(lesson.id, ref);
        refs.push(ref);
        all.push(ref);
      }
    });
    lessonsByCourse.set(course.id, refs);
  }

  const cardKey = (lessonId: string, cardId: string): string => `${lessonId}:${cardId}`;
  const lessonCardKeys = (lesson: Lesson): string[] => lesson.recap.map((c) => cardKey(lesson.id, c.id));

  return {
    courses,
    getCourse: (id) => byCourse.get(id),
    findUnit: (unitId) => byUnit.get(unitId),
    findLesson: (lessonId) => byLesson.get(lessonId),
    lessonsOf: (course) => [...(lessonsByCourse.get(course.id) ?? [])],
    allLessons: () => [...all],
    cardKey,
    lessonCardKeys,
    findCard(key: string): { ref: LessonRef; card: RecapCard } | undefined {
      const i = key.indexOf(':');
      if (i <= 0) return undefined;
      const ref = byLesson.get(key.slice(0, i));
      if (!ref) return undefined;
      const cardId = key.slice(i + 1);
      const card = ref.lesson.recap.find((c) => c.id === cardId);
      return card ? { ref, card } : undefined;
    },
  };
}
