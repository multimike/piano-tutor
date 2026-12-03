/**
 * The live practice session: engine + backing + recorder + guide lights, driven by note input and an
 * animation-frame loop. All mutable session data lives in a ref; React only sees a compact `LiveView`
 * that is re-published when something visible changed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackingHandle, BackingOptions } from '../../../audio/audioEngine';
import { safeBpm } from '../../../audio/tempoMap';
import { describePlayed } from '../../../core/colour';
import { playerNotes } from '../../../core/patterns';
import { chartSymbols, chordPitchClasses } from '../../../core/theory';
import type {
  Arrangement, GuideFrame, GuideLevel, HandsMode, Midi, NoteEvent, NoteInput, PracticeMode, Profile, SessionSummary, SongProgress, Struggle,
} from '../../../core/types';
import { keysToPressOnly } from '../../../lights/drivers';
import { computeGuide } from '../../../lights/guide';
import { SessionRecorder } from '../../../midi/recorder';
import { assessStruggle, median, newSongProgress } from '../../../practice/coach';
import { hasPlayerNotes, PracticeEngine, playerChordChanges, type EngineEvent } from '../../../practice/engine';
import { newId } from '../../../profile/store';
import { useApp } from '../../AppContext';
import { useAnimationFrame, useNoteInput } from '../../hooks';
import { changeTrend, EMPTY, foldComputerKey, frameKey, guideView, LoopTracker, soundingChordAt, type GuideView } from './helpers';

export interface SessionConfig {
  arrangement: Arrangement;
  /** The arrangement plays easy chords (recorded on the summary; caps the playing level at 2). */
  easyChords?: boolean;
  mode: PracticeMode;
  hands: HandsMode;
  tempoFactor: number;
  guideLevel: GuideLevel;
  /** Style used for the groove ('reference' for imported parts). */
  styleId: string;
  /** Length of one chord loop in beats (struggle is assessed per loop). */
  loopBeats: number;
  /**
   * An imported song's band / singer tracks (or a carol's hummed tune) at the learner's levels (see
   * helpers backingTracksFor).
   * Heard in play-along only: wait mode pauses for the learner, and a band would stall mid-phrase.
   * Audio only — never part of the arrangement, the steps, the scoring or the lights.
   */
  tracks?: BackingOptions['tracks'];
  /**
   * Judge computer-keyboard notes (source 'keyboard') by letter, whatever octave Z/X left them in:
   * each one counts as the nearest same-letter note the player needs now (see foldComputerKey).
   * Course practice steps set it, so a beginner without a piano is never stuck in the wrong octave.
   */
  foldComputerKeys?: boolean;
  /**
   * Transpose (semitones, default 0): what the app plays for this session — band, singer, pad, the
   * skipped steps' accompaniment, Listen first — sounds this much higher. Taken when the session
   * starts, so a running session never changes pitch. Sound only: the arrangement, the lights, the
   * scoring and the recording stay at the keys pressed. (The learner's own monitored notes follow
   * AudioEngine.setLiveTranspose, which Practice sets.)
   */
  transpose?: number;
}

export interface SessionResult {
  summary: SessionSummary;
  progressBefore: SongProgress;
  progressAfter: SongProgress;
  profileAfter: Profile;
  recordingId?: string;
}

export type SessionStatus = 'idle' | 'listening' | 'countIn' | 'running' | 'saving';

export interface ChangeFeedback {
  key: string;
  ms: number;
  trend: string | null;
  /** Increments with each change, so the same text is re-announced. */
  seq: number;
}

export interface LiveView {
  status: SessionStatus;
  mode: PracticeMode;
  countIn: number | null;
  stepIndex: number;
  /**
   * The chord the band is playing right now (index into arrangement.chart.events) — what the learner
   * hears. Wait mode: the chord they played last (the band holds it until they change). Play-along: the
   * chord at the backing's current beat. null before anything sounds (e.g. count-in).
   */
  soundingChord: number | null;
  frame: GuideFrame;
  stepsHit: number;
  stepsTotal: number;
  accuracy: number;
  loops: number;
  latest: ChangeFeedback | null;
  transitions: { key: string; gaps: number[] }[];
  colour: string | null;
  passAccuracies: number[];
  struggle: Struggle;
  elapsedSec: number;
}

const IDLE_VIEW: LiveView = {
  status: 'idle', mode: 'wait', countIn: null, stepIndex: 0, soundingChord: null, frame: EMPTY, stepsHit: 0, stepsTotal: 0, accuracy: 0, loops: 0,
  latest: null, transitions: [], colour: null, passAccuracies: [], struggle: 'fine', elapsedSec: 0,
};

/** Wait-mode band: a soft pad on the chord the learner last played. */
const PAD_VELOCITY = 44;
/** Longest single pad note; longer bars re-strike the pad within the bar (and Stop never rings on long). */
const PAD_MAX_SEC = 3;
/** The pad rests after this long without any note from the learner, and comes back with the next note. */
const PAD_IDLE_MS = 20_000;
/** Play-along: clock corrections smaller than this are jitter; larger than the max are not a drift. */
const SYNC_MIN_MS = 4;
const SYNC_MAX_MS = 400;

interface PadLoop { chordIndex: number | null; timer: ReturnType<typeof setInterval> | null; lastActivity: number }

interface Runtime {
  cfg: SessionConfig;
  profileId: string;
  engine: PracticeEngine;
  recorder: SessionRecorder;
  backing: BackingHandle | null;
  startedAt: string;
  startPerf: number;
  bpm: number;
  timers: Set<ReturnType<typeof setTimeout>>;
  skipTimers: ReturnType<typeof setTimeout>[];
  wrongByStep: Map<number, number>;
  lastPlayed: Midi[] | undefined;
  gaps: Map<string, number[]>;
  latest: ChangeFeedback | null;
  colour: string | null;
  /** Accuracy per chord loop for the struggle coach. */
  loopsTracker: LoopTracker;
  /** Guide lights see only the player's steps, with chord changes judged for the player's hands. */
  guide: GuideView;
  /** Chord change for the player's hands, per arrangement step. */
  changes: boolean[];
  pad: PadLoop;
  struggle: Struggle;
  frame: GuideFrame;
  frameKey: string;
  countIn: number | null;
  stopping: boolean;
  viewSig: string;
  /** foldComputerKeys: computer key pressed → the note it counts as (so its note-off matches). */
  folded: Map<Midi, Midi>;
  /** foldComputerKeys: the middle of the player's notes. */
  foldCenter: number;
}

interface ListenRun { token: number; notes: Arrangement['notes']; t0: number; msPerBeat: number; startBeat: number; frame: GuideFrame; frameKey: string }

/** The middle of the notes the player plays (for folding computer keys into their register). */
function playerCenter(arr: Arrangement, hands: HandsMode): number {
  const notes = arr.steps.flatMap(st => playerNotes(st, hands).map(n => n.midi));
  if (notes.length === 0) return 60;
  return (Math.min(...notes) + Math.max(...notes)) / 2;
}

/** A computer-key note as it counts in this session (note-offs follow their note-on). */
function foldInput(rt: Runtime, e: NoteInput): NoteInput {
  if (e.type === 'on' && e.velocity > 0) {
    const st = rt.engine.getState();
    const step = rt.cfg.arrangement.steps[st.stepIndex];
    const wanted = [...st.expected, ...(step ? playerNotes(step, rt.cfg.hands).map(n => n.midi) : [])];
    const midi = foldComputerKey(e.midi, wanted, rt.foldCenter);
    rt.folded.set(e.midi, midi);
    return midi === e.midi ? e : { ...e, midi };
  }
  const midi = rt.folded.get(e.midi);
  if (midi === undefined) return e;
  rt.folded.delete(e.midi);
  return midi === e.midi ? e : { ...e, midi };
}

function perf(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export interface PracticeSession {
  view: LiveView;
  result: SessionResult | null;
  start(cfg: SessionConfig): void;
  /** Stop and save. `silent` = don't open the summary (the caller moves on). Resolves null when nothing was played. */
  stop(opts?: { silent?: boolean }): Promise<SessionResult | null>;
  listen(cfg: SessionConfig): void;
  stopListening(): void;
  clearResult(): void;
  /**
   * The song beat the words follow (Practice's karaoke line), read on demand (e.g. each animation
   * frame): play-along — the backing's beat (negative in the count-in), counted on through loops (pass L
   * of the chart is at L × the loop length), the same clock as the chord strip and the singer; wait mode
   * — the current step's beat, counted on through loops (the line moves as the learner plays); Listen
   * first — the listen playback's beat. null when nothing is playing (or the backing hasn't started).
   */
  lyricBeat(): number | null;
}

export function usePracticeSession(songId: string): PracticeSession {
  const { services, profile, unlockAudio } = useApp();
  const [view, setView] = useState<LiveView>(IDLE_VIEW);
  const [result, setResult] = useState<SessionResult | null>(null);
  const rtRef = useRef<Runtime | null>(null);
  const listenRef = useRef<ListenRun | null>(null);
  const mounted = useRef(true);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  // ── Publishing the view ──────────────────────────────────────────────────

  const publish = useCallback((rt: Runtime, now: number) => {
    const st = rt.engine.getState();
    const { hands, guideLevel } = rt.cfg;
    const hes = st.stats.timingErrorsMs;
    const typical = rt.cfg.mode === 'wait' && hes.length >= 3 ? median(hes) : undefined;
    // A held key the engine still expects (it has to be struck again) stays lit.
    const expected = new Set(st.expected);
    let frame = st.status === 'running'
      ? computeGuide({
        arrangement: rt.guide.arrangement, hands, stepIndex: rt.guide.index(st.stepIndex),
        held: st.held.filter(m => !expected.has(m)), msSinceStepActive: st.msSinceStepActive,
        typicalHesitationMs: typical, level: guideLevel, loop: true,
      })
      : EMPTY;
    // Only the keys to press right now are lit — steady, on screen and on lit keyboards alike.
    // (No blinking "next" chord and no correction flash: learners found them confusing.)
    frame = keysToPressOnly(frame);
    const fk = frameKey(frame);
    if (fk !== rt.frameKey) {
      rt.frameKey = fk;
      rt.frame = frame;
      services.lights?.render(frame);
    }
    const elapsedSec = Math.floor(Math.max(0, now - rt.startPerf) / 1000);
    const status: SessionStatus = rt.countIn !== null ? 'countIn' : 'running';
    const arr = rt.cfg.arrangement;
    const soundingChord = rt.cfg.mode === 'wait'
      ? rt.pad.chordIndex
      : rt.backing && rt.countIn === null
        ? soundingChordAt(arr.chart, rt.backing.currentBeat(), rt.engine.loopLengthBeats())
        : null;
    const sig = [
      status, rt.countIn, st.stepIndex, soundingChord, fk, st.stats.stepsHit, st.stats.stepsTotal, st.loops, rt.latest?.seq ?? 0,
      rt.colour, rt.loopsTracker.accuracies.join(','), rt.struggle, elapsedSec,
    ].join('~');
    if (sig === rt.viewSig || !mounted.current) return;
    rt.viewSig = sig;
    setView({
      status,
      mode: rt.cfg.mode,
      countIn: rt.countIn,
      stepIndex: st.stepIndex,
      soundingChord,
      frame: rt.frame,
      stepsHit: st.stats.stepsHit,
      stepsTotal: st.stats.stepsTotal,
      accuracy: st.stats.accuracy,
      loops: st.loops,
      latest: rt.latest,
      transitions: [...rt.gaps].map(([key, gaps]) => ({ key, gaps: [...gaps] })),
      colour: rt.colour,
      passAccuracies: [...rt.loopsTracker.accuracies],
      struggle: rt.struggle,
      elapsedSec,
    });
  }, [services]);

  // ── Teardown & saving ───────────────────────────────────────────────────

  const teardown = useCallback((rt: Runtime) => {
    if (rt.pad.timer !== null) clearInterval(rt.pad.timer);
    rt.pad.timer = null;
    services.audio.releasePad(0.3);
    rt.backing?.stop();
    rt.backing = null;
    for (const t of rt.timers) clearTimeout(t);
    rt.timers.clear();
    for (const t of rt.skipTimers) clearTimeout(t);
    rt.skipTimers = [];
    services.lights?.clear();
  }, [services]);

  const finalize = useCallback(async (silent: boolean): Promise<SessionResult | null> => {
    const rt = rtRef.current;
    if (!rt || rt.stopping) return null;
    rt.stopping = true;
    rtRef.current = null;
    const now = perf();
    teardown(rt);
    const stats = rt.engine.stop(now);
    const rec = rt.recorder.stop(now);
    if (mounted.current) setView({ ...IDLE_VIEW, status: 'saving', mode: rt.cfg.mode });
    const done = (r: SessionResult | null) => {
      if (mounted.current) {
        setView({ ...IDLE_VIEW, mode: rt.cfg.mode });
        if (r && !silent) setResult(r);
      }
      return r;
    };
    if (stats.stepsTotal === 0 && !rec) return done(null);

    let recordingId: string | undefined;
    if (rec) {
      try {
        await services.recordings.save(rec);
        recordingId = rec.id;
      } catch {
        recordingId = undefined; // the session still counts without its recording
      }
    }
    const p = services.profiles.get(rt.profileId);
    if (!p) return done(null);
    const progressBefore = p.songProgress[songId] ?? newSongProgress(songId, p.settings.defaultGuideLevel);
    const summary: SessionSummary = {
      id: newId('session'),
      songId,
      styleId: rt.cfg.arrangement.styleId,
      mode: rt.cfg.mode,
      handsMode: rt.cfg.hands,
      tempoFactor: rt.cfg.tempoFactor,
      guideLevel: rt.cfg.guideLevel,
      startedAt: rt.startedAt,
      stats,
      recordingId,
      ...(rt.cfg.easyChords ? { easyChords: true } : {}),
    };
    const symbols = [...new Set(chartSymbols(rt.cfg.arrangement.chart))];
    let profileAfter: Profile;
    try {
      profileAfter = services.profiles.recordSession(rt.profileId, summary, symbols);
    } catch {
      return done(null);
    }
    const progressAfter = profileAfter.songProgress[songId] ?? progressBefore;
    return done({ summary, progressBefore, progressAfter, profileAfter, recordingId });
  }, [services, songId, teardown]);

  // ── Engine events ───────────────────────────────────────────────────────

  const track = (rt: Runtime, stepIdx: number, loop: number, hit: boolean, hesMs?: number) => {
    const t = rt.loopsTracker;
    if (!t.track(stepIdx, loop, hit, hesMs)) return;
    rt.struggle = assessStruggle(t.accuracies.slice(-6), rt.cfg.mode === 'wait' ? t.hesitations.slice(-6) : undefined);
  };

  /**
   * Wait mode: the band keeps playing while the learner looks for the next chord — a soft pad on the
   * chord they played last (it follows the learner, never runs ahead), re-struck each bar (or half bar),
   * resting after a long silence until the next note.
   */
  const playPadLoop = (rt: Runtime, chordIndex: number, now: number) => {
    const pad = rt.pad;
    pad.lastActivity = now;
    if (pad.chordIndex === chordIndex && pad.timer !== null) return;
    if (pad.timer !== null) clearInterval(pad.timer);
    pad.timer = null;
    // New chord: fade the old chord's pad out quickly, so the two never sound on top of each other.
    if (pad.chordIndex !== null && pad.chordIndex !== chordIndex) services.audio.releasePad();
    pad.chordIndex = chordIndex;
    const ev = rt.cfg.arrangement.chart.events[chordIndex];
    if (!ev) return;
    const pcs = [ev.chord.bass ?? ev.chord.root, ...chordPitchClasses(ev.chord)];
    const spb = 60 / rt.bpm;
    let beats = rt.cfg.arrangement.chart.beatsPerBar || 4;
    while (beats > 1 && beats * spb > PAD_MAX_SEC) beats /= 2;
    const periodMs = Math.max(250, beats * spb * 1000);
    const durSec = periodMs / 1000 + 0.3; // a little overlap, so the pad never gaps
    const strike = () => {
      if (rtRef.current !== rt || rt.stopping || perf() - pad.lastActivity > PAD_IDLE_MS) {
        if (pad.timer !== null) clearInterval(pad.timer);
        pad.timer = null;
        return;
      }
      services.audio.playPad(pcs, durSec, { velocity: PAD_VELOCITY, transpose: rt.cfg.transpose });
    };
    strike();
    if (pad.timer === null && rtRef.current === rt && !rt.stopping) pad.timer = setInterval(strike, periodMs);
  };

  /** Play-along: keep the engine's beat clock on the audio clock (late audio start, device drift). */
  const syncToBacking = (rt: Runtime, songBeat: number) => {
    const backing = rt.backing;
    if (!backing || rt.engine.getState().status !== 'running') return;
    const now = perf();
    const len = rt.engine.loopLengthBeats();
    const k = Math.max(0, Math.round((rt.engine.msToBeat(now) - songBeat) / len));
    const sessionBeat = songBeat + k * len;
    const target = backing.beatToPerfMs(songBeat);
    const correction = target - rt.engine.beatToMs(sessionBeat);
    if (Math.abs(correction) >= SYNC_MIN_MS && Math.abs(correction) <= SYNC_MAX_MS) rt.engine.syncClock(sessionBeat, target, now);
  };

  /** Wait mode: play the app's part of steps the engine skipped (no player notes), spread by their beats. */
  const scheduleSkipped = (rt: Runtime, fromIdx: number, toIdx: number, includeFrom: boolean) => {
    const { arrangement, hands, styleId } = rt.cfg;
    const steps = arrangement.steps;
    const n = steps.length;
    if (n === 0) return;
    for (const t of rt.skipTimers) clearTimeout(t);
    rt.skipTimers = [];
    const msPerBeat = 60000 / rt.bpm;
    const loopLen = rt.engine.loopLengthBeats();
    const base = steps[fromIdx].startBeat;
    let k = includeFrom ? fromIdx : (fromIdx + 1) % n;
    for (let guard = 0; guard < n && k !== toIdx; guard++) {
      const step = steps[k];
      let beats = step.startBeat - base;
      if (beats < 0 || (beats === 0 && k !== fromIdx)) beats += loopLen;
      const t = setTimeout(
        () => services.audio.playStepAccompaniment(step, hands, rt.bpm, styleId, arrangement.chart.beatsPerBar, { transpose: rt.cfg.transpose }),
        beats * msPerBeat,
      );
      rt.skipTimers.push(t);
      k = (k + 1) % n;
    }
  };

  const handle = (rt: Runtime, events: EngineEvent[], now: number) => {
    const { arrangement, mode, hands, styleId } = rt.cfg;
    const chart = arrangement.chart;
    let completed: number | null = null;
    let finished = false;
    for (const ev of events) {
      switch (ev.type) {
        case 'wrongNote':
          rt.wrongByStep.set(ev.stepIndex, (rt.wrongByStep.get(ev.stepIndex) ?? 0) + 1);
          break;
        case 'stepComplete': {
          const step = arrangement.steps[ev.stepIndex];
          const hit = mode === 'playalong' || (rt.wrongByStep.get(ev.stepIndex) ?? 0) <= 1;
          rt.wrongByStep.delete(ev.stepIndex);
          track(rt, ev.stepIndex, ev.loop ?? rt.engine.getState().loops, hit, mode === 'wait' ? ev.ms : undefined);
          if (mode === 'wait' && step) {
            // Pad first: on a new chord it fades the old chord's sounds, then the new step's part starts clean.
            playPadLoop(rt, step.chordIndex, now);
            services.audio.playStepAccompaniment(step, hands, rt.bpm, styleId, arrangement.chart.beatsPerBar, { transpose: rt.cfg.transpose });
            completed = ev.stepIndex;
          }
          // Name colour only when the learner played something other than the notes they were asked for —
          // the arrangement's own voicing (e.g. a wide LH+RH spread) is not "their" colour.
          if (rt.changes[ev.stepIndex] && ev.played && ev.played.length && step && !samePlayed(ev.played, playerNotes(step, hands).map(n => n.midi))) {
            const expected = chart.events[step.chordIndex]?.chord;
            const fb = expected ? describePlayed(expected, ev.played, chart.key, rt.lastPlayed, chart.mode) : null;
            if (fb) rt.colour = fb.message;
          }
          if (ev.played && ev.played.length) rt.lastPlayed = ev.played;
          break;
        }
        case 'stepMissed':
          rt.wrongByStep.delete(ev.stepIndex);
          track(rt, ev.stepIndex, ev.loop ?? rt.engine.getState().loops, false);
          break;
        case 'chordChange': {
          if (!ev.transition || ev.ms === undefined) break;
          const list = rt.gaps.get(ev.transition) ?? [];
          const prev = list.length ? list[list.length - 1] : undefined;
          list.push(ev.ms);
          rt.gaps.set(ev.transition, list.slice(-12));
          rt.latest = { key: ev.transition, ms: ev.ms, trend: changeTrend(ev.transition, ev.ms, prev, mode), seq: (rt.latest?.seq ?? 0) + 1 };
          break;
        }
        case 'finished':
          finished = true;
          break;
        case 'loop':
          break;
      }
    }
    const st = rt.engine.getState();
    if (completed !== null && st.status === 'running') scheduleSkipped(rt, completed, st.stepIndex, false);
    if (finished) void finalize(false);
  };

  // ── Note input ──────────────────────────────────────────────────────────

  useNoteInput(raw => {
    const rt = rtRef.current;
    if (!rt || rt.stopping) return;
    const e = rt.cfg.foldComputerKeys && raw.source === 'keyboard' ? foldInput(rt, raw) : raw;
    rt.recorder.record(e);
    // Any note wakes a resting wait-mode band (on the chord it was playing).
    if (e.type === 'on' && e.velocity > 0 && rt.cfg.mode === 'wait' && rt.pad.chordIndex !== null) {
      if (rt.pad.timer === null) {
        const c = rt.pad.chordIndex;
        rt.pad.chordIndex = null;
        playPadLoop(rt, c, perf());
      } else rt.pad.lastActivity = perf();
    }
    const events = rt.engine.input(e);
    handle(rt, events, perf());
    if (rtRef.current === rt) publish(rt, perf());
  });

  // The recording follows the sustain pedal (real or virtual), so a pedalled performance plays back as it
  // was heard — and the engine measures the pedal changes against the chord changes (stats.pedal).
  useEffect(() => services.midi.onSustain(down => {
    const rt = rtRef.current;
    if (!rt || rt.stopping) return;
    const t = perf();
    rt.recorder.sustain(down, t);
    rt.engine.sustain(down, t);
  }), [services.midi]);

  // ── Animation loop ──────────────────────────────────────────────────────

  const active = view.status === 'countIn' || view.status === 'running' || view.status === 'listening';
  useAnimationFrame(active, now => {
    const l = listenRef.current;
    if (l) {
      const beat = l.startBeat + (perf() - l.t0) / l.msPerBeat;
      const sounding = [...new Set(l.notes.filter(n => n.startBeat <= beat && beat < n.startBeat + n.beats).map(n => n.midi))].sort((a, b) => a - b);
      const frame: GuideFrame = { ...EMPTY, now: sounding };
      const fk = frameKey(frame);
      if (fk !== l.frameKey) {
        l.frameKey = fk;
        l.frame = frame;
        services.lights?.render(frame);
        if (mounted.current) setView(v => ({ ...v, frame }));
      }
      return;
    }
    const rt = rtRef.current;
    if (!rt || rt.stopping) return;
    const t = Math.max(now, perf());
    handle(rt, rt.engine.tick(t), t);
    if (rtRef.current === rt) publish(rt, t);
  });

  // ── Public API ──────────────────────────────────────────────────────────

  const start = useCallback((cfg: SessionConfig) => {
    const p = profileRef.current;
    if (!p || rtRef.current || listenRef.current) return;
    // Nothing for the chosen hand(s): the screen explains it; never start a session that can only abort.
    if (!hasPlayerNotes(cfg.arrangement, cfg.hands)) return;
    const unlocked = unlockAudio();
    setResult(null);
    const now = perf();
    const engine = new PracticeEngine({ arrangement: cfg.arrangement, mode: cfg.mode, hands: cfg.hands, tempoFactor: cfg.tempoFactor, loop: true });
    const bpm = engine.bpm();
    const recorder = new SessionRecorder(p.id, songId, bpm);
    recorder.sustain(services.midi.isSustainDown(), now); // the pedal may already be down
    engine.sustain(services.midi.isSustainDown(), now);
    recorder.start(now);
    const rt: Runtime = {
      cfg, profileId: p.id, engine, recorder, backing: null, startedAt: new Date().toISOString(), startPerf: now, bpm,
      timers: new Set(), skipTimers: [], wrongByStep: new Map(), lastPlayed: undefined,
      gaps: new Map(), latest: null, colour: null,
      loopsTracker: new LoopTracker(cfg.arrangement, cfg.loopBeats, engine.loopLengthBeats()),
      guide: guideView(cfg.arrangement, cfg.hands), changes: playerChordChanges(cfg.arrangement, cfg.hands),
      pad: { chordIndex: null, timer: null, lastActivity: now },
      struggle: 'fine',
      frame: EMPTY, frameKey: '', countIn: null, stopping: false, viewSig: '',
      folded: new Map(), foldCenter: playerCenter(cfg.arrangement, cfg.hands),
    };
    rtRef.current = rt;
    if (cfg.mode === 'wait') {
      engine.start(now);
      // Steps before the first one with player notes (e.g. the other hand only) are the app's to play.
      const first = engine.getState().stepIndex;
      if (first !== 0) scheduleSkipped(rt, 0, first, true);
      // The band is there from the first second: a soft pad on the first chord sets the key.
      const firstStep = cfg.arrangement.steps[first];
      if (firstStep) playPadLoop(rt, firstStep.chordIndex, now);
    } else {
      const bpb = cfg.arrangement.chart.beatsPerBar || 4;
      rt.countIn = bpb;
      // Start the backing (and anchor the engine to it) only once the audio device is running: a
      // suspended AudioContext's clock stands still, and every note would be scored late by the wait.
      void unlocked.then(() => {
        if (rtRef.current !== rt || rt.stopping) return;
        const backing = services.audio.startBacking({
          arrangement: cfg.arrangement,
          bpm,
          hands: cfg.hands,
          // rest = what an imported part's level leaves out (arrangement.backingNotes): heard, never lit or scored.
          parts: { drums: true, bass: true, accompaniment: cfg.hands !== 'both', guide: cfg.guideLevel <= 1, click: false, rest: true },
          styleId: cfg.styleId,
          tracks: cfg.tracks && cfg.tracks.length > 0 ? cfg.tracks : undefined,
          transpose: cfg.transpose,
          loop: true,
          countIn: true,
          onBeat: beat => {
            if (rtRef.current !== rt) return;
            rt.countIn = beat < 0 ? Math.round(-beat) : null;
            if (beat >= 0 && Math.abs(beat % bpb) < 1e-6) syncToBacking(rt, beat);
            publish(rt, perf());
          },
        });
        rt.backing = backing;
        engine.start(backing.beatToPerfMs(0));
        publish(rt, perf());
      });
    }
    publish(rt, now);
  }, [publish, services, songId, unlockAudio]);

  const stop = useCallback((opts?: { silent?: boolean }) => finalize(opts?.silent ?? false), [finalize]);
  const finalizeRef = useRef(finalize);
  finalizeRef.current = finalize;

  const listen = useCallback((cfg: SessionConfig) => {
    if (rtRef.current || listenRef.current) return;
    void unlockAudio();
    const arr = cfg.arrangement;
    // The first loop (or the whole part when nothing starts inside it).
    const loopOnly = arr.notes.some(n => n.startBeat < cfg.loopBeats - 1e-6);
    const within = (n: NoteEvent) => !loopOnly || n.startBeat < cfg.loopBeats - 1e-6;
    const notes = arr.notes.filter(within);
    if (!notes.length) return;
    // What the level leaves out is heard softly with it (never lit): the song sounds whole.
    const backing = (arr.backingNotes ?? []).filter(within);
    const bpm = safeBpm(arr.chart.bpm * cfg.tempoFactor); // as the audio engine plays it
    const token = Date.now() + Math.random();
    let startBeat = Infinity; // the phrase's clock starts at its earliest note, backing included
    for (const n of [...notes, ...backing]) startBeat = Math.min(startBeat, n.startBeat);
    listenRef.current = { token, notes, t0: perf() + 50, msPerBeat: 60000 / bpm, startBeat, frame: EMPTY, frameKey: '' };
    setView({ ...IDLE_VIEW, status: 'listening', mode: cfg.mode });
    // Lights show the notes as written (listenRef); only the sound moves with Transpose.
    void services.audio.playNotes(notes, bpm, { backing, transpose: cfg.transpose }).then(() => {
      if (listenRef.current?.token !== token) return;
      listenRef.current = null;
      services.lights?.clear();
      if (mounted.current) setView(v => ({ ...v, status: 'idle', frame: EMPTY }));
    });
  }, [services, unlockAudio]);

  const stopListening = useCallback(() => {
    if (!listenRef.current) return;
    listenRef.current = null;
    services.audio.stopAll();
    services.lights?.clear();
    setView(v => ({ ...v, status: 'idle', frame: EMPTY }));
  }, [services]);

  const clearResult = useCallback(() => setResult(null), []);

  const lyricBeat = useCallback((): number | null => {
    const l = listenRef.current;
    if (l) return l.startBeat + (perf() - l.t0) / l.msPerBeat;
    const rt = rtRef.current;
    if (!rt || rt.stopping) return null;
    const engine = rt.engine;
    const len = engine.loopLengthBeats();
    if (rt.cfg.mode === 'wait') {
      const st = engine.getState();
      const step = rt.cfg.arrangement.steps[st.stepIndex];
      return step ? st.loops * len + step.startBeat : null;
    }
    const backing = rt.backing;
    if (!backing) return null;
    const songBeat = backing.currentBeat();
    if (songBeat < 0 || !(len > 0)) return songBeat; // the count-in
    // Which time round the loop: the engine's session beat, as syncToBacking finds it.
    const k = Math.max(0, Math.round((engine.msToBeat(perf()) - songBeat) / len));
    return songBeat + k * len;
  }, []);

  // ── Unmount: stop everything, keep what was played ──────────────────────

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (listenRef.current) {
        listenRef.current = null;
        services.audio.stopAll();
      }
      if (rtRef.current) void finalizeRef.current(true);
      services.lights?.clear();
    };
  }, [services]);

  return { view, result, start, stop, listen, stopListening, clearResult, lyricBeat };
}

/** True when the played notes are exactly the asked notes (order-insensitive, duplicates ignored). */
export function samePlayed(played: Midi[], asked: Midi[]): boolean {
  const a = new Set(played);
  const b = new Set(asked);
  if (a.size !== b.size) return false;
  for (const m of a) if (!b.has(m)) return false;
  return true;
}
