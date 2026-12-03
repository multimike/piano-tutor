/**
 * Course: Chord loops (`chord-loops`, prefix `cl-`). The ten loops behind countless songs, one lesson each:
 *
 *  1. Meet the loop (an intro page): its chords as chips you hear and see, the mood, why it sounds the
 *     way it does, famous songs built on it (titles and artists only — never words or melodies), and the
 *     rhythms that suit it. Every song was checked against chord sheets (Hooktheory, Ultimate Guitar,
 *     Wikipedia's list for I–V–vi–IV) by two independent fact-checkers: the loop must be the song's main
 *     loop in the same order (a rotation is another loop: Pop Axis vs Sad Axis). Soul amen and the blues
 *     list songs that use the move or the form, as the text says.
 *  2. Play it with the band: the full Practice screen on the loop (`prog-<id>`) at your level — level 1
 *     (right hand, the band waits) to level 4 (both hands, full speed) — in any rhythm and any key.
 *
 * Every loop is written in C (A minor for the minor fall); Practice's Key moves it anywhere. Recap: play
 * the loop from memory.
 *
 * Ids are forever (see docs/COURSES.md). Content files import only ../types, type-only.
 */
import type { ChordSymbol, Course, Lesson, Level, RecapCard } from '../types';

interface LoopSpec {
  id: string;            // lesson id
  progression: string;   // core progression id (its built-in song is `prog-<id>`)
  title: string;
  level: Level;
  minutes: number;
  summary: string;
  numerals: string;
  mood: string;
  text: string[];
  chords: ChordSymbol[];
  /** The loop once through, for the recap card (the chords in order). */
  row: ChordSymbol[];
  rhythms: { styleId: string; note: string }[];
  heardIn: { title: string; artist: string; year?: number }[];
  /** A level-up idea for the band step. */
  levelUp: string;
  helpfulFirst?: string[];
}

function loopLesson(l: LoopSpec): Lesson {
  const song = `prog-${l.progression}`;
  return {
    id: l.id,
    title: l.title,
    level: l.level,
    minutes: l.minutes,
    summary: l.summary,
    ...(l.helpfulFirst ? { helpfulFirst: l.helpfulFirst } : {}),
    steps: [
      {
        id: 'intro',
        kind: 'intro',
        title: 'Meet the loop',
        numerals: l.numerals,
        mood: l.mood,
        text: l.text,
        chords: l.chords,
        chart: { from: 'song', songId: song },
        rhythms: l.rhythms,
        heardIn: l.heardIn,
      },
      {
        id: 'band',
        kind: 'band',
        title: 'Play it with the band',
        text: `Pick a rhythm and a level, then play the loop with the band. New to it? Start at level 1. ${l.levelUp}`,
        song,
        styles: l.rhythms.map((r) => r.styleId),
      },
    ],
    recap: [
      {
        id: 'from-memory',
        kind: 'play',
        play: {
          prompt: `Play ${l.title} from memory: ${l.row.join(', ')}.`,
          target: { kind: 'sequence', items: l.row.map((chord) => ({ chord })) },
          show: 'none',
        },
      } satisfies RecapCard,
    ],
  };
}

const POP_AXIS = loopLesson({
  id: 'cl-pop-axis',
  progression: 'pop-axis',
  title: 'The Pop Axis',
  level: 1,
  minutes: 8,
  summary: 'C, G, A minor and F: the four chords behind countless pop songs.',
  numerals: 'I – V – vi – IV',
  mood: 'uplifting, anthemic',
  text: [
    'Home on C, away to G, a touch of sadness on A minor, and F carries you back home. That gentle pull away and back is why it sounds so hopeful.',
    'All white keys, and each change moves your hand only a little.',
  ],
  chords: ['C', 'G', 'Am', 'F'],
  row: ['C', 'G', 'Am', 'F'],
  rhythms: [
    { styleId: 'pulse', note: 'the classic' },
    { styleId: 'broken', note: 'soft and flowing' },
    { styleId: 'pop8', note: 'with energy' },
  ],
  heardIn: [
    { title: 'Let It Be', artist: 'The Beatles', year: 1970 },
    { title: 'No Woman, No Cry', artist: 'Bob Marley & The Wailers', year: 1974 },
    { title: 'Don\'t Stop Believin\'', artist: 'Journey', year: 1981 },
    { title: 'With or Without You', artist: 'U2', year: 1987 },
    { title: 'Someone Like You', artist: 'Adele', year: 2011 },
  ],
  levelUp: 'Level-up idea: play it in G (Key in Practice) — G, D, E minor, C.',
  helpfulFirst: ['fs-f-g-am'],
});

const SAD_AXIS = loopLesson({
  id: 'cl-sad-axis',
  progression: 'sad-axis',
  title: 'The Sad Axis',
  level: 1,
  minutes: 8,
  summary: 'The Pop Axis started on A minor: the same chords, a wistful mood.',
  numerals: 'vi – IV – I – V',
  mood: 'bittersweet, emotional',
  text: [
    'The same four chords as the Pop Axis, started on A minor instead of C. Your hands already know them, yet the loop now opens in shadow and only finds the light later.',
  ],
  chords: ['Am', 'F', 'C', 'G'],
  row: ['Am', 'F', 'C', 'G'],
  rhythms: [
    { styleId: 'ballad-push', note: 'the big ballad feel' },
    { styleId: 'pulse', note: 'steady and simple' },
    { styleId: 'arpeggio', note: 'gentle and rolling' },
  ],
  heardIn: [
    { title: 'Zombie', artist: 'The Cranberries', year: 1994 },
    { title: 'One of Us', artist: 'Joan Osborne', year: 1995 },
    { title: 'Save Tonight', artist: 'Eagle-Eye Cherry', year: 1997 },
    { title: 'Numb', artist: 'Linkin Park', year: 2003 },
    { title: 'Despacito', artist: 'Luis Fonsi feat. Daddy Yankee', year: 2017 },
  ],
  levelUp: 'Level-up idea: play it in G (Key in Practice) — E minor, C, G, D.',
});

const LIFT = loopLesson({
  id: 'cl-lift',
  progression: 'lift',
  title: 'The Lift',
  level: 1,
  minutes: 8,
  summary: 'C, F, G — and a surprise landing on A minor.',
  numerals: 'I – IV – V – vi',
  mood: 'rising, heartfelt',
  text: [
    'The chords climb C, F, G, and where you expect home you land on A minor instead. That little surprise keeps the song rising, which is why big modern ballads love it.',
  ],
  chords: ['C', 'F', 'G', 'Am'],
  row: ['C', 'F', 'G', 'Am'],
  rhythms: [
    { styleId: 'pop8', note: 'driving' },
    { styleId: 'pulse', note: 'ballad' },
    { styleId: 'arpeggio', note: 'soft and open' },
  ],
  heardIn: [
    { title: 'The Warrior', artist: 'Scandal feat. Patty Smyth', year: 1984 },
    { title: 'King of Wishful Thinking', artist: 'Go West', year: 1990 },
    { title: 'Someone You Loved', artist: 'Lewis Capaldi', year: 2018 },
  ],
  levelUp: 'Level-up idea: try D♭ (Key in Practice) — almost all black keys, and a lovely warm sound.',
});

const DOO_WOP = loopLesson({
  id: 'cl-doo-wop',
  progression: 'doo-wop',
  title: 'Doo-wop',
  level: 1,
  minutes: 8,
  summary: 'C, A minor, F, G: the sweet 1950s loop.',
  numerals: 'I – vi – IV – V',
  mood: 'sweet, nostalgic',
  text: [
    'Home, a soft minor step, then F and G lean back towards home. Sung slowly by vocal groups in the 1950s, it still sounds like a slow dance.',
  ],
  chords: ['C', 'Am', 'F', 'G'],
  row: ['C', 'Am', 'F', 'G'],
  rhythms: [
    { styleId: 'waltz', note: 'swaying in three' },
    { styleId: 'broken', note: 'slow dance' },
    { styleId: 'pulse', note: 'simple' },
  ],
  heardIn: [
    { title: 'Heart and Soul', artist: 'Hoagy Carmichael', year: 1938 },
    { title: 'Earth Angel', artist: 'The Penguins', year: 1954 },
    { title: 'Stand by Me', artist: 'Ben E. King', year: 1961 },
    { title: 'Unchained Melody', artist: 'The Righteous Brothers', year: 1965 },
    { title: 'Every Breath You Take', artist: 'The Police', year: 1983 },
  ],
  levelUp: 'Level-up idea: play it in G (Key in Practice) — G, E minor, C, D.',
});

const FOLK = loopLesson({
  id: 'cl-folk',
  progression: 'folk',
  title: 'Campfire folk',
  level: 1,
  minutes: 7,
  summary: 'Three chords, home and away: C, F, C, G.',
  numerals: 'I – IV – I – V',
  mood: 'warm, simple, singalong',
  text: [
    'Home, a step away to F, home again, then G asks a question that only C can answer. Three chords are enough for a whole song — the oldest trick in folk and country.',
  ],
  chords: ['C', 'F', 'G'],
  row: ['C', 'F', 'C', 'G'],
  rhythms: [
    { styleId: 'broken', note: 'strummy' },
    { styleId: 'waltz', note: 'in three' },
    { styleId: 'half', note: 'easy going' },
  ],
  heardIn: [
    { title: 'The Lion Sleeps Tonight', artist: 'The Tokens', year: 1961 },
    { title: 'Brown Eyed Girl', artist: 'Van Morrison', year: 1967 },
    { title: 'Teach Your Children', artist: 'Crosby, Stills, Nash & Young', year: 1970 },
    { title: 'Free Fallin\'', artist: 'Tom Petty', year: 1989 },
  ],
  levelUp: 'Level-up idea: play it in G (Key in Practice) — G, C, G, D, the guitarist’s favourite key.',
});

const SOUL_AMEN = loopLesson({
  id: 'cl-soul-amen',
  progression: 'plagal-soul',
  title: 'Soul amen',
  level: 2,
  minutes: 8,
  summary: 'C, F, F minor, C: the minor four that melts back home.',
  numerals: 'I – IV – iv – I',
  mood: 'soulful, tender, churchy',
  text: [
    'F turns minor for a moment — just one note, A, drops to A♭ — and then melts back to C. That bittersweet “amen” is a favourite in soul, gospel and Beatles-era pop.',
  ],
  chords: ['C', 'F', 'Fm'],
  row: ['C', 'F', 'Fm', 'C'],
  rhythms: [
    { styleId: 'gospel', note: 'churchy' },
    { styleId: 'pulse', note: 'simple' },
    { styleId: 'arpeggio', note: 'tender' },
  ],
  heardIn: [
    { title: 'In My Life', artist: 'The Beatles', year: 1965 },
    { title: 'Desperado', artist: 'Eagles', year: 1973 },
    { title: 'Kokomo', artist: 'The Beach Boys', year: 1988 },
  ],
  levelUp: 'Level-up idea: play it in F (Key in Practice) — F, B♭, B♭ minor, F.',
  helpfulFirst: ['cl-pop-axis'],
});

const CANON = loopLesson({
  id: 'cl-canon',
  progression: 'canon',
  title: 'The Canon',
  level: 2,
  minutes: 9,
  summary: 'An eight-chord walk from the Baroque era to today’s pop.',
  numerals: 'I – V – vi – iii – IV – I – IV – V',
  mood: 'graceful, timeless',
  text: [
    'C, G, A minor, E minor, F, C, F, G: the bass drops and climbs back in a gentle zigzag while the top of the chords steps slowly down. Pachelbel wrote it over 300 years ago, and you still hear it at weddings and in pop songs.',
  ],
  chords: ['C', 'G', 'Am', 'Em', 'F'],
  row: ['C', 'G', 'Am', 'Em', 'F', 'C', 'F', 'G'],
  rhythms: [
    { styleId: 'arpeggio', note: 'the classic' },
    { styleId: 'broken', note: 'gentle' },
    { styleId: 'pulse', note: 'pop ballad' },
  ],
  heardIn: [
    { title: 'Rain and Tears', artist: 'Aphrodite\'s Child', year: 1968 },
    { title: 'All Together Now', artist: 'The Farm', year: 1990 },
    { title: 'Hook', artist: 'Blues Traveler', year: 1994 },
    { title: 'Memories', artist: 'Maroon 5', year: 2019 },
  ],
  levelUp: 'Level-up idea: play it in D (Key in Practice), the key Pachelbel wrote it in.',
});

const MINOR_FALL = loopLesson({
  id: 'cl-minor-fall',
  progression: 'minor-fall',
  title: 'The Minor Fall',
  level: 2,
  minutes: 8,
  summary: 'A minor, G, F, E: a dramatic stepwise fall.',
  numerals: 'i – VII – VI – V',
  mood: 'dramatic, dark, Spanish',
  text: [
    'The chords fall one step at a time — A minor, G, F — and land on E major, whose G♯ pulls you straight back to the top. Think flamenco guitars and spy films.',
  ],
  chords: ['Am', 'G', 'F', 'E'],
  row: ['Am', 'G', 'F', 'E'],
  rhythms: [
    { styleId: 'arpeggio', note: 'brooding' },
    { styleId: 'reggae', note: 'laid-back' },
    { styleId: 'pop8', note: 'driving' },
  ],
  heardIn: [
    { title: 'Hit the Road Jack', artist: 'Ray Charles', year: 1961 },
    { title: 'Runaway', artist: 'Del Shannon', year: 1961 },
    { title: 'Don\'t Let Me Be Misunderstood', artist: 'The Animals', year: 1965 },
    { title: 'Happy Together', artist: 'The Turtles', year: 1967 },
  ],
  levelUp: 'Level-up idea: play it in D minor (Key in Practice) — D minor, C, B♭, A.',
});

const JAZZ_251 = loopLesson({
  id: 'cl-jazz-251',
  progression: 'jazz-251',
  title: 'Jazz ii–V–I',
  level: 3,
  minutes: 9,
  summary: 'D minor 7, G7, C major 7: the building block of jazz.',
  numerals: 'ii7 – V7 – Imaj7',
  mood: 'smooth, jazzy, sophisticated',
  text: [
    'Each chord gets one extra note — a seventh — and they connect so smoothly your fingers barely move. Jazz tunes string these little journeys home together, key after key.',
  ],
  chords: ['Dm7', 'G7', 'Cmaj7'],
  row: ['Dm7', 'G7', 'Cmaj7'],
  rhythms: [
    { styleId: 'swing', note: 'the jazz feel' },
    { styleId: 'bossa', note: 'Brazilian, cool' },
    { styleId: 'pulse', note: 'straight and simple' },
  ],
  heardIn: [
    { title: 'Honeysuckle Rose', artist: 'Fats Waller', year: 1929 },
    { title: 'Autumn Leaves', artist: 'Joseph Kosma', year: 1945 },
    { title: 'Tune Up', artist: 'Miles Davis', year: 1953 },
    { title: 'Fly Me to the Moon', artist: 'Frank Sinatra', year: 1964 },
  ],
  levelUp: 'Levels 1 and 2 leave the sevenths out (D minor, G, C); level 3 plays the real chords. Level-up idea: play it in B♭ (Key in Practice), a favourite jazz key.',
});

const BLUES = loopLesson({
  id: 'cl-blues',
  progression: 'blues',
  title: '12-bar blues',
  level: 3,
  minutes: 10,
  summary: 'Twelve bars, three chords: the form behind blues and rock and roll.',
  numerals: 'I7 ×4 · IV7 ×2 · I7 ×2 · V7 · IV7 · I7 · V7',
  mood: 'gritty, groovy, laid-back',
  text: [
    'C7 for four bars, F7 for two, C7 for two, then G7, F7, C7 and G7 to turn around. Count the bars and you will never get lost — the same twelve carry blues, rock and roll and boogie-woogie (songs vary the last bar or two).',
  ],
  chords: ['C7', 'F7', 'G7'],
  row: ['C7', 'F7', 'C7', 'G7', 'F7', 'C7', 'G7'],
  rhythms: [
    { styleId: 'swing', note: 'swung' },
    { styleId: 'shuffle', note: 'shuffle groove' },
    { styleId: 'boogie-shuffle', note: 'boogie' },
  ],
  heardIn: [
    { title: 'Rock Around the Clock', artist: 'Bill Haley & His Comets', year: 1954 },
    { title: 'Hound Dog', artist: 'Elvis Presley', year: 1956 },
    { title: 'Blue Suede Shoes', artist: 'Carl Perkins', year: 1956 },
    { title: 'Johnny B. Goode', artist: 'Chuck Berry', year: 1958 },
    { title: 'Pride and Joy', artist: 'Stevie Ray Vaughan', year: 1983 },
  ],
  levelUp: 'Levels 1 and 2 leave the sevenths out (C, F, G); level 3 plays C7, F7 and G7. Level-up idea: play it in F (Key in Practice).',
});

export const CHORD_LOOPS: Course = {
  id: 'chord-loops',
  title: 'Chord loops',
  tagline: 'The loops behind thousands of songs',
  description:
    'Ten famous chord loops, one lesson each: hear and see the chords, find out where you know them from, then play along with the band at your own level, in any rhythm and any key.',
  icon: 'loops',
  units: [
    {
      id: 'cl-four-chords',
      title: 'Four-chord loops',
      summary: 'The Pop Axis and its cousins, all on the white keys.',
      lessons: [POP_AXIS, SAD_AXIS, LIFT, DOO_WOP, FOLK],
    },
    {
      id: 'cl-colours',
      title: 'Soul, canon and minor',
      summary: 'A minor four, an eight-chord walk and a dramatic fall.',
      lessons: [SOUL_AMEN, CANON, MINOR_FALL],
    },
    {
      id: 'cl-jazz-blues',
      title: 'Jazz and blues',
      summary: 'Seventh chords: the ii–V–I and the 12-bar blues.',
      lessons: [JAZZ_251, BLUES],
    },
  ],
};
