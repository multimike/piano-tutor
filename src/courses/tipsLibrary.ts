/**
 * Technique tips for the Home "Today's tip" card (picked by tipModel.todaysTip).
 * Rules (checked by content.test.ts): unique ids, title ≤ 40 and text ≤ 160 chars, actions point at
 * existing courses and lessons, and labels never start with "Continue" or match /Play .* again/.
 * "Little and often" is the built-in fallback in tipModel, so it is not listed here.
 * Jam tips (`jam-any-loop`, `sheet-new-chords`, `sheet-new-key`) open a jam song id
 * (`jam-<progressionId>--<key>--<styleId>`, see core/songIds) through the existing `practice` action.
 */
import type { TechniqueTip } from './types';

export const TECHNIQUE_TIPS: TechniqueTip[] = [
  // ─── Level 1 ───────────────────────────────────────────────────────────────
  { id: 'look-then-press', level: 1, title: 'Look, then press', text: 'Find the shape first, then press all the notes together.' },
  { id: 'slow-is-fast', level: 1, title: 'Slow is fast', text: 'Missing chords? Try 60% speed: accuracy first, speed comes later.' },
  { id: 'keep-going', level: 1, title: 'Keep the beat going', text: 'If you miss a chord, skip it and catch the next one.' },
  { id: 'soft-hands', level: 1, title: 'Soft hands', text: 'Curved fingers, loose wrists, shoulders down.' },
  { id: 'say-names', level: 1, title: 'Say the names', text: 'Say each chord name out loud as you play it.' },
  {
    id: 'jam-any-loop',
    level: 1,
    title: 'Any pattern, any chords',
    text: 'Jam puts any pattern on any chord progression, in any key. Start with a pattern from the sheets.',
    action: { label: 'Try a jam', target: { to: 'practice', songId: 'jam-pop-axis--G--broken-octave' } },
    requires: { chords: ['G', 'D', 'Em', 'C'] },
  },
  {
    id: 'first-steps-anytime',
    level: 1,
    title: 'New to the keys? Try First Steps',
    text: 'Short lessons, no music reading needed.',
    action: { label: 'Open First Steps', target: { to: 'course', courseId: 'first-steps' } },
  },

  {
    id: 'lean-on-one',
    level: 1,
    title: 'Lean on beat 1',
    text: 'Give beat 1 a little weight and play the other beats lighter. The bar starts to sway.',
    action: { label: 'Open lesson', target: { to: 'lesson', courseId: 'pedal-touch', lessonId: 'pt-lean-on-one' } },
  },
  {
    id: 'no-pedal-use-space',
    level: 1,
    title: 'No pedal? Hold Space',
    text: 'In Practice, hold Space or V for the sustain pedal, or press and hold the Pedal button on screen.',
  },

  // ─── Level 2 ───────────────────────────────────────────────────────────────
  {
    id: 'pedal-up-down',
    level: 2,
    title: 'Pedal: up as you play, then down',
    text: 'Change the pedal with each chord: lift just as the new chord sounds, then press again right after.',
    action: { label: 'Open lesson', target: { to: 'lesson', courseId: 'pedal-touch', lessonId: 'pt-change-with-chord' } },
  },
  {
    id: 'bass-firm-chords-light',
    level: 2,
    title: 'Firm bass, light chords',
    text: 'Let the left hand lead a little and keep the right-hand chords lighter. The sound clears up at once.',
    action: { label: 'Open lesson', target: { to: 'lesson', courseId: 'pedal-touch', lessonId: 'pt-bass-under' } },
  },
  {
    id: 'dry-grooves',
    level: 2,
    title: 'Some grooves want no pedal',
    text: 'Reggae, shuffle, swing and bossa nova need the gaps between the chords. Keep your foot off the pedal.',
  },
  {
    id: 'nearest-notes',
    level: 2,
    title: 'Move the smallest distance',
    text: 'Use inversions so your hand barely moves.',
    action: { label: 'Open lesson', target: { to: 'lesson', courseId: 'colour-chords', lessonId: 'cc-inversions' } },
  },
  { id: 'left-alone', level: 2, title: 'Left hand alone', text: 'In Practice, set Hands to "Left" for a few loops.' },
  { id: 'fade-lights', level: 2, title: 'Turn the lights down', text: 'Try Guide lights "Chord changes" — your memory takes over.', litKeys: true },
  {
    id: 'new-pattern',
    level: 2,
    title: 'Old song, new pattern',
    text: 'Pick a song you know and try a new Feel.',
    action: { label: 'Open the Library', target: { to: 'library' } },
  },
  {
    id: 'sus-before-home',
    level: 2,
    title: 'A sus4 before the last chord',
    text: 'Float on a sus4, then land home.',
    action: { label: 'Try it in the Colour lab', target: { to: 'colour', songId: 'prog-pop-axis' } },
  },
  { id: 'count-three', level: 2, title: 'Count out loud in 3', text: 'Waltzes and many carols count 1 2 3.' },
  {
    id: 'sheet-new-chords',
    level: 2,
    title: 'Your pattern, new chords',
    text: 'Put Broken over octaves on the Minor Sway: E minor, D, C, D. Same hand shape, a darker mood.',
    action: { label: 'Jam it', target: { to: 'practice', songId: 'jam-minor-sway--E--broken-octave' } },
    requires: { styles: [{ styleId: 'broken-octave', mastery: 0.6 }] },
  },
  {
    id: 'sheet-new-key',
    level: 2,
    title: 'Same pattern, new key',
    text: 'Take Rocking 8ths to D: D, A, B minor, G. One new black key — C#, in the A chord.',
    action: { label: 'Try it in D', target: { to: 'practice', songId: 'jam-pop-axis--D--rocking' } },
    requires: { styles: [{ styleId: 'rocking', mastery: 0.6 }] },
  },

  // ─── Level 3 ───────────────────────────────────────────────────────────────
  {
    id: 'hard-change',
    level: 3,
    title: 'Stuck on one change?',
    text: 'Drop to 50% and use "Wait for me" — the app waits for you right there.',
  },
  {
    id: 'other-key',
    level: 3,
    title: 'Same loop, new key',
    text: 'Jam plays any loop in any key — try your favourite in G or F.',
    action: { label: 'Open Jam', target: { to: 'jam' } },
  },
  {
    id: 'walk-bass',
    level: 3,
    title: 'Walk the bass',
    text: 'Join chords with passing bass notes: C, G/B, Am walks the bass down C, B, A.',
    action: { label: 'Open lesson', target: { to: 'lesson', courseId: 'colour-chords', lessonId: 'cc-passing-bass' } },
  },
  {
    id: 'swing-eighths',
    level: 3,
    title: 'Swing the 8ths, not the beat',
    text: 'Play the pairs of 8ths long-short; the beat itself stays steady.',
  },
  { id: 'leave-space', level: 3, title: 'Leave space', text: 'Fewer notes, more groove.' },

  // ─── Seasonal ──────────────────────────────────────────────────────────────
  {
    id: 'carol-season',
    level: 1,
    title: "It's carol season",
    text: 'Accompany Christmas carols with chords you already know.',
    season: { from: '11-15', to: '01-06' },
    action: { label: 'See the carols', target: { to: 'course', courseId: 'christmas-carols' } },
  },
];
