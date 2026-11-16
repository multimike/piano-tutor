/**
 * Practising a song in another key (Practice's "Key"): the song really moves — chart, voicings, lights,
 * scoring, the band and the hummed tune all follow. Pure; Practice builds the keyed song once
 * (findSong stays in the written key, so courses, lessons, the memory game and the colour lab keep it).
 *
 * - Chart-only songs (built-ins, carols, `prog-*` loops): the chart moves (transposeChart) and the
 *   arrangement re-voices it inside its usual ranges. A carol's hummed tune (its 'Tune' singer track,
 *   pickup included) moves by the interval that keeps it closest to where it was written: of the two
 *   ways to the new key (up d or down 12 − d), the smaller move, and down on a tritone.
 * - Imported and recorded songs: every note of the reference part and of every band / singer track
 *   moves by one interval, so the harmony stays intact. Of the two ways, the one that keeps the most
 *   reference notes on the player's keyboard, then on the lit keys, then the smaller move (down on a
 *   tritone). The detected chart follows.
 * - Text naming chords in the written key (a `prog-*` description, Someone You Loved) is re-spelled.
 *
 * Transpose (the sound only) is not here: it lives in the audio engine (see AudioEngine.setLiveTranspose
 * and the per-call `transpose` options), and never touches the song.
 */
import { notesInKey } from './curriculum';
import { isExerciseSongId, isJamSongId } from './songIds';
import { keyToPc, noteName, parseNoteName, transposeChart } from './theory';
import type { BackingTrack, KeyName, Midi, NoteEvent, ProfileSettings, Song } from './types';

/** The player's keyboard, and the keys their lit keyboard can light (when lights are on). */
export interface KeyRange {
  lowest: Midi;
  highest: Midi;
  litLowest?: Midi;
  litHighest?: Midi;
}

/** The KeyRange of a profile's settings (the lit range only while lights are on). */
export function keyRangeOf(s: Pick<ProfileSettings, 'keyboardLowest' | 'keyboardHighest' | 'lights'>): KeyRange {
  return {
    lowest: s.keyboardLowest,
    highest: s.keyboardHighest,
    ...(s.lights.enabled ? { litLowest: s.lights.lowest, litHighest: s.lights.highest } : {}),
  };
}

const mod12 = (n: number): number => ((n % 12) + 12) % 12;

/** True when the song has a part of its own (an import or a recorded snippet), moved note by note. */
function hasOwnPart(song: Song): boolean {
  return song.source === 'imported' || song.source === 'recorded' || (song.reference?.length ?? 0) > 0;
}

/**
 * Whether Practice offers Key for this song id. Jams carry their key in the id (another key is another
 * jam), and path / course exercises stay as their step describes them.
 */
export function keyChoiceApplies(songId: string): boolean {
  return !isJamSongId(songId) && !isExerciseSongId(songId);
}

/** The key the learner chose for a song (absent, the written key, or an id that has no Key: undefined). */
export function chosenKey(song: Song, key: KeyName | undefined): KeyName | undefined {
  return key && key !== song.chart.key && keyChoiceApplies(song.id) ? key : undefined;
}

/** Notes outside lo..hi. */
function outside(notes: readonly NoteEvent[], s: number, lo: number, hi: number): number {
  let n = 0;
  for (const e of notes) {
    const m = e.midi + s;
    if (m < lo || m > hi) n++;
  }
  return n;
}

/**
 * The signed interval (semitones) a song's notes move by to reach `key`: d or d − 12, where d is the
 * upward distance from the written key. 0 for the written key.
 */
export function keyShift(song: Song, key: KeyName, range?: KeyRange): number {
  const d = mod12(keyToPc(key) - keyToPc(song.chart.key));
  if (d === 0) return 0;
  const up = d;
  const down = d - 12;
  const smaller = up < -down ? up : down; // a tritone (6) goes down
  if (!hasOwnPart(song) || !range) return smaller;
  const ref = song.reference ?? [];
  const score = (s: number): number[] => [
    outside(ref, s, range.lowest, range.highest),
    range.litLowest !== undefined && range.litHighest !== undefined ? outside(ref, s, range.litLowest, range.litHighest) : 0,
  ];
  const a = score(up);
  const b = score(down);
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? up : down;
  }
  return smaller;
}

/** A note moved by `s` semitones, folded by octaves back into MIDI's 0–127 if it would leave it. */
function moved(n: NoteEvent, s: number): NoteEvent {
  let m = n.midi + s;
  while (m < 0) m += 12;
  while (m > 127) m -= 12;
  return { ...n, midi: m };
}

function movedTrack(t: BackingTrack, s: number): BackingTrack {
  return { ...t, notes: t.notes.map((n) => moved(n, s)) };
}

/**
 * The song in `key` (same id, title and everything else). Returns the very same object when `key` is
 * undefined or the written key, or the song has no Key (jams, exercises), so memoised work downstream
 * is kept. Chart-only songs move their chart and any tune; songs with their own part move every note
 * (see keyShift for the direction).
 */
export function songInKey(song: Song, key: KeyName | undefined, range?: KeyRange): Song {
  const target = chosenKey(song, key);
  if (!target) return song;
  const s = keyShift(song, target, range);
  const chart = transposeChart(song.chart, target);
  const out: Song = { ...song, chart };
  if (song.reference) out.reference = song.reference.map((n) => moved(n, s));
  if (song.backingTracks) out.backingTracks = song.backingTracks.map((t) => movedTrack(t, s));
  const notes = notesInKey(song, chart);
  if (notes !== undefined) out.notes = song.reference && s !== 0 ? splitInKey(notes, s, chart) : notes;
  return out;
}

/**
 * An imported song's text names the note its hands were split at (core/midi importSongFromMidi:
 * "hands split at C4"). The hands move with the notes, so the split is re-spelled `s` semitones away
 * in the new key; a note that can't be read is left out rather than named wrong.
 */
function splitInKey(notes: string, s: number, chart: Song['chart']): string {
  return notes.replace(/hands split at ([A-G][#b]{0,2}-?\d+)/, (_all, name: string) => {
    try {
      const m = parseNoteName(name) + s;
      if (m >= 0 && m <= 127) return `hands split at ${noteName(m, chart.key, chart.mode)}`;
    } catch { /* fall through */ }
    return 'hands split between left and right';
  });
}
