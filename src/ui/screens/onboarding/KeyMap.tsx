/** Little picture of how the computer keyboard maps to piano keys (physical key positions). */
import { pc } from '../../../core/theory';
import type { Midi } from '../../../core/types';
import { COMPUTER_KEYMAP } from '../../../midi/midiIO';

const WHITE: { key: string; note: string }[] = [
  { key: 'a', note: 'C' }, { key: 's', note: 'D' }, { key: 'd', note: 'E' }, { key: 'f', note: 'F' },
  { key: 'g', note: 'G' }, { key: 'h', note: 'A' }, { key: 'j', note: 'B' }, { key: 'k', note: 'C' },
];
/** Black keys sit after these white-key indexes. */
const BLACK: { key: string; after: number }[] = [
  { key: 'w', after: 0 }, { key: 'e', after: 1 }, { key: 't', after: 3 }, { key: 'y', after: 4 }, { key: 'u', after: 5 },
];

export function KeyMap({ held = [] }: { held?: Midi[] }): JSX.Element {
  const heldPcs = new Set(held.map(pc));
  const lit = (key: string) => heldPcs.has(((COMPUTER_KEYMAP[key] ?? -1) + 12) % 12);
  return (
    <figure className="ob-keymap">
      <div
        className="ob-keymap-keys"
        role="img"
        aria-label="Computer keyboard map: A S D F G H J K play the white keys C D E F G A B C; W E T Y U play the black keys in between."
      >
        {WHITE.map((w, i) => (
          <span key={w.key + i} className={`ob-km-white${lit(w.key) ? ' is-lit' : ''}`}>
            <kbd>{w.key.toUpperCase()}</kbd>
            <span className="ob-km-note">{w.note}</span>
          </span>
        ))}
        {BLACK.map(b => (
          <span
            key={b.key}
            className={`ob-km-black${lit(b.key) ? ' is-lit' : ''}`}
            style={{ left: `calc(${((b.after + 1) / WHITE.length) * 100}% - var(--ob-km-bw) / 2)` }}
          >
            <kbd>{b.key.toUpperCase()}</kbd>
          </span>
        ))}
      </div>
      <figcaption className="small muted">
        Play with the letter keys — <kbd>Z</kbd> and <kbd>X</kbd> move down or up an octave.
      </figcaption>
    </figure>
  );
}
