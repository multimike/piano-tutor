/**
 * A tiny, stable set of courses for UI tests (never registered in the app). Tests swap it in with
 *   vi.mock('…/courses/registry', async () => (await import('…/screens/courses/testCourses')).testRegistry());
 * so the Courses, Course, Home and onboarding tests do not depend on the real (growing) content.
 * Steps are read + fixed quiz only, so any screen can render them without sound or MIDI.
 */
import { makeCatalog } from '../../../courses/catalog';
import type { Catalog, Course, Lesson, Level, RecapCard } from '../../../courses/types';

function card(id: string): RecapCard {
  return {
    id,
    kind: 'quiz',
    quiz: { question: `Which answer is right for ${id}?`, options: ['Right', 'Wrong'], answer: 0, explain: 'Right is right.', shuffle: false },
  };
}

function lesson(id: string, title: string, level: Level, extra: Partial<Lesson> = {}): Lesson {
  return {
    id,
    title,
    level,
    minutes: 4,
    summary: `${title} in a few minutes.`,
    steps: [
      { id: 'r1', kind: 'read', title: 'Have a look', text: [`All about ${title.toLowerCase()}.`] },
      {
        id: 'q1', kind: 'quiz', title: 'Quick question',
        quiz: { type: 'fixed', spec: { question: 'Pick Right', options: ['Right', 'Wrong'], answer: 0, explain: 'Right is right.', shuffle: false } },
      },
    ],
    recap: [card('c1')],
    ...extra,
  };
}

export const TEST_FIRST_STEPS: Course = {
  id: 'first-steps',
  title: 'First Steps',
  tagline: 'Find your way around the keys',
  description: 'Short lessons for complete beginners. No music reading needed.',
  icon: 'keys',
  forBeginners: true,
  units: [
    {
      id: 'fs-start',
      title: 'Get started',
      summary: 'Sit, find the keys and press your first chord.',
      lessons: [
        lesson('fs-setup', 'Get set up', 1),
        lesson('fs-c-chord', 'The C chord', 1, { knownIf: { chords: ['C'] } }),
      ],
      check: { intro: 'A few quick questions.', items: [card('k1'), card('k2')] },
    },
    {
      id: 'fs-more',
      title: 'More chords',
      summary: 'Two more friendly chords.',
      lessons: [lesson('fs-f-chord', 'The F chord', 1, { helpfulFirst: ['fs-c-chord'] })],
    },
  ],
};

export const TEST_THEORY: Course = {
  id: 'theory-basics',
  title: 'Music Theory Basics',
  tagline: 'Why chords sound the way they do',
  description: 'Plain-English theory you can hear and play.',
  icon: 'theory',
  units: [
    {
      id: 'th-one',
      title: 'Building chords',
      summary: 'Triads from scratch.',
      lessons: [lesson('th-triads', 'Triads', 1), lesson('th-minor', 'Minor chords', 2)],
      check: { intro: 'Show what you know.', items: [card('k1'), card('k2')] },
    },
    {
      id: 'th-two',
      title: 'Keys',
      summary: 'Home chords and their friends.',
      lessons: [lesson('th-keys', 'Keys and home', 3)],
    },
  ],
};

export const TEST_CAROLS: Course = {
  id: 'christmas-carols',
  title: 'Christmas Carols',
  tagline: 'Accompany the carols',
  description: 'Chord charts for well-loved public-domain carols.',
  icon: 'carol',
  season: { from: '11-15', to: '01-06' },
  units: [
    {
      id: 'xm-first',
      title: 'First carols',
      summary: 'Three chords, lots of carols.',
      lessons: [lesson('xm-jingle', 'Jingle Bells chords', 1, { helpfulFirst: ['fs-c-chord'] })],
    },
  ],
};

export const TEST_COURSES: readonly Course[] = [TEST_FIRST_STEPS, TEST_THEORY, TEST_CAROLS];

/** A module shape matching src/courses/registry.ts, for vi.mock. */
export function testRegistry(): { COURSES: readonly Course[]; CATALOG: Catalog; RETIRED_IDS: readonly string[] } {
  return { COURSES: TEST_COURSES, CATALOG: makeCatalog(TEST_COURSES), RETIRED_IDS: [] };
}
