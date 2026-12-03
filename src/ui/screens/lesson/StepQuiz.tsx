/**
 * A quiz item: a fixed question or a drill of generated ones. Options are buttons in a fieldset whose
 * legend is the question. Lights nothing (a diagram uses the static on-screen colour layer only).
 *
 * - lesson, fixed: right → "Right — <explain>"; wrong → "Not quite — have another go" (that option is
 *   aria-disabled — never the disabled attribute, so keyboard focus is not dropped); a second wrong answer shows the answer. Score 1 / 0.7 / 0.25.
 * - lesson, drill: `count` questions, one try each, "Question 2 of 4". Score = right / count. Below
 *   `pass` it offers "Want a fresh set?" — Next stays enabled either way.
 * - recap / check: one try; correct = right the first time.
 * - optionSounds: each option gets its own ▶ (compare by ear, then pick). Sound only.
 * - hook (lesson, fixed): any answer completes the step at full score; a wrong pick shows the answer and
 *   the explain line — it is a listening warm-up, never a test.
 * - order (lesson): build the loop by ear (OrderGame).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { generateQuiz, seedOf } from '../../../courses/generators';
import type { QuizSource, QuizSpec } from '../../../courses/types';
import { mulberry32 } from '../../../practice/memoryGame';
import { HearButton } from './HearButton';
import { KeyboardDiagram } from './KeyboardDiagram';
import { OrderGame } from './OrderGame';
import { RefButtons } from './RefButtons';
import type { ItemMode } from './StepPlay';

export interface StepQuizProps {
  source: QuizSource;
  /**
   * Seed text. Lesson drills seed question n of attempt a with seedOf(seedText + a + n); recap and check
   * items use seedOf(seedText) (e.g. key + today). Option order is seeded the same way.
   */
  seedText: string;
  mode: ItemMode;
  onDone(score: number, correct: boolean): void;
}

/** Seeded order of `n` options (identity when not shuffling). */
export function optionOrder(n: number, shuffle: boolean, seed: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  if (!shuffle) return order;
  const rnd = mulberry32(seed >>> 0);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

interface QuestionProps {
  spec: QuizSpec;
  seed: number;
  /** Lesson fixed questions allow a second try. */
  secondTry: boolean;
  /** A hook: any answer ends the question (and counts as right). */
  hook?: boolean;
  /** firstTry: right the first time; final: right in the end. */
  onAnswered(firstTry: boolean, final: boolean): void;
  counter?: string;
  /** Move focus to this question when it appears (a drill's next question). */
  focusOnMount?: boolean;
}

function Question({ spec, seed, secondTry, hook = false, onAnswered, counter, focusOnMount }: QuestionProps): JSX.Element {
  const fieldRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => { if (focusOnMount) fieldRef.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const order = useMemo(() => optionOrder(spec.options.length, spec.shuffle ?? true, seed), [spec, seed]);
  const [wrong, setWrong] = useState<number[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const right = picked === spec.answer;

  const choose = (i: number) => {
    if (over || wrong.includes(i)) return;
    setPicked(i);
    if (i === spec.answer || hook) {
      // A hook never marks a pick wrong: it just shows the answer.
      setOver(true);
      onAnswered(hook || wrong.length === 0, true);
      return;
    }
    if (secondTry && wrong.length === 0) {
      setWrong([i]);
      return;
    }
    setWrong(w => [...w, i]);
    setOver(true);
    onAnswered(false, false);
  };

  let feedback = '';
  if (over && right) feedback = `Right — ${spec.explain}`;
  else if (over && hook) feedback = `Good try — it's “${spec.options[spec.answer]}”. ${spec.explain}`;
  else if (over) feedback = `Not quite — it's “${spec.options[spec.answer]}”. ${spec.explain}`;
  else if (wrong.length > 0) feedback = 'Not quite — have another go.';

  return (
    <fieldset className="ls-quiz" ref={fieldRef} tabIndex={-1}>
      <legend className="ls-question">
        {counter && <span className="ls-counter small muted">{counter}</span>}
        <span>{spec.question}</span>
      </legend>
      {spec.diagram && <KeyboardDiagram diagram={spec.diagram} held={[]} quiz />}
      {(spec.sound || (spec.refs && spec.refs.length > 0)) && (
        <div className="row ls-sounds">
          {spec.sound && <HearButton sound={spec.sound} label={spec.optionSounds ? 'Listen' : 'Hear it'} />}
          <RefButtons refs={spec.refs} />
        </div>
      )}
      <div className={`ls-opts${spec.optionSounds ? ' has-sounds' : ''}`}>
        {order.map(i => {
          const isAnswer = over && i === spec.answer;
          const isWrong = wrong.includes(i);
          const button = (
            <button
              key={i}
              type="button"
              className={`btn ls-opt${isAnswer ? ' is-right' : ''}${isWrong ? ' is-wrong' : ''}`}
              aria-pressed={picked === i}
              aria-disabled={over || isWrong || undefined}
              onClick={() => choose(i)}
            >
              {isAnswer && <span aria-hidden="true">✓ </span>}
              {isWrong && <span aria-hidden="true">✗ </span>}
              {spec.options[i]}
            </button>
          );
          const sound = spec.optionSounds?.[i];
          if (!sound) return button;
          return (
            <div key={i} className="ls-opt-pair">
              <HearButton sound={sound} label={`Hear ${spec.options[i]}`} compact className="btn ls-opt-hear" />
              {button}
            </div>
          );
        })}
      </div>
      <p className={`ls-feedback${over && (right || hook) ? ' is-good' : over ? ' is-warn' : ''}`} role="status" aria-live="polite">{feedback}</p>
    </fieldset>
  );
}

export function StepQuiz({ source, seedText, mode, onDone }: StepQuizProps): JSX.Element {
  if (source.type === 'fixed') {
    return (
      <Question
        spec={source.spec}
        seed={seedOf(`${seedText}:order`)}
        secondTry={mode === 'lesson'}
        hook={mode === 'lesson' && source.spec.hook === true}
        onAnswered={(first, final) => {
          // Lesson: first go 1, second go 0.7, shown 0.25 (finished — it still earns a star).
          if (mode === 'lesson') onDone(first ? 1 : final ? 0.7 : 0.25, first);
          else onDone(first ? 1 : 0, first);
        }}
      />
    );
  }
  if (source.type === 'order') {
    return <OrderGame order={source.order} seed={seedOf(`${seedText}:order`)} onDone={onDone} />;
  }
  return <Drill source={source} seedText={seedText} mode={mode} onDone={onDone} />;
}

function Drill({ source, seedText, mode, onDone }: StepQuizProps & { source: Extract<QuizSource, { type: 'drill' }> }): JSX.Element {
  const count = mode === 'lesson' ? Math.max(1, source.count) : 1;
  const [attempt, setAttempt] = useState(0);
  const [round, setRound] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [rightCount, setRightCount] = useState(0);
  const [over, setOver] = useState(false);

  const seed = mode === 'lesson' ? seedOf(`${seedText}${attempt}${round}`) : seedOf(seedText);
  const spec = useMemo<QuizSpec | null>(() => {
    try { return generateQuiz(source.gen, seed); } catch { return null; }
  }, [source.gen, seed]);

  if (!spec) return <p className="muted">This question could not be built — skip it for now.</p>;

  const onAnswered = (first: boolean) => {
    setAnswered(true);
    const total = rightCount + (first ? 1 : 0);
    setRightCount(total);
    if (round + 1 >= count) {
      setOver(true);
      if (mode === 'lesson') onDone(Math.round((total / count) * 100) / 100, total >= source.pass);
      else onDone(first ? 1 : 0, first);
    }
  };
  const nextQuestion = () => { setRound(r => r + 1); setAnswered(false); };
  const freshSet = () => { setAttempt(a => a + 1); setRound(0); setAnswered(false); setRightCount(0); setOver(false); };

  return (
    <div className="stack ls-drill">
      <Question
        key={`${attempt}-${round}`}
        spec={spec}
        seed={seed}
        secondTry={false}
        onAnswered={onAnswered}
        counter={count > 1 ? `Question ${round + 1} of ${count}` : undefined}
        focusOnMount={round > 0 || attempt > 0}
      />
      {answered && !over && (
        <div className="row"><button type="button" className="btn btn-primary" onClick={nextQuestion}>Next question</button></div>
      )}
      {over && mode === 'lesson' && count > 1 && (
        <div className="card-flat ls-drill-sum">
          <p><strong>{rightCount} of {count} right.</strong> {rightCount >= source.pass ? 'Nicely done.' : 'That is fine — it gets easier each time.'}</p>
          {rightCount < source.pass && (
            <button type="button" className="btn btn-sm" onClick={freshSet}>Want a fresh set?</button>
          )}
        </div>
      )}
    </div>
  );
}
