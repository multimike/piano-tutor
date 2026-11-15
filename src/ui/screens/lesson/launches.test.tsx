// @vitest-environment jsdom
/** Memory game and Colour lab launched from a course lesson step (task banner, result, lights). */
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackingHandle } from '../../../audio/audioEngine';
import type { NoteEvent } from '../../../core/types';
import { useApp } from '../../AppContext';
import { Toasts } from '../../components/Toasts';
import { createTestServices, playChord, pressKey, renderWithApp, settle } from '../../testUtils';
import { ColourLabScreen } from '../ColourLabScreen';
import { MemoryGameScreen } from '../MemoryGameScreen';
import { fakeLights } from './testCourse';

vi.mock('../../../courses/registry', async () => (await import('./testCourse')).mockRegistry());

function ScreenProbe() {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const probe = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}');

let errors: unknown[][] = [];
beforeEach(() => {
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { errors.push(args); });
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(errors).toEqual([]);
});

function shapes(notes: NoteEvent[]): number[][] {
  const byBeat = new Map<number, number[]>();
  for (const n of notes) byBeat.set(n.startBeat, [...(byBeat.get(n.startBeat) ?? []), n.midi]);
  return [...byBeat.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
}

const MEMORY_LINK = { courseId: 'tc', lessonId: 'tc-practice', stepId: 'm1' };
const COLOUR_LINK = { courseId: 'tc', lessonId: 'tc-practice', stepId: 'c1' };

describe('Memory game launched from a lesson', () => {
  it('by ear: no lights while listening; a won round saves the step and "Back to lesson" returns', async () => {
    const services = createTestServices();
    const phrases: NoteEvent[][] = [];
    let finishPhrase: () => void = () => undefined;
    vi.spyOn(services.audio, 'playNotes').mockImplementation(notes => {
      phrases.push(notes);
      return new Promise<void>(resolve => { finishPhrase = resolve; });
    });
    vi.spyOn(services.audio, 'celebrate').mockImplementation(() => undefined);
    const { profile } = renderWithApp(<><MemoryGameScreen songId="course-tc-practice--m1" lesson={MEMORY_LINK} /><ScreenProbe /><Toasts /></>, { services });
    await settle();
    const lights = fakeLights();
    services.lights = lights.driver;

    expect(screen.getByRole('region', { name: 'Lesson task' })).toBeTruthy();
    expect(screen.getByText('Win 1 round')).toBeTruthy();
    expect(screen.getByText(/1 more round · progress isn't saved if you leave early/)).toBeTruthy();
    // Starts at the step's level (default 1: single notes).
    expect(screen.getByText(/Level 1 · Single notes/)).toBeTruthy();
    expect((screen.getByRole('switch', { name: /ears only/i }) as HTMLInputElement).checked).toBe(true);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /listen/i })); });
    await act(async () => { await new Promise(r => setTimeout(r, 150)); });
    expect(screen.getByRole('heading', { name: 'Listening…' })).toBeTruthy();
    expect(document.querySelectorAll('.pk-now').length).toBe(0);
    expect(lights.renders.filter(f => f.now.length > 0)).toHaveLength(0);

    await act(async () => { finishPhrase(); });
    await settle();
    expect(screen.getByRole('heading', { name: 'Your turn' })).toBeTruthy();
    for (const shape of shapes(phrases[0])) playChord(services, shape);
    expect(screen.getByRole('heading', { name: /one chunk!/ })).toBeTruthy();
    await settle();

    const cur = services.profiles.get(profile!.id)!.courses.tc.current!;
    expect(cur).toMatchObject({ lessonId: 'tc-practice', stepId: 'm1', results: { m1: 1 } });
    expect(screen.getByText('Lesson task done')).toBeTruthy();
    expect(lights.celebrates()).toBe(0);
    expect(document.querySelectorAll('.pk-next, .pk-flash').length).toBe(0);

    const back = screen.getByRole('button', { name: 'Back to lesson' });
    expect(back.className).toContain('btn-primary');
    fireEvent.click(back);
    expect(probe()).toEqual({ name: 'lesson', courseId: 'tc', lessonId: 'tc-practice', stepId: 'm1' });
  });

  it('outside a lesson nothing changes: no banner, Listen lights stay on', async () => {
    const services = createTestServices();
    vi.spyOn(services.audio, 'playNotes').mockImplementation(() => new Promise<void>(() => undefined));
    renderWithApp(<MemoryGameScreen songId="prog-pop-axis" />, { services });
    await settle();
    expect(screen.queryByRole('region', { name: 'Lesson task' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /listen/i })); });
    await act(async () => { await new Promise(r => setTimeout(r, 150)); });
    expect(document.querySelectorAll('.pk-now').length).toBeGreaterThan(0);
  });
});

describe('Colour lab launched from a lesson', () => {
  it('opens on the step technique and counts it towards the task', async () => {
    const services = createTestServices();
    vi.spyOn(services.audio, 'playNotes').mockImplementation(() => Promise.resolve());
    vi.spyOn(services.audio, 'startBacking').mockImplementation(() => {
      const handle: BackingHandle = { stop: () => undefined, currentBeat: () => 0, setBpm: () => undefined, beatToPerfMs: b => b * 1000 };
      return handle;
    });
    const { profile } = renderWithApp(<><ColourLabScreen songId="course-tc-practice--c1" lesson={COLOUR_LINK} /><ScreenProbe /><Toasts /></>, { services });
    await settle();
    expect(screen.getByText('Play the coloured chord 1 time')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Major 7th' })).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.courses).toEqual({});

    for (const m of [60, 64, 67]) pressKey(services, m);
    pressKey(services, 71);
    for (const m of [60, 64, 67, 71]) pressKey(services, m, false);
    await settle();
    expect(services.profiles.get(profile!.id)!.courses.tc.current?.results.c1).toBe(1);
    expect(screen.getByText('Lesson task done')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to lesson' }).className).toContain('btn-primary');
  });
});
