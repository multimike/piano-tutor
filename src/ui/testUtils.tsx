/**
 * Test helpers for UI smoke tests (Vitest + @testing-library/react).
 *
 * Use from test files that start with `// @vitest-environment jsdom`:
 *
 *   const { services, profile, getByRole } = renderWithApp(<MyScreen />);
 *   pressKey(services, 60);          // C4 down
 *   pressKey(services, 60, false);   // C4 up
 *   const bytes = await readFixture('someone_you_loved_Db_level2.mid');  // prototype/out/*.mid
 *
 * Importing this module registers an `afterEach(cleanup)` (Vitest has no globals here, so
 * Testing Library's automatic cleanup would not run otherwise).
 */
import { act, cleanup, render, type RenderOptions, type RenderResult } from '@testing-library/react';
import { indexedDB as fakeIndexedDB, IDBKeyRange as FakeIDBKeyRange } from 'fake-indexeddb';
import type { ReactElement, ReactNode } from 'react';
import { afterEach } from 'vitest';
import { AudioEngine } from '../audio/audioEngine';
import type { Midi, Profile } from '../core/types';
import { MidiManager } from '../midi/midiIO';
import { RecordingStore } from '../profile/recordings';
import { MemoryStorage, ProfileStore } from '../profile/store';
import { AppProvider } from './AppContext';
import type { Services } from './services';

afterEach(() => {
  cleanup();
});

let dbCounter = 0;

/** Fresh, isolated services: in-memory profiles, virtual-only MIDI, silent audio, fake IndexedDB. */
export function createTestServices(): Services {
  dbCounter += 1;
  return {
    profiles: new ProfileStore(new MemoryStorage()),
    midi: new MidiManager(null),
    audio: new AudioEngine(),
    recordings: new RecordingStore(`test-${dbCounter}`, fakeIndexedDB, FakeIDBKeyRange),
    lights: null,
  };
}

export interface RenderWithAppOptions {
  services?: Services;
  /** Name of the profile created before rendering (default "Sam"). */
  profileName?: string;
  /** Create a profile and make it the last-used one before rendering (default true). */
  withProfile?: boolean;
  /** Extra Testing Library render options (wrapper is taken by the app provider). */
  renderOptions?: Omit<RenderOptions, 'wrapper'>;
}

export type RenderWithAppResult = RenderResult & { services: Services; profile: Profile | null };

/**
 * Render `ui` inside <AppProvider>. When `withProfile` (default), a profile is created and set as the
 * last profile BEFORE the provider mounts, so the app starts on 'home' with that profile selected.
 * The provider is a wrapper, so `rerender(newUi)` keeps the same app state.
 */
export function renderWithApp(ui: ReactElement, opts: RenderWithAppOptions = {}): RenderWithAppResult {
  const services = opts.services ?? createTestServices();
  let profile: Profile | null = null;
  if (opts.withProfile ?? true) {
    profile = services.profiles.create(opts.profileName ?? 'Sam', '🎹');
    services.profiles.setLastProfileId(profile.id);
  }
  const Wrapper = ({ children }: { children: ReactNode }) => <AppProvider services={services}>{children}</AppProvider>;
  const result = render(ui, { ...opts.renderOptions, wrapper: Wrapper });
  return { ...result, services, profile };
}

/** Inject a virtual note-on (or note-off with `on = false`) as if played on the computer keyboard. */
export function pressKey(services: Services, midi: Midi, on = true): void {
  act(() => {
    services.midi.inject({ type: on ? 'on' : 'off', midi, velocity: on ? 80 : 0, source: 'keyboard' });
  });
}

/** Press and release several notes together (a chord). */
export function playChord(services: Services, midis: Midi[]): void {
  for (const m of midis) pressKey(services, m, true);
  for (const m of midis) pressKey(services, m, false);
}

/** Let pending promises (MIDI init, store reads) settle inside act(). */
export async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  });
}

// node:fs without @types/node: import through a variable specifier and type it locally.
interface FsLike {
  readFileSync(path: string): Uint8Array;
}
const FS_MODULE = 'node:fs';

/**
 * Read a MIDI fixture from `prototype/out/` (works under jsdom, where `new URL(rel, import.meta.url)`
 * yields jsdom's URL that node:fs rejects — so a plain path string is built instead).
 */
export async function readFixture(name: string): Promise<Uint8Array> {
  const fs = (await import(/* @vite-ignore */ FS_MODULE)) as FsLike;
  const here = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));
  const root = here.replace(/\/src\/ui\/[^/]+$/, '');
  return fs.readFileSync(`${root}/prototype/out/${name}`);
}
