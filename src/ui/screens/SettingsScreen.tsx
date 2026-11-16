/**
 * Settings: MIDI devices, piano sound (recorded grand / classic synth), keyboard range, practice
 * defaults, lit keys (channel wizard + test), computer-keyboard map and profile backup. Every change is saved immediately (no Save button).
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { AudioEngine } from '../../audio/audioEngine';
import type { PianoSampleStatus } from '../../audio/pianoSamples';
import type { LightConfig, MidiPortInfo, PianoSound, ProfileSettings } from '../../core/types';
import { MidiChannelLightDriver } from '../../lights/drivers';
import { GUIDE_LEVELS } from '../../lights/guide';
import { exportProfileBackup } from '../../profile/backup';
import { useApp, useProfile } from '../AppContext';
import { Segmented } from '../components/common';
import { PianoKeyboard } from '../components/PianoKeyboard';
import { ChannelWizard } from './settings/ChannelWizard';
import { Section, SettingRow, SwitchRow } from './settings/controls';
import { KeyMap } from './settings/KeyMap';
import { downloadTextFile } from './profiles/profileFiles';
import {
  CHANNELS, describeRange, exportFileName, KEYBOARD_PRESETS, LIGHT_DEVICE_PRESETS, matchLightDevice,
  matchPreset, MIN_SPAN, noteOptions, RANGE_MAX, RANGE_MIN, SESSION_LENGTHS, suggestLightDevice, TEST_CHORD, TEST_LIGHTS_MS,
} from './settings/presets';
import './settings/SettingsScreen.css';

interface Ports { ok: boolean; pending?: boolean; error?: string; inputs: MidiPortInfo[]; outputs: MidiPortInfo[] }

const ALL_INPUTS = '';
const NO_OUTPUT = '';

export function SettingsScreen(): JSX.Element {
  const { services, midiStatus, refreshMidi, updateProfile, navigate, toast } = useApp();
  const profile = useProfile();
  const s = profile.settings;
  const lights = s.lights;
  const ids = {
    input: useId(), output: useId(), lo: useId(), hi: useId(), vol: useId(), lightOut: useId(), channel: useId(), device: useId(),
    sizeLabel: useId(), litRangeLabel: useId(), lengthLabel: useId(), pianoSoundLabel: useId(),
  };

  // ─── saving ────────────────────────────────────────────────────────────────
  const setSettings = (patch: Partial<ProfileSettings>) =>
    updateProfile(p => ({ ...p, settings: { ...p.settings, ...patch } }));
  const setLights = (patch: Partial<LightConfig>) =>
    updateProfile(p => ({ ...p, settings: { ...p.settings, lights: { ...p.settings.lights, ...patch } } }));

  // ─── MIDI ports (from the app context; "Refresh" re-scans through it so the header follows) ────
  const [refreshing, setRefreshing] = useState(false);
  const [midiNote, setMidiNote] = useState('');
  const ports: Ports = midiStatus;

  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const refresh = async () => {
    setRefreshing(true);
    const res = await refreshMidi();
    if (!mounted.current) return;
    setRefreshing(false);
    setMidiNote(res.ok
      ? `Looked again — ${plural(res.inputs.length, 'input')} and ${plural(res.outputs.length, 'output')} found.`
      : 'Looked again — still no MIDI access.');
  };

  const selectedInput = ports.inputs.find(i => i.id === s.midiInputId);
  const statusText = ports.pending
    ? 'Looking for your piano… If the browser asks to allow MIDI devices, choose Allow.'
    : !ports.ok
    ? (ports.error ?? 'Web MIDI isn\'t available here. The computer keyboard always works.')
    : ports.inputs.length === 0
      ? 'No piano found yet. Plug it in over USB — the app wakes up by itself when it appears.'
      : selectedInput
        ? `Listening to ${selectedInput.name}.`
        : s.midiInputId
          ? `Your saved piano isn't connected — listening to everything for now (${ports.inputs.map(i => i.name).join(', ')}).`
          : `Listening to ${ports.inputs.length === 1 ? ports.inputs[0].name : `all ${ports.inputs.length} inputs`}.`;
  const statusKind = ports.pending ? 'idle' : !ports.ok ? 'warn' : ports.inputs.length ? 'good' : 'idle';

  const changeOutput = (id: string) => {
    const next = id || undefined;
    // Lit keys follow the main output until they're set separately.
    const followLights = lights.outputId === undefined || lights.outputId === s.midiOutputId;
    updateProfile(p => ({
      ...p,
      settings: {
        ...p.settings,
        midiOutputId: next,
        lights: followLights ? { ...p.settings.lights, outputId: next } : p.settings.lights,
      },
    }));
  };

  // ─── keyboard range ─────────────────────────────────────────────────────────
  const sizePreset = matchPreset(s.keyboardLowest, s.keyboardHighest);
  const setRange = (lowest: number, highest: number) => setSettings({ keyboardLowest: lowest, keyboardHighest: highest });

  // ─── lit keys: test + wizard ────────────────────────────────────────────────
  const [wizardOpen, setWizardOpen] = useState(false);
  const [lightNote, setLightNote] = useState('');
  const [testing, setTesting] = useState(false);
  const testRef = useRef<{ driver: MidiChannelLightDriver; timer: ReturnType<typeof setTimeout> } | null>(null);

  const stopTest = () => {
    const t = testRef.current;
    if (!t) return;
    clearTimeout(t.timer);
    t.driver.clear();
    t.driver.dispose();
    testRef.current = null;
  };

  // Unmount: stop any test flash and leave the keyboard dark.
  useEffect(() => () => {
    stopTest();
    services.lights?.clear();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lightsOutput = lights.outputId;
  const lightsOutputName = portName(ports.outputs, lightsOutput);
  /** Messages to a saved-but-unplugged output go nowhere: don't flash or probe into the void. */
  const lightsOutputConnected = !!lightsOutput && ports.outputs.some(p => p.id === lightsOutput);

  const testLights = () => {
    if (!lightsOutput || !lightsOutputConnected) return;
    stopTest();
    services.lights?.clear();
    // When the app's own driver is running it already mutes this channel; don't mute/unmute twice.
    const appDriverMutes = lights.enabled;
    const driver = new MidiChannelLightDriver(services.midi, {
      ...lights, enabled: true, outputId: lightsOutput, muteChannel: lights.muteChannel && !appDriverMutes,
    });
    driver.render({ now: TEST_CHORD, next: [], colour: [], safe: [], flash: [] });
    const timer = setTimeout(() => {
      stopTest();
      if (!mounted.current) return;
      setTesting(false);
      setLightNote(`Did C, E and G light up? If not, try "Find my channel".`);
    }, TEST_LIGHTS_MS);
    testRef.current = { driver, timer };
    setTesting(true);
    setLightNote(`Lighting a C major chord on channel ${lights.channel}…`);
  };

  const openWizard = () => {
    stopTest();
    setTesting(false);
    services.lights?.clear();
    setWizardOpen(true);
  };

  const onFound = (channel: number) => {
    setWizardOpen(false);
    setLights({ channel, enabled: true, outputId: lightsOutput });
    setLightNote(`Found it — channel ${channel}. Lit keys are on.`);
    toast(`💡 Lit keys found on channel ${channel}`, 'success');
  };

  // ─── known lit-key keyboards (e.g. Casio LK-280) ───────────────────────────
  const device = matchLightDevice(lights);
  const suggested = device ? undefined : suggestLightDevice(ports.outputs.map(o => o.name));
  const applyDevice = (id: string) => {
    const d = LIGHT_DEVICE_PRESETS.find(x => x.id === id);
    if (!d) return;
    const out = lightsOutput ?? ports.outputs.find(o => d.outputPattern.test(o.name))?.id;
    setLights({ channel: d.channel, muteChannel: d.muteChannel, lowest: d.lowest, highest: d.highest, outputId: out, enabled: !!out });
    setLightNote(out ? `Set up for ${d.label} — press "Test lights" to check.` : `Set up for ${d.label}. Plug it in and choose it as the output.`);
  };

  const litPreset = matchPreset(lights.lowest, lights.highest);
  const litMatchesMain = lights.lowest === s.keyboardLowest && lights.highest === s.keyboardHighest;
  const litRangeValue = litPreset?.id ?? (litMatchesMain ? 'main' : '');

  // ─── profile export ─────────────────────────────────────────────────────────
  const exportProfile = async () => {
    try {
      // Same file as "Who's playing?" exports: the profile plus its recordings ("Day 1 vs today").
      const backup = await exportProfileBackup(services.profiles, services.recordings, profile.id);
      if (!downloadTextFile(exportFileName(profile.name), backup.json)) {
        toast('This browser could not save the file. Try Chrome, Edge or Firefox.', 'warn');
      } else if (!backup.recordingsIncluded) {
        toast(`Saved a backup of ${profile.name}. The recordings couldn't be read just now, so this file has progress only — try again in a moment to include them.`, 'warn');
      } else {
        const recs = backup.recordingCount === 0 ? '' : ` (with ${backup.recordingCount} recording${backup.recordingCount === 1 ? '' : 's'})`;
        toast(`Saved a backup of ${profile.name}${recs} — keep the file somewhere safe.`, 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not export this profile.', 'warn');
    }
  };

  const volumePct = Math.round(s.backingVolume * 100);

  // ─── piano sound ─────────────────────────────────────────────────────────────
  const pianoSound: PianoSound = s.pianoSound ?? 'recorded';
  const sampleStatus = usePianoSampleStatus(services.audio);
  const setPianoSound = (sound: PianoSound) => {
    services.audio.setPianoSound(sound);
    setSettings({ pianoSound: sound });
  };

  return (
    <div className="st">
      <header className="st-head">
        <h1>Settings</h1>
        <p className="muted">Changes save as you go — nothing to confirm.</p>
      </header>

      {/* ─── MIDI ───────────────────────────────────────────────────────── */}
      <Section id="st-midi" title="Piano connection" intro="Your piano talks to the app over USB MIDI.">
        <div className={`st-status st-status-${statusKind}`} role="status" aria-live="polite">
          <span className="st-status-dot" aria-hidden="true" />
          <span>{statusText}</span>
        </div>
        <SettingRow label="Listen to" htmlFor={ids.input} hint="Pick your piano, or listen to everything that's plugged in.">
          <select
            id={ids.input}
            className="input st-select"
            value={s.midiInputId ?? ALL_INPUTS}
            onChange={e => setSettings({ midiInputId: e.target.value || undefined })}
          >
            <option value={ALL_INPUTS}>All inputs</option>
            {withSaved(ports.inputs, s.midiInputId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </SettingRow>
        <SettingRow label="Send to" htmlFor={ids.output} hint="Where the app sends lit-key messages (usually your piano).">
          <select id={ids.output} className="input st-select" value={s.midiOutputId ?? NO_OUTPUT} onChange={e => changeOutput(e.target.value)}>
            <option value={NO_OUTPUT}>Nothing</option>
            {withSaved(ports.outputs, s.midiOutputId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </SettingRow>
        <div className="row st-actions">
          <button type="button" className="btn btn-sm" onClick={() => { void refresh(); }} disabled={refreshing}>
            {refreshing ? 'Looking…' : 'Refresh devices'}
          </button>
          <span className="muted small" aria-live="polite">{midiNote}</span>
        </div>
        <SwitchRow
          label="Hear notes through the app"
          checked={s.monitorInput}
          onChange={on => setSettings({ monitorInput: on })}
          hint="Turn on for keyboards without speakers (or with the volume down). Leave off if your piano makes its own sound — otherwise you'll hear every note twice."
        />
      </Section>

      {/* ─── Sound ──────────────────────────────────────────────────────── */}
      <Section id="st-sound" title="Sound" intro="The piano the app plays — when it plays for you, plays back, or sounds your notes.">
        <SettingRow label="Piano sound" labelId={ids.pianoSoundLabel} hint={<span className="st-piano-status" aria-live="polite">{pianoSound === 'recorded' ? PIANO_STATUS_TEXT[sampleStatus] : 'The app\'s own built-in piano sound.'}</span>}>
          <Segmented<PianoSound>
            ariaLabel="Piano sound"
            value={pianoSound}
            options={[
              { value: 'recorded', label: 'Grand piano (recorded)' },
              { value: 'synth', label: 'Classic synth' },
            ]}
            onChange={setPianoSound}
          />
        </SettingRow>
        <p className="small muted st-credit">Piano samples: Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0), via Tone.js.</p>
      </Section>

      {/* ─── Keyboard ───────────────────────────────────────────────────── */}
      <Section id="st-keys" title="Your keyboard" intro="So the on-screen keyboard matches the one in front of you.">
        <SettingRow label="Size" labelId={ids.sizeLabel} hint={describeRange(s.keyboardLowest, s.keyboardHighest)}>
          <Segmented<string>
            ariaLabel="Keyboard size"
            value={sizePreset?.id ?? 'custom'}
            options={KEYBOARD_PRESETS.map(p => ({ value: p.id, label: p.label, title: describeRange(p.lowest, p.highest) }))}
            onChange={id => {
              const p = KEYBOARD_PRESETS.find(x => x.id === id);
              if (p) setRange(p.lowest, p.highest);
            }}
          />
        </SettingRow>
        <div className="st-range">
          <div className="field">
            <label htmlFor={ids.lo}>Lowest key</label>
            <select
              id={ids.lo}
              className="input"
              value={s.keyboardLowest}
              onChange={e => setRange(Number(e.target.value), s.keyboardHighest)}
            >
              {noteOptions(RANGE_MIN, s.keyboardHighest - MIN_SPAN, s.keyboardLowest).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor={ids.hi}>Highest key</label>
            <select
              id={ids.hi}
              className="input"
              value={s.keyboardHighest}
              onChange={e => setRange(s.keyboardLowest, Number(e.target.value))}
            >
              {noteOptions(s.keyboardLowest + MIN_SPAN, RANGE_MAX, s.keyboardHighest).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          {!sizePreset && <span className="chip chip-teal st-range-chip">Custom range</span>}
        </div>
        <div className="st-preview" aria-hidden="true">
          <PianoKeyboard lowest={s.keyboardLowest} highest={s.keyboardHighest} held={[]} labels="c" ariaLabel="Keyboard range preview" />
        </div>
      </Section>

      {/* ─── Practice ───────────────────────────────────────────────────── */}
      <Section id="st-practice" title="Practice" intro="Defaults for every session. You can still change them while you play.">
        <SettingRow label="Backing volume" htmlFor={ids.vol} hint="Drums, bass and the parts the app plays for you.">
          <div className="st-slider">
            <input
              id={ids.vol}
              type="range"
              min={0}
              max={100}
              step={5}
              value={volumePct}
              aria-valuetext={`${volumePct}%`}
              onChange={e => {
                const v = Number(e.target.value) / 100;
                services.audio.setBackingVolume(v);
                setSettings({ backingVolume: v });
              }}
            />
            <span className="mono st-slider-value">{volumePct}%</span>
          </div>
        </SettingRow>
        <SettingRow label="Session length" labelId={ids.lengthLabel} hint="Short and often beats long and rare.">
          <Segmented<number>
            ariaLabel="Session length"
            value={s.sessionMinutes}
            options={SESSION_LENGTHS.map(m => ({ value: m, label: `${m} min` }))}
            onChange={m => setSettings({ sessionMinutes: m })}
          />
        </SettingRow>
        <fieldset className="st-guide">
          <legend className="st-row-label">Starting guide level</legend>
          <p className="st-row-hint">How much the lights help on a new song. The app fades them as you get comfortable.</p>
          <div className="st-guide-list">
            {GUIDE_LEVELS.map(g => (
              <label key={g.level} className={`st-guide-opt${s.defaultGuideLevel === g.level ? ' is-on' : ''}`}>
                <input
                  type="radio"
                  name="st-guide-level"
                  value={g.level}
                  checked={s.defaultGuideLevel === g.level}
                  onChange={() => setSettings({ defaultGuideLevel: g.level })}
                />
                <span className="st-guide-text">
                  <span className="st-guide-name">{g.name}</span>
                  <span className="st-guide-desc">{g.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      {/* ─── Lit keys ───────────────────────────────────────────────────── */}
      <Section
        id="st-lights"
        title="Lit keys"
        intro={<>Some keyboards can light their own keys to show you what to play. Models differ — many light up when they receive notes on one MIDI channel, others use their own (proprietary) messages the app can't drive yet. The on-screen guide always works.</>}
      >
        {suggested && (
          <div className="card-flat row-between st-device-suggest">
            <span>Looks like a <strong>{suggested.label}</strong> is connected.</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => applyDevice(suggested.id)}>Set it up</button>
          </div>
        )}
        <SettingRow label="Keyboard model" htmlFor={ids.device} hint={device?.help ?? 'Pick yours if it is listed — otherwise choose the channel below.'}>
          <select
            id={ids.device}
            className="input st-select"
            value={device?.id ?? ''}
            onChange={e => applyDevice(e.target.value)}
          >
            <option value="">Other / not listed</option>
            {LIGHT_DEVICE_PRESETS.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </SettingRow>
        <SwitchRow
          label="Use lit keys"
          checked={lights.enabled}
          onChange={on => setLights({ enabled: on })}
          hint={lights.enabled && !lightsOutput ? 'Choose an output below so the app knows where to send the lights.' : undefined}
        />
        <SettingRow label="Output" htmlFor={ids.lightOut}>
          <select
            id={ids.lightOut}
            className="input st-select"
            value={lightsOutput ?? NO_OUTPUT}
            onChange={e => setLights({ outputId: e.target.value || undefined })}
          >
            <option value={NO_OUTPUT}>Choose an output…</option>
            {withSaved(ports.outputs, lightsOutput).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </SettingRow>
        <SettingRow label="Channel" htmlFor={ids.channel} hint="Not sure? Let the wizard find it.">
          <div className="row st-channel">
            <select id={ids.channel} className="input" value={lights.channel} onChange={e => setLights({ channel: Number(e.target.value) })}>
              {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <button type="button" className="btn btn-sm" onClick={openWizard} disabled={!lightsOutputConnected}>Find my channel</button>
          </div>
        </SettingRow>
        <SwitchRow
          label="Keep lit notes silent"
          checked={lights.muteChannel}
          onChange={on => setLights({ muteChannel: on })}
          hint="Turns the light channel's volume down, so the keyboard shows the lit notes without also playing them."
        />
        <SettingRow label="Lit keyboard size" labelId={ids.litRangeLabel} hint={describeRange(lights.lowest, lights.highest)}>
          <Segmented<string>
            ariaLabel="Lit keyboard size"
            value={litRangeValue}
            options={[
              { value: 'main', label: 'Same as mine', title: describeRange(s.keyboardLowest, s.keyboardHighest) },
              ...KEYBOARD_PRESETS.map(p => ({ value: p.id, label: p.label.replace(' keys', ''), title: describeRange(p.lowest, p.highest) })),
            ]}
            onChange={id => {
              if (id === 'main') { setLights({ lowest: s.keyboardLowest, highest: s.keyboardHighest }); return; }
              const p = KEYBOARD_PRESETS.find(x => x.id === id);
              if (p) setLights({ lowest: p.lowest, highest: p.highest });
            }}
          />
        </SettingRow>
        <div className="st-lights-test">
          <button type="button" className="btn btn-primary" onClick={testLights} disabled={!lightsOutputConnected || testing}>
            <span aria-hidden="true">💡</span> Test lights
          </button>
          <p className="small st-lights-note" aria-live="polite">
            {lightsOutput && !lightsOutputConnected
              ? 'Your lights output isn\'t connected right now. Plug the keyboard in and switch it on — it shows up here by itself, then you can test and find the channel.'
              : lightNote || (lightsOutput ? 'Lights a C major chord for a moment — works before you switch lit keys on.' : 'Choose an output to test the lights.')}
          </p>
        </div>
      </Section>

      {/* ─── Computer keyboard ──────────────────────────────────────────── */}
      <Section id="st-qwerty" title="Computer keyboard" intro="No piano nearby? Play on your computer keys — try it here.">
        <KeyMap />
      </Section>

      {/* ─── Profile ────────────────────────────────────────────────────── */}
      <Section id="st-profile" title="Profile" intro="Your progress lives on this computer. A backup file keeps it safe or moves it to another one.">
        <div className="st-profile">
          <span className="st-avatar" style={{ ['--st-avatar' as string]: profile.color }} aria-hidden="true">{profile.avatar}</span>
          <div className="st-profile-name">
            <strong>{profile.name}</strong>
            <span className="muted small">Playing since {formatDate(profile.createdAt)}</span>
          </div>
          <div className="row st-profile-actions">
            <button type="button" className="btn btn-sm" onClick={() => { void exportProfile(); }}>Export backup (JSON)</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate({ name: 'profiles' })}>Switch profile</button>
          </div>
        </div>
      </Section>

      {wizardOpen && lightsOutput && (
        <ChannelWizard
          midi={services.midi}
          outputId={lightsOutput}
          outputName={lightsOutputName}
          connected={lightsOutputConnected}
          onFound={onFound}
          onClose={() => setWizardOpen(false)}
        />
      )}
    </div>
  );
}

// ─── helpers ───────────────────────────────────────────────────────────────────

/** The recorded piano's loading state, one short line each. */
export const PIANO_STATUS_TEXT: Record<PianoSampleStatus, string> = {
  idle: 'Loads the first time the app plays a sound (about 1 MB, once).',
  loading: 'Loading the grand piano…',
  ready: 'Ready.',
  partial: 'Ready — a few notes couldn\'t be loaded and use the built-in sound.',
  failed: 'Couldn\'t load the recorded piano — using the built-in sound.',
};

/** The audio engine's piano-sample status, re-rendering when it changes. */
function usePianoSampleStatus(audio: AudioEngine): PianoSampleStatus {
  const subscribe = useCallback((cb: () => void) => audio.onPianoSampleStatus(cb), [audio]);
  return useSyncExternalStore(
    subscribe,
    () => audio.pianoSampleStatus(),
    () => audio.pianoSampleStatus(),
  );
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Connected ports, plus the saved one (marked) if it's currently unplugged — so the select keeps showing it. */
function withSaved(list: MidiPortInfo[], savedId: string | undefined): MidiPortInfo[] {
  if (!savedId || list.some(p => p.id === savedId)) return list;
  return [...list, { id: savedId, name: 'Saved device (not connected)' }];
}

function portName(list: MidiPortInfo[], id: string | undefined): string {
  if (!id) return 'no output';
  return list.find(p => p.id === id)?.name ?? 'your saved device';
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'a while ago';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}
