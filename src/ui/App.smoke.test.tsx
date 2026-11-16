// @vitest-environment jsdom
/**
 * App-level smoke test: the whole app renders inside AppProvider, picks the right first screen, and
 * every screen can be reached and shows its heading without throwing.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { findSong } from '../core/curriculum';
import { CATALOG } from '../courses/registry';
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

// Courses come from a small fixture so the smoke test does not depend on the real (growing) content.
vi.mock('../courses/registry', async () => (await import('./screens/courses/testCourses')).testRegistry());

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
  it('a new screen starts at the top of the page with focus on its h1', async () => {
    const services = createTestServices();
    const p = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(p.id);
    const { go } = await renderApp(services);
    // jsdom does not scroll: stand in a scrollTop that remembers what was set.
    const page = document.scrollingElement ?? document.documentElement;
    let top = 0;
    Object.defineProperty(page, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => { top = v; } });
    top = 1630;
    await go({ name: 'courses' });
    expect(top).toBe(0);
    expect(document.activeElement).toBe(document.querySelector('main h1'));
    top = 900;
    await go({ name: 'course', courseId: 'first-steps' });
    expect(top).toBe(0);
    expect(document.activeElement).toBe(mainHeading('First Steps'));
    delete (page as unknown as { scrollTop?: number }).scrollTop;
  });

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

    fireEvent.click(within(nav).getByRole('button', { name: 'Jam' }));
    await settle();
    expect(mainHeading('Jam')).toBeTruthy();

    fireEvent.click(within(nav).getByRole('button', { name: 'Path' }));
    await settle();
    expect(mainHeading('Your journey at the piano')).toBeTruthy();

    fireEvent.click(within(nav).getByRole('button', { name: 'Settings' }));
    await settle();
    expect(mainHeading('Settings')).toBeTruthy();

    fireEvent.click(within(nav).getByRole('button', { name: 'Courses' }));
    await settle();
    expect(mainHeading('Courses')).toBeTruthy();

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

    // Course screens, using catalog ids (each has exactly one h1).
    const course = CATALOG.courses[0];
    const unit = course.units.find(u => u.check) ?? course.units[0];
    const lesson = unit.lessons[0];
    const courseScreens: { s: Screen; h1: string }[] = [
      { s: { name: 'courses' }, h1: 'Courses' },
      { s: { name: 'course', courseId: course.id }, h1: course.title },
      { s: { name: 'lesson', courseId: course.id, lessonId: lesson.id }, h1: lesson.title },
      { s: { name: 'check', courseId: course.id, unitId: unit.id }, h1: `Check: ${unit.title}` },
      { s: { name: 'check', courseId: course.id, lessonId: lesson.id }, h1: `Quick check: ${lesson.title}` },
      { s: { name: 'recap' }, h1: 'Recap' },
      { s: { name: 'recap', courseId: course.id }, h1: 'Recap' },
    ];
    for (const { s, h1 } of courseScreens) {
      await go(s);
      expect(mainHeading(h1)).toBeTruthy();
      expect(within(document.querySelector('main')!).getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(within(nav).getByRole('button', { name: 'Courses' }).getAttribute('aria-current')).toBe('page');
    }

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
