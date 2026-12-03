/**
 * Play one chord (or a short row of chords) on tap — for chord chips and the build-the-loop game.
 * Sound only: it never touches the lights. One phrase at a time (a new tap stops the last one).
 */
import { useCallback } from 'react';
import { findSong } from '../../../core/curriculum';
import { noteName } from '../../../core/theory';
import { soundNotes } from '../../../courses/sound';
import type { SoundSpec } from '../../../courses/types';
import { useApp } from '../../AppContext';
import { chipKeys } from './ChordChips';

/**
 * A chord as a chip plays it: the keys the chip shows (ChordChips chipKeys, from the root up), one after
 * another and then together, so what you hear is exactly what you see.
 */
export function chipSound(chord: string): SoundSpec {
  const notes = chipKeys(chord).map(m => noteName(m));
  if (notes.length === 0) return { kind: 'chords', chords: [chord] };
  return {
    kind: 'sequence',
    gapBeats: 0,
    parts: [
      { kind: 'notes', notes, beats: 0.5 },
      { kind: 'notes', notes, together: true, beats: 2 },
    ],
  };
}

export interface PlaySoundOptions {
  /** Sound over a playing phrase instead of replacing it. */
  overlap?: boolean;
  /** Semitones the sound is moved (Practice's Transpose: you hear what your keys sound like). */
  transpose?: number;
}

/**
 * Play a sound now. By default it replaces whatever lesson sound is playing; `overlap` lets it sound over
 * a playing loop instead (the build-the-loop game: a chord tap must not cut off the loop you are hearing).
 * Resolves when the sound has finished (or could not play).
 */
export function usePlaySound(): (sound: SoundSpec, opts?: PlaySoundOptions) => Promise<void> {
  const { services, profile, unlockAudio } = useApp();
  return useCallback((sound: SoundSpec, opts?: PlaySoundOptions) => {
    let built: ReturnType<typeof soundNotes>;
    try {
      built = soundNotes(sound, id => findSong(id, profile ?? undefined));
    } catch {
      return Promise.resolve();
    }
    void unlockAudio().catch(() => undefined);
    if (!opts?.overlap) services.audio.stopPhrases();
    const t = opts?.transpose ?? 0;
    return services.audio.playNotes(built.notes, built.bpm, t ? { transpose: t } : undefined).then(() => undefined, () => undefined);
  }, [services, profile, unlockAudio]);
}
