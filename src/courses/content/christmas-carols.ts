/**
 * Course: Christmas Carols (`christmas-carols`, prefix `xm-`), in season 15 Nov – 6 Jan.
 * Public-domain traditional carols, one lesson each:
 *
 *  1. Meet the carol (an intro page): its chords as chips you hear and see, the mood and metre, one
 *     sentence of its story (checked against two sources), and the rhythms that suit it.
 *  2. Sing it with the band: the full Practice screen on the carol (`carol-<slug>`, core/carols.ts) at
 *     your level — the app hums the tune and shows its public-domain words as the karaoke line, and
 *     levels 1–2 play easy chords (G7 → G), so beginners can start on any carol.
 *
 * The course text never quotes a melody or lyrics; the only words used here are a carol's title. Only
 * carols that ship in CHRISTMAS_SONGS may have a lesson (validated: `lesson.song` must resolve).
 * The last unit (intros, endings and colours) keeps its own steps.
 *
 * Chord spellings used (checked): C C E G · F F A C · G G B D · G7 G B D F · D7 D F♯ A C ·
 * E7 E G♯ B D · Am A C E · Dm D F A · Csus4 C F G · G7sus4 G C D F · Cadd9 C E G D · Fadd9 F A C G.
 *
 * Ids are forever (see docs/COURSES.md). Content files import only ../types, type-only.
 */
import type { ChordSymbol, Course, Lesson, Level, QuizSpec } from '../types';

const HELPFUL = ['fs-first-play-along'];

interface CarolSpec {
  id: string;
  song: string;
  title: string;
  level: Level;
  minutes: number;
  summary: string;
  mood: string;
  text: string[];
  chords: ChordSymbol[];
  story?: string;
  rhythms: { styleId: string; note: string }[];
  /** A short row of its chords for the recap card (plain triads). */
  row: ChordSymbol[];
  helpfulFirst?: string[];
}

function carolLesson(c: CarolSpec): Lesson {
  return {
    id: c.id,
    title: c.title,
    level: c.level,
    minutes: c.minutes,
    summary: c.summary,
    song: c.song,
    ...(c.helpfulFirst ? { helpfulFirst: c.helpfulFirst } : {}),
    steps: [
      {
        id: 'intro',
        kind: 'intro',
        title: 'Meet the carol',
        mood: c.mood,
        text: c.text,
        chords: c.chords,
        chart: { from: 'song', songId: c.song },
        rhythms: c.rhythms,
        ...(c.story ? { story: c.story } : {}),
      },
      {
        id: 'band',
        kind: 'band',
        title: 'Sing it with the band',
        text: 'The app hums the tune and shows the words while you play the chords. Pick a rhythm and a level — levels 1 and 2 use easy chords.',
        song: c.song,
        styles: c.rhythms.map((r) => r.styleId),
      },
    ],
    recap: [
      {
        id: 'from-memory',
        kind: 'play',
        play: {
          prompt: `${c.title}: play ${c.row.join(', ')} from memory.`,
          target: { kind: 'sequence', items: c.row.map((chord) => ({ chord })) },
          show: 'none',
        },
      },
    ],
  };
}

// ─── Unit 1: First carols ────────────────────────────────────────────────────

const XM_JINGLE_BELLS = carolLesson({
  id: 'xm-jingle-bells',
  song: 'carol-jingle-bells',
  title: 'Jingle Bells',
  level: 1,
  minutes: 8,
  summary: 'Bright and bouncy, in 4: C, F and G carry most of it.',
  mood: 'bright, bouncy, cheerful',
  text: [
    'Counted in 4, like sleigh bells trotting along. C carries most of it, F and G come in for the turns, and the chorus visits D7 on its way to G7.',
    'G7 is G with one extra note, F, on top. With easy chords you play G instead, and D7 becomes D (D F♯ A).',
  ],
  chords: ['C', 'F', 'G', 'G7', 'D7'],
  story: 'James Lord Pierpont wrote it in 1857 as “The One Horse Open Sleigh”, a winter sleigh-ride song rather than a Christmas one; it became “Jingle Bells” in 1859.',
  rhythms: [
    { styleId: 'pulse', note: 'bouncy' },
    { styleId: 'pop8', note: 'with drive' },
    { styleId: 'half', note: 'easy going' },
  ],
  row: ['C', 'F', 'C', 'G'],
  helpfulFirst: HELPFUL,
});

const XM_SILENT_NIGHT = carolLesson({
  id: 'xm-silent-night',
  song: 'carol-silent-night',
  title: 'Silent Night',
  level: 1,
  minutes: 8,
  summary: 'Calm and gentle, in 3: C, G7 and F.',
  mood: 'calm, tender, peaceful',
  text: [
    'Counted in 3 — one, two, three — like a slow lullaby. Just three chords: C for home, G7 to lean away and F for the warm middle part.',
    'Let each chord ring; there is no hurry in this one.',
  ],
  chords: ['C', 'G7', 'F'],
  story: 'Joseph Mohr wrote the words in 1816 and Franz Xaver Gruber the music; they first sang it on Christmas Eve 1818 in St Nicholas Church, Oberndorf, near Salzburg, with Mohr playing the guitar.',
  rhythms: [
    { styleId: 'arpeggio', note: 'flowing' },
    { styleId: 'waltz', note: 'gentle sway' },
    { styleId: 'whole', note: 'still and simple' },
  ],
  row: ['C', 'G', 'C', 'F', 'C'],
  helpfulFirst: HELPFUL,
});

const XM_HOUSETOP = carolLesson({
  id: 'xm-housetop',
  song: 'carol-housetop',
  title: 'Up on the Housetop',
  level: 1,
  minutes: 8,
  summary: 'Playful, in 4: C, F and G7 — with a few quick two-chord bars.',
  mood: 'playful, jolly',
  text: [
    'Counted in 4 and full of bounce. Watch for the quick bars where the chord changes halfway — F back to C, and G7 back to C. The chord strip shows them coming.',
  ],
  chords: ['C', 'F', 'G7'],
  story: 'Benjamin Hanby wrote the words and the music in about 1864 in New Paris, Ohio, and first published it as “Santa Claus”.',
  rhythms: [
    { styleId: 'pulse', note: 'jolly' },
    { styleId: 'pop8', note: 'lively' },
  ],
  row: ['C', 'F', 'C', 'G'],
  helpfulFirst: HELPFUL,
});

// ─── Unit 2: Carols in 3 ─────────────────────────────────────────────────────

const XM_WE_WISH = carolLesson({
  id: 'xm-we-wish',
  song: 'carol-we-wish',
  title: 'We Wish You a Merry Christmas',
  level: 2,
  minutes: 9,
  summary: 'A cheerful waltz in 3 with a chain of seventh chords.',
  mood: 'cheerful, merry',
  text: [
    'A merry waltz, counted in 3. D7 pulls to G7, E7 pulls to A minor, and F and G7 bring it home to C.',
  ],
  chords: ['C', 'F', 'D7', 'G7', 'E7', 'Am'],
  story: 'A traditional carol from England’s West Country — nobody knows who wrote it — made popular by Arthur Warrell’s 1935 arrangement for his singers in Bristol.',
  rhythms: [
    { styleId: 'waltz', note: 'merry waltz' },
    { styleId: 'arpeggio', note: 'flowing' },
  ],
  row: ['C', 'F', 'G', 'C'],
});

const XM_CHRISTMAS_TREE = carolLesson({
  id: 'xm-christmas-tree',
  song: 'carol-christmas-tree',
  title: 'O Christmas Tree',
  level: 2,
  minutes: 8,
  summary: 'Warm and stately, in 3: C, G7 and F.',
  mood: 'warm, stately',
  text: [
    'Counted in 3, slow and proud. C, G7 and F do all the work; the tune starts just before the first full bar, so your first chord comes as the singers land.',
  ],
  chords: ['C', 'G7', 'F'],
  story: 'Ernst Anschütz, a teacher and organist in Leipzig, wrote the Christmas words in 1824 to an old German folk tune.',
  rhythms: [
    { styleId: 'whole', note: 'stately' },
    { styleId: 'waltz', note: 'swaying' },
    { styleId: 'arpeggio', note: 'flowing' },
  ],
  row: ['C', 'G', 'C', 'F'],
});

// ─── Unit 3: Festive favourites ──────────────────────────────────────────────

const XM_DECK_HALLS = carolLesson({
  id: 'xm-deck-halls',
  song: 'carol-deck-halls',
  title: 'Deck the Halls',
  level: 2,
  minutes: 9,
  summary: 'Bright, in 4, with quick changes and a touch of A minor.',
  mood: 'festive, bright',
  text: [
    'Counted in 4 and full of quick changes. Most of it swings between C and G7; A minor and D7 add colour near the end.',
  ],
  chords: ['C', 'G7', 'Am', 'D7', 'G', 'F'],
  story: 'The tune is “Nos Galan”, an old Welsh New Year’s song; the Scottish writer Thomas Oliphant wrote the English words in 1862.',
  rhythms: [
    { styleId: 'pulse', note: 'festive' },
    { styleId: 'pop8', note: 'lively' },
  ],
  row: ['C', 'G', 'C', 'F'],
});

const XM_JOLLY_OLD = carolLesson({
  id: 'xm-jolly-old',
  song: 'carol-jolly-old',
  title: 'Jolly Old Saint Nicholas',
  level: 2,
  minutes: 8,
  summary: 'Gentle, in 4: C, G7, F and D minor.',
  mood: 'gentle, friendly',
  text: [
    'Counted in 4 at an easy walking pace. C and G7 carry most of it, F comes in for the warmer lines, and D minor slips in just before the end, leading to G7 and home.',
  ],
  chords: ['C', 'G7', 'F', 'Dm'],
  story: 'The words come from a poem by the American writer Emily Huntington Miller, printed in 1865; the tune is usually credited to James R. Murray (1874).',
  rhythms: [
    { styleId: 'pulse', note: 'walking pace' },
    { styleId: 'broken', note: 'soft' },
  ],
  row: ['C', 'G', 'C', 'F'],
});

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
    'Public-domain Christmas carols: meet each carol and its story, then play the chords while the app can hum the tune with you and show the words. Levels 1 and 2 use easy chords, so you can start on any carol.',
  icon: 'carol',
  season: { from: '11-15', to: '01-06' },
  units: [
    {
      id: 'xm-first',
      title: 'First carols',
      summary: 'Favourite carols with mostly C, F and G — easy chords at levels 1 and 2.',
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
