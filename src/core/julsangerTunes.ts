/**
 * The tunes of the built-in Swedish Christmas songs (core/julsanger.ts): public-domain melodies, notes
 * only (the words, where public domain, are in core/lyrics/julsangerLyrics.ts, one syllable per note of
 * these tunes; see core/lyrics), hummed as a singer part (no words sung) like the carols' tunes. Same
 * encoding as core/carolTunes.ts (parseTune / tuneNotes): one pass of the song's chart, on the chart's
 * own grid, '|' between bars; `PITCH[:beats][~]` a note ('~' ties it into the next bar), `r[:beats]` a
 * rest; `pickup` = the notes sung before bar 1 (sung again at the end of every pass, leading back into
 * bar 1).
 *
 * Transcription (Nov 2026): each tune was taken from a public-domain score, checked note by note against
 * a different one, and every disagreement settled with a third (Staffan: two independent readings of one
 * score; no third with this exact tune was found). Each tune is public domain: traditional, or its
 * composer died in 1955 or earlier. All are moved to C (Staffan to A minor). Sources per song below.
 */
import type { HummedTune } from './carolTunes';

export const JULSANG_TUNES: Record<string, HummedTune> = {
  // Emmy Köhler (1858–1925), 1898. Sources: Svensk söndagsskolsångbok 1929 no. 48
  // (https://commons.wikimedia.org/wiki/File:Nu_t%C3%A4ndas_tusen_juleljus_(1929).jpg, in G, moved to C);
  // the first print, Korsblomman 1899 (https://commons.wikimedia.org/wiki/File:Nu_t%C3%A4ndas_tusen_juleljus_(Korsblomman_1899).jpg);
  // https://commons.wikimedia.org/wiki/File:Nu_t%C3%A4ndas_tusen_juleljus.mid. Bars 2 and 6 follow 1929 and the
  // MIDI (a quarter, an eighth rest, the eighth pickup); 1899 holds the quarter for a dotted quarter.
  // The second phrase's pickup is inside bar 4; the first is the pickup, sung again at each pass end.
  'jul-nu-tandas': {
    pickup: 'G4',
    bars:
      'E5 E5 D5 D5 | C5 A4 G4 r:.5 G4:.5 | A4 A4 D5 B4 | G4:3 G4 |' +
      'G5 G5 F5 F5 | E5 C5 A4 r:.5 A4:.5 | B4 B4 D5 D5 | C5:3 r',
  },
  // Swedish traditional (printed 1815; a polska). Sources: an SATB setting
  // (http://www.cryner.se/Choir/noter/HejTomteGubbar.pdf, in Bb, moved to C); Sohlman's fiddle variations
  // (http://www.folkwiki.se/Musik/1741); manuscript M 170 no. 13 (Musikverket); Sånglekar III (1905) no. 76
  // (https://archive.org/details/songlekar03nilssonljungstromnoderrmann); and, for the way it is sung today,
  // a modern lead sheet (https://musescore.com/user/39323901/scores/6915318, in C). All agree on every pitch.
  // AABA, 16 bars of 3/4, in the modern sung rhythm: every short pair is dotted (long-short), as the lead
  // sheet and the fiddle variations have it (the 1905 print and M 170 have even eighths in bars 1–2).
  // The chords follow today's chord sheets (Svenskaackord, Ultimate Guitar): the B part turns to G
  // through D7 on bar 12.
  'jul-hej-tomtegubbar': {
    pickup: '',
    bars:
      'C5 G4:.75 A4:.25 G4:.75 F4:.25 | E4:.75 F4:.25 G4 C5:.75 C5:.25 | B4:.75 C5:.25 D5 C5:.75 B4:.25 | C5 C5 r |' +
      'C5 G4:.75 A4:.25 G4:.75 F4:.25 | E4:.75 F4:.25 G4 C5:.75 C5:.25 | B4:.75 C5:.25 D5 C5:.75 B4:.25 | C5 C5 r:.5 B4:.5 |' +
      'C5:.75 E5:.25 D5:1.5 B4:.5 | C5:.75 E5:.25 D5:1.5 B4:.5 | C5:.75 E5:.25 D5 D5:.75 C5:.25 | B4:.75 A4:.25 G4 r |' +
      'C5 G4:.75 A4:.25 G4:.75 F4:.25 | E4:.75 F4:.25 G4 C5:.75 C5:.25 | B4:.75 C5:.25 D5 C5:.75 B4:.25 | C5 C5 r',
  },
  // Swedish/Danish traditional (noted c. 1840). Sources: Mama Lisa's score and MIDI
  // (https://www.mamalisa.com/images/scores/nu_ar_det_jul_igen.jpg, in F, moved to C;
  // https://www.mamalisa.com/midi/nu_ar_det_jul_igen.mid); the Danish lead sheet
  // https://commons.wikimedia.org/wiki/File:Nu_er_det_jul_igen.png (settling the differences).
  // Two 4-bar strains, each repeat written out (16 bars of 3/4). Its peak, A5 in bars 9/13, is the tune's own.
  'jul-nu-ar-det-jul-igen': {
    pickup: '',
    bars:
      'C5:.5 C5:.25 C5:.25 C5:.5 G4:.5 E4:.5 G4:.5 | C5:.5 C5:.25 C5:.25 C5:.5 G4:.5 E4:.5 G4:.5 | C5:.75 B4:.25 C5:.75 D5:.25 E5:.75 F5:.25 | G5 G5:2 |' +
      'C5:.5 C5:.25 C5:.25 C5:.5 G4:.5 E4:.5 G4:.5 | C5:.5 C5:.25 C5:.25 C5:.5 G4:.5 E4:.5 G4:.5 | C5:.75 B4:.25 C5:.75 D5:.25 E5:.75 F5:.25 | G5 G5:2 |' +
      'F5:.5 F5:.25 F5:.25 A5:.5 F5:.5 F5:.5 F5:.5 | E5:.5 E5:.5 G5:.5 E5:.5 E5:.5 E5:.5 | D5:.75 D5:.25 F5:.5 B4:.5 B4:.5 B4:.5 | D5 C5:2 |' +
      'F5:.5 F5:.25 F5:.25 A5:.5 F5:.5 F5:.5 F5:.5 | E5:.5 E5:.5 G5:.5 E5:.5 E5:.5 E5:.5 | D5:.75 D5:.25 F5:.5 B4:.5 B4:.5 B4:.5 | D5 C5:2',
  },
  // Swedish traditional (a polska; the modern form noted 1842, printed 1897). Sources: a modern melody
  // sheet (https://pimbapiano.com/sites/default/files/2024-12/rven_raskar_ver_isen-rv2_0.pdf, in C);
  // https://way-up-north.com/2015/12/05/raven-raskar-over-isen/ (in D); and, settling the differences,
  // Kastman & Köhler, Swedish Song Games (1913) no. 8 (https://runeberg.org/songgames/0028.html, in D).
  // One verse of the singing game, 16 bars of 3/4 (A A B C B'); not the older 1842 minor variant.
  'jul-raven-raskar': {
    pickup: '',
    bars:
      'G4:.75 F4:.25 E4:.5 D4:.5 E4:.5 F4:.5 | A4 G4 r | G4:.75 F4:.25 E4:.5 D4:.5 E4:.5 F4:.5 | A4 G4 r |' +
      'G4:.5 G4:.5 C5:1.5 G4:.5 | G4:.5 G4:.5 C5:1.5 G4:.5 | G4:.5 F4:.5 E4 F4:.5 D4:.5 | D4 C4 r:.5 G4:.5 |' +
      'G4:.5 F4:.5 E4 E4:.5 E4:.5 | D4:.5 E4:.5 F4:1.5 F4:.5 | F4:.5 E4:.5 D4 D4:.5 D4:.5 | C4:.5 D4:.5 E4 r |' +
      'G4:.5 G4:.5 C5:1.5 G4:.5 | G4:.5 G4:.5 C5:1.5 G4:.5 | G4:.5 F4:.5 E4 F4:.5 D4:.5 | D4 C4 r',
  },
  // Swedish traditional (the familiar minor tune). Source: Knut Brodin, Julens visor, Staffansvisor no. 16
  // (http://carkiv.musikverk.se/www/epublikationer/brodin_knut_staffansvisor_ur_julens_visor.pdf, 2/4 in E minor,
  // moved to A minor), read independently twice, note for note in agreement; no third score with this exact
  // tune was found (Geijer-Afzelius 1880 no. 91 prints other melodies). Each pair of 2/4 bars is one 4/4 bar.
  'jul-staffan': {
    pickup: '',
    bars:
      'A4:.75 A4:.25 A4:.5 G#4:.5 A4:.75 E5:.25 E5:.5 r:.25 E5:.25 | A5:.5 E5:.5 E5:.5 E5:.5 D5 B4:.5 C5:.5 | D5:.5 E5:.5 C5:.5 C5:.5 B4:.5 B4:.5 G#4:.5 A4:.5 | B4:.5 C5:.5 A4:.5 A4:.5 G#4 E4 |' +
      'E4:.5 E4:.5 C5:.75 C5:.25 B4:.75 G#4:.25 A4:.5 E5:.25 F5:.25 | E5:.75 D5:.25 C5:.5 B4:.5 A4:.75 B4:.25 C5:.5 D5:.5 | B4 A4:2 r',
  },
  // Teodoro Cottrau (1827–1879), Naples c. 1849. Sources: Svenskt visarkiv, Ingen dager synes än, pp. 8–9
  // (https://web.archive.org/web/20151222083355/http://musikverket.se/svensktvisarkiv/files/2012/12/lussehafte2012.pdf);
  // Peter Gerloff's CC0 MIDI (https://commons.wikimedia.org/wiki/File:Santa_Lucia.mid);
  // https://commons.wikimedia.org/wiki/File:Santa_Lucia.png; and, settling the differences, Heart Songs (1909)
  // p. 333 (https://archive.org/details/heartsongsdearto00chap). The Swedish form (3/4, as in Svenskt visarkiv; Heart
  // Songs' 3/8 doubled to compare): the first half once, the second half twice with both endings written out (24 bars).
  'jul-sankta-lucia': {
    pickup: '',
    bars:
      'G4 G4:1.5 C5:.5 | C5:.5 B4:.5 B4:2 | F4 F4:1.5 A4:.5 | A4 G4:2 |' +
      'E4 A4:1.5 G4:.5 | G4:.5 F#4:.5 F4:2 | F4 E4 D4 | A4 G4:2 |' +
      'E5 D5 C5 | B4:.5 A4:.5 D5:2 | D5 C5 A4 | F#4:.5 G4:.5 C5:2 |' +
      'E5:.5 C5:.5 C5:.5 G4:.5 G4:.5 E4:.5 | F4:.5 D5:.5 D5:2 | D5 A4:1.5 B4:.5 | D5 C5:2 |' +
      'E5 D5 C5 | B4:.5 A4:.5 D5:2 | D5 C5 A4 | F#4:.5 G4:.5 C5:2 |' +
      'E5:.5 C5:.5 C5:.5 G4:.5 G4:.5 E4:.5 | F4:.5 D5:.5 D5:2 | D5 E5:1.5 D5:.5 | D5 C5:2',
  },
  // Alice Tegnér (1858–1943), 1893 ("Betlehems stjärna"). Sources: the Levande musikarv edition
  // (https://www.levandemusikarv.se/downloadMedia.php?m=1602&f=Tegner_Alice-Tre_julsanger-(score)-(SMH-ed)-(SMH-M1602).pdf);
  // the autograph (https://carkiv.musikverk.se/www/fore2020/Alice_Tegner_autograf_Betlehems_stjarna.pdf); and, settling
  // the differences, the first edition, Sjung med oss, mamma! II (1893) no. 16
  // (https://carkiv.musikverk.se/www/fore2020/Tegner_Alice_Sjung_med_oss_mamma_2_rost_piano.pdf, in Bb, moved to C).
  // The vocal bars without the 1-bar piano intro; bar 14 is the voice's rest bar; the last C5 is tied
  // through the closing bar, as in 1893.
  'jul-glans-over-sjo': {
    pickup: '',
    bars:
      'G4:2 A4 B4 | C5:1.5 D5:.5 E5:2 | E5:2 C5 E5 | E5:2 B4 r |' +
      'D5:2 A4 A4 | C5:1.5 B4:.5 A4:2 | B4:2 C#5 D#5 | D#5:2 E5 r |' +
      'F5:2 E5 D5 | E5:1.5 B4:.5 B4:2 | D5:2 C5 B4 | E5 r B4:2 |' +
      'C#5:4 | r:4 | A4:2 B4 C#5 | B4:1.5 A4:.5 A4:2 |' +
      'A4:2 A4 Bb4 | C5:2 D5:2 | E5:2 r:2 | F5:2 E5 D5 |' +
      'F5:2 C5:2 | A4:2 r:2 | G4:2 B4 D5 | G5:2 E5:2 |' +
      'C5:4~ | C5:4',
  },
  // Vilhelm Sefve (1849–1928), 1898. Sources: https://www.bethsnotesplus.com/2018/11/tomtarnas-julnatt.html
  // (in F, 2/4, moved to C); Mama Lisa's score (https://www.mamalisa.com/images/scores/tomtarnas_julnatt.jpg) and
  // MIDI (https://www.mamalisa.com/midi/tomtarnas.mid): all three agree on every note. Each pair of 2/4 bars
  // is one 4/4 bar (12 bars of 2/4, the 4-bar closing tag included).
  'jul-tomtarnas-julnatt': {
    pickup: '',
    bars:
      'C5:.5 G4:.5 C5:.5 G4:.5 C5:.25 B4:.25 C5:.25 D5:.25 E5:.5 C5:.5 | G5 F5 E5 D5 | D5:.5 A4:.5 D5:.5 A4:.5 D5:.25 C#5:.25 D5:.25 E5:.25 F5:.5 D5:.5 | A5 G5 F5 E5 |' +
      'C5:.5 G4:.5 C5:.5 G4:.5 C5:.25 B4:.25 C5:.25 D5:.25 E5:.5 C5:.5 | G5:.5 r:.5 G5:.5 r:.5 C5 r',
  },
  // Gustaf Nordqvist (1886–1949), 1921. Sources: https://www.flutetunes.com/tunes.php?id=4786 (and its MIDI);
  // the IMSLP voice and piano edition
  // (https://imslp.org/wiki/File:PMLP1569512-Jul,_jul,_stra-lande_jul!_-_Klavierfassung_-_Partitur.pdf, in F, 6/8,
  // moved to C); https://www.levandemusikarv.se/tonsattare/nordqvist-gustaf/SMH-W1924-Jul_jul_stralande_jul.
  // 16 bars of 6/8 written as 32 bars of 3/4 (one beat = one 6/8 eighth).
  'jul-jul-stralande-jul': {
    pickup: '',
    bars:
      'E4:3 | D4:3 | E4:1.5 F4:.5 G4 | D4:3 |' +
      'E4 F4 G4 | G4:2 F4 | F4:3 | E4:3 |' +
      'A4:1.5 A4:.5 A4 | G4 D4 G4 | A4:1.5 B4:.5 A4 | G4:3 |' +
      'F4:1.5 F4:.5 F4 | E4 B3 E4 | F4:1.5 G4:.5 F4 | E4:3 |' +
      'C4:1.5 C4:.5 C4 | G4:1.5 G4:.5 G4 | E4:2 E4 | C4:3 |' +
      'D4:1.5 C4:.5 D4 | E4:1.5 D4:.5 C4 | D4:1.5 C4:.5 D4 | E4:3 |' +
      'E4:3 | D4:3 | E4:1.5 F4:.5 G4 | D4:3 |' +
      'E4 F4 G4 | G4:2 F4 | D4:3 | C4:3',
  },
  // Georg Joseph (Abbé) Vogler (1749–1814), c. 1795 (not Hovland's 1970s setting). Sources: Svensk
  // söndagsskolsångbok 1929 no. 32 (https://runeberg.org/sondag/0038.html); Vita bandets sångbok 1915 no. 129
  // (https://runeberg.org/vitaband/0146.html); and, settling the differences, Sånger för folkskolan 1929 no. 16
  // (https://runeberg.org/sangerff/0017.html, in A, moved to C). The verse twice, then the refrain twice (32 bars),
  // as two of the three sources repeat both. Every phrase has its own pickup (inside the bar before it).
  'jul-hosianna': {
    pickup: 'G4:.75 F4:.25',
    bars:
      'E4 G4 C5 E5 | E5 D5 r G4:.75 F4:.25 | E4:.5 G4:.5 C5:.5 E5:.5 G5 F5:.5 E5:.5 | D5 r:2 G4:.75 F4:.25 |' +
      'E4 G4 C5 E5 | E5 D5 r G4:.75 F4:.25 | E4 A4:.5 D5:.5 C5 B4 | B4:2 C5 G4:.75 F4:.25 |' +
      'E4 G4 C5 E5 | E5 D5 r G4:.75 F4:.25 | E4:.5 G4:.5 C5:.5 E5:.5 G5 F5:.5 E5:.5 | D5 r:2 G4:.75 F4:.25 |' +
      'E4 G4 C5 E5 | E5 D5 r G4:.75 F4:.25 | E4 A4:.5 D5:.5 C5 B4 | B4:2 C5 E5:.75 F5:.25 |' +
      'G5:.75 F5:.25 E5:.75 D5:.25 C5 D5:.75 E5:.25 | F5:.75 E5:.25 D5:.75 C5:.25 B4 C5:.75 D5:.25 | E5:.75 D5:.25 C5:.75 B4:.25 A4 D5:.75 D5:.25 | G4:1.5 A4:.5 G4 G4:.75 F4:.25 |' +
      'E4 G4 C5 E5 | E5 D5 r G4:.75 F4:.25 | E4 A4:.5 D5:.5 C5 B4 | B4:2 C5 E5:.75 F5:.25 |' +
      'G5:.75 F5:.25 E5:.75 D5:.25 C5 D5:.75 E5:.25 | F5:.75 E5:.25 D5:.75 C5:.25 B4 C5:.75 D5:.25 | E5:.75 D5:.25 C5:.75 B4:.25 A4 D5:.75 D5:.25 | G4:1.5 A4:.5 G4 G4:.75 F4:.25 |' +
      'E4 G4 C5 E5 | E5 D5 r G4:.75 F4:.25 | E4 A4:.5 D5:.5 C5 B4 | B4:2 C5:2',
  },
};
