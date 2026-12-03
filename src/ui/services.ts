/**
 * App-wide singleton services (created once in main.tsx, provided through AppContext).
 */
import type { AudioEngine } from '../audio/audioEngine';
import type { KeyName } from '../core/types';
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

/** The course lesson step that launched a memory, colour or practice screen (for its task banner and "Back to lesson"). */
export interface LessonLink { courseId: string; lessonId: string; stepId: string }

export type Screen =
  | { name: 'profiles' }
  | { name: 'onboarding' }
  | { name: 'home' }
  | { name: 'jam'; progressionId?: string; key?: KeyName; styleId?: string }
  | { name: 'practice'; songId: string; styleId?: string; level?: number; playLevel?: 1 | 2 | 3 | 4; lesson?: LessonLink }
  | { name: 'memory'; songId: string; lesson?: LessonLink }
  | { name: 'colour'; songId: string; lesson?: LessonLink }
  | { name: 'library' }
  | { name: 'settings' }
  | { name: 'courses' }
  | { name: 'course'; courseId: string }
  | { name: 'lesson'; courseId: string; lessonId: string; stepId?: string; run?: number }
  | { name: 'check'; courseId: string; unitId?: string; lessonId?: string }   // exactly one of unitId / lessonId
  | { name: 'recap'; courseId?: string };
