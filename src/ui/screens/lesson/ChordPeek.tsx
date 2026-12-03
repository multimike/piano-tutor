/**
 * Tap a chord in the chord strip to hear it and see its keys — a chord dictionary right where the chords
 * are, in whatever key the song is in (Bb, Dbm …). Practice and lesson practice steps use it while
 * nothing is playing; starting a take closes it, and during a take the strip is not tappable.
 *
 * The chord plays and is drawn from its root up, exactly as the lesson chord chips do (ChordChips), on
 * the screen's static colour layer only: it never touches the lights. One keyboard range covers every
 * chord in the strip, so the picture stays put from chord to chord. With Transpose on (Practice), the
 * picture shows the keys to press and the sound is moved like everything else you hear.
 *
 * The screen calls `silence()` right before it starts a take or Listen, so a chord you just tapped does
 * not ring on over the band (it stops only the peek's own sound).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chordSymbol } from '../../../core/theory';
import type { ChordChart } from '../../../core/types';
import { useApp } from '../../AppContext';
import { ChordPicture, chipRange, spokenNotes } from './ChordChips';
import { chipSound, usePlaySound } from './usePlayChord';
import '../LessonScreen.css';

/** What choosing a strip chord does (added to the strip's name while it is tappable). */
export const STRIP_PEEK_HINT = 'choose a chord to hear it and see its keys';

export interface StripPeek {
  /** Pass to ChordStrip: undefined while the strip is not tappable. */
  onSelect?: (index: number) => void;
  /** The picked chord's index, -1 when none is picked (undefined while the strip is not tappable). */
  selected?: number;
  selectHint?: string;
  /** The panel to render right after the strip: a one-line hint, or the picked chord's keys. */
  panel: JSX.Element | null;
  /** Stop the peek's own chord if it is still sounding (call before starting a take or Listen). */
  silence: () => void;
}

export function useStripPeek(chart: ChordChart | null, enabled: boolean, transpose = 0): StripPeek {
  const { services } = useApp();
  const play = usePlaySound();
  const [picked, setPicked] = useState<number | null>(null);
  const symbols = useMemo(() => (chart ? chart.events.map(e => chordSymbol(e.chord, chart.key, chart.mode)) : []), [chart]);
  const unique = useMemo(() => [...new Set(symbols)], [symbols]);
  const range = useMemo(() => chipRange(unique), [unique]);
  const panelRef = useRef<HTMLDivElement>(null);
  /** The strip chord to give focus back to after Close. */
  const refocus = useRef<number | null>(null);
  /** Non-zero while the peek's own chord is sounding (the id of that sound). */
  const ringing = useRef(0);
  const nextSound = useRef(0);

  const sound = useCallback((symbol: string) => {
    const id = ++nextSound.current;
    ringing.current = id;
    void play(chipSound(symbol), { transpose }).then(() => { if (ringing.current === id) ringing.current = 0; });
  }, [play, transpose]);

  const silence = useCallback(() => {
    if (ringing.current === 0) return;
    ringing.current = 0;
    services.audio.stopPhrases();
  }, [services]);

  // Starting a take (or anything that makes the strip untappable) closes the panel.
  useEffect(() => { if (!enabled) setPicked(null); }, [enabled]);
  // Leaving the screen stops a chord that is still sounding.
  useEffect(() => () => silence(), [silence]);
  // After Close, focus goes back to the chord that was open (the strip sits right before the panel).
  useEffect(() => {
    const i = refocus.current;
    if (picked !== null || i === null) return;
    refocus.current = null;
    const strip = panelRef.current?.previousElementSibling;
    strip?.querySelector<HTMLButtonElement>(`[data-index="${i}"] button`)?.focus();
  }, [picked]);

  const onSelect = useCallback((i: number) => {
    const s = symbols[i];
    if (!s) return;
    setPicked(i);
    sound(s);
  }, [symbols, sound]);

  const on = enabled && chart !== null;
  const index = on && picked !== null && picked < symbols.length ? picked : null;
  const symbol = index !== null ? symbols[index] : null;
  const keyName = chart?.key ?? 'C';
  const notes = symbol ? spokenNotes(symbol, keyName) : '';
  const close = () => { refocus.current = index; setPicked(null); };

  const panel = !on ? null : (
    <div className="cpk" ref={panelRef}>
      {symbol ? (
        <div className="cpk-card" role="group" aria-label={`${symbol}: its keys`}>
          <div className="cpk-head">
            <strong className="cpk-name">{symbol}</strong>
            <span className="cpk-notes">{notes.split(', ').join(' · ')}</span>
            <span className="cpk-actions">
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => sound(symbol)}>
                <span aria-hidden="true">▶ </span>Hear it<span className="cm-sr-only"> again</span>
              </button>
              <button type="button" className="btn btn-sm btn-ghost cpk-close" onClick={close} aria-label={`Close ${symbol}`}>
                <span aria-hidden="true">✕</span>
              </button>
            </span>
          </div>
          <ChordPicture symbol={symbol} range={range} keyName={keyName} />
        </div>
      ) : (
        <p className="small muted cpk-hint">Tap a chord to hear it and see its keys.</p>
      )}
      <p className="cm-sr-only" aria-live="polite">{symbol ? `${symbol}: ${notes}` : ''}</p>
    </div>
  );

  return on
    ? { onSelect, selected: index ?? -1, selectHint: STRIP_PEEK_HINT, panel, silence }
    : { panel: null, silence };
}
