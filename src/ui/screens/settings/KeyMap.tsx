/**
 * Visual map of the computer keyboard as a little piano: A S D F … are white keys, W E T Y U O P the
 * black keys, Z / X shift the octave, Space / V are the virtual sustain pedal (active on Practice and in
 * pedal lessons). Caps light up while you press them (by physical key, e.code).
 */
import { useEffect, useState } from 'react';
import { pcName } from '../../../core/theory';
import { COMPUTER_KEYMAP, OCTAVE_DOWN_KEY, OCTAVE_UP_KEY, PEDAL_KEY } from '../../../midi/midiIO';

/** Physical key → e.code. */
function codeOf(key: string): string {
  return key === ';' ? 'Semicolon' : `Key${key.toUpperCase()}`;
}

interface Cap { key: string; note: string; white: boolean; col: number }

function buildCaps(): Cap[] {
  const entries = Object.entries(COMPUTER_KEYMAP).sort((a, b) => a[1] - b[1]);
  const caps: Cap[] = [];
  let whiteIndex = 0;
  for (const [key, semis] of entries) {
    const black = [1, 3, 6, 8, 10].includes(semis % 12);
    if (black) {
      // Centred on the boundary after the previous white key (grid has 2 columns per white key).
      caps.push({ key, note: pcName(semis % 12), white: false, col: 2 * whiteIndex });
    } else {
      caps.push({ key, note: pcName(semis % 12), white: true, col: 2 * whiteIndex + 1 });
      whiteIndex++;
    }
  }
  return caps;
}

const CAPS = buildCaps();
const WHITE_COUNT = CAPS.filter(c => c.white).length;
const cols = { gridTemplateColumns: `repeat(${WHITE_COUNT * 2}, minmax(0, 1fr))` };

export function KeyMap(): JSX.Element {
  const [down, setDown] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      setDown(s => (s.has(e.code) ? s : new Set(s).add(e.code)));
    };
    const onUp = (e: KeyboardEvent) => {
      setDown(s => {
        if (!s.has(e.code)) return s;
        const n = new Set(s);
        n.delete(e.code);
        return n;
      });
    };
    const onBlur = () => setDown(new Set());
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const cap = (c: Cap) => (
    <kbd
      key={c.key}
      className={`st-cap ${c.white ? 'st-cap-white' : 'st-cap-black'}${down.has(codeOf(c.key)) ? ' is-down' : ''}`}
      style={{ gridColumn: `${c.col} / span 2` }}
    >
      <span className="st-cap-key">{c.key.toUpperCase()}</span>
      <span className="st-cap-note">{c.note}</span>
    </kbd>
  );

  return (
    <div className="st-keymap">
      <div className="st-keymap-board" role="img" aria-label="Computer keyboard layout: A S D F G H J K L ; play C D E F G A B C D E; W E T Y U O P play the black keys in between.">
        <div className="st-keymap-row st-keymap-black" style={cols}>{CAPS.filter(c => !c.white).map(cap)}</div>
        <div className="st-keymap-row st-keymap-white" style={cols}>{CAPS.filter(c => c.white).map(cap)}</div>
      </div>
      <div className="st-keymap-octave">
        <kbd className={`st-cap st-cap-fn${down.has(codeOf(OCTAVE_DOWN_KEY)) ? ' is-down' : ''}`}>
          <span className="st-cap-key">{OCTAVE_DOWN_KEY.toUpperCase()}</span>
          <span className="st-cap-note">octave ↓</span>
        </kbd>
        <kbd className={`st-cap st-cap-fn${down.has(codeOf(OCTAVE_UP_KEY)) ? ' is-down' : ''}`}>
          <span className="st-cap-key">{OCTAVE_UP_KEY.toUpperCase()}</span>
          <span className="st-cap-note">octave ↑</span>
        </kbd>
        <kbd className={`st-cap st-cap-fn${down.has('Space') || down.has(codeOf(PEDAL_KEY)) ? ' is-down' : ''}`}>
          <span className="st-cap-key">Space / {PEDAL_KEY.toUpperCase()}</span>
          <span className="st-cap-note">pedal</span>
        </kbd>
        <p className="muted small st-keymap-tip">
          Starts at middle C. Notes don't play while you're typing in a text box. Space or {PEDAL_KEY.toUpperCase()} hold
          the sustain pedal on the Practice screen and in pedal lessons (Space only while no button has focus).
        </p>
      </div>
    </div>
  );
}
