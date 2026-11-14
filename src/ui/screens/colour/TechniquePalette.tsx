/** Technique palette for the Colour lab: grouped by level, one-line descriptions, tip on the picked one. */
import { memo, useMemo } from 'react';
import type { ColourTechniqueInfo } from '../../../core/types';
import { CATEGORY_CHIP, CATEGORY_LABEL, groupByLevel, LEVEL_NAMES } from './colourLabModel';

export interface TechniquePaletteProps {
  techniques: ColourTechniqueInfo[];
  selectedId: string;
  tried: string[];
  onSelect: (id: string) => void;
}

export const TechniquePalette = memo(function TechniquePalette({ techniques, selectedId, tried, onSelect }: TechniquePaletteProps): JSX.Element {
  const groups = useMemo(() => groupByLevel(techniques), [techniques]);
  const triedSet = useMemo(() => new Set(tried), [tried]);
  return (
    <aside className="cl-palette card" aria-labelledby="cl-palette-title">
      <div className="row-between cl-palette-head">
        <h2 id="cl-palette-title">Colours to try</h2>
        <span className="small muted">{tried.length ? `${triedSet.size} tried` : 'Pick one'}</span>
      </div>
      {groups.map(g => (
        <section key={g.level} className="cl-level" aria-labelledby={`cl-level-${g.level}`}>
          <h3 id={`cl-level-${g.level}`} className="cl-level-title">
            <span className="cl-level-no">Level {g.level}</span> {LEVEL_NAMES[g.level] ?? ''}
          </h3>
          <ul className="cl-tech-list">
            {g.items.map(t => {
              const selected = t.id === selectedId;
              const done = triedSet.has(t.id);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    className={`cl-tech${selected ? ' cl-tech-on' : ''}`}
                    aria-pressed={selected}
                    onClick={() => onSelect(t.id)}
                  >
                    <span className="cl-tech-top">
                      <span className="cl-tech-name">{t.name}</span>
                      <span className={`chip ${CATEGORY_CHIP[t.category]} cl-chip`}>{CATEGORY_LABEL[t.category]}</span>
                      {done && <span className="cl-tried" title="You've tried this one">✓<span className="cm-sr-only"> tried</span></span>}
                    </span>
                    <span className="cl-tech-desc">{t.description}</span>
                  </button>
                  {selected && <p className="cl-tip"><strong>Tip:</strong> {t.tip}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </aside>
  );
});
