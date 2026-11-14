/**
 * Colouring ("decorating") chord progressions: techniques, transformations and feedback.
 *
 * Pure functions, no DOM. Three parts:
 * - `COLOUR_TECHNIQUES` / `getTechnique`: the palette shown to the learner.
 * - `applyColour`: turns a plain chart into a coloured one (new chart; total beats preserved).
 * - `colourMap` / `describePlayed`: what to light in the colour lab, and naming what was played.
 *
 * Conventions used by `applyColour`
 * - Charts are treated as loops: the chord before event 0 is the last event (when the chart starts at
 *   beat 0 and the last event ends at `totalBeats`). This is what makes "ii–V before I" possible on
 *   I–V–vi–IV, where I is the first chord. Non-wrapping candidates are preferred.
 * - Approach techniques ('secondary-dominant', 'passing-dim', 'two-five', 'walking-bass') split the
 *   chord BEFORE the target: the target keeps its full length, the preceding chord gives up its last
 *   1–2 beats (2 beats from a 4-beat chord, 1 beat from a 2–3 beat chord).
 * - `targetIndex` names the event the technique is anchored on: the arrival chord for approach
 *   techniques, the chord that is changed or split for everything else. With `targetIndex` the
 *   "once per 4 bars" limit does not apply. Not applicable at that index → the chart is returned
 *   unchanged (as a copy).
 * - Tension techniques sound at most once per 4-bar block (blocks of 4 × beatsPerBar beats, counted
 *   from where the new tension chord sounds); within a block the most idiomatic candidate wins.
 */
import type {
  Chord,
  ChordChart,
  ChordEvent,
  ChordQuality,
  ColourFeedback,
  ColourTechniqueInfo,
  KeyName,
  Midi,
  Mode,
  PitchClass,
} from './types';
import {
  CHORD_INTERVALS,
  chordPitchClasses,
  chordRootName,
  chordSymbol,
  chordToneName,
  identifyChord,
  keyToPc,
  pcName,
  scalePitchClasses,
} from './theory';

/**
 * Required technique ids (level / category):
 *  voicing:      'inversions'(1) 'open-voicing'(1) 'top-line'(2)
 *  added-notes:  'add9'(1) 'maj7'(2) 'm7'(2) 'sus4-resolve'(2) 'sus2'(1) 'six'(2)
 *  movement:     'walking-bass'(3) 'pedal'(3) 'inner-line'(3)
 *  tension:      'dominant7'(3) 'secondary-dominant'(4) 'borrowed-iv'(4) 'passing-dim'(4) 'two-five'(5)
 *  rhythm:       'anticipation'(3) 'fill'(4) 'turnaround'(5)
 */
export const COLOUR_TECHNIQUES: ColourTechniqueInfo[] = [
  // ── voicing ──
  {
    id: 'inversions',
    name: 'Inversions',
    level: 1,
    category: 'voicing',
    description: 'Play a chord with its 3rd or 5th at the bottom instead of the root.',
    tip: 'Keep your hand where it is and pick the shape that is closest — the chords glide into each other.',
  },
  {
    id: 'open-voicing',
    name: 'Open voicing',
    level: 1,
    category: 'voicing',
    description: 'Spread the chord out: root low in the left hand, the other notes higher up.',
    tip: 'Try root and 5th in the left hand with the 3rd on top in the right — instantly bigger and warmer.',
  },
  {
    id: 'top-line',
    name: 'Top line',
    level: 2,
    category: 'voicing',
    description: 'Choose voicings so the highest note sings a little melody of its own.',
    tip: 'Listen to your top finger. Can it stay on one note, or move by a step, as the chords change?',
  },
  // ── added notes ──
  {
    id: 'add9',
    name: 'Add 9',
    level: 1,
    category: 'added-notes',
    description: 'Add the note a step above the root (the 9th) to the I and IV chords.',
    tip: 'On C just add D. Sparkly and modern — and almost impossible to get wrong.',
  },
  {
    id: 'sus2',
    name: 'Sus2',
    level: 1,
    category: 'added-notes',
    description: 'Swap the 3rd of the I chord for the 2nd.',
    tip: 'Neither happy nor sad — just open and airy. Lovely at the very start or end of a song.',
  },
  {
    id: 'maj7',
    name: 'Major 7th',
    level: 2,
    category: 'added-notes',
    description: 'Add the note a half step below the root to the I and IV chords.',
    tip: 'On C add B, on F add E. Soft and dreamy — late-night radio in one note.',
  },
  {
    id: 'm7',
    name: 'Minor 7th',
    level: 2,
    category: 'added-notes',
    description: 'Add the 7th (a whole step below the root) to the minor chords.',
    tip: 'On Am add G. It takes the edge off "sad" and makes it warm and mellow.',
  },
  {
    id: 'sus4-resolve',
    name: 'Sus4 → 3',
    level: 2,
    category: 'added-notes',
    description: 'Play the V chord with the 4th instead of the 3rd, then let it settle.',
    tip: 'Hold the 4th, then let it fall to the 3rd — tension and release in miniature.',
  },
  {
    id: 'six',
    name: 'Added 6th',
    level: 2,
    category: 'added-notes',
    description: 'Add the 6th to the I chord.',
    tip: 'On C add A. Sweet and a little vintage — the sound of an old-fashioned final chord.',
  },
  // ── movement ──
  {
    id: 'walking-bass',
    name: 'Walking bass',
    level: 3,
    category: 'movement',
    description: 'Let the bass step through the note between two chords, using slash chords like G/B.',
    tip: 'Between C and Am, walk the left hand C–B–A. The right hand hardly needs to move.',
  },
  {
    id: 'pedal',
    name: 'Pedal point',
    level: 3,
    category: 'movement',
    description: 'Keep the bass on the home note while the chords change above it (F/C, G/C).',
    tip: 'Hold the low C while the right hand moves. Calm, building, a little cinematic.',
  },
  {
    id: 'inner-line',
    name: 'Inner line',
    level: 3,
    category: 'movement',
    description: 'Move one note inside the chord by small steps while the rest stays put.',
    tip: 'On C, nudge the G up to G♯ and then A while C and E stay. That tiny line is what the ear follows.',
  },
  // ── tension ──
  {
    id: 'dominant7',
    name: 'Dominant 7th',
    level: 3,
    category: 'tension',
    description: 'Add the flat 7th to the V chord so it pulls back home.',
    tip: 'On G add F. That F really wants to fall to E — let it, on the next chord.',
  },
  {
    id: 'secondary-dominant',
    name: 'Secondary dominant',
    level: 4,
    category: 'tension',
    description: 'Borrow a dominant 7th that points at the next chord, like E7 just before Am.',
    tip: 'E7 has a G♯ that leans right into the A of Am. Slip it into the last two beats before Am.',
  },
  {
    id: 'borrowed-iv',
    name: 'Borrowed iv',
    level: 4,
    category: 'tension',
    description: 'Turn the IV chord minor for a moment, borrowed from the minor key, before going home.',
    tip: 'F to Fm: just let the A drop to A♭. Bittersweet — like a sigh before coming home.',
  },
  {
    id: 'passing-dim',
    name: 'Passing diminished',
    level: 4,
    category: 'tension',
    description: 'Slip a diminished chord between two chords a whole step apart (C → C♯dim → Dm).',
    tip: 'The bass climbs by half steps: C, C♯, D. Keep it short — it is a passing moment, not a destination.',
  },
  {
    id: 'two-five',
    name: 'ii–V approach',
    level: 5,
    category: 'tension',
    description: 'Approach the I chord with ii7 then V7 — the favourite move of jazz and soul.',
    tip: 'Dm7 → G7 → C: only one or two fingers move each time. Feel the pull get stronger at every step.',
  },
  // ── rhythm ──
  {
    id: 'anticipation',
    name: 'Anticipation',
    level: 3,
    category: 'rhythm',
    description: 'Play the next chord an eighth note early, just before the bar line.',
    tip: 'Push the change onto the "and" of beat 4 and hold it over the bar line. Instant pop groove.',
  },
  {
    id: 'fill',
    name: 'Fill',
    level: 4,
    category: 'rhythm',
    description: 'Add a short run or rolled chord at the end of a phrase.',
    tip: 'At the end of every 4th bar, roll up the chord or step down to the next one. Short and simple wins.',
  },
  {
    id: 'turnaround',
    name: 'Turnaround',
    level: 5,
    category: 'rhythm',
    description: 'Use the last bar to steer back to the start, with I–vi–ii–V or a V7.',
    tip: 'Instead of sitting on the last chord, walk back home. It tells everyone: here we go again!',
  },
];

/** Throws for an unknown id (it is a programming error, not user input). */
export function getTechnique(id: string): ColourTechniqueInfo {
  const t = COLOUR_TECHNIQUES.find((x) => x.id === id);
  if (!t) throw new Error(`Unknown colour technique: ${id}`);
  return t;
}

// ─── Key-aware wording ──────────────────────────────────────────────────────

/** "C#" → "C♯", "Bbm7" → "B♭m7": pretty accidental on a note name or chord symbol's root. */
function pretty(name: string): string {
  return name.replace(/(^|\/)([A-G])#/g, '$1$2♯').replace(/(^|\/)([A-G])b/g, '$1$2♭');
}

/** "a G♯" but "an A", "an E", "an F" (letter names said out loud). */
function article(name: string): string {
  return /^[AEF]/.test(name) ? `an ${name}` : `a ${name}`;
}

/**
 * The technique with its description and tip worded for the song's key: the library text uses C
 * major ("On C just add D"); in Db it reads "On D♭ just add E♭", in A minor the examples use the
 * minor key's own chords. C major returns the library text unchanged.
 */
export function techniqueForKey(info: ColourTechniqueInfo, key: KeyName, mode: Mode = 'major'): ColourTechniqueInfo {
  const T = keyToPc(key);
  const major = mode === 'major';
  /** A chord on a degree (semitones above the tonic). */
  const chord = (semi: number, quality: ChordQuality, bassSemi?: number): Chord =>
    mk(T + semi, quality, bassSemi === undefined ? undefined : T + bassSemi);
  const sym = (c: Chord): string => pretty(chordSymbol(c, key, mode));
  /** A note named as a tone of chord `c` (E7 → G♯), `semi` above the tonic. */
  const tone = (c: Chord, semi: number): string => pretty(chordToneName(c, mod12(T + semi), key, mode));
  const root = (c: Chord): string => pretty(chordRootName(c, key, mode));
  const n = (semi: number): string => pretty(pcName(mod12(T + semi), key, mode));
  const with_ = (description: string, tip: string): ColourTechniqueInfo => ({ ...info, description, tip });
  const tipOnly = (tip: string): ColourTechniqueInfo => ({ ...info, tip });
  const tail = (text: string): string => {
    const i = text.indexOf('. ');
    return i >= 0 ? text.slice(i + 2) : '';
  };
  const I = chord(0, major ? 'maj' : 'min');

  switch (info.id) {
    case 'add9':
      return tipOnly(`On ${sym(I)} just add ${tone(chord(0, major ? 'add9' : 'madd9'), 2)}. ${tail(info.tip)}`);
    case 'maj7': {
      // I and IV in major; III and VI in minor.
      const [a, b] = major ? [chord(0, 'maj7'), chord(5, 'maj7')] : [chord(3, 'maj7'), chord(8, 'maj7')];
      return tipOnly(`On ${root(a)} add ${tone(a, a.root - T + 11)}, on ${root(b)} add ${tone(b, b.root - T + 11)}. ${tail(info.tip)}`);
    }
    case 'm7': {
      const c = major ? chord(9, 'm7') : chord(0, 'm7');
      return tipOnly(`On ${sym(withQuality(c, 'min'))} add ${tone(c, c.root - T + 10)}. ${tail(info.tip)}`);
    }
    case 'six': {
      const c = chord(0, major ? '6' : 'm6');
      return tipOnly(`On ${sym(I)} add ${tone(c, 9)}. ${tail(info.tip)}`);
    }
    case 'walking-bass': {
      // Down a third from home: C–B–A to Am in major, A–G–F to F in minor.
      const target = major ? chord(9, 'min') : chord(8, 'maj');
      const step = major ? 11 : 10;
      return tipOnly(
        `Between ${sym(I)} and ${sym(target)}, walk the left hand ${n(0)}–${n(step)}–${n(target.root - T)}. ${tail(info.tip)}`,
      );
    }
    case 'pedal': {
      const [a, b] = major ? [chord(5, 'maj', 0), chord(7, 'maj', 0)] : [chord(5, 'min', 0), chord(7, 'min', 0)];
      return with_(
        `Keep the bass on the home note while the chords change above it (${sym(a)}, ${sym(b)}).`,
        `Hold the low ${n(0)} while the right hand moves. ${tail(info.tip)}`,
      );
    }
    case 'inner-line': {
      if (major) {
        const aug = chord(0, 'aug');
        return tipOnly(
          `On ${sym(I)}, nudge the ${n(7)} up to ${tone(aug, 8)} and then ${n(9)} while ${n(0)} and ${n(4)} stay. ${tail(info.tip)}`,
        );
      }
      // Minor tonic: 8 → b7 → 6 (A → G → F♯ over Am).
      return tipOnly(
        `On ${sym(I)}, let the top ${n(0)} slide down to ${n(10)} and then ${tone(chord(0, 'm6'), 9)} while ${n(3)} and ${n(7)} stay. ${tail(info.tip)}`,
      );
    }
    case 'dominant7': {
      const v7 = chord(7, '7');
      const third = major ? n(4) : n(3);
      return tipOnly(`On ${root(v7)} add ${tone(v7, 5)}. That ${tone(v7, 5)} really wants to fall to ${third} — let it, on the next chord.`);
    }
    case 'secondary-dominant': {
      // Major: V7/vi (E7 → Am). Minor: V7/iv (A7 → Dm).
      const target = major ? chord(9, 'min') : chord(5, 'min');
      const dom = mk(target.root + 7, '7');
      return with_(
        `Borrow a dominant 7th that points at the next chord, like ${sym(dom)} just before ${sym(target)}.`,
        `${sym(dom)} has ${article(tone(dom, dom.root - T + 4))} that leans right into the ${root(target)} of ${sym(target)}. Slip it into the last two beats before ${sym(target)}.`,
      );
    }
    case 'borrowed-iv': {
      if (!major) {
        return tipOnly('In a minor key the iv chord is already minor, so that bittersweet sigh is built in. Try this colour on a major-key song.');
      }
      const iv = chord(5, 'min');
      return tipOnly(`${n(5)} to ${sym(iv)}: just let the ${n(9)} drop to ${tone(iv, 8)}. ${tail(info.tip)}`);
    }
    case 'passing-dim': {
      // Major: I → #I° → ii. Minor: III → #III° → iv.
      const from = major ? chord(0, 'maj') : chord(3, 'maj');
      const to = major ? chord(2, 'min') : chord(5, 'min');
      const dim = mk(from.root + 1, 'dim');
      return with_(
        `Slip a diminished chord between two chords a whole step apart (${sym(from)} → ${sym(dim)} → ${sym(to)}).`,
        `The bass climbs by half steps: ${root(from)}, ${root(dim)}, ${root(to)}. ${tail(info.tip)}`,
      );
    }
    case 'two-five': {
      const ii = chord(2, major ? 'm7' : 'm7b5');
      const v7 = chord(7, '7');
      return tipOnly(`${sym(ii)} → ${sym(v7)} → ${sym(I)}: ${info.tip.slice(info.tip.indexOf(': ') + 2)}`);
    }
    default:
      return info;
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const EPS = 1e-9;

function mod12(n: number): PitchClass {
  return ((n % 12) + 12) % 12;
}

type Family = 'major' | 'minor' | 'sus' | 'dim' | 'aug';

const FAMILY: Record<ChordQuality, Family> = {
  maj: 'major', '7': 'major', maj7: 'major', '6': 'major', add9: 'major', '9': 'major', maj9: 'major',
  min: 'minor', m7: 'minor', m6: 'minor', madd9: 'minor', m9: 'minor',
  sus2: 'sus', sus4: 'sus', '7sus4': 'sus',
  dim: 'dim', dim7: 'dim', m7b5: 'dim',
  aug: 'aug',
};

/** Intervals (mod 12) of a quality, without any slash bass. */
function qualityIntervals(q: ChordQuality): Set<number> {
  return new Set(CHORD_INTERVALS[q].map((i) => i % 12));
}

function qualityPcs(chord: Chord): PitchClass[] {
  return [...qualityIntervals(chord.quality)].map((i) => mod12(chord.root + i));
}

function isMajMin(q: ChordQuality): boolean {
  const f = FAMILY[q];
  return f === 'major' || f === 'minor';
}

function isDominantQuality(q: ChordQuality): boolean {
  return q === '7' || q === '9' || q === '7sus4';
}

/** Same chord with a new quality (bass kept unless it would equal the root). */
function withQuality(chord: Chord, quality: ChordQuality): Chord {
  const out: Chord = { root: mod12(chord.root), quality };
  if (chord.bass !== undefined && mod12(chord.bass) !== mod12(chord.root)) out.bass = mod12(chord.bass);
  return out;
}

function mk(root: number, quality: ChordQuality, bass?: number): Chord {
  const c: Chord = { root: mod12(root), quality };
  if (bass !== undefined && mod12(bass) !== c.root) c.bass = mod12(bass);
  return c;
}

function cloneChord(c: Chord): Chord {
  const out: Chord = { root: c.root, quality: c.quality };
  if (c.bass !== undefined) out.bass = c.bass;
  return out;
}

function sameChordIgnoringBass(a: Chord, b: Chord): boolean {
  return mod12(a.root) === mod12(b.root) && a.quality === b.quality;
}

function bassOf(c: Chord): PitchClass {
  return mod12(c.bass ?? c.root);
}

interface Piece {
  chord: Chord;
  beats: number;
}

/** Beats the approach chord takes from the end of a chord of length L (0 = cannot split). */
function approachBeats(L: number): number {
  if (L >= 4 - EPS) return 2;
  if (L >= 2 - EPS) return 1;
  if (L >= 1 - EPS) return L / 2;
  return 0;
}

/** Split a length into two halves; whole beats when possible (3 → 2 + 1). */
function halves(L: number): [number, number] {
  if (Math.abs(L - Math.round(L)) < EPS && Math.round(L) >= 2) {
    const a = Math.ceil(Math.round(L) / 2);
    return [a, L - a];
  }
  return [L / 2, L / 2];
}

/** Split L into [keep, a, b]: keep the first half, two equal quarters (3 → 1+1+1, 2 → 0+1+1). */
function threeWay(L: number): [number, number, number] | null {
  if (L >= 4 - EPS) return [L / 2, L / 4, L / 4];
  if (L >= 3 - EPS) return [L - 2, 1, 1];
  if (L >= 2 - EPS) return [0, L / 2, L / 2];
  return null;
}

function pieces(...ps: Piece[]): Piece[] {
  return ps.filter((p) => p.beats > EPS);
}

interface Ctx {
  chart: ChordChart;
  events: ChordEvent[];
  tonic: PitchClass;
  mode: Mode;
  scale: Set<PitchClass>;
  loops: boolean;
}

function makeCtx(chart: ChordChart): Ctx {
  const events = chart.events;
  const n = events.length;
  const loops =
    n > 0 &&
    Math.abs(events[0].startBeat) < EPS &&
    Math.abs(events[n - 1].startBeat + events[n - 1].beats - chart.totalBeats) < EPS;
  return {
    chart,
    events,
    tonic: keyToPc(chart.key),
    mode: chart.mode,
    scale: new Set(scalePitchClasses(chart.key, chart.mode)),
    loops,
  };
}

/** Degree of a chord root relative to the tonic, in semitones (0–11). */
function rel(ctx: Ctx, c: Chord): number {
  return mod12(c.root - ctx.tonic);
}

/** Index of the event sounding right before event j, or -1. `wrapped` = it comes from the loop. */
function prevIndex(ctx: Ctx, j: number): { i: number; wrapped: boolean } | null {
  const ev = ctx.events;
  if (j > 0) {
    const p = ev[j - 1];
    if (Math.abs(p.startBeat + p.beats - ev[j].startBeat) < EPS) return { i: j - 1, wrapped: false };
    return null;
  }
  if (j === 0 && ctx.loops && ev.length > 1) return { i: ev.length - 1, wrapped: true };
  return null;
}

function nextChord(ctx: Ctx, i: number): Chord | undefined {
  const ev = ctx.events;
  if (i + 1 < ev.length) return ev[i + 1].chord;
  if (ctx.loops && ev.length > 1) return ev[0].chord;
  return undefined;
}

/** A diatonic triad (major/minor only) on a scale pitch class, or undefined. */
function diatonicTriad(ctx: Ctx, root: PitchClass): Chord | undefined {
  if (!ctx.scale.has(root)) return undefined;
  const third = ctx.scale.has(mod12(root + 4)) ? 4 : ctx.scale.has(mod12(root + 3)) ? 3 : -1;
  if (third < 0 || !ctx.scale.has(mod12(root + 7))) return undefined;
  return mk(root, third === 4 ? 'maj' : 'min');
}

function rebuild(chart: ChordChart, plans: Map<number, Piece[]>): ChordChart {
  const events: ChordEvent[] = [];
  chart.events.forEach((e, i) => {
    const plan = plans.get(i);
    if (!plan) {
      events.push({ chord: cloneChord(e.chord), startBeat: e.startBeat, beats: e.beats });
      return;
    }
    let beat = e.startBeat;
    const end = e.startBeat + e.beats;
    plan.forEach((p, k) => {
      // The last piece always ends exactly where the original event ended (no float drift).
      const beats = k === plan.length - 1 ? end - beat : p.beats;
      events.push({ chord: cloneChord(p.chord), startBeat: beat, beats });
      beat += beats;
    });
  });
  return { ...chart, events, totalBeats: chart.totalBeats };
}

/** A candidate change for a tension technique. */
interface Candidate {
  /** Index the technique is anchored on (compared with `targetIndex`). */
  anchor: number;
  /** Event whose plan this is. */
  planIndex: number;
  plan: Piece[];
  /** Lower = more idiomatic. */
  priority: number;
  /** Beat where the new tension sounds (decides the 4-bar block). */
  tensionBeat: number;
}

function choose(ctx: Ctx, cands: Candidate[], targetIndex: number | undefined, limitPerBlock: boolean): Map<number, Piece[]> {
  const plans = new Map<number, Piece[]>();
  const usedBlocks = new Set<number>();
  const blockLen = 4 * Math.max(1, ctx.chart.beatsPerBar);
  const sorted = cands
    .filter((c) => targetIndex === undefined || c.anchor === targetIndex)
    .sort((a, b) => a.priority - b.priority || a.tensionBeat - b.tensionBeat);
  for (const c of sorted) {
    if (plans.has(c.planIndex)) continue;
    const block = Math.floor((c.tensionBeat + EPS) / blockLen);
    if (limitPerBlock && targetIndex === undefined && usedBlocks.has(block)) continue;
    plans.set(c.planIndex, c.plan);
    usedBlocks.add(block);
  }
  return plans;
}

// ─── Per-technique planners ────────────────────────────────────────────────

/** Simple quality changes: returns the new chord or undefined when not applicable. */
function qualityChange(ctx: Ctx, id: string, c: Chord): Chord | undefined {
  const r = rel(ctx, c);
  const major = ctx.mode === 'major';
  switch (id) {
    case 'maj7':
      // Major triads whose major 7th is in the key: I and IV in major, III and VI in minor.
      return c.quality === 'maj' && ctx.scale.has(mod12(c.root + 11)) ? withQuality(c, 'maj7') : undefined;
    case 'm7':
      // Minor triads whose minor 7th is in the key: ii, iii, vi in major; i, iv, v in minor.
      return c.quality === 'min' && ctx.scale.has(mod12(c.root + 10)) ? withQuality(c, 'm7') : undefined;
    case 'add9':
      if (major) return c.quality === 'maj' && (r === 0 || r === 5) ? withQuality(c, 'add9') : undefined;
      if (c.quality === 'min' && (r === 0 || r === 5)) return withQuality(c, 'madd9');
      return c.quality === 'maj' && (r === 3 || r === 8) ? withQuality(c, 'add9') : undefined;
    case 'six':
      if (r !== 0) return undefined;
      if (c.quality === 'maj') return withQuality(c, '6');
      return !major && c.quality === 'min' ? withQuality(c, 'm6') : undefined;
    case 'sus2':
      return r === 0 && (c.quality === 'maj' || c.quality === 'min') ? withQuality(c, 'sus2') : undefined;
    case 'pedal': {
      // Tonic pedal: every chord sits on the home note in the bass.
      if (r === 0) {
        return c.bass !== undefined && mod12(c.bass) !== mod12(c.root) ? mk(c.root, c.quality) : undefined;
      }
      return bassOf(c) === ctx.tonic ? undefined : mk(c.root, c.quality, ctx.tonic);
    }
    default:
      return undefined;
  }
}

function planQualityChanges(ctx: Ctx, id: string, targetIndex: number | undefined): Map<number, Piece[]> {
  const plans = new Map<number, Piece[]>();
  ctx.events.forEach((e, i) => {
    if (targetIndex !== undefined && i !== targetIndex) return;
    const c = qualityChange(ctx, id, e.chord);
    if (c) plans.set(i, [{ chord: c, beats: e.beats }]);
  });
  return plans;
}

function planSus4Resolve(ctx: Ctx, targetIndex: number | undefined): Map<number, Piece[]> {
  const plans = new Map<number, Piece[]>();
  ctx.events.forEach((e, i) => {
    if (targetIndex !== undefined && i !== targetIndex) return;
    const c = e.chord;
    if (rel(ctx, c) !== 7) return;
    const ok = c.quality === 'maj' || c.quality === '7' || (ctx.mode === 'minor' && c.quality === 'min');
    if (!ok || e.beats < 1 - EPS) return;
    const [a, b] = halves(e.beats);
    plans.set(i, pieces({ chord: withQuality(c, c.quality === '7' ? '7sus4' : 'sus4'), beats: a }, { chord: c, beats: b }));
  });
  return plans;
}

function planInnerLine(ctx: Ctx, targetIndex: number | undefined): Map<number, Piece[]> {
  const plans = new Map<number, Piece[]>();
  ctx.events.forEach((e, i) => {
    if (targetIndex !== undefined && i !== targetIndex) return;
    const c = e.chord;
    const r = rel(ctx, c);
    const major = ctx.mode === 'major';
    const isTonicMajor = c.quality === 'maj' && ((major && r === 0) || (!major && r === 3));
    const isTonicMinor = c.quality === 'min' && ((major && r === 9) || (!major && r === 0));
    if (!isTonicMajor && !isTonicMinor) return;
    const split = threeWay(e.beats);
    if (!split) return;
    let line: [Chord, Chord, Chord];
    if (isTonicMinor) {
      // 8 → b7 → 6 (A → G → F♯ over Am).
      line = [c, withQuality(c, 'm7'), withQuality(c, 'm6')];
    } else {
      const next = nextChord(ctx, i);
      line =
        next && mod12(next.root - c.root) === 5
          ? [c, withQuality(c, 'maj7'), withQuality(c, '7')] // 8 → 7 → b7, heading to IV
          : [c, withQuality(c, 'aug'), withQuality(c, '6')]; // 5 → #5 → 6
    }
    const [keep, a, b] = split;
    if (keep <= EPS) {
      // Two-beat chord: keep the chord, then the most telling step of the line.
      const last = isTonicMinor ? line[1] : line[2];
      plans.set(i, pieces({ chord: c, beats: a }, { chord: last, beats: b }));
    } else {
      plans.set(i, pieces({ chord: line[0], beats: keep }, { chord: line[1], beats: a }, { chord: line[2], beats: b }));
    }
  });
  return plans;
}

/** The passing chord for a bass step `p` between `from` and `to`, or undefined. */
function walkingChord(ctx: Ctx, p: PitchClass, from: Chord, to: Chord): Chord | undefined {
  const options: Chord[] = [];
  // 1. Major triad with p as its 3rd: G/B, C/E, F/A — the classic passing slash chords.
  const m1 = diatonicTriad(ctx, mod12(p - 4));
  if (m1 && m1.quality === 'maj') options.push(mk(m1.root, 'maj', p));
  // 2. Root-position triad on p: Am – G – F.
  const m2 = diatonicTriad(ctx, p);
  if (m2) options.push(m2);
  // 3. Minor triad with p as its 3rd: Em/G, Dm/F.
  const m3 = diatonicTriad(ctx, mod12(p - 3));
  if (m3 && m3.quality === 'min') options.push(mk(m3.root, 'min', p));
  return options.find((o) => !sameChordIgnoringBass(o, from) && !sameChordIgnoringBass(o, to));
}

function planWalkingBass(ctx: Ctx, targetIndex: number | undefined): Map<number, Piece[]> {
  const plans = new Map<number, Piece[]>();
  ctx.events.forEach((target, j) => {
    if (targetIndex !== undefined && j !== targetIndex) return;
    const prev = prevIndex(ctx, j);
    if (!prev || plans.has(prev.i)) return;
    const from = ctx.events[prev.i];
    const a = approachBeats(from.beats);
    if (a <= EPS) return;
    const b0 = bassOf(from.chord);
    const b1 = bassOf(target.chord);
    const d = mod12(b1 - b0);
    let between: PitchClass[] = [];
    if (d === 3 || d === 4) {
      between = [...ctx.scale].filter((s) => mod12(s - b0) > 0 && mod12(s - b0) < d);
    } else if (d === 8 || d === 9) {
      const down = 12 - d;
      between = [...ctx.scale].filter((s) => mod12(b0 - s) > 0 && mod12(b0 - s) < down);
    }
    if (between.length !== 1) return;
    const chord = walkingChord(ctx, between[0], from.chord, target.chord);
    if (!chord) return;
    plans.set(prev.i, pieces({ chord: from.chord, beats: from.beats - a }, { chord, beats: a }));
  });
  return plans;
}

/** Secondary dominant targets by preference (semitones above the tonic). */
const SECONDARY_TARGETS: Record<Mode, number[]> = {
  major: [9, 2, 7, 4, 5], // vi, ii, V, iii, IV
  minor: [5, 8, 3, 7, 10], // iv, VI, III, v, VII
};

function secondaryDominantCands(ctx: Ctx): Candidate[] {
  const out: Candidate[] = [];
  const prefs = SECONDARY_TARGETS[ctx.mode];
  ctx.events.forEach((target, j) => {
    const t = target.chord;
    const pr = prefs.indexOf(rel(ctx, t));
    if (pr < 0 || !isMajMin(t.quality)) return;
    const prev = prevIndex(ctx, j);
    if (!prev) return;
    const from = ctx.events[prev.i];
    const domRoot = mod12(t.root + 7);
    const priority = pr * 2 + (prev.wrapped ? 1 : 0);
    if (mod12(from.chord.root) === domRoot) {
      // Already the right root (e.g. E before Am): make it a full dominant 7th.
      if (isDominantQuality(from.chord.quality) || FAMILY[from.chord.quality] !== 'major') return;
      out.push({ anchor: j, planIndex: prev.i, priority, tensionBeat: from.startBeat, plan: [{ chord: mk(domRoot, '7'), beats: from.beats }] });
      return;
    }
    const a = approachBeats(from.beats);
    if (a <= EPS) return;
    out.push({
      anchor: j,
      planIndex: prev.i,
      priority,
      tensionBeat: from.startBeat + from.beats - a,
      plan: pieces({ chord: from.chord, beats: from.beats - a }, { chord: mk(domRoot, '7'), beats: a }),
    });
  });
  return out;
}

function passingDimCands(ctx: Ctx): Candidate[] {
  const out: Candidate[] = [];
  ctx.events.forEach((target, j) => {
    const prev = prevIndex(ctx, j);
    if (!prev) return;
    const from = ctx.events[prev.i];
    const t = target.chord;
    if (FAMILY[t.quality] === 'dim' || FAMILY[from.chord.quality] === 'dim') return;
    if (mod12(t.root - from.chord.root) !== 2) return; // whole step up
    const a = approachBeats(from.beats);
    if (a <= EPS) return;
    const iToII = rel(ctx, from.chord) === 0 && rel(ctx, t) === 2;
    out.push({
      anchor: j,
      planIndex: prev.i,
      priority: (iToII ? 0 : 2) + (prev.wrapped ? 1 : 0),
      tensionBeat: from.startBeat + from.beats - a,
      plan: pieces({ chord: from.chord, beats: from.beats - a }, { chord: mk(from.chord.root + 1, 'dim'), beats: a }),
    });
  });
  return out;
}

function twoFiveCands(ctx: Ctx): Candidate[] {
  const out: Candidate[] = [];
  const ii = mk(ctx.tonic + 2, ctx.mode === 'major' ? 'm7' : 'm7b5');
  const v7 = mk(ctx.tonic + 7, '7');
  ctx.events.forEach((target, j) => {
    if (rel(ctx, target.chord) !== 0 || !isMajMin(target.chord.quality)) return;
    const prev = prevIndex(ctx, j);
    if (!prev) return;
    const from = ctx.events[prev.i];
    const fr = rel(ctx, from.chord);
    if (fr === 0) return;
    const priority = prev.wrapped ? 1 : 0;
    const L = from.beats;
    if (fr === 7) {
      // V before I that is already approached by ii (Dm7 | G7 | C): the ii–V is already there.
      // Only colour a plain V triad into V7; never squeeze the existing ii into V's bar.
      const before = prevIndex(ctx, prev.i);
      const bc = before ? ctx.events[before.i].chord : undefined;
      const hasTwo = bc !== undefined && before?.i !== j && rel(ctx, bc) === 2 && (FAMILY[bc.quality] === 'minor' || FAMILY[bc.quality] === 'dim');
      if (hasTwo) {
        if (!isDominantQuality(from.chord.quality) && FAMILY[from.chord.quality] === 'major') {
          out.push({ anchor: j, planIndex: prev.i, priority, tensionBeat: from.startBeat, plan: [{ chord: withQuality(from.chord, '7'), beats: L }] });
        }
        return;
      }
    }
    if (fr === 7 || fr === 2) {
      // The chord before I is already V or ii: turn it into a full ii7–V7.
      if (L >= 1 - EPS) {
        const [a, b] = halves(L);
        out.push({ anchor: j, planIndex: prev.i, priority, tensionBeat: from.startBeat, plan: pieces({ chord: ii, beats: a }, { chord: v7, beats: b }) });
      } else if (fr === 7 && !isDominantQuality(from.chord.quality)) {
        out.push({ anchor: j, planIndex: prev.i, priority, tensionBeat: from.startBeat, plan: [{ chord: v7, beats: L }] });
      }
      return;
    }
    const split = threeWay(L);
    if (!split) return;
    const [keep, a, b] = split;
    out.push({
      anchor: j,
      planIndex: prev.i,
      priority,
      tensionBeat: from.startBeat + keep,
      plan: pieces({ chord: from.chord, beats: keep }, { chord: ii, beats: a }, { chord: v7, beats: b }),
    });
  });
  return out;
}

const BORROWED_MINOR: Partial<Record<ChordQuality, ChordQuality>> = {
  maj: 'min',
  maj7: 'min',
  add9: 'madd9',
  '6': 'm6',
};

function borrowedIvCands(ctx: Ctx): Candidate[] {
  if (ctx.mode !== 'major') return []; // iv is already minor in a minor key
  const out: Candidate[] = [];
  ctx.events.forEach((e, i) => {
    const c = e.chord;
    const minorQ = BORROWED_MINOR[c.quality];
    if (rel(ctx, c) !== 5 || !minorQ || e.beats < 1 - EPS) return;
    const next = nextChord(ctx, i);
    const beforeHome = next !== undefined && rel(ctx, next) === 0;
    const [a, b] = halves(e.beats);
    out.push({
      anchor: i,
      planIndex: i,
      priority: beforeHome ? 0 : 1,
      tensionBeat: e.startBeat + a,
      plan: pieces({ chord: c, beats: a }, { chord: mk(c.root, minorQ), beats: b }),
    });
  });
  return out;
}

function dominant7Cands(ctx: Ctx): Candidate[] {
  const out: Candidate[] = [];
  ctx.events.forEach((e, i) => {
    const c = e.chord;
    const r = rel(ctx, c);
    if (r === 7 && (c.quality === 'maj' || (ctx.mode === 'minor' && c.quality === 'min'))) {
      // In minor, v becomes V7 (raised leading tone, as in harmonic minor).
      out.push({ anchor: i, planIndex: i, priority: 0, tensionBeat: e.startBeat, plan: [{ chord: withQuality(c, '7'), beats: e.beats }] });
      return;
    }
    // A chromatic major chord that resolves down a 5th (e.g. E → Am in C) is a dominant in disguise.
    if (c.quality !== 'maj' || r === 0 || r === 5) return;
    const diatonic = qualityPcs(c).every((p) => ctx.scale.has(p));
    const next = nextChord(ctx, i);
    if (!diatonic && next && mod12(next.root - c.root) === 5) {
      out.push({ anchor: i, planIndex: i, priority: 1, tensionBeat: e.startBeat, plan: [{ chord: withQuality(c, '7'), beats: e.beats }] });
    }
  });
  return out;
}

function planTurnaround(ctx: Ctx, targetIndex: number | undefined): Map<number, Piece[]> {
  const plans = new Map<number, Piece[]>();
  const ev = ctx.events;
  const n = ev.length;
  if (n === 0) return plans;
  const li = n - 1;
  if (targetIndex !== undefined && targetIndex !== li) return plans;
  const home = ev[0].chord;
  const r = mod12(home.root);
  const last = ev[li];
  const L = last.beats;
  const dom = mk(r + 7, '7');
  if (mod12(last.chord.root) === r) {
    if (L >= 4 - EPS) {
      const minorHome = ctx.mode === 'minor' && r === ctx.tonic && FAMILY[home.quality] === 'minor';
      const six = minorHome ? mk(r + 8, 'maj7') : mk(r + 9, 'm7');
      const two = minorHome ? mk(r + 2, 'm7b5') : mk(r + 2, 'm7');
      const q = L / 4;
      plans.set(li, [
        { chord: last.chord, beats: q },
        { chord: six, beats: q },
        { chord: two, beats: q },
        { chord: dom, beats: q },
      ]);
    } else if (L >= 2 - EPS) {
      plans.set(li, [{ chord: last.chord, beats: L - 1 }, { chord: dom, beats: 1 }]);
    }
    return plans;
  }
  if (mod12(last.chord.root) === mod12(r + 7)) {
    if (!isDominantQuality(last.chord.quality)) plans.set(li, [{ chord: dom, beats: L }]);
    return plans;
  }
  if (L < 1 - EPS) return plans;
  const [a, b] = halves(L);
  plans.set(li, pieces({ chord: last.chord, beats: a }, { chord: dom, beats: b }));
  return plans;
}

/**
 * Apply a technique to a chart, returning a NEW chart (input untouched). Harmony techniques change
 * chord qualities/insert chords (splitting a chord's duration, e.g. last 1–2 beats become the approach
 * chord). Voicing/rhythm-only techniques ('inversions','open-voicing','top-line','anticipation','fill')
 * return the chart unchanged (they are applied in voicing/patterns, or are just practised).
 * `targetIndex` limits to one chord event (default: all applicable, but tension techniques apply at
 * most once per 4 bars — "less is more").
 *
 * What each harmony technique does (examples in C on C–G–Am–F, one bar each):
 * - maj7: major triads whose maj7 is in the key (I, IV) → Cmaj7 G Am Fmaj7.
 * - m7: minor triads whose b7 is in the key (ii, iii, vi) → Am7.
 * - add9 / six / sus2: I and IV get add9; I gets 6; I gets sus2 (minor keys: i → madd9 / m6 / sus2).
 * - sus4-resolve: V → Vsus4 for the first half, then V.
 * - walking-bass: a passing chord on the bass note between two chords a 3rd apart (C → G/B → Am,
 *   Am → G → F), in the last 1–2 beats of the first chord.
 * - pedal: every chord over the tonic in the bass (G/C, Am/C, F/C).
 * - inner-line: I → I, Iaug, I6 (or Imaj7, I7 when heading to IV); vi/i → m, m7, m6.
 * - dominant7: V → V7 (and chromatic majors resolving down a 5th).
 * - secondary-dominant: dominant 7th of the next chord in the last beats (G | E7 → Am).
 * - borrowed-iv: IV → IV for the first half, iv for the second (preferably right before I).
 * - passing-dim: between chords a whole step apart, a dim chord a half step below the arrival
 *   (C → C#dim → Dm; preferably I → ii).
 * - two-five: before I, the preceding chord keeps its first half and the rest becomes ii7–V7
 *   (a preceding V or ii becomes ii7–V7 outright). When the V before I is already approached by ii
 *   (Dm7 | G7 | C), only a plain V triad becomes V7. Minor keys use iiø7–V7.
 * - turnaround: the last chord steers back to the first: I → I vi7 ii7 V7 (quarters of the bar),
 *   otherwise its second half becomes V7 of the first chord.
 */
export function applyColour(chart: ChordChart, techniqueId: string, opts?: { targetIndex?: number }): ChordChart {
  getTechnique(techniqueId); // validates the id
  const ctx = makeCtx(chart);
  const t = opts?.targetIndex;
  let plans: Map<number, Piece[]>;
  switch (techniqueId) {
    case 'maj7':
    case 'm7':
    case 'add9':
    case 'six':
    case 'sus2':
    case 'pedal':
      plans = planQualityChanges(ctx, techniqueId, t);
      break;
    case 'sus4-resolve':
      plans = planSus4Resolve(ctx, t);
      break;
    case 'inner-line':
      plans = planInnerLine(ctx, t);
      break;
    case 'walking-bass':
      plans = planWalkingBass(ctx, t);
      break;
    case 'dominant7':
      plans = choose(ctx, dominant7Cands(ctx), t, true);
      break;
    case 'secondary-dominant':
      plans = choose(ctx, secondaryDominantCands(ctx), t, true);
      break;
    case 'borrowed-iv':
      plans = choose(ctx, borrowedIvCands(ctx), t, true);
      break;
    case 'passing-dim':
      plans = choose(ctx, passingDimCands(ctx), t, true);
      break;
    case 'two-five':
      plans = choose(ctx, twoFiveCands(ctx), t, true);
      break;
    case 'turnaround':
      plans = planTurnaround(ctx, t);
      break;
    default:
      // 'inversions', 'open-voicing', 'top-line', 'anticipation', 'fill'
      plans = new Map();
  }
  return rebuild(chart, plans);
}

// ─── Colour map ─────────────────────────────────────────────────────────────

export interface ColourMap {
  chordTones: PitchClass[];
  /** Colour tones that sound good on this chord with a label like '7', 'maj7', '9', '6', 'sus4'. */
  colourTones: { pc: PitchClass; label: string }[];
  /** Notes that always sound OK over this chord in this key (major/minor pentatonic intersected sensibly). */
  safe: PitchClass[];
  /** Tension notes and the chord tone they want to resolve to. */
  tensions: { pc: PitchClass; resolvesTo: PitchClass; label: string }[];
}

/**
 * Rules:
 * - chordTones: the chord's pitch classes (root first; a foreign slash bass is included last).
 * - colourTones (never duplicating a chord tone):
 *   major chords: '9', then 'maj7' when the major 7th is in the key (I, IV) otherwise '7' (V and
 *   chromatic dominants), then '6'; dominant-function chords (V or a 7th quality) also get 'sus4'.
 *   minor chords: '7', and '9' when the 9th is in the key (or on the tonic).
 *   sus chords: '7' (and '9' on sus4, '6' on sus2). dim: '7' (half-diminished). aug: '7'.
 * - tensions: the 4th wants to fall to the 3rd ('sus4'); on sus chords the sus tone resolves to the
 *   3rd that fits the key ('sus4' / 'sus2').
 * - safe: the key's pentatonic (major pentatonic in major keys, minor pentatonic in minor keys) minus
 *   any note a half step above a chord tone and minus the "wrong" third against the chord's third,
 *   plus the chord tones. Sorted ascending.
 */
export function colourMap(chord: Chord, key: KeyName, mode: Mode = 'major'): ColourMap {
  const root = mod12(chord.root);
  const tonic = keyToPc(key);
  const scale = new Set(scalePitchClasses(key, mode));
  const chordTones = chordPitchClasses(chord);
  const ints = qualityIntervals(chord.quality);
  const fam = FAMILY[chord.quality];

  const colourTones: { pc: PitchClass; label: string }[] = [];
  const add = (interval: number, label: string): void => {
    const p = mod12(root + interval);
    if (chordTones.includes(p) || colourTones.some((c) => c.pc === p)) return;
    colourTones.push({ pc: p, label });
  };
  const seventhByKey = (): void => {
    if (ints.has(10) || ints.has(11)) return;
    if (scale.has(mod12(root + 11)) && !scale.has(mod12(root + 10))) add(11, 'maj7');
    else add(10, '7');
  };
  const isV = mod12(root - tonic) === 7;

  switch (fam) {
    case 'major': {
      const dominant = isV || isDominantQuality(chord.quality);
      add(2, '9');
      if (!ints.has(10) && !ints.has(11)) {
        if (!dominant && scale.has(mod12(root + 11))) add(11, 'maj7');
        else add(10, '7');
      }
      add(9, '6');
      if (dominant) add(5, 'sus4');
      break;
    }
    case 'minor':
      add(10, '7');
      if (scale.has(mod12(root + 2)) || root === tonic) add(2, '9');
      break;
    case 'sus':
      seventhByKey();
      if (chord.quality === 'sus2') add(9, '6');
      else add(2, '9');
      break;
    case 'dim':
      add(10, '7');
      break;
    case 'aug':
      add(10, '7');
      break;
  }

  const tensions: { pc: PitchClass; resolvesTo: PitchClass; label: string }[] = [];
  const third = ints.has(4) ? 4 : ints.has(3) ? 3 : -1;
  if ((fam === 'major' || fam === 'minor') && third > 0) {
    tensions.push({ pc: mod12(root + 5), resolvesTo: mod12(root + third), label: 'sus4' });
  } else if (fam === 'sus') {
    const t3 = scale.has(mod12(root + 4)) || !scale.has(mod12(root + 3)) ? 4 : 3;
    const resolvesTo = mod12(root + t3);
    if (ints.has(5)) tensions.push({ pc: mod12(root + 5), resolvesTo, label: 'sus4' });
    if (ints.has(2)) tensions.push({ pc: mod12(root + 2), resolvesTo, label: 'sus2' });
  }

  const penta = (mode === 'major' ? [0, 2, 4, 7, 9] : [0, 3, 5, 7, 10]).map((i) => mod12(tonic + i));
  const wrongThird = third === 4 ? mod12(root + 3) : third === 3 ? mod12(root + 4) : -1;
  const safeSet = new Set<PitchClass>(chordTones);
  for (const p of penta) {
    if (p === wrongThird) continue;
    if (chordTones.some((t) => mod12(p - t) === 1)) continue; // minor 9th against a chord tone
    safeSet.add(p);
  }
  const safe = [...safeSet].sort((a, b) => a - b);

  return { chordTones, colourTones, safe, tensions };
}

// ─── Played-chord feedback ──────────────────────────────────────────────────

const TONE_WORDS: Record<string, string> = {
  '7': 'the 7th',
  maj7: 'the major 7th',
  '9': 'the 9th',
  '6': 'the 6th',
  dim7: 'the diminished 7th',
};

const ORDINAL = ['', 'First', 'Second', 'Third'];

/** Chord quality for a third-type plus added colour labels, if one exists. */
function qualityFor(base: Family | 'sus4' | 'sus2', labels: string[]): ChordQuality | undefined {
  const k = [...labels].sort().join('+');
  const table: Record<string, Record<string, ChordQuality>> = {
    major: { '': 'maj', '7': '7', maj7: 'maj7', '9': 'add9', '6': '6', '7+9': '9', '9+maj7': 'maj9' },
    minor: { '': 'min', '7': 'm7', '9': 'madd9', '6': 'm6', '7+9': 'm9' },
    sus4: { '': 'sus4', '7': '7sus4' },
    sus2: { '': 'sus2' },
    dim: { '': 'dim', '7': 'm7b5', dim7: 'dim7' },
    aug: { '': 'aug' },
    sus: {},
  };
  return table[base][k];
}

/**
 * Compare what was played with the expected chord and name the colour, e.g.
 * "You added the 7th — Am7. Warmer!" / "Sus4 resolving to the 3rd — tension and release!" /
 * "First inversion — smooth voice leading." Returns null if it's just the plain chord in root position
 * or if it doesn't fit the expected chord at all.
 * `previous` = notes played just before (to detect resolutions like sus4→3).
 *
 * Details:
 * - Fits = every played note is a chord tone of `expected` or a colour tone on its root (2/9, 4,
 *   6, b7, maj7; sus chords accept either 3rd), the expected root is present (or `identifyChord`
 *   with the hint finds the same root), and `identifyChord` accepts the notes at all.
 * - Colour is named relative to `expected`: playing exactly the expected Cmaj7 is not "adding" a
 *   maj7. An expected slash bass is not reported as an inversion.
 * - `mode` (the chart's mode, default major) spells the names: Bbmaj7 in D minor, not A#maj7.
 * - Priority of the main message: sus4→3 resolution > sus chord > added tones > inversion / slash
 *   bass > open voicing (span > 12 semitones with a gap wider than a 4th between neighbours). Inversion and open voicing are appended as short
 *   "…, too." remarks when something else leads.
 */
export function describePlayed(
  expected: Chord,
  played: Midi[],
  key: KeyName,
  previous?: Midi[],
  mode: Mode = 'major',
): ColourFeedback | null {
  if (played.length === 0) return null;
  const root = mod12(expected.root);
  const rels = new Set(played.map((m) => mod12(m - root)));
  const expInts = qualityIntervals(expected.quality);
  const fam = FAMILY[expected.quality];

  // 1. Does it fit the expected chord?
  const allowed = new Set<number>(expInts);
  if (fam === 'major' || fam === 'minor' || fam === 'sus') {
    for (const i of [0, 2, 5, 7, 9, 10, 11]) allowed.add(i);
    if (fam === 'sus') {
      allowed.add(3);
      allowed.add(4);
    }
  } else if (fam === 'dim') {
    allowed.add(9);
    allowed.add(10);
  } else {
    allowed.add(10);
    allowed.add(11);
  }
  if (![...rels].every((r) => allowed.has(r))) return null;
  const match = identifyChord(played, expected, key, mode);
  if (!match) return null;
  if (!rels.has(0) && mod12(match.chord.root) !== root) return null;

  const lowest = Math.min(...played);
  const highest = Math.max(...played);
  const bassPc = mod12(lowest);
  const bassRel = mod12(lowest - root);
  const has3 = rels.has(3) || rels.has(4);
  const has4 = rels.has(5);
  const has2 = rels.has(2);

  // Third type of what was played.
  let base: Family | 'sus4' | 'sus2';
  if (fam === 'dim' || fam === 'aug') base = fam;
  else if (has3) base = rels.has(4) ? 'major' : 'minor';
  else if (has4) base = 'sus4';
  else if (has2) base = 'sus2';
  else base = fam === 'sus' ? (expInts.has(5) ? 'sus4' : 'sus2') : fam;

  // Added colour tones (beyond what the expected chord already contains).
  const labelFor = (i: number): string | undefined => {
    if (fam === 'dim') return i === 9 ? 'dim7' : i === 10 ? '7' : undefined;
    if (i === 10) return '7';
    if (i === 11) return 'maj7';
    if (i === 2) return base === 'sus2' ? undefined : '9';
    if (i === 9) return '6';
    return undefined;
  };
  const added: string[] = [];
  for (const i of [10, 11, 2, 9]) {
    if (!rels.has(i) || expInts.has(i)) continue;
    const l = labelFor(i);
    if (l) added.push(l);
  }

  const symbolFor = (labels: string[]): string => {
    const q = qualityFor(base, labels);
    if (q) return chordSymbol(mk(root, q, bassPc), key, mode);
    return mod12(match.chord.root) === root ? match.symbol : chordSymbol(expected, key, mode);
  };
  // Labels already in the expected chord still belong in the symbol (Cmaj7 + 9 → Cmaj9).
  const allLabels: string[] = [];
  for (const i of [10, 11, 2, 9]) {
    if (!rels.has(i)) continue;
    const l = labelFor(i);
    if (l && (fam !== 'sus' || i !== 2)) allLabels.push(l);
  }
  const sym = symbolFor(allLabels);

  const parts: { message: string; techniqueId: string }[] = [];

  // 2. Sus4 → 3 resolution.
  let resolved = false;
  if (previous && previous.length > 0 && has3 && !has4) {
    const prevRels = new Set(previous.map((m) => mod12(m - root)));
    const susShape = [...prevRels].every((r) => [0, 2, 5, 7, 10].includes(r));
    if (susShape && prevRels.has(5) && !prevRels.has(3) && !prevRels.has(4)) {
      parts.push({ message: 'Sus4 resolving to the 3rd — tension and release!', techniqueId: 'sus4-resolve' });
      resolved = true;
    }
  }

  // 3. Sus chord (only when the expected chord was not already sus).
  if (!resolved && fam !== 'sus' && (fam === 'major' || fam === 'minor') && !has3) {
    if (has4) {
      parts.push({ message: `Sus4 — ${sym}. Hold that 4th, then let it fall to the 3rd!`, techniqueId: 'sus4-resolve' });
    } else if (has2) {
      parts.push({ message: `Sus2 — ${sym}. Open and airy!`, techniqueId: 'sus2' });
    }
  }

  // 4. Added tones.
  if (added.length > 0) {
    const first = added[0];
    const techniqueId =
      first === '7' ? (base === 'minor' ? 'm7' : 'dominant7') : first === 'maj7' ? 'maj7' : first === '9' ? 'add9' : first === '6' ? 'six' : 'dominant7';
    let message: string;
    if (parts.length > 0) {
      message = `Plus ${added.map((l) => TONE_WORDS[l]).join(' and ')} — ${sym}.`;
    } else if (added.length > 1) {
      message = `You added ${added.map((l) => TONE_WORDS[l]).join(' and ')} — ${sym}. Lush!`;
    } else if (first === '7' && base === 'minor') {
      message = `You added the 7th — ${sym}. Warmer!`;
    } else if (first === '7') {
      message = `You added the 7th — ${sym}. Feel it pulling somewhere!`;
    } else if (first === 'maj7') {
      message = `Major 7th — ${sym}. Dreamy!`;
    } else if (first === '9') {
      message = `You added the 9th — ${sym}. Sparkly!`;
    } else if (first === '6') {
      message = `Added 6th — ${sym}. Sweet and a little vintage.`;
    } else {
      message = `You added ${TONE_WORDS[first]} — ${sym}. Spooky!`;
    }
    parts.push({ message, techniqueId });
  }

  // 5. Inversion / slash bass (unless the chart asked for that bass).
  const expectedBass = bassOf(expected);
  if (bassRel !== 0 && bassPc !== expectedBass) {
    let inv = 0;
    if (bassRel === 3 || bassRel === 4) inv = 1;
    else if (bassRel === 6 || bassRel === 7 || bassRel === 8) inv = 2;
    else if ((bassRel === 9 || bassRel === 10 || bassRel === 11) && (expInts.has(bassRel) || added.length > 0)) inv = 3;
    const name = chordToneName(expected, bassPc, key, mode);
    if (parts.length === 0) {
      const message =
        inv === 1
          ? 'First inversion — smooth voice leading.'
          : inv === 2
            ? 'Second inversion — the 5th in the bass gives it a floating feel.'
            : inv === 3
              ? 'Third inversion — the 7th in the bass wants to step down.'
              : `${name} in the bass — a slash chord, ${sym}.`;
      parts.push({ message, techniqueId: 'inversions' });
    } else {
      parts.push({
        message: inv > 0 ? `Nice ${ORDINAL[inv].toLowerCase()} inversion, too.` : `With ${name} in the bass, too.`,
        techniqueId: 'inversions',
      });
    }
  }

  // 6. Open voicing: spans more than an octave AND has a real gap (wider than a 4th) between
  // neighbouring notes — a close-position 9th chord (A C E G B) spans 14 but is not "open".
  const sorted = [...new Set(played)].sort((a, b) => a - b);
  const hasGap = sorted.some((m, i) => i > 0 && m - sorted[i - 1] > 5);
  if (highest - lowest > 12 && hasGap) {
    parts.push(
      parts.length === 0
        ? { message: 'Open voicing — spread out wide. Big, rich sound!', techniqueId: 'open-voicing' }
        : { message: 'Nicely spread out, too.', techniqueId: 'open-voicing' },
    );
  }

  if (parts.length === 0) return null;
  return { message: parts.map((p) => p.message).join(' '), techniqueId: parts[0].techniqueId };
}
