/**
 * Chord chips on a play step: tap one to hear the chord (broken, then together); a chip ticks ✓ once you
 * have played its chord. Sound only — chips never light keys (the lit keys stay the play step's own,
 * steady, and only the keys to press).
 */
import { chipSound, usePlaySound } from './usePlayChord';

export interface ChordChipsProps {
  chords: readonly string[];
  /** Index i is ticked when ticked[i] is true. */
  ticked: readonly boolean[];
}

export function ChordChips({ chords, ticked }: ChordChipsProps): JSX.Element {
  const play = usePlaySound();
  const done = ticked.filter(Boolean).length;
  return (
    <div className="ls-chips">
      <ul className="ls-chip-row" aria-label={`Chords — ${done} of ${chords.length} played. Tap one to hear it.`}>
        {chords.map((c, i) => (
          <li key={`${c}-${i}`}>
            <button
              type="button"
              className={`ls-chip${ticked[i] ? ' is-ticked' : ''}`}
              onClick={() => play(chipSound(c))}
              aria-label={`${c}${ticked[i] ? ' — played' : ''}. Tap to hear it.`}
            >
              <span className="ls-chip-name">{c}</span>
              <span className="ls-chip-mark" aria-hidden="true">{ticked[i] ? '✓' : '▶'}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="small muted ls-chip-tip">Tap a chord to hear it. Play it to tick it off.</p>
    </div>
  );
}
