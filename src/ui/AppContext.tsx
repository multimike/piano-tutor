/**
 * App-wide state: services, current profile, navigation, MIDI status, toasts, lit-key driver lifecycle.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MidiPortInfo, Profile } from '../core/types';
import { MidiChannelLightDriver } from '../lights/drivers';
import { MidiManager } from '../midi/midiIO';
import type { Screen, Services } from './services';

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'warn';
}

export interface MidiStatus { supported: boolean; ok: boolean; error?: string; inputs: MidiPortInfo[]; outputs: MidiPortInfo[] }

export interface AppState {
  services: Services;
  profile: Profile | null;
  screen: Screen;
  navigate(screen: Screen): void;
  back(): void;
  selectProfile(id: string | null): void;
  /** Immutable profile update helper for the current profile. */
  updateProfile(fn: (p: Profile) => Profile): void;
  midiStatus: MidiStatus;
  /** Re-request MIDI access (retries after a denial) and re-scan ports; updates `midiStatus`. */
  refreshMidi(): Promise<MidiStatus>;
  /** Ensure audio is unlocked (call from a click handler). */
  unlockAudio(): Promise<void>;
  toasts: Toast[];
  toast(message: string, kind?: Toast['kind']): void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside <AppProvider>');
  return v;
}

/** Convenience: the current profile (throws if none — only use on screens behind a profile). */
export function useProfile(): Profile {
  const { profile } = useApp();
  if (!profile) throw new Error('No profile selected');
  return profile;
}

export function AppProvider({ services, children }: { services: Services; children: ReactNode }) {
  const { profiles, midi } = services;
  const [version, setVersion] = useState(0);
  const [profileId, setProfileId] = useState<string | null>(() => {
    const last = profiles.lastProfileId();
    return last && profiles.get(last) ? last : null;
  });
  const [history, setHistory] = useState<Screen[]>(() => [profileId ? { name: 'home' } : { name: 'profiles' }]);
  const [midiStatus, setMidiStatus] = useState<MidiStatus>({
    supported: false, ok: false, inputs: [], outputs: [],
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  useEffect(() => profiles.subscribe(() => setVersion(v => v + 1)), [profiles]);

  const profile = useMemo(
    () => (profileId ? profiles.get(profileId) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profileId, profiles, version],
  );

  const toast = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = ++toastId.current;
    setToasts(t => [...t, { id, message, kind }]);
    window.setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4500);
  }, []);

  const readMidiStatus = useCallback(async (): Promise<MidiStatus> => {
    const res = await midi.init();
    return { supported: res.ok || MidiManager.isSupported(), ok: res.ok, error: res.error, inputs: midi.inputs(), outputs: midi.outputs() };
  }, [midi]);

  const refreshMidi = useCallback(async (): Promise<MidiStatus> => {
    const next = await readMidiStatus();
    setMidiStatus(next);
    return next;
  }, [readMidiStatus]);

  // MIDI init + hot-plug "wake up".
  useEffect(() => {
    let cancelled = false;
    const refresh = () => setMidiStatus(s => ({ ...s, inputs: midi.inputs(), outputs: midi.outputs() }));
    void readMidiStatus().then(next => {
      if (!cancelled) setMidiStatus(next);
    });
    const off = midi.onDevicesChanged(connected => {
      refresh();
      if (connected.length) toast(`🎹 ${connected[0].name} connected — ready when you are!`, 'success');
    });
    const detachKeys = midi.attachComputerKeyboard(window);
    return () => { cancelled = true; off(); detachKeys(); };
  }, [midi, readMidiStatus, toast]);

  // Apply MIDI device selection from the profile.
  useEffect(() => {
    if (!profile) return;
    midi.selectInput(profile.settings.midiInputId ?? null);
    midi.selectOutput(profile.settings.midiOutputId ?? null);
  }, [midi, profile?.settings.midiInputId, profile?.settings.midiOutputId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lit-key driver lifecycle (recreated when light config changes).
  const lightsKey = profile ? JSON.stringify(profile.settings.lights) : '';
  useEffect(() => {
    const cfg = profile?.settings.lights;
    if (!cfg || !cfg.enabled || !cfg.outputId) { services.lights = null; return; }
    const driver = new MidiChannelLightDriver(midi, cfg);
    services.lights = driver;
    return () => { driver.clear(); driver.dispose(); if (services.lights === driver) services.lights = null; };
  }, [lightsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Backing level from settings (the master gain — notes the app plays back to you — stays put).
  useEffect(() => {
    if (profile) services.audio.setBackingVolume(profile.settings.backingVolume);
  }, [services.audio, profile?.settings.backingVolume]); // eslint-disable-line react-hooks/exhaustive-deps

  // Monitor virtual input (and optionally MIDI) through the synth when enabled.
  useEffect(() => {
    return midi.onNote(e => {
      const monitor = e.source !== 'midi' || profile?.settings.monitorInput;
      if (!monitor) return;
      if (e.type === 'on') services.audio.noteOn(e.midi, e.velocity);
      else services.audio.noteOff(e.midi);
    });
  }, [midi, services.audio, profile?.settings.monitorInput]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigate = useCallback((s: Screen) => setHistory(h => [...h.slice(-30), s]), []);
  const back = useCallback(() => setHistory(h => (h.length > 1 ? h.slice(0, -1) : h)), []);

  const selectProfile = useCallback((id: string | null) => {
    profiles.setLastProfileId(id);
    setProfileId(id);
    setHistory([id ? { name: 'home' } : { name: 'profiles' }]);
  }, [profiles]);

  const updateProfile = useCallback((fn: (p: Profile) => Profile) => {
    if (profileId) profiles.update(profileId, fn);
  }, [profileId, profiles]);

  const unlockAudio = useCallback(() => services.audio.resume().catch(() => undefined), [services.audio]);

  const value: AppState = {
    services, profile, screen: history[history.length - 1], navigate, back, selectProfile, updateProfile,
    midiStatus, refreshMidi, unlockAudio, toasts, toast,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
