// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NoteEvent } from '../../core/types';
import { createTestServices, playChord, pressKey, renderWithApp, settle } from '../testUtils';
import { MemoryGameScreen } from './MemoryGameScreen';

const SONG = 'prog-pop-axis';

/** Capture each phrase the screen plays; resolve immediately (jsdom audio is silent anyway). */
function setup() {
  const services = createTestServices();
  const phrases: NoteEvent[][] = [];
  vi.spyOn(services.audio, 'playNotes').mockImplementation(notes => {
    phrases.push(notes);
    return Promise.resolve();
  });
  const stopAll = vi.spyOn(services.audio, 'stopAll');
  const r = renderWithApp(<MemoryGameScreen songId={SONG} />, { services });
  return { ...r, phrases, stopAll };
}

/** The phrase's shapes in order (notes grouped by start beat). */
function shapes(notes: NoteEvent[]): number[][] {
  const byBeat = new Map<number, number[]>();
  for (const n of notes) byBeat.set(n.startBeat, [...(byBeat.get(n.startBeat) ?? []), n.midi]);
  return [...byBeat.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
}

async function listen(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /listen/i }));
  });
  await settle();
}

describe('MemoryGameScreen', () => {
  it('plays a Swedish song in A minor (Staffan): Listen plays a phrase of its chords', async () => {
    const services = createTestServices();
    const phrases: NoteEvent[][] = [];
    vi.spyOn(services.audio, 'playNotes').mockImplementation(notes => {
      phrases.push(notes);
      return Promise.resolve();
    });
    renderWithApp(<MemoryGameScreen songId="jul-staffan" />, { services });
    await settle();
    expect(screen.getByRole('heading', { name: 'Memory game' })).toBeTruthy();
    await listen();
    expect(phrases).toHaveLength(1);
    expect(phrases[0].length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Your turn' })).toBeTruthy();
  });

  it('plays a phrase, takes the answer and celebrates; two wins level up and save the best', async () => {
    const { services, profile, phrases, stopAll, unmount } = setup();
    await settle();
    expect(screen.getByRole('heading', { name: 'Memory game' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Listen first' })).toBeTruthy();

    await listen();
    expect(phrases).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Your turn' })).toBeTruthy();

    for (const shape of shapes(phrases[0])) playChord(services, shape);
    expect(screen.getByRole('heading', { name: /one chunk!/ })).toBeTruthy();
    expect(screen.getByText('+15')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/one chunk/);

    // Next round plays straight away; a second clean round levels up (1 → 2).
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /next round/i }));
    });
    await settle();
    expect(phrases).toHaveLength(2);
    for (const shape of shapes(phrases[1])) playChord(services, shape);
    expect(screen.getByText(/Level up → Two-note shapes/)).toBeTruthy();
    expect(services.profiles.get(profile!.id)?.memoryBest[SONG]).toBe(2);

    unmount();
    expect(stopAll).toHaveBeenCalled();
  });

  it('after two wrong shapes shows the answer with Try again / Hear it again', async () => {
    const { services, phrases } = setup();
    await settle();
    await listen();
    const first = shapes(phrases[0])[0][0];
    pressKey(services, first + 1);
    expect(screen.getByRole('status').textContent).toMatch(/Not quite/);
    pressKey(services, first + 1);
    expect(screen.getByRole('heading', { name: 'Nearly there' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'The phrase' })).toBeTruthy();

    // Try again → straight back to your turn with the same phrase.
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('heading', { name: 'Your turn' })).toBeTruthy();
    for (const shape of shapes(phrases[0])) playChord(services, shape);
    expect(screen.getByRole('heading', { name: /one chunk!/ })).toBeTruthy();
  });

  it('with the real (silent) audio engine, Listen lights the keys and then hands over', async () => {
    const services = createTestServices();
    renderWithApp(<MemoryGameScreen songId={SONG} />, { services });
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /listen/i }));
      });
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      expect(screen.getByRole('heading', { name: 'Listening…' })).toBeTruthy();
      expect(document.querySelectorAll('.pk-now').length).toBeGreaterThan(0);
      await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
      expect(screen.getByRole('heading', { name: 'Your turn' })).toBeTruthy();
      expect(document.querySelectorAll('.pk-now').length).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ears-only toggle is a labelled switch', async () => {
    setup();
    await settle();
    const sw = screen.getByRole('switch', { name: /ears only/i }) as HTMLInputElement;
    expect(sw.checked).toBe(false);
    fireEvent.click(sw);
    expect(sw.checked).toBe(true);
  });
});
