// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BackingHandle, BackingOptions } from '../../audio/audioEngine';
import type { NoteEvent } from '../../core/types';
import { createTestServices, pressKey, renderWithApp, settle } from '../testUtils';
import { colouredFirst } from './colour/colourLabModel';
import { ColourLabScreen } from './ColourLabScreen';

const SONG = 'prog-pop-axis';

function setup() {
  const services = createTestServices();
  const phrases: NoteEvent[][] = [];
  vi.spyOn(services.audio, 'playNotes').mockImplementation(notes => {
    phrases.push(notes);
    return Promise.resolve();
  });
  const backings: BackingOptions[] = [];
  const stopBacking = vi.fn();
  vi.spyOn(services.audio, 'startBacking').mockImplementation(opts => {
    backings.push(opts);
    const handle: BackingHandle = { stop: stopBacking, currentBeat: () => 0, setBpm: () => undefined, beatToPerfMs: b => b * 1000 };
    return handle;
  });
  const stopAll = vi.spyOn(services.audio, 'stopAll');
  const r = renderWithApp(<ColourLabScreen songId={SONG} />, { services });
  return { ...r, phrases, backings, stopBacking, stopAll };
}

const coloured = () => within(screen.getByRole('list', { name: 'Coloured chords' }));
const plain = () => within(screen.getByRole('list', { name: 'Plain chords' }));

describe('ColourLabScreen', () => {
  it('opens a Swedish song in A minor (Staffan) and colours its chords', async () => {
    renderWithApp(<ColourLabScreen songId="jul-staffan" />, { services: createTestServices() });
    await settle();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Staffan var en stalledräng/);
    expect(plain().getAllByText('Am').length).toBeGreaterThan(0);
    expect(plain().getAllByText('E7').length).toBeGreaterThan(0);
  });

  it('colours the chart with maj7 and names the chord the learner plays', async () => {
    const { services, profile } = setup();
    await settle();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/loop/i);
    expect(screen.getByRole('heading', { name: 'Colours to try' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Major 7th/ }));
    expect(screen.getByRole('heading', { name: 'Major 7th' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Major 7th/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/Tip:/)).toBeTruthy();

    expect(coloured().getAllByRole('button', { name: /^Cmaj7/ }).length).toBeGreaterThan(0);
    expect(coloured().getAllByRole('button', { name: /^Fmaj7/ }).length).toBeGreaterThan(0);
    expect(plain().queryByText('Cmaj7')).toBeNull();
    expect(plain().getAllByText('C').length).toBeGreaterThan(0);

    // Keyboard lights the Cmaj7 voicing.
    const kb = screen.getByRole('group', { name: /Piano keyboard/ });
    const lit = within(kb).getAllByRole('button', { name: /play now/ }).map(b => Number(b.getAttribute('data-midi')) % 12);
    expect(new Set(lit)).toEqual(new Set([0, 4, 7, 11]));

    // Plain triad first: a gentle hint.
    for (const m of [60, 64, 67]) pressKey(services, m);
    const fb = screen.getByRole('status', { name: 'What you played' });
    expect(fb.textContent).toMatch(/plain version/);
    expect(fb.textContent).toMatch(/Add B for Cmaj7/);

    // Then the coloured chord.
    pressKey(services, 71);
    expect(fb.textContent).toMatch(/Cmaj7/);
    expect(fb.textContent).toMatch(/Major 7th/);
    expect(fb.textContent).toMatch(/New colour tried/);
    expect(services.profiles.get(profile!.id)!.colourTechniquesTried).toContain('maj7');

    // Release → the next chord (G) becomes current.
    for (const m of [60, 64, 67, 71]) pressKey(services, m, false);
    expect(screen.getByText('G', { selector: '.cl-now-sym' })).toBeTruthy();
  });

  it('names a sus4 resolving to the 3rd', async () => {
    const { services, profile } = setup();
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^Sus4 → 3/ }));
    fireEvent.click(coloured().getAllByRole('button', { name: /^Gsus4/ })[0]);
    expect(screen.getByText('Gsus4', { selector: '.cl-now-sym' })).toBeTruthy();
    for (const m of [55, 60, 62]) pressKey(services, m);
    pressKey(services, 60, false);
    pressKey(services, 59);
    expect(screen.getByRole('status', { name: 'What you played' }).textContent).toMatch(/Sus4 resolving to the 3rd/);
    expect(services.profiles.get(profile!.id)!.colourTechniquesTried).toContain('sus4-resolve');
  });

  it('plays A/B phrases, loops with drums + bass only, and cleans up on unmount', async () => {
    const { phrases, backings, stopBacking, stopAll, unmount } = setup();
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^Major 7th/ }));

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Hear plain' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Hear coloured' })); });
    expect(phrases).toHaveLength(2);
    const pcs = (notes: NoteEvent[]) => new Set(notes.filter(n => n.startBeat === 0 && n.hand === 'R').map(n => n.midi % 12));
    expect(pcs(phrases[0]).has(11)).toBe(false);
    expect(pcs(phrases[1]).has(11)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Loop it' }));
    expect(backings).toHaveLength(1);
    expect(backings[0].parts).toEqual({ drums: true, bass: true, accompaniment: false, guide: false, click: false });
    expect(backings[0].hands).toBe('both');
    expect(backings[0].loop).toBe(true);

    // The beat drives the current chord (beat 4 → G, beat 8 → Am).
    act(() => backings[0].onBeat?.(4));
    expect(screen.getByText('G', { selector: '.cl-now-sym' })).toBeTruthy();
    act(() => backings[0].onBeat?.(8 + 64));
    expect(screen.getByText('Am', { selector: '.cl-now-sym' })).toBeTruthy();

    unmount();
    expect(stopBacking).toHaveBeenCalled();
    expect(stopAll).toHaveBeenCalled();
  });

  it('ear training: plays a pair in counter order and checks the guess', async () => {
    const { phrases } = setup();
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^Major 7th/ }));
    vi.useFakeTimers();
    try {
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play the pair' })); });
      await act(async () => { vi.advanceTimersByTime(1000); });
    } finally {
      vi.useRealTimers();
    }
    await settle();
    expect(phrases).toHaveLength(2);
    const hasB = (notes: NoteEvent[]) => notes.some(n => n.midi % 12 === 11 && n.startBeat === 0);
    expect(hasB(phrases[0])).toBe(colouredFirst(0));
    expect(hasB(phrases[1])).toBe(!colouredFirst(0));

    fireEvent.click(screen.getByRole('button', { name: colouredFirst(0) ? 'The first' : 'The second' }));
    expect(screen.getByText(/Good ears!/)).toBeTruthy();
    expect(screen.getByText('1 of 1')).toBeTruthy();
  });
});
