/**
 * Course: Colour Your Chords (`colour-chords`, prefix `cc-`).
 * Sus chords, added 9ths, open voicings, inversions, sevenths, slash chords, passing bass and pedals —
 * each one tried in the Colour lab (`colour` steps use `SONG <id>` charts).
 *
 * Every lesson points to First Steps' "F, G and A minor" lesson as helpful first (a soft pointer).
 * Chord spellings (checked): Csus2 C D G · Csus4 C F G · Gsus4 G C D · Cadd9 C E G D · Fadd9 F A C G ·
 * Gadd9 G B D A · Cmaj7 C E G B · Fmaj7 F A C E · Am7 A C E G · Dm7 D F A C · Em7 E G B D ·
 * G7 G B D F · D7 D F♯ A C · C/E = E G C · G/B = B D G · F/C = C F A · D/F♯ = F♯ A D ·
 * Am/G = G A C E · C6 C E G A.
 *
 * Ids are forever (see docs/COURSES.md). Content files import only ../types, type-only.
 */
import type { ChartSpec, ColourStep, Course, Lesson, QuizSpec } from '../types';

const HELPFUL = ['fs-f-g-am'];

const POP_AXIS: ChartSpec = { from: 'song', songId: 'prog-pop-axis' };
const DOO_WOP: ChartSpec = { from: 'song', songId: 'prog-doo-wop' };
const FOLK: ChartSpec = { from: 'song', songId: 'prog-folk' };

function colour(id: string, title: string, text: string, chart: ChartSpec, technique: string, tries: number): ColourStep {
  return { id, kind: 'colour', title, text, chart, technique, goal: { tries } };
}

// ─── Unit 1: First colours ──────────────────────────────────────────────────

const CC_SUS: Lesson = {
  id: 'cc-sus',
  title: 'Sus chords',
  level: 1,
  minutes: 7,
  summary: 'Swap the middle note for a floating sound, then come home.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Floating chords',
      text: [
        'Start from C: C E G. Move the middle note E down to D and you get Csus2: C D G. Move it up to F instead and you get Csus4: C F G.',
        'Sus chords sound open and floating, as if they are waiting. Then they come home to the plain chord. On G, Gsus4 is G C D.',
      ],
      chords: ['C', 'Csus2', 'Csus4', 'Gsus4'],
      sound: { kind: 'chords', chords: ['Csus4', 'C', 'Csus2', 'C'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Play Csus2',
      play: {
        prompt: 'Play Csus2: C, D and G.',
        target: { kind: 'chord', chord: 'Csus2' },
        show: 'hint',
        hints: ['Start from a C chord: C E G', 'Move E down to the next white key, D'],
        sound: { kind: 'chords', chords: ['Csus2'] },
        success: 'That\'s Csus2 — open and airy.',
      },
    },
    {
      id: 'p2',
      kind: 'play',
      title: 'Float, then land',
      play: {
        prompt: 'Play Csus4, then let it come home to C.',
        target: { kind: 'sequence', items: [{ chord: 'Csus4' }, { chord: 'C' }] },
        show: 'hint',
        hints: ['Csus4 is C, F and G', 'Then let F fall to E: C E G'],
        sound: { kind: 'chords', chords: ['Csus4', 'C'] },
        success: 'Float… and home.',
      },
    },
    colour('c1', 'Try it in the Colour lab', 'The Colour lab shows the coloured chord. Play the sus2 chord when it comes round — 2 times.', POP_AXIS, 'sus2', 2),
  ],
  recap: [
    {
      id: 'play-gsus4',
      kind: 'play',
      play: { prompt: 'Play Gsus4: G, C and D.', target: { kind: 'chord', chord: 'Gsus4' }, show: 'none' },
    },
    {
      id: 'csus2-notes',
      kind: 'quiz',
      quiz: {
        question: 'Csus2 is…',
        options: ['C D G', 'C E G', 'C F G'],
        answer: 0,
        explain: 'Sus2 swaps the middle note for the 2nd: C D G.',
      },
    },
  ],
};

const CC_ADD9: Lesson = {
  id: 'cc-add9',
  title: 'Add a 9',
  level: 1,
  minutes: 7,
  summary: 'One extra note that makes a chord sparkle.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'A sparkly extra note',
      text: [
        'Add the note a whole step above the root — on C that\'s the next white key, D. Sparkly. Also called add2 when it sits close.',
        'Cadd9 is C E G plus D. Fadd9 is F A C plus G. Gadd9 is G B D plus A.',
      ],
      chords: ['Cadd9', 'Fadd9', 'Gadd9'],
      sound: { kind: 'chords', chords: ['C', 'Cadd9'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Play Cadd9',
      play: {
        prompt: 'Play Cadd9: C, D, E and G.',
        target: { kind: 'chord', chord: 'Cadd9' },
        show: 'hint',
        hints: ['Start from a C chord: C E G', 'Add D, the white key just above C'],
        sound: { kind: 'chords', chords: ['Cadd9'] },
      },
    },
    {
      id: 'p2',
      kind: 'play',
      title: 'Play Fadd9',
      play: {
        prompt: 'Play Fadd9: F, G, A and C.',
        target: { kind: 'chord', chord: 'Fadd9' },
        show: 'hint',
        hints: ['Start from an F chord: F A C', 'Add G, the white key just above F'],
        sound: { kind: 'chords', chords: ['Fadd9'] },
      },
    },
    colour('c1', 'Try it in the Colour lab', 'Play the add9 chords when they come round in the loop — 2 times.', POP_AXIS, 'add9', 2),
  ],
  recap: [
    {
      id: 'play-gadd9',
      kind: 'play',
      play: { prompt: 'Play Gadd9: G, A, B and D.', target: { kind: 'chord', chord: 'Gadd9' }, show: 'none' },
    },
    {
      // By ear, not by remembering an answer: hear a plain C, then Cadd9, and find the new note.
      id: 'hear-add9',
      kind: 'play',
      play: {
        prompt: 'Listen: a plain C chord, then C with an added 9. Find and play the extra note in the second chord.',
        target: { kind: 'pitch', pitch: 'D' },
        show: 'none',
        sound: { kind: 'sequence', parts: [{ kind: 'chords', chords: ['C'] }, { kind: 'chords', chords: ['Cadd9'] }], gapBeats: 1 },
        refs: [
          { label: 'Hear plain C', sound: { kind: 'chords', chords: ['C'] } },
          { label: 'Hear Cadd9', sound: { kind: 'chords', chords: ['Cadd9'] } },
        ],
        success: 'D, the white key just above C: that is the added 9.',
      },
    },
  ],
};

const CC_OPEN: Lesson = {
  id: 'cc-open-voicing',
  title: 'Open voicing',
  level: 1,
  minutes: 6,
  summary: 'Spread the chord across both hands for a big, open sound.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'A big, open sound',
      text: [
        'Your left hand plays two notes low down: the root and the 5th — for C that\'s C and the G four white keys above it (G is the 5th note if you count C as 1). Your right hand plays the chord.',
        'The gap between the hands makes the sound big and open, like a grand piano in a film.',
      ],
      diagram: {
        from: 'C3',
        to: 'C5',
        keys: [
          { note: 'C3', label: 'C' },
          { note: 'G3', label: 'G' },
          { note: 'C4', label: 'C' },
          { note: 'E4', label: 'E' },
          { note: 'G4', label: 'G' },
        ],
      },
      chords: ['C'],
      sound: { kind: 'notes', notes: ['C3', 'G3', 'C4', 'E4', 'G4'], together: true },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Left hand: root and 5th',
      play: {
        prompt: 'With your left hand, play the low C and the G above it together.',
        target: { kind: 'keys', notes: ['C3', 'G3'], octave: 'exact' },
        show: 'hint',
        hints: ['Little finger on the C below middle C', 'Thumb on the G, four white keys up from C'],
        range: ['C2', 'C5'],
        success: 'Root and 5th — the floor of an open voicing.',
      },
    },
    colour('c1', 'Try it in the Colour lab', 'Play the open voicing: root and 5th in your left hand, the chord in your right.', POP_AXIS, 'open-voicing', 1),
  ],
  recap: [
    {
      id: 'open-left',
      kind: 'quiz',
      quiz: {
        question: 'An open voicing puts in the left hand…',
        options: ['the root and 5th', 'the whole chord'],
        answer: 0,
        explain: 'Root and 5th low down, the chord on top: that gap is what sounds open.',
      },
    },
    {
      id: 'play-open-f',
      kind: 'play',
      play: {
        prompt: 'Left hand: play a low F and the C above it together.',
        target: { kind: 'keys', notes: ['F2', 'C3'], octave: 'exact' },
        show: 'none',
        range: ['C2', 'C4'],
      },
    },
  ],
};

const CC_INVERSIONS: Lesson = {
  id: 'cc-inversions',
  title: 'Inversions: the nearest notes',
  level: 2,
  minutes: 8,
  summary: 'Reorder the notes so your hand barely moves.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Move the smallest distance',
      text: [
        'Any order of a chord\'s notes is still the same chord. Pick the order nearest your hand and you barely move: C → F/C → G/B → C.',
        'F/C is C F A: keep your thumb on C. G/B is B D G: slide your thumb down to B. The letter after the slash is the lowest note.',
      ],
      chords: ['C', 'F/C', 'G/B'],
      sound: { kind: 'chords', chords: ['C', 'F/C', 'G/B', 'C'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Smooth changes',
      play: {
        prompt: 'Play C, F/C, G/B, C — moving as little as you can.',
        target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'F/C' }, { chord: 'G/B' }, { chord: 'C' }] },
        show: 'hint',
        hints: ['F/C is C F A: thumb stays on C', 'G/B is B D G: thumb slides down to B'],
        sound: { kind: 'chords', chords: ['C', 'F/C', 'G/B', 'C'] },
      },
    },
    {
      id: 'pr1',
      kind: 'practice',
      title: 'Follow the lights',
      text: 'Right hand: C, F, G, C. The lights pick the closest notes, so watch how little your hand moves.',
      chart: { from: 'numerals', numerals: ['I', 'IV', 'V', 'I'], key: 'C' },
      styleId: 'whole',
      hands: 'right',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
    colour('c1', 'Try it in the Colour lab', 'Play the loop with inversions: keep each change as small as you can.', POP_AXIS, 'inversions', 1),
  ],
  recap: [
    { id: 'play-f-over-c', kind: 'play', play: { prompt: 'Play F/C: C at the bottom, then F and A.', target: { kind: 'chord', chord: 'F/C' }, show: 'none' } },
    { id: 'play-g-over-b', kind: 'play', play: { prompt: 'Play G/B: B at the bottom, then D and G.', target: { kind: 'chord', chord: 'G/B' }, show: 'none' } },
  ],
};

// ─── Unit 2: Sevenths ───────────────────────────────────────────────────────

const CC_MAJ7: Lesson = {
  id: 'cc-maj7',
  title: 'Major 7ths',
  level: 2,
  minutes: 7,
  summary: 'Dreamy chords: add the note just below the top.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Dreamy and soft',
      text: [
        'A major 7th adds the note a half step below the root\'s octave. Cmaj7 is C E G B. Fmaj7 is F A C E.',
        'They sound soft and dreamy — great for slow songs.',
      ],
      chords: ['Cmaj7', 'Fmaj7'],
      sound: { kind: 'chords', chords: ['C', 'Cmaj7', 'F', 'Fmaj7'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Play Cmaj7',
      play: {
        prompt: 'Play Cmaj7: C, E, G and B.',
        target: { kind: 'chord', chord: 'Cmaj7' },
        show: 'hint',
        hints: ['A C chord plus one more note', 'Add B, the white key just below the next C'],
      },
    },
    {
      id: 'p2',
      kind: 'play',
      title: 'Play Fmaj7',
      play: {
        prompt: 'Play Fmaj7: F, A, C and E.',
        target: { kind: 'chord', chord: 'Fmaj7' },
        show: 'hint',
        hints: ['An F chord plus one more note', 'Add E, just below the next F'],
      },
    },
    colour('c1', 'Try it in the Colour lab', 'Play the major 7th chords when they come round — 2 times.', POP_AXIS, 'maj7', 2),
  ],
  recap: [
    { id: 'play-fmaj7', kind: 'play', play: { prompt: 'Play Fmaj7.', target: { kind: 'chord', chord: 'Fmaj7' }, show: 'none' } },
    {
      id: 'cmaj7-adds',
      kind: 'quiz',
      quiz: {
        question: 'Cmaj7 adds which note to C E G?',
        options: ['B', 'B♭', 'D'],
        answer: 0,
        explain: 'Cmaj7 is C E G B; B♭ would make C7 instead.',
      },
    },
  ],
};

const CC_M7: Lesson = {
  id: 'cc-m7',
  title: 'Minor 7ths',
  level: 2,
  minutes: 7,
  summary: 'Mellow minor chords with one extra note.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Mellow minors',
      text: [
        'A minor 7th adds the note a whole step below the root\'s octave. Am7 is A C E G. Dm7 is D F A C. Em7 is E G B D.',
        'They sound mellow and relaxed — soul and jazz love them.',
      ],
      chords: ['Am7', 'Dm7', 'Em7'],
      sound: { kind: 'chords', chords: ['Am', 'Am7'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Play Am7',
      play: {
        prompt: 'Play Am7: A, C, E and G.',
        target: { kind: 'chord', chord: 'Am7' },
        show: 'hint',
        hints: ['An A minor chord plus one more note', 'Add G, the white key just below the next A'],
      },
    },
    {
      id: 'p2',
      kind: 'play',
      title: 'Play Dm7',
      play: {
        prompt: 'Play Dm7: D, F, A and C.',
        target: { kind: 'chord', chord: 'Dm7' },
        show: 'hint',
        hints: ['A D minor chord plus one more note', 'All white keys: D F A C'],
      },
    },
    colour('c1', 'Try it in the Colour lab', 'Play the minor 7th chord when it comes round — 2 times.', DOO_WOP, 'm7', 2),
  ],
  recap: [
    { id: 'play-em7', kind: 'play', play: { prompt: 'Play Em7: E, G, B and D.', target: { kind: 'chord', chord: 'Em7' }, show: 'none' } },
    {
      id: 'am7-notes',
      kind: 'quiz',
      quiz: {
        question: 'Am7 is…',
        options: ['A C E G', 'A C♯ E G', 'A C E F'],
        answer: 0,
        explain: 'Am7 is the A minor chord A C E plus G.',
      },
    },
  ],
};

const CC_DOM7: Lesson = {
  id: 'cc-dom7',
  title: 'Dominant 7ths',
  level: 2,
  minutes: 7,
  summary: 'The 7th chord that pulls you home.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'The pull towards home',
      text: [
        'G7 is G B D F. It wants to go to C: the F falls to E and the B rises to C.',
        'Every major chord can do this. D7 is D F♯ A C, and it pulls towards G.',
      ],
      chords: ['G7', 'C', 'D7'],
      sound: { kind: 'chords', chords: ['G7', 'C'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Pull and land',
      play: {
        prompt: 'Play G7, then land on C.',
        target: { kind: 'sequence', items: [{ chord: 'G7' }, { chord: 'C' }] },
        show: 'hint',
        hints: ['G7 is G B D F', 'Then F falls to E and B rises to C'],
        sound: { kind: 'chords', chords: ['G7', 'C'] },
      },
    },
    colour('c1', 'Try it in the Colour lab', 'Play the G7 when it comes round and hear it pull home — 2 times.', FOLK, 'dominant7', 2),
  ],
  recap: [
    { id: 'play-d7', kind: 'play', play: { prompt: 'Play D7: D, F♯, A and C.', target: { kind: 'chord', chord: 'D7' }, show: 'none' } },
    {
      id: 'g7-goes',
      kind: 'quiz',
      quiz: {
        question: 'G7 wants to go to…',
        options: ['C', 'F', 'Am'],
        answer: 0,
        explain: 'In G7 the F falls to E and the B rises to C, so it lands on C.',
      },
    },
  ],
};

// ─── Unit 3: Moving bass lines ──────────────────────────────────────────────

const D_SLASH_QUIZ: QuizSpec = {
  question: 'In D/F♯ the lowest note is…',
  options: ['F♯', 'D', 'A'],
  answer: 0,
  explain: 'The letter after the slash is the bass: D/F♯ is a D chord with F♯ at the bottom.',
};

const CC_SLASH: Lesson = {
  id: 'cc-slash',
  title: 'Slash chords',
  level: 2,
  minutes: 7,
  summary: 'The letter after the slash is the bass note.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Read the slash',
      text: [
        'In a slash chord the letter after the slash is the bass — the lowest note, usually in your left hand. C/E is a C chord with E at the bottom: E G C.',
        'G/B is G with B at the bottom: B D G. D/F♯ is D (D F♯ A) with F♯ at the bottom.',
      ],
      chords: ['C/E', 'G/B', 'D/F#'],
      sound: { kind: 'chords', chords: ['C', 'C/E', 'G', 'G/B'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Play C/E',
      play: {
        prompt: 'Play C/E: E at the bottom (your left hand is fine), then C and G above.',
        target: { kind: 'chord', chord: 'C/E' },
        show: 'hint',
        hints: ['The notes are C, E and G', 'Make E the lowest one'],
      },
    },
    {
      id: 'p2',
      kind: 'play',
      title: 'Play G/B',
      play: {
        prompt: 'Play G/B: B at the bottom, then D and G.',
        target: { kind: 'chord', chord: 'G/B' },
        show: 'hint',
        hints: ['The notes are G, B and D', 'Make B the lowest one'],
      },
    },
    { id: 'q1', kind: 'quiz', title: 'Quick question', quiz: { type: 'fixed', spec: D_SLASH_QUIZ } },
  ],
  recap: [
    { id: 'play-c-over-e', kind: 'play', play: { prompt: 'Play C/E: E at the bottom.', target: { kind: 'chord', chord: 'C/E' }, show: 'none' } },
    { id: 'slash-bass', kind: 'quiz', quiz: D_SLASH_QUIZ },
  ],
};

const CC_PASSING_BASS: Lesson = {
  id: 'cc-passing-bass',
  title: 'Walking the bass',
  level: 3,
  minutes: 9,
  summary: 'Slash chords that walk the bass down step by step.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Step down the bass',
      text: [
        'Put a slash chord between two chords and the bass walks: C → G/B → Am walks C, B, A. F → C/E → Dm walks F, E, D.',
        'Am/G keeps A minor on top and steps the bass on down to G.',
      ],
      chords: ['C', 'G/B', 'Am', 'Am/G', 'F', 'C/E', 'Dm', 'G'],
      sound: { kind: 'chords', chords: ['C', 'G/B', 'Am'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Walk down',
      play: {
        prompt: 'Play C, G/B, Am — the bottom note steps down C, B, A.',
        target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'G/B' }, { chord: 'Am' }] },
        show: 'hint',
        hints: ['G/B: B at the bottom, then D and G', 'Am: A at the bottom, then C and E'],
        sound: { kind: 'chords', chords: ['C', 'G/B', 'Am'] },
      },
    },
    colour('c1', 'Try it in the Colour lab', 'Play the passing slash chord between C and A minor — 2 times.', DOO_WOP, 'walking-bass', 2),
    {
      id: 'pr1',
      kind: 'practice',
      title: 'A walking bass line',
      text: 'Both hands. The bass walks down C B A G F E D, then jumps to G.',
      chart: { from: 'bars', bars: 'C|G/B|Am|Am/G|F|C/E|Dm|G', key: 'C', beatsPerBar: 4 },
      styleId: 'pulse',
      hands: 'both',
      goal: { accuracy: 0.8, mode: 'wait' },
    },
  ],
  recap: [
    { id: 'play-am-over-g', kind: 'play', play: { prompt: 'Play Am/G: G at the bottom, then A, C and E.', target: { kind: 'chord', chord: 'Am/G' }, show: 'none' } },
    {
      id: 'join-c-am',
      kind: 'quiz',
      quiz: {
        question: 'Which bass note joins C to Am?',
        options: ['B', 'D', 'F'],
        answer: 0,
        explain: 'C, B, A: the G/B chord puts B in the bass between them.',
      },
    },
  ],
};

const CC_PEDAL_SIX: Lesson = {
  id: 'cc-pedal-six',
  title: 'Pedal notes and 6ths',
  level: 3,
  minutes: 8,
  summary: 'Hold the bass while the chords move, and add a vintage 6th.',
  helpfulFirst: HELPFUL,
  steps: [
    {
      id: 'r1',
      kind: 'read',
      title: 'Hold the bass',
      text: [
        'A pedal holds one bass note while the chords above it move: C, then F/C, then C again — the C stays at the bottom.',
        'C6 is C E G A: a C chord with the 6th, A, added. It sounds warm and vintage.',
      ],
      chords: ['C', 'F/C', 'C6'],
      sound: { kind: 'chords', chords: ['C', 'F/C', 'C', 'C6'] },
    },
    {
      id: 'p1',
      kind: 'play',
      title: 'Play C6',
      play: {
        prompt: 'Play C6: C, E, G and A.',
        target: { kind: 'chord', chord: 'C6' },
        show: 'hint',
        hints: ['A C chord plus one more note', 'Add A, just above G'],
      },
    },
    {
      id: 'p2',
      kind: 'play',
      title: 'Over a pedal',
      play: {
        prompt: 'Play C, F/C, C — keep C at the bottom the whole time.',
        target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'F/C' }, { chord: 'C' }] },
        show: 'hint',
        hints: ['F/C is C F A', 'Keep your thumb on C'],
      },
    },
    colour('c1', 'Pedal in the Colour lab', 'Play the loop over a pedal: every chord keeps C in the bass.', POP_AXIS, 'pedal', 1),
    colour('c2', 'Added 6th in the Colour lab', 'Play the C6 when it comes round.', FOLK, 'six', 1),
  ],
  recap: [
    { id: 'play-c6', kind: 'play', play: { prompt: 'Play C6.', target: { kind: 'chord', chord: 'C6' }, show: 'none' } },
    {
      id: 'pedal-is',
      kind: 'quiz',
      quiz: {
        question: 'A pedal note is…',
        options: ['a bass note held while the chords change', 'a loud accent'],
        answer: 0,
        explain: 'A pedal is a held bass note under moving chords.',
      },
    },
  ],
};

// ─── Course ─────────────────────────────────────────────────────────────────

export const COLOUR_CHORDS: Course = {
  id: 'colour-chords',
  title: 'Colour Your Chords',
  tagline: 'Make plain chords sound rich.',
  description:
    'Uses the Colour lab. Helpful first: First Steps (C, F, G and A minor). Learn sus chords, added 9ths, ' +
    'open voicings, sevenths, slash chords and walking bass lines — small changes that make a big difference.',
  icon: 'colour',
  units: [
    {
      id: 'cc-first',
      title: 'First colours',
      summary: 'Sus chords, added 9ths, open voicings and inversions.',
      lessons: [CC_SUS, CC_ADD9, CC_OPEN, CC_INVERSIONS],
      check: {
        intro: 'Play three coloured chords. No lights — take your time.',
        items: [
          { id: 'csus4', kind: 'play', play: { prompt: 'Play Csus4: C, F and G.', target: { kind: 'chord', chord: 'Csus4' }, show: 'none' } },
          { id: 'gadd9', kind: 'play', play: { prompt: 'Play Gadd9: G, A, B and D.', target: { kind: 'chord', chord: 'Gadd9' }, show: 'none' } },
          { id: 'f-over-c', kind: 'play', play: { prompt: 'Play F/C: C at the bottom, then F and A.', target: { kind: 'chord', chord: 'F/C' }, show: 'none' } },
        ],
      },
    },
    {
      id: 'cc-sevenths',
      title: 'Sevenths',
      summary: 'Major 7ths, minor 7ths and the dominant 7th.',
      lessons: [CC_MAJ7, CC_M7, CC_DOM7],
    },
    {
      id: 'cc-bass',
      title: 'Moving bass lines',
      summary: 'Slash chords, walking bass lines and pedal notes.',
      lessons: [CC_SLASH, CC_PASSING_BASS, CC_PEDAL_SIX],
    },
  ],
};
