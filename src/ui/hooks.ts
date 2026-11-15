/** Shared React hooks. */
import { useEffect, useRef, useState } from 'react';
import { findSong } from '../core/curriculum';
import type { Midi, NoteInput, Profile, Song } from '../core/types';
import { localDate } from '../profile/store';
import { useApp } from './AppContext';

/** Today's local date ('YYYY-MM-DD'), recomputed on every render (tests use vi.setSystemTime). */
export function useToday(): string {
  return localDate(new Date());
}

/**
 * findSong(songId, profile), but the SAME object while the song's content is unchanged. Course songs
 * are rebuilt on every call, and the profile changes on every store write (a step saved, a technique
 * tried), so a plain useMemo would hand screens a new chart at exactly those moments — restarting a
 * running backing loop. A new object is returned only when the song really differs.
 */
export function useStableSong(songId: string, profile: Profile | null | undefined): Song | undefined {
  const last = useRef<{ song: Song; sig: string } | null>(null);
  let song: Song | undefined;
  try {
    song = findSong(songId, profile ?? undefined);
  } catch {
    song = undefined;
  }
  if (!song) { last.current = null; return undefined; }
  if (last.current && last.current.song === song) return song;
  const sig = JSON.stringify(song);
  if (last.current && last.current.sig === sig) return last.current.song;
  last.current = { song, sig };
  return song;
}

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
