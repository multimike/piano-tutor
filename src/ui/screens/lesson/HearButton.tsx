/**
 * "Hear it": plays a lesson SoundSpec through the audio engine. Never autoplays; aria-disabled and
 * aria-busy while its sound plays (not the disabled attribute, so keyboard focus stays on it); stops
 * phrases on unmount. Sound only — it never touches the lights.
 */
import { useEffect, useRef, useState } from 'react';
import { findSong } from '../../../core/curriculum';
import { soundNotes } from '../../../courses/sound';
import type { SoundSpec } from '../../../courses/types';
import { useApp } from '../../AppContext';

export interface HearButtonProps {
  sound: SoundSpec;
  label?: string;
  className?: string;
}

export function HearButton({ sound, label = 'Hear it', className = 'btn' }: HearButtonProps): JSX.Element {
  const { services, profile, unlockAudio, toast } = useApp();
  const [playing, setPlaying] = useState(false);
  const mounted = useRef(true);
  const audio = services.audio;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      audio.stopPhrases();
    };
  }, [audio]);

  const hear = () => {
    if (playing) return;
    let built: ReturnType<typeof soundNotes>;
    try {
      built = soundNotes(sound, id => findSong(id, profile ?? undefined));
    } catch {
      toast("Sorry — we couldn't play that sound.", 'warn');
      return;
    }
    void unlockAudio().catch(() => undefined);
    setPlaying(true);
    audio.playNotes(built.notes, built.bpm).then(
      () => { if (mounted.current) setPlaying(false); },
      () => { if (mounted.current) setPlaying(false); },
    );
  };

  return (
    <button type="button" className={className} onClick={hear} aria-disabled={playing || undefined} aria-busy={playing || undefined}>
      <span aria-hidden="true">{playing ? '♪ ' : '▶ '}</span>
      {playing ? 'Playing…' : label}
    </button>
  );
}
