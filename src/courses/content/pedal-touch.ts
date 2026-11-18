/**
 * Course: Pedal & Touch (`pedal-touch`, prefix `pt-`).
 * How it should SOUND, not only which keys: soft and loud, even, a lean on beat 1, long and short, bass
 * under the chords — then the sustain pedal: what it does, changing it with the chord, and when to leave
 * it alone — and finally both together in a ballad and a waltz.
 *
 * Every lesson works without a piano:
 * - the pedal is the virtual one (hold Space or V, or the on-screen Pedal control), so pedal tasks and
 *   pedal goals are always checked;
 * - touch needs a touch-sensitive piano. On the computer keyboard or the on-screen keys (or a keyboard
 *   that sends one fixed velocity) touch rules and touch goals are waived: the "Hear it" example teaches
 *   the touch, any touch passes, and the step says a connected piano lets the app check it.
 *
 * What each feel asks for (accents, held or short, pedal advice) comes from the style's feel record in
 * core/patterns.ts — the copy below describes those records, it does not invent its own. Nothing in this
 * course lights anything but the keys to press now, steadily.
 *
 * Chords: C, F, G and A minor only (all taught in First Steps). Chord charts and patterns only.
 * Ids are forever (see docs/COURSES.md). Content files import only ../types, type-only.
 */
import type { ChartSpec, Course, PlayItem, QuizSpec, SoundPart, SoundSpec, Step } from '../types';

// ─── Charts ─────────────────────────────────────────────────────────────────

const AXIS_C: ChartSpec = { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' };
const FOLK_C: ChartSpec = { from: 'numerals', numerals: ['I', 'IV', 'I', 'V'], key: 'C' };
const WALTZ_C: ChartSpec = { from: 'numerals', numerals: ['I', 'IV', 'I', 'V'], key: 'C', beatsPerBar: 3 };

// ─── Sounds ("Hear it") ─────────────────────────────────────────────────────

const SOFT = 38;
const LOUD = 112;
const FIRM = 104;
const LIGHT = 48;

/** A C chord softly, then loudly. */
const SOFT_THEN_LOUD: SoundSpec = {
  kind: 'sequence',
  parts: [{ kind: 'chords', chords: ['C'], velocity: SOFT }, { kind: 'chords', chords: ['C'], velocity: LOUD }],
};
/** Three C chords: soft, medium, loud. */
const THREE_STEPS: SoundSpec = {
  kind: 'sequence',
  gapBeats: 0.5,
  parts: [
    { kind: 'chords', chords: ['C'], velocity: SOFT },
    { kind: 'chords', chords: ['C'], velocity: 72 },
    { kind: 'chords', chords: ['C'], velocity: LOUD },
  ],
};
const EVEN_FOUR: SoundSpec = { kind: 'chords', chords: ['C', 'F', 'G', 'C'], velocity: 72 };
const EVEN_FOUR_SOFT: SoundSpec = { kind: 'chords', chords: ['C', 'F', 'G', 'C'], velocity: 46 };

const low = (note: string, velocity: number): SoundPart => ({ kind: 'notes', notes: [note], beats: 1, velocity });
const block = (notes: string[], velocity: number, beats = 1): SoundPart => ({ kind: 'notes', notes, together: true, beats, velocity });
const C_BLOCK = ['C4', 'E4', 'G4'];
const F_BLOCK = ['C4', 'F4', 'A4'];

/** Oom-pah-pah twice: the low C firm, the chord light on 2 and 3. */
const WALTZ_LEAN: SoundSpec = {
  kind: 'sequence',
  gapBeats: 0,
  bpm: 112,
  parts: [low('C3', FIRM), block(C_BLOCK, LIGHT), block(C_BLOCK, LIGHT), low('C3', FIRM), block(C_BLOCK, LIGHT), block(C_BLOCK, LIGHT)],
};
/** Three C chords: firm, light, light. */
const FIRM_LIGHT_LIGHT: SoundSpec = {
  kind: 'sequence',
  gapBeats: 0,
  bpm: 112,
  parts: [block(C_BLOCK, FIRM), block(C_BLOCK, LIGHT), block(C_BLOCK, LIGHT)],
};
/** Two bars of four: ONE two three four. */
const FOUR_LEAN: SoundSpec = {
  kind: 'sequence',
  gapBeats: 0,
  bpm: 100,
  parts: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => block(C_BLOCK, i % 4 === 0 ? FIRM : LIGHT)),
};
const HELD: SoundSpec = { kind: 'notes', notes: C_BLOCK, together: true, beats: 4, bpm: 72 };
const SHORT_FOUR: SoundSpec = {
  kind: 'sequence',
  gapBeats: 0.75,
  bpm: 92,
  parts: [0, 1, 2, 3].map(() => block(C_BLOCK, 84, 0.25)),
};
/** Low C firm, C chord light; low F firm, F chord light. */
const BASS_UNDER: SoundSpec = {
  kind: 'sequence',
  gapBeats: 0,
  bpm: 84,
  parts: [low('C3', FIRM), block(C_BLOCK, LIGHT, 2), low('F3', FIRM), block(F_BLOCK, LIGHT, 2)],
};
const CHANGE_CLEAN: SoundSpec = { kind: 'chords', chords: ['C', 'G'], beats: 3, bpm: 76 };
const CHANGE_BLURRED: SoundSpec = { kind: 'chords', chords: ['C', 'G'], beats: 3, bpm: 76, blur: true };

// ─── Small builders (data only) ─────────────────────────────────────────────

function quizStep(id: string, title: string, spec: QuizSpec): Step {
  return { id, kind: 'quiz', title, quiz: { type: 'fixed', spec } };
}

const chords = (...symbols: string[]): PlayItem[] => symbols.map((chord) => ({ chord }));

const NO_PEDAL_HINT = 'No pedal? Hold Space or V on your computer, or press and hold the Pedal button on screen';

// ─── The course ─────────────────────────────────────────────────────────────

export const PEDAL_TOUCH: Course = {
  id: 'pedal-touch',
  title: 'Pedal & Touch',
  tagline: 'Make it sound like music, not only like the right keys.',
  description:
    'Soft and loud, a lean on beat 1, long and short notes, a firm bass under light chords — and the sustain pedal: what it does, how to change it with the chord, and when to leave it alone. Works without a pedal, too: hold Space.',
  icon: 'pedal',
  units: [
    // ═══ Unit 1: Touch ═══════════════════════════════════════════════════════
    {
      id: 'pt-touch',
      title: 'Touch',
      summary: 'How firmly, how long, and which hand leads.',
      check: {
        intro: 'Know your way around touch already? Three quick questions.',
        items: [
          {
            id: 'louder-how',
            kind: 'quiz',
            quiz: {
              question: 'What makes a piano note louder?',
              options: ['Pressing the key faster and more firmly', 'Holding the key down longer', 'Pressing the key twice'],
              answer: 0,
              explain: 'The faster the key goes down, the louder the note. How long you hold it changes its length, not its loudness.',
            },
          },
          {
            id: 'waltz-weight',
            kind: 'quiz',
            quiz: {
              question: 'A waltz counts 1-2-3. Which beat gets a little extra weight?',
              options: ['Beat 1', 'Beat 2', 'Beat 3'],
              answer: 0,
              explain: 'Firm on 1, light on 2 and 3: oom-pah-pah.',
            },
          },
          {
            id: 'which-hand',
            kind: 'quiz',
            quiz: {
              question: 'In most accompaniments, which part is played a little firmer?',
              options: ['The left-hand bass', 'The right-hand chords', 'Whichever hand is higher'],
              answer: 0,
              explain: 'The bass is the floor of the sound; the chords sit lightly on top of it.',
            },
          },
        ],
        pass: 0.67,
      },
      lessons: [
        // ─── 1. Soft and loud ──────────────────────────────────────────────
        {
          id: 'pt-soft-loud',
          title: 'Soft and loud',
          level: 1,
          minutes: 4,
          summary: 'One chord, two sounds: play it softly, then loudly.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'A key is not a switch',
              text: [
                'Press a piano key gently and the note is soft. Press it faster and more firmly and it is loud. The keys are the same — the sound is not.',
                'For soft, stay close to the keys and press lightly. For loud, let the weight of your arm sink in. Loud is firm, not hard: your hand stays loose.',
              ],
              sound: SOFT_THEN_LOUD,
              chords: ['C'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Soft, then loud',
              play: {
                prompt: 'Play a C chord softly. Then play it again, loudly.',
                target: { kind: 'sequence', items: chords('C', 'C') },
                touch: { kind: 'louder' },
                sound: SOFT_THEN_LOUD,
                show: 'hint',
                hints: ['C, E and G together — twice', 'Let go of the keys after the soft one, then play the loud one'],
                success: 'Soft, then loud. That is touch.',
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Three steps up',
              play: {
                prompt: 'Now three C chords, each a little louder than the last: soft, medium, loud.',
                target: { kind: 'sequence', items: chords('C', 'C', 'C') },
                touch: { kind: 'louder' },
                sound: THREE_STEPS,
                show: 'hint',
                hints: ['Start softer than you think you need to', 'Three C chords: let go between each one'],
                success: 'Three clear steps from soft to loud.',
              },
            },
            quizStep('q1', 'What makes it louder?', {
              question: 'What makes a piano note louder?',
              options: ['Pressing the key faster and more firmly', 'Holding the key down longer', 'Pressing a key further to the right'],
              answer: 0,
              explain: 'How fast the key goes down decides how loud the note is.',
            }),
          ],
          recap: [
            {
              id: 'soft-how',
              kind: 'quiz',
              quiz: {
                question: 'How do you play a piano note softly?',
                options: ['Stay close to the key and press it gently', 'Press the key as fast as you can', 'Hold the key down for a long time'],
                answer: 0,
                explain: 'A gentle, slower press makes a soft note.',
              },
            },
            {
              id: 'soft-loud',
              kind: 'play',
              play: {
                prompt: 'Play a C chord softly, then once more loudly.',
                target: { kind: 'sequence', items: chords('C', 'C') },
                touch: { kind: 'louder' },
                sound: SOFT_THEN_LOUD,
                show: 'none',
              },
            },
          ],
        },

        // ─── 2. Even hands ─────────────────────────────────────────────────
        {
          id: 'pt-even',
          title: 'Even hands',
          level: 1,
          minutes: 4,
          summary: 'Four chords at one steady strength.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Steady, like walking',
              text: [
                'Much of the time a song wants every chord at about the same strength — steady, like footsteps. One chord that jumps out sounds like a bump in the road.',
                'Feel the same weight in your hand each time. Listen more than you look: your ears tell you if one chord was louder.',
              ],
              sound: EVEN_FOUR,
              chords: ['C', 'F', 'G'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Four even chords',
              play: {
                prompt: 'Play C, F, G and C — four chords, the same strength each time.',
                target: { kind: 'sequence', items: chords('C', 'F', 'G', 'C') },
                touch: { kind: 'even' },
                sound: EVEN_FOUR,
                show: 'hint',
                hints: ['C, then F, then G, then C again', 'Take your time: an even touch matters more than speed'],
                success: 'Four chords, one steady strength.',
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Even and quiet',
              play: {
                prompt: 'The same four chords, quietly this time: C, F, G and C, all equally soft.',
                target: { kind: 'sequence', items: chords('C', 'F', 'G', 'C') },
                touch: { kind: 'even' },
                sound: EVEN_FOUR_SOFT,
                show: 'hint',
                hints: ['C, then F, then G, then C again', 'Soft and even is the hardest: go slowly'],
                success: 'Quiet and even — that takes control.',
              },
            },
            quizStep('q1', 'What is even?', {
              question: 'An even touch means…',
              options: ['Every chord at about the same strength', 'Every chord louder than the one before', 'Playing only the white keys'],
              answer: 0,
              explain: 'Even means no chord sticks out: they all have about the same strength.',
            }),
          ],
          recap: [
            {
              id: 'even-means',
              kind: 'quiz',
              quiz: {
                question: 'What does an even touch mean?',
                options: ['No chord sticks out: all about equally strong', 'Each chord a little louder than the last', 'Short notes only'],
                answer: 0,
                explain: 'Even means all the chords have about equal strength.',
              },
            },
            {
              id: 'even-four',
              kind: 'play',
              play: {
                prompt: 'Play C, F, G and C: four chords, all equally strong.',
                target: { kind: 'sequence', items: chords('C', 'F', 'G', 'C') },
                touch: { kind: 'even' },
                sound: EVEN_FOUR,
                show: 'none',
              },
            },
          ],
        },

        // ─── 3. Lean on beat 1 ─────────────────────────────────────────────
        {
          id: 'pt-lean-on-one',
          title: 'Lean on beat 1',
          level: 1,
          minutes: 5,
          summary: 'Firm on 1, light on the rest: the bar starts to dance.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Even is not always right',
              text: [
                'Music moves in bars, and beat 1 is where each bar lands. Give beat 1 a little weight and play the other beats lighter, and the music starts to sway.',
                'A waltz counts 1-2-3: firm, light, light. A low note on 1, then the chord on 2 and 3. Say it as you play: OOM-pah-pah.',
              ],
              sound: WALTZ_LEAN,
              refs: [{ label: 'Hear a waltz', sound: { kind: 'groove', chart: WALTZ_C, styleId: 'waltz', bars: 4 } }],
              chords: ['C'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Oom-pah-pah',
              play: {
                prompt: 'Count 1-2-3, twice: the low C firmly on 1, then the C chord lightly on 2 and on 3.',
                target: {
                  kind: 'sequence',
                  octave: 'exact',
                  items: [{ note: 'C3' }, { chord: 'C' }, { chord: 'C' }, { note: 'C3' }, { chord: 'C' }, { chord: 'C' }],
                },
                touch: { kind: 'lean', every: 3 },
                sound: WALTZ_LEAN,
                show: 'hint',
                hints: ['The low C is the C to the left of middle C', 'Low C, chord, chord — and once more'],
                success: 'Oom-pah-pah: firm, light, light.',
              },
            },
            {
              id: 'r2',
              kind: 'read',
              title: 'The same in four',
              text: [
                'Most pop songs count 1-2-3-4. The idea is the same: beat 1 leans, the others are lighter. ONE two three four.',
                'The lean is small. Think "a little more weight", not "hit it".',
              ],
              sound: FOUR_LEAN,
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'ONE two three four',
              play: {
                prompt: 'Play the C chord eight times, counting 1-2-3-4 twice: firm on 1, lighter on 2, 3 and 4.',
                target: { kind: 'sequence', items: chords('C', 'C', 'C', 'C', 'C', 'C', 'C', 'C') },
                touch: { kind: 'lean', every: 4 },
                sound: FOUR_LEAN,
                show: 'hint',
                hints: ['Eight C chords: let go between each one', 'Count out loud, and lean only on "one"'],
                success: 'ONE two three four — you can hear where the bar starts.',
              },
            },
            quizStep('q1', 'Which beat leans?', {
              question: 'A waltz counts 1-2-3. Which beat is played a little more firmly?',
              options: ['Beat 1', 'Beat 2', 'Beat 3'],
              answer: 0,
              explain: 'Firm on 1, light on 2 and 3: oom-pah-pah.',
            }),
          ],
          recap: [
            {
              id: 'waltz-lean',
              kind: 'quiz',
              quiz: {
                question: 'How does a waltz bar feel?',
                options: ['Firm, light, light', 'Light, light, firm', 'All three beats equally firm'],
                answer: 0,
                explain: 'Beat 1 leans and beats 2 and 3 are light: oom-pah-pah.',
              },
            },
            {
              id: 'firm-light-light',
              kind: 'play',
              play: {
                prompt: 'Play a C chord three times: firm, light, light.',
                target: { kind: 'sequence', items: chords('C', 'C', 'C') },
                touch: { kind: 'lean', every: 3 },
                sound: FIRM_LIGHT_LIGHT,
                show: 'none',
              },
            },
          ],
        },

        // ─── 4. Long and short ─────────────────────────────────────────────
        {
          id: 'pt-long-short',
          title: 'Long and short',
          level: 2,
          minutes: 6,
          summary: 'Hold a chord for its full length — then play it short and crisp.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'When you let go matters too',
              text: [
                'A note has a start and an end. Hold a chord for its full length and it sounds smooth and full. Let go early and you leave a gap.',
                'Both have their place. A ballad wants long, held chords. A reggae skank wants short ones: play, and let go at once — the gaps between the chords are what makes it bounce.',
              ],
              refs: [
                { label: 'Hear it held', sound: HELD },
                { label: 'Hear it short', sound: SHORT_FOUR },
              ],
              chords: ['C'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Hold it',
              play: {
                prompt: 'Play a C chord and hold it down while you count slowly to four.',
                target: { kind: 'chord', chord: 'C' },
                length: { kind: 'held', ms: 2500 },
                sound: HELD,
                show: 'hint',
                hints: ['C, E and G', 'Keep the keys down: one … two … three … four'],
                success: 'A full, long chord.',
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Short and crisp',
              play: {
                prompt: 'Now four short C chords: play and let go straight away, as if the keys were hot.',
                target: { kind: 'sequence', items: chords('C', 'C', 'C', 'C') },
                length: { kind: 'short', ms: 300 },
                sound: SHORT_FOUR,
                show: 'hint',
                hints: ['C, E and G — four times', 'Bounce off the keys: down and straight up'],
                success: 'Short and crisp — hear the gaps?',
              },
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'Short chords with the band',
              text: 'A reggae skank: short right-hand chords on beats 2 and 4. Let go of each chord at once and leave the gaps to the band.',
              chart: FOLK_C,
              styleId: 'reggae',
              hands: 'right',
              goal: { accuracy: 0.7 },
            },
            quizStep('q1', 'Which wants short chords?', {
              question: 'Which of these patterns wants short, crisp chords?',
              options: ['A reggae skank', 'A slow broken-chord ballad', 'Whole-note chords'],
              answer: 0,
              explain: 'The reggae skank is short chords on the off-beats. Ballads and whole notes are held.',
            }),
          ],
          recap: [
            {
              id: 'short-gaps',
              kind: 'quiz',
              quiz: {
                question: 'What do short, crisp chords leave between them?',
                options: ['Little gaps of silence', 'A long ringing sound', 'Extra notes'],
                answer: 0,
                explain: 'Short chords leave small gaps, and those gaps make a groove bounce.',
              },
            },
            {
              id: 'hold-c',
              kind: 'play',
              play: {
                prompt: 'Play a C chord and hold it down for a slow count of four.',
                target: { kind: 'chord', chord: 'C' },
                length: { kind: 'held', ms: 2500 },
                show: 'none',
              },
            },
          ],
        },

        // ─── 5. Bass under, chords over ────────────────────────────────────
        {
          id: 'pt-bass-under',
          title: 'Bass under, chords over',
          level: 2,
          minutes: 6,
          summary: 'A firm left-hand bass with lighter right-hand chords on top.',
          helpfulFirst: ['pt-lean-on-one'],
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Two hands, two jobs',
              text: [
                'The left hand plays the bass: the floor the whole sound stands on. Play it a little more firmly. The right hand plays the chords on top: keep those lighter.',
                'When both hands are as loud as each other, the sound gets thick and muddy. A firm bass under light chords sounds clear, and leaves room for a singer.',
              ],
              sound: BASS_UNDER,
              chords: ['C', 'F'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Firm below, light above',
              play: {
                prompt: 'Low C firmly with your left hand, then a light C chord with your right. Then low F firmly, and a light F chord.',
                target: {
                  kind: 'sequence',
                  octave: 'exact',
                  items: [{ note: 'C3' }, { chord: 'C' }, { note: 'F3' }, { chord: 'F' }],
                },
                touch: { kind: 'lean', every: 2 },
                sound: BASS_UNDER,
                show: 'hint',
                hints: ['The low C and F are to the left of middle C', 'Bass note first, then the chord: firm, light'],
                success: 'Firm bass, light chords.',
              },
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'With the band',
              text: 'A waltz: your left hand plays the bass note on 1, your right hand the chords on 2 and 3. Keep the bass a little firmer than the chords.',
              chart: WALTZ_C,
              styleId: 'waltz',
              hands: 'both',
              goal: { accuracy: 0.75, touch: 'bass' },
            },
            quizStep('q1', 'Which hand leads?', {
              question: 'In most accompaniments, which part is played a little more firmly?',
              options: ['The left-hand bass', 'The right-hand chords', 'Neither: both as loud as possible'],
              answer: 0,
              explain: 'The bass is the floor of the sound. The chords sit lightly on top.',
            }),
          ],
          recap: [
            {
              id: 'bass-firm',
              kind: 'quiz',
              quiz: {
                question: 'Which hand usually plays a little more firmly when you accompany a song?',
                options: ['The left hand, on the bass', 'The right hand, on the chords', 'It never matters'],
                answer: 0,
                explain: 'A firm bass under lighter chords keeps the sound clear.',
              },
            },
            {
              id: 'both-loud',
              kind: 'quiz',
              quiz: {
                question: 'Both hands play as loudly as each other. How does it tend to sound?',
                options: ['Thick and muddy', 'Clear and light', 'Faster'],
                answer: 0,
                explain: 'Equal loudness in both hands makes the sound thick. Lighter chords over a firm bass clear it up.',
              },
            },
          ],
        },
      ],
    },

    // ═══ Unit 2: The pedal ═══════════════════════════════════════════════════
    {
      id: 'pt-pedal',
      title: 'The pedal',
      summary: 'What it does, how to change it with the chord, and when to leave it alone.',
      check: {
        intro: 'Used a sustain pedal before? Show us and skip ahead.',
        items: [
          {
            id: 'pedal-does',
            kind: 'quiz',
            quiz: {
              question: 'What does the sustain pedal do while it is held down?',
              options: ['Notes keep ringing after you let go of the keys', 'Notes get louder', 'Notes get shorter'],
              answer: 0,
              explain: 'With the pedal down, notes ring on until the pedal comes up.',
            },
          },
          {
            id: 'pedal-when',
            kind: 'quiz',
            quiz: {
              question: 'At a chord change, when does the pedal come up?',
              options: ['Just as you play the new chord', 'A whole beat before the new chord', 'Never: it stays down'],
              answer: 0,
              explain: 'Up as you play the new chord, then straight back down.',
            },
          },
          {
            id: 'pedal-none',
            kind: 'quiz',
            quiz: {
              question: 'Which of these sounds best with no pedal at all?',
              options: ['Short off-beat reggae chords', 'A slow ballad in broken chords', 'Whole-note chords under a singer'],
              answer: 0,
              explain: 'Short chords need the gaps between them. The pedal would fill the gaps in.',
            },
          },
        ],
        pass: 0.67,
      },
      lessons: [
        // ─── 1. What the pedal does ────────────────────────────────────────
        {
          id: 'pt-what-pedal-does',
          title: 'What the pedal does',
          level: 1,
          minutes: 4,
          summary: 'Pedal down and the notes ring on. Pedal up and they stop.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'The right-hand pedal',
              text: [
                'The pedal on the right is the sustain pedal. While your foot holds it down, notes keep ringing after you let go of the keys. Lift your foot and they stop.',
                'Keep your heel on the floor and press with the front of your foot.',
                'No pedal? No problem: in this app you can hold Space or V on your computer, or press and hold the Pedal button on the screen. It does the same job.',
              ],
              chords: ['C', 'F'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Let it ring',
              play: {
                prompt: 'Pedal down. Play a C chord. Lift your hands — it keeps ringing. Then lift the pedal.',
                target: { kind: 'chord', chord: 'C' },
                pedal: { kind: 'ring' },
                show: 'hint',
                hints: [NO_PEDAL_HINT, 'Pedal first, then C, E and G — and keep the pedal down while you lift your hands'],
                success: 'It rang until you lifted the pedal.',
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Once more, on F',
              play: {
                prompt: 'Again with an F chord: pedal down, play F, lift your hands, listen — then lift the pedal.',
                target: { kind: 'chord', chord: 'F' },
                pedal: { kind: 'ring' },
                show: 'hint',
                hints: [NO_PEDAL_HINT, 'F, A and C — keep the pedal down while you lift your hands'],
                success: 'The pedal held the sound for you.',
              },
            },
            quizStep('q1', 'Hands off, pedal down', {
              question: 'You let go of the keys but the pedal is still down. What do you hear?',
              options: ['The notes keep ringing', 'Silence', 'The notes get louder'],
              answer: 0,
              explain: 'The pedal holds the notes until it comes up.',
            }),
          ],
          recap: [
            {
              id: 'pedal-does',
              kind: 'quiz',
              quiz: {
                question: 'What does the sustain pedal do while it is down?',
                options: ['It lets notes ring on after you let go of the keys', 'It makes every note louder', 'It makes every note shorter'],
                answer: 0,
                explain: 'Pedal down: the notes ring on. Pedal up: they stop.',
              },
            },
            {
              id: 'ring-c',
              kind: 'play',
              play: {
                prompt: 'Pedal down (or hold Space), play a C chord, lift your hands, then lift the pedal.',
                target: { kind: 'chord', chord: 'C' },
                pedal: { kind: 'ring' },
                show: 'none',
              },
            },
          ],
        },

        // ─── 2. Change with the chord ──────────────────────────────────────
        {
          id: 'pt-change-with-chord',
          title: 'Change with the chord',
          level: 2,
          minutes: 6,
          summary: 'Up as you play the new chord, then straight back down.',
          helpfulFirst: ['pt-what-pedal-does'],
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Why the pedal has to change',
              text: [
                'Keep the pedal down through a chord change and the old chord rings on under the new one. The two blur together.',
                'So the pedal changes when the chord changes. Listen to both: the blurred change, and the clean one.',
              ],
              refs: [
                { label: 'Hear it blurred', sound: CHANGE_BLURRED },
                { label: 'Hear it clean', sound: CHANGE_CLEAN },
              ],
              chords: ['C', 'G', 'Am', 'F'],
            },
            {
              id: 'r2',
              kind: 'read',
              title: 'Up-down, as you play',
              text: [
                'Here is the trick. The pedal comes UP at the very moment your fingers play the new chord, and goes DOWN again right after. Your foot is a tiny bit behind your hands.',
                'Say "up-down" as you play: fingers and "up" together, then "down". It feels backwards at first. It clicks quickly.',
              ],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'One clean change',
              play: {
                prompt: 'Hold the pedal down and play C. Then play G: pedal up as you play it, then straight back down.',
                target: { kind: 'sequence', items: chords('C', 'G') },
                pedal: { kind: 'change' },
                show: 'hint',
                hints: [NO_PEDAL_HINT, 'C under the pedal first. Then G — and "up-down" with your foot as G sounds'],
                success: 'A clean change: C stopped, G rings.',
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Four chords, three changes',
              play: {
                prompt: 'Now C, G, A minor and F. Pedal down for C, then an "up-down" with each new chord.',
                target: { kind: 'sequence', items: chords('C', 'G', 'Am', 'F') },
                pedal: { kind: 'change' },
                show: 'hint',
                hints: [NO_PEDAL_HINT, 'Take all the time you need between chords — only the change itself is quick'],
                success: 'Three clean changes in a row.',
              },
            },
            quizStep('q1', 'When does it come up?', {
              question: 'At a chord change, when does the pedal come up?',
              options: ['Just as you play the new chord', 'Well before the new chord', 'It stays down the whole time'],
              answer: 0,
              explain: 'Up as the new chord sounds, then down again to catch it.',
            }),
          ],
          recap: [
            {
              id: 'up-when',
              kind: 'quiz',
              quiz: {
                question: 'You change from one chord to the next with the pedal. When does your foot come up?',
                options: ['Just as you play the new chord', 'A long time before it', 'Only at the end of the song'],
                answer: 0,
                explain: 'The pedal comes up as the new chord sounds, and goes straight back down.',
              },
            },
            {
              id: 'blur-why',
              kind: 'quiz',
              quiz: {
                question: 'Two chords ring together in a blur. What did the pedal do?',
                options: ['It stayed down through the change', 'It came up too early', 'It was never pressed'],
                answer: 0,
                explain: 'A pedal held through the change keeps the old chord ringing under the new one.',
              },
            },
            {
              id: 'change-c-g',
              kind: 'play',
              play: {
                prompt: 'Hold the pedal (or Space) and play C. Then play G with a clean pedal change: up as you play, then down.',
                target: { kind: 'sequence', items: chords('C', 'G') },
                pedal: { kind: 'change' },
                show: 'none',
              },
            },
          ],
        },

        // ─── 3. Pedal a ballad ─────────────────────────────────────────────
        {
          id: 'pt-pedal-ballad',
          title: 'Pedal a ballad',
          level: 2,
          minutes: 6,
          summary: 'A flowing four-chord loop with one pedal change per chord.',
          helpfulFirst: ['pt-change-with-chord'],
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'One pedal per chord',
              text: [
                'A broken-chord ballad plays the chord one note at a time. With the pedal, those single notes melt into one warm sound — as long as each chord gets its own pedal.',
                'So: one "up-down" on the first note of every new chord, and nothing in between. Your foot rests on the pedal for the rest of the bar.',
              ],
              sound: { kind: 'groove', chart: AXIS_C, styleId: 'broken', bars: 4, hands: 'right' },
              chords: ['C', 'G', 'Am', 'F'],
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'The loop, with the pedal',
              text: 'C, G, A minor, F in broken chords with your right hand. Change the pedal with each chord: up as you play the first note of the new chord, then straight back down.',
              chart: AXIS_C,
              styleId: 'broken',
              hands: 'right',
              goal: { accuracy: 0.7, pedal: { clean: 0.6 } },
            },
            quizStep('q1', 'How many changes?', {
              question: 'A loop has four chords, one per bar. How many pedal changes does one time round need?',
              options: ['Four: one for each chord', 'One, at the very start', 'Sixteen: one on every beat'],
              answer: 0,
              explain: 'One pedal change per chord, on the first note of the chord.',
            }),
          ],
          recap: [
            {
              id: 'ballad-pedal',
              kind: 'quiz',
              quiz: {
                question: 'In a slow broken-chord ballad, when do you change the pedal?',
                options: ['With each new chord', 'On every single note', 'Never'],
                answer: 0,
                explain: 'One pedal change per chord keeps the sound warm and clear.',
              },
            },
            {
              id: 'pedal-rest',
              kind: 'quiz',
              quiz: {
                question: 'Between two chord changes in a ballad, what does your pedal foot do?',
                options: ['It stays down and rests', 'It pumps up and down on every beat', 'It comes off the pedal'],
                answer: 0,
                explain: 'The pedal stays down for the whole chord and only changes when the chord changes.',
              },
            },
          ],
        },

        // ─── 4. When to leave it alone ─────────────────────────────────────
        {
          id: 'pt-leave-it',
          title: 'When to leave it alone',
          level: 2,
          minutes: 5,
          summary: 'Some grooves need the gaps: play them with no pedal.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'The pedal is not always your friend',
              text: [
                'Some grooves live on the tiny silences between the chords: the reggae skank, shuffle and boogie, swing, bossa nova. The pedal fills those silences in, and the bounce is gone.',
                'For these, keep your foot flat on the floor. The practice screen tells you for every pattern: look for "Pedal: leave it alone".',
              ],
              sound: { kind: 'groove', chart: AXIS_C, styleId: 'reggae', bars: 4 },
              chords: ['C', 'G', 'Am', 'F'],
            },
            quizStep('q1', 'Pedal or no pedal?', {
              question: 'Which of these wants no pedal at all?',
              options: ['A reggae skank with short off-beat chords', 'A slow ballad in broken chords', 'Whole-note chords under a singer'],
              answer: 0,
              explain: 'The skank is short chords with gaps between them. The other two are held and like the pedal.',
            }),
            quizStep('q2', 'Why not?', {
              question: 'Why does the pedal spoil a short, bouncy groove?',
              options: ['It fills in the gaps between the chords', 'It makes the piano quieter', 'It changes the chords'],
              answer: 0,
              explain: 'The pedal makes short chords ring on, so the gaps that make the bounce disappear.',
            }),
            {
              id: 'pr1',
              kind: 'practice',
              title: 'A dry groove',
              text: 'Short right-hand chords on beats 2 and 4 over C, G, A minor and F. Feet flat on the floor: no pedal this time.',
              chart: AXIS_C,
              styleId: 'reggae',
              hands: 'right',
              goal: { accuracy: 0.7, pedal: 'dry' },
            },
          ],
          recap: [
            {
              id: 'dry-styles',
              kind: 'quiz',
              quiz: {
                question: 'Which pattern is best played without the pedal?',
                options: ['Reggae skank', 'Broken ballad', 'Whole notes'],
                answer: 0,
                explain: 'Reggae chords are short, with gaps. Shuffle, swing and bossa nova are best dry too.',
              },
            },
            {
              id: 'gaps',
              kind: 'quiz',
              quiz: {
                question: 'What does the pedal do to short, crisp chords?',
                options: ['It makes them ring on and fills the gaps', 'It makes them shorter', 'Nothing at all'],
                answer: 0,
                explain: 'With the pedal down short chords ring on, and the groove loses its bounce.',
              },
            },
          ],
        },
      ],
    },

    // ═══ Unit 3: Put it together ═════════════════════════════════════════════
    {
      id: 'pt-together',
      title: 'Put it together',
      summary: 'Pedal and touch at once: a ballad loop and a waltz.',
      lessons: [
        // ─── 1. A ballad that breathes ─────────────────────────────────────
        {
          id: 'pt-ballad-feel',
          title: 'A ballad that breathes',
          level: 3,
          minutes: 7,
          summary: 'Ballad pulse with a lean on 1 and a clean pedal change on every chord.',
          helpfulFirst: ['pt-change-with-chord', 'pt-lean-on-one'],
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Two things at once',
              text: [
                'Ballad pulse: right-hand chords on every beat over a held left-hand note. It asks for two things — a gentle lean on beat 1 (and a little on 3), and a pedal change with each chord.',
                'They fit together: the firm chord on 1 is also the moment your foot goes "up-down". Hands lean, foot follows.',
              ],
              sound: { kind: 'groove', chart: AXIS_C, styleId: 'pulse', bars: 4 },
              chords: ['C', 'G', 'Am', 'F'],
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'Right hand first',
              text: 'The right-hand chords alone: lean a little on 1 and 3, and change the pedal on every new chord.',
              chart: AXIS_C,
              styleId: 'pulse',
              hands: 'right',
              goal: { accuracy: 0.75, pedal: { clean: 0.6 } },
            },
            {
              id: 'pr2',
              kind: 'practice',
              title: 'The whole ballad',
              text: 'Both hands with the band. A gentle lean on beats 1 and 3, lighter on 2 and 4, and one clean pedal change per chord.',
              chart: AXIS_C,
              styleId: 'pulse',
              hands: 'both',
              goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.7, pedal: { clean: 0.7 }, touch: 'lean' },
            },
            quizStep('q1', 'Where is the lean?', {
              question: 'In a ballad pulse, which beats lean a little?',
              options: ['Beat 1, and a little on 3', 'Beats 2 and 4', 'None: all four the same'],
              answer: 0,
              explain: 'A gentle lean on 1 and 3 keeps a slow ballad moving.',
            }),
          ],
          recap: [
            {
              id: 'pulse-lean',
              kind: 'quiz',
              quiz: {
                question: 'Ballad pulse plays a chord on every beat. Which beats get a gentle lean?',
                options: ['1 and 3', '2 and 4', 'Only beat 4'],
                answer: 0,
                explain: 'Lean on 1, a little on 3, and keep 2 and 4 lighter.',
              },
            },
            {
              id: 'lean-and-pedal',
              kind: 'quiz',
              quiz: {
                question: 'In a pedalled ballad, what happens on the first beat of a new chord?',
                options: ['The chord leans a little and the pedal changes', 'The pedal stays down and the chord is the lightest', 'Nothing: beat 1 is silent'],
                answer: 0,
                explain: 'Beat 1 of a new chord gets the lean, and the pedal goes up-down with it.',
              },
            },
          ],
        },

        // ─── 2. A waltz that dances ────────────────────────────────────────
        {
          id: 'pt-waltz-feel',
          title: 'A waltz that dances',
          level: 3,
          minutes: 6,
          summary: 'Oom-pah-pah with a firm bass on 1 and light chords on 2 and 3.',
          helpfulFirst: ['pt-lean-on-one', 'pt-bass-under'],
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Firm, light, light',
              text: [
                'A waltz has three beats in a bar. The left hand plays the bass note on 1, firmly. The right hand plays the chord on 2 and on 3, lightly. That difference is the whole dance.',
                'The pedal can stay out of it. A little is fine — down on 1, up before the next bar — but a waltz dances perfectly well without.',
              ],
              sound: { kind: 'groove', chart: WALTZ_C, styleId: 'waltz', bars: 4 },
              refs: [{ label: 'Hear firm, light, light', sound: WALTZ_LEAN }],
              chords: ['C', 'F', 'G'],
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'The waltz, with the band',
              text: 'Both hands: a firm bass note on 1, light chords on 2 and 3. Count out loud — ONE two three.',
              chart: WALTZ_C,
              styleId: 'waltz',
              hands: 'both',
              goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.7, touch: 'lean' },
            },
            quizStep('q1', 'Oom or pah?', {
              question: 'In "oom-pah-pah", which part is played firmly?',
              options: ['The "oom": the bass note on 1', 'The first "pah": the chord on 2', 'The last "pah": the chord on 3'],
              answer: 0,
              explain: 'The bass note on 1 is firm, and the two chords after it are light.',
            }),
          ],
          recap: [
            {
              id: 'waltz-firm',
              kind: 'quiz',
              quiz: {
                question: 'In a waltz, which hand plays on beat 1, and how?',
                options: ['The left hand, firmly', 'The right hand, lightly', 'Both hands, as loud as possible'],
                answer: 0,
                explain: 'The left-hand bass note on 1 is firm. The right-hand chords on 2 and 3 are light.',
              },
            },
            { id: 'name-feel', kind: 'drill', gen: { gen: 'style', styleIds: ['waltz', 'pulse', 'reggae'] } },
          ],
        },
      ],
    },
  ],
};
