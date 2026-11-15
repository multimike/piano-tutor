/**
 * Play by Ear — listening games that grow into real skills. Ids are forever (see docs/COURSES.md).
 */
import type { Course, PlayStep, RefSound } from '../types';

/** "Find this note" step: any octave, higher/lower feedback, the note itself as "Hear it". */
function findNote(id: string, note: string, letter: string, white: boolean): PlayStep {
  return {
    id,
    kind: 'play',
    title: 'Find the note',
    play: {
      prompt: 'Find this note (any octave).',
      target: { kind: 'note', note },
      show: 'hint',
      hints: [white ? "It's a white key" : "It's a black key", `It's ${letter}`],
      feedback: 'higher-lower',
      sound: { kind: 'notes', notes: [note] },
      success: `Yes — that's ${letter}.`,
    },
  };
}

const bassRef = (note: string): RefSound[] => [{ label: 'Hear the bass', sound: { kind: 'notes', notes: [note] } }];

/** "Find the bass" step: a chord as "Hear it", plus its bass note on its own. */
function findBass(id: string, pitch: string, chord: string, letter: string): PlayStep {
  return {
    id,
    kind: 'play',
    title: 'Find the bass',
    play: {
      prompt: 'Find the bass note (any octave).',
      target: { kind: 'pitch', pitch },
      show: 'hint',
      hints: ['Press Hear the bass and listen to the low note', `It's ${letter}`],
      feedback: 'higher-lower',
      sound: { kind: 'chords', chords: [chord] },
      refs: bassRef(`${pitch}2`),
      success: `Yes — the bass is ${letter}.`,
    },
  };
}

/** "Play it back" step: a short tune, no lights, any octave. */
function echo(id: string, notes: string[], prompt: string): PlayStep {
  return {
    id,
    kind: 'play',
    title: 'Play it back',
    play: {
      prompt,
      target: { kind: 'sequence', items: notes.map((note) => ({ note })) },
      show: 'none',
      sound: { kind: 'notes', notes },
    },
  };
}

export const PLAY_BY_EAR: Course = {
  id: 'play-by-ear',
  title: 'Play by Ear',
  tagline: 'Train your ears: high and low, bright and dark, home and away.',
  description:
    'Listening games that grow into real skills: find a note you hear, pick out the bass, tell chord I from IV and V, ' +
    'and play back what you heard. Press Hear it as often as you like.',
  icon: 'ear',
  units: [
    // ─── Unit 1 (L1) ─────────────────────────────────────────────────────────
    {
      id: 'ear-listen',
      title: 'Listening basics',
      summary: 'High or low, up or down, bright or dark, same or different.',
      check: {
        intro: 'Good ears already? Answer a few listening questions and skip ahead.',
        items: [
          { id: 'high-low', kind: 'drill', gen: { gen: 'high-low' } },
          { id: 'major-minor', kind: 'drill', gen: { gen: 'major-minor' } },
          { id: 'same-different', kind: 'drill', gen: { gen: 'same-different' } },
        ],
      },
      lessons: [
        {
          id: 'ear-high-low',
          title: 'Higher or lower?',
          level: 1,
          minutes: 5,
          summary: 'Hear which note is higher, and which way a tune moves.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Your ears already know',
              text: [
                "Your ears already know high from low. Now you'll put it into words: is the second note higher or lower? Does a short tune go up or down?",
                "Listen as many times as you like — there's no rush.",
              ],
              sound: { kind: 'notes', notes: ['C4', 'G4'] },
            },
            { id: 'd1', kind: 'quiz', title: 'Higher or lower?', quiz: { type: 'drill', gen: { gen: 'high-low' }, count: 5, pass: 4 } },
            { id: 'd2', kind: 'quiz', title: 'Up or down?', quiz: { type: 'drill', gen: { gen: 'up-down' }, count: 4, pass: 3 } },
          ],
          recap: [
            { id: 'high-low', kind: 'drill', gen: { gen: 'high-low' } },
            { id: 'up-down', kind: 'drill', gen: { gen: 'up-down' } },
          ],
        },
        {
          id: 'ear-major-minor',
          title: 'Bright or dark?',
          level: 1,
          minutes: 6,
          summary: 'Tell a major chord from a minor one.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Major and minor',
              text: [
                'Major chords sound bright and happy. Minor chords sound darker, a little sad. Press Hear it: C major, then C minor.',
              ],
              sound: { kind: 'chords', chords: ['C', 'Cm'] },
              chords: ['C', 'Cm'],
            },
            { id: 'd1', kind: 'quiz', title: 'Major or minor?', quiz: { type: 'drill', gen: { gen: 'major-minor' }, count: 6, pass: 5 } },
            { id: 'd2', kind: 'quiz', title: 'Same or different?', quiz: { type: 'drill', gen: { gen: 'same-different' }, count: 4, pass: 3 } },
            {
              id: 'p1',
              kind: 'play',
              title: 'Play what you hear',
              play: {
                prompt: 'Listen, then play the chord you hear.',
                target: { kind: 'chord', chord: 'Am' },
                show: 'hint',
                hints: ['It starts on A', 'A minor: A C E'],
                sound: { kind: 'chords', chords: ['Am'] },
                success: "That's it — A minor.",
              },
            },
          ],
          recap: [
            { id: 'major-minor', kind: 'drill', gen: { gen: 'major-minor' } },
            { id: 'same-different', kind: 'drill', gen: { gen: 'same-different' } },
          ],
        },
      ],
    },

    // ─── Unit 2 (L2–L3) ──────────────────────────────────────────────────────
    {
      id: 'ear-find',
      title: 'Finding notes and chords',
      summary: 'Find a note you hear, pick out the bass, and name the chord changes.',
      lessons: [
        {
          id: 'ear-find-note',
          title: 'Find the note',
          level: 2,
          minutes: 7,
          summary: 'Hear a note, then hunt for it on the keys.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Hum it, then hunt',
              text: [
                "Hear a note, then hunt for it: hum it, play a key nearby, and go higher or lower until it matches. We'll tell you which way to go.",
                'Any octave counts — a C is a C, high or low.',
              ],
            },
            findNote('p1', 'C4', 'C', true),
            findNote('p2', 'G4', 'G', true),
            findNote('p3', 'E4', 'E', true),
            findNote('p4', 'A3', 'A', true),
          ],
          recap: [
            {
              id: 'find-f',
              kind: 'play',
              play: {
                prompt: 'Find this note (any octave).',
                target: { kind: 'note', note: 'F4' },
                show: 'none',
                feedback: 'higher-lower',
                sound: { kind: 'notes', notes: ['F4'] },
              },
            },
            {
              id: 'find-d',
              kind: 'play',
              play: {
                prompt: 'Find this note (any octave).',
                target: { kind: 'note', note: 'D4' },
                show: 'none',
                feedback: 'higher-lower',
                sound: { kind: 'notes', notes: ['D4'] },
              },
            },
          ],
        },
        {
          id: 'ear-root',
          title: 'Find the bass',
          level: 2,
          minutes: 7,
          summary: 'The lowest note of a chord usually names it.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Listen low',
              text: [
                "The lowest note of a chord usually gives the chord its name — it's called the root. Listen for the deepest sound and match it.",
                'Stuck? Hear the bass plays that low note on its own.',
              ],
            },
            findBass('p1', 'F', 'F', 'F'),
            findBass('p2', 'G', 'G', 'G'),
            findBass('p3', 'A', 'Am', 'A'),
            findBass('p4', 'C', 'C', 'C'),
          ],
          recap: [
            {
              id: 'bass-g',
              kind: 'play',
              play: {
                prompt: 'Find the bass note of this chord (any octave).',
                target: { kind: 'pitch', pitch: 'G' },
                show: 'none',
                feedback: 'higher-lower',
                sound: { kind: 'chords', chords: ['G'] },
                refs: bassRef('G2'),
              },
            },
            {
              id: 'bass-f',
              kind: 'quiz',
              quiz: {
                question: 'Listen: the bass note of this chord is…',
                options: ['F', 'C', 'A'],
                answer: 0,
                explain: 'The chord is F major, and its lowest note is F.',
                sound: { kind: 'chords', chords: ['F'] },
              },
            },
          ],
        },
        {
          id: 'ear-changes',
          title: 'Home, away and back',
          level: 2,
          minutes: 8,
          summary: 'Hear the difference between chords I, IV and V.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Home, floating, leaning',
              text: [
                'In any key, chord I feels like home. IV floats away, and V leans back towards home, wanting to resolve.',
                'In C: C is I, F is IV and G is V. Press Hear it for C, F, G, then home to C.',
              ],
              sound: { kind: 'chords', chords: ['C', 'F', 'G', 'C'] },
            },
            {
              id: 'd1',
              kind: 'quiz',
              title: 'I, IV or V in C',
              quiz: { type: 'drill', gen: { gen: 'chord-function', key: 'C', numerals: ['I', 'IV', 'V'] }, count: 6, pass: 4 },
            },
            {
              id: 'd2',
              kind: 'quiz',
              title: 'I, IV or V in G',
              quiz: { type: 'drill', gen: { gen: 'chord-function', key: 'G', numerals: ['I', 'IV', 'V'] }, count: 4, pass: 3 },
            },
          ],
          recap: [{ id: 'function-c', kind: 'drill', gen: { gen: 'chord-function', key: 'C', numerals: ['I', 'IV', 'V'] } }],
        },
        {
          id: 'ear-changes-vi',
          title: 'Add the sad chord',
          level: 3,
          minutes: 8,
          summary: 'Hear vi, the minor cousin of home.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: "Home's sad cousin",
              text: [
                "Now add vi — the minor chord on the 6th note of the scale. In C it's Am. It shares two notes with C (C and E), so it sounds like home's sad cousin.",
              ],
              sound: { kind: 'chords', chords: ['C', 'Am'] },
            },
            {
              id: 'd1',
              kind: 'quiz',
              title: 'I, IV, V or vi',
              quiz: { type: 'drill', gen: { gen: 'chord-function', key: 'C', numerals: ['I', 'IV', 'V', 'vi'] }, count: 6, pass: 4 },
            },
          ],
          recap: [
            { id: 'function-c-vi', kind: 'drill', gen: { gen: 'chord-function', key: 'C', numerals: ['I', 'IV', 'V', 'vi'] } },
            { id: 'function-g-vi', kind: 'drill', gen: { gen: 'chord-function', key: 'G', numerals: ['I', 'V', 'vi'] } },
          ],
        },
      ],
    },

    // ─── Unit 3 (L2–L3) ──────────────────────────────────────────────────────
    {
      id: 'ear-memory',
      title: 'Remember and play back',
      summary: 'Hear a short tune or a few chords, then play them back.',
      lessons: [
        {
          id: 'ear-echo',
          title: 'Echo',
          level: 2,
          minutes: 7,
          summary: 'Hear three notes, then play them back.',
          steps: [
            echo('p1', ['C4', 'D4', 'E4'], 'Play it back — it starts on middle C. Hear it again as often as you like.'),
            echo('p2', ['E4', 'D4', 'C4'], 'Play it back — it starts on the E just above middle C. Hear it again as often as you like.'),
            echo('p3', ['C4', 'E4', 'G4'], 'Play it back — it starts on middle C. Hear it again as often as you like.'),
            echo('p4', ['G4', 'E4', 'C4'], 'Play it back — it starts on the G above middle C. Hear it again as often as you like.'),
          ],
          recap: [
            {
              id: 'echo-c-e-d',
              kind: 'play',
              play: {
                prompt: 'Play it back — it starts on middle C.',
                target: { kind: 'sequence', items: [{ note: 'C4' }, { note: 'E4' }, { note: 'D4' }] },
                show: 'none',
                sound: { kind: 'notes', notes: ['C4', 'E4', 'D4'] },
              },
            },
          ],
        },
        {
          id: 'ear-memory-chords',
          title: 'Chord memory',
          level: 2,
          minutes: 8,
          summary: 'The memory game, played with your ears only.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Listen, then play back',
              text: [
                'In the memory game the app plays a short run of chords from a song, and you play it back. There are no lights while you listen — use your ears.',
                'It starts easy: you hear just the root note of each chord (the note the chord is named after), so you play back single notes. Win two rounds in a row and you move up a level to fuller shapes. The runs get trickier, not longer.',
              ],
            },
            {
              id: 'm1',
              kind: 'memory',
              title: 'Pop Axis memory',
              text: 'Three root notes from the Pop Axis loop (C, G, A minor, F). Listen, then play them back, one key at a time.',
              chart: { from: 'song', songId: 'prog-pop-axis' },
              startLevel: 1,
              byEar: true,
              goal: { roundsWon: 2 },
            },
          ],
          recap: [
            { id: 'function-c', kind: 'drill', gen: { gen: 'chord-function', key: 'C', numerals: ['I', 'IV', 'V'] } },
            {
              id: 'pop-axis-roots',
              kind: 'play',
              play: {
                prompt: 'Listen to four root notes from the Pop Axis loop, then play them back in order.',
                target: { kind: 'sequence', items: [{ note: 'C4' }, { note: 'G4' }, { note: 'A4' }, { note: 'F4' }] },
                show: 'none',
                sound: { kind: 'notes', notes: ['C4', 'G4', 'A4', 'F4'] },
              },
            },
          ],
        },
        {
          id: 'ear-memory-songs',
          title: 'Remember a real loop',
          level: 3,
          minutes: 10,
          summary: 'Longer chord loops, by ear.',
          steps: [
            {
              id: 'm1',
              kind: 'memory',
              title: 'The Canon',
              text: 'The Canon: an eight-chord loop that walks gently downwards. You hear a few of its chords at a time — listen, then play them back.',
              chart: { from: 'song', songId: 'prog-canon' },
              startLevel: 3,
              byEar: true,
              goal: { roundsWon: 3 },
            },
            {
              id: 'm2',
              kind: 'memory',
              title: 'Silent Night',
              text: 'The chords of Silent Night, counted in 3. You hear two notes of each chord, a few chords at a time — listen, then play them back.',
              chart: { from: 'song', songId: 'carol-silent-night' },
              startLevel: 2,
              byEar: true,
              goal: { roundsWon: 2 },
            },
          ],
          recap: [
            { id: 'function-g', kind: 'drill', gen: { gen: 'chord-function', key: 'G', numerals: ['I', 'IV', 'V', 'vi'] } },
            {
              id: 'canon-start',
              kind: 'play',
              play: {
                prompt: 'Listen to the first four chords of the Canon, then play them back in order.',
                target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'G' }, { chord: 'Am' }, { chord: 'Em' }] },
                show: 'none',
                sound: { kind: 'chords', chords: ['C', 'G', 'Am', 'Em'] },
              },
            },
          ],
        },
      ],
    },
  ],
};
