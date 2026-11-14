/** Small form building blocks for the settings screen (labelled rows and an on/off switch). */
import { useId, type ReactNode } from 'react';

/**
 * One setting: label (+ hint) on the left, control on the right (stacked on narrow screens).
 * Pass `htmlFor` for native controls; otherwise the label gets `labelId` so custom controls can use
 * aria-labelledby.
 */
export function SettingRow({ label, hint, htmlFor, labelId, hintId, children, stacked = false, inline = false }: {
  label: string;
  hint?: ReactNode;
  htmlFor?: string;
  labelId?: string;
  hintId?: string;
  children: ReactNode;
  /** Put the control below the label at every width (wide controls). */
  stacked?: boolean;
  /** Keep label and control side by side even on narrow screens (small controls like switches). */
  inline?: boolean;
}): JSX.Element {
  return (
    <div className={`st-row${stacked ? ' st-row-stacked' : ''}${inline ? ' st-row-inline' : ''}`}>
      <div className="st-row-text">
        {htmlFor
          ? <label className="st-row-label" htmlFor={htmlFor} id={labelId}>{label}</label>
          : <span className="st-row-label" id={labelId}>{label}</span>}
        {hint && <p className="st-row-hint" id={hintId}>{hint}</p>}
      </div>
      <div className="st-row-control">{children}</div>
    </div>
  );
}

/** Accessible on/off switch with a label and optional hint, laid out as a SettingRow. */
export function SwitchRow({ label, hint, checked, onChange, disabled = false }: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}): JSX.Element {
  const labelId = useId();
  const hintId = useId();
  return (
    <SettingRow label={label} hint={hint} labelId={labelId} hintId={hint ? hintId : undefined} inline>
      <button
        type="button"
        role="switch"
        className="st-switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={hint ? hintId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="st-switch-thumb" aria-hidden="true" />
        <span className="st-switch-text" aria-hidden="true">{checked ? 'On' : 'Off'}</span>
      </button>
    </SettingRow>
  );
}

/** Card section with a heading and a one-line intro. */
export function Section({ id, title, intro, children }: { id: string; title: string; intro?: ReactNode; children: ReactNode }): JSX.Element {
  const headingId = `${id}-heading`;
  return (
    <section className="card st-card" aria-labelledby={headingId}>
      <header className="st-card-head">
        <h2 id={headingId}>{title}</h2>
        {intro && <p className="muted st-card-intro">{intro}</p>}
      </header>
      <div className="st-card-body">{children}</div>
    </section>
  );
}
