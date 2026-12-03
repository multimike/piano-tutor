/**
 * Built-in progressions and songs, plus the jam glue.
 * Original names only — do not name/attribute commercial songs except the user's chosen
 * "Someone You Loved" chord chart (chords only, no melody/lyrics/signature part). The same rule
 * covers progressionLibrary.ts: chord charts only, and its `heardIn` names a genre or era, never a song.
 * (The Chord loops course's intro pages are the one place that names famous songs, as facts — title and
 * artist only, each checked against chord sheets; see courses/content/chord-loops.ts.)
 *
 * Progressions come in two tiers:
 *  - PROGRESSIONS (order 1–10): the core progressions, taught in the Chord loops course. Each has a
 *    `prog-<id>` built-in song and is what getProgression and playableProgressions use.
 *  - MORE_PROGRESSIONS (progressionLibrary.ts, order 101+): library-only, reached through Jam.
 *    ALL_PROGRESSIONS / findProgression cover both tiers.
 *
 * Jams: `jam-<progressionId>--<key>--<styleId>` (songIds.ts) is any progression × style × key. findSong
 * builds it on demand with jamSong(); its chart tempo is jamBpm(style), which must never change
 * (bestTempoFactor is stored relative to it). Ids are forever. This file never imports jams.ts.
 */
import type { Chord, ChordChart, ChordQuality, JamCombo, KeyName, Mode, Profile, Progression, Song } from './types';
import { KEYS, chartFromNumerals, chartFromSymbols, chordSymbol, chordToRoman, keyDisplayName, parseChordSymbol, romanToChord } from './theory';
import { getStyle, hasStyle } from './patterns';
import { CHRISTMAS_SONGS } from './carols';
import { SWEDISH_CHRISTMAS_SONGS } from './julsanger';
import { isCourseSongId, isJamSongId, jamSongId, parseJamSongId } from './songIds';
import { MORE_PROGRESSIONS } from './progressionLibrary';
import { CATALOG } from '../courses/registry';
import { courseSong } from '../courses/songs';

/**
 * Required progression ids:
 *  'pop-axis'   I–V–vi–IV      'sad-axis'  vi–IV–I–V      'lift'      I–IV–V–vi
 *  'doo-wop'    I–vi–IV–V      'folk'      I–IV–I–V       'jazz-251'  ii–V–I (ii7–V7–Imaj7)
 *  'minor-fall' i–VII–VI–V (minor; V major)  'canon' I–V–vi–iii–IV–I–IV–V  'blues' 12-bar I7 IV7 V7
 *  'plagal-soul' I–IV–iv–I
 *
 * `order` is the teaching order (as the Chord loops course meets them). The array itself is sorted by `order`.
 */
export const PROGRESSIONS: Progression[] = [
  {
    id: 'pop-axis',
    name: 'The Pop Axis',
    numerals: ['I', 'V', 'vi', 'IV'],
    mode: 'major',
    description:
      'The four chords behind a huge number of pop songs. In C it is C – G – Am – F: all white keys, ' +
      'and every change moves your hand only a little. Learn this one and you can accompany hundreds of songs.',
    feel: 'uplifting, anthemic',
    order: 1,
  },
  {
    id: 'sad-axis',
    name: 'The Sad Axis',
    numerals: ['vi', 'IV', 'I', 'V'],
    mode: 'major',
    description:
      'The same four chords as the Pop Axis, started on the minor chord: Am – F – C – G. ' +
      'Nothing new to learn for your hands, yet the loop suddenly sounds wistful and emotional.',
    feel: 'bittersweet, emotional',
    order: 2,
  },
  {
    id: 'lift',
    name: 'The Lift',
    numerals: ['I', 'IV', 'V', 'vi'],
    mode: 'major',
    description:
      'Climbs up step by step — C – F – G – Am — and lands on the minor chord instead of going home. ' +
      'That little surprise makes it feel like the song keeps rising. Big modern ballads love it.',
    feel: 'rising, heartfelt',
    order: 3,
  },
  {
    id: 'doo-wop',
    name: "Doo-wop '50s",
    numerals: ['I', 'vi', 'IV', 'V'],
    mode: 'major',
    description:
      'The classic 1950s loop: C – Am – F – G. Sweet and nostalgic, it sounds great slow and swaying ' +
      'in three, or bouncy in four.',
    feel: 'sweet, nostalgic',
    order: 4,
  },
  {
    id: 'folk',
    name: 'Campfire Folk',
    numerals: ['I', 'IV', 'I', 'V'],
    mode: 'major',
    description:
      'Home, away, home, and a question: C – F – C – G. Only three chords and the oldest trick in ' +
      'folk and country music. Perfect for singing along.',
    feel: 'warm, simple, singalong',
    order: 5,
  },
  {
    id: 'plagal-soul',
    name: 'Soul Amen',
    numerals: ['I', 'IV', 'iv', 'I'],
    mode: 'major',
    description:
      'C – F – Fm – C. The F chord turns minor for a moment (just one note moves down) and melts back ' +
      'home. That "amen" sound is a favourite in soul, gospel and Beatles-era pop.',
    feel: 'soulful, tender, churchy',
    order: 6,
  },
  {
    id: 'canon',
    name: 'The Canon',
    numerals: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'],
    mode: 'major',
    description:
      'An eight-chord walk that goes back to the Baroque era: C – G – Am – Em – F – C – F – G. ' +
      'The bass zigzags down and back while the top of the chords steps slowly down, which is why it sounds so graceful. Used everywhere from weddings to pop.',
    feel: 'graceful, timeless',
    order: 7,
  },
  {
    id: 'minor-fall',
    name: 'The Minor Fall',
    numerals: ['i', 'VII', 'VI', 'V'],
    mode: 'minor',
    description:
      'A dramatic stepwise fall in a minor key: Am – G – F – E. The last chord is major (E, with a G#), ' +
      'which pulls you straight back to the start. Think flamenco guitar and spy films.',
    feel: 'dramatic, dark, Spanish',
    order: 8,
  },
  {
    id: 'jazz-251',
    name: 'Jazz ii–V–I',
    numerals: ['ii7', 'V7', 'Imaj7', 'Imaj7'],
    mode: 'major',
    description:
      'The building block of jazz: Dm7 – G7 – Cmaj7 (the home chord is held for two bars). ' +
      'Seventh chords add one extra note each, and they connect so smoothly your fingers barely move.',
    feel: 'smooth, jazzy, sophisticated',
    order: 9,
  },
  {
    id: 'blues',
    name: '12-bar Blues',
    numerals: ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'],
    mode: 'major',
    description:
      'Twelve bars, three chords: C7 for four bars, F7 for two, C7 for two, then G7 – F7 – C7 – G7 to ' +
      'turn around. The form behind blues, rock and roll and boogie-woogie.',
    feel: 'gritty, groovy, laid-back',
    order: 10,
  },
];

const PROGRESSION_BY_ID = new Map(PROGRESSIONS.map((p) => [p.id, p]));

/** Default style for each progression's own `prog-<id>` song (its natural feel). */
const PROGRESSION_DEFAULT_STYLE: Record<string, string> = {
  'pop-axis': 'pulse',
  'sad-axis': 'ballad-push',
  lift: 'pop8',
  'doo-wop': 'waltz',
  folk: 'broken',
  'plagal-soul': 'gospel',
  canon: 'arpeggio',
  'minor-fall': 'arpeggio',
  'jazz-251': 'swing',
  blues: 'swing',
};

/** Loops are repeated until they fill at least this many bars. */
const TARGET_BARS = 16;
const FALLBACK_BPM = 80;

/**
 * A comfortable learner tempo for a style: a quarter of the way into its bpm range (rounded), so it
 * is always inside the range but towards the easy end. The practice coach adapts from there.
 */
export function comfortableBpm(styleId: string): number {
  if (!hasStyle(styleId)) return FALLBACK_BPM;
  const [lo, hi] = getStyle(styleId).bpmRange;
  return Math.round(lo + (hi - lo) * 0.25);
}

function beatsPerBarFor(styleId: string): number {
  return hasStyle(styleId) ? getStyle(styleId).beatsPerBar : 4;
}

function repeatsFor(p: Progression): number {
  const bars = p.numerals.length * (p.barsPerChord ?? 1);
  return Math.max(1, Math.ceil(TARGET_BARS / Math.max(1, bars)));
}

function progressionChart(p: Progression, key: KeyName, styleId: string, bpm = comfortableBpm(styleId)): ChordChart {
  return chartFromNumerals(p.numerals, {
    key,
    mode: p.mode,
    beatsPerBar: beatsPerBarFor(styleId),
    bpm,
    barsPerChord: p.barsPerChord ?? 1,
    repeats: repeatsFor(p),
  });
}

/** Home key of a progression's own song: C major, or A minor for minor progressions. */
function homeKey(mode: Mode): KeyName {
  return mode === 'minor' ? 'A' : 'C';
}

function progressionSong(p: Progression): Song {
  const styleId = PROGRESSION_DEFAULT_STYLE[p.id] ?? 'pulse';
  return {
    id: `prog-${p.id}`,
    title: `${p.name} loop`,
    source: 'progression',
    chart: progressionChart(p, homeKey(p.mode), styleId),
    defaultStyleId: styleId,
    progressionId: p.id,
    tags: ['progression', p.id, p.mode],
    notes: `${p.numerals.join(' – ')}. ${p.description}`,
  };
}

const SOMEONE_YOU_LOVED: Song = {
  id: 'someone-you-loved-chords',
  title: 'Someone You Loved (chord loop)',
  artist: 'Lewis Capaldi',
  source: 'builtin',
  chart: chartFromSymbols(['Db', 'Gb', 'Ab', 'Bbm'], { key: 'Db', mode: 'major', beatsPerBar: 4, bpm: 110, repeats: 4 }),
  defaultStyleId: 'pulse',
  progressionId: 'lift',
  tags: ['pop', 'ballad', 'lift', 'black-keys'],
  notes: someoneYouLovedNotes('Db', ['Db', 'Gb', 'Ab', 'Bbm']),
};

/**
 * Someone You Loved's "This song" text. It names the chords, so a learner who moved the song to another
 * key (Practice's Key) reads that key's chords: `chords` are the loop's symbols in `key`.
 */
function someoneYouLovedNotes(key: KeyName, chords: string[]): string {
  const where = key === 'Db' ? 'in Db major' : `moved from Db major to ${key} major`;
  return `This is only the chord loop (${chords.join(' – ')}, one chord per bar) — the same "Lift" progression ` +
    `you know from the Chord loops course, ${where}. No melody or piano part is included. To learn the ` +
    'real piano part, import your own MIDI file of it in the Library.';
}

/**
 * A song's "This song" text once Practice moves it from its written key to `chart` (already in the new
 * key): built-in text that names chords in the written key is re-spelled — a `prog-*` loop's
 * description (see progressionNotes) and Someone You Loved's chord list. Every other text is kept.
 */
export function notesInKey(song: Song, chart: ChordChart): string | undefined {
  if (song.id.startsWith('prog-') && song.progressionId) {
    const p = findProgression(song.progressionId);
    return p ? progressionNotes(p, chart.key) : song.notes;
  }
  if (song.id === SOMEONE_YOU_LOVED.id) {
    const chords: string[] = [];
    for (const e of chart.events.slice(0, 4)) chords.push(chordSymbol(e.chord, chart.key, chart.mode));
    return someoneYouLovedNotes(chart.key, chords);
  }
  return song.notes;
}

/**
 * Built-in songs:
 *  - one 'progression' song per progression (id `prog-<progressionId>`, key C (Am for minor), chord chart only)
 *  - 'someone-you-loved-chords': title "Someone You Loved (chord loop)", artist "Lewis Capaldi",
 *    key Db major, 4/4, 110 bpm, chords Db Gb Ab Bbm one per bar, repeated 4 times,
 *    defaultStyleId 'pulse', notes: explain it's the chord loop only; import the real part as MIDI.
 *  - the Christmas carols (core/carols: public-domain carols, chord charts with their tune hummed as a
 *    singer track and, where public domain, their words for Practice's karaoke line; ids `carol-*`,
 *    tag 'christmas');
 *  - the Swedish Christmas songs (core/julsanger: public-domain svenska julsånger, built like the carols;
 *    ids `jul-*`, tags 'christmas' and 'swedish').
 */
export const BUILTIN_SONGS: Song[] = [...PROGRESSIONS.map(progressionSong), SOMEONE_YOU_LOVED, ...CHRISTMAS_SONGS, ...SWEDISH_CHRISTMAS_SONGS];

const BUILTIN_BY_ID = new Map(BUILTIN_SONGS.map((s) => [s.id, s]));


/** Throws for an unknown id. */
export function getProgression(id: string): Progression {
  const p = PROGRESSION_BY_ID.get(id);
  if (!p) throw new Error(`Unknown progression: ${id}`);
  return p;
}

/** Core progressions (by order) then the library-only ones (order 101+). */
export const ALL_PROGRESSIONS: Progression[] = [...PROGRESSIONS, ...MORE_PROGRESSIONS];
const ANY_PROGRESSION_BY_ID = new Map(ALL_PROGRESSIONS.map((p) => [p.id, p]));
/** Any progression (core or library) by id; undefined when unknown. getProgression covers the core ones only. */
export function findProgression(id: string): Progression | undefined { return ANY_PROGRESSION_BY_ID.get(id); }

/** Jam chart tempo: 60% into the style's bpm range (rounded). NEVER change: bestTempoFactor is relative to it. */
export function jamBpm(styleId: string): number {
  if (!hasStyle(styleId)) return FALLBACK_BPM;
  const [lo, hi] = getStyle(styleId).bpmRange;
  return Math.round(lo + (hi - lo) * 0.6);
}

/** The Song for a jam combo. Throws for an unknown progression or style (findSong never throws). */
export function jamSong(c: JamCombo): Song {
  const p = findProgression(c.progressionId);
  if (!p) throw new Error(`Unknown progression: ${c.progressionId}`);
  const style = getStyle(c.styleId);
  const keyName = keyDisplayName(c.key, p.mode); // C# minor, not Db minor: matches the chord spelling
  const keyShort = p.mode === 'minor' ? `${keyName}m` : keyName;
  return {
    id: jamSongId(p.id, c.key, c.styleId),
    title: `${p.name} in ${keyShort} · ${style.name}`,          // "The Pop Axis in G · Broken over octaves"
    source: 'progression',
    chart: progressionChart(p, c.key, c.styleId, jamBpm(c.styleId)), // style's beatsPerBar, ≥ 16 bars
    defaultStyleId: c.styleId,
    progressionId: p.id,
    tags: ['jam', p.id, p.mode, c.styleId],
    notes: progressionNotes(p, c.key),
  };
}

/**
 * Practice's "This song" text for a progression in `key` (a jam, or a `prog-*` loop moved to another
 * key). Descriptions name chords in C (or A minor), so in any other key the song's own chords come
 * first and the description is labelled with the key it uses.
 */
export function progressionNotes(p: Progression, key: KeyName): string {
  const head = `${p.numerals.join(' – ')} in ${keyDisplayName(key, p.mode)} ${p.mode}.`;
  const home = homeKey(p.mode);
  if (key === home) return `${head} ${p.description}`;
  const chords: string[] = [];
  for (const n of p.numerals) {
    const s = chordSymbol(romanToChord(n, key, p.mode), key, p.mode);
    if (chords[chords.length - 1] !== s) chords.push(s);
  }
  return `${head} Your chords: ${chords.join(' – ')}. Described in ${home} ${p.mode}: ${p.description}`;
}

/**
 * Built-in or the profile's imported songs. Built-ins win on an id clash.
 * Also resolves the generated exercise songs, so they can be looked up by the id stored in
 * profile.songProgress / sessions:
 *  - `course-<lessonId>--<stepId>` → the course lesson step's song (courses/songs courseSong; a 'song'
 *    chart spec resolves built-ins first, then this profile's imported songs). Unknown → undefined.
 *  - `jam-<progressionId>--<key>--<styleId>` → jamSong(combo) for any progression in ALL_PROGRESSIONS,
 *    a canonical KeyName (case-sensitive) and a known style. Anything else → undefined (never throws).
 */
export function findSong(id: string, profile?: Profile): Song | undefined {
  const builtin = BUILTIN_BY_ID.get(id);
  if (builtin) return builtin;
  const imported = profile?.importedSongs.find((s) => s.id === id);
  if (imported) return imported;
  if (isCourseSongId(id)) {
    try {
      return courseSong(id, CATALOG, (sid: string): Song | undefined => BUILTIN_BY_ID.get(sid) ?? profile?.importedSongs.find((s) => s.id === sid));
    } catch {
      return undefined; // e.g. a step charted from a song this profile does not have
    }
  }
  if (isJamSongId(id)) {
    const c = parseJamSongId(id);
    if (!c || !(KEYS as string[]).includes(c.key) || !findProgression(c.progressionId) || !hasStyle(c.styleId)) return undefined;
    try { return jamSong({ progressionId: c.progressionId, key: c.key as KeyName, styleId: c.styleId }); } catch { return undefined; }
  }
  return undefined;
}

/**
 * Built-in songs, then the profile's imported songs (imported ids clashing with built-ins are skipped),
 * then the profile's jams: every `jam-*` id in activeSongIds (in order) and then in the repertoire,
 * resolved through findSong. Duplicates and ids that no longer resolve are skipped. This lets
 * suggestSwitch and relatedSongs see the jams the learner is working on; other generated exercise
 * songs (course steps) are never listed.
 */
export function allSongs(profile?: Profile): Song[] {
  const out = [...BUILTIN_SONGS];
  const seen = new Set(out.map((s) => s.id));
  for (const s of profile?.importedSongs ?? []) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  if (profile) {
    const jamIds = [...profile.activeSongIds, ...profile.repertoire.map((r) => r.songId)].filter(isJamSongId);
    for (const id of jamIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const s = findSong(id, profile);
      if (s) out.push(s);
    }
  }
  return out;
}

// ─── Known chords ────────────────────────────────────────────────────────────

function chordKey(c: Chord): string {
  return `${((c.root % 12) + 12) % 12}:${c.quality}`;
}

/**
 * Normalise chord symbols to a set of "root:quality" keys. Enharmonics are merged (C# = Db), slash
 * basses are ignored (C/E counts as C), unparseable symbols are skipped.
 */
function knownChordKeys(chordsKnown: string[]): Set<string> {
  const out = new Set<string>();
  for (const s of chordsKnown) {
    if (!s || !s.trim()) continue;
    try {
      out.add(chordKey(parseChordSymbol(s)));
    } catch {
      // Not a chord symbol we understand — ignore it.
    }
  }
  return out;
}

/**
 * Keys (in KEYS order) in which every chord of the progression is among `chordsKnown`.
 * Qualities must match exactly (knowing C does not mean knowing C7). For minor progressions the key
 * is the minor tonic (e.g. 'A' = A minor).
 */
export function playableKeys(progression: Progression, chordsKnown: string[]): KeyName[] {
  const known = knownChordKeys(chordsKnown);
  if (known.size === 0) return [];
  return KEYS.filter((key) =>
    progression.numerals.every((n) => known.has(chordKey(romanToChord(n, key, progression.mode)))),
  );
}

/**
 * Keys (in KEYS order) in which every chord of `chart` is among `chordsKnown`: the chart moved to each
 * key (by its tonic, mode kept), checked like playableKeys (exact quality, slash basses ignored). For an
 * imported or recorded song the chart is the detected one, so this is "every chord we found".
 */
export function chartPlayableKeys(chart: ChordChart, chordsKnown: string[]): KeyName[] {
  const known = knownChordKeys(chordsKnown);
  if (known.size === 0 || chart.events.length === 0) return [];
  const from = KEYS.indexOf(chart.key);
  if (from < 0) return [];
  return KEYS.filter((_, i) =>
    chart.events.every((e) => known.has(chordKey({ root: e.chord.root + i - from, quality: e.chord.quality }))),
  );
}

/** Progressions playable using only the chords the learner knows (any key the chords fit, test in all 12 keys). */
export function playableProgressions(chordsKnown: string[]): Progression[] {
  return PROGRESSIONS.filter((p) => playableKeys(p, chordsKnown).length > 0).sort((a, b) => a.order - b.order);
}

// ─── Related songs ───────────────────────────────────────────────────────────

/** Triad family of a quality: extensions, sixths and sevenths collapse to their basic triad. */
const TRIAD_OF: Record<ChordQuality, ChordQuality> = {
  maj: 'maj', '7': 'maj', maj7: 'maj', add9: 'maj', '6': 'maj', '9': 'maj', maj9: 'maj',
  sus2: 'maj', sus4: 'maj', '7sus4': 'maj',
  min: 'min', m7: 'min', madd9: 'min', m6: 'min', m9: 'min',
  dim: 'dim', m7b5: 'dim', dim7: 'dim',
  aug: 'aug',
};

/**
 * Distinct roman numerals of a song's chords in its own key. Chords are reduced to their basic triad
 * and slash basses dropped first, so "I", "Imaj7", "I7" and "I/3" all count as "I" — the same
 * harmonic function, which is what "this also appears in…" is about.
 */
export function songNumerals(song: Song): Set<string> {
  const { key, mode } = song.chart;
  const out = new Set<string>();
  for (const e of song.chart.events) {
    const reduced: Chord = { root: e.chord.root, quality: TRIAD_OF[e.chord.quality] };
    out.add(chordToRoman(reduced, key, mode));
  }
  return out;
}

/**
 * Other songs (built-in + imported) sharing ≥2 chords (by roman numeral) with this song — "this also appears in…".
 * Sorted by the number of shared numerals (most first), then title. The song itself is excluded.
 */
export function relatedSongs(song: Song, profile?: Profile): Song[] {
  const mine = songNumerals(song);
  if (mine.size < 2) return [];
  const scored: { song: Song; shared: number }[] = [];
  for (const other of allSongs(profile)) {
    if (other.id === song.id) continue;
    let shared = 0;
    for (const n of songNumerals(other)) if (mine.has(n)) shared++;
    if (shared >= 2) scored.push({ song: other, shared });
  }
  scored.sort((a, b) => b.shared - a.shared || a.song.title.localeCompare(b.song.title));
  return scored.map((s) => s.song);
}
