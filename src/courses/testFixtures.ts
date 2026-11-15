/**
 * A small two-course catalog for tests (pure models, and UI tests before the real content lands).
 * Not registered anywhere and never shown to learners. It uses every step kind, a unit Check,
 * an optional step, knownIf, helpfulFirst and a seasonal course, with real styles and chords.
 *
 * - `first-steps` (forBeginners, all L1): units fs-fx-start (with a Check) and fs-fx-play.
 * - `christmas-carols` (season 11-15..01-06, L2–3): units xm-fx-first and xm-fx-sparkle (with a Check).
 */
import type { Profile } from '../core/types';
import { makeCatalog } from './catalog';
import type { Catalog, Course } from './types';

export const FIXTURE_FIRST_STEPS: Course = {
  id: 'first-steps',
  title: 'First Steps',
  tagline: 'Find your way around the keys',
  description: 'Short lessons for complete beginners. No music reading needed.',
  icon: 'keys',
  forBeginners: true,
  units: [
    {
      id: 'fs-fx-start',
      title: 'Get started',
      summary: 'Make a sound and play your first chord.',
      check: {
        intro: 'A few quick questions about the first two lessons.',
        items: [
          { id: 'k1', kind: 'quiz', quiz: { question: 'On the keyboard, a lit key means…', options: ['press it now', 'don’t touch it'], answer: 0, explain: 'A lit key is the one to press right now.' } },
          { id: 'k2', kind: 'play', play: { prompt: 'Play a C chord.', target: { kind: 'chord', chord: 'C' }, show: 'none' } },
        ],
      },
      lessons: [
        {
          id: 'fs-fx-hello',
          title: 'Hello, keyboard',
          level: 1,
          minutes: 3,
          summary: 'Press a key and see it light up.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Sit comfortably',
              text: ['Sit facing the middle of the keyboard. A piano, your computer keys or the keys on screen all work.'],
              diagram: { from: 'C3', to: 'C5', labels: 'none' },
            },
            { id: 'p1', kind: 'play', title: 'Any key', play: { prompt: 'Press any key.', target: { kind: 'any' }, show: 'none', success: 'Got it — we can hear you.' } },
            { id: 'p2', kind: 'play', title: 'The lit key', play: { prompt: 'Press the lit key.', target: { kind: 'note', note: 'C4', octave: 'exact' }, show: 'lit' } },
          ],
          recap: [
            { id: 'q1', kind: 'quiz', quiz: { question: 'On the keyboard, a lit key means…', options: ['press it now', 'don’t touch it', 'play it later'], answer: 0, explain: 'A lit key is the one to press right now.' } },
          ],
        },
        {
          id: 'fs-fx-c-chord',
          title: 'The C chord',
          level: 1,
          minutes: 6,
          summary: 'Three white keys, skipping one each time.',
          knownIf: { chords: ['C'] },
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Skip one, play one',
              text: ['Play one white key, skip one, play one, skip one, play one. That is a C chord.'],
              diagram: { from: 'C4', to: 'C5', keys: [{ note: 'C4', label: '1' }, { note: 'E4', label: '3' }, { note: 'G4', label: '5' }] },
              sound: { kind: 'chords', chords: ['C'] },
              chords: ['C'],
            },
            { id: 'p1', kind: 'play', title: 'With the lights', play: { prompt: 'Play the lit keys together.', target: { kind: 'chord', chord: 'C' }, show: 'lit' } },
            {
              id: 'p2',
              kind: 'play',
              title: 'Without the lights',
              play: { prompt: 'Now without the lights.', target: { kind: 'chord', chord: 'C' }, show: 'hint', hints: ['Thumb on C', 'Skip one white key between each finger'] },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Which notes?',
              quiz: { type: 'fixed', spec: { question: 'Which notes make a C chord?', options: ['C D E', 'C E G', 'C F A'], answer: 1, explain: 'C, E and G: skip one white key each time.' } },
            },
          ],
          recap: [
            { id: 'c1', kind: 'play', play: { prompt: 'Play a C chord.', target: { kind: 'chord', chord: 'C' }, show: 'none' } },
            { id: 'c2', kind: 'quiz', quiz: { question: 'A C chord is…', options: ['C E G', 'C D E', 'C F A'], answer: 0, explain: 'C, E and G make a C chord.' } },
          ],
        },
      ],
    },
    {
      id: 'fs-fx-play',
      title: 'Play along',
      summary: 'Your first chord loop, and some listening.',
      lessons: [
        {
          id: 'fs-fx-loop',
          title: 'Your first loop',
          level: 1,
          minutes: 8,
          summary: 'C, G, A minor and F, one chord per bar.',
          knownIf: { pathSteps: ['pop-whole-c'] },
          helpfulFirst: ['fs-fx-c-chord'],
          steps: [
            { id: 'r1', kind: 'read', title: 'The loop', text: ['C, G, A minor, F — the loop behind hundreds of songs.'], chords: ['C', 'G', 'Am', 'F'] },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'Wait for me',
              text: 'The app waits for each chord.',
              chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' },
              styleId: 'whole',
              hands: 'right',
              goal: { accuracy: 0.8, mode: 'wait' },
            },
            {
              id: 'pr2',
              kind: 'practice',
              title: 'Play along',
              text: 'Now keep going with the band.',
              chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' },
              styleId: 'whole',
              hands: 'both',
              lhSimple: true,
              goal: { accuracy: 0.75, mode: 'playalong', minTempo: 0.6 },
              optional: true,
            },
          ],
          recap: [{ id: 'd1', kind: 'drill', gen: { gen: 'major-minor' } }],
        },
        {
          id: 'fs-fx-ear',
          title: 'Listen and remember',
          level: 1,
          minutes: 7,
          summary: 'High or low, then play back what you hear.',
          steps: [
            { id: 'd1', kind: 'quiz', title: 'High or low?', quiz: { type: 'drill', gen: { gen: 'high-low' }, count: 3, pass: 2 } },
            {
              id: 'm1',
              kind: 'memory',
              title: 'Memory game',
              text: 'Listen, then play back the same chords. Play back the same shape — the lowest note matters.',
              chart: { from: 'numerals', numerals: ['I', 'IV', 'V', 'I'], key: 'C' },
              startLevel: 1,
              byEar: true,
              goal: { roundsWon: 2 },
            },
            {
              id: 'c1',
              kind: 'colour',
              title: 'Add some colour',
              text: 'Try a sus2 chord in the Colour lab.',
              chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' },
              technique: 'sus2',
              goal: { tries: 2 },
            },
          ],
          recap: [{ id: 'd1', kind: 'drill', gen: { gen: 'high-low' } }],
        },
      ],
    },
  ],
};

export const FIXTURE_CAROLS: Course = {
  id: 'christmas-carols',
  title: 'Christmas Carols',
  tagline: 'Accompany carols with chords',
  description: 'Chord charts for traditional carols. Chords only — sing or hum the tune.',
  icon: 'carol',
  season: { from: '11-15', to: '01-06' },
  units: [
    {
      id: 'xm-fx-first',
      title: 'First carols',
      summary: 'Simple carols in 4 and in 3.',
      lessons: [
        {
          id: 'xm-fx-four',
          title: 'A carol in 4',
          level: 2,
          minutes: 8,
          summary: 'C, F and G in a steady beat.',
          helpfulFirst: ['fs-fx-loop'],
          steps: [
            { id: 'r1', kind: 'read', title: 'Counted in 4', text: ['This one is counted in 4 and uses C, F and G.'], chords: ['C', 'F', 'G'] },
            { id: 'p1', kind: 'play', title: 'The chords', play: { prompt: 'Play C, F and G in order.', target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'F' }, { chord: 'G' }] }, show: 'hint' } },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'Play it',
              text: 'Right hand only, the band plays the bass.',
              chart: { from: 'numerals', numerals: ['I', 'IV', 'V', 'I'], key: 'C' },
              styleId: 'pulse',
              hands: 'right',
              goal: { accuracy: 0.8, mode: 'wait', loops: 1 },
            },
          ],
          recap: [
            { id: 'q1', kind: 'quiz', quiz: { question: 'A carol in 4 is counted…', options: ['1 2 3 4', '1 2 3'], answer: 0, explain: 'Four beats in every bar.' } },
            { id: 'c1', kind: 'play', play: { prompt: 'Play a G chord.', target: { kind: 'chord', chord: 'G' }, show: 'none' } },
          ],
        },
      ],
    },
    {
      id: 'xm-fx-sparkle',
      title: 'Make it sparkle',
      summary: 'Waltz feel and colours.',
      check: {
        intro: 'Show what you know about carols in 3.',
        items: [
          { id: 'k1', kind: 'quiz', quiz: { question: 'A waltz counts…', options: ['1 2 3', '1 2 3 4'], answer: 0, explain: 'A waltz has three beats in a bar.' } },
          { id: 'k2', kind: 'drill', gen: { gen: 'cadence' } },
        ],
        pass: 0.5,
      },
      lessons: [
        {
          id: 'xm-fx-three',
          title: 'A carol in 3',
          level: 3,
          minutes: 9,
          summary: 'Oom-pah-pah with both hands.',
          knownIf: { styles: [{ styleId: 'waltz', mastery: 0.8 }] },
          steps: [
            { id: 'r1', kind: 'read', title: 'Counted in 3', text: ['Left hand on 1, right hand on 2 and 3.'], sound: { kind: 'groove', chart: { from: 'numerals', numerals: ['I', 'V'], key: 'C', beatsPerBar: 3 }, styleId: 'waltz', bars: 2 } },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'Waltz',
              text: 'Both hands, oom-pah-pah.',
              chart: { from: 'numerals', numerals: ['I', 'IV', 'V7', 'I'], key: 'C', beatsPerBar: 3 },
              styleId: 'waltz',
              hands: 'both',
              goal: { accuracy: 0.75, mode: 'playalong', minTempo: 0.6, minGuideLevel: 1 },
            },
          ],
          recap: [{ id: 'q1', kind: 'quiz', quiz: { question: 'A waltz counts…', options: ['1 2 3', '1 2 3 4'], answer: 0, explain: 'A waltz has three beats in a bar.' } }],
        },
      ],
    },
  ],
};

export const FIXTURE_COURSES: readonly Course[] = [FIXTURE_FIRST_STEPS, FIXTURE_CAROLS];
export const FIXTURE_CATALOG: Catalog = makeCatalog(FIXTURE_COURSES);

/** A complete, empty Profile literal for pure tests (no store). */
export function fixtureProfile(p: Partial<Profile> = {}): Profile {
  return {
    id: 'p1',
    name: 'Test',
    avatar: '🎹',
    color: '#336699',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: {
      lights: { enabled: false, channel: 1, velocity: 1, muteChannel: true, lowest: 21, highest: 108, blinkMs: 400 },
      keyboardLowest: 21,
      keyboardHighest: 108,
      monitorInput: true,
      backingVolume: 0.8,
      defaultGuideLevel: 0,
      sessionMinutes: 10,
    },
    activeSongIds: [],
    repertoire: [],
    songProgress: {},
    patternMastery: {},
    chordsKnown: [],
    pathCompleted: [],
    colourTechniquesTried: [],
    practiceLog: [],
    sessions: [],
    importedSongs: [],
    memoryBest: {},
    lessons: {},
    courses: {},
    recap: {},
    ...p,
  };
}
