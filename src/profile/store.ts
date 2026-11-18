/**
 * Profiles saved locally (localStorage by default; injectable Storage for tests), with JSON export/import.
 *
 * Implementation decisions (where the contract leaves room):
 * - All profiles live in ONE JSON value under {@link STORAGE_KEY}: `{ version: 1, profiles: [...] }`.
 *   The whole state is loaded once at construction and cached in memory; every change rewrites the value.
 * - Corrupt storage (unparsable JSON, wrong shape, or individual unusable entries) never crashes the app:
 *   the raw value is copied to `STORAGE_KEY + '.corrupt'` and the store starts with whatever could be
 *   recovered (possibly nothing). An existing, different backup is never overwritten (a later one gets a
 *   timestamped key, see {@link corruptBackupKey}). If the backup itself can't be written (e.g. quota),
 *   the unreadable value is NOT overwritten: profile saves are held back ({@link persistent} is false)
 *   and the backup is retried on every change. {@link recoveredFromCorruption} stays true for the session
 *   so the UI can offer the backup ({@link readCorruptBackup}).
 * - Missing/invalid fields of stored profiles are filled with defaults on load ("migration"), so older
 *   saves keep working. Values of the wrong type are replaced by the default rather than rejected.
 * - Imported songs' backingTracks (the file's band / singer tracks) are checked note by note on load, on
 *   import and in addImportedSong: unplayable notes and tracks left empty are dropped, and the field is
 *   omitted when no track remains (older songs without it are unchanged). Notes are stored with exactly
 *   the NoteEvent fields. Size: ~88 characters of JSON per note, so a file with 20000 backing notes adds
 *   ~1.8 MB to the stored value (localStorage usually allows ~5 M characters per site); the session-detail
 *   trim below does not shrink songs, so very large imports can hit the quota. addImportedSong and
 *   importProfile are all-or-nothing: when saving was working and their change does not fit, it is taken
 *   back (memory and storage stay as they were, later saves keep working) and a {@link StorageFullError}
 *   is thrown for the UI to explain.
 * - SongProgress.mix keeps only finite backing / singer volumes, clamped to 0–1; it is omitted when empty.
 * - When storage is unavailable or throws on read, the store runs purely in memory ({@link persistent} is
 *   false). A failing write (e.g. quota exceeded) is retried once with older sessions' detail arrays
 *   (timingErrorsMs, transition gaps — nothing reads them after the session) trimmed; if it still fails the
 *   in-memory state is kept, `lastSaveError` is set (subscribers are notified, so the UI can warn and offer
 *   an export), and the save is retried on the next change.
 * - Several tabs/windows: the store listens for the 'storage' event (on `window` when it uses
 *   localStorage, or on `options.events`) and reloads when another tab changed the profiles. Every change
 *   also re-reads the stored value first and reloads when it differs from what this tab last read or
 *   wrote, so a stale tab never overwrites newer data with its old snapshot. (Unsaved changes of a tab
 *   whose own writes were failing give way to the other tab's saved data.)
 * - Profiles handed out by list()/get()/update() are snapshots that must be treated as read-only; all
 *   changes go through update() (whose callback receives a private deep copy). list() returns the same
 *   array instance until something changes, so it can be used directly as a React external-store snapshot.
 * - lastProfileId() returns null when the remembered profile no longer exists.
 * - setMemoryBest keeps the best (highest) level; it never lowers a stored best.
 * - removeImportedSong also drops the song from the active songs (its progress is kept).
 * - addToRepertoire keeps the original completedAt when the song is already in the repertoire.
 * - exportProfile can include recordings (passed in by the caller — they live in IndexedDB, see
 *   profile/backup.ts); importProfile ignores them (profile/backup.ts restores them).
 * - Course progress (`lessons`, `courses`, `recap`) is normalised leniently: ids unknown to the course
 *   catalog are kept (the store never imports it), bad entries are dropped, and caps keep the newest
 *   (lessons 2000, courses 100, recap 2000, checks and step results 50). The course helpers validate
 *   `today` ('YYYY-MM-DD') and never write or notify when nothing would change.
 * - importProfile requires `id` and `name`; every other field is optional (filled with defaults like an
 *   older save) but must have the right type when present. Both the export envelope
 *   `{ app: 'piano-tutor', version: 1, profile }` and a bare profile object are accepted.
 * - Jam progress (`songProgress` entries whose id is a jam id, `jam-<progression>--<key>--<style>`) is
 *   capped at {@link MAX_JAM_PROGRESS} by {@link capJamProgress}, on every load/import (normalizeProfile)
 *   and after recordSession: active and repertoire jams are always kept, the rest newest first. Every
 *   other entry is untouched, and so are memoryBest and the sessions of dropped jams. Saves without jams
 *   (all older ones) load unchanged; there is no new Profile field and no storage version bump.
 * - Today's session (`today`, the stored daily plan — see practice/todaySession) is optional: saves
 *   without it load unchanged (the field stays absent). It is normalised leniently on load and import
 *   ({@link normalizeTodayPlan}): unusable items are dropped, and a plan without a valid date or without
 *   any usable item is dropped whole — it is only a suggestion and Home makes a new one. An import never
 *   fails over it. setTodayPlan keeps the plan already stored for that date (a plan is fixed for its day).
 */
import type {
  BackingTrack,
  CourseProgress,
  GuideLevel,
  KeyName,
  LessonInProgress,
  LessonRecord,
  NoteEvent,
  Recording,
  LightConfig,
  PracticeDay,
  Profile,
  ProfileSettings,
  RecapCardState,
  SessionStats,
  TouchGroup,
  TouchStats,
  SessionSummary,
  Song,
  SongProgress,
  SongStage,
  TodayItem,
  TodayItemKind,
  TodayPlan,
  TodayTarget,
  TrackMix,
  TrackSound,
} from '../core/types';
import { MAX_ACTIVE_SONGS } from '../core/types';
import { DEFAULT_LIGHT_CONFIG } from '../lights/drivers';
import { isExerciseSongId, isJamSongId } from '../core/songIds';
import { KEYS } from '../core/theory';
import { applySession, isMeaningfulSession, localDate as coachLocalDate, newSongProgress } from '../practice/coach';
import { answerCard, scheduleNew } from '../courses/recap';

export const STORAGE_KEY = 'pianoTutor.profiles.v1';
export const LAST_PROFILE_KEY = 'pianoTutor.lastProfile';
export const MAX_SESSIONS_KEPT = 200;
/** Most jam songProgress entries kept (see {@link capJamProgress}); active and repertoire jams don't count against dropping. */
export const MAX_JAM_PROGRESS = 60;

/** Backup key used when the stored profiles could not be read. */
export const CORRUPT_BACKUP_KEY = STORAGE_KEY + '.corrupt';
/** Persisted format version. */
export const STORAGE_VERSION = 1;
/** Export file header values. */
export const EXPORT_APP = 'piano-tutor';
export const EXPORT_VERSION = 1;
/** When a save fails, sessions older than the newest N lose their detail arrays and the save is retried. */
export const DETAILED_SESSIONS_KEPT_ON_FULL_STORAGE = 20;
/** Minimum accuracy for the chords of a session to count as "known". */
export const CHORDS_KNOWN_MIN_ACCURACY = 0.8;

export const DEFAULT_AVATAR = '🎹';
/** Colours given to new profiles in turn (when no colour is chosen). */
export const PROFILE_COLORS = ['#4f7cff', '#ff7a59', '#2bb673', '#b45cff', '#ffb020', '#e8467c', '#14a3b8'];

export function defaultSettings(): ProfileSettings {
  return {
    lights: { ...DEFAULT_LIGHT_CONFIG },
    keyboardLowest: 21,
    keyboardHighest: 108,
    monitorInput: false,
    backingVolume: 0.7,
    defaultGuideLevel: 0,
    sessionMinutes: 10,
  };
}

export interface KVStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Simple in-memory KVStorage (fallback when localStorage is unavailable; handy in tests). */
export class MemoryStorage implements KVStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/** Minimal shape of a 'storage' event (window's StorageEvent fits). */
export interface StorageEventLike {
  key: string | null;
}

/** Where 'storage' events come from (window, or a stand-in in tests). */
export interface StorageEventSource {
  addEventListener(type: 'storage', listener: (e: StorageEventLike) => void): void;
  removeEventListener(type: 'storage', listener: (e: StorageEventLike) => void): void;
}

export interface ProfileStoreOptions {
  /**
   * Source of cross-tab 'storage' events. Default: `window` when the store uses the real localStorage
   * (no `storage` argument), otherwise none. Pass null to disable.
   */
  events?: StorageEventSource | null;
}

function defaultEventSource(): StorageEventSource | null {
  const w = (globalThis as { window?: Partial<StorageEventSource> }).window;
  return w && typeof w.addEventListener === 'function' && typeof w.removeEventListener === 'function'
    ? (w as StorageEventSource)
    : null;
}

function defaultStorage(): KVStorage | null {
  try {
    const ls = (globalThis as { localStorage?: KVStorage }).localStorage;
    if (!ls) return null;
    const probe = '__pianoTutor_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return null;
  }
}

// ─── Small validation helpers ────────────────────────────────────────────────

type Rec = Record<string, unknown>;

function isRecord(x: unknown): x is Rec {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
function isFiniteNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}
function isStringArray(x: unknown): x is string[] {
  return Array.isArray(x) && x.every((s) => typeof s === 'string');
}
function str(x: unknown, fallback: string): string {
  return typeof x === 'string' ? x : fallback;
}
function num(x: unknown, fallback: number): number {
  return isFiniteNumber(x) ? x : fallback;
}
function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
function intIn(x: unknown, lo: number, hi: number, fallback: number): number {
  return isFiniteNumber(x) ? clamp(Math.round(x), lo, hi) : fallback;
}
function uniqueStrings(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const out: string[] = [];
  for (const s of x) if (typeof s === 'string' && s !== '' && !out.includes(s)) out.push(s);
  return out;
}
function round(x: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(x * f) / f;
}
function guideLevel(x: unknown, fallback: GuideLevel): GuideLevel {
  return isFiniteNumber(x) && Number.isInteger(x) && x >= 0 && x <= 4 ? (x as GuideLevel) : fallback;
}
const STAGES: readonly SongStage[] = ['chords', 'pattern', 'noLights', 'singer', 'done'];
function isStage(x: unknown): x is SongStage {
  return typeof x === 'string' && (STAGES as readonly string[]).includes(x);
}

function deepClone<T>(x: T): T {
  if (typeof structuredClone === 'function') return structuredClone(x);
  return JSON.parse(JSON.stringify(x)) as T;
}

function serialize(profiles: Profile[]): string {
  return JSON.stringify({ version: STORAGE_VERSION, profiles });
}

/**
 * Copies of the profiles with the detail arrays (timingErrorsMs, transition gaps) dropped from all but the
 * newest {@link DETAILED_SESSIONS_KEPT_ON_FULL_STORAGE} sessions. Null when there is nothing to trim.
 */
function compactProfiles(profiles: Profile[]): Profile[] | null {
  let changed = false;
  const out = profiles.map((p) => {
    const cut = p.sessions.length - DETAILED_SESSIONS_KEPT_ON_FULL_STORAGE;
    if (cut <= 0) return p;
    let touched = false;
    const sessions = p.sessions.map((s, i) => {
      if (i >= cut || (s.stats.timingErrorsMs.length === 0 && s.stats.transitions.length === 0)) return s;
      touched = true;
      return { ...s, stats: { ...s.stats, timingErrorsMs: [], transitions: [] } };
    });
    if (!touched) return p;
    changed = true;
    return { ...p, sessions };
  });
  return changed ? out : null;
}

/** Accuracy of a session's stats in [0, 1] (falls back to hits/total when `accuracy` is not finite). */
function accuracyOf(stats: SessionStats): number {
  if (isFiniteNumber(stats.accuracy)) return clamp(stats.accuracy, 0, 1);
  return stats.stepsTotal > 0 ? clamp(stats.stepsHit / stats.stepsTotal, 0, 1) : 0;
}

// ─── Normalisation ("migration": fill missing fields with defaults) ──────────

function normalizeLights(x: unknown): LightConfig {
  const d = DEFAULT_LIGHT_CONFIG;
  const r = isRecord(x) ? x : {};
  const lowest = intIn(r.lowest, 0, 127, d.lowest);
  const highest = intIn(r.highest, 0, 127, d.highest);
  const out: LightConfig = {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : d.enabled,
    channel: intIn(r.channel, 1, 16, d.channel),
    velocity: intIn(r.velocity, 1, 127, d.velocity),
    muteChannel: typeof r.muteChannel === 'boolean' ? r.muteChannel : d.muteChannel,
    lowest: Math.min(lowest, highest),
    highest: Math.max(lowest, highest),
    blinkMs: isFiniteNumber(r.blinkMs) && r.blinkMs > 0 ? r.blinkMs : d.blinkMs,
  };
  if (typeof r.outputId === 'string') out.outputId = r.outputId;
  else if (d.outputId !== undefined) out.outputId = d.outputId;
  return out;
}

function normalizeSettings(x: unknown): ProfileSettings {
  const d = defaultSettings();
  const r = isRecord(x) ? x : {};
  const lo = intIn(r.keyboardLowest, 0, 127, d.keyboardLowest);
  const hi = intIn(r.keyboardHighest, 0, 127, d.keyboardHighest);
  const out: ProfileSettings = {
    lights: normalizeLights(r.lights),
    keyboardLowest: Math.min(lo, hi),
    keyboardHighest: Math.max(lo, hi),
    monitorInput: typeof r.monitorInput === 'boolean' ? r.monitorInput : d.monitorInput,
    backingVolume: isFiniteNumber(r.backingVolume) ? clamp(r.backingVolume, 0, 1) : d.backingVolume,
    defaultGuideLevel: guideLevel(r.defaultGuideLevel, d.defaultGuideLevel),
    sessionMinutes: isFiniteNumber(r.sessionMinutes) && r.sessionMinutes > 0 ? r.sessionMinutes : d.sessionMinutes,
  };
  if (typeof r.midiInputId === 'string') out.midiInputId = r.midiInputId;
  if (typeof r.midiOutputId === 'string') out.midiOutputId = r.midiOutputId;
  if (r.pianoSound === 'recorded' || r.pianoSound === 'synth') out.pianoSound = r.pianoSound;
  // Words (Practice's karaoke line): absent = on; only a real true / false is kept.
  if (typeof r.showWords === 'boolean') out.showWords = r.showWords;
  // A real sustain pedal has been seen: only a real true is kept (absent = not yet).
  if (r.pedalSeen === true) out.pedalSeen = true;
  return out;
}

function normalizeSongProgress(songId: string, x: unknown, defaultGuide: GuideLevel): SongProgress {
  const base = newSongProgress(songId, defaultGuide);
  const r = isRecord(x) ? x : {};
  const history: SongProgress['transitionHistory'] = {};
  if (isRecord(r.transitionHistory)) {
    for (const [key, list] of Object.entries(r.transitionHistory)) {
      if (!Array.isArray(list)) continue;
      const entries = list
        .filter((h): h is Rec => isRecord(h) && typeof h.date === 'string' && isFiniteNumber(h.medianMs))
        .map((h) => ({ date: h.date as string, medianMs: h.medianMs as number }));
      if (entries.length > 0) history[key] = entries;
    }
  }
  const out: SongProgress = {
    songId,
    stage: isStage(r.stage) ? r.stage : base.stage,
    bestAccuracy: isFiniteNumber(r.bestAccuracy) ? clamp(r.bestAccuracy, 0, 1) : base.bestAccuracy,
    bestTempoFactor: isFiniteNumber(r.bestTempoFactor) && r.bestTempoFactor >= 0 ? r.bestTempoFactor : base.bestTempoFactor,
    tempoFactor: isFiniteNumber(r.tempoFactor) && r.tempoFactor > 0 ? r.tempoFactor : base.tempoFactor,
    guideLevel: guideLevel(r.guideLevel, base.guideLevel),
    transitionHistory: history,
    sessions: isFiniteNumber(r.sessions) && r.sessions >= 0 ? Math.floor(r.sessions) : base.sessions,
  };
  if (typeof r.lastPracticed === 'string') out.lastPracticed = r.lastPracticed;
  if (typeof r.styleId === 'string') out.styleId = r.styleId;
  const mix = normalizeMix(r.mix);
  if (mix) out.mix = mix;
  // Key: a known key name, never on a jam (its id fixes the key) or an exercise.
  if (typeof r.key === 'string' && (KEYS as string[]).includes(r.key) && !isJamSongId(songId) && !isExerciseSongId(songId)) {
    out.key = r.key as KeyName;
  }
  const transpose = normalizeTranspose(r.transpose);
  if (transpose !== undefined) out.transpose = transpose;
  return out;
}

/** Practice's Transpose range, in semitones either way. */
export const MAX_TRANSPOSE = 6;

/** A stored transpose as a whole number of semitones within ±MAX_TRANSPOSE; undefined for 0 or nonsense. */
export function normalizeTranspose(x: unknown): number | undefined {
  if (!isFiniteNumber(x)) return undefined;
  const n = clamp(Math.round(x), -MAX_TRANSPOSE, MAX_TRANSPOSE);
  return n === 0 ? undefined : n;
}

/**
 * The learner's band / singer volumes: only finite numbers are kept, clamped to 0–1 (0 = off). Undefined
 * when nothing usable is left, so `mix` stays absent and the stage defaults apply.
 */
function normalizeMix(x: unknown): TrackMix | undefined {
  if (!isRecord(x)) return undefined;
  const out: TrackMix = {};
  if (isFiniteNumber(x.backing)) out.backing = clamp(x.backing, 0, 1);
  if (isFiniteNumber(x.singer)) out.singer = clamp(x.singer, 0, 1);
  return out.backing !== undefined || out.singer !== undefined ? out : undefined;
}

function normalizeStats(x: unknown): SessionStats {
  const r = isRecord(x) ? x : {};
  const numbers = (v: unknown): number[] => (Array.isArray(v) ? v.filter(isFiniteNumber) : []);
  const stepsTotal = Math.max(0, Math.floor(num(r.stepsTotal, 0)));
  const stepsHit = Math.max(0, Math.floor(num(r.stepsHit, 0)));
  const transitions = Array.isArray(r.transitions)
    ? r.transitions
        .filter((t): t is Rec => isRecord(t) && typeof t.key === 'string')
        .map((t) => ({ key: t.key as string, gapsMs: numbers(t.gapsMs) }))
    : [];
  return {
    stepsTotal,
    stepsHit,
    wrongNotes: Math.max(0, Math.floor(num(r.wrongNotes, 0))),
    timingErrorsMs: numbers(r.timingErrorsMs),
    transitions,
    accuracy: isFiniteNumber(r.accuracy) ? clamp(r.accuracy, 0, 1) : stepsTotal > 0 ? clamp(stepsHit / stepsTotal, 0, 1) : 0,
    velocityStdDev: Math.max(0, num(r.velocityStdDev, 0)),
    durationMs: Math.max(0, num(r.durationMs, 0)),
    ...normalizeSoundStats(r),
  };
}

/** A whole number ≥ 0, or undefined. */
function count(v: unknown): number | undefined {
  return isFiniteNumber(v) && v >= 0 ? Math.floor(v) : undefined;
}

function normalizeTouchGroup(x: unknown): TouchGroup | undefined {
  if (!isRecord(x)) return undefined;
  const n = count(x.n);
  if (!isFiniteNumber(x.mean) || !isFiniteNumber(x.sd) || n === undefined || n < 1) return undefined;
  return { mean: clamp(x.mean, 0, 127), sd: Math.max(0, x.sd), n };
}

/**
 * How a session sounded (pedal, touch, note lengths). All three are optional: a session saved before
 * they existed has none and loads as it is, and a malformed one is dropped rather than repaired.
 */
function normalizeSoundStats(r: Rec): Pick<SessionStats, 'pedal' | 'touch' | 'length'> {
  const out: Pick<SessionStats, 'pedal' | 'touch' | 'length'> = {};
  if (isRecord(r.pedal)) {
    const p = r.pedal;
    const clean = count(p.clean);
    const blurred = count(p.blurred);
    const dry = count(p.dry);
    if (clean !== undefined && blurred !== undefined && dry !== undefined) {
      const blurredTransitions = Array.isArray(p.blurredTransitions)
        ? p.blurredTransitions
            .filter((t): t is Rec => isRecord(t) && typeof t.key === 'string' && count(t.count) !== undefined)
            .map((t) => ({ key: t.key as string, count: count(t.count) ?? 0 }))
        : [];
      out.pedal = { changes: clean + blurred + dry, clean, blurred, dry, blurredTransitions };
    }
  }
  if (isRecord(r.touch)) {
    const touch: TouchStats = {};
    for (const name of ['accent', 'other', 'left', 'right'] as const) {
      const g = normalizeTouchGroup(r.touch[name]);
      if (g) touch[name] = g;
    }
    if (Object.keys(touch).length > 0) out.touch = touch;
  }
  if (isRecord(r.length)) {
    const notes = count(r.length.notes);
    const held = count(r.length.held);
    const short = count(r.length.short);
    if (notes !== undefined && notes > 0 && held !== undefined && short !== undefined) {
      out.length = { notes, held: Math.min(held, notes), short: Math.min(short, notes) };
    }
  }
  return out;
}

function normalizeSession(x: unknown): SessionSummary | undefined {
  if (!isRecord(x) || typeof x.id !== 'string' || typeof x.songId !== 'string') return undefined;
  const out: SessionSummary = {
    id: x.id,
    songId: x.songId,
    styleId: str(x.styleId, ''),
    mode: x.mode === 'playalong' ? 'playalong' : 'wait',
    handsMode: x.handsMode === 'left' || x.handsMode === 'right' ? x.handsMode : 'both',
    tempoFactor: num(x.tempoFactor, 1),
    guideLevel: guideLevel(x.guideLevel, 0),
    startedAt: str(x.startedAt, ''),
    stats: normalizeStats(x.stats),
  };
  if (typeof x.recordingId === 'string') out.recordingId = x.recordingId;
  return out;
}

function normalizePracticeLog(x: unknown): PracticeDay[] {
  if (!Array.isArray(x)) return [];
  const byDate = new Map<string, PracticeDay>();
  for (const d of x) {
    if (!isRecord(d) || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
    const minutes = Math.max(0, num(d.minutes, 0));
    const sessions = Math.max(0, Math.floor(num(d.sessions, 0)));
    const prev = byDate.get(d.date);
    if (prev) byDate.set(d.date, { date: d.date, minutes: round(prev.minutes + minutes, 1), sessions: prev.sessions + sessions });
    else byDate.set(d.date, { date: d.date, minutes, sessions });
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * One stored note, rebuilt with exactly the NoteEvent fields (extra or undefined fields are not carried
 * into storage — backing tracks can hold tens of thousands of notes). Undefined when it can't be played:
 * midi must be an integer 0–127, beats > 0, startBeat >= 0, velocity 1–127. A missing hand becomes 'R'
 * (backing/singer notes are never split by hand, so it carries no meaning there).
 */
function normalizeNoteEvent(x: unknown): NoteEvent | undefined {
  if (!isRecord(x)) return undefined;
  const { midi, startBeat, beats, velocity } = x;
  if (!isFiniteNumber(midi) || !Number.isInteger(midi) || midi < 0 || midi > 127) return undefined;
  if (!isFiniteNumber(startBeat) || startBeat < 0) return undefined;
  if (!isFiniteNumber(beats) || beats <= 0) return undefined;
  if (!isFiniteNumber(velocity) || velocity < 1 || velocity > 127) return undefined;
  return { midi, startBeat, beats, hand: x.hand === 'L' ? 'L' : 'R', velocity };
}

const TRACK_SOUNDS: readonly TrackSound[] = ['piano', 'bass', 'pad', 'voice'];

/** A stored backing / singer track, or undefined when it is unusable or has no playable notes left. */
function normalizeBackingTrack(x: unknown): BackingTrack | undefined {
  if (!isRecord(x) || typeof x.name !== 'string' || !Array.isArray(x.notes)) return undefined;
  if (x.role !== 'backing' && x.role !== 'singer') return undefined;
  if (typeof x.sound !== 'string' || !(TRACK_SOUNDS as readonly string[]).includes(x.sound)) return undefined;
  const notes = x.notes.map(normalizeNoteEvent).filter((n): n is NoteEvent => n !== undefined);
  if (notes.length === 0) return undefined;
  return { name: x.name, role: x.role, sound: x.sound as TrackSound, notes };
}

/** The usable backing tracks of a song; undefined (so the field is omitted) when none are left. */
function normalizeBackingTracks(x: unknown): BackingTrack[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const tracks = x.map(normalizeBackingTrack).filter((t): t is BackingTrack => t !== undefined);
  return tracks.length > 0 ? tracks : undefined;
}

/** `song` with its backingTracks normalised (the field removed when none are usable). */
function withNormalizedBackingTracks<T extends Rec | Song>(song: T): T {
  if (!('backingTracks' in song)) return song; // older songs: unchanged
  const { backingTracks, ...rest } = song as Rec;
  const tracks = normalizeBackingTracks(backingTracks);
  return (tracks ? { ...rest, backingTracks: tracks } : rest) as T;
}

function normalizeSong(x: unknown): Song | undefined {
  // Imported songs are produced by midi/midiFile; only a light structural check is done here, except for
  // the backing tracks, which are checked note by note (the audio engine plays them without further checks).
  if (!isRecord(x) || typeof x.id !== 'string' || typeof x.title !== 'string') return undefined;
  if (!isRecord(x.chart) || !Array.isArray(x.chart.events)) return undefined;
  return { ...(withNormalizedBackingTracks(x) as unknown as Song), tags: isStringArray(x.tags) ? x.tags : [] };
}

function numberRecord(x: unknown, lo: number, hi: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(x)) return out;
  for (const [k, v] of Object.entries(x)) if (isFiniteNumber(v)) out[k] = clamp(v, lo, hi);
  return out;
}

// ─── Course progress (lenient: ids unknown to the course catalog are kept; the models ignore them) ───

/** Caps on stored course progress (about 90 lessons × 3 recap cards fit easily). */
export const MAX_LESSON_RECORDS = 2000;
export const MAX_COURSE_ENTRIES = 100;
export const MAX_RECAP_CARDS = 2000;
export const MAX_COURSE_CHECKS = 50;
export const MAX_STEP_RESULTS = 50;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isDateString(x: unknown): x is string {
  return typeof x === 'string' && DATE_RE.test(x);
}
/** Throws Error('Invalid date') unless `today` is a local 'YYYY-MM-DD' date. */
function requireDate(today: unknown): void {
  if (!isDateString(today)) throw new Error('Invalid date');
}
function requireId(x: unknown, what: string): void {
  if (typeof x !== 'string' || x === '') throw new Error(`Missing ${what}.`);
}
/** Object keys that are safe to copy into a plain record (a stored "__proto__" key is dropped). */
function usableKey(k: string): boolean {
  return k !== '' && k !== '__proto__';
}

/**
 * Keep at most `max` entries, dropping the oldest (by `dateOf`, YYYY-MM-DD strings) first. Survivors keep
 * their original order, so the result is stable and normalising twice gives the same value.
 */
function capByDate<T>(entries: [string, T][], max: number, dateOf: (v: T) => string): Record<string, T> {
  let kept = entries;
  if (entries.length > max) {
    const newestFirst = entries
      .map((e, i) => ({ i, d: dateOf(e[1]) }))
      .sort((a, b) => (a.d > b.d ? -1 : a.d < b.d ? 1 : a.i - b.i));
    const keep = new Set(newestFirst.slice(0, max).map((e) => e.i));
    kept = entries.filter((_, i) => keep.has(i));
  }
  const out: Record<string, T> = {};
  for (const [k, v] of kept) out[k] = v;
  return out;
}

function normalizeLessonRecord(v: unknown): LessonRecord | undefined {
  if (!isRecord(v) || !isDateString(v.done)) return undefined;
  const rec: LessonRecord = {
    done: v.done,
    score: round(clamp(num(v.score, 0), 0, 1), 2),
    attempts: intIn(v.attempts, 0, 100000, 0),
  };
  if (v.via === 'check' || v.via === 'screen') rec.via = v.via;
  return rec;
}

/** lessonId → LessonRecord. Entries without a valid `done` date are dropped; at most 2000 (oldest dropped). */
function normalizeLessons(x: unknown): Record<string, LessonRecord> {
  if (!isRecord(x)) return {};
  const entries: [string, LessonRecord][] = [];
  for (const [id, v] of Object.entries(x)) {
    const rec = usableKey(id) ? normalizeLessonRecord(v) : undefined;
    if (rec) entries.push([id, rec]);
  }
  return capByDate(entries, MAX_LESSON_RECORDS, (r) => r.done);
}

function normalizeLessonInProgress(v: unknown): LessonInProgress | undefined {
  if (!isRecord(v)) return undefined;
  if (typeof v.lessonId !== 'string' || v.lessonId === '' || typeof v.stepId !== 'string' || v.stepId === '') return undefined;
  const results: Record<string, number> = {};
  let n = 0;
  for (const [k, score] of Object.entries(numberRecord(v.results, 0, 1))) {
    if (!usableKey(k)) continue;
    if (n >= MAX_STEP_RESULTS) break;
    results[k] = score;
    n += 1;
  }
  const out: LessonInProgress = { lessonId: v.lessonId, stepId: v.stepId, results };
  if (v.screen === true) out.screen = true;
  return out;
}

function normalizeCourseProgress(v: unknown): CourseProgress | undefined {
  if (!isRecord(v)) return undefined;
  const started = isDateString(v.startedAt) ? v.startedAt : undefined;
  const active = isDateString(v.lastActive) ? v.lastActive : undefined;
  const startedAt = started ?? active ?? '1970-01-01';
  const checkEntries: [string, { passed: string; score: number }][] = [];
  if (isRecord(v.checks)) {
    for (const [unitId, c] of Object.entries(v.checks)) {
      if (!usableKey(unitId) || !isRecord(c) || !isDateString(c.passed)) continue;
      if (!isFiniteNumber(c.score) || c.score < 0 || c.score > 1) continue;
      checkEntries.push([unitId, { passed: c.passed, score: c.score }]);
    }
  }
  const out: CourseProgress = {
    startedAt,
    lastActive: active ?? startedAt,
    checks: capByDate(checkEntries, MAX_COURSE_CHECKS, (c) => c.passed),
  };
  if (typeof v.placement === 'string' && v.placement !== '') out.placement = v.placement;
  const current = normalizeLessonInProgress(v.current);
  if (current) out.current = current;
  return out;
}

/** courseId → CourseProgress. Non-record entries are dropped; at most 100 (least recently active dropped). */
function normalizeCourses(x: unknown): Record<string, CourseProgress> {
  if (!isRecord(x)) return {};
  const entries: [string, CourseProgress][] = [];
  for (const [id, v] of Object.entries(x)) {
    const c = usableKey(id) ? normalizeCourseProgress(v) : undefined;
    if (c) entries.push([id, c]);
  }
  return capByDate(entries, MAX_COURSE_ENTRIES, (c) => c.lastActive);
}

function normalizeRecapCard(v: unknown): RecapCardState | undefined {
  if (!isRecord(v) || !isDateString(v.due)) return undefined;
  const out: RecapCardState = {
    box: intIn(v.box, 1, 5, 1),
    due: v.due,
    lapses: intIn(v.lapses, 0, Number.MAX_SAFE_INTEGER, 0),
    reviews: intIn(v.reviews, 0, Number.MAX_SAFE_INTEGER, 0),
  };
  if (isDateString(v.lastSeen)) out.lastSeen = v.lastSeen;
  return out;
}

/** `${lessonId}:${cardId}` → RecapCardState. Keys need a ':'; a bad `due` drops the card; at most 2000. */
function normalizeRecap(x: unknown): Record<string, RecapCardState> {
  if (!isRecord(x)) return {};
  const entries: [string, RecapCardState][] = [];
  for (const [key, v] of Object.entries(x)) {
    const card = usableKey(key) && key.includes(':') ? normalizeRecapCard(v) : undefined;
    if (card) entries.push([key, card]);
  }
  return capByDate(entries, MAX_RECAP_CARDS, (c) => c.lastSeen ?? c.due);
}

// ─── Today's session (the stored daily plan) ────────────────────────────────

export const MAX_TODAY_MINUTES = 240;
const TODAY_KINDS: readonly TodayItemKind[] = ['warmup', 'new', 'song', 'high'];

function normalizeTodayTarget(v: unknown): TodayTarget | undefined {
  if (!isRecord(v)) return undefined;
  const id = (x: unknown): x is string => typeof x === 'string' && x !== '';
  switch (v.name) {
    case 'recap': return { name: 'recap' };
    case 'memory': return id(v.songId) ? { name: 'memory', songId: v.songId } : undefined;
    case 'practice': return id(v.songId) ? { name: 'practice', songId: v.songId } : undefined;
    case 'lesson': return id(v.courseId) && id(v.lessonId) ? { name: 'lesson', courseId: v.courseId, lessonId: v.lessonId } : undefined;
    default: return undefined;
  }
}

function normalizeTodayItem(v: unknown): TodayItem | undefined {
  if (!isRecord(v)) return undefined;
  const kind = TODAY_KINDS.find((k) => k === v.kind);
  const target = normalizeTodayTarget(v.target);
  if (!kind || !target || typeof v.title !== 'string' || v.title.trim() === '') return undefined;
  if (!isFiniteNumber(v.minutes) || v.minutes <= 0) return undefined;
  // An item's id is its kind (one item per kind), whatever the stored id says.
  const item: TodayItem = {
    id: kind,
    kind,
    title: v.title,
    why: str(v.why, ''),
    minutes: clamp(Math.round(v.minutes), 1, MAX_TODAY_MINUTES),
    target,
  };
  if (typeof v.from === 'string') item.from = v.from;
  return item;
}

/**
 * The stored daily plan, or undefined when it can't be used: not an object, no valid date, or no usable
 * item. Items are kept in slot order (warm up, new, song, end on a high), one per kind (the first wins);
 * `done` keeps only ids of the plan's own items.
 */
export function normalizeTodayPlan(x: unknown): TodayPlan | undefined {
  if (!isRecord(x) || !isDateString(x.date) || !Array.isArray(x.items)) return undefined;
  const byKind = new Map<TodayItemKind, TodayItem>();
  for (const raw of x.items) {
    const item = normalizeTodayItem(raw);
    if (item && !byKind.has(item.kind)) byKind.set(item.kind, item);
  }
  const items = TODAY_KINDS.map((k) => byKind.get(k)).filter((i): i is TodayItem => i !== undefined);
  if (items.length === 0) return undefined;
  const ids = new Set<string>(items.map((i) => i.id));
  const plan: TodayPlan = { date: x.date, items, done: uniqueStrings(x.done).filter((id) => ids.has(id)) };
  if (x.first === true) plan.first = true;
  return plan;
}

// Pure course-progress changes used by the ProfileStore helpers: each returns the changed profile, or null
// when nothing would change (so the helper can skip the write and the notification).

function touchedCourse(prev: CourseProgress | undefined, today: string): CourseProgress {
  return prev ? { ...prev, lastActive: today } : { startedAt: today, lastActive: today, checks: {} };
}

function withoutCurrent(c: CourseProgress): CourseProgress {
  const { current: _dropped, ...rest } = c;
  void _dropped;
  return rest;
}

/** Structural equality of plain JSON values (key order ignored). */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => jsonEqual(v, b[i]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && jsonEqual(a[k], b[k]));
}

function sameCourse(a: CourseProgress | undefined, b: CourseProgress): boolean {
  return a !== undefined && jsonEqual(a, b);
}

/** Recap with `keys` scheduled (box `box`) where absent; null when every key is already scheduled. */
function scheduleAbsent(
  recap: Record<string, RecapCardState>,
  keys: readonly string[],
  today: string,
  box: number,
): Record<string, RecapCardState> | null {
  let out: Record<string, RecapCardState> | null = null;
  for (const key of keys) {
    if (typeof key !== 'string' || !usableKey(key) || !key.includes(':')) continue;
    if (Object.prototype.hasOwnProperty.call(out ?? recap, key)) continue;
    out = out ?? { ...recap };
    out[key] = scheduleNew(today, box);
  }
  return out;
}

function scoreIn01(score: unknown): number {
  if (!isFiniteNumber(score)) throw new Error('Score must be a number.');
  return clamp(score, 0, 1);
}
function score2dp(score: unknown): number {
  return round(scoreIn01(score), 2);
}

/** lastPracticed as a sortable time; missing or unparsable = oldest. */
function practicedTime(p: SongProgress): number {
  const t = p.lastPracticed !== undefined ? Date.parse(p.lastPracticed) : NaN;
  return Number.isNaN(t) ? -Infinity : t;
}

/**
 * Keep songProgress bounded: every non-jam entry is kept; jam entries (isJamSongId) whose id is active
 * or in the repertoire are always kept; the rest are kept newest-first by lastPracticed (missing = oldest,
 * ties by id) until the jam total reaches `max`. Returns the same object when nothing is dropped.
 */
export function capJamProgress(p: Profile, max = MAX_JAM_PROGRESS): Profile {
  const jamIds = Object.keys(p.songProgress).filter(isJamSongId);
  if (jamIds.length <= max) return p;
  const protectedIds = new Set<string>([...p.activeSongIds, ...p.repertoire.map((r) => r.songId)]);
  const kept = new Set(jamIds.filter((id) => protectedIds.has(id)));
  const rest = jamIds
    .filter((id) => !protectedIds.has(id))
    .map((id) => ({ id, t: practicedTime(p.songProgress[id]) }))
    .sort((a, b) => (a.t !== b.t ? (a.t > b.t ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const { id } of rest) {
    if (kept.size >= max) break;
    kept.add(id);
  }
  if (kept.size === jamIds.length) return p;
  const songProgress: Record<string, SongProgress> = {};
  for (const [id, progress] of Object.entries(p.songProgress)) {
    if (!isJamSongId(id) || kept.has(id)) songProgress[id] = progress;
  }
  return { ...p, songProgress };
}

/**
 * Turn any stored/imported value into a complete Profile, filling defaults for missing or invalid fields.
 * Returns undefined when the value can't be a profile at all (not an object or no usable id).
 */
export function normalizeProfile(x: unknown): Profile | undefined {
  if (!isRecord(x) || typeof x.id !== 'string' || x.id.trim() === '') return undefined;
  const settings = normalizeSettings(x.settings);

  const repertoire: Profile['repertoire'] = [];
  if (Array.isArray(x.repertoire)) {
    for (const r of x.repertoire) {
      if (!isRecord(r) || typeof r.songId !== 'string' || r.songId === '') continue;
      if (repertoire.some((e) => e.songId === r.songId)) continue;
      repertoire.push({ songId: r.songId, completedAt: str(r.completedAt, '') });
    }
  }

  const songProgress: Record<string, SongProgress> = {};
  if (isRecord(x.songProgress)) {
    for (const [songId, p] of Object.entries(x.songProgress)) {
      if (!isRecord(p)) continue;
      songProgress[songId] = normalizeSongProgress(songId, p, settings.defaultGuideLevel);
    }
  }

  const sessions = Array.isArray(x.sessions)
    ? x.sessions.map(normalizeSession).filter((s): s is SessionSummary => s !== undefined).slice(-MAX_SESSIONS_KEPT)
    : [];

  const importedSongs: Song[] = [];
  if (Array.isArray(x.importedSongs)) {
    for (const s of x.importedSongs) {
      const song = normalizeSong(s);
      if (song && !importedSongs.some((e) => e.id === song.id)) importedSongs.push(song);
    }
  }

  const memoryBest: Record<string, number> = {};
  if (isRecord(x.memoryBest)) for (const [k, v] of Object.entries(x.memoryBest)) if (isFiniteNumber(v)) memoryBest[k] = v;

  const name = typeof x.name === 'string' && x.name.trim() !== '' ? x.name.trim() : 'Player';
  const today = normalizeTodayPlan(x.today);
  return capJamProgress({
    id: x.id,
    name,
    avatar: typeof x.avatar === 'string' && x.avatar !== '' ? x.avatar : DEFAULT_AVATAR,
    color: typeof x.color === 'string' && x.color !== '' ? x.color : PROFILE_COLORS[0],
    createdAt: typeof x.createdAt === 'string' && x.createdAt !== '' ? x.createdAt : new Date().toISOString(),
    settings,
    // Exercise songs (learning path 'path-<step>', course lessons 'course-<lesson>--<step>') never hold an
    // active-song slot (older versions could add path songs).
    activeSongIds: uniqueStrings(x.activeSongIds).filter((s) => !isExerciseSongId(s)).slice(0, MAX_ACTIVE_SONGS),
    repertoire,
    songProgress,
    patternMastery: numberRecord(x.patternMastery, 0, 1),
    chordsKnown: uniqueStrings(x.chordsKnown),
    pathCompleted: uniqueStrings(x.pathCompleted),
    colourTechniquesTried: uniqueStrings(x.colourTechniquesTried),
    practiceLog: normalizePracticeLog(x.practiceLog),
    sessions,
    importedSongs,
    memoryBest,
    lessons: normalizeLessons(x.lessons),
    courses: normalizeCourses(x.courses),
    recap: normalizeRecap(x.recap),
    // Absent on older saves; a corrupt one is dropped (Home makes a new plan).
    ...(today ? { today } : {}),
  });
}

/** Strict type checks for an imported profile (throws a friendly Error on the first problem). */
function validateImported(p: unknown): void {
  const fail = (msg: string): never => {
    throw new Error(`Invalid profile file: ${msg}`);
  };
  if (!isRecord(p)) fail('the profile is missing.');
  const r = p as Rec;
  if (typeof r.id !== 'string' || r.id.trim() === '') fail('"id" must be a non-empty string.');
  if (typeof r.name !== 'string' || r.name.trim() === '') fail('"name" must be a non-empty string.');

  const optional = (key: string, ok: (v: unknown) => boolean, what: string): void => {
    if (r[key] !== undefined && !ok(r[key])) fail(`"${key}" must be ${what}.`);
  };
  const isRecordOf = (check: (v: unknown) => boolean) => (v: unknown) => isRecord(v) && Object.values(v).every(check);
  const isArrayOf = (check: (v: unknown) => boolean) => (v: unknown) => Array.isArray(v) && v.every(check);

  optional('avatar', (v) => typeof v === 'string', 'a string');
  optional('color', (v) => typeof v === 'string', 'a string');
  optional('createdAt', (v) => typeof v === 'string', 'a date string');
  optional('settings', isRecord, 'an object');
  if (isRecord(r.settings) && r.settings.lights !== undefined && !isRecord(r.settings.lights)) {
    fail('"settings.lights" must be an object.');
  }
  optional('activeSongIds', isStringArray, 'a list of song ids');
  optional('repertoire', isArrayOf((e) => isRecord(e) && typeof e.songId === 'string'), 'a list of { songId, completedAt }');
  optional('songProgress', isRecordOf(isRecord), 'an object of song progress entries');
  optional('patternMastery', isRecordOf(isFiniteNumber), 'an object of numbers');
  optional('chordsKnown', isStringArray, 'a list of chord symbols');
  optional('pathCompleted', isStringArray, 'a list of step ids');
  optional('colourTechniquesTried', isStringArray, 'a list of technique ids');
  optional('practiceLog', isArrayOf((d) => isRecord(d) && typeof d.date === 'string'), 'a list of practice days');
  optional(
    'sessions',
    isArrayOf((s) => isRecord(s) && typeof s.id === 'string' && typeof s.songId === 'string'),
    'a list of session summaries',
  );
  optional(
    'importedSongs',
    isArrayOf((s) => normalizeSong(s) !== undefined),
    'a list of songs (each with id, title and chart)',
  );
  optional('memoryBest', isRecordOf(isFiniteNumber), 'an object of numbers');
  optional('lessons', isRecord, 'an object');
  optional('courses', isRecord, 'an object');
  optional('recap', isRecord, 'an object');
}

// ─── The store ───────────────────────────────────────────────────────────────

export class ProfileStore {
  private storage: KVStorage;
  private memoryOnly: boolean;
  private profiles: Profile[] = [];
  private lastId: string | null = null;
  private readonly listeners = new Set<() => void>();
  /** The stored profiles value as this tab last read or wrote it (to spot changes by other tabs). */
  private lastRaw: string | null = null;
  /** Unreadable stored value whose backup could not be written yet (STORAGE_KEY must not be overwritten). */
  private unbackedCorruptRaw: string | null = null;
  private readonly events: StorageEventSource | null;
  private readonly onStorage = (e: StorageEventLike): void => {
    if (e.key === null || e.key === STORAGE_KEY) {
      if (this.syncFromStorage()) this.notify();
    } else if (e.key === LAST_PROFILE_KEY) {
      const last = this.read(LAST_PROFILE_KEY);
      this.lastId = last !== null && last !== '' ? last : null;
    }
  };
  /** The most recent failed write (null after a successful one). */
  lastSaveError: Error | null = null;
  /**
   * True when unreadable data was found in storage during this session. Its copy is under
   * {@link corruptBackupKey} (null if the copy could not be written — then the original is left alone).
   */
  recoveredFromCorruption = false;
  /** Storage key holding the copy of unreadable data (CORRUPT_BACKUP_KEY, or a timestamped variant). */
  corruptBackupKey: string | null = null;

  /** storage default: window.localStorage (or an in-memory fallback). */
  constructor(storage?: KVStorage, options: ProfileStoreOptions = {}) {
    const s = storage ?? defaultStorage();
    this.memoryOnly = s === null;
    this.storage = s ?? new MemoryStorage();
    this.load();
    const events = options.events !== undefined ? options.events : storage === undefined && s !== null ? defaultEventSource() : null;
    this.events = events;
    events?.addEventListener('storage', this.onStorage);
  }

  /** Stop listening for other tabs' changes. */
  dispose(): void {
    this.events?.removeEventListener('storage', this.onStorage);
  }

  /** True while changes actually reach durable storage. */
  get persistent(): boolean {
    return !this.memoryOnly && this.lastSaveError === null && this.unbackedCorruptRaw === null;
  }

  /** True when the store runs in memory only (storage unavailable) — nothing is saved at all. */
  get memoryOnlyMode(): boolean {
    return this.memoryOnly;
  }

  /** Re-read storage (e.g. after another tab changed it) and notify subscribers. */
  reload(): void {
    this.load();
    this.notify();
  }

  /**
   * Reload only when the stored profiles differ from what this tab last read or wrote (another tab saved).
   * Returns true (and notifies) when something was reloaded.
   */
  refresh(): boolean {
    const changed = this.syncFromStorage();
    if (changed) this.notify();
    return changed;
  }

  /** The text of the unreadable-data backup, if one was kept (for a "download it" offer). */
  readCorruptBackup(): string | null {
    if (this.corruptBackupKey === null) return this.unbackedCorruptRaw;
    return this.read(this.corruptBackupKey) ?? this.unbackedCorruptRaw;
  }

  list(): Profile[] {
    return this.profiles;
  }

  get(id: string): Profile | undefined {
    return this.profiles.find((p) => p.id === id);
  }

  create(name: string, avatar?: string, color?: string): Profile {
    const trimmed = (name ?? '').trim();
    if (trimmed === '') throw new Error('Please enter a name for the new profile.');
    this.syncFromStorage();
    const profile = normalizeProfile({
      id: newId('profile'),
      name: trimmed,
      avatar: avatar && avatar.trim() !== '' ? avatar.trim() : DEFAULT_AVATAR,
      color: color && color.trim() !== '' ? color.trim() : PROFILE_COLORS[this.profiles.length % PROFILE_COLORS.length],
      createdAt: new Date().toISOString(),
      settings: defaultSettings(),
    }) as Profile;
    this.profiles = [...this.profiles, profile];
    this.save();
    this.notify();
    return profile;
  }

  /** Immutable update; persists and notifies. Throws if not found. */
  update(id: string, fn: (p: Profile) => Profile): Profile {
    return this.updateProfile(id, fn, null);
  }

  /**
   * update(), but when saving worked before and this change does not fit (quota), the change is taken
   * back — the in-memory profiles return to what storage still holds, so every later save keeps
   * working — and a StorageFullError with `fullMessage` is thrown. With `fullMessage` null this is
   * plain update() (a failed write keeps the change in memory and sets lastSaveError).
   */
  private updateProfile(id: string, fn: (p: Profile) => Profile, fullMessage: string | null): Profile {
    this.syncFromStorage();
    const index = this.profiles.findIndex((p) => p.id === id);
    if (index < 0) throw new Error(`Profile not found: ${id}`);
    const result = fn(deepClone(this.profiles[index]));
    if (!isRecord(result)) throw new Error('Profile update must return a profile.');
    // The id is the identity of the profile; an update can't change it.
    const next: Profile = result.id === id ? result : { ...result, id };
    const profiles = [...this.profiles];
    profiles[index] = next;
    this.commit(profiles, fullMessage);
    return next;
  }

  /** Make `profiles` current and save; all-or-nothing when `fullMessage` is set (see updateProfile). */
  private commit(profiles: Profile[], fullMessage: string | null): void {
    const before = this.profiles;
    const wasSaving = this.persistent;
    this.profiles = profiles;
    this.save();
    if (fullMessage !== null && wasSaving && !this.persistent) {
      // The write threw, so storage still holds `before` (and lastRaw still matches it).
      const cause = this.lastSaveError;
      this.profiles = before;
      this.lastSaveError = null;
      throw new StorageFullError(fullMessage, cause);
    }
    this.notify();
  }

  remove(id: string): void {
    this.syncFromStorage();
    if (!this.profiles.some((p) => p.id === id)) return;
    this.profiles = this.profiles.filter((p) => p.id !== id);
    this.save();
    if (this.lastId === id) this.writeLastId(null);
    this.notify();
  }

  rename(id: string, name: string): Profile {
    const trimmed = (name ?? '').trim();
    if (trimmed === '') throw new Error('A profile needs a name.');
    return this.update(id, (p) => ({ ...p, name: trimmed }));
  }

  lastProfileId(): string | null {
    return this.lastId !== null && this.get(this.lastId) ? this.lastId : null;
  }

  setLastProfileId(id: string | null): void {
    if (id === this.lastId) return;
    this.writeLastId(id);
    this.notify();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  /** Max 3 active songs; adding a 4th throws an Error with a friendly message. */
  setActiveSongs(id: string, songIds: string[]): Profile {
    const unique = uniqueStrings(songIds).filter((s) => !isExerciseSongId(s));
    if (unique.length > MAX_ACTIVE_SONGS) throw new Error(tooManySongsMessage());
    return this.update(id, (p) => ({ ...p, activeSongIds: unique }));
  }

  addActiveSong(id: string, songId: string): Profile {
    const p = this.require(id);
    if (p.activeSongIds.includes(songId) || isExerciseSongId(songId)) return p; // exercise songs: see normalise
    if (p.activeSongIds.length >= MAX_ACTIVE_SONGS) throw new Error(tooManySongsMessage());
    return this.update(id, (q) => ({ ...q, activeSongIds: [...q.activeSongIds, songId] }));
  }

  removeActiveSong(id: string, songId: string): Profile {
    const p = this.require(id);
    if (!p.activeSongIds.includes(songId)) return p;
    return this.update(id, (q) => ({ ...q, activeSongIds: q.activeSongIds.filter((s) => s !== songId) }));
  }

  /** Moves a song from active to repertoire (if active), stamping completedAt. */
  addToRepertoire(id: string, songId: string, when?: Date): Profile {
    const completedAt = (when ?? new Date()).toISOString();
    return this.update(id, (p) => ({
      ...p,
      activeSongIds: p.activeSongIds.filter((s) => s !== songId),
      repertoire: p.repertoire.some((r) => r.songId === songId) ? p.repertoire : [...p.repertoire, { songId, completedAt }],
    }));
  }

  /**
   * Adds (or replaces, by id) an imported song. Its backing tracks are normalised as on load (same values,
   * only the NoteEvent fields, invalid notes and empty tracks dropped), so what is saved is what loads back.
   */
  addImportedSong(id: string, song: Song): Profile {
    const stored = withNormalizedBackingTracks(deepClone(song));
    return this.updateProfile(
      id,
      (p) => {
        const i = p.importedSongs.findIndex((s) => s.id === song.id);
        const importedSongs = [...p.importedSongs];
        if (i >= 0) importedSongs[i] = deepClone(stored);
        else importedSongs.push(deepClone(stored));
        return { ...p, importedSongs };
      },
      SONG_TOO_BIG,
    );
  }

  removeImportedSong(id: string, songId: string): Profile {
    return this.update(id, (p) => ({
      ...p,
      importedSongs: p.importedSongs.filter((s) => s.id !== songId),
      activeSongIds: p.activeSongIds.filter((s) => s !== songId),
    }));
  }

  /**
   * Record a finished session: append summary (cap MAX_SESSIONS_KEPT), update practiceLog for the local
   * date (minutes += durationMs/60000 rounded to 0.1, sessions += 1), apply practice/coach.applySession
   * to songProgress (create via newSongProgress if missing), patternMastery[styleId] = max(old, accuracy
   * weighted by tempo), and add `chordsPlayed` symbols to chordsKnown if accuracy ≥ 0.8.
   *
   * Details: the practice day is the local date of summary.startedAt (today if unparsable). The coach gets
   * this song's earlier session accuracies for the guide fade. "Accuracy weighted by tempo" =
   * accuracy × min(1, tempoFactor), rounded to 3 decimals. Sessions without attempted steps
   * (stepsTotal 0) don't change mastery or chordsKnown; sessions that are not meaningful
   * (practice/coach.isMeaningfulSession, e.g. one chord then Stop) don't change mastery and aren't used
   * for the guide fade. The result goes through {@link capJamProgress}.
   */
  recordSession(id: string, summary: SessionSummary, chordsPlayed: string[]): Profile {
    return this.update(id, (p) => {
      const stats = summary.stats;
      const attempted = stats.stepsTotal > 0;
      const meaningful = isMeaningfulSession(stats);
      const acc = accuracyOf(stats);

      const sessions = [...p.sessions, deepClone(summary)].slice(-MAX_SESSIONS_KEPT);

      const started = new Date(summary.startedAt);
      const date = localDate(Number.isNaN(started.getTime()) ? new Date() : started);
      const addMinutes = round(Math.max(0, num(stats.durationMs, 0)) / 60000, 1);
      const practiceLog = [...p.practiceLog];
      const dayIndex = practiceLog.findIndex((d) => d.date === date);
      if (dayIndex >= 0) {
        const d = practiceLog[dayIndex];
        practiceLog[dayIndex] = { date, minutes: round(d.minutes + addMinutes, 1), sessions: d.sessions + 1 };
      } else {
        practiceLog.push({ date, minutes: addMinutes, sessions: 1 });
        practiceLog.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      }

      const previousAccuracies = p.sessions
        .filter((s) => s.songId === summary.songId && s.stats.stepsTotal > 0 && isMeaningfulSession(s.stats))
        .map((s) => accuracyOf(s.stats));
      const progress = p.songProgress[summary.songId] ?? newSongProgress(summary.songId, p.settings.defaultGuideLevel);
      const songProgress = { ...p.songProgress, [summary.songId]: applySession(progress, summary, previousAccuracies) };

      let patternMastery = p.patternMastery;
      if (attempted && meaningful && summary.styleId) {
        const tempo = isFiniteNumber(summary.tempoFactor) ? clamp(summary.tempoFactor, 0, 1) : 0;
        const weighted = round(acc * tempo, 3);
        const old = patternMastery[summary.styleId] ?? 0;
        patternMastery = { ...patternMastery, [summary.styleId]: Math.max(old, weighted) };
      }

      let chordsKnown = p.chordsKnown;
      if (attempted && acc >= CHORDS_KNOWN_MIN_ACCURACY - 1e-9) {
        chordsKnown = [...chordsKnown];
        for (const c of chordsPlayed) {
          const sym = typeof c === 'string' ? c.trim() : '';
          if (sym !== '' && !chordsKnown.includes(sym)) chordsKnown.push(sym);
        }
      }

      // Jam combos are songs too, so their progress is capped (MAX_JAM_PROGRESS).
      return capJamProgress({ ...p, sessions, practiceLog, songProgress, patternMastery, chordsKnown });
    });
  }

  completePathStep(id: string, stepId: string): Profile {
    const p = this.require(id);
    if (p.pathCompleted.includes(stepId)) return p;
    return this.update(id, (q) => ({ ...q, pathCompleted: [...q.pathCompleted, stepId] }));
  }

  markColourTried(id: string, techniqueId: string): Profile {
    const p = this.require(id);
    if (p.colourTechniquesTried.includes(techniqueId)) return p;
    return this.update(id, (q) => ({ ...q, colourTechniquesTried: [...q.colourTechniquesTried, techniqueId] }));
  }

  /** Keeps the best level reached in the memory game for a song (never lowers it). */
  setMemoryBest(id: string, songId: string, level: number): Profile {
    const p = this.require(id);
    if (!isFiniteNumber(level)) throw new Error('Memory game level must be a number.');
    const old = p.memoryBest[songId];
    if (old !== undefined && old >= level) return p;
    return this.update(id, (q) => ({ ...q, memoryBest: { ...q.memoryBest, [songId]: level } }));
  }

  // ─── Courses (progress only; content lives in src/courses — the store never imports the catalog) ───
  // Every helper validates `today` (local 'YYYY-MM-DD', else Error('Invalid date')), makes at most one
  // update(), and returns the stored profile WITHOUT writing or notifying when nothing would change.

  /** Run a pure change: no write when it returns null for the current profile. */
  private changeCourses(id: string, change: (p: Profile) => Profile | null): Profile {
    const p = this.require(id);
    if (change(p) === null) return p;
    return this.update(id, (q) => change(q) ?? q);
  }

  /** Creates the course entry if missing; otherwise sets lastActive = today (no-op when already today). */
  startCourse(id: string, courseId: string, today: string): Profile {
    requireDate(today);
    requireId(courseId, 'course id');
    return this.changeCourses(id, (p) => {
      const prev = p.courses[courseId];
      if (prev && prev.lastActive === today) return null;
      return { ...p, courses: { ...p.courses, [courseId]: touchedCourse(prev, today) } };
    });
  }

  /** The lesson to start the course at (null clears it). Creates the course entry when setting one. */
  setCoursePlacement(id: string, courseId: string, lessonId: string | null, today: string): Profile {
    requireDate(today);
    requireId(courseId, 'course id');
    if (lessonId !== null) requireId(lessonId, 'lesson id');
    return this.changeCourses(id, (p) => {
      const prev = p.courses[courseId];
      if (!prev && lessonId === null) return null;
      const next = touchedCourse(prev, today);
      if (lessonId === null) delete next.placement;
      else next.placement = lessonId;
      if (sameCourse(prev, next)) return null;
      return { ...p, courses: { ...p.courses, [courseId]: next } };
    });
  }

  /**
   * Remember where the learner is in a lesson (one lesson in progress per course), optionally with a step
   * result. Same lesson: stepId moves, results merge keeping the best score; another lesson replaces
   * `current`. `result.screen` marks the lesson as passed with on-screen keys. Creates the course entry
   * and sets lastActive = today. No write when the step, the result (not better) and lastActive are
   * unchanged, so calling it on every render is safe.
   */
  saveLessonStep(
    id: string,
    courseId: string,
    lessonId: string,
    stepId: string,
    today: string,
    result?: { stepId: string; score: number; screen?: boolean },
  ): Profile {
    requireDate(today);
    requireId(courseId, 'course id');
    requireId(lessonId, 'lesson id');
    requireId(stepId, 'step id');
    if (result) requireId(result.stepId, 'step id');
    const score = result ? scoreIn01(result.score) : 0;
    return this.changeCourses(id, (p) => {
      const prev = p.courses[courseId];
      const cur = prev?.current;
      const same = cur !== undefined && cur.lessonId === lessonId;
      const results: Record<string, number> = same ? { ...cur.results } : {};
      if (result) {
        const old = results[result.stepId];
        results[result.stepId] = old === undefined ? score : Math.max(old, score);
      }
      const current: LessonInProgress = { lessonId, stepId, results };
      if ((same && cur.screen) || result?.screen) current.screen = true;
      const next: CourseProgress = { ...touchedCourse(prev, today), current };
      if (sameCourse(prev, next)) return null;
      return { ...p, courses: { ...p.courses, [courseId]: next } };
    });
  }

  /**
   * A lesson finished. Normally: done = today, score = best so far, attempts + 1, `via` = opts.via
   * (absent drops an older via). With via 'check' (tested out): an existing record is left unchanged,
   * otherwise {done: today, score, attempts: 0, via: 'check'}. Clears the course's `current` when it is
   * this lesson, touches the course, and schedules the lesson's recap cards that are not scheduled yet
   * (box opts.box, default 2 for via 'check', else 1).
   */
  completeLesson(
    id: string,
    courseId: string,
    lessonId: string,
    score: number,
    today: string,
    cardKeys: readonly string[],
    opts?: { via?: 'check' | 'screen'; box?: 1 | 2 },
  ): Profile {
    requireDate(today);
    requireId(courseId, 'course id');
    requireId(lessonId, 'lesson id');
    const s = score2dp(score);
    const via = opts?.via;
    const box = opts?.box ?? (via === 'check' ? 2 : 1);
    return this.changeCourses(id, (p) => {
      const old = p.lessons[lessonId];
      let lessons = p.lessons;
      if (via === 'check') {
        if (!old) lessons = { ...p.lessons, [lessonId]: { done: today, score: s, attempts: 0, via: 'check' } };
      } else {
        const rec: LessonRecord = { done: today, score: Math.max(old?.score ?? 0, s), attempts: (old?.attempts ?? 0) + 1 };
        if (via) rec.via = via;
        lessons = { ...p.lessons, [lessonId]: rec };
      }
      const prev = p.courses[courseId];
      let course = touchedCourse(prev, today);
      if (course.current?.lessonId === lessonId) course = withoutCurrent(course);
      const recap = scheduleAbsent(p.recap, cardKeys, today, box);
      if (lessons === p.lessons && recap === null && sameCourse(prev, course)) return null;
      return { ...p, lessons, courses: { ...p.courses, [courseId]: course }, recap: recap ?? p.recap };
    });
  }

  /**
   * A unit Check was passed: checks[unitId] = {passed: today, score}; each listed lesson without a record
   * becomes {done: today, score, attempts: 0, via: 'check'}; the listed lessons' recap cards that are not
   * scheduled yet go in box 2; placement is set (or cleared when null). Clears `current` when it is one of
   * the listed lessons (as completeLesson does).
   */
  passUnitCheck(
    id: string,
    courseId: string,
    unitId: string,
    score: number,
    today: string,
    lessons: readonly { lessonId: string; cardKeys: readonly string[] }[],
    placement: string | null,
  ): Profile {
    requireDate(today);
    requireId(courseId, 'course id');
    requireId(unitId, 'unit id');
    const s = score2dp(score);
    return this.changeCourses(id, (p) => {
      const records = { ...p.lessons };
      let recap = p.recap;
      for (const l of lessons) {
        if (typeof l.lessonId !== 'string' || !usableKey(l.lessonId)) continue;
        if (!records[l.lessonId]) records[l.lessonId] = { done: today, score: s, attempts: 0, via: 'check' };
        recap = scheduleAbsent(recap, l.cardKeys, today, 2) ?? recap;
      }
      let course = touchedCourse(p.courses[courseId], today);
      course = { ...course, checks: { ...course.checks, [unitId]: { passed: today, score: s } } };
      if (placement !== null && placement !== '') course.placement = placement;
      else delete course.placement;
      if (course.current && lessons.some((l) => l.lessonId === course.current?.lessonId)) course = withoutCurrent(course);
      const unchanged =
        recap === p.recap &&
        sameCourse(p.courses[courseId], course) &&
        Object.keys(records).length === Object.keys(p.lessons).length;
      if (unchanged) return null;
      return { ...p, lessons: records, courses: { ...p.courses, [courseId]: course }, recap };
    });
  }

  /** Spaced-repetition answer (courses/recap answerCard). No-op when the card is not scheduled. */
  answerRecap(id: string, cardKey: string, correct: boolean, today: string): Profile {
    requireDate(today);
    return this.changeCourses(id, (p) => {
      if (!Object.prototype.hasOwnProperty.call(p.recap, cardKey)) return null;
      return { ...p, recap: { ...p.recap, [cardKey]: answerCard(p.recap[cardKey], correct === true, today) } };
    });
  }

  /** Schedules the keys that are not scheduled yet (default box 2: "probably known"). No-op when none. */
  scheduleCards(id: string, keys: readonly string[], today: string, box = 2): Profile {
    requireDate(today);
    const b = intIn(box, 1, 5, 2);
    return this.changeCourses(id, (p) => {
      const recap = scheduleAbsent(p.recap, keys, today, b);
      return recap === null ? null : { ...p, recap };
    });
  }

  /** Forget a course: its progress entry, the given lessons' records and the given recap cards. */
  resetCourse(id: string, courseId: string, lessonIds: readonly string[], cardKeys: readonly string[]): Profile {
    return this.changeCourses(id, (p) => {
      const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
      if (!has(p.courses, courseId) && !lessonIds.some((l) => has(p.lessons, l)) && !cardKeys.some((k) => has(p.recap, k))) {
        return null;
      }
      const courses = { ...p.courses };
      delete courses[courseId];
      const lessons = { ...p.lessons };
      for (const l of lessonIds) delete lessons[l];
      const recap = { ...p.recap };
      for (const k of cardKeys) delete recap[k];
      return { ...p, courses, lessons, recap };
    });
  }

  // ─── Today's session ───

  /**
   * Store the day's plan. A plan is fixed for its day: when one is already stored for `plan.date` it is
   * kept and nothing is written. A plan with no usable item (or a bad date) is not stored either.
   */
  setTodayPlan(id: string, plan: TodayPlan): Profile {
    const next = normalizeTodayPlan(plan);
    return this.changeCourses(id, (p) => {
      if (!next || p.today?.date === next.date) return null;
      return { ...p, today: next };
    });
  }

  /**
   * An item of today's plan was finished on its screen (for what the records can't tell: the memory game,
   * a recap run). No-op unless a plan is stored for `today`, has that item, and it is not marked yet.
   */
  markTodayDone(id: string, itemId: string, today: string): Profile {
    requireDate(today);
    return this.changeCourses(id, (p) => {
      const plan = p.today;
      if (!plan || plan.date !== today || plan.done.includes(itemId) || !plan.items.some((i) => i.id === itemId)) return null;
      return { ...p, today: { ...plan, done: [...plan.done, itemId] } };
    });
  }

  /**
   * Pretty JSON of one profile with a format header { app:'piano-tutor', version:1, profile }. When
   * `recordings` is given (read from the RecordingStore by the caller), they are included as
   * `recordings` so a backup really is complete (see profile/backup.ts).
   */
  exportProfile(id: string, recordings?: Recording[]): string {
    const profile = this.require(id);
    const envelope = recordings
      ? { app: EXPORT_APP, version: EXPORT_VERSION, profile, recordings: recordings.filter((r) => r.profileId === id) }
      : { app: EXPORT_APP, version: EXPORT_VERSION, profile };
    return JSON.stringify(envelope, null, 2);
  }

  /** Validates and imports; on id clash creates a new id and appends " (imported)" to name. */
  importProfile(json: string): Profile {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error('This file is not valid JSON, so it cannot be a Piano Tutor profile.');
    }
    if (!isRecord(parsed)) throw new Error('This file is not a Piano Tutor profile.');

    let raw: unknown;
    if ('app' in parsed || 'profile' in parsed) {
      if (parsed.app !== EXPORT_APP) throw new Error('This file is not a Piano Tutor profile.');
      if (parsed.version !== undefined && (!isFiniteNumber(parsed.version) || parsed.version > EXPORT_VERSION)) {
        throw new Error('This profile was saved by a newer version of Piano Tutor. Please update the app first.');
      }
      raw = parsed.profile;
    } else {
      raw = parsed;
    }
    validateImported(raw);
    this.syncFromStorage();
    let profile = normalizeProfile(raw);
    if (!profile) throw new Error('Invalid profile file: "id" must be a non-empty string.');
    if (this.get(profile.id)) profile = { ...profile, id: newId('profile'), name: `${profile.name} (imported)` };

    this.commit([...this.profiles, profile], BACKUP_TOO_BIG);
    return profile;
  }

  // ─── internals ───

  private require(id: string): Profile {
    this.syncFromStorage();
    const p = this.get(id);
    if (!p) throw new Error(`Profile not found: ${id}`);
    return p;
  }

  private notify(): void {
    for (const cb of [...this.listeners]) {
      try {
        cb();
      } catch (err) {
        console.error('ProfileStore listener failed', err);
      }
    }
  }

  private read(key: string): string | null {
    try {
      return this.storage.getItem(key);
    } catch {
      // Storage refuses reads (e.g. blocked site data): run in memory from now on.
      this.memoryOnly = true;
      this.storage = new MemoryStorage();
      return null;
    }
  }

  private write(key: string, value: string | null): boolean {
    try {
      if (value === null) this.storage.removeItem(key);
      else this.storage.setItem(key, value);
      // Only a successful write of the profiles themselves clears a pending save error.
      if (key === STORAGE_KEY) this.lastSaveError = null;
      return true;
    } catch (err) {
      this.lastSaveError = err instanceof Error ? err : new Error(String(err));
      return false;
    }
  }

  private load(): void {
    const raw = this.read(STORAGE_KEY);
    this.lastRaw = raw;
    this.profiles = raw === null ? [] : this.parseStored(raw);
    const last = this.read(LAST_PROFILE_KEY);
    this.lastId = last !== null && last !== '' ? last : null;
  }

  private parseStored(raw: string): Profile[] {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.backupCorrupt(raw);
      return [];
    }
    // `{ version, profiles }` is the format; a bare array is accepted too.
    const list = Array.isArray(parsed) ? parsed : isRecord(parsed) && Array.isArray(parsed.profiles) ? parsed.profiles : null;
    if (list === null) {
      this.backupCorrupt(raw);
      return [];
    }
    const out: Profile[] = [];
    let dropped = false;
    for (const entry of list) {
      const p = normalizeProfile(entry);
      if (!p || out.some((q) => q.id === p.id)) {
        dropped = true;
        continue;
      }
      out.push(p);
    }
    if (dropped) this.backupCorrupt(raw);
    return out;
  }

  /**
   * Re-read the stored profiles and reload when another tab changed them since this tab last read or
   * wrote them. Returns true when the in-memory profiles were replaced (callers notify).
   */
  private syncFromStorage(): boolean {
    if (this.memoryOnly) return false;
    const raw = this.read(STORAGE_KEY);
    if (this.memoryOnly || raw === this.lastRaw) return false;
    this.load();
    return true;
  }

  private backupCorrupt(raw: string): void {
    this.recoveredFromCorruption = true;
    if (!this.writeCorruptBackup(raw)) this.unbackedCorruptRaw = raw;
  }

  /** Keep a copy of unreadable data without ever overwriting a different, earlier copy. */
  private writeCorruptBackup(raw: string): boolean {
    const existing = this.read(CORRUPT_BACKUP_KEY);
    if (existing === raw) {
      this.corruptBackupKey = CORRUPT_BACKUP_KEY;
      return true;
    }
    const key = existing === null ? CORRUPT_BACKUP_KEY : `${CORRUPT_BACKUP_KEY}.${new Date().toISOString()}`;
    if (key !== CORRUPT_BACKUP_KEY && this.read(key) === raw) {
      this.corruptBackupKey = key;
      return true;
    }
    if (!this.write(key, raw)) return false;
    this.corruptBackupKey = key;
    return true;
  }

  private save(): void {
    if (this.unbackedCorruptRaw !== null) {
      // The stored value is unreadable and has no copy yet: never overwrite the only copy.
      if (!this.writeCorruptBackup(this.unbackedCorruptRaw)) {
        this.lastSaveError = new Error(
          'Saved data that could not be read is being kept safe, so changes are not saved yet. Export your profile to keep a copy.',
        );
        return;
      }
      this.unbackedCorruptRaw = null;
    }
    const json = serialize(this.profiles);
    if (this.write(STORAGE_KEY, json)) {
      this.lastRaw = json;
      return;
    }
    // Probably full storage: drop old sessions' detail arrays and try once more.
    const compacted = compactProfiles(this.profiles);
    if (compacted === null) return;
    const smaller = serialize(compacted);
    if (this.write(STORAGE_KEY, smaller)) {
      this.profiles = compacted;
      this.lastRaw = smaller;
    }
  }

  private writeLastId(id: string | null): void {
    this.lastId = id;
    this.write(LAST_PROFILE_KEY, id);
  }
}

/**
 * Thrown by addImportedSong / importProfile when their change would not fit in this browser's storage.
 * Nothing was changed: the song or profile was not added, and saving keeps working.
 */
export class StorageFullError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'StorageFullError';
  }
}

const SONG_TOO_BIG =
  "This song is too big to store on this device — its Backing and Singer tracks hold a lot of notes. " +
  'Try leaving some of them out, or remove imported songs you no longer need. Nothing was changed.';
const BACKUP_TOO_BIG =
  "This backup is too big to fit in this browser's storage alongside what's already here. " +
  'Remove a profile or some imported songs first. Nothing was changed.';

function tooManySongsMessage(): string {
  return (
    `You can have up to ${MAX_ACTIVE_SONGS} active songs at a time (a stretch, a comfort and a fun one). ` +
    'Finish one or set one aside first.'
  );
}

/** Create a unique id (crypto.randomUUID when available). */
export function newId(prefix?: string): string {
  let core: string;
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === 'function') {
    core = c.randomUUID();
  } else {
    core = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
  }
  return prefix ? `${prefix}-${core}` : core;
}

/** Local date YYYY-MM-DD. */
export function localDate(d: Date): string {
  return coachLocalDate(d);
}
