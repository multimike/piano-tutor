// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Services } from '../../services';
import { pressKey, renderWithApp, settle } from '../../testUtils';
import { rangeFromPresses } from './KeyRangeFinder';
import { KeyboardStep } from './steps';

function piano(services: Services, midi: number): void {
  act(() => {
    services.midi.inject({ type: 'on', midi, velocity: 80, source: 'midi' });
    services.midi.inject({ type: 'off', midi, velocity: 0, source: 'midi' });
  });
}

describe('rangeFromPresses', () => {
  it('takes the lower and higher key in either order', () => {
    expect(rangeFromPresses(36, 96)).toEqual({ lowest: 36, highest: 96 });
    expect(rangeFromPresses(96, 36)).toEqual({ lowest: 36, highest: 96 });
    expect(rangeFromPresses(21, 108)).toEqual({ lowest: 21, highest: 108 });
  });
  it('asks again for a span under an octave or a note outside a piano', () => {
    expect(rangeFromPresses(60, 64)).toHaveProperty('problem', expect.stringMatching(/only 5 keys apart/));
    expect(rangeFromPresses(48, 120)).toHaveProperty('problem', expect.stringMatching(/octave buttons/));
  });
});

describe('KeyboardStep: find the size by pressing two keys', () => {
  it('sets the keyboard (and the not-yet-set-up lit keys) to exactly what the piano sends', async () => {
    const r = renderWithApp(<KeyboardStep headingId="h" onNext={() => undefined} />);
    await settle();
    const settings = () => r.services.profiles.get(r.profile!.id)!.settings;
    fireEvent.click(screen.getByRole('button', { name: /Find it by pressing two keys/ }));
    expect(screen.getByText(/Press the lowest key/)).toBeTruthy();
    // The computer keyboard has no "lowest key": ignored.
    pressKey(r.services, 60);
    expect(screen.getByText(/Press the lowest key/)).toBeTruthy();
    // A 49-key keyboard: C2–C6.
    piano(r.services, 36);
    expect(screen.getByText(/Now press the highest key/)).toBeTruthy();
    piano(r.services, 84);
    expect(screen.getByText('Found it: 49 keys')).toBeTruthy();
    expect(settings()).toMatchObject({ keyboardLowest: 36, keyboardHighest: 84 });
    expect(settings().lights).toMatchObject({ lowest: 36, highest: 84 });
    // One of the size buttons: that one is pressed, and no range is spelled out.
    expect(screen.getByRole('button', { name: '49 keys' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '61 keys' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText(/Your keyboard:/)).toBeNull();
  });

  it('a size that is not a button is spelled out (F2–C6, 44 keys)', async () => {
    const r = renderWithApp(<KeyboardStep headingId="h" onNext={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Find it by pressing two keys/ }));
    piano(r.services, 41);
    piano(r.services, 84);
    expect(screen.getByText(/Your keyboard: F2–C6 · 44 keys/)).toBeTruthy();
    for (const name of ['37 keys', '49 keys', '61 keys']) {
      expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('false');
    }
  });

  it('a 61-key piano lights up the 61 keys button; a bad pair asks again', async () => {
    const r = renderWithApp(<KeyboardStep headingId="h" onNext={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Find it by pressing two keys/ }));
    piano(r.services, 60);
    piano(r.services, 62);
    expect(screen.getByText(/only 3 keys apart/)).toBeTruthy();
    expect(screen.getByText(/Press the lowest key/)).toBeTruthy();
    piano(r.services, 36);
    piano(r.services, 96);
    expect(screen.getByRole('button', { name: '61 keys' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/Your keyboard:/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText(/Press the lowest key/)).toBeTruthy();
  });
});
