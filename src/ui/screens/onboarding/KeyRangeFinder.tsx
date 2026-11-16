/**
 * "Find my keyboard's size by pressing keys": the learner presses the lowest key, then the highest, and the
 * range is exactly what their piano sends — no counting keys, and it works for any size (25, 49, 61, 76, 88 …).
 *
 * Only notes from a connected piano (source 'midi') count: the computer keyboard and the on-screen keys
 * have no "lowest key". The two presses may come in either order (we take the lower and the higher); a
 * span under an octave or a note outside a piano's range (an octave-shift button left on) asks again.
 */
import { useState } from 'react';
import { noteName } from '../../../core/theory';
import type { Midi } from '../../../core/types';
import { useApp } from '../../AppContext';
import { useNoteInput } from '../../hooks';
import { describeRange, MIN_SPAN, RANGE_MAX, RANGE_MIN } from '../settings/presets';

type Phase = 'idle' | 'low' | 'high' | 'done';

export interface FoundRange { lowest: Midi; highest: Midi }

/** Check two pressed keys; returns the range or a sentence saying why it can't be right. */
export function rangeFromPresses(a: Midi, b: Midi): FoundRange | { problem: string } {
  const lowest = Math.min(a, b);
  const highest = Math.max(a, b);
  if (lowest < RANGE_MIN || highest > RANGE_MAX) {
    return { problem: "That's outside a piano's range. If your keyboard has octave buttons, set them back to the middle and try again." };
  }
  if (highest - lowest < MIN_SPAN) {
    return { problem: `Those keys are only ${highest - lowest + 1} keys apart. Press the key furthest to the left first, then the one furthest to the right.` };
  }
  return { lowest, highest };
}

export function KeyRangeFinder({ onFound }: { onFound(range: FoundRange): void }): JSX.Element {
  const { midiStatus } = useApp();
  const [phase, setPhase] = useState<Phase>('idle');
  const [low, setLow] = useState<Midi | null>(null);
  const [found, setFound] = useState<FoundRange | null>(null);
  const [problem, setProblem] = useState('');

  useNoteInput(e => {
    if (e.type !== 'on' || e.source !== 'midi') return;
    if (phase === 'low') {
      setLow(e.midi);
      setProblem('');
      setPhase('high');
    } else if (phase === 'high' && low !== null) {
      const r = rangeFromPresses(low, e.midi);
      if ('problem' in r) {
        setProblem(r.problem);
        setLow(null);
        setPhase('low');
        return;
      }
      setFound(r);
      setPhase('done');
      onFound(r);
    }
  });

  const start = () => {
    setLow(null);
    setFound(null);
    setProblem('');
    setPhase('low');
  };

  const noPiano = midiStatus.inputs.length === 0;

  if (phase === 'idle') {
    return (
      <div className="ob-finder">
        <button type="button" className="btn" onClick={start}>
          <span aria-hidden="true">🎹</span> Find it by pressing two keys
        </button>
      </div>
    );
  }

  return (
    <div className="ob-finder">
      <div className={`ob-detector${phase === 'done' ? ' is-heard' : ''}`} role="status" aria-live="polite">
        {phase === 'done' && found ? (
          <>
            <span className="ob-detector-mark" aria-hidden="true">✓</span>
            <span>
              <strong>Found it: {found.highest - found.lowest + 1} keys</strong>
              <span className="ob-detector-sub"> — {describeRange(found.lowest, found.highest).split(' · ')[0]}.</span>
            </span>
          </>
        ) : (
          <>
            <span className="ob-detector-pulse" aria-hidden="true" />
            <span>
              {phase === 'low' ? (
                <strong>Press the lowest key — the one furthest to the left.</strong>
              ) : (
                <>
                  <strong>Now press the highest key — the one furthest to the right.</strong>
                  {low !== null && <span className="ob-detector-sub"> Lowest: {noteName(low)}.</span>}
                </>
              )}
              {problem && <span className="ob-detector-sub ob-finder-problem"> {problem}</span>}
            </span>
          </>
        )}
      </div>
      {noPiano && phase !== 'done' && (
        <p className="small muted">This listens to your piano, so connect it first (step 1).</p>
      )}
      <div className="ob-finder-actions">
        {phase === 'done' ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={start}>Try again</button>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPhase(found ? 'done' : 'idle')}>Cancel</button>
        )}
      </div>
    </div>
  );
}
