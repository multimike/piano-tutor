/**
 * Web Audio engine: a recorded grand piano (Salamander samples, pianoSamples.ts) with a synthesised piano
 * as its fallback / "Classic synth" choice, synthesised bass, pad, a singing lead, drums, metronome click,
 * scheduled backing tracks (lookahead scheduler), recording playback, celebration jingle.
 * Must not throw if AudioContext is unavailable (tests/SSR): becomes a silent no-op.
 *
 * Structure
 * - voices.ts           instrument / drum voice builders (pure Web Audio graph code)
 * - pianoSamples.ts     the recorded piano: sample table, level / velocity curves, loader (PianoSampleBank)
 * - room.ts             the synthesized room impulse response of the reverb send
 * - backingTimeline.ts  arrangement + options → timed events of one pass (pure, unit-tested)
 * - backingScheduler.ts lookahead scheduler (25 ms timer, 0.12 s lookahead), looping, tempo changes
 * - tempoMap.ts         beat ↔ clock mapping that survives tempo changes
 *
 * - phraseScheduler.ts  lookahead scheduler for playNotes / playRecording (only near-future notes
 *                       become voices, so long recordings neither jank nor trip the polyphony cap)
 *
 * Signal flow: notes/live/backing buses → mix → gentle compressor → master gain → destination, plus a
 * room send in parallel (the dry path is untouched, so it adds no latency): notes + live → -21 dB,
 * backing → -25 dB (a little drier, so drums and bass don't wash over the learner's piano) → one
 * ConvolverNode (room.ts IR, RT60 ≈ 1.2 s) → mix.
 * Piano sound: the recorded grand loads (≈ 1.1 MB, once, then from the browser cache) when the graph is
 * first built — the first user gesture or sound; until a key's recording is decoded, or if it fails, that
 * key plays the synth piano.
 * Polyphony is capped at MAX_VOICES; when the cap is hit a fading release tail is stolen first, else the
 * oldest voice that has already started (quick fade). The learner's own monitored notes (noteOn) are spared while anything else can go:
 * their part must stay the clearest thing. Voices scheduled for the future are never stolen before
 * sounding unless nothing else can be.
 * The AudioContext is created lazily (first resume() or first sound).
 *
 * Autoplay: a context created outside a user gesture (e.g. by a Web MIDI note while monitoring) starts
 * 'suspended' with a frozen clock. One-shot sounds (live notes, playNote, drums, pads, phrases, wait-mode
 * accompaniment) made while it is suspended and no gesture is active are dropped instead of queued, so
 * they can't all burst out together when it resumes. The first pointer/key gesture anywhere on the page
 * resumes it.
 *
 * Without an AudioContext every sound method is a no-op; promises from playNotes/playRecording still
 * resolve after the music's duration, and startBacking still runs on the performance.now() clock
 * (onBeat/onEnd fire, currentBeat/beatToPerfMs work), so practice screens work silently.
 */
import { accompanimentNotes, getStyle } from '../core/patterns';
import type { Arrangement, HandsMode, NoteEvent, PianoSound, Recording, Step, TrackSound } from '../core/types';
import { BackingRun, type BackingSink, type ScheduledSound } from './backingScheduler';
import { buildBackingTimeline, grooveHitAt, resolveDrumStyleId, restGains } from './backingTimeline';
import { PhraseRun, type PhraseNote } from './phraseScheduler';
import { safeBpm } from './tempoMap';
import { PianoSampleBank, type PianoSampleStatus } from './pianoSamples';
import { dbToGain, makeRoomImpulseBuffer, ROOM_SEND_BACKING_DB, ROOM_SEND_PIANO_DB } from './room';
import { drumVoice, instrumentVoice, makeNoiseBuffer, type NoteParams, type SynthKit, type Voice } from './voices';

/** 'voice' = the soft singing lead (an imported song's singer). Same set as TrackSound. */
export type Instrument = 'piano' | 'bass' | 'pad' | 'voice';

/** How quickly a held pad fades when the chord changes (seconds). */
export const PAD_CHANGE_FADE_SEC = 0.12;
export type DrumKind = 'kick' | 'snare' | 'hat' | 'rim' | 'click' | 'clickAccent';

export interface BackingOptions {
  arrangement: Arrangement;
  bpm: number;
  hands: HandsMode;
  /** Which parts the app plays. `accompaniment` = the hand(s) the player is NOT practising. */
  parts: {
    drums: boolean;
    bass: boolean;
    accompaniment: boolean;
    guide: boolean;
    click: boolean;
    /** The notes an imported part's level leaves out (arrangement.backingNotes). Default on. */
    rest?: boolean;
  };
  /** Drum pattern style id (core/patterns getStyle(id).drums); 'reference' falls back to 'pulse'. */
  styleId: string;
  loop: boolean;
  /**
   * One bar of count-in clicks before beat 0. Default true. Track notes at negative beats (a carol
   * tune's pickup) are sung with it; without a count-in they are left out unless `leadIn` is set.
   */
  countIn?: boolean;
  /**
   * Without a count-in: still play the tracks' pickup (notes at negative beats) as a short lead-in,
   * starting on the whole beat at or before its first note. Used by the Library's Listen preview.
   */
  leadIn?: boolean;
  /**
   * Imported tracks heard with the backing (play-along only): 'band' = the file's backing tracks,
   * 'singer' = its vocal line. Notes are in song beats (same grid as the arrangement), so they follow
   * setBpm. `gain` 0–1 is the learner's mix level (0 = off). See backingTimeline.ts.
   */
  tracks?: BackingTrackPart[];
  /**
   * Level multipliers on top of the normal balance (default 1): `piano` = the app's piano part
   * (accompaniment, guide, rest), `singer` = the singer / a carol's hummed tune. The Library's Listen
   * uses them to bring the tune forward: in practice the learner's own piano leads, in a preview nobody
   * plays, so the tune would otherwise sit under the chords.
   */
  levels?: { piano?: number; singer?: number };
  /**
   * Transpose (semitones, default 0): every pitched note of this backing sounds this much higher
   * (negative = lower). Drums and clicks are untouched. Sound only: the timeline, the lights and the
   * scoring keep the written notes (Practice's Transpose, the Library's Listen).
   */
  transpose?: number;
  /** Called (on the main thread, approximately on time) at each beat with the current beat number. */
  onBeat?: (beat: number) => void;
  onEnd?: () => void;
}

/** One imported track for startBacking (see BackingOptions.tracks). */
export interface BackingTrackPart {
  part: 'band' | 'singer';
  sound: TrackSound;
  /** 0–1 mix level; <= 0 = silent (no events). */
  gain: number;
  notes: NoteEvent[];
}

export interface BackingHandle {
  stop(): void;
  /** Current position in beats (can be negative during count-in). */
  currentBeat(): number;
  setBpm(bpm: number): void;
  /** AudioContext time (s) → performance.now() offset helper for scoring. Beat → performance.now() ms. */
  beatToPerfMs(beat: number): number;
}

/**
 * Maximum simultaneous voices (oldest is stolen beyond this). 64 leaves room for an imported band
 * (sustained pads) + singer + drums + the learner's chords without stealing; each voice is only a few
 * oscillators, so this stays light.
 */
export const MAX_VOICES = 64;
/** Small delay before "play now" phrases so the first note is not clipped. */
const PHRASE_LEAD_SEC = 0.05;
const DEFAULT_MASTER = 0.8;

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

function audioContextCtor(): AudioContextCtor | undefined {
  const g = globalThis as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext;
}

function perfNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Wait mode can pause for a long time on the next step: a note's ring is capped so it doesn't drone. */
const WAIT_RING_MAX_SEC = 4;
function ringSec(beats: number, spb: number): number {
  return Math.min(Math.max(0.1, (Number.isFinite(beats) ? beats : 0) * spb), WAIT_RING_MAX_SEC);
}

/** navigator.userActivation.isActive, or undefined when the browser doesn't expose it. */
function userActivationActive(): boolean | undefined {
  const nav = (globalThis as { navigator?: { userActivation?: { isActive?: unknown } } }).navigator;
  const active = nav?.userActivation?.isActive;
  return typeof active === 'boolean' ? active : undefined;
}

type GestureTarget = {
  addEventListener(type: string, listener: () => void, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: () => void, options?: EventListenerOptions): void;
};

const GESTURE_EVENTS = ['pointerdown', 'keydown', 'touchend'] as const;

/**
 * Resume a suspended context on the first user gesture anywhere on the page (capture phase, so it runs
 * before any screen handler), then stop listening. Without it, a context first created by a MIDI note
 * would stay silent on screens that never call resume().
 */
function armGestureUnlock(ctx: AudioContext): void {
  const g = globalThis as Partial<GestureTarget>;
  if (typeof g.addEventListener !== 'function' || typeof g.removeEventListener !== 'function') return;
  const target = g as GestureTarget;
  const opts = { capture: true, passive: true };
  const disarm = (): void => {
    for (const type of GESTURE_EVENTS) target.removeEventListener(type, unlock, opts);
  };
  function unlock(): void {
    if (ctx.state === 'running' || ctx.state === 'closed') {
      disarm();
      return;
    }
    void ctx.resume().then(
      () => {
        if (ctx.state === 'running') disarm();
      },
      () => undefined,
    );
  }
  for (const type of GESTURE_EVENTS) target.addEventListener(type, unlock, opts);
}

/** A transpose as whole semitones (non-numbers = 0), within two octaves either way. */
function semitoneShift(x: number | undefined): number {
  if (typeof x !== 'number' || !Number.isFinite(x)) return 0;
  return Math.max(-24, Math.min(24, Math.round(x)));
}

interface Graph {
  ctx: AudioContext;
  kit: SynthKit;
  master: GainNode;
  mix: GainNode;
  notesBus: GainNode;
  liveBus: GainNode;
  backingBus: GainNode;
}

interface Pending {
  timer: ReturnType<typeof setTimeout>;
  resolve: () => void;
}

export class AudioEngine {
  private graph: Graph | null = null;
  private failed = false;
  private masterVolume = DEFAULT_MASTER;
  private backingVolume = 1;
  private voices: Voice[] = [];
  /** Live monitored notes by the key PLAYED (written), whatever pitch they sound at (see setLiveTranspose). */
  private readonly live = new Map<number, Voice>();
  /** Semitones the live monitored piano (noteOn) sounds above the keys played (Practice's Transpose). */
  private liveTranspose = 0;
  private readonly backings = new Set<BackingRun>();
  private readonly pending = new Set<Pending>();
  /** Held chord sounds — playPad and wait-mode accompaniment — so releasePad can fade them on a chord change. */
  private readonly padVoices = new Set<Voice>();
  /** Wait mode: the current step's backing notes (Step.backing), so the next step drops those not yet sounded. */
  private readonly stepBacking = new Set<Voice>();
  /** Voices started by playNotes/playRecording (so stopPhrases can silence only those). */
  private readonly phraseVoices = new Set<Voice>();
  /** Running phrase schedulers (playNotes/playRecording). */
  private readonly phraseRuns = new Set<PhraseRun>();

  private pianoSound: PianoSound = 'recorded';
  private readonly pianoSamples: PianoSampleBank;

  /**
   * Cheap: the AudioContext is created lazily on first use. `pianoSamples` replaces the recorded
   * piano's sample bank (tests inject decoded buffers through it).
   */
  constructor(opts?: { pianoSamples?: PianoSampleBank }) {
    this.pianoSamples = opts?.pianoSamples ?? new PianoSampleBank();
  }

  /**
   * Which piano sound to play. 'recorded' starts loading the samples if the audio graph already exists
   * (otherwise they load when it is built); notes already sounding keep their sound.
   */
  setPianoSound(sound: PianoSound): void {
    if (sound !== 'recorded' && sound !== 'synth') return;
    this.pianoSound = sound;
    const g = this.graph;
    if (g) this.applyPianoSound(g);
  }

  getPianoSound(): PianoSound {
    return this.pianoSound;
  }

  /** Loading state of the recorded piano ('idle' until the audio graph is first built). */
  pianoSampleStatus(): PianoSampleStatus {
    return this.pianoSamples.status();
  }

  /** Subscribe to pianoSampleStatus changes; returns the unsubscribe function. */
  onPianoSampleStatus(cb: (s: PianoSampleStatus) => void): () => void {
    return this.pianoSamples.subscribe(cb);
  }

  /** Must be called from a user gesture before sound plays. */
  async resume(): Promise<void> {
    const g = this.ensure();
    if (!g || g.ctx.state === 'running') return;
    try {
      await g.ctx.resume();
    } catch {
      /* autoplay policy: will work after the next user gesture */
    }
  }

  isAvailable(): boolean {
    return !this.failed && audioContextCtor() !== undefined;
  }

  /** 0–1. */
  setMasterVolume(v: number): void {
    if (!Number.isFinite(v)) return;
    this.masterVolume = clamp01(v);
    const g = this.graph;
    if (g) g.master.gain.setTargetAtTime(this.masterVolume, g.ctx.currentTime, 0.02);
  }

  /** 0–1: level of backing tracks and wait-mode accompaniment (ProfileSettings.backingVolume). */
  setBackingVolume(v: number): void {
    if (!Number.isFinite(v)) return;
    this.backingVolume = clamp01(v);
    const g = this.graph;
    if (g) g.backingBus.gain.setTargetAtTime(this.backingVolume, g.ctx.currentTime, 0.02);
  }

  /** One-shot note. `when` in AudioContext seconds (default now). */
  playNote(midi: number, velocity: number, durSec: number, opts?: { when?: number; instrument?: Instrument }): void {
    const g = this.ensure();
    if (!g || !this.canSound(g)) return;
    this.sound(g, g.notesBus, opts?.instrument ?? 'piano', {
      midi,
      velocity,
      when: opts?.when ?? g.ctx.currentTime,
      durSec: Number.isFinite(durSec) ? Math.max(0.02, durSec) : 0.5,
    });
  }

  /**
   * Transpose for live monitoring (noteOn) only: each key played sounds `semitones` higher (negative =
   * lower). Practice sets it while a song with a Transpose is open and puts it back to 0 when it leaves.
   * Notes already held keep their pitch and still stop on their noteOff (the live map is keyed by the
   * key played, not the pitch heard). Every other sound takes its own per-call `transpose`.
   */
  setLiveTranspose(semitones: number): void {
    this.liveTranspose = semitoneShift(semitones);
  }

  /** The live monitoring transpose (see setLiveTranspose). */
  getLiveTranspose(): number {
    return this.liveTranspose;
  }

  /** Live monitoring for virtual inputs. Velocity 0 is treated as note-off (MIDI convention). */
  noteOn(midi: number, velocity: number): void {
    if (velocity <= 0) {
      this.noteOff(midi);
      return;
    }
    const g = this.ensure();
    if (!g || !this.canSound(g)) return;
    const key = Math.round(midi);
    const prev = this.live.get(key);
    if (prev) {
      prev.release(g.ctx.currentTime);
      this.live.delete(key);
    }
    const v = this.sound(g, g.liveBus, 'piano', { midi: key + this.liveTranspose, velocity, when: g.ctx.currentTime });
    if (v) this.live.set(key, v);
  }

  noteOff(midi: number): void {
    const key = Math.round(midi);
    const v = this.live.get(key);
    if (!v) return;
    this.live.delete(key);
    const g = this.graph;
    if (g) v.release(g.ctx.currentTime);
  }

  playDrum(kind: DrumKind, when?: number, velocity = 100): void {
    const g = this.ensure();
    if (!g || !this.canSound(g)) return;
    this.drum(g, g.notesBus, kind, when ?? g.ctx.currentTime, velocity);
  }

  /**
   * Play a list of notes (beats) at bpm, e.g. memory-game phrases or "listen first". Resolves when done.
   * The phrase starts right away: times are taken relative to the earliest note (a leading rest is
   * not waited out). Resolves early if stopAll() is called.
   *
   * `backing`: notes heard softly with them on the same clock (restGains), e.g. the rest of an imported
   * part that the level leaves out, so a "listen" sounds like the whole song with the learner's part on top.
   * `transpose`: semitones every note sounds above its written pitch (the notes themselves are untouched).
   */
  playNotes(notes: NoteEvent[], bpm: number, opts?: { instrument?: Instrument; backing?: NoteEvent[]; transpose?: number }): Promise<void> {
    const valid = notes.filter((n) => Number.isFinite(n.startBeat));
    if (valid.length === 0) return Promise.resolve();
    const quiet = (opts?.backing ?? []).filter((n) => Number.isFinite(n.startBeat));
    const spb = 60 / safeBpm(bpm);
    const lenOf = (n: NoteEvent): number => Math.max(0, Number.isFinite(n.beats) ? n.beats : 0);
    let start = Infinity;
    let end = -Infinity;
    for (const n of [...valid, ...quiet]) {
      start = Math.min(start, n.startBeat);
      end = Math.max(end, n.startBeat + lenOf(n));
    }
    const t = semitoneShift(opts?.transpose);
    const toPhrase = (n: NoteEvent, gain?: number): PhraseNote & { gain?: number } => ({
      offset: (n.startBeat - start) * spb,
      midi: n.midi + t,
      velocity: n.velocity,
      durSec: Math.max(0.05, lenOf(n) * spb),
      gain,
    });
    const gains = restGains(quiet.map((n) => ({ beat: n.startBeat, beats: lenOf(n) })));
    this.startPhrase([...valid.map((n) => toPhrase(n)), ...quiet.map((n, i) => toPhrase(n, gains[i]))], opts?.instrument ?? 'piano');
    return this.wait(((end - start) * spb + PHRASE_LEAD_SEC) * 1000);
  }

  /**
   * Wait mode: when a step is completed, play the app's part of that step + a soft groove hit.
   * `beatsPerBar` is the bar length of the chart being played (arrangement.chart.beatsPerBar), so the
   * groove hit lands where the play-along backing would put it (e.g. an imported 3/4 piece uses the
   * 'pulse' drums but 3-beat bars). Defaults to the drum style's own bar length.
   *
   * An imported part's step also brings `step.backing` (the notes its level leaves out, up to the next
   * step): each is played (note.startBeat − step.startBeat) beats later at `bpm`, so the left hand
   * between two of the learner's chords arrives in rhythm, quieter than the learner (restGains). The
   * last step also carries any intro before the learner's first note, already moved to the next pass
   * (midiFile assignStepBacking), so it follows at its real distance instead of piling onto step 0. They
   * are held like the pad (releasePad fades them), and any of them still waiting to sound when the
   * next step is played are dropped — the learner moved on, and a late note would land in the wrong place.
   * `opts.transpose`: semitones every note sounds above its written pitch (the groove hit is a drum).
   */
  playStepAccompaniment(step: Step, hands: HandsMode, bpm: number, styleId: string, beatsPerBar?: number, opts?: { transpose?: number }): void {
    const g = this.ensure();
    if (!g || !this.canSound(g)) return;
    const tr = semitoneShift(opts?.transpose);
    const spb = 60 / safeBpm(bpm);
    const now = g.ctx.currentTime;
    const t = now + 0.005;
    for (const v of this.stepBacking) if (v.start > now) v.kill(now);
    this.stepBacking.clear();
    const held = (v: Voice | null): Voice | null => {
      // Held like the pad: faded by releasePad() when the learner moves to the next chord.
      if (v) {
        this.padVoices.add(v);
        v.onEnded(() => this.padVoices.delete(v));
      }
      return v;
    };
    for (const n of accompanimentNotes(step, hands)) {
      held(this.sound(g, g.backingBus, 'piano', { midi: n.midi + tr, velocity: n.velocity, when: t, durSec: ringSec(n.beats, spb) }));
    }
    const backing = (step.backing ?? []).filter((n) => Number.isFinite(n.startBeat) && Number.isFinite(n.midi));
    const offsets = backing.map((n) => Math.max(0, n.startBeat - step.startBeat));
    const gains = restGains(backing.map((n, i) => ({ beat: offsets[i], beats: Number.isFinite(n.beats) ? Math.max(0, n.beats) : 0 })));
    backing.forEach((n, i) => {
      const v = held(this.sound(g, g.backingBus, 'piano', { midi: n.midi + tr, velocity: n.velocity, when: t + offsets[i] * spb, durSec: ringSec(n.beats, spb), gain: gains[i] }));
      if (v) {
        this.stepBacking.add(v);
        v.onEnded(() => this.stepBacking.delete(v));
      }
    });
    const drumStyle = resolveDrumStyleId(styleId);
    const bpb = beatsPerBar !== undefined && Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : getStyle(drumStyle).beatsPerBar;
    for (const kind of grooveHitAt(drumStyle, step.startBeat, bpb)) {
      this.drum(g, g.backingBus, kind, t, kind === 'hat' ? 55 : 50);
    }
  }

  /**
   * Sustained pad of a chord (pitch classes voiced around C3–C4) for colour lab / improvise loops.
   * Each pitch class sounds once, at MIDI 48 + pc (C3–B3), with the first pc (the root) doubled an
   * octave below for body. (This doc comment sat above startBacking in the original stub; the pad is
   * provided as its own method.)
   * `opts.transpose` moves the whole voicing by semitones (the final notes, not the pitch classes, so the
   * voicing keeps its shape).
   */
  playPad(pitchClasses: number[], durSec: number, opts?: { when?: number; velocity?: number; transpose?: number }): void {
    const g = this.ensure();
    if (!g || !this.canSound(g)) return;
    const pcs = [...new Set(pitchClasses.filter(Number.isFinite).map((p) => ((Math.round(p) % 12) + 12) % 12))];
    if (pcs.length === 0) return;
    const when = opts?.when ?? g.ctx.currentTime;
    const dur = Number.isFinite(durSec) ? Math.max(0.2, durSec) : 2;
    const vel = opts?.velocity ?? 70;
    const tr = semitoneShift(opts?.transpose);
    const midis = [36 + pcs[0], ...pcs.map((p) => 48 + p)].map((m) => m + tr);
    for (const m of midis) {
      const v = this.sound(g, g.backingBus, 'pad', { midi: m, velocity: vel, when, durSec: dur });
      if (v) {
        this.padVoices.add(v);
        v.onEnded(() => this.padVoices.delete(v));
      }
    }
  }

  /**
   * Fade out every pad that is still sounding (≈ `fadeSec`), e.g. when the learner moves to the next
   * chord in wait mode — otherwise the old chord's pad rings on under the new one and they clash.
   */
  releasePad(fadeSec = PAD_CHANGE_FADE_SEC): void {
    const g = this.graph;
    if (!g || this.padVoices.size === 0) { this.padVoices.clear(); return; }
    const now = g.ctx.currentTime;
    const tau = Math.max(0.005, fadeSec / 3); // setTargetAtTime: ~95 % gone after 3 τ
    for (const v of this.padVoices) v.release(now, tau);
    this.padVoices.clear();
    this.stepBacking.clear();
  }

  /**
   * Start a backing track (drums, bass, accompaniment, guide, click, imported band / singer) — see
   * backingTimeline.ts. Every note event goes to the backing bus with its own instrument and gain.
   */
  startBacking(opts: BackingOptions): BackingHandle {
    const tl = buildBackingTimeline(opts);
    const g = this.ensure();
    const tr = semitoneShift(opts.transpose);
    let sink: BackingSink;
    if (g) {
      if (g.ctx.state !== 'running') void g.ctx.resume().catch(() => undefined);
      // Fallback clock mapping (no getOutputTimestamp): capture both clocks now.
      const latencyMs = ((g.ctx.outputLatency || 0) + (g.ctx.baseLatency || 0)) * 1000;
      const offsetMs = perfNow() - g.ctx.currentTime * 1000 + latencyMs;
      sink = {
        clock: () => g.ctx.currentTime,
        perfNow,
        toPerfMs: (t) => this.audioTimeToPerfMs(t, offsetMs),
        play: (e, when, spb): ScheduledSound | null => {
          if (e.type === 'drum') {
            // Clicks go to the main bus so they stay audible when the backing is turned down.
            const bus = e.part === 'drums' ? g.backingBus : g.notesBus;
            return this.drum(g, bus, e.drum, when, e.velocity);
          }
          return this.sound(g, g.backingBus, e.instrument, { midi: e.midi + tr, velocity: e.velocity, when, durSec: Math.max(0.05, e.beats * spb), gain: e.gain });
        },
      };
    } else {
      sink = { clock: () => perfNow() / 1000, perfNow, toPerfMs: (t) => t * 1000, play: () => null };
    }
    const run = new BackingRun(sink, tl, {
      bpm: opts.bpm,
      loop: opts.loop,
      onBeat: opts.onBeat,
      onEnd: opts.onEnd,
      onStop: () => this.backings.delete(run),
    });
    this.backings.add(run);
    run.start();
    return run;
  }

  /**
   * Play back a recording. Note times are taken relative to the earliest note (works for both
   * session-relative and absolute performance.now() timestamps). Resolves when done (or on stopAll).
   * `opts.transpose`: semitones it sounds above the keys recorded (the recording keeps what was played).
   */
  playRecording(rec: Recording, opts?: { transpose?: number }): Promise<void> {
    const notes = rec.notes.filter((n) => Number.isFinite(n.startMs));
    if (notes.length === 0) return Promise.resolve();
    // A loop, not Math.min(...spread): recordings can hold more notes than the call stack takes args.
    let start = Infinity;
    let end = -Infinity;
    for (const n of notes) {
      const dur = Number.isFinite(n.durMs) ? Math.max(0, n.durMs) : 0;
      start = Math.min(start, n.startMs);
      end = Math.max(end, n.startMs + dur);
    }
    const tr = semitoneShift(opts?.transpose);
    this.startPhrase(
      notes.map((n) => ({
        offset: (n.startMs - start) / 1000,
        midi: n.midi + tr,
        velocity: n.velocity,
        durSec: Math.max(0.05, (Number.isFinite(n.durMs) ? n.durMs : 0) / 1000),
      })),
      'piano',
    );
    return this.wait(end - start + PHRASE_LEAD_SEC * 1000);
  }

  /** Stop backings, silence every voice and resolve pending playNotes/playRecording promises. */
  stopAll(): void {
    for (const run of [...this.backings]) run.stop();
    this.backings.clear();
    this.stopPhraseRuns();
    const g = this.graph;
    if (g) {
      const now = g.ctx.currentTime;
      for (const v of [...this.voices]) v.kill(now);
    }
    this.voices = [];
    this.live.clear();
    this.phraseVoices.clear();
    this.padVoices.clear();
    this.stepBacking.clear();
    this.resolvePending();
  }

  /**
   * Stop only the phrases started by playNotes/playRecording and resolve their promises. Backing
   * tracks and live monitored notes keep sounding (e.g. a memory-game "I've got it" skip).
   */
  stopPhrases(): void {
    this.stopPhraseRuns();
    const g = this.graph;
    if (g) {
      const now = g.ctx.currentTime;
      for (const v of this.phraseVoices) v.kill(now);
    }
    if (this.phraseVoices.size) this.voices = this.voices.filter((v) => !this.phraseVoices.has(v));
    this.phraseVoices.clear();
    this.resolvePending();
  }

  /** A short, bright "well done" sparkle: rising C-major arpeggio into a ringing chord. */
  celebrate(): void {
    const g = this.ensure();
    if (!g || !this.canSound(g)) return;
    const t = g.ctx.currentTime + 0.02;
    const arp = [72, 76, 79, 84];
    arp.forEach((m, i) => {
      this.sound(g, g.notesBus, 'piano', { midi: m, velocity: 78 + i * 8, when: t + i * 0.07, durSec: 0.35 });
      this.drum(g, g.notesBus, 'hat', t + i * 0.07, 40);
    });
    const tc = t + arp.length * 0.07 + 0.02;
    for (const m of [72, 76, 79, 84, 88]) this.sound(g, g.notesBus, 'piano', { midi: m, velocity: 72, when: tc, durSec: 1.2 });
    for (const m of [48, 55, 64]) this.sound(g, g.notesBus, 'pad', { midi: m, velocity: 70, when: tc, durSec: 1.0 });
    this.drum(g, g.notesBus, 'rim', tc, 60);
  }

  /** AudioContext.currentTime or 0. */
  now(): number {
    return this.graph ? this.graph.ctx.currentTime : 0;
  }

  /**
   * AudioContext time (s) → performance.now() ms of when it is heard. Uses getOutputTimestamp when the
   * browser provides a usable one, else `fallbackOffsetMs` (perf − audio clock, captured by the caller),
   * else a mapping captured now. Without audio, the identity mapping t·1000.
   */
  audioTimeToPerfMs(t: number, fallbackOffsetMs?: number): number {
    const g = this.graph;
    if (!g) return t * 1000;
    const ctx = g.ctx;
    if (typeof ctx.getOutputTimestamp === 'function') {
      const ts = ctx.getOutputTimestamp();
      if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0 && ts.contextTime > 0) {
        return ts.performanceTime + (t - ts.contextTime) * 1000;
      }
    }
    const offset = fallbackOffsetMs ?? perfNow() - ctx.currentTime * 1000;
    return offset + t * 1000;
  }

  /** Number of voices currently tracked (for diagnostics/tests). */
  activeVoices(): number {
    return this.voices.length;
  }

  // ─── internals ──────────────────────────────────────────────────────────

  private ensure(): Graph | null {
    if (this.graph) return this.graph;
    if (this.failed) return null;
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor({ latencyHint: 'interactive' });
      const master = ctx.createGain();
      master.gain.value = this.masterVolume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 10;
      comp.ratio.value = 3;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      const mix = ctx.createGain();
      mix.gain.value = 0.8;
      const notesBus = ctx.createGain();
      const liveBus = ctx.createGain();
      const backingBus = ctx.createGain();
      backingBus.gain.value = this.backingVolume;
      notesBus.connect(mix);
      liveBus.connect(mix);
      backingBus.connect(mix);
      mix.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);
      this.connectRoom(ctx, mix, [notesBus, liveBus], backingBus);
      this.graph = { ctx, kit: { ctx, noise: makeNoiseBuffer(ctx) }, master, mix, notesBus, liveBus, backingBus };
      if (ctx.state !== 'running') armGestureUnlock(ctx);
      this.applyPianoSound(this.graph);
      return this.graph;
    } catch {
      this.failed = true;
      return null;
    }
  }

  /**
   * The room: a parallel send into one ConvolverNode, back into the mix (before the compressor, so the
   * room is part of the mix it evens out). The dry path is untouched. Skipped (dry only) where
   * ConvolverNode is missing or fails.
   */
  private connectRoom(ctx: AudioContext, mix: GainNode, pianoBuses: GainNode[], backingBus: GainNode): void {
    if (typeof ctx.createConvolver !== 'function') return;
    try {
      const room = ctx.createConvolver();
      room.normalize = false; // the IR is normalised to unit energy itself: the send gains are the wet levels
      room.buffer = makeRoomImpulseBuffer(ctx);
      const pianoSend = ctx.createGain();
      pianoSend.gain.value = dbToGain(ROOM_SEND_PIANO_DB);
      const backingSend = ctx.createGain();
      backingSend.gain.value = dbToGain(ROOM_SEND_BACKING_DB);
      for (const bus of pianoBuses) bus.connect(pianoSend);
      backingBus.connect(backingSend);
      pianoSend.connect(room);
      backingSend.connect(room);
      room.connect(mix);
    } catch {
      /* no room: the dry sound is complete on its own */
    }
  }

  /** Point the piano voice at the recorded samples (loading them if needed), or at the synth. */
  private applyPianoSound(g: Graph): void {
    if (this.pianoSound === 'recorded') {
      g.kit.pianoSamples = this.pianoSamples;
      void this.pianoSamples.load(g.ctx);
    } else {
      g.kit.pianoSamples = null;
    }
  }

  private sound(g: Graph, dest: AudioNode, instrument: Instrument, p: NoteParams): Voice | null {
    if (!Number.isFinite(p.midi) || !Number.isFinite(p.when) || !(p.velocity > 0)) return null;
    const params: NoteParams = { ...p, midi: Math.min(127, Math.max(0, p.midi)), velocity: Math.min(127, p.velocity) };
    try {
      return this.track(g, instrumentVoice(instrument, g.kit, dest, params));
    } catch {
      return null;
    }
  }

  private drum(g: Graph, dest: AudioNode, kind: DrumKind, when: number, velocity: number): Voice | null {
    if (!Number.isFinite(when) || !(velocity > 0)) return null;
    try {
      return this.track(g, drumVoice(kind, g.kit, dest, Math.max(when, g.ctx.currentTime), Math.min(127, velocity)));
    } catch {
      return null;
    }
  }

  /**
   * Register a voice, enforcing the polyphony cap. The victim is, in this order:
   * 1. a voice already in its release (a fading tail — a pad's tail lasts 2 s), the one released
   *    longest ago (the quietest);
   * 2. else the oldest started voice that is not a key the learner is holding (noteOn): a band note
   *    cut short is barely noticed, the player's own note vanishing under their finger is;
   * 3. else the oldest started voice.
   * So a long held note (the singer holding a note, a whole-bar pad) outlives the near-silent tails of
   * the notes that came after it. A voice still waiting to start is only stolen when every voice is in
   * the future, and then the one starting last (stealing the next one due would silence the note about
   * to play).
   */
  private track(g: Graph, v: Voice): Voice {
    const now = g.ctx.currentTime;
    if (this.voices.length >= MAX_VOICES) this.voices = this.voices.filter((x) => x.end > now);
    while (this.voices.length >= MAX_VOICES) {
      const held = new Set(this.live.values());
      let victimIdx = -1;
      // Pass 0: started and already releasing (earliest release first).
      for (let i = 0; i < this.voices.length; i++) {
        const x = this.voices[i];
        if (x.start > now || !(x.releaseAt <= now)) continue;
        if (victimIdx < 0 || x.releaseAt < this.voices[victimIdx].releaseAt) victimIdx = i;
      }
      // Pass 1: started, not held by the learner. Pass 2: any started voice.
      for (let pass = 1; pass < 3 && victimIdx < 0; pass++) {
        for (let i = 0; i < this.voices.length; i++) {
          const x = this.voices[i];
          if (x.start > now || (pass === 1 && held.has(x))) continue;
          if (victimIdx < 0 || x.start < this.voices[victimIdx].start) victimIdx = i;
        }
      }
      if (victimIdx < 0) {
        victimIdx = 0;
        for (let i = 1; i < this.voices.length; i++) if (this.voices[i].start > this.voices[victimIdx].start) victimIdx = i;
      }
      const [victim] = this.voices.splice(victimIdx, 1);
      victim.kill(now);
      for (const [k, lv] of this.live) if (lv === victim) this.live.delete(k);
    }
    this.voices.push(v);
    v.onEnded(() => {
      const i = this.voices.indexOf(v);
      if (i >= 0) this.voices.splice(i, 1);
      for (const [k, lv] of this.live) if (lv === v) this.live.delete(k);
    });
    return v;
  }

  private phrase(v: Voice | null): void {
    if (!v) return;
    this.phraseVoices.add(v);
    v.onEnded(() => this.phraseVoices.delete(v));
  }

  /** Schedule a phrase through the lookahead scheduler (silently skipped when nothing can sound). */
  /** `gain` (optional, per note) is passed through: PhraseRun hands the sink the same note objects. */
  private startPhrase(notes: (PhraseNote & { gain?: number })[], instrument: Instrument): void {
    const g = this.ensure();
    if (!g || !this.canSound(g)) return;
    const run = new PhraseRun(
      {
        clock: () => g.ctx.currentTime,
        play: (n: PhraseNote & { gain?: number }, when) => {
          this.phrase(this.sound(g, g.notesBus, instrument, { midi: n.midi, velocity: n.velocity, when, durSec: n.durSec, gain: n.gain }));
        },
      },
      notes,
      g.ctx.currentTime + PHRASE_LEAD_SEC,
      () => this.phraseRuns.delete(run),
    );
    this.phraseRuns.add(run);
    run.start();
  }

  private stopPhraseRuns(): void {
    for (const run of [...this.phraseRuns]) run.stop();
    this.phraseRuns.clear();
  }

  /**
   * Whether a one-shot sound made now will be heard now. A running context: yes. A suspended one
   * (created outside a user gesture) has a frozen clock, so anything scheduled on it would wait and
   * then play all at once on resume: drop the sound, unless a user gesture is active right now, in
   * which case resume and play (it starts within a few ms). Browsers without
   * navigator.userActivation keep the old behaviour (resume and play).
   */
  private canSound(g: Graph): boolean {
    const state = g.ctx.state;
    if (state === 'running') return true;
    if (state === 'closed') return false;
    if (userActivationActive() === false) return false;
    void g.ctx.resume().catch(() => undefined);
    return true;
  }

  private resolvePending(): void {
    for (const p of [...this.pending]) {
      clearTimeout(p.timer);
      p.resolve();
    }
    this.pending.clear();
  }

  private wait(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const p: Pending = {
        resolve,
        timer: setTimeout(() => {
          this.pending.delete(p);
          resolve();
        }, Math.max(0, ms)),
      };
      this.pending.add(p);
    });
  }
}
