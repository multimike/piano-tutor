/**
 * Built-in Swedish Christmas songs (svenska julsånger): ten public-domain songs, built like the English
 * carols (core/carols.ts) — chord charts WITH their tune (core/julsangerTunes.ts), hummed as a singer
 * part on the app's 'voice' sound (never lit, never scored), and, where the text is public domain too,
 * their words (core/lyrics/julsangerLyrics.ts: traditional, or every author died in 1955 or earlier),
 * shown as Practice's karaoke line — never sung by the app.
 *
 * Every tune is public domain: traditional (Hej tomtegubbar, Nu är det jul igen, Räven raskar över isen,
 * Staffan var en stalledräng), or by a composer who died in 1955 or earlier (Emmy Köhler d. 1925, Teodoro
 * Cottrau d. 1879, Alice Tegnér d. 1943, Vilhelm Sefve d. 1928, Gustaf Nordqvist d. 1949, Abbé Vogler
 * d. 1814). Only Vogler's Hosianna tune is used (not Hovland's 1970s setting, which is in copyright).
 *
 * Charts start at the first full bar (a pickup is the singer's: the tune sings it during practice's
 * count-in). All are in C, apart from Staffan in A minor. 6/8 is written as 3/4 (Jul, jul, strålande
 * jul) and 2/4 as 4/4 (Staffan, Tomtarnas julnatt). One pass is one verse (all of the sung tune, nothing
 * left out); `repeats` plays the verses. The harmony is plain triads and dominant 7ths chosen by the
 * same rule as the carols: the chord on every beat 1 and every chord change holds the tune's note,
 * apart from Sankta Lucia's appoggiaturas (checked in julsanger.test.ts).
 *
 * Considered and left out (Nov 2026): Mössens julafton (tune in copyright until 2056); Hovland's
 * Hosianna (in copyright); Stilla natt, Bjällerklang and O julgran, så grön (already here as Silent
 * Night, Jingle Bells and O Christmas Tree); Goder afton (the melody meant couldn't be pinned down).
 * Public-domain reserves: Raska fötter springa tripp, tripp, tripp; Julbocken (Tegnér); Nu ha vi ljus här
 * i vårt hus; Var hälsad, sköna morgonstund; När juldagsmorgon glimmar; O helga natt; Det är en ros
 * utsprungen; Små grodorna (mostly a midsummer song).
 */
import { CAROL_PICKUP_NOTE } from './carols';
import { tuneNotes } from './carolTunes';
import { chartFromBars } from './chartText';
import { JULSANG_TUNES } from './julsangerTunes';
import { JULSANG_LYRICS } from './lyrics/julsangerLyrics';
import type { KeyName, Mode, Song } from './types';

/** The start of every Swedish song's notes; a sentence on who wrote the tune follows. */
export const JUL_NOTES = 'Swedish Christmas song — you play the chords, and the app can hum the tune with you (no words): switch on Singer and play along.';
/** The same for a song that has its words: the app still hums, and the words run along on screen. */
export const JUL_WORDS_NOTES = 'Swedish Christmas song — you play the chords, and the app can hum the tune with you (switch on Singer and play along), with the words on screen to sing.';

interface JulDef {
  id: string;
  title: string;
  /** 'Traditionell' for a folk tune, otherwise the tune's composer. */
  artist: string;
  /** Who wrote the tune, for the notes ('' = traditional). */
  credit: string;
  key: KeyName;
  mode?: Mode;
  beatsPerBar: 3 | 4;
  bpm: number;
  styleId: string;
  bars: string;
  repeats: number;
  /** The tune starts with a pickup (sung in the count-in). */
  pickup: boolean;
}

const TRAD = 'Traditionell';

const DEFS: JulDef[] = [
  {
    // Two 4-bar phrases, the second with its own pickup inside bar 4.
    id: 'jul-nu-tandas', title: 'Nu tändas tusen juleljus', artist: 'Emmy Köhler', credit: 'Emmy Köhler (1898)',
    key: 'C', beatsPerBar: 4, bpm: 96, styleId: 'arpeggio', repeats: 4, pickup: true,
    bars: 'C G|F C|F G7|C|C G7|C F|G7|C',
  },
  {
    // A polska, AABA (16 bars).
    id: 'jul-hej-tomtegubbar', title: 'Hej tomtegubbar', artist: TRAD, credit: '',
    key: 'C', beatsPerBar: 3, bpm: 116, styleId: 'waltz', repeats: 1, pickup: false,
    bars: 'C|C|G7|C|C|C|G7|C|C:1 G:2|C:1 G:2|C:1 G:2|D7:1 G:2|C|C|G7|C',
  },
  {
    // Two 4-bar strains, each repeat written out (16 bars).
    id: 'jul-nu-ar-det-jul-igen', title: 'Nu är det jul igen', artist: TRAD, credit: '',
    key: 'C', beatsPerBar: 3, bpm: 120, styleId: 'waltz', repeats: 1, pickup: false,
    bars: 'C|C|C|C|C|C|C|C|F|C|G7|G7:1 C:2|F|C|G7|G7:1 C:2',
  },
  {
    // A polska and singing game: A A B C B' (16 bars).
    id: 'jul-raven-raskar', title: 'Räven raskar över isen', artist: TRAD, credit: '',
    key: 'C', beatsPerBar: 3, bpm: 116, styleId: 'waltz', repeats: 4, pickup: false,
    bars: 'C|F:1 C:2|C|F:1 C:2|C|C|C:2 G7:1|G7:1 C:2|C|G7|G7|C|C|C|C:2 G7:1|G7:1 C:2',
  },
  {
    // The familiar minor tune: 14 bars of 2/4 as 7 bars of 4/4.
    id: 'jul-staffan', title: 'Staffan var en stalledräng', artist: TRAD, credit: '',
    key: 'A', mode: 'minor', beatsPerBar: 4, bpm: 76, styleId: 'half', repeats: 4, pickup: false,
    bars: 'Am|Am E7|Dm:1 Am:1 E7:2|E7:1 Am:1 E7:2|Am:2 E7:1 Am:1|Am Dm|E7:1 Am:3',
  },
  {
    // Neapolitan (Cottrau, c. 1849), the Swedish Lucia form: the first half once, the second twice (24 bars).
    id: 'jul-sankta-lucia', title: 'Sankta Lucia', artist: 'Teodoro Cottrau', credit: 'Teodoro Cottrau (Naples, c. 1849)',
    key: 'C', beatsPerBar: 3, bpm: 92, styleId: 'arpeggio', repeats: 4, pickup: false,
    bars: 'C|G7|G7|C|Am|Dm|G7|C|C|Dm|G7|C|C|Dm|G7|G7:1 C:2|C|Dm|G7|C|C|Dm|G7|G7:1 C:2',
  },
  {
    // Through-composed (26 bars), modulating to E and back; bar 14 is the voice's rest bar.
    id: 'jul-glans-over-sjo', title: 'Gläns över sjö och strand', artist: 'Alice Tegnér', credit: 'Alice Tegnér (1893)',
    key: 'C', beatsPerBar: 4, bpm: 76, styleId: 'arpeggio', repeats: 2, pickup: false,
    bars: 'G7|C|Am|Em|Dm|Am:2 D7:2|E:3 B7:1|B7:2 E:2|Dm|E|Dm:3 G7:1|E|A|A7|D7:3 A:1|E7:2 Am:2|Dm|Am:2 G:2|C7|F:3 Dm:1|F|F:2 Dm:2|G7|C|C|C',
  },
  {
    // 12 bars of 2/4 (the 4-bar closing tag included) as 6 bars of 4/4.
    id: 'jul-tomtarnas-julnatt', title: 'Tomtarnas julnatt', artist: 'Vilhelm Sefve', credit: 'Vilhelm Sefve (1898)',
    key: 'C', beatsPerBar: 4, bpm: 100, styleId: 'pulse', repeats: 8, pickup: false,
    bars: 'C|C:1 G7:1 C:1 G7:1|Dm|Dm:1 C:1 G7:1 C:1|C|C:1 G7:1 C:2',
  },
  {
    // 16 bars of 6/8 as 32 bars of 3/4: A B C A'.
    id: 'jul-jul-stralande-jul', title: 'Jul, jul, strålande jul', artist: 'Gustaf Nordqvist', credit: 'Gustaf Nordqvist (1921)',
    key: 'C', beatsPerBar: 3, bpm: 96, styleId: 'arpeggio', repeats: 2, pickup: false,
    bars: 'C|G|C|G|C|G7|G7|C|F|G|F|C|G7|C|G7|C|C|Em|Am|F|G|C|G7|C|C|G|C|G|C|G7|G7|C',
  },
  {
    // The verse twice, then the refrain twice (32 bars); every phrase starts with a pickup.
    id: 'jul-hosianna', title: 'Hosianna, Davids son', artist: 'Abbé Vogler', credit: 'Abbé Vogler (c. 1795)',
    key: 'C', beatsPerBar: 4, bpm: 88, styleId: 'pulse', repeats: 1, pickup: true,
    bars:
      'C|C:1 G7:3|C:3 G7:1|G7|C|C:1 G7:3|C:1 Dm:1 C:1 G7:1|G7:2 C:2|' +
      'C|C:1 G7:3|C:3 G7:1|G7|C|C:1 G7:3|C:1 Dm:1 C:1 G7:1|G7:2 C:2|' +
      'C|G7|C:2 D7:2|G7|C|C:1 G7:3|C:1 Dm:1 C:1 G7:1|G7:2 C:2|' +
      'C|G7|C:2 D7:2|G7|C|C:1 G7:3|C:1 Dm:1 C:1 G7:1|G7:2 C:2',
  },
];

/**
 * A song's notes: what it is (with or without its words), who wrote the tune, and (for a pickup song)
 * where the tune starts. Who wrote the words is the lyrics' own credit line.
 */
export function julNotes(def: Pick<JulDef, 'credit' | 'pickup'>, withWords = false): string {
  const credit = def.credit ? ` Tune by ${def.credit}, public domain.` : ' Traditional, public domain.';
  return (withWords ? JUL_WORDS_NOTES : JUL_NOTES) + credit + (def.pickup ? CAROL_PICKUP_NOTE : '');
}

function julSong(def: JulDef): Song {
  const tune = JULSANG_TUNES[def.id];
  if (!tune) throw new Error(`${def.id} has no tune`);
  // The words (public domain only), one verse per pass: Practice's karaoke line (core/lyrics).
  const lyrics = JULSANG_LYRICS[def.id];
  return {
    id: def.id,
    title: def.title,
    artist: def.artist,
    source: 'builtin',
    chart: chartFromBars(def.bars, { key: def.key, mode: def.mode, beatsPerBar: def.beatsPerBar, bpm: def.bpm, repeats: def.repeats }),
    defaultStyleId: def.styleId,
    tags: ['christmas', 'swedish', def.beatsPerBar === 3 ? 'three-four' : 'four-four'],
    notes: julNotes(def, !!lyrics),
    // The tune, hummed: the whole chart (every verse), pickups included (see tuneNotes).
    backingTracks: [{ name: 'Tune', role: 'singer', sound: 'voice', notes: tuneNotes(tune, def.beatsPerBar, def.repeats) }],
    ...(lyrics ? { lyrics } : {}),
  };
}

/** The ten Swedish Christmas songs, in the Library's order. */
export const SWEDISH_CHRISTMAS_SONGS: Song[] = DEFS.map(julSong);

/** Whether a song carries a pickup into bar 1 (for tests and the notes). */
export const JUL_PICKUP: ReadonlySet<string> = new Set(DEFS.filter((d) => d.pickup).map((d) => d.id));
