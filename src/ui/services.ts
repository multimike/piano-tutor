/**
 * App-wide singleton services (created once in main.tsx, provided through AppContext).
 */
import type { AudioEngine } from '../audio/audioEngine';
import type { LightDriver } from '../lights/drivers';
import type { MidiManager } from '../midi/midiIO';
import type { RecordingStore } from '../profile/recordings';
import type { ProfileStore } from '../profile/store';

export interface Services {
  midi: MidiManager;
  audio: AudioEngine;
  profiles: ProfileStore;
  recordings: RecordingStore;
  /** Current lit-key driver (null when disabled). Recreated when settings change. */
  lights: LightDriver | null;
}

export type Screen =
  | { name: 'profiles' }
  | { name: 'onboarding' }
  | { name: 'home' }
  | { name: 'practice'; songId: string; styleId?: string; level?: number }
  | { name: 'memory'; songId: string }
  | { name: 'colour'; songId: string }
  | { name: 'library' }
  | { name: 'path' }
  | { name: 'settings' };
