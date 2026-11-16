/**
 * JamProgress: what the learner has jammed so far, by pattern (mastery, how many progressions) or by
 * progression (best stage, patterns and keys). Choosing a row loads that pattern or those chords into
 * the pickers. Derived from songProgress and patternMastery only.
 */
import { useState } from 'react';
import { findProgression } from '../../../core/curriculum';
import { keyChipLabel, patternBoard, progressionBoard } from '../../../core/jams';
import type { Profile } from '../../../core/types';
import { ProgressBar, Segmented, StageBadge } from '../../components/common';

type View = 'patterns' | 'progressions';

export interface JamProgressProps {
  profile: Profile;
  onStyle(styleId: string): void;
  onProgression(progressionId: string): void;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function JamProgress({ profile, onStyle, onProgression }: JamProgressProps): JSX.Element {
  const [view, setView] = useState<View>('patterns');
  const patterns = patternBoard(profile);
  const progressions = progressionBoard(profile);

  if (patterns.length === 0 && progressions.length === 0) {
    return <p className="muted jm-empty">Play a jam and your patterns and progressions show up here.</p>;
  }

  return (
    <div className="stack jm-board">
      <Segmented<View>
        ariaLabel="Show progress by"
        value={view}
        onChange={setView}
        options={[{ value: 'patterns', label: 'Patterns' }, { value: 'progressions', label: 'Progressions' }]}
      />
      {view === 'patterns' ? (
        patterns.length === 0 ? (
          <p className="muted jm-empty">Play a jam and your patterns show up here.</p>
        ) : (
          <ul className="jm-board-list">
            {patterns.map((r) => (
              <li key={r.styleId} className="jm-board-row">
                <button type="button" className="jm-board-name" onClick={() => onStyle(r.styleId)}>
                  {r.name}<span className="cm-sr-only">: use this pattern</span>
                </button>
                <ProgressBar value={r.mastery} label={`${Math.round(r.mastery * 100)}% mastered`} />
                <span className="small muted">
                  {r.progressions > 0 ? `on ${plural(r.progressions, 'progression', 'progressions')}` : 'not in a jam yet'}
                </span>
              </li>
            ))}
          </ul>
        )
      ) : progressions.length === 0 ? (
        <p className="muted jm-empty">Play a jam and your progressions show up here.</p>
      ) : (
        <ul className="jm-board-list">
          {progressions.map((r) => {
            const mode = findProgression(r.progressionId)?.mode ?? 'major';
            return (
              <li key={r.progressionId} className="jm-board-row">
                <button type="button" className="jm-board-name" onClick={() => onProgression(r.progressionId)}>
                  {r.name}<span className="cm-sr-only">: use these chords</span>
                </button>
                <StageBadge stage={r.bestStage} short />
                <span className="small muted">
                  {plural(r.patterns, 'pattern', 'patterns')} · {r.keys.map((k) => keyChipLabel(k, mode)).join(', ')}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
