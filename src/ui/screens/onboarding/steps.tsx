/** The three onboarding steps: connect, keyboard, play. */
import { useId, useRef, useState } from 'react';
import type { Screen as AppScreen } from '../../services';
import { noteName } from '../../../core/theory';
import type { InputSource, Midi } from '../../../core/types';
import { CATALOG } from '../../../courses/registry';
import { useApp, useProfile } from '../../AppContext';
import { Segmented } from '../../components/common';
import { useHeldNotes, useNoteInput } from '../../hooks';
import { describeRange, likelyLightOutput } from '../settings/presets';
import { KeyMap } from './KeyMap';
import { KeyRangeFinder } from './KeyRangeFinder';
import { LitKeysSetup, type CommitOnLeave } from './LitKeysSetup';

interface Heard { midi: Midi; source: InputSource; inputId?: string }

export interface StepProps {
  /** Heading id (focused when the step appears). */
  headingId: string;
  onNext(): void;
  onBack?: () => void;
}

// ─── 1. Connect your piano ───────────────────────────────────────────────────

export function ConnectStep({ headingId, onNext }: StepProps): JSX.Element {
  const { midiStatus, updateProfile } = useApp();
  const profile = useProfile();
  const groupId = useId();
  const [heard, setHeard] = useState<Heard | null>(null);
  const [showKeys, setShowKeys] = useState(false);
  const held = useHeldNotes();

  useNoteInput(e => {
    if (e.type !== 'on') return;
    setHeard({ midi: e.midi, source: e.source, inputId: e.inputId });
    if (e.source === 'keyboard') setShowKeys(true);
  });

  const inputs = midiStatus.inputs;
  const selectedId = profile.settings.midiInputId;
  const selected = inputs.find(i => i.id === selectedId);

  const sourceText = (h: Heard): string => {
    if (h.source === 'keyboard') return 'your computer keyboard';
    if (h.source === 'screen') return 'the on-screen keys';
    const dev = inputs.find(i => i.id === h.inputId) ?? selected ?? (inputs.length === 1 ? inputs[0] : undefined);
    return dev ? dev.name : 'your piano';
  };

  const chooseInput = (id: string) => {
    updateProfile(p => ({ ...p, settings: { ...p.settings, midiInputId: id === '' ? undefined : id } }));
  };

  return (
    <div className="ob-step">
      <h1 id={headingId} tabIndex={-1} className="ob-title">Connect your piano</h1>
      <p className="ob-lead">Plug your piano into this computer with a USB cable and switch it on.</p>

      <div className={`ob-detector${heard ? ' is-heard' : ''}`} role="status" aria-live="polite">
        {heard ? (
          <>
            <span className="ob-detector-mark" aria-hidden="true">✓</span>
            <span>
              <strong>Got it — {noteName(heard.midi)}</strong>
              <span className="ob-detector-sub"> from {sourceText(heard)}. You're connected.</span>
            </span>
          </>
        ) : (
          <>
            <span className="ob-detector-pulse" aria-hidden="true" />
            <span><strong>Press any key on your piano</strong><span className="ob-detector-sub"> — we're listening.</span></span>
          </>
        )}
      </div>

      {midiStatus.pending ? (
        <p className="ob-note">
          <strong>One moment…</strong> If your browser asks whether this site may use MIDI devices, choose Allow
          so we can hear your piano.
        </p>
      ) : !midiStatus.supported ? (
        <div className="ob-note ob-note-warn">
          <strong>USB pianos need Chrome or Edge.</strong> This browser can't talk to MIDI devices. Open Piano Tutor in
          Chrome or Edge to use your piano — or use your computer keyboard right now.
        </div>
      ) : !midiStatus.ok && midiStatus.error ? (
        <div className="ob-note ob-note-warn">
          <strong>We couldn't reach your piano.</strong> {midiStatus.error}
        </div>
      ) : inputs.length === 0 ? (
        <p className="ob-note">No piano found yet. Once it's plugged in and switched on, it will appear here by itself.</p>
      ) : (
        <fieldset className="ob-inputs">
          <legend>{inputs.length === 1 ? 'We found your piano' : 'Which one is your piano?'}</legend>
          <label className="ob-input-opt">
            <input type="radio" name={groupId} value="" checked={!selectedId} onChange={() => chooseInput('')} />
            <span>Any connected piano</span>
          </label>
          {inputs.map(i => (
            <label key={i.id} className="ob-input-opt">
              <input type="radio" name={groupId} value={i.id} checked={selectedId === i.id} onChange={() => chooseInput(i.id)} />
              <span>
                {i.name}
                {i.manufacturer && <span className="muted small"> · {i.manufacturer}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <div className="ob-alt">
        <button
          type="button"
          className="btn"
          aria-expanded={showKeys}
          aria-controls={`${groupId}-keys`}
          onClick={() => setShowKeys(s => !s)}
        >
          <span aria-hidden="true">⌨️</span> Use my computer keyboard
        </button>
        {showKeys && (
          <div id={`${groupId}-keys`} className="ob-alt-body">
            <KeyMap held={held} />
          </div>
        )}
      </div>

      <div className="ob-actions">
        <span className="spacer" />
        <button type="button" className="btn btn-primary" onClick={onNext}>
          {heard ? 'Next' : 'Next — I\'ll connect later'}
        </button>
      </div>
    </div>
  );
}

// ─── 2. Your keyboard ────────────────────────────────────────────────────────

const SIZES = [
  { keys: 37, lowest: 48, highest: 84 },
  { keys: 49, lowest: 36, highest: 84 },
  { keys: 61, lowest: 36, highest: 96 },
  { keys: 76, lowest: 28, highest: 103 },
  { keys: 88, lowest: 21, highest: 108 },
];

export type LitAnswer = 'yes' | 'no' | '';
/** The Let's play step's answer to "Have you played the piano before?". */
type Experience = 'never' | 'little' | 'yes';

export function KeyboardStep({
  headingId, onNext, onBack, lit: litProp, onLitChange, litLater: litLaterProp, onLitLaterChange, commitOnLeave: commitProp,
}: StepProps & {
  /** The lit-keys answer, kept by the onboarding screen so Back/Next doesn't forget it. */
  lit?: LitAnswer;
  onLitChange?: (answer: LitAnswer) => void;
  /** "Set up later" for the lit keys, kept by the onboarding screen too. */
  litLater?: boolean;
  onLitLaterChange?: (later: boolean) => void;
  /**
   * Filled by the lit-keys set-up: what leaving forward means for it (C E G shown → "Yes"). Pass one
   * when something outside the step also leaves forward (the onboarding screen's "Skip setup").
   */
  commitOnLeave?: CommitOnLeave;
}): JSX.Element {
  const { updateProfile, midiStatus } = useApp();
  const ownCommit: CommitOnLeave = useRef(null);
  const commitOnLeave = commitProp ?? ownCommit;
  const profile = useProfile();
  const { keyboardLowest, keyboardHighest, lights } = profile.settings;
  const [litLocal, setLitLocal] = useState<LitAnswer>(() => (lights.enabled || lights.outputId ? 'yes' : ''));
  const lit = litProp ?? litLocal;
  const setLit = (a: LitAnswer) => { setLitLocal(a); onLitChange?.(a); };
  const [litLaterLocal, setLitLaterLocal] = useState(false);
  const litLater = litLaterProp ?? litLaterLocal;
  const setLitLater = (later: boolean) => { setLitLaterLocal(later); onLitLaterChange?.(later); };
  const size = SIZES.find(s => s.lowest === keyboardLowest && s.highest === keyboardHighest)?.keys ?? 0;

  const setRange = (lowest: Midi, highest: Midi) => {
    updateProfile(p => {
      const l = p.settings.lights;
      // Lit keys aren't set up yet (or were set up with the keyboard's range): their range is simply the
      // keyboard's (Settings can change it later).
      const follow = !l.enabled || (l.lowest === p.settings.keyboardLowest && l.highest === p.settings.keyboardHighest);
      return {
        ...p,
        settings: {
          ...p.settings,
          keyboardLowest: lowest,
          keyboardHighest: highest,
          lights: follow ? { ...l, lowest, highest } : l,
        },
      };
    });
  };
  const chooseSize = (keys: number) => {
    const s = SIZES.find(x => x.keys === keys);
    if (s) setRange(s.lowest, s.highest);
  };

  /** Pick the output the lit keys will use (they stay off until the check below says they work). */
  const likelyOutput = (): string | undefined => likelyLightOutput(midiStatus.outputs, profile.settings.midiOutputId);

  const answerLit = (answer: LitAnswer) => {
    setLit(answer);
    if (answer === '') return;
    updateProfile(p => {
      const l = p.settings.lights;
      if (answer === 'yes') {
        const out = l.outputId ?? likelyOutput();
        return out === l.outputId ? p : { ...p, settings: { ...p.settings, lights: { ...l, outputId: out } } };
      }
      // "No": lit keys stay off (forget an output picked by an earlier "yes").
      return l.outputId === undefined && !l.enabled ? p : { ...p, settings: { ...p.settings, lights: { ...l, enabled: false, outputId: undefined } } };
    });
  };

  return (
    <div className="ob-step">
      <h1 id={headingId} tabIndex={-1} className="ob-title">Your keyboard</h1>

      <div className="ob-q">
        <h2 className="ob-q-title" id={`${headingId}-size`}>How many keys does it have?</h2>
        <Segmented
          ariaLabel="Number of keys"
          value={size}
          onChange={chooseSize}
          options={SIZES.map(s => ({ value: s.keys, label: `${s.keys} keys` }))}
        />
        {size === 0 && (
          <p className="small ob-range" aria-live="polite">Your keyboard: {describeRange(keyboardLowest, keyboardHighest)}</p>
        )}
        <p className="small muted ob-hint">
          Not sure? Press its lowest and highest keys and we'll work it out. You can change this any time in Settings.
        </p>
        <KeyRangeFinder onFound={r => setRange(r.lowest, r.highest)} />
      </div>

      <div className="ob-q">
        <h2 className="ob-q-title">Does it have lit keys?</h2>
        <Segmented
          ariaLabel="Lit keys"
          value={lit}
          onChange={answerLit}
          options={[{ value: 'yes', label: 'Yes, it lights up' }, { value: 'no', label: 'No' }]}
        />
        <div aria-live="polite" className="ob-q-answer">
          {lit === 'yes' && <p className="small">Lovely — they make great guides. Let's get them working.</p>}
          {lit === 'no' && <p className="small">No problem — the keyboard on screen will show you where to play.</p>}
        </div>
        {lit === 'yes' && <LitKeysSetup later={litLater} onLaterChange={setLitLater} commitOnLeave={commitOnLeave} />}
      </div>

      <div className="ob-actions">
        {onBack && <button type="button" className="btn btn-ghost" onClick={onBack}>Back</button>}
        <span className="spacer" />
        <button type="button" className="btn btn-primary" onClick={() => { commitOnLeave.current?.(); onNext(); }}>Next</button>
      </div>
    </div>
  );
}

// ─── 3. Let's play ───────────────────────────────────────────────────────────

export function PlayStep({ headingId, onBack, lit, onSetUpLights }: Omit<StepProps, 'onNext'> & {
  /** The Keyboard step's lit-keys answer: after "Yes, it lights up" this step says where they stand. */
  lit?: LitAnswer;
  /**
   * "Set them up": back to the Keyboard step's lit-keys set-up itself (not its "Set up later" note).
   * Defaults to onBack.
   */
  onSetUpLights?: () => void;
}): JSX.Element {
  const { unlockAudio, navigate } = useApp();
  const lights = useProfile().settings.lights;
  const litOn = lights.enabled && !!lights.outputId;
  const setUpLights = onSetUpLights ?? onBack;
  const [played, setPlayed] = useState<Experience | ''>('');
  const hasFirstSteps = !!CATALOG.getCourse('first-steps');
  const beginner = played === 'never' && hasFirstSteps;

  const go = (s: AppScreen) => {
    void unlockAudio(); // lessons and Jam make sound; unlock inside the click
    navigate(s);
  };

  return (
    <div className="ob-step">
      <h1 id={headingId} tabIndex={-1} className="ob-title">Let's play</h1>
      <div className="ob-q">
        <h2 className="ob-q-title" id={`${headingId}-played`}>Have you played the piano before?</h2>
        <Segmented
          ariaLabel="Have you played the piano before?"
          value={played}
          onChange={setPlayed}
          options={[{ value: 'never', label: 'Never' }, { value: 'little', label: 'A little' }, { value: 'yes', label: 'Yes' }]}
        />
      </div>
      {played !== '' && (
        <div className="ob-play" aria-live="polite">
          {beginner ? (
            <>
              <p className="ob-lead">Start with First Steps: short lessons from your very first key to your first chord loop with the band. No music reading.</p>
              <button type="button" className="btn btn-primary btn-big" onClick={() => go({ name: 'lesson', courseId: 'first-steps', lessonId: 'fs-setup' })}>
                <span aria-hidden="true">▶</span> Start First Steps
              </button>
            </>
          ) : (
            <>
              <p className="ob-lead">Pick a course to start — a quick Check in each one skips what you already know. Or play any chord loop with the band in Jam.</p>
              <button type="button" className="btn btn-primary btn-big" onClick={() => go({ name: 'courses' })}>
                <span aria-hidden="true">▶</span> See the courses
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => go({ name: 'jam' })}>Open Jam</button>
            </>
          )}
          <p className="small muted">Sound on — turn your speakers up a little.</p>
        </div>
      )}
      {lit === 'yes' && (
        <p className="small ob-play-lit">
          {litOn ? (
            <>
              <span className="ob-play-lit-mark" aria-hidden="true">✓</span>
              <span>Lit keys are on — channel {lights.channel}.</span>
            </>
          ) : (
            <span>
              Lit keys aren't on yet.
              {setUpLights && <> <button type="button" className="btn btn-sm" onClick={setUpLights}>Set them up</button></>}
              {' '}— or any time in Settings → Lit keys.
            </span>
          )}
        </p>
      )}
      <div className="ob-actions">
        {onBack && <button type="button" className="btn btn-ghost" onClick={onBack}>Back</button>}
      </div>
    </div>
  );
}
