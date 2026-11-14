/**
 * Pure part of the backing track: turns an Arrangement + options into a sorted list of timed events
 * (in beats) for ONE pass of the song, plus the count-in. The scheduler (audioEngine) loops over it.
 *
 * Parts
 * - drums: the style's DrumPattern laid on every bar (cut to the chart's bar length); offbeat 8ths
 *   (x.5) are moved to x + style.swing so hats follow the swing feel. 'reference' and unknown style ids
 *   fall back to 'pulse'.
 * - click: metronome on every beat (accent on beat 1 of each bar).
 * - bass:
 *     · when the app plays the left hand (parts.accompaniment && hands === 'right') the bass doubles the
 *       LH line: the lowest LH note of every step, with that note's length;
 *     · otherwise one bass note per chord event = the lowest LH note starting inside the event
 *       (or the chord's bass/root when the event has no LH notes), re-struck at each bar line.
 *     Bass notes are moved down by octaves into MIDI 28–47 (E1–B2).
 * - accompaniment: accompanimentNotes(step, hands) — the hand the player is NOT practising (none when
 *   hands = 'both'). Notes are already swung by the arrangement.
 * - guide: playerNotes(step, hands), very quietly, so the player hears what they should play.
 * - countIn: one bar of clicks at beats -beatsPerBar … -1 (accent on the first).
 */
import { accompanimentNotes, drumPatternFor, getStyle, hasStyle, playerNotes } from '../core/patterns';
import type { Arrangement, DrumPattern, HandsMode, NoteEvent } from '../core/types';
import type { BackingOptions, DrumKind, Instrument } from './audioEngine';

export type NotePart = 'bass' | 'accompaniment' | 'guide';
export type DrumPart = 'drums' | 'click' | 'countIn';

export type TimelineEvent =
  | {
      type: 'note';
      part: NotePart;
      beat: number;
      beats: number;
      midi: number;
      velocity: number;
      instrument: Instrument;
      /** Extra gain multiplier (guide notes are very quiet). */
      gain: number;
    }
  | { type: 'drum'; part: DrumPart; beat: number; drum: DrumKind; velocity: number };

export interface BackingTimeline {
  /** Events of one pass, sorted by beat, all with 0 <= beat < totalBeats. */
  events: TimelineEvent[];
  /** Count-in clicks (negative beats), empty when countIn is false. */
  countIn: TimelineEvent[];
  totalBeats: number;
  beatsPerBar: number;
  /** Style whose drums are used (after the 'reference' / unknown → 'pulse' fallback). */
  drumStyleId: string;
}

/** Gain multiplier for guide notes ("very quietly"). */
export const GUIDE_GAIN = 0.22;
/** Lowest / highest MIDI note the bass part uses. */
export const BASS_LOW = 28;
export const BASS_HIGH = 47;

const EPS = 1e-6;

/** 'reference' (imported parts) and unknown style ids use the 'pulse' drums. */
export function resolveDrumStyleId(styleId: string): string {
  return styleId !== 'reference' && hasStyle(styleId) ? styleId : 'pulse';
}

/** Move an offbeat 8th (x.5) to x + swing; other positions unchanged. */
export function swingPosition(x: number, swing: number): number {
  const whole = Math.floor(x + 1e-9);
  return Math.abs(x - whole - 0.5) < 1e-9 ? whole + swing : x;
}

/** Fold a note into the bass register (BASS_LOW–BASS_HIGH) by octaves. */
export function bassRegister(midi: number): number {
  let m = Math.round(midi);
  while (m > BASS_HIGH) m -= 12;
  while (m < BASS_LOW) m += 12;
  return m;
}

/** The style's drum hits for one bar of `beatsPerBar`, with swing applied to offbeat 8ths. */
export function swungDrumPattern(styleId: string, beatsPerBar: number): DrumPattern {
  const id = resolveDrumStyleId(styleId);
  const swing = getStyle(id).swing;
  const raw = drumPatternFor(id, beatsPerBar);
  const sw = (xs: number[]): number[] => xs.map((x) => swingPosition(x, swing)).filter((x) => x < beatsPerBar - EPS);
  const out: DrumPattern = { kick: sw(raw.kick), snare: sw(raw.snare), hat: sw(raw.hat) };
  if (raw.rim) out.rim = sw(raw.rim);
  return out;
}

/**
 * The drum(s) of a style that hit at a position within the bar (used for the soft "groove hit" in wait
 * mode). Kick and snare win over hat; when nothing in the pattern lands there, a hat.
 */
export function grooveHitAt(styleId: string, beat: number, beatsPerBar: number): DrumKind[] {
  const bpb = beatsPerBar > 0 ? beatsPerBar : 4;
  const inBar = ((beat % bpb) + bpb) % bpb;
  const p = swungDrumPattern(styleId, bpb);
  const near = (xs: number[] | undefined): boolean => (xs ?? []).some((x) => Math.abs(x - inBar) < 0.03);
  const out: DrumKind[] = [];
  if (near(p.kick)) out.push('kick');
  if (near(p.snare)) out.push('snare');
  if (out.length === 0) out.push(near(p.rim) && !near(p.hat) ? 'rim' : 'hat');
  return out;
}

function drumVelocity(kind: DrumKind, posInBar: number): number {
  const onBeat = Math.abs(posInBar - Math.round(posInBar)) < 1e-6;
  switch (kind) {
    case 'kick':
      return posInBar < EPS ? 104 : 92;
    case 'snare':
      return 86;
    case 'hat':
      return onBeat ? 60 : 44;
    case 'rim':
      return 72;
    default:
      return 90;
  }
}

function lowest(notes: NoteEvent[]): NoteEvent | undefined {
  let best: NoteEvent | undefined;
  for (const n of notes) if (!best || n.midi < best.midi) best = n;
  return best;
}

type TimelineOptions = Pick<BackingOptions, 'arrangement' | 'hands' | 'parts' | 'styleId' | 'countIn'>;

export function buildBackingTimeline(opts: TimelineOptions): BackingTimeline {
  const arr: Arrangement = opts.arrangement;
  const chart = arr.chart;
  const bpb = chart.beatsPerBar > 0 ? chart.beatsPerBar : 4;
  const total = Math.max(0, Number.isFinite(arr.totalBeats) && arr.totalBeats > 0 ? arr.totalBeats : chart.totalBeats || 0);
  const hands: HandsMode = opts.hands;
  const parts = opts.parts;
  const drumStyleId = resolveDrumStyleId(opts.styleId);
  const events: TimelineEvent[] = [];

  // Drums.
  if (parts.drums && total > 0) {
    const p = swungDrumPattern(drumStyleId, bpb);
    const kinds: [DrumKind, number[] | undefined][] = [['kick', p.kick], ['snare', p.snare], ['hat', p.hat], ['rim', p.rim]];
    for (let bar = 0; bar * bpb < total - EPS; bar++) {
      const base = bar * bpb;
      for (const [drum, hits] of kinds) {
        for (const off of hits ?? []) {
          const beat = base + off;
          if (beat < total - EPS) events.push({ type: 'drum', part: 'drums', beat, drum, velocity: drumVelocity(drum, off) });
        }
      }
    }
  }

  // Metronome click.
  if (parts.click) {
    for (let b = 0; b < total - EPS; b++) {
      events.push({ type: 'drum', part: 'click', beat: b, drum: b % bpb === 0 ? 'clickAccent' : 'click', velocity: 100 });
    }
  }

  const appPlaysLeft = parts.accompaniment && hands === 'right';

  // Accompaniment + guide.
  for (const step of arr.steps) {
    if (parts.accompaniment) {
      for (const n of accompanimentNotes(step, hands)) {
        events.push({ type: 'note', part: 'accompaniment', beat: n.startBeat, beats: n.beats, midi: n.midi, velocity: n.velocity, instrument: 'piano', gain: 1 });
      }
    }
    if (parts.guide) {
      for (const n of playerNotes(step, hands)) {
        events.push({ type: 'note', part: 'guide', beat: n.startBeat, beats: n.beats, midi: n.midi, velocity: n.velocity, instrument: 'piano', gain: GUIDE_GAIN });
      }
    }
  }

  // Bass.
  if (parts.bass) {
    if (appPlaysLeft) {
      for (const step of arr.steps) {
        const n = lowest(step.notes.filter((x) => x.hand === 'L'));
        if (n) events.push({ type: 'note', part: 'bass', beat: n.startBeat, beats: n.beats, midi: bassRegister(n.midi), velocity: Math.min(127, n.velocity + 6), instrument: 'bass', gain: 1 });
      }
    } else {
      const lhNotes = arr.notes.filter((n) => n.hand === 'L');
      for (const ev of chart.events) {
        const start = ev.startBeat;
        const end = Math.min(ev.startBeat + ev.beats, total);
        if (end - start < EPS) continue;
        const inside = lhNotes.filter((n) => n.startBeat >= start - 0.05 && n.startBeat < end - EPS);
        const low = lowest(inside);
        const pcBass = ev.chord.bass ?? ev.chord.root;
        const midi = bassRegister(low ? low.midi : 36 + (((pcBass % 12) + 12) % 12));
        // One note per bar the event covers (re-struck on each bar line), a hair short for a clean re-strike.
        let t = start;
        let first = true;
        while (t < end - EPS) {
          const nextBar = (Math.floor(t / bpb + EPS) + 1) * bpb;
          const pieceEnd = Math.min(end, nextBar);
          const beats = Math.max(0.1, pieceEnd - t - 0.05);
          events.push({ type: 'note', part: 'bass', beat: t, beats, midi, velocity: first ? 92 : 80, instrument: 'bass', gain: 1 });
          first = false;
          t = pieceEnd;
        }
      }
    }
  }

  const inPass = events.filter((e) => e.beat >= -EPS && e.beat < total - EPS);
  inPass.sort((a, b) => a.beat - b.beat);

  const countIn: TimelineEvent[] = [];
  if (opts.countIn !== false) {
    for (let i = 0; i < bpb; i++) {
      countIn.push({ type: 'drum', part: 'countIn', beat: i - bpb, drum: i === 0 ? 'clickAccent' : 'click', velocity: 100 });
    }
  }

  return { events: inPass, countIn, totalBeats: total, beatsPerBar: bpb, drumStyleId };
}

/** Index of the first event with beat >= `beat` (events sorted by beat). */
export function lowerBound(events: TimelineEvent[], beat: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].beat < beat) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
