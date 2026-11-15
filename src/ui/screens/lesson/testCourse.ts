/**
 * A small two-unit course for the lesson / check / recap UI tests (not registered anywhere).
 * Tests swap it in with:
 *   vi.mock('<path>/courses/registry', async () => (await import('<path>/ui/screens/lesson/testCourse')).mockRegistry());
 * Type-only imports plus the pure catalog builder, so it is safe to load from inside vi.mock.
 */
import { makeCatalog } from '../../../courses/catalog';
import type { Catalog, Course } from '../../../courses/types';
import type { GuideFrame } from '../../../core/types';
import type { LightDriver } from '../../../lights/drivers';

export const TEST_COURSE: Course = {
  id: 'tc',
  title: 'Test Course',
  tagline: 'For tests.',
  description: 'A course used by the UI tests.',
  icon: 'keys',
  units: [
    {
      id: 'tc-u1',
      title: 'First things',
      summary: 'The basics.',
      check: {
        intro: 'Show what you know.',
        pass: 0.8,
        items: [
          { id: 'k1', kind: 'quiz', quiz: { question: 'Which notes make a C chord?', options: ['C E G', 'C D E'], answer: 0, explain: 'Skip a key between each.', shuffle: false } },
          { id: 'k2', kind: 'play', play: { prompt: 'Play any C.', target: { kind: 'pitch', pitch: 'C' }, show: 'none' } },
        ],
      },
      lessons: [
        {
          id: 'tc-basics',
          title: 'Basics',
          level: 1,
          minutes: 5,
          summary: 'Read, play, answer.',
          steps: [
            {
              id: 'r1', kind: 'read', title: 'Welcome',
              text: ['Lit keys show what to press now.'],
              chords: ['C'],
              diagram: { from: 'C4', to: 'C5', keys: [{ note: 'C4', label: '1' }, { note: 'E4', label: '3' }, { note: 'G4', label: '5' }] },
            },
            {
              id: 'p1', kind: 'play', title: 'Play a C chord',
              play: { prompt: 'Play C, E and G together.', target: { kind: 'chord', chord: 'C' }, show: 'hint', hints: ['Thumb on C', 'C, E and G'], success: 'That is a C chord.' },
            },
            {
              id: 'q1', kind: 'quiz', title: 'A quick question',
              quiz: { type: 'fixed', spec: { question: 'A lit key means…', options: ['Press it now', 'Do not touch it', 'Play it later'], answer: 0, explain: 'Lit keys are the ones to press now.', shuffle: false } },
            },
            { id: 'd1', kind: 'quiz', title: 'High or low', quiz: { type: 'drill', gen: { gen: 'high-low' }, count: 2, pass: 1 } },
          ],
          recap: [
            { id: 'c1', kind: 'quiz', quiz: { question: 'A lit key means…', options: ['Press it now', 'Do not touch it'], answer: 0, explain: 'Lit keys are the ones to press now.', shuffle: false } },
            { id: 'c2', kind: 'play', play: { prompt: 'Play any C.', target: { kind: 'pitch', pitch: 'C' }, show: 'none' } },
          ],
        },
        {
          id: 'tc-practice',
          title: 'Practice and games',
          level: 1,
          minutes: 8,
          summary: 'Play along, then two games.',
          steps: [
            {
              id: 'pr1', kind: 'practice', title: 'Play the loop', text: 'Play each chord when it lights.',
              chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' }, styleId: 'whole', hands: 'right',
              goal: { accuracy: 0.7, mode: 'playalong', minTempo: 0.5 },
            },
            {
              id: 'pr2', kind: 'practice', title: 'Play it your way', text: 'Any mode, any speed.', optional: true,
              chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' }, styleId: 'whole', hands: 'right',
              goal: { accuracy: 0.7 },
            },
            {
              id: 'm1', kind: 'memory', title: 'Memory game', text: 'Listen, then play it back.',
              chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' }, goal: { roundsWon: 1 }, byEar: true,
            },
            {
              id: 'c1', kind: 'colour', title: 'Add a colour', text: 'Try the major 7th colour.',
              chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' }, technique: 'maj7', goal: { tries: 1 },
            },
          ],
          recap: [
            { id: 'c1', kind: 'quiz', quiz: { question: 'In 4/4, how many beats are in a bar?', options: ['4', '3'], answer: 0, explain: 'Four counts to a bar.', shuffle: false } },
          ],
        },
      ],
    },
    {
      id: 'tc-u2',
      title: 'Next things',
      summary: 'More.',
      lessons: [
        {
          id: 'tc-next',
          title: 'Next lesson',
          level: 1,
          minutes: 3,
          summary: 'One more.',
          steps: [
            { id: 'r1', kind: 'read', title: 'Hello again', text: ['Welcome back.'] },
            { id: 'q1', kind: 'quiz', title: 'Question', quiz: { type: 'fixed', spec: { question: 'Low keys are on the…', options: ['Left', 'Right'], answer: 0, explain: 'Low on the left.', shuffle: false } } },
          ],
          recap: [
            { id: 'c1', kind: 'drill', gen: { gen: 'high-low' } },
            // Same question as tc-basics:c1 — deduped within one recap session.
            { id: 'c2', kind: 'quiz', quiz: { question: 'A lit key means…', options: ['Press it now', 'Wait'], answer: 0, explain: 'Lit keys are the ones to press now.', shuffle: false } },
            { id: 'c3', kind: 'drill', gen: { gen: 'high-low' } },
          ],
        },
      ],
    },
  ],
};

/** The registry module's exports, built from TEST_COURSE. */
export function mockRegistry(): { COURSES: readonly Course[]; CATALOG: Catalog; RETIRED_IDS: readonly string[] } {
  const COURSES = [TEST_COURSE];
  return { COURSES, CATALOG: makeCatalog(COURSES), RETIRED_IDS: [] };
}

/** A LightDriver that records calls (assign to services.lights after the app has mounted). */
export function fakeLights(): { driver: LightDriver; renders: GuideFrame[]; clears: () => number; celebrates: () => number } {
  const renders: GuideFrame[] = [];
  let clears = 0;
  let celebrates = 0;
  const driver: LightDriver = {
    id: 'fake',
    label: 'Fake lights',
    render: frame => { renders.push(frame); },
    clear: () => { clears += 1; },
    celebrate: () => { celebrates += 1; },
    dispose: () => undefined,
  };
  return { driver, renders, clears: () => clears, celebrates: () => celebrates };
}
