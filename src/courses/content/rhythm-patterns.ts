/**
 * Course: Rhythm & Accompaniment Patterns (`rhythm-patterns`, prefix `rp-`).
 * Same chords, new grooves: one accompaniment style per lesson, easiest first.
 *
 * Every pattern description below is taken from the style's cells in core/patterns.ts (DEFS), not
 * invented. Lesson template (spec §6.2): r1 read + groove sound, pr1 right hand (wait), a left-hand
 * step for styles whose left hand does something new (arpeggio, alberti, reggae, bossa), then both
 * hands in Play along. Recap: a 'style' drill (this style plus earlier ones) and one fixed quiz.
 *
 * Ids are forever (see docs/COURSES.md). Content files import only ../types, type-only.
 */
import type { ChartSpec, Course, Lesson, PracticeGoal, PracticeStep, QuizSpec, RecapCard, Step } from '../types';

// ─── Charts ─────────────────────────────────────────────────────────────────

const AXIS_C: ChartSpec = { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' };
const AXIS_G: ChartSpec = { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'G' };
const FOLK_C: ChartSpec = { from: 'numerals', numerals: ['I', 'IV', 'I', 'V'], key: 'C' };
const WALTZ_G: ChartSpec = { from: 'numerals', numerals: ['I', 'IV', 'I', 'V'], key: 'G', beatsPerBar: 3 };
const MINOR_FALL: ChartSpec = { from: 'song', songId: 'prog-minor-fall' };
const JAZZ_251: ChartSpec = { from: 'song', songId: 'prog-jazz-251' };
const SOUL_AMEN: ChartSpec = { from: 'song', songId: 'prog-plagal-soul' };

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
  extra: Partial<Pick<PracticeStep, 'optional' | 'simplify' | 'lhSimple'>> = {},
): PracticeStep {
  return { id, kind: 'practice', title, text, chart, styleId, hands, goal, ...extra };
}

function quizStep(id: string, title: string, spec: QuizSpec): Step {
  return { id, kind: 'quiz', title, quiz: { type: 'fixed', spec } };
}

function styleDrillStep(id: string, styleIds: string[], count: number, pass: number): Step {
  return {
    id,
    kind: 'quiz',
    title: 'Name that pattern',
    quiz: { type: 'drill', gen: { gen: 'style', styleIds }, count, pass },
  };
}

function styleDrillCard(id: string, styleIds: string[]): RecapCard {
  return { id, kind: 'drill', gen: { gen: 'style', styleIds } };
}

function quizCard(id: string, quiz: QuizSpec): RecapCard {
  return { id, kind: 'quiz', quiz };
}

// ─── Unit 1: Long notes ─────────────────────────────────────────────────────

const WHOLE_QUIZ: QuizSpec = {
  question: 'With the Whole notes pattern, you play each chord…',
  options: ['once, and hold it for the whole bar', 'on every beat'],
  answer: 0,
  explain: 'Whole notes: press the chord on count 1 and let it ring for all 4 counts.',
};

const RP_WHOLE: Lesson = {
  id: 'rp-whole',
  title: 'Whole notes',
  level: 1,
  minutes: 6,
  summary: 'Press each chord once and let it ring for the whole bar.',
  knownIf: { pathSteps: ['pop-whole-c'] },
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Press once, let it ring',
      text: [
        'Music moves in bars of 4 counts: 1 2 3 4. With whole notes you press the chord on count 1 and hold it for the whole bar, 4 counts.',
        'Your left hand plays the chord\'s letter low down while your right hand plays the chord. The chords here are C, G, A minor and F — one per bar.',
      ],
      chords: ['C', 'G', 'Am', 'F'],
      sound: { kind: 'groove', chart: AXIS_C, styleId: 'whole', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only. Press each chord when it lights up and hold it while you count to 4.', AXIS_C, 'whole', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands, with the band. Left hand plays just the low letter note; change chords together on count 1.', AXIS_C, 'whole', 'both', ALONG, { lhSimple: true }),
    quizStep('q1', 'Quick question', WHOLE_QUIZ),
  ],
  recap: [
    quizCard('whole-holds', WHOLE_QUIZ),
    quizCard('whole-counts', {
      question: 'In 4/4, a whole-note chord lasts…',
      options: ['4 counts', '2 counts', '1 count'],
      answer: 0,
      explain: 'A whole note fills the whole bar: all 4 counts.',
    }),
  ],
};

const HALF_QUIZ: QuizSpec = {
  question: 'With the Half notes pattern, the right hand plays each chord…',
  options: ['twice per bar, on 1 and 3', 'once per bar', 'on every count'],
  answer: 0,
  explain: 'Half notes last 2 counts each, so the chord comes on 1 and again on 3.',
};

const RP_HALF: Lesson = {
  id: 'rp-half',
  title: 'Half notes',
  level: 1,
  minutes: 6,
  summary: 'Play the chord twice per bar: on 1 and on 3.',
  knownIf: { pathSteps: ['pop-half-c'] },
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Twice per bar',
      text: [
        'Half notes are 2 counts each. Your right hand plays the chord on count 1, then again on count 3: "ONE two THREE four".',
        'Your left hand still plays its low note once, on count 1, and holds it for the whole bar.',
      ],
      chords: ['C', 'G', 'Am', 'F'],
      sound: { kind: 'groove', chart: AXIS_C, styleId: 'half', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only: the chord on 1 and on 3. Count out loud.', AXIS_C, 'half', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Left hand holds one low note per bar.', AXIS_C, 'half', 'both', ALONG, { lhSimple: true }),
    styleDrillStep('d1', ['whole', 'half'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['whole', 'half']), quizCard('half-twice', HALF_QUIZ)],
};

const PULSE_QUIZ: QuizSpec = {
  question: 'In the Ballad pulse pattern, the right hand plays the chord…',
  options: ['on every count: 1 2 3 4', 'once per bar', 'only on 1 and 3'],
  answer: 0,
  explain: 'The pulse plays the chord on every count while the left hand holds its note.',
};

const RP_PULSE: Lesson = {
  id: 'rp-pulse',
  title: 'Ballad pulse',
  level: 1,
  minutes: 7,
  summary: 'A chord on every count — a steady heartbeat for slow songs.',
  knownIf: { pathSteps: ['pop-pulse-c'] },
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'A chord on every count',
      text: [
        'The ballad pulse is a steady heartbeat: your right hand plays the chord on every count, 1 2 3 4, a little stronger on count 1.',
        'Your left hand plays its low note once on count 1 and holds it for the whole bar.',
      ],
      chords: ['C', 'G', 'Am', 'F'],
      sound: { kind: 'groove', chart: AXIS_C, styleId: 'pulse', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only: four even chords in every bar. Keep your hand soft and bouncy.', AXIS_C, 'pulse', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Left hand on count 1, right hand on every count.', AXIS_C, 'pulse', 'both', ALONG, { lhSimple: true }),
    styleDrillStep('d1', ['whole', 'half', 'pulse'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['whole', 'half', 'pulse']), quizCard('pulse-every', PULSE_QUIZ)],
};

// ─── Unit 2: Breaking chords up ─────────────────────────────────────────────

const BROKEN_QUIZ: QuizSpec = {
  question: 'A broken chord plays the chord\'s notes…',
  options: ['one at a time', 'all together'],
  answer: 0,
  explain: 'Breaking a chord means playing its notes one after another instead of all at once.',
};

const RP_BROKEN: Lesson = {
  id: 'rp-broken',
  title: 'Broken chords',
  level: 1,
  minutes: 7,
  summary: 'Play the chord one note at a time: bottom, middle, top, middle.',
  knownIf: { pathSteps: ['doowop-broken-c'] },
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'One note at a time',
      text: [
        'Instead of pressing the chord all at once, your right hand plays its notes one at a time: bottom, middle, top, middle. They come two per count: "1 & 2 & 3 & 4 &".',
        'Your left hand plays the chord\'s letter on count 1 and holds it. The chords here are C, F, C and G.',
      ],
      chords: ['C', 'F', 'G'],
      sound: { kind: 'groove', chart: FOLK_C, styleId: 'broken', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only. The lit key shows which single note comes next — keep the notes even.', FOLK_C, 'broken', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. The left hand only moves when the chord changes.', FOLK_C, 'broken', 'both', ALONG),
    quizStep('q1', 'Quick question', BROKEN_QUIZ),
    styleDrillStep('d1', ['pulse', 'broken'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['pulse', 'broken']), quizCard('broken-one', BROKEN_QUIZ)],
};

const ARPEGGIO_QUIZ: QuizSpec = {
  question: 'In the Flowing arpeggio pattern, which hand starts each bar?',
  options: ['Left hand', 'Right hand'],
  answer: 0,
  explain: 'The left hand plays root, fifth and octave first, then the right hand carries the line on.',
};

const RP_ARPEGGIO: Lesson = {
  id: 'rp-arpeggio',
  title: 'Flowing arpeggio',
  level: 2,
  minutes: 9,
  summary: 'One flowing line that passes from the left hand to the right.',
  knownIf: { pathSteps: ['soul-arpeggio-f'] },
  helpfulFirst: ['rp-broken'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Pass the line across',
      text: [
        'Eight notes per bar, two per count, and every note keeps ringing to the end of the bar.',
        'The left hand starts: root, fifth, then the root an octave up. The right hand takes over: up the chord and back down (bottom, middle, top, middle, bottom).',
      ],
      chords: ['C', 'G', 'Am', 'F'],
      sound: { kind: 'groove', chart: AXIS_C, styleId: 'arpeggio', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only: your five notes come after the left hand\'s three. The band plays the left hand.', AXIS_C, 'arpeggio', 'right', WAIT),
    practice('pr2', 'Left hand', 'Left hand only: root, fifth, octave — then let them ring.', AXIS_C, 'arpeggio', 'left', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band. Aim for one smooth, unbroken line.', AXIS_C, 'arpeggio', 'both', ALONG),
    styleDrillStep('d1', ['broken', 'arpeggio'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['broken', 'arpeggio']), quizCard('arpeggio-starts', ARPEGGIO_QUIZ)],
};

const ALBERTI_QUIZ: QuizSpec = {
  question: 'The Alberti pattern plays the chord\'s notes in which order?',
  options: ['bottom, top, middle, top', 'bottom, middle, top, middle', 'all together'],
  answer: 0,
  explain: 'Alberti goes low, high, middle, high — over and over, in even 8ths.',
};

const RP_ALBERTI: Lesson = {
  id: 'rp-alberti',
  title: 'Alberti bass',
  level: 2,
  minutes: 9,
  summary: 'Bottom-top-middle-top: the classical favourite.',
  helpfulFirst: ['rp-broken'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Bottom-top-middle-top',
      text: [
        'The right hand plays the chord bottom-top-middle-top, two per count — the classical favourite. Keep it light and even. It is called a "bass" because in classical pieces the left hand usually plays it; in this lesson your right hand plays it instead.',
        'The left hand plays the chord\'s letter on count 1 and holds it for the whole bar.',
      ],
      chords: ['C', 'F', 'G'],
      sound: { kind: 'groove', chart: FOLK_C, styleId: 'alberti', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only: bottom, top, middle, top. Let your wrist rock gently.', FOLK_C, 'alberti', 'right', WAIT),
    practice('pr2', 'Left hand', 'Left hand only: one held note per bar.', FOLK_C, 'alberti', 'left', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band. Light right hand, steady left.', FOLK_C, 'alberti', 'both', ALONG),
    styleDrillStep('d1', ['arpeggio', 'alberti', 'broken'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['arpeggio', 'alberti', 'broken']), quizCard('alberti-order', ALBERTI_QUIZ)],
};

// ─── Unit 3: Pop grooves ────────────────────────────────────────────────────

const POP8_QUIZ: QuizSpec = {
  question: 'The Pop drive pattern plays the right-hand chord…',
  options: ['twice per count, in even 8ths', 'once per bar', 'only on 2 and 4'],
  answer: 0,
  explain: 'Pop drive plays even 8th-note chords: "1 & 2 & 3 & 4 &".',
};

const RP_POP8: Lesson = {
  id: 'rp-pop8',
  title: 'Pop drive',
  level: 2,
  minutes: 8,
  summary: 'Even 8th-note chords that push a song forward.',
  knownIf: { pathSteps: ['pop-pop8-g'] },
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Two chords per count',
      text: [
        'The right hand plays the chord two per count: "1 & 2 & 3 & 4 &", with the counts a little stronger than the "&"s.',
        'The left hand plays an octave on count 1 and again on count 3. This lesson is in G: G, D, E minor and C.',
      ],
      chords: ['G', 'D', 'Em', 'C'],
      sound: { kind: 'groove', chart: AXIS_G, styleId: 'pop8', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only: eight even chords per bar. Small, light movements from the wrist.', AXIS_G, 'pop8', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band: left hand on 1 and 3.', AXIS_G, 'pop8', 'both', ALONG),
    styleDrillStep('d1', ['pop8', 'pulse'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['pop8', 'pulse']), quizCard('pop8-eighths', POP8_QUIZ)],
};

const PUSH_QUIZ: QuizSpec = {
  question: 'In a ballad, a push means…',
  options: ['playing the next chord a little early', 'playing louder'],
  answer: 0,
  explain: 'A push brings the next chord in early, on the "&" of 4, and holds it over the bar line.',
};

const RP_PUSH: Lesson = {
  id: 'rp-push',
  title: 'The push',
  level: 2,
  minutes: 8,
  summary: 'Bring the next chord in early, on the "&" of 4.',
  knownIf: { pathSteps: ['pop-push-g'] },
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Arrive a little early',
      text: [
        'The right hand plays the chord on counts 1, 2 and 3. Then comes the push: the next chord comes a little early, on the "&" of 4, and is held over the bar line.',
        'The left hand plays an octave on count 1 and the chord\'s fifth on count 3.',
      ],
      chords: ['G', 'D', 'Em', 'C'],
      sound: { kind: 'groove', chart: AXIS_G, styleId: 'ballad-push', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only. After count 3, get ready: the next chord lights up early, on the "&" of 4.', AXIS_G, 'ballad-push', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Feel the push lean into the next bar.', AXIS_G, 'ballad-push', 'both', ALONG),
    quizStep('q1', 'Quick question', PUSH_QUIZ),
    styleDrillStep('d1', ['ballad-push', 'pop8'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['ballad-push', 'pop8']), quizCard('push-means', PUSH_QUIZ)],
};

// ─── Unit 4: Different feels ────────────────────────────────────────────────

const WALTZ_QUIZ: QuizSpec = {
  question: 'A waltz is counted…',
  options: ['1 2 3', '1 2 3 4'],
  answer: 0,
  explain: 'A waltz has three counts per bar: oom-pah-pah.',
};

const RP_WALTZ: Lesson = {
  id: 'rp-waltz',
  title: 'Waltz',
  level: 2,
  minutes: 7,
  summary: 'Three counts per bar: oom-pah-pah.',
  knownIf: { pathSteps: ['folk-waltz-g'] },
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Oom-pah-pah',
      text: [
        'A waltz counts 1 2 3. Oom-pah-pah: left hand on 1, right hand on 2 and 3.',
        'The chords are G, C, G and D, one per bar.',
      ],
      chords: ['G', 'C', 'D'],
      sound: { kind: 'groove', chart: WALTZ_G, styleId: 'waltz', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only: the "pah-pah" on counts 2 and 3. The band plays the "oom".', WALTZ_G, 'waltz', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band: oom-pah-pah.', WALTZ_G, 'waltz', 'both', ALONG),
    quizStep('q1', 'Quick question', WALTZ_QUIZ),
    styleDrillStep('d1', ['waltz', 'pulse'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['waltz', 'pulse']), quizCard('waltz-counts', WALTZ_QUIZ)],
};

const SHUFFLE_QUIZ: QuizSpec = {
  question: 'In a shuffle, each pair of 8ths is…',
  options: ['long-short', 'even'],
  answer: 0,
  explain: 'A shuffle swings each pair long-short: hump-ty dump-ty.',
};

const RP_SHUFFLE: Lesson = {
  id: 'rp-shuffle',
  title: 'Shuffle',
  level: 2,
  minutes: 8,
  summary: 'Swing the 8ths long-short: hump-ty dump-ty.',
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Long-short pairs',
      text: [
        'A shuffle plays two chords per count, but not evenly: long-short pairs, hump-ty dump-ty. The count itself stays steady.',
        'The right hand plays the chord on every "hump" and every "ty". The left hand plays an octave on counts 1 and 3.',
      ],
      chords: ['C', 'F', 'G'],
      sound: { kind: 'groove', chart: FOLK_C, styleId: 'shuffle', bars: 2 },
    },
    {
      id: 'd1',
      kind: 'quiz',
      title: 'Swung or straight?',
      quiz: { type: 'drill', gen: { gen: 'swing-or-straight' }, count: 4, pass: 3 },
    },
    practice('pr1', 'Right hand', 'Right hand only. "Wait for me" waits for each chord, so get the notes first; the swing comes with the band.', FOLK_C, 'shuffle', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Say "hump-ty dump-ty" as you play.', FOLK_C, 'shuffle', 'both', ALONG),
    quizStep('q1', 'Quick question', SHUFFLE_QUIZ),
  ],
  recap: [{ id: 'swing', kind: 'drill', gen: { gen: 'swing-or-straight' } }, quizCard('shuffle-pairs', SHUFFLE_QUIZ)],
};

const REGGAE_QUIZ: QuizSpec = {
  question: 'In reggae, the right hand plays short chords on…',
  options: ['counts 2 and 4', 'counts 1 and 3', 'every 8th'],
  answer: 0,
  explain: 'The reggae skank is a short, crisp chord on 2 and 4, between the left hand\'s notes.',
};

const RP_REGGAE: Lesson = {
  id: 'rp-reggae',
  title: 'Reggae skank',
  level: 3,
  minutes: 9,
  summary: 'Short, crisp off-beat chords over a relaxed bass.',
  knownIf: { pathSteps: ['minorfall-reggae-dm'] },
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'The skank',
      text: [
        'The right hand plays short, crisp chords on counts 2 and 4 — press and let go quickly. That is the skank.',
        'The left hand plays the root on counts 1 and 3. The chords are A minor, G, F and E: the Minor Fall loop.',
      ],
      chords: ['Am', 'G', 'F', 'E'],
      sound: { kind: 'groove', chart: MINOR_FALL, styleId: 'reggae', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only: short chords on 2 and 4. Let go quickly, as if the keys were hot.', MINOR_FALL, 'reggae', 'right', WAIT),
    practice('pr2', 'Left hand', 'Left hand only: the root on 1 and on 3.', MINOR_FALL, 'reggae', 'left', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band: bass, chord, bass, chord.', MINOR_FALL, 'reggae', 'both', ALONG),
    styleDrillStep('d1', ['reggae', 'pop8'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['reggae', 'pop8']), quizCard('reggae-offbeat', REGGAE_QUIZ)],
};

const SWING_QUIZ: QuizSpec = {
  question: 'In Swing comping, the left hand plays…',
  options: ['the root on 1 and the fifth on 3', 'a chord on every 8th', 'nothing at all'],
  answer: 0,
  explain: 'The left hand keeps it simple — root on 1, fifth on 3 — while the right hand comps off the beat.',
};

const RP_SWING: Lesson = {
  id: 'rp-swing',
  title: 'Swing comping',
  level: 3,
  minutes: 9,
  summary: 'Jazz comping: swung chords off the beat.',
  knownIf: { pathSteps: ['jazz-swing-bb'] },
  helpfulFirst: ['rp-shuffle'],
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Comp off the beat',
      text: [
        'The 8ths swing long-short. The right hand comps: a short chord on count 2, then a longer one on the "&" of 3.',
        'The left hand plays the root on 1 and the fifth on 3. The chords are Dm7, G7 and Cmaj7: the jazz ii–V–I.',
      ],
      chords: ['Dm7', 'G7', 'Cmaj7'],
      sound: { kind: 'groove', chart: JAZZ_251, styleId: 'swing', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only: count 2, then the "&" of 3. Leave the space on 1 to the bass.', JAZZ_251, 'swing', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Relax and let the band swing you.', JAZZ_251, 'swing', 'both', ALONG),
    styleDrillStep('d1', ['swing', 'shuffle', 'pop8'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['swing', 'shuffle', 'pop8']), quizCard('swing-left', SWING_QUIZ)],
};

const BOSSA_QUIZ: QuizSpec = {
  question: 'In bossa nova, the right-hand chords land on…',
  options: ['1, the "&" of 2 and the "&" of 3', '1, 2, 3 and 4', 'only count 1'],
  answer: 0,
  explain: 'Bossa nova puts two of its three chords between the counts — that is syncopation.',
};

const RP_BOSSA: Lesson = {
  id: 'rp-bossa',
  title: 'Bossa nova',
  level: 3,
  minutes: 10,
  summary: 'Syncopated chords between the beats over a steady bass.',
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Between the beats',
      text: [
        'The right hand plays three chords per bar: on count 1, on the "&" of 2 and on the "&" of 3. Two of them fall between the counts — that is syncopation.',
        'The left hand stays steady: the root on count 1 and the fifth on count 3. The 8ths are even, not swung.',
      ],
      chords: ['Dm7', 'G7', 'Cmaj7'],
      sound: { kind: 'groove', chart: JAZZ_251, styleId: 'bossa', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only. Count "1 & 2 & 3 & 4 &" and play on 1, the second "&" and the third "&".', JAZZ_251, 'bossa', 'right', WAIT),
    practice('pr2', 'Left hand', 'Left hand only: root on 1, fifth on 3.', JAZZ_251, 'bossa', 'left', WAIT),
    practice('pr3', 'Both hands with the band', 'Both hands with the band. Keep the left hand steady and let the right hand dance.', JAZZ_251, 'bossa', 'both', ALONG),
    styleDrillStep('d1', ['bossa', 'swing'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['bossa', 'swing']), quizCard('bossa-syncopation', BOSSA_QUIZ)],
};

const GOSPEL_QUIZ: QuizSpec = {
  question: 'In the gospel pattern, the passing chord comes on…',
  options: ['count 4, leading into the next chord', 'count 1, right after the change'],
  answer: 0,
  explain: 'On count 4 a passing diminished chord slides up by a half step into the next chord.',
};

const RP_GOSPEL: Lesson = {
  id: 'rp-gospel',
  title: 'Gospel passing chords',
  level: 3,
  minutes: 10,
  summary: 'Slide into each new chord with a passing chord on count 4.',
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Lead into the next chord',
      text: [
        'The right hand plays on count 1 and on the "&" of 2. On count 4, when the bass is about to move, it plays a passing diminished chord that slides up a half step into the next chord.',
        'The left hand plays octaves and, on count 4, a single note a half step below the next bass note. The chords are C, F, F minor and C: the Soul Amen.',
      ],
      chords: ['C', 'F', 'Fm'],
      sound: { kind: 'groove', chart: SOUL_AMEN, styleId: 'gospel', bars: 2 },
    },
    practice('pr1', 'Right hand', 'Right hand only. The passing chord lights up on count 4 — it only lasts one count.', SOUL_AMEN, 'gospel', 'right', WAIT),
    practice('pr2', 'Both hands with the band', 'Both hands with the band. Lean into each new chord.', SOUL_AMEN, 'gospel', 'both', ALONG),
    styleDrillStep('d1', ['gospel', 'ballad-push'], 4, 3),
  ],
  recap: [styleDrillCard('style', ['gospel', 'ballad-push']), quizCard('gospel-passing', GOSPEL_QUIZ)],
};

// ─── Course ─────────────────────────────────────────────────────────────────

export const RHYTHM_PATTERNS: Course = {
  id: 'rhythm-patterns',
  title: 'Rhythm & Accompaniment Patterns',
  tagline: 'Same chords, new grooves.',
  description:
    'Learn the patterns that turn plain chords into a real accompaniment: long notes, broken chords, ' +
    'pop grooves, waltzes, shuffles and more. Each lesson is one new pattern on chords you already know.',
  icon: 'rhythm',
  units: [
    {
      id: 'rp-long',
      title: 'Long notes',
      summary: 'Whole notes, half notes and a steady pulse.',
      lessons: [RP_WHOLE, RP_HALF, RP_PULSE],
      check: {
        intro: 'Listen to each groove and name the pattern.',
        items: [
          { id: 'style-1', kind: 'drill', gen: { gen: 'style', styleIds: ['whole', 'half', 'pulse'] } },
          { id: 'style-2', kind: 'drill', gen: { gen: 'style', styleIds: ['whole', 'half', 'pulse'] } },
          { id: 'style-3', kind: 'drill', gen: { gen: 'style', styleIds: ['whole', 'half', 'pulse'] } },
        ],
        pass: 0.67,
      },
    },
    {
      id: 'rp-break',
      title: 'Breaking chords up',
      summary: 'Broken chords, flowing arpeggios and the Alberti bass.',
      lessons: [RP_BROKEN, RP_ARPEGGIO, RP_ALBERTI],
    },
    {
      id: 'rp-pop',
      title: 'Pop grooves',
      summary: 'Driving 8ths and the ballad push.',
      lessons: [RP_POP8, RP_PUSH],
    },
    {
      id: 'rp-feels',
      title: 'Different feels',
      summary: 'Waltz, shuffle, reggae, swing, bossa nova and gospel.',
      lessons: [RP_WALTZ, RP_SHUFFLE, RP_REGGAE, RP_SWING, RP_BOSSA, RP_GOSPEL],
    },
  ],
};
