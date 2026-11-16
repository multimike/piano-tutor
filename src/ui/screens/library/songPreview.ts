/**
 * What a Library "Listen" preview plays for a song (pure; the playing itself is in useSongPreview).
 *
 * - Built-in songs and progressions: the song's default style arrangement — the chords exactly as the
 *   practice screen arranges them (arrange(chart, defaultStyleId)) — with the band practice plays
 *   (drums + bass). Most built-in songs are chord charts only: there is no melody to add, and none is
 *   added. The Christmas carols bring their tune as a singer track (core/carolTunes): it is heard too,
 *   pickup included — the preview then starts a beat early (BackingOptions.leadIn) so the pickup leads
 *   into bar 1 as it does after practice's count-in.
 * - Imported songs: the whole reference part (level 3, "Full part") with the file's own band and singer
 *   tracks at their default levels, plus practice's drums and bass.
 *   Both go through the audio engine's backing track (startBacking), on one clock, the way play-along
 *   plays them. In a preview the learner plays nothing, so every note of the part is the app's: the
 *   part is handed to the backing as its "accompaniment" (see asAppPart).
 * - Recorded snippets: the learner's own notes, as played back in the snippet modal (playNotes).
 *
 * Every preview is the first PREVIEW_BARS bars at the song's own tempo or, when the part only comes in
 * after a long intro, the bars from where it comes in (previewStart, shared with the import preview).
 *
 * Key and Transpose: the player (useSongPreview) hands in the song already in the learner's chosen key
 * (core/songKey songInKey, as Practice builds it) and their Transpose, which every pitched note of
 * the plan sounds at (drums untouched) — so Listen sounds as practice will.
 */
import type { BackingOptions, BackingTrackPart } from '../../../audio/audioEngine';
import { safeBpm } from '../../../audio/tempoMap';
import { arrange, hasStyle } from '../../../core/patterns';
import type { Arrangement, ChordEvent, NoteEvent, Song } from '../../../core/types';
import { reduceReference } from '../../../midi/midiFile';
import { DEFAULT_BAND_MIX, DEFAULT_SINGER_MIX, backingTracksFor } from '../practice/helpers';

/** Bars a "Listen" preview plays. */
export const PREVIEW_BARS = 8;
/**
 * Listen's balance when a song has a singer (a carol's hummed tune, an import's vocal line): the tune
 * leads and the piano steps back (−6 dB piano, about +7 dB tune). In practice the learner's own piano
 * leads, so the singer is kept under it; in a preview nobody plays and the tune is what you recognise.
 */
export const PREVIEW_PIANO_LEVEL = 0.5;
export const PREVIEW_SINGER_LEVEL = 2.2;

const EPS = 1e-6;

/**
 * First beat of a preview window `bars` bars long: 0, or — when the first of `notes` only starts at or
 * after the end of that window (a long intro) — the start of the bar it comes in on.
 */
export function previewStart(notes: readonly NoteEvent[], beatsPerBar: number, bars = PREVIEW_BARS): number {
  const bpb = beatsPerBar > 0 ? beatsPerBar : 4;
  const limit = bpb * bars;
  let first = Infinity;
  for (const n of notes) if (Number.isFinite(n.startBeat)) first = Math.min(first, n.startBeat);
  return !Number.isFinite(first) || first < limit ? 0 : Math.floor(first / bpb + EPS) * bpb;
}

/**
 * A track's notes for a preview window: those starting in [from, from + beats), moved so `from` is beat
 * 0, plus — when the window starts the song (from = 0) — its pickup before beat 0 (at most a bar early),
 * kept at its negative beats.
 *
 * A preview doesn't loop, so when the track has a pickup, notes starting in its last pickup-length of
 * the window (up to `songBeats`, where the song ends) are left out: there they are the pickup into the
 * next pass or bar (a carol's tune repeats its pickup at the end of every pass, see carolTuneNotes), and
 * would lead into nothing after the cadence.
 */
export function trackWindow(
  notes: readonly NoteEvent[], from: number, beats: number, beatsPerBar: number, songBeats = Infinity,
): NoteEvent[] {
  const before = notes.filter(n => Number.isFinite(n.startBeat) && n.startBeat < -EPS && n.startBeat >= -beatsPerBar - EPS);
  const pickup = from > EPS ? [] : before;
  const pickupLen = before.reduce((len, n) => Math.max(len, -n.startBeat), 0);
  const end = Math.min(from + beats, songBeats) - from;
  const inWindow = notesInWindow(notes, from, beats).filter(n => !(pickupLen > 0 && n.startBeat >= end - pickupLen - EPS));
  return [...pickup.map(n => ({ ...n })), ...inWindow];
}

/** Notes starting in [from, from + beats), moved so `from` is beat 0. */
export function notesInWindow(notes: readonly NoteEvent[], from: number, beats: number): NoteEvent[] {
  return notes
    .filter(n => Number.isFinite(n.startBeat) && n.startBeat >= from - EPS && n.startBeat < from + beats - EPS)
    .map(n => ({ ...n, startBeat: Math.max(0, n.startBeat - from) }));
}

/**
 * The part of an arrangement in [from, from + beats), moved to start at beat 0: notes and steps that
 * start inside it, chord events cut to it (so the bass starts on the chord sounding at `from`).
 */
export function arrangementWindow(arr: Arrangement, from: number, beats: number): Arrangement {
  const to = from + beats;
  const chart = arr.chart;
  const remap = new Map<number, number>();
  const events: ChordEvent[] = [];
  chart.events.forEach((e, i) => {
    const start = Math.max(e.startBeat, from);
    const end = Math.min(e.startBeat + e.beats, to);
    if (end - start < EPS) return;
    remap.set(i, events.length);
    events.push({ ...e, startBeat: start - from, beats: end - start });
  });
  const total = Math.max(0, Math.min(beats, (arr.totalBeats || chart.totalBeats) - from));
  const steps = arr.steps
    .filter(s => s.startBeat >= from - EPS && s.startBeat < to - EPS)
    .map((s, index) => ({
      ...s,
      index,
      startBeat: Math.max(0, s.startBeat - from),
      chordIndex: remap.get(s.chordIndex) ?? 0,
      notes: notesInWindow(s.notes, from, beats),
      backing: s.backing ? notesInWindow(s.backing, from, beats) : undefined,
    }));
  const out: Arrangement = {
    ...arr,
    chart: { ...chart, events, totalBeats: total },
    notes: notesInWindow(arr.notes, from, beats),
    steps,
    totalBeats: total,
  };
  if (arr.backingNotes) out.backingNotes = notesInWindow(arr.backingNotes, from, beats);
  return out;
}

/**
 * The backing plays the hand the learner is NOT practising as its "accompaniment" (practice's
 * hands = 'left' → the app plays the right hand). A preview has no learner, so every step note is
 * marked right-hand and the backing plays all of them at full level. arr.notes keep their hands, so
 * the bass still follows the real left hand exactly as in play-along.
 */
function asAppPart(arr: Arrangement): Arrangement {
  return { ...arr, steps: arr.steps.map(s => ({ ...s, notes: s.notes.map(n => (n.hand === 'R' ? n : { ...n, hand: 'R' as const })) })) };
}

export type PreviewPlan =
  /** startBacking options (onEnd is added by the player). */
  | { kind: 'backing'; options: Omit<BackingOptions, 'onEnd' | 'onBeat'> }
  /** A recorded snippet: its notes, played with playNotes (at `transpose` semitones, when set). */
  | { kind: 'notes'; notes: NoteEvent[]; bpm: number; transpose?: number };

/** The arrangement a preview plays: the full reference for an import, the default style otherwise. */
export function previewArrangement(song: Song): Arrangement {
  if (song.source === 'imported') return reduceReference(song, 3);
  const styleId = hasStyle(song.defaultStyleId) ? song.defaultStyleId : 'pulse';
  return arrange(song.chart, styleId);
}

/** Cheap check for a card: does the song have anything a preview could play? */
export function hasPreview(song: Song): boolean {
  if (song.source === 'recorded' || song.source === 'imported') return (song.reference ?? []).length > 0;
  return song.chart.events.length > 0;
}

/**
 * What "Listen" plays for a song, or null when there is nothing to hear. `opts.transpose`: semitones
 * the whole preview sounds above the song's notes (Practice's Transpose; 0 / absent = as written).
 */
export function previewPlan(song: Song, opts?: { transpose?: number }): PreviewPlan | null {
  const transpose = opts?.transpose && Number.isFinite(opts.transpose) ? Math.round(opts.transpose) : 0;
  if (song.source === 'recorded') {
    const notes = song.reference ?? [];
    const bpb = song.chart.beatsPerBar > 0 ? song.chart.beatsPerBar : 4;
    const from = previewStart(notes, bpb);
    const head = notesInWindow(notes, from, bpb * PREVIEW_BARS);
    if (head.length === 0) return null;
    return { kind: 'notes', notes: head, bpm: safeBpm(song.chart.bpm), ...(transpose ? { transpose } : {}) };
  }

  let full: Arrangement;
  try {
    full = previewArrangement(song);
  } catch {
    return null;
  }
  const bpb = full.chart.beatsPerBar > 0 ? full.chart.beatsPerBar : 4;
  const beats = bpb * PREVIEW_BARS;
  const from = previewStart(full.notes, bpb);
  const arr = arrangementWindow(full, from, beats);
  if (arr.notes.length === 0 || arr.totalBeats <= 0) return null;

  const imported = song.source === 'imported';
  // The band and the singer at their default levels (both on: a preview is for knowing the song). A
  // carol's hummed tune is its singer.
  const tracks: BackingTrackPart[] = backingTracksFor(song, { backing: DEFAULT_BAND_MIX, singer: DEFAULT_SINGER_MIX })
    .map(t => ({ ...t, notes: trackWindow(t.notes, from, beats, bpb, full.totalBeats || full.chart.totalBeats) }))
    .filter(t => t.notes.length > 0);
  return {
    kind: 'backing',
    options: {
      arrangement: asAppPart(arr),
      bpm: safeBpm(arr.chart.bpm),
      hands: 'left',
      // As play-along: drums and bass from the app (the bass steps aside for an imported band's own).
      parts: { drums: true, bass: true, accompaniment: true, guide: false, click: false, rest: true },
      styleId: imported ? 'reference' : arr.styleId,
      tracks: tracks.length > 0 ? tracks : undefined,
      loop: false,
      countIn: false,
      // A pickup (notes before beat 0) is heard as a short lead-in into bar 1.
      leadIn: true,
      ...(tracks.some(t => t.part === 'singer') ? { levels: { piano: PREVIEW_PIANO_LEVEL, singer: PREVIEW_SINGER_LEVEL } } : {}),
      ...(transpose ? { transpose } : {}),
    },
  };
}
