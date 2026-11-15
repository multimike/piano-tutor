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
 */
import { useMemo, useRef, useState } from 'react';
import { PlayChecker, playRange, playScore, type PlayFeedback } from '../../../courses/playCheck';
import type { PlaySpec, PlayTarget } from '../../../courses/types';
import { pcName } from '../../../core/theory';
import type { GuideFrame, KeyName, Midi } from '../../../core/types';
import { EMPTY_FRAME } from '../../../lights/guide';
import { PianoKeyboard } from '../../components/PianoKeyboard';
import { useHeldNotes, useNoteInput, useScreenKeys } from '../../hooks';
import { HearButton } from './HearButton';
import { RefButtons } from './RefButtons';
import { useSteadyLights } from './useSteadyLights';

export type ItemMode = 'lesson' | 'recap' | 'check';

export interface StepPlayProps {
  spec: PlaySpec;
  mode: ItemMode;
  /** Called once: when the item is completed, judged wrong, or (recap) skipped. */
  onDone(score: number, correct: boolean, skipped?: boolean): void;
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
  const [checker] = useState(() => new PlayChecker(spec));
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
    onDone(score, correct);
  };

  useNoteInput(e => {
    if (finished) return;
    const next = checker.input({ type: e.type, midi: e.midi, timeMs: e.timeMs, source: e.source });
    if (!next) return;
    setFb(next);
    if (next.status === 'done') { finish('done', next, revealed); return; }
    if (mode !== 'lesson') {
      if (next.misses >= 2) finish('wrong', next, revealed);
      return;
    }
    if (show === 'hint' && next.misses >= 3 && !revealed) setRevealed(true);
  });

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

      {usesDots(spec.target) && fb.total > 1 && (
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
