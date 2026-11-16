/**
 * The words of the built-in Swedish Christmas songs (core/julsanger.ts), keyed by song id, for
 * Practice's karaoke line. Encoding and checks: core/lyrics.ts (one syllable per tune note of
 * core/julsangerTunes.ts; '-' joins a word's syllables, '_' holds the syllable before over the next
 * note, '/' alone breaks the line).
 *
 * PUBLIC DOMAIN ONLY: traditional, or every author died in 1955 or earlier, in their own words (modern
 * spelling allowed, e.g. "hvad" → "vad"). No later rewrites or added verses. Sankta Lucia: Sigrid
 * Elmblad's older text only (never Arvid Rosén's "Natten går tunga fjät", in copyright). A song whose
 * text can't be shown to be public domain has no entry here (its tune is still hummed).
 * One verse per pass of the tune; a song's `repeats` (core/julsanger.ts) normally equals its verses.
 *
 * Every text below was checked word by word against the sources named in its comment (Nov 2026), and
 * every verse fits its tune exactly (core/lyrics.test.ts). A '‿' (undertie) joins two quick syllables
 * sung on one note, as hymnals print an elision; it is not a separator, so the pair is one unit.
 */
import type { SongLyrics } from '../lyrics';

export const JULSANG_LYRICS: Record<string, SongLyrics> = {
  /*
   * Nu tändas tusen juleljus. Words (and tune): Emmy Köhler (1858–1925), 1898. Public domain (she died
   * in 1925). Sources: sv.wikisource "Nu tändas tusen juleljus" (4 verses; also in Svensk
   * söndagsskolsångbok 1929); en.wikipedia "Emmy Köhler" (dates). All 4 verses as printed.
   */
  'jul-nu-tandas': {
    credit: 'Words: Emmy Köhler (1898)',
    verses: [
      'Nu tän-das tu-sen ju-le-ljus / på jor-dens mör-ka rund, / och tu-sen, tu-sen strå-la ock / på him-lens djup-blå grund.',
      'Och ö-ver stad och land i kväll / går ju-lens gla-da bud, / att född är Her-ren Je-sus Krist, / vår Fräl-sa-re och Gud.',
      'Du stjär-na ö-ver Bet-le-hem, / o, låt ditt mil-da ljus / få ly-sa in med hopp och frid / i var-je hem och hus!',
      'I var-je hjär-ta armt och mörkt / sänd du en strå-le blid, / en strå-le av Guds kär-leks ljus / i sig-nad ju-le-tid!',
    ],
  },

  /*
   * Hej tomtegubbar. Words: traditional (anonymous skålvisa and singing game; tune printed 1815, a text
   * fragment noted 1833, in singing-game collections from 1898). Public domain. Sources: sv.wikisource
   * "Hej tomtegubbar" (author "Okänd"; matches word for word, including Wikisource's missing comma in
   * the last line); sv.wikipedia "Hej tomtegubbar" (history). One stanza.
   */
  'jul-hej-tomtegubbar': {
    credit: 'Words: traditional',
    verses: [
      'Hej, tom-te-gub-bar, slå i glas-en, och låt oss lus-ti-ga va-ra! / Hej, tom-te-gub-bar, slå i glas-en, och låt oss lus-ti-ga va-ra! / En li-ten tid vi le-va här med myck-en mö-da och stort be-svär. / Hej, tom-te-gub-bar, slå i glas-en och låt oss lus-ti-ga va-ra!',
    ],
  },

  /*
   * Nu är det jul igen. Words: traditional Scandinavian dance game, author unknown (sv.wikisource:
   * "Okänd"; Mads Hansen, d. 1880, wrote a separate, longer Danish text). Public domain either way.
   * Sources: sv.wikisource and sv.wikipedia "Nu är det jul igen" (both strains repeated, "än till
   * påska", "fasta"); en.wikipedia "Nu är det jul igen". One verse: the four sung strains.
   */
  'jul-nu-ar-det-jul-igen': {
    credit: 'Words: traditional',
    verses: [
      'Nu är det jul i-gen, och nu är det jul i-gen, och ju-len va-rar än till pås-ka. / Nu är det jul i-gen, och nu är det jul i-gen, och ju-len va-rar än till pås-ka. / Men det var in-te sant, och det var in-te sant, för dä-re-mel-lan kom-mer fas-ta. / Men det var in-te sant, och det var in-te sant, för dä-re-mel-lan kom-mer fas-ta.',
    ],
  },

  /*
   * Räven raskar över isen. Words: traditional Swedish singing game (polska), author unknown (an early
   * form in Rudbeck's Atlantica, 1689; Kastman & Köhler, Swedish Song Games, 1913). Public domain.
   * Sources: sv.wikisource "Räven raskar över isen" (author "Okänd"; the role verses flickornas,
   * pojkarnas, gubbarnas, gummornas…); sv.wikipedia (history). The four role verses Wikisource names
   * first; Grin-Olle / Skratt-Olle left out (their real hyphen clashes with the syllable joiner).
   */
  'jul-raven-raskar': {
    credit: 'Words: traditional',
    verses: [
      'Rä-ven ras-kar ö-ver i-sen, rä-ven ras-kar ö-ver i-sen. / Får jag lov och får jag lov att sjun-ga flic-kor-nas vi-sa? / Så här gör flic-kor-na, var de går, och var de sit-ter och var de står. / Får jag lov och får jag lov att sjun-ga flic-kor-nas vi-sa?',
      'Rä-ven ras-kar ö-ver i-sen, rä-ven ras-kar ö-ver i-sen. / Får jag lov och får jag lov att sjun-ga poj-kar-nas vi-sa? / Så här gör poj-kar-na, var de går, och var de sit-ter och var de står. / Får jag lov och får jag lov att sjun-ga poj-kar-nas vi-sa?',
      'Rä-ven ras-kar ö-ver i-sen, rä-ven ras-kar ö-ver i-sen. / Får jag lov och får jag lov att sjun-ga gub-bar-nas vi-sa? / Så här gör gub-bar-na, var de går, och var de sit-ter och var de står. / Får jag lov och får jag lov att sjun-ga gub-bar-nas vi-sa?',
      'Rä-ven ras-kar ö-ver i-sen, rä-ven ras-kar ö-ver i-sen. / Får jag lov och får jag lov att sjun-ga gum-mor-nas vi-sa? / Så här gör gum-mor-na, var de går, och var de sit-ter och var de står. / Får jag lov och får jag lov att sjun-ga gum-mor-nas vi-sa?',
    ],
  },

  /*
   * Staffan var en stalledräng. Words: traditional Staffansvisa (medieval ballad type SMB 39), author
   * unknown; stanza 1 c. 1720 (Broman), printed in Geijer-Afzelius' Svenska folkvisor (1810s). Public
   * domain. The tune and underlay follow Knut Brodin's "Julens visor", Staffansvisor no. 16 (pp. 44–45),
   * where Brodin (1898–1986) prints it as a collected folk variant, not as its author; verses 2–4 are
   * floating traditional begging / greeting strophes. Verses 2–3 are in the wording of sv.wikisource's
   * "Staffansvisan" (author "Okänd författare": "Nu är eld i varje spis, / med julegröt och julegris",
   * "Nu är frid i varje hus, / med julegran och juleljus"), not Brodin's ("Nu är eld uti var spis, /
   * Båd' julegröt…", "Nu är fröjd uti vart hus"), so nothing rests on his printing them. Verse 4's is in
   * a Nås, Dalarna folk recording in K. E. Forsslund's "Med Dalälven" (Forsslund d. 1941). Sources: the
   * Brodin scan at Svenskt visarkiv; Svenskt visarkiv, Vislex "Staffansvisan" (S.-B. Jansson); the
   * Forsslund text sheet; sv.wikisource "Staffansvisan".
   * Verse 4 sings nine syllables on seven notes with two elisions ('‿').
   */
  'jul-staffan': {
    credit: 'Words: traditional',
    verses: [
      "Staf-fan var en stal-le-dräng. Vi tack-om nu så gär-na. / Han vatt-na' si-na få-lar fem. Allt för den lju-sa stjär-na. / In-gen da-ger sy-nes än, u-tan stjär-nor-na på him-me-len de blän-ka.",
      "Nu är eld i var-je spis. Vi tack-om nu så gär-na. / Med ju-le-gröt och ju-le-gris. Allt för den lju-sa stjär-na. / In-gen da-ger sy-nes än, u-tan stjär-nor-na på him-me-len de blän-ka.",
      'Nu är frid i var-je hus. Vi tack-om nu så gär-na. / Med ju-le-gran och ju-le-ljus. Allt för den lju-sa stjär-na. / In-gen da-ger sy-nes än, u-tan stjär-nor-na på him-me-len de blän-ka.',
      'Finns det‿en kvin-na‿i det-ta hus. Vi tack-om nu så gär-na. / Så går hon upp och tän-der ljus. Allt för den lju-sa stjär-na. / In-gen da-ger sy-nes än, u-tan stjär-nor-na på him-me-len de blän-ka.',
    ],
  },

  /*
   * Sankta Lucia. Words: Sigrid Elmblad (1860–1926), her older text "Sankta Lucia, ljusklara hägring"
   * (published 1919 per Svenskt visarkiv; 1924 in other sources). Public domain (she died in 1926). NOT
   * Arvid Rosén's "Natten går tunga fjät" (Rosén 1895–1973, in copyright). Sources: sv.wikisource
   * "Sankta Lucia" (Elmblad, 4 verses, lines 3–4 repeated); Svenskt visarkiv, "Ingen dager synes än"
   * (2012), p. 9 (Elmblad 1860–1926, "Publicerad 1919"); sv.wikipedia "Sigrid Elmblad" (citing SBL) and
   * "Luciasången". The refrain (lines 3–4) is sung twice, as both sources mark it. Verse 1 keeps
   * Wikisource's "glans" and "undret" (Visarkiv: "ljus", "under").
   */
  'jul-sankta-lucia': {
    credit: 'Words: Sigrid Elmblad (1919)',
    verses: [
      'Sank-ta Lu-ci-_-a, ljus-kla-ra häg-ring, / sprid i vår vin-ter-natt glans av din fäg-ring. / Dröm-mar med vin-ge-sus, un-dret oss si-_-a, / tänd-_ di-_-na-_ vi-ta ljus, Sank-ta Lu-ci-a. / Dröm-mar med vin-ge-sus, un-dret oss si-_-a, / tänd-_ di-_-na-_ vi-ta ljus, Sank-ta Lu-ci-a.',
      'Kom i din vi-ta skrud, huld med din ma-ning. / Skänk oss, du ju-lens brud, jul-fröj-ders a-ning. / Dröm-mar med vin-ge-sus, un-dret oss si-_-a, / tänd-_ di-_-na-_ vi-ta ljus, Sank-ta Lu-ci-a. / Dröm-mar med vin-ge-sus, un-dret oss si-_-a, / tänd-_ di-_-na-_ vi-ta ljus, Sank-ta Lu-ci-a.',
      'Troll-sejd och mör-ker-makt ljust du be-tving-ar, / sig-na-de lå-gors vakt skydd åt oss bring-ar. / Dröm-mar med vin-ge-sus, un-dret oss si-_-a, / tänd-_ di-_-na-_ vi-ta ljus, Sank-ta Lu-ci-a. / Dröm-mar med vin-ge-sus, un-dret oss si-_-a, / tänd-_ di-_-na-_ vi-ta ljus, Sank-ta Lu-ci-a.',
      'Stjär-nor som le-da oss vä-gen att fin-na, / bli di-na kla-ra bloss, fag-ra prä-stin-na. / Dröm-mar med vin-ge-sus, un-dret oss si-_-a, / tänd-_ di-_-na-_ vi-ta ljus, Sank-ta Lu-ci-a. / Dröm-mar med vin-ge-sus, un-dret oss si-_-a, / tänd-_ di-_-na-_ vi-ta ljus, Sank-ta Lu-ci-a.',
    ],
  },

  /*
   * Gläns över sjö och strand. Words: Viktor Rydberg (1828–1895), the poem "Betlehems stjärna" in
   * Vapensmeden (1891), in Alice Tegnér's (1864–1943) verse layout for her 1893 setting, as printed with
   * the further verses in Svensk söndagsskolsångbok (1929), no. 50. All the words are Rydberg's. Public
   * domain. Sources: sv.wikisource "Betlehems stjärna" (Rydberg's full poem); runeberg.org/sondag/0058
   * and 0059 (the 1929 songbook, via the Wayback Machine). "herdarne" modernised to "herdarna"; verse 3
   * sings its last two short lines twice, as printed. 4 verses; at 2 passes the last two come on the
   * practice loop (4 passes would run over 5 minutes).
   */
  'jul-glans-over-sjo': {
    credit: 'Words: Viktor Rydberg (1891)',
    verses: [
      'Gläns ö-ver sjö och strand, stjär-na ur fjär-ran, / du, som i Ös-ter-land tän-des av Her-ran! / Stjär-nan från Bet-le-hem le-der ej bort, men hem. / Bar-nen och her-dar-na föl-ja dig gär-_-na, / strå-lan-de stjär-_-na, strå-lan-de stjär-_-na!',
      'Natt ö-ver Ju-da-land, natt ö-ver Si-on. / Bor-ta vid väs-ter-rand slock-nar O-ri-on. / Her-den, som so-ver trött, bar-net, som slum-rar sött, / vak-na vid un-der-bar ko-rus av rös-_-ter, / skå-da en här-ligt klar stjär-na i ös-_-ter.',
      'Gån-ga från lamm och hem, sö-kan-de E-den: / stjär-nan från Bet-le-hem vi-sar dem le-den / fram ge-nom hind-ran-de jor-di-ska fäng-_-sel / hän till det glind-ran-de lust-går-dens stäng-_-sel, / hän till det glind-ran-de lust-går-dens stäng-_-sel.',
      'Ar-mar där sträc-kas dem, läp-par där vis-ka, / vis-ka och räc-kas dem, lju-va och fri-ska: / »Stjär-nan från Bet-le-hem le-der ej bort, men hem.» / Bar-nen och her-dar-na föl-ja dig gär-_-na, / strå-lan-de stjär-_-na, strå-lan-de stjär-_-na!',
    ],
  },

  /*
   * Tomtarnas julnatt. Words: Alfred Smedberg (1850–1925), 1898, in the children's magazine Jultomten
   * under the pseudonym "Tippu Tipp". Public domain (he died in 1925). Sources: sv.wikisource
   * "Tomtarnas julnatt" ("Tomtarnes julnatt", 1898 spelling, 8 verses); en.wikipedia "Tomtarnas
   * julnatt" (the original word order "det är tyst i husen") and "Alfred Smedberg" (dates). Spelling
   * modernised ("sofva" → "sova", "rundt" → "runt"); the full refrain (printed in full only after verse
   * 8) is sung after every verse, as the tune's 13 refrain notes need.
   */
  'jul-tomtarnas-julnatt': {
    credit: 'Words: Alfred Smedberg (1898)',
    verses: [
      'Mid-natt rå-der, det är tyst i hu-sen, tyst i hu-sen, / al-la so-va, släck-ta ä-ro lju-sen, ä-ro lju-sen. / Tipp tapp, tipp tapp, tip-pe-tip-pe-tipp-tapp, tipp, tipp, tapp!',
      'Se, då kry-pa tom-tar upp ur vrår-na, upp ur vrår-na, / lyss-na, spe-ja, trip-pa fram på tår-na, fram på tår-na. / Tipp tapp, tipp tapp, tip-pe-tip-pe-tipp-tapp, tipp, tipp, tapp!',
      'Snäl-la fol-ket lå-tit ma-ten ra-ra, ma-ten ra-ra, / stå på bor-det åt en tom-te-ska-ra, tom-te-ska-ra. / Tipp tapp, tipp tapp, tip-pe-tip-pe-tipp-tapp, tipp, tipp, tapp!',
      'Hur de my-sa, hop-pa upp bland fa-ten, upp bland fa-ten, / tiss-la, tass-la: ”God är ju-le-ma-ten!”, ”Ju-le-ma-ten!” / Tipp tapp, tipp tapp, tip-pe-tip-pe-tipp-tapp, tipp, tipp, tapp!',
      'Gröt och skin-ka, lil-la äpp-le-bi-ten, äpp-le-bi-ten, / tänk, så rart det sma-kar Nis-se li-ten! Nis-se li-ten! / Tipp tapp, tipp tapp, tip-pe-tip-pe-tipp-tapp, tipp, tipp, tapp!',
      'Nu till le-kar! Gla-da skrat-tet klin-gar, skrat-tet klin-gar, / runt om gra-nen ska-ran mun-tert svin-gar, mun-tert svin-gar. / Tipp tapp, tipp tapp, tip-pe-tip-pe-tipp-tapp, tipp, tipp, tapp!',
      'Nat-ten li-der. Snart de tom-tar snäl-la, tom-tar snäl-la, / kvickt och nä-pet allt i ord-ning stäl-la, ord-ning stäl-la. / Tipp tapp, tipp tapp, tip-pe-tip-pe-tipp-tapp, tipp, tipp, tapp!',
      'Se-dan å-ter in i tys-ta vrår-na, tys-ta vrår-na, / tom-te-ska-ran, tas-sar nätt på tår-na, nätt på tår-na. / Tipp tapp, tipp tapp, tip-pe-tip-pe-tipp-tapp, tipp, tipp, tapp!',
    ],
  },

  /*
   * Jul, jul, strålande jul. Words: Edvard Evers (1853–1919). Public domain (he died in 1919); Gustaf
   * Nordqvist (1886–1949) set the poem in 1920 (published 1921). Norman Luboff's English "Wonderful
   * Peace" is not used. Sources: sv.wikisource "Jul, jul, strålande jul" (both verses, word for word);
   * sv.wikipedia "Edvard Evers" (dates, citing Sveriges dödbok and SBL) and "Jul, jul, strålande jul";
   * Levande musikarv (Nordqvist). The verse-2 holds are fitted to the given notes (Nordqvist's printed
   * verse-2 underlay was not seen).
   */
  'jul-jul-stralande-jul': {
    credit: 'Words: Edvard Evers (1853–1919)',
    verses: [
      'Jul, jul, strå-lan-de jul, glans ö-ver vi-ta sko-gar, / him-me-lens kro-nor med gnist-ran-de ljus, / glim-man-de bå-gar i al-la Guds hus, / psalm, som är sjung-en från tid till tid, / e-vi-ga läng-tan till ljus _ och frid! / Jul, jul, strå-lan-de jul: glans ö-ver vi-ta sko-gar!',
      'Kom, kom, sig-na-de jul! Sänk di-na vi-ta vin-gar / ö-_-ver stri-der-nas blod _ och larm, / ö-ver all suck-an ur män-ni-sko-barm, / ö-ver de släk-ten som gå till ro, / ö-ver de ung-_-as da-gan-de bo! / Kom, kom, sig-na-de jul, sänk di-na vi-ta vin-gar!',
    ],
  },

  /*
   * Hosianna, Davids son. Words: the Swedish Bible text of Matthew 21:9 (Karl XII's Bible, 1703), as
   * set by Abbé Vogler (1749–1814) c. 1795 and printed in the 1819 psalm book's Kyrkosånger. No modern
   * author or translator: public domain (hymnary.org lists it as PD too). Hovland's 1977 setting is not
   * used. Sources: sv.wikisource "Hosianna, Davids son" (the 1819 version); Svensk söndagsskolsångbok
   * (1929) no. 32 and Vita bandets sångbok (1915) no. 129 (via the Wayback Machine): the refrain ends
   * "Välsignad Davids son, som kommer i Herrens namn"; sv.wikipedia "Hosianna, Davids son". "Herrans"
   * modernised to "Herrens" as in 1929. The 1819 choral intro ("Hosianna, Hosianna, Hosianna!") is not
   * in this tune and is left out. One text: verse twice, refrain twice.
   */
  'jul-hosianna': {
    credit: 'Words: Matthew 21:9 (Swedish Bible text, as set by Vogler c. 1795)',
    verses: [
      'Ho-si-an-na, Da-vids son! _ / Väl-_-sig-_-nad _ va-_-re han, / väl-_-sig-nad Da-vids son, _ / som _ kom-mer i Her-rens namn! _ / Ho-si-an-na, Da-vids son! _ / Väl-_-sig-_-nad _ va-_-re han, / väl-_-sig-nad Da-vids son, _ / som _ kom-mer i Her-rens namn! _ / Ho-si-an-_-_-_-na i _ höj-_-_-_-den, / Ho-si-an-_-_-_-na, Ho-si-an-_-na! / Väl-_-sig-nad Da-vids son, _ / som _ kom-mer i Her-rens namn! _ / Ho-si-an-_-_-_-na i _ höj-_-_-_-den, / Ho-si-an-_-_-_-na, Ho-si-an-_-na! / Väl-_-sig-nad Da-vids son, _ / som _ kom-mer i Her-rens namn! _',
    ],
  },
};
