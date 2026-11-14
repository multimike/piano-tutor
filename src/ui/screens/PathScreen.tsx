/**
 * Path — the learning path as a vertical journey, grouped into chapters. Completed steps get a ✓,
 * the next step is lit (amber) with "Start", later steps stay open to try (soft, never locked).
 */
import { useMemo, useRef, type Ref } from 'react';
import { LEARNING_PATH, nextPathStep } from '../../core/curriculum';
import { useApp, useProfile } from '../AppContext';
import { ProgressBar } from '../components/common';
import { buildChapters, stepState, type StepInfo, type StepState } from './path/pathModel';
import './PathScreen.css';

export function PathScreen(): JSX.Element {
  const { navigate, unlockAudio } = useApp();
  const profile = useProfile();
  const chapters = useMemo(() => buildChapters(LEARNING_PATH), []);
  const completed = useMemo(() => new Set(profile.pathCompleted), [profile.pathCompleted]);
  const next = nextPathStep(profile);
  const doneCount = LEARNING_PATH.filter(s => completed.has(s.id)).length;
  const total = LEARNING_PATH.length;
  const nextRef = useRef<HTMLLIElement>(null);

  const open = (stepId: string) => {
    void unlockAudio();
    navigate({ name: 'practice', songId: `path-${stepId}` });
  };

  const jumpToNext = () => {
    const el = nextRef.current;
    if (!el) return;
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  };

  return (
    <div className="pa stack-lg">
      <header className="pa-head hero">
        <div className="pa-head-text">
          <p className="pa-eyebrow">Learning path</p>
          <h1>Your journey at the piano</h1>
          <p className="muted pa-head-sub">
            One new thing at a time — a new rhythm on chords you know, or new chords in a rhythm you know.
            Every step is open; the lit one is a good place to go next.
          </p>
        </div>
        <div className="pa-head-progress">
          <ProgressBar value={total ? doneCount / total : 0} label={`${doneCount} of ${total} steps`} />
          {next ? (
            <div className="row pa-head-actions">
              <button type="button" className="btn btn-primary" onClick={() => open(next.id)}>
                Start “{next.title}”
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={jumpToNext}>
                Show me where
              </button>
            </div>
          ) : (
            <p className="pa-finished" role="status">You’ve walked the whole path. 🎉 Every step is still here to replay.</p>
          )}
        </div>
      </header>

      <ol className="pa-chapters" aria-label="Chapters">
        {chapters.map((ch, ci) => {
          const chDone = ch.steps.filter(s => completed.has(s.step.id)).length;
          const headingId = `pa-${ch.id}`;
          return (
            <li key={ch.id} className="pa-chapter">
              <section aria-labelledby={headingId}>
                <div className="pa-chapter-head">
                  <span className="pa-chapter-no" aria-hidden="true">{ci + 1}</span>
                  <div className="pa-chapter-text">
                    <h2 id={headingId}>
                      <span className="pa-sr">Chapter {ci + 1}: </span>{ch.title}
                    </h2>
                    <p className="muted small pa-chapter-sum">{ch.summary}</p>
                  </div>
                  <span className={`chip ${chDone === ch.steps.length ? 'chip-good' : ''} pa-chapter-count`}>
                    {chDone === ch.steps.length ? '✓ ' : ''}{chDone}/{ch.steps.length}
                  </span>
                </div>
                <ol className="pa-steps">
                  {ch.steps.map(info => {
                    const state = stepState(info.step.id, completed, next?.id ?? null);
                    return (
                      <PathStepItem
                        key={info.step.id}
                        info={info}
                        state={state}
                        onOpen={open}
                        itemRef={state === 'next' ? nextRef : undefined}
                      />
                    );
                  })}
                </ol>
              </section>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const STATE_LABEL: Record<StepState, string> = { done: 'Completed', next: 'Up next', later: 'Coming up' };

function PathStepItem({ info, state, onOpen, itemRef }: {
  info: StepInfo;
  state: StepState;
  onOpen: (stepId: string) => void;
  itemRef?: Ref<HTMLLIElement>;
}): JSX.Element {
  const { step } = info;
  const titleId = `pa-step-${step.id}`;
  const news: string[] = [];
  if (info.newProgression) news.push('new chords');
  if (info.newStyle) news.push('new rhythm');
  if (info.newKey) news.push('new key');
  return (
    <li
      ref={itemRef}
      className={`pa-step pa-${state}`}
      data-step={step.id}
      data-state={state}
      aria-current={state === 'next' ? 'step' : undefined}
      onClick={e => {
        if ((e.target as HTMLElement).closest('button')) return;
        onOpen(step.id);
      }}
    >
      <span className="pa-dot" aria-hidden="true">{state === 'done' ? '✓' : info.number}</span>
      <article className="pa-card" aria-labelledby={titleId}>
        <div className="pa-card-top">
          <div className="pa-card-titles">
            <span className="pa-state small">
              <span className="pa-sr">Step {info.number}, </span>{STATE_LABEL[state]}
              {news.length > 0 && <span className="pa-new"> · {news.join(', ')}</span>}
            </span>
            <h3 id={titleId} className="pa-title">{step.title}</h3>
          </div>
          <button
            type="button"
            className={`btn ${state === 'next' ? 'btn-primary' : 'btn-sm'} ${state === 'later' ? 'btn-ghost' : ''} pa-go`}
            onClick={() => onOpen(step.id)}
            aria-describedby={titleId}
          >
            {state === 'next' ? 'Start' : state === 'done' ? 'Play again' : 'Try it'}
          </button>
        </div>
        <p className="pa-goal">{step.goal}</p>
        <dl className="pa-facts small">
          <div><dt>Style</dt><dd>{info.styleName}</dd></div>
          <div><dt>Key</dt><dd>{info.keyLabel}</dd></div>
          <div><dt>Progression</dt><dd><span className="mono">{info.numerals}</span></dd></div>
          {info.chords.length > 0 && (
            <div><dt>Chords</dt><dd className="pa-chords">{info.chords.join('  ')}</dd></div>
          )}
        </dl>
      </article>
    </li>
  );
}
