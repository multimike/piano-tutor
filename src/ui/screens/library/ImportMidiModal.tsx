/**
 * Import a MIDI file: choose what each track is for (the part to learn, the band, the singer, or
 * leave it out), name it, check the detected key and chords, listen to the simplified levels, then
 * save it to the profile's library. Only Learn tracks are lit, scored and used to detect the key
 * and chords; Backing and Singer tracks are heard in play-along and nowhere else.
 */
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { MAX_ACTIVE_SONGS, type KeyName, type Mode, type NoteEvent, type Song, type TrackRole } from '../../../core/types';
import { KEYS, chartSymbols } from '../../../core/theory';
import {
  importSongFromMidi, isDrumTrack, parseMidiFile, reduceReference, suggestTrackRoles, trackSoundFor, type ImportOptions,
  type ParsedMidi,
} from '../../../midi/midiFile';
import { StorageFullError } from '../../../profile/store';
import { useApp, useProfile } from '../../AppContext';
import { Modal } from '../../components/common';
import { REF_LEVELS, type RefLevel } from '../practice/helpers';
import { bpmLabel, titleFromFileName } from './libraryUtils';

export interface PickedFile {
  /** Changes for every pick (resets the modal). */
  id: number;
  name: string;
  bytes: Uint8Array | null;
  /** Set when the file itself could not be read. */
  readError?: string;
}

/** Bars played by a "Listen" preview. */
const LISTEN_BARS = 8;
/** Chord symbols shown before "+N more". */
const PREVIEW_CHORDS = 24;

export const IMPORT_NOTE =
  'Bring the real part: export MIDI from sheet music apps or record yourself playing it. MusicXML support is coming.';

const BAD_FILE =
  "We couldn't read that as a MIDI file. Try exporting it again as a Standard MIDI File (.mid) and pick it here.";
const NO_NOTES = "This file doesn't have any piano notes we can use — it may be empty or drums only. Try another file?";

const NO_LEARN = 'Choose at least one track to Learn — that’s the part you’ll play.';

/** The role choices, in the order they are offered. */
export const ROLE_OPTIONS: { value: TrackRole; label: string }[] = [
  { value: 'learn', label: 'Learn' },
  { value: 'backing', label: 'Backing' },
  { value: 'singer', label: 'Singer' },
  { value: 'skip', label: 'Leave out' },
];

type ImportTrack = ParsedMidi['tracks'][number] & { index: number };

/**
 * Import options for the chosen roles: `tracks` = the Learn tracks, `backing` = the Backing and
 * Singer tracks (a singer always sounds as a voice; a backing track gets the sound its name or
 * program suggests). Leave-out tracks are simply not listed.
 */
export function roleOptions(tracks: ImportTrack[], roles: Record<number, TrackRole>): Pick<ImportOptions, 'tracks' | 'backing'> {
  const learn = tracks.filter(t => roles[t.index] === 'learn').map(t => t.index);
  const backing: NonNullable<ImportOptions['backing']> = [];
  for (const t of tracks) {
    const role = roles[t.index];
    if (role === 'backing') backing.push({ index: t.index, role, sound: trackSoundFor(t) });
    else if (role === 'singer') backing.push({ index: t.index, role, sound: 'voice' });
  }
  return { tracks: learn, backing };
}

function friendly(err: unknown): string {
  const msg = err instanceof Error ? err.message : '';
  if (/no notes/i.test(msg)) return NO_NOTES;
  return BAD_FILE;
}

export function FilePicker({ label, onFile, big }: { label: string; onFile: (file: File) => void; big?: boolean }): JSX.Element {
  const id = useId();
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onFile(file);
  };
  return (
    <span className="lib-picker">
      <input id={id} type="file" accept=".mid,.midi,audio/midi,audio/x-midi" className="lib-file-input" onChange={onChange} />
      <label htmlFor={id} className={`btn btn-primary${big ? ' btn-big' : ''} lib-file-label`}>
        <span aria-hidden="true">🎼</span> {label}
      </label>
    </span>
  );
}

export function ImportMidiModal({ file, onClose, onSaved, onPickAnother }: {
  file: PickedFile;
  onClose: () => void;
  onSaved: (song: Song) => void;
  onPickAnother: (file: File) => void;
}): JSX.Element {
  const { services, toast, unlockAudio } = useApp();
  const profile = useProfile();
  const audio = services.audio;
  const fieldId = useId();

  const parsed = useMemo<{ ok: true; midi: ParsedMidi } | { ok: false; error: string }>(() => {
    if (!file.bytes) return { ok: false, error: file.readError ?? BAD_FILE };
    try {
      return { ok: true, midi: parseMidiFile(file.bytes) };
    } catch (err) {
      return { ok: false, error: friendly(err) };
    }
  }, [file]);

  const tracks = useMemo(
    () => (parsed.ok ? parsed.midi.tracks.map((t, index) => ({ ...t, index })).filter(t => t.notes.length > 0) : []),
    [parsed],
  );

  const [title, setTitle] = useState(() => titleFromFileName(file.name));
  const [artist, setArtist] = useState('');
  // Suggested from the full track list (so the indexes match the file), then the player's choice.
  const [roles, setRoles] = useState<Record<number, TrackRole>>(() => {
    if (!parsed.ok) return {};
    const suggested = suggestTrackRoles(parsed.midi.tracks);
    return Object.fromEntries(tracks.map(t => [t.index, suggested[t.index] ?? 'learn']));
  });
  const chosen = useMemo(() => roleOptions(tracks, roles), [tracks, roles]);
  const selected = chosen.tracks ?? [];
  const playAlong = chosen.backing;
  const [keyOverride, setKeyOverride] = useState<KeyName | ''>('');
  const [modeOverride, setModeOverride] = useState<Mode | ''>('');
  const activeFull = profile.activeSongIds.length >= MAX_ACTIVE_SONGS;
  const [addActive, setAddActive] = useState(!activeFull);
  const [playing, setPlaying] = useState<RefLevel | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const playToken = useRef(0);

  // Detected key/mode for the current track selection (no overrides).
  const detected = useMemo<{ song: Song } | { error: string } | null>(() => {
    if (!parsed.ok || !file.bytes) return null;
    if (tracks.length === 0) return { error: NO_NOTES };
    if (selected.length === 0) return { error: NO_LEARN };
    try {
      // The band and the singer never take part in key or chord detection (importSongFromMidi keeps
      // them out); they are passed so the preview says what the import will do with them (an outro
      // that makes the song longer, a band cut short by the note cap).
      return { song: importSongFromMidi(file.bytes, { title: 'Preview', tracks: selected, backing: playAlong }) };
    } catch (err) {
      return { error: friendly(err) };
    }
  }, [parsed, file.bytes, tracks.length, selected, playAlong]);

  const detectedSong = detected && 'song' in detected ? detected.song : null;

  const preview = useMemo<Song | null>(() => {
    if (!detectedSong || !file.bytes) return null;
    if (!keyOverride && !modeOverride) return detectedSong;
    try {
      return importSongFromMidi(file.bytes, {
        title: 'Preview',
        tracks: selected,
        backing: playAlong,
        key: keyOverride || detectedSong.chart.key,
        mode: modeOverride || detectedSong.chart.mode,
      });
    } catch {
      return detectedSong;
    }
  }, [detectedSong, file.bytes, selected, playAlong, keyOverride, modeOverride]);

  // Stop any preview when the modal goes away.
  useEffect(() => () => {
    if (playToken.current > 0) audio.stopPhrases();
    playToken.current += 1;
  }, [audio]);

  const stop = () => {
    playToken.current += 1;
    audio.stopPhrases();
    setPlaying(null);
  };

  const listen = async (level: RefLevel) => {
    if (!preview) return;
    audio.stopPhrases();
    const token = ++playToken.current;
    setPlaying(level);
    await unlockAudio();
    if (playToken.current !== token) return;
    const arr = reduceReference(preview, level);
    const bpb = preview.chart.beatsPerBar;
    const limit = bpb * LISTEN_BARS;
    // The first bars, or, when your part at this level comes in later (a long intro), the bars from
    // where it comes in, so there is always something of yours to hear.
    const first = arr.notes.reduce((m, n) => Math.min(m, n.startBeat), Infinity);
    const from = first < limit || !Number.isFinite(first) ? 0 : Math.floor(first / bpb) * bpb;
    const head = (notes: NoteEvent[] = []) => notes.filter(n => n.startBeat >= from && n.startBeat < from + limit);
    // Your part at this level, with what it leaves out played softly (as in practice).
    await audio.playNotes(head(arr.notes), preview.chart.bpm, { backing: head(arr.backingNotes) });
    if (playToken.current === token) setPlaying(null);
  };

  const setRole = (index: number, role: TrackRole) => {
    setRoles(r => ({ ...r, [index]: role }));
  };

  const save = () => {
    if (!file.bytes || !preview) return;
    setSaveError(null);
    try {
      const song = importSongFromMidi(file.bytes, {
        title: title.trim() || titleFromFileName(file.name),
        artist: artist.trim() || undefined,
        tracks: selected,
        backing: playAlong && playAlong.length > 0 ? playAlong : undefined,
        key: preview.chart.key,
        mode: preview.chart.mode,
      });
      services.profiles.addImportedSong(profile.id, song);
      let activeMsg = '';
      if (addActive) {
        try {
          services.profiles.addActiveSong(profile.id, song.id);
          activeMsg = ' and added to your active songs';
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Could not add it to your active songs', 'warn');
        }
      }
      stop();
      toast(`🎶 “${song.title}” is in your library${activeMsg}`, 'success');
      onSaved(song);
    } catch (err) {
      // Too big to store: nothing was added (the store takes the change back), so say why.
      if (err instanceof StorageFullError) setSaveError(err.message);
      else setSaveError(err instanceof Error && /no notes/i.test(err.message) ? NO_NOTES : 'Saving didn’t work just now — please try again.');
    }
  };

  const fatal = !parsed.ok ? parsed.error : tracks.length === 0 ? NO_NOTES : null;
  const symbols = preview ? chartSymbols(preview.chart) : [];
  const detectedLabel = detectedSong ? `${detectedSong.chart.key} ${detectedSong.chart.mode}` : '';

  const footer = fatal ? (
    <div className="lib-modal-footer">
      <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
    </div>
  ) : (
    <div className="lib-modal-footer">
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn-primary" onClick={save} disabled={!preview}>Save to my library</button>
    </div>
  );

  return (
    <Modal title="Import a MIDI file" onClose={() => { stop(); onClose(); }} footer={footer}>
      <div className="lib-import">
        <p className="lib-import-file small muted">
          <span aria-hidden="true">📄</span> <span className="mono">{file.name}</span>
        </p>

        {fatal ? (
          <div className="stack">
            <p className="lib-error" role="alert">{fatal}</p>
            <div><FilePicker label="Choose another file" onFile={onPickAnother} /></div>
          </div>
        ) : (
          <>
            <div className="lib-import-fields">
              <div className="field">
                <label htmlFor={`${fieldId}-title`}>Title</label>
                <input id={`${fieldId}-title`} className="input" value={title} onChange={e => setTitle(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor={`${fieldId}-artist`}>Artist (optional)</label>
                <input id={`${fieldId}-artist`} className="input" value={artist} onChange={e => setArtist(e.target.value)} />
              </div>
            </div>

            <fieldset className="lib-fieldset" aria-describedby={`${fieldId}-tracks-hint`}>
              <legend>What each track is for</legend>
              <ul className="lib-tracks">
                {tracks.map(t => {
                  const id = `${fieldId}-track-${t.index}`;
                  const role = roles[t.index] ?? 'learn';
                  return (
                    <li key={t.index} className={`lib-track${role === 'skip' ? ' lib-track-off' : ''}`}>
                      <label htmlFor={id}>
                        <span className="lib-track-name">{t.name || `Track ${t.index + 1}`}</span>
                        <span className="lib-track-meta small muted">
                          {t.channel !== null ? `Channel ${t.channel} · ` : ''}{t.notes.length} notes
                          {isDrumTrack(t) ? ' · Drum part: the app plays its own drums' : ''}
                        </span>
                      </label>
                      <select
                        id={id}
                        className="input lib-track-role"
                        value={role}
                        onChange={e => setRole(t.index, e.target.value as TrackRole)}
                      >
                        {ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </li>
                  );
                })}
              </ul>
              <p id={`${fieldId}-tracks-hint`} className="small muted lib-tracks-hint">
                Backing and Singer tracks are heard when you play along. They’re never lit or scored.
              </p>
            </fieldset>

            <section className="lib-preview" aria-labelledby={`${fieldId}-preview`} aria-live="polite">
              <h3 id={`${fieldId}-preview`} className="lib-preview-title">What we heard</h3>
              {detected && 'error' in detected ? (
                <p className="lib-error">{detected.error}</p>
              ) : preview ? (
                <>
                  <p className="lib-preview-meta">
                    <span>Detected key: <strong>{detectedLabel}</strong></span>
                    <span aria-hidden="true" className="lib-dot">·</span>
                    <span className="mono">{bpmLabel(preview.chart.bpm)}</span>
                    <span aria-hidden="true" className="lib-dot">·</span>
                    <span>{preview.chart.beatsPerBar} beats a bar</span>
                  </p>
                  <ol className="lib-chords lib-chords-preview" aria-label="Detected chords">
                    {symbols.slice(0, PREVIEW_CHORDS).map((s, i) => <li key={i} className="lib-chord">{s}</li>)}
                    {symbols.length > PREVIEW_CHORDS && (
                      <li className="lib-chord lib-chord-more">+{symbols.length - PREVIEW_CHORDS} more</li>
                    )}
                  </ol>
                  {preview.notes && <p className="small muted">{preview.notes}</p>}
                </>
              ) : null}
            </section>

            <div className="lib-import-fields">
              <div className="field">
                <label htmlFor={`${fieldId}-key`}>Key</label>
                <select
                  id={`${fieldId}-key`}
                  className="input"
                  value={keyOverride}
                  onChange={e => setKeyOverride(e.target.value as KeyName | '')}
                >
                  <option value="">Detected{detectedSong ? ` (${detectedSong.chart.key})` : ''}</option>
                  {KEYS.map(k => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor={`${fieldId}-mode`}>Mode</label>
                <select
                  id={`${fieldId}-mode`}
                  className="input"
                  value={modeOverride}
                  onChange={e => setModeOverride(e.target.value as Mode | '')}
                >
                  <option value="">Detected{detectedSong ? ` (${detectedSong.chart.mode})` : ''}</option>
                  <option value="major">major</option>
                  <option value="minor">minor</option>
                </select>
              </div>
            </div>

            <section className="lib-listen" aria-labelledby={`${fieldId}-listen`}>
              <div className="row-between">
                <h3 id={`${fieldId}-listen`} className="lib-preview-title">Listen to the levels</h3>
                {playing !== null && (
                  <button type="button" className="btn btn-sm" onClick={stop}>
                    <span aria-hidden="true">■</span> Stop
                  </button>
                )}
              </div>
              <p className="small muted">Your part at each level, with the rest played softly by the app. You'll start with level 1 and add detail as it gets comfortable. First {LISTEN_BARS} bars (after a long intro, from where your part comes in).</p>
              <div className="lib-levels">
                {REF_LEVELS.map(l => (
                  <button
                    key={l.value}
                    type="button"
                    className={`btn btn-sm lib-level${playing === l.value ? ' lib-level-on' : ''}`}
                    aria-pressed={playing === l.value}
                    title={l.hint}
                    disabled={!preview}
                    onClick={() => { void listen(l.value); }}
                  >
                    <span className="lib-level-no" aria-hidden="true">{l.value}</span>
                    <span>Listen<span className="cm-sr-only"> to level {l.value}:</span> <span className="lib-level-label">{l.label}</span></span>
                  </button>
                ))}
              </div>
              <p className="cm-sr-only" aria-live="polite">{playing !== null ? `Playing level ${playing}` : ''}</p>
            </section>

            <label className="lib-check">
              <input
                type="checkbox"
                checked={addActive && !activeFull}
                disabled={activeFull}
                onChange={e => setAddActive(e.target.checked)}
              />
              <span>
                Add to my active songs
                {activeFull && <span className="small muted"> — you already have {MAX_ACTIVE_SONGS}; make room from a song card first</span>}
              </span>
            </label>

            {saveError && <p className="lib-error" role="alert">{saveError}</p>}
          </>
        )}

        <p className="lib-note small">{IMPORT_NOTE}</p>
      </div>
    </Modal>
  );
}
