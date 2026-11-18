/** One active song on Home: role, chords, stage, progress, actions, remove-with-confirm. */
import { useState } from 'react';
import { chartSymbols } from '../../../core/theory';
import type { Song, SongProgress } from '../../../core/types';
import { STAGE_INFO } from '../../../practice/coach';
import { Modal, ProgressBar, StageBadge } from '../../components/common';
import { ROLE_HINT, chordPreview, joinTitles, relativeDay, stageIndex, type SongRole } from './homeModel';

const ROLE_CHIP: Record<SongRole, string> = { Stretch: 'chip-warn', Comfort: 'chip-teal', Fun: 'chip-accent' };

export interface ActiveSongCardProps {
  song: Song;
  progress?: SongProgress;
  role?: SongRole;
  /** Titles of related songs ("This loop also appears in …"), shown when non-empty. */
  related?: string[];
  today: Date;
  onPractise: () => void;
  onMemory: () => void;
  onColour: () => void;
  onRemove: () => void;
  onGraduate: () => void;
}

export function ActiveSongCard({ song, progress, role, related, today, onPractise, onMemory, onColour, onRemove, onGraduate }: ActiveSongCardProps): JSX.Element {
  const [confirming, setConfirming] = useState(false);
  const stage = progress?.stage ?? 'chords';
  const idx = stageIndex(stage);
  const preview = chordPreview(chartSymbols(song.chart));
  const last = relativeDay(progress?.lastPracticed, today);
  const titleId = `hm-song-${song.id}`;

  return (
    <article className="card hm-song" aria-labelledby={titleId} data-song={song.id}>
      <div className="hm-song-top">
        {role ? (
          <span className={`chip ${ROLE_CHIP[role]} hm-role`} title={ROLE_HINT[role]}>{role}</span>
        ) : <span />}
        <button
          type="button"
          className="btn btn-ghost btn-sm hm-remove"
          onClick={() => setConfirming(true)}
          aria-label={`Remove ${song.title} from your active songs`}
          title="Remove from active songs"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      <h4 id={titleId} className="hm-song-title">{song.title}</h4>
      {song.artist && <p className="muted small hm-song-artist">{song.artist}</p>}

      <ul className="hm-chords" aria-label="Chords">
        {preview.chords.map((c, i) => <li key={i}>{c}</li>)}
        {preview.more && <li className="hm-chords-more" aria-label="and more">…</li>}
      </ul>

      <div className="hm-song-stage">
        <StageBadge stage={stage} short />
        <p className="small hm-song-goal">{STAGE_INFO[stage].goal}</p>
        <ProgressBar value={idx / 4} label="Song journey" />
        <p className="muted small hm-song-meta">
          {last ? `Last played ${last}` : 'Not played yet — the first go is the fun one'}
          {progress && progress.bestAccuracy > 0 && <> · best {Math.round(progress.bestAccuracy * 100)}%</>}
        </p>
      </div>

      <div className="hm-song-actions">
        <button type="button" className="btn hm-song-main" onClick={onPractise}>Practise</button>
        <button type="button" className="btn btn-sm" onClick={onMemory}>Memory game</button>
        <button type="button" className="btn btn-sm" onClick={onColour}>Colour lab</button>
      </div>

      {stage === 'done' && (
        <button type="button" className="btn btn-sm btn-ghost hm-graduate" onClick={onGraduate}>
          ✓ Move to your repertoire
        </button>
      )}

      {related && related.length > 0 && (
        <p className="small muted hm-related">
          <span aria-hidden="true">↻ </span>This loop also appears in {joinTitles(related)}.
        </p>
      )}

      {confirming && (
        <Modal
          title={`Take “${song.title}” off your list?`}
          onClose={() => setConfirming(false)}
          footer={
            <div className="row hm-modal-actions">
              <button type="button" className="btn" onClick={() => setConfirming(false)}>Keep it</button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => { setConfirming(false); onRemove(); }}
              >
                Remove
              </button>
            </div>
          }
        >
          <p>Your progress is kept safe — add it back from the Library any time and carry on where you were.</p>
        </Modal>
      )}
    </article>
  );
}
