/**
 * The progression catalogue for Jam: display groups, the library-only progressions (order 101+, never
 * on the learning path) and catalogue metadata for every progression (path and library).
 *
 * Rules (checked by progressionLibrary.test.ts):
 *  - chord charts only — never a song title, melody or lyric (see the curriculum.ts header); `heardIn`
 *    names a genre or era only;
 *  - descriptions name the chords in C major (A minor for minor progressions), like PROGRESSIONS;
 *  - minor-mode numerals are relative to the natural minor scale and never carry an accidental
 *    (VII = G and VI = F in A minor; V is the major dominant, E with a G#);
 *  - only chord qualities theory.ts already knows (no power chords, 6/9, 11/13 or altered dominants);
 *  - ids are forever: they are stored inside jam song ids (`jam-<progressionId>--<key>--<styleId>`),
 *    in songProgress, sessions and the repertoire. Never rename one, and no id may contain '--'.
 *
 * Imports types only: curriculum.ts imports this file (ALL_PROGRESSIONS = PROGRESSIONS + MORE_PROGRESSIONS).
 */
import type { Progression, ProgressionGroup, ProgressionMeta } from './types';

/** Display order of the progression groups. */
export const PROGRESSION_GROUPS: ProgressionGroup[] = [
  { id: 'vamps', title: 'Two-chord vamps', blurb: 'Few changes, so all your focus goes on the pattern.' },
  { id: 'pop', title: 'Four-chord pop', blurb: 'The loops behind most pop songs.' },
  { id: 'rock', title: 'Rock & borrowed chords', blurb: 'Chords borrowed from outside the key give rock its swagger.' },
  { id: 'classic', title: 'Folk, soul & classics', blurb: 'Cadences, turnarounds and walking basses.' },
  { id: 'minor', title: 'Minor moods', blurb: 'Dark, dramatic loops in minor keys.' },
  { id: 'jazz-blues', title: 'Jazz & blues', blurb: 'Sevenths, ii–V–I and the 12-bar.' },
];

/**
 * Library-only progressions (order 101+). Never on LEARNING_PATH. Sorted by `order`.
 * Reached through Jam (any key, any pattern); they have no `prog-<id>` built-in song.
 */
export const MORE_PROGRESSIONS: Progression[] = [
  // ─── Two-chord vamps ───
  {
    id: 'vamp-one-four',
    name: 'Two-Chord Vamp',
    numerals: ['I', 'IV'],
    mode: 'major',
    description:
      'Just two chords, two bars each: C – F. With so few changes all your attention can go on the ' +
      'pattern — the best place to learn a new one.',
    feel: 'relaxed, open, gospel-tinged',
    barsPerChord: 2,
    order: 101,
  },
  {
    id: 'vamp-one-five',
    name: 'Home and Away',
    numerals: ['I', 'V'],
    mode: 'major',
    description:
      'The home chord and its closest partner, two bars each: C – G. The simplest question and answer ' +
      'in music, perfect for drilling a left-hand pattern.',
    feel: 'simple, swaying',
    barsPerChord: 2,
    order: 102,
  },
  {
    id: 'vamp-minor',
    name: 'Minor Vamp',
    numerals: ['i', 'iv'],
    mode: 'minor',
    description:
      'Two minor chords, two bars each: Am – Dm. Moody and hypnotic — almost any pattern sounds ' +
      'cinematic over it.',
    feel: 'moody, hypnotic',
    barsPerChord: 2,
    order: 103,
  },
  // ─── Four-chord pop ───
  {
    id: 'four-flip',
    name: 'The Flip',
    numerals: ['I', 'IV', 'vi', 'V'],
    mode: 'major',
    description:
      'The Pop Axis chords in a new order: C – F – Am – G. It ends on G, so every pass leans forward ' +
      'into the next.',
    feel: 'bright, hopeful',
    order: 104,
  },
  {
    id: 'axis-from-four',
    name: 'Axis from the Four',
    numerals: ['IV', 'I', 'V', 'vi'],
    mode: 'major',
    description:
      'The Pop Axis started on F: F – C – G – Am. Starting away from home gives an open, lifting feel ' +
      'that only settles for a moment.',
    feel: 'open, yearning',
    order: 105,
  },
  {
    id: 'royal-road',
    name: 'The Royal Road',
    numerals: ['IV', 'V', 'iii', 'vi'],
    mode: 'major',
    description:
      'F – G – Em – Am: climbs towards home, then slips sideways onto two minor chords. Japanese pop ' +
      'uses it so much it is nicknamed the royal road.',
    feel: 'bittersweet, soaring',
    order: 106,
  },
  {
    id: 'walkdown-axis',
    name: 'Walk-down Axis',
    numerals: ['I', 'V/7', 'vi', 'IV'],
    mode: 'major',
    description:
      'The Pop Axis with G over B: C – G/B – Am – F. The bass walks down C, B, A, then steps to F — ' +
      'same right hand, smoother bass.',
    feel: 'gentle, flowing',
    order: 107,
  },
  {
    id: 'anthem',
    name: 'Stadium Anthem',
    numerals: ['I', 'V', 'IV', 'V'],
    mode: 'major',
    description:
      'C – G – F – G: home, then rocking between G and F without settling. Simple, loud and confident.',
    feel: 'big, confident',
    order: 108,
  },
  // ─── Rock & borrowed chords ───
  {
    id: 'garage',
    name: 'Garage Rock',
    numerals: ['I', 'IV', 'V', 'IV'],
    mode: 'major',
    description:
      'C – F – G – F: three chords that climb and step back instead of going home. The engine of ' +
      'countless party songs.',
    feel: 'raw, party',
    order: 109,
  },
  {
    id: 'mixo-rock',
    name: 'Mixolydian Rock',
    numerals: ['I', 'bVII', 'IV', 'I'],
    mode: 'major',
    description:
      'C – Bb – F – C. The Bb chord is borrowed from outside the key, and it gives that relaxed, ' +
      'swaggering classic-rock sound.',
    feel: 'swaggering, classic rock',
    order: 110,
  },
  {
    id: 'heroic',
    name: 'Heroic Cadence',
    numerals: ['I', 'bVI', 'bVII', 'I'],
    mode: 'major',
    description:
      'C – Ab – Bb – C: two big borrowed chords climb back home in triumph — the sound of a hero arriving.',
    feel: 'triumphant, cinematic',
    order: 111,
  },
  {
    id: 'bittersweet',
    name: 'Bittersweet Turn',
    numerals: ['I', 'III', 'IV', 'iv'],
    mode: 'major',
    description:
      'C – E – F – Fm. The E major chord (with a G#) is a bright surprise, then F turns minor for a ' +
      'moment of heartache before home.',
    feel: 'haunting, bittersweet',
    order: 112,
  },
  {
    id: 'lydian-lift',
    name: 'Dreamy Lift',
    numerals: ['I', 'II', 'IV', 'I'],
    mode: 'major',
    description:
      'C – D – F – C. The D major chord (with an F#) sounds bright and floating, like a film-score sunrise.',
    feel: 'dreamy, floating',
    order: 113,
  },
  // ─── Folk, soul & classics ───
  {
    id: 'three-chord',
    name: 'Three-Chord Trick',
    numerals: ['I', 'IV', 'V', 'I'],
    mode: 'major',
    description:
      'C – F – G – C: home, away, further away, home. The three chords that carry folk, country and ' +
      'early rock and roll.',
    feel: 'honest, singable',
    order: 114,
  },
  {
    id: 'turnaround',
    name: 'Fifties Turnaround',
    numerals: ['I', 'vi', 'ii', 'V'],
    mode: 'major',
    description:
      'The doo-wop loop with Dm in place of F: C – Am – Dm – G. The bass falls A, D, G — the classic ' +
      'way to bring a song back round.',
    feel: 'sweet, swaying',
    order: 115,
  },
  {
    id: 'circle-home',
    name: 'Circle Home',
    numerals: ['vi', 'ii', 'V', 'I'],
    mode: 'major',
    description:
      'Am – Dm – G – C. Each root falls by a fifth to the next, circling home. The most satisfying way ' +
      'to arrive.',
    feel: 'warm, satisfying',
    order: 116,
  },
  {
    id: 'walking-down',
    name: 'Walking Bass Down',
    numerals: ['I', 'V/7', 'vi', 'vi/5', 'IV', 'I/3', 'ii', 'V'],
    mode: 'major',
    description:
      'Eight chords over a bass that walks down the scale: C – G/B – Am – Am/G – F – C/E – Dm – G. ' +
      'A classic of piano ballads.',
    feel: 'graceful, flowing',
    order: 117,
  },
  // ─── Minor moods ───
  {
    id: 'minor-sway',
    name: 'Minor Sway',
    numerals: ['i', 'VII', 'VI', 'VII'],
    mode: 'minor',
    description:
      'Am – G – F – G: steps down twice and back up to Am, but with no E chord there is no strong pull ' +
      'home. Brooding and hypnotic — a favourite of rock jams.',
    feel: 'brooding, rolling',
    order: 118,
  },
  {
    id: 'minor-lift',
    name: 'Minor Lift',
    numerals: ['i', 'VI', 'VII', 'i'],
    mode: 'minor',
    description:
      'Am – F – G – Am: climbs through two major chords and lands back on the minor home. Dramatic ' +
      'and determined.',
    feel: 'determined, heroic',
    order: 119,
  },
  {
    id: 'minor-cadence',
    name: 'Minor Cadence',
    numerals: ['i', 'iv', 'V', 'i'],
    mode: 'minor',
    description:
      'Am – Dm – E – Am. The E major chord (with a G#) pulls hard back to A minor: the classic ' +
      'minor-key ending.',
    feel: 'serious, classical',
    order: 120,
  },
  {
    id: 'minor-drama',
    name: 'Minor Drama',
    numerals: ['i', 'iv', 'VI', 'V'],
    mode: 'minor',
    description:
      'Am – Dm – F – E: falls onto the major E chord, which pulls straight back to A minor. Tense and ' +
      'theatrical.',
    feel: 'tense, theatrical',
    order: 121,
  },
  // ─── Jazz & blues ───
  {
    id: 'jazz-turnaround',
    name: 'Jazz Turnaround',
    numerals: ['Imaj7', 'vi7', 'ii7', 'V7'],
    mode: 'major',
    description:
      'Cmaj7 – Am7 – Dm7 – G7: the Fifties Turnaround with sevenths. Every chord leads smoothly into ' +
      'the next, round and round.',
    feel: 'smooth, lounge',
    order: 122,
  },
  {
    id: 'minor-251',
    name: 'Minor ii–V–i',
    numerals: ['iiø7', 'V7', 'i7', 'i7'],
    mode: 'minor',
    description:
      'Bm7b5 – E7 – Am7 (held two bars). The minor-key cousin of the jazz ii–V–I: darker, with a ' +
      'half-diminished chord.',
    feel: 'noir, smoky',
    order: 123,
  },
  {
    id: 'blues-triads',
    name: 'First 12-bar',
    numerals: ['I', 'I', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'IV', 'I', 'V'],
    mode: 'major',
    description:
      'The 12-bar blues with plain chords — C, F and G — before you add the sevenths. Same form, ' +
      'easier hands.',
    feel: 'simple, bluesy',
    order: 124,
  },
  {
    id: 'blues-quick',
    name: 'Quick-change Blues',
    numerals: ['I7', 'IV7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'],
    mode: 'major',
    description:
      'The 12-bar blues with a quick change: F7 arrives in bar 2 and goes home in bar 3, so the first ' +
      'four bars never stand still.',
    feel: 'lively, gritty',
    order: 125,
  },
  {
    id: 'blues-minor',
    name: 'Minor Blues',
    numerals: ['i7', 'i7', 'i7', 'i7', 'iv7', 'iv7', 'i7', 'i7', 'VI7', 'V7', 'i7', 'V7'],
    mode: 'minor',
    description:
      'Twelve bars in a minor key: Am7 for four bars, Dm7 for two, Am7 for two, then F7 – E7 – Am7 – E7. ' +
      'Moody and late-night.',
    feel: 'moody, slow-burning',
    order: 126,
  },
];

const meta = (
  group: ProgressionMeta['group'],
  level: ProgressionMeta['level'],
  heardIn: string,
  suggested: string[],
): ProgressionMeta => ({ group, level, heardIn, suggested });

/**
 * Metadata for every progression in ALL_PROGRESSIONS (path and library), keyed by id.
 * `level`: 1–2 Easy, 3 Medium, 4–5 Hard. `heardIn`: genre/era only, never a song title.
 * `suggested`: 1–3 style ids that sound great with it, best first.
 */
export const PROGRESSION_META: Record<string, ProgressionMeta> = {
  // Path progressions (curriculum.ts PROGRESSIONS).
  'pop-axis': meta('pop', 1, 'countless pop and rock hits', ['pulse', 'broken-octave', 'rocking']),
  'sad-axis': meta('pop', 1, 'emotional pop ballads', ['ballad-push', 'ballad-sync', 'cascade']),
  lift: meta('pop', 1, 'big modern ballads', ['pop8', 'kick-bass', 'broken-octave']),
  'doo-wop': meta('pop', 1, '1950s doo-wop', ['waltz', 'shuffle', 'rocking']),
  folk: meta('classic', 1, 'campfire folk and country', ['broken', 'waltz', 'broken-octave']),
  'plagal-soul': meta('classic', 2, 'soul, gospel and 1960s pop', ['gospel', 'pulse', 'ballad-sync']),
  canon: meta('classic', 2, 'Baroque music and weddings', ['arpeggio', 'broken-octave', 'cascade']),
  'minor-fall': meta('minor', 2, 'flamenco and film', ['arpeggio', 'cascade', 'kick-bass']),
  'jazz-251': meta('jazz-blues', 3, 'jazz standards', ['swing', 'bossa']),
  blues: meta('jazz-blues', 3, 'blues, rock and roll and boogie-woogie', ['swing', 'boogie-shuffle', 'boogie-walk']),

  // Library progressions (MORE_PROGRESSIONS).
  'vamp-one-four': meta('vamps', 1, 'gospel, soul and jam sessions', ['rocking', 'cascade', 'kick-bass']),
  'vamp-one-five': meta('vamps', 1, "folk and children's songs", ['broken-octave', 'pulse', 'waltz']),
  'vamp-minor': meta('vamps', 1, 'film scores and minor grooves', ['cascade', 'arpeggio', 'ballad-sync']),
  'four-flip': meta('pop', 1, 'pop and pop-punk choruses', ['rocking', 'pop8', 'kick-bass']),
  'axis-from-four': meta('pop', 1, 'modern pop ballads', ['ballad-sync', 'broken-octave', 'pulse']),
  'royal-road': meta('pop', 2, 'J-pop and anime themes', ['ballad-sync', 'cascade', 'arpeggio']),
  'walkdown-axis': meta('pop', 2, 'singer-songwriter ballads', ['broken-octave', 'ballad-sync', 'pulse']),
  anthem: meta('pop', 1, 'stadium rock and pop anthems', ['pop8', 'kick-bass', 'rocking']),
  garage: meta('rock', 1, '1960s garage rock', ['pop8', 'kick-bass', 'shuffle']),
  'mixo-rock': meta('rock', 2, '1970s classic and southern rock', ['kick-bass', 'rocking', 'pop8']),
  heroic: meta('rock', 2, 'film and video-game themes', ['ballad-sync', 'pop8', 'whole']),
  bittersweet: meta('rock', 2, '1990s alternative rock', ['broken-octave', 'cascade', 'ballad-sync']),
  'lydian-lift': meta('rock', 2, 'dream pop and film music', ['arpeggio', 'cascade', 'broken-octave']),
  'three-chord': meta('classic', 1, 'folk, country and early rock and roll', ['waltz', 'broken', 'kick-bass']),
  turnaround: meta('classic', 2, '1930s–50s standards', ['shuffle', 'waltz', 'ballad-push']),
  'circle-home': meta('classic', 2, 'jazz standards and pop ballads', ['arpeggio', 'broken-octave', 'swing']),
  'walking-down': meta('classic', 3, '1960s–70s piano ballads', ['ballad-sync', 'broken-octave', 'arpeggio']),
  'minor-sway': meta('minor', 2, 'folk-rock and psychedelic rock', ['kick-bass', 'rocking', 'pop8']),
  'minor-lift': meta('minor', 2, 'film, game and power-ballad music', ['cascade', 'ballad-sync', 'pop8']),
  'minor-cadence': meta('minor', 2, 'classical pieces and folk ballads', ['waltz', 'arpeggio', 'broken-octave']),
  'minor-drama': meta('minor', 2, 'tango and musicals', ['arpeggio', 'ballad-sync', 'kick-bass']),
  'jazz-turnaround': meta('jazz-blues', 3, 'jazz standards', ['swing', 'bossa', 'ballad-push']),
  'minor-251': meta('jazz-blues', 4, 'jazz and bossa nova', ['bossa', 'swing', 'pulse']),
  'blues-triads': meta('jazz-blues', 2, 'early blues and rock and roll', ['shuffle', 'pulse', 'boogie-shuffle']),
  'blues-quick': meta('jazz-blues', 3, 'Chicago blues', ['boogie-shuffle', 'shuffle', 'boogie-walk']),
  'blues-minor': meta('jazz-blues', 4, 'minor blues and jazz', ['swing', 'pulse', 'ballad-push']),
};
