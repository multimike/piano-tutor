/**
 * Chord chips you can hear AND see: tap a chip and its chord plays (broken, then together) while the
 * keyboard below shows its keys, each named as a tone of that chord (E7: E G♯ B D). The keyboard keeps
 * one range for all the chips, so it never jumps, and a screen reader hears the chord's notes. The
 * keyboard is a picture on the screen's static colour layer — it never reaches the lit-key keyboard. The
 * first chord is shown before anything is tapped.
 */
import { useMemo, useState } from 'react';
import { CHORD_INTERVALS, chordToneName, parseChordSymbol } from '../../../core/theory';
import type { GuideFrame, KeyName, Midi } from '../../../core/types';
import { EMPTY_FRAME } from '../../../lights/guide';
import { PianoKeyboard } from '../../components/PianoKeyboard';
import { chipSound, usePlaySound } from './usePlayChord';

export interface ChordChipsProps {
  chords: readonly string[];
  /**
   * Draw the keyboard under the chips (default). Off when the page already has its own keyboard picture
   * (with finger numbers, say): the chips then only play the chord, and say its notes.
   */
  showKeys?: boolean;
  /** Spelling of the key names under the keys (flats in F, B♭, D minor …). */
  keyName?: KeyName;
}

/**
 * The keys a chip shows and plays: the chord from its root up (root position), with the root between
 * middle C and the B above — F is F A C, G is G B D, so the picture starts on the chord's letter. A slash
 * chord's bass note sits below (C/E: E, then C E G).
 */
export function chipKeys(symbol: string): Midi[] {
  try {
    const chord = parseChordSymbol(symbol);
    const root = 60 + (((chord.root % 12) + 12) % 12);
    const keys = CHORD_INTERVALS[chord.quality].map(i => root + i);
    if (chord.bass !== undefined) {
      let bass = 48 + (((chord.bass % 12) + 12) % 12);
      while (bass >= root) bass -= 12;
      keys.unshift(bass);
    }
    return keys;
  } catch {
    return [];
  }
}

/**
 * One keyboard range for a set of chords (from the C at or below the lowest key to the B at or above the
 * highest, two octaves at least), so a picture stays put while you tap from chord to chord.
 */
export function chipRange(symbols: readonly string[]): [Midi, Midi] {
  const all = symbols.flatMap(chipKeys);
  if (all.length === 0) return [48, 71];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const from = min - (((min % 12) + 12) % 12);
  return [from, Math.max(from + 23, max + (11 - (((max % 12) + 12) % 12)))];
}

/** The chord's notes named from its root up (Dm7: D, F, A, C), for screen readers and labels. */
export function spokenNotes(symbol: string, keyName: KeyName): string {
  try {
    const chord = parseChordSymbol(symbol);
    const pcs = [...new Set(chipKeys(symbol).map(m => ((m % 12) + 12) % 12))];
    pcs.sort((a, b) => ((a - chord.root + 12) % 12) - ((b - chord.root + 12) % 12));
    return pcs.map(p => chordToneName(chord, p, keyName)).join(', ');
  } catch {
    return '';
  }
}

export interface ChordPictureProps {
  symbol: string;
  /** The keyboard's range (chipRange of every chord the picture may show, so it never jumps). */
  range: readonly [Midi, Midi];
  keyName?: KeyName;
}

/**
 * A chord's keys on a keyboard picture, each named as a tone of the chord (G♯ in E7, never A♭). The
 * screen's static colour layer only: it never reaches the lit-key keyboard.
 */
export function ChordPicture({ symbol, range, keyName = 'C' }: ChordPictureProps): JSX.Element {
  const keys = useMemo(() => chipKeys(symbol), [symbol]);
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
    <div className="ls-diagram ls-chip-keys">
      <PianoKeyboard
        lowest={range[0]}
        highest={range[1]}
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
  );
}

export function ChordChips({ chords, keyName = 'C', showKeys = true }: ChordChipsProps): JSX.Element {
  const play = usePlaySound();
  const unique = useMemo(() => [...new Set(chords)], [chords]);
  const [shown, setShown] = useState(0);
  const symbol = unique[Math.min(shown, unique.length - 1)] ?? '';
  const range = useMemo(() => chipRange(unique), [unique]);

  return (
    <div className="ls-chips">
      <ul className="ls-chip-row" aria-label={showKeys ? 'The chords — tap one to hear it and see its keys' : 'The chords — tap one to hear it'}>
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
      {showKeys && symbol && <ChordPicture symbol={symbol} range={range} keyName={keyName} />}
      <p className="ls-sr" aria-live="polite">{symbol ? `${symbol}: ${spokenNotes(symbol, keyName)}` : ''}</p>
    </div>
  );
}
