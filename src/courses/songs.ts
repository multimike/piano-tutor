/**
 * Course lesson steps as playable Songs. Practice, memory and colour steps get the song id
 * `course-<lessonId>--<stepId>` (see core/songIds) and are resolved by curriculum.findSong through
 * courseSong(). Pure. Never imports curriculum (curriculum imports this module).
 */
import type { ChordChart, Song } from '../core/types';
import { chartFromNumerals } from '../core/theory';
import { chartFromBars } from '../core/chartText';
import { getStyle, hasStyle } from '../core/patterns';
import { courseSongId, parseCourseSongId } from '../core/songIds';
import type { Catalog, ChartSpec, LessonRef, SongStep } from './types';

export { courseSongId, parseCourseSongId, COURSE_SONG_PREFIX } from '../core/songIds';

const FALLBACK_BPM = 80;
/** Default charts loop to at least this many bars. */
const MIN_BARS = 8;

/** A comfortable tempo for a style: a quarter of the way into its bpm range (rounded); 80 when unknown. */
export function defaultBpm(styleId: string | undefined): number {
  if (!styleId || !hasStyle(styleId)) return FALLBACK_BPM;
  const [lo, hi] = getStyle(styleId).bpmRange;
  return Math.round(lo + 0.25 * (hi - lo));
}

/** Bars written in a bar string ('C | F G | %'), ignoring an optional leading/trailing '|'. */
function barsInText(bars: string): number {
  return bars
    .split('|')
    .map((b) => b.trim())
    .filter((b) => b !== '').length;
}

function defaultRepeats(barsInSpec: number): number {
  return Math.max(1, Math.ceil(MIN_BARS / Math.max(1, barsInSpec)));
}

/**
 * Build the chord chart a ChartSpec describes.
 * - 'numerals' → chartFromNumerals; 'bars' → chartFromBars; 'song' → that song's chart (throws when unknown),
 *   with bpm replaced when spec.bpm is given.
 * - bpm defaults to defaultBpm(styleId); repeats default to ceil(8 / bars in the spec), so loops are ≥ 8 bars;
 *   beatsPerBar defaults to 3 for 'waltz', else 4.
 */
export function chartForSpec(
  spec: ChartSpec,
  styleId: string | undefined,
  resolve: (songId: string) => Song | undefined,
): ChordChart {
  if (spec.from === 'song') {
    const song = resolve(spec.songId);
    if (!song) throw new Error(`Unknown song "${spec.songId}"`);
    const chart = { ...song.chart, events: song.chart.events.map((e) => ({ ...e, chord: { ...e.chord } })) };
    if (spec.bpm !== undefined) chart.bpm = spec.bpm;
    return chart;
  }
  const bpm = spec.bpm ?? defaultBpm(styleId);
  const defaultBpb: 3 | 4 = styleId === 'waltz' ? 3 : 4;
  if (spec.from === 'numerals') {
    const barsPerChord = spec.barsPerChord ?? 1;
    const bars = spec.numerals.length * barsPerChord;
    return chartFromNumerals(spec.numerals, {
      key: spec.key,
      mode: spec.mode ?? 'major',
      beatsPerBar: spec.beatsPerBar ?? defaultBpb,
      bpm,
      barsPerChord,
      repeats: spec.repeats ?? defaultRepeats(bars),
    });
  }
  return chartFromBars(spec.bars, {
    key: spec.key,
    mode: spec.mode ?? 'major',
    beatsPerBar: spec.beatsPerBar,
    bpm,
    repeats: spec.repeats ?? defaultRepeats(barsInText(spec.bars)),
  });
}

/** Number of bars in a chart (totalBeats / beatsPerBar). */
export function chartBars(chart: ChordChart): number {
  return chart.beatsPerBar > 0 ? chart.totalBeats / chart.beatsPerBar : 0;
}

/** The Song a practice, memory or colour step plays. */
export function songForStep(ref: LessonRef, step: SongStep, resolve: (songId: string) => Song | undefined): Song {
  const styleId = step.kind === 'practice' ? step.styleId : undefined;
  return {
    id: courseSongId(ref.lesson.id, step.id),
    title: ref.lesson.title,
    source: 'progression',
    chart: chartForSpec(step.chart, styleId, resolve),
    defaultStyleId: step.kind === 'practice' ? step.styleId : 'pulse',
    tags: ['course', ref.course.id],
    notes: step.text,
  };
}

/**
 * Resolve a `course-<lessonId>--<stepId>` id. Undefined for an unparsable id, an unknown lesson or
 * step, a step that is not a practice/memory/colour step, or a chart that cannot be built.
 */
export function courseSong(id: string, catalog: Catalog, resolve: (songId: string) => Song | undefined): Song | undefined {
  const parsed = parseCourseSongId(id);
  if (!parsed) return undefined;
  const ref = catalog.findLesson(parsed.lessonId);
  if (!ref) return undefined;
  const step = ref.lesson.steps.find((s) => s.id === parsed.stepId);
  if (!step || (step.kind !== 'practice' && step.kind !== 'memory' && step.kind !== 'colour')) return undefined;
  try {
    return songForStep(ref, step, resolve);
  } catch {
    return undefined;
  }
}
