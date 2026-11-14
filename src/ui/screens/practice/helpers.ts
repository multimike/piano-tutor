/** Pure helpers for the practice screen (no React, no browser APIs). */
import type { Arrangement, ChordChart, GuideFrame, Midi, PracticeMode, Song, SongStage } from '../../../core/types';

/** Reduction levels of an imported reference part. */
export type RefLevel = 1 | 2 | 3 | 4;

export const REF_LEVELS: { value: RefLevel; label: string; title: string }[] = [
  { value: 1, label: 'Rhythm & top note', title: 'Just the rhythm and the top note of each chord' },
  { value: 2, label: '+ bass', title: 'Top note plus the bass on each chord change' },
  { value: 3, label: 'Full right hand', title: 'The whole right hand with a simple bass' },
  { value: 4, label: 'Full part', title: 'Everything in the part, as written' },
];

/** Default reduction level for an imported song by its stage. */
export function defaultRefLevel(stage: SongStage): RefLevel {
  if (stage === 'chords') return 1;
  if (stage === 'pattern') return 2;
  if (stage === 'noLights') return 3;
  return 4;
}

export function isImported(song: Song): boolean {
  return song.source === 'imported' || (song.reference !== undefined && song.reference.length > 0);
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

export const EMPTY: GuideFrame = { now: [], next: [], colour: [], safe: [], flash: [] };

export function frameKey(f: GuideFrame): string {
  return `${f.now.join(',')}|${f.next.join(',')}|${f.flash.join(',')}|${f.colour.join(',')}|${f.safe.join(',')}|${f.celebrate ? 1 : 0}`;
}

export function pct(x: number): string {
  return `${Math.round((Number.isFinite(x) ? x : 0) * 100)}%`;
}

/** "G→Am 140 ms" (wait) or "G→Am 40 ms late" (play-along: signed onset error). */
export function gapText(ms: number, mode: PracticeMode): string {
  const r = Math.round(ms);
  if (mode === 'wait') return `${r} ms`;
  if (Math.abs(r) < 35) return 'right on the beat';
  return r > 0 ? `${r} ms late` : `${-r} ms early`;
}

/** Friendly note on how a chord change compares with the previous try of the same change. */
export function changeTrend(key: string, ms: number, prev: number | undefined, mode: PracticeMode): string | null {
  if (prev === undefined) return null;
  const a = mode === 'wait' ? ms : Math.abs(ms);
  const b = mode === 'wait' ? prev : Math.abs(prev);
  const d = Math.round(b - a);
  if (d >= 30) return `Nice — ${key} got ${d} ms quicker`;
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
