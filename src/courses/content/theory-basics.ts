/**
 * Music Theory Basics — why chords work, in plain words, always with something to hear and play.
 * Ids are forever (see docs/COURSES.md).
 */
import type { Course } from '../types';

export const THEORY_BASICS: Course = {
  id: 'theory-basics',
  title: 'Music Theory Basics',
  tagline: 'Why chords work — explained in plain words, with your hands.',
  description:
    'Octaves, sharps and flats, scales, how chords are built, keys, chord numbers and the circle of fifths. ' +
    'Every idea comes with something to hear and something to play.',
  icon: 'theory',
  units: [
    // ─── Unit 1 (L1) ─────────────────────────────────────────────────────────
    {
      id: 'th-notes',
      title: 'Notes and distances',
      summary: 'Octaves, sharps and flats, half steps and whole steps.',
      check: {
        intro: 'Know your sharps, flats and octaves already? Show us and skip ahead.',
        items: [
          {
            id: 'd-sharp',
            kind: 'quiz',
            quiz: {
              question: 'Another name for D♯?',
              options: ['E♭', 'D♭', 'E'],
              answer: 0,
              explain: 'D♯ is one key above D, which is the same black key as E♭, one below E.',
            },
          },
          {
            id: 'no-black-key',
            kind: 'quiz',
            quiz: {
              question: 'Which pair of white keys has no black key between them?',
              options: ['E and F', 'C and D', 'F and G'],
              answer: 0,
              explain: 'E–F and B–C are the two pairs with no black key between them.',
            },
          },
          { id: 'b-flat', kind: 'play', play: { prompt: 'Play any B♭.', target: { kind: 'pitch', pitch: 'Bb' }, show: 'none' } },
          {
            id: 'octave-up',
            kind: 'play',
            play: {
              prompt: 'Find the G just above middle C, then play the G one octave higher.',
              target: { kind: 'interval', from: 'G4', semitones: 12 },
              show: 'none',
            },
          },
        ],
      },
      lessons: [
        {
          id: 'th-octaves',
          title: 'Octaves',
          level: 1,
          minutes: 5,
          summary: 'The same letter, higher or lower: the octave.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Same letter, higher',
              text: [
                'Count 12 keys up from any key — white and black keys both count — and you land on the same letter again. It sounds the same, only higher. That distance is an octave.',
              ],
              diagram: {
                from: 'C3',
                to: 'C5',
                keys: [
                  { note: 'C3', label: 'C' },
                  { note: 'C4', label: 'C' },
                  { note: 'C5', label: 'C' },
                ],
              },
              sound: { kind: 'notes', notes: ['C3', 'C4', 'C5'] },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Up an octave',
              play: {
                prompt: 'Start on middle C, then play the next C up — one octave higher.',
                target: { kind: 'interval', from: 'C4', semitones: 12 },
                show: 'hint',
                hints: ['Count 12 keys up, black keys too', 'The next C: just left of the next group of two black keys'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Count the steps',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'How many half steps from one C up to the next?',
                  options: ['7', '8', '12'],
                  answer: 2,
                  explain: "Count every key, white and black: 12 steps and you're on the next C.",
                },
              },
            },
          ],
          recap: [
            {
              id: 'octave-steps',
              kind: 'quiz',
              quiz: {
                question: 'How many half steps from one C up to the next?',
                options: ['7', '8', '12'],
                answer: 2,
                explain: "Count every key, white and black: 12 steps and you're on the next C.",
              },
            },
            {
              id: 'octave-up-g',
              kind: 'play',
              play: {
                prompt: 'Find the G just below middle C, then play the G one octave higher.',
                target: { kind: 'interval', from: 'G3', semitones: 12 },
                show: 'none',
              },
            },
          ],
        },
        {
          id: 'th-sharps-flats',
          title: 'Sharps and flats',
          level: 1,
          minutes: 6,
          summary: 'The names of the black keys.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Two names for one key',
              text: [
                'One key up (to the right) is sharp, written ♯. One key down (to the left) is flat, written ♭.',
                'So the black key between C and D is both C♯ and D♭ — one key, two names. The next one is D♯, also called E♭.',
              ],
              diagram: {
                from: 'C4',
                to: 'E4',
                keys: [
                  { note: 'C#4', label: 'C♯' },
                  { note: 'D#4', label: 'D♯' },
                ],
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'F sharp',
              play: {
                prompt: 'Play F♯ — the black key just right of F.',
                target: { kind: 'note', note: 'F#4' },
                show: 'hint',
                hints: ['Find any F first', 'Then the black key just to its right'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'B flat',
              play: {
                prompt: 'Play any B♭ — the black key just left of B.',
                target: { kind: 'pitch', pitch: 'Bb' },
                show: 'hint',
                hints: ['Find any B first', 'Then the black key just to its left'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Another name',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Another name for D♯?',
                  options: ['E♭', 'D♭', 'E'],
                  answer: 0,
                  explain: 'D♯ is one key above D — the same black key as E♭, one below E.',
                },
              },
            },
            {
              id: 'q2',
              kind: 'quiz',
              title: 'No black key between',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Which pair has no black key between?',
                  options: ['E and F', 'C and D', 'F and G'],
                  answer: 0,
                  explain: 'E–F and B–C are the two pairs with no black key between them.',
                },
              },
            },
          ],
          recap: [
            {
              id: 'e-flat',
              kind: 'play',
              play: { prompt: 'Play any E♭ (E flat).', target: { kind: 'pitch', pitch: 'Eb' }, show: 'none' },
            },
            {
              id: 'g-flat-name',
              kind: 'quiz',
              quiz: {
                question: 'Another name for G♭?',
                options: ['F♯', 'G♯', 'F'],
                answer: 0,
                explain: 'G♭ is the black key just below G, which is also just above F: F♯.',
              },
            },
          ],
        },
        {
          id: 'th-half-whole',
          title: 'Half steps and whole steps',
          level: 1,
          minutes: 5,
          summary: 'The two smallest distances on the keyboard.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Half and whole',
              text: [
                'A half step goes to the very next key, black or white, with nothing in between. A whole step is two half steps: skip exactly one key.',
                'The numbers count half steps up from C: C♯ is 1, D is 2 — a whole step. E–F and B–C have no black key between them, so they are only a half step apart.',
              ],
              diagram: {
                from: 'C4',
                to: 'F4',
                keys: [
                  { note: 'C4', label: 'C' },
                  { note: 'C#4', label: '1' },
                  { note: 'D4', label: '2' },
                ],
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Half step from C',
              play: {
                prompt: 'From middle C, play one half step up — the very next key.',
                target: { kind: 'interval', from: 'C4', semitones: 1 },
                show: 'hint',
                hints: ['The very next key to the right', 'The black key just right of middle C'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Half step from E',
              play: {
                prompt: 'Find the E just above middle C, then play a half step up from it.',
                target: { kind: 'interval', from: 'E4', semitones: 1 },
                show: 'hint',
                hints: ['The very next key to the right', 'There is no black key after E — the next key is F'],
              },
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'Whole step from D',
              play: {
                prompt: 'Find the D just above middle C, then play a whole step up.',
                target: { kind: 'interval', from: 'D4', semitones: 2 },
                show: 'hint',
                hints: ['Skip exactly one key', 'Skip the black key and land on E'],
              },
            },
            {
              id: 'p4',
              kind: 'play',
              title: 'Half step from B',
              play: {
                prompt: 'Find the B just below middle C, then play a half step up.',
                target: { kind: 'interval', from: 'B3', semitones: 1 },
                show: 'hint',
                hints: ['The very next key to the right', 'There is no black key between B and C'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'B to C',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'B up to C is a…',
                  options: ['half step', 'whole step'],
                  answer: 0,
                  explain: "There's no black key between B and C, so C is the very next key: a half step.",
                },
              },
            },
          ],
          recap: [
            {
              id: 'c-to-d',
              kind: 'quiz',
              quiz: {
                question: 'C to D is a…',
                options: ['whole step', 'half step'],
                answer: 0,
                explain: 'C♯ sits between them, so C to D is two half steps: a whole step.',
              },
            },
            {
              id: 'whole-from-a',
              kind: 'play',
              play: {
                prompt: 'Find the A just below middle C, then play a whole step up.',
                target: { kind: 'interval', from: 'A3', semitones: 2 },
                show: 'none',
              },
            },
          ],
        },
      ],
    },

    // ─── Unit 2 (L1) ─────────────────────────────────────────────────────────
    {
      id: 'th-scales-chords',
      title: 'Scales and chords',
      summary: 'The major scale, major and minor chords, and the chords that belong to C major.',
      check: {
        intro: 'Know your scales and chords already? Show us and skip ahead.',
        items: [
          {
            id: 'scale-half-steps',
            kind: 'quiz',
            quiz: {
              question: 'Where are the half steps in a major scale?',
              options: ['between notes 3–4 and 7–8', 'between notes 1–2 and 5–6', 'there are none'],
              answer: 0,
              explain: 'Whole, whole, half, whole, whole, whole, half: the half steps come after the 3rd and 7th notes.',
            },
          },
          { id: 'c-minor', kind: 'play', play: { prompt: 'Play a C minor chord.', target: { kind: 'chord', chord: 'Cm' }, show: 'none' } },
          { id: 'a-minor', kind: 'play', play: { prompt: 'Play an A minor chord.', target: { kind: 'chord', chord: 'Am' }, show: 'none' } },
          {
            id: 'major-chords-of-c',
            kind: 'quiz',
            quiz: {
              question: 'The major chords of C major are…',
              options: ['C F G', 'Dm Em Am', 'C Dm G'],
              answer: 0,
              explain: 'C, F and G are major; Dm, Em and Am are minor.',
            },
          },
        ],
      },
      lessons: [
        {
          id: 'th-major-scale',
          title: 'The major scale',
          level: 1,
          minutes: 6,
          summary: 'Whole, whole, half, whole, whole, whole, half.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'A pattern of steps',
              text: [
                'A major scale is eight notes from one letter up to the same letter, using a fixed pattern of steps: whole, whole, half, whole, whole, whole, half.',
                'From C, that pattern lands on white keys only: C D E F G A B C. The two half steps are E–F and B–C, where no black key sits in between.',
              ],
              diagram: {
                from: 'C4',
                to: 'C5',
                keys: [{ note: 'C4', label: '1' }, { note: 'D4', label: '2' }, { note: 'E4', label: '3' }, { note: 'F4', label: '4' }, { note: 'G4', label: '5' }, { note: 'A4', label: '6' }, { note: 'B4', label: '7' }, { note: 'C5', label: '8' }],
                steps: true,
              },
              sound: { kind: 'notes', notes: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'] },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'C major scale',
              play: {
                prompt: 'Play the C major scale, going up: C D E F G A B C.',
                target: {
                  kind: 'sequence',
                  items: [
                    { note: 'C4' }, { note: 'D4' }, { note: 'E4' }, { note: 'F4' },
                    { note: 'G4' }, { note: 'A4' }, { note: 'B4' }, { note: 'C5' },
                  ],
                },
                show: 'hint',
                hints: ['Tuck your thumb under after E — or use one finger', 'All white keys'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'The half steps',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Where are the half steps in a major scale?',
                  options: ['between notes 3–4 and 7–8', 'between notes 1–2 and 5–6', 'there are none'],
                  answer: 0,
                  explain: 'Whole, whole, half, whole, whole, whole, half: the half steps come after the 3rd and 7th notes.',
                },
              },
            },
          ],
          recap: [
            {
              id: 'half-steps',
              kind: 'quiz',
              quiz: {
                question: 'Where are the half steps in a major scale?',
                options: ['between notes 3–4 and 7–8', 'between notes 1–2 and 5–6', 'there are none'],
                answer: 0,
                explain: 'Whole, whole, half, whole, whole, whole, half: the half steps come after the 3rd and 7th notes.',
              },
            },
            {
              id: 'c-scale',
              kind: 'play',
              play: {
                prompt: 'Play the C major scale, going up from C.',
                target: {
                  kind: 'sequence',
                  items: [
                    { note: 'C4' }, { note: 'D4' }, { note: 'E4' }, { note: 'F4' },
                    { note: 'G4' }, { note: 'A4' }, { note: 'B4' }, { note: 'C5' },
                  ],
                },
                show: 'none',
              },
            },
          ],
        },
        {
          id: 'th-major-minor',
          title: 'Major and minor chords',
          level: 1,
          minutes: 7,
          summary: 'Bright or dark: only the middle note moves.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Bright and dark',
              text: [
                'A major chord is a root, then 4 half steps up, then 3 more: C E G. It sounds bright.',
                'A minor chord swaps them: 3 half steps, then 4: C E♭ G. It sounds darker. Only the middle note moves — down one key.',
              ],
              sound: { kind: 'chords', chords: ['C', 'Cm'] },
              chords: ['C', 'Cm', 'Am', 'Dm'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'C minor',
              play: {
                prompt: 'Play a C minor chord: C, E♭ and G.',
                target: { kind: 'chord', chord: 'Cm' },
                show: 'hint',
                hints: ['Start from a C chord', 'Move the middle note down one key, to the black key'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'A minor',
              play: {
                prompt: 'Play an A minor chord: A, C and E.',
                target: { kind: 'chord', chord: 'Am' },
                show: 'hint',
                hints: ['3 half steps up from A is C', 'Then 4 more is E'],
              },
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'D minor',
              play: {
                prompt: 'Play a D minor chord: D, F and A.',
                target: { kind: 'chord', chord: 'Dm' },
                show: 'hint',
                hints: ['3 half steps up from D is F', 'Then 4 more is A'],
              },
            },
            {
              id: 'd1',
              kind: 'quiz',
              title: 'Major or minor?',
              quiz: { type: 'drill', gen: { gen: 'major-minor' }, count: 6, pass: 5 },
            },
          ],
          recap: [
            { id: 'major-minor', kind: 'drill', gen: { gen: 'major-minor' } },
            { id: 'e-minor', kind: 'play', play: { prompt: 'Play an E minor chord.', target: { kind: 'chord', chord: 'Em' }, show: 'none' } },
          ],
        },
        {
          id: 'th-chords-of-key',
          title: 'The chords of C major',
          level: 1,
          minutes: 8,
          summary: 'One chord on every note of the scale.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'A chord on every note',
              text: [
                'Build a skip-one chord on each note of the C major scale, white keys only: C, Dm, Em, F, G, Am and B°.',
                "That's three major chords (C, F, G), three minor ones (Dm, Em, Am) and one odd one, B diminished, that songs rarely use.",
              ],
              sound: { kind: 'chords', chords: ['C', 'Dm', 'Em', 'F', 'G', 'Am'] },
              chords: ['C', 'Dm', 'Em', 'F', 'G', 'Am'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Climb the chords',
              play: {
                prompt: 'Climb up the white keys, one chord on each: C, Dm, Em, F, G, Am.',
                target: {
                  kind: 'sequence',
                  items: [{ chord: 'C' }, { chord: 'Dm' }, { chord: 'Em' }, { chord: 'F' }, { chord: 'G' }, { chord: 'Am' }],
                },
                show: 'hint',
                hints: ['Keep the skip-one shape and move it up one white key each time', 'C E G, D F A, E G B, F A C, G B D, A C E'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Which are major?',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'The major chords of C major are…',
                  options: ['C F G', 'Dm Em Am', 'C Dm G'],
                  answer: 0,
                  explain: 'C, F and G are major; Dm, Em and Am are minor.',
                },
              },
            },
          ],
          recap: [
            {
              id: 'major-chords',
              kind: 'quiz',
              quiz: {
                question: 'The major chords of C major are…',
                options: ['C F G', 'Dm Em Am', 'C Dm G'],
                answer: 0,
                explain: 'C, F and G are major; Dm, Em and Am are minor.',
              },
            },
            { id: 'e-minor', kind: 'play', play: { prompt: 'Play an E minor chord.', target: { kind: 'chord', chord: 'Em' }, show: 'none' } },
          ],
        },
      ],
    },

    // ─── Unit 3 (L2) ─────────────────────────────────────────────────────────
    {
      id: 'th-keys',
      title: 'Keys and numbers',
      summary: 'Scales in G and F, intervals, chord numbers, relative minors and inversions.',
      check: {
        intro: 'Comfortable with keys, intervals and chord numbers? Show us and skip ahead.',
        items: [
          {
            id: 'g-black-key',
            kind: 'quiz',
            quiz: {
              question: 'Which black key does G major use?',
              options: ['F♯', 'B♭', 'C♯'],
              answer: 0,
              explain: 'Whole, whole, half, whole, whole, whole, half from G needs F♯ for the 7th note.',
            },
          },
          {
            id: 'fifth-from-f',
            kind: 'play',
            play: {
              prompt: 'Play a 5th up from the F above middle C.',
              target: { kind: 'interval', from: 'F4', semitones: 7 },
              show: 'none',
            },
          },
          {
            id: 'four-in-g',
            kind: 'quiz',
            quiz: {
              question: 'In G, IV is…',
              options: ['C', 'D', 'Am'],
              answer: 0,
              explain: 'Count up G major: G A B C — the 4th note is C.',
            },
          },
          {
            id: 'relative-c',
            kind: 'quiz',
            quiz: {
              question: 'The relative minor of C is…',
              options: ['Am', 'Cm', 'Em'],
              answer: 0,
              explain: 'The 6th note of C major is A, so A minor.',
            },
          },
          {
            id: 'c-first-inv',
            kind: 'play',
            play: {
              prompt: 'Play C major in first inversion — E at the bottom.',
              target: { kind: 'chord', chord: 'C', inversion: 1 },
              show: 'none',
            },
          },
        ],
      },
      lessons: [
        {
          id: 'th-g-f-major',
          title: 'G major and F major',
          level: 2,
          minutes: 7,
          summary: 'The same scale pattern from G and from F.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'One black key each',
              text: [
                'The major scale pattern — whole, whole, half, whole, whole, whole, half — works from any note. From G it needs one black key, F♯: G A B C D E F♯ G.',
                "From F it needs B♭: F G A B♭ C D E F. That one black key is what makes 'the key of G' or 'the key of F'. The picture shows G major.",
              ],
              diagram: {
                from: 'G4',
                to: 'G5',
                keys: [{ note: 'G4', label: '1' }, { note: 'A4', label: '2' }, { note: 'B4', label: '3' }, { note: 'C5', label: '4' }, { note: 'D5', label: '5' }, { note: 'E5', label: '6' }, { note: 'F#5', label: '7' }, { note: 'G5', label: '8' }],
                steps: true,
              },
              sound: {
                kind: 'sequence',
                parts: [
                  { kind: 'notes', notes: ['G3', 'A3', 'B3', 'C4', 'D4', 'E4', 'F#4', 'G4'] },
                  { kind: 'notes', notes: ['F4', 'G4', 'A4', 'Bb4', 'C5', 'D5', 'E5', 'F5'] },
                ],
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'G major scale',
              play: {
                prompt: 'Play the G major scale, going up: G A B C D E F♯ G.',
                target: {
                  kind: 'sequence',
                  items: [
                    { note: 'G3' }, { note: 'A3' }, { note: 'B3' }, { note: 'C4' },
                    { note: 'D4' }, { note: 'E4' }, { note: 'F#4' }, { note: 'G4' },
                  ],
                },
                show: 'hint',
                hints: ['Start on the G below middle C', 'Every key is white except F♯'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'F major scale',
              play: {
                prompt: 'Play the F major scale, going up: F G A B♭ C D E F.',
                target: {
                  kind: 'sequence',
                  items: [
                    { note: 'F4' }, { note: 'G4' }, { note: 'A4' }, { note: 'Bb4' },
                    { note: 'C5' }, { note: 'D5' }, { note: 'E5' }, { note: 'F5' },
                  ],
                },
                show: 'hint',
                hints: ['Start on the F above middle C', 'Every key is white except B♭'],
                range: ['C4', 'C6'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: "G major's black key",
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Which black key does G major use?',
                  options: ['F♯', 'B♭', 'C♯'],
                  answer: 0,
                  explain: 'Whole, whole, half, whole, whole, whole, half from G needs F♯ for the 7th note.',
                },
              },
            },
            {
              id: 'q2',
              kind: 'quiz',
              title: "F major's black key",
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Which black key does F major use?',
                  options: ['B♭', 'F♯', 'E♭'],
                  answer: 0,
                  explain: 'From F, the 4th note must be a half step above A, and that is B♭.',
                },
              },
            },
          ],
          recap: [
            {
              id: 'g-black-key',
              kind: 'quiz',
              quiz: {
                question: 'Which black key does G major use?',
                options: ['F♯', 'B♭', 'C♯'],
                answer: 0,
                explain: 'Whole, whole, half, whole, whole, whole, half from G needs F♯ for the 7th note.',
              },
            },
            {
              id: 'f-black-key',
              kind: 'quiz',
              quiz: {
                question: 'Which black key does F major use?',
                options: ['B♭', 'F♯', 'E♭'],
                answer: 0,
                explain: 'From F, the 4th note must be a half step above A, and that is B♭.',
              },
            },
          ],
        },
        {
          id: 'th-intervals',
          title: 'Intervals',
          level: 2,
          minutes: 8,
          summary: 'Name the distance between two notes by counting half steps.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Counting distances',
              text: [
                'An interval is the distance between two notes. Count it in half steps, black keys included.',
                '3 = minor 3rd, 4 = major 3rd, 5 = 4th, 7 = 5th, 12 = octave. C up to E is a major 3rd; C up to G is a 5th. The numbers in the picture count half steps up from C.',
              ],
              diagram: {
                from: 'C4',
                to: 'C5',
                keys: [
                  { note: 'C4', label: 'C' },
                  { note: 'D#4', label: '3' },
                  { note: 'E4', label: '4' },
                  { note: 'F4', label: '5' },
                  { note: 'G4', label: '7' },
                  { note: 'C5', label: '12' },
                ],
              },
              sound: {
                kind: 'sequence',
                parts: [
                  { kind: 'notes', notes: ['C4', 'E4'] },
                  { kind: 'notes', notes: ['C4', 'G4'] },
                ],
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'A major 3rd',
              play: {
                prompt: 'Play a major 3rd up from middle C.',
                target: { kind: 'interval', from: 'C4', semitones: 4 },
                show: 'hint',
                hints: ['Count 4 half steps, black keys too', 'It lands on E'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'A 5th',
              play: {
                prompt: 'Play a 5th up from middle C.',
                target: { kind: 'interval', from: 'C4', semitones: 7 },
                show: 'hint',
                hints: ['Count 7 half steps, black keys too', 'It lands on G'],
              },
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'A major 3rd from D',
              play: {
                prompt: 'Play a major 3rd up from the D just above middle C.',
                target: { kind: 'interval', from: 'D4', semitones: 4 },
                show: 'hint',
                hints: ['Count 4 half steps from D, black keys too', 'It lands on a black key: F♯'],
              },
            },
            {
              id: 'd1',
              kind: 'quiz',
              title: 'Name the interval',
              quiz: { type: 'drill', gen: { gen: 'interval', semitones: [3, 4, 7, 12] }, count: 4, pass: 3 },
            },
          ],
          recap: [
            { id: 'name-interval', kind: 'drill', gen: { gen: 'interval', semitones: [4, 7, 12] } },
            {
              id: 'fifth-from-a',
              kind: 'play',
              play: {
                prompt: 'Play a 5th up from the A just below middle C.',
                target: { kind: 'interval', from: 'A3', semitones: 7 },
                show: 'none',
              },
            },
          ],
        },
        {
          id: 'th-roman',
          title: 'Chord numbers',
          level: 2,
          minutes: 8,
          summary: 'Roman numerals let one loop work in any key.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Numbers instead of letters',
              text: [
                'Number the notes of a scale 1 to 7 and write each chord with a Roman numeral: I ii iii IV V vi. Capitals are major, small letters are minor.',
                'Then a loop works in any key. I–V–vi–IV is C G Am F in C, and G D Em C in G.',
                'New chords for G: D is D F♯ A, and Em is E G B.',
              ],
              chords: ['G', 'D', 'Em', 'C'],
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'IV in G',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'In G, IV is…',
                  options: ['C', 'D', 'Am'],
                  answer: 0,
                  explain: 'Count up G major: G A B C — the 4th note is C.',
                },
              },
            },
            {
              id: 'q2',
              kind: 'quiz',
              title: 'V in F',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'In F, V is…',
                  options: ['C', 'B♭', 'G'],
                  answer: 0,
                  explain: 'Count up F major: F G A B♭ C — the 5th note is C.',
                },
              },
            },
            {
              id: 'q3',
              kind: 'quiz',
              title: 'vi in C',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'In C, vi is…',
                  options: ['Am', 'A', 'F'],
                  answer: 0,
                  explain: 'The 6th note of C major is A, and a small vi means minor: Am.',
                },
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'The loop in G',
              play: {
                prompt: 'Play I–V–vi–IV in G: G, D, Em, C.',
                target: { kind: 'sequence', items: [{ chord: 'G' }, { chord: 'D' }, { chord: 'Em' }, { chord: 'C' }] },
                show: 'hint',
                hints: ['D is D F♯ A', 'Em is E G B'],
              },
            },
          ],
          recap: [
            {
              id: 'six-in-c',
              kind: 'quiz',
              quiz: {
                question: 'In C, vi is…',
                options: ['Am', 'A', 'F'],
                answer: 0,
                explain: 'The 6th note of C major is A, and a small vi means minor: Am.',
              },
            },
            {
              id: 'five-in-g',
              kind: 'quiz',
              quiz: {
                question: 'In G, V is…',
                options: ['D', 'C', 'Em'],
                answer: 0,
                explain: 'Count up G major: G A B C D — the 5th note is D.',
              },
            },
          ],
        },
        {
          id: 'th-relative-minor',
          title: 'Relative minors',
          level: 2,
          minutes: 7,
          summary: 'Every major key has a minor twin with the same notes.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Same notes, different home',
              text: [
                'Every major key has a relative minor that uses exactly the same notes. It starts on the 6th note of the scale: C major ↔ A minor, G major ↔ E minor, F major ↔ D minor.',
              ],
              sound: { kind: 'chords', chords: ['C', 'Am'] },
              chords: ['C', 'Am'],
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Relative of G',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'What is the relative minor of G major?',
                  options: ['Em', 'Gm', 'Am'],
                  answer: 0,
                  explain: 'The 6th note of G major is E, so E minor.',
                },
              },
            },
            {
              id: 'q2',
              kind: 'quiz',
              title: 'Relative of F',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'What is the relative minor of F major?',
                  options: ['Dm', 'Fm', 'Am'],
                  answer: 0,
                  explain: 'The 6th note of F major is D, so D minor.',
                },
              },
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'Start on the minor',
              text: 'vi–IV–I–V starts on the relative minor: Am F C G. Both hands, at your own pace.',
              chart: { from: 'numerals', numerals: ['vi', 'IV', 'I', 'V'], key: 'C' },
              styleId: 'pulse',
              hands: 'both',
              goal: { accuracy: 0.8, mode: 'wait' },
            },
          ],
          recap: [
            {
              id: 'relative-c',
              kind: 'quiz',
              quiz: {
                question: 'The relative minor of C is…',
                options: ['Am', 'Cm', 'Em'],
                answer: 0,
                explain: 'The 6th note of C major is A, so A minor.',
              },
            },
            {
              id: 'relative-f',
              kind: 'quiz',
              quiz: {
                question: 'The relative minor of F is…',
                options: ['Dm', 'Fm', 'Am'],
                answer: 0,
                explain: 'The 6th note of F major is D, so D minor.',
              },
            },
          ],
        },
        {
          id: 'th-inversions',
          title: 'Inversions',
          level: 2,
          minutes: 8,
          summary: 'Reorder a chord so your hand moves less.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Same letters, new order',
              text: [
                'C is C E G. Move C to the top and you get E G C: the first inversion, written C/E. Move E up too and you get G C E: the second inversion, C/G.',
                'Same chord, same letters — but your hand moves less between chords.',
              ],
              diagram: {
                from: 'C4',
                to: 'C5',
                keys: [
                  { note: 'E4', label: 'E' },
                  { note: 'G4', label: 'G' },
                  { note: 'C5', label: 'C' },
                ],
              },
              chords: ['C', 'C/E', 'C/G'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'First inversion',
              play: {
                prompt: 'Play C major in first inversion: E at the bottom, then G and C.',
                target: { kind: 'chord', chord: 'C', inversion: 1 },
                show: 'hint',
                hints: ['E G C', 'Lowest note E'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Second inversion',
              play: {
                prompt: 'Play C major in second inversion: G at the bottom, then C and E.',
                target: { kind: 'chord', chord: 'C', inversion: 2 },
                show: 'hint',
                hints: ['G C E', 'Lowest note G'],
              },
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'F in second inversion',
              play: {
                prompt: 'Play F major in second inversion.',
                target: { kind: 'chord', chord: 'F', inversion: 2 },
                show: 'hint',
                hints: ['C at the bottom', 'C F A'],
              },
            },
          ],
          recap: [
            {
              id: 'g-first-inv',
              kind: 'play',
              play: {
                prompt: 'Play G major in first inversion.',
                target: { kind: 'chord', chord: 'G', inversion: 1 },
                show: 'none',
              },
            },
            {
              id: 'e-lowest',
              kind: 'quiz',
              quiz: {
                question: 'C with E lowest is…',
                options: ['first inversion', 'second inversion', 'root position'],
                answer: 0,
                explain: 'E G C, with the 3rd at the bottom, is the first inversion.',
              },
            },
          ],
        },
      ],
    },

    // ─── Unit 4 (L2–L3) ──────────────────────────────────────────────────────
    {
      id: 'th-further',
      title: 'Going further',
      summary: 'Seventh chords, the circle of fifths and cadences.',
      lessons: [
        {
          id: 'th-sevenths',
          title: 'Seventh chords',
          level: 2,
          minutes: 9,
          summary: 'Stack one more note and a chord gets a new colour.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'One more note on top',
              text: [
                'Stack one more skip-one note on top of a chord and you get a seventh chord.',
                'G7 = G B D F: it wants to go home to C. Cmaj7 = C E G B: soft and dreamy. Am7 = A C E G and Dm7 = D F A C: warm and mellow.',
              ],
              sound: {
                kind: 'sequence',
                parts: [
                  { kind: 'chords', chords: ['G7', 'C'] },
                  { kind: 'chords', chords: ['Cmaj7'] },
                ],
              },
              chords: ['G7', 'Cmaj7', 'Am7', 'Dm7'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'G7',
              play: {
                prompt: 'Play G7: G, B, D and F.',
                target: { kind: 'chord', chord: 'G7' },
                show: 'hint',
                hints: ['A G chord plus F', 'G B D F — any order works'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Cmaj7',
              play: {
                prompt: 'Play Cmaj7: C, E, G and B.',
                target: { kind: 'chord', chord: 'Cmaj7' },
                show: 'hint',
                hints: ['A C chord plus B', 'C E G B'],
              },
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'Dm7',
              play: {
                prompt: 'Play Dm7: D, F, A and C.',
                target: { kind: 'chord', chord: 'Dm7' },
                show: 'hint',
                hints: ['A D minor chord plus C', 'D F A C'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Settled or moving?',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Listen: does this chord sound settled, or does it want to move?',
                  options: ['Wants to move', 'Settled'],
                  answer: 0,
                  explain: 'It is G7: its F and B pull towards E and C.',
                  sound: { kind: 'chords', chords: ['G7'] },
                  shuffle: false,
                },
              },
            },
          ],
          recap: [
            { id: 'play-g7', kind: 'play', play: { prompt: 'Play a G7 chord.', target: { kind: 'chord', chord: 'G7' }, show: 'none' } },
            {
              id: 'g7-adds',
              kind: 'quiz',
              quiz: {
                question: 'G7 adds which note to G B D?',
                options: ['F', 'A', 'E'],
                answer: 0,
                explain: 'G7 is G B D plus F, the next skip-one note above D.',
              },
            },
          ],
        },
        {
          id: 'th-circle',
          title: 'The circle of fifths',
          level: 3,
          minutes: 9,
          summary: 'How keys are related, one sharp or flat at a time.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Up a 5th, one more sharp',
              text: [
                'Go up a 5th (7 half steps) from C and you reach G. Keep going: C G D A E B. Each new key has one more sharp: G has F♯, D adds C♯, A adds G♯, and so on.',
                'Go the other way, down a 5th each time: C F B♭ E♭ A♭. Each step adds a flat: F has B♭, B♭ adds E♭, E♭ adds A♭.',
              ],
              picture: 'circle-of-fifths',
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'A 5th up from G',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'What is a 5th up from G?',
                  options: ['D', 'A', 'C'],
                  answer: 0,
                  explain: 'Count five letters from G — G A B C D — or 7 half steps: D.',
                },
              },
            },
            {
              id: 'q2',
              kind: 'quiz',
              title: 'Sharps in D',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'How many sharps are in D major?',
                  options: ['2 (F♯, C♯)', '1', '3'],
                  answer: 0,
                  explain: 'C, G, D: two steps round the circle, so two sharps, F♯ and C♯.',
                },
              },
            },
            {
              id: 'q3',
              kind: 'quiz',
              title: 'One flat',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Which key has one flat?',
                  options: ['F', 'B♭', 'G'],
                  answer: 0,
                  explain: 'One step down from C is F, and F major has one flat: B♭.',
                },
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Round the circle',
              play: {
                prompt: 'Play C, G, D, A — each one a 5th up from the last. Any octave — go down when you run out of room.',
                target: { kind: 'sequence', items: [{ note: 'C4' }, { note: 'G4' }, { note: 'D4' }, { note: 'A4' }] },
                show: 'hint',
                hints: ['Count 7 half steps each time', 'C, G, D, A'],
              },
            },
          ],
          recap: [
            {
              id: 'sharps-in-d',
              kind: 'quiz',
              quiz: {
                question: 'How many sharps are in D major?',
                options: ['2 (F♯, C♯)', '1', '3'],
                answer: 0,
                explain: 'C, G, D: two steps round the circle, so two sharps, F♯ and C♯.',
              },
            },
            {
              id: 'one-flat',
              kind: 'quiz',
              quiz: {
                question: 'Which key has one flat?',
                options: ['F', 'B♭', 'G'],
                answer: 0,
                explain: 'One step down from C is F, and F major has one flat: B♭.',
              },
            },
          ],
        },
        {
          id: 'th-cadences',
          title: 'Cadences',
          level: 3,
          minutes: 8,
          summary: 'Full stops, commas and Amens: how phrases end.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Musical punctuation',
              text: [
                'A cadence is how a phrase ends — musical punctuation.',
                "V–I (G7 to C) is a full stop. IV–I (F to C) is a soft 'Amen'. Ending on V (C to G) is a comma: it leaves you waiting for more.",
              ],
              sound: {
                kind: 'sequence',
                parts: [
                  { kind: 'chords', chords: ['G7', 'C'] },
                  { kind: 'chords', chords: ['F', 'C'] },
                  { kind: 'chords', chords: ['C', 'G'] },
                ],
              },
              refs: [
                { label: 'Hear V–I', sound: { kind: 'chords', chords: ['G7', 'C'] } },
                { label: 'Hear IV–I', sound: { kind: 'chords', chords: ['F', 'C'] } },
                { label: 'Hear I–V', sound: { kind: 'chords', chords: ['C', 'G'] } },
              ],
            },
            {
              id: 'd1',
              kind: 'quiz',
              title: 'Name the ending',
              quiz: { type: 'drill', gen: { gen: 'cadence' }, count: 4, pass: 3 },
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'End with a full stop',
              text: 'I–IV–V7–I: C F G7 C, ending with a full stop. Both hands, with the band.',
              chart: { from: 'numerals', numerals: ['I', 'IV', 'V7', 'I'], key: 'C' },
              styleId: 'pulse',
              hands: 'both',
              goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.6 },
            },
          ],
          recap: [
            { id: 'cadence', kind: 'drill', gen: { gen: 'cadence' } },
            {
              id: 'sounds-finished',
              kind: 'quiz',
              quiz: {
                question: 'Which sounds finished?',
                options: ['G7 then C', 'C then G'],
                answer: 0,
                explain: 'V–I lands home on C; ending on G leaves you waiting.',
                refs: [
                  { label: 'Hear G7 then C', sound: { kind: 'chords', chords: ['G7', 'C'] } },
                  { label: 'Hear C then G', sound: { kind: 'chords', chords: ['C', 'G'] } },
                ],
              },
            },
          ],
        },
      ],
    },
  ],
};
