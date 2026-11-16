/** Pure helpers for the practice screen (no React, no browser APIs). */
import type { BackingTrackPart } from '../../../audio/audioEngine';
import { swingPosition } from '../../../audio/backingTimeline';
import { safeLyricLayout, type LyricLayout } from '../../../core/lyrics';
import { getStyle, hasStyle, playerNotes } from '../../../core/patterns';
import { chordAtBeat } from '../../../core/theory';
import type {
  Arrangement, BackingTrack, ChordChart, GuideFrame, HandsMode, Midi, NoteEvent, PracticeMode, Song, SongProgress, SongStage,
} from '../../../core/types';
import type { RefLevel as ReferenceLevel } from '../../../midi/midiFile';
import { isCourseSongId, isExerciseSongId } from '../../../core/songIds';
import { median, STAGE_INFO } from '../../../practice/coach';
import { playerChordChanges } from '../../../practice/engine';

/** Reduction levels of an imported reference part (the ladder lives in midi/midiFile reduceReference). */
export type RefLevel = ReferenceLevel;

/**
 * The one list of level names, used by the practice screen and the import preview alike. The hints say
 * what the app plays, because at every level the song is heard whole.
 */
export const REF_LEVELS: { value: RefLevel; label: string; hint: string }[] = [
  { value: 1, label: 'Right-hand pattern', hint: 'Every right-hand note in the real rhythm. The app plays the left hand.' },
  { value: 2, label: '+ bass', hint: 'Add the bass note on each chord change. The app plays the rest of the left hand.' },
  { value: 3, label: 'Full part', hint: 'Both hands, everything as written.' },
];

export function refLevelLabel(level: RefLevel): string {
  return REF_LEVELS.find((l) => l.value === level)?.label ?? '';
}

/** A level from a link, a saved screen or an older version (which had a level 4) → today's ladder. */
export function asRefLevel(n: number | undefined): RefLevel | undefined {
  if (n === undefined || !Number.isFinite(n) || n < 1) return undefined;
  return n >= 3 ? 3 : n >= 2 ? 2 : 1;
}

/** Default reduction level for an imported song by its stage. */
export function defaultRefLevel(stage: SongStage): RefLevel {
  if (stage === 'chords') return 1;
  if (stage === 'pattern') return 2;
  return 3;
}

/** A song with its own reference part (a MIDI import or a recorded snippet): practised on the level ladder. */
export function isImported(song: Song): boolean {
  if (song.source === 'imported' || song.source === 'recorded') return true;
  return song.reference !== undefined && song.reference.length > 0;
}

/** Default practice mode for a stage: learn the chords waiting, everything after plays along. */
export function defaultMode(stage: SongStage): PracticeMode {
  return stage === 'chords' ? 'wait' : 'playalong';
}

function eventSig(chart: ChordChart, i: number): string {
  const e = chart.events[i];
  return `${e.chord.root}:${e.chord.quality}:${e.chord.bass ?? ''}:${e.beats}`;
}

/**
 * The repeating chord loop of a chart: the smallest number of events `period` such that the chart is
 * that loop repeated a whole number of times, and its length in beats. A chart that does not repeat is
 * its own loop.
 */
export function chordLoop(chart: ChordChart): { period: number; beats: number; chart: ChordChart } {
  const n = chart.events.length;
  let period = n;
  for (let p = 1; p < n; p++) {
    if (n % p !== 0) continue;
    let ok = true;
    for (let i = p; i < n && ok; i++) ok = eventSig(chart, i) === eventSig(chart, i % p);
    if (ok) { period = p; break; }
  }
  if (n === 0) return { period: 1, beats: Math.max(1, chart.totalBeats), chart };
  const beats = period < n
    ? chart.events[period].startBeat - chart.events[0].startBeat
    : Math.max(chart.totalBeats, chart.events[n - 1].startBeat + chart.events[n - 1].beats);
  const loopChart: ChordChart = period < n
    ? { ...chart, events: chart.events.slice(0, period), totalBeats: beats }
    : chart;
  return { period, beats: beats > 0 ? beats : Math.max(1, chart.totalBeats), chart: loopChart };
}

/**
 * Keys to draw on screen: the arrangement's range padded out to C's, at least two octaves (growing
 * downwards while it stays above `lowest`, the bottom of the player's instrument, else upwards).
 */
export function keyboardRange(arr: Arrangement, lowest: Midi): { lo: Midi; hi: Midi } {
  if (arr.notes.length === 0) return { lo: 48, hi: 84 };
  let lo = Math.min(...arr.notes.map(n => n.midi));
  let hi = Math.max(...arr.notes.map(n => n.midi));
  lo = Math.floor(lo / 12) * 12; // down to a C
  hi = Math.ceil((hi + 1) / 12) * 12; // up to the next C
  while (hi - lo < 24) { if (lo - 12 >= Math.min(lowest, 36)) lo -= 12; else hi += 12; }
  return { lo: Math.max(0, lo), hi: Math.min(127, hi) };
}

/**
 * Keys to draw for a lesson practice step: only the notes the learner plays (`hands`), from the C at
 * or below the lowest to the next C above the highest (two octaves at least, growing upwards). At
 * phone width (`narrow`) it ends on the B above the highest note and has no two-octave minimum, so
 * the keys stay wide enough to tap. Falls back to keyboardRange when that hand has no notes.
 */
export function practiceRange(arr: Arrangement, hands: HandsMode, lowest: Midi, narrow: boolean): { lo: Midi; hi: Midi } {
  const hand = hands === 'left' ? 'L' : hands === 'right' ? 'R' : null;
  const notes = arr.notes.filter(n => hand === null || n.hand === hand).map(n => n.midi);
  if (notes.length === 0) return keyboardRange(arr, lowest);
  const min = Math.min(...notes);
  const max = Math.max(...notes);
  const lo = min - (((min % 12) + 12) % 12);
  let hi: Midi;
  if (narrow) {
    hi = max + (11 - (((max % 12) + 12) % 12));
    if (hi - lo < 11) hi = lo + 11;
  } else {
    hi = Math.ceil((max + 1) / 12) * 12;
    while (hi - lo < 24) hi += 12;
  }
  return { lo: Math.max(0, lo), hi: Math.min(127, hi) };
}

/**
 * Where a computer-keyboard note counts in a lesson practice step: the computer keys cover about an
 * octave and a half, and the learner may have moved them with Z/X, so a note is judged by its letter
 * (pitch class). It moves to the nearest note of the same letter among `wanted` (what the player needs
 * now), else into the octave around `center` (the middle of the player's notes).
 */
export function foldComputerKey(midi: Midi, wanted: readonly Midi[], center: number): Midi {
  const pcOf = (m: number) => ((m % 12) + 12) % 12;
  let best: Midi | null = null;
  for (const w of wanted) {
    if (pcOf(w) !== pcOf(midi)) continue;
    if (best === null || Math.abs(w - midi) < Math.abs(best - midi)) best = w;
  }
  if (best !== null) return best;
  const folded = midi + 12 * Math.round((center - midi) / 12);
  return Math.max(0, Math.min(127, folded));
}

export const EMPTY: GuideFrame = { now: [], next: [], colour: [], safe: [], flash: [] };

export function frameKey(f: GuideFrame): string {
  return `${f.now.join(',')}|${f.next.join(',')}|${f.flash.join(',')}|${f.colour.join(',')}|${f.safe.join(',')}|${f.celebrate ? 1 : 0}`;
}

export function pct(x: number): string {
  return `${Math.round((Number.isFinite(x) ? x : 0) * 100)}%`;
}

/** A duration for people: "140 ms" below a second, "2.4 s" from a second up. */
export function formatMs(ms: number): string {
  const r = Math.round(Number.isFinite(ms) ? Math.abs(ms) : 0);
  if (r < 1000) return `${r} ms`;
  const s = r / 1000;
  return `${s >= 10 ? Math.round(s) : (Math.round(s * 10) / 10).toFixed(1)} s`;
}

/** "G→Am 140 ms" (wait) or "G→Am 40 ms late" (play-along: signed onset error). */
export function gapText(ms: number, mode: PracticeMode): string {
  const r = Math.round(ms);
  if (mode === 'wait') return formatMs(Math.max(0, r));
  if (Math.abs(r) < 35) return 'right on the beat';
  return r > 0 ? `${formatMs(r)} late` : `${formatMs(-r)} early`;
}

/** Learning-path exercises are `path-<stepId>` songs: they live on the path, not among active songs. */
export function isPathSong(songId: string): boolean {
  return songId.startsWith('path-');
}

/** Course lesson steps are `course-<lessonId>--<stepId>` songs: they live in their lesson, not among active songs. */
export function isCourseSong(songId: string): boolean {
  return isCourseSongId(songId);
}

/** Path or course exercise songs: never an active song, never offered for the repertoire. */
export function isExerciseSong(songId: string): boolean {
  return isExerciseSongId(songId);
}

/**
 * What the guide lights should see for the player's hands: only the steps that have player notes, each
 * flagged as a chord change when the chord differs from the previous step the PLAYER plays (Step.isChordChange
 * looks at all notes, so in e.g. 'waltz' with the right hand the guide's "chord changes" / "anchor"
 * levels would otherwise light nothing). `index` maps an arrangement step index to the filtered one.
 */
export interface GuideView {
  arrangement: Arrangement;
  index(stepIndex: number): number;
}

export function guideView(arr: Arrangement, hands: HandsMode): GuideView {
  const changes = playerChordChanges(arr, hands);
  const map = new Map<number, number>();
  const steps: Arrangement['steps'] = [];
  arr.steps.forEach((s, i) => {
    if (playerNotes(s, hands).length === 0) return;
    map.set(i, steps.length);
    steps.push({ ...s, index: steps.length, isChordChange: changes[i] });
  });
  return { arrangement: { ...arr, steps }, index: i => map.get(i) ?? -1 };
}

/** Friendly note on how a chord change compares with the previous try of the same change. */
export function changeTrend(key: string, ms: number, prev: number | undefined, mode: PracticeMode): string | null {
  if (prev === undefined) return null;
  const a = mode === 'wait' ? ms : Math.abs(ms);
  const b = mode === 'wait' ? prev : Math.abs(prev);
  const d = Math.round(b - a);
  if (d >= 30) return `Nice — ${key} got ${formatMs(d)} quicker`;
  if (d <= -60) return `${key} took a moment longer — no rush`;
  return `${key} holding steady`;
}

/** Plain advice for the slowest changes of a session. */
export function transitionAdvice(key: string, medianMs: number, mode: PracticeMode): string {
  const slow = mode === 'wait' ? medianMs >= 400 : Math.abs(medianMs) >= 120;
  const ok = mode === 'wait' ? medianMs < 200 : Math.abs(medianMs) < 60;
  const [from, to] = key.split('→');
  if (ok) return 'Smooth — nothing to fix here.';
  if (slow) return `Practise ${key} on its own: hold ${from}, then move to ${to} and back, slowly, five times.`;
  return `Nearly there — look at ${to} while you are still playing ${from}.`;
}

/** Hands-mode label. */
export function handsLabel(h: 'left' | 'right' | 'both'): string {
  return h === 'both' ? 'both hands' : h === 'left' ? 'left hand' : 'right hand';
}

/**
 * Per-chord-loop accuracy (and wait-mode median hesitation) for the struggle coach. A chord loop of one
 * pass is identified by pass × loops-per-pass + loop-within-pass, never by the step index going
 * backwards: in play-along a miss resolves only when its window closes, so step i's miss can arrive
 * after step i+1's hit — that must not split a loop. A late result for the loop that was just closed
 * updates that loop's accuracy.
 */
export class LoopTracker {
  /** Accuracy per finished chord loop (loops with fewer than 2 attempts are left out), oldest first. */
  readonly accuracies: number[] = [];
  /** Median hesitation per finished chord loop that had timed steps (wait mode). */
  readonly hesitations: number[] = [];
  private seg: { id: number; hits: number; attempts: number; hes: number[]; accIdx: number | null } | null = null;
  private prev: { id: number; hits: number; attempts: number; hes: number[]; accIdx: number | null } | null = null;
  private readonly perPass: number;

  constructor(private readonly arr: Arrangement, private readonly loopBeats: number, passBeats: number) {
    this.perPass = Math.max(1, Math.ceil(passBeats / Math.max(1e-6, loopBeats) - 1e-6));
  }

  /** Record one resolved step of pass `loop`. Returns true when `accuracies` changed. */
  track(stepIdx: number, loop: number, hit: boolean, hesMs?: number): boolean {
    const step = this.arr.steps[stepIdx];
    if (!step) return false;
    const id = loop * this.perPass + Math.floor(step.startBeat / this.loopBeats + 1e-6);
    if (this.seg && id < this.seg.id) {
      const late = this.prev;
      if (!late || late.id !== id) return false;
      late.attempts++;
      if (hit) late.hits++;
      if (late.accIdx === null) return false;
      this.accuracies[late.accIdx] = late.hits / late.attempts;
      return true;
    }
    let changed = false;
    if (this.seg && id !== this.seg.id) changed = this.close();
    if (!this.seg) this.seg = { id, hits: 0, attempts: 0, hes: [], accIdx: null };
    this.seg.attempts++;
    if (hit) this.seg.hits++;
    if (hesMs !== undefined) this.seg.hes.push(hesMs);
    return changed;
  }

  private close(): boolean {
    const s = this.seg;
    this.seg = null;
    if (!s) return false;
    this.prev = s;
    if (s.attempts < 2) return false;
    s.accIdx = this.accuracies.length;
    this.accuracies.push(s.hits / s.attempts);
    if (s.hes.length) this.hesitations.push(median(s.hes));
    return true;
  }
}

/**
 * The chord the band is sounding at a (play-along) beat: index into chart.events, wrapping per pass.
 * null during the count-in (negative beats) or in a gap between chords.
 */
export function soundingChordAt(chart: ChordChart, beat: number, passBeats: number): number | null {
  if (!Number.isFinite(beat) || beat < 0 || !(passBeats > 0)) return null;
  const b = beat % passBeats;
  return chordAtBeat(chart, b + 1e-6)?.index ?? null;
}

// ─── Imported band & singer ─────────────────────────────────────────────────

/** Default band level (0–1) for a song that has backing tracks: clearly there, but under your part. */
export const DEFAULT_BAND_MIX = 0.7;
/** Default singer level (0–1) once the song is at the singer stage (or done). */
export const DEFAULT_SINGER_MIX = 0.8;

/** The resolved band / singer levels, 0–1 each (0 = off). */
export interface ResolvedMix {
  backing: number;
  singer: number;
}

/** True when the song brings at least one track with notes in this role. */
export function hasTrackRole(song: Song, role: BackingTrack['role']): boolean {
  return (song.backingTracks ?? []).some(t => t.role === role && t.notes.length > 0);
}

/** A stored level as a usable 0–1 number, or undefined when it is missing or not a number. */
function level(v: number | undefined): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined;
}

/**
 * The band and singer levels for a song. Defaults: the band plays (0.7) whenever the song has one;
 * the singer (recorded, or a carol's hummed tune) stays quiet until the song reaches the singer stage (0.8 from 'singer' on),
 * because before that the learner is still finding the part and a voice on top is one thing too
 * many. A role the song doesn't have is 0. The learner's own choice (progress.mix) wins for each
 * role it sets.
 */
export function trackMix(song: Song, progress: Pick<SongProgress, 'stage' | 'mix'> | undefined): ResolvedMix {
  const stage = progress?.stage ?? 'chords';
  const band = hasTrackRole(song, 'backing');
  const singer = hasTrackRole(song, 'singer');
  const mix = progress?.mix;
  return {
    backing: band ? level(mix?.backing) ?? DEFAULT_BAND_MIX : 0,
    singer: singer ? level(mix?.singer) ?? (stage === 'singer' || stage === 'done' ? DEFAULT_SINGER_MIX : 0) : 0,
  };
}

/**
 * The song's band and singer tracks for startBacking at the given levels. Tracks that would be
 * silent (level 0, or no notes) are left out. The notes go through untouched: they are already on
 * the song's beat grid (with the same pickup shift as the reference; a carol's tune has its pickup at
 * negative beats, sung with the count-in), and they only ever reach the audio — never the steps, the
 * scoring or the lights.
 *
 * With `fit` (the arrangement and style about to play), a built-in carol's hummed tune is fitted to
 * them: left out when the arrangement is on another grid (see tuneFits), and swung with the style's
 * swing (see swungTune). An import's tracks always go through untouched (imports play 'reference').
 */
export function backingTracksFor(
  song: Song,
  mix: ResolvedMix,
  fit?: { arrangement: Arrangement; styleId: string },
): BackingTrackPart[] {
  const parts: BackingTrackPart[] = [];
  const hummed = hummedTune(song);
  for (const t of song.backingTracks ?? []) {
    const gain = t.role === 'singer' ? mix.singer : mix.backing;
    if (!(gain > 0) || t.notes.length === 0) continue;
    let notes = t.notes;
    if (fit && hummed && t.role === 'singer') {
      if (!tuneFits(song, fit.arrangement)) continue;
      notes = swungTune(notes, hasStyle(fit.styleId) ? getStyle(fit.styleId).swing : 0.5);
    }
    parts.push({ part: t.role === 'singer' ? 'singer' : 'band', sound: t.sound, gain, notes });
  }
  return parts;
}

/**
 * True when a built-in carol's hummed tune can play with this arrangement: the tune is written on the
 * song's own chart grid, so it fits only while the arrangement keeps that bar length and song length
 * (a 'waltz' remix re-times a 4/4 carol to 3/4, and a 4/4 tune would drift against it and be cut off).
 * Always true for a song without a hummed tune.
 */
export function tuneFits(song: Song, arrangement: Arrangement): boolean {
  if (!hummedTune(song)) return true;
  return arrangement.chart.beatsPerBar === song.chart.beatsPerBar
    && Math.abs(arrangement.totalBeats - song.chart.totalBeats) < 1e-6;
}

/**
 * A hummed tune swung like the band: offbeat 8ths (x.5) move to x + swing, both where a note starts
 * and where it ends (the pickup at negative beats too), as arrange() and the drums do. Straight
 * styles (swing 0.5) get the notes back untouched.
 */
export function swungTune(notes: NoteEvent[], swing: number): NoteEvent[] {
  if (Math.abs(swing - 0.5) < 1e-9) return notes;
  return notes.map(n => {
    const start = swingPosition(n.startBeat, swing);
    const end = swingPosition(n.startBeat + n.beats, swing);
    return start === n.startBeat && end === n.startBeat + n.beats ? n : { ...n, startBeat: start, beats: end - start };
  });
}

/**
 * True when the song's singer is the app humming a built-in tune (a carol's or a Swedish song's) rather
 * than a singer track recorded in an imported file.
 */
export function hummedTune(song: Song): boolean {
  return !isImported(song) && hasTrackRole(song, 'singer');
}

/** The stage goal, mentioning the singer at the singer stage when the song has one (recorded or hummed). */
export function stageGoal(stage: SongStage, song: Song): string {
  const goal = STAGE_INFO[stage].goal;
  if (stage !== 'singer' || !hasTrackRole(song, 'singer')) return goal;
  return hummedTune(song) ? `${goal}, or play along with the tune` : `${goal}, or play along with the recorded singer`;
}

/**
 * The words of a song for Practice's karaoke line, laid out on its tune as the singer sings it in this
 * arrangement (swung with a swung style, like swungTune), or null: no words, words that don't fit the
 * tune, or a style that re-times the song so the tune (and so the words) rests (see tuneFits).
 */
export function songLyricLayout(song: Song, arrangement: Arrangement, styleId: string): LyricLayout | null {
  if (!song.lyrics || !tuneFits(song, arrangement)) return null;
  const swing = hasStyle(styleId) ? getStyle(styleId).swing : 0.5;
  return safeLyricLayout(song, Math.abs(swing - 0.5) < 1e-9 ? {} : { beatMap: (b) => swingPosition(b, swing) });
}
