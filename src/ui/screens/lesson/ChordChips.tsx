/**
 * Chord chips you can hear AND see: tap a chip and its chord plays (broken, then together) while the
 * keyboard below shows its keys, each named as a tone of that chord (E7: E G♯ B D). The keyboard keeps
 * one range for all the chips, so it never jumps, and a screen reader hears the chord's notes. The
 * keyboard is a picture on the screen's static colour layer — it never reaches the lit-key keyboard. The
 * first chord is shown before anything is tapped.
 */
import { useMemo, useState } from 'react';
import { chordToneName, parseChordSymbol } from '../../../core/theory';
import type { GuideFrame, KeyName, Midi } from '../../../core/types';
import { voiceChord } from '../../../core/voicing';
import { EMPTY_FRAME } from '../../../lights/guide';
import { PianoKeyboard } from '../../components/PianoKeyboard';
import { chipSound, usePlaySound } from './usePlayChord';

export interface ChordChipsProps {
  chords: readonly string[];
  /** Spelling of the key names under the keys (flats in F, B♭, D minor …). */
  keyName?: KeyName;
}

/** The keys a chip shows: the chord as the chip plays it (voiced around middle C). */
export function chipKeys(symbol: string): Midi[] {
  try {
    return voiceChord(parseChordSymbol(symbol));
  } catch {
    return [];
  }
}

/** The chord's notes named from its root up (Dm7: D, F, A, C), for screen readers and labels. */
function spokenNotes(symbol: string, keyName: KeyName): string {
  try {
    const chord = parseChordSymbol(symbol);
    const pcs = [...new Set(chipKeys(symbol).map(m => ((m % 12) + 12) % 12))];
    pcs.sort((a, b) => ((a - chord.root + 12) % 12) - ((b - chord.root + 12) % 12));
    return pcs.map(p => chordToneName(chord, p, keyName)).join(', ');
  } catch {
    return '';
  }
}

export function ChordChips({ chords, keyName = 'C' }: ChordChipsProps): JSX.Element {
  const play = usePlaySound();
  const unique = useMemo(() => [...new Set(chords)], [chords]);
  const [shown, setShown] = useState(0);
  const symbol = unique[Math.min(shown, unique.length - 1)] ?? '';
  const keys = useMemo(() => chipKeys(symbol), [symbol]);
  // One range for every chip (from the C at or below the lowest key to the B at or above the highest,
  // two octaves at least), so the picture stays put while you tap through the chords.
  const [lo, hi] = useMemo(() => {
    const all = unique.flatMap(chipKeys);
    if (all.length === 0) return [48, 71];
    const min = Math.min(...all);
    const max = Math.max(...all);
    const from = min - (((min % 12) + 12) % 12);
    return [from, Math.max(from + 23, max + (11 - (((max % 12) + 12) % 12)))];
  }, [unique]);
  const frame = useMemo<GuideFrame>(() => ({ ...EMPTY_FRAME, colour: keys }), [keys]);
  /** Each key named as a tone of the chord (G♯ in E7, never A♭). */
  const names = useMemo(() => {
    let chord: ReturnType<typeof parseChordSymbol> | null = null;
    try { chord = parseChordSymbol(symbol); } catch { chord = null; }
    return keys.map(m => (chord ? chordToneName(chord, ((m % 12) + 12) % 12, keyName) : ''));
  }, [keys, symbol, keyName]);
  const annotations = useMemo(() => {
    const a: Record<number, string> = {};
    keys.forEach((m, i) => { a[m] = names[i]; });
    return a;
  }, [keys, names]);

  return (
    <div className="ls-chips">
      <ul className="ls-chip-row" aria-label="The chords — tap one to hear it and see its keys">
        {unique.map((c, i) => (
          <li key={c}>
            <button
              type="button"
              className={`ls-chip${i === shown ? ' is-shown' : ''}`}
              aria-pressed={i === shown}
              aria-label={`${c}: ${spokenNotes(c, keyName)}`}
              onClick={() => { setShown(i); play(chipSound(c)); }}
            >
              <span className="ls-chip-name">{c}</span>
              <span className="ls-chip-mark" aria-hidden="true">▶</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="ls-diagram ls-chip-keys">
        <PianoKeyboard
          lowest={lo}
          highest={hi}
          held={[]}
          frame={frame}
          labels="none"
          keyName={keyName}
          annotations={annotations}
          colourWord="in the chord"
          shape="piano"
          ariaLabel={`${symbol}: the keys of the chord`}
        />
      </div>
      <p className="ls-sr" aria-live="polite">{symbol ? `${symbol}: ${spokenNotes(symbol, keyName)}` : ''}</p>
    </div>
  );
}
