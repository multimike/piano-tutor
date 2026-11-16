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
 *     Skipped while the rest of the part holds left-hand notes (restPlaysBass: the real bass is in it),
 *     and while an imported band track plays a bass (up to the bar where its last note ends, see
 *     bandBassEnd) — never doubled, and back on for the rest of the pass if the band's bass stops early.
 * - accompaniment: accompanimentNotes(step, hands) — the hand the player is NOT practising (none when
 *   hands = 'both'). Notes are already swung by the arrangement.
 * - guide: playerNotes(step, hands), very quietly, so the player hears what they should play.
 * - rest: an imported part's notes that the chosen level leaves out (arrangement.backingNotes), note for
 *   note on the piano, below the learner (restGains), so the song still sounds whole at level 1. On unless
 *   parts.rest is false. When they include left-hand notes the generated bass is left out (the real
 *   bass line is already there — see restPlaysBass).
 * - band / singer: an imported song's own tracks (BackingOptions.tracks), note for note: same beats,
 *   lengths and velocities, NOT swung or re-voiced, cut at the end of the pass. Each sounds on its
 *   track's instrument at the track's 0–1 mix level × at most BAND_GAIN / SINGER_GAIN, scaled down
 *   where many notes sound at once so the whole band (and the whole singer part) never adds up to more
 *   than its budget — see importedGains. They are only ever heard: nothing here lights keys or feeds
 *   scoring (the arrangement's steps are the learner's part alone).
 * - countIn: one bar of clicks at beats -beatsPerBar … -1 (accent on the first).
 * - pickup: imported / built-in tracks' notes at negative beats (a carol's tune starting before bar 1),
 *   played once before beat 0 — with the count-in when it is on, or, without one, as a short lead-in
 *   when `leadIn` asks for it (the Library preview); otherwise left out. The count-in clicks keep
 *   their beats either way. The pickup back into bar 1 on every loop is the track's own notes at the
 *   end of the pass (see core/carolTunes).
 */
import { accompanimentNotes, drumPatternFor, getStyle, hasStyle, playerNotes } from '../core/patterns';
import type { Arrangement, DrumPattern, HandsMode, NoteEvent } from '../core/types';
import { SUSTAIN_LEVEL } from './voices';
import type { BackingOptions, BackingTrackPart, DrumKind, Instrument } from './audioEngine';

export type NotePart = 'bass' | 'accompaniment' | 'guide' | 'rest' | 'band' | 'singer';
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
  /**
   * Track notes before beat 0 (negative beats, at most one bar early), played once before the first
   * pass: with the count-in, or as a lead-in (BackingOptions.leadIn). Empty otherwise.
   */
  pickup: TimelineEvent[];
  /** How many beats before beat 0 the run starts: a bar with a count-in, the lead-in's whole beats, else 0. */
  leadBeats: number;
  totalBeats: number;
  beatsPerBar: number;
  /** Style whose drums are used (after the 'reference' / unknown → 'pulse' fallback). */
  drumStyleId: string;
}

/** Gain multiplier for guide notes ("very quietly"). */
export const GUIDE_GAIN = 0.22;
/**
 * Most gain of one imported band / singer note (× the learner's 0–1 mix level): what a note gets when it
 * sounds alone. The singer sits a little higher because its synth voice is already soft (see voices.ts
 * singerVoice). Where notes overlap (chords, several band tracks) each is scaled down — see
 * importedGains — so a full band is no louder than a lone note.
 */
export const BAND_GAIN = 0.5;
export const SINGER_GAIN = 0.6;

/**
 * How loud one note of each sound is heard once its attack is over, per unit of gain (voices.ts
 * SUSTAIN_LEVEL). The bass counts half: at the same level a low note sounds far quieter than one in
 * the piano's middle register (equal-loudness), and counting it in full would leave the band thin.
 */
export function heardLevel(sound: Instrument): number {
  return sound === 'bass' ? SUSTAIN_LEVEL.bass * 0.5 : SUSTAIN_LEVEL[sound] ?? SUSTAIN_LEVEL.piano;
}

/** The learner's own monitored piano note after its attack: what the imported tracks stay under. */
export const PLAYER_LEVEL = SUSTAIN_LEVEL.piano;
/**
 * The most the whole band, and the whole singer part, may add up to at any moment at full mix (in
 * heardLevel units): one lone pad note and one lone sung note. Together they stay under PLAYER_LEVEL
 * (≈ 0.72 of it), so at any mix the player's part stays the loudest thing, however many band tracks
 * and chord notes the file has.
 */
export const BAND_BUDGET = BAND_GAIN * SUSTAIN_LEVEL.pad;
export const SINGER_BUDGET = SINGER_GAIN * SUSTAIN_LEVEL.voice;
/**
 * Most gain of one note of the rest of the part (what a lone note gets). Below the learner's own notes
 * (gain 1), so the part the learner plays stays on top.
 */
export const REST_GAIN = 0.6;
/**
 * The most the rest of the part may add up to at any moment (heardLevel units): under one of the
 * learner's notes (PLAYER_LEVEL), however many left-hand and inner notes sound together.
 */
export const REST_BUDGET = 0.9 * PLAYER_LEVEL;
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

type TimelineOptions = Pick<BackingOptions, 'arrangement' | 'hands' | 'parts' | 'styleId' | 'countIn' | 'tracks' | 'leadIn' | 'levels'>;

/** A BackingOptions.levels multiplier: absent or invalid = 1, clamped to 0–4. */
function levelOf(x: number | undefined): number {
  return x !== undefined && Number.isFinite(x) ? Math.min(4, Math.max(0, x)) : 1;
}

/** A track's effective mix level: clamped to 0–1, non-finite = 0 (off). */
function trackLevel(t: BackingTrackPart): number {
  return Number.isFinite(t.gain) ? Math.min(1, Math.max(0, t.gain)) : 0;
}

const isBandBass = (t: BackingTrackPart): boolean => t.part === 'band' && t.sound === 'bass' && trackLevel(t) > 0 && t.notes.length > 0;

/**
 * Whether an audible imported band track plays the bass, in which case the generated bass part is left
 * out while it plays (two bass lines, usually in different rhythms, would muddy the low end).
 */
export function bandPlaysBass(tracks: readonly BackingTrackPart[] | undefined): boolean {
  return (tracks ?? []).some(isBandBass);
}

/**
 * Where the band's own bass stops: the bar line at or after the end of the last note of an audible band
 * bass track (0 when there is none). The generated bass is left out before it and plays after it, so
 * a band bass that ends early (a bass part that drops out, or a band cut short at import) never leaves
 * the rest of the pass with no bass at all.
 */
export function bandBassEnd(tracks: readonly BackingTrackPart[] | undefined, beatsPerBar: number): number {
  const bpb = beatsPerBar > 0 ? beatsPerBar : 4;
  let end = 0;
  for (const t of tracks ?? []) {
    if (!isBandBass(t)) continue;
    for (const n of t.notes) {
      const e = n.startBeat + (Number.isFinite(n.beats) ? Math.max(0, n.beats) : 0);
      if (Number.isFinite(e) && e > end) end = e;
    }
  }
  return end > 0 ? Math.ceil(end / bpb - EPS) * bpb : 0;
}

/**
 * Gains for the rest of the part (notes the level leaves out, played on the piano): each note at most
 * REST_GAIN, shared out where several sound together so they never add up to more than REST_BUDGET.
 * Used by the play-along timeline and by wait mode (audioEngine.playStepAccompaniment) alike.
 */
export function restGains(notes: readonly { beat: number; beats: number }[]): number[] {
  const weight = heardLevel('piano');
  return importedGains(notes.map((n) => ({ beat: n.beat, beats: n.beats, weight, level: 1 })), REST_GAIN, REST_BUDGET);
}

/**
 * Whether the rest of the part (the notes the app plays for the learner) holds left-hand notes: then
 * the real bass line is in it, and a generated bass on top would double it.
 */
export function restPlaysBass(arr: Pick<Arrangement, 'backingNotes'>, parts: BackingOptions['parts']): boolean {
  return parts.rest !== false && (arr.backingNotes ?? []).some((n) => n.hand === 'L');
}

/**
 * Per-note gains for imported notes of ONE part (the band, or the singer), so their sum never goes over
 * `budget` (× the loudest level among them): each note gets level × min(cap, budget / load), where load
 * is the most the part's notes add up to (in heardLevel units) at any moment while that note sounds.
 * A lone note keeps `cap`; a 4-note chord on two pad tracks plus a bass shares the budget. Since every
 * note sounding at a moment has a load at least as large as that moment's sum, the sum of the scaled
 * notes is at most the budget at every moment.
 */
export function importedGains(
  notes: readonly { beat: number; beats: number; weight: number; level: number }[],
  cap: number,
  budget: number,
): number[] {
  const n = notes.length;
  if (n === 0) return [];
  // Breakpoints: every start and end; seg[k] = sum of weights sounding in [times[k], times[k+1]).
  const all: number[] = [];
  for (const x of notes) {
    all.push(x.beat);
    if (x.beats > EPS) all.push(x.beat + x.beats);
  }
  all.sort((a, b) => a - b);
  const times: number[] = [];
  for (const t of all) if (times.length === 0 || t !== times[times.length - 1]) times.push(t);
  const indexOf = (t: number): number => {
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const span = notes.map((x) => [indexOf(x.beat), x.beats > EPS ? indexOf(x.beat + x.beats) : -1] as const);
  const diff = new Float64Array(times.length + 1);
  notes.forEach((x, i) => {
    const [a, b] = span[i];
    if (b > a) {
      diff[a] += x.weight;
      diff[b] -= x.weight;
    }
  });
  const m = times.length;
  const seg = new Float64Array(m);
  let run = 0;
  for (let k = 0; k < m; k++) {
    run += diff[k];
    seg[k] = run;
  }
  // Sparse table for "most over a range of segments" (a long held note can span thousands of them).
  const table: Float64Array[] = [seg];
  for (let w = 1; 2 * w <= m; w *= 2) {
    const prev = table[table.length - 1];
    const next = new Float64Array(m - 2 * w + 1);
    for (let k = 0; k < next.length; k++) next[k] = Math.max(prev[k], prev[k + w]);
    table.push(next);
  }
  const rangeMax = (a: number, b: number): number => {
    // max of seg[a..b-1], b > a
    const level = Math.floor(Math.log2(b - a));
    const w = 1 << level;
    return Math.max(table[level][a], table[level][b - w]);
  };
  return notes.map((x, i) => {
    const [a, b] = span[i];
    const load = Math.max(x.weight, b > a ? rangeMax(a, b) : 0);
    return x.level * (load > 0 ? Math.min(cap, budget / load) : cap);
  });
}

/**
 * The imported tracks' notes inside one pass [from, total), lengths cut at the end of the pass, each
 * with its balanced gain (importedGains: the band shares BAND_BUDGET, the singer SINGER_BUDGET).
 * `from` < 0 keeps a pickup's notes before beat 0 too (at their own negative beats).
 */
export function trackEvents(tracks: readonly BackingTrackPart[] | undefined, total: number, from = 0): TimelineEvent[] {
  type Note = Extract<TimelineEvent, { type: 'note' }>;
  const groups: Record<'band' | 'singer', { ev: Note; weight: number; level: number }[]> = { band: [], singer: [] };
  for (const t of tracks ?? []) {
    const level = trackLevel(t);
    if (level <= 0) continue;
    const weight = heardLevel(t.sound);
    for (const n of t.notes) {
      if (!Number.isFinite(n.startBeat) || !Number.isFinite(n.midi) || n.startBeat < Math.min(from, 0) - EPS || n.startBeat >= total - EPS) continue;
      const beat = n.startBeat > -EPS ? Math.max(0, n.startBeat) : n.startBeat;
      const beats = Math.max(0, Math.min(Number.isFinite(n.beats) ? n.beats : 0, total - beat));
      const ev: Note = { type: 'note', part: t.part, beat, beats, midi: n.midi, velocity: n.velocity, instrument: t.sound, gain: 0 };
      groups[t.part === 'singer' ? 'singer' : 'band'].push({ ev, weight, level });
    }
  }
  const out: TimelineEvent[] = [];
  for (const part of ['band', 'singer'] as const) {
    const g = groups[part];
    const gains = importedGains(
      g.map((x) => ({ beat: x.ev.beat, beats: x.ev.beats, weight: x.weight, level: x.level })),
      part === 'singer' ? SINGER_GAIN : BAND_GAIN,
      part === 'singer' ? SINGER_BUDGET : BAND_BUDGET,
    );
    g.forEach((x, i) => {
      x.ev.gain = gains[i];
      out.push(x.ev);
    });
  }
  return out;
}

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

  // The rest of the part (what this level leaves out), quieter than the learner.
  if (parts.rest !== false && arr.backingNotes && arr.backingNotes.length > 0) {
    const rest = arr.backingNotes
      .filter((n) => Number.isFinite(n.startBeat) && Number.isFinite(n.midi) && n.startBeat >= -EPS && n.startBeat < total - EPS)
      .map((n) => {
        const beat = Math.max(0, n.startBeat);
        return { n, beat, beats: Math.max(0, Math.min(Number.isFinite(n.beats) ? n.beats : 0, total - beat)) };
      });
    const gains = restGains(rest);
    rest.forEach(({ n, beat, beats }, i) => {
      events.push({ type: 'note', part: 'rest', beat, beats, midi: n.midi, velocity: n.velocity, instrument: 'piano', gain: gains[i] });
    });
  }

  // Imported band / singer tracks, and their pickup before beat 0 when it will be heard (count-in or lead-in).
  const withPickup = opts.countIn !== false || opts.leadIn === true;
  const pickup: TimelineEvent[] = [];
  // A loop, not push(...spread): a long imported song can hold more notes than the call stack takes args.
  for (const e of trackEvents(opts.tracks, total, withPickup ? -bpb : 0)) (e.beat < -EPS ? pickup : events).push(e);
  pickup.sort((a, b) => a.beat - b.beat);

  // Bass (not while the rest of the part or the imported band plays its own).
  const bassFrom = bandBassEnd(opts.tracks, bpb);
  if (parts.bass && !restPlaysBass(arr, parts) && bassFrom < total - EPS) {
    const pushBass = (e: TimelineEvent) => {
      if (e.beat >= bassFrom - EPS) events.push(e);
    };
    if (appPlaysLeft) {
      for (const step of arr.steps) {
        const n = lowest(step.notes.filter((x) => x.hand === 'L'));
        if (n) pushBass({ type: 'note', part: 'bass', beat: n.startBeat, beats: n.beats, midi: bassRegister(n.midi), velocity: Math.min(127, n.velocity + 6), instrument: 'bass', gain: 1 });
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
          pushBass({ type: 'note', part: 'bass', beat: t, beats, midi, velocity: first ? 92 : 80, instrument: 'bass', gain: 1 });
          first = false;
          t = pieceEnd;
        }
      }
    }
  }

  // Level multipliers (BackingOptions.levels): the app's piano part and the singer.
  const pianoLevel = levelOf(opts.levels?.piano);
  const singerLevel = levelOf(opts.levels?.singer);
  if (pianoLevel !== 1 || singerLevel !== 1) {
    for (const e of [...events, ...pickup]) {
      if (e.type !== 'note') continue;
      if (e.part === 'accompaniment' || e.part === 'guide' || e.part === 'rest') e.gain *= pianoLevel;
      else if (e.part === 'singer') e.gain *= singerLevel;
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
  // With a count-in the run starts a bar early; a lead-in only reaches back to the pickup's first whole beat.
  const leadBeats = countIn.length > 0 ? bpb : pickup.length > 0 ? Math.min(bpb, Math.ceil(-pickup[0].beat - EPS)) : 0;

  return { events: inPass, countIn, pickup, leadBeats, totalBeats: total, beatsPerBar: bpb, drumStyleId };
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
