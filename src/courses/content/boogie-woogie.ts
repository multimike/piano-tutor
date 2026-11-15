/**
 * Course: Boogie-Woogie (`boogie-woogie`, prefix `bw-`).
 * The 12-bar blues, the shuffle feel, the left-hand engine (shuffle and walking bass), right-hand
 * stabs, the blues scale and a riff, then turnarounds, intros, endings and new keys.
 *
 * Facts used (checked):
 * - 12-bar blues: I I I I | IV IV I I | V IV I V; in C: C F G (C7 F7 G7 with sevenths).
 * - boogie-shuffle LH (core/patterns): root + 5th, root + 5th, root + 6th, root + 6th per half bar:
 *   in C, C+G C+G C+A C+A. In F: F+C F+C F+D F+D.
 * - boogie-walk LH: degrees 1 3 5 6 ♭7 6 5 3 — in C: C E G A B♭ A G E; in F: F A C D E♭ D C A.
 * - boogie-riff RH over C7: E♭ E G | C B♭ G (♭3 3 5 | 8 ♭7 5 from the chord's root); over F7 it starts
 *   on A♭.
 * - C blues scale: C E♭ F G♭ G B♭ (minor pentatonic C E♭ F G B♭ plus G♭, the ♭5).
 * - C7 C E G B♭ · F7 F A C E♭ · G7 G B D F · A7 A C♯ E G · Dm7 D F A C · C9 C E G B♭ D ·
 *   B♭7 B♭ D F A♭ · D7 D F♯ A C. F blues: F7 B♭7 C7. G blues: G7 C7 D7.
 *
 * L1 lessons (Unit 1) use triads only and no octave note names. Ids are forever (docs/COURSES.md).
 * Content files import only ../types, type-only.
 */
import type { ChartSpec, Course, Lesson, QuizSpec } from '../types';

const BLUES_NUMERALS = ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'];
const BLUES_C: ChartSpec = { from: 'numerals', numerals: BLUES_NUMERALS, key: 'C' };
const BLUES_F: ChartSpec = { from: 'numerals', numerals: BLUES_NUMERALS, key: 'F' };
const BLUES_G: ChartSpec = { from: 'numerals', numerals: BLUES_NUMERALS, key: 'G' };
const BLUES_TRI: ChartSpec = { from: 'bars', bars: 'C|C|C|C|F|F|C|C|G|F|C|G', key: 'C', beatsPerBar: 4 };
const C7_X4: ChartSpec = { from: 'bars', bars: 'C7|C7|C7|C7', key: 'C', beatsPerBar: 4 };

// ─── Unit 1: The 12-bar blues ───────────────────────────────────────────────

const BAR9_QUIZ: QuizSpec = {
  question: 'In a 12-bar blues, bar 9 is usually…',
  options: ['V (G in C)', 'IV (F in C)', 'I (C in C)'],
  answer: 0,
  explain: 'The third line starts on V: G, F, C, G in the key of C.',
};

const BW_TWELVE_BAR: Lesson = {
  id: 'bw-twelve-bar',
  title: 'The 12-bar blues',
  level: 1,
  minutes: 8,
  summary: 'Three lines of four bars, three chords: C, F and G.',
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Three lines, three chords',
      text: [
        'The blues has three lines of four bars — 12 bars in all — using three chords. In C those are C, F and G.',
        'Line 1: C, C, C, C. Line 2: F, F, C, C. Line 3: G, F, C, G. In numbers: I I I I / IV IV I I / V IV I V. Then it starts again from the top.',
        'Boogie-woogie is fast, happy piano blues. It all sits on this 12-bar plan.',
      ],
      chords: ['C', 'F', 'G'],
      sound: { kind: 'groove', chart: BLUES_TRI, styleId: 'pulse', bars: 12 },
    },
    {
      id: 'q1',
      kind: 'quiz',
      title: 'How long is it?',
      quiz: {
        type: 'fixed',
        spec: {
          question: 'How many bars are in a 12-bar blues?',
          options: ['12', '8', '16'],
          answer: 0,
          explain: 'Three lines of four bars: 12 bars, then it repeats.',
        },
      },
    },
    { id: 'q2', kind: 'quiz', title: 'The third line', quiz: { type: 'fixed', spec: BAR9_QUIZ } },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Play the 12 bars',
      text: 'Right hand only: one chord per bar, held. Follow the chord strip through all three lines.',
      chart: BLUES_TRI,
      styleId: 'whole',
      hands: 'right',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
  ],
  recap: [
    {
      id: 'bars',
      kind: 'quiz',
      quiz: {
        question: 'A 12-bar blues has how many bars?',
        options: ['12', '8', '16'],
        answer: 0,
        explain: 'Three lines of four bars make 12.',
      },
    },
    {
      id: 'bar-five',
      kind: 'quiz',
      quiz: {
        question: 'In a 12-bar blues, bar 5 is…',
        options: ['IV (F in C)', 'V (G in C)', 'I (C in C)'],
        answer: 0,
        explain: 'The second line starts on IV: F, F, C, C in the key of C.',
      },
    },
  ],
};

const BW_SHUFFLE_FEEL: Lesson = {
  id: 'bw-shuffle-feel',
  title: 'The shuffle feel',
  level: 1,
  minutes: 7,
  summary: 'Split each count long-short: hump-ty dump-ty.',
  helpfulFirst: ['bw-twelve-bar'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Hump-ty dump-ty',
      text: [
        'Boogie never plays even 8ths. Split each count long-short: "hump-ty dump-ty, hump-ty dump-ty". That bouncy feel is the shuffle.',
        'The count itself stays steady — only the pairs inside each count are uneven.',
      ],
      chords: ['C', 'F', 'G'],
      sound: { kind: 'groove', chart: BLUES_TRI, styleId: 'shuffle', bars: 2 },
    },
    {
      id: 'd1',
      kind: 'quiz',
      title: 'Swung or straight?',
      quiz: { type: 'drill', gen: { gen: 'swing-or-straight' }, count: 4, pass: 3 },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Get the notes first',
      text: 'Right hand only, two chords per count. "Wait for me" waits for you, so get the changes first.',
      chart: BLUES_TRI,
      styleId: 'shuffle',
      hands: 'right',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
    {
      id: 'pr2',
      kind: 'practice',
      title: 'Shuffle with the band',
      text: 'Now with the band, in Play along. Say "hump-ty dump-ty" and let the drums swing you.',
      chart: BLUES_TRI,
      styleId: 'shuffle',
      hands: 'right',
      goal: { accuracy: 0.75, mode: 'playalong', minTempo: 0.6 },
    },
  ],
  recap: [{ id: 'swing', kind: 'drill', gen: { gen: 'swing-or-straight' } }],
};

// ─── Unit 2: The left-hand engine ───────────────────────────────────────────

const ROCK_QUIZ: QuizSpec = {
  question: 'The boogie shuffle rocks between the 5th and the…',
  options: ['6th', '7th', '3rd'],
  answer: 0,
  explain: 'In C the left hand rocks C+G, C+G, C+A, C+A: G is the 5th and A is the 6th.',
};

const BW_SHUFFLE_LH: Lesson = {
  id: 'bw-shuffle-lh',
  title: 'The boogie shuffle bass',
  level: 2,
  minutes: 10,
  summary: 'The left hand rocks between the 5th and 6th.',
  helpfulFirst: ['bw-shuffle-feel'],
  steps: [
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Find the bass notes',
      text: 'Left hand only, one low note per bar: C, F, G.',
      chart: BLUES_TRI,
      styleId: 'whole',
      hands: 'left',
      lhSimple: true,
      goal: { accuracy: 0.8, mode: 'wait' },
    },
    {
      id: 'r1',
      kind: 'read',
      title: 'Rock the left hand',
      text: [
        'Little finger (5) on C. Finger 2 plays G, then your thumb (1) plays A: C+G C+G C+A C+A, swung.',
        'That is the boogie engine: two notes at a time, the top note rocking between the 5th (G) and the 6th (A). On F it is F+C F+C F+D F+D; on G it is G+D G+D G+E G+E.',
      ],
      diagram: {
        from: 'C2',
        to: 'C4',
        keys: [
          { note: 'C2', label: '5' },
          { note: 'G2', label: '2' },
          { note: 'A2', label: '1' },
        ],
      },
      chords: ['C7', 'F7', 'G7'],
      sound: { kind: 'groove', chart: C7_X4, styleId: 'boogie-shuffle', bars: 2, hands: 'left' },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Rock it slowly',
      play: {
        prompt: 'Play C+G, C+G, C+A, C+A — two keys together each time.',
        target: {
          kind: 'sequence',
          items: [{ notes: ['C2', 'G2'] }, { notes: ['C2', 'G2'] }, { notes: ['C2', 'A2'] }, { notes: ['C2', 'A2'] }],
        },
        show: 'hint',
        hints: ['Little finger stays on C', 'Finger 2 for G, thumb for A'],
        range: ['C2', 'C4'],
      },
    },
    {
      id: 'pr2',
      kind: 'practice',
      title: 'The engine on C7',
      text: 'Left hand only, four bars of C7. "Wait for me" is untimed, so playing it straight is fine for now.',
      chart: C7_X4,
      styleId: 'boogie-shuffle',
      hands: 'left',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
    {
      id: 'pr3',
      kind: 'practice',
      title: 'Through the 12 bars',
      text: 'Left hand only, the whole blues with the band: the same rocking shape on C, F and G.',
      chart: BLUES_C,
      styleId: 'boogie-shuffle',
      hands: 'left',
      goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.6 },
    },
  ],
  recap: [
    {
      id: 'rock-f',
      kind: 'play',
      play: {
        prompt: 'Play the boogie shuffle on F: F+C, then F+D.',
        target: { kind: 'sequence', items: [{ notes: ['F2', 'C3'] }, { notes: ['F2', 'D3'] }] },
        show: 'none',
        range: ['C2', 'C4'],
      },
    },
    { id: 'rock-sixth', kind: 'quiz', quiz: ROCK_QUIZ },
  ],
};

const BW_WALKING_BASS: Lesson = {
  id: 'bw-walking-bass',
  title: 'The walking boogie bass',
  level: 3,
  minutes: 10,
  summary: 'Walk the bass up and down: 1 3 5 6 ♭7 6 5 3.',
  helpfulFirst: ['bw-shuffle-lh'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Up and back down',
      text: [
        'The walking bass plays one note at a time, two per count: 1 3 5 6 ♭7 6 5 3. In C that is C E G A B♭ A G E.',
        'Fingers 5-4-3-2-1-2-3-4: little finger on C, thumb on B♭ at the top. On F7 it is F A C D E♭ D C A.',
      ],
      diagram: {
        from: 'C2',
        to: 'C3',
        keys: [
          { note: 'C2', label: '5' },
          { note: 'E2', label: '4' },
          { note: 'G2', label: '3' },
          { note: 'A2', label: '2' },
          { note: 'Bb2', label: '1' },
        ],
      },
      sound: { kind: 'groove', chart: { from: 'bars', bars: 'C7|C7', key: 'C', beatsPerBar: 4 }, styleId: 'boogie-walk', bars: 2, hands: 'left' },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Walk it slowly',
      play: {
        prompt: 'Play C E G A B♭ A G E, one note at a time.',
        target: {
          kind: 'sequence',
          items: [
            { note: 'C2' }, { note: 'E2' }, { note: 'G2' }, { note: 'A2' },
            { note: 'Bb2' }, { note: 'A2' }, { note: 'G2' }, { note: 'E2' },
          ],
        },
        show: 'hint',
        hints: ['Up the chord: C E G, then A', 'B♭ is the black key just left of B'],
        range: ['C2', 'C4'],
      },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'The walk on C7',
      text: 'Left hand only, four bars of C7. Take your time — the app waits for you.',
      chart: C7_X4,
      styleId: 'boogie-walk',
      hands: 'left',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
    {
      id: 'pr2',
      kind: 'practice',
      title: 'Walk the 12 bars',
      text: 'Left hand only, the whole blues with the band. The shape moves to F7 and G7.',
      chart: BLUES_C,
      styleId: 'boogie-walk',
      hands: 'left',
      goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.6 },
    },
  ],
  recap: [
    {
      id: 'walk-f',
      kind: 'play',
      play: {
        prompt: 'Walk the boogie bass on F: F A C D E♭ D C A.',
        target: {
          kind: 'sequence',
          items: [
            { note: 'F2' }, { note: 'A2' }, { note: 'C3' }, { note: 'D3' },
            { note: 'Eb3' }, { note: 'D3' }, { note: 'C3' }, { note: 'A2' },
          ],
        },
        show: 'none',
        range: ['C2', 'C4'],
      },
    },
    {
      id: 'walk-flat',
      kind: 'quiz',
      quiz: {
        question: 'Which step of the boogie walk is flattened?',
        options: ['the 7th', 'the 3rd', 'the 5th'],
        answer: 0,
        explain: 'The walk goes 1 3 5 6 ♭7 6 5 3: only the 7th is flattened.',
      },
    },
  ],
};

// ─── Unit 3: The right hand ─────────────────────────────────────────────────

const BW_RH_STABS: Lesson = {
  id: 'bw-rh-stabs',
  title: 'Right-hand stabs',
  level: 2,
  minutes: 9,
  summary: 'Answer the left hand with short 7th chords on 2 and 4.',
  helpfulFirst: ['bw-shuffle-lh'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Answer on 2 and 4',
      text: [
        'While the left hand rocks, the right hand answers with short chords on counts 2 and 4.',
        'The chords are 7ths: C7 is C E G B♭, F7 is F A C E♭, G7 is G B D F. The lights may show them in a closer order — any order works.',
      ],
      chords: ['C7', 'F7', 'G7'],
      sound: { kind: 'groove', chart: BLUES_C, styleId: 'boogie-shuffle', bars: 2 },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Stabs with the band',
      text: 'Right hand only: the band plays the left hand. Short chords on 2 and 4.',
      chart: BLUES_C,
      styleId: 'boogie-shuffle',
      hands: 'right',
      goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.6 },
    },
    {
      id: 'pr2',
      kind: 'practice',
      title: 'Both hands, slowly',
      text: 'Both hands: the rocking left hand plus the stabs. "Wait for me" lets you put them together slowly.',
      chart: BLUES_C,
      styleId: 'boogie-shuffle',
      hands: 'both',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
    {
      id: 'pr3',
      kind: 'practice',
      title: 'Both hands with the band',
      text: 'Stretch: both hands in Play along.',
      chart: BLUES_C,
      styleId: 'boogie-shuffle',
      hands: 'both',
      goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.7 },
      optional: true,
    },
  ],
  recap: [
    { id: 'play-c7', kind: 'play', play: { prompt: 'Play C7: C, E, G and B♭.', target: { kind: 'chord', chord: 'C7' }, show: 'none' } },
    { id: 'play-f7', kind: 'play', play: { prompt: 'Play F7: F, A, C and E♭.', target: { kind: 'chord', chord: 'F7' }, show: 'none' } },
  ],
};

const BLUES_SCALE_QUIZ: QuizSpec = {
  question: 'Which note is added to the minor pentatonic to make the blues scale?',
  options: ['G♭ (the ♭5)', 'E', 'A'],
  answer: 0,
  explain: 'C minor pentatonic is C E♭ F G B♭; adding G♭ makes the C blues scale.',
};

const BW_BLUES_SCALE: Lesson = {
  id: 'bw-blues-scale',
  title: 'The blues scale',
  level: 2,
  minutes: 8,
  summary: 'Six notes with a bite: C E♭ F G♭ G B♭.',
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Six notes with a bite',
      text: [
        'C E♭ F G♭ G B♭ C. G♭ (the ♭5) gives the blues scale its extra bite; E♭ and B♭ are \'blue\' too.',
        'Start on middle C and go up to the next C.',
      ],
      diagram: {
        from: 'C4',
        to: 'C5',
        keyName: 'C',
        keys: [
          { note: 'C4', label: 'C' },
          { note: 'Eb4', label: 'E♭' },
          { note: 'F4', label: 'F' },
          { note: 'Gb4', label: 'G♭' },
          { note: 'G4', label: 'G' },
          { note: 'Bb4', label: 'B♭' },
          { note: 'C5', label: 'C' },
        ],
      },
      sound: { kind: 'notes', notes: ['C4', 'Eb4', 'F4', 'Gb4', 'G4', 'Bb4', 'C5'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Up the scale',
      play: {
        prompt: 'Play the blues scale up from middle C: C E♭ F G♭ G B♭ C.',
        target: {
          kind: 'sequence',
          items: [{ note: 'C4' }, { note: 'Eb4' }, { note: 'F4' }, { note: 'Gb4' }, { note: 'G4' }, { note: 'Bb4' }, { note: 'C5' }],
        },
        show: 'hint',
        hints: ['E♭ is the black key just left of E', 'G♭ and G sit side by side'],
        sound: { kind: 'notes', notes: ['C4', 'Eb4', 'F4', 'Gb4', 'G4', 'Bb4', 'C5'] },
      },
    },
    {
      id: 'p2',
      kind: 'play',
      title: 'And back down',
      play: {
        prompt: 'Now back down: C B♭ G G♭ F E♭ C.',
        target: {
          kind: 'sequence',
          items: [{ note: 'C5' }, { note: 'Bb4' }, { note: 'G4' }, { note: 'Gb4' }, { note: 'F4' }, { note: 'Eb4' }, { note: 'C4' }],
        },
        show: 'hint',
        hints: ['B♭ is the black key just left of B', 'Same notes, the other way'],
      },
    },
    { id: 'q1', kind: 'quiz', title: 'Quick question', quiz: { type: 'fixed', spec: BLUES_SCALE_QUIZ } },
  ],
  recap: [
    {
      id: 'scale-up',
      kind: 'play',
      play: {
        prompt: 'Play the C blues scale up from middle C.',
        target: {
          kind: 'sequence',
          items: [{ note: 'C4' }, { note: 'Eb4' }, { note: 'F4' }, { note: 'Gb4' }, { note: 'G4' }, { note: 'Bb4' }, { note: 'C5' }],
        },
        show: 'none',
      },
    },
    { id: 'added-note', kind: 'quiz', quiz: BLUES_SCALE_QUIZ },
  ],
};

const BW_RH_RIFF: Lesson = {
  id: 'bw-rh-riff',
  title: 'A right-hand riff',
  level: 3,
  minutes: 10,
  summary: 'Slide up into a blues riff that follows the chords.',
  helpfulFirst: ['bw-blues-scale'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Slide, then jump',
      text: [
        'Over C7: slide E♭ to E, then G; jump up to C, then B♭, G. Short-short-long, short-short-long.',
        'On F7 and G7, start from those roots: over F7 it is A♭ A C | F E♭ C, over G7 B♭ B D | G F D.',
      ],
      chords: ['C7', 'F7', 'G7'],
      sound: { kind: 'groove', chart: BLUES_C, styleId: 'boogie-riff', bars: 4, hands: 'right' },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The riff on C7',
      play: {
        prompt: 'Play the riff: E♭ E G, then C B♭ G.',
        target: {
          kind: 'sequence',
          items: [{ note: 'Eb4' }, { note: 'E4' }, { note: 'G4' }, { note: 'C5' }, { note: 'Bb4' }, { note: 'G4' }],
        },
        show: 'hint',
        hints: ['Start on the black key just left of the E above middle C', 'Slide from E♭ onto E with the same finger'],
        sound: { kind: 'notes', notes: ['Eb4', 'E4', 'G4', 'C5', 'Bb4', 'G4'], beats: 0.5 },
      },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Riff with the band',
      text: 'Right hand only, with the band playing the left hand. The riff follows each chord\'s root.',
      chart: BLUES_C,
      styleId: 'boogie-riff',
      hands: 'right',
      goal: { accuracy: 0.75, mode: 'playalong', minTempo: 0.6 },
    },
  ],
  recap: [
    {
      id: 'riff-c',
      kind: 'play',
      play: {
        prompt: 'Play the boogie riff over C7: E♭ E G, then C B♭ G.',
        target: {
          kind: 'sequence',
          items: [{ note: 'Eb4' }, { note: 'E4' }, { note: 'G4' }, { note: 'C5' }, { note: 'Bb4' }, { note: 'G4' }],
        },
        show: 'none',
      },
    },
    {
      id: 'riff-f',
      kind: 'quiz',
      quiz: {
        question: 'Over F7 the boogie riff starts on…',
        options: ['A♭', 'E♭', 'F'],
        answer: 0,
        explain: 'The riff starts on the ♭3 of the chord: over F7 that is A♭.',
      },
    },
  ],
};

// ─── Unit 4: Starts and finishes ────────────────────────────────────────────

const BW_TURNAROUND: Lesson = {
  id: 'bw-turnaround',
  title: 'Turnarounds',
  level: 3,
  minutes: 9,
  summary: 'Lead the last two bars back to the top.',
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Back to the top',
      text: [
        'The simplest turnaround: bar 11 C7, bar 12 G7 — then back to the top.',
        'Fancier: C7 A7 | Dm7 G7, two chords per bar. A7 is A C♯ E G (the C♯ is the surprise); Dm7 is D F A C.',
        'The practice chart also uses the "quick change": F7 in bar 2.',
      ],
      chords: ['C7', 'A7', 'Dm7', 'G7', 'F7'],
      sound: { kind: 'chords', chords: ['C7', 'A7', 'Dm7', 'G7', 'C7'] },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'The simple turnaround',
      text: 'Both hands, the 12 bars you know: bar 12 is G7, which leads back to C7.',
      chart: BLUES_C,
      styleId: 'boogie-shuffle',
      hands: 'both',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The fancy turnaround',
      play: {
        prompt: 'Play C7, A7, Dm7, G7.',
        target: { kind: 'sequence', items: [{ chord: 'C7' }, { chord: 'A7' }, { chord: 'Dm7' }, { chord: 'G7' }] },
        show: 'hint',
        hints: ['A7 is A C♯ E G', 'Dm7 is D F A C, then G7 is G B D F'],
        sound: { kind: 'chords', chords: ['C7', 'A7', 'Dm7', 'G7'] },
      },
    },
    {
      id: 'pr2',
      kind: 'practice',
      title: 'Blues with a turnaround',
      text: 'Both hands: quick change in bar 2, and the fancy turnaround in bars 11 and 12.',
      chart: { from: 'bars', bars: 'C7|F7|C7|C7|F7|F7|C7|C7|G7|F7|C7 A7|Dm7 G7', key: 'C', beatsPerBar: 4 },
      styleId: 'boogie-shuffle',
      hands: 'both',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
  ],
  recap: [
    { id: 'play-a7', kind: 'play', play: { prompt: 'Play A7: A, C♯, E and G.', target: { kind: 'chord', chord: 'A7' }, show: 'none' } },
    {
      id: 'leads-to',
      kind: 'quiz',
      quiz: {
        question: 'A turnaround leads back to…',
        options: ['the start of the 12 bars', 'the last chord'],
        answer: 0,
        explain: 'A turnaround fills the last bars and steers the music back to bar 1.',
      },
    },
  ],
};

const INTRO_QUIZ: QuizSpec = {
  question: 'A quick boogie intro uses…',
  options: ['the last four bars', 'the first chord only'],
  answer: 0,
  explain: 'Play the last line — G7 F7 C7 G7 — and the band knows where to come in.',
};

const BW_INTRO_ENDING: Lesson = {
  id: 'bw-intro-ending',
  title: 'Intros and endings',
  level: 3,
  minutes: 9,
  summary: 'Start with the last line and finish on a ringing 9th.',
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Start and finish like a pro',
      text: [
        'Intro: play the last four bars first — G7 F7 C7 G7 — then start the 12 bars.',
        'Ending: land on C9 on beat 1 and let it ring. C9 is C E G B♭ D; the G can be left out, so C E B♭ D is fine.',
      ],
      chords: ['G7', 'F7', 'C7', 'C9'],
      sound: { kind: 'chords', chords: ['G7', 'F7', 'C7', 'G7', 'C9'] },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Intro, blues, ending',
      text: 'Both hands with the band: four bars of intro, the 12 bars, then the C9 ending.',
      chart: { from: 'bars', bars: 'G7|F7|C7|G7|C7|F7|C7|C7|F7|F7|C7|C7|G7|F7|C7|G7|C9', key: 'C', beatsPerBar: 4 },
      styleId: 'boogie-shuffle',
      hands: 'both',
      goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.6, loops: 1 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The final chord',
      play: {
        prompt: 'Play C9: C, E, B♭ and D (add G if you like).',
        target: { kind: 'chord', chord: 'C9' },
        show: 'hint',
        hints: ['Start from C7: C E G B♭', 'Add D on top'],
        sound: { kind: 'chords', chords: ['C9'] },
      },
    },
  ],
  recap: [
    { id: 'intro-uses', kind: 'quiz', quiz: INTRO_QUIZ },
    { id: 'play-c9', kind: 'play', play: { prompt: 'Play C9.', target: { kind: 'chord', chord: 'C9' }, show: 'none' } },
  ],
};

const BW_NEW_KEYS: Lesson = {
  id: 'bw-new-keys',
  title: 'Boogie in F and G',
  level: 3,
  minutes: 10,
  summary: 'The same 12 bars in two new keys.',
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Same plan, new chords',
      text: [
        'The 12-bar plan works in any key. F blues: F7, B♭7 and C7. G blues: G7, C7 and D7.',
        'B♭7 is B♭ D F A♭. D7 is D F♯ A C. The left-hand shapes stay the same — they just start on a new root.',
      ],
      chords: ['F7', 'Bb7', 'C7', 'G7', 'D7'],
      sound: { kind: 'groove', chart: BLUES_F, styleId: 'boogie-shuffle', bars: 2 },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Blues in F',
      text: 'Both hands, the boogie shuffle in F.',
      chart: BLUES_F,
      styleId: 'boogie-shuffle',
      hands: 'both',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
    {
      id: 'pr2',
      kind: 'practice',
      title: 'Walking bass in G',
      text: 'Left hand only, the walking bass in G: G B D E F E D B on G7.',
      chart: BLUES_G,
      styleId: 'boogie-walk',
      hands: 'left',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
  ],
  recap: [
    {
      id: 'f-four',
      kind: 'quiz',
      quiz: {
        question: 'In F blues, IV is…',
        options: ['B♭7', 'C7', 'G7'],
        answer: 0,
        explain: 'Count up from F: F G A B♭ — the 4th is B♭, so IV is B♭7.',
      },
    },
    { id: 'play-bb7', kind: 'play', play: { prompt: 'Play B♭7: B♭, D, F and A♭.', target: { kind: 'chord', chord: 'Bb7' }, show: 'none' } },
  ],
};

// ─── Course ─────────────────────────────────────────────────────────────────

export const BOOGIE_WOOGIE: Course = {
  id: 'boogie-woogie',
  title: 'Boogie-Woogie',
  tagline: 'Rock the blues with both hands.',
  description:
    'Start with the 12-bar blues and the shuffle feel, then build the boogie left hand, right-hand stabs, ' +
    'the blues scale and a riff, and finish with turnarounds, intros, endings and new keys.',
  icon: 'boogie',
  units: [
    {
      id: 'bw-blues',
      title: 'The 12-bar blues',
      summary: 'The 12-bar plan and the shuffle feel.',
      lessons: [BW_TWELVE_BAR, BW_SHUFFLE_FEEL],
      check: {
        intro: 'Two questions about the 12 bars and one listening question.',
        items: [
          {
            id: 'bars',
            kind: 'quiz',
            quiz: {
              question: 'How many bars are in a 12-bar blues?',
              options: ['12', '8', '16'],
              answer: 0,
              explain: 'Three lines of four bars: 12.',
            },
          },
          { id: 'bar-nine', kind: 'quiz', quiz: BAR9_QUIZ },
          { id: 'swing', kind: 'drill', gen: { gen: 'swing-or-straight' } },
        ],
      },
    },
    {
      id: 'bw-left',
      title: 'The left-hand engine',
      summary: 'The rocking shuffle bass and the walking bass.',
      lessons: [BW_SHUFFLE_LH, BW_WALKING_BASS],
      check: {
        intro: 'Rock the boogie bass once, then one question.',
        items: [
          {
            id: 'rock-c',
            kind: 'play',
            play: {
              prompt: 'Play the boogie shuffle on C: C+G, then C+A.',
              target: { kind: 'sequence', items: [{ notes: ['C2', 'G2'] }, { notes: ['C2', 'A2'] }] },
              show: 'none',
              range: ['C2', 'C4'],
            },
          },
          { id: 'rock-sixth', kind: 'quiz', quiz: ROCK_QUIZ },
        ],
      },
    },
    {
      id: 'bw-right',
      title: 'The right hand',
      summary: 'Stabs on 2 and 4, the blues scale and a riff.',
      lessons: [BW_RH_STABS, BW_BLUES_SCALE, BW_RH_RIFF],
    },
    {
      id: 'bw-form',
      title: 'Starts and finishes',
      summary: 'Turnarounds, intros, endings and new keys.',
      lessons: [BW_TURNAROUND, BW_INTRO_ENDING, BW_NEW_KEYS],
    },
  ],
};
