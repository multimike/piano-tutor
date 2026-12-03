/**
 * Course: Chord loops (`chord-loops`, prefix `cl-`).
 * Ten famous chord loops (the PROGRESSIONS of core/curriculum), each met in a rhythm the learner already
 * knows from Rhythm & Accompaniment Patterns, with new keys arriving along the way. It replaces the old
 * Learning path and keeps its ladder: one new thing at a time —
 *  - a new loop is always met first in a rhythm already learned (in this course or in rp-);
 *  - a new rhythm or a new key always arrives on a loop already learned (a later step of the lesson).
 *
 * Keys follow the old path: C (white keys), then G (F♯), D♭ (mostly black keys), F (B♭), D minor (the
 * relative minor of F: same B♭, plus the raised leading tone C♯ in the A chord), D (F♯ and C♯), B♭.
 * Minor numerals count from the minor home chord (i – VII – VI – V, V major), like progressionLibrary.
 *
 * Lesson shape: r1 read (what makes the loop sound the way it does, chord numbers, chord chips, a
 * "Hear it" groove), a play step on the loop's chords, practice right hand (Wait for me), then both hands
 * with the band (Play along). Where a lesson adds a new rhythm or key, a second read step introduces it
 * and the practice steps repeat for it. Rhythm descriptions match the style cells in core/patterns.ts.
 *
 * Chord charts only: no melodies, no lyrics, no song titles. Charts are written as numerals locally
 * (content files import only ../types).
 *
 * Chord spellings (checked): G = G B D · D = D F♯ A · Em = E G B · D♭ = D♭ F A♭ · G♭ = G♭ B♭ D♭ ·
 * A♭ = A♭ C E♭ · B♭m = B♭ D♭ F · B♭ = B♭ D F · A = A C♯ E · Bm = B D F♯ · Cm7 = C E♭ G B♭ ·
 * F7 = F A C E♭ · B♭maj7 = B♭ D F A · B♭7 = B♭ D F A♭ · E♭7 = E♭ G B♭ D♭.
 *
 * Ids are forever (see docs/COURSES.md). Content files import only ../types, type-only.
 */
import type { ChartSpec, Course, GeneratedQuiz, Lesson, PlaySpec, PracticeGoal, PracticeStep, QuizSpec, RecapCard, SoundSpec, Step } from '../types';

// ─── Loops ──────────────────────────────────────────────────────────────────

type LoopId =
  | 'pop-axis' | 'sad-axis' | 'lift' | 'doo-wop' | 'folk'
  | 'plagal-soul' | 'canon' | 'minor-fall' | 'jazz-251' | 'blues';

/** The numerals of each loop, as in core/curriculum PROGRESSIONS. */
const NUMERALS: Record<LoopId, string[]> = {
  'pop-axis': ['I', 'V', 'vi', 'IV'],
  'sad-axis': ['vi', 'IV', 'I', 'V'],
  lift: ['I', 'IV', 'V', 'vi'],
  'doo-wop': ['I', 'vi', 'IV', 'V'],
  folk: ['I', 'IV', 'I', 'V'],
  'plagal-soul': ['I', 'IV', 'iv', 'I'],
  canon: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'],
  'minor-fall': ['i', 'VII', 'VI', 'V'],
  'jazz-251': ['ii7', 'V7', 'Imaj7', 'Imaj7'],
  blues: ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'],
};

function loop(id: LoopId, key: Extract<ChartSpec, { from: 'numerals' }>['key'], extra: { minor?: boolean; waltz?: boolean } = {}): ChartSpec {
  return {
    from: 'numerals',
    numerals: NUMERALS[id],
    key,
    ...(extra.minor ? { mode: 'minor' as const } : {}),
    ...(extra.waltz ? { beatsPerBar: 3 as const } : {}),
  };
}

const POP_C = loop('pop-axis', 'C');
const SAD_C = loop('sad-axis', 'C');
const LIFT_C = loop('lift', 'C');
const DOO_WOP_C = loop('doo-wop', 'C');
const DOO_WOP_C3 = loop('doo-wop', 'C', { waltz: true });
const FOLK_C3 = loop('folk', 'C', { waltz: true });
const FOLK_G3 = loop('folk', 'G', { waltz: true });
const FOLK_G = loop('folk', 'G');
const POP_G = loop('pop-axis', 'G');
const LIFT_G = loop('lift', 'G');
const LIFT_DB = loop('lift', 'Db');
const SOUL_F = loop('plagal-soul', 'F');
const CANON_F = loop('canon', 'F');
const MINOR_FALL_D = loop('minor-fall', 'D', { minor: true });
const POP_D = loop('pop-axis', 'D');
const JAZZ_BB = loop('jazz-251', 'Bb');
const BLUES_BB = loop('blues', 'Bb');

// ─── Small builders (data only) ─────────────────────────────────────────────

const WAIT: PracticeGoal = { accuracy: 0.8, mode: 'wait' };
const ALONG: PracticeGoal = { accuracy: 0.75, mode: 'playalong', minTempo: 0.6 };

function practice(
  id: string,
  title: string,
  text: string,
  chart: ChartSpec,
  styleId: string,
  hands: PracticeStep['hands'],
  goal: PracticeGoal,
  extra: Partial<Pick<PracticeStep, 'optional' | 'simplify' | 'lhSimple' | 'listenFirst'>> = {},
): PracticeStep {
  return { id, kind: 'practice', title, text, chart, styleId, hands, goal, ...extra };
}

function groove(chart: ChartSpec, styleId: string, bars = 4): SoundSpec {
  return { kind: 'groove', chart, styleId, bars };
}

function chordsSound(chords: string[]): SoundSpec {
  return { kind: 'chords', chords };
}

function playStep(id: string, title: string, play: PlaySpec): Step {
  return { id, kind: 'play', title, play };
}

/** Play a row of chords in order. */
function chordRow(prompt: string, chords: string[], hints: string[], success?: string): PlaySpec {
  return {
    prompt,
    target: { kind: 'sequence', items: chords.map((chord) => ({ chord })) },
    show: 'hint',
    hints,
    sound: chordsSound(chords),
    ...(success ? { success } : {}),
  };
}

function quizStep(id: string, title: string, spec: QuizSpec): Step {
  return { id, kind: 'quiz', title, quiz: { type: 'fixed', spec } };
}

function quizCard(id: string, quiz: QuizSpec): RecapCard {
  return { id, kind: 'quiz', quiz };
}

/** A recap card or check item: play these chords in order, no lights. */
function rowCard(id: string, prompt: string, chords: string[]): RecapCard {
  return { id, kind: 'play', play: { prompt, target: { kind: 'sequence', items: chords.map((chord) => ({ chord })) }, show: 'none' } };
}

function chordCard(id: string, prompt: string, chord: string): RecapCard {
  return { id, kind: 'play', play: { prompt, target: { kind: 'chord', chord }, show: 'none' } };
}

/** "Name that loop" by ear: the loop plays with the band; options are loop names. */
function whichLoop(sound: SoundSpec, options: string[], explain: string): QuizSpec {
  return { question: 'Listen: which chord loop is this?', options, answer: 0, explain, sound };
}

const C_MAJOR_FUNCTIONS: GeneratedQuiz = { gen: 'chord-function', key: 'C', numerals: ['I', 'IV', 'V', 'vi'] };

// ─── Unit 1: First loops (all in C, all white keys) ─────────────────────────

const POP_AXIS_NUMBERS: QuizSpec = {
  question: 'The Pop Axis in chord numbers is…',
  options: ['I – V – vi – IV', 'I – IV – V – vi', 'vi – IV – I – V'],
  answer: 0,
  explain: 'In C it is C – G – A minor – F: I, V, vi and IV.',
};

const CL_POP_AXIS: Lesson = {
  id: 'cl-pop-axis',
  title: 'The Pop Axis',
  level: 1,
  minutes: 8,
  summary: 'Four chords behind countless pop songs: C, G, A minor and F.',
  achievement: 'You can play the Pop Axis with a band.',
  helpfulFirst: ['fs-f-g-am'],
  steps: [
    {
      id: 'hook',
      kind: 'quiz',
      title: 'Find the dark chord',
      quiz: {
        type: 'fixed',
        spec: {
          question: 'This loop goes round four chords, and one of them sounds darker. Listen, then tap ▶ on each answer to hear it after C. Which one is the dark one?',
          options: ['G', 'A minor', 'F'],
          answer: 1,
          explain: 'A minor is the only minor chord. C, G, A minor, F is the Pop Axis, the loop behind countless pop songs.',
          sound: groove(POP_C, 'pulse'),
          optionSounds: [chordsSound(['C', 'G']), chordsSound(['C', 'Am']), chordsSound(['C', 'F'])],
          hook: true,
        },
      },
    },
    playStep('ticks', 'Get all four ticks', {
      prompt: 'Home on C, away to G, dark A minor, then F leads back. Play them in order.',
      target: { kind: 'sequence', items: ['C', 'G', 'Am', 'F'].map((chord) => ({ chord })) },
      chips: ['C', 'G', 'Am', 'F'],
      show: 'hint',
      hints: ['C E G, then slide your hand down a little: B D G', 'A C E, then keep your thumb on C: C F A'],
      success: "That's the loop under your fingers.",
    }),
    playStep('ring', 'Let each chord ring', {
      prompt: 'Round once more. Hold each chord while you count to 4, then move on.',
      target: { kind: 'sequence', items: ['C', 'G', 'Am', 'F'].map((chord) => ({ chord })) },
      length: { kind: 'held', ms: 1500 },
      show: 'hint',
      hints: ['Press, then count 1 2 3 4 before you let go', 'Same four chords: C, G, A minor, F'],
      success: 'Lovely and smooth.',
    }),
    {
      id: 'order',
      kind: 'quiz',
      title: 'Put the loop in order',
      quiz: {
        type: 'order',
        order: {
          question: 'Listen to the loop, then tap the chords into the order you hear.',
          chords: ['C', 'G', 'Am', 'F'],
          sound: groove(POP_C, 'pulse'),
          explain: 'Home, away, dark, back. Count up the white keys from C — C is 1, G is 5, A is 6, F is 4 — and you get I – V – vi – IV (a small vi means minor).',
        },
      },
    },
    practice('rehearsal', 'Join the band', 'The band waits for you. Press on every count, 1 2 3 4, soft and bouncy.', POP_C, 'pulse', 'right', WAIT, { listenFirst: true }),
    practice('gig', 'The gig', 'Your turn to shine: only the chord changes light up now. Missed one? Just catch the next.', POP_C, 'pulse', 'right', { ...ALONG, minGuideLevel: 1 }),
    practice('encore', 'Add your left hand', 'With a piano: one low note on count 1 in your left hand, the right hand as before. On the computer keys the band plays the left hand for you.', POP_C, 'pulse', 'both', { ...ALONG, minGuideLevel: 1 }, { optional: true, lhSimple: true }),
  ],
  recap: [
    rowCard('play-pop-axis', 'Play the Pop Axis in C: C, G, A minor, F.', ['C', 'G', 'Am', 'F']),
    quizCard('pop-axis-numbers', POP_AXIS_NUMBERS),
  ],
};
const SAD_AXIS_START: QuizSpec = {
  question: 'The Sad Axis loop starts on…',
  options: ['vi, the minor chord', 'I, the home chord', 'V'],
  answer: 0,
  explain: 'vi – IV – I – V: in C it starts on A minor, which gives it a wistful feel.',
};

const CL_SAD_AXIS: Lesson = {
  id: 'cl-sad-axis',
  title: 'The Sad Axis',
  level: 1,
  minutes: 7,
  summary: 'The Pop Axis chords started on A minor: wistful instead of bright.',
  helpfulFirst: ['rp-pulse'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Start on the minor chord',
      text: [
        'Take the four Pop Axis chords and start the loop on A minor instead: A minor, F, C, G. Nothing new for your hands, yet the whole loop turns wistful.',
        'Where a loop starts tells your ear where home is. Start on the minor chord and home sounds a little sad. In numbers it is vi – IV – I – V.',
      ],
      chords: ['Am', 'F', 'C', 'G'],
      sound: groove(SAD_C, 'pulse'),
      refs: [{ label: 'Hear the Pop Axis', sound: groove(POP_C, 'pulse') }],
    },
    playStep('p1', 'The four chords', chordRow(
      'Play the Sad Axis: A minor, F, C, then G.',
      ['Am', 'F', 'C', 'G'],
      ['A C E, then C F A', 'Then C E G, then B D G'],
    )),
    quizStep('q1', 'Quick question', SAD_AXIS_START),
    practice('pr1', 'Right hand', 'Right hand only, the Ballad pulse: a chord on every count, a little stronger on 1.', SAD_C, 'pulse', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Listen for the minor chord at the start of every round.', SAD_C, 'pulse', 'both', ALONG, { lhSimple: true }),
  ],
  recap: [
    rowCard('play-sad-axis', 'Play the Sad Axis in C: A minor, F, C, G.', ['Am', 'F', 'C', 'G']),
    quizCard('sad-axis-start', SAD_AXIS_START),
  ],
};

const LIFT_LANDS: QuizSpec = {
  question: 'The Lift climbs I – IV – V, then lands on…',
  options: ['vi, the minor chord', 'I, the home chord', 'IV'],
  answer: 0,
  explain: 'Instead of going home it lands on vi (A minor in C), so the song keeps rising.',
};

const CL_LIFT: Lesson = {
  id: 'cl-lift',
  title: 'The Lift',
  level: 1,
  minutes: 8,
  summary: 'Climb C, F, G and land on A minor instead of going home.',
  helpfulFirst: ['rp-pulse'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Climb, then land',
      text: [
        'The Lift climbs C, F, G, each chord a step further from home, then lands on A minor instead of going back to C. In numbers: I – IV – V – vi.',
        'That surprise landing keeps the music rising instead of settling. Big modern ballads love it.',
      ],
      chords: ['C', 'F', 'G', 'Am'],
      sound: groove(LIFT_C, 'pulse'),
    },
    playStep('p1', 'The four chords', chordRow(
      'Play the Lift: C, F, G, then A minor.',
      ['C', 'F', 'G', 'Am'],
      ['C E G, then C F A', 'Then B D G, then A C E'],
    )),
    { id: 'd1', kind: 'quiz', title: 'Which chord?', quiz: { type: 'drill', gen: C_MAJOR_FUNCTIONS, count: 4, pass: 3 } },
    practice('pr1', 'Right hand', 'Right hand only, the Ballad pulse. Four even chords in every bar.', LIFT_C, 'pulse', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Feel the loop climb, then land on A minor.', LIFT_C, 'pulse', 'both', ALONG, { lhSimple: true }),
  ],
  recap: [
    rowCard('play-lift', 'Play the Lift in C: C, F, G, A minor.', ['C', 'F', 'G', 'Am']),
    { id: 'which-chord', kind: 'drill', gen: C_MAJOR_FUNCTIONS },
    quizCard('lift-lands', LIFT_LANDS),
  ],
};

const DOO_WOP_NUMBERS: QuizSpec = {
  question: 'The doo-wop loop in chord numbers is…',
  options: ['I – vi – IV – V', 'I – V – vi – IV', 'I – IV – I – V'],
  answer: 0,
  explain: 'In C it is C – A minor – F – G: I, vi, IV and V.',
};

const CL_DOO_WOP: Lesson = {
  id: 'cl-doo-wop',
  title: 'Doo-wop',
  level: 1,
  minutes: 10,
  summary: 'The classic 1950s loop, then the same chords broken up.',
  helpfulFirst: ['rp-broken'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'The fifties loop',
      text: [
        'C, A minor, F, G: the classic 1950s loop, nicknamed doo-wop after the singing groups that loved it. Sweet and a little nostalgic. In numbers: I – vi – IV – V.',
        'G at the end is the chord that most wants to go home, so every time round it pulls you straight back to C.',
      ],
      chords: ['C', 'Am', 'F', 'G'],
      sound: groove(DOO_WOP_C, 'pulse'),
    },
    playStep('p1', 'The four chords', chordRow(
      'Play the doo-wop loop: C, A minor, F, then G.',
      ['C', 'Am', 'F', 'G'],
      ['C E G, then A C E', 'Then C F A, then B D G'],
    )),
    practice('pr1', 'Ballad pulse', 'Right hand only, the Ballad pulse: a chord on every count.', DOO_WOP_C, 'pulse', 'right', WAIT),
    {
      id: 'r2',
      kind: 'read',
      title: 'Break it up',
      text: [
        'Now keep the chords and change the rhythm. With Broken chords your right hand plays each chord one note at a time: bottom, middle, top, middle, two notes per count.',
        "Your left hand plays the chord's letter on count 1 and holds it.",
      ],
      sound: groove(DOO_WOP_C, 'broken', 2),
    },
    practice('pr2', 'Broken chords', 'Right hand only. Each lit key is the next single note; keep the notes even.', DOO_WOP_C, 'broken', 'right', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band. The left hand only moves when the chord changes.', DOO_WOP_C, 'broken', 'both', ALONG, { lhSimple: true }),
  ],
  recap: [
    rowCard('play-doo-wop', 'Play the doo-wop loop in C: C, A minor, F, G.', ['C', 'Am', 'F', 'G']),
    quizCard('doo-wop-numbers', DOO_WOP_NUMBERS),
    quizCard('which-loop', whichLoop(groove(DOO_WOP_C, 'broken'), ['Doo-wop', 'The Pop Axis', 'The Lift'], 'C, A minor, F, G: the doo-wop loop.')),
  ],
};

// ─── Unit 2: New keys and rhythms ───────────────────────────────────────────

const WALTZ_COUNTS: QuizSpec = {
  question: 'In a waltz, each bar has…',
  options: ['3 counts: oom-pah-pah', '4 counts', '2 counts'],
  answer: 0,
  explain: 'A waltz counts 1 2 3: the left hand on 1, the right hand on 2 and 3.',
};

const CL_DOO_WOP_WALTZ: Lesson = {
  id: 'cl-doo-wop-waltz',
  title: 'Doo-wop in three',
  level: 2,
  minutes: 7,
  summary: 'The doo-wop loop as a slow, swaying waltz.',
  helpfulFirst: ['rp-waltz'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Sway in three',
      text: [
        'Doo-wop sounds lovely as a slow waltz. The chords stay C, A minor, F, G, but now you count 1 2 3 in every bar.',
        "Oom-pah-pah: the left hand plays the chord's letter on 1, the right hand plays the chord on 2 and 3. Let it sway.",
      ],
      chords: ['C', 'Am', 'F', 'G'],
      sound: groove(DOO_WOP_C3, 'waltz'),
    },
    practice('pr1', 'Right hand', 'Right hand only: the "pah-pah" on counts 2 and 3. The band plays the "oom".', DOO_WOP_C3, 'waltz', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band: oom-pah-pah.', DOO_WOP_C3, 'waltz', 'both', ALONG),
    quizStep('q1', 'Quick question', WALTZ_COUNTS),
  ],
  recap: [
    quizCard('which-loop', whichLoop(groove(DOO_WOP_C3, 'waltz'), ['Doo-wop', 'The Sad Axis', 'The Lift'], 'C, A minor, F, G in three: the doo-wop loop as a waltz.')),
    quizCard('waltz-counts', WALTZ_COUNTS),
  ],
};

const FOLK_ENDS: QuizSpec = {
  question: 'The folk loop I – IV – I – V ends on V. How does that ending feel?',
  options: ['Like a question, waiting to go on', 'Like a full stop'],
  answer: 0,
  explain: 'V wants to go home to I, so ending on it asks the loop to go round again.',
};

const CL_FOLK: Lesson = {
  id: 'cl-folk',
  title: 'Campfire folk',
  level: 2,
  minutes: 7,
  summary: 'Only three chords: C, F, C, G in the waltz rhythm.',
  helpfulFirst: ['rp-waltz'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Home, away, home, question',
      text: [
        'C, F, C, G: home, away, home, and a question. Only three chords, and the oldest trick in folk and country music. In numbers: I – IV – I – V.',
        'Ending on G leaves the question open, so the loop asks to go round again. Play it in the waltz rhythm you just learned.',
      ],
      chords: ['C', 'F', 'G'],
      sound: groove(FOLK_C3, 'waltz'),
    },
    playStep('p1', 'The four chords', chordRow(
      'Play the folk loop: C, F, C, then G.',
      ['C', 'F', 'C', 'G'],
      ['C E G, then C F A', 'Back to C E G, then B D G'],
    )),
    practice('pr1', 'Right hand', 'Right hand only: the chord on counts 2 and 3 of every bar.', FOLK_C3, 'waltz', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Nice and relaxed: oom-pah-pah.', FOLK_C3, 'waltz', 'both', ALONG),
    quizStep('q1', 'Quick question', FOLK_ENDS),
  ],
  recap: [
    rowCard('play-folk', 'Play the folk loop in C: C, F, C, G.', ['C', 'F', 'C', 'G']),
    quizCard('folk-ends', FOLK_ENDS),
  ],
};

const FOLK_IN_G: QuizSpec = {
  question: 'The folk loop I – IV – I – V in G major is…',
  options: ['G – C – G – D', 'C – F – C – G', 'G – D – G – C'],
  answer: 0,
  explain: 'In G major, I is G, IV is C and V is D.',
};

const CL_FOLK_G: Lesson = {
  id: 'cl-folk-g',
  title: 'Hello, G major',
  level: 2,
  minutes: 10,
  summary: 'Move the folk loop to G, then drive it with even 8ths.',
  helpfulFirst: ['th-g-f-major', 'rp-pop8'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Move it to G',
      text: [
        'A loop written in numbers works in any key. Move I – IV – I – V to G major and it becomes G, C, G, D.',
        'G major has one black key, F♯. It turns up in the D chord: D, F♯ and A.',
      ],
      chords: ['G', 'C', 'D'],
      diagram: { from: 'C4', to: 'B4', keys: [{ note: 'D4', label: 'D' }, { note: 'F#4', label: 'F♯' }, { note: 'A4', label: 'A' }] },
      sound: groove(FOLK_G3, 'waltz'),
    },
    playStep('p1', 'The D chord', {
      prompt: 'Play a D chord: D, F♯ and A.',
      target: { kind: 'chord', chord: 'D' },
      show: 'hint',
      hints: ['F♯ is the black key just right of F', 'D, F♯ and A'],
      sound: chordsSound(['D']),
      success: 'That is D, with its F♯.',
    }),
    playStep('p2', 'The loop in G', chordRow('Play the folk loop in G: G, C, G, then D.', ['G', 'C', 'G', 'D'], ['G B D, then C E G', 'Back to G B D, then D F♯ A'])),
    practice('pr1', 'Waltz in G', 'Right hand only, in the waltz rhythm: the chord on 2 and 3.', FOLK_G3, 'waltz', 'right', WAIT),
    {
      id: 'r2',
      kind: 'read',
      title: 'Eighth-note drive',
      text: [
        'Same chords, new rhythm: Pop drive, back in 4 counts. The right hand plays the chord twice per count, "1 & 2 & 3 & 4 &", with the counts a little stronger.',
        'The left hand plays an octave on count 1 and again on count 3. Feel the loop start to move.',
      ],
      sound: groove(FOLK_G, 'pop8', 2),
    },
    practice('pr2', 'Pop drive', 'Right hand only: eight even chords per bar. Small, light movements from the wrist.', FOLK_G, 'pop8', 'right', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band: left hand on 1 and 3.', FOLK_G, 'pop8', 'both', ALONG),
  ],
  recap: [
    chordCard('play-d', 'Play a D chord.', 'D'),
    quizCard('folk-in-g', FOLK_IN_G),
  ],
};

const PUSH_EARLY: QuizSpec = {
  question: 'In the Ballad push, the next chord arrives…',
  options: ['a little early, on the "&" of 4', 'exactly on count 1', 'on count 3'],
  answer: 0,
  explain: 'The push brings the next chord in early and holds it over the bar line.',
};

const POP_IN_G: QuizSpec = {
  question: 'The Pop Axis (I – V – vi – IV) in G major is…',
  options: ['G – D – E minor – C', 'G – C – D – E minor', 'C – G – A minor – F'],
  answer: 0,
  explain: 'In G major, I is G, V is D, vi is E minor and IV is C.',
};

const CL_POP_AXIS_G: Lesson = {
  id: 'cl-pop-axis-g',
  title: 'Your first loop, upgraded',
  level: 2,
  minutes: 10,
  summary: 'The Pop Axis in G with Pop drive, then the ballad push.',
  helpfulFirst: ['rp-pop8', 'rp-push'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'The Pop Axis in G',
      text: [
        'Your very first loop, I – V – vi – IV, moved to G major: G, D, E minor, C. Play it with Pop drive and it starts to sound like a band.',
      ],
      chords: ['G', 'D', 'Em', 'C'],
      sound: groove(POP_G, 'pop8'),
    },
    playStep('p1', 'The four chords', chordRow('Play the Pop Axis in G: G, D, E minor, then C.', ['G', 'D', 'Em', 'C'], ['G B D, then D F♯ A', 'Then E G B, then C E G'])),
    practice('pr1', 'Pop drive', 'Right hand only: even 8th-note chords, two per count.', POP_G, 'pop8', 'right', WAIT),
    {
      id: 'r2',
      kind: 'read',
      title: 'The ballad push',
      text: [
        'Now a new rhythm on a loop you know: the Ballad push. The right hand plays on counts 1, 2 and 3. Then the next chord comes a little early, on the "&" of 4, and is held over the bar line.',
        "The left hand plays an octave on 1 and the chord's fifth on 3. That early chord is what makes ballads feel so emotional.",
      ],
      sound: groove(POP_G, 'ballad-push', 2),
    },
    practice('pr2', 'Ballad push', 'Right hand only. After count 3, get ready: the next chord lights up early, on the "&" of 4.', POP_G, 'ballad-push', 'right', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band. Feel the push lean into the next bar.', POP_G, 'ballad-push', 'both', ALONG),
    quizStep('q1', 'Quick question', PUSH_EARLY),
  ],
  recap: [
    rowCard('play-pop-axis-g', 'Play the Pop Axis in G: G, D, E minor, C.', ['G', 'D', 'Em', 'C']),
    quizCard('pop-axis-in-g', POP_IN_G),
    quizCard('push-early', PUSH_EARLY),
  ],
};

const LIFT_IN_DB: QuizSpec = {
  question: 'The Lift (I – IV – V – vi) in D♭ major is…',
  options: ['D♭ – G♭ – A♭ – B♭ minor', 'D♭ – A♭ – B♭ minor – G♭', 'G – C – D – E minor'],
  answer: 0,
  explain: 'In D♭ major, I is D♭, IV is G♭, V is A♭ and vi is B♭ minor.',
};

const CL_LIFT_DB: Lesson = {
  id: 'cl-lift-db',
  title: 'Black-key ballad',
  level: 2,
  minutes: 10,
  summary: 'The Lift with the ballad push in G, then moved to D♭ major.',
  helpfulFirst: ['rp-push', 'th-sharps-flats'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'The Lift in G',
      text: [
        'First the Lift in G major: G, C, D, E minor (I – IV – V – vi), with the Ballad push. You know the loop and the rhythm already. Now put them together.',
      ],
      chords: ['G', 'C', 'D', 'Em'],
      sound: groove(LIFT_G, 'ballad-push'),
    },
    practice('pr1', 'The Lift in G', 'Right hand only, the Ballad push: counts 1, 2, 3, then the next chord early.', LIFT_G, 'ballad-push', 'right', WAIT),
    {
      id: 'r2',
      kind: 'read',
      title: 'Move it to D♭',
      text: [
        'Now move the Lift to D♭ major: D♭, G♭, A♭ and B♭ minor. Mostly black keys, but every chord is still built the play-one-skip-one way. Only the keys under your fingers look different.',
        'D♭ is D♭ F A♭. G♭ is G♭ B♭ D♭. A♭ is A♭ C E♭. B♭ minor is B♭ D♭ F.',
      ],
      chords: ['Db', 'Gb', 'Ab', 'Bbm'],
      sound: groove(LIFT_DB, 'ballad-push'),
      refs: [{ label: 'Hear the chords', sound: chordsSound(['Db', 'Gb', 'Ab', 'Bbm']) }],
    },
    playStep('p1', 'D♭', {
      prompt: 'Play a D♭ chord: D♭, F and A♭.',
      target: { kind: 'chord', chord: 'Db' },
      show: 'hint',
      hints: ['D♭ is the black key just left of D', 'D♭, F and A♭: two black keys with a white one between'],
      sound: chordsSound(['Db']),
    }),
    playStep('p2', 'The loop in D♭', chordRow(
      'Play the Lift in D♭: D♭, G♭, A♭, then B♭ minor.',
      ['Db', 'Gb', 'Ab', 'Bbm'],
      ['D♭ F A♭, then G♭ B♭ D♭', 'Then A♭ C E♭, then B♭ D♭ F'],
    )),
    practice('pr2', 'Right hand in D♭', 'Right hand only, in D♭. Take your time: Wait for me waits for every chord.', LIFT_DB, 'ballad-push', 'right', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band, in D♭. Lean into each pushed chord.', LIFT_DB, 'ballad-push', 'both', ALONG),
  ],
  recap: [
    chordCard('play-gb', 'Play a G♭ chord.', 'Gb'),
    quizCard('lift-in-db', LIFT_IN_DB),
  ],
};

// ─── Unit 3: Soul, canon and minor ──────────────────────────────────────────

const SOUL_MOVE: QuizSpec = {
  question: 'In the Soul amen in F, IV turns into iv. Which note moves?',
  options: ['D slips down to D♭', 'F moves up to G♭', 'B♭ moves up to B'],
  answer: 0,
  explain: 'B♭ D F becomes B♭ D♭ F: one note slips down and the chord turns minor.',
};

const CL_SOUL_AMEN: Lesson = {
  id: 'cl-soul-amen',
  title: 'Soul amen',
  level: 2,
  minutes: 10,
  summary: 'F, B♭, B♭ minor, F: one note slips down for a warm soul sound.',
  helpfulFirst: ['th-g-f-major', 'rp-arpeggio'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'One note slips',
      text: [
        'F, B♭, B♭ minor, F. In numbers I – IV – iv – I: the IV chord turns minor for a moment, then melts back home. That warm "amen" sound is a favourite in soul and gospel.',
        'Only one note moves: B♭ D F becomes B♭ D♭ F. The loop is in F major, whose one black key is B♭.',
      ],
      chords: ['F', 'Bb', 'Bbm'],
      sound: groove(SOUL_F, 'ballad-push'),
      refs: [{ label: 'Hear B♭ to B♭ minor', sound: chordsSound(['Bb', 'Bbm']) }],
    },
    playStep('p1', 'Slip down', chordRow(
      'Play B♭, then let D slip down to D♭: B♭ minor.',
      ['Bb', 'Bbm'],
      ['B♭ D F', 'Keep B♭ and F, move D down one key to D♭'],
      'One note, a whole new colour.',
    )),
    practice('pr1', 'Ballad push', 'Right hand only, the Ballad push you know: counts 1, 2, 3, then the next chord early.', SOUL_F, 'ballad-push', 'right', WAIT),
    {
      id: 'r2',
      kind: 'read',
      title: 'Roll it out',
      text: [
        'Now a new rhythm on the soul loop: the Flowing arpeggio. The left hand plays root, fifth and the root an octave up. The right hand carries on, up the chord and back down.',
        'Every note keeps ringing to the end of the bar. Smooth and even wins: no rush.',
      ],
      sound: groove(SOUL_F, 'arpeggio', 2),
    },
    practice('pr2', 'Right hand', 'Right hand only: your five notes come after the left hand\'s three. The band plays the left hand.', SOUL_F, 'arpeggio', 'right', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band. Aim for one smooth, unbroken line.', SOUL_F, 'arpeggio', 'both', ALONG),
  ],
  recap: [
    chordCard('play-bbm', 'Play a B♭ minor chord.', 'Bbm'),
    quizCard('soul-move', SOUL_MOVE),
  ],
};

const CANON_PAIRS: QuizSpec = {
  question: 'In F major, the Canon begins F – C, then…',
  options: ['D minor – A minor', 'G – C', 'A minor – E minor'],
  answer: 0,
  explain: 'F – C – D minor – A minor – B♭ – F – B♭ – C: each pair starts lower than the last.',
};

const CL_CANON: Lesson = {
  id: 'cl-canon',
  title: 'The Canon',
  level: 2,
  minutes: 10,
  summary: 'Eight chords that walk gracefully downhill.',
  helpfulFirst: ['rp-arpeggio'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Eight chords downhill',
      text: [
        'The Canon goes back more than 300 years, to the Baroque era, and is still heard everywhere from weddings to pop. In F major it is eight chords long: F, C, D minor, A minor, B♭, F, B♭, C.',
        'Listen in pairs: F and C, then D minor and A minor, then B♭ and F. Each pair starts lower than the last, so the loop walks gently downhill before B♭ and C turn for home.',
        'In numbers: I – V – vi – iii – IV – I – IV – V.',
      ],
      chords: ['F', 'C', 'Dm', 'Am', 'Bb'],
      sound: groove(CANON_F, 'arpeggio', 8),
    },
    playStep('p1', 'First half', chordRow('Play the first half: F, C, D minor, A minor.', ['F', 'C', 'Dm', 'Am'], ['F A C, then C E G', 'Then D F A, then A C E'])),
    playStep('p2', 'Second half', chordRow('Play the second half: B♭, F, B♭, C.', ['Bb', 'F', 'Bb', 'C'], ['B♭ D F, then F A C', 'Then B♭ D F again, then C E G'])),
    practice('pr1', 'Right hand', 'Right hand only, the Flowing arpeggio. Your longest loop yet: eight bars.', CANON_F, 'arpeggio', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Let the line flow from one hand into the other.', CANON_F, 'arpeggio', 'both', ALONG),
    quizStep('q1', 'Quick question', CANON_PAIRS),
  ],
  recap: [
    rowCard('play-canon-start', 'Play the start of the Canon in F: F, C, D minor, A minor.', ['F', 'C', 'Dm', 'Am']),
    quizCard('canon-pairs', CANON_PAIRS),
  ],
};

const MINOR_SHARP: QuizSpec = {
  question: 'In D minor, the A chord at the end of the Minor Fall has which black key?',
  options: ['C♯', 'B♭', 'F♯'],
  answer: 0,
  explain: 'It is A major, A C♯ E. The C♯ pulls you back up to D.',
};

const CL_MINOR_FALL: Lesson = {
  id: 'cl-minor-fall',
  title: 'Into the minor',
  level: 3,
  minutes: 10,
  summary: 'D minor, C, B♭, A: a dramatic fall in a minor key, then an off-beat groove.',
  helpfulFirst: ['th-relative-minor', 'rp-reggae'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'A minor key',
      text: [
        'D minor, C, B♭, A: the roots fall one step at a time, D, C, B♭, A. Dramatic and dark: think flamenco guitar and spy films.',
        'D minor uses the notes of F major, so B♭ is still the black key. One new one: the A chord is major, A C♯ E, and that C♯ pulls you straight back to D minor.',
        'In a minor key the numbers count from the minor home chord: i – VII – VI – V.',
      ],
      chords: ['Dm', 'C', 'Bb', 'A'],
      diagram: { from: 'A4', to: 'G5', keys: [{ note: 'A4', label: 'A' }, { note: 'C#5', label: 'C♯' }, { note: 'E5', label: 'E' }] },
      sound: groove(MINOR_FALL_D, 'arpeggio'),
    },
    playStep('p1', 'A major', {
      prompt: 'Play an A major chord: A, C♯ and E.',
      target: { kind: 'chord', chord: 'A' },
      show: 'hint',
      hints: ['C♯ is the black key just right of C', 'A, C♯ and E'],
      sound: chordsSound(['A', 'Dm']),
    }),
    playStep('p2', 'The fall', chordRow('Play the Minor Fall in D minor: D minor, C, B♭, then A.', ['Dm', 'C', 'Bb', 'A'], ['D F A, then C E G', 'Then B♭ D F, then A C♯ E'])),
    practice('pr1', 'Flowing arpeggio', 'Right hand only, the Flowing arpeggio you know. Listen to the C♯ in the last bar.', MINOR_FALL_D, 'arpeggio', 'right', WAIT),
    {
      id: 'r2',
      kind: 'read',
      title: 'Off-beat groove',
      text: [
        'Same minor chords, new rhythm: the Reggae skank. The right hand plays short, crisp chords on counts 2 and 4. Press and let go quickly.',
        'The left hand plays the root on counts 1 and 3. Let the bass fill the space.',
      ],
      sound: groove(MINOR_FALL_D, 'reggae', 2),
    },
    practice('pr2', 'Reggae skank', 'Right hand only: short chords on 2 and 4. Let go quickly, as if the keys were hot.', MINOR_FALL_D, 'reggae', 'right', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band: bass, chord, bass, chord.', MINOR_FALL_D, 'reggae', 'both', ALONG),
  ],
  recap: [
    chordCard('play-a', 'Play an A major chord.', 'A'),
    quizCard('minor-sharp', MINOR_SHARP),
  ],
};

// ─── Unit 4: Swing, jazz and blues ──────────────────────────────────────────

const POP_IN_D: QuizSpec = {
  question: 'The Pop Axis (I – V – vi – IV) in D major is…',
  options: ['D – A – B minor – G', 'D – G – A – B minor', 'D – A – E minor – G'],
  answer: 0,
  explain: 'In D major, I is D, V is A, vi is B minor and IV is G.',
};

const CL_SUNNY_D: Lesson = {
  id: 'cl-sunny-d',
  title: 'Sunny D major',
  level: 3,
  minutes: 10,
  summary: 'The Pop Axis in D major with the reggae skank, then swung.',
  helpfulFirst: ['th-circle', 'rp-swing'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Two sharps',
      text: [
        'An old friend in a new key: the Pop Axis in D major is D, A, B minor, G. D major has two black keys: F♯ is new, and C♯ is the one you met in D minor.',
        'Play it first with the Reggae skank you just learned.',
      ],
      chords: ['D', 'A', 'Bm', 'G'],
      sound: groove(POP_D, 'reggae'),
    },
    playStep('p1', 'The four chords', chordRow('Play the Pop Axis in D: D, A, B minor, then G.', ['D', 'A', 'Bm', 'G'], ['D F♯ A, then A C♯ E', 'Then B D F♯, then G B D'])),
    practice('pr1', 'Reggae skank', 'Right hand only: short chords on 2 and 4.', POP_D, 'reggae', 'right', WAIT),
    {
      id: 'r2',
      kind: 'read',
      title: 'Swing it',
      text: [
        'Now let the 8ths go long-short, long-short: that is swing. In Swing comping the right hand plays a short chord on count 2 and a longer one on the "&" of 3.',
        'The left hand keeps it simple: the root on 1 and the fifth on 3.',
      ],
      sound: groove(POP_D, 'swing', 2),
      refs: [{ label: 'Hear it straight', sound: groove(POP_D, 'reggae', 2) }],
    },
    { id: 'd1', kind: 'quiz', title: 'Swung or straight?', quiz: { type: 'drill', gen: { gen: 'swing-or-straight' }, count: 4, pass: 3 } },
    practice('pr2', 'Swing comping', 'Right hand only: count 2, then the "&" of 3. Leave count 1 to the bass.', POP_D, 'swing', 'right', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band. Relax and let the band swing you.', POP_D, 'swing', 'both', ALONG),
  ],
  recap: [
    quizCard('pop-axis-in-d', POP_IN_D),
    { id: 'swing', kind: 'drill', gen: { gen: 'swing-or-straight' } },
  ],
};

const JAZZ_HOME: QuizSpec = {
  question: 'In a ii – V – I in B♭ major, which chord is home?',
  options: ['B♭maj7', 'F7', 'Cm7'],
  answer: 0,
  explain: 'Cm7 is ii, F7 is V and B♭maj7 is I, the home chord.',
};

const CL_JAZZ_251: Lesson = {
  id: 'cl-jazz-251',
  title: 'Jazz ii–V–I',
  level: 3,
  minutes: 10,
  summary: 'Three seventh chords that barely move: the building block of jazz.',
  helpfulFirst: ['th-sevenths', 'rp-swing'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Three seventh chords',
      text: [
        'The building block of jazz is ii – V – I, played with seventh chords. In B♭ major: Cm7, F7, then B♭maj7 for two bars.',
        'Cm7 is C E♭ G B♭. F7 is F A C E♭. B♭maj7 is B♭ D F A. From one chord to the next most notes stay put or move by a single key, so your fingers barely move.',
      ],
      chords: ['Cm7', 'F7', 'Bbmaj7'],
      sound: groove(JAZZ_BB, 'swing'),
    },
    playStep('p1', 'Cm7', {
      prompt: 'Play Cm7: C, E♭, G and B♭.',
      target: { kind: 'chord', chord: 'Cm7' },
      show: 'hint',
      hints: ['A C minor chord, C E♭ G, plus B♭', 'C, E♭, G and B♭, any order'],
      sound: chordsSound(['Cm7']),
    }),
    playStep('p2', 'ii – V – I', chordRow('Play Cm7, F7, then B♭maj7.', ['Cm7', 'F7', 'Bbmaj7'], ['C E♭ G B♭, then F A C E♭', 'Then B♭ D F A'], 'You sound like a jazz pianist.')),
    practice('pr1', 'Right hand', 'Right hand only, Swing comping: count 2, then the "&" of 3.', JAZZ_BB, 'swing', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Keep the left hand simple and let the chords glide.', JAZZ_BB, 'swing', 'both', ALONG),
    quizStep('q1', 'Quick question', JAZZ_HOME),
  ],
  recap: [
    chordCard('play-f7', 'Play an F7 chord.', 'F7'),
    quizCard('jazz-home', JAZZ_HOME),
  ],
};

const BLUES_START: QuizSpec = {
  question: 'A 12-bar blues starts with how many bars of the I7 chord?',
  options: ['4', '2', '1'],
  answer: 0,
  explain: 'Four bars of I7, two of IV7, two of I7, then V7 – IV7 – I7 – V7.',
};

const CL_BLUES: Lesson = {
  id: 'cl-blues',
  title: '12-bar blues',
  level: 3,
  minutes: 10,
  summary: 'Twelve bars, three chords: the form behind blues and rock and roll.',
  helpfulFirst: ['rp-swing'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Twelve bars, three chords',
      text: [
        'The 12-bar blues is a form: twelve bars built from three chords, I7, IV7 and V7. In B♭: B♭7 for four bars, E♭7 for two, B♭7 for two, then F7, E♭7, B♭7, F7 to turn around.',
        'B♭7 is B♭ D F A♭. E♭7 is E♭ G B♭ D♭. F7 is F A C E♭. This is the form behind blues, rock and roll and boogie-woogie.',
      ],
      chords: ['Bb7', 'Eb7', 'F7'],
      sound: groove(BLUES_BB, 'swing', 12),
      refs: [{ label: 'Hear the three chords', sound: chordsSound(['Bb7', 'Eb7', 'F7']) }],
    },
    playStep('p1', 'The three chords', chordRow('Play B♭7, E♭7, then F7.', ['Bb7', 'Eb7', 'F7'], ['B♭ D F A♭, then E♭ G B♭ D♭', 'Then F A C E♭'])),
    practice('pr1', 'Right hand', 'Right hand only, Swing comping. Count the bars: four of B♭7 before the first change.', BLUES_BB, 'swing', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Play the whole form through: you have met all ten loops!', BLUES_BB, 'swing', 'both', ALONG),
    quizStep('q1', 'Quick question', BLUES_START),
  ],
  recap: [
    chordCard('play-eb7', 'Play an E♭7 chord.', 'Eb7'),
    quizCard('blues-start', BLUES_START),
  ],
};

// ─── Course ─────────────────────────────────────────────────────────────────

export const CHORD_LOOPS: Course = {
  id: 'chord-loops',
  title: 'Chord loops',
  tagline: 'Ten famous chord loops, one step at a time.',
  description:
    'Play the chord loops behind pop, folk, soul, jazz and blues with the band. Each new loop comes in a ' +
    'rhythm you already know, and new keys arrive one at a time, from C to D♭ and B♭.',
  icon: 'loops',
  units: [
    {
      id: 'cl-first',
      title: 'First loops',
      summary: 'The Pop Axis, the Sad Axis, the Lift and doo-wop, all in C.',
      lessons: [CL_POP_AXIS, CL_SAD_AXIS, CL_LIFT, CL_DOO_WOP],
      check: {
        intro: 'Know these four loops already? Show us and skip ahead.',
        items: [
          rowCard('play-pop-axis', 'Play the Pop Axis in C: C, G, A minor, F.', ['C', 'G', 'Am', 'F']),
          rowCard('play-doo-wop', 'Play the doo-wop loop in C: C, A minor, F, G.', ['C', 'Am', 'F', 'G']),
          quizCard('which-loop', whichLoop(groove(SAD_C, 'pulse'), ['The Sad Axis', 'The Pop Axis', 'Doo-wop'], 'A minor, F, C, G: it starts on the minor chord.')),
          quizCard('lift-lands', LIFT_LANDS),
        ],
        pass: 0.75,
      },
    },
    {
      id: 'cl-keys',
      title: 'New keys',
      summary: 'Waltzes, then G major and D♭ major with Pop drive and the ballad push.',
      lessons: [CL_DOO_WOP_WALTZ, CL_FOLK, CL_FOLK_G, CL_POP_AXIS_G, CL_LIFT_DB],
    },
    {
      id: 'cl-colours',
      title: 'Soul, canon and minor',
      summary: 'A soul amen and the Canon in F, then a minor loop in D minor.',
      lessons: [CL_SOUL_AMEN, CL_CANON, CL_MINOR_FALL],
    },
    {
      id: 'cl-jazz-blues',
      title: 'Swing, jazz and blues',
      summary: 'Swing in D major, the jazz ii–V–I and the 12-bar blues in B♭.',
      lessons: [CL_SUNNY_D, CL_JAZZ_251, CL_BLUES],
    },
  ],
};
