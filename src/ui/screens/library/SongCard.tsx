/** One song in the Library: what it is, how it sounds, and what you can do with it. */
import { Fragment, useEffect, useId, type ReactNode } from 'react';
import type { Song } from '../../../core/types';
import { useApp, useProfile } from '../../AppContext';
import { SOURCE_LABEL, bpmLabel, chordsUsed, feelLabel, keyLabel } from './libraryUtils';
import { hasTrackRole } from '../practice/helpers';
import { hasPreview } from './songPreview';
import { useSongPreview } from './useSongPreview';

/** A built-in song's Listen button: what the preview is (and isn't) — its tooltip and screen-reader description. */
export const LISTEN_NOTE = "Chords and band only — the tune isn't included.";
/** The same for a built-in song that brings its tune (the Christmas carols and Swedish Christmas songs). */
export const LISTEN_TUNE_NOTE = 'Chords, band and the tune, hummed — no words.';
/** The same for one that has its words too: Listen hums, and the words are Practice's karaoke line. */
export const LISTEN_WORDS_NOTE = 'Chords, band and the tune, hummed — the words show in Practice.';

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
  const { symbols, more } = chordsUsed(song);
  // Swedish titles (and the 'Traditionell' artist) are read with a Swedish voice.
  const lang = song.tags.includes('swedish') ? 'sv' : undefined;
  const title = <span lang={lang}>{song.title}</span>;
  const sr = <span className="cm-sr-only"> {title}</span>;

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

  // Built-in songs say what Listen plays: chords and band only, or (carols) with the hummed tune (and
  // where its words are, for a song that has them).
  const builtinNote = song.source === 'builtin'
    ? (hasTrackRole(song, 'singer') ? (song.lyrics ? LISTEN_WORDS_NOTE : LISTEN_TUNE_NOTE) : LISTEN_NOTE)
    : null;
  const metaParts = [song.artist, keyLabel(song), bpmLabel(song.chart.bpm), song.chart.beatsPerBar === 3 ? '3/4' : undefined, feelLabel(song)]
    .filter((x): x is string => !!x);

  return (
    <article className={`card lib-card${active ? ' lib-card-active' : ''}`} aria-labelledby={titleId} data-song-id={song.id}>
      <header className="lib-card-head">
        <h3 id={titleId} className="lib-card-title" lang={lang}>{song.title}</h3>
        {(source || song.tags.includes('christmas') || badges) && (
          <div className="lib-card-badges">
            {source && <span className={`chip chip-sm ${source.cls}`}>{source.text}</span>}
            {song.tags.includes('christmas') && <span className="chip chip-sm chip-teal">Christmas</span>}
            {badges}
          </div>
        )}
      </header>

      <p className="lib-meta">
        {metaParts.map((part, i) => (
          <Fragment key={i}>
            {i > 0 && <span aria-hidden="true" className="lib-dot">·</span>}
            <span className={part === bpmLabel(song.chart.bpm) ? 'mono' : undefined} lang={part === song.artist ? lang : undefined}>{part}</span>
          </Fragment>
        ))}
      </p>

      {song.lyrics && <p className="lib-words-credit">{song.lyrics.credit}</p>}

      {children}

      {symbols.length > 0 && (
        <ul className="lib-chords" aria-label={`Chords in ${song.title}`}>
          {symbols.map(s => <li key={s} className="lib-chord">{s}</li>)}
          {more > 0 && <li className="lib-chord lib-chord-more">+{more}</li>}
        </ul>
      )}

      <div className="lib-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => { preview?.stop(); navigate({ name: 'practice', songId: song.id }); }}
        >
          Practise{sr}
        </button>
        {preview && hasPreview(song) && (
          <button
            type="button"
            className={`btn btn-sm lib-listen-btn${listening ? ' lib-listen-on' : ''}`}
            aria-pressed={listening}
            aria-describedby={builtinNote ? listenNoteId : undefined}
            title={builtinNote ?? undefined}
            onClick={() => preview.toggle(titleId, song)}
          >
            {listening
              ? <><span aria-hidden="true" className="lib-listen-icon">■</span> Stop<span className="cm-sr-only"> listening to {title}</span></>
              : <><span aria-hidden="true" className="lib-listen-icon">▶</span> Listen<span className="cm-sr-only"> to {title}</span></>}
          </button>
        )}
        {builtinNote && <span id={listenNoteId} className="cm-sr-only">{builtinNote}</span>}
        <button
          type="button"
          className={`btn btn-sm lib-active-btn${active ? ' lib-active-on' : ''}`}
          aria-pressed={active}
          title={active ? 'One of your active songs — click to rest it' : 'Add to your active songs'}
          onClick={active ? removeActive : addActive}
        >
          <span aria-hidden="true">{active ? '✓' : '+'}</span> Active<span className="cm-sr-only">: {title}</span>
        </button>
        <span className="lib-actions-icons">
          <button type="button" className="btn btn-ghost btn-sm lib-icon-btn" title="Memory game" onClick={() => navigate({ name: 'memory', songId: song.id })}>
            <span aria-hidden="true">🧠</span><span className="cm-sr-only">Memory game: {title}</span>
          </button>
          <button type="button" className="btn btn-ghost btn-sm lib-icon-btn" title="Colour lab" onClick={() => navigate({ name: 'colour', songId: song.id })}>
            <span aria-hidden="true">🎨</span><span className="cm-sr-only">Colour lab: {title}</span>
          </button>
          {onRemove && (
            <button type="button" className="btn btn-ghost btn-sm lib-icon-btn btn-danger" title="Remove from library" onClick={() => onRemove(song)}>
              <span aria-hidden="true">🗑</span><span className="cm-sr-only">Remove from library: {title}</span>
            </button>
          )}
        </span>
      </div>
    </article>
  );
}
