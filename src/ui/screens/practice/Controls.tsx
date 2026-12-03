/**
 * Practice set-up: a playing level (one tap sets hands, mode, speed and — with lit keys — the lights;
 * practice/levels), then mode, hands, tempo, guide level (only with a lit-key keyboard), feel (style / remix) or reference level, Words (a
 * song with words: its karaoke line on or off), then Key and Transpose side by side.
 * Jam songs show "Pattern" (swap to a sibling jam) instead of the remix feel, and their Key navigates to
 * the sibling jam: the song id fixes both, so choosing either is a navigation, never a profile write.
 * Every other song's Key moves the song itself (saved per song; the screen re-arranges in place), and
 * Transpose moves only the sound the app makes (saved per song).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { keyLabel } from '../../../core/jams';
import { getStyle, hasStyle } from '../../../core/patterns';
import { KEYS } from '../../../core/theory';
import type { GuideLevel, HandsMode, KeyName, Mode, PracticeMode } from '../../../core/types';
import { GUIDE_LEVELS } from '../../../lights/guide';
import { levelOfSettings, type PlayLevel } from '../../../practice/levels';
import { LevelCards } from '../../components/LevelCards';
import { Segmented } from '../../components/common';
import { REF_LEVELS, type RefLevel } from './helpers';
import { StyleList } from './StyleList';

export interface ControlsProps {
  disabled: boolean;
  mode: PracticeMode;
  onMode(m: PracticeMode): void;
  hands: HandsMode;
  onHands(h: HandsMode): void;
  /** Effective tempo factor (0.5–1). */
  tempo: number;
  /** True while the tempo follows the coach's suggestion. */
  autoTempo: boolean;
  onTempo(f: number | null): void;
  bpm: number;
  guideLevel: GuideLevel;
  onGuide(l: GuideLevel): void;
  /** A lit-key keyboard is set up: only then is there a "Guide lights" choice (the help fades by itself otherwise). */
  litKeys: boolean;
  /** Pick a playing level: sets hands, mode, speed (and lights with lit keys) together. */
  onLevel(level: PlayLevel): void;
  /** The highest level reached on this song so far (shown with a ✓). */
  bestLevel?: PlayLevel;
  /** Songs with sevenths and other extended chords: play them as plain triads (G7 → G). */
  easyChords?: { on: boolean; onChange(on: boolean): void };
  /** Imported songs pick a reduction level instead of a style. */
  imported: boolean;
  refLevel: RefLevel;
  onRefLevel(l: RefLevel): void;
  styleId: string;
  defaultStyleId: string;
  onStyle(id: string): void;
  /** Jam songs: the song id fixes pattern and key; choosing either navigates to the sibling jam. */
  jam?: KeyChoice;
  /** Every other song that has a Key (not path / course exercises): the key it is practised in. */
  songKey?: KeyChoice & { detected: boolean };
  /** Practice's Transpose (the app's sound only). */
  transpose?: TransposeControl;
  /** Songs with words: the karaoke line on or off (remembered per profile). */
  words?: WordsControl;
}

export interface WordsControl {
  on: boolean;
  onChange(on: boolean): void;
  /** Why the words can't follow just now (e.g. a remix re-times the tune), shown as the hint. */
  note?: string;
}

export interface KeyChoice {
  mode: Mode;
  /** The key now. */
  keyName: KeyName;
  /** The song's written key, marked "(original)" (jams have none). */
  writtenKey?: KeyName;
  /** Keys where the learner knows every chord (✓). */
  knownKeys: KeyName[];
  onKey(k: KeyName): void;
}

export interface TransposeControl {
  /** Semitones (−MAX..MAX) the app's sound is moved by now (0 while blocked). */
  value: number;
  /** "A" / "F#m" — the key it sounds in, when value ≠ 0. */
  soundsIn: string | null;
  onChange(semitones: number): void;
  /** A MIDI piano the app doesn't play through (its own speaker plays the keys pressed): Transpose is off. */
  blocked: boolean;
  /** Opens Settings (where "Hear notes through the app" is). */
  onOpenSettings(): void;
  max: number;
}

/** "0", "+2", "−3" (a real minus sign). */
export function semitoneLabel(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '0';
}

const MODE_HINT: Record<PracticeMode, string> = {
  wait: 'The music waits for you on every chord — take all the time you need.',
  playalong: 'The band keeps time and you join in. Small slips are fine; keep going.',
};

function styleName(id: string): string {
  return hasStyle(id) ? getStyle(id).name : id;
}

/** Keys that move a closed select's value without opening it (Windows / Linux fire `change` on each). */
const STEP_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

/**
 * The Key select. A key change loads another jam or re-arranges the song, so it is committed only on
 * purpose: a pick with the mouse (or the open list) goes straight there, but stepping through the
 * closed select with the arrow keys or typing a letter only moves the selection — Enter, leaving the
 * select, or the "Go to …" / "Use …" button then opens that key. (Committing on every arrow press would
 * load a jam or a new arrangement per key, so a keyboard user could never reach a key two steps away.)
 */
function KeySelect({ id, jam, disabled, go }: { id: string; jam: KeyChoice; disabled: boolean; go: string }): JSX.Element {
  const [pending, setPending] = useState<KeyName>(jam.keyName);
  const fromKeys = useRef(false);
  useEffect(() => { setPending(jam.keyName); }, [jam.keyName]);
  const commit = (k: KeyName) => {
    if (k !== jam.keyName && !disabled) jam.onKey(k);
  };
  return (
    <div className="row pr-key-row">
      <select
        id={id}
        className="input"
        value={pending}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        onPointerDown={() => { fromKeys.current = false; }}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit(pending);
          } else if (e.key === 'Escape') {
            setPending(jam.keyName);
          } else if (STEP_KEYS.has(e.key) || e.key.length === 1) {
            fromKeys.current = true;
          }
        }}
        onChange={e => {
          const k = KEYS.find(x => x === e.target.value);
          if (!k) return;
          setPending(k);
          if (!fromKeys.current) commit(k);
        }}
        onBlur={() => {
          fromKeys.current = false;
          commit(pending);
        }}
      >
        {KEYS.map(k => (
          <option key={k} value={k}>
            {`${keyLabel(k, jam.mode)}${k === jam.writtenKey ? ' (original)' : ''}${jam.knownKeys.includes(k) ? ' ✓' : ''}`}
          </option>
        ))}
      </select>
      {pending !== jam.keyName && (
        <button type="button" className="btn btn-sm btn-primary" disabled={disabled} onClick={() => commit(pending)}>
          {go} {keyLabel(pending, jam.mode)}
        </button>
      )}
    </div>
  );
}

export function Controls(p: ControlsProps): JSX.Element {
  const tempoId = useId();
  const guideId = useId();
  const guideHint = useId();
  const keyId = useId();
  const guide = GUIDE_LEVELS.find(g => g.level === p.guideLevel) ?? GUIDE_LEVELS[0];
  const isRemix = !p.imported && p.styleId !== p.defaultStyleId;
  const jam = p.jam;
  const keyChoice: KeyChoice | undefined = jam ?? p.songKey;

  return (
    <section className="card pr-controls" aria-labelledby={`${tempoId}-h`}>
      <h2 id={`${tempoId}-h`} className="pr-card-title">How you'll play</h2>

      <div className="pr-control">
        <span className="pr-label" id={`${tempoId}-level`}>Level</span>
        <LevelCards
          labelledBy={`${tempoId}-level`}
          current={levelOfSettings(
            { hands: p.hands, mode: p.mode, tempo: p.tempo, guide: p.guideLevel, easy: p.easyChords?.on ?? false },
            p.litKeys,
            p.easyChords !== undefined,
          )}
          best={p.bestLevel}
          litKeys={p.litKeys}
          hardChords={p.easyChords !== undefined}
          disabled={p.disabled}
          onLevel={p.onLevel}
        />
      </div>

      {p.easyChords && (
        <div className="pr-control">
          <span className="pr-label" id={`${tempoId}-easy`}>Chords</span>
          <div className="pr-seg-wrap">
            <Segmented<'easy' | 'all'>
              ariaLabel="Chords"
              value={p.easyChords.on ? 'easy' : 'all'}
              onChange={v => p.easyChords?.onChange(v === 'easy')}
              disabled={p.disabled}
              options={[{ value: 'easy', label: 'Easy chords' }, { value: 'all', label: 'As written' }]}
            />
          </div>
          <p className="pr-hint small muted">{p.easyChords.on ? 'Sevenths and other extra notes left out: G7 is played as G.' : 'Every chord as written, extra notes and all.'}</p>
        </div>
      )}

      <div className="pr-control">
        <span className="pr-label" id={`${tempoId}-mode`}>Mode</span>
        <div className="pr-seg-wrap">
          <Segmented<PracticeMode>
            ariaLabel="Practice mode"
            value={p.mode}
            onChange={p.onMode}
            disabled={p.disabled}
            options={[{ value: 'wait', label: 'Wait for me' }, { value: 'playalong', label: 'Play along' }]}
          />
        </div>
        <p className="pr-hint small muted">{MODE_HINT[p.mode]}</p>
      </div>

      <div className="pr-control">
        <span className="pr-label">Hands</span>
        <div className="pr-seg-wrap">
          <Segmented<HandsMode>
            ariaLabel="Hands"
            value={p.hands}
            onChange={p.onHands}
            disabled={p.disabled}
            options={[
              { value: 'left', label: 'Left', title: 'You play the left hand, the app plays the right' },
              { value: 'both', label: 'Both' },
              { value: 'right', label: 'Right', title: 'You play the right hand, the app plays the left' },
            ]}
          />
        </div>
      </div>

      <div className="pr-control">
        <div className="row-between">
          <label className="pr-label" htmlFor={tempoId}>Tempo</label>
          <span className="small">
            <span className="mono">{Math.round(p.tempo * 100)}%</span>
            <span className="muted"> · {Math.round(p.bpm)} bpm</span>
            {p.autoTempo
              ? <span className="chip chip-teal pr-auto" title="The coach adjusts this after each session">Auto</span>
              : <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onTempo(null)} disabled={p.disabled}>Back to auto</button>}
          </span>
        </div>
        <input
          id={tempoId}
          type="range"
          className="pr-range"
          min={50}
          max={100}
          step={5}
          value={Math.round(p.tempo * 100)}
          disabled={p.disabled}
          onChange={e => p.onTempo(Number(e.target.value) / 100)}
          aria-valuetext={`${Math.round(p.tempo * 100)} percent, ${Math.round(p.bpm)} beats per minute`}
        />
      </div>

      {p.litKeys && <div className="pr-control">
        <label className="pr-label" htmlFor={guideId}>Guide lights</label>
        <select
          id={guideId}
          className="input"
          value={p.guideLevel}
          disabled={p.disabled}
          aria-describedby={guideHint}
          onChange={e => p.onGuide(Number(e.target.value) as GuideLevel)}
        >
          {GUIDE_LEVELS.map(g => <option key={g.level} value={g.level}>{g.name}</option>)}
        </select>
        <p id={guideHint} className="pr-hint small muted">{guide.description}</p>
      </div>}

      {p.imported ? (
        <div className="pr-control">
          <span className="pr-label" id={`${guideId}-lvl`}>Part</span>
          <div className="pr-levels" role="group" aria-labelledby={`${guideId}-lvl`} aria-describedby={`${guideId}-lvl-hint`}>
            {REF_LEVELS.map(l => (
              <button
                key={l.value}
                type="button"
                className="pr-level"
                aria-pressed={l.value === p.refLevel}
                title={l.hint}
                disabled={p.disabled}
                onClick={() => p.onRefLevel(l.value)}
              >
                <span className="pr-level-n" aria-hidden="true">{l.value}</span>
                {l.label}
              </button>
            ))}
          </div>
          <p id={`${guideId}-lvl-hint`} className="pr-hint small muted">
            {REF_LEVELS.find(l => l.value === p.refLevel)?.hint}
          </p>
        </div>
      ) : jam ? (
        <>
          <div className="pr-control">
            <span className="pr-label">Pattern</span>
            <div className="row">
              <span className="chip chip-accent">Pattern: {styleName(p.styleId)}</span>
            </div>
            <details className="pr-remix">
              <summary>Swap pattern</summary>
              <p className="small muted">Same chords and key, another pattern. Each combination keeps its own progress.</p>
              <StyleList current={p.styleId} exclude={[]} onPick={p.onStyle} disabled={p.disabled} />
            </details>
          </div>
        </>
      ) : (
        <div className="pr-control">
          <span className="pr-label">Feel</span>
          <div className="row">
            {isRemix ? (
              <>
                <span className="chip chip-accent">Remix: {styleName(p.styleId)}</span>
                <button type="button" className="btn btn-sm" disabled={p.disabled} onClick={() => p.onStyle(p.defaultStyleId)}>
                  Back to the original feel
                </button>
              </>
            ) : (
              <span className="chip chip-good">Original feel · {styleName(p.defaultStyleId)}</span>
            )}
          </div>
          <details className="pr-remix">
            <summary>Remix it</summary>
            <p className="small muted">Try the same chords in another style. The song's own feel stays one tap away.</p>
            <StyleList current={p.styleId} exclude={[p.defaultStyleId]} onPick={p.onStyle} disabled={p.disabled} />
          </details>
        </div>
      )}

      {p.words && <WordsSwitch w={p.words} />}

      {(keyChoice || p.transpose) && (
        <div className="pr-pitch">
          {keyChoice && (
            <div className="pr-control pr-pitch-key">
              <label className="pr-label" htmlFor={keyId}>Key</label>
              <KeySelect id={keyId} jam={keyChoice} disabled={p.disabled} go={jam ? 'Go to' : 'Use'} />
              <p id={`${keyId}-hint`} className="pr-hint small muted">
                {jam
                  ? '✓ = you know every chord in that key.'
                  : p.songKey?.detected
                    ? '✓ = you know every chord we found in that key.'
                    : '✓ = you know every chord of this song in that key.'}
              </p>
            </div>
          )}
          {p.transpose && <TransposeStepper t={p.transpose} disabled={p.disabled} />}
        </div>
      )}
    </section>
  );
}

/**
 * Words: the karaoke line above the chords, on or off. Only what is shown changes (the singer, if on,
 * keeps humming), so it is never disabled.
 */
function WordsSwitch({ w }: { w: WordsControl }): JSX.Element {
  const id = useId();
  return (
    <div className="pr-control pr-words-control">
      <div className="row-between">
        <span className="pr-label" id={`${id}-l`}>Words</span>
        <button
          type="button"
          role="switch"
          className="pr-switch"
          aria-checked={w.on}
          aria-labelledby={`${id}-l`}
          aria-describedby={`${id}-hint`}
          onClick={() => w.onChange(!w.on)}
        >
          <span className="pr-switch-thumb" aria-hidden="true" />
          <span className="pr-switch-text" aria-hidden="true">{w.on ? 'On' : 'Off'}</span>
        </button>
      </div>
      <p id={`${id}-hint`} className="pr-hint small muted">
        {w.note ?? (w.on
          ? 'The words run along above the chords, a line at a time — sing along if you like.'
          : 'Switch on to see the words above the chords.')}
      </p>
    </div>
  );
}

/**
 * Transpose: − / + by a semitone, within ±max. Only the sound moves (for a singer's comfort), so the
 * lights and chords stay where the hands are; the hint says which key it sounds in.
 */
function TransposeStepper({ t, disabled }: { t: TransposeControl; disabled: boolean }): JSX.Element {
  const id = useId();
  const off = disabled || t.blocked;
  return (
    <div className="pr-control pr-pitch-transpose">
      <span className="pr-label" id={`${id}-l`}>Transpose</span>
      <div
        className="pr-stepper"
        role="group"
        aria-label="Transpose, semitones"
        aria-describedby={`${id}-hint`}
        title="Moves only the sound the app makes, so it suits your voice. Lights and chords stay on the keys you press."
      >
        <button
          type="button"
          className="btn btn-sm pr-stepper-btn"
          aria-label="Transpose down a semitone"
          disabled={off || t.value <= -t.max}
          onClick={() => t.onChange(t.value - 1)}
        >
          <span aria-hidden="true">−</span>
        </button>
        <output className="pr-stepper-value mono">{semitoneLabel(t.value)}</output>
        <button
          type="button"
          className="btn btn-sm pr-stepper-btn"
          aria-label="Transpose up a semitone"
          disabled={off || t.value >= t.max}
          onClick={() => t.onChange(t.value + 1)}
        >
          <span aria-hidden="true">+</span>
        </button>
        {t.value !== 0 && t.soundsIn && <span className="small pr-stepper-key">sounds in {t.soundsIn}</span>}
      </div>
      {t.blocked ? (
        <p id={`${id}-hint`} className="pr-hint small muted pr-transpose-off">
          <span>Your piano plays its own sound, so Transpose is off.</span>
          <button type="button" className="btn btn-sm btn-ghost pr-transpose-settings" onClick={t.onOpenSettings}>
            Settings: Hear notes through the app
          </button>
        </p>
      ) : (
        <p id={`${id}-hint`} className="pr-hint small muted">
          {t.value === 0
            ? 'Moves only the sound, to suit your voice.'
            : "Leave your keyboard's own Transpose off — the app needs the real keys."}
        </p>
      )}
    </div>
  );
}
