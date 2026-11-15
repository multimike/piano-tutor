import { describe, expect, it } from 'vitest';
import { chartFromBars } from './chartText';
import { chordSymbol } from './theory';
import type { ChordChart } from './types';

const OPTS = { key: 'C', beatsPerBar: 4, bpm: 100 } as const;

/** [symbol, startBeat, beats] per event. */
function shape(chart: ChordChart): [string, number, number][] {
  return chart.events.map((e) => [chordSymbol(e.chord, chart.key, chart.mode), e.startBeat, e.beats]);
}

describe('chartFromBars', () => {
  it('gives one chord per bar, with optional outer bars and free whitespace', () => {
    const chart = chartFromBars('| C |G7| Am  |F |', OPTS);
    expect(shape(chart)).toEqual([['C', 0, 4], ['G7', 4, 4], ['Am', 8, 4], ['F', 12, 4]]);
    expect(chart).toMatchObject({ key: 'C', mode: 'major', beatsPerBar: 4, bpm: 100, totalBeats: 16 });
  });

  it('splits a bar evenly between untimed chords when the split is exact', () => {
    expect(shape(chartFromBars('F G', OPTS))).toEqual([['F', 0, 2], ['G', 2, 2]]);
    expect(shape(chartFromBars('C F G C', OPTS))).toEqual([['C', 0, 1], ['F', 1, 1], ['G', 2, 1], ['C', 3, 1]]);
    expect(shape(chartFromBars('C F G', { ...OPTS, beatsPerBar: 3 }))).toEqual([['C', 0, 1], ['F', 1, 1], ['G', 2, 1]]);
  });

  it('asks for explicit beats when the split is uneven', () => {
    expect(() => chartFromBars('C | C F G', OPTS)).toThrow('Bar 2: give beats explicitly (e.g. F:1 G7:2)');
    expect(() => chartFromBars('C G', { ...OPTS, beatsPerBar: 3 })).toThrow('Bar 1: give beats explicitly');
  });

  it('takes :beats, sharing what is left among untimed chords', () => {
    expect(shape(chartFromBars('F:1 G7:2', { ...OPTS, beatsPerBar: 3 }))).toEqual([['F', 0, 1], ['G7', 1, 2]]);
    expect(shape(chartFromBars('C:1 G7:1 C', OPTS))).toEqual([['C', 0, 1], ['G7', 1, 1], ['C', 2, 2]]);
    expect(shape(chartFromBars('Am:3 G', OPTS))).toEqual([['Am', 0, 3], ['G', 3, 1]]);
  });

  it('repeats the previous bar with %, as separate events', () => {
    expect(shape(chartFromBars('C | % | F G | %', OPTS))).toEqual([
      ['C', 0, 4], ['C', 4, 4], ['F', 8, 2], ['G', 10, 2], ['F', 12, 2], ['G', 14, 2],
    ]);
    expect(() => chartFromBars('% | C', OPTS)).toThrow('Bar 1');
  });

  it('keeps identical consecutive chords as one event per bar', () => {
    expect(chartFromBars('C|C|C', OPTS).events).toHaveLength(3);
  });

  it('throws when a bar does not add up', () => {
    expect(() => chartFromBars('C | F:3', OPTS)).toThrow(/^Bar 2: /);
    expect(() => chartFromBars('C:2 F:3', OPTS)).toThrow(/^Bar 1: /);
    expect(() => chartFromBars('C:4 F', OPTS)).toThrow(/^Bar 1: /);
    expect(() => chartFromBars('C:x', OPTS)).toThrow(/^Bar 1: /);
  });

  it('throws on empty bars and bad chords, naming the bar', () => {
    expect(() => chartFromBars('C || F', OPTS)).toThrow(/^Bar 2: /);
    expect(() => chartFromBars('C | H7', OPTS)).toThrow(/^Bar 2: /);
    expect(() => chartFromBars('  ', OPTS)).toThrow();
  });

  it('repeats the whole chart and sets totalBeats = bars × beatsPerBar × repeats', () => {
    const chart = chartFromBars('C | F:1 G7:2', { key: 'C', beatsPerBar: 3, bpm: 90, repeats: 3 });
    expect(chart.totalBeats).toBe(2 * 3 * 3);
    expect(chart.events).toHaveLength(9);
    expect(shape(chart).slice(3, 6)).toEqual([['C', 6, 3], ['F', 9, 1], ['G7', 10, 2]]);
    const starts = chart.events.map((e) => e.startBeat);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    const last = chart.events[chart.events.length - 1];
    expect(last.startBeat + last.beats).toBe(chart.totalBeats);
    expect(() => chartFromBars('C', { ...OPTS, repeats: 0 })).toThrow();
  });

  it('keeps mode and slash chords, and gives each event its own chord object', () => {
    const chart = chartFromBars('Am | G/B | Am', { key: 'C', mode: 'minor', beatsPerBar: 4, bpm: 80 });
    expect(chart.mode).toBe('minor');
    expect(chart.events[1].chord.bass).toBe(11);
    expect(chart.events[0].chord).not.toBe(chart.events[2].chord);
  });
});
