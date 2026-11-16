/** One song in the Library: what it is, how it sounds, and what you can do with it. */
import { useEffect, useId, type ReactNode } from 'react';
import type { Song } from '../../../core/types';
import { useApp, useProfile } from '../../AppContext';
import { SOURCE_LABEL, bpmLabel, chordPreview, feelLabel, keyLabel } from './libraryUtils';
import { hasPreview } from './songPreview';
import { useSongPreview } from './useSongPreview';

/** Under a built-in song's Listen button: what the preview is (and isn't). Built-ins are chord charts only. */
export const LISTEN_NOTE = "Chords and band only — the tune isn't included.";

export interface SongCardProps {
  song: Song;
  /** Extra content between the meta line and the chords (e.g. progression details). */
  children?: ReactNode;
  /** Extra chip(s) next to the source chip. */
  badges?: ReactNode;
  /** Shown for imported songs: asks the parent to confirm removal. */
  onRemove?: (song: Song) => void;
}

export function SongCard({ song, children, badges, onRemove }: SongCardProps): JSX.Element {
  const { services, navigate, toast } = useApp();
  const profile = useProfile();
  const titleId = useId();
  const listenNoteId = useId();
  const preview = useSongPreview();
  const listening = preview?.playing === titleId;
  // The card going away (another tab, a removed import) stops its preview.
  const release = preview?.release;
  useEffect(() => () => release?.(titleId), [release, titleId]);
  const active = profile.activeSongIds.includes(song.id);
  const source = SOURCE_LABEL[song.source];
  const { symbols, more } = chordPreview(song);
  const sr = <span className="cm-sr-only"> {song.title}</span>;

  const addActive = () => {
    try {
      services.profiles.addActiveSong(profile.id, song.id);
      toast(`“${song.title}” is one of your active songs now`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add that song right now', 'warn');
    }
  };
  const removeActive = () => {
    try {
      services.profiles.removeActiveSong(profile.id, song.id);
      toast(`“${song.title}” is resting for now — it's still here in the library`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not change your active songs', 'warn');
    }
  };

  return (
    <article className={`card lib-card${active ? ' lib-card-active' : ''}`} aria-labelledby={titleId} data-song-id={song.id}>
      <header className="lib-card-head">
        <div className="lib-card-titles">
          <h3 id={titleId} className="lib-card-title">{song.title}</h3>
          {song.artist && <p className="lib-card-artist">{song.artist}</p>}
        </div>
        <div className="lib-card-badges">
          <span className={`chip ${source.cls}`}>{source.text}</span>
          {song.tags.includes('christmas') && <span className="chip chip-teal">Christmas</span>}
          {song.chart.beatsPerBar === 3 && <span className="chip" title="Counted in 3: 1 2 3">3/4</span>}
          {badges}
        </div>
      </header>

      <p className="lib-meta">
        <span>{keyLabel(song)}</span>
        <span aria-hidden="true" className="lib-dot">·</span>
        <span className="mono">{bpmLabel(song.chart.bpm)}</span>
        <span aria-hidden="true" className="lib-dot">·</span>
        <span>Feel: {feelLabel(song)}</span>
      </p>

      {children}

      {symbols.length > 0 && (
        <ol className="lib-chords" aria-label={`Chords of ${song.title}`}>
          {symbols.map((s, i) => <li key={i} className="lib-chord">{s}</li>)}
          {more > 0 && <li className="lib-chord lib-chord-more">+{more}</li>}
        </ol>
      )}

      {preview && hasPreview(song) && (
        <div className="lib-listen-row">
          <button
            type="button"
            className={`btn btn-sm lib-listen-btn${listening ? ' lib-listen-on' : ''}`}
            aria-pressed={listening}
            aria-describedby={song.source === 'builtin' ? listenNoteId : undefined}
            onClick={() => preview.toggle(titleId, song)}
          >
            {listening
              ? <><span aria-hidden="true" className="lib-listen-icon">■</span> Stop<span className="cm-sr-only"> listening to {song.title}</span></>
              : <><span aria-hidden="true" className="lib-listen-icon">▶</span> Listen<span className="cm-sr-only"> to {song.title}</span></>}
          </button>
          {song.source === 'builtin' && <p id={listenNoteId} className="lib-listen-note small muted">{LISTEN_NOTE}</p>}
        </div>
      )}

      <div className="lib-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => { preview?.stop(); navigate({ name: 'practice', songId: song.id }); }}
        >
          Practise{sr}
        </button>
        {active ? (
          <span className="lib-active">
            <span className="chip chip-good">Active ✓</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={removeActive}>
              Remove<span className="cm-sr-only"> {song.title} from active songs</span>
            </button>
          </span>
        ) : (
          <button type="button" className="btn" onClick={addActive}>
            Add to active{sr}
          </button>
        )}
      </div>
      <div className="lib-actions lib-actions-minor">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate({ name: 'memory', songId: song.id })}>
          <span aria-hidden="true">🧠</span> Memory game{sr}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate({ name: 'colour', songId: song.id })}>
          <span aria-hidden="true">🎨</span> Colour lab{sr}
        </button>
        {onRemove && (
          <button type="button" className="btn btn-ghost btn-sm btn-danger lib-remove" onClick={() => onRemove(song)}>
            Remove from library<span className="cm-sr-only">: {song.title}</span>
          </button>
        )}
      </div>
    </article>
  );
}
