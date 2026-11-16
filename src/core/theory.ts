/**
 * Music theory foundation: note names, chords, keys, roman numerals, chord recognition.
 * Pure functions, no DOM.
 *
 * Spelling rules (deliberately simple and predictable):
 * - Flat keys use flats: F Bb Eb Ab Db Gb major, and their relative minors d g c f bb eb.
 * - Sharp keys use sharps: G D A E B major, and their relative minors e b f# c# g#.
 *   (KeyName 'Gb' minor is spelled as F# minor, 'Db' minor as C# minor, 'Ab' minor as G# minor —
 *   minor keys follow their relative major.)
 * - C major / A minor use the common pop spelling Db Eb F# Ab Bb.
 * - Minor keys spell the raised leading tone as a sharp (G# in A minor, C# in D minor).
 * - Chord symbols spell roots by function (see chordRootName): leading-tone diminished chords are
 *   sharp (G#dim → Am in C), borrowed chromatic roots are flat (Eb = bVI in G); chord tones and
 *   slash basses are spelled from the chord's root letter (E/G#, not E/Ab).
 * - Only single accidentals are produced: in Gb major the 4th degree (Cb) is spelled 'B', and in
 *   F#-ish sharp keys E# would be spelled 'F'. This keeps the output readable for learners.
 */
import type { Chord, ChordChart, ChordMatch, ChordQuality, KeyName, Midi, Mode, PitchClass, ChordEvent } from './types';

export const KEYS: KeyName[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/**
 * Semitone intervals above the root for each quality (root = 0).
 * Ninths are given as 14 (an octave + a 2nd) so voicing code can place them above the triad;
 * use `chordPitchClasses` for octave-agnostic sets.
 */
export const CHORD_INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  '7sus4': [0, 5, 7, 10],
};

/** Every quality, simplest first (used for recognition; ordering breaks exact ties). */
export const CHORD_QUALITIES: ChordQuality[] = [
  'maj', 'min', 'dim', 'aug', 'sus4', 'sus2',
  '7', 'm7', 'maj7', 'm7b5', 'dim7', '6', 'm6', 'add9', 'madd9', '7sus4',
  '9', 'm9', 'maj9',
];

const QUALITY_SUFFIX: Record<ChordQuality, string> = {
  maj: '', min: 'm', dim: 'dim', aug: 'aug', sus2: 'sus2', sus4: 'sus4',
  '7': '7', maj7: 'maj7', m7: 'm7', m7b5: 'm7b5', dim7: 'dim7',
  add9: 'add9', madd9: 'madd9', '6': '6', m6: 'm6',
  '9': '9', maj9: 'maj9', m9: 'm9', '7sus4': '7sus4',
};

const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** C major / A minor: common pop spelling. */
const C_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];

/** Major-key tonics (pitch classes) that are spelled with flats. C is handled separately. */
const FLAT_MAJOR_PCS = new Set<PitchClass>([5, 10, 3, 8, 1, 6]);

const LETTER_PC: Record<string, PitchClass> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Own-property lookup (so "constructor" etc. never match a table). */
function lookup<T>(table: Record<string, T>, k: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, k) ? table[k] : undefined;
}

function mod12(n: number): PitchClass {
  return ((n % 12) + 12) % 12;
}

// ─── Notes and keys ─────────────────────────────────────────────────────────

export function pc(midi: Midi): PitchClass {
  return mod12(Math.round(midi));
}

export function keyToPc(key: KeyName): PitchClass {
  const i = KEYS.indexOf(key);
  if (i < 0) throw new Error(`Unknown key: ${String(key)}`);
  return i;
}

/** Minor keys whose KeyName (an id spelling) is shown with sharps, to match how their chords are spelled. */
const SHARP_MINOR_NAME: Partial<Record<KeyName, string>> = { Db: 'C#', Gb: 'F#', Ab: 'G#' };

/**
 * How a key's tonic is shown to a learner. KeyName is an id (stored in jam song ids, never renamed), but
 * 'Db' / 'Gb' / 'Ab' minor are spelled as C# / F# / G# minor (see the spelling rules above: minor keys
 * follow their relative major), so their labels say so too: keyDisplayName('Gb', 'minor') = 'F#'.
 * Every other key (and every major key) is shown as its KeyName.
 */
export function keyDisplayName(key: KeyName, mode: Mode): string {
  return (mode === 'minor' && SHARP_MINOR_NAME[key]) || key;
}

/** Key name for a pitch class (uses the KEYS spelling). */
export function pcToKey(p: PitchClass): KeyName {
  return KEYS[mod12(p)];
}

/** Relative-major tonic pitch class (minor keys are spelled like their relative major). */
function spellingTonic(key: KeyName, mode: Mode): PitchClass {
  const t = keyToPc(key);
  return mode === 'minor' ? mod12(t + 3) : t;
}

/**
 * Whether to spell accidentals with flats in this key/mode.
 * C major / A minor return true (their spelling is mostly flats: Db Eb Ab Bb, but F#).
 */
export function usesFlats(key: KeyName, mode: Mode = 'major'): boolean {
  const t = spellingTonic(key, mode);
  return t === 0 || FLAT_MAJOR_PCS.has(t);
}

function baseNamesFor(key: KeyName, mode: Mode): string[] {
  const t = spellingTonic(key, mode);
  if (t === 0) return C_NAMES;
  return FLAT_MAJOR_PCS.has(t) ? FLAT_NAMES : SHARP_NAMES;
}

const NAMES_CACHE = new Map<string, string[]>();

/**
 * Spelling table for a key. Minor keys use their relative major's table, except the raised leading
 * tone (harmonic minor's 7th, one semitone below the tonic), which is always a sharpened letter:
 * G# in A minor, C# in D minor, F# in G minor (B and E stay naturals in C and F minor).
 */
function namesFor(key: KeyName, mode: Mode): string[] {
  const cacheKey = `${key}:${mode}`;
  const cached = NAMES_CACHE.get(cacheKey);
  if (cached) return cached;
  let names = baseNamesFor(key, mode);
  if (mode === 'minor') {
    const lt = mod12(keyToPc(key) - 1);
    if (names[lt] !== SHARP_NAMES[lt]) {
      names = [...names];
      names[lt] = SHARP_NAMES[lt];
    }
  }
  NAMES_CACHE.set(cacheKey, names);
  return names;
}

/** "Db", "F#"… spelled for the key (default C major). */
export function pcName(p: PitchClass, key: KeyName = 'C', mode: Mode = 'major'): string {
  return namesFor(key, mode)[mod12(p)];
}

/** "Db4" (middle C = C4). */
export function noteName(midi: Midi, key: KeyName = 'C', mode: Mode = 'major'): string {
  const m = Math.round(midi);
  const octave = Math.floor(m / 12) - 1;
  return `${pcName(pc(m), key, mode)}${octave}`;
}

function accidentalOffset(acc: string): number {
  let off = 0;
  for (const ch of acc) {
    if (ch === '#' || ch === '♯') off += 1;
    else if (ch === 'b' || ch === '♭') off -= 1;
    else throw new Error(`Invalid accidental: ${acc}`);
  }
  return off;
}

/** Parse "Db4", "C#3", "Bb1" → MIDI. Throws on invalid (or out of 0–127). Cb4 = 59, B#3 = 60. */
export function parseNoteName(name: string): Midi {
  const m = /^([A-Ga-g])([#b♯♭]{0,2})(-?\d+)$/.exec(name.trim());
  if (!m) throw new Error(`Invalid note name: ${name}`);
  const midi = (parseInt(m[3], 10) + 1) * 12 + LETTER_PC[m[1].toUpperCase()] + accidentalOffset(m[2]);
  if (midi < 0 || midi > 127) throw new Error(`Note out of MIDI range: ${name}`);
  return midi;
}

/** Accepts "Db", "C#", "Bb" → pitch class. Throws on invalid. */
export function parsePitchClass(name: string): PitchClass {
  const m = /^([A-Ga-g])([#b♯♭]{0,2})$/.exec(name.trim());
  if (!m) throw new Error(`Invalid pitch class: ${name}`);
  return mod12(LETTER_PC[m[1].toUpperCase()] + accidentalOffset(m[2]));
}

/** Major scale / natural minor scale pitch classes of a key. */
export function scalePitchClasses(key: KeyName, mode: Mode = 'major'): PitchClass[] {
  const t = keyToPc(key);
  return (mode === 'minor' ? MINOR_SCALE : MAJOR_SCALE).map((i) => mod12(t + i));
}

// ─── Chords ─────────────────────────────────────────────────────────────────

/**
 * Pitch classes of the chord in interval order (root first). For a slash chord whose bass is not a
 * chord tone (e.g. C/D), the bass is appended at the end.
 */
export function chordPitchClasses(chord: Chord): PitchClass[] {
  const out: PitchClass[] = [];
  for (const i of CHORD_INTERVALS[chord.quality]) {
    const p = mod12(chord.root + i);
    if (!out.includes(p)) out.push(p);
  }
  if (chord.bass !== undefined) {
    const b = mod12(chord.bass);
    if (!out.includes(b)) out.push(b);
  }
  return out;
}

const DIM_FAMILY = new Set<ChordQuality>(['dim', 'dim7', 'm7b5']);
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/**
 * The root of a chord spelled by its function in the key:
 * - a root in the key (or minor's raised leading tone) uses the key's spelling;
 * - a chromatic diminished chord a half step below a scale note is a leading-tone chord and takes
 *   the letter below its resolution (C → C#dim → Dm, G → G#dim → Am, F → F#dim → Gm);
 * - any other chromatic root is a borrowed / flat-side chord and takes the flat letter
 *   (bVI in G = Eb, bIII in G = Bb, bVII in D = C).
 */
export function chordRootName(chord: Chord, key: KeyName = 'C', mode: Mode = 'major'): string {
  const r = mod12(chord.root);
  const names = namesFor(key, mode);
  const scale = scalePitchClasses(key, mode);
  if (scale.includes(r)) return names[r];
  if (mode === 'minor' && r === mod12(keyToPc(key) - 1)) return names[r];
  if (DIM_FAMILY.has(chord.quality)) {
    return scale.includes(mod12(r + 1)) ? SHARP_NAMES[r] : names[r];
  }
  return FLAT_NAMES[r];
}

/** Letter steps above the root for each chord-tone interval (3rd = 2 letters up, 5th = 4…). */
function letterStepsFor(quality: ChordQuality, interval: number): number | undefined {
  switch (mod12(interval)) {
    case 0: return 0;
    case 2: return 1;
    case 3: case 4: return 2;
    case 5: return 3;
    case 6: case 7: case 8: return 4;
    case 9: return quality === 'dim7' ? 6 : 5;
    case 10: case 11: return 6;
    default: return undefined;
  }
}

/**
 * A note of a chord spelled from the chord's root letter (E7 → G#, Fm → Ab, C#dim → E), so chord
 * tones read the way the chord is built. Notes that are not chord tones (a pedal bass), or that
 * would need a double accidental, fall back to the key's spelling.
 */
export function chordToneName(chord: Chord, p: PitchClass, key: KeyName = 'C', mode: Mode = 'major'): string {
  const target = mod12(p);
  const interval = mod12(target - chord.root);
  const isTone = CHORD_INTERVALS[chord.quality].some((i) => mod12(i) === interval);
  const steps = isTone ? letterStepsFor(chord.quality, interval) : undefined;
  if (steps === undefined) return pcName(target, key, mode);
  const rootName = chordRootName(chord, key, mode);
  const letter = LETTERS[(LETTERS.indexOf(rootName[0]) + steps) % 7];
  const acc = mod12(target - LETTER_PC[letter]);
  if (acc === 0) return letter;
  if (acc === 1) return `${letter}#`;
  if (acc === 11) return `${letter}b`;
  return pcName(target, key, mode);
}

/** e.g. "Bbm", "Gb/Bb", "Cmaj7", "Gsus4", "Am7", "C#dim", "Bm7b5", "Cadd9", "G7sus4", "E/G#". */
export function chordSymbol(chord: Chord, key: KeyName = 'C', mode: Mode = 'major'): string {
  const root = chordRootName(chord, key, mode);
  let s = root + QUALITY_SUFFIX[chord.quality];
  if (chord.bass !== undefined && mod12(chord.bass) !== mod12(chord.root)) {
    s += '/' + chordToneName(chord, chord.bass, key, mode);
  }
  return s;
}

const SYMBOL_ALIASES: Record<string, ChordQuality> = {
  '': 'maj', M: 'maj', maj: 'maj', major: 'maj', ma: 'maj',
  m: 'min', min: 'min', '-': 'min', mi: 'min', minor: 'min',
  dim: 'dim', '°': 'dim', o: 'dim',
  aug: 'aug', '+': 'aug', '#5': 'aug', '+5': 'aug',
  sus2: 'sus2', '2': 'add9',
  sus4: 'sus4', sus: 'sus4',
  '7': '7', dom7: '7',
  maj7: 'maj7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', ma7: 'maj7',
  m7: 'm7', min7: 'm7', '-7': 'm7', mi7: 'm7',
  m7b5: 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5', min7b5: 'm7b5', '-7b5': 'm7b5', 'm7-5': 'm7b5',
  dim7: 'dim7', '°7': 'dim7', o7: 'dim7',
  add9: 'add9', add2: 'add9',
  madd9: 'madd9', minadd9: 'madd9', madd2: 'madd9', '-add9': 'madd9',
  '6': '6', M6: '6', maj6: '6',
  m6: 'm6', min6: 'm6', '-6': 'm6',
  '9': '9', dom9: '9',
  maj9: 'maj9', M9: 'maj9', 'Δ9': 'maj9', ma9: 'maj9',
  m9: 'm9', min9: 'm9', '-9': 'm9',
  '7sus4': '7sus4', '7sus': '7sus4',
};

function lookupSymbolQuality(suffix: string): ChordQuality | undefined {
  const s = suffix.replace(/[()\s]/g, '');
  const exact = lookup(SYMBOL_ALIASES, s);
  if (exact) return exact;
  // Case-insensitive fallback, except a capital "M" followed by something other than a/i
  // ("M7", "M9" mean major — lowering them would turn them minor).
  if (/^M(?![aAiI])/.test(s)) return undefined;
  return lookup(SYMBOL_ALIASES, s.toLowerCase());
}

/** Inverse of chordSymbol. Accepts common aliases: "m", "min", "-", "M7", "maj7", "°", "dim", "ø", "sus", "+", "aug". */
export function parseChordSymbol(symbol: string): Chord {
  const m = /^([A-Ga-g])([#b♯♭]?)(.*)$/.exec(symbol.trim());
  if (!m) throw new Error(`Invalid chord symbol: ${symbol}`);
  const root = mod12(LETTER_PC[m[1].toUpperCase()] + accidentalOffset(m[2]));
  let rest = m[3];
  let bass: PitchClass | undefined;
  const slash = rest.lastIndexOf('/');
  if (slash >= 0) {
    const bassStr = rest.slice(slash + 1);
    rest = rest.slice(0, slash);
    try {
      bass = parsePitchClass(bassStr);
    } catch {
      throw new Error(`Invalid chord symbol bass: ${symbol}`);
    }
  }
  const quality = lookupSymbolQuality(rest);
  if (!quality) throw new Error(`Unknown chord quality "${rest}" in ${symbol}`);
  const chord: Chord = { root, quality };
  if (bass !== undefined && bass !== root) chord.bass = bass;
  return chord;
}

export function chordsEqual(a: Chord, b: Chord): boolean {
  return (
    mod12(a.root) === mod12(b.root) &&
    a.quality === b.quality &&
    mod12(a.bass ?? a.root) === mod12(b.bass ?? b.root)
  );
}

/** Same root and quality, ignoring inversion / slash bass (C/E ≈ C). */
export function chordsEqualIgnoringBass(a: Chord, b: Chord): boolean {
  return mod12(a.root) === mod12(b.root) && a.quality === b.quality;
}

/** Transpose a chord by a number of semitones. */
export function transposeChord(chord: Chord, semitones: number): Chord {
  const out: Chord = { root: mod12(chord.root + semitones), quality: chord.quality };
  if (chord.bass !== undefined) out.bass = mod12(chord.bass + semitones);
  return out;
}

// ─── Roman numerals ─────────────────────────────────────────────────────────

const ROMAN_UP = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const ROMAN_LOW = ROMAN_UP.map((r) => r.toLowerCase());

/** Suffix → quality when the numeral is uppercase. */
const NUMERAL_UPPER: Record<string, ChordQuality> = {
  '': 'maj', '7': '7', '6': '6', '9': '9',
  maj7: 'maj7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', ma7: 'maj7',
  maj9: 'maj9', M9: 'maj9', 'Δ9': 'maj9',
  add9: 'add9', add2: 'add9',
};
/** Suffix → quality when the numeral is lowercase. */
const NUMERAL_LOWER: Record<string, ChordQuality> = {
  '': 'min', '7': 'm7', '6': 'm6', '9': 'm9',
  add9: 'madd9', add2: 'madd9',
};
/** Explicit suffixes valid in either case. */
const NUMERAL_ANY: Record<string, ChordQuality> = {
  m: 'min', m7: 'm7', m6: 'm6', m9: 'm9', madd9: 'madd9',
  '°': 'dim', o: 'dim', dim: 'dim',
  '°7': 'dim7', o7: 'dim7', dim7: 'dim7',
  'ø': 'm7b5', 'ø7': 'm7b5', m7b5: 'm7b5', '7b5': 'm7b5',
  '+': 'aug', aug: 'aug',
  sus2: 'sus2', sus4: 'sus4', sus: 'sus4',
  '7sus4': '7sus4', '7sus': '7sus4',
};

/** Quality → how chordToRoman writes it. */
const QUALITY_NUMERAL: Record<ChordQuality, { upper: boolean; suffix: string }> = {
  maj: { upper: true, suffix: '' },
  min: { upper: false, suffix: '' },
  dim: { upper: false, suffix: '°' },
  aug: { upper: true, suffix: '+' },
  sus2: { upper: true, suffix: 'sus2' },
  sus4: { upper: true, suffix: 'sus4' },
  '7': { upper: true, suffix: '7' },
  maj7: { upper: true, suffix: 'maj7' },
  m7: { upper: false, suffix: '7' },
  m7b5: { upper: false, suffix: 'ø7' },
  dim7: { upper: false, suffix: '°7' },
  add9: { upper: true, suffix: 'add9' },
  madd9: { upper: false, suffix: 'add9' },
  '6': { upper: true, suffix: '6' },
  m6: { upper: false, suffix: '6' },
  '9': { upper: true, suffix: '9' },
  maj9: { upper: true, suffix: 'maj9' },
  m9: { upper: false, suffix: '9' },
  '7sus4': { upper: true, suffix: '7sus4' },
};

const NUMERAL_RE = /^([b#♭♯]*)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(.*)$/;
const BASS_DEGREE_RE = /^([b#♭♯]?)([1-7])$/;

function parseSingleNumeral(numeral: string, key: KeyName, mode: Mode): Chord {
  const m = NUMERAL_RE.exec(numeral.trim());
  if (!m) throw new Error(`Invalid roman numeral: ${numeral}`);
  const [, acc, roman, rawSuffix] = m;
  const upper = roman === roman.toUpperCase();
  const degree = (upper ? ROMAN_UP : ROMAN_LOW).indexOf(roman);
  const suffix = rawSuffix.trim();
  const quality =
    lookup(upper ? NUMERAL_UPPER : NUMERAL_LOWER, suffix) ?? lookup(NUMERAL_ANY, suffix);
  if (!quality) throw new Error(`Unknown numeral suffix "${suffix}" in ${numeral}`);
  const scale = scalePitchClasses(key, mode);
  let root = scale[degree] + accidentalOffset(acc);
  // In minor, a diminished chord on an unaltered 7th degree means the raised leading tone
  // (vii° in A minor = G#dim, as in harmonic minor), never the natural-minor 7th.
  if (mode === 'minor' && degree === 6 && acc === '' && (quality === 'dim' || quality === 'dim7' || quality === 'm7b5')) {
    root += 1;
  }
  return { root: mod12(root), quality };
}

/**
 * Roman numeral → chord. Uppercase = major, lowercase = minor, "°"/"dim" = diminished,
 * suffixes: 7, maj7, m7 (implied by lowercase+7), sus2, sus4, add9, 6, 9.
 * Accidentals: "bVII", "bIII", "#iv°". Secondary dominants: "V/vi", "V7/ii".
 * Slash bass as scale degree: "I/3" (first inversion) or "V/7"? — support "I/3", "I/5", "V/7" only
 * when the part after "/" is an arabic digit (scale degree of the KEY); otherwise it is a secondary chord.
 * Minor mode numerals are relative to the natural minor scale (i, iv, v, VI, VII, III).
 *
 * Details: the bass degree may carry one accidental ("I/b7"). Secondary chords are read in the major
 * key of the target's root and may chain ("V/V/V"); a bass degree is always the last part
 * ("V/vi/5" = E/B in C). Exception in minor: vii°, vii°7 and viiø7 use the raised leading tone.
 */
export function romanToChord(numeral: string, key: KeyName, mode: Mode = 'major'): Chord {
  const parts = numeral.trim().split('/').map((p) => p.trim());
  if (parts.some((p) => p === '')) throw new Error(`Invalid roman numeral: ${numeral}`);
  let bass: PitchClass | undefined;
  if (parts.length > 1) {
    const bm = BASS_DEGREE_RE.exec(parts[parts.length - 1]);
    if (bm) {
      parts.pop();
      bass = mod12(scalePitchClasses(key, mode)[parseInt(bm[2], 10) - 1] + accidentalOffset(bm[1]));
    }
  }
  let chord: Chord;
  if (parts.length > 1) {
    const target = romanToChord(parts.slice(1).join('/'), key, mode);
    chord = parseSingleNumeral(parts[0], pcToKey(target.root), 'major');
  } else {
    chord = parseSingleNumeral(parts[0], key, mode);
  }
  if (bass !== undefined && bass !== chord.root) chord.bass = bass;
  return chord;
}

function tryRoman(numeral: string, chord: Chord, key: KeyName, mode: Mode): boolean {
  try {
    return chordsEqual(romanToChord(numeral, key, mode), chord);
  } catch {
    return false;
  }
}

function numeralFor(degree: number, acc: string, quality: ChordQuality): string {
  const q = QUALITY_NUMERAL[quality];
  return acc + (q.upper ? ROMAN_UP[degree] : ROMAN_LOW[degree]) + q.suffix;
}

/** Diatonic triad numeral on a scale degree, or undefined for a diminished triad (not tonicizable). */
function diatonicTriadNumeral(degree: number, scale: PitchClass[]): string | undefined {
  const r = scale[degree];
  const third = mod12(scale[(degree + 2) % 7] - r);
  const fifth = mod12(scale[(degree + 4) % 7] - r);
  if (fifth !== 7) return undefined;
  return third === 4 ? ROMAN_UP[degree] : ROMAN_LOW[degree];
}

/**
 * Best-effort chord → roman numeral (inverse for diatonic chords, secondary dominants, borrowed bVII/bVI/iv).
 * Preference: diatonic (all tones in the scale) → secondary dominant / leading-tone chord of a
 * diatonic target → altered quality on a scale degree (iv, V in minor) → chromatic root (bVII, bIII…).
 * A slash bass is written as a scale degree ("I/3", "V/b7"). Falls back to the chord symbol when no
 * numeral round-trips (e.g. G° in A minor).
 */
export function chordToRoman(chord: Chord, key: KeyName, mode: Mode = 'major'): string {
  const base: Chord = { root: mod12(chord.root), quality: chord.quality };
  const scale = scalePitchClasses(key, mode);
  const scaleSet = new Set(scale);
  let numeral: string | undefined;

  // 1. Diatonic.
  const deg = scale.indexOf(base.root);
  if (deg >= 0 && chordPitchClasses(base).every((p) => scaleSet.has(p))) {
    const n = numeralFor(deg, '', base.quality);
    if (tryRoman(n, base, key, mode)) numeral = n;
  }

  // 2. Secondary dominants / leading-tone chords of diatonic, non-tonic targets.
  if (!numeral) {
    const domSuffix: Partial<Record<ChordQuality, string>> = { maj: 'V', '7': 'V7', '9': 'V9' };
    const ltSuffix: Partial<Record<ChordQuality, string>> = { dim: 'vii°', dim7: 'vii°7', m7b5: 'viiø7' };
    const head = domSuffix[base.quality] ?? ltSuffix[base.quality];
    // A dominant-type chord on the tonic is I7 / I9 (blues) or a Picardy I in minor, not V7/IV.
    if (head && deg !== 0) {
      for (let d = 1; d < 7 && !numeral; d++) {
        if (mode === 'minor' && d === 6) continue; // V/VII in minor reads better as IV
        const target = diatonicTriadNumeral(d, scale);
        if (!target) continue;
        const n = `${head}/${target}`;
        if (tryRoman(n, base, key, mode)) numeral = n;
      }
    }
  }

  // 3. Altered quality on an unaltered scale degree (iv in major, V / vii° in minor…).
  for (let d = 0; d < 7 && !numeral; d++) {
    const n = numeralFor(d, '', base.quality);
    if (tryRoman(n, base, key, mode)) numeral = n;
  }

  // 4. Chromatic roots: flats first (bVII, bVI, bIII are the common borrowed chords).
  for (const acc of ['b', '#']) {
    for (let d = 0; d < 7 && !numeral; d++) {
      const n = numeralFor(d, acc, base.quality);
      if (tryRoman(n, base, key, mode)) numeral = n;
    }
  }

  if (!numeral) return chordSymbol(chord, key, mode);

  if (chord.bass !== undefined && mod12(chord.bass) !== base.root) {
    const b = mod12(chord.bass);
    let i = scale.indexOf(b);
    if (i >= 0) numeral += `/${i + 1}`;
    else if ((i = scale.indexOf(mod12(b + 1))) >= 0) numeral += `/b${i + 1}`;
    else numeral += `/#${scale.indexOf(mod12(b - 1)) + 1}`;
  }
  return numeral;
}

// ─── Charts ─────────────────────────────────────────────────────────────────

export interface ChartFromNumeralsOptions {
  key: KeyName;
  mode?: Mode;
  beatsPerBar?: number; // default 4
  bpm?: number; // default 90
  barsPerChord?: number; // default 1
  repeats?: number; // default 1
  /** Beats per chord; overrides barsPerChord × beatsPerBar when given. */
  beats?: number;
}

function buildChart(
  chords: Chord[],
  opts: { key: KeyName; mode?: Mode; beatsPerBar?: number; bpm?: number; barsPerChord?: number; repeats?: number; beats?: number },
): ChordChart {
  const beatsPerBar = opts.beatsPerBar ?? 4;
  const bpm = opts.bpm ?? 90;
  const barsPerChord = opts.barsPerChord ?? 1;
  const repeats = Math.max(0, Math.floor(opts.repeats ?? 1));
  const len = opts.beats ?? barsPerChord * beatsPerBar;
  if (!(len > 0)) throw new Error('Chord length must be positive');
  const events: ChordEvent[] = [];
  let beat = 0;
  for (let r = 0; r < repeats; r++) {
    for (const c of chords) {
      events.push({ chord: { ...c }, startBeat: beat, beats: len });
      beat += len;
    }
  }
  return { key: opts.key, mode: opts.mode ?? 'major', beatsPerBar, bpm, events, totalBeats: beat };
}

export function chartFromNumerals(numerals: string[], opts: ChartFromNumeralsOptions): ChordChart {
  const mode = opts.mode ?? 'major';
  return buildChart(numerals.map((n) => romanToChord(n, opts.key, mode)), opts);
}

/** Build a chart from chord symbols, one per bar (or `beats` each). */
export function chartFromSymbols(
  symbols: string[],
  opts: { key: KeyName; mode?: Mode; beatsPerBar?: number; bpm?: number; barsPerChord?: number; repeats?: number; beats?: number },
): ChordChart {
  return buildChart(symbols.map(parseChordSymbol), opts);
}

/** Transpose a whole chart to another key (mode kept); returns a new chart. */
export function transposeChart(chart: ChordChart, toKey: KeyName): ChordChart {
  const shift = keyToPc(toKey) - keyToPc(chart.key);
  return {
    ...chart,
    key: toKey,
    events: chart.events.map((e) => ({ ...e, chord: transposeChord(e.chord, shift) })),
  };
}

/** The event sounding at `beat` (startBeat <= beat < startBeat + beats); undefined in gaps / outside. */
export function chordAtBeat(chart: ChordChart, beat: number): { event: ChordEvent; index: number } | undefined {
  const ev = chart.events;
  // Binary search for the last event starting at or before `beat` (events are ordered by startBeat).
  let lo = 0;
  let hi = ev.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ev[mid].startBeat <= beat) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found < 0) return undefined;
  const e = ev[found];
  return beat < e.startBeat + e.beats ? { event: e, index: found } : undefined;
}

/** Chart symbols as strings, e.g. ['C','G','Am','F']. */
export function chartSymbols(chart: ChordChart): string[] {
  return chart.events.map((e) => chordSymbol(e.chord, chart.key, chart.mode));
}

// ─── Chord recognition ──────────────────────────────────────────────────────

const COLOUR_LABELS: Record<ChordQuality, { interval: number; label: string }[]> = {
  maj: [], min: [], dim: [], aug: [],
  sus2: [{ interval: 2, label: 'sus2' }],
  sus4: [{ interval: 5, label: 'sus4' }],
  '7': [{ interval: 10, label: '7' }],
  maj7: [{ interval: 11, label: 'maj7' }],
  m7: [{ interval: 10, label: '7' }],
  m7b5: [{ interval: 10, label: '7' }],
  dim7: [{ interval: 9, label: 'dim7' }],
  add9: [{ interval: 2, label: 'add9' }],
  madd9: [{ interval: 2, label: 'add9' }],
  '6': [{ interval: 9, label: '6' }],
  m6: [{ interval: 9, label: '6' }],
  '9': [{ interval: 10, label: '7' }, { interval: 2, label: '9' }],
  maj9: [{ interval: 11, label: 'maj7' }, { interval: 2, label: '9' }],
  m9: [{ interval: 10, label: '7' }, { interval: 2, label: '9' }],
  '7sus4': [{ interval: 5, label: 'sus4' }, { interval: 10, label: '7' }],
};

const SUS_TONE: Partial<Record<ChordQuality, number>> = { sus2: 2, sus4: 5, '7sus4': 5 };

/** Penalty for a chord tone (interval mod 12) that was not played. */
function missingPenalty(quality: ChordQuality, interval: number): number {
  if (interval === 0) return 2; // rootless
  const sus = SUS_TONE[quality];
  if (sus !== undefined ? interval === sus : interval === 3 || interval === 4) return 3; // third (or sus tone)
  if (interval === 7) return 0.5; // perfect fifth is often omitted
  if (interval === 6 || interval === 8) return 2; // altered fifth defines dim/aug
  return 1.5; // 6th / 7th / 9th
}

function complexity(quality: ChordQuality): number {
  const n = CHORD_INTERVALS[quality].length;
  const special = quality === 'dim' || quality === 'aug' || quality === 'sus2' || quality === 'sus4' ? 0.05 : 0;
  return (n - 3) * 0.1 + special;
}

function scoreCandidate(
  root: PitchClass,
  quality: ChordQuality,
  played: Set<PitchClass>,
  bass: PitchClass,
  hint: Chord | undefined,
  keyScale: Set<PitchClass> | undefined,
): number {
  const tones = CHORD_INTERVALS[quality].map((i) => i % 12);
  const toneSet = new Set(tones.map((i) => mod12(root + i)));
  let s = 0;
  for (const p of played) {
    if (toneSet.has(p)) s += 1;
    else s -= p === bass ? 1.5 : 2; // a foreign bass is a slash chord: lighter penalty
  }
  for (const i of tones) if (!played.has(mod12(root + i))) s -= missingPenalty(quality, i);
  if (bass === root) s += 0.3;
  s -= complexity(quality);
  if (hint && mod12(hint.root) === root) {
    s += 0.5;
    if (hint.quality === quality) s += 0.25;
  }
  if (keyScale && [...toneSet].every((p) => keyScale.has(p))) s += 0.1;
  return s;
}

function buildMatch(
  root: PitchClass,
  quality: ChordQuality,
  played: Set<PitchClass>,
  bass: PitchClass,
  score: number,
  key: KeyName | undefined,
  mode: Mode,
): ChordMatch {
  const chord: Chord = { root, quality };
  if (bass !== root) chord.bass = bass;
  const order = CHORD_INTERVALS[quality].map((i) => mod12(root + i));
  const inv = order.indexOf(bass);
  const colourTones = COLOUR_LABELS[quality]
    .filter((c) => played.has(mod12(root + c.interval)))
    .map((c) => c.label);
  return {
    chord,
    symbol: chordSymbol(chord, key ?? 'C', key ? mode : 'major'),
    inversion: inv < 0 ? 0 : inv,
    colourTones,
    score: Math.round(score * 1000) / 1000,
  };
}

/**
 * Identify a chord from played notes (any octave, any inversion). Lowest note decides inversion/slash.
 * Returns null for fewer than 2 distinct pitch classes unless `hint` is given and the notes fit it.
 * `hint` (expected chord) breaks ties (e.g. C6 vs Am7 → prefer the hint's root).
 *
 * Behaviour details:
 * - With fewer than 3 distinct pitch classes the notes are ambiguous: without a hint → null; with a
 *   hint whose tones contain every played pitch class → the hint chord with a low score (may be ≤ 0).
 * - Otherwise every root × quality is scored (coverage, missing third heavily penalised, missing fifth
 *   lightly, extra notes heavily, simpler qualities and root-in-bass preferred, hint root and key
 *   diatonicism as tie-breakers). Returns null when nothing fits (best score < 1).
 * - When the lowest note is not the root, `chord.bass` is set (C/E); `inversion` is the bass's index
 *   in the chord's tones (0 when the bass is not a chord tone).
 * - `key` + `mode` (default major) spell the symbol (Bb in D minor, not A#) and give the diatonic
 *   tie-break its scale.
 */
export function identifyChord(midis: Midi[], hint?: Chord, key?: KeyName, mode: Mode = 'major'): ChordMatch | null {
  if (midis.length === 0) return null;
  const played = new Set(midis.map(pc));
  const bass = pc(Math.min(...midis));
  const keyScale = key ? new Set(scalePitchClasses(key, mode)) : undefined;

  if (played.size < 3) {
    if (!hint) return null;
    const hintRoot = mod12(hint.root);
    const hintTones = new Set(chordPitchClasses({ root: hintRoot, quality: hint.quality }));
    if (![...played].every((p) => hintTones.has(p))) return null;
    const score = scoreCandidate(hintRoot, hint.quality, played, bass, hint, keyScale);
    return buildMatch(hintRoot, hint.quality, played, bass, score, key, mode);
  }

  let best: { root: PitchClass; quality: ChordQuality; score: number } | undefined;
  for (const quality of CHORD_QUALITIES) {
    for (let root = 0; root < 12; root++) {
      const score = scoreCandidate(root, quality, played, bass, hint, keyScale);
      if (!best || score > best.score + 1e-9) best = { root, quality, score };
    }
  }
  if (!best || best.score < 1) return null;
  return buildMatch(best.root, best.quality, played, bass, best.score, key, mode);
}

// ─── Key detection ──────────────────────────────────────────────────────────

/** Krumhansl–Kessler key profiles (tonic first). */
const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlation(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  if (da === 0 || db === 0) return 0;
  return num / Math.sqrt(da * db);
}

/**
 * Detect the most likely key/mode from a list of chords or pitch classes (Krumhansl-style profile).
 * `weights[i]` (e.g. duration) weights `pcs[i]`; missing weights count 1. Empty / flat input → C major.
 * Ties prefer major and the lower tonic.
 */
export function detectKey(pcs: PitchClass[], weights?: number[]): { key: KeyName; mode: Mode } {
  const hist = new Array<number>(12).fill(0);
  pcs.forEach((p, i) => {
    hist[mod12(p)] += weights?.[i] ?? 1;
  });
  let best: { key: KeyName; mode: Mode; r: number } = { key: 'C', mode: 'major', r: -Infinity };
  for (const mode of ['major', 'minor'] as Mode[]) {
    const profile = mode === 'major' ? KK_MAJOR : KK_MINOR;
    for (let t = 0; t < 12; t++) {
      const rotated = hist.map((_, i) => hist[mod12(i + t)]);
      const r = correlation(rotated, profile);
      if (r > best.r + 1e-12) best = { key: KEYS[t], mode, r };
    }
  }
  if (best.r <= 0) return { key: 'C', mode: 'major' };
  return { key: best.key, mode: best.mode };
}

/**
 * Convenience: detect a key from chords. Each chord contributes its pitch classes, with the root
 * counted double; `weights[i]` (e.g. beats) scales chord i.
 */
export function detectKeyFromChords(chords: Chord[], weights?: number[]): { key: KeyName; mode: Mode } {
  const pcs: PitchClass[] = [];
  const w: number[] = [];
  chords.forEach((c, i) => {
    const cw = weights?.[i] ?? 1;
    chordPitchClasses({ root: c.root, quality: c.quality }).forEach((p, j) => {
      pcs.push(p);
      w.push(j === 0 ? cw * 2 : cw);
    });
  });
  return detectKey(pcs, w);
}

// ─── Intervals and extra scales (courses) ───────────────────────────────────

/** Interval names by size in half steps, 0..12 (12 = octave). `name` is the plain learner-facing name. */
export const INTERVAL_NAMES: readonly { semitones: number; short: string; name: string }[] = [
  { semitones: 0, short: 'P1', name: 'unison' },
  { semitones: 1, short: 'm2', name: 'minor 2nd (half step)' },
  { semitones: 2, short: 'M2', name: 'major 2nd (whole step)' },
  { semitones: 3, short: 'm3', name: 'minor 3rd' },
  { semitones: 4, short: 'M3', name: 'major 3rd' },
  { semitones: 5, short: 'P4', name: '4th' },
  { semitones: 6, short: 'TT', name: 'tritone' },
  { semitones: 7, short: 'P5', name: '5th' },
  { semitones: 8, short: 'm6', name: 'minor 6th' },
  { semitones: 9, short: 'M6', name: 'major 6th' },
  { semitones: 10, short: 'm7', name: 'minor 7th' },
  { semitones: 11, short: 'M7', name: 'major 7th' },
  { semitones: 12, short: 'P8', name: 'octave' },
];

/**
 * Plain name of an interval: |n| mod 12 ('unison', 'major 3rd', …), except that any non-zero
 * multiple of 12 is 'octave'. Throws on a non-finite input.
 */
export function intervalName(semitones: number): string {
  if (!Number.isFinite(semitones)) throw new Error(`Invalid interval: ${semitones}`);
  const n = Math.abs(Math.round(semitones));
  if (n !== 0 && n % 12 === 0) return INTERVAL_NAMES[12].name;
  return INTERVAL_NAMES[n % 12].name;
}

function scaleFrom(key: KeyName, steps: readonly number[]): PitchClass[] {
  const t = keyToPc(key);
  return steps.map((s) => mod12(t + s));
}

/** Blues scale pitch classes: root, ♭3, 4, ♭5, 5, ♭7 (C → C E♭ F G♭ G B♭). */
export function bluesScale(key: KeyName): PitchClass[] {
  return scaleFrom(key, [0, 3, 5, 6, 7, 10]);
}

/** Major pentatonic pitch classes: 1 2 3 5 6 (C → C D E G A). */
export function majorPentatonic(key: KeyName): PitchClass[] {
  return scaleFrom(key, [0, 2, 4, 7, 9]);
}

/** Minor pentatonic pitch classes: 1 ♭3 4 5 ♭7 (C → C E♭ F G B♭). */
export function minorPentatonic(key: KeyName): PitchClass[] {
  return scaleFrom(key, [0, 3, 5, 7, 10]);
}
