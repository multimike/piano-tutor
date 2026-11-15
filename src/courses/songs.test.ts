import { describe, it, expect, vi } from 'vitest';
import type { ChordChart, Song } from '../core/types';
import { chartFromSymbols } from '../core/theory';
import { getStyle } from '../core/patterns';

// chartFromBars belongs to another package; a stand-in checks what songs.ts passes it.
vi.mock('../core/chartText', () => ({
  chartFromBars: vi.fn((bars: string, opts: { key: ChordChart['key']; beatsPerBar: number; bpm: number; repeats?: number }): ChordChart => {
    const n = bars.split('|').filter((b) => b.trim() !== '').length;
    const total = n * opts.beatsPerBar * (opts.repeats ?? 1);
    return { key: opts.key, mode: 'major', beatsPerBar: opts.beatsPerBar, bpm: opts.bpm, events: [], totalBeats: total };
  }),
}));

import { chartFromBars } from '../core/chartText';
import { chartBars, chartForSpec, courseSong, courseSongId, defaultBpm, parseCourseSongId, songForStep, COURSE_SONG_PREFIX } from './songs';
import { FIXTURE_CATALOG } from './testFixtures';

const CAROL: Song = {
  id: 'carol-test',
  title: 'Test carol',
  source: 'builtin',
  chart: chartFromSymbols(['C', 'F', 'G', 'C'], { key: 'C', beatsPerBar: 3, bpm: 100 }),
  defaultStyleId: 'waltz',
  tags: ['christmas'],
};
const resolve = (id: string): Song | undefined => (id === CAROL.id ? CAROL : undefined);

describe('course song ids', () => {
  it('round-trips and rejects ids with extra or missing parts', () => {
    expect(COURSE_SONG_PREFIX).toBe('course-');
    const id = courseSongId('fs-c-chord', 'pr1');
    expect(id).toBe('course-fs-c-chord--pr1');
    expect(parseCourseSongId(id)).toEqual({ lessonId: 'fs-c-chord', stepId: 'pr1' });
    expect(parseCourseSongId('course-a--b--c')).toBeNull();
    expect(parseCourseSongId('course---b')).toBeNull();
    expect(parseCourseSongId('course-a--')).toBeNull();
    expect(parseCourseSongId('path-a--b')).toBeNull();
  });
});

describe('chartForSpec', () => {
  it('defaultBpm is a quarter into the style range, else 80', () => {
    const [lo, hi] = getStyle('pulse').bpmRange;
    expect(defaultBpm('pulse')).toBe(Math.round(lo + 0.25 * (hi - lo)));
    expect(defaultBpm('no-such-style')).toBe(80);
    expect(defaultBpm(undefined)).toBe(80);
  });

  it('numerals: default repeats give at least 8 bars; waltz defaults to 3/4', () => {
    const four = chartForSpec({ from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' }, 'whole', resolve);
    expect(chartBars(four)).toBe(8);
    expect(four.beatsPerBar).toBe(4);
    expect(four.bpm).toBe(defaultBpm('whole'));
    const three = chartForSpec({ from: 'numerals', numerals: ['I', 'IV', 'V'], key: 'G' }, 'waltz', resolve);
    expect(three.beatsPerBar).toBe(3);
    expect(chartBars(three)).toBe(9); // ceil(8/3) = 3 repeats of 3 bars
    const twelve = chartForSpec({ from: 'numerals', numerals: Array(12).fill('I'), key: 'C' }, 'pulse', resolve);
    expect(chartBars(twelve)).toBe(12);
    const slow = chartForSpec({ from: 'numerals', numerals: ['I', 'IV'], key: 'C', barsPerChord: 2, repeats: 1, bpm: 70 }, 'pulse', resolve);
    expect(chartBars(slow)).toBe(4);
    expect(slow.bpm).toBe(70);
  });

  it('bars: passes key, meter, bpm and default repeats to chartFromBars', () => {
    const chart = chartForSpec({ from: 'bars', bars: '| C | C | F | G |', key: 'C', beatsPerBar: 4 }, 'pulse', resolve);
    expect(chartFromBars).toHaveBeenCalledWith('| C | C | F | G |', { key: 'C', mode: 'major', beatsPerBar: 4, bpm: defaultBpm('pulse'), repeats: 2 });
    expect(chartBars(chart)).toBe(8);
    chartForSpec({ from: 'bars', bars: 'C|F|G|C|C|F|G|C|C|F|G|C', key: 'C', beatsPerBar: 3, repeats: 1, bpm: 90 }, 'waltz', resolve);
    expect(chartFromBars).toHaveBeenLastCalledWith('C|F|G|C|C|F|G|C|C|F|G|C', { key: 'C', mode: 'major', beatsPerBar: 3, bpm: 90, repeats: 1 });
  });

  it("song: uses the song's chart, with a bpm override, and throws when unknown", () => {
    const plain = chartForSpec({ from: 'song', songId: 'carol-test' }, 'pulse', resolve);
    expect(plain.bpm).toBe(100);
    expect(plain.events).toEqual(CAROL.chart.events);
    const faster = chartForSpec({ from: 'song', songId: 'carol-test', bpm: 120 }, 'pulse', resolve);
    expect(faster.bpm).toBe(120);
    expect(CAROL.chart.bpm).toBe(100); // not mutated
    expect(() => chartForSpec({ from: 'song', songId: 'nope' }, 'pulse', resolve)).toThrow(/Unknown song/);
  });
});

describe('songForStep / courseSong', () => {
  it('builds the practice song with the step style and course tags', () => {
    const ref = FIXTURE_CATALOG.findLesson('fs-fx-loop')!;
    const step = ref.lesson.steps.find((s) => s.id === 'pr1');
    if (step?.kind !== 'practice') throw new Error('fixture');
    const song = songForStep(ref, step, resolve);
    expect(song).toMatchObject({
      id: 'course-fs-fx-loop--pr1',
      title: 'Your first loop',
      source: 'progression',
      defaultStyleId: 'whole',
      tags: ['course', 'first-steps'],
      notes: step.text,
    });
    expect(chartBars(song.chart)).toBeGreaterThanOrEqual(8);
  });

  it('memory and colour steps get the pulse style; other ids resolve to undefined', () => {
    expect(courseSong('course-fs-fx-ear--m1', FIXTURE_CATALOG, resolve)?.defaultStyleId).toBe('pulse');
    expect(courseSong('course-fs-fx-ear--c1', FIXTURE_CATALOG, resolve)?.id).toBe('course-fs-fx-ear--c1');
    expect(courseSong('course-fs-fx-ear--d1', FIXTURE_CATALOG, resolve)).toBeUndefined(); // a quiz step
    expect(courseSong('course-fs-fx-ear--zz', FIXTURE_CATALOG, resolve)).toBeUndefined();
    expect(courseSong('course-nope--pr1', FIXTURE_CATALOG, resolve)).toBeUndefined();
    expect(courseSong('course-fs-fx-loop', FIXTURE_CATALOG, resolve)).toBeUndefined();
    expect(courseSong('prog-pop-axis', FIXTURE_CATALOG, resolve)).toBeUndefined();
  });
});
