/**
 * Styles (rhythm + texture patterns) and the arrangement engine:
 *   arrange(chart, styleId) → Arrangement (notes + steps).
 * Song harmony (chart) and pattern (style) are independent: any chart × any style.
 *
 * Internals
 * - A style is a StyleInfo plus a bar pattern: a list of per-hand "cells"
 *   { hand, beat, beats, sel, velocity } generated for a given number of beats per bar.
 *   `beat`/`beats` are on a STRAIGHT grid; offbeat 8ths (x.5) are moved to x + swing when arranging
 *   (0.5 → straight, 0.66 → swung). Ends are mapped the same way, so swung 8ths last 0.66 / 0.34.
 * - RH `sel`: 'all' | 'top' | 'bottom' | 'middle' | 'upper' | 'second' | index (clamped) | 'passing' |
 *   'push' | { deg }. 'upper' = every note but the bottom one, played together (3 notes → the top two;
 *   2 → the top note; a 4-note 7th → v[1..3], e.g. Gmaj7 B3 D4 F#4 G4 → D4 F#4 G4 — that keeps the
 *   7th a semitone under the root (F#4–G4), the same close cluster 'all' plays on that voicing). 'second' = the second note from the top (3 notes → the middle, like 'middle'; 2 → the
 *   bottom note, so a simplified top-second-bottom figure keeps its shape; 4 → v[2]).
 *   'push' (ballad-push, "and" of 4) is an anticipation: when it ends exactly at a chord change it
 *   plays the NEXT chord's voicing an eighth early and is tied over the bar line (the next chord's
 *   RH strike on its first beat is left out and the push note lasts through it). Its step counts as
 *   the next chord (chordIndex / isChordChange). Elsewhere it re-strikes the current chord. The loop
 *   seam pushes into the first chord, but beat 1 of the chart keeps its strike (the song has to start).
 *   LH `sel`: 'bass' (root + octave; root only when simplified) | 'root' | 'fifth' | 'octave' |
 *   'held' | 'inner' | 'approach' | { deg }.
 *   'held' (rocking, cascade: the LH's only note) is the root's octave (root + 12) when the whole loop's
 *   octaves stay at or below A3 (HELD_TOP), else the root itself — decided once per loop, so the line
 *   keeps its shape (a walk-down still walks down) and the only LH note never drifts up to middle C in
 *   keys where the voice-led roots sit high (on the sheets it is G3 D3 E3 C3, as written). 'inner' (ballad-sync's middle 8th) is 'fifth',
 *   except where 'fifth' would be the bass an octave up (a slash chord whose bass has no fifth among the
 *   chord tones, G/B, Am/G, C/E): there it is the chord's own fifth (else root, else third) above the
 *   bass, so the figure stays low–middle–octave instead of striking the octave twice.
 * - `{ deg }` (the boogie styles) names one scale degree of the chord: R b3 3 5 b5 6 b7 8, where '3'
 *   is the chord's own third (minor for the minor family) and '5' its own fifth (b5 for dim, #5 for
 *   aug). In the LH it is that many semitones above the event's bass note (so C7 walks C E G A B♭ A G
 *   E, and a dyad is two cells). In the RH the whole riff is built on ONE base per event (the chord
 *   root nearest D4, from G3 up, with base + 12 inside the RH range), never shifted note by note, so
 *   the riff keeps its shape on every chord. RH `{deg}` notes skip the voicing and leave the floors.
 * - `lhSimple` (ArrangeOptions): 'bass', 'octave' and 'held' cells play the single root (one LH note).
 * - The pattern is laid on the chart's bar grid (bars at multiples of beatsPerBar from beat 0). Each
 *   chord event takes the cells that START inside it (cells are truncated to the event end), so
 *   events longer than a bar repeat the bar pattern and shorter ones take part of it. When an event
 *   starts mid-bar and a hand has no cell starting exactly there, the cell(s) of that hand sounding at
 *   that moment are re-struck at the chord change, so every chord change is played.
 * - Sheet voicing: the five sheet styles (SHEET_STYLE_IDS) play the RH shapes written on the G-major
 *   sheets — G = B3 D4 G4, D = D4 F#4 A4 (root position), Em = B3 E4 G4, C = C4 E4 G4 — whenever every
 *   chord of the chart is exactly one of those four (no slash bass), unless `simplify` or
 *   `sheetVoicing: false`; 'kick-bass' then also uses lhLowest 43 (LH G2 / D3 E3 C3, as written).
 *   See sheetVoicingApplies. Everywhere else (other keys, other chords) the voice-leading below applies.
 * - Voicings come from core/voicing. A chart that repeats a progression (C F G Am ×4) is voiced as
 *   ONE loop (the wrap back to the first chord counts) and that voicing is reused on every pass, so a
 *   chord always has the same hand position and bass octave. The RH is kept above the LH's highest
 *   note of each chord so the hands never need the same key.
 * - LH 'fifth' under a slash chord (G/C, C/E, Am/C) stays with the bass: the perfect fifth above the
 *   bass when it is a chord tone (G/C → C–G), otherwise the bass an octave up — so a pedal stays a pedal.
 * - Re-strikes: within one hand, a note always ends (at least 0.05 beat) before the same MIDI note
 *   starts again; identical notes starting together are merged.
 * - 'gospel' passing chord: on the last beat of each chord event (when the next chord has a different
 *   bass), the RH plays a diminished-7th chord built a semitone below the next bass note (from above
 *   if that would fall below the LH range) and the LH plays that approach note — the classic
 *   chromatic "passing diminished" that resolves up by step into the next chord (C → C#°7 → Dm).
 *   The chart is treated as a loop: the last event leads into the first.
 */
import type {
  Arrangement,
  Chord,
  ChordChart,
  ChordQuality,
  ChordEvent,
  DrumPattern,
  Hand,
  HandsMode,
  Midi,
  NoteEvent,
  PedalAdvice,
  StyleFeel,
  StyleGroup,
  StyleInfo,
  Step,
} from './types';
import { CHORD_INTERVALS, chordAtBeat, chordsEqual, pc } from './theory';
import { DEFAULT_BASS_LOWEST, DEFAULT_RH_RANGE, bassNotes, voiceChord, voiceSequence, voicingTones } from './voicing';
import { fitNotesToKeyboard, isSmallKeyboard, type KeyboardRange } from './keyboardFit';

// ─── Cells ──────────────────────────────────────────────────────────────────

/** A chord degree: semitones above the root (see degSemis). */
type Deg = 'R' | 'b3' | '3' | '5' | 'b5' | '6' | 'b7' | '8';
type RhSel = 'all' | 'top' | 'bottom' | 'middle' | 'upper' | 'second' | 'passing' | 'push' | number | { deg: Deg };
type LhSel = 'bass' | 'root' | 'fifth' | 'octave' | 'held' | 'inner' | 'approach' | { deg: Deg };

type Cell =
  | { hand: 'R'; beat: number; beats: number; sel: RhSel; velocity: number }
  | { hand: 'L'; beat: number; beats: number; sel: LhSel; velocity: number };

interface StyleDef {
  info: StyleInfo;
  /** The bar pattern for a bar of `bpb` beats (straight grid). */
  cells: (bpb: number) => Cell[];
}

/** Keep cells inside the bar: drop those starting at/after the bar end, clip their length. */
function fit(bpb: number, cells: Cell[]): Cell[] {
  const out: Cell[] = [];
  for (const c of cells) {
    if (c.beat < 0 || c.beat >= bpb - 1e-9) continue;
    const beats = Math.min(c.beats, bpb - c.beat);
    if (beats > 1e-9) out.push({ ...c, beats });
  }
  return out;
}

const R = (beat: number, beats: number, sel: RhSel, velocity: number): Cell => ({ hand: 'R', beat, beats, sel, velocity });
const L = (beat: number, beats: number, sel: LhSel, velocity: number): Cell => ({ hand: 'L', beat, beats, sel, velocity });

function range(n: number, step = 1): number[] {
  const out: number[] = [];
  for (let x = 0; x < n - 1e-9; x += step) out.push(x);
  return out;
}

/** Root on 1 and the fifth on 3 (or halfway through other bar lengths). */
function rootFifth(bpb: number, rootSel: LhSel, vRoot: number, vFifth: number, len = 2): Cell[] {
  if (bpb < 3) return [L(0, bpb, rootSel, vRoot)];
  const half = bpb === 3 ? 2 : Math.floor(bpb / 2);
  return [L(0, Math.min(len, half), rootSel, vRoot), L(half, Math.min(len, bpb - half), 'fifth', vFifth)];
}

const STRAIGHT_8THS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];

/**
 * The boogie shuffle left hand: an 8th-note dyad on every half beat, root plus the 5th on the first
 * beat of each pair and the 6th on the second (C+G C+G C+A C+A C+G C+G C+A C+A), on-beats accented.
 */
function boogieShuffleLh(bpb: number): Cell[] {
  return range(bpb, 0.5).flatMap((b) => {
    const v = b % 1 === 0 ? 84 : 66;
    const top: Deg = Math.floor(b + 1e-9) % 2 === 0 ? '5' : '6';
    return [L(b, 0.5, { deg: 'R' }, v), L(b, 0.5, { deg: top }, v)];
  });
}

/** Drums shared by the boogie styles (written straight; the backing track swings the x.5 hats). */
const BOOGIE_DRUMS: DrumPattern = { kick: [0, 2], snare: [1, 3], hat: STRAIGHT_8THS };

const DEFS: StyleDef[] = [
  {
    info: {
      id: 'whole',
      name: 'Whole notes',
      description: 'Both hands play the chord once per bar and let it ring. The first thing anyone plays.',
      difficulty: 1,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Change chords with both hands together on beat 1',
      bpmRange: [60, 100],
      drums: { kick: [0, 2], snare: [], hat: [0, 1, 2, 3], rim: [1, 3] },
      singerFriendly: true,
    },
    cells: (bpb) => fit(bpb, [L(0, bpb, 'bass', 80), R(0, bpb, 'all', 76)]),
  },
  {
    info: {
      id: 'half',
      name: 'Half notes',
      description: 'The right hand plays the chord twice per bar; the left hand holds a whole note.',
      difficulty: 1,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Re-strike the chord in a steady half-note rhythm',
      bpmRange: [60, 110],
      drums: { kick: [0, 2], snare: [1, 3], hat: [0, 1, 2, 3] },
      singerFriendly: true,
    },
    cells: (bpb) => fit(bpb, [L(0, bpb, 'bass', 80), ...range(bpb, 2).map((b) => R(b, 2, 'all', b === 0 ? 78 : 68))]),
  },
  {
    info: {
      id: 'pulse',
      name: 'Ballad pulse',
      description: 'Right-hand chords on every beat over a held left-hand octave.',
      difficulty: 2,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Keep a steady beat with your right hand',
      bpmRange: [60, 120],
      drums: { kick: [0, 2], snare: [1, 3], hat: STRAIGHT_8THS },
      singerFriendly: true,
    },
    cells: (bpb) =>
      fit(bpb, [L(0, bpb, 'bass', 80), ...range(bpb).map((b) => R(b, 1, 'all', b === 0 ? 80 : b % 2 === 0 ? 70 : 66))]),
  },
  {
    info: {
      id: 'broken',
      name: 'Broken ballad',
      description: 'The right hand plays the chord one note at a time (1-3-5-3) in 8ths; the left hand plays the root on 1.',
      difficulty: 2,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Break the chord into single notes (1-3-5-3)',
      bpmRange: [60, 100],
      drums: { kick: [0, 2.5], snare: [2], hat: [0, 1, 2, 3] },
      singerFriendly: true,
    },
    cells: (bpb) => {
      const seq: RhSel[] = ['bottom', 1, 'top', 1];
      return fit(bpb, [
        L(0, bpb, 'root', 78),
        ...range(bpb, 0.5).map((b, i) => R(b, 0.5, seq[i % 4], i === 0 ? 74 : b % 1 === 0 ? 68 : 62)),
      ]);
    },
  },
  {
    info: {
      id: 'pop8',
      name: 'Pop drive',
      description: 'Even 8th-note chords in the right hand over left-hand octaves on 1 and 3.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Drive even 8th-note chords over a moving left-hand octave',
      bpmRange: [90, 140],
      drums: { kick: [0, 1.5, 2], snare: [1, 3], hat: STRAIGHT_8THS },
      singerFriendly: false,
    },
    cells: (bpb) =>
      fit(bpb, [
        ...range(bpb, 2).map((b) => L(b, 2, 'bass', b === 0 ? 88 : 80)),
        ...range(bpb, 0.5).map((b) => R(b, 0.5, 'all', b === 0 ? 88 : b % 1 === 0 ? 78 : 66)),
      ]),
  },
  {
    info: {
      id: 'ballad-push',
      name: 'Ballad push',
      description: 'Left-hand octave on 1 and fifth on 3; right-hand quarters with an accented push on the "and" of 4.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: "The push: an accented chord on the 'and' of 4",
      bpmRange: [60, 100],
      drums: { kick: [0, 2, 3.5], snare: [1, 3], hat: STRAIGHT_8THS },
      singerFriendly: true,
    },
    cells: (bpb) =>
      fit(bpb, [
        ...rootFifth(bpb, 'bass', 82, 72),
        ...range(bpb - 1).map((b) => R(b, 1, 'all', b === 0 ? 80 : 68)),
        R(bpb - 0.5, 0.5, 'push', 90),
      ]),
  },
  {
    info: {
      id: 'shuffle',
      name: 'Shuffle 8ths',
      description: 'Swung 8th-note chords in the right hand (long-short, long-short) over left-hand octaves on 1 and 3.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.66,
      newSkill: 'Swing your 8ths long-short: hump-ty dump-ty',
      bpmRange: [70, 140],
      drums: { kick: [0, 2], snare: [1, 3], hat: STRAIGHT_8THS },
      singerFriendly: true,
    },
    cells: (bpb) =>
      fit(bpb, [
        L(0, 2, 'bass', 82),
        L(2, 2, 'bass', 76),
        ...range(bpb, 0.5).map((x) => R(x, 0.5, 'all', x % 1 === 0 ? 70 : 58)),
      ]),
  },
  {
    info: {
      id: 'arpeggio',
      name: 'Flowing arpeggio',
      description: 'One flowing line across both hands in 8ths: left hand root-5-8, right hand up the chord and back.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Pass a flowing arpeggio from the left hand to the right',
      bpmRange: [60, 100],
      drums: { kick: [0], snare: [2], hat: [0, 1, 2, 3] },
      singerFriendly: true,
    },
    cells: (bpb) => {
      // LH root-5-8, then RH bottom-middle-top-middle-bottom; notes ring to the end of the bar.
      const seq: Cell[] = [
        L(0, 0, 'root', 76), L(0, 0, 'fifth', 64), L(0, 0, 'octave', 66),
        R(0, 0, 'bottom', 66), R(0, 0, 1, 66), R(0, 0, 'top', 72), R(0, 0, 1, 64), R(0, 0, 'bottom', 62),
      ];
      return fit(bpb, range(bpb, 0.5).map((b, i) => ({ ...seq[i % seq.length], beat: b, beats: bpb - b })));
    },
  },
  {
    info: {
      id: 'waltz',
      name: 'Waltz',
      description: 'Three beats per bar: left-hand root on 1, right-hand chords on 2 and 3 ("oom-pah-pah").',
      difficulty: 2,
      beatsPerBar: 3,
      swing: 0.5,
      newSkill: 'Feel three beats in a bar: oom-pah-pah',
      bpmRange: [84, 160],
      drums: { kick: [0], snare: [], hat: [0, 1, 2], rim: [1, 2] },
      singerFriendly: true,
    },
    cells: (bpb) => fit(bpb, [L(0, 1, 'root', 84), ...range(bpb).slice(1).map((b) => R(b, 1, 'all', 64))]),
  },
  {
    info: {
      id: 'reggae',
      name: 'Reggae skank',
      description: 'Short, crisp right-hand chords on beats 2 and 4; left-hand root on 1 and 3.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Short off-beat chords (the skank): let go quickly',
      bpmRange: [70, 110],
      drums: { kick: [0, 2], snare: [], hat: STRAIGHT_8THS, rim: [1, 3] },
      singerFriendly: true,
    },
    cells: (bpb) =>
      fit(bpb, [
        ...range(bpb, 2).map((b) => L(b, 1.5, 'root', b === 0 ? 84 : 76)),
        ...range(bpb).filter((b) => b % 2 === 1).map((b) => R(b, 0.35, 'all', 92)),
      ]),
  },
  {
    info: {
      id: 'alberti',
      name: 'Alberti bass',
      description: 'The right hand plays low-high-middle-high in even 8ths over a left-hand whole note.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Even, light 8ths in the low-high-middle-high Alberti shape',
      bpmRange: [70, 120],
      drums: { kick: [0, 2], snare: [], hat: [0, 1, 2, 3] },
      singerFriendly: false,
    },
    cells: (bpb) => {
      const seq: RhSel[] = ['bottom', 'top', 'middle', 'top'];
      const vel = [70, 60, 64, 60];
      return fit(bpb, [
        L(0, bpb, 'root', 74),
        ...range(bpb, 0.5).map((b, i) => R(b, 0.5, seq[i % 4], i === 0 ? 76 : vel[i % 4])),
      ]);
    },
  },
  {
    info: {
      id: 'swing',
      name: 'Swing comping',
      description: 'Swung 8ths: left-hand root and fifth on 1 and 3, right-hand comping on 2 and the "and" of 3.',
      difficulty: 4,
      beatsPerBar: 4,
      swing: 0.66,
      newSkill: 'Swing the 8ths and comp off the beat',
      bpmRange: [90, 180],
      // Drum offsets are already swung (ride: ding, ding-a, ding, ding-a).
      drums: { kick: [0, 2], snare: [1, 3], hat: [0, 1, 1.66, 2, 3, 3.66] },
      singerFriendly: true,
    },
    cells: (bpb) => fit(bpb, [...rootFifth(bpb, 'root', 78, 70), R(1, 0.5, 'all', 70), R(bpb - 1.5, 1, 'all', 86)]),
  },
  {
    info: {
      id: 'bossa',
      name: 'Bossa nova',
      description: 'Syncopated right-hand stabs (1, "and" of 2, "and" of 3) over an alternating left-hand root and fifth.',
      difficulty: 4,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Syncopation: chords between the beats against a steady bass',
      bpmRange: [110, 150],
      drums: { kick: [0, 1.5, 2, 3.5], snare: [], hat: STRAIGHT_8THS, rim: [0, 1.5, 3] },
      singerFriendly: true,
    },
    cells: (bpb) =>
      fit(bpb, [
        ...rootFifth(bpb, 'root', 78, 70, 1.5),
        R(0, 1, 'all', 80),
        R(1.5, 1, 'all', 76),
        R(2.5, 1.5, 'all', 78),
      ]),
  },
  {
    info: {
      id: 'boogie-shuffle',
      name: 'Boogie shuffle',
      description: 'Swung left-hand boogie: the root with the 5th, then the 6th, in rocking 8ths; right-hand chords on 2 and 4.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.66,
      newSkill: 'Rock the left hand between the 5th and 6th in a swung shuffle',
      bpmRange: [80, 150],
      drums: BOOGIE_DRUMS,
      singerFriendly: true,
    },
    cells: (bpb) =>
      fit(bpb, [
        ...boogieShuffleLh(bpb),
        ...range(bpb).filter((b) => b % 2 === 1).map((b) => R(b, 0.5, 'all', 72)),
      ]),
  },
  {
    info: {
      id: 'boogie-walk',
      name: 'Walking boogie bass',
      description: 'A swung left-hand walk up and down the chord, 1 3 5 6 flat-7 6 5 3, with right-hand chords on 2 and 4.',
      difficulty: 4,
      beatsPerBar: 4,
      swing: 0.66,
      newSkill: 'Walk the boogie bass 1 3 5 6 ♭7 6 5 3',
      bpmRange: [80, 150],
      drums: BOOGIE_DRUMS,
      singerFriendly: true,
    },
    cells: (bpb) => {
      const degs: Deg[] = ['R', '3', '5', '6', 'b7', '6', '5', '3'];
      const vel = [86, 66, 78, 66, 80, 66, 78, 66];
      return fit(bpb, [
        ...range(bpb, 0.5).map((b, i) => L(b, 0.5, { deg: degs[i % 8] }, vel[i % 8])),
        ...range(bpb).filter((b) => b % 2 === 1).map((b) => R(b, 0.5, 'all', 70)),
      ]);
    },
  },
  {
    info: {
      id: 'boogie-riff',
      name: 'Boogie riff',
      description: 'The boogie shuffle left hand with a right-hand blues riff: slide from the flat 3rd to the 3rd, up to the 5th, then the octave, flat 7th and 5th.',
      difficulty: 5,
      beatsPerBar: 4,
      swing: 0.66,
      newSkill: 'Add a right-hand blues riff over the shuffle',
      bpmRange: [80, 140],
      drums: BOOGIE_DRUMS,
      singerFriendly: false,
    },
    // Over C7: E♭ E G | C B♭ G (one shape, moved to each chord's root).
    cells: (bpb) =>
      fit(bpb, [
        ...boogieShuffleLh(bpb),
        R(0, 0.5, { deg: 'b3' }, 70),
        R(0.5, 0.5, { deg: '3' }, 82),
        R(1, 1, { deg: '5' }, 80),
        R(2, 0.5, { deg: '8' }, 84),
        R(2.5, 0.5, { deg: 'b7' }, 72),
        R(3, 1, { deg: '5' }, 78),
      ]),
  },
  {
    info: {
      id: 'gospel',
      name: 'Gospel passing chords',
      description: 'Octave bass and syncopated right-hand chords, with a passing diminished chord on beat 4 leading into the next chord.',
      difficulty: 5,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Lead into the next chord with a passing diminished chord on beat 4',
      bpmRange: [60, 100],
      drums: { kick: [0, 2.5], snare: [1, 3], hat: STRAIGHT_8THS },
      singerFriendly: false,
    },
    cells: (bpb) => {
      if (bpb === 4) {
        return [
          L(0, 2, 'bass', 86), L(2, 1, 'bass', 76), L(3, 1, 'approach', 74),
          R(0, 1.5, 'all', 82), R(1.5, 1.5, 'all', 80), R(3, 1, 'passing', 72),
        ];
      }
      return fit(bpb, [
        L(0, bpb - 1, 'bass', 86),
        L(bpb - 1, 1, 'approach', 74),
        ...range(bpb - 1).map((b) => R(b, 1, 'all', b === 0 ? 82 : 74)),
        R(bpb - 1, 1, 'passing', 72),
      ]);
    },
  },
  {
    info: {
      id: 'broken-octave',
      name: 'Broken over octaves',
      description: 'The right hand rolls through the chord in 8ths — low, middle, high, middle — over a left-hand octave held for the whole bar.',
      difficulty: 2,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Roll a broken chord over a held left-hand octave',
      bpmRange: [60, 100],
      drums: { kick: [0, 2.5], snare: [2], hat: [0, 1, 2, 3] },
      singerFriendly: true,
    },
    cells: (bpb) => {
      const seq: RhSel[] = ['bottom', 1, 'top', 1];
      return fit(bpb, [
        L(0, bpb, 'bass', 78),
        ...range(bpb, 0.5).map((b, i) => R(b, 0.5, seq[i % 4], i === 0 ? 74 : b % 1 === 0 ? 68 : 62)),
      ]);
    },
  },
  {
    info: {
      id: 'rocking',
      name: 'Rocking 8ths',
      description: 'The right hand rocks in even 8ths between the top notes of the chord (together) and the bottom note; the left hand holds one note.',
      difficulty: 2,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Split the chord: top notes together, then the bottom note',
      bpmRange: [70, 130],
      drums: { kick: [0, 2], snare: [1, 3], hat: STRAIGHT_8THS },
      singerFriendly: true,
    },
    cells: (bpb) =>
      fit(bpb, [
        L(0, bpb, 'held', 76),
        ...range(bpb, 0.5).map((b, i) => (i % 2 === 0 ? R(b, 0.5, 'upper', b === 0 ? 78 : 70) : R(b, 0.5, 'bottom', 60))),
      ]),
  },
  {
    info: {
      id: 'cascade',
      name: 'Falling cascade',
      description: 'The right hand falls down the chord in 8ths — high, middle, low — grouped 3 + 3 + 2 so the high note lands on 1, the "and" of 2 and 4; the left hand holds one note.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Fall down the chord in a 3 + 3 + 2 rhythm that crosses the beat',
      bpmRange: [60, 110],
      drums: { kick: [0, 1.5, 3], snare: [2], hat: [0, 1, 2, 3] },
      singerFriendly: true,
    },
    cells: (bpb) => {
      // 'second' (not 'middle') so the simplified 2-note version still falls high, low, low (3 + 3 + 2).
      const seq: RhSel[] = ['top', 'second', 'bottom', 'top', 'second', 'bottom', 'top', 'second'];
      return fit(bpb, [
        L(0, bpb, 'held', 76),
        ...range(bpb, 0.5).map((b, i) => R(b, 0.5, seq[i % 8], i === 0 ? 78 : i % 8 === 3 || i % 8 === 6 ? 72 : 60)),
      ]);
    },
  },
  {
    info: {
      id: 'ballad-sync',
      name: 'Syncopated ballad',
      description: 'Right-hand chords on 1, on the "and" of 2 (held through beat 3) and on 4; the left hand plays root and fifth as quick 8ths, then holds the octave.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Hold a chord across beat 3: 1 … and-of-2 … 4',
      bpmRange: [60, 100],
      drums: { kick: [0, 1.5], snare: [1, 3], hat: STRAIGHT_8THS },
      singerFriendly: true,
    },
    cells: (bpb) =>
      fit(bpb, [
        L(0, 0.5, 'root', 82), L(0.5, 0.5, 'inner', 70), L(1, bpb - 1, 'octave', 74),
        R(0, 1.5, 'all', 80), R(1.5, 1.5, 'all', 78), R(3, 1, 'all', 70),
      ]),
  },
  {
    info: {
      id: 'kick-bass',
      name: 'Kick-drum bass',
      description: 'Right-hand chords on every beat while the left hand plays the root with the kick drum: on 1, the "and" of 3 and the "and" of 4.',
      difficulty: 3,
      beatsPerBar: 4,
      swing: 0.5,
      newSkill: 'Keep the right hand steady while the left hand plays with the kick',
      bpmRange: [80, 130],
      drums: { kick: [0, 2.5, 3.5], snare: [1, 3], hat: STRAIGHT_8THS },
      singerFriendly: false,
    },
    cells: (bpb) =>
      fit(bpb, [
        L(0, 1, 'root', 84), L(2.5, 0.5, 'root', 72), L(3.5, 0.5, 'root', 72),
        ...range(bpb).map((b) => R(b, 1, 'all', b === 0 ? 80 : b % 2 === 0 ? 70 : 66)),
      ]),
  },
];

// ─── Feel: how each style should sound ──────────────────────────────────────

/**
 * The feel record of every style: which beats lean, whether notes are held or short, what the pedal
 * does, and (where it matters) that the bass sits under the chords. Advice only — measured by
 * practice/touch and shown as one line on the practice screen (feelLine); it never gates a stage and
 * never changes what is lit. `accents` are bar positions on the straight grid (0 = beat 1).
 * Pedal: 'change' for the ballad family (whole / half notes, ballad pulse, broken chords, arpeggio and
 * the sheet ballad patterns), 'none' where the gaps make the groove (reggae, shuffle and boogie, swing,
 * bossa), 'light' elsewhere.
 */
const FEELS: Record<string, StyleFeel> = {
  whole: { accents: [], length: 'held', pedal: 'change', text: 'even, and let each chord ring' },
  half: { accents: [0], length: 'held', pedal: 'change', text: 'a gentle lean on 1, let the chords ring' },
  pulse: { accents: [0, 2], length: 'held', pedal: 'change', text: 'a gentle lean on 1 and 3' },
  broken: { accents: [], length: 'held', pedal: 'change', text: 'even and connected' },
  pop8: { accents: [0, 1, 2, 3], pedal: 'light', text: 'steady, with a lean on the beats' },
  'ballad-push': { accents: [0, 3.5], pedal: 'light', text: 'lean on 1 and on the push (the "and" of 4)' },
  shuffle: { accents: [0, 1, 2, 3], pedal: 'none', text: 'long-short, leaning on the long note' },
  arpeggio: { accents: [], length: 'held', pedal: 'change', text: 'even and connected, one flowing line' },
  waltz: { accents: [0], pedal: 'light', balance: 'bass', text: 'firm on 1, light on 2 and 3' },
  reggae: { accents: [], length: 'short', pedal: 'none', text: 'short, crisp off-beat chords' },
  alberti: { accents: [], pedal: 'light', text: 'even and light' },
  swing: { accents: [2.5], pedal: 'none', text: 'light and bouncy, a nudge on the "and" of 3' },
  bossa: { accents: [], pedal: 'none', text: 'soft and even, just off the beat' },
  'boogie-shuffle': { accents: [0, 1, 2, 3], pedal: 'none', balance: 'bass', text: 'the left hand drives: long-short, leaning on the beat' },
  'boogie-walk': { accents: [0, 1, 2, 3], pedal: 'none', balance: 'bass', text: 'a walking left hand that leans on each beat' },
  'boogie-riff': { accents: [0, 1, 2, 3], pedal: 'none', text: 'long-short, leaning on the beat under a singing riff' },
  gospel: { accents: [0], pedal: 'light', text: 'full and warm, firm on 1' },
  'broken-octave': { accents: [], length: 'held', pedal: 'change', text: 'even and connected over a held bass' },
  rocking: { accents: [0, 1, 2, 3], pedal: 'change', text: 'the top notes lean, the low note stays light' },
  cascade: { accents: [0, 1.5, 3], length: 'held', pedal: 'change', text: 'the high note leans, the rest falls away softly' },
  'ballad-sync': { accents: [0, 1.5], length: 'held', pedal: 'change', text: 'lean on 1 and the "and" of 2, and hold across beat 3' },
  'kick-bass': { accents: [0, 2], pedal: 'light', text: 'a steady right hand with a lean on 1 and 3' },
};
for (const d of DEFS) {
  const feel = FEELS[d.info.id];
  if (feel) d.info.feel = feel;
}

/** What the pedal advice says, after "Pedal: ". */
export const PEDAL_ADVICE_TEXT: Record<PedalAdvice, string> = {
  change: 'change with each chord',
  light: 'a little, or none',
  none: 'leave it alone',
};

const DEF_BY_ID = new Map<string, StyleDef>(DEFS.map((d) => [d.info.id, d]));

/** The style's feel record, or undefined for an unknown style id (e.g. 'reference', an imported part). */
export function styleFeel(id: string): StyleFeel | undefined {
  return DEF_BY_ID.get(id)?.info.feel;
}

/**
 * The one short line the practice screen shows, e.g.
 * "Feel: firm on 1, light on 2 and 3 · Pedal: a little, or none". Null when the style has no feel record.
 */
export function feelLine(id: string): string | null {
  const feel = styleFeel(id);
  return feel ? `Feel: ${feel.text} · Pedal: ${PEDAL_ADVICE_TEXT[feel.pedal]}` : null;
}

/**
 * Required styles (ids are part of the contract, the UI and curriculum reference them):
 *  'whole'        Whole-note chords, both hands (difficulty 1) — the first thing anyone plays
 *  'half'         Half-note chords, LH whole (1)
 *  'pulse'        Ballad pulse: RH chords on every beat, LH whole note (2)
 *  'broken'       Broken ballad: RH chord tones one at a time upward (1-3-5-3 / 8ths), LH root on 1 (2)
 *  'pop8'         Pop drive: RH even 8th chords, LH octaves on 1 and 3 (3)
 *  'ballad-push'  LH octave on 1, fifth on 3; RH quarters + push on the "and" of 4 (3)
 *  'arpeggio'     Flowing arpeggio across both hands (LH root-5-8, RH 3-5-8) in 8ths (3)
 *  'waltz'        3/4: LH root on 1, RH chords on 2 and 3 (2) — forces beatsPerBar 3 when arranging
 *  'reggae'       Short RH chords on beats 2 and 4 (offbeat skank), LH root on 1 and 3 (3)
 *  'alberti'      RH low-high-mid-high in 8ths, LH whole note (3)
 *  'swing'        Swung 8ths, LH root-fifth on 1/3, RH comping on 2 and "and of 3" (4)
 *  'bossa'        Syncopated RH stabs (1, and-of-2, and-of-3...), LH root-fifth alternating (4)
 *  'gospel'       Octave bass, RH chords with passing approach chord on beat 4 (5)
 *  'shuffle'        Swung 8th RH chords (long-short), LH octaves on 1 and 3 (3)
 *  'boogie-shuffle' Swung LH dyads R+5 R+5 R+6 R+6 in 8ths, RH chords on 2 and 4 (3)
 *  'boogie-walk'    Swung LH walk 1 3 5 6 b7 6 5 3 in 8ths, RH chords on 2 and 4 (4)
 *  'boogie-riff'    Boogie-shuffle LH + RH riff b3 3 5 | 8 b7 5 on each chord's root (5)
 * The five pop patterns from the G-major sheets (misc/rythm-patterns; see SHEET_STYLE_IDS):
 *  'broken-octave'  RH bottom-middle-top-middle in 8ths over a held LH octave (2)        [sheet P3]
 *  'rocking'        RH 8ths: upper notes together, then the bottom note; one low LH note held ('held') (2) [sheet P2]
 *  'cascade'        RH falls top-second-bottom in 8ths, grouped 3+3+2; one low LH note held ('held') (3) [sheet P1]
 *  'ballad-sync'    RH chords on 1, and-of-2 (held through 3) and 4; LH root, fifth (8ths), held octave (3) [sheet P4]
 *  'kick-bass'      RH chords on every beat; LH root with the kick on 1, and-of-3, and-of-4 (3) [sheet P5]
 * Each style also defines a DrumPattern for the backing track.
 * Style ids are stored in jam song ids (`jam-<progression>--<key>--<style>`): never rename one, and
 * never use '--' in an id. A style's bpmRange also fixes its jam tempo (curriculum.jamBpm), which stored
 * tempo factors are relative to: changing a bpmRange changes every saved jam's tempo (pinned in jamSongs.test).
 */
export const STYLES: StyleInfo[] = DEFS.map((d) => d.info);

/** Recommended learning order of style ids (easy → hard; difficulties never decrease). */
export const STYLE_LADDER: string[] = [
  'whole', 'half', 'pulse', 'broken', 'broken-octave', 'rocking', 'waltz', 'ballad-push', 'ballad-sync', 'pop8',
  'cascade', 'kick-bass', 'shuffle', 'arpeggio', 'reggae', 'alberti', 'boogie-shuffle', 'swing', 'bossa',
  'boogie-walk', 'boogie-riff', 'gospel',
];

// ─── Sheet voicing ──────────────────────────────────────────────────────────

/** RH voicings written on the G-major sheets (misc/rythm-patterns). */
const SHEET_RH: { chord: Chord; rh: Midi[] }[] = [
  { chord: { root: 7, quality: 'maj' }, rh: [59, 62, 67] }, // G  = B3 D4 G4
  { chord: { root: 2, quality: 'maj' }, rh: [62, 66, 69] }, // D  = D4 F#4 A4 (root position, as written)
  { chord: { root: 4, quality: 'min' }, rh: [59, 64, 67] }, // Em = B3 E4 G4
  { chord: { root: 0, quality: 'maj' }, rh: [60, 64, 67] }, // C  = C4 E4 G4
];
/** The five sheet styles; kick-bass's sheet puts the LH at G2 / D3 E3 C3 (lhLowest 43). */
const SHEET_STYLES: Record<string, { lhLowest?: Midi }> = {
  'broken-octave': {}, rocking: {}, cascade: {}, 'ballad-sync': {}, 'kick-bass': { lhLowest: 43 },
};
/** The five styles written on the G-major sheets, in picker order (= STYLE_GROUPS 'sheet'). */
export const SHEET_STYLE_IDS: readonly string[] = ['broken-octave', 'rocking', 'cascade', 'ballad-sync', 'kick-bass'];
/** The sheet RH voicing for a chord (exact match, bass included, so D/F# never matches). */
const sheetRhFor = (c: Chord): Midi[] | undefined => SHEET_RH.find((x) => chordsEqual(x.chord, c))?.rh;
/** True when arrange() will use the sheet voicings (style is a sheet style, not simplified, not opted out, every chord in SHEET_RH). */
export function sheetVoicingApplies(chart: ChordChart, styleId: string, opts: ArrangeOptions = {}): boolean {
  return opts.sheetVoicing !== false && !opts.simplify && Object.prototype.hasOwnProperty.call(SHEET_STYLES, styleId)
    && chart.events.length > 0 && chart.events.every((e) => sheetRhFor(e.chord) !== undefined);
}

/** Styles grouped for pattern pickers (display order); every style is in exactly one group. */
export const STYLE_GROUPS: StyleGroup[] = [
  { id: 'sheet', title: 'Pop piano patterns', blurb: 'Five pop patterns, as written on the G-major sheets.', styleIds: [...SHEET_STYLE_IDS] },
  { id: 'long', title: 'Long notes', blurb: 'Hold the chord and feel the beat.', styleIds: ['whole', 'half', 'pulse'] },
  { id: 'broken', title: 'Broken chords', blurb: 'One note at a time.', styleIds: ['broken', 'arpeggio', 'alberti'] },
  { id: 'pop', title: 'Pop grooves', blurb: 'Driving 8ths and pushes.', styleIds: ['pop8', 'ballad-push'] },
  {
    id: 'feels', title: 'Different feels', blurb: 'Waltz, shuffle, reggae, swing, bossa nova and gospel.',
    styleIds: ['waltz', 'shuffle', 'reggae', 'swing', 'bossa', 'gospel'],
  },
  { id: 'boogie', title: 'Blues & boogie', blurb: 'Swung left-hand riffs.', styleIds: ['boogie-shuffle', 'boogie-walk', 'boogie-riff'] },
];

export function hasStyle(id: string): boolean {
  return DEF_BY_ID.has(id);
}

/** Throws for an unknown id (use hasStyle to check first). */
export function getStyle(id: string): StyleInfo {
  const d = DEF_BY_ID.get(id);
  if (!d) throw new Error(`Unknown style: ${id}`);
  return d.info;
}

/** The style's drum pattern cut to a bar of `beatsPerBar` beats (hits at/after the bar end dropped). */
export function drumPatternFor(id: string, beatsPerBar: number): DrumPattern {
  const d = getStyle(id).drums;
  const cut = (xs: number[]): number[] => xs.filter((x) => x < beatsPerBar - 1e-9);
  const out: DrumPattern = { kick: cut(d.kick), snare: cut(d.snare), hat: cut(d.hat) };
  if (d.rim) out.rim = cut(d.rim);
  return out;
}

export interface ArrangeOptions {
  /** Default: chart key title. */
  title?: string;
  /** RH range [lo, hi]. Default [53, 79]. */
  rhRange?: [Midi, Midi];
  /** Lowest LH note. Default 36 (C2, the lowest key of a 61-key keyboard). */
  lhLowest?: Midi;
  /** Simplify for beginners: 2-note RH voicings (root + third, so major/minor stays clear) and single LH notes. */
  simplify?: boolean;
  /** Override the style's swing ratio (0.5 straight … ~0.66 swung). */
  swing?: number;
  /** One LH note instead of octaves: 'bass', 'octave' and 'held' cells play the single root. RH unchanged. */
  lhSimple?: boolean;
  /** Default true: the five sheet styles play the sheets' own RH voicings when every chord is G, D, Em or C. */
  sheetVoicing?: boolean;
  /**
   * The player's keyboard [lowest, highest]. Only a keyboard under 61 keys changes anything (see
   * core/keyboardFit): the bass starts no lower than its lowest key, the RH range ends at its highest,
   * and any note still outside moves by octaves onto it. On 61 keys and up the arrangement (and its id)
   * is exactly as without it.
   */
  keyboard?: KeyboardRange;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const EPS = 1e-6;
/** Minimum gap between a note's end and the same note re-starting in the same hand. */
const RESTRIKE_GAP = 0.05;

/** Move offbeat 8ths (x.5) to x + swing; everything else unchanged. */
function swingPos(x: number, swing: number): number {
  const whole = Math.floor(x + 1e-9);
  return Math.abs(x - whole - 0.5) < 1e-9 ? whole + swing : x;
}

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function chartHash(chart: ChordChart, extra: string): string {
  const body = JSON.stringify({
    k: chart.key, m: chart.mode, b: chart.beatsPerBar, t: chart.bpm, n: chart.totalBeats,
    e: chart.events.map((e) => [e.chord.root, e.chord.quality, e.chord.bass ?? null, e.startBeat, e.beats]),
  });
  return fnv1a(body + extra);
}

/**
 * Re-time a chart to 3 beats per bar (for 'waltz'). Each bar of `beatsPerBar` beats becomes a bar of
 * 3; positions inside a bar are scaled by 3/beatsPerBar and snapped to the half beat (falling back to
 * the exact scaled value if snapping would collide with the previous chord). Chords that would
 * collapse to nothing are dropped. bpm (the quarter-note pulse) is kept.
 */
export function retimeChart(chart: ChordChart, toBeatsPerBar = 3): ChordChart {
  const from = chart.beatsPerBar;
  if (from === toBeatsPerBar || !(from > 0)) return { ...chart, events: chart.events.map((e) => ({ ...e, chord: { ...e.chord } })) };
  const scale = toBeatsPerBar / from;
  const split = (b: number): { bar: number; within: number } => {
    const bar = Math.floor(b / from + 1e-9);
    return { bar, within: Math.max(0, b - bar * from) };
  };
  const exact = (b: number): number => {
    const { bar, within } = split(b);
    return bar * toBeatsPerBar + within * scale;
  };
  const snapped = (b: number): number => {
    const { bar, within } = split(b);
    return bar * toBeatsPerBar + Math.round(within * scale * 2) / 2;
  };
  const totalBeats = snapped(chart.totalBeats);
  const starts: { ev: ChordEvent; start: number; end: number }[] = [];
  let prevStart = -Infinity;
  for (const ev of chart.events) {
    let s = snapped(ev.startBeat);
    if (s <= prevStart + EPS) s = exact(ev.startBeat);
    if (s <= prevStart + EPS) continue;
    starts.push({ ev, start: s, end: Math.min(snapped(ev.startBeat + ev.beats), totalBeats) });
    prevStart = s;
  }
  const events: ChordEvent[] = [];
  starts.forEach((x, i) => {
    const nextStart = i + 1 < starts.length ? starts[i + 1].start : Infinity;
    const end = Math.min(x.end, nextStart);
    if (end - x.start > EPS) events.push({ chord: { ...x.ev.chord }, startBeat: x.start, beats: end - x.start });
  });
  const lastEnd = events.length ? events[events.length - 1].startBeat + events[events.length - 1].beats : 0;
  return { ...chart, beatsPerBar: toBeatsPerBar, events, totalBeats: Math.max(totalBeats, lastEnd) };
}

/**
 * The LH "fifth" above the bass note `root`: the chord's fifth (perfect, diminished or augmented)
 * within an octave. Under a slash bass (G/C, Am/C, C/E) the LH stays with the bass instead: the
 * perfect fifth above the bass when that is a chord tone, otherwise the bass an octave up.
 */
function fifthAbove(chord: Chord, root: Midi): Midi {
  if (chord.bass !== undefined && chord.bass % 12 !== chord.root % 12) {
    const tones = CHORD_INTERVALS[chord.quality].map((i) => (chord.root + i) % 12);
    return tones.includes((pc(root) + 7) % 12) ? root + 7 : root + 12;
  }
  const fifthPc = (chord.root + CHORD_INTERVALS[chord.quality][2]) % 12;
  let d = (fifthPc - pc(root) + 12) % 12;
  if (d === 0) d = 12;
  return root + d;
}

/**
 * Smallest p such that the events' chords repeat every p events (p divides the count), so a chart
 * of the same loop played 4 times has p = loop length. A chart with no repetition has p = n.
 */
function loopPeriod(events: ChordEvent[]): number {
  const n = events.length;
  for (let p = 1; p < n; p++) {
    if (n % p !== 0) continue;
    let ok = true;
    for (let i = p; i < n && ok; i++) ok = chordsEqual(events[i].chord, events[i % p].chord);
    if (ok) return p;
  }
  return n;
}

/** Two-note simplification: root (or sus tone) and third from the voice-led voicing, not the top two. */
function simplifyRh(v: Midi[], chord: Chord): Midi[] {
  if (v.length <= 2) return v;
  const keep = new Set(voicingTones(chord, 2));
  const out: Midi[] = [];
  for (const m of v) if (keep.has(pc(m)) && !out.some((o) => pc(o) === pc(m))) out.push(m);
  return out.length === 2 ? out : v.slice(-2);
}

/** Qualities whose '3' is the minor third. */
const MINOR_FAMILY = new Set<ChordQuality>(['min', 'm7', 'm6', 'madd9', 'm9', 'dim', 'dim7', 'm7b5']);

/** Semitones above the root for a degree of this chord ('3' and '5' follow the chord's own quality). */
function degSemis(deg: Deg, chord: Chord): number {
  switch (deg) {
    case 'R':
      return 0;
    case 'b3':
      return 3;
    case '3':
      return MINOR_FAMILY.has(chord.quality) ? 3 : 4;
    case '5':
      return CHORD_INTERVALS[chord.quality][2];
    case 'b5':
      return 6;
    case '6':
      return 9;
    case 'b7':
      return 10;
    case '8':
      return 12;
  }
}

/** Where RH riffs sit: the chord root nearest D4, at least G3, with its octave inside the RH range. */
const RIFF_CENTRE: Midi = 62;
const RIFF_LOWEST: Midi = 55;

/**
 * The one base note an RH `{deg}` riff is built on for a chord: the MIDI note of the chord root
 * nearest RIFF_CENTRE with base ≥ RIFF_LOWEST and base + 12 ≤ the RH top (C4, F4, G4, A3, B♭3 …).
 * When the range is too narrow for that, the root nearest the centre that still fits base + 12.
 */
function riffBase(chord: Chord, rhRange: [Midi, Midi]): Midi {
  const candidates: Midi[] = [];
  for (let m = chord.root % 12; m <= 127; m += 12) candidates.push(m);
  const byCentre = (xs: Midi[]): Midi | undefined =>
    [...xs].sort((a, b) => Math.abs(a - RIFF_CENTRE) - Math.abs(b - RIFF_CENTRE) || a - b)[0];
  return (
    byCentre(candidates.filter((m) => m >= RIFF_LOWEST && m + 12 <= rhRange[1])) ??
    byCentre(candidates.filter((m) => m + 12 <= rhRange[1])) ??
    byCentre(candidates)!
  );
}

/** A stable key for a selector (object selectors by their degree). */
const selKey = (sel: LhSel): string => (typeof sel === 'object' ? `deg:${sel.deg}` : sel);

interface EventVoices {
  chord: Chord;
  rh: Midi[];
  /** Base note of RH `{deg}` riffs (see riffBase). */
  riffBase: Midi;
  root: Midi;
  fifth: Midi;
  /** 'held': root + 12, or the root when the loop's octaves would rise above HELD_TOP. */
  held: Midi;
  /**
   * A bass lifted above the window (lowest + 18) so a long walk-down steps down (see arrange): it
   * plays no octave, no degree notes above it and no fifth an octave up, so the RH keeps room above.
   */
  high: boolean;
  /** 'octave': root + 12, or the root itself for a high bass. */
  octave: Midi;
  bass: Midi[];
  /** Gospel approach (only when the next chord has a different bass). */
  approach?: { note: Midi; rh: Midi[] };
}

function pickRh(v: Midi[], sel: Exclude<RhSel, 'passing' | 'push' | { deg: Deg }>): Midi[] {
  if (v.length === 0) return [];
  switch (sel) {
    case 'all':
      return v;
    case 'top':
      return [v[v.length - 1]];
    case 'bottom':
      return [v[0]];
    case 'middle':
      return [v[Math.floor(v.length / 2)]];
    case 'upper':
      return v.length > 1 ? v.slice(1) : v; // all but the bottom note
    case 'second':
      return [v[Math.max(0, v.length - 2)]]; // second from the top
    default:
      return [v[Math.max(0, Math.min(v.length - 1, Math.round(sel)))]];
  }
}

/** LH notes of a selector; `lhSimple` turns 'bass', 'octave' and 'held' into the single root. */
function lhFor(ev: EventVoices, sel: Exclude<LhSel, 'approach'>, lhSimple: boolean): Midi[] {
  if (typeof sel === 'object') return [ev.high ? ev.root : ev.root + degSemis(sel.deg, ev.chord)];
  switch (sel) {
    case 'bass':
      return lhSimple ? [ev.root] : ev.bass;
    case 'root':
      return [ev.root];
    case 'fifth':
      return [ev.fifth];
    case 'octave':
      return lhSimple ? [ev.root] : [ev.octave];
    case 'held':
      return lhSimple ? [ev.root] : [ev.held];
    case 'inner':
      return [ev.fifth === ev.root + 12 ? innerTone(ev.chord, ev.root) : ev.fifth];
  }
}

/** fifthAbove, except that a high bass (see EventVoices.high) takes a chord tone below its octave. */
function highFifth(chord: Chord, root: Midi, high: boolean): Midi {
  const f = fifthAbove(chord, root);
  return high && f === root + 12 ? innerTone(chord, root) : f;
}

/** Highest 'held' LH note played as the root's octave (A3); a loop that would go higher plays its roots. */
const HELD_TOP: Midi = 57;

/**
 * A chord tone strictly between the bass `root` and its octave, for 'inner': the chord's own fifth,
 * else its root, else its third — the first whose pitch class is not the bass's (G/B → D, Am/G → E).
 */
function innerTone(chord: Chord, root: Midi): Midi {
  const iv = CHORD_INTERVALS[chord.quality];
  for (const semis of [iv[2], 0, iv[1]]) {
    const d = (((chord.root + semis - root) % 12) + 12) % 12;
    if (d !== 0) return root + d;
  }
  return root + 12;
}

/** Trim same-hand same-note overlaps, merge duplicates, drop empty notes, sort. */
function cleanNotes(notes: NoteEvent[]): NoteEvent[] {
  const groups = new Map<string, NoteEvent[]>();
  for (const n of notes) {
    if (!(n.beats > EPS) || n.midi < 0 || n.midi > 127) continue;
    const k = `${n.hand}:${n.midi}`;
    const g = groups.get(k);
    if (g) g.push({ ...n });
    else groups.set(k, [{ ...n }]);
  }
  const out: NoteEvent[] = [];
  for (const g of groups.values()) {
    g.sort((a, b) => a.startBeat - b.startBeat);
    const merged: NoteEvent[] = [];
    for (const n of g) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(last.startBeat - n.startBeat) < EPS) {
        last.beats = Math.max(last.beats, n.beats);
        last.velocity = Math.max(last.velocity, n.velocity);
      } else merged.push(n);
    }
    for (let i = 0; i + 1 < merged.length; i++) {
      const a = merged[i];
      const nextStart = merged[i + 1].startBeat;
      if (a.startBeat + a.beats > nextStart - RESTRIKE_GAP) {
        const room = nextStart - a.startBeat;
        a.beats = Math.max(room - RESTRIKE_GAP, room * 0.5);
      }
    }
    out.push(...merged);
  }
  return out.sort(
    (a, b) => a.startBeat - b.startBeat || (a.hand === b.hand ? 0 : a.hand === 'L' ? -1 : 1) || a.midi - b.midi,
  );
}

// ─── Arrange ────────────────────────────────────────────────────────────────

/**
 * `simplify` promises single LH notes. A boogie dyad is two LH `{deg}` cells starting together; keep
 * only the root of the pair (the other LH cells already reduce to one note).
 */
function singleLhCells(cells: Cell[]): Cell[] {
  const rootAt = (beat: number): boolean =>
    cells.some((c) => c.hand === 'L' && typeof c.sel === 'object' && c.sel.deg === 'R' && Math.abs(c.beat - beat) < EPS);
  return cells.filter((c) => !(c.hand === 'L' && typeof c.sel === 'object' && c.sel.deg !== 'R' && rootAt(c.beat)));
}

/**
 * Generate an arrangement: voice-led voicings (core/voicing) placed with the style's rhythm.
 * Always returns BOTH hands; the practice engine decides which hand the player plays.
 * Notes must not overlap identical MIDI numbers in the same hand (re-strikes end before the next start).
 * Steps are built with buildSteps.
 *
 * id = `${styleId}-${key}-${hash}` where the hash covers the chart (plus the options, when given,
 * so a simplified arrangement never shares an id with the full one; `sheetVoicing: false` adds
 * 'noSheet', so the voice-led version never shares an id with the sheet one). 'waltz' on a chart that is
 * not in 3 re-times it (see retimeChart) and the returned arrangement carries that 3/4 chart.
 */
export function arrange(chart: ChordChart, styleId: string, opts: ArrangeOptions = {}): Arrangement {
  const def = DEF_BY_ID.get(styleId);
  if (!def) throw new Error(`Unknown style: ${styleId}`);
  const style = def.info;
  const work = style.beatsPerBar === 3 && chart.beatsPerBar !== 3 ? retimeChart(chart, 3) : retimeChart(chart, chart.beatsPerBar);
  const bpb = work.beatsPerBar > 0 ? work.beatsPerBar : 4;
  const swing = opts.swing ?? style.swing;
  const simplify = opts.simplify ?? false;
  const lhSimple = opts.lhSimple ?? false;
  const small = isSmallKeyboard(opts.keyboard) ? opts.keyboard : undefined;
  const baseRh = opts.rhRange ?? DEFAULT_RH_RANGE;
  // A small keyboard: the RH stays under its top key (an octave of room at least).
  const rhRange: [Midi, Midi] = small && small[1] < baseRh[1] ? [baseRh[0], Math.max(baseRh[0] + 12, small[1])] : baseRh;
  const sheet = sheetVoicingApplies(work, styleId, opts);
  const baseLowest = opts.lhLowest ?? (sheet ? SHEET_STYLES[styleId].lhLowest : undefined) ?? DEFAULT_BASS_LOWEST;
  // A small keyboard: the bass starts no lower than its bottom key.
  const lowest = small ? Math.max(baseLowest, small[0]) : baseLowest;
  const cells = simplify ? singleLhCells(def.cells(bpb)) : def.cells(bpb);

  const events = work.events;
  /** The LH selectors in use, keyed by selKey (object selectors would not dedupe in a Set). */
  const usesLh = new Map<string, LhSel>();
  for (const c of cells) if (c.hand === 'L') usesLh.set(selKey(c.sel), c.sel);
  const usesPassing = cells.some((c) => c.hand === 'R' && c.sel === 'passing');

  // One pass of the loop is voiced; every repeat reuses it (same shapes each time round).
  const period = loopPeriod(events);
  const cyc = <T,>(xs: T[]): T[] => events.map((_e, i) => xs[i % period]);

  // LH: roots voice-led (closest octave to the previous bass) over one pass. With the sheet voicing the
  // roots stay in the sheets' fixed register instead (the octave from `lowest` up: G2 D2 E2 C2, or
  // G2 D3 E3 C3 for kick-bass), so the LH never rises into the written RH shapes (G → C would
  // otherwise lead to a C3 bass whose octave, C4, is the sheet C chord's bottom note).
  const cycleRoots: Midi[] = [];
  let prevRoot: Midi | undefined;
  for (const ev of events.slice(0, period)) {
    const r = bassNotes(ev.chord, { lowest, previous: sheet ? undefined : prevRoot })[0];
    cycleRoots.push(r);
    prevRoot = r;
  }
  // A step down that the bass window would turn into a leap up (C2 → B2 for C → G/B, the floor
  // being C2): play the earlier bass an octave higher instead, so the line walks C3 → B2 → A2.
  // A long walk (G F# E D C B A in G) needs more room than the window: it may start up to A3
  // (lowest + 21) when that lets the whole walk step down, so the one leap lands at the loop's seam
  // (V back to I) and not inside the walk. Those high basses play without their octave (see `octave`).
  const liftSteps = (cap: Midi): { lifted: Midi[]; blocked: boolean } => {
    const lifted = [...cycleRoots];
    let blocked = false;
    for (let i = period - 2; i >= 0; i--) {
      if (lifted[i + 1] - lifted[i] < 10) continue;
      if (lifted[i] + 12 <= cap) lifted[i] += 12;
      else blocked = true;
    }
    return { lifted, blocked };
  };
  if (!sheet) {
    const normal = liftSteps(lowest + 18);
    const wide = normal.blocked ? liftSteps(lowest + 21) : normal;
    cycleRoots.splice(0, period, ...(wide.blocked ? normal : wide).lifted);
  }
  const roots = cyc(cycleRoots);
  // 'held': one shift for the whole loop (see HELD_TOP), so the held line moves exactly like the roots.
  const heldShift = Math.max(...cycleRoots) + 12 <= HELD_TOP ? 12 : 0;
  const voices: EventVoices[] = events.map((ev, i) => ({
    chord: ev.chord,
    rh: [],
    riffBase: riffBase(ev.chord, rhRange),
    root: roots[i],
    fifth: highFifth(ev.chord, roots[i], roots[i] > lowest + 18),
    held: roots[i] + heldShift,
    high: roots[i] > lowest + 18,
    octave: roots[i] > lowest + 18 ? roots[i] : roots[i] + 12,
    bass: simplify || roots[i] > lowest + 18 ? [roots[i]] : [roots[i], roots[i] + 12],
  }));
  if (usesPassing && events.length >= 2) {
    events.forEach((_ev, i) => {
      const next = (i + 1) % events.length;
      const nextBass = roots[next];
      if (pc(nextBass) === pc(roots[i])) return;
      const note = nextBass - 1 >= lowest ? nextBass - 1 : nextBass + 1;
      voices[i].approach = { note, rh: [] };
    });
  }

  // Highest LH note per event → the RH stays above it.
  const lhMax = voices.map((v) => {
    const ns: Midi[] = [];
    for (const sel of usesLh.values()) {
      if (sel === 'approach') ns.push(...(v.approach ? [v.approach.note] : lhFor(v, 'bass', lhSimple)));
      else ns.push(...lhFor(v, sel, lhSimple));
    }
    return ns.length ? Math.max(...ns) : -Infinity;
  });
  const floors = lhMax.map((m) => (Number.isFinite(m) ? m + 1 : undefined));
  // Sheet styles over G/D/Em/C: the sheets' own RH shapes (when they sit above the LH), else voice-led.
  const sheetRh = sheet ? events.slice(0, period).map((e) => [...sheetRhFor(e.chord)!]) : null;
  const sheetOk = !!sheetRh && sheetRh.every((v, i) => v[0] >= (floors[i] ?? -Infinity));
  const rh = cyc(
    sheetOk
      ? sheetRh!
      : voiceSequence(events.slice(0, period).map((e) => e.chord), { range: rhRange, floors: floors.slice(0, period), cyclic: true }),
  );
  const simple = (v: Midi[], chord: Chord): Midi[] => (simplify ? simplifyRh(v, chord) : v);
  voices.forEach((v, i) => {
    v.rh = simple(rh[i], events[i].chord);
    if (v.approach) {
      const lo = Math.max(rhRange[0], v.approach.note + 1, floors[i] ?? -Infinity);
      const passing: Chord = { root: pc(v.approach.note), quality: 'dim7' };
      v.approach.rh = simple(voiceChord(passing, { previous: rh[i], range: [lo, rhRange[1]], size: rh[i].length }), passing);
    }
  });

  const notes: NoteEvent[] = [];
  const total = work.totalBeats;
  /** Anticipations: the push notes tied into event j (j → notes), and their step overrides. */
  const pushedInto = new Map<number, NoteEvent[]>();
  const anticipations: { beat: number; chordIndex: number }[] = [];
  events.forEach((ev, i) => {
    const s = ev.startBeat;
    const e = Math.min(ev.startBeat + ev.beats, total > 0 ? total : Infinity);
    if (!(e - s > EPS)) return;
    const v = voices[i];
    const tied = pushedInto.get(i);
    const emit = (cell: Cell, start: number, end: number): void => {
      const inLastBeat = start >= e - 1 - EPS;
      let midis: Midi[];
      if (cell.hand === 'R' && tied && Math.abs(start - s) < EPS) {
        // This chord was pushed an eighth early: hold the push through beat 1 instead of re-striking.
        for (const n of tied) n.beats = Math.max(n.beats, end - n.startBeat);
        return;
      }
      if (cell.hand === 'R' && cell.sel === 'push') {
        const next = i + 1 < events.length ? i + 1 : 0;
        const nextEv = events[next];
        const contiguous = next === 0 ? Math.abs(e - total) < EPS && events[0].startBeat < EPS : Math.abs(nextEv.startBeat - e) < EPS;
        if (Math.abs(end - e) < EPS && contiguous && events.length > 1) {
          const velocity = Math.max(1, Math.min(127, Math.round(cell.velocity)));
          const pushed = voices[next].rh.map((midi): NoteEvent => ({ midi, startBeat: start, beats: end - start, hand: 'R', velocity }));
          notes.push(...pushed);
          anticipations.push({ beat: start, chordIndex: next });
          if (next !== 0) pushedInto.set(next, pushed);
          return;
        }
        midis = v.rh;
      } else if (cell.hand === 'R') {
        const sel = cell.sel;
        if (typeof sel === 'object') midis = [v.riffBase + degSemis(sel.deg, v.chord)];
        else midis = sel === 'passing' ? (v.approach && inLastBeat ? v.approach.rh : v.rh) : sel === 'push' ? v.rh : pickRh(v.rh, sel);
      } else if (cell.sel === 'approach') {
        midis = v.approach && inLastBeat ? [v.approach.note] : lhFor(v, 'bass', lhSimple);
      } else {
        midis = lhFor(v, cell.sel, lhSimple);
      }
      const velocity = Math.max(1, Math.min(127, Math.round(cell.velocity)));
      for (const midi of midis) notes.push({ midi, startBeat: start, beats: end - start, hand: cell.hand, velocity });
    };
    const firstBar = Math.floor(s / bpb + 1e-9);
    const lastBar = Math.ceil(e / bpb - 1e-9) - 1;
    for (let bar = firstBar; bar <= lastBar; bar++) {
      const barStart = bar * bpb;
      const placed = cells.map((c) => ({
        cell: c,
        start: barStart + swingPos(c.beat, swing),
        end: barStart + swingPos(c.beat + c.beats, swing),
      }));
      for (const p of placed) {
        if (p.start >= s - EPS && p.start < e - EPS) emit(p.cell, p.start, Math.min(p.end, e));
      }
      if (bar === firstBar && s > barStart + EPS) {
        // Chord change mid-bar: re-strike whatever each hand is sounding at the change.
        for (const hand of ['L', 'R'] as Hand[]) {
          const mine = placed.filter((p) => p.cell.hand === hand);
          if (mine.some((p) => Math.abs(p.start - s) < EPS)) continue;
          for (const p of mine) {
            if (p.start < s - EPS && p.end > s + EPS) emit(p.cell, s, Math.min(p.end, e));
          }
        }
      }
    }
  });

  const cleaned = fitNotesToKeyboard(cleanNotes(notes), small);
  // (lhSimple, noSheet and the small keyboard are appended only when set, so ids of existing option
  // sets are unchanged.)
  const extra =
    (opts.simplify || opts.rhRange || opts.lhLowest !== undefined || opts.swing !== undefined || lhSimple
      ? JSON.stringify(lhSimple ? [simplify, baseRh, baseLowest, swing, 'lhSimple'] : [simplify, baseRh, baseLowest, swing])
      : '') + (opts.sheetVoicing === false ? 'noSheet' : '') + (small ? `kb${small[0]}-${small[1]}` : '');
  const modeName = chart.mode === 'minor' ? 'minor' : 'major';
  return {
    id: `${styleId}-${chart.key}-${chartHash(chart, extra)}`,
    title: opts.title ?? `${chart.key} ${modeName} · ${style.name}`,
    chart: work,
    styleId,
    level: style.difficulty,
    notes: cleaned,
    steps: buildSteps(cleaned, work, undefined, anticipations),
    totalBeats: work.totalBeats,
  };
}

// ─── Steps ──────────────────────────────────────────────────────────────────

/** Index of the chart event for a step at `beat` (a step just before a change counts as the new chord). */
function eventIndexAt(chart: ChordChart, beat: number, tolerance: number): number {
  const ahead = chordAtBeat(chart, beat + tolerance);
  if (ahead) return ahead.index;
  const at = chordAtBeat(chart, beat);
  if (at) return at.index;
  // In a gap / outside: the last event starting before the beat, else the first.
  let idx = -1;
  chart.events.forEach((e, i) => {
    if (e.startBeat <= beat + tolerance) idx = i;
  });
  return idx >= 0 ? idx : chart.events.length > 0 ? 0 : -1;
}

/**
 * Group notes into steps (notes whose startBeat are within `tolerance` beats share a step).
 * chordIndex = index of chart event sounding at the step; isChordChange = first step at/after each event start.
 *
 * A step's startBeat is its earliest note's start; a note joins the current step when it starts
 * within `tolerance` (default 0.05 beat) of that. isChordChange is true for the first step and for
 * every step whose chordIndex differs from the previous step's (so a chord with no notes of its own
 * cannot steal the flag). Notes within a step are ordered LH first, then by pitch.
 */
export function buildSteps(
  notes: NoteEvent[],
  chart: ChordChart,
  tolerance = 0.05,
  /** Steps that start at `beat` belong to `chordIndex` (anticipated chords, e.g. the ballad push). */
  anticipations: readonly { beat: number; chordIndex: number }[] = [],
): Step[] {
  const tol = Math.max(0, tolerance);
  const sorted = [...notes].sort(
    (a, b) => a.startBeat - b.startBeat || (a.hand === b.hand ? 0 : a.hand === 'L' ? -1 : 1) || a.midi - b.midi,
  );
  const groups: NoteEvent[][] = [];
  for (const n of sorted) {
    const g = groups[groups.length - 1];
    if (g && n.startBeat - g[0].startBeat <= tol + 1e-9) g.push(n);
    else groups.push([n]);
  }
  const steps: Step[] = [];
  let prevChord = Number.NaN;
  groups.forEach((g, index) => {
    const startBeat = g[0].startBeat;
    const pushed = anticipations.find((a) => Math.abs(a.beat - startBeat) <= tol + 1e-9);
    const chordIndex = pushed ? pushed.chordIndex : eventIndexAt(chart, startBeat, tol);
    const ordered = [...g].sort((a, b) => (a.hand === b.hand ? 0 : a.hand === 'L' ? -1 : 1) || a.midi - b.midi);
    steps.push({ index, startBeat, notes: ordered, chordIndex, isChordChange: chordIndex !== prevChord });
    prevChord = chordIndex;
  });
  return steps;
}

/** Notes in a step that the player must play for the given hands mode. */
export function playerNotes(step: Step, hands: HandsMode): NoteEvent[] {
  if (hands === 'both') return [...step.notes];
  const hand: Hand = hands === 'left' ? 'L' : 'R';
  return step.notes.filter((n) => n.hand === hand);
}

/** Notes in a step the APP should play (the hand the player is not practising). */
export function accompanimentNotes(step: Step, hands: HandsMode): NoteEvent[] {
  if (hands === 'both') return [];
  const other: Hand = hands === 'left' ? 'R' : 'L';
  return step.notes.filter((n) => n.hand === other);
}
