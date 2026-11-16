/** Small pure helpers for the Library screen. */
import type { Song } from '../../../core/types';
import { getStyle, hasStyle } from '../../../core/patterns';
import { chartSymbols, keyDisplayName } from '../../../core/theory';

/**
 * Chord preview for a song card: one pass of the loop (the shortest repeating cycle of the chart's
 * symbols, consecutive repeats merged), at most `max` symbols. `more` = how many distinct symbols
 * of the cycle were cut off.
 */
export function chordPreview(song: Song, max = 8): { symbols: string[]; more: number } {
  const merged: string[] = [];
  for (const s of chartSymbols(song.chart)) if (merged[merged.length - 1] !== s) merged.push(s);
  const cycle = shortestCycle(merged);
  return { symbols: cycle.slice(0, max), more: Math.max(0, cycle.length - max) };
}

/** The chords a song uses, each once, in the order they first appear (at most `max`; `more` = the rest). */
export function chordsUsed(song: Song, max = 8): { symbols: string[]; more: number } {
  const seen: string[] = [];
  for (const s of chartSymbols(song.chart)) if (!seen.includes(s)) seen.push(s);
  return { symbols: seen.slice(0, max), more: Math.max(0, seen.length - max) };
}

function shortestCycle(seq: string[]): string[] {
  const n = seq.length;
  for (let p = 1; p < n; p++) {
    let ok = true;
    for (let i = p; i < n && ok; i++) ok = seq[i] === seq[i % p];
    if (ok) return seq.slice(0, p);
  }
  return seq;
}

/** Friendly name of a song's default style ("Your MIDI part" for imported references). */
export function styleName(styleId: string): string {
  if (styleId === 'reference') return 'Your MIDI part';
  return hasStyle(styleId) ? getStyle(styleId).name : styleId;
}

/** The "Feel:" line of a song card: a recorded snippet is the learner's own playing, not a MIDI part. */
export function feelLabel(song: Pick<Song, 'source' | 'defaultStyleId'>): string {
  if (song.source === 'recorded' && song.defaultStyleId === 'reference') return 'Your own playing';
  return styleName(song.defaultStyleId);
}

/** "Db major" / "A minor". */
export function keyLabel(song: Song): string {
  return `${keyDisplayName(song.chart.key, song.chart.mode)} ${song.chart.mode}`;
}

/** Tempo rounded for display. */
export function bpmLabel(bpm: number): string {
  return `${Math.round(bpm)} bpm`;
}

/** The card's source chip; built-in songs have none (every card is a song). */
export const SOURCE_LABEL: Record<Song['source'], { text: string; cls: string } | undefined> = {
  builtin: undefined,
  progression: { text: 'Progression', cls: 'chip-teal' },
  imported: { text: 'Your import', cls: 'chip-good' },
  recorded: { text: 'Your snippet', cls: 'chip-good' },
};

/** "someone_you_loved-final.mid" → "Someone you loved final". */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.(mid|midi)$/i, '').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!base) return 'Imported song';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/** Read a File's bytes (Blob.arrayBuffer where available, FileReader otherwise). */
export function readFileBytes(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer().then(b => new Uint8Array(b));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const r = reader.result;
      if (r instanceof ArrayBuffer) resolve(new Uint8Array(r));
      else reject(new Error('Could not read the file'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.readAsArrayBuffer(file);
  });
}
