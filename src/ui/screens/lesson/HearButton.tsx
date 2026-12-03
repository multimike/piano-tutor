/**
 * "Hear it": plays a lesson SoundSpec through the audio engine. Never autoplays; aria-disabled and
 * aria-busy while its sound plays (not the disabled attribute, so keyboard focus stays on it); stops
 * its own phrase on unmount (never another button's). Sound only — it never touches the lights.
 *
 * One preview at a time: starting one stops any phrase already playing (another Hear button's, which
 * then resets to its label), and when the `sound` changes while it plays (Jam: a new key or chords)
 * the old sound stops, so the learner never hears a stale combo under the new one.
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
  /** Show only ▶ (♪ while playing); `label` becomes the accessible name and the tooltip. */
  compact?: boolean;
}

export function HearButton({ sound, label = 'Hear it', className = 'btn', compact = false }: HearButtonProps): JSX.Element {
  const { services, profile, unlockAudio, toast } = useApp();
  const [playing, setPlaying] = useState(false);
  const mounted = useRef(true);
  /** Bumped per play and on a sound change, so a stale play's promise never resets a newer one. */
  const run = useRef(0);
  const playingRef = useRef(false);
  const audio = services.audio;
  const soundKey = JSON.stringify(sound);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Only cut the sound off if it is this button's: another button's phrase keeps playing.
      if (playingRef.current) audio.stopPhrases();
    };
  }, [audio]);

  // A new sound while the old one plays: stop it and show the label again.
  useEffect(() => {
    if (!playingRef.current) return;
    run.current++;
    playingRef.current = false;
    audio.stopPhrases();
    setPlaying(false);
  }, [soundKey, audio]);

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
    // Only one preview sounds at a time (another Hear button's phrase stops and its button resets).
    audio.stopPhrases();
    const mine = ++run.current;
    playingRef.current = true;
    setPlaying(true);
    const done = () => {
      if (!mounted.current || run.current !== mine) return;
      playingRef.current = false;
      setPlaying(false);
    };
    audio.playNotes(built.notes, built.bpm).then(done, done);
  };

  return (
    <button
      type="button"
      className={className}
      onClick={hear}
      aria-disabled={playing || undefined}
      aria-busy={playing || undefined}
      aria-label={compact ? label : undefined}
      title={compact ? label : undefined}
    >
      <span aria-hidden="true">{playing ? '♪' : '▶'}{compact ? '' : ' '}</span>
      {compact ? null : playing ? 'Playing…' : label}
    </button>
  );
}
