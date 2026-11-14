/**
 * Import a MIDI file: pick tracks, name it, check the detected key and chords, listen to the
 * simplified levels, then save it to the profile's library.
 */
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { MAX_ACTIVE_SONGS, type KeyName, type Mode, type Song } from '../../../core/types';
import { KEYS, chartSymbols } from '../../../core/theory';
import { importSongFromMidi, parseMidiFile, reduceReference, type ParsedMidi } from '../../../midi/midiFile';
import { useApp, useProfile } from '../../AppContext';
import { Modal } from '../../components/common';
import { bpmLabel, titleFromFileName } from './libraryUtils';

export interface PickedFile {
  /** Changes for every pick (resets the modal). */
  id: number;
  name: string;
  bytes: Uint8Array | null;
  /** Set when the file itself could not be read. */
  readError?: string;
}

type Level = 1 | 2 | 3 | 4;

const LEVELS: { level: Level; label: string; hint: string }[] = [
  { level: 1, label: 'Melody line', hint: 'Rhythm and top note of the right hand' },
  { level: 2, label: 'Melody + bass', hint: 'Adds the bass note on each chord change' },
  { level: 3, label: 'Full right hand', hint: 'All right-hand notes, simple bass' },
  { level: 4, label: 'Everything', hint: 'The whole part as you imported it' },
];

/** Bars played by a "Listen" preview. */
const LISTEN_BARS = 8;
/** Chord symbols shown before "+N more". */
const PREVIEW_CHORDS = 24;

export const IMPORT_NOTE =
  'Bring the real part: export MIDI from sheet music apps or record yourself playing it. MusicXML support is coming.';

const BAD_FILE =
  "We couldn't read that as a MIDI file. Try exporting it again as a Standard MIDI File (.mid) and pick it here.";
const NO_NOTES = "This file doesn't have any piano notes we can use — it may be empty or drums only. Try another file?";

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
  const [selected, setSelected] = useState<number[]>(() => tracks.map(t => t.index));
  const [keyOverride, setKeyOverride] = useState<KeyName | ''>('');
  const [modeOverride, setModeOverride] = useState<Mode | ''>('');
  const activeFull = profile.activeSongIds.length >= MAX_ACTIVE_SONGS;
  const [addActive, setAddActive] = useState(!activeFull);
  const [playing, setPlaying] = useState<Level | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const playToken = useRef(0);

  // Detected key/mode for the current track selection (no overrides).
  const detected = useMemo<{ song: Song } | { error: string } | null>(() => {
    if (!parsed.ok || !file.bytes) return null;
    if (tracks.length === 0) return { error: NO_NOTES };
    if (selected.length === 0) return { error: 'Pick at least one track to hear and save it.' };
    try {
      return { song: importSongFromMidi(file.bytes, { title: 'Preview', tracks: selected }) };
    } catch (err) {
      return { error: friendly(err) };
    }
  }, [parsed, file.bytes, tracks.length, selected]);

  const detectedSong = detected && 'song' in detected ? detected.song : null;

  const preview = useMemo<Song | null>(() => {
    if (!detectedSong || !file.bytes) return null;
    if (!keyOverride && !modeOverride) return detectedSong;
    try {
      return importSongFromMidi(file.bytes, {
        title: 'Preview',
        tracks: selected,
        key: keyOverride || detectedSong.chart.key,
        mode: modeOverride || detectedSong.chart.mode,
      });
    } catch {
      return detectedSong;
    }
  }, [detectedSong, file.bytes, selected, keyOverride, modeOverride]);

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

  const listen = async (level: Level) => {
    if (!preview) return;
    audio.stopPhrases();
    const token = ++playToken.current;
    setPlaying(level);
    await unlockAudio();
    if (playToken.current !== token) return;
    const arr = reduceReference(preview, level);
    const limit = preview.chart.beatsPerBar * LISTEN_BARS;
    await audio.playNotes(arr.notes.filter(n => n.startBeat < limit), preview.chart.bpm);
    if (playToken.current === token) setPlaying(null);
  };

  const toggleTrack = (index: number, on: boolean) => {
    setSelected(s => (on ? [...new Set([...s, index])].sort((a, b) => a - b) : s.filter(i => i !== index)));
  };

  const save = () => {
    if (!file.bytes || !preview) return;
    setSaveError(null);
    try {
      const song = importSongFromMidi(file.bytes, {
        title: title.trim() || titleFromFileName(file.name),
        artist: artist.trim() || undefined,
        tracks: selected,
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
      setSaveError(err instanceof Error && /no notes/i.test(err.message) ? NO_NOTES : 'Saving didn’t work just now — please try again.');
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

            <fieldset className="lib-fieldset">
              <legend>Tracks to include</legend>
              <ul className="lib-tracks">
                {tracks.map(t => {
                  const id = `${fieldId}-track-${t.index}`;
                  return (
                    <li key={t.index} className="lib-track">
                      <input
                        id={id}
                        type="checkbox"
                        checked={selected.includes(t.index)}
                        onChange={e => toggleTrack(t.index, e.target.checked)}
                      />
                      <label htmlFor={id}>
                        <span className="lib-track-name">{t.name || `Track ${t.index + 1}`}</span>
                        <span className="lib-track-meta small muted">
                          {t.channel !== null ? `Channel ${t.channel} · ` : ''}{t.notes.length} notes
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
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
              <p className="small muted">You'll start with level 1 and add detail as it gets comfortable. First {LISTEN_BARS} bars.</p>
              <div className="lib-levels">
                {LEVELS.map(l => (
                  <button
                    key={l.level}
                    type="button"
                    className={`btn btn-sm lib-level${playing === l.level ? ' lib-level-on' : ''}`}
                    aria-pressed={playing === l.level}
                    title={l.hint}
                    disabled={!preview}
                    onClick={() => { void listen(l.level); }}
                  >
                    <span className="lib-level-no" aria-hidden="true">{l.level}</span>
                    <span>Listen<span className="cm-sr-only"> to level {l.level}:</span> <span className="lib-level-label">{l.label}</span></span>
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
