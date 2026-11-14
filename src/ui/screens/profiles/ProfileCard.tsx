/** One profile on the "Who's playing?" screen: big pick button + a small ⋯ menu (Rename / Export / Delete). */
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Profile } from '../../../core/types';
import { colorVar } from './NewPlayerForm';

export function daysThisWeekText(days: number): string {
  if (days <= 0) return 'A fresh week — ready when you are';
  if (days >= 7) return 'Played every day this week';
  return `Played ${days} ${days === 1 ? 'day' : 'days'} this week`;
}

export interface ProfileCardProps {
  profile: Profile;
  daysThisWeek: number;
  isCurrent: boolean;
  onSelect(): void;
  /** Throws with a friendly message on an invalid name. */
  onRename(name: string): void;
  onExport(): void;
  onDelete(): void;
}

export function ProfileCard({ profile, daysThisWeek, isCurrent, onSelect, onRename, onExport, onDelete }: ProfileCardProps): JSX.Element {
  const id = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(profile.name);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const renameRef = useRef<HTMLInputElement>(null);

  // Close the menu on outside press; focus its first item when it opens.
  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (t && !menuRef.current?.contains(t) && !menuBtnRef.current?.contains(t)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  useEffect(() => {
    if (renaming) renameRef.current?.select();
  }, [renaming]);

  const closeMenu = (refocus = true) => {
    setMenuOpen(false);
    if (refocus) menuBtnRef.current?.focus();
  };

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === 'Tab') setMenuOpen(false);
  };

  const startRename = () => {
    closeMenu(false);
    setDraft(profile.name);
    setError(null);
    setRenaming(true);
  };

  const saveRename = (e: FormEvent) => {
    e.preventDefault();
    try {
      if (draft.trim() !== profile.name) onRename(draft);
      setRenaming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That name did not work — try another.');
    }
  };

  return (
    <li className={`card pf-card${isCurrent ? ' pf-card-current' : ''}`} style={colorVar(profile.color)}>
      {renaming ? (
        <form className="pf-rename" onSubmit={saveRename} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); setRenaming(false); } }}>
          <span className="pf-avatar" aria-hidden="true">{profile.avatar}</span>
          <div className="field pf-rename-field">
            <label htmlFor={`${id}-rename`}>New name</label>
            <input
              ref={renameRef}
              id={`${id}-rename`}
              className="input"
              value={draft}
              maxLength={24}
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-err` : undefined}
              onChange={e => { setDraft(e.target.value); setError(null); }}
            />
            {error && <span id={`${id}-err`} className="pf-error small" role="alert">{error}</span>}
          </div>
          <div className="row pf-rename-actions">
            <button type="submit" className="btn btn-primary btn-sm">Save</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenaming(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <button type="button" className="pf-pick" onClick={onSelect} aria-label={`Play as ${profile.name}`}>
            <span className="pf-avatar" aria-hidden="true">{profile.avatar}</span>
            <span className="pf-pick-text">
              <span className="pf-name">{profile.name}</span>
              <span className="pf-days small">{daysThisWeekText(daysThisWeek)}</span>
            </span>
            {isCurrent && <span className="chip chip-accent pf-current-chip">Playing now</span>}
          </button>
          <button
            ref={menuBtnRef}
            type="button"
            className="btn btn-ghost btn-sm pf-menu-btn"
            aria-label={`More for ${profile.name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? `${id}-menu` : undefined}
            onClick={() => setMenuOpen(o => !o)}
          >
            <span aria-hidden="true">⋯</span>
          </button>
          {menuOpen && (
            <div ref={menuRef} id={`${id}-menu`} className="pf-menu" role="menu" aria-label={`${profile.name} options`} onKeyDown={onMenuKey}>
              <button type="button" role="menuitem" tabIndex={-1} onClick={startRename}>Rename</button>
              <button type="button" role="menuitem" tabIndex={-1} onClick={() => { closeMenu(); onExport(); }}>Export backup</button>
              <button type="button" role="menuitem" tabIndex={-1} className="pf-menu-danger" onClick={() => { closeMenu(false); onDelete(); }}>Delete…</button>
            </div>
          )}
        </>
      )}
    </li>
  );
}
