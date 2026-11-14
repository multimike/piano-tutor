/**
 * Horizontal strip of the chart's chords with the current one highlighted and the next one hinted.
 * CONTRACT: shows chord symbols (chordSymbol in chart key) and optional roman numerals; bar boundaries;
 * current = big + accent; next = outlined "up next". Scrolls to keep current visible. Compact on mobile.
 */
import type { ChordChart } from '../../core/types';

export interface ChordStripProps {
  chart: ChordChart;
  currentIndex: number;
  showRoman?: boolean;
  /** Highlight a range of event indexes (e.g. memory chunk). */
  highlight?: number[];
  onSelect?: (index: number) => void;
}

export function ChordStrip(_props: ChordStripProps): JSX.Element { throw new Error('TODO'); }
