/**
 * The words of the built-in English carols (core/carols.ts), keyed by song id, for Practice's karaoke
 * line. Encoding and checks: core/lyrics.ts (one syllable per tune note of core/carolTunes.ts; '-' joins
 * a word's syllables, '_' holds the syllable before over the next note, '/' alone breaks the line).
 *
 * PUBLIC DOMAIN ONLY: traditional, or every author / translator died in 1955 or earlier, in their own
 * words (modern spelling allowed). No later rewrites, added verses or modern translations. A carol whose
 * text can't be shown to be public domain has no entry here (its tune is still hummed).
 * One verse per pass of the tune; a song's `repeats` (core/carols.ts) normally equals its verses.
 *
 * Every text below was checked word by word against the sources named in its comment (Nov 2026), and
 * every verse fits its tune exactly (core/lyrics.test.ts). A '‿' (undertie) joins two quick syllables
 * sung on one note, as hymnals print an elision; it is not a separator, so the pair is one unit.
 */
import type { SongLyrics } from '../lyrics';

/** Jingle Bells' chorus, sung after every verse (the second half of each pass of the tune). */
const JINGLE_CHORUS =
  ' / Oh! Jin-gle bells, jin-gle bells, jin-gle all the way! / Oh, what fun it is to ride in a one horse o-pen sleigh, hey!' +
  ' / Jin-gle bells, jin-gle bells, jin-gle all the way! / Oh, what fun it is to ride in a one horse o-pen sleigh!';

export const CAROL_LYRICS: Record<string, SongLyrics> = {
  /*
   * Jingle Bells. Words: James Lord Pierpont (1822–1893), "The One Horse Open Sleigh" (Boston, 1857),
   * in the commonly sung wording ("fields", "What fun it is"), changed by an unknown hand and in print
   * by 1918 (Songs of Service, no. 139). Public domain. Sources: en.wikipedia "Jingle Bells" (current
   * text; the 1857 original; "It is unknown who replaced the words"); hymnary.org SoS1918/139 (verse 1,
   * the chorus, and the 1857 verses 2 and 4 word for word, as its stanzas 2 and 3); en.wikisource
   * "Jingle Bells" and en.wikipedia (Pierpont's verse 3, "The story I must tell", which the 1918 print
   * leaves out; the two agree word for word). All four verses, each followed by the chorus.
   * Verses 2–4 are in 6-syllable lines, so they don't fall on the tune the way verse 1 does: they are
   * fitted to the given notes as singers do, with '‿' where a quick upbeat syllable shares the bar's
   * first note ("A‿day", "And‿soon", "Mis‿for-tune": the upbeats that singers put in the bar-end rests)
   * and '_' where a line is short (verse 4's "white, _ _ Go it while you're young").
   */
  'carol-jingle-bells': {
    credit: 'Words: James Lord Pierpont (1857)',
    verses: [
      "Dash-ing through the snow, in a one horse o-pen sleigh, / O'er the fields we go, laugh-ing all the way; / Bells on bob tail ring, mak-ing spir-its bright, / What fun it is to ride and sing a sleigh-ing song to-night!" + JINGLE_CHORUS,
      "A‿day or two a-go, _ I thought I'd take a ride; / And‿soon Miss Fan-ny Bright Was‿seat-ed by my side. / The‿horse was lean and lank; Mis‿for-tune seemed his lot; / He got in-to a drift-ed bank, And we, we got up-sot." + JINGLE_CHORUS,
      "A‿day or two a-go, _ The sto-ry I must tell / I‿went out on the snow, And‿on my back I fell; / A‿gent was rid-ing by In‿a one‿horse o-pen sleigh, / He laughed as there I sprawl-ing lie, But quick-ly drove a-way." + JINGLE_CHORUS,
      "Now the ground is white, _ _ Go it while you're young; / Take the girls to-night, And‿sing this sleigh-ing song. / Just‿get a bob tailed bay, Two‿for-ty for his speed; / Then hitch him to an o-pen sleigh, And crack! you'll take the lead." + JINGLE_CHORUS,
    ],
  },

  /*
   * Silent Night. Words: Joseph Mohr (1792–1848), 1816; English: John Freeman Young (1820–1885), 1859,
   * reprinted in his Great Hymns of the Church (1887). Public domain. Only Young's three stanzas; the
   * anonymous extra stanzas are left out. Sources: archive.org "greathymn00youn" (Young, 1887; all three
   * stanzas word for word); en.wikipedia "John F. Young" (dates) and "Silent Night"; the Relief Society
   * Song Book (1919) setting on hymnwiki.org (slurs confirming the holds). "Heav'n-ly" is the hymnal
   * elision (Young printed "Heavenly"); the repeated last line is written out.
   */
  'carol-silent-night': {
    credit: 'Words: Joseph Mohr (1816); English: John Freeman Young (1859)',
    verses: [
      'Si-_-lent night! Ho-_-ly night! / All is calm, all is bright, / Round yon vir-gin moth-er and child! _ / Ho-ly in-fant, so ten-der and mild, / Sleep in heav-en-ly peace! _ / Sleep _ in heav-en-ly peace!',
      "Si-_-lent night! Ho-_-ly night! / Shep-herds quake at the sight! / Glo-ries stream from heav-en a-far, _ / Heav'n-ly hosts sing Al-le-lu-ia! _ / Christ the Sav-iour is born! _ / Christ _ the Sav-iour is born!",
      "Si-_-lent night! Ho-_-ly night! / Son of God, love's pure light / Ra-diant beams from thy ho-ly face _ / With the dawn of re-deem-ing grace, _ / Je-sus, Lord, at thy birth! _ / Je-_-sus, Lord, at thy birth!",
    ],
  },

  /*
   * We Wish You a Merry Christmas. Words: English traditional (West Country luck / wassail song), author
   * unknown; popular through Arthur Warrell's (1883–1939) 1935 arrangement. Public domain. Sources:
   * hymnsandcarolsofchristmas.com (the 5 verses word for word); classicfm.com (independent check);
   * en.wikipedia "We Wish You a Merry Christmas". The "Good tidings" refrain is not in this 8-bar tune;
   * verse 5 repeats verse 1 as the source's closing verse.
   */
  'carol-we-wish': {
    credit: 'Words: English traditional (West Country)',
    verses: [
      'We wish you a mer-ry Christ-mas, we wish you a mer-ry Christ-mas, / we wish you a mer-ry Christ-mas and a hap-py New Year!',
      'Now bring us some fig-gy pud-ding, now bring us some fig-gy pud-ding, / now bring us some fig-gy pud-ding and a cup of good cheer!',
      'We all like our fig-gy pud-ding, we all like our fig-gy pud-ding, / we all like our fig-gy pud-ding with _ all its good cheer.',
      "We won't go un-til we get some, we won't go un-til we get some, / we won't go un-til we get some, so _ bring it out here!",
      'We wish you a mer-ry Christ-mas, we wish you a mer-ry Christ-mas, / we wish you a mer-ry Christ-mas and a hap-py New Year!',
    ],
  },

  /*
   * Deck the Halls. Words: the anonymous American version printed in 1877 (Pennsylvania School Journal)
   * and in J. P. McCaskey's Franklin Square Song Collection (1881; McCaskey d. 1936), after Thomas
   * Oliphant's (1799–1880) English words of 1862. Public domain. Sources: archive.org
   * "franklinsquareso0000jpmc" and "franklinsquares04mccagoog" (two scans of the 1881 print, same
   * words); en.wikipedia "Deck the Halls". "halls" for the print's "hall" (the form of our title).
   */
  'carol-deck-halls': {
    credit: 'Words: anonymous American version (1877), after Thomas Oliphant (1862)',
    verses: [
      "Deck the halls with boughs of hol-ly, fa la la la la, la la la la. / 'Tis the sea-son to be jol-ly, fa la la la la, la la la la. / Don we now our gay ap-par-el, fa la la, la la la, la la la. / Troll the an-cient Christ-mas car-ol, fa la la la la, la la la la.",
      'See the blaz-ing yule be-fore us, fa la la la la, la la la la. / Strike the harp and join the cho-rus, fa la la la la, la la la la. / Fol-low me in mer-ry meas-ure, fa la la, la la la, la la la. / While I tell of Christ-mas treas-ure, fa la la la la, la la la la.',
      'Fast a-way the old year pass-es, fa la la la la, la la la la. / Hail the new, ye lads and lass-es! Fa la la la la, la la la la. / Sing we joy-ous all to-geth-er, fa la la, la la la, la la la. / Heed-less of the wind and weath-er, fa la la la la, la la la la.',
    ],
  },

  /*
   * O Christmas Tree. Words: English translation by Herman Heinrich Moritz Brueckner (1866–1942), 1926,
   * "From the German" (after Ernst Anschütz, 1785–1837, 1824; his poem has 3 stanzas, Brueckner's
   * stanzas 4–5 are his own), printed in The American Lutheran Hymnal (Columbus, 1930), no. 618. Public
   * domain (life + 70 ended in 2012; also published in the US before 1931). Sources: archive.org
   * "americanlutheran00unse" (the 1930 hymnal; all 5 stanzas word for word); hymnary.org
   * "o_christmas_tree_o_christmas_brueckner" (dates, PD); en.wikipedia "O Tannenbaum". The first
   * couplet is repeated to fit the A A B A tune, as the song is sung.
   */
  'carol-christmas-tree': {
    credit: 'Words: German, after Ernst Anschütz (1824); English tr. Herman Brueckner (1926)',
    verses: [
      "O Christ-mas tree, O Christ-mas tree, how green thy branch-es ev-er! / O Christ-mas tree, O Christ-mas tree, how green thy branch-es ev-er! / Thou still art green when sum-mer wanes and win-try winds sweep o'er the plains. / O Christ-mas tree, O Christ-mas tree, how green thy branch-es ev-er!",
      'O Christ-mas tree, O Christ-mas tree, thy ver-dant branch-es please me. / O Christ-mas tree, O Christ-mas tree, thy ver-dant branch-es please me. / The sight of thee at Christ-mas time doth make me sing a joy-ful rhyme. / O Christ-mas tree, O Christ-mas tree, thy ver-dant branch-es please me.',
      'O Christ-mas tree, O Christ-mas tree, thy dress so green would teach me: / O Christ-mas tree, O Christ-mas tree, thy dress so green would teach me: / Fair hope, in trou-ble and dis-tress, is felt to be a sweet ca-ress. / O Christ-mas tree, O Christ-mas tree, thy dress so green would teach me.',
      'O Christ-mas tree, O Christ-mas tree, what gold-en lights a-dorn thee! / O Christ-mas tree, O Christ-mas tree, what gold-en lights a-dorn thee! / Like stars they shine in beau-ty bright, to fill each heart with pure de-light. / O Christ-mas tree, O Christ-mas tree, what gold-en lights a-dorn thee!',
      "O Christ-mas tree, O Christ-mas tree, how lov-ing hands have decked thee! / O Christ-mas tree, O Christ-mas tree, how lov-ing hands have decked thee! / Thus God's own love will make of me for Par-a-dise a shin-ing tree. / O Christ-mas tree, O Christ-mas tree, how lov-ing hands have decked thee!",
    ],
  },

  /*
   * Up on the Housetop. Words: Benjamin Russell Hanby (1833–1867), written about Christmas 1864 as
   * "Santa Claus" and printed in 1866 (Root, Chicago), signed "B. R. H." (one source credits stanzas 4–5
   * to "Paulina", probably Sophia Taylor Griswold, d. 1903). Public domain. The later anonymous
   * "reindeer pause … Ho, ho, ho" rewrite is not used. Sources: the Otterbein Digital Commons scan of
   * the 1866 print, pp. 58–59 (all 6 stanzas and the chorus word by word); en.wikipedia "Benjamin
   * Hanby"; hymnsandcarolsofchristmas.com (Wayback); hymnary.org "Paulina". Modern spelling: thro' →
   * through, St → Saint, ratan → rattan, waga → wag a. Lines with 8–9 syllables on 7 notes join two
   * quick syllables with '‿'.
   */
  'carol-housetop': {
    credit: 'Words: Benjamin R. Hanby (1864, printed 1866 as "Santa Claus")',
    verses: [
      'Up-on the house, no de-lay, no pause, Clat-ter‿the steeds of San-ta Claus; / Down through the chim-ney with loads of toys, Ho for the lit-tle ones, Christ-mas joys. / O! O! O! Who would-n\'t go, O! O! O! Who would-n\'t go, _ / Up-on the house-top, click! click! click! Down through the chim-ney with good Saint Nick.',
      'Look in the stock-ings of lit-tle Will, Ha! is‿it not a "glo-rious bill"? / Ham-mer and gim-let and lots of tacks, Whis-tle and whirl-i-gig, whip that cracks. / O! O! O! Who would-n\'t go, O! O! O! Who would-n\'t go, _ / Up-on the house-top, click! click! click! Down through the chim-ney with good Saint Nick.',
      'Snow-white _ stock-ing of lit-tle Nell, Oh pret‿ty San-ta cram it well; / Leave her a dol-ly that laughs and cries, One that can o-pen and shut its eyes. / O! O! O! Who would-n\'t go, O! O! O! Who would-n\'t go, _ / Up-on the house-top, click! click! click! Down through the chim-ney with good Saint Nick.',
      'Here are the stock-ings of La-zy Jim, What will‿the good Saint do for him? / Lo! he is fill-ing them up with bran, There, he is add-ing a new rat-tan! / O! O! O! Who would-n\'t go, O! O! O! Who would-n\'t go, _ / Up-on the house-top, click! click! click! Down through the chim-ney with good Saint Nick.',
      'Pa, ma, and Un-cle, and Grand-ma too, All, I‿de-clare, have some-thing new; / E-ven the ba-by en-joys his part, Shak-ing a rat-tle, now bless his heart. / O! O! O! Who would-n\'t go, O! O! O! Who would-n\'t go, _ / Up-on the house-top, click! click! click! Down through the chim-ney with good Saint Nick.',
      'Ro-ver, come here, are you all a-lone, Have-n\'t‿they tossed you‿an ex-tra bone? / Here\'s one to glad-den your hon-est jaws, Now wag a "thank-\'ee" to San-ta Claus. / O! O! O! Who would-n\'t go, O! O! O! Who would-n\'t go, _ / Up-on the house-top, click! click! click! Down through the chim-ney with good Saint Nick.',
    ],
  },

  /*
   * Jolly Old Saint Nicholas. Words: Emily Huntington Miller (1833–1913), after her 1865 poem "Lilly's
   * Secret", as sung in School Chimes (1874; music James R. Murray, d. 1905) and reprinted in J. P.
   * McCaskey's Franklin Square Song Collection No. 1 (1881, p. 80; McCaskey d. 1935). Public domain. The
   * copyrighted 1949 and 1962 additions are not used. Sources: archive.org "franklinsquareso0000jpmc"
   * (all 3 stanzas word for word); en.wikipedia "Emily Huntington Miller" and "Jolly Old Saint
   * Nicholas"; hymnsandcarolsofchristmas.com (Wayback).
   */
  'carol-jolly-old': {
    credit: 'Words: Emily Huntington Miller (1865), as printed in 1881',
    verses: [
      "Jol-ly old Saint Nich-o-las, lean your ear this way! / Don't you tell a sin-gle soul what I'm going to say; / Christ-mas Eve is com-ing soon; now, you dear old man, / Whis-per what you'll bring to me; tell me if you can.",
      "When the clock is strik-ing twelve, when I'm fast a-sleep, / Down the chim-ney, broad and black, with your pack you'll creep; / All the stock-ings you will find hang-ing in a row; / Mine will be the short-est one, you'll be sure to know.",
      'John-ny wants a pair of skates; Su-sy wants a dolly; / Nel-ly wants a sto-ry-book; she thinks dolls are folly; / As for me, my lit-tle brain is-n\'t ve-ry bright; / Choose for me, old San-ta Claus, what you think is right.',
    ],
  },
};
