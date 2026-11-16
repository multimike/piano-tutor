/**
 * Built-in Christmas carols: public-domain traditional carols, as chord charts WITH their tune and,
 * where the text is public domain too, their words. Policy: a public-domain carol may carry its tune
 * (core/carolTunes.ts), hummed as a singer part on the app's 'voice' sound (never lit, never scored),
 * and its public-domain words (core/lyrics/carolLyrics.ts: traditional, or every author / translator
 * died in 1955 or earlier), shown as Practice's karaoke line — never sung by the app. Every other
 * built-in song stays a chord chart only: no melody, no lyrics.
 *
 * Charts start at the first full bar (a pickup note is the singer's, not a chord: the tune sings it
 * during practice's count-in). Uneven chord lengths use `:beats` (see core/chartText). Silent Night is
 * written in 3/4 (each 6/8 bar = two 3/4 bars). All charts are in C so they sit under beginner hands.
 *
 * Ship policy (courses spec §7): HIGH ships; MEDIUM and DRAFT ship only when every bar has been checked
 * against a public-domain score (`verified: true`). The check: the chord contains the beat-1 melody
 * note, apart from obvious passing notes; mid-bar changes follow the melody the same way.
 *
 * Sources checked (Nov 2026), all public-domain lead sheets:
 *  - "Public Domain Christmas Fake Book" (Stephen Cox, FreeMusicEd.org, CC BY-NC-SA lead sheets of
 *    public-domain tunes): Jingle Bells, Silent Night, We Wish You a Merry Christmas, Deck the Halls,
 *    O Tannenbaum, Jolly Old Saint Nicholas. Its chords are jazz reharmonisations, so the melody was
 *    checked from it and the plain triad / dominant-7th harmony below follows the beat-1 rule (the
 *    harmonic function matches the sheet's at every change).
 *  - flutetunes.com "Up on the Housetop" (B. R. Hanby, 1864): melody and chord symbols.
 *  - The tunes' own sources (three per carol) are listed in core/carolTunes.ts.
 *
 * Changes from the spec table after checking:
 *  - Jingle Bells verse bar 15 is F G7 (beat-1 melody is A, not in G7).
 *  - Deck the Halls: bars 3/7 are G7 C (beat 3 holds E), bars 4/8 end C:1 G7:1 C:2 (beat 1 holds C),
 *    bar 11 is Am D7 (E on beat 1, then the run to G), bar 15 is F G7.
 *  - O Christmas Tree is AABA = 16 bars (not 12), with a pickup; each A phrase ends G7:1 C:2. Bar 9 is
 *    C:1 F:2 (the held A on beat 2 is over IV in three public-domain scores).
 *  - Up on the Housetop has NO pickup (the tune starts on beat 1) and changes mid-bar in bars 3, 7, 8
 *    and 16 (the score's own chords).
 *  - Jolly Old Saint Nicholas bar 15 is Dm:2 G7:2 (the beat-1 D is not in F; the sources imply ii–V).
 */
import { tuneNotes, CAROL_TUNES } from './carolTunes';
import { chartFromBars } from './chartText';
import { CAROL_LYRICS } from './lyrics/carolLyrics';
import type { KeyName, Mode, Song } from './types';

export interface CarolInfo {
  id: string;
  confidence: 'high' | 'medium' | 'draft';
  verified: boolean;
  pickup: boolean;
}

/** Carol season (inclusive 'MM-DD', wraps the year end): mid-November to Twelfth Night. */
export const CAROL_SEASON: { readonly from: string; readonly to: string } = { from: '11-15', to: '01-06' };

export const CAROL_NOTES = 'Traditional, public domain. You play the chords and the app can hum the tune with you (no words): switch on Singer and play along.';
/** The same for a carol that has its words: the app still hums, and the words run along on screen. */
export const CAROL_WORDS_NOTES = 'Traditional, public domain. You play the chords and the app can hum the tune with you (switch on Singer and play along), with the words on screen to sing.';
export const CAROL_PICKUP_NOTE = ' The tune starts with a short pickup note in the count-in, just before your first chord.';

interface CarolDef {
  id: string;
  title: string;
  key: KeyName;
  mode?: Mode;
  beatsPerBar: 3 | 4;
  bpm: number;
  styleId: string;
  bars: string;
  repeats?: number;
}

/**
 * Every carol considered, shipped or not. A carol ships when it is HIGH or verified AND has a chart
 * below. Unverified drafts are listed so the gap is visible (and tested) rather than silently missing.
 */
export const CAROL_INFO: CarolInfo[] = [
  { id: 'carol-jingle-bells', confidence: 'high', verified: true, pickup: false },
  { id: 'carol-silent-night', confidence: 'high', verified: true, pickup: false },
  { id: 'carol-we-wish', confidence: 'high', verified: true, pickup: true },
  { id: 'carol-deck-halls', confidence: 'medium', verified: true, pickup: false },
  { id: 'carol-christmas-tree', confidence: 'medium', verified: true, pickup: true },
  { id: 'carol-housetop', confidence: 'medium', verified: true, pickup: false },
  { id: 'carol-jolly-old', confidence: 'draft', verified: true, pickup: false },
  // Not transcribed and verified yet: not shipped.
  { id: 'carol-wenceslas', confidence: 'draft', verified: false, pickup: false },
  { id: 'carol-joy-world', confidence: 'draft', verified: false, pickup: false },
  { id: 'carol-first-noel', confidence: 'draft', verified: false, pickup: true },
  { id: 'carol-away-manger', confidence: 'draft', verified: false, pickup: true },
  { id: 'carol-come-faithful', confidence: 'draft', verified: false, pickup: false },
  { id: 'carol-hark-herald', confidence: 'draft', verified: false, pickup: false },
  { id: 'carol-god-rest', confidence: 'draft', verified: false, pickup: true },
  { id: 'carol-royal-david', confidence: 'draft', verified: false, pickup: false },
  { id: 'carol-shepherds', confidence: 'draft', verified: false, pickup: true },
  { id: 'carol-angels-high', confidence: 'draft', verified: false, pickup: false },
  { id: 'carol-three-kings', confidence: 'draft', verified: false, pickup: false },
  { id: 'carol-bleak-midwinter', confidence: 'draft', verified: false, pickup: false },
];

const DEFS: CarolDef[] = [
  {
    // Pierpont, 1857. Verse (16) + chorus (16), once: all 4 verses would be about 4.6 minutes, so verses 2–4
    // come on the practice loop (see core/lyrics/carolLyrics).
    id: 'carol-jingle-bells', title: 'Jingle Bells', key: 'C', beatsPerBar: 4, bpm: 112, styleId: 'pulse',
    bars: 'C|C|C|F|F|G|G7|C|C|C|C|F|F|G7|F G7|C|' + 'C|C|C|C|F|C|D7|G7|C|C|C|C|F|C|G7|C',
  },
  {
    // Gruber, 1818. 12 bars of 6/8 written as 24 bars of 3/4. Once per verse (3 verses).
    id: 'carol-silent-night', title: 'Silent Night', key: 'C', beatsPerBar: 3, bpm: 100, styleId: 'arpeggio',
    bars: 'C|C|C|C|G7|G7|C|C|F|F|C|C|F|F|C|C|G7|G7|C|C|C|G7|C|C', repeats: 3,
  },
  {
    // English traditional. The opening 8-bar section, once per verse (5 verses).
    id: 'carol-we-wish', title: 'We Wish You a Merry Christmas', key: 'C', beatsPerBar: 3, bpm: 112, styleId: 'waltz',
    bars: 'C|F|D7|G7|E7|Am|F:1 G7:2|C', repeats: 5,
  },
  {
    // Welsh traditional (Nos Galan). A A B A, 4 bars each. Once per verse (3 verses).
    id: 'carol-deck-halls', title: 'Deck the Halls', key: 'C', beatsPerBar: 4, bpm: 108, styleId: 'pulse',
    bars: 'C|C|G7 C|C:1 G7:1 C:2|C|C|G7 C|C:1 G7:1 C:2|G7|C|Am D7|G|C|C|F G7|C:1 G7:1 C:2', repeats: 3,
  },
  {
    // German traditional (O Tannenbaum). A A B A, 4 bars each. Once per verse (5 verses).
    id: 'carol-christmas-tree', title: 'O Christmas Tree', key: 'C', beatsPerBar: 3, bpm: 96, styleId: 'whole',
    bars: 'C|C|G7|G7:1 C:2|C|C|G7|G7:1 C:2|C:1 F:2|G7|G7|C|C|C|G7|G7:1 C:2', repeats: 5,
  },
  {
    // Hanby, 1864. Verse (8) + chorus (8), once per verse (6 verses).
    id: 'carol-housetop', title: 'Up on the Housetop', key: 'C', beatsPerBar: 4, bpm: 108, styleId: 'pulse',
    bars: 'C|C|F C|G7|C|C|F C|G7 C|F|C|G7|C|C|F|C|G7 C', repeats: 6,
  },
  {
    // 19th-century American. Four 4-bar phrases, once per verse (3 verses).
    id: 'carol-jolly-old', title: 'Jolly Old Saint Nicholas', key: 'C', beatsPerBar: 4, bpm: 96, styleId: 'pulse',
    bars: 'C|G7|C|C|F|C|G7|G7|C|G7|C|C|F|C|Dm:2 G7:2|C', repeats: 3,
  },
];

const INFO_BY_ID = new Map(CAROL_INFO.map((c) => [c.id, c]));

/** HIGH ships; MEDIUM and DRAFT only when verified. */
export function carolShips(info: CarolInfo): boolean {
  return info.confidence === 'high' || info.verified;
}

function carolSong(def: CarolDef, info: CarolInfo): Song {
  const tune = CAROL_TUNES[def.id];
  const lyrics = tune ? CAROL_LYRICS[def.id] : undefined;
  const song: Song = {
    id: def.id,
    title: def.title,
    artist: 'Traditional',
    source: 'builtin',
    chart: chartFromBars(def.bars, { key: def.key, mode: def.mode, beatsPerBar: def.beatsPerBar, bpm: def.bpm, repeats: def.repeats }),
    defaultStyleId: def.styleId,
    tags: ['christmas', 'carol', def.beatsPerBar === 3 ? 'three-four' : 'four-four'],
    notes: (lyrics ? CAROL_WORDS_NOTES : CAROL_NOTES) + (info.pickup ? CAROL_PICKUP_NOTE : ''),
  };
  // The words (public domain only), one verse per pass: Practice's karaoke line (core/lyrics).
  if (lyrics) song.lyrics = lyrics;
  // The tune, hummed: the whole chart (every repeat), pickups included (see tuneNotes).
  if (tune) {
    song.backingTracks = [{ name: 'Tune', role: 'singer', sound: 'voice', notes: tuneNotes(tune, def.beatsPerBar, def.repeats ?? 1) }];
  }
  return song;
}

export const CHRISTMAS_SONGS: Song[] = DEFS.flatMap((def) => {
  const info = INFO_BY_ID.get(def.id);
  return info && carolShips(info) ? [carolSong(def, info)] : [];
});
