/**
 * Easy chords: every chord played as its plain three-note version — G7 → G, Dm7 → Dm, Cmaj7 → C,
 * Bm7♭5 → B°, Csus4 stays, a slash bass is dropped (C/E → C). The timing never changes, so a song's
 * hummed tune and karaoke words still line up. Practice offers it for songs that have such chords, and
 * playing levels 1 and 2 switch it on. Pure.
 */
import type { Chord, ChordChart, ChordQuality } from './types';

const EASY: Partial<Record<ChordQuality, ChordQuality>> = {
  '7': 'maj', maj7: 'maj', '6': 'maj', '9': 'maj', maj9: 'maj', add9: 'maj',
  m7: 'min', m6: 'min', m9: 'min', madd9: 'min',
  m7b5: 'dim', dim7: 'dim', '7sus4': 'sus4',
};

/** The chord's plain three-note version (unchanged when it already is one). */
export function easyChord(c: Chord): Chord {
  const quality = EASY[c.quality] ?? c.quality;
  return { root: c.root, quality };
}

/** True when easy chords would change something (a seventh, sixth, ninth or slash chord). */
export function hasHardChords(chart: ChordChart): boolean {
  return chart.events.some(e => e.chord.bass !== undefined || EASY[e.chord.quality] !== undefined);
}

/** The chart with easy chords (same events, same timing). Returns `chart` itself when nothing changes. */
export function easyChart(chart: ChordChart): ChordChart {
  if (!hasHardChords(chart)) return chart;
  return { ...chart, events: chart.events.map(e => ({ ...e, chord: easyChord(e.chord) })) };
}
