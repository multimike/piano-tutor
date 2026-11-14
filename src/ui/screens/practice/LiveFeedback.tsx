/** Live feedback while playing: latest chord change, colour naming, accuracy so far. */
import type { PracticeMode } from '../../../core/types';
import type { LiveView } from './usePracticeSession';
import { gapText, pct } from './helpers';

/** A tiny bar trend of the last few gaps of one change (shorter = quicker). */
function Trend({ gaps, mode }: { gaps: number[]; mode: PracticeMode }): JSX.Element | null {
  const xs = gaps.slice(-8).map(g => (mode === 'wait' ? Math.max(0, g) : Math.abs(g)));
  if (xs.length < 2) return null;
  const max = Math.max(...xs, 1);
  return (
    <span className="pr-trend" aria-hidden="true">
      {xs.map((x, i) => <i key={i} style={{ height: `${Math.max(12, (x / max) * 100)}%` }} />)}
    </span>
  );
}

export function LiveFeedback({ view }: { view: LiveView }): JSX.Element {
  const { latest, colour, mode } = view;
  const recent = [...view.transitions].sort((a, b) => (a.key === latest?.key ? -1 : b.key === latest?.key ? 1 : 0)).slice(0, 4);
  return (
    <section className="card pr-live" aria-labelledby="pr-live-h">
      <h2 id="pr-live-h" className="pr-card-title">How it's going</h2>

      <div className="pr-live-msgs" aria-live="polite" aria-atomic="false">
        {latest ? (
          <p className="pr-change" key={latest.seq}>
            <span className="pr-change-key">{latest.key}</span>
            <span className="pr-change-ms mono">{gapText(latest.ms, mode)}</span>
            {latest.trend && <span className="pr-change-trend">{latest.trend}</span>}
          </p>
        ) : (
          <p className="pr-change pr-change-empty muted">
            {mode === 'wait' ? 'Your chord changes will show up here — how quickly you find each new chord.' : 'Your chord changes will show up here — how close to the beat they land.'}
          </p>
        )}
        {colour && <p className="pr-colour"><span aria-hidden="true">🎨 </span>{colour}</p>}
      </div>

      <div className="pr-live-stats">
        <div className="stat">
          <span className="stat-value">{view.stepsTotal ? pct(view.accuracy) : '—'}</span>
          <span className="stat-label">{view.stepsTotal ? `${view.stepsHit} of ${view.stepsTotal} landed` : 'accuracy so far'}</span>
        </div>
        <div className="stat">
          <span className="stat-value">{view.loops + 1}</span>
          <span className="stat-label">time through</span>
        </div>
        <div className="stat">
          <span className="stat-value mono">{Math.floor(view.elapsedSec / 60)}:{String(view.elapsedSec % 60).padStart(2, '0')}</span>
          <span className="stat-label">minutes played</span>
        </div>
      </div>

      {recent.length > 0 && (
        <ul className="pr-changes" aria-label="Chord changes this session">
          {recent.map(t => (
            <li key={t.key} className={t.key === latest?.key ? 'pr-changes-latest' : undefined}>
              <span className="pr-changes-key">{t.key}</span>
              <Trend gaps={t.gaps} mode={mode} />
              <span className="mono small">{gapText(t.gaps[t.gaps.length - 1], mode)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
