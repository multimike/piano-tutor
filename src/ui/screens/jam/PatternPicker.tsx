/**
 * PatternPicker: a modal listing every pattern (style) by STYLE_GROUPS, the sheet patterns first. Each
 * row chooses the pattern (progression and key stay) and has its own "Hear" preview on the current
 * chords and key. Sound only: nothing here touches the lights or writes to the profile.
 */
import { getStyle, hasStyle, STYLE_GROUPS } from '../../../core/patterns';
import { jamSongId } from '../../../core/songIds';
import type { JamCombo } from '../../../core/types';
import { Modal } from '../../components/common';
import { HearButton } from '../lesson/HearButton';

export interface PatternPickerProps {
  combo: JamCombo;
  patternMastery: Record<string, number>;
  onPick(styleId: string): void;
  onClose(): void;
}

export function PatternPicker({ combo, patternMastery, onPick, onClose }: PatternPickerProps): JSX.Element {
  return (
    <Modal title="Choose a pattern" onClose={onClose}>
      <div className="jm-picker">
        {STYLE_GROUPS.map((g) => (
          <section key={g.id} className="jm-picker-group" aria-labelledby={`jm-sg-${g.id}`}>
            <h3 id={`jm-sg-${g.id}`} className="jm-picker-title">
              {g.title}
              {g.id === 'sheet' && <span className="chip chip-teal jm-sheet-chip">From the sheets</span>}
            </h3>
            <p className="muted small jm-picker-blurb">{g.blurb}</p>
            <ul className="jm-rows">
              {g.styleIds.filter(hasStyle).map((id) => {
                const s = getStyle(id);
                const raw = patternMastery[id];
                const mastery = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw * 100) : 0;
                return (
                  <li key={id}>
                    <div className="jm-prow" role="group" aria-label={s.name}>
                      <button
                        type="button"
                        className="jm-row jm-prow-pick"
                        aria-pressed={id === combo.styleId}
                        data-style-id={id}
                        onClick={() => onPick(id)}
                      >
                        <span className="jm-row-head">
                          <strong className="jm-row-name">{s.name}</strong>
                          <Dots value={s.difficulty} />
                          {s.beatsPerBar === 3 && <span className="chip">3/4</span>}
                          {mastery > 0 && <span className="chip chip-good">{mastery}% mastered</span>}
                        </span>
                        <span className="small jm-row-meta">{s.newSkill}</span>
                      </button>
                      <HearButton
                        className="btn btn-sm jm-prow-hear"
                        label="Hear"
                        sound={{ kind: 'groove', chart: { from: 'song', songId: jamSongId(combo.progressionId, combo.key, id) }, styleId: id, bars: 2 }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}

/** Five difficulty dots (.jm-dots i.on), with the level as text for screen readers. */
export function Dots({ value }: { value: number }): JSX.Element {
  const v = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <span className="jm-dots" title={`Difficulty ${v} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= v ? 'on' : undefined} aria-hidden="true" />)}
      <span className="cm-sr-only">difficulty {v} of 5</span>
    </span>
  );
}
