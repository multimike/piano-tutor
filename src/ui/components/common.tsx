/**
 * Small shared primitives. CONTRACT (props fixed):
 *  - Modal: backdrop click / Escape closes; focus trap-lite (focus first button); title heading.
 *  - StatTile: value + label (+ optional hint tooltip / trend chip).
 *  - ProgressBar: 0–1 value.
 *  - Segmented<T>: seg control with aria-pressed buttons (optional `disabled`).
 *  - StageBadge: friendly chip for a SongStage (uses practice/coach STAGE_INFO title).
 *  - EmptyState: icon/emoji + title + text + optional action.
 */
import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SongStage } from '../../core/types';
import { STAGE_INFO } from '../../practice/coach';
import './components.css';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// ─── Modal ───────────────────────────────────────────────────────────────────

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }): JSX.Element {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const pressedOnBackdrop = useRef(false);

  // Focus the first control in the body/footer (fall back to the close button); restore on close.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    if (dialog) {
      const inSection = (sel: string) => dialog.querySelector(sel)?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
      const target = inSection('.cm-modal-body') ?? inSection('.cm-modal-footer') ?? dialog.querySelector<HTMLElement>(FOCUSABLE) ?? dialog;
      target.focus();
    }
    return () => {
      if (previous && previous.isConnected) previous.focus();
    };
  }, []);

  // Escape closes (listening on the document so it works wherever focus is).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Keep Tab inside the dialog.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // Close only when the press both started and ended on the backdrop (not a drag out of a text field).
  const onBackdropDown = (e: ReactMouseEvent<HTMLDivElement>) => { pressedOnBackdrop.current = e.target === e.currentTarget; };
  const onBackdropClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && pressedOnBackdrop.current) onClose();
    pressedOnBackdrop.current = false;
  };

  const node = (
    <div className="modal-backdrop cm-backdrop" onMouseDown={onBackdropDown} onClick={onBackdropClick}>
      <div
        ref={dialogRef}
        className="modal cm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="cm-modal-head">
          <h2 id={titleId} className="cm-modal-title">{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm cm-modal-close" onClick={onClose} aria-label="Close">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="cm-modal-body">{children}</div>
        {footer && <div className="cm-modal-footer">{footer}</div>}
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}

// ─── StatTile ────────────────────────────────────────────────────────────────

const TREND: Record<'up' | 'down' | 'flat', { glyph: string; label: string; cls: string }> = {
  up: { glyph: '↑', label: 'trending up', cls: 'chip-good' },
  down: { glyph: '↓', label: 'trending down', cls: 'chip-warn' },
  flat: { glyph: '→', label: 'holding steady', cls: '' },
};

export function StatTile({ value, label, hint, trend }: { value: ReactNode; label: string; hint?: string; trend?: 'up' | 'down' | 'flat' }): JSX.Element {
  const hintId = useId();
  const t = trend ? TREND[trend] : null;
  return (
    <div className="stat cm-stat" title={hint} aria-describedby={hint ? hintId : undefined}>
      <div className="cm-stat-top">
        <span className="stat-value">{value}</span>
        {t && (
          <span className={`chip cm-trend ${t.cls}`} aria-label={t.label} title={t.label}>
            <span aria-hidden="true">{t.glyph}</span>
          </span>
        )}
      </div>
      <span className="stat-label">{label}</span>
      {hint && <span id={hintId} className="cm-sr-only">{hint}</span>}
    </div>
  );
}

// ─── ProgressBar ─────────────────────────────────────────────────────────────

export function ProgressBar({ value, label }: { value: number; label?: string }): JSX.Element {
  const v = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  const pct = Math.round(v * 100);
  const bar = (
    <div
      className="bar cm-bar"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label ?? 'Progress'}
    >
      <span style={{ width: `${v * 100}%` }} />
    </div>
  );
  if (!label) return bar;
  return (
    <div className="cm-progress">
      <div className="cm-progress-head small">
        <span>{label}</span>
        <span className="muted mono">{pct}%</span>
      </div>
      {bar}
    </div>
  );
}

// ─── Segmented ───────────────────────────────────────────────────────────────

export function Segmented<T extends string | number>({ value, options, onChange, ariaLabel, disabled = false }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; ariaLabel: string; disabled?: boolean }): JSX.Element {
  return (
    <div className="seg cm-seg" role="group" aria-label={ariaLabel} aria-disabled={disabled || undefined}>
      {options.map(o => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          title={o.title}
          disabled={disabled}
          onClick={() => { if (!disabled && o.value !== value) onChange(o.value); }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ─── StageBadge ──────────────────────────────────────────────────────────────

const STAGE_STYLE: Record<SongStage, { cls: string; step: number; short: string }> = {
  chords: { cls: 'chip-accent', step: 1, short: 'Chords' },
  pattern: { cls: 'chip-accent', step: 2, short: 'Groove' },
  noLights: { cls: 'chip-teal', step: 3, short: 'From memory' },
  singer: { cls: 'chip-teal', step: 4, short: 'Singer-ready' },
  done: { cls: 'chip-good', step: 5, short: 'Repertoire' },
};

/** `short` shows the compact label (the full title + goal stay in the tooltip). */
export function StageBadge({ stage, short = false }: { stage: SongStage; short?: boolean }): JSX.Element {
  const info = STAGE_INFO[stage] ?? STAGE_INFO.chords;
  const style = STAGE_STYLE[stage] ?? STAGE_STYLE.chords;
  return (
    <span
      className={`chip cm-stage ${style.cls}`}
      title={short ? `${info.title} — ${info.goal}` : info.goal}
      data-stage={stage}
    >
      <span className="cm-stage-pips" aria-hidden="true">
        {[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= style.step ? 'on' : undefined} />)}
      </span>
      {short ? style.short : info.title}
    </span>
  );
}

// ─── EmptyState ──────────────────────────────────────────────────────────────

export function EmptyState({ icon, title, text, action }: { icon: string; title: string; text?: string; action?: ReactNode }): JSX.Element {
  return (
    <div className="cm-empty">
      <div className="cm-empty-icon" aria-hidden="true">{icon}</div>
      <h3 className="cm-empty-title">{title}</h3>
      {text && <p className="muted cm-empty-text">{text}</p>}
      {action && <div className="cm-empty-action">{action}</div>}
    </div>
  );
}
