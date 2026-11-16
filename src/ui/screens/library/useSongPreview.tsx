/**
 * Library "Listen" previews: one at a time across the whole Library. The Library screen owns the
 * controller (useSongPreviewController) and shares it with its song cards (SongPreviewContext).
 *
 * A preview stops when another one starts, when it finishes, when its card goes away, when the
 * Library goes away (navigating anywhere), and when Practise is pressed. It only ever stops what it
 * started (its own backing run, or the phrase of a snippet), never the rest of the app's audio, and
 * it never touches the lights.
 *
 * A preview plays the song as the learner practises it: in their chosen Key (songInKey, as Practice
 * builds it) and at their Transpose (both saved per song in the profile).
 *
 * Built-in, progression and imported previews play on the backing bus, whose level is the learner's
 * Settings "Backing volume". A learner who turned that down to practise alone would hear nothing, so
 * while such a preview plays the level is raised to at least PREVIEW_MIN_VOLUME, and put back to the
 * setting when the preview stops or finishes.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { BackingHandle } from '../../../audio/audioEngine';
import { keyRangeOf, songInKey } from '../../../core/songKey';
import type { Profile, Song } from '../../../core/types';
import { useApp } from '../../AppContext';
import { previewPlan } from './songPreview';

export interface SongPreview {
  /** The card (owner key) whose preview is playing, or null. */
  playing: string | null;
  /** Title of the song playing (for the live announcement), or null. */
  playingTitle: string | null;
  /** Start `song` for card `owner` (stopping any other preview), or stop it when it is that card's. */
  toggle(owner: string, song: Song): void;
  /** Stop whatever is playing. */
  stop(): void;
  /** Stop only when `owner`'s preview is the one playing (its card is going away). */
  release(owner: string): void;
}

/** Backing level below which a preview raises it (to PREVIEW_MIN_VOLUME) so the song can be heard. */
export const PREVIEW_QUIET_VOLUME = 0.5;
export const PREVIEW_MIN_VOLUME = 0.7;

interface Current {
  token: number;
  owner: string;
  backing: BackingHandle | null;
  phrase: boolean;
  /** The preview raised the backing level, so ending it puts the setting back. */
  boosted: boolean;
}

export function useSongPreviewController(): SongPreview {
  const { services, profile, unlockAudio } = useApp();
  const audio = services.audio;
  // The learner's setting, read when a preview starts or ends (not a dependency of the callbacks).
  const settingVolume = useRef(1);
  settingVolume.current = profile?.settings.backingVolume ?? 1;
  // The learner's per-song Key and Transpose, read when a preview starts.
  const profileRef = useRef<Profile | null>(null);
  profileRef.current = profile ?? null;

  const restoreVolume = useCallback((cur: Current) => {
    if (!cur.boosted) return;
    cur.boosted = false;
    audio.setBackingVolume(settingVolume.current);
  }, [audio]);
  const [playing, setPlaying] = useState<{ owner: string; title: string } | null>(null);
  const current = useRef<Current | null>(null);
  const tokens = useRef(0);
  const mounted = useRef(true);

  const stop = useCallback(() => {
    tokens.current += 1;
    const cur = current.current;
    current.current = null;
    if (cur) {
      cur.backing?.stop();
      if (cur.phrase) audio.stopPhrases();
      restoreVolume(cur);
    }
    if (mounted.current) setPlaying(null);
  }, [audio, restoreVolume]);

  const finished = useCallback((token: number) => {
    const cur = current.current;
    if (cur?.token !== token) return;
    current.current = null;
    restoreVolume(cur);
    if (mounted.current) setPlaying(null);
  }, [restoreVolume]);

  const start = useCallback((owner: string, song: Song) => {
    stop();
    const plan = previewPlan(...songAsPractised(song, profileRef.current));
    if (!plan) return;
    const token = ++tokens.current;
    const cur: Current = { token, owner, backing: null, phrase: false, boosted: false };
    current.current = cur;
    setPlaying({ owner, title: song.title });
    // Called inside the click: browsers only let a user gesture start the audio.
    void unlockAudio().then(() => {
      if (current.current !== cur) return;
      if (plan.kind === 'backing') {
        if (settingVolume.current < PREVIEW_QUIET_VOLUME) {
          cur.boosted = true;
          audio.setBackingVolume(PREVIEW_MIN_VOLUME);
        }
        cur.backing = audio.startBacking({ ...plan.options, onEnd: () => finished(token) });
      } else {
        cur.phrase = true;
        void audio.playNotes(plan.notes, plan.bpm, plan.transpose ? { transpose: plan.transpose } : undefined).then(() => finished(token));
      }
    });
  }, [audio, finished, stop, unlockAudio]);

  const toggle = useCallback((owner: string, song: Song) => {
    if (current.current?.owner === owner) stop();
    else start(owner, song);
  }, [start, stop]);

  const release = useCallback((owner: string) => {
    if (current.current?.owner === owner) stop();
  }, [stop]);

  // The Library going away (navigating anywhere) stops the preview.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop();
    };
  }, [stop]);

  return useMemo(
    () => ({ playing: playing?.owner ?? null, playingTitle: playing?.title ?? null, toggle, stop, release }),
    [playing, toggle, stop, release],
  );
}

/**
 * The song and preview options as the learner practises it: in their saved Key (see songInKey; the
 * imported part moves the way their keyboard fits best) at their saved Transpose.
 */
export function songAsPractised(song: Song, profile: Profile | null): [Song, { transpose?: number }] {
  if (!profile) return [song, {}];
  const prog = profile.songProgress[song.id];
  const keyed = songInKey(song, prog?.key, keyRangeOf(profile.settings));
  return [keyed, prog?.transpose ? { transpose: prog.transpose } : {}];
}

export const SongPreviewContext = createContext<SongPreview | null>(null);

/** The Library's preview controller, or null outside the Library (cards then show no Listen button). */
export function useSongPreview(): SongPreview | null {
  return useContext(SongPreviewContext);
}
