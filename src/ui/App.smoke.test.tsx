// @vitest-environment jsdom
/**
 * App-level smoke test: the whole app renders inside AppProvider, picks the right first screen, and
 * every screen can be reached and shows its heading without throwing.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { findSong } from '../core/curriculum';
import { App } from './App';
import { AppProvider, useApp } from './AppContext';
import type { Screen, Services } from './services';
import { createTestServices, settle } from './testUtils';

/** Captures navigate() so the test can jump to screens that have no header button. */
function NavProbe({ onReady }: { onReady: (nav: (s: Screen) => void) => void }): null {
  const { navigate } = useApp();
  onReady(navigate);
  return null;
}

async function renderApp(services: Services) {
  let nav: ((s: Screen) => void) | null = null;
  const utils = render(
    <AppProvider services={services}>
      <App />
      <NavProbe onReady={n => { nav = n; }} />
    </AppProvider>,
  );
  await settle();
  const go = async (s: Screen) => {
    if (!nav) throw new Error('navigate not captured');
    const n = nav;
    await act(async () => { n(s); });
    await settle();
  };
  return { ...utils, go };
}

function mainHeading(name: string | RegExp): HTMLElement {
  const main = document.querySelector('main');
  if (!main) throw new Error('no <main>');
  return within(main).getByRole('heading', { level: 1, name });
}

function songTitle(id: string): string {
  const song = findSong(id);
  if (!song) throw new Error(`unknown song ${id}`);
  return song.title;
}

describe('App smoke', () => {
  it('starts on Profiles when there is no profile', async () => {
    const services = createTestServices();
    await renderApp(services);
    expect(mainHeading('Welcome to Piano Tutor')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  });

  it('with a profile starts on Home and reaches every screen', async () => {
    const errors = vi.spyOn(console, 'error');
    const services = createTestServices();
    const profile = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(profile.id);
    const { go, unmount } = await renderApp(services);

    expect(mainHeading(/Sam/)).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Main' });

    // Header navigation.
    fireEvent.click(within(nav).getByRole('button', { name: 'Library' }));
    await settle();
    expect(mainHeading('Library')).toBeTruthy();

    fireEvent.click(within(nav).getByRole('button', { name: 'Path' }));
    await settle();
    expect(mainHeading('Your journey at the piano')).toBeTruthy();

    fireEvent.click(within(nav).getByRole('button', { name: 'Settings' }));
    await settle();
    expect(mainHeading('Settings')).toBeTruthy();

    fireEvent.click(within(nav).getByRole('button', { name: 'Home' }));
    await settle();
    expect(mainHeading(/Sam/)).toBeTruthy();

    // Screens with a song.
    for (const songId of ['prog-pop-axis', 'someone-you-loved-chords']) {
      await go({ name: 'practice', songId });
      expect(mainHeading(songTitle(songId))).toBeTruthy();
    }

    await go({ name: 'memory', songId: 'prog-pop-axis' });
    expect(mainHeading('Memory game')).toBeTruthy();

    await go({ name: 'colour', songId: 'prog-pop-axis' });
    expect(mainHeading(songTitle('prog-pop-axis'))).toBeTruthy();
    expect(screen.getByText('Colour lab')).toBeTruthy();

    await go({ name: 'onboarding' });
    expect(mainHeading('Connect your piano')).toBeTruthy();

    await go({ name: 'path' });
    expect(mainHeading('Your journey at the piano')).toBeTruthy();

    await go({ name: 'library' });
    expect(mainHeading('Library')).toBeTruthy();

    await go({ name: 'settings' });
    expect(mainHeading('Settings')).toBeTruthy();

    // The profile pill leads back to the profile picker.
    fireEvent.click(screen.getByRole('button', { name: /Sam — switch profile/ }));
    await settle();
    expect(mainHeading("Who's playing?")).toBeTruthy();

    unmount();
    // React reports render errors and act() warnings through console.error.
    const reactErrors = errors.mock.calls.filter(args => /Warning|Error|act\(/.test(String(args[0])));
    expect(reactErrors).toEqual([]);
    errors.mockRestore();
  });

  it('shows a friendly empty state for an unknown song', async () => {
    const services = createTestServices();
    const profile = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(profile.id);
    const { go } = await renderApp(services);
    await go({ name: 'practice', songId: 'no-such-song' });
    expect(screen.getByRole('heading', { name: "We couldn't find that song" })).toBeTruthy();
    await go({ name: 'memory', songId: 'no-such-song' });
    expect(screen.getByRole('heading', { name: "That song isn't here any more" })).toBeTruthy();
    await go({ name: 'colour', songId: 'no-such-song' });
    expect(screen.getByRole('heading', { name: "We couldn't find that song" })).toBeTruthy();
  });

  it('applies the backing volume to the backing bus (not master) and refreshMidi updates the status', async () => {
    const services = createTestServices();
    const profile = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(profile.id);
    services.profiles.update(profile.id, p => ({ ...p, settings: { ...p.settings, backingVolume: 0.35 } }));
    const backing = vi.spyOn(services.audio, 'setBackingVolume');
    const master = vi.spyOn(services.audio, 'setMasterVolume');
    let refresh: (() => Promise<{ ok: boolean }>) | null = null;
    function RefreshProbe(): null {
      refresh = useApp().refreshMidi;
      return null;
    }
    render(
      <AppProvider services={services}>
        <RefreshProbe />
      </AppProvider>,
    );
    await settle();
    expect(backing).toHaveBeenCalledWith(0.35);
    expect(master).not.toHaveBeenCalled();
    const init = vi.spyOn(services.midi, 'init');
    let res: { ok: boolean } | null = null;
    await act(async () => { res = await refresh!(); });
    expect(init).toHaveBeenCalled();
    expect(res).toMatchObject({ ok: false });
  });
});
