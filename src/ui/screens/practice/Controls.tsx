/**
 * Practice set-up: mode, hands, tempo, guide level, feel (style / remix) or reference level.
 * Jam songs show "Pattern" (swap to a sibling jam) and "Key" instead of the remix feel: the song id
 * fixes both, so choosing either is a navigation, never a profile write.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { keyLabel } from '../../../core/jams';
import { getStyle, hasStyle } from '../../../core/patterns';
import { KEYS } from '../../../core/theory';
import type { GuideLevel, HandsMode, KeyName, Mode, PracticeMode } from '../../../core/types';
import { GUIDE_LEVELS } from '../../../lights/guide';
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
  /** Imported songs pick a reduction level instead of a style. */
  imported: boolean;
  refLevel: RefLevel;
  onRefLevel(l: RefLevel): void;
  styleId: string;
  defaultStyleId: string;
  onStyle(id: string): void;
  /** Jam songs: the song id fixes pattern and key; choosing either navigates to the sibling jam. */
  jam?: { mode: Mode; keyName: KeyName; knownKeys: KeyName[]; onKey(k: KeyName): void };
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
 * The jam Key select. A key change loads another song, so it is committed only on purpose: a pick with
 * the mouse (or the open list) goes straight there, but stepping through the closed select with the
 * arrow keys or typing a letter only moves the selection — Enter, leaving the select, or the
 * "Go to …" button then opens that key. (Navigating on every arrow press would load a jam per key and
 * drop focus to the page heading, so a keyboard user could never reach a key two steps away.)
 */
function KeySelect({ id, jam, disabled }: { id: string; jam: NonNullable<ControlsProps['jam']>; disabled: boolean }): JSX.Element {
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
          <option key={k} value={k}>{`${keyLabel(k, jam.mode)}${jam.knownKeys.includes(k) ? ' ✓' : ''}`}</option>
        ))}
      </select>
      {pending !== jam.keyName && (
        <button type="button" className="btn btn-sm btn-primary" disabled={disabled} onClick={() => commit(pending)}>
          Go to {keyLabel(pending, jam.mode)}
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

  return (
    <section className="card pr-controls" aria-labelledby={`${tempoId}-h`}>
      <h2 id={`${tempoId}-h`} className="pr-card-title">How you'll play</h2>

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

      <div className="pr-control">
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
      </div>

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
          <div className="pr-control">
            <label className="pr-label" htmlFor={keyId}>Key</label>
            <KeySelect id={keyId} jam={jam} disabled={p.disabled} />
            <p id={`${keyId}-hint`} className="pr-hint small muted">✓ = you know every chord in that key.</p>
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
    </section>
  );
}
