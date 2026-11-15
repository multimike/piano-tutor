import { describe, expect, it } from 'vitest';
import { CAROL_INFO, CAROL_NOTES, CAROL_PICKUP_NOTE, CHRISTMAS_SONGS, carolShips } from './carols';
import { arrange, getStyle, hasStyle } from './patterns';
import { chordSymbol, parseChordSymbol } from './theory';
import { hasPlayerNotes } from '../practice/engine';

/** Bars (per pass) × repeats from the courses spec §7 table, as checked against the scores. */
const EXPECTED: Record<string, { meter: 3 | 4; bars: number; repeats?: number; pickup: boolean }> = {
  'carol-jingle-bells': { meter: 4, bars: 32, pickup: false },
  'carol-silent-night': { meter: 3, bars: 24, pickup: false },
  'carol-we-wish': { meter: 3, bars: 8, repeats: 3, pickup: true },
  'carol-deck-halls': { meter: 4, bars: 16, pickup: false },
  'carol-christmas-tree': { meter: 3, bars: 16, pickup: true },
  'carol-housetop': { meter: 4, bars: 16, pickup: false },
  'carol-jolly-old': { meter: 4, bars: 16, pickup: false },
};

const info = (id: string) => CAROL_INFO.find((c) => c.id === id);

describe('CHRISTMAS_SONGS', () => {
  it('ships the three HIGH carols at least', () => {
    const ids = CHRISTMAS_SONGS.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(['carol-jingle-bells', 'carol-silent-night', 'carol-we-wish']));
  });

  it('has unique carol-* ids, the christmas tags and Traditional built-in songs', () => {
    const ids = CHRISTMAS_SONGS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of CHRISTMAS_SONGS) {
      expect(s.id).toMatch(/^carol-[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(s.id).not.toContain('--');
      expect(s.source).toBe('builtin');
      expect(s.artist).toBe('Traditional');
      expect(s.tags).toEqual(['christmas', 'carol', s.chart.beatsPerBar === 3 ? 'three-four' : 'four-four']);
      expect(s.title.length).toBeGreaterThan(0);
    }
  });

  it('only ships HIGH carols, or MEDIUM/DRAFT ones that were verified', () => {
    for (const s of CHRISTMAS_SONGS) {
      const i = info(s.id);
      expect(i, s.id).toBeDefined();
      expect(carolShips(i!)).toBe(true);
      if (i!.confidence !== 'high') expect(i!.verified, s.id).toBe(true);
    }
    // Every unverified draft stays out.
    for (const i of CAROL_INFO.filter((c) => c.confidence !== 'high' && !c.verified)) {
      expect(CHRISTMAS_SONGS.some((s) => s.id === i.id), i.id).toBe(false);
    }
    expect(new Set(CAROL_INFO.map((c) => c.id)).size).toBe(CAROL_INFO.length);
  });

  it('matches the checked meter, bar count and pickup of each carol', () => {
    expect(CHRISTMAS_SONGS.map((s) => s.id).sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const s of CHRISTMAS_SONGS) {
      const e = EXPECTED[s.id];
      expect(s.chart.beatsPerBar, s.id).toBe(e.meter);
      expect(s.chart.totalBeats, s.id).toBe(e.bars * e.meter * (e.repeats ?? 1));
      expect(info(s.id)!.pickup, s.id).toBe(e.pickup);
      const last = s.chart.events[s.chart.events.length - 1];
      expect(last.startBeat + last.beats, s.id).toBe(s.chart.totalBeats);
    }
  });

  it('starts and ends on the home chord, and every chord parses', () => {
    for (const s of CHRISTMAS_SONGS) {
      const symbols = s.chart.events.map((e) => chordSymbol(e.chord, s.chart.key, s.chart.mode));
      for (const sym of symbols) expect(() => parseChordSymbol(sym), `${s.id} ${sym}`).not.toThrow();
      expect(symbols[0], s.id).toBe(s.chart.key);
      expect(symbols[symbols.length - 1], s.id).toBe(s.chart.key);
    }
  });

  it('uses a default style that works in its meter (waltz only on 3/4)', () => {
    for (const s of CHRISTMAS_SONGS) {
      expect(hasStyle(s.defaultStyleId), s.id).toBe(true);
      const style = getStyle(s.defaultStyleId);
      if (style.beatsPerBar === 3) expect(s.chart.beatsPerBar, s.id).toBe(3);
      if (s.defaultStyleId === 'waltz') expect(s.chart.beatsPerBar, s.id).toBe(3);
    }
  });

  it('arranges in its default style with notes for each hand', () => {
    for (const s of CHRISTMAS_SONGS) {
      const arr = arrange(s.chart, s.defaultStyleId);
      expect(arr.notes.length, s.id).toBeGreaterThan(0);
      expect(hasPlayerNotes(arr, 'right'), s.id).toBe(true);
      expect(hasPlayerNotes(arr, 'left'), s.id).toBe(true);
      expect(hasPlayerNotes(arrange(s.chart, s.defaultStyleId, { lhSimple: true }), 'both'), s.id).toBe(true);
    }
  });

  it('says it is a chord chart only, with the pickup sentence only for pickup carols', () => {
    for (const s of CHRISTMAS_SONGS) {
      expect(s.notes, s.id).toContain('Chord chart only');
      const pickup = info(s.id)!.pickup;
      expect(s.notes, s.id).toBe(CAROL_NOTES + (pickup ? CAROL_PICKUP_NOTE : ''));
      expect(s.notes!.includes('pickup'), s.id).toBe(pickup);
    }
  });

  it('carries no melody or lyrics: chords only, no reference part', () => {
    for (const s of CHRISTMAS_SONGS) {
      expect(s.reference, s.id).toBeUndefined();
      expect(s.backingTracks, s.id).toBeUndefined();
    }
  });
});
