/**
 * Home's Jam card: the way into Jam (a chord progression × a pattern × a key). First time it invites you
 * to start; after that it offers your most recent jam again, or a new one. Derived from songProgress only
 * (core/jams.recentJams). It never touches the lights: lit keys only ever come from a practice session.
 * It sits under Home's "More to play", so its heading is an h3 and its buttons are secondary (Home's one
 * primary button belongs to Today's session).
 */
import { findSong } from '../../../core/curriculum';
import { recentJams } from '../../../core/jams';
import type { Profile } from '../../../core/types';
import { StageBadge } from '../../components/common';
import type { Screen } from '../../services';

export function JamCard({ profile, onGo }: { profile: Profile; onGo: (s: Screen) => void }): JSX.Element {
  const row = recentJams(profile, 1)[0];
  const song = row ? findSong(row.songId, profile) : undefined;

  if (!row || !song) {
    return (
      <section className="card hm-card hm-jam" aria-labelledby="hm-jam-h">
        <h3 id="hm-jam-h" className="hm-card-title">Jam with your patterns</h3>
        <p className="hm-jam-text">
          Put a pattern from the sheets on a chord progression, in any key. Hear it first, then play along.
        </p>
        <div>
          <button type="button" className="btn btn-sm" onClick={() => onGo({ name: 'jam' })}>
            Start jamming
          </button>
        </div>
      </section>
    );
  }

  const best = Math.round((row.progress.bestAccuracy ?? 0) * 100);
  return (
    <section className="card hm-card hm-jam" aria-labelledby="hm-jam-h">
      <h3 id="hm-jam-h" className="hm-card-title">Jam</h3>
      <p className="hm-jam-text">
        Last: <strong className="hm-jam-title">{song.title}</strong>
      </p>
      <p className="hm-jam-meta">
        <StageBadge stage={row.progress.stage} short />
        <span className="small muted">best {best}%</span>
      </p>
      <div className="row">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onGo({ name: 'practice', songId: row.songId })}
        >
          Jam again
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onGo({ name: 'jam' })}>
          New jam
        </button>
      </div>
    </section>
  );
}
