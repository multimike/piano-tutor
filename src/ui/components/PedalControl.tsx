/**
 * The sustain pedal on screen: a live indicator (pedal down / pedal up, in words and as a shape that
 * drops — never by colour alone) that is also the virtual pedal for learners without a MIDI pedal.
 *
 * - Press and hold the control (mouse or finger) = pedal down; let go = pedal up.
 * - While it is shown, Space (when no control has focus) and V do the same (MidiManager
 *   attachVirtualPedal). With the control itself focused, Space and Enter hold the pedal.
 * - Everything goes through MidiManager's sustain state, the same path as a real pedal's CC64, so the
 *   sound, the recording and every pedal check follow. A real pedal moves the indicator too.
 * - The pedal comes up when the pointer or key is released, when the control loses focus, when the
 *   window loses focus and when the control goes away: it can never stay stuck down.
 *
 * It never lights a key.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useApp } from '../AppContext';

/** Live pedal state (real or virtual). */
export function usePedalDown(): boolean {
  const { services } = useApp();
  const [down, setDown] = useState(() => services.midi.isSustainDown());
  useEffect(() => {
    setDown(services.midi.isSustainDown());
    return services.midi.onSustain(setDown);
  }, [services.midi]);
  return down;
}

export const PEDAL_HINT_NO_PEDAL = 'No pedal? Hold Space or V on your computer, or press and hold this button.';
export const PEDAL_HINT_PEDAL = 'Your pedal shows up here. Space or V work too.';

export interface PedalControlProps {
  /** Show the one-line "how" hint next to the control (default true). */
  hint?: boolean;
  className?: string;
}

export function PedalControl({ hint = true, className }: PedalControlProps): JSX.Element {
  const { services, profile } = useApp();
  const midi = services.midi;
  const down = usePedalDown();
  /** What is holding the on-screen control right now (pointer ids and keys). */
  const holds = useRef(new Set<string>());

  // The computer keys work while the control is shown; leaving lets go of everything.
  useEffect(() => {
    const held = holds.current;
    const detach = midi.attachVirtualPedal(window);
    return () => {
      detach();
      held.clear();
      midi.setVirtualSustain(false, 'screen');
    };
  }, [midi]);

  const hold = (id: string) => {
    holds.current.add(id);
    midi.setVirtualSustain(true, 'screen');
  };
  const release = (id: string) => {
    if (!holds.current.delete(id)) return;
    if (holds.current.size === 0) midi.setVirtualSustain(false, 'screen');
  };
  const releaseAll = () => {
    if (holds.current.size === 0) return;
    holds.current.clear();
    midi.setVirtualSustain(false, 'screen');
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== undefined && e.button > 0) return;
    e.preventDefault(); // keep focus where it is, so Space stays the pedal afterwards
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      /* not capturable (older browsers, tests) — pointerleave still lets go */
    }
    hold(`p${e.pointerId}`);
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLButtonElement>) => release(`p${e.pointerId}`);
  const isHoldKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => e.key === ' ' || e.key === 'Enter';
  const onKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!isHoldKey(e)) return;
    e.preventDefault(); // a held key is a held pedal, not a click
    if (!e.repeat) hold(`k${e.key}`);
  };
  const onKeyUp = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!isHoldKey(e)) return;
    e.preventDefault();
    release(`k${e.key}`);
  };

  return (
    <div className={`pedal${className ? ` ${className}` : ''}`}>
      <button
        type="button"
        className={`pedal-btn${down ? ' is-down' : ''}`}
        aria-pressed={down}
        aria-label={`Pedal — press and hold. The pedal is ${down ? 'down' : 'up'}.`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={releaseAll}
        onContextMenu={e => e.preventDefault()}
      >
        <span className="pedal-shape" aria-hidden="true"><i /></span>
        <span className="pedal-text">
          <span className="pedal-name">Pedal</span>
          <span className="pedal-state" data-testid="pedal-state">{down ? 'down ▼' : 'up ▲'}</span>
        </span>
      </button>
      {hint && <span className="small muted pedal-hint">{profile?.settings.pedalSeen ? PEDAL_HINT_PEDAL : PEDAL_HINT_NO_PEDAL}</span>}
    </div>
  );
}
