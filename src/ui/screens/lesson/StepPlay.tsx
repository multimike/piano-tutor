/**
 * A play item: the learner presses keys (piano, computer keys or the keys on screen) and a PlayChecker
 * judges them. Notes accumulate like the engine's wait mode, so a chord can be built one key at a time.
 *
 * Lights: only the keys of the CURRENT item, steady (useSteadyLights + the `now` layer on screen), and
 * only when `show: 'lit'`, after "Show me" or at the end of the hint ladder. Never next / flash.
 *
 * Modes:
 * - lesson: hint ladder (show 'hint'): miss 1 → hints[0], miss 2 → hints[1], miss 3 → the answer lights.
 * - recap / check: no hints. Two misses → the item is wrong. "Show me" reveals it (and makes it wrong).
 *   Recap also offers "Skip — can't play now", reported as `skipped` (the caller writes nothing).
 *
 * How it sounds (PlaySpec.touch / pedal / length — the Pedal & Touch course): the checker also gets each
 * note's velocity, the pedal (real or virtual) and the time. A task with a pedal rule shows the Pedal
 * control (press and hold, or Space / V), so it works without a pedal. A touch rule is waived when there
 * is no velocity to judge (computer / on-screen keys, a fixed-velocity keyboard): the step says so, the
 * "Hear it" example teaches it, and `onDone` reports `waived`. None of this ever lights a key: while a
 * sound rule is being judged the checker's answerKeys() is empty.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PlayChecker, playRange, playScore, type PlayFeedback } from '../../../courses/playCheck';
import type { PlaySpec, PlayTarget } from '../../../courses/types';
import { pcName } from '../../../core/theory';
import type { GuideFrame, KeyName, Midi } from '../../../core/types';
import { EMPTY_FRAME } from '../../../lights/guide';
import { useApp, useProfile } from '../../AppContext';
import { PedalControl } from '../../components/PedalControl';
import { PianoKeyboard } from '../../components/PianoKeyboard';
import { useHeldNotes, useNoteInput, useScreenKeys } from '../../hooks';
import { ChordChips } from './ChordChips';
import { HearButton } from './HearButton';
import { RefButtons } from './RefButtons';
import { useSteadyLights } from './useSteadyLights';

export type ItemMode = 'lesson' | 'recap' | 'check';

export interface StepPlayProps {
  spec: PlaySpec;
  mode: ItemMode;
  /**
   * Called once: when the item is completed, judged wrong, or (recap) skipped. `waived` = it had a touch
   * rule that could not be checked (no velocity), so any touch passed.
   */
  onDone(score: number, correct: boolean, skipped?: boolean, waived?: boolean): void;
}

/** Shown under a touch task when no piano is connected: the example teaches it, any touch passes. */
export const TOUCH_NO_PIANO_TEXT =
  'These keys can’t feel how hard you press, so any touch counts for now. Listen to the example and copy it — with a piano connected, the app can check your touch.';
/** Shown when a connected keyboard sent one strength for every note. */
export const TOUCH_FIXED_TEXT =
  'Your keyboard sent the same strength for every note, so the touch wasn’t checked. If it has a "touch response" setting, switch it on.';

function perfNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/** A friendly hint when the content gives none, by target kind. */
export function genericHint(target: PlayTarget): string {
  switch (target.kind) {
    case 'any': return 'Press any key at all — a white one or a black one.';
    case 'zone': return target.below ? 'Go further left — the low keys are on the left.' : 'Go further right — the high keys are on the right.';
    case 'note': return 'Press “Hear it” if there is one, and look near the middle of the keyboard.';
    case 'pitch': return 'Use the black-key groups to find your way — C sits just left of the two black keys.';
    case 'chord': return 'Build it one key at a time — the keys do not have to go down together.';
    case 'interval': return 'Count up the keys from your first note, black keys included.';
    case 'keys': return 'Press each key one at a time — the order does not matter.';
    case 'sequence': return 'One at a time, in order. Take your time.';
  }
}

/** True at phone width (≤ 480px). */
export function isNarrow(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 480px)').matches;
  } catch {
    return false;
  }
}

/** Flat names (B♭) when the content spells with flats, else sharps. */
function spellingKey(spec: PlaySpec): KeyName {
  return /[A-G]b/.test(JSON.stringify(spec.target)) ? 'F' : 'C';
}

const usesDots = (t: PlayTarget): boolean =>
  t.kind === 'sequence' || t.kind === 'keys' || (t.kind === 'pitch' && (t.distinct ?? 1) > 1);

type Finished = 'done' | 'wrong' | 'skipped' | null;

export function StepPlay({ spec, mode, onDone }: StepPlayProps): JSX.Element {
  const { services, midiStatus } = useApp();
  const midi = services.midi;
  const { keyboardLowest, keyboardHighest } = useProfile().settings;
  // The player's keyboard: under 61 keys a written note it does not have is judged by pitch class.
  const [checker] = useState(() => new PlayChecker(spec, [keyboardLowest, keyboardHighest]));
  const [fb, setFb] = useState<PlayFeedback>(() => checker.state());
  const [revealed, setRevealed] = useState(false);
  const [finished, setFinished] = useState<Finished>(null);
  const [range] = useState<[Midi, Midi]>(() => playRange(spec, isNarrow()));
  const [lo, hi] = range;
  const show = spec.show ?? 'hint';
  const held = useHeldNotes();
  const screenKeys = useScreenKeys();
  const keyName = spellingKey(spec);
  const promptRef = useRef<HTMLParagraphElement>(null);

  const finish = (kind: Exclude<Finished, null>, state: PlayFeedback, wasRevealed: boolean) => {
    setFinished(kind);
    if (kind === 'skipped') { onDone(0, false, true); return; }
    const score = playScore(state.misses, wasRevealed, show);
    const correct = kind === 'done' && state.misses <= 1 && !wasRevealed;
    onDone(score, correct, false, kind === 'done' && state.touch === 'waived');
  };

  /** What the checker said after a note, a pedal change or a tick. */
  const handle = (next: PlayFeedback | null) => {
    if (finished || !next) return;
    setFb(next);
    if (next.status === 'done') { finish('done', next, revealed); return; }
    if (mode !== 'lesson') {
      if (next.misses >= 2) finish('wrong', next, revealed);
      return;
    }
    if (show === 'hint' && next.misses >= 3 && !revealed) setRevealed(true);
  };
  const handleRef = useRef(handle);
  handleRef.current = handle;

  useNoteInput(e => {
    if (finished) return;
    handle(checker.input({ type: e.type, midi: e.midi, timeMs: e.timeMs, source: e.source, velocity: e.velocity }));
  });

  // The pedal (real or virtual) and the clock, for tasks that ask for a pedal or a note length.
  const usesPedal = spec.pedal !== undefined;
  const usesClock = usesPedal || spec.length !== undefined;
  useEffect(() => {
    if (!usesPedal) return;
    handleRef.current(checker.pedal(midi.isSustainDown(), perfNow())); // it may already be down
    return midi.onSustain(down => handleRef.current(checker.pedal(down, perfNow())));
  }, [checker, midi, usesPedal]);
  useEffect(() => {
    if (!usesClock || finished) return;
    const id = setInterval(() => handleRef.current(checker.tick(perfNow())), 100);
    return () => clearInterval(id);
  }, [checker, usesClock, finished]);

  const showMe = () => {
    // The button goes away once the answer shows: keep keyboard focus on the item, not <body>.
    promptRef.current?.focus();
    setRevealed(true);
    if (mode !== 'lesson' && !finished) finish('wrong', fb, true);
  };

  // Keys to press now: the current item's answer, only when it should be shown.
  const lit = useMemo<Midi[]>(() => {
    const showing = (show === 'lit' && !finished) || (revealed && finished !== 'done' && finished !== 'skipped');
    return showing ? checker.answerKeys(lo, hi) : [];
  }, [checker, fb, finished, hi, lo, revealed, show]); // eslint-disable-line react-hooks/exhaustive-deps
  useSteadyLights(lit);

  const frame = useMemo<GuideFrame>(() => ({ ...EMPTY_FRAME, now: lit }), [lit]);

  // Chord chips: chip i ticks once the target item with its chord is played (each item ticks one chip).
  const chipTicks = useMemo<boolean[]>(() => {
    const chips = spec.chips ?? [];
    if (chips.length === 0) return [];
    const all = finished === 'done';
    const items = spec.target.kind === 'sequence' ? spec.target.items : spec.target.kind === 'chord' ? [{ chord: spec.target.chord }] : [];
    const used = new Set<number>();
    return chips.map(c => {
      const j = items.findIndex((it, k) => !used.has(k) && 'chord' in it && it.chord === c);
      if (j < 0) return all;
      used.add(j);
      return all || j < fb.done;
    });
  }, [spec, fb.done, finished]);
  const annotations = useMemo(() => {
    const a: Record<number, string> = {};
    for (const m of lit) a[m] = pcName(((m % 12) + 12) % 12, keyName);
    return a;
  }, [lit, keyName]);

  // Hint ladder (lesson mode only).
  let hint: string | null = null;
  if (mode === 'lesson' && show === 'hint' && !finished && fb.misses > 0) {
    const hints = spec.hints ?? [];
    if (fb.misses >= 3 || revealed) hint = 'Here it is — the lit keys show you. Press them to carry on.';
    else if (fb.misses === 1) hint = hints[0] ?? genericHint(spec.target);
    else hint = hints[1] ?? hints[0] ?? genericHint(spec.target);
  } else if (mode === 'lesson' && revealed && !finished) {
    hint = 'Here it is — the lit keys show you. Press them to carry on.';
  }

  let status: string;
  if (finished === 'done') status = spec.success ?? (fb.misses === 0 && !revealed ? "That's it!" : "That's it — got there.");
  else if (finished === 'wrong') status = revealed ? 'Here it is — have a look and it will come back later.' : 'Not this time — that is how it sticks. Press “Show me” to see it.';
  else if (finished === 'skipped') status = 'Skipped — this one will come back another day.';
  else if (fb.message) status = fb.message;
  else if (fb.status === 'progress') status = fb.total > 1 ? `${fb.done} of ${fb.total} — keep going.` : 'Good — keep going.';
  else status = '';

  return (
    <div className="stack ls-play">
      <p className="ls-prompt" ref={promptRef} tabIndex={-1}>{spec.prompt}</p>
      {(spec.sound || (spec.refs && spec.refs.length > 0)) && (
        <div className="row ls-sounds">
          {spec.sound && <HearButton sound={spec.sound} />}
          <RefButtons refs={spec.refs} />
        </div>
      )}

      {spec.chips && spec.chips.length > 0 && <ChordChips chords={spec.chips} ticked={chipTicks} />}

      {usesDots(spec.target) && fb.total > 1 && !(spec.chips && spec.chips.length > 0) && (
        <ol className="ls-dots" aria-label={`${fb.done} of ${fb.total} done`}>
          {Array.from({ length: fb.total }, (_, i) => (
            <li key={i} className={`ls-dot${i < fb.done ? ' is-done' : ''}`}>
              <span aria-hidden="true">{i < fb.done ? '✓' : i + 1}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="ls-keys">
        <PianoKeyboard
          lowest={lo}
          highest={hi}
          held={held}
          frame={frame}
          onNote={screenKeys}
          labels="none"
          annotations={annotations}
          keyName={keyName}
          ariaLabel="Piano keyboard — play here or on your piano"
        />
      </div>

      {usesPedal && <PedalControl className="ls-pedal" />}
      {spec.touch && !midiStatus.pending && midiStatus.inputs.length === 0 && (
        <p className="small muted ls-touch-note">{TOUCH_NO_PIANO_TEXT}</p>
      )}
      {spec.touch && finished === 'done' && fb.touch === 'waived' && midiStatus.inputs.length > 0 && (
        // A piano is connected, yet there was no touch to judge: it sent one strength, or other keys were used.
        <p className="small muted ls-touch-note" role="status">{fb.fixedVelocity ? TOUCH_FIXED_TEXT : TOUCH_NO_PIANO_TEXT}</p>
      )}

      <p className={`ls-feedback${finished === 'done' ? ' is-good' : finished === 'wrong' ? ' is-warn' : ''}`} role="status" aria-live="polite">
        {finished === 'done' && <span aria-hidden="true">✓ </span>}
        {status}
      </p>
      <div className="ls-hint-live" aria-live="polite">
        {hint && <p className="ls-hint small"><span aria-hidden="true">💡 </span>{hint}</p>}
      </div>

      <div className="row ls-play-actions">
        {!revealed && show !== 'lit' && finished !== 'done' && finished !== 'skipped' && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={showMe}>Show me</button>
        )}
        {mode === 'recap' && !finished && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => finish('skipped', fb, revealed)}>
            Skip — can't play now
          </button>
        )}
      </div>
    </div>
  );
}
