/**
 * KeyPicker: the 12 keys as a 6 × 2 grid of toggle buttons (KEYS order). A ✓ marks keys in which the
 * learner knows every chord. Arrow keys, Home and End move focus between the keys; Enter/Space chooses.
 */
import { useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { keyChipLabel, keyLabel } from '../../../core/jams';
import { KEYS } from '../../../core/theory';
import type { KeyName, Mode } from '../../../core/types';

export interface KeyPickerProps {
  mode: Mode;
  value: KeyName;
  known: KeyName[];
  onChange(k: KeyName): void;
}

const COLS = 6;

export function KeyPicker({ mode, value, known, onChange }: KeyPickerProps): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const knownSet = new Set(known);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const moves: Record<string, number> = {
      ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + COLS, ArrowUp: at - COLS, Home: 0, End: buttons.length - 1,
    };
    const to = moves[e.key];
    if (to === undefined) return;
    e.preventDefault();
    buttons[(to + buttons.length) % buttons.length]?.focus();
  };

  return (
    <div ref={ref} className="jm-keys" role="group" aria-label="Key" onKeyDown={onKeyDown}>
      {KEYS.map((k) => {
        const isKnown = knownSet.has(k);
        return (
          <button
            key={k}
            type="button"
            className="jm-key"
            aria-pressed={k === value}
            aria-label={`${keyLabel(k, mode)}${isKnown ? ', you know every chord' : ''}`}
            onClick={() => { if (k !== value) onChange(k); }}
          >
            <span className="jm-key-name">{keyChipLabel(k, mode)}</span>
            {isKnown && <span className="jm-key-known" aria-hidden="true">✓</span>}
          </button>
        );
      })}
    </div>
  );
}
