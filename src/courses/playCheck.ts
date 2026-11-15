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
 */
import type { Chord, Midi, PitchClass } from '../core/types';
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
import type { OctaveRule, PlayItem, PlaySpec, PlayTarget } from './types';

export interface PlayFeedback {
  status: 'listening' | 'progress' | 'done' | 'miss';
  done: number;
  total: number;
  misses: number;
  /** aria-live text */
  message?: string;
}

export interface PlayInput {
  type: 'on' | 'off';
  midi: Midi;
  timeMs: number;
  source: 'midi' | 'keyboard' | 'screen';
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

  constructor(spec: PlaySpec) {
    this.spec = spec;
    this.items = compile(spec.target);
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
  }

  state(): PlayFeedback {
    const total = this.totalCount();
    const fb: PlayFeedback = { status: this.lastStatus, done: this.doneCount(), total, misses: this.misses };
    if (this.message !== undefined) fb.message = this.message;
    return fb;
  }

  input(e: PlayInput): PlayFeedback | null {
    const before = JSON.stringify(this.state());
    if (e.type === 'off') {
      this.held.delete(e.midi);
      if (this.finished()) return null;
      this.onRelease(e);
    } else {
      this.held.set(e.midi, e.source);
      if (this.finished()) return null;
      this.apply(this.evaluate(e));
    }
    const after = this.state();
    return JSON.stringify(after) === before ? null : after;
  }

  /** Keys to light (steady) for the CURRENT item, nearest C4, inside [lo, hi]. Empty when done. */
  answerKeys(lo: Midi, hi: Midi): Midi[] {
    const item = this.items[this.index];
    if (!item) return [];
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
        this.index += 1;
        if (this.finished()) {
          this.message = this.spec.success ?? 'That’s it!';
          this.lastStatus = 'done';
          this.clearItem();
        } else {
          this.message = `Yes — ${this.index} of ${this.items.length}.`;
          this.lastStatus = 'progress';
          this.startItem();
        }
        return;
    }
  }

  private hasPartial(): boolean {
    return this.index > 0 || this.found.size > 0 || this.pressed.size > 0;
  }

  private relaxed(source: PlayInput['source']): boolean {
    return source === 'keyboard';
  }

  /** Index of the not-yet-found keys target this press matches, or -1. */
  private keysMatch(item: Extract<Item, { kind: 'keys' }>, m: Midi, source: PlayInput['source']): number {
    const byPc = item.octave === 'any' || this.relaxed(source);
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
        const exact = item.octave === 'exact' && !relaxed;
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
        if (relaxed ? pc(m) === pc(item.target) : m === item.target) return { type: 'itemDone' };
        if (this.higherLower) {
          return { type: 'neutral', message: direction(m, relaxed ? nearestInstance(pc(item.target), m) : item.target) };
        }
        return { type: 'miss', message: 'Not quite — count the half steps again.' };
      }
      case 'keys': {
        const i = this.keysMatch(item, m, e.source);
        if (i >= 0) {
          this.found.set(i, { midi: m, carried: false });
          return this.found.size >= item.targets.length ? { type: 'itemDone' } : { type: 'progress' };
        }
        const byPc = item.octave === 'any' || relaxed;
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
