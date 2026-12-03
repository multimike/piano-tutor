/**
 * Horizontal strip of the chart's chords with the current one highlighted and the next one hinted.
 * CONTRACT: shows chord symbols (chordSymbol in chart key) and optional roman numerals; bar boundaries;
 * current = big + accent; next = outlined "up next". Scrolls to keep current visible. Compact on mobile.
 * With onSelect every chord is a button; `selected` marks the one picked (aria-pressed) and `selectHint`
 * says once, in the strip's name, what choosing a chord does.
 */
import { memo, useEffect, useMemo, useRef } from 'react';
import type { ChordChart } from '../../core/types';
import { chordSymbol, chordToRoman } from '../../core/theory';
import './components.css';

export interface ChordStripProps {
  chart: ChordChart;
  currentIndex: number;
  showRoman?: boolean;
  /** Highlight a range of event indexes (e.g. memory chunk). */
  highlight?: number[];
  onSelect?: (index: number) => void;
  /** The picked chord (with onSelect): drawn as picked and announced as pressed; -1 = none picked yet. */
  selected?: number;
  /** What choosing a chord does, added once to the strip's name (with onSelect). */
  selectHint?: string;
  /** Accessible name of the strip (default "Chord chart"). */
  ariaLabel?: string;
  className?: string;
}

interface CellInfo {
  symbol: string;
  roman: string;
  beats: number;
  /** 1-based bar number when this chord starts a bar (shows a bar line), else 0. */
  barStart: number;
}

type CellRole = 'current' | 'next' | '';

interface CellProps {
  index: number;
  info: CellInfo;
  role: CellRole;
  highlighted: boolean;
  showRoman: boolean;
  onSelect?: (index: number) => void;
  /** undefined: the strip has no picked chord (no aria-pressed). */
  picked?: boolean;
}

const Cell = memo(function Cell({ index, info, role, highlighted, showRoman, onSelect, picked }: CellProps) {
  const cls = [
    'cs-cell',
    role && `cs-${role}`,
    highlighted && 'cs-hl',
    picked && 'cs-picked',
    info.barStart > 0 && 'cs-bar-start',
  ].filter(Boolean).join(' ');
  const span = Math.max(1, Math.min(info.beats, 4));
  const content = (
    <>
      {role === 'next' && <span className="cs-tag">up next</span>}
      <span className="cs-symbol">{info.symbol}</span>
      {showRoman && <span className="cs-roman">{info.roman}</span>}
    </>
  );
  const label = `${info.symbol}${showRoman ? ` (${info.roman})` : ''}, ${info.beats} beat${info.beats === 1 ? '' : 's'}${role === 'current' ? ', now' : role === 'next' ? ', up next' : ''}`;
  return (
    <li
      className={cls}
      style={{ ['--cs-span' as string]: span }}
      data-index={index}
      aria-current={role === 'current' ? 'step' : undefined}
    >
      {info.barStart > 0 && <span className="cs-barno" aria-hidden="true">{info.barStart}</span>}
      {onSelect ? (
        <button
          type="button"
          className="cs-face"
          onClick={() => onSelect(index)}
          aria-label={label}
          aria-pressed={picked}
        >
          {content}
        </button>
      ) : (
        <div className="cs-face">
          {content}
          {role === 'current' && <span className="cm-sr-only">, now</span>}
        </div>
      )}
    </li>
  );
});

export function ChordStrip({ chart, currentIndex, showRoman = false, highlight, onSelect, selected, selectHint, ariaLabel, className }: ChordStripProps): JSX.Element {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const cells = useMemo<CellInfo[]>(() => {
    const bpb = chart.beatsPerBar > 0 ? chart.beatsPerBar : 4;
    let lastBar = -1;
    return chart.events.map(ev => {
      let roman = '';
      try { roman = chordToRoman(ev.chord, chart.key, chart.mode); } catch { roman = ''; }
      const bar = Math.floor(ev.startBeat / bpb + 1e-6);
      const startsBar = bar !== lastBar;
      lastBar = Math.floor((ev.startBeat + ev.beats) / bpb - 1e-6);
      return {
        symbol: chordSymbol(ev.chord, chart.key, chart.mode),
        roman,
        beats: ev.beats,
        barStart: startsBar ? bar + 1 : 0,
      };
    });
  }, [chart]);

  const hl = useMemo(() => new Set(highlight ?? []), [highlight]);
  const n = cells.length;
  const cur = currentIndex >= 0 && currentIndex < n ? currentIndex : -1;
  const next = cur >= 0 && n > 1 ? (cur + 1) % n : -1;

  // Keep the current chord in view (horizontal scroll only — never moves the page).
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || cur < 0) return;
    const el = scroller.querySelector<HTMLElement>(`[data-index="${cur}"]`);
    if (!el) return;
    const left = el.offsetLeft - scroller.offsetLeft;
    const target = left - scroller.clientWidth * 0.3;
    const visible = left >= scroller.scrollLeft && left + el.offsetWidth <= scroller.scrollLeft + scroller.clientWidth;
    if (visible && cur !== 0) return;
    if (typeof scroller.scrollTo === 'function') {
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scroller.scrollTo({ left: Math.max(0, target), behavior: reduce ? 'auto' : 'smooth' });
    } else {
      scroller.scrollLeft = Math.max(0, target);
    }
  }, [cur]);

  return (
    <div className={`cs-strip${className ? ` ${className}` : ''}`} ref={scrollerRef}>
      <ol className="cs-list" aria-label={`${ariaLabel ?? 'Chord chart'}${onSelect && selectHint ? ` — ${selectHint}` : ''}`}>
        {cells.map((info, i) => (
          <Cell
            key={i}
            index={i}
            info={info}
            role={i === cur ? 'current' : i === next ? 'next' : ''}
            highlighted={hl.has(i)}
            showRoman={showRoman}
            onSelect={onSelect}
            picked={onSelect && selected !== undefined ? i === selected : undefined}
          />
        ))}
      </ol>
    </div>
  );
}
