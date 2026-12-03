/**
 * Guide logic (what to light) — pure, shared by the on-screen keyboard and lit-key drivers.
 * Scaffolding fades: 0 full → 1 chord changes only → 2 anchor only → 3 hint on hesitation → 4 off.
 */
import { playerNotes } from '../core/patterns';
import type { Arrangement, GuideFrame, GuideLevel, HandsMode, Midi, Step } from '../core/types';

export const GUIDE_LEVELS: { level: GuideLevel; name: string; description: string }[] = [
  {
    level: 0,
    name: 'Full guide',
    description: 'Every key you need lights up, steady, right when it’s time to play it.',
  },
  {
    level: 1,
    name: 'Chord changes',
    description: 'Lights only when the chord changes — the repeats in between are up to you.',
  },
  {
    level: 2,
    name: 'Anchor note',
    description: 'Just one key per chord change (the bass or the top note) to keep you oriented.',
  },
  {
    level: 3,
    name: 'Hint when stuck',
    description: 'No lights unless you pause — then the keys you need light up to help you along.',
  },
  {
    level: 4,
    name: 'No lights',
    description: 'You play from memory and by ear. The lights stay off.',
  },
];

export const EMPTY_FRAME: GuideFrame = { now: [], next: [], colour: [], safe: [], flash: [] };

/** Default typical hesitation (ms) when the learner has no history yet. */
export const DEFAULT_HESITATION_MS = 600;
/** Level 3 shows the hint after this multiple of the learner's typical hesitation. */
export const HINT_HESITATION_FACTOR = 1.5;
/** Default minimum distance (beats) for lighting a non-chord-change next step ahead of time. */
export const DEFAULT_LOOKAHEAD_BEATS = 1;

export interface GuideInput {
  arrangement: Arrangement;
  hands: HandsMode;
  stepIndex: number;
  /** Notes currently held by the player. */
  held: Midi[];
  /** ms since the current step became due/active. */
  msSinceStepActive: number;
  /** Learner's typical hesitation (median), used by level 3. Default 600. */
  typicalHesitationMs?: number;
  level: GuideLevel;
  /** Light the next step ahead of time (when ≥ `lookaheadBeats` beats away or the step is a chord change). */
  lookahead?: boolean;
  /** Beats until the next step (for lookahead timing). */
  beatsToNext?: number;
  /**
   * Minimum beats to the next step for it to be lit ahead of time when it is NOT a chord change.
   * Fast repeated steps (e.g. 8th-note patterns) would otherwise make the "next" lights flicker.
   * Default 1.
   */
  lookaheadBeats?: number;
  /** The arrangement loops: the step after the last one is step 0. Default false. */
  loop?: boolean;
}

function emptyFrame(): GuideFrame {
  return { now: [], next: [], colour: [], safe: [], flash: [] };
}

/** Unique, ascending MIDI numbers. */
function uniqueSorted(midis: Midi[]): Midi[] {
  return [...new Set(midis)].sort((a, b) => a - b);
}

function playerMidis(step: Step, hands: HandsMode): Midi[] {
  return uniqueSorted(playerNotes(step, hands).map((n) => n.midi));
}

/**
 * Anchor notes of a step for the given hands mode:
 *  left  → lowest LH note; right → top RH note; both → bass (lowest) + top (highest) player note.
 */
export function anchorNotes(step: Step, hands: HandsMode): Midi[] {
  const notes = playerMidis(step, hands);
  if (notes.length === 0) return [];
  const low = notes[0];
  const high = notes[notes.length - 1];
  if (hands === 'left') return [low];
  if (hands === 'right') return [high];
  return low === high ? [low] : [low, high];
}

/** Keys to light for a step at a given level (before removing satisfied / duplicate notes). */
function keysForLevel(step: Step, hands: HandsMode, level: GuideLevel): Midi[] {
  switch (level) {
    case 0:
    case 3:
      return playerMidis(step, hands);
    case 1:
      return step.isChordChange ? playerMidis(step, hands) : [];
    case 2:
      return step.isChordChange ? anchorNotes(step, hands) : [];
    case 4:
      return [];
  }
}

function nextStepOf(arr: Arrangement, index: number, loop: boolean): Step | undefined {
  if (index + 1 < arr.steps.length) return arr.steps[index + 1];
  return loop && arr.steps.length > 1 ? arr.steps[0] : undefined;
}

/**
 * Rules:
 *  level 0: now = all player notes of the current step not yet satisfied; next = next step's player notes.
 *  level 1: like 0 but only on chord-change steps (others: nothing), next shown before chord changes only.
 *  level 2: only the anchor (lowest note for LH / top note for RH; with both hands: bass + top) of chord-change steps.
 *  level 3: nothing until msSinceStepActive > 1.5 × typical hesitation, then full `now` for this step.
 *  level 4: nothing.
 *  `next` excludes notes already in `now`.
 *
 * Interpretation details:
 *  - A note is "satisfied" when its MIDI number is in `held`.
 *  - Level 1/2 `next` lights the upcoming step only when that step is a chord change (level 2: its anchor).
 *  - Level 3 is a hint for the current step only; it never lights `next`.
 *  - Lookahead (levels 0–2): `lookahead` defaults to true; `false` disables `next` entirely. A next step
 *    that is a chord change is always lit; any other next step only when it is ≥ `lookaheadBeats` beats
 *    away (`beatsToNext`, or the distance between the step starts when not given).
 *  - Out-of-range step indices give an empty frame. colour/safe/flash are always empty here.
 */
export function computeGuide(input: GuideInput): GuideFrame {
  const { arrangement, hands, stepIndex, level } = input;
  const frame = emptyFrame();
  if (level === 4) return frame;
  const steps = arrangement.steps;
  if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= steps.length) return frame;
  const step = steps[stepIndex];

  if (level === 3) {
    const typical =
      input.typicalHesitationMs !== undefined && Number.isFinite(input.typicalHesitationMs) && input.typicalHesitationMs > 0
        ? input.typicalHesitationMs
        : DEFAULT_HESITATION_MS;
    if (!(input.msSinceStepActive > HINT_HESITATION_FACTOR * typical)) return frame;
  }

  const held = new Set(input.held);
  frame.now = keysForLevel(step, hands, level).filter((m) => !held.has(m));

  if (level === 3 || input.lookahead === false) return frame;

  const loop = input.loop ?? false;
  const nextStep = nextStepOf(arrangement, stepIndex, loop);
  if (!nextStep) return frame;
  if (level !== 0 && !nextStep.isChordChange) return frame;

  if (!nextStep.isChordChange) {
    const minBeats =
      input.lookaheadBeats !== undefined && Number.isFinite(input.lookaheadBeats) ? input.lookaheadBeats : DEFAULT_LOOKAHEAD_BEATS;
    let distance = input.beatsToNext;
    if (distance === undefined || !Number.isFinite(distance)) {
      distance =
        nextStep.startBeat > step.startBeat
          ?nextStep.startBeat - step.startBeat
          : arrangement.totalBeats - step.startBeat + nextStep.startBeat; // wrapped (loop)
    }
    if (distance < minBeats) return frame;
  }

  const nowSet = new Set(frame.now);
  frame.next = keysForLevel(nextStep, hands, level).filter((m) => !nowSet.has(m));
  return frame;
}

/** Number of most recent sessions considered by {@link suggestGuideLevel}. */
export const FADE_WINDOW = 3;
/** Minimum number of recent sessions needed before help is reduced. */
export const FADE_MIN_SESSIONS = 2;

/**
 * Adaptive fade: recommend a guide level from recent accuracy (0–1) and median hesitation (ms).
 * Move at most one level per call; go up (less help) when accuracy ≥ 0.9 and hesitation < 500ms over
 * the last sessions; go down when accuracy < 0.6.
 *
 * Interpretation: `recentAccuracy` is oldest → newest; non-finite values are ignored.
 *  - Up: at least 2 sessions, and every one of the last 3 is ≥ 0.9, and median hesitation < 500 ms.
 *  - Down: the most recent session is < 0.6 (respond quickly to a struggle — help comes back gently).
 *  - Otherwise (or with no data) stay. The result is clamped to 0–4.
 */
export function suggestGuideLevel(current: GuideLevel, recentAccuracy: number[], medianHesitationMs: number): GuideLevel {
  const valid = recentAccuracy.filter((a) => Number.isFinite(a));
  if (valid.length === 0) return current;
  const latest = valid[valid.length - 1];
  if (latest < 0.6) return clampLevel(current - 1);
  const window = valid.slice(-FADE_WINDOW);
  const allGood = window.length >= FADE_MIN_SESSIONS && window.every((a) => a >= 0.9);
  if (allGood && Number.isFinite(medianHesitationMs) && medianHesitationMs < 500) return clampLevel(current + 1);
  return current;
}

function clampLevel(n: number): GuideLevel {
  if (n <= 0) return 0;
  if (n >= 4) return 4;
  return n as GuideLevel;
}

/**
 * Fit a note into a keyboard range by octave shifting. Returns { midi, shifted }.
 * If the range is narrower than an octave and no octave of the note fits, the octave closest to the
 * range is returned (still outside it). A reversed range (lowest > highest) is treated as swapped.
 */
export function fitToRange(midi: Midi, lowest: Midi, highest: Midi): { midi: Midi; shifted: boolean } {
  const lo = Math.min(lowest, highest);
  const hi = Math.max(lowest, highest);
  if (midi >= lo && midi <= hi) return { midi, shifted: false };
  let candidate: Midi;
  if (midi < lo) {
    const up = midi + 12 * Math.ceil((lo - midi) / 12); // first octave ≥ lo
    candidate = up <= hi ? up : closestTo(up, up - 12, lo, hi);
  } else {
    const down = midi - 12 * Math.ceil((midi - hi) / 12); // first octave ≤ hi
    candidate = down >= lo ? down : closestTo(down, down + 12, lo, hi);
  }
  return { midi: candidate, shifted: candidate !== midi };
}

function distanceToRange(m: Midi, lo: Midi, hi: Midi): number {
  return m < lo ? lo - m : m > hi ? m - hi : 0;
}

function closestTo(a: Midi, b: Midi, lo: Midi, hi: Midi): Midi {
  return distanceToRange(b, lo, hi) < distanceToRange(a, lo, hi) ? b : a;
}

/**
 * Convenience: fit every note of a frame into a keyboard range (octave shifting, de-duplicated,
 * ascending). Useful for lit-key keyboards smaller than 88 keys.
 */
export function fitFrameToRange(frame: GuideFrame, lowest: Midi, highest: Midi): GuideFrame {
  const fit = (ms: Midi[]): Midi[] => uniqueSorted(ms.map((m) => fitToRange(m, lowest, highest).midi));
  const out: GuideFrame = {
    now: fit(frame.now),
    next: fit(frame.next),
    colour: fit(frame.colour),
    safe: fit(frame.safe),
    flash: fit(frame.flash),
  };
  if (frame.celebrate !== undefined) out.celebrate = frame.celebrate;
  return out;
}

/**
 * Whether the learner has a lit-key keyboard set up (lit keys switched on with an output chosen). Without
 * one, practice screens show no light options: the on-screen help still fades by itself as you improve,
 * and goals that ask for fewer lights are waived.
 */
export function hasLitKeys(lights: { enabled: boolean; outputId?: string }): boolean {
  return lights.enabled && !!lights.outputId;
}
