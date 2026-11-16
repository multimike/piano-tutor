/**
 * Jam model: a progression × pattern (style) × key combination, played as the song
 * `jam-<progressionId>--<key>--<styleId>` (see songIds / curriculum.findSong).
 * Pure functions over the profile: recent jams, "owned" jams, next suggestions and the progress boards.
 * Nothing here writes to the profile; browsing combos is free.
 *
 * Rules worth knowing:
 *  - A combo is valid when the progression is known (path or library), the style exists and the key is a
 *    canonical KeyName. For minor progressions the key is the minor tonic ('E' = E minor).
 *  - A jam is "owned" at bestAccuracy ≥ OWN_ACCURACY and bestTempoFactor ≥ OWN_TEMPO. Only owned jams get
 *    "Where next?" suggestions, each changing ONE thing: the pattern, the chords, or the key.
 *  - jamStartBpm is relative to curriculum.jamBpm, which never changes (bestTempoFactor is relative to it).
 *
 * curriculum.ts must never import this module.
 */
import type { Chord, JamCombo, KeyName, Mode, Profile, Progression, Song, SongProgress, SongStage } from './types';
import { ALL_PROGRESSIONS, findProgression, findSong, jamBpm, playableKeys } from './curriculum';
import { STYLES, STYLE_LADDER, getStyle, hasStyle } from './patterns';
import { KEYS, chordSymbol, keyDisplayName, keyToPc, parseChordSymbol, romanToChord } from './theory';
import { jamSongId, parseJamSongId } from './songIds';
import { PROGRESSION_GROUPS, PROGRESSION_META } from './progressionLibrary';

export const DEFAULT_JAM: JamCombo = { progressionId: 'pop-axis', key: 'G', styleId: 'broken-octave' };
export const OWN_ACCURACY = 0.85;
export const OWN_TEMPO = 0.9;
export const MAX_RECENT_JAMS = 6;
/** = practice/coach START_TEMPO (pinned by a test). */
export const JAM_START_FACTOR = 0.7;

export interface JamRow { combo: JamCombo; songId: string; progress: SongProgress }
export interface JamSuggestion { kind: 'pattern' | 'chords' | 'key'; combo: JamCombo; songId: string; label: string }
export interface PatternBoardRow { styleId: string; name: string; mastery: number; progressions: number }
export interface ProgressionBoardRow { progressionId: string; name: string; bestStage: SongStage; patterns: number; keys: KeyName[] }

/** Style used when a remembered style no longer exists. */
const FALLBACK_STYLE = 'pulse';
const STAGE_ORDER: SongStage[] = ['chords', 'pattern', 'noLights', 'singer', 'done'];
const isKey = (k: unknown): k is KeyName => typeof k === 'string' && (KEYS as string[]).includes(k);
const comboId = (c: JamCombo): string => jamSongId(c.progressionId, c.key, c.styleId);

// ─── Combos ──────────────────────────────────────────────────────────────────

/** Known progression, known style, key ∈ KEYS. */
export function isValidCombo(c: Partial<JamCombo>): c is JamCombo {
  return (
    typeof c.progressionId === 'string' && findProgression(c.progressionId) !== undefined &&
    typeof c.styleId === 'string' && hasStyle(c.styleId) &&
    isKey(c.key)
  );
}

/** Jam ids only, validated. */
export function comboOfSongId(id: string): JamCombo | null {
  const parsed = parseJamSongId(id);
  if (!parsed) return null;
  const c: Partial<JamCombo> = { progressionId: parsed.progressionId, key: parsed.key as KeyName, styleId: parsed.styleId };
  return isValidCombo(c) ? { progressionId: c.progressionId, key: c.key, styleId: c.styleId } : null;
}

/** 'G major' | 'E minor' (minor Db / Gb / Ab read 'C# minor' / 'F# minor' / 'G# minor', like their chords). */
export function keyLabel(key: KeyName, mode: Mode): string {
  return `${keyDisplayName(key, mode)} ${mode}`;
}

/** 'G' | 'Em' (minor Db / Gb / Ab read 'C#m' / 'F#m' / 'G#m'). */
export function keyChipLabel(key: KeyName, mode: Mode): string {
  const name = keyDisplayName(key, mode);
  return mode === 'minor' ? `${name}m` : name;
}

/** The key `semitones` above `key`, spelled as in KEYS. */
function keyUp(key: KeyName, semitones: number): KeyName {
  return KEYS[(keyToPc(key) + semitones) % 12];
}

/**
 * The key to show a progression in. No previous key: G for major, E (minor) for minor — the sheets' key
 * and its relative minor. Same mode as before (or no previous mode given): keep the key. Major → minor:
 * the relative minor (9 semitones up, G → E). Minor → major: the relative major (3 up, E → G).
 */
export function defaultKey(p: Progression, prevKey?: KeyName, prevMode?: Mode): KeyName {
  if (!prevKey || !isKey(prevKey)) return p.mode === 'minor' ? 'E' : 'G';
  if (prevMode === undefined || prevMode === p.mode) return prevKey;
  return p.mode === 'minor' ? keyUp(prevKey, 9) : keyUp(prevKey, 3);
}

/** Steps between two keys around the circle of fifths (0–6). */
function fifthsApart(a: KeyName, b: KeyName): number {
  const steps = ((keyToPc(b) - keyToPc(a)) * 7 % 12 + 12) % 12;
  return Math.min(steps, 12 - steps);
}

/**
 * The key a preset progression opens in: defaultKey from the base key and mode, unless the learner can
 * already play this progression in some key but not that one — then the playable key nearest to it on
 * the circle of fifths (ties: KEYS order). Home's "You can now play…" chips and Library's "Jam with it"
 * open Jam with the progression only, and must not land on chords the card just said were known.
 */
function presetKey(p: Progression, chordsKnown: string[], baseKey: KeyName, baseMode?: Mode): KeyName {
  const key = defaultKey(p, baseKey, baseMode);
  const playable = playableKeys(p, chordsKnown);
  if (playable.length === 0 || playable.includes(key)) return key;
  return playable.reduce((best, k) => (fifthsApart(key, k) < fifthsApart(key, best) ? k : best));
}

/**
 * The combo the Jam screen opens with: the newest jam (or DEFAULT_JAM), with any valid preset fields on
 * top. A preset progression without a preset key gets defaultKey from the base key and mode — or, when
 * the learner knows every chord of it in some other key(s), the nearest of those (see presetKey).
 */
export function initialCombo(profile: Profile, preset: Partial<JamCombo> = {}): JamCombo {
  const recent = recentJams(profile, 1)[0]?.combo ?? DEFAULT_JAM;
  const base: JamCombo = { ...recent, styleId: hasStyle(recent.styleId) ? recent.styleId : FALLBACK_STYLE };
  const baseP = findProgression(base.progressionId);
  const presetP = preset.progressionId !== undefined ? findProgression(preset.progressionId) : undefined;
  const progressionId = presetP?.id ?? base.progressionId;
  const styleId = preset.styleId !== undefined && hasStyle(preset.styleId) ? preset.styleId : base.styleId;
  let key: KeyName;
  if (isKey(preset.key)) key = preset.key;
  else if (presetP && presetP.id !== base.progressionId) key = presetKey(presetP, profile.chordsKnown, base.key, baseP?.mode);
  else key = base.key;
  return { progressionId, key, styleId };
}

// ─── Rows from the profile ───────────────────────────────────────────────────

/**
 * Valid jam songProgress, newest lastPracticed first (missing = oldest; ties by id). A jam never played
 * (no session, no date: only a saved preference such as Transpose) is not a jam you played, so it is
 * left out.
 */
export function jamRows(profile: Profile): JamRow[] {
  const rows: JamRow[] = [];
  for (const [id, progress] of Object.entries(profile.songProgress)) {
    if (!progress || (!(progress.sessions > 0) && !progress.lastPracticed)) continue;
    const combo = comboOfSongId(id);
    if (!combo) continue;
    rows.push({ combo, songId: id, progress });
  }
  return rows.sort((a, b) => {
    const ta = a.progress.lastPracticed ?? '';
    const tb = b.progress.lastPracticed ?? '';
    if (ta !== tb) return ta < tb ? 1 : -1;
    return a.songId < b.songId ? -1 : a.songId > b.songId ? 1 : 0;
  });
}

/** jamRows().slice(0, max ?? MAX_RECENT_JAMS). */
export function recentJams(profile: Profile, max?: number): JamRow[] {
  return jamRows(profile).slice(0, Math.max(0, max ?? MAX_RECENT_JAMS));
}

/** bestAccuracy ≥ 0.85 && bestTempoFactor ≥ 0.9. */
export function isOwned(progress: SongProgress | undefined): boolean {
  return !!progress && progress.bestAccuracy >= OWN_ACCURACY && progress.bestTempoFactor >= OWN_TEMPO;
}

/** round(jamBpm × clamp(progress?.tempoFactor ?? 0.7, 0.5, 1)). */
export function jamStartBpm(styleId: string, progress?: SongProgress): number {
  const f = progress && Number.isFinite(progress.tempoFactor) ? progress.tempoFactor : JAM_START_FACTOR;
  return Math.round(jamBpm(styleId) * Math.min(1, Math.max(0.5, f)));
}

// ─── Chords ──────────────────────────────────────────────────────────────────

/** chordSymbol per slot, consecutive repeats collapsed. */
export function progressionChords(p: Progression, key: KeyName): string[] {
  const out: string[] = [];
  for (const n of p.numerals) {
    const s = chordSymbol(romanToChord(n, key, p.mode), key, p.mode);
    if (out[out.length - 1] !== s) out.push(s);
  }
  return out;
}

/** Same normalisation as curriculum.playableKeys: pitch class + quality, slash bass ignored. */
const chordKey = (c: Chord): string => `${((c.root % 12) + 12) % 12}:${c.quality}`;

/** Unique, slot order. Symbols without the slash part. Unparseable known symbols are skipped. */
export function unknownChords(p: Progression, key: KeyName, chordsKnown: string[]): string[] {
  const known = new Set<string>();
  for (const s of chordsKnown) {
    if (!s || !s.trim()) continue;
    try {
      known.add(chordKey(parseChordSymbol(s)));
    } catch {
      // Not a chord symbol we understand — ignore it.
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of p.numerals) {
    const chord = romanToChord(n, key, p.mode);
    const k = chordKey(chord);
    if (known.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(chordSymbol({ root: chord.root, quality: chord.quality }, key, p.mode));
  }
  return out;
}

/** C→G→D→A→E→B→Gb→Db→Ab→Eb→Bb→F→C (a fifth up, spelled as in KEYS). */
export function nextKeyClockwise(key: KeyName): KeyName {
  return keyUp(key, 7);
}

// ─── Where next? ─────────────────────────────────────────────────────────────

/** Progressions to try after `cur`: its own group first, then the other groups in display order. */
function progressionsByNearness(cur: Progression): Progression[] {
  const groupOf = (p: Progression): string | undefined => PROGRESSION_META[p.id]?.group;
  const curGroup = groupOf(cur);
  const out: Progression[] = ALL_PROGRESSIONS.filter((p) => groupOf(p) === curGroup);
  for (const g of PROGRESSION_GROUPS) {
    if (g.id === curGroup) continue;
    out.push(...ALL_PROGRESSIONS.filter((p) => groupOf(p) === g.id));
  }
  // Anything without catalogue data comes last, so no progression is ever unreachable.
  if (curGroup !== undefined) out.push(...ALL_PROGRESSIONS.filter((p) => groupOf(p) === undefined));
  return out.filter((p) => p.id !== cur.id);
}

/**
 * Up to 3 "change one thing" suggestions for an owned jam (none until it is owned), in this order:
 * the next pattern on the style ladder, new chords (same group first, chords the learner knows, in the
 * key nearest the current one), then the same jam a fifth up. Owned combos are skipped; every songId
 * resolves through findSong.
 */
export function nextJamSuggestions(profile: Profile, c: JamCombo): JamSuggestion[] {
  if (!isValidCombo(c)) return [];
  if (!isOwned(profile.songProgress[comboId(c)])) return [];
  const curP = findProgression(c.progressionId);
  if (!curP) return [];
  const usable = (combo: JamCombo): boolean =>
    !isOwned(profile.songProgress[comboId(combo)]) && findSong(comboId(combo), profile) !== undefined;
  const out: JamSuggestion[] = [];

  const at = STYLE_LADDER.indexOf(c.styleId);
  for (const styleId of STYLE_LADDER.slice(at + 1)) {
    if (styleId === c.styleId || !hasStyle(styleId)) continue;
    const combo: JamCombo = { ...c, styleId };
    if (!usable(combo)) continue;
    out.push({ kind: 'pattern', combo, songId: comboId(combo), label: `Same chords, next pattern: ${getStyle(styleId).name}` });
    break;
  }

  for (const p2 of progressionsByNearness(curP)) {
    const key = defaultKey(p2, c.key, curP.mode);
    if (!playableKeys(p2, profile.chordsKnown).includes(key)) continue;
    const combo: JamCombo = { progressionId: p2.id, key, styleId: c.styleId };
    if (!usable(combo)) continue;
    out.push({ kind: 'chords', combo, songId: comboId(combo), label: `Same pattern, new chords: ${p2.name}` });
    break;
  }

  let k = c.key;
  for (let i = 0; i < KEYS.length - 1; i++) {
    k = nextKeyClockwise(k);
    const combo: JamCombo = { ...c, key: k };
    if (!usable(combo)) continue;
    out.push({ kind: 'key', combo, songId: comboId(combo), label: `Same jam in ${keyLabel(k, curP.mode)}` });
    break;
  }
  return out.slice(0, 3);
}

// ─── Progress boards ─────────────────────────────────────────────────────────

/**
 * One row per style with patternMastery > 0 or at least one jam, in STYLE_LADDER order (styles missing
 * from the ladder follow in STYLES order). `progressions` = distinct progressions jammed in that style.
 */
export function patternBoard(profile: Profile): PatternBoardRow[] {
  const progsByStyle = new Map<string, Set<string>>();
  for (const r of jamRows(profile)) {
    const set = progsByStyle.get(r.combo.styleId) ?? new Set<string>();
    set.add(r.combo.progressionId);
    progsByStyle.set(r.combo.styleId, set);
  }
  const order = [...STYLE_LADDER, ...STYLES.map((s) => s.id).filter((id) => !STYLE_LADDER.includes(id))];
  const rows: PatternBoardRow[] = [];
  for (const styleId of order) {
    if (!hasStyle(styleId)) continue;
    const raw = profile.patternMastery[styleId];
    const mastery = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
    const progressions = progsByStyle.get(styleId)?.size ?? 0;
    if (mastery <= 0 && progressions === 0) continue;
    rows.push({ styleId, name: getStyle(styleId).name, mastery, progressions });
  }
  return rows;
}

/**
 * One row per progression with jams, newest first: the best stage over its jams, the number of distinct
 * patterns, and the distinct keys in KEYS order.
 */
export function progressionBoard(profile: Profile): ProgressionBoardRow[] {
  const byProg = new Map<string, { stage: number; styles: Set<string>; keys: Set<KeyName> }>();
  for (const r of jamRows(profile)) {
    const entry = byProg.get(r.combo.progressionId) ?? { stage: 0, styles: new Set<string>(), keys: new Set<KeyName>() };
    entry.stage = Math.max(entry.stage, STAGE_ORDER.indexOf(r.progress.stage));
    entry.styles.add(r.combo.styleId);
    entry.keys.add(r.combo.key);
    byProg.set(r.combo.progressionId, entry);
  }
  const rows: ProgressionBoardRow[] = [];
  for (const [progressionId, e] of byProg) {
    const p = findProgression(progressionId);
    if (!p) continue;
    rows.push({
      progressionId,
      name: p.name,
      bestStage: STAGE_ORDER[Math.max(0, e.stage)],
      patterns: e.styles.size,
      keys: KEYS.filter((k) => e.keys.has(k)),
    });
  }
  return rows;
}

// ─── Display helpers ─────────────────────────────────────────────────────────

/**
 * The progression's own numerals when one loop of the song's chart has exactly one event per numeral;
 * otherwise null (the caller falls back to chordToRoman). Keeps III / II from showing as V/vi / V/V.
 */
export function loopNumerals(song: Song, loopEvents: number): string[] | null {
  const p = song.progressionId ? findProgression(song.progressionId) : undefined;
  return p && loopEvents === p.numerals.length ? [...p.numerals] : null;
}

/** ≤2 Easy, 3 Medium, ≥4 Hard. */
export function levelLabel(level: 1 | 2 | 3 | 4 | 5): 'Easy' | 'Medium' | 'Hard' {
  return level <= 2 ? 'Easy' : level === 3 ? 'Medium' : 'Hard';
}
