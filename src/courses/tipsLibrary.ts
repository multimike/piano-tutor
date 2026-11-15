/**
 * Technique tips for the Home "Today's tip" card (picked by tipModel.todaysTip).
 * Rules (checked by content.test.ts): unique ids, title ≤ 40 and text ≤ 160 chars, actions point at
 * existing courses and lessons, and labels never start with "Continue" or match /Play .* again/.
 * "Little and often" is the built-in fallback in tipModel, so it is not listed here.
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
    id: 'first-steps-anytime',
    level: 1,
    title: 'New to the keys? Try First Steps',
    text: 'Short lessons, no music reading needed.',
    action: { label: 'Open First Steps', target: { to: 'course', courseId: 'first-steps' } },
  },

  // ─── Level 2 ───────────────────────────────────────────────────────────────
  {
    id: 'nearest-notes',
    level: 2,
    title: 'Move the smallest distance',
    text: 'Use inversions so your hand barely moves.',
    action: { label: 'Open lesson', target: { to: 'lesson', courseId: 'colour-chords', lessonId: 'cc-inversions' } },
  },
  { id: 'left-alone', level: 2, title: 'Left hand alone', text: 'In Practice, set Hands to "Left" for a few loops.' },
  { id: 'fade-lights', level: 2, title: 'Turn the lights down', text: 'Try Guide lights "Chord changes" — your memory takes over.' },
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
    text: 'The Learning path has songs in G and F — try one.',
    action: { label: 'Open the path', target: { to: 'path' } },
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
