/**
 * Chord charts written as bar text, e.g. `C | F G | Am:3 G:1 | %`.
 *
 * - Bars are separated by `|`. A leading or trailing `|` is optional and whitespace is free.
 * - A token is a chord symbol (theory.parseChordSymbol) with an optional `:beats` suffix.
 * - Tokens without `:beats` share the beats left in the bar evenly, and only when the split is exact
 *   (k untimed tokens and r beats left: r must divide by k). So in 4/4 one, two or four tokens are
 *   fine and three need explicit beats; in 3/4 one or three are fine and two need explicit beats.
 * - `%` (alone in a bar) repeats the previous bar. There is no rest token.
 * - Each bar's beats must add up to beatsPerBar.
 * - Identical consecutive chords stay separate events (one per bar), so the bar grid is kept.
 * - Events are in time order; totalBeats = bars × beatsPerBar × repeats.
 *
 * Errors name the bar (1-based), e.g. `Bar 3: give beats explicitly (e.g. F:1 G7:2)`.
 */
import { parseChordSymbol } from './theory';
import type { Chord, ChordChart, ChordEvent, KeyName, Mode } from './types';

export interface ChartFromBarsOptions {
  key: KeyName;
  mode?: Mode;
  beatsPerBar: 3 | 4;
  bpm: number;
  /** Times the whole chart is played (integer ≥ 1, default 1). */
  repeats?: number;
}

interface BarChord { chord: Chord; beats: number }

const EPS = 1e-9;

function parseBeats(text: string, bar: number): number {
  const n = Number(text);
  if (!text.trim() || !Number.isFinite(n) || n <= 0) throw new Error(`Bar ${bar}: "${text}" is not a number of beats`);
  return n;
}

function parseBar(text: string, bar: number, beatsPerBar: number): BarChord[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) throw new Error(`Bar ${bar}: the bar is empty`);
  const parsed = tokens.map((tok) => {
    const colon = tok.indexOf(':');
    const symbol = colon >= 0 ? tok.slice(0, colon) : tok;
    let chord: Chord;
    try {
      chord = parseChordSymbol(symbol);
    } catch (err) {
      throw new Error(`Bar ${bar}: ${err instanceof Error ? err.message : `invalid chord ${symbol}`}`);
    }
    return { chord, beats: colon >= 0 ? parseBeats(tok.slice(colon + 1), bar) : undefined };
  });

  const timed = parsed.reduce((sum, p) => sum + (p.beats ?? 0), 0);
  const untimed = parsed.filter((p) => p.beats === undefined).length;
  const left = beatsPerBar - timed;
  let share = 0;
  if (untimed > 0) {
    share = left / untimed;
    if (!(left > EPS) || Math.abs(share - Math.round(share)) > EPS) {
      throw new Error(`Bar ${bar}: give beats explicitly (e.g. F:1 G7:2)`);
    }
    share = Math.round(share);
  }
  const out = parsed.map((p) => ({ chord: p.chord, beats: p.beats ?? share }));
  const sum = out.reduce((s, p) => s + p.beats, 0);
  if (Math.abs(sum - beatsPerBar) > EPS) {
    throw new Error(`Bar ${bar}: the beats add up to ${sum}, not ${beatsPerBar}`);
  }
  return out;
}

export function chartFromBars(bars: string, opts: ChartFromBarsOptions): ChordChart {
  const { beatsPerBar } = opts;
  if (beatsPerBar !== 3 && beatsPerBar !== 4) throw new Error(`beatsPerBar must be 3 or 4, not ${String(beatsPerBar)}`);
  const repeats = opts.repeats ?? 1;
  if (!Number.isInteger(repeats) || repeats < 1) throw new Error(`repeats must be a whole number of at least 1, not ${repeats}`);
  if (!(opts.bpm > 0)) throw new Error(`bpm must be positive, not ${opts.bpm}`);

  let text = bars.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|')) text = text.slice(0, -1);
  if (!text.trim()) throw new Error('The chart has no bars');

  const parsedBars: BarChord[][] = [];
  text.split('|').forEach((barText, i) => {
    const n = i + 1;
    if (barText.trim() === '%') {
      const prev = parsedBars[parsedBars.length - 1];
      if (!prev) throw new Error(`Bar ${n}: % needs a bar before it to repeat`);
      parsedBars.push(prev);
    } else {
      parsedBars.push(parseBar(barText, n, beatsPerBar));
    }
  });

  const events: ChordEvent[] = [];
  let beat = 0;
  for (let r = 0; r < repeats; r++) {
    for (const bar of parsedBars) {
      for (const c of bar) {
        events.push({ chord: { ...c.chord }, startBeat: beat, beats: c.beats });
        beat += c.beats;
      }
    }
  }
  events.sort((a, b) => a.startBeat - b.startBeat);
  return {
    key: opts.key,
    mode: opts.mode ?? 'major',
    beatsPerBar,
    bpm: opts.bpm,
    events,
    totalBeats: parsedBars.length * beatsPerBar * repeats,
  };
}
