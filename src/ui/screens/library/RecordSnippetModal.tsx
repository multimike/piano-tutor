/**
 * Record a snippet: play a melody or some chords (freely, or with a click), and the app works out
 * the key, tempo, beats per bar, chords and rhythm (midi/snippet.ts). Check what it heard, nudge the
 * tempo or metre if it guessed half or double time, listen back as played or tidied up, name it and
 * save it to the library, where it is practised like a MIDI import.
 *
 * Nothing is ever lit while this is open: the learner plays whatever they like. The notes are heard
 * through the app's usual monitor (computer keyboard always; a MIDI piano when monitoring is on).
 */
import { createPortal } from 'react-dom';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { MAX_ACTIVE_SONGS, type KeyName, type Mode, type NoteInput, type Recording, type Song } from '../../../core/types';
import { KEYS, chartSymbols } from '../../../core/theory';
import { SessionRecorder } from '../../../midi/recorder';
import { SNIPPET_MAX_MS, analyseSnippet, snippetToSong, type SnippetAnalysis, type SnippetOptions } from '../../../midi/snippet';
import { StorageFullError } from '../../../profile/store';
import { useApp, useProfile } from '../../AppContext';
import { Modal } from '../../components/common';

export const RECORD_TITLE = 'Record a snippet';
export const RECORD_BLURB = 'Play a melody or some chords and the app works out the key, tempo and rhythm.';

/**
 * A take ends by itself after this much quiet: no keys held and nothing left ringing on the pedal,
 * once something was played (with the click, also when nothing is played after the count-in).
 */
export const AUTO_STOP_SILENCE_MS = 6_000;
/** With the click the quiet has to last at least this many bars too (slow tempos, whole-bar chords). */
export const AUTO_STOP_CLICK_BARS = 2;
/** Notes held by the pedal count as sounding for at most this long after the last key went up. */
export const PEDAL_RING_MAX_MS = 20_000;
/** Hard stop (the analysis keeps 3 minutes at most). */
export const MAX_TAKE_MS = SNIPPET_MAX_MS;
/** Tempo range accepted for the click and for a typed tempo. */
export const MIN_BPM = 30;
export const MAX_BPM = 260;
/** Beats-per-bar choices. */
export const BEATS_PER_BAR_OPTIONS = [2, 3, 4, 5, 6, 7];
/** Chord chips shown before "+N more". */
const PREVIEW_CHORDS = 24;
/** How often the recording screen updates and checks for silence. */
const TICK_MS = 100;
/** The click is scheduled this far ahead on the audio clock. */
const CLICK_LOOKAHEAD_SEC = 0.12;
const CLICK_TIMER_MS = 25;
/** The first count-in click sounds this long after Record is pressed. */
const CLICK_LEAD_SEC = 0.15;

const NOTHING_HEARD = "We didn't hear any notes that time. Press Record and play whenever you're ready.";
const SAVE_FAILED = 'Saving didn’t work just now — please try again.';

export interface ClickSettings {
  bpm: number;
  beatsPerBar: number;
}

type StopReason = 'manual' | 'quiet' | 'limit';

type Phase =
  | { name: 'ready'; notice?: string }
  | { name: 'recording'; takeId: number }
  | { name: 'review'; takeId: number; recording: Recording; click: ClickSettings | null; reason: StopReason };

interface Take {
  id: number;
  recorder: SessionRecorder;
  click: ClickSettings | null;
  /** The recorder is running: from the first note, or (with the click) from the first count-in click. */
  started: boolean;
  startPerf: number;
  held: Set<number>;
  /** Sustain pedal down, and the keys let go while it was (still sounding until it comes up). */
  pedal: boolean;
  ringing: Set<number>;
  lastActivity: number;
  notes: number;
  heard: boolean;
  /** Click scheduling on the audio clock (null without audio). */
  clickT0: number | null;
  clickNext: number;
  stopped: boolean;
}

interface LiveView {
  elapsedMs: number;
  notes: number;
  /** With the click: 1-based count-in beat, 0 = getting ready, null = past the count-in (or no click). */
  countIn: number | null;
  waiting: boolean;
}

function perf(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** "1:05". */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "Snippet 14 Nov, 15:42". */
export function defaultSnippetTitle(date: Date): string {
  let when: string;
  try {
    when = date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    when = date.toISOString().slice(0, 16).replace('T', ' ');
  }
  return `Snippet ${when}`;
}

export function kindLabel(kind: SnippetAnalysis['kind']): string {
  if (kind === 'melody') return 'Melody';
  if (kind === 'chords') return 'Chords';
  return 'Melody and chords';
}

function clampBpm(v: number): number {
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(v)));
}

/** Focus is somewhere you type (Space belongs to it). */
function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  const tag = t.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (t.getAttribute('type') ?? 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(type);
  }
  return false;
}

export function RecordSnippetModal({ onClose, onSaved }: {
  onClose: () => void;
  onSaved: (song: Song) => void;
}): JSX.Element {
  const { services, unlockAudio, midiStatus } = useApp();
  const profile = useProfile();
  const { audio, midi } = services;
  const fieldId = useId();

  const [phase, setPhase] = useState<Phase>({ name: 'ready' });
  const [useClick, setUseClick] = useState(false);
  const [clickBpm, setClickBpm] = useState(90);
  const [clickBpmText, setClickBpmText] = useState('90');
  const [clickBeats, setClickBeats] = useState(4);
  const [live, setLive] = useState<LiveView>({ elapsedMs: 0, notes: 0, countIn: null, waiting: true });
  const takeRef = useRef<Take | null>(null);
  const takeCounter = useRef(0);
  const mounted = useRef(true);
  const stopButton = useRef<HTMLButtonElement>(null);
  const recordButton = useRef<HTMLButtonElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  /** The review's buttons are portalled into the dialog's footer, so the dialog stays the same one. */
  const [footerSlot, setFooterSlot] = useState<HTMLDivElement | null>(null);

  const selectedId = profile.settings.midiInputId;
  const device = midiStatus.inputs.find(i => i.id === selectedId) ?? midiStatus.inputs[0] ?? null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // ── Recording ───────────────────────────────────────────────────────────

  const finishTake = (take: Take, reason: StopReason) => {
    if (take.stopped || takeRef.current !== take) return;
    take.stopped = true;
    takeRef.current = null;
    const rec = take.started ? take.recorder.stop(perf()) : null;
    if (!rec || !take.heard) {
      setPhase({ name: 'ready', notice: NOTHING_HEARD });
      return;
    }
    setPhase({ name: 'review', takeId: take.id, recording: rec, click: take.click, reason });
  };

  const record = async () => {
    // The typed click tempo counts even if the field still has focus.
    const typed = Number(clickBpmText);
    const bpm = clickBpmText.trim() !== '' && Number.isFinite(typed) ? clampBpm(typed) : clickBpm;
    const click = useClick ? { bpm, beatsPerBar: clickBeats } : null;
    const id = ++takeCounter.current;
    // Unlock sound from the click on Record (the monitor and the click both need it).
    await unlockAudio();
    if (!mounted.current || takeCounter.current !== id) return;
    const now = perf();
    const recorder = new SessionRecorder(profile.id, 'snippet', click?.bpm ?? 120);
    recorder.sustain(midi.isSustainDown(), now); // the pedal may already be down
    const take: Take = {
      id, recorder, click, started: false, startPerf: now, held: new Set(), pedal: midi.isSustainDown(), ringing: new Set(),
      lastActivity: now, notes: 0, heard: false,
      clickT0: null, clickNext: 0, stopped: false,
    };
    if (click) {
      // The take starts on the first count-in click: beat 0 = start + one bar (see analyseSnippet).
      if (audio.isAvailable()) {
        take.clickT0 = audio.now() + CLICK_LEAD_SEC;
        take.startPerf = audio.audioTimeToPerfMs(take.clickT0);
      } else {
        take.startPerf = now + CLICK_LEAD_SEC * 1000;
      }
      recorder.start(take.startPerf);
      take.started = true;
    }
    takeRef.current = take;
    setLive({ elapsedMs: 0, notes: 0, countIn: click ? 0 : null, waiting: !click });
    setPhase({ name: 'recording', takeId: id });
  };

  const recordingId = phase.name === 'recording' ? phase.takeId : null;

  useEffect(() => {
    if (recordingId === null) return;
    const take = takeRef.current;
    if (!take || take.id !== recordingId) return;
    const msPerBeat = take.click ? 60_000 / take.click.bpm : 0;
    const countInMs = take.click ? msPerBeat * take.click.beatsPerBar : 0;
    const quietMs = Math.max(AUTO_STOP_SILENCE_MS, AUTO_STOP_CLICK_BARS * countInMs);

    const onNote = (e: NoteInput) => {
      if (take.stopped) return;
      if (e.type === 'on' && e.velocity > 0) {
        if (!take.started) {
          // No dead time: the take starts with the first note.
          take.recorder.start(e.timeMs);
          take.startPerf = e.timeMs;
          take.started = true;
        }
        take.notes += 1;
        take.heard = true;
        take.held.add(e.midi);
        take.ringing.delete(e.midi);
      } else {
        take.held.delete(e.midi);
        if (take.pedal) take.ringing.add(e.midi);
      }
      take.lastActivity = Math.max(take.lastActivity, e.timeMs);
      take.recorder.record(e);
    };
    const offNote = midi.onNote(onNote);
    const offSustain = midi.onSustain(down => {
      if (take.stopped) return;
      const t = perf();
      take.recorder.sustain(down, t);
      take.pedal = down;
      if (!down) {
        take.ringing.clear();
        take.lastActivity = Math.max(take.lastActivity, t);
      }
    });

    const tick = () => {
      if (take.stopped) return;
      const now = perf();
      if (take.started && now - take.startPerf >= MAX_TAKE_MS) { finishTake(take, 'limit'); return; }
      // Quiet = no keys down and nothing ringing on the pedal (the recorder keeps those notes
      // sounding until it comes up, and so does the analysis).
      const ringing = take.pedal && take.ringing.size > 0 && now - take.lastActivity < PEDAL_RING_MAX_MS;
      if (take.heard && take.held.size === 0 && !ringing && now - take.lastActivity >= quietMs) {
        finishTake(take, 'quiet');
        return;
      }
      // With the click and nothing played yet: stop after the same quiet past the count-in.
      if (take.click && !take.heard && now - take.startPerf - countInMs >= quietMs) {
        finishTake(take, 'quiet');
        return;
      }
      let countIn: number | null = null;
      let elapsedMs = take.started ? now - take.startPerf : 0;
      if (take.click) {
        const sinceStart = now - take.startPerf;
        if (sinceStart < 0) countIn = 0;
        else if (sinceStart < countInMs) countIn = Math.floor(sinceStart / msPerBeat) + 1;
        elapsedMs = sinceStart - countInMs;
      }
      setLive({ elapsedMs: Math.max(0, elapsedMs), notes: take.notes, countIn, waiting: !take.started });
    };
    const tickTimer = setInterval(tick, TICK_MS);

    // The click: an accented first beat, on the audio clock, for as long as the take runs.
    let clickTimer: ReturnType<typeof setInterval> | null = null;
    if (take.click && take.clickT0 !== null) {
      const spb = 60 / take.click.bpm;
      const bpb = take.click.beatsPerBar;
      const t0 = take.clickT0;
      const schedule = () => {
        if (take.stopped) return;
        const horizon = audio.now() + CLICK_LOOKAHEAD_SEC;
        while (t0 + take.clickNext * spb < horizon) {
          const i = take.clickNext;
          audio.playDrum(i % bpb === 0 ? 'clickAccent' : 'click', t0 + i * spb, i < bpb ? 100 : 70);
          take.clickNext += 1;
        }
      };
      schedule();
      clickTimer = setInterval(schedule, CLICK_TIMER_MS);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code !== 'Space' && e.key !== ' ') return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      finishTake(take, 'manual');
    };
    document.addEventListener('keydown', onKey);
    stopButton.current?.focus();

    return () => {
      offNote();
      offSustain();
      clearInterval(tickTimer);
      if (clickTimer !== null) clearInterval(clickTimer);
      document.removeEventListener('keydown', onKey);
    };
  }, [recordingId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving mid-take: drop it (nothing is saved).
  useEffect(() => () => {
    const take = takeRef.current;
    if (take) {
      take.stopped = true;
      take.recorder.stop(perf());
      takeRef.current = null;
    }
  }, []);

  // Keep focus somewhere sensible as the screen changes.
  useEffect(() => {
    if (phase.name === 'ready') recordButton.current?.focus();
    if (phase.name === 'review') reviewHeading.current?.focus();
  }, [phase]);

  const stopNow = () => {
    const take = takeRef.current;
    if (take) finishTake(take, 'manual');
  };

  const applyClickBpm = () => {
    const v = Number(clickBpmText);
    if (Number.isFinite(v) && clickBpmText.trim() !== '') {
      const b = clampBpm(v);
      setClickBpm(b);
      setClickBpmText(String(b));
    } else {
      setClickBpmText(String(clickBpm));
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────

  let body: JSX.Element;
  let footer: JSX.Element;

  if (phase.name === 'review') {
    body = (
      <SnippetReview
        key={phase.takeId}
        recording={phase.recording}
        click={phase.click}
        reason={phase.reason}
        headingRef={reviewHeading}
        footerSlot={footerSlot}
        onAgain={() => setPhase({ name: 'ready' })}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
    footer = <div className="lib-modal-footer" ref={setFooterSlot} />;
  } else if (phase.name === 'recording') {
    const status = live.countIn === 0
      ? 'Get ready…'
      : live.countIn !== null
        ? `Count-in: ${live.countIn}`
        : live.waiting
          ? 'Ready — recording starts with your first note'
          : 'Recording';
    body = (
      <div className="lib-import lib-rec">
        <div className={`lib-rec-live${live.waiting || live.countIn !== null ? '' : ' lib-rec-on'}`}>
          <span className="lib-rec-dot" aria-hidden="true" />
          <p className="lib-rec-status" role="status">{status}</p>
        </div>
        <dl className="lib-rec-stats">
          <div>
            <dt>Time</dt>
            <dd className="mono">{formatElapsed(live.elapsedMs)}</dd>
          </div>
          <div>
            <dt>Notes</dt>
            <dd className="mono">{live.notes}</dd>
          </div>
        </dl>
        <p className="small muted">
          Press Stop (or Space) when you're done. It also stops by itself after a few quiet seconds.
        </p>
      </div>
    );
    footer = (
      <div className="lib-modal-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" ref={stopButton} className="btn btn-primary" onClick={stopNow}>
          <span aria-hidden="true">■</span> Stop
        </button>
      </div>
    );
  } else {
    body = (
      <div className="lib-import lib-rec">
        <p className="lib-rec-input">
          {device ? (
            <><span aria-hidden="true">🎹</span> Listening to <strong>{device.name}</strong>. The computer keyboard works too (A W S E D…).</>
          ) : midiStatus.pending ? (
            <><span aria-hidden="true">⌨️</span> Waiting for permission to use MIDI. Meanwhile, the computer keyboard works (A W S E D…).</>
          ) : (
            <><span aria-hidden="true">⌨️</span> No piano connected, so play on the <strong>computer keyboard</strong> (A W S E D…).</>
          )}
        </p>
        <p className="lib-rec-intro">
          {useClick
            ? "You'll hear one bar of clicks, then play along with the click."
            : 'Play freely, at your own speed. Recording starts with your first note.'}
        </p>

        <label className="lib-check">
          <input type="checkbox" checked={useClick} onChange={e => setUseClick(e.target.checked)} />
          <span>
            Play with a click
            <span className="small muted"> — handy for whole-bar chords, so the tempo is spot on</span>
          </span>
        </label>
        {useClick && (
          <div className="lib-import-fields">
            <div className="field">
              <label htmlFor={`${fieldId}-click-bpm`}>Click tempo (bpm)</label>
              <input
                id={`${fieldId}-click-bpm`}
                className="input"
                type="number"
                inputMode="numeric"
                min={MIN_BPM}
                max={MAX_BPM}
                value={clickBpmText}
                onChange={e => setClickBpmText(e.target.value)}
                onBlur={applyClickBpm}
                onKeyDown={(e: ReactKeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') applyClickBpm(); }}
              />
            </div>
            <div className="field">
              <label htmlFor={`${fieldId}-click-beats`}>Beats per bar</label>
              <select
                id={`${fieldId}-click-beats`}
                className="input"
                value={clickBeats}
                onChange={e => setClickBeats(Number(e.target.value))}
              >
                {BEATS_PER_BAR_OPTIONS.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
          </div>
        )}

        {phase.notice && <p className="lib-error" role="alert">{phase.notice}</p>}
        <p className="lib-note small">Your own playing only: the app keeps the notes on this computer and never lights any keys while you record.</p>
      </div>
    );
    footer = (
      <div className="lib-modal-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button
          type="button"
          ref={recordButton}
          className="btn btn-primary"
          onClick={() => { void record(); }}
        >
          <span aria-hidden="true" className="lib-rec-btn-dot" /> Record
        </button>
      </div>
    );
  }

  return (
    <Modal title={RECORD_TITLE} onClose={onClose} footer={footer}>
      {body}
    </Modal>
  );
}

// ─── Review ──────────────────────────────────────────────────────────────────

function SnippetReview({ recording, click, reason, headingRef, footerSlot, onAgain, onClose, onSaved }: {
  recording: Recording;
  click: ClickSettings | null;
  reason: StopReason;
  headingRef: RefObject<HTMLHeadingElement>;
  footerSlot: HTMLElement | null;
  onAgain: () => void;
  onClose: () => void;
  onSaved: (song: Song) => void;
}): JSX.Element {
  const { services, toast, unlockAudio } = useApp();
  const profile = useProfile();
  const audio = services.audio;
  const fieldId = useId();

  const [title, setTitle] = useState(() => defaultSnippetTitle(new Date(recording.createdAt || Date.now())));
  const [bpmOverride, setBpmOverride] = useState<number | null>(null);
  const [bpbOverride, setBpbOverride] = useState<number | null>(null);
  const [keyOverride, setKeyOverride] = useState<KeyName | ''>('');
  const [modeOverride, setModeOverride] = useState<Mode | ''>('');
  const activeFull = profile.activeSongIds.length >= MAX_ACTIVE_SONGS;
  const [addActive, setAddActive] = useState(!activeFull);
  const [playing, setPlaying] = useState<'raw' | 'tidy' | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const playToken = useRef(0);

  // The reading without a forced tempo: its half / double-time alternatives stay on offer.
  const base = useMemo<{ analysis: SnippetAnalysis } | { error: string }>(() => {
    const opts: SnippetOptions = click
      ? { clickBpm: click.bpm, beatsPerBar: click.beatsPerBar }
      : bpbOverride !== null ? { beatsPerBar: bpbOverride } : {};
    try {
      return { analysis: analyseSnippet(recording.notes, opts) };
    } catch (err) {
      return { error: err instanceof Error && err.message ? err.message : 'We couldn’t make sense of that take. Try recording it again.' };
    }
  }, [recording, click, bpbOverride]);

  const analysis = useMemo<SnippetAnalysis | null>(() => {
    if (!('analysis' in base)) return null;
    if (click || bpmOverride === null) return base.analysis;
    try {
      return analyseSnippet(recording.notes, { bpm: bpmOverride, ...(bpbOverride !== null ? { beatsPerBar: bpbOverride } : {}) });
    } catch {
      return base.analysis;
    }
  }, [base, recording, click, bpmOverride, bpbOverride]);

  const detected = useMemo<Song | null>(() => {
    if (!analysis) return null;
    try {
      return snippetToSong(analysis, { title: 'Preview', recordedAt: recording.createdAt });
    } catch {
      return null;
    }
  }, [analysis, recording.createdAt]);

  const preview = useMemo<Song | null>(() => {
    if (!analysis || !detected) return null;
    if (!keyOverride && !modeOverride) return detected;
    try {
      return snippetToSong(analysis, {
        title: 'Preview',
        recordedAt: recording.createdAt,
        key: keyOverride || detected.chart.key,
        mode: modeOverride || detected.chart.mode,
      });
    } catch {
      return detected;
    }
  }, [analysis, detected, recording.createdAt, keyOverride, modeOverride]);

  const [tempoText, setTempoText] = useState(() => (analysis ? String(analysis.bpm) : ''));
  useEffect(() => { if (analysis) setTempoText(String(analysis.bpm)); }, [analysis]);

  // Stop any playback when the review goes away.
  useEffect(() => () => {
    if (playToken.current > 0) audio.stopPhrases();
    playToken.current += 1;
  }, [audio]);

  const stop = () => {
    playToken.current += 1;
    audio.stopPhrases();
    setPlaying(null);
  };

  const listen = async (which: 'raw' | 'tidy') => {
    if (!analysis) return;
    // The buttons are toggles: pressing the one that is playing stops it.
    if (playing === which) { stop(); return; }
    audio.stopPhrases();
    const token = ++playToken.current;
    setPlaying(which);
    await unlockAudio();
    if (playToken.current !== token) return;
    if (which === 'raw') await audio.playRecording(recording);
    else await audio.playNotes(analysis.notes, analysis.bpm);
    if (playToken.current === token) setPlaying(null);
  };

  /**
   * Half / double time land on the analysis's own alternatives, so (about) what we heard drops the
   * override and the alternatives come back; a typed tempo is kept exactly as typed. The field always
   * shows the tempo that is now used (the analysis reports a forced tempo as given).
   */
  const setTempo = (bpm: number, exact = false) => {
    const b = clampBpm(bpm);
    const detectedBpm = 'analysis' in base ? base.analysis.bpm : null;
    const backToDetected = detectedBpm !== null && (exact ? b === detectedBpm : Math.abs(b - detectedBpm) / detectedBpm < 0.04);
    setBpmOverride(backToDetected ? null : b);
    setTempoText(String(backToDetected ? detectedBpm : b));
  };

  const applyTempoText = () => {
    const v = Number(tempoText);
    if (!analysis) return;
    if (tempoText.trim() === '' || !Number.isFinite(v)) { setTempoText(String(analysis.bpm)); return; }
    if (clampBpm(v) === analysis.bpm) { setTempoText(String(analysis.bpm)); return; }
    setTempo(v, true);
  };

  /** Half / double time: the analysis's own alternative when it has one near, else simply ½ or ×2. */
  const scaled = (factor: number): number | null => {
    if (!analysis) return null;
    const target = analysis.bpm * factor;
    if (target < MIN_BPM || target > MAX_BPM) return null;
    const alts = 'analysis' in base ? base.analysis.alternatives : [];
    const near = alts.find(a => Math.abs(a.bpm - target) / target < 0.12);
    return near ? near.bpm : Math.round(target);
  };
  const half = scaled(0.5);
  const double = scaled(2);

  const save = () => {
    if (!analysis || !preview) return;
    setSaveError(null);
    try {
      const song = snippetToSong(analysis, {
        title: title.trim() || defaultSnippetTitle(new Date(recording.createdAt || Date.now())),
        recordedAt: recording.createdAt,
        key: preview.chart.key,
        mode: preview.chart.mode,
      });
      services.profiles.addImportedSong(profile.id, song);
      let activeMsg = '';
      if (addActive && !activeFull) {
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
      else setSaveError(SAVE_FAILED);
    }
  };

  const again = () => { stop(); onAgain(); };
  const close = () => { stop(); onClose(); };

  const error = 'error' in base ? base.error : !preview ? 'We couldn’t make sense of that take. Try recording it again.' : null;
  const symbols = preview ? chartSymbols(preview.chart) : [];
  const stopNote = reason === 'quiet'
    ? 'We stopped after a few quiet seconds.'
    : reason === 'limit'
      ? 'We stopped at 3 minutes — that’s the longest snippet we keep.'
      : null;

  const footer = (
    <>
      <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
      <button type="button" className={`btn${error ? ' btn-primary' : ''}`} onClick={again}>
        <span aria-hidden="true" className="lib-rec-btn-dot" /> Record again
      </button>
      {!error && (
        <button type="button" className="btn btn-primary" onClick={save} disabled={!preview}>Save to my library</button>
      )}
    </>
  );

  return (
    <>
      {footerSlot && createPortal(footer, footerSlot)}
      <div className="lib-import lib-rec">
        {error ? (
          <div className="stack">
            <h3 ref={headingRef} tabIndex={-1} className="lib-preview-title">Let's try that again</h3>
            <p className="lib-error" role="alert">{error}</p>
          </div>
        ) : analysis && preview && detected ? (
          <>
            <div className="lib-import-fields">
              <div className="field">
                <label htmlFor={`${fieldId}-title`}>Title</label>
                <input id={`${fieldId}-title`} className="input" value={title} onChange={e => setTitle(e.target.value)} />
              </div>
            </div>

            <section className="lib-preview" aria-labelledby={`${fieldId}-preview`} aria-live="polite">
              <h3 id={`${fieldId}-preview`} ref={headingRef} tabIndex={-1} className="lib-preview-title">What we heard</h3>
              <p className="lib-preview-meta">
                <span>Detected key: <strong>{detected.chart.key} {detected.chart.mode}</strong></span>
                <span aria-hidden="true" className="lib-dot">·</span>
                <span className="mono">{analysis.bpm} bpm</span>
                <span aria-hidden="true" className="lib-dot">·</span>
                <span>{analysis.beatsPerBar} beats a bar</span>
                <span aria-hidden="true" className="lib-dot">·</span>
                <span>{kindLabel(analysis.kind)}</span>
              </p>
              <ol className="lib-chords lib-chords-preview" aria-label="Detected chords">
                {symbols.slice(0, PREVIEW_CHORDS).map((s, i) => <li key={i} className="lib-chord">{s}</li>)}
                {symbols.length > PREVIEW_CHORDS && (
                  <li className="lib-chord lib-chord-more">+{symbols.length - PREVIEW_CHORDS} more</li>
                )}
              </ol>
              {analysis.pickupBeats > 0 && (
                <p className="small muted">Starts with a {analysis.pickupBeats}-beat pickup before the first bar.</p>
              )}
              {stopNote && <p className="small muted">{stopNote}</p>}
              {analysis.warnings.map((w, i) => <p key={i} className="small lib-rec-warning">{w}</p>)}
            </section>

            {click ? (
              <p className="small muted">
                Tempo and bars come from the click: <span className="mono">{click.bpm} bpm</span>, {click.beatsPerBar} beats a bar.
              </p>
            ) : (
              <div className="lib-import-fields">
                <div className="field">
                  <label htmlFor={`${fieldId}-bpm`}>Tempo (bpm)</label>
                  <div className="lib-rec-tempo">
                    <input
                      id={`${fieldId}-bpm`}
                      className="input"
                      type="number"
                      inputMode="numeric"
                      min={MIN_BPM}
                      max={MAX_BPM}
                      value={tempoText}
                      onChange={e => setTempoText(e.target.value)}
                      onBlur={applyTempoText}
                      onKeyDown={(e: ReactKeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') applyTempoText(); }}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={half === null}
                      onClick={() => { if (half !== null) setTempo(half); }}
                      aria-label={half !== null ? `Half time: ${half} bpm` : 'Half time'}
                    >
                      Half
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={double === null}
                      onClick={() => { if (double !== null) setTempo(double); }}
                      aria-label={double !== null ? `Double time: ${double} bpm` : 'Double time'}
                    >
                      Double
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor={`${fieldId}-bpb`}>Beats per bar</label>
                  <select
                    id={`${fieldId}-bpb`}
                    className="input"
                    value={analysis.beatsPerBar}
                    onChange={e => setBpbOverride(Number(e.target.value))}
                  >
                    {(BEATS_PER_BAR_OPTIONS.includes(analysis.beatsPerBar)
                      ? BEATS_PER_BAR_OPTIONS
                      : [...BEATS_PER_BAR_OPTIONS, analysis.beatsPerBar].sort((a, b) => a - b)
                    ).map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              </div>
            )}

            <div className="lib-import-fields">
              <div className="field">
                <label htmlFor={`${fieldId}-key`}>Key</label>
                <select
                  id={`${fieldId}-key`}
                  className="input"
                  value={keyOverride}
                  onChange={e => setKeyOverride(e.target.value as KeyName | '')}
                >
                  <option value="">Detected ({detected.chart.key})</option>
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
                  <option value="">Detected ({detected.chart.mode})</option>
                  <option value="major">major</option>
                  <option value="minor">minor</option>
                </select>
              </div>
            </div>

            <section className="lib-listen" aria-labelledby={`${fieldId}-listen`}>
              <div className="row-between">
                <h3 id={`${fieldId}-listen`} className="lib-preview-title">Listen back</h3>
                {playing !== null && (
                  <button type="button" className="btn btn-sm" onClick={stop}>
                    <span aria-hidden="true">■</span> Stop
                  </button>
                )}
              </div>
              <div className="lib-levels">
                <button
                  type="button"
                  className={`btn btn-sm lib-level${playing === 'raw' ? ' lib-level-on' : ''}`}
                  aria-pressed={playing === 'raw'}
                  onClick={() => { void listen('raw'); }}
                >
                  <span className="lib-level-no" aria-hidden="true">▶</span>
                  <span>As you played it</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-sm lib-level${playing === 'tidy' ? ' lib-level-on' : ''}`}
                  aria-pressed={playing === 'tidy'}
                  onClick={() => { void listen('tidy'); }}
                >
                  <span className="lib-level-no" aria-hidden="true">▶</span>
                  <span>Tidied up <span className="lib-level-label">on the beat, at {analysis.bpm} bpm</span></span>
                </button>
              </div>
              <p className="cm-sr-only" aria-live="polite">
                {playing === 'raw' ? 'Playing it as you played it' : playing === 'tidy' ? 'Playing the tidied-up version' : ''}
              </p>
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
        ) : null}
      </div>
    </>
  );
}
