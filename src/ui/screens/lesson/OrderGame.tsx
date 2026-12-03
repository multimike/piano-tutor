/**
 * Build the loop (a lesson quiz step, `{ type: 'order' }`): hear a loop, then tap its chords into the order
 * you heard. A chord below plays and fills the first empty place; a placed chord (marked ✕) is taken out
 * again on tap, leaving its place empty. "Hear my order" plays your row back once two or more are placed.
 * Check marks each place ✓ or ✗ and allows one more go (Check waits until the row has changed); after
 * that the right order is shown. Sound only — it never lights keys. Chord taps sound over the loop
 * instead of cutting it off.
 *
 * Score: right first time 1, right on the second go 0.7, shown 0.3 (finishing always earns a star).
 */
import { useMemo, useRef, useState } from 'react';
import type { OrderQuiz } from '../../../courses/types';
import { HearButton } from './HearButton';
import { optionOrder } from './StepQuiz';
import { chipSound, usePlaySound } from './usePlayChord';

export interface OrderGameProps {
  order: OrderQuiz;
  seed: number;
  onDone(score: number, correct: boolean): void;
}

type Phase = 'building' | 'checked' | 'right' | 'shown';

/** A seeded shuffle of the chips that is never already the right order (when that is possible). */
function poolOrder(chords: readonly string[], seed: number): number[] {
  const order = optionOrder(chords.length, true, seed);
  const same = order.every((i, k) => chords[i] === chords[k]);
  if (!same || chords.length < 2 || new Set(chords).size < 2) return order;
  return [...order.slice(1), order[0]];
}

export function OrderGame({ order, seed, onDone }: OrderGameProps): JSX.Element {
  const play = usePlaySound();
  const n = order.chords.length;
  const pool = useMemo(() => poolOrder(order.chords, seed), [order.chords, seed]);
  /** Place → chip id (index into order.chords), or null while the place is empty. */
  const [slots, setSlots] = useState<(number | null)[]>(() => order.chords.map(() => null));
  const [phase, setPhase] = useState<Phase>('building');
  const [tries, setTries] = useState(0);
  const [marks, setMarks] = useState<(boolean | undefined)[] | null>(null);
  /** The row as it was last checked: Check waits until the learner has changed it. */
  const [checkedRow, setCheckedRow] = useState<string | null>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const poolRefs = useRef(new Map<number, HTMLButtonElement>());

  const over = phase === 'right' || phase === 'shown';
  const row: (number | null)[] = phase === 'shown' ? order.chords.map((_, i) => i) : slots;
  const placedIds = slots.filter((c): c is number => c !== null);
  const full = placedIds.length === n;
  const rowKey = slots.map(c => (c === null ? '-' : order.chords[c])).join('|');
  const canCheck = full && !over && rowKey !== checkedRow;

  const place = (chip: number) => {
    const free = slots.indexOf(null);
    if (over || slots.includes(chip) || free < 0) return;
    play(chipSound(order.chords[chip]), { overlap: true });
    setSlots(s => s.map((c, k) => (k === free ? chip : c)));
  };
  const unplace = (pos: number) => {
    const chip = slots[pos];
    if (over || chip === null) return;
    setSlots(s => s.map((c, k) => (k === pos ? null : c)));
    // Its mark goes with it; the other places keep theirs.
    setMarks(m => (m ? m.map((v, k) => (k === pos ? undefined : v)) : m));
    // The button goes away: keep keyboard focus on the chord that is free again.
    requestAnimationFrame(() => poolRefs.current.get(chip)?.focus());
  };
  const startOver = () => {
    if (placedIds.length === 0) return;
    setSlots(order.chords.map(() => null));
    setMarks(null);
    requestAnimationFrame(() => poolRefs.current.get(pool[0])?.focus());
  };

  const check = () => {
    if (!canCheck) return;
    const m = slots.map((chip, k) => chip !== null && order.chords[chip] === order.chords[k]);
    setCheckedRow(rowKey);
    if (m.every(Boolean)) {
      setPhase('right');
      setMarks(m);
      onDone(tries === 0 ? 1 : 0.7, tries === 0);
    } else if (tries === 0) {
      setTries(1);
      setMarks(m);
      setPhase('checked');
    } else {
      setPhase('shown');
      setMarks(null);
      onDone(0.3, false);
    }
    feedbackRef.current?.focus();
  };

  const rightCount = marks ? marks.filter(v => v === true).length : 0;
  let feedback = '';
  if (phase === 'right') feedback = `${tries === 0 ? 'Spot on' : 'Got it'} — ${order.explain}`;
  else if (phase === 'shown') feedback = `Here's the order. ${order.explain}`;
  else if (phase === 'checked' && !full) feedback = 'Now fill the gaps — tap a chord below to put it in the first empty place.';
  else if (phase === 'checked' && rightCount === 0) feedback = 'None in place yet. Listen to the loop again, take the chords out and have another go.';
  else if (phase === 'checked') feedback = 'Nearly — the ✓ ones are in the right place. Take out a ✗ chord, listen again, and fill the gap.';

  return (
    <fieldset className="ls-quiz ls-order">
      <legend className="ls-question"><span>{order.question}</span></legend>
      <div className="row ls-sounds">
        <HearButton sound={order.sound} label="Hear the loop" />
        {placedIds.length >= 2 && !over && (
          <HearButton sound={{ kind: 'chords', chords: placedIds.map(i => order.chords[i]), beats: 2 }} label="Hear my order" className="btn btn-ghost" />
        )}
      </div>

      <ol className="ls-order-slots" aria-label={`Your order — ${placedIds.length} of ${n} placed`}>
        {Array.from({ length: n }, (_, pos) => {
          const chip = row[pos];
          const mark = marks?.[pos];
          if (chip === null || chip === undefined) {
            return <li key={pos} className="ls-slot is-empty"><span className="ls-slot-num" aria-hidden="true">{pos + 1}</span></li>;
          }
          return (
            <li key={pos} className={`ls-slot${mark === true ? ' is-right' : mark === false ? ' is-wrong' : ''}${phase === 'shown' ? ' is-shown' : ''}`}>
              <button
                type="button"
                className="ls-chip"
                onClick={() => unplace(pos)}
                aria-disabled={over || undefined}
                aria-label={`Place ${pos + 1}: ${order.chords[chip]}${mark === true ? ', right' : mark === false ? ', not here' : ''}${over ? '' : '. Tap to take it out.'}`}
              >
                <span className="ls-chip-name">{order.chords[chip]}</span>
                <span className="ls-chip-mark" aria-hidden="true">{mark === true ? '✓' : mark === false ? '✗' : over ? '' : '✕'}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {!over && (
        <ul className="ls-chip-row ls-order-pool" aria-label="Chords to place — tap one to hear it and add it">
          {pool.map(chip => (
            <li key={chip}>
              <button
                ref={el => { if (el) poolRefs.current.set(chip, el); else poolRefs.current.delete(chip); }}
                type="button"
                className={`ls-chip${slots.includes(chip) ? ' is-used' : ''}`}
                onClick={() => place(chip)}
                aria-disabled={slots.includes(chip) || full || undefined}
                aria-label={`${order.chords[chip]}${slots.includes(chip) ? ' — placed' : ''}`}
              >
                <span className="ls-chip-name">{order.chords[chip]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!over && (
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={check} aria-disabled={!canCheck || undefined}>Check</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={startOver} aria-disabled={placedIds.length === 0 || undefined}>Start over</button>
        </div>
      )}
      <p
        ref={feedbackRef}
        tabIndex={-1}
        className={`ls-feedback${phase === 'right' ? ' is-good' : ''}`}
        role="status"
        aria-live="polite"
      >
        {phase === 'right' && <span aria-hidden="true">✓ </span>}
        {feedback}
      </p>
    </fieldset>
  );
}
