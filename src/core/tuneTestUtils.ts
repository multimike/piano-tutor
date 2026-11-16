/**
 * Test helpers for the built-in hummed tunes (core/carolTunes, core/julsangerTunes): the checks every
 * tune must pass against its song's chart. Used by the carol and Swedish-song tests only.
 */
import { parseTune, type HummedTune, type TuneNote } from './carolTunes';
import { chordPitchClasses, chordSymbol, parseNoteName } from './theory';
import type { NoteEvent, Song } from './types';

const EPS = 1e-9;

/** A transcribed note's start in beats from bar 1 (the pickup is negative). */
export const noteStart = (n: TuneNote, beatsPerBar: number): number => (n.bar - 1) * beatsPerBar + n.beat;

/** The tune parsed on its song's grid, with the length of one pass in beats. */
export function tuneOnChart(song: Song, tune: HummedTune): ReturnType<typeof parseTune> & { passBeats: number } {
  const t = parseTune(tune, song.chart.beatsPerBar);
  return { ...t, passBeats: t.bars * song.chart.beatsPerBar };
}

/**
 * What is wrong with a tune's shape ([] = nothing): a note of no length, a note outside the pass
 * (the pickup must end on bar 1's line), or notes out of order / overlapping.
 */
export function tuneShapeProblems(song: Song, tune: HummedTune): string[] {
  const bpb = song.chart.beatsPerBar;
  const { notes, pickupBeats, passBeats } = tuneOnChart(song, tune);
  const out: string[] = [];
  if (notes.length === 0) out.push('no notes');
  notes.forEach((n, i) => {
    const where = `${song.id} note ${i} (${n.pitch} bar ${n.bar} beat ${n.beat})`;
    const start = noteStart(n, bpb);
    if (!(n.beats > 0)) out.push(`${where}: no length`);
    if (start < -pickupBeats - EPS) out.push(`${where}: before the pickup`);
    if (start + n.beats > passBeats + EPS) out.push(`${where}: past the end of the pass`);
    if (n.bar === 0 && start + n.beats > EPS) out.push(`${where}: the pickup runs into bar 1`);
    const prev = notes[i - 1];
    if (prev && noteStart(prev, bpb) + prev.beats > start + EPS) out.push(`${where}: overlaps the note before`);
  });
  return out;
}

/** Overlaps in a built singer track ([] = none). */
export function trackOverlaps(notes: NoteEvent[]): string[] {
  const out: string[] = [];
  for (let i = 1; i < notes.length; i++) {
    if (notes[i - 1].startBeat + notes[i - 1].beats > notes[i].startBeat + EPS) out.push(`note ${i} at ${notes[i].startBeat}`);
  }
  return out;
}

/** A tune note that is not in the chord on a beat 1 or a chord change. Key: `id@bar:beat` (bar 1-based, beat 0-based). */
export interface OffChordNote {
  key: string;
  what: string;
}

/**
 * The notes on a beat 1 or a chord change that are not chord tones (rests are skipped). Every bar
 * starts a chord event (chartFromBars), so the events' starts are every beat 1 and every change.
 */
export function offChordNotes(song: Song, tune: HummedTune): OffChordNote[] {
  const bpb = song.chart.beatsPerBar;
  const { notes, passBeats } = tuneOnChart(song, tune);
  const out: OffChordNote[] = [];
  for (const e of song.chart.events.filter((x) => x.startBeat < passBeats - EPS)) {
    const n = notes.find((x) => x.bar > 0 && noteStart(x, bpb) <= e.startBeat + EPS && e.startBeat < noteStart(x, bpb) + x.beats - EPS);
    if (!n) continue; // a rest
    if (chordPitchClasses(e.chord).includes(parseNoteName(n.pitch) % 12)) continue;
    out.push({
      key: `${song.id}@${Math.floor(e.startBeat / bpb) + 1}:${e.startBeat % bpb}`,
      what: `${n.pitch} over ${chordSymbol(e.chord, song.chart.key, song.chart.mode)}`,
    });
  }
  return out;
}
