/**
 * PatternGrid: one bar of a pattern as a small static rhythm picture (prefix .pg-).
 *
 * Right-hand rows on top, a thin divider, then left-hand rows; row labels are letter names (no octaves).
 * Each note is a rounded block from its start to its end, on a grid of 8th-note columns with stronger
 * beat lines and the counts "1 & 2 & …" underneath. Accented notes are drawn solid, the rest softer.
 *
 * CONTRACT: purely a picture. No animation, no transitions, no keyboard, no GuideFrame and never the
 * lights: lit keys come only from the practice session.
 */
import type { PatternPicture } from '../../core/patternPicture';
import './PatternGrid.css';

export interface PatternGridProps {
  picture: PatternPicture;
  className?: string;
}

const WIDTH = 320;
const LABEL_W = 28;
const RIGHT_PAD = 4;
const LANE_H = 14;
const TOP_PAD = 4;
const DIVIDER_GAP = 4;
const NOTE_H = 10;

/** "1 & 2 & 3 & …" for 8th-note columns. */
export function countLabels(columns: number): string[] {
  return Array.from({ length: Math.max(0, columns) }, (_, c) => (c % 2 === 0 ? String(c / 2 + 1) : '&'));
}

export function PatternGrid({ picture, className }: PatternGridProps): JSX.Element {
  const { rhRows, lhRows, columns, beatsPerBar, notes, summary } = picture;
  const rows = rhRows.length + lhRows.length;
  const height = LANE_H * rows + 30;
  const gridW = WIDTH - LABEL_W - RIGHT_PAD;
  const cols = Math.max(1, columns);
  const colW = gridW / cols;
  const beatW = gridW / Math.max(1, beatsPerBar);
  const rhTop = TOP_PAD;
  const dividerY = rhTop + LANE_H * rhRows.length + DIVIDER_GAP / 2;
  const lhTop = rhTop + LANE_H * rhRows.length + (rhRows.length > 0 && lhRows.length > 0 ? DIVIDER_GAP : 0);
  const gridBottom = lhTop + LANE_H * lhRows.length;
  const countY = gridBottom + 14;
  const laneY = (hand: 'L' | 'R', row: number): number => (hand === 'R' ? rhTop : lhTop) + row * LANE_H;
  const x = (beat: number): number => LABEL_W + beat * beatW;

  return (
    <div className={`pg${className ? ` ${className}` : ''}`}>
      <svg
        className="pg-svg"
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={summary}
        preserveAspectRatio="xMinYMin meet"
      >
        {/* Lanes */}
        {rhRows.map((label, i) => (
          <g key={`r${i}`}>
            <rect className="pg-lane pg-lane-r" x={LABEL_W} y={laneY('R', i)} width={gridW} height={LANE_H} />
            <text className="pg-row-label" x={LABEL_W - 5} y={laneY('R', i) + LANE_H / 2} textAnchor="end" dominantBaseline="central">{label}</text>
          </g>
        ))}
        {lhRows.map((label, i) => (
          <g key={`l${i}`}>
            <rect className="pg-lane pg-lane-l" x={LABEL_W} y={laneY('L', i)} width={gridW} height={LANE_H} />
            <text className="pg-row-label" x={LABEL_W - 5} y={laneY('L', i) + LANE_H / 2} textAnchor="end" dominantBaseline="central">{label}</text>
          </g>
        ))}

        {/* Column lines: 8ths light, beats stronger, plus the bar end. */}
        {Array.from({ length: cols + 1 }, (_, c) => (
          <line
            key={`c${c}`}
            className={c % 2 === 0 ? 'pg-beat-line' : 'pg-col-line'}
            x1={LABEL_W + c * colW}
            x2={LABEL_W + c * colW}
            y1={rhTop}
            y2={gridBottom}
          />
        ))}

        {rhRows.length > 0 && lhRows.length > 0 && (
          <line className="pg-divider" x1={LABEL_W} x2={LABEL_W + gridW} y1={dividerY} y2={dividerY} />
        )}

        {/* Notes */}
        {notes.map((n, i) => {
          const left = x(n.start) + 1;
          const w = Math.max(3, n.beats * beatW - 2);
          return (
            <rect
              key={i}
              className={`pg-note ${n.hand === 'R' ? 'pg-note-r' : 'pg-note-l'}${n.accent ? ' pg-accent' : ''}`}
              x={left}
              y={laneY(n.hand, n.row) + (LANE_H - NOTE_H) / 2}
              width={Math.min(w, LABEL_W + gridW - left)}
              height={NOTE_H}
              rx={3}
              opacity={n.accent ? 1 : 0.7}
            />
          );
        })}

        {/* Counts */}
        {countLabels(cols).map((t, c) => (
          <text
            key={`t${c}`}
            className={`pg-count${c % 2 === 0 ? ' pg-count-beat' : ''}`}
            x={LABEL_W + c * colW + 2}
            y={countY}
            fontSize={10}
          >
            {t}
          </text>
        ))}
      </svg>
      <p className="pg-legend small muted" aria-hidden="true">
        <span className="pg-legend-item"><span className="pg-key pg-key-r" /> Right hand</span>
        <span className="pg-legend-item"><span className="pg-key pg-key-l" /> Left hand</span>
        <span className="pg-legend-item">Brighter = a little louder</span>
      </p>
    </div>
  );
}
