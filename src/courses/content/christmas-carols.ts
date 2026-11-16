/**
 * Course: Christmas Carols (`christmas-carols`, prefix `xm-`), in season 15 Nov – 6 Jan.
 * Public-domain traditional carols. The lessons teach the chords; the course text never quotes a
 * melody or lyrics. (The carols' tunes live in core/carolTunes and are hummed when the carol is
 * practised from the Library, with their public-domain words on screen as Practice's karaoke line, from
 * core/lyrics/carolLyrics; course text never quotes them.) The only words used here are a carol's title.
 *
 * Each carol lesson teaches the built-in song `carol-<slug>` (core/carols.ts, package F), so the
 * completion panel can offer "Add to my songs". Only carols that ship in CHRISTMAS_SONGS may have a
 * lesson (validated: `lesson.song` must resolve). Medium/draft carols (marked MEDIUM / DRAFT below) ship
 * only when F has verified them (CAROL_INFO.verified); if one stops shipping, remove its lesson here.
 * Easy L1 charts and the chord lists below match the charts in core/carols.ts as verified by F.
 *
 * L1 lessons (unit xm-first) practise easy charts with major/minor triads only (G7 → G, D7 → G), and
 * their text uses no octave or seventh-chord names. The full charts are one tap away via the song.
 *
 * Chord spellings used (checked): C C E G · F F A C · G G B D · G7 G B D F · D7 D F♯ A C ·
 * E7 E G♯ B D · Am A C E · Dm D F A · Csus4 C F G · G7sus4 G C D F · Cadd9 C E G D · Fadd9 F A C G.
 *
 * Ids are forever (see docs/COURSES.md). Content files import only ../types, type-only.
 */
import type { ChartSpec, Course, Lesson, PracticeGoal, PracticeStep, QuizSpec } from '../types';

const HELPFUL = ['fs-first-play-along'];
/** The carols' tune: you play the chords; the Library's carol can hum it with you, with its words as Practice's karaoke line. */
const CHART_ONLY = 'You play the chords — sing or hum the tune along. Practise the carol from the Library and the app can hum it with you.';
const PICKUP = 'Singers start with a short pickup note — play your first chord as they land on the next strong beat.';

function practice(
  id: string,
  title: string,
  text: string,
  chart: ChartSpec,
  styleId: string,
  hands: PracticeStep['hands'],
  goal: PracticeGoal,
  extra: Partial<Pick<PracticeStep, 'optional' | 'lhSimple'>> = {},
): PracticeStep {
  return { id, kind: 'practice', title, text, chart, styleId, hands, goal, ...extra };
}

/** The three L1 practice steps on an easy (triads-only) chart. */
function easySteps(chart: ChartSpec, styleId: string): PracticeStep[] {
  return [
    practice('pr1', 'Right hand, at your pace', 'Right hand only. "Wait for me" waits until you play each chord.', chart, styleId, 'right',
      { accuracy: 0.8, mode: 'wait', loops: 1 }),
    practice('pr2', 'Right hand with the band', 'Right hand with the band in "Play along". If you miss a chord, skip it and catch the next one.', chart, styleId, 'right',
      { accuracy: 0.75, mode: 'playalong', minTempo: 0.6, loops: 1 }),
    practice('pr3', 'Both hands', 'Stretch: add your left hand — just the chord\'s letter, low down.', chart, styleId, 'both',
      { accuracy: 0.75, mode: 'wait', loops: 1 }, { optional: true, lhSimple: true }),
  ];
}

/** The two L2 practice steps on the full carol chart. */
function fullSteps(chart: ChartSpec, styleId: string): PracticeStep[] {
  return [
    practice('pr1', 'Right hand, at your pace', 'Right hand only through the whole carol. "Wait for me" waits for you at every change.', chart, styleId, 'right',
      { accuracy: 0.8, mode: 'wait', loops: 1 }),
    practice('pr2', 'Both hands with the band', 'Both hands with the band in "Play along".', chart, styleId, 'both',
      { accuracy: 0.75, mode: 'playalong', minTempo: 0.6, loops: 1 }),
  ];
}

// ─── Unit 1: First carols (L1, easy triad charts) ───────────────────────────

const JINGLE_EASY: ChartSpec = { from: 'bars', bars: 'C|C|C|C|F|C|G|G|C|C|C|C|F|C|G|C', key: 'C', beatsPerBar: 4 };

const XM_JINGLE_BELLS: Lesson = {
  id: 'xm-jingle-bells',
  title: 'Jingle Bells',
  level: 1,
  minutes: 8,
  summary: 'The chorus with three easy chords: C, F and G.',
  song: 'carol-jingle-bells',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Bright and bouncy',
      text: [
        'Jingle Bells is in C and counted in 4: 1 2 3 4. This easy version of the chorus uses just three chords: C, F and G.',
        'It is bright and bouncy — keep the beat steady, like sleigh bells. ' + CHART_ONLY,
      ],
      chords: ['C', 'F', 'G'],
      sound: { kind: 'groove', chart: JINGLE_EASY, styleId: 'pulse', bars: 4 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The three chords',
      play: {
        prompt: 'Play the chords in the order they come: C, then F, then G.',
        target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'F' }, { chord: 'G' }] },
        show: 'hint',
        hints: ['C is C E G; for F keep your thumb on C: C F A', 'For G slide your thumb down to B: B D G'],
      },
    },
    ...easySteps(JINGLE_EASY, 'pulse'),
  ],
  recap: [
    {
      id: 'counted',
      kind: 'quiz',
      quiz: {
        question: 'Jingle Bells is counted…',
        options: ['in 4', 'in 3'],
        answer: 0,
        explain: 'Jingle Bells has four counts per bar: 1 2 3 4.',
      },
    },
    { id: 'play-f', kind: 'play', play: { prompt: 'Play an F chord.', target: { kind: 'chord', chord: 'F' }, show: 'none' } },
  ],
};

const SILENT_EASY: ChartSpec = {
  from: 'bars',
  bars: 'C|C|C|C|G|G|C|C|F|F|C|C|F|F|C|C|G|G|C|C|C|G|C|C',
  key: 'C',
  beatsPerBar: 3,
  bpm: 100,
};

const XM_SILENT_NIGHT: Lesson = {
  id: 'xm-silent-night',
  title: 'Silent Night',
  level: 1,
  minutes: 8,
  summary: 'A gentle carol in 3 with C, G and F.',
  song: 'carol-silent-night',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Calm, in 3',
      text: [
        'Silent Night is in C and counted in 3: 1 2 3, 1 2 3. This easy version uses three chords: C, G and F.',
        'It is calm and gentle. Press each chord on count 1 and let it ring for the whole bar. ' + CHART_ONLY,
      ],
      chords: ['C', 'G', 'F'],
      sound: { kind: 'groove', chart: SILENT_EASY, styleId: 'whole', bars: 4 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The three chords',
      play: {
        prompt: 'Play the chords in the order they come: C, then G, then F.',
        target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'G' }, { chord: 'F' }] },
        show: 'hint',
        hints: ['C is C E G; for G slide your thumb down to B: B D G', 'For F keep your thumb on C: C F A'],
      },
    },
    ...easySteps(SILENT_EASY, 'whole'),
  ],
  recap: [
    {
      id: 'counted',
      kind: 'quiz',
      quiz: {
        question: 'Silent Night is counted…',
        options: ['in 3', 'in 4'],
        answer: 0,
        explain: 'Silent Night has three counts per bar, like a gentle lullaby.',
      },
    },
    { id: 'play-g', kind: 'play', play: { prompt: 'Play a G chord.', target: { kind: 'chord', chord: 'G' }, show: 'none' } },
  ],
};

// MEDIUM (verified by F): the carol's bars with G7 → G.
const HOUSETOP_EASY: ChartSpec = { from: 'bars', bars: 'C|C|F C|G|C|C|F C|G C|F|C|G|C|C|F|C|G C', key: 'C', beatsPerBar: 4 };

const XM_HOUSETOP: Lesson = {
  id: 'xm-housetop',
  title: 'Up on the Housetop',
  level: 1,
  minutes: 8,
  summary: 'A cheerful carol with C, F and G.',
  song: 'carol-housetop',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Cheerful, in 4',
      text: [
        'Up on the Housetop is in C and counted in 4. This easy version uses three chords: C, F and G. Some bars have two chords, 2 counts each — watch the chord strip.',
        'It is cheerful and bouncy, and the tune starts right on count 1. ' + CHART_ONLY,
      ],
      chords: ['C', 'F', 'G'],
      sound: { kind: 'groove', chart: HOUSETOP_EASY, styleId: 'pulse', bars: 4 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The three chords',
      play: {
        prompt: 'Play the chords in the order they come: C, then F, then G.',
        target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'F' }, { chord: 'G' }] },
        show: 'hint',
        hints: ['C is C E G; for F keep your thumb on C: C F A', 'For G slide your thumb down to B: B D G'],
      },
    },
    ...easySteps(HOUSETOP_EASY, 'pulse'),
  ],
  recap: [
    {
      id: 'counted',
      kind: 'quiz',
      quiz: {
        question: 'Up on the Housetop is counted…',
        options: ['in 4', 'in 3'],
        answer: 0,
        explain: 'Up on the Housetop has four counts per bar.',
      },
    },
    { id: 'play-g', kind: 'play', play: { prompt: 'Play a G chord.', target: { kind: 'chord', chord: 'G' }, show: 'none' } },
  ],
};

// ─── Unit 2: Carols in 3 (L2, full charts) ──────────────────────────────────

const WE_WISH: ChartSpec = { from: 'song', songId: 'carol-we-wish' };

const XM_WE_WISH: Lesson = {
  id: 'xm-we-wish',
  title: 'We Wish You a Merry Christmas',
  level: 2,
  minutes: 9,
  summary: 'A lively waltz with a chain of 7th chords.',
  song: 'carol-we-wish',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'A lively waltz',
      text: [
        'We Wish You a Merry Christmas is in C and counted in 3. Chords: C, F, D7, G7, E7 and A minor; the second-to-last bar has F for 1 count, then G7 for 2.',
        'D7 is D F♯ A C, G7 is G B D F and E7 is E G♯ B D. Each 7th chord pulls the tune along to the next. Singers start "We…" just before your first chord — play it as they land on the next word.',
        CHART_ONLY,
      ],
      chords: ['C', 'F', 'D7', 'G7', 'E7', 'Am'],
      sound: { kind: 'groove', chart: WE_WISH, styleId: 'waltz', bars: 4 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The chords in order',
      play: {
        prompt: 'Play the chords in the order they come: C, F, D7, G7, E7, Am.',
        target: {
          kind: 'sequence',
          items: [{ chord: 'C' }, { chord: 'F' }, { chord: 'D7' }, { chord: 'G7' }, { chord: 'E7' }, { chord: 'Am' }],
        },
        show: 'hint',
        hints: ['D7 is D F♯ A C; G7 is G B D F', 'E7 is E G♯ B D; Am is A C E'],
      },
    },
    ...fullSteps(WE_WISH, 'waltz'),
  ],
  recap: [
    {
      id: 'counted',
      kind: 'quiz',
      quiz: {
        question: 'We Wish You a Merry Christmas is counted…',
        options: ['in 3', 'in 4'],
        answer: 0,
        explain: 'It is a waltz: three counts per bar.',
      },
    },
    { id: 'play-e7', kind: 'play', play: { prompt: 'Play E7: E, G♯, B and D.', target: { kind: 'chord', chord: 'E7' }, show: 'none' } },
  ],
};

// MEDIUM (verified by F): AABA, 16 bars, pickup.
const CHRISTMAS_TREE: ChartSpec = { from: 'song', songId: 'carol-christmas-tree' };

const XM_CHRISTMAS_TREE: Lesson = {
  id: 'xm-christmas-tree',
  title: 'O Christmas Tree',
  level: 2,
  minutes: 8,
  summary: 'A warm carol in 3 with C and G7, and one F.',
  song: 'carol-christmas-tree',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Warm, in 3',
      text: [
        'O Christmas Tree is in C and counted in 3. It needs three chords: C, G7 (G B D F) and, once in the middle, F.',
        'It is warm and steady, like a slow waltz. ' + PICKUP,
        CHART_ONLY,
      ],
      chords: ['C', 'G7', 'F'],
      sound: { kind: 'groove', chart: CHRISTMAS_TREE, styleId: 'waltz', bars: 4 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The three chords',
      play: {
        prompt: 'Play C, then G7, then F.',
        target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'G7' }, { chord: 'F' }] },
        show: 'hint',
        hints: ['C is C E G; G7 is G B D F — try B D F G, close to C', 'F is F A C — or C F A with your thumb on C'],
      },
    },
    ...fullSteps(CHRISTMAS_TREE, 'waltz'),
  ],
  recap: [
    {
      id: 'counted',
      kind: 'quiz',
      quiz: {
        question: 'O Christmas Tree is counted…',
        options: ['in 3', 'in 4'],
        answer: 0,
        explain: 'O Christmas Tree has three counts per bar.',
      },
    },
    { id: 'play-g7', kind: 'play', play: { prompt: 'Play G7: G, B, D and F.', target: { kind: 'chord', chord: 'G7' }, show: 'none' } },
  ],
};

// ─── Unit 3: Festive favourites (L2–3, full charts) ─────────────────────────

// MEDIUM (verified by F).
const DECK_HALLS: ChartSpec = { from: 'song', songId: 'carol-deck-halls' };

const XM_DECK_HALLS: Lesson = {
  id: 'xm-deck-halls',
  title: 'Deck the Halls',
  level: 2,
  minutes: 8,
  summary: 'A bright carol in 4 with quick chord changes.',
  song: 'carol-deck-halls',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Bright, in 4',
      text: [
        'Deck the Halls is in C and counted in 4. Chords: C, G7, A minor, D7, G and F. Many bars have two chords, so watch the strip for quick changes.',
        'G7 is G B D F; D7 is D F♯ A C and leads to G. It is bright and festive. ' + CHART_ONLY,
      ],
      chords: ['C', 'G7', 'Am', 'D7', 'G', 'F'],
      sound: { kind: 'groove', chart: DECK_HALLS, styleId: 'pulse', bars: 4 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The chords in order',
      play: {
        prompt: 'Play the chords in the order they come: C, G7, Am, D7, G, F.',
        target: {
          kind: 'sequence',
          items: [{ chord: 'C' }, { chord: 'G7' }, { chord: 'Am' }, { chord: 'D7' }, { chord: 'G' }, { chord: 'F' }],
        },
        show: 'hint',
        hints: ['G7 is G B D F; Am is A C E', 'D7 is D F♯ A C; G is G B D; F is F A C'],
      },
    },
    ...fullSteps(DECK_HALLS, 'pulse'),
  ],
  recap: [
    {
      id: 'counted',
      kind: 'quiz',
      quiz: {
        question: 'Deck the Halls is counted…',
        options: ['in 4', 'in 3'],
        answer: 0,
        explain: 'Deck the Halls has four counts per bar.',
      },
    },
    { id: 'play-d7', kind: 'play', play: { prompt: 'Play D7: D, F♯, A and C.', target: { kind: 'chord', chord: 'D7' }, show: 'none' } },
  ],
};

// DRAFT, transcribed and verified by F.
const JOLLY_OLD: ChartSpec = { from: 'song', songId: 'carol-jolly-old' };

const XM_JOLLY_OLD: Lesson = {
  id: 'xm-jolly-old',
  title: 'Jolly Old Saint Nicholas',
  level: 2,
  minutes: 8,
  summary: 'A friendly carol in 4 with C, G7, F and Dm.',
  song: 'carol-jolly-old',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Friendly, in 4',
      text: [
        'Jolly Old Saint Nicholas is in C and counted in 4. Chords: C, G7, F and D minor; near the end one bar has D minor for 2 counts, then G7 for 2.',
        'G7 is G B D F — it leads home to C. The carol is friendly and steady, like a story being told. ' + CHART_ONLY,
      ],
      chords: ['C', 'G7', 'F', 'Dm'],
      sound: { kind: 'groove', chart: JOLLY_OLD, styleId: 'pulse', bars: 4 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'The chords in order',
      play: {
        prompt: 'Play the chords in the order they come: C, G7, F, Dm.',
        target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'G7' }, { chord: 'F' }, { chord: 'Dm' }] },
        show: 'hint',
        hints: ['G7 is G B D F — try B D F G, close to C', 'F is F A C — or C F A with your thumb on C; Dm is D F A'],
      },
    },
    ...fullSteps(JOLLY_OLD, 'pulse'),
  ],
  recap: [
    {
      id: 'counted',
      kind: 'quiz',
      quiz: {
        question: 'Jolly Old Saint Nicholas is counted…',
        options: ['in 4', 'in 3'],
        answer: 0,
        explain: 'Jolly Old Saint Nicholas has four counts per bar.',
      },
    },
    { id: 'play-g7', kind: 'play', play: { prompt: 'Play G7: G, B, D and F.', target: { kind: 'chord', chord: 'G7' }, show: 'none' } },
  ],
};

// ─── Unit 4: Make it sparkle (L3) ───────────────────────────────────────────

const INTRO_QUIZ: QuizSpec = {
  question: 'A simple carol intro is…',
  options: ['the carol\'s last line', 'one long chord'],
  answer: 0,
  explain: 'Playing the last line first tells everyone the key and the speed before they sing.',
};

const XM_INTROS_ENDINGS: Lesson = {
  id: 'xm-intros-endings',
  title: 'Intros and endings',
  level: 3,
  minutes: 8,
  summary: 'Start with the last line and finish with a broken chord.',
  helpfulFirst: ['xm-silent-night'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Lead in, wind down',
      text: [
        'Intro: play the carol\'s last line first. It tells the singers the key and the speed.',
        'Ending: slow down over the last bars and finish with a broken chord — the notes one at a time, from the bottom up — then let it ring.',
      ],
      chords: ['C', 'G7', 'F'],
      sound: { kind: 'notes', notes: ['C3', 'G3', 'C4', 'E4', 'G4', 'C5'], beats: 1 },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Silent Night, flowing',
      text: 'Both hands: Silent Night with the flowing arpeggio pattern. Take your time.',
      chart: { from: 'song', songId: 'carol-silent-night' },
      styleId: 'arpeggio',
      hands: 'both',
      goal: { accuracy: 0.8, mode: 'wait', loops: 1 },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'A broken-chord ending',
      play: {
        prompt: 'Finish on a broken C chord: C, E, G, then the C above — one at a time, from the bottom up.',
        target: { kind: 'sequence', items: [{ note: 'C4' }, { note: 'E4' }, { note: 'G4' }, { note: 'C5' }] },
        show: 'hint',
        hints: ['Any octave is fine', 'C E G, then the next C up'],
        sound: { kind: 'notes', notes: ['C4', 'E4', 'G4', 'C5'] },
      },
    },
    { id: 'q1', kind: 'quiz', title: 'Quick question', quiz: { type: 'fixed', spec: INTRO_QUIZ } },
  ],
  recap: [{ id: 'intro-is', kind: 'quiz', quiz: INTRO_QUIZ }],
};

const XM_CAROL_COLOURS: Lesson = {
  id: 'xm-carol-colours',
  title: 'Carol colours',
  level: 3,
  minutes: 8,
  summary: 'Add a sus4 and an added 9 to carols you know.',
  helpfulFirst: ['fs-first-play-along', 'cc-sus', 'cc-add9'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'A little sparkle',
      text: [
        'In Silent Night the G7 can float first as G7sus4 (G C D F) and then settle on G7 — the same float-and-land as Csus4 (C F G) going to C.',
        'In Jingle Bells, C and F can take an added 9: Cadd9 is C E G D, Fadd9 is F A C G. The Colour lab shows you each coloured chord.',
      ],
      chords: ['Csus4', 'G7sus4', 'G7', 'Cadd9', 'Fadd9'],
      sound: { kind: 'chords', chords: ['G7sus4', 'G7', 'C'] },
    },
    {
      id: 'c1',
      kind: 'colour',
      title: 'Silent Night: sus4 and home',
      text: 'Play the sus4 chord when it comes round, then let it settle — 2 times.',
      chart: { from: 'song', songId: 'carol-silent-night', bpm: 90 },
      technique: 'sus4-resolve',
      goal: { tries: 2 },
    },
    {
      id: 'c2',
      kind: 'colour',
      title: 'Jingle Bells: added 9ths',
      text: 'Play the add9 chords when they come round — 2 times.',
      chart: { from: 'song', songId: 'carol-jingle-bells', bpm: 90 },
      technique: 'add9',
      goal: { tries: 2 },
    },
  ],
  recap: [{ id: 'play-csus4', kind: 'play', play: { prompt: 'Play Csus4: C, F and G.', target: { kind: 'chord', chord: 'Csus4' }, show: 'none' } }],
};

// ─── Course ─────────────────────────────────────────────────────────────────

export const CHRISTMAS_CAROLS: Course = {
  id: 'christmas-carols',
  title: 'Christmas Carols',
  tagline: 'Accompany the carols everyone knows.',
  description:
    'Public-domain Christmas carols: you play the chords to accompany singers or hum along yourself, and in ' +
    'the Library the app can hum the tune with you, with the words on screen to sing. Start with easy three-chord versions, then play the full charts.',
  icon: 'carol',
  season: { from: '11-15', to: '01-06' },
  units: [
    {
      id: 'xm-first',
      title: 'First carols',
      summary: 'Easy three-chord versions of favourite carols.',
      lessons: [XM_JINGLE_BELLS, XM_SILENT_NIGHT, XM_HOUSETOP],
    },
    {
      id: 'xm-three',
      title: 'Carols in 3',
      summary: 'Waltz-time carols with the full chords.',
      lessons: [XM_WE_WISH, XM_CHRISTMAS_TREE],
    },
    {
      id: 'xm-festive',
      title: 'Festive favourites',
      summary: 'Bright carols in 4 with quick changes.',
      lessons: [XM_DECK_HALLS, XM_JOLLY_OLD],
    },
    {
      id: 'xm-sparkle',
      title: 'Make it sparkle',
      summary: 'Intros, endings and colourful chords for any carol.',
      lessons: [XM_INTROS_ENDINGS, XM_CAROL_COLOURS],
    },
  ],
};
