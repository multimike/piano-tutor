/**
 * Onboarding for a new profile — three short steps (connect, keyboard size + lit keys, play),
 * ending on "Have you played the piano before?": a beginner starts First Steps, anyone else picks a course
 * or opens Jam. "Skip setup" goes straight home.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useApp, useProfile } from '../AppContext';
import type { CommitOnLeave } from './onboarding/LitKeysSetup';
import { ConnectStep, KeyboardStep, PlayStep, type LitAnswer } from './onboarding/steps';
import './OnboardingScreen.css';

const STEPS = ['Connect', 'Keyboard', 'Play'] as const;

export function OnboardingScreen(): JSX.Element {
  const { services, navigate } = useApp();
  const profile = useProfile();
  const headingId = useId();
  const [step, setStep] = useState(0);
  const [lit, setLit] = useState<LitAnswer>(() => (profile.settings.lights.enabled || profile.settings.lights.outputId ? 'yes' : ''));
  const [litLater, setLitLater] = useState(false);
  /** Filled by the Keyboard step's lit-keys set-up while it is shown ("Skip setup" leaves forward too). */
  const commitOnLeave: CommitOnLeave = useRef(null);
  const firstRender = useRef(true);

  // Move focus to the new step's heading so screen-reader and keyboard users land in the right place.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    document.getElementById(headingId)?.focus();
  }, [step, headingId]);

  // Only the Keyboard step's lit-keys check lights anything (and cleans up after itself); leave the
  // keys dark whatever happened before.
  useEffect(() => {
    services.lights?.clear();
    return () => { services.lights?.clear(); };
  }, [services]);

  const next = () => setStep(s => Math.min(STEPS.length - 1, s + 1));
  const prev = () => setStep(s => Math.max(0, s - 1));

  return (
    <section className="ob" aria-label="Getting started">
      <div className="ob-top">
        <div className="ob-hello">
          <span className="ob-avatar" aria-hidden="true">{profile.avatar}</span>
          <span className="small muted">Hi {profile.name} — let's get you playing.</span>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => { commitOnLeave.current?.(); navigate({ name: 'home' }); }}
        >
          Skip setup
        </button>
      </div>

      <nav className="ob-progress" aria-label={`Setup progress: step ${step + 1} of ${STEPS.length}`}>
        <ol>
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={i < step ? 'is-done' : i === step ? 'is-current' : undefined}
              aria-current={i === step ? 'step' : undefined}
            >
              <span className="ob-dot" aria-hidden="true">{i < step ? '✓' : i + 1}</span>
              <span className="ob-dot-label">{label}</span>
            </li>
          ))}
        </ol>
        <p className="ob-count small muted">Step {step + 1} of {STEPS.length}</p>
      </nav>

      <div className="card ob-card">
        {step === 0 && <ConnectStep headingId={headingId} onNext={next} />}
        {step === 1 && <KeyboardStep headingId={headingId} onNext={next} onBack={prev} lit={lit} onLitChange={setLit} litLater={litLater} onLitLaterChange={setLitLater} commitOnLeave={commitOnLeave} />}
        {step === 2 && <PlayStep headingId={headingId} onBack={prev} lit={lit} onSetUpLights={() => { setLitLater(false); prev(); }} />}
      </div>
    </section>
  );
}
