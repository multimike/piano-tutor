// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidiManager } from '../../midi/midiIO';
import { pressKey, createTestServices, renderWithApp, settle } from '../testUtils';
import type { Services } from '../services';
import { PEDAL_HINT_NO_PEDAL, PEDAL_HINT_PEDAL, PedalControl } from './PedalControl';

afterEach(() => { vi.restoreAllMocks(); });

const button = () => screen.getByRole('button', { name: /^Pedal — press and hold/ }) as HTMLButtonElement;
const stateText = () => screen.getByTestId('pedal-state').textContent;
/** A pointer event with a real pointerId and button (jsdom's own PointerEvent support is patchy). */
const pointer = (type: 'pointerdown' | 'pointerup' | 'pointercancel', el: Element, pointerId: number, button = 0) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, button });
  Object.defineProperty(e, 'pointerId', { value: pointerId });
  act(() => { el.dispatchEvent(e); });
  return e;
};
const key = (type: 'keydown' | 'keyup', code: string, target: EventTarget = document.body) => {
  const k = code === 'Space' ? ' ' : code.replace(/^Key/, '').toLowerCase();
  const e = new KeyboardEvent(type, { code, key: k, bubbles: true, cancelable: true });
  act(() => { target.dispatchEvent(e); });
  return e;
};

describe('PedalControl: the virtual pedal and live indicator', () => {
  it('shows the state in words and as a pressed state — not by colour alone', async () => {
    const { services } = renderWithApp(<PedalControl />);
    await settle();
    expect(stateText()).toBe('up ▲');
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(button().getAttribute('aria-label')).toBe('Pedal — press and hold. The pedal is up.');
    expect(button().querySelector('.pedal-shape')).toBeTruthy();
    act(() => services.midi.setVirtualSustain(true));
    expect(stateText()).toBe('down ▼');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(button().className).toContain('is-down');
    expect(button().getAttribute('aria-label')).toMatch(/The pedal is down\.$/);
  });

  it('press and hold with the pointer: down while held, up on release', async () => {
    const { services } = renderWithApp(<PedalControl />);
    await settle();
    const seen: boolean[] = [];
    services.midi.onSustain(d => seen.push(d));
    const press = pointer('pointerdown', button(), 1, 0);
    expect(press.defaultPrevented).toBe(true); // focus stays where it was, so Space is still the pedal
    expect(services.midi.isSustainDown()).toBe(true);
    expect(stateText()).toBe('down ▼');
    pointer('pointerup', button(), 1);
    expect(services.midi.isSustainDown()).toBe(false);
    // A cancelled touch lets go too; a right click does nothing.
    pointer('pointerdown', button(), 2, 0);
    pointer('pointercancel', button(), 2);
    pointer('pointerdown', button(), 3, 2);
    expect(seen).toEqual([true, false, true, false]);
  });

  it('two fingers: the pedal stays down until both are up', async () => {
    const { services } = renderWithApp(<PedalControl />);
    await settle();
    pointer('pointerdown', button(), 1, 0);
    pointer('pointerdown', button(), 2, 0);
    pointer('pointerup', button(), 1);
    expect(services.midi.isSustainDown()).toBe(true);
    pointer('pointerup', button(), 2);
    expect(services.midi.isSustainDown()).toBe(false);
  });

  it('Space is the pedal only when no control has focus; V also works with a button focused', async () => {
    const { services } = renderWithApp(<><PedalControl /><button type="button">Stop</button><input aria-label="Name" /></>);
    await settle();
    // Nothing focused: Space holds the pedal and does not scroll the page.
    const e = key('keydown', 'Space');
    expect(e.defaultPrevented).toBe(true);
    expect(stateText()).toBe('down ▼');
    key('keyup', 'Space');
    expect(stateText()).toBe('up ▲');
    // A focused button keeps its Space.
    const stop = screen.getByRole('button', { name: 'Stop' });
    stop.focus();
    const onButton = key('keydown', 'Space', stop);
    expect(onButton.defaultPrevented).toBe(false);
    expect(services.midi.isSustainDown()).toBe(false);
    key('keyup', 'Space', stop);
    // V works there.
    key('keydown', 'KeyV', stop);
    expect(services.midi.isSustainDown()).toBe(true);
    key('keyup', 'KeyV', stop);
    expect(services.midi.isSustainDown()).toBe(false);
    // Typing in a text box is never the pedal.
    const input = screen.getByLabelText('Name');
    input.focus();
    key('keydown', 'KeyV', input);
    key('keydown', 'Space', input);
    expect(services.midi.isSustainDown()).toBe(false);
  });

  it('with the control itself focused, Space and Enter hold it (and do not click)', async () => {
    const { services } = renderWithApp(<PedalControl />);
    await settle();
    button().focus();
    fireEvent.keyDown(button(), { key: ' ', code: 'Space' });
    expect(services.midi.isSustainDown()).toBe(true);
    fireEvent.keyDown(button(), { key: ' ', code: 'Space', repeat: true });
    fireEvent.keyUp(button(), { key: ' ', code: 'Space' });
    expect(services.midi.isSustainDown()).toBe(false);
    fireEvent.keyDown(button(), { key: 'Enter' });
    expect(services.midi.isSustainDown()).toBe(true);
    // Losing focus lets go.
    fireEvent.blur(button());
    expect(services.midi.isSustainDown()).toBe(false);
  });

  it('never leaves the pedal stuck: released on unmount and when the window loses focus', async () => {
    const { services, unmount } = renderWithApp(<PedalControl />);
    await settle();
    key('keydown', 'Space');
    expect(services.midi.isSustainDown()).toBe(true);
    act(() => { window.dispatchEvent(new Event('blur')); });
    expect(services.midi.isSustainDown()).toBe(false);

    pointer('pointerdown', button(), 1, 0);
    key('keydown', 'KeyV');
    expect(services.midi.isSustainDown()).toBe(true);
    unmount();
    expect(services.midi.isSustainDown()).toBe(false);
    // The keys are detached with it: Space scrolls again.
    const after = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true });
    document.body.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
    expect(services.midi.isSustainDown()).toBe(false);
  });

  it('goes through the same sustain path as a real pedal: the monitored sound rings until it comes up', async () => {
    const services = createTestServices();
    const noteOff = vi.spyOn(services.audio, 'noteOff');
    vi.spyOn(services.audio, 'noteOn').mockImplementation(() => undefined);
    renderWithApp(<PedalControl />, { services });
    await settle();
    pointer('pointerdown', button(), 1, 0);
    pressKey(services, 60);
    pressKey(services, 60, false);
    expect(noteOff).not.toHaveBeenCalled(); // still ringing under the pedal
    pointer('pointerup', button(), 1);
    expect(noteOff).toHaveBeenCalledWith(60);
  });

  it('explains the virtual pedal until a real one is seen, then remembers it on the profile', async () => {
    // A fake piano that can send CC64.
    const input = { id: 'in-1', name: 'Test Piano', type: 'input', state: 'connected', onmidimessage: null as ((e: { data: Uint8Array; timeStamp: number }) => void) | null };
    const access = { sysexEnabled: false, inputs: new Map([[input.id, input]]), outputs: new Map(), onstatechange: null };
    const services: Services = createTestServices();
    services.midi = new MidiManager({ requestMIDIAccess: () => Promise.resolve(access as unknown as MIDIAccess) });
    const { profile } = renderWithApp(<PedalControl />, { services });
    await settle();
    expect(screen.getByText(PEDAL_HINT_NO_PEDAL)).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.settings.pedalSeen).toBeUndefined();

    // The virtual pedal never counts as a real one.
    key('keydown', 'Space');
    key('keyup', 'Space');
    expect(services.profiles.get(profile!.id)!.settings.pedalSeen).toBeUndefined();

    act(() => { input.onmidimessage?.({ data: new Uint8Array([0xb0, 64, 127]), timeStamp: 1000 }); });
    expect(stateText()).toBe('down ▼');
    expect(services.profiles.get(profile!.id)!.settings.pedalSeen).toBe(true);
    expect(screen.getByText(PEDAL_HINT_PEDAL)).toBeTruthy();
    expect(screen.queryByText(PEDAL_HINT_NO_PEDAL)).toBeNull();
    act(() => { input.onmidimessage?.({ data: new Uint8Array([0xb0, 64, 0]), timeStamp: 1100 }); });
    expect(stateText()).toBe('up ▲');
  });

  it('the hint can be left out', async () => {
    renderWithApp(<PedalControl hint={false} />);
    await settle();
    expect(screen.queryByText(PEDAL_HINT_NO_PEDAL)).toBeNull();
    expect(button()).toBeTruthy();
  });
});
