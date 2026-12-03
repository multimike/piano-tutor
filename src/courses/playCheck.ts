/**
 * Judges "play this" tasks in lessons, recap cards and Checks. Pure (no DOM, no timers).
 *
 * Matching follows the practice engine's wait mode: notes ACCUMULATE, so a chord can be built one key
 * at a time, with any gap between the keys, on a piano, the computer keyboard or the on-screen keys.
 * - The computer keyboard (`source: 'keyboard'`) is judged by pitch class even for 'exact' targets,
 *   because its octave is easy to lose; MIDI and on-screen input keep their real octave.
 * - Chord and keys items in a sequence start with the keys still held from the previous item that fit
 *   (so a shared note can be held across a change). Such carried-over keys count only while held.
 * - answerKeys() is what to light: only the keys to press NOW for the current item (steady).
 *
 * How it sounds (PlaySpec.touch / pedal / length, the Pedal & Touch course). The right keys come first;
 * a sound rule is judged once an item's (or the task's) notes are right, and a try that misses it is a
 * RETRY, never a miss: a friendly line, the item (length, 'ring') or the whole task (touch, pedal
 * 'change') starts again, `retries` goes up, and nothing is lit for it. While a rule is still being
 * judged (holding, ringing, waiting for the pedal) no key is to be pressed, so answerKeys() is empty.
 * - Touch (see TouchRule) is judged at the end, from the mean velocity of each item's notes. It is WAIVED —
 *   any touch passes, `touch: 'waived'` in the feedback — when any of the notes came from the computer
 *   keyboard or the on-screen keys, when no velocity was given, or when four or more notes all had the
 *   same velocity (a keyboard that sends one fixed velocity). Thresholds: {@link TOUCH_LOUDER_MIN},
 *   {@link TOUCH_EVEN_RANGE}, {@link TOUCH_FIRM_MIN}.
 * - Pedal 'ring': pedal down, the notes, every key up while the pedal stays down, then the pedal up.
 *   Pedal 'change': the first item sounds under the pedal; each later item needs a clean change by the
 *   rule of practice/touch classifyPedalChange, from the item's first note to its last. Feed the pedal
 *   with pedal(down, timeMs) and time with tick(nowMs) (a blurred or dry change is only certain once its
 *   window has passed).
 * - Length 'held': the key that completes an item stays down at least `ms` (tick() completes it while it
 *   is still down). 'short': every key of the item is let go within `ms` of being pressed.
 *
 * A keyboard under 61 keys (the constructor's `keyboard`, see core/keyboardFit): a written note that is
 * not on it is judged by pitch class, so the C2 of a boogie bass is played as the nearest C the keyboard
 * has; "a low key" / "a high key" (zone) means the keyboard's own bottom / top octave when the written
 * line is not on it. On 61 keys and up nothing changes.
 */
import type { Chord, Midi, PitchClass } from '../core/types';
import { isSmallKeyboard, type KeyboardRange } from '../core/keyboardFit';
import {
  CHORD_INTERVALS,
  chordPitchClasses,
  chordSymbol,
  chordToneName,
  identifyChord,
  parseChordSymbol,
  parseNoteName,
  parsePitchClass,
  pc,
  pcName,
} from '../core/theory';
import { voicingTones } from '../core/voicing';
import { classifyPedalChange, pedalDownAt, PEDAL_POST_MS, PEDAL_REPRESS_MS, type PedalEvent } from '../practice/touch';
import type { OctaveRule, PlayItem, PlaySpec, PlayTarget } from './types';

/** 'louder': the last item's mean velocity is at least this far above the first's. */
export const TOUCH_LOUDER_MIN = 15;
/** 'even': the loudest and the softest item (or note, for a single item) are at most this far apart. */
export const TOUCH_EVEN_RANGE = 12;
/** 'lean': the firm items' mean is at least this far above the light items' mean. */
export const TOUCH_FIRM_MIN = 10;
/** This many notes with one and the same velocity = a keyboard without touch: the rule is waived. */
export const TOUCH_FIXED_MIN_NOTES = 4;

export interface PlayFeedback {
  status: 'listening' | 'progress' | 'done' | 'miss';
  done: number;
  total: number;
  misses: number;
  /** Tries where the notes were right but the touch, pedal or length rule was not met (never misses). */
  retries: number;
  /** Set when a task with a touch rule is done: the touch was checked, or waived (no velocity to judge). */
  touch?: 'checked' | 'waived';
  /** With `touch: 'waived'`: it was waived because a MIDI keyboard sent one velocity for every note. */
  fixedVelocity?: true;
  /** aria-live text */
  message?: string;
}

export interface PlayInput {
  type: 'on' | 'off';
  midi: Midi;
  timeMs: number;
  source: 'midi' | 'keyboard' | 'screen';
  /** MIDI velocity 1–127 of a note-on (for touch rules; absent = not judged). */
  velocity?: number;
}

/** A sound rule that is being judged: the item's notes are right, now it is about how they sound. */
type Pending =
  | { kind: 'held'; sinceMs: number; key: Midi }
  | { kind: 'short' }
  | { kind: 'ring'; stage: 'pedal' | 'keys' | 'lift' }
  | { kind: 'change'; fromMs: number; toMs: number };

const SOUND_TEXT = {
  heldWait: 'Good — keep holding…',
  heldRetry: 'Right notes — now hold them longer. Count slowly before you let go.',
  shortWait: 'Now let go — short and crisp.',
  shortRetry: 'Right notes — now make them shorter: let go as soon as you have played.',
  ringPedal: 'Now press the pedal and keep it down (hold Space or V if you have no pedal).',
  ringReady: 'The pedal is down — now play.',
  ringKeys: 'Now lift your hands — keep the pedal down.',
  ringLift: 'Hear it ring? Now lift the pedal.',
  ringRetry: 'The sound stopped with your hands. Try again: pedal down first, then play.',
  changeNext: 'Yes — now the next chord: pedal up as you play it, then straight back down.',
  changeWait: 'Good — and the pedal down again now.',
  changeNoPedal: 'Hold the pedal down while the first chord sounds. Try again from the first chord.',
  changeBlurred: 'The pedal stayed down, so the two chords blurred together. Try again from the first chord: pedal up just as you play the new one, then down again.',
  changeDry: 'Nearly — the pedal came up but did not go back down. Try again from the first chord: up as you play, then straight back down.',
  louderRetry: 'Right notes — the second time was not clearly louder yet. Try again: very soft first, then firm.',
  evenRetry: 'Right notes — some came out louder than others. Try again with the same weight each time.',
} as const;

function mean(xs: readonly number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

// ─── Items ──────────────────────────────────────────────────────────────────

interface ChordItem {
  kind: 'chord';
  chord: Chord;
  inversion?: number;
  accepts: PitchClass[][];
  union: Set<PitchClass>;
}

type Item =
  | { kind: 'any' }
  | { kind: 'zone'; below?: Midi; above?: Midi }
  | { kind: 'note'; midi: Midi; octave: OctaveRule }
  | { kind: 'pitch'; pc: PitchClass; distinct: number; label: string }
  | { kind: 'interval'; from: Midi; target: Midi }
  | ChordItem
  | { kind: 'keys'; targets: Midi[]; octave: OctaveRule };

/** Pretty accidentals for messages: 'Bb' → 'B♭', 'F#' → 'F♯'. */
function pretty(name: string): string {
  return name.replace(/^([A-Ga-g])#/, '$1♯').replace(/^([A-Ga-g])b/, '$1♭').replace(/\/([A-G])#/, '/$1♯').replace(/\/([A-G])b/, '/$1♭');
}

function chordItem(symbol: string, inversion?: number): ChordItem {
  const chord = parseChordSymbol(symbol);
  const accepts = chordAccepts(chord);
  const union = new Set<PitchClass>(accepts.flat());
  return inversion === undefined ? { kind: 'chord', chord, accepts, union } : { kind: 'chord', chord, inversion, accepts, union };
}

function keysItem(notes: string[], octave: OctaveRule): Item {
  const midis = notes.map(parseNoteName);
  const targets: Midi[] = [];
  for (const m of midis) {
    const dup = octave === 'exact' ? targets.includes(m) : targets.some((t) => pc(t) === pc(m));
    if (!dup) targets.push(m);
  }
  return { kind: 'keys', targets, octave };
}

function seqItem(it: PlayItem, octave: OctaveRule): Item {
  if ('note' in it) return { kind: 'note', midi: parseNoteName(it.note), octave };
  if ('notes' in it) return keysItem(it.notes, octave);
  return chordItem(it.chord);
}

function compile(t: PlayTarget): Item[] {
  switch (t.kind) {
    case 'any':
      return [{ kind: 'any' }];
    case 'zone':
      return [
        t.below !== undefined
          ? { kind: 'zone', below: parseNoteName(t.below) }
          : { kind: 'zone', above: parseNoteName(t.above ?? 'C4') },
      ];
    case 'note':
      return [{ kind: 'note', midi: parseNoteName(t.note), octave: t.octave ?? 'any' }];
    case 'pitch':
      return [{ kind: 'pitch', pc: parsePitchClass(t.pitch), distinct: Math.max(1, Math.floor(t.distinct ?? 1)), label: pretty(t.pitch) }];
    case 'chord':
      return [chordItem(t.chord, t.inversion)];
    case 'interval': {
      const from = parseNoteName(t.from);
      return [{ kind: 'interval', from, target: from + t.semitones }];
    }
    case 'keys':
      return [keysItem(t.notes, t.octave ?? 'any')];
    case 'sequence':
      return t.items.map((it) => seqItem(it, t.octave ?? 'any'));
  }
}

// ─── Chord helpers ──────────────────────────────────────────────────────────

/**
 * Accepted pitch-class sets for a chord: the full set (slash bass included), and for chords with 4 or
 * more tones also the set without the perfect 5th (as voicingTones plays them: C9 = C E B♭ D).
 */
export function chordAccepts(chord: Chord): PitchClass[][] {
  const full = chordPitchClasses(chord);
  const out: PitchClass[][] = [full];
  const tones = CHORD_INTERVALS[chord.quality];
  if (new Set(tones.map((i) => (i % 12 + 12) % 12)).size >= 4 && tones.includes(7)) {
    const fifth = (chord.root + 7) % 12;
    if (fifth !== chord.bass) out.push(full.filter((p) => p !== fifth));
  }
  return out;
}

function sameSet(a: Set<PitchClass>, b: readonly PitchClass[]): boolean {
  return a.size === b.length && b.every((p) => a.has(p));
}

/** Chord tones in stacking order (intervals ascending, 9ths above the 7th), limited to `pcs`. */
function stackOrder(chord: Chord, pcs: readonly PitchClass[]): PitchClass[] {
  const out: PitchClass[] = [];
  for (const i of CHORD_INTERVALS[chord.quality]) {
    const p = (chord.root + i) % 12;
    if (pcs.includes(p) && !out.includes(p)) out.push(p);
  }
  return out;
}

/** The bass pitch class a chord target demands (slash bass or inversion), or undefined for any. */
function requiredBass(item: ChordItem): PitchClass | undefined {
  if (item.chord.bass !== undefined) return item.chord.bass;
  if (item.inversion !== undefined && item.inversion > 0) {
    const tones = CHORD_INTERVALS[item.chord.quality].map((i) => (item.chord.root + i) % 12);
    return tones[item.inversion];
  }
  return undefined;
}

/** A close voicing of the chord target (required bass lowest), its lowest note nearest C4, inside [lo, hi]. */
function chordShape(item: ChordItem, lo: Midi, hi: Midi): Midi[] {
  const vt = voicingTones(item.chord);
  const tonesSet = item.accepts.find((s) => sameSet(new Set(vt), s)) ? vt : item.accepts[0];
  const chordTones = stackOrder(item.chord, tonesSet);
  const bass = requiredBass(item) ?? item.chord.root;
  let order: PitchClass[];
  const bi = chordTones.indexOf(bass);
  if (bi >= 0) order = [...chordTones.slice(bi), ...chordTones.slice(0, bi)];
  else order = [bass, ...chordTones];
  let best: Midi[] | null = null;
  let bestScore = Infinity;
  for (let b = 21; b <= 108; b++) {
    if (pc(b) !== bass) continue;
    const notes = [b];
    for (let i = 1; i < order.length; i++) {
      const prev = notes[notes.length - 1];
      let d = (order[i] - pc(prev) + 12) % 12;
      if (d === 0) d = 12;
      notes.push(prev + d);
    }
    const inside = notes.every((n) => n >= lo && n <= hi);
    // Lowest note nearest C4; ties go to the higher shape.
    const score = (inside ? 0 : 1000) + Math.abs(b - 60);
    if (score <= bestScore) {
      bestScore = score;
      best = notes;
    }
  }
  return (best ?? []).filter((n) => n >= lo && n <= hi);
}

function chordWords(chord: Chord): string {
  const root = pretty(chordSymbol({ root: chord.root, quality: 'maj' }));
  if (chord.bass === undefined && chord.quality === 'maj') return `${root} major`;
  if (chord.bass === undefined && chord.quality === 'min') return `${root} minor`;
  return pretty(chordSymbol(chord));
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// ─── Note helpers ───────────────────────────────────────────────────────────

/** Instance of pitch class `p` nearest `near` (ties go to the higher one). */
function nearestInstance(p: PitchClass, near: Midi): Midi {
  const below = near - ((pc(near) - p + 12) % 12);
  if (below === near) return near;
  const above = below + 12;
  return near - below < above - near ? below : above;
}

/** `m` moved by octaves into [lo, hi], or null. */
function fitOctave(m: Midi, lo: Midi, hi: Midi): Midi | null {
  let x = m;
  while (x < lo) x += 12;
  while (x > hi) x -= 12;
  return x >= lo && x <= hi ? x : null;
}

/** Instances of `p` inside [lo, hi], nearest C4 first (ties higher first). */
function instancesNearC4(p: PitchClass, lo: Midi, hi: Midi): Midi[] {
  const out: Midi[] = [];
  for (let m = lo; m <= hi; m++) if (pc(m) === p) out.push(m);
  return out.sort((a, b) => Math.abs(a - 60) - Math.abs(b - 60) || b - a);
}

function isBlack(m: Midi): boolean {
  return [1, 3, 6, 8, 10].includes(pc(m));
}

/** "Higher" / "Lower" from the played note to the target. */
function direction(played: Midi, target: Midi): string {
  return played < target ? 'Higher' : 'Lower';
}

function noteLabel(m: Midi): string {
  return pretty(pcName(pc(m)));
}

// ─── Checker ────────────────────────────────────────────────────────────────

type Outcome =
  | { type: 'neutral'; message?: string }
  | { type: 'progress'; message?: string }
  | { type: 'itemDone' }
  | { type: 'miss'; message: string };

export class PlayChecker {
  private readonly spec: PlaySpec;
  private readonly items: Item[];
  private readonly higherLower: boolean;
  private index = 0;
  private misses = 0;
  private message: string | undefined;
  private lastStatus: PlayFeedback['status'] = 'listening';
  /** Every key currently down, with its source. */
  private held = new Map<Midi, PlayInput['source']>();
  /** Chord: collected notes → carried over from the previous item (counts only while held). */
  private collected = new Map<Midi, boolean>();
  /** Chord: distinct keys pressed for this item since it started or since the last miss. */
  private pressed = new Set<Midi>();
  /** Keys: target index → { midi that found it, carried over }. Pitch: found MIDI numbers (index = midi). */
  private found = new Map<number, { midi: Midi; carried: boolean }>();
  // ── How it sounds ──
  private retries = 0;
  private pending: Pending | null = null;
  private touchResult: 'checked' | 'waived' | undefined;
  private touchFixed = false;
  /** Per item: the velocity of each accepted note (undefined = no velocity to judge: not MIDI, or none given). */
  private vels: (number | undefined)[][] = [];
  /** Per item: when its first and its last accepted note went down, and when its notes were complete. */
  private onsets: ({ first: number; last: number } | undefined)[] = [];
  private doneAt: number[] = [];
  /** Length 'short': keys of the current item that are down → when they went down; and a key stayed down too long. */
  private downAt = new Map<Midi, number>();
  private tooLong = false;
  private pedalInitial = false;
  private pedalDown = false;
  private pedalEvents: PedalEvent[] = [];

  /** The player's keyboard when it has fewer than 61 keys (else undefined: nothing is relaxed for it). */
  private readonly small: KeyboardRange | undefined;

  constructor(spec: PlaySpec, keyboard?: KeyboardRange) {
    this.spec = spec;
    this.small = isSmallKeyboard(keyboard) ? keyboard : undefined;
    this.items = compile(spec.target).map((it) => this.fitZone(it));
    const single = this.items.length === 1 && spec.target.kind !== 'sequence';
    const k = this.items[0]?.kind;
    this.higherLower = single && spec.feedback === 'higher-lower' && (k === 'note' || k === 'interval' || k === 'pitch');
  }

  reset(): void {
    this.index = 0;
    this.misses = 0;
    this.message = undefined;
    this.lastStatus = 'listening';
    this.held.clear();
    this.clearItem();
    this.retries = 0;
    this.pending = null;
    this.touchResult = undefined;
    this.touchFixed = false;
    this.clearSound();
    // The pedal itself stays where it is; its history starts again.
    this.pedalInitial = this.pedalDown;
    this.pedalEvents = [];
  }

  state(): PlayFeedback {
    const total = this.totalCount();
    const fb: PlayFeedback = { status: this.lastStatus, done: this.doneCount(), total, misses: this.misses, retries: this.retries };
    if (this.touchResult !== undefined) fb.touch = this.touchResult;
    if (this.touchFixed) fb.fixedVelocity = true;
    if (this.message !== undefined) fb.message = this.message;
    return fb;
  }

  input(e: PlayInput): PlayFeedback | null {
    const before = JSON.stringify(this.state());
    if (e.type === 'off') {
      this.held.delete(e.midi);
      if (this.finished()) return null;
      this.trackRelease(e);
      if (this.pending) this.pendingRelease(e);
      else this.onRelease(e);
    } else {
      this.held.set(e.midi, e.source);
      if (this.finished()) return null;
      // While a sound rule is being judged (holding, ringing, the pedal) extra presses change nothing.
      if (!this.pending) this.press(e);
    }
    return this.changed(before);
  }

  /**
   * The sustain pedal went down or came up (a real pedal or the virtual one). Call it for every change,
   * and once at the start if the pedal is already down. Only tasks with a pedal rule react.
   */
  pedal(down: boolean, timeMs: number): PlayFeedback | null {
    if (down === this.pedalDown) return null;
    const before = JSON.stringify(this.state());
    this.pedalDown = down;
    const prev = this.pedalEvents[this.pedalEvents.length - 1];
    this.pedalEvents.push({ timeMs: prev ? Math.max(prev.timeMs, timeMs) : timeMs, down });
    if (this.finished()) return null;
    const p = this.pending;
    if (p?.kind === 'ring') {
      if (p.stage === 'pedal' && down) this.wait({ kind: 'ring', stage: 'keys' }, SOUND_TEXT.ringKeys);
      else if (p.stage === 'keys' && !down) this.wait({ kind: 'ring', stage: 'pedal' }, SOUND_TEXT.ringPedal);
      else if (p.stage === 'lift' && !down) this.advance(timeMs);
    } else if (p?.kind === 'change') {
      this.judgeChange(timeMs);
    } else if (!p && this.spec.pedal?.kind === 'ring' && down && !this.hasPartial()) {
      this.message = SOUND_TEXT.ringReady;
    }
    return this.changed(before);
  }

  /**
   * Time passes: completes a 'held' item once it has been held long enough, and settles a pedal change
   * whose window has closed. Call it a few times a second while a task with a pedal or length rule is open.
   */
  tick(nowMs: number): PlayFeedback | null {
    if (this.finished() || !this.pending) return null;
    const before = JSON.stringify(this.state());
    const p = this.pending;
    if (p.kind === 'held' && this.spec.length && nowMs - p.sinceMs >= this.spec.length.ms) this.advance(nowMs);
    else if (p.kind === 'change') this.judgeChange(nowMs);
    return this.changed(before);
  }

  private changed(before: string): PlayFeedback | null {
    const after = this.state();
    return JSON.stringify(after) === before ? null : after;
  }

  /** Keys to light (steady) for the CURRENT item, nearest C4, inside [lo, hi]. Empty when done. */
  answerKeys(lo: Midi, hi: Midi): Midi[] {
    const item = this.items[this.index];
    if (!item) return [];
    // The notes are right and only the sound is being judged: there is no key to press now.
    if (this.pending) return [];
    const out = new Set<Midi>();
    const add = (m: Midi | null): void => {
      if (m !== null && m >= lo && m <= hi) out.add(m);
    };
    switch (item.kind) {
      case 'any':
        add(fitOctave(60, lo, hi));
        break;
      case 'zone':
        if (item.below !== undefined) {
          let m = Math.max(lo, item.below - 12);
          if (isBlack(m)) m -= 1;
          if (m >= lo && m < item.below) add(m);
        } else if (item.above !== undefined) {
          let m = Math.min(hi, item.above + 12);
          if (isBlack(m)) m = m + 1 <= hi ? m + 1 : m - 1;
          if (m <= hi && m > item.above) add(m);
        }
        break;
      case 'note':
        add(item.midi >= lo && item.midi <= hi ? item.midi : (item.octave === 'exact' ? fitOctave(item.midi, lo, hi) : instancesNearC4(pc(item.midi), lo, hi)[0] ?? null));
        break;
      case 'pitch': {
        const need = item.distinct - this.found.size;
        const free = instancesNearC4(item.pc, lo, hi).filter((m) => !this.found.has(m));
        free.slice(0, Math.max(0, need)).forEach(add);
        break;
      }
      case 'interval':
        add(item.target >= lo && item.target <= hi ? item.target : fitOctave(item.target, lo, hi));
        break;
      case 'chord':
        chordShape(item, lo, hi).forEach(add);
        break;
      case 'keys':
        item.targets.forEach((t, i) => {
          if (this.found.has(i)) return;
          add(t >= lo && t <= hi ? t : instancesNearC4(pc(t), lo, hi)[0] ?? null);
        });
        break;
    }
    return [...out].sort((a, b) => a - b);
  }

  // ── internals ──

  private finished(): boolean {
    return this.index >= this.items.length;
  }

  private totalCount(): number {
    if (this.items.length > 1) return this.items.length;
    const item = this.items[0];
    if (item?.kind === 'keys') return item.targets.length;
    if (item?.kind === 'pitch' && item.distinct > 1) return item.distinct;
    return 1;
  }

  private doneCount(): number {
    if (this.items.length > 1) return Math.min(this.index, this.items.length);
    if (this.finished()) return this.totalCount();
    const item = this.items[0];
    if (item?.kind === 'keys' || (item?.kind === 'pitch' && item.distinct > 1)) return this.found.size;
    return 0;
  }

  private clearItem(): void {
    this.collected.clear();
    this.pressed.clear();
    this.found.clear();
  }

  /** After a miss: chords and keys start collecting again; found pitches and sequence position stay. */
  private clearAfterMiss(): void {
    const item = this.items[this.index];
    if (item?.kind === 'chord') {
      this.collected.clear();
      this.pressed.clear();
    } else if (item?.kind === 'keys') {
      this.found.clear();
    }
  }

  /** Start the current item, carrying over held keys that fit a chord or keys item. */
  private startItem(): void {
    this.clearItem();
    const item = this.items[this.index];
    if (!item) return;
    if (item.kind === 'chord') {
      for (const m of this.held.keys()) if (item.union.has(pc(m))) this.collected.set(m, true);
    } else if (item.kind === 'keys') {
      for (const [m, source] of this.held) {
        const i = this.keysMatch(item, m, source);
        if (i >= 0) this.found.set(i, { midi: m, carried: true });
      }
    }
  }

  // ── How it sounds ──

  private clearSound(): void {
    this.vels = [];
    this.onsets = [];
    this.doneAt = [];
    this.downAt.clear();
    this.tooLong = false;
  }

  /** Forget what was measured for the current item (after a miss or a retry of the item). */
  private clearItemSound(): void {
    this.vels[this.index] = [];
    this.onsets[this.index] = undefined;
    this.downAt.clear();
    this.tooLong = false;
  }

  /** A note-on: judge the key, and remember how it was played when it counts for the item. */
  private press(e: PlayInput): void {
    const o = this.evaluate(e);
    if (o.type === 'miss') {
      this.apply(o);
      this.clearItemSound();
      return;
    }
    if (o.type === 'progress' || o.type === 'itemDone') {
      (this.vels[this.index] ??= []).push(e.source === 'midi' && e.velocity !== undefined && e.velocity > 0 ? e.velocity : undefined);
      const on = this.onsets[this.index];
      this.onsets[this.index] = on ? { first: on.first, last: e.timeMs } : { first: e.timeMs, last: e.timeMs };
      this.downAt.set(e.midi, e.timeMs);
    }
    if (o.type === 'itemDone') this.notesDone(e);
    else this.apply(o);
  }

  /** The current item's notes are right: finish it, or start judging its sound rule. */
  private notesDone(e: PlayInput): void {
    const { length, pedal } = this.spec;
    if (length?.kind === 'held') {
      this.wait({ kind: 'held', sinceMs: e.timeMs, key: e.midi }, SOUND_TEXT.heldWait);
    } else if (length?.kind === 'short') {
      this.wait({ kind: 'short' }, SOUND_TEXT.shortWait);
    } else if (pedal?.kind === 'ring') {
      this.wait({ kind: 'ring', stage: this.pedalDown ? 'keys' : 'pedal' }, this.pedalDown ? SOUND_TEXT.ringKeys : SOUND_TEXT.ringPedal);
    } else if (pedal?.kind === 'change' && this.index > 0) {
      const on = this.onsets[this.index] ?? { first: e.timeMs, last: e.timeMs };
      this.wait({ kind: 'change', fromMs: on.first, toMs: on.last }, SOUND_TEXT.changeWait);
      this.judgeChange(e.timeMs);
    } else {
      this.advance(e.timeMs);
    }
  }

  private wait(p: Pending, message: string): void {
    this.pending = p;
    this.message = message;
    this.lastStatus = 'progress';
  }

  /** The item is done, sound and all: on to the next one, or finish the task (touch is judged there). */
  private advance(nowMs: number): void {
    this.pending = null;
    this.doneAt[this.index] = nowMs;
    this.index += 1;
    this.downAt.clear();
    this.tooLong = false;
    if (this.finished()) {
      const touch = this.judgeTouch();
      if (touch.retry !== undefined) {
        this.retry(touch.retry, 'task');
        return;
      }
      this.touchResult = touch.result;
      this.touchFixed = touch.fixed === true;
      this.message = this.spec.success ?? 'That’s it!';
      this.lastStatus = 'done';
      this.clearItem();
      return;
    }
    this.message = this.spec.pedal?.kind === 'change' ? SOUND_TEXT.changeNext : `Yes — ${this.index} of ${this.items.length}.`;
    this.lastStatus = 'progress';
    this.startItem();
  }

  /** Right notes, but not the sound the task asks for: say so kindly and start the item or the task again. */
  private retry(message: string, scope: 'item' | 'task'): void {
    this.retries += 1;
    this.pending = null;
    if (scope === 'task') {
      this.index = 0;
      this.clearSound();
    } else {
      this.clearItemSound();
    }
    this.startItem();
    this.message = message;
    this.lastStatus = this.index > 0 ? 'progress' : 'listening';
  }

  /** A key came up: length 'short' wants every key of the item let go quickly. */
  private trackRelease(e: PlayInput): void {
    const at = this.downAt.get(e.midi);
    if (at === undefined) return;
    this.downAt.delete(e.midi);
    if (this.spec.length?.kind === 'short' && e.timeMs - at > this.spec.length.ms) this.tooLong = true;
  }

  private pendingRelease(e: PlayInput): void {
    const p = this.pending;
    if (!p) return;
    if (p.kind === 'held') {
      if (e.midi !== p.key) return;
      if (this.spec.length && e.timeMs - p.sinceMs >= this.spec.length.ms) this.advance(e.timeMs);
      else this.retry(SOUND_TEXT.heldRetry, 'item');
    } else if (p.kind === 'short') {
      if (this.downAt.size > 0) return; // some of the item's keys are still down
      if (this.tooLong) this.retry(SOUND_TEXT.shortRetry, 'item');
      else this.advance(e.timeMs);
    } else if (p.kind === 'ring' && p.stage !== 'lift' && this.held.size === 0) {
      if (this.pedalDown) this.wait({ kind: 'ring', stage: 'lift' }, SOUND_TEXT.ringLift);
      else this.retry(SOUND_TEXT.ringRetry, 'item');
    }
  }

  /** Pedal 'change': settle the current item's change as soon as it is certain. */
  private judgeChange(nowMs: number): void {
    const p = this.pending;
    if (p?.kind !== 'change') return;
    const line = { initialDown: this.pedalInitial, events: this.pedalEvents };
    // The chord before must have sounded under the pedal, or there is nothing to change.
    const since = this.doneAt[this.index - 1] ?? p.fromMs;
    const pedalled = pedalDownAt(line, since) || this.pedalEvents.some((ev) => ev.down && ev.timeMs > since && ev.timeMs <= p.fromMs);
    if (!pedalled) {
      this.retry(SOUND_TEXT.changeNoPedal, 'task');
      return;
    }
    const kind = classifyPedalChange(line, p.fromMs, p.toMs);
    if (kind === 'clean') this.advance(nowMs);
    else if (kind === 'blurred' && nowMs > p.toMs + PEDAL_POST_MS) this.retry(SOUND_TEXT.changeBlurred, 'task');
    else if (kind === 'dry' && nowMs > p.toMs + PEDAL_REPRESS_MS) this.retry(SOUND_TEXT.changeDry, 'task');
  }

  /** Judge the touch rule over the whole task. `retry` = not met (its message); else checked or waived. */
  private judgeTouch(): { result?: 'checked' | 'waived'; fixed?: boolean; retry?: string } {
    const rule = this.spec.touch;
    if (!rule) return {};
    const all = this.vels.flat();
    const known = all.filter((v): v is number => v !== undefined);
    // No velocity to judge: computer or on-screen keys, or a keyboard that sends one fixed velocity.
    if (all.length === 0 || known.length < all.length) return { result: 'waived' };
    if (known.length >= TOUCH_FIXED_MIN_NOTES && new Set(known).size === 1) return { result: 'waived', fixed: true };
    const items = this.vels.filter((v) => v.length > 0).map((v) => mean(v.filter((x): x is number => x !== undefined)));
    if (rule.kind === 'louder') {
      if (items.length < 2) return { result: 'waived' };
      return items[items.length - 1] - items[0] >= TOUCH_LOUDER_MIN ? { result: 'checked' } : { retry: SOUND_TEXT.louderRetry };
    }
    if (rule.kind === 'even') {
      const xs = items.length >= 2 ? items : known;
      return Math.max(...xs) - Math.min(...xs) <= TOUCH_EVEN_RANGE ? { result: 'checked' } : { retry: SOUND_TEXT.evenRetry };
    }
    const every = Math.max(2, Math.floor(rule.every));
    const firm = items.filter((_, i) => i % every === 0);
    const light = items.filter((_, i) => i % every !== 0);
    if (firm.length === 0 || light.length === 0) return { result: 'waived' };
    if (mean(firm) - mean(light) >= TOUCH_FIRM_MIN) return { result: 'checked' };
    const count = ['firm', ...Array<string>(every - 1).fill('light')].join(', ');
    return { retry: `Right notes — the firm ones did not stand out yet. Try again: ${count}.` };
  }

  private apply(o: Outcome): void {
    switch (o.type) {
      case 'neutral':
        this.message = o.message;
        this.lastStatus = this.hasPartial() ? 'progress' : 'listening';
        return;
      case 'progress':
        this.message = o.message;
        this.lastStatus = 'progress';
        return;
      case 'miss':
        this.misses += 1;
        this.message = o.message;
        this.lastStatus = 'miss';
        this.clearAfterMiss();
        return;
      case 'itemDone':
        // Reached only through press() → notesDone(); kept so every outcome is handled.
        this.advance(0);
        return;
    }
  }

  private hasPartial(): boolean {
    return this.index > 0 || this.found.size > 0 || this.pressed.size > 0;
  }

  private relaxed(source: PlayInput['source']): boolean {
    return source === 'keyboard';
  }

  /** False only for a note a small keyboard does not have. */
  private onKeyboard(m: Midi): boolean {
    return !this.small || (m >= this.small[0] && m <= this.small[1]);
  }

  /** A small keyboard: "below C3" / "above C5" that it cannot reach becomes its bottom / top octave. */
  private fitZone(it: Item): Item {
    if (!this.small || it.kind !== 'zone') return it;
    if (it.below !== undefined) return { ...it, below: Math.max(it.below, this.small[0] + 12) };
    if (it.above !== undefined) return { ...it, above: Math.min(it.above, this.small[1] - 12) };
    return it;
  }

  /** Keys judged by pitch class: 'any', the computer keyboard, or a target the keyboard does not have. */
  private keysByPc(item: Extract<Item, { kind: 'keys' }>, source: PlayInput['source']): boolean {
    return item.octave === 'any' || this.relaxed(source) || !item.targets.every((t) => this.onKeyboard(t));
  }

  /** Index of the not-yet-found keys target this press matches, or -1. */
  private keysMatch(item: Extract<Item, { kind: 'keys' }>, m: Midi, source: PlayInput['source']): number {
    const byPc = this.keysByPc(item, source);
    return item.targets.findIndex((t, i) => !this.found.has(i) && (byPc ? pc(t) === pc(m) : t === m));
  }

  private evaluate(e: PlayInput): Outcome {
    const item = this.items[this.index];
    const m = e.midi;
    const relaxed = this.relaxed(e.source);
    const zoneHint = (dir: 'left' | 'right'): string =>
      `A bit further ${dir}${relaxed ? (dir === 'left' ? ' (press Z to move down)' : ' (press X to move up)') : ''}`;
    switch (item.kind) {
      case 'any':
        return { type: 'itemDone' };
      case 'zone':
        if (item.below !== undefined) return m < item.below ? { type: 'itemDone' } : { type: 'neutral', message: zoneHint('left') };
        return item.above !== undefined && m > item.above ? { type: 'itemDone' } : { type: 'neutral', message: zoneHint('right') };
      case 'note': {
        const exact = item.octave === 'exact' && !relaxed && this.onKeyboard(item.midi);
        if (exact ? m === item.midi : pc(m) === pc(item.midi)) return { type: 'itemDone' };
        if (this.higherLower) {
          return { type: 'neutral', message: direction(m, exact ? item.midi : nearestInstance(pc(item.midi), m)) };
        }
        return { type: 'miss', message: 'Not that one — try again.' };
      }
      case 'pitch': {
        if (pc(m) === item.pc) {
          if (this.found.has(m)) return { type: 'neutral', message: `You found that one — try another ${item.label}` };
          this.found.set(m, { midi: m, carried: false });
          if (this.found.size >= item.distinct) return { type: 'itemDone' };
          return { type: 'progress', message: `Yes! Now find another ${item.label}.` };
        }
        if (this.higherLower) return { type: 'neutral', message: direction(m, nearestInstance(item.pc, m)) };
        return { type: 'miss', message: `That’s ${noteLabel(m)} — we need ${item.label}.` };
      }
      case 'interval': {
        if (m === item.from) return { type: 'neutral', message: 'That’s the starting key — now find the other one.' };
        const byPc = relaxed || !this.onKeyboard(item.target);
        if (byPc ? pc(m) === pc(item.target) : m === item.target) return { type: 'itemDone' };
        if (this.higherLower) {
          return { type: 'neutral', message: direction(m, byPc ? nearestInstance(pc(item.target), m) : item.target) };
        }
        return { type: 'miss', message: 'Not quite — count the half steps again.' };
      }
      case 'keys': {
        const i = this.keysMatch(item, m, e.source);
        if (i >= 0) {
          this.found.set(i, { midi: m, carried: false });
          return this.found.size >= item.targets.length ? { type: 'itemDone' } : { type: 'progress' };
        }
        const byPc = this.keysByPc(item, e.source);
        const already = [...this.found.values()].some((f) => (byPc ? pc(f.midi) === pc(m) : f.midi === m));
        if (already) return { type: 'neutral' };
        return { type: 'miss', message: 'Not that one — start again' };
      }
      case 'chord':
        return this.evaluateChord(item, m);
    }
  }

  private evaluateChord(item: ChordItem, m: Midi): Outcome {
    if (!item.union.has(pc(m))) {
      const played = [...this.collected.keys(), m];
      return { type: 'miss', message: this.wrongChordMessage(item, played, m) };
    }
    this.collected.set(m, false);
    this.pressed.add(m);
    const pcs = new Set([...this.collected.keys()].map(pc));
    if (!item.accepts.some((s) => sameSet(pcs, s))) return { type: 'progress' };
    const bass = requiredBass(item);
    if (bass !== undefined) {
      const lowest = Math.min(...this.collected.keys());
      if (pc(lowest) !== bass) {
        return { type: 'miss', message: `Right notes — now put ${pretty(chordToneName(item.chord, bass))} at the bottom.` };
      }
    }
    return { type: 'itemDone' };
  }

  private wrongChordMessage(item: ChordItem, played: Midi[], wrong: Midi): string {
    const pcs = new Set(played.map(pc));
    if (pcs.size >= 3) {
      const match = identifyChord(played);
      if (match) {
        const tones = chordPitchClasses(match.chord).map((p) => pretty(chordToneName(match.chord, p)));
        const target = item.accepts[0];
        const missing = target.filter((p) => !pcs.has(p)).map((p) => pretty(chordToneName(item.chord, p)));
        const extra = [...pcs].filter((p) => !item.union.has(p)).map((p) => pretty(pcName(p)));
        const name = chordWords(item.chord);
        const fix = missing.length
          ? `${name} needs ${joinNames(missing)} instead of ${joinNames(extra)}.`
          : `${name} doesn’t use ${joinNames(extra)}.`;
        const symbol = chordSymbol({ root: match.chord.root, quality: match.chord.quality });
        return `That’s ${pretty(symbol)} (${tones.join(' ')}). ${fix}`;
      }
    }
    return `That’s ${noteLabel(wrong)} — not in this chord.`;
  }

  private onRelease(e: PlayInput): void {
    const item = this.items[this.index];
    if (item.kind === 'chord' && this.collected.get(e.midi) === true) this.collected.delete(e.midi);
    if (item.kind === 'keys') {
      for (const [i, f] of this.found) if (f.carried && f.midi === e.midi) this.found.delete(i);
    }
    // A MIDI player who lets go of every key after pressing 2+ chord notes without a match: a miss.
    if (item.kind === 'chord' && e.source === 'midi' && this.held.size === 0 && this.pressed.size >= 2) {
      const pcs = new Set([...this.collected.keys()].map(pc));
      const missing = item.accepts
        .map((s) => s.filter((p) => !pcs.has(p)))
        .sort((a, b) => a.length - b.length)[0]
        .map((p) => pretty(chordToneName(item.chord, p)));
      this.apply({
        type: 'miss',
        message: missing.length ? `Almost — ${chordWords(item.chord)} also needs ${joinNames(missing)}.` : 'Almost — try that chord again.',
      });
    }
  }
}

/**
 * Score of a completed play task: 'lit' → 1; revealed (hint-ladder light or "Show me") → 0.5;
 * else 0 misses → 1, ≤ 2 misses → 0.7, otherwise 0.4.
 * For recap and checks, "correct" = completed, misses ≤ 1 and not revealed (see playCorrect).
 */
export function playScore(misses: number, revealed: boolean, show: PlaySpec['show']): number {
  if (show === 'lit') return 1;
  if (revealed) return 0.5;
  if (misses <= 0) return 1;
  if (misses <= 2) return 0.7;
  return 0.4;
}

/** Recap / Check rule: completed, at most one miss, and the answer was never shown. */
export function playCorrect(completed: boolean, misses: number, revealed: boolean): boolean {
  return completed && misses <= 1 && !revealed;
}

function targetNotes(t: PlayTarget): Midi[] {
  const items = compile(t);
  const out: Midi[] = [];
  for (const item of items) {
    switch (item.kind) {
      case 'any':
        out.push(60);
        break;
      case 'zone':
        if (item.below !== undefined) out.push(item.below - 12, item.below);
        else if (item.above !== undefined) out.push(item.above, item.above + 12);
        break;
      case 'note':
        out.push(item.midi);
        break;
      case 'pitch':
        out.push(...instancesNearC4(item.pc, 21, 108).slice(0, item.distinct));
        break;
      case 'interval':
        out.push(item.from, item.target);
        break;
      case 'chord':
        out.push(...chordShape(item, 21, 108));
        break;
      case 'keys':
        out.push(...item.targets);
        break;
    }
  }
  return out;
}

const RANGE_LO = 36; // C2
const RANGE_HI = 96; // C7

/**
 * The on-screen keyboard range for a play task. `spec.range` when given; otherwise the target notes'
 * lowest − 7 to highest + 7 semitones, snapped outward to a C at the bottom and a B (or C) at the top,
 * at least one octave, at most 2 octaves when `narrow` (phones, ≤ 480px) or 3 otherwise, inside C2–C7.
 */
export function playRange(spec: PlaySpec, narrow: boolean): [Midi, Midi] {
  if (spec.range) {
    const a = parseNoteName(spec.range[0]);
    const b = parseNoteName(spec.range[1]);
    return a <= b ? [a, b] : [b, a];
  }
  const notes = targetNotes(spec.target);
  const min = notes.length ? Math.min(...notes) : 60;
  const max = notes.length ? Math.max(...notes) : 60;
  const toC = (m: Midi): Midi => m - pc(m);
  let lo = toC(min - 7);
  let hi = max + 7;
  const r = pc(hi);
  if (r !== 0 && r !== 11) hi += 11 - r;
  if (hi - lo < 11) hi = lo + 11;
  const span = narrow ? 24 : 36;
  if (hi - lo > span) {
    lo = toC(Math.round((min + max) / 2 - span / 2));
    if (min < lo) lo = toC(min);
    hi = lo + span;
  }
  if (lo < RANGE_LO) {
    const d = RANGE_LO - lo;
    lo += d;
    hi += d;
  }
  if (hi > RANGE_HI) hi = RANGE_HI;
  if (lo < RANGE_LO) lo = RANGE_LO;
  return [lo, hi];
}
