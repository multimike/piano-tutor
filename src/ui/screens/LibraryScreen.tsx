/**
 * Library: built-in songs (with the Christmas carols and the Swedish Christmas songs as their own groups,
 * behind one Christmas filter), the progressions
 * behind them (all 36, grouped by PROGRESSION_GROUPS; each one opens Jam with "Jam with it"), and the
 * learner's own MIDI imports and recorded snippets. Add/remove active songs, jump to practice / memory game / colour lab, import a
 * MIDI file or record a snippet, and remove them again. Every song card can play a short "Listen" preview
 * (one at a time, see library/useSongPreview).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CAROL_SEASON } from '../../core/carols';
import { ALL_PROGRESSIONS, BUILTIN_SONGS, PROGRESSIONS, playableKeys } from '../../core/curriculum';
import { PROGRESSION_GROUPS, PROGRESSION_META } from '../../core/progressionLibrary';
import { inSeason } from '../../courses/model';
import { MAX_ACTIVE_SONGS, type KeyName, type Progression, type Song } from '../../core/types';
import { useApp, useProfile } from '../AppContext';
import { useToday } from '../hooks';
import { EmptyState, Modal, Segmented } from '../components/common';
import type { Screen } from '../services';
import { needsAudio } from './courses/courseNav';
import { FilePicker, IMPORT_NOTE, ImportMidiModal, type PickedFile } from './library/ImportMidiModal';
import { RECORD_BLURB, RECORD_TITLE, RecordSnippetModal } from './library/RecordSnippetModal';
import { ProgressionCard } from './library/ProgressionCard';
import { SongCard } from './library/SongCard';
import { readFileBytes } from './library/libraryUtils';
import { SongPreviewContext, useSongPreviewController, type SongPreview } from './library/useSongPreview';
import './LibraryScreen.css';

type Tab = 'songs' | 'progressions' | 'imports';
/** Songs-tab filter. The default never depends on the date. */
type SongFilter = 'all' | 'christmas';

const isChristmas = (s: Song): boolean => s.tags.includes('christmas');
const isSwedish = (s: Song): boolean => s.tags.includes('swedish');
const BUILTIN = BUILTIN_SONGS.filter(s => s.source === 'builtin');
const SONGS = BUILTIN.filter(s => !isChristmas(s));
/** The English carols (core/carols) and the Swedish Christmas songs (core/julsanger). */
const CAROLS = BUILTIN.filter(s => isChristmas(s) && !isSwedish(s));
const JULSANGER = BUILTIN.filter(s => isChristmas(s) && isSwedish(s));
const CHRISTMAS_COUNT = CAROLS.length + JULSANGER.length;
/** Whether some of the songs have their words (Practice's karaoke line), for the groups' intros. */
const CAROLS_WORDS = CAROLS.some(s => s.lyrics);
const JUL_WORDS = JULSANGER.some(s => s.lyrics);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The season banner's count: "7 carols and 10 Swedish Christmas songs". */
const SEASON_COUNT = [
  CAROLS.length > 0 ? plural(CAROLS.length, 'carol', 'carols') : '',
  JULSANGER.length > 0 ? plural(JULSANGER.length, 'Swedish Christmas song', 'Swedish Christmas songs') : '',
].filter(Boolean).join(' and ');
const PROGRESSION_ROWS: { progression: Progression; song: Song }[] = [...PROGRESSIONS]
  .sort((a, b) => a.order - b.order)
  .flatMap(p => {
    const song = BUILTIN_SONGS.find(s => s.id === `prog-${p.id}`);
    return song ? [{ progression: p, song }] : [];
  });
/** The path progressions' built-in songs (`prog-<id>`), by progression id. */
const PROG_SONG = new Map(PROGRESSION_ROWS.map(r => [r.progression.id, r.song]));
const PATH_IDS = new Set(PROGRESSIONS.map(p => p.id));
/** Every progression (path and library), grouped for display; ALL_PROGRESSIONS order inside each group. */
const PROGRESSION_SECTIONS = PROGRESSION_GROUPS.map(group => ({
  group,
  progressions: ALL_PROGRESSIONS.filter(p => PROGRESSION_META[p.id]?.group === group.id),
}));

export function LibraryScreen(): JSX.Element {
  const preview = useSongPreviewController();
  return (
    <SongPreviewContext.Provider value={preview}>
      <Library preview={preview} />
    </SongPreviewContext.Provider>
  );
}

function Library({ preview }: { preview: SongPreview }): JSX.Element {
  const { services, toast, navigate, unlockAudio } = useApp();
  const profile = useProfile();
  const [tab, setTab] = useState<Tab>('songs');
  const [filter, setFilter] = useState<SongFilter>('all');
  const today = useToday();
  const carolSeason = CHRISTMAS_COUNT > 0 && inSeason(CAROL_SEASON, today);
  const songsRef = useRef<HTMLElement>(null);
  const [focusCarols, setFocusCarols] = useState(false);
  // The banner (and its focused button) goes away: put focus on the "Christmas" choice it switched on.
  const showCarols = () => { setTab('songs'); setFilter('christmas'); setFocusCarols(true); };
  useEffect(() => {
    if (!focusCarols) return;
    setFocusCarols(false);
    songsRef.current?.querySelector<HTMLButtonElement>('[role="group"][aria-label="Show songs"] button[aria-pressed="true"]')?.focus();
  }, [focusCarols]);
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [removing, setRemoving] = useState<Song | null>(null);
  const [recording, setRecording] = useState(false);
  const pickId = useRef(0);

  // Leave the piano dark when we go.
  useEffect(() => () => { services.lights?.clear(); }, [services]);

  /** Keys you know every chord in, for each progression. */
  const knownKeys = useMemo(() => {
    const keys = new Map<string, KeyName[]>();
    for (const p of ALL_PROGRESSIONS) keys.set(p.id, playableKeys(p, profile.chordsKnown));
    return keys;
  }, [profile.chordsKnown]);
  /**
   * Progressions whose chords you know: a path progression (it has a built-in song in C / A minor) in its
   * home key; a library progression (reached through Jam, any key) in any key.
   */
  const knownIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of ALL_PROGRESSIONS) {
      const keys = knownKeys.get(p.id) ?? [];
      const known = PATH_IDS.has(p.id) ? keys.includes(p.mode === 'minor' ? 'A' : 'C') : keys.length > 0;
      if (known) ids.add(p.id);
    }
    return ids;
  }, [knownKeys]);

  const go = (s: Screen) => {
    if (needsAudio(s)) void unlockAudio(); // must run inside the click
    navigate(s);
  };
  const jamWith = (progressionId: string) => () => go({ name: 'jam', progressionId });

  const imports = profile.importedSongs;
  const activeCount = profile.activeSongIds.length;

  const onFile = (file: File) => {
    preview.stop(); // the import modal has its own Listen
    const id = ++pickId.current;
    readFileBytes(file)
      .then(bytes => { if (pickId.current === id) setPicked({ id, name: file.name, bytes }); })
      .catch(() => {
        if (pickId.current === id) {
          setPicked({ id, name: file.name, bytes: null, readError: "We couldn't open that file. Is it still on your computer? Try picking it again." });
        }
      });
  };

  const confirmRemove = () => {
    if (!removing) return;
    try {
      services.profiles.removeImportedSong(profile.id, removing.id);
      toast(removing.source === 'recorded'
        ? `Removed “${removing.title}”. You can record another any time.`
        : `Removed “${removing.title}”. You can import it again any time.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove that song right now', 'warn');
    }
    setRemoving(null);
  };

  return (
    <div className="lib">
      <p className="cm-sr-only" aria-live="polite">{preview.playingTitle ? `Playing a preview of ${preview.playingTitle}` : ''}</p>
      <header className="lib-head">
        <div>
          <h1>Library</h1>
          <p className="muted lib-sub">
            Pick something that makes you want to play. You have{' '}
            <strong>{activeCount} of {MAX_ACTIVE_SONGS}</strong> active songs.
          </p>
        </div>
        <Segmented<Tab>
          ariaLabel="Library sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'songs', label: 'Songs' },
            { value: 'progressions', label: 'Progressions' },
            { value: 'imports', label: <>My imports{imports.length > 0 && <span className="lib-count"> {imports.length}</span>}</> },
          ]}
        />
      </header>

      {carolSeason && !(tab === 'songs' && filter === 'christmas') && (
        <aside className="card-flat lib-season" aria-label="Carol season">
          <p className="lib-season-text">
            It's carol season — {SEASON_COUNT} to accompany.
          </p>
          <button type="button" className="btn btn-sm btn-primary" onClick={showCarols}>Show Christmas songs</button>
        </aside>
      )}

      {tab === 'songs' && (
        <section className="lib-panel" aria-labelledby="lib-songs-h" ref={songsRef}>
          <div className="lib-panel-head">
            <h2 id="lib-songs-h" className="lib-panel-title">Songs</h2>
            {CHRISTMAS_COUNT > 0 && (
              <Segmented<SongFilter>
                ariaLabel="Show songs"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'All songs' },
                  { value: 'christmas', label: 'Christmas' },
                ]}
              />
            )}
          </div>
          {filter === 'all' && (
            <>
              <p className="muted lib-panel-intro">Chord charts of songs you might know. The app plays the band — you play the chords.</p>
              <div className="lib-grid">
                {SONGS.map(song => <SongCard key={song.id} song={song} />)}
                <aside className="card-flat lib-tip">
                  <h3 className="lib-tip-title">Got the real piano part?</h3>
                  <p className="small">Import a MIDI file and learn it note for note — simplified first, then fuller as it gets comfy.</p>
                  <button type="button" className="btn btn-sm" onClick={() => setTab('imports')}>Go to My imports</button>
                </aside>
              </div>
            </>
          )}
          {CAROLS.length > 0 && (
            <section className="lib-group" aria-labelledby="lib-carols-h">
              <h2 id="lib-carols-h" className="lib-group-title">Christmas carols</h2>
              <p className="muted lib-panel-intro">
                {CAROLS_WORDS
                  ? 'Traditional carols: you play the chords, the app can hum the tune along with you, and the words run along on screen in Practice.'
                  : 'Traditional carols: you play the chords, and the app can hum the tune along with you — no words.'}
              </p>
              <div className="lib-grid">
                {CAROLS.map(song => <SongCard key={song.id} song={song} />)}
              </div>
            </section>
          )}
          {JULSANGER.length > 0 && (
            <section className="lib-group" aria-labelledby="lib-jul-h">
              <h2 id="lib-jul-h" className="lib-group-title" lang="sv">Svenska julsånger</h2>
              <p className="muted lib-panel-intro">
                Swedish Christmas songs — dance round the tree, Lucia and the classics. Chords to play, the tune hummed along
                {JUL_WORDS ? ', and the words on screen in Practice.' : '.'}
              </p>
              <div className="lib-grid">
                {JULSANGER.map(song => <SongCard key={song.id} song={song} />)}
              </div>
            </section>
          )}
        </section>
      )}

      {tab === 'progressions' && (
        <section className="lib-panel" aria-labelledby="lib-prog-h">
          <h2 id="lib-prog-h" className="lib-panel-title">Progressions</h2>
          <p className="muted lib-panel-intro">
            The loops behind thousands of songs — {ALL_PROGRESSIONS.length} progressions. Pick one and jam with any
            pattern in any key.
            {knownIds.size > 0 && <> You already know the chords for <strong>{knownIds.size}</strong> of {ALL_PROGRESSIONS.length}.</>}
          </p>
          {PROGRESSION_SECTIONS.map(({ group, progressions }) => (
            <section key={group.id} className="lib-group lib-prog-group" aria-labelledby={`lib-pg-${group.id}`} data-group={group.id}>
              <div>
                <h3 id={`lib-pg-${group.id}`} className="lib-group-title">{group.title}</h3>
                <p className="muted small lib-group-blurb">{group.blurb}</p>
              </div>
              <div className="lib-grid">
                {progressions.map(progression => {
                  const song = PROG_SONG.get(progression.id);
                  if (!song) {
                    return (
                      <ProgressionCard
                        key={progression.id}
                        progression={progression}
                        meta={PROGRESSION_META[progression.id]}
                        knownKeys={knownKeys.get(progression.id) ?? []}
                        onJam={jamWith(progression.id)}
                      />
                    );
                  }
                  return (
                    <SongCard
                      key={song.id}
                      song={song}
                      badges={knownIds.has(progression.id) ? <span className="chip chip-good lib-known">You know these chords ✓</span> : undefined}
                    >
                      <p className="lib-numerals mono" aria-label={`Numerals: ${progression.numerals.join(', ')}`}>
                        {progression.numerals.join(' – ')}
                      </p>
                      <p className="lib-feel">{progression.feel}</p>
                      <p className="lib-desc small">{progression.description}</p>
                      <div>
                        <button type="button" className="btn btn-sm" onClick={jamWith(progression.id)}>
                          Jam with it<span className="cm-sr-only">: {progression.name}</span>
                        </button>
                      </div>
                    </SongCard>
                  );
                })}
              </div>
            </section>
          ))}
        </section>
      )}

      {tab === 'imports' && (
        <section className="lib-panel" aria-labelledby="lib-imp-h">
          <h2 id="lib-imp-h" className="lib-panel-title">My imports</h2>
          <div className="lib-import-ways">
            <div className="hero lib-import-hero">
              <div className="lib-import-hero-text">
                <h3>Import a MIDI file</h3>
                <p className="small">{IMPORT_NOTE}</p>
              </div>
              <FilePicker label="Import a MIDI file" onFile={onFile} big />
            </div>
            <div className="hero lib-import-hero lib-record-hero">
              <div className="lib-import-hero-text">
                <h3>{RECORD_TITLE}</h3>
                <p className="small">{RECORD_BLURB}</p>
              </div>
              <button type="button" className="btn btn-primary btn-big lib-record-open" onClick={() => { preview.stop(); setRecording(true); }}>
                <span aria-hidden="true" className="lib-rec-btn-dot" /> {RECORD_TITLE}
              </button>
            </div>
          </div>
          {imports.length === 0 ? (
            <EmptyState
              icon="🎼"
              title="Nothing imported yet"
              text="Songs you import or record live here, with the real rhythm and notes — simplified until you're ready for more."
            />
          ) : (
            <div className="lib-grid">
              {imports.map(song => <SongCard key={song.id} song={song} onRemove={setRemoving} />)}
            </div>
          )}
        </section>
      )}

      {picked && (
        <ImportMidiModal
          key={picked.id}
          file={picked}
          onClose={() => setPicked(null)}
          onPickAnother={onFile}
          onSaved={() => { setPicked(null); setTab('imports'); }}
        />
      )}

      {recording && (
        <RecordSnippetModal
          onClose={() => setRecording(false)}
          onSaved={() => { setRecording(false); setTab('imports'); }}
        />
      )}

      {removing && (
        <Modal
          title={`Remove “${removing.title}”?`}
          onClose={() => setRemoving(null)}
          footer={
            <div className="lib-modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setRemoving(null)}>Keep it</button>
              <button type="button" className="btn btn-danger" onClick={confirmRemove}>Remove</button>
            </div>
          }
        >
          <p>
            It leaves your library and your active songs. Your practice history stays, and you can{' '}
            {removing.source === 'recorded' ? 'record it again' : 'import the file again'} any time.
          </p>
        </Modal>
      )}
    </div>
  );
}
