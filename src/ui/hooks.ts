/** Shared React hooks. */
import { useEffect, useRef, useState } from 'react';
import type { Midi, NoteInput } from '../core/types';
import { useApp } from './AppContext';

/** Subscribe to every note input (MIDI, computer keyboard, screen). The latest callback is always used. */
export function useNoteInput(cb: (e: NoteInput) => void): void {
  const { services } = useApp();
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => services.midi.onNote(e => ref.current(e)), [services.midi]);
}

/** Currently held notes (sorted). */
export function useHeldNotes(): Midi[] {
  const [held, setHeld] = useState<Midi[]>([]);
  useNoteInput(e => {
    setHeld(h => {
      const s = new Set(h);
      if (e.type === 'on') s.add(e.midi); else s.delete(e.midi);
      return [...s].sort((a, b) => a - b);
    });
  });
  return held;
}

/** requestAnimationFrame loop while `active`; callback receives performance.now(). */
export function useAnimationFrame(active: boolean, cb: (now: number) => void): void {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    if (!active) return;
    let id = 0;
    const loop = (t: number) => { ref.current(t); id = requestAnimationFrame(loop); };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [active]);
}

/** Inject on-screen key presses as virtual input. */
export function useScreenKeys(): (midi: Midi, on: boolean) => void {
  const { services } = useApp();
  return (midi, on) => services.midi.inject({ type: on ? 'on' : 'off', midi, velocity: 80, source: 'screen' });
}
