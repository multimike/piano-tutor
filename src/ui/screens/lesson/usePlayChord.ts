/**
 * Play one chord (or a short row of chords) on tap — for chord chips and the build-the-loop game.
 * Sound only: it never touches the lights. One phrase at a time (a new tap stops the last one).
 */
import { useCallback } from 'react';
import { findSong } from '../../../core/curriculum';
import { soundNotes } from '../../../courses/sound';
import type { SoundSpec } from '../../../courses/types';
import { useApp } from '../../AppContext';

/** A chord as a chip plays it: broken (one note after another), then together. */
export function chipSound(chord: string): SoundSpec {
  return {
    kind: 'sequence',
    gapBeats: 0,
    parts: [
      { kind: 'chords', chords: [chord], broken: true, beats: 1.5 },
      { kind: 'chords', chords: [chord], beats: 1.5 },
    ],
  };
}

/**
 * Play a sound now. By default it replaces whatever lesson sound is playing; `overlap` lets it sound over
 * a playing loop instead (the build-the-loop game: a chord tap must not cut off the loop you are hearing).
 */
export function usePlaySound(): (sound: SoundSpec, opts?: { overlap?: boolean }) => void {
  const { services, profile, unlockAudio } = useApp();
  return useCallback((sound: SoundSpec, opts?: { overlap?: boolean }) => {
    let built: ReturnType<typeof soundNotes>;
    try {
      built = soundNotes(sound, id => findSong(id, profile ?? undefined));
    } catch {
      return;
    }
    void unlockAudio().catch(() => undefined);
    if (!opts?.overlap) services.audio.stopPhrases();
    void services.audio.playNotes(built.notes, built.bpm).catch(() => undefined);
  }, [services, profile, unlockAudio]);
}
