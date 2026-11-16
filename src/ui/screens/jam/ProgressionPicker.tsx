/**
 * ProgressionPicker: a modal listing every progression (path and library) by group. Choosing one keeps
 * the pattern and moves the key only when the mode changes (G major ↔ E minor), so the learner hears
 * the same pattern on new chords. Picking writes nothing to the profile.
 */
import { useMemo, useState } from 'react';
import { ALL_PROGRESSIONS, findProgression, playableKeys } from '../../../core/curriculum';
import { defaultKey, levelLabel, progressionChords } from '../../../core/jams';
import { getStyle, hasStyle } from '../../../core/patterns';
import { PROGRESSION_GROUPS, PROGRESSION_META } from '../../../core/progressionLibrary';
import type { JamCombo } from '../../../core/types';
import { Modal, Segmented } from '../../components/common';

type Filter = 'all' | 'known';

export interface ProgressionPickerProps {
  combo: JamCombo;
  chordsKnown: string[];
  onPick(progressionId: string): void;
  onClose(): void;
}

export function ProgressionPicker({ combo, chordsKnown, onPick, onClose }: ProgressionPickerProps): JSX.Element {
  const [filter, setFilter] = useState<Filter>('all');
  const curMode = findProgression(combo.progressionId)?.mode ?? 'major';
  const knownIds = useMemo(
    () => new Set(ALL_PROGRESSIONS.filter((p) => playableKeys(p, chordsKnown).length > 0).map((p) => p.id)),
    [chordsKnown],
  );
  const groups = PROGRESSION_GROUPS.map((g) => ({
    group: g,
    items: ALL_PROGRESSIONS.filter((p) => PROGRESSION_META[p.id]?.group === g.id && (filter === 'all' || knownIds.has(p.id))),
  })).filter((g) => g.items.length > 0);

  return (
    <Modal title="Choose the chords" onClose={onClose}>
      <div className="jm-picker">
        <Segmented<Filter>
          ariaLabel="Show progressions"
          value={filter}
          onChange={setFilter}
          options={[{ value: 'all', label: 'All' }, { value: 'known', label: 'Chords I know' }]}
        />
        {groups.length === 0 && (
          <p className="muted jm-picker-empty">None yet — play a few jams and more chords count as known.</p>
        )}
        {groups.map(({ group, items }) => (
          <section key={group.id} className="jm-picker-group" aria-labelledby={`jm-pg-${group.id}`}>
            <h3 id={`jm-pg-${group.id}`} className="jm-picker-title">{group.title}</h3>
            <p className="muted small jm-picker-blurb">{group.blurb}</p>
            <ul className="jm-rows">
              {items.map((p) => {
                const meta = PROGRESSION_META[p.id];
                const key = defaultKey(p, combo.key, curMode);
                const suggested = (meta?.suggested ?? []).filter(hasStyle).map((id) => getStyle(id).name);
                const known = knownIds.has(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="jm-row"
                      aria-pressed={p.id === combo.progressionId}
                      data-progression-id={p.id}
                      onClick={() => onPick(p.id)}
                    >
                      <span className="jm-row-head">
                        <strong className="jm-row-name">{p.name}</strong>
                        {meta && <span className="chip jm-level">{levelLabel(meta.level)}</span>}
                        {known && (
                          <span className="jm-row-known">
                            <span aria-hidden="true">✓</span>
                            <span className="cm-sr-only">, you know these chords</span>
                          </span>
                        )}
                      </span>
                      <span className="mono jm-row-numerals">{p.numerals.join(' – ')}</span>
                      <span className="mono jm-row-chords">{progressionChords(p, key).join(' – ')}</span>
                      <span className="muted jm-row-feel">{p.feel}</span>
                      {meta && <span className="small jm-row-meta">Heard in: {meta.heardIn}</span>}
                      {suggested.length > 0 && <span className="small jm-row-meta">Sounds great with: {suggested.join(', ')}</span>}
                    </button>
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
