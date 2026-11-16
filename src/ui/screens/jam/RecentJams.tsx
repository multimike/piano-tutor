/**
 * RecentJams: the learner's newest jams (from songProgress, newest first). "Play" opens Practice on that
 * jam; "Edit" loads it into the pickers above so one thing can be changed.
 */
import { findSong } from '../../../core/curriculum';
import type { JamRow } from '../../../core/jams';
import type { JamCombo, Profile } from '../../../core/types';
import { StageBadge } from '../../components/common';

export interface RecentJamsProps {
  rows: JamRow[];
  profile: Profile;
  onPlay(songId: string): void;
  onEdit(combo: JamCombo): void;
}

export function RecentJams({ rows, profile, onPlay, onEdit }: RecentJamsProps): JSX.Element {
  if (rows.length === 0) {
    return <p className="muted jm-empty">No jams yet. Your first one is ready above: a pattern from the sheets on G – D – Em – C.</p>;
  }
  return (
    <ul className="jm-recent">
      {rows.map((row) => {
        const title = findSong(row.songId, profile)?.title ?? row.songId;
        return (
          <li key={row.songId} className="jm-recent-row" data-song-id={row.songId}>
            <div className="jm-recent-info">
              <span className="jm-recent-title">{title}</span>
              <span className="jm-recent-meta">
                <StageBadge stage={row.progress.stage} short />
                <span className="small muted">Best {Math.round(row.progress.bestAccuracy * 100)}%</span>
              </span>
            </div>
            <div className="jm-recent-actions">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => onPlay(row.songId)}>
                Play<span className="cm-sr-only"> {title}</span>
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => onEdit(row.combo)}>
                Edit<span className="cm-sr-only"> {title}</span>
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
