/** Practice set-up: mode, hands, tempo, guide level, feel (style / remix) or reference level. */
import { useId } from 'react';
import { STYLES, getStyle, hasStyle } from '../../../core/patterns';
import type { GuideLevel, HandsMode, PracticeMode } from '../../../core/types';
import { GUIDE_LEVELS } from '../../../lights/guide';
import { Segmented } from '../../components/common';
import { REF_LEVELS, type RefLevel } from './helpers';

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
}

const MODE_HINT: Record<PracticeMode, string> = {
  wait: 'The music waits for you on every chord — take all the time you need.',
  playalong: 'The band keeps time and you join in. Small slips are fine; keep going.',
};

function styleName(id: string): string {
  return hasStyle(id) ? getStyle(id).name : id;
}

export function Controls(p: ControlsProps): JSX.Element {
  const tempoId = useId();
  const guideId = useId();
  const guideHint = useId();
  const guide = GUIDE_LEVELS.find(g => g.level === p.guideLevel) ?? GUIDE_LEVELS[0];
  const isRemix = !p.imported && p.styleId !== p.defaultStyleId;
  const remixes = STYLES.filter(s => s.id !== p.defaultStyleId);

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
            <ul className="pr-remix-list">
              {remixes.map(s => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="pr-remix-item"
                    aria-pressed={s.id === p.styleId}
                    disabled={p.disabled}
                    onClick={() => p.onStyle(s.id)}
                  >
                    <span className="pr-remix-name">{s.name}</span>
                    <span className="pr-remix-dots" aria-label={`difficulty ${s.difficulty} of 5`}>
                      {[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= s.difficulty ? 'on' : undefined} />)}
                    </span>
                    <span className="pr-remix-desc small muted">{s.newSkill}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}
