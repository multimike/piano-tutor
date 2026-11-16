/**
 * One library-only progression (order 101+) in Library → Progressions: name, level, numerals, its chords
 * in C (or A minor), feel, description and where it's heard (genre/era only — never a song title).
 * The library progressions have no built-in song: "Jam with it" opens Jam on them, where you pick the
 * pattern and the key. Never touches the lights.
 */
import { useId } from 'react';
import { keyChipLabel, levelLabel, progressionChords } from '../../../core/jams';
import type { KeyName, Progression, ProgressionMeta } from '../../../core/types';

/** How many of the keys you can already play it in are named next to the badge. */
const KEYS_SHOWN = 3;

export interface ProgressionCardProps {
  progression: Progression;
  meta: ProgressionMeta | undefined;
  /** Keys in which the learner knows every chord (curriculum.playableKeys), in KEYS order. */
  knownKeys: KeyName[];
  onJam: () => void;
}

export function ProgressionCard({ progression: p, meta, knownKeys, onJam }: ProgressionCardProps): JSX.Element {
  const titleId = useId();
  const home: KeyName = p.mode === 'minor' ? 'A' : 'C';
  const homeName = p.mode === 'minor' ? 'A minor' : 'C';
  const shown = knownKeys.slice(0, KEYS_SHOWN).map(k => keyChipLabel(k, p.mode));
  return (
    <article className="card lib-card lib-prog-card" aria-labelledby={titleId} data-progression-id={p.id}>
      <header className="lib-card-head">
        <div className="lib-card-titles">
          <h3 id={titleId} className="lib-card-title">{p.name}</h3>
        </div>
        {meta && (
          <div className="lib-card-badges">
            <span className="chip" title={`Level ${meta.level} of 5`}>{levelLabel(meta.level)}</span>
          </div>
        )}
      </header>

      <p className="lib-numerals mono" aria-label={`Numerals: ${p.numerals.join(', ')}`}>
        {p.numerals.join(' – ')}
      </p>
      <p className="small lib-prog-chords">In {homeName}: {progressionChords(p, home).join(' – ')}</p>
      <p className="lib-feel">{p.feel}</p>
      <p className="lib-desc small">{p.description}</p>
      {meta && <p className="small muted lib-heard">Heard in: {meta.heardIn}</p>}

      {knownKeys.length > 0 && (
        <p className="lib-prog-known">
          <span className="chip chip-good lib-known">You know these chords ✓</span>
          <span className="small">in {shown.join(', ')}</span>
        </p>
      )}

      <div className="lib-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={onJam}>
          Jam with it<span className="cm-sr-only">: {p.name}</span>
        </button>
      </div>
    </article>
  );
}
