/** "Which one was coloured?" — plays the plain and coloured phrase in a counter-driven order; you guess. */
import { useEffect, useRef, useState } from 'react';
import type { NoteEvent } from '../../../core/types';
import { useApp } from '../../AppContext';
import { colouredFirst } from './colourLabModel';

const GAP_MS = 600;

export interface EarTrainingProps {
  plainNotes: NoteEvent[];
  colouredNotes: NoteEvent[];
  bpm: number;
  /** Name of the technique (for feedback). */
  techniqueName: string;
  /** When set, the mode is unavailable and this explains why. */
  unavailable?: string;
  /** Called before anything plays (e.g. to stop a running loop). */
  onBeforePlay: () => void;
  /** Bumps whenever another part of the screen takes over the audio. */
  audioEpoch: number;
}

type Phase = 'idle' | 'first' | 'second' | 'guess' | 'result';

export function EarTraining({ plainNotes, colouredNotes, bpm, techniqueName, unavailable, onBeforePlay, audioEpoch }: EarTrainingProps): JSX.Element {
  const { services, unlockAudio } = useApp();
  const { audio } = services;
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [message, setMessage] = useState('');
  const token = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  // Anything else taking the audio (or a new technique) cancels a pair that is playing.
  useEffect(() => {
    token.current += 1;
    window.clearTimeout(timer.current);
    setPhase(p => (p === 'first' || p === 'second' ? 'idle' : p));
  }, [audioEpoch]);
  // A new technique starts a fresh little game.
  useEffect(() => {
    setPhase('idle');
    setMessage('');
    setScore({ right: 0, total: 0 });
  }, [techniqueName]);
  useEffect(() => () => {
    token.current += 1;
    window.clearTimeout(timer.current);
  }, []);

  const firstIsColoured = colouredFirst(round);

  const playPair = async () => {
    onBeforePlay();
    void unlockAudio();
    const my = ++token.current;
    const [a, b] = firstIsColoured ? [colouredNotes, plainNotes] : [plainNotes, colouredNotes];
    setMessage('');
    setPhase('first');
    await audio.playNotes(a, bpm);
    if (token.current !== my) return;
    await new Promise<void>(resolve => { timer.current = window.setTimeout(resolve, GAP_MS); });
    if (token.current !== my) return;
    setPhase('second');
    await audio.playNotes(b, bpm);
    if (token.current !== my) return;
    setPhase('guess');
  };

  const guess = (first: boolean) => {
    const right = first === firstIsColoured;
    const which = firstIsColoured ? 'first' : 'second';
    setScore(s => ({ right: s.right + (right ? 1 : 0), total: s.total + 1 }));
    setMessage(right
      ? `Yes — the ${which} one had the ${techniqueName.toLowerCase()}. Good ears!`
      : `It was the ${which} one. Listen again for the extra shimmer — it's subtle at first.`);
    setPhase('result');
  };

  const next = () => {
    setRound(r => r + 1);
    setPhase('idle');
    setMessage('');
  };

  const busy = phase === 'first' || phase === 'second';
  const canGuess = phase === 'guess';

  return (
    <section className="card cl-ear" aria-labelledby="cl-ear-title">
      <div className="row-between">
        <h2 id="cl-ear-title">Which one was coloured?</h2>
        {score.total > 0 && <span className="chip chip-teal">{score.right} of {score.total}</span>}
      </div>
      {unavailable ? (
        <p className="muted small">{unavailable}</p>
      ) : (
        <>
          <p className="muted small">Two short versions, one plain and one with {techniqueName.toLowerCase()}. Pick the coloured one.</p>
          <div className="row cl-ear-row">
            {phase === 'result' ? (
              <button type="button" className="btn btn-primary" onClick={next}>Next pair</button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => void playPair()} disabled={busy}>
                {phase === 'guess' ? 'Hear them again' : busy ? 'Listening…' : 'Play the pair'}
              </button>
            )}
            <div className="cl-ear-dots" aria-hidden="true">
              <span className={`cl-ear-dot${phase === 'first' ? ' cl-ear-dot-on' : ''}`}>1</span>
              <span className={`cl-ear-dot${phase === 'second' ? ' cl-ear-dot-on' : ''}`}>2</span>
            </div>
          </div>
          <div className="row cl-ear-row" role="group" aria-label="Your guess">
            <button type="button" className="btn" onClick={() => guess(true)} disabled={!canGuess}>The first</button>
            <button type="button" className="btn" onClick={() => guess(false)} disabled={!canGuess}>The second</button>
          </div>
        </>
      )}
      <p className="cl-ear-msg" role="status" aria-live="polite">
        {busy ? (phase === 'first' ? 'Playing the first one…' : 'Now the second…') : message}
      </p>
    </section>
  );
}
