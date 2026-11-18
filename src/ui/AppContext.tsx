/**
 * App-wide state: services, current profile, navigation, MIDI status, toasts, lit-key driver lifecycle.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Midi, MidiPortInfo, Profile } from '../core/types';
import { MidiChannelLightDriver, resendDroppedOffs } from '../lights/drivers';
import { MidiManager } from '../midi/midiIO';
import type { Screen, Services } from './services';

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'warn';
}

export interface MidiStatus {
  supported: boolean;
  ok: boolean;
  /**
   * True while the first MIDI access request is still open — in Chrome that is until the person
   * answers the browser's permission prompt. Don't call MIDI unsupported/unavailable meanwhile.
   */
  pending?: boolean;
  error?: string;
  inputs: MidiPortInfo[];
  outputs: MidiPortInfo[];
}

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

/** Wait this long after a key release before re-lighting it (lets the keyboard's own LED-off land first). */
export const RELIGHT_DELAY_MS = 30;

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
  const [midiStatus, setMidiStatus] = useState<MidiStatus>(() => {
    const supported = MidiManager.isSupported();
    return { supported, ok: false, pending: supported, inputs: [], outputs: [] };
  });
  /** The running lit-key driver (also published as services.lights). */
  const lightsRef = useRef<MidiChannelLightDriver | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);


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

  // Re-render on every profile change, and warn once (app-wide) when saving stops working.
  useEffect(() => {
    let wasPersistent = profiles.persistent;
    return profiles.subscribe(() => {
      setVersion(v => v + 1);
      const now = profiles.persistent;
      if (wasPersistent && !now) toast("Your latest practice isn't being saved — open Who's playing? to export a copy.", 'warn');
      wasPersistent = now;
    });
  }, [profiles, toast]);

  // Once at startup: tidy up recordings of profiles deleted earlier (only when the profile list is complete).
  useEffect(() => {
    if (profiles.persistent && !profiles.recoveredFromCorruption) {
      void services.recordings.removeOrphans(profiles.list().map(p => p.id)).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const readMidiStatus = useCallback(async (): Promise<MidiStatus> => {
    const res = await midi.init();
    return {
      supported: res.ok || MidiManager.isSupported(), ok: res.ok, pending: false, error: res.error,
      inputs: midi.inputs(), outputs: midi.outputs(),
    };
  }, [midi]);

  const refreshMidi = useCallback(async (): Promise<MidiStatus> => {
    const next = await readMidiStatus();
    setMidiStatus(next);
    if (next.ok) lightsRef.current?.resync(); // e.g. access granted on a retry
    return next;
  }, [readMidiStatus]);

  // MIDI init + hot-plug "wake up".
  useEffect(() => {
    let cancelled = false;
    const refresh = () => setMidiStatus(s => ({ ...s, inputs: midi.inputs(), outputs: midi.outputs() }));
    void readMidiStatus().then(next => {
      if (cancelled) return;
      setMidiStatus(next);
      // Lights set up before MIDI access arrived couldn't reach the piano yet (mute included).
      lightsRef.current?.resync();
    });
    const off = midi.onDevicesChanged(connected => {
      // Lit keys turned off while the keyboard was unplugged (a lit-key check left mid-way): send
      // those turn-offs now it is back — before anything (resync, a check) lights it again.
      resendDroppedOffs(midi);
      refresh();
      // A piano switched on / re-plugged forgets its light-channel mute and lit keys.
      if (connected.length) lightsRef.current?.resync();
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
    lightsRef.current = driver;
    return () => {
      driver.clear();
      driver.dispose();
      if (services.lights === driver) services.lights = null;
      if (lightsRef.current === driver) lightsRef.current = null;
    };
  }, [lightsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lit keyboards (e.g. Casio LK-280) switch a key's light off when the player lets go of it, even if
  // the app has it lit. After a key is released on a MIDI keyboard, re-light it if it should still be
  // lit. Releases are batched (a released chord → one short burst of messages).
  useEffect(() => {
    const pending = new Set<number>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = midi.onNote(e => {
      if (e.type !== 'off' || e.source !== 'midi' || !lightsRef.current) return;
      pending.add(e.midi);
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        const keys = [...pending];
        pending.clear();
        lightsRef.current?.relight(keys);
      }, RELIGHT_DELAY_MS);
    });
    return () => { off(); if (timer !== null) clearTimeout(timer); };
  }, [midi]);

  // React cleanups don't run when the tab closes or reloads: leave the piano dark and its light
  // channel audible again. release() keeps the driver's frame, so a back/forward-cache restore
  // re-mutes and re-lights the keys the screen showed (resync) without waiting for its next frame.
  useEffect(() => {
    const onHide = () => lightsRef.current?.release();
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) lightsRef.current?.resync(); };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);

  // Backing level from settings (the master gain — notes the app plays back to you — stays put).
  useEffect(() => {
    if (profile) services.audio.setBackingVolume(profile.settings.backingVolume);
  }, [services.audio, profile?.settings.backingVolume]); // eslint-disable-line react-hooks/exhaustive-deps

  // Piano sound from settings: the recorded grand unless the learner chose the classic synth.
  useEffect(() => {
    services.audio.setPianoSound(profile?.settings.pianoSound ?? 'recorded');
  }, [services.audio, profile?.settings.pianoSound]); // eslint-disable-line react-hooks/exhaustive-deps

  // Monitor virtual input (and optionally MIDI) through the synth when enabled. The sustain pedal
  // works like on a piano: keys released while it is down keep sounding until it comes up.
  useEffect(() => {
    const audio = services.audio;
    let pedal = midi.isSustainDown();
    const ringing = new Set<Midi>();
    const offNote = midi.onNote(e => {
      const monitor = e.source !== 'midi' || profile?.settings.monitorInput;
      if (!monitor) return;
      if (e.type === 'on') {
        ringing.delete(e.midi); // re-strike: the synth restarts the note
        audio.noteOn(e.midi, e.velocity);
      } else if (pedal) {
        ringing.add(e.midi);
      } else {
        audio.noteOff(e.midi);
      }
    });
    const releaseRinging = () => {
      for (const m of ringing) audio.noteOff(m);
      ringing.clear();
    };
    const offSustain = midi.onSustain(down => {
      pedal = down;
      if (!down) releaseRinging();
    });
    return () => { offNote(); offSustain(); releaseRinging(); };
  }, [midi, services.audio, profile?.settings.monitorInput]); // eslint-disable-line react-hooks/exhaustive-deps

  // Remember on the profile that a real sustain pedal has been seen (the first CC64 from a MIDI input):
  // the Pedal control then stops explaining the virtual pedal. Written once per profile.
  useEffect(() => {
    if (!profileId) return;
    const mark = () => {
      if (profiles.get(profileId)?.settings.pedalSeen) return;
      profiles.update(profileId, p => ({ ...p, settings: { ...p.settings, pedalSeen: true } }));
    };
    if (midi.realPedalSeen()) mark();
    return midi.onRealPedal(mark);
  }, [midi, profileId, profiles]);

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
