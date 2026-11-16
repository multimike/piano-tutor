/**
 * Onboarding: get the lit keys working right away (under "Does it have lit keys?" → Yes).
 *
 * 1. Output — the one connected output, or one that matches a known lit-key keyboard, is used
 *    by itself; several → a small select; none → a waiting line that moves on by itself when the
 *    keyboard shows up.
 * 2. Known keyboard (e.g. Casio LK-280) — its preset's C E G is lit steadily: "Did C, E and G light up?"
 *    Yes → lit keys on. No → the preset's one-line hint with "Try again", then the channel search.
 * 3. Otherwise — middle C is lit steadily on channel 1, 2, … 16 (useChannelProbe, shared with
 *    Settings): Yes → lit keys on with that channel and the keyboard's range, then a short C E G.
 *
 * Everything lit here is turned off again on answer, Back/Next/Skip setup (unmount), unplugging,
 * "Set up later", page hide and after a safety timeout. Lit keys are switched on through the
 * profile, so the app's own driver (services.lights) picks them up exactly as after Settings.
 * The lights are steady — only the keys to look at, never blinking.
 *
 * Leaving forward (Next, Skip setup) while the preset's C E G was shown counts as "Yes": the keys lit
 * in front of the learner. The step calls `commitOnLeave` before it moves on; this component fills it
 * with what its current view means (only the 'check' view, after the chord was sent, saves anything).
 * Back doesn't call it, and nothing is ever saved from an unmount cleanup.
 */
import { useEffect, useId, useRef, useState, type MutableRefObject } from 'react';
import type { LightConfig } from '../../../core/types';
import { useApp, useProfile } from '../../AppContext';
import { likelyLightOutput, suggestLightDevice, TEST_CHORD, TEST_LIGHTS_MS } from '../settings/presets';
import { PROBE_CHANNELS, useChannelProbe, useHeldChord } from '../settings/lightChecks';

type Stage = 'check' | 'hint' | 'find';

/**
 * The status region starts empty and gets its first text this long after the panel appears:
 * screen readers announce changes to a live region, not what it holds when it shows up.
 */
export const LIT_STATUS_DELAY_MS = 100;
type View = 'later' | 'done' | 'waiting' | 'choose' | Stage | 'exhausted';

/**
 * Filled by LitKeysSetup while it is shown: what leaving the step forward (Next, Skip setup) means for
 * its current view. Null when nothing is shown. Call it right before moving on, never on Back.
 */
export type CommitOnLeave = MutableRefObject<(() => void) | null>;

export function LitKeysSetup({ later, onLaterChange, commitOnLeave }: {
  /** "Set up later" was chosen (kept by the onboarding screen so Back/Next doesn't forget it). */
  later: boolean;
  onLaterChange(later: boolean): void;
  /** See CommitOnLeave. */
  commitOnLeave?: CommitOnLeave;
}): JSX.Element {
  const { services, midiStatus, updateProfile } = useApp();
  const profile = useProfile();
  const settings = profile.settings;
  const lights = settings.lights;
  const outs = midiStatus.outputs;
  const selectId = useId();

  const [picked, setPicked] = useState<string | undefined>(undefined);
  /** Where the learner got to, for one output (another output starts afresh). */
  const [progress, setProgress] = useState<{ outputId: string; stage: Stage } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const connected = (id: string | undefined): id is string => !!id && outs.some(o => o.id === id);
  const outputId = connected(picked) ? picked
    : connected(lights.outputId) ? lights.outputId
    : likelyLightOutput(outs, settings.midiOutputId);
  const output = outs.find(o => o.id === outputId);
  const preset = output ? suggestLightDevice([output.name]) : undefined;
  const on = lights.enabled && !!lights.outputId;

  const stage: Exclude<View, 'exhausted'> = later ? 'later'
    : on ? 'done'
    : !output ? (outs.length > 1 ? 'choose' : 'waiting')
    : progress?.outputId === output.id ? progress.stage
    : preset ? 'check' : 'find';

  // ─── what is lit ────────────────────────────────────────────────────────────
  const presetConfig: LightConfig = preset
    ? { ...lights, outputId, channel: preset.channel, muteChannel: preset.muteChannel, lowest: preset.lowest, highest: preset.highest }
    : { ...lights, outputId };
  const chord = useHeldChord({
    midi: services.midi, config: presetConfig, notes: TEST_CHORD, active: stage === 'check' && !!output,
  });
  const probe = useChannelProbe({ midi: services.midi, outputId, connected: !!output, active: stage === 'find' });
  // After "Yes" in the search: a short C E G on the new setting. Lit keys are on by then, so the app's
  // driver mutes the channel; this waits a tick for that (and doesn't mute/un-mute it twice).
  useHeldChord({
    midi: services.midi,
    config: { ...lights, muteChannel: false },
    notes: TEST_CHORD,
    active: confirming && on && connected(lights.outputId),
    holdMs: TEST_LIGHTS_MS,
    delayMs: 0,
    onEnd: () => setConfirming(false),
  });

  const view: View = stage === 'find' && probe.phase === 'exhausted' ? 'exhausted' : stage;

  // ─── status text: filled a moment after the panel appears, so its first question is announced ────
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), LIT_STATUS_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  // ─── focus: when the control the learner was on goes away, land on the new text ────
  // (The answer buttons are keyed by view, so a new step never reuses the button just pressed;
  // controls that stay — e.g. the output select — keep their focus.)
  const panelRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  /** The element in the panel that last had focus; null once focus left the panel on purpose. */
  const lastFocus = useRef<Element | null>(null);
  useEffect(() => {
    const was = lastFocus.current;
    if (!was || was.isConnected) return;
    lastFocus.current = null;
    const active = document.activeElement;
    if (!active || active === document.body) statusRef.current?.focus();
  });

  // ─── answers ────────────────────────────────────────────────────────────────
  const go = (next: Stage) => { if (outputId) setProgress({ outputId, stage: next }); };

  const presetYes = () => {
    if (!preset || !outputId) return;
    updateProfile(p => ({
      ...p,
      settings: {
        ...p.settings,
        lights: {
          ...p.settings.lights, enabled: true, outputId,
          channel: preset.channel, muteChannel: preset.muteChannel, lowest: preset.lowest, highest: preset.highest,
        },
      },
    }));
  };
  const presetNo = () => {
    if (preset?.noLightHint) go('hint');
    else search();
  };
  const tryAgain = () => { go('check'); chord.again(); };
  const search = () => { probe.restart(); go('find'); };

  const channelYes = () => {
    if (!outputId) return;
    const channel = probe.found();
    updateProfile(p => ({
      ...p,
      settings: {
        ...p.settings,
        // The lit range is the keyboard's (and keeps following it if the size changes on this step).
        // Mute is kept as it is (on by default, as in Settings) so the lit note doesn't also sound.
        lights: {
          ...p.settings.lights, enabled: true, outputId, channel,
          lowest: p.settings.keyboardLowest, highest: p.settings.keyboardHighest,
        },
      },
    }));
    setConfirming(true);
  };

  // ─── leaving forward ────────────────────────────────────────────────────────
  // C E G was sent on the known keyboard's preset (lit now, or dark again after the safety timeout):
  // the learner saw it light, so moving on means "Yes". Anywhere else we can't know the channel.
  const onLeave = useRef<() => void>(() => undefined);
  onLeave.current = view === 'check' && chord.sent > 0 ? presetYes : () => undefined;
  useEffect(() => {
    if (!commitOnLeave) return undefined;
    const commit = () => onLeave.current();
    commitOnLeave.current = commit;
    return () => { if (commitOnLeave.current === commit) commitOnLeave.current = null; };
  }, [commitOnLeave]);

  const setUpLater = () => {
    setConfirming(false);
    onLaterChange(true);
    updateProfile(p => {
      const l = p.settings.lights;
      const out = l.outputId ?? outputId;
      return !l.enabled && out === l.outputId ? p : { ...p, settings: { ...p.settings, lights: { ...l, enabled: false, outputId: out } } };
    });
  };
  const setUpNow = () => {
    setProgress(null);
    probe.restart();
    onLaterChange(false);
  };
  const startOver = () => {
    setConfirming(false);
    setProgress(null);
    probe.restart();
    updateProfile(p => ({ ...p, settings: { ...p.settings, lights: { ...p.settings.lights, enabled: false } } }));
  };

  const choose = (id: string) => {
    setPicked(id || undefined);
    setProgress(null);
    probe.restart();
    if (id) updateProfile(p => ({ ...p, settings: { ...p.settings, lights: { ...p.settings.lights, outputId: id } } }));
  };

  // ─── text ───────────────────────────────────────────────────────────────────
  const outputLine = view === 'later' || view === 'done' ? null
    : view === 'waiting'
      ? <p className="small ob-lit-out">Plug your keyboard in and switch it on — we'll set up the lights as soon as it shows up.</p>
      : outs.length > 1
        ? (
          <div className="ob-lit-out ob-lit-pick">
            <label htmlFor={selectId} className="small">{view === 'choose' ? 'Which one is your keyboard?' : 'Lights go to'}</label>
            <select id={selectId} className="input" value={outputId ?? ''} onChange={e => choose(e.target.value)}>
              {!outputId && <option value="">Choose…</option>}
              {outs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
        )
        : output && <p className="small muted ob-lit-out">Using {output.name}.</p>;

  let status: JSX.Element;
  let actions: JSX.Element | null = null;
  const later_ = <button type="button" className="btn btn-ghost btn-sm" onClick={setUpLater}>Set up later</button>;
  switch (view) {
    case 'later':
      status = <p>No problem — we'll start with the guide on screen. You can set up the lit keys any time in Settings → Lit keys.</p>;
      actions = <button type="button" className="btn btn-sm" onClick={setUpNow}>Set them up now</button>;
      break;
    case 'done':
      status = (
        <p className="ob-lit-done">
          <span className="ob-detector-mark" aria-hidden="true">✓</span>
          <span><strong>Lit keys are on — channel {lights.channel}.</strong> They'll show you the keys to press, starting with your first loop.</span>
        </p>
      );
      actions = <button type="button" className="btn btn-ghost btn-sm" onClick={startOver}>Start over</button>;
      break;
    case 'waiting':
    case 'choose':
      status = <></>;
      actions = later_;
      break;
    case 'check':
      status = (
        <>
          <p className="small">Looks like a <strong>{preset?.label}</strong>. C, E and G should be lit on your keyboard now.</p>
          <p className="ob-lit-q">{chord.lit || chord.sent === 0 ? 'Did C, E and G light up?' : 'They went dark to be safe. Did C, E and G light up?'}</p>
        </>
      );
      actions = (
        <>
          <button type="button" className="btn btn-primary btn-sm" onClick={presetYes}>Yes, they lit up</button>
          <button type="button" className="btn btn-sm" onClick={presetNo}>No, they didn't</button>
          {!chord.lit && chord.sent > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={chord.again}>Light them again</button>}
          {later_}
        </>
      );
      break;
    case 'hint':
      status = <p className="small">{preset?.noLightHint} Then try again — or we can search every channel.</p>;
      actions = (
        <>
          <button type="button" className="btn btn-primary btn-sm" onClick={tryAgain}>Try again</button>
          <button type="button" className="btn btn-sm" onClick={search}>Search every channel</button>
          {later_}
        </>
      );
      break;
    case 'find':
      status = (
        <>
          <span className="chip chip-accent mono">Channel {probe.channel} of {PROBE_CHANNELS}</span>
          <p className="small">
            Middle C — the white key just left of the middle of your keyboard — stays lit until you answer.
            You might hear it too; that's fine.
          </p>
          <p className="ob-lit-q">{probe.lit || probe.sent === 0 ? 'Is middle C lit?' : 'It went dark to be safe. Was middle C lit?'}</p>
        </>
      );
      actions = (
        <>
          <button type="button" className="btn btn-primary btn-sm" onClick={channelYes}>Yes, it's lit</button>
          <button type="button" className="btn btn-sm" onClick={probe.next}>No — next channel</button>
          {!probe.lit && probe.sent > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={probe.again}>Light it again</button>}
          {later_}
        </>
      );
      break;
    case 'exhausted':
      status = (
        <>
          <p className="ob-lit-q">No luck on any channel this time.</p>
          <p className="small">
            That's not you — models differ, and some keyboards light their keys with their own messages instead of
            plain notes. The on-screen guide always works.
          </p>
        </>
      );
      actions = (
        <>
          <button type="button" className="btn btn-primary btn-sm" onClick={probe.restart}>Try again</button>
          <button type="button" className="btn btn-sm" onClick={setUpLater}>Set up later</button>
        </>
      );
      break;
  }

  return (
    <div
      className="ob-lit"
      ref={panelRef}
      onFocus={e => { lastFocus.current = e.target; }}
      onBlur={e => {
        // Focus moved out of the panel by the learner (not because the control went away).
        if (e.target.isConnected && !panelRef.current?.contains(e.relatedTarget)) lastFocus.current = null;
      }}
    >
      {outputLine}
      <div className="ob-lit-status" role="status" aria-live="polite" tabIndex={-1} ref={statusRef}>{ready && status}</div>
      {actions && <div className="ob-lit-actions" key={view}>{actions}</div>}
    </div>
  );
}
