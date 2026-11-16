/**
 * Every pattern (style) as a grouped, pickable list, in STYLE_GROUPS order. Used by Practice's
 * "Remix it" (non-jam songs, the song's own feel excluded) and "Swap pattern" (jams, nothing excluded).
 * Picking only reports the id; the caller decides what that means (remix or sibling jam).
 */
import { useId } from 'react';
import { STYLES, STYLE_GROUPS } from '../../../core/patterns';
import type { StyleInfo } from '../../../core/types';

export interface StyleListProps {
  /** The style playing now (aria-pressed). */
  current: string;
  /** Style ids left out of the list. */
  exclude: readonly string[];
  onPick(id: string): void;
  disabled?: boolean;
}

interface Group { id: string; title: string; styles: StyleInfo[] }

/** STYLE_GROUPS with the styles resolved and excluded ones removed; empty groups dropped. */
function groupsFor(exclude: readonly string[]): Group[] {
  const byId = new Map(STYLES.map(s => [s.id, s]));
  const skip = new Set(exclude);
  const seen = new Set<string>();
  const groups: Group[] = STYLE_GROUPS.map(g => {
    const styles: StyleInfo[] = [];
    for (const id of g.styleIds) {
      const s = byId.get(id);
      if (!s || seen.has(id)) continue;
      seen.add(id);
      if (!skip.has(id)) styles.push(s);
    }
    return { id: g.id, title: g.title, styles };
  });
  // Every style is in a group today (pinned by the engine's tests); never let one silently vanish.
  const rest = STYLES.filter(s => !seen.has(s.id) && !skip.has(s.id));
  if (rest.length > 0) groups.push({ id: 'more', title: 'More patterns', styles: rest });
  return groups.filter(g => g.styles.length > 0);
}

export function StyleList({ current, exclude, onPick, disabled = false }: StyleListProps): JSX.Element {
  const baseId = useId();
  const groups = groupsFor(exclude);
  return (
    <div className="pr-remix-groups">
      {groups.map(g => {
        const headingId = `${baseId}-${g.id}`;
        return (
          <div key={g.id} className="pr-remix-section">
            <h3 id={headingId} className="pr-remix-group">
              {g.title}
              {g.id === 'sheet' && <span className="chip chip-teal pr-remix-chip">From the sheets</span>}
            </h3>
            <ul className="pr-remix-list" aria-labelledby={headingId}>
              {g.styles.map(s => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="pr-remix-item"
                    aria-pressed={s.id === current}
                    disabled={disabled}
                    onClick={() => onPick(s.id)}
                  >
                    <span className="pr-remix-name">{s.name}</span>
                    <span className="pr-remix-dots" aria-label={`difficulty ${s.difficulty} of 5`}>
                      {[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= s.difficulty ? 'on' : undefined} />)}
                    </span>
                    <span className="pr-remix-desc small muted">{s.newSkill}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
