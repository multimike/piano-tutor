/**
 * The tunes of the built-in Christmas carols (core/carols.ts): public-domain melodies, notes only (the
 * words, where public domain, are in core/lyrics/carolLyrics.ts, aligned one syllable per note of these
 * tunes; see core/lyrics). Each is heard in practice and in the Library's Listen as a hummed singer part
 * (the 'voice' sound, no words sung), like an imported song's singer track: never lit, never scored. The encoding, parseTune and tuneNotes
 * below are shared with the Swedish Christmas songs' tunes (core/julsangerTunes.ts).
 *
 * Encoding: one pass of the carol's chart, in C, on the chart's own grid (one chart beat = one beat
 * of the chart; Silent Night's 6/8 is written as 3/4, so one beat = one 6/8 eighth). Bars are split
 * by '|' and each bar must add up to exactly beatsPerBar beats. A token is
 *   PITCH[:beats][~]   a note, e.g. 'E5', 'G4:1.5', 'C4:.25' (beats default to 1)
 *   r[:beats]          a rest
 * '~' ties the note to the first note of the next bar (same pitch): one held note across the bar line.
 * `pickup` holds the notes sung before bar 1 (they end on the bar line; '' = no pickup).
 *
 * Transcription (Nov 2026): each tune was taken from one public-domain score, checked note by note
 * against a different one, and every disagreement settled with a third. Sources per carol below.
 * The familiar version is used throughout:
 *  - Jingle Bells: the first verse's rhythm (no upbeats in bars 4/8/10, two eighths in bar 2) and
 *    the modern chorus (bars 17–32), as sung today.
 *  - Silent Night: the familiar modern tune (not Gruber's 1818 autograph variants).
 *  - We Wish You a Merry Christmas: the first section only (the chart's 8 bars, played 3 times); the
 *    "good tidings" middle section is not in the chart and not transcribed.
 *  - Deck the Halls, O Christmas Tree, Up on the Housetop, Jolly Old Saint Nicholas: the forms
 *    commonly sung in English (e.g. O Christmas Tree's repeated E4 in bars 2/6/14).
 *
 * Pickups and loops (see tuneNotes): the pickup is sung before bar 1 (during practice's
 * count-in, at negative beats), and again at the end of every pass, leading back into bar 1, with
 * the last held note shortened so nothing overlaps.
 */
import { parseNoteName } from './theory';
import type { NoteEvent } from './types';

export interface HummedTune {
  /** Notes sung before bar 1, ending on the bar line ('' = none). */
  pickup: string;
  /** One pass of the chart's bars, '|' between bars. */
  bars: string;
}

/** One note of a tune as transcribed: bar 1-based within one pass (bar 0 = the pickup), beat 0-based. */
export interface TuneNote {
  pitch: string;
  bar: number;
  beat: number;
  beats: number;
}

export const CAROL_TUNES: Record<string, HummedTune> = {
  // Sources: Peter Gerloff's CC0 melody setting (https://commons.wikimedia.org/wiki/File:Jingle_Bells.mid,
  // in E, moved to C); https://pages.cpsc.ucalgary.ca/~bdstephe/217_F26/jingle_bells_with_lyrics.abc;
  // https://de.wikibooks.org/wiki/Liederbuch/_Jingle_Bells; https://www.flutetunes.com/tunes.php?id=239.
  // Context: https://commons.wikimedia.org/wiki/File:Jingle_Bells_verse_Ab.mid (Pierpont, 1857).
  'carol-jingle-bells': {
    pickup: '',
    bars:
      'G4 E5 D5 C5 | G4:3 G4:.5 G4:.5 | G4 E5 D5 C5 | A4:3 r |' +
      'A4 F5 E5 D5 | B4:3 r | G5 G5 F5 D5 | E5:3 r |' +
      'G4 E5 D5 C5 | G4:3 r | G4 E5 D5 C5 | A4:3 A4 |' +
      'A4 F5 E5 D5 | G5 G5 G5:1.5 G5:.5 | A5 G5 F5 D5 | C5:2 G5:2 |' +
      'E5 E5 E5:2 | E5 E5 E5:2 | E5 G5 C5:1.5 D5:.5 | E5:3 r |' +
      'F5 F5 F5:1.5 F5:.5 | F5 E5 E5 E5:.5 E5:.5 | E5 D5 D5 E5 | D5:2 G5:2 |' +
      'E5 E5 E5:2 | E5 E5 E5:2 | E5 G5 C5:1.5 D5:.5 | E5:3 r |' +
      'F5 F5 F5:1.5 F5:.5 | F5 E5 E5 E5:.5 E5:.5 | G5 G5 F5 D5 | C5:4',
  },
  // Sources: Relief Society Song Book (1919) no. 82 via https://hymnwiki.org/Silent_Night
  // (https://www.hymnwiki.org/wiki/images/2/22/082_Silent_Night.ly, in Bb, moved to C);
  // Mutopia 1295 (https://www.mutopiaproject.org/ftp/GruberFX/stille_nacht/stille_nacht-a4.pdf);
  // https://en.wikipedia.org/wiki/Silent_Night; Gruber's original for comparison: Mutopia 81
  // (https://www.mutopiaproject.org/ftp/GruberFX/stille-orig/stille-orig.ly).
  'carol-silent-night': {
    pickup: '',
    bars:
      'G4:1.5 A4:.5 G4 | E4:3 | G4:1.5 A4:.5 G4 | E4:3 |' +
      'D5:2 D5 | B4:3 | C5:2 C5 | G4:3 |' +
      'A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 |' +
      'A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 |' +
      'D5:2 D5 | F5:1.5 D5:.5 B4 | C5:3 | E5:3 |' +
      'C5:1.5 G4:.5 E4 | G4:1.5 F4:.5 D4 | C4:3~ | C4:3',
  },
  // Sources: The Public Domain Song Anthology (Berger & Israels, CC0,
  // https://commons.wikimedia.org/wiki/File:The_Public_Domain_Song_Anthology_with_Modern_and_Traditional_Harmonization.pdf,
  // p. 345, in G, moved to C); https://www.flutetunes.com/tunes.php?id=276;
  // https://commons.wikimedia.org/wiki/File:We_Wish_You_A_Merry_Christmas.mid.
  // Every pass ends C5 for 2 beats, then the G4 pickup into the next (the score's 1st ending).
  'carol-we-wish': {
    pickup: 'G4',
    bars:
      'C5 C5:.5 D5:.5 C5:.5 B4:.5 | A4 A4 A4 | D5 D5:.5 E5:.5 D5:.5 C5:.5 | B4 G4 G4 |' +
      'E5 E5:.5 F5:.5 E5:.5 D5:.5 | C5 A4 G4:.5 G4:.5 | A4 D5 B4 | C5:2 r',
  },
  // Sources: Edward Jones, Musical and Poetical Relicks of the Welsh Bards (1794), "Nos Galan"
  // (https://commons.wikimedia.org/wiki/File:Nos_galan.png, in F, moved to C);
  // https://flutetunes.com/tunes.php?id=266; https://hymnary.org/tune/nos_galan;
  // https://commons.wikimedia.org/wiki/File:Deck_the_Hall_melody.png (Hullah, 1866);
  // https://commons.wikimedia.org/wiki/File:Deck_the_Halls.mid (the familiar modern form).
  'carol-deck-halls': {
    pickup: '',
    bars:
      'G4:1.5 F4:.5 E4 D4 | C4 D4 E4 C4 | D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 | C4 B3 C4:2 |' +
      'G4:1.5 F4:.5 E4 D4 | C4 D4 E4 C4 | D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 | C4 B3 C4:2 |' +
      'D4:1.5 E4:.5 F4 D4 | E4:1.5 F4:.5 G4 D4 | E4:.5 F#4:.5 G4 A4:.5 B4:.5 C5 | B4 A4 G4:2 |' +
      'G4:1.5 F4:.5 E4 D4 | C4 D4 E4 C4 | A4:.5 A4:.5 A4:.5 A4:.5 G4:1.5 F4:.5 | E4 D4 C4:2',
  },
  // Sources: Breizh Partitions "O Tannenbaum" (https://www.celticscores.com/sheet-music/710_O_Tannenbaum,
  // in F, moved to C); https://de.wikipedia.org/wiki/O_Tannenbaum (LilyPond score, in G);
  // Bantock, One Hundred Folksongs of All Nations (1911), https://archive.org/details/onehundredfolkso00bant;
  // FreeMusicEd public-domain Christmas fake book (2013).
  // Each phrase has its own eighth-note pickup on beat 2.5 (the B phrase's an octave up).
  'carol-christmas-tree': {
    pickup: 'G3:.5',
    bars:
      'C4:.75 C4:.25 C4 D4 | E4:.75 E4:.25 E4:1.5 E4:.5 | D4:.5 E4:.5 F4 B3 | D4 C4 r:.5 G3:.5 |' +
      'C4:.75 C4:.25 C4 D4 | E4:.75 E4:.25 E4:1.5 E4:.5 | D4:.5 E4:.5 F4 B3 | D4 C4 r:.5 G4:.5 |' +
      'G4:.5 E4:.5 A4:1.5 G4:.5 | G4:.5 F4:.5 F4:1.5 F4:.5 | F4:.5 D4:.5 G4:1.5 F4:.5 | F4:.5 E4:.5 E4 r:.5 G3:.5 |' +
      'C4:.75 C4:.25 C4 D4 | E4:.75 E4:.25 E4:1.5 E4:.5 | D4:.5 E4:.5 F4 B3 | D4 C4:2',
  },
  // Sources: Douglas D. Anderson's SATB setting
  // (http://www.hymnsandcarolsofchristmas.com/Hymns_and_Carols/MIDI/Up_On_The_Housetop_75.mid, in Eb,
  // moved to C); https://www.flutetunes.com/tunes.php?id=298; https://www.bethsnotesplus.com/?p=226.
  'carol-housetop': {
    pickup: '',
    bars:
      'G4 G4:.5 A4:.5 G4 E4:.5 D4:.5 | C4 E4 G4:2 | A4 A4 G4 E4 | D4 G4 G4:2 |' +
      'G4 G4:.5 A4:.5 G4 E4:.5 D4:.5 | C4 E4 G4:2 | A4 A4:.5 A4:.5 G4:.5 G4:.5 E4 | D4 G4 C4:2 |' +
      'F4 F4 A4:2 | G4 G4:.5 G4:.5 E4:2 | D4 F4 F4:2 | E4 G4:.5 G4:.5 C4 E4 |' +
      'G4 G4:.5 A4:.5 G4 E4 | F4 G4 A4:2 | G4 G4:.5 A4:.5 G4 E4:.5 E4:.5 | D4 G4 C4:2',
  },
  // Sources: https://flutetunes.com/tunes.php?id=275 (its MIDI, https://flutetunes.com/tunes/jolly-old-saint-nicholas.mid,
  // in G and 2/4: one 2/4 bar = one chart bar, one eighth = one chart beat; moved to C);
  // https://en.wikipedia.org/wiki/Jolly_Old_Saint_Nicholas.
  'carol-jolly-old': {
    pickup: '',
    bars:
      'E5 E5 E5 E5 | D5 D5 D5:2 | C5 C5 C5 C5 | E5:4 |' +
      'A4 A4 A4 A4 | G4 G4 C5:2 | B4 C5 D5 E5 | D5:4 |' +
      'E5 E5 E5 E5 | D5 D5 D5:2 | C5 C5 C5 C5 | E5:4 |' +
      'A4 A4 A4 A4 | G4 G4 C5:2 | D5 C5 D5 E5 | C5:4',
  },
};

const EPS = 1e-9;

interface Token {
  pitch: string | null;
  beats: number;
  tie: boolean;
}

function parseToken(text: string, where: string): Token {
  const m = /^(r|[A-G][#b]?\d)(?::(\d*\.?\d+))?(~?)$/.exec(text);
  if (!m) throw new Error(`${where}: can't read "${text}"`);
  const beats = m[2] === undefined ? 1 : Number(m[2]);
  if (!(beats > 0)) throw new Error(`${where}: "${text}" has no length`);
  const pitch = m[1] === 'r' ? null : m[1];
  if (pitch === null && m[3]) throw new Error(`${where}: a rest can't be tied`);
  if (pitch !== null) parseNoteName(pitch); // throws on a bad name
  return { pitch, beats, tie: m[3] === '~' };
}

const tokensOf = (text: string): string[] => text.trim().split(/\s+/).filter((t) => t !== '');

/**
 * The notes of a tune, one pass (bar 1-based, bar 0 = the pickup), in order, with the pickup's length
 * and the number of bars. Throws when a bar doesn't add up to `beatsPerBar`, a tie doesn't land on the
 * same pitch, or the pickup is a whole bar or more.
 */
export function parseTune(tune: HummedTune, beatsPerBar: number): { notes: TuneNote[]; pickupBeats: number; bars: number } {
  const notes: TuneNote[] = [];
  const pickup = tokensOf(tune.pickup).map((t) => parseToken(t, 'pickup'));
  const pickupBeats = pickup.reduce((s, t) => s + t.beats, 0);
  if (pickupBeats >= beatsPerBar - EPS) throw new Error('The pickup must be shorter than a bar');
  let pos = beatsPerBar - pickupBeats;
  for (const t of pickup) {
    if (t.tie) throw new Error('pickup: tie the pickup into bar 1 by writing one note');
    if (t.pitch) notes.push({ pitch: t.pitch, bar: 0, beat: pos, beats: t.beats });
    pos += t.beats;
  }

  // Like chart bars (core/chartText), a leading or trailing '|' is optional.
  const barTexts = tune.bars.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
  let open: TuneNote | null = null; // a note tied into the next bar
  barTexts.forEach((text, i) => {
    const bar = i + 1;
    const where = `bar ${bar}`;
    let beat = 0;
    tokensOf(text).forEach((raw, j) => {
      const t = parseToken(raw, where);
      if (open) {
        if (j !== 0 || t.pitch !== open.pitch) throw new Error(`${where}: the tie needs ${open.pitch} first`);
        open.beats += t.beats;
      } else if (t.pitch) {
        notes.push({ pitch: t.pitch, bar, beat, beats: t.beats });
      }
      open = t.tie ? (open ?? notes[notes.length - 1]) : null;
      beat += t.beats;
    });
    if (Math.abs(beat - beatsPerBar) > EPS) throw new Error(`${where} has ${beat} beats, not ${beatsPerBar}`);
  });
  if (open) throw new Error('The last note is tied to nothing');
  return { notes, pickupBeats, bars: barTexts.length };
}

/** Velocity of a hummed note: a gentle lean on each bar's first beat. */
const ACCENT_VELOCITY = 84;
const VELOCITY = 76;

/**
 * The tune as a singer track for a chart of `passes` passes of the tune's bars: absolute song beats
 * on the chart's grid. The pickup is sung before the first pass (negative beats: practice plays it
 * with the count-in) and at the end of every pass, leading into the next one or back to bar 1 when
 * practice loops; a note still held there is shortened so the pickup never overlaps it.
 */
export function tuneNotes(tune: HummedTune, beatsPerBar: number, passes = 1): NoteEvent[] {
  const { notes, pickupBeats, bars } = parseTune(tune, beatsPerBar);
  const passBeats = bars * beatsPerBar;
  const event = (n: TuneNote, start: number): NoteEvent => ({
    midi: parseNoteName(n.pitch),
    startBeat: start,
    beats: n.beats,
    hand: 'R',
    velocity: n.bar > 0 && Math.abs(n.beat) < EPS ? ACCENT_VELOCITY : VELOCITY,
  });
  const pickup = notes.filter((n) => n.bar === 0);
  const body = notes.filter((n) => n.bar > 0);
  const out: NoteEvent[] = [];
  for (let p = 0; p < passes; p++) {
    const base = p * passBeats;
    const passEnd = base + passBeats;
    const pickupFrom = passEnd - pickupBeats;
    for (const n of body) {
      const e = event(n, base + (n.bar - 1) * beatsPerBar + n.beat);
      if (pickup.length > 0) {
        if (e.startBeat >= pickupFrom - EPS) continue; // where the pickup is sung
        e.beats = Math.min(e.beats, pickupFrom - e.startBeat);
      }
      out.push(e);
    }
  }
  // Before pass 1, and at the end of each pass (into the next pass, or back to bar 1).
  for (let p = 0; p <= passes && pickup.length > 0; p++) {
    for (const n of pickup) out.push(event(n, p * passBeats + n.beat - beatsPerBar));
  }
  return out.sort((a, b) => a.startBeat - b.startBeat);
}
