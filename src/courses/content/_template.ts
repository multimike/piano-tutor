/**
 * TEMPLATE — copy this file to start a new course. It is NOT registered in registry.ts, so learners never
 * see it, but content.test.ts validates it with the same rules as real courses so it stays correct.
 *
 * Checklist for a new course (full guide: docs/COURSES.md):
 * 1. Copy this file to content/<course-id>.ts and rename the export (e.g. MY_COURSE).
 * 2. Pick a short id prefix (like 'fs-') and add it to COURSE_PREFIX in content.test.ts.
 * 3. Import the course in registry.ts and add it to COURSES (array order = course order).
 * 4. Run `npx vitest run src/courses` and fix every problem it lists.
 * 5. Run `UPDATE_IDS_SNAPSHOT=1 npx vitest run src/courses/ids.test.ts` once to record the new ids.
 *
 * Content files import only '../types', type-only. Ids are forever: kebab-case, prefixed, never '--'.
 */
import type { Course } from '../types';

export const TEMPLATE_COURSE: Course = {
  id: 'template',
  title: 'Course title',
  tagline: 'One short line that says who it is for.',
  description: 'Two or three plain sentences on what the learner will be able to do afterwards.',
  icon: 'keys',
  // season: { from: '11-15', to: '01-06' },  // only for seasonal courses ('MM-DD', may wrap the year end)
  // forBeginners: true,                      // only for courses with no music reading at all
  units: [
    {
      id: 'tpl-unit',
      title: 'Unit title',
      summary: 'What this unit covers, in one line.',
      // A unit Check lets players test out of the whole unit (2–6 items; pass defaults to 0.8).
      check: {
        intro: 'Know this already? Show us and skip ahead.',
        items: [
          { id: 'c-chord', kind: 'play', play: { prompt: 'Play a C chord.', target: { kind: 'chord', chord: 'C' }, show: 'none' } },
          { id: 'high-low', kind: 'drill', gen: { gen: 'high-low' } },
        ],
      },
      lessons: [
        {
          id: 'tpl-every-step',
          title: 'Every step kind',
          level: 1, // levels never go down within a unit
          minutes: 10, // 2–15; each practice step must fit inside this
          summary: 'One example of each step kind.',
          // knownIf: { chords: ['C'] },        // "probably known" when ALL conditions hold
          // helpfulFirst: ['fs-c-chord'],      // soft pointer to lessons that help first (never a lock)
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Read: 1–3 short paragraphs',
              text: ['Plain words, no music reading at Level 1. Explain one idea, then let the learner play it.'],
              diagram: { from: 'C4', to: 'C5', keys: [{ note: 'C4', label: '1' }, { note: 'E4', label: '3' }, { note: 'G4', label: '5' }] },
              sound: { kind: 'chords', chords: ['C'] },
              chords: ['C'], // chords taught here (play targets must be taught first)
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Play: one task',
              play: {
                prompt: 'Play a C chord.',
                target: { kind: 'chord', chord: 'C' },
                show: 'hint', // 'lit' = lit from the start; 'hint' = hint ladder; 'none' = test
                hints: ['Thumb on C', 'Skip one white key between each finger'],
                success: "That's a C chord.",
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Quiz: a fixed question',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Which notes make a C chord?',
                  options: ['C E G', 'C D E', 'C F A'],
                  answer: 0, // index into options as written (they are shuffled on screen)
                  explain: 'Play one, skip one: C, E and G.',
                },
              },
            },
            {
              id: 'd1',
              kind: 'quiz',
              title: 'Quiz: a generated drill',
              quiz: { type: 'drill', gen: { gen: 'major-minor' }, count: 4, pass: 3 },
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'Practice: play along with the band',
              text: 'One line on what to do.',
              chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' },
              styleId: 'whole',
              hands: 'right',
              goal: { accuracy: 0.8, mode: 'wait' },
            },
            {
              id: 'm1',
              kind: 'memory',
              title: 'Memory: play back what you hear',
              text: 'Listen, then play the chords back.',
              chart: { from: 'song', songId: 'prog-pop-axis' },
              startLevel: 1,
              goal: { roundsWon: 2 },
            },
            {
              id: 'c1',
              kind: 'colour',
              title: 'Colour: try a colour technique',
              text: 'Add a sparkly 9th to each chord.',
              chart: { from: 'song', songId: 'prog-pop-axis' },
              technique: 'add9',
              goal: { tries: 2 },
              optional: true, // stretch step: skipping it does not lower the score
            },
          ],
          // 1–3 recap cards. They must stand alone (no " here", "this one", "the same") and never use show 'lit'.
          recap: [
            { id: 'play-c', kind: 'play', play: { prompt: 'Play a C chord.', target: { kind: 'chord', chord: 'C' }, show: 'none' } },
            { id: 'major-minor', kind: 'drill', gen: { gen: 'major-minor' } },
          ],
        },
      ],
    },
  ],
};
