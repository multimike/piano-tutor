/**
 * The four playing levels as cards (practice/levels): used by Practice's set-up and a lesson's band step.
 * The chosen one is pressed; levels already reached carry a ✓.
 */
import { levelDetail, PLAY_LEVELS, type PlayLevel } from '../../practice/levels';
import './components.css';

export interface LevelCardsProps {
  labelledBy: string;
  /** The pressed level (null: the settings match no level). */
  current: PlayLevel | null;
  best?: PlayLevel;
  litKeys: boolean;
  /** The song has chords that easy chords simplify (levels 1–2 say "easy chords"). */
  hardChords?: boolean;
  disabled?: boolean;
  onLevel(level: PlayLevel): void;
}

export function LevelCards({ labelledBy, current, best, litKeys, hardChords = false, disabled = false, onLevel }: LevelCardsProps): JSX.Element {
  return (
    <div className="cm-level-cards" role="group" aria-labelledby={labelledBy}>
      {PLAY_LEVELS.map(l => (
        <button
          key={l.level}
          type="button"
          className="cm-level-card"
          aria-pressed={current === l.level}
          disabled={disabled}
          onClick={() => onLevel(l.level)}
        >
          <span className="cm-level-card-title">
            {l.level} · {l.title}
            {best !== undefined && best >= l.level && <span className="cm-level-card-done"><span aria-hidden="true"> ✓</span><span className="cm-sr"> (reached)</span></span>}
          </span>
          <span className="cm-level-card-detail">{levelDetail(l, litKeys, hardChords)}</span>
        </button>
      ))}
    </div>
  );
}
