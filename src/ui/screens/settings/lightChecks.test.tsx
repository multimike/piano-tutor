// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIGHT_CONFIG, resendDroppedOffs } from '../../../lights/drivers';
import { useChannelProbe, useHeldChord, type ChannelProbeOptions } from './lightChecks';

function fakeMidi() {
  const sent: number[][] = [];
  return {
    sent,
    send: vi.fn((bytes: number[]) => { sent.push([...bytes]); }),
    take: () => sent.splice(0),
  };
}

/** The first light after mounting waits one macrotask (so StrictMode's double mount sends it once). */
const tick = () => act(() => { vi.advanceTimersByTime(0); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useChannelProbe', () => {
  const setup = (over: Partial<ChannelProbeOptions> = {}) => {
    const midi = fakeMidi();
    const hook = renderHook((props: Partial<ChannelProbeOptions>) => useChannelProbe({ midi, outputId: 'out', connected: true, ...props }), { initialProps: over });
    tick();
    return { midi, ...hook };
  };

  it('lights middle C on channel 1 steadily — no note-off until answered', () => {
    const { midi, result } = setup();
    expect(midi.take()).toEqual([[0x90, 60, 127]]);
    expect(result.current).toMatchObject({ channel: 1, phase: 'asking', lit: true, sent: 1 });
    act(() => { vi.advanceTimersByTime(9_999); });
    expect(midi.take()).toEqual([]);
    expect(midi.send).toHaveBeenCalledWith([0x90, 60, 127], 'out');
  });

  it('"next" turns the previous channel off first, then walks 1…16 in order, then is exhausted', () => {
    const { midi, result } = setup();
    act(() => result.current.next());
    expect(midi.take()).toEqual([[0x90, 60, 127], [0x80, 60, 0], [0x91, 60, 127]]);
    for (let i = 2; i < 16; i++) act(() => result.current.next());
    expect(result.current.channel).toBe(16);
    const ons = midi.take().filter(b => (b[0] & 0xf0) === 0x90).map(b => (b[0] & 0x0f) + 1);
    expect(ons).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    act(() => result.current.next());
    expect(result.current.phase).toBe('exhausted');
    expect(midi.take()).toEqual([[0x8f, 60, 0]]);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(midi.take()).toEqual([]);
    act(() => result.current.restart());
    expect(result.current).toMatchObject({ channel: 1, phase: 'asking' });
    expect(midi.take()).toEqual([[0x90, 60, 127]]);
  });

  it('"found" turns the note off, returns the channel and lights nothing more', () => {
    const { midi, result } = setup();
    act(() => result.current.next());
    midi.take();
    let ch = 0;
    act(() => { ch = result.current.found(); });
    expect(ch).toBe(2);
    expect(result.current.phase).toBe('found');
    expect(midi.take()).toEqual([[0x81, 60, 0]]);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(midi.take()).toEqual([]);
  });

  it('unmounting mid-probe sends the note-off (and the safety timer does nothing later)', () => {
    const { midi, unmount } = setup();
    midi.take();
    unmount();
    expect(midi.take()).toEqual([[0x80, 60, 0]]);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(midi.take()).toEqual([]);
  });

  it('goes dark by itself after the ~10 s safety timeout; "again" lights it once more', () => {
    const { midi, result } = setup();
    midi.take();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(midi.take()).toEqual([[0x80, 60, 0]]);
    expect(result.current.lit).toBe(false);
    act(() => result.current.again());
    expect(midi.take()).toEqual([[0x90, 60, 127]]);
    expect(result.current).toMatchObject({ lit: true, sent: 2, channel: 1 });
  });

  it('sends nothing while inactive or unplugged; unplugging or deactivating turns it off', () => {
    const { midi, result, rerender } = setup({ active: false });
    expect(midi.take()).toEqual([]);
    rerender({ active: true, connected: false });
    expect(midi.take()).toEqual([]);
    expect(result.current.lit).toBe(false);
    rerender({ active: true, connected: true });
    expect(midi.take()).toEqual([[0x90, 60, 127]]);
    rerender({ active: true, connected: false });
    expect(midi.take()).toEqual([[0x80, 60, 0]]);
    rerender({ active: true, connected: true });
    expect(midi.take()).toEqual([[0x90, 60, 127]]);
    rerender({ active: false, connected: true });
    expect(midi.take()).toEqual([[0x80, 60, 0]]);
  });

  it('page hide turns it off', () => {
    const { midi, result } = setup();
    midi.take();
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(midi.take()).toEqual([[0x80, 60, 0]]);
    expect(result.current.lit).toBe(false);
  });

  it('StrictMode (dev) mounts twice but lights middle C once, and counts it once', () => {
    const midi = fakeMidi();
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const { result } = renderHook(() => useChannelProbe({ midi, outputId: 'out', connected: true }), { wrapper });
    expect(midi.take()).toEqual([]);
    tick();
    expect(midi.take()).toEqual([[0x90, 60, 127]]);
    expect(result.current).toMatchObject({ lit: true, sent: 1 });
    act(() => result.current.next()); // later changes light at once
    expect(midi.take()).toEqual([[0x80, 60, 0], [0x91, 60, 127]]);
  });

  it('a note-off dropped while unplugged is sent once the keyboard is back', () => {
    let plugged = true;
    const sent: number[][] = [];
    const midi = { send: (b: number[]) => { if (!plugged) return false; sent.push([...b]); return true; } };
    const { rerender, unmount } = renderHook((props: { connected: boolean }) => useChannelProbe({ midi, outputId: 'out', ...props }), { initialProps: { connected: true } });
    tick();
    expect(sent.splice(0)).toEqual([[0x90, 60, 127]]);
    plugged = false;
    rerender({ connected: false });
    unmount(); // e.g. "Set up later" while unplugged
    expect(sent.splice(0)).toEqual([]);
    plugged = true;
    resendDroppedOffs(midi);
    expect(sent.splice(0)).toEqual([[0x80, 60, 0]]);
    resendDroppedOffs(midi);
    expect(sent).toEqual([]); // once
  });
});

describe('useHeldChord', () => {
  const config = { ...DEFAULT_LIGHT_CONFIG, channel: 4, muteChannel: true, outputId: 'out' };

  it('lights the chord steadily while active and turns it off (volume back) when it stops being active', () => {
    const midi = fakeMidi();
    const { result, rerender } = renderHook((active: boolean) => useHeldChord({ midi, config, notes: [60, 64, 67], active }), { initialProps: true });
    expect(midi.take()).toEqual([]);
    tick();
    expect(midi.take()).toEqual([[0xb3, 7, 0], [0x93, 60, 100], [0x93, 64, 100], [0x93, 67, 100]]);
    expect(result.current).toMatchObject({ lit: true, sent: 1 });
    act(() => { vi.advanceTimersByTime(9_000); });
    expect(midi.take()).toEqual([]);
    rerender(false);
    expect(midi.take()).toEqual([[0x83, 60, 0], [0x83, 64, 0], [0x83, 67, 0], [0xb3, 123, 0], [0xb3, 7, 100]]);
    expect(result.current.lit).toBe(false);
  });

  it('runs onEnd when the time is up; delayMs waits before lighting; unmount cancels a pending start', () => {
    const midi = fakeMidi();
    const end = vi.fn();
    const { result } = renderHook(() => useHeldChord({ midi, config: { ...config, muteChannel: false }, notes: [60], active: true, holdMs: 1500, delayMs: 0, onEnd: end }));
    expect(midi.take()).toEqual([]);
    act(() => { vi.advanceTimersByTime(0); });
    expect(midi.take()).toEqual([[0x93, 60, 100]]);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(midi.take()).toEqual([[0x83, 60, 0], [0xb3, 123, 0]]);
    expect(end).toHaveBeenCalledTimes(1);
    expect(result.current.lit).toBe(false);

    const midi2 = fakeMidi();
    const { unmount } = renderHook(() => useHeldChord({ midi: midi2, config, notes: [60], active: true, delayMs: 0 }));
    unmount();
    act(() => { vi.advanceTimersByTime(10); });
    expect(midi2.take()).toEqual([]);
  });

  it('page hide turns it off (volume back)', () => {
    const midi = fakeMidi();
    const { result } = renderHook(() => useHeldChord({ midi, config, notes: [60, 64, 67], active: true }));
    tick();
    midi.take();
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(midi.take()).toEqual([[0x83, 60, 0], [0x83, 64, 0], [0x83, 67, 0], [0xb3, 123, 0], [0xb3, 7, 100]]);
    expect(result.current.lit).toBe(false);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(midi.take()).toEqual([]);
  });

  it('StrictMode (dev) mounts twice but mutes and lights the chord once', () => {
    const midi = fakeMidi();
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const { result } = renderHook(() => useHeldChord({ midi, config, notes: [60, 64, 67], active: true }), { wrapper });
    expect(midi.take()).toEqual([]);
    tick();
    expect(midi.take()).toEqual([[0xb3, 7, 0], [0x93, 60, 100], [0x93, 64, 100], [0x93, 67, 100]]);
    expect(result.current).toMatchObject({ lit: true, sent: 1 });
  });

  it('a lit chord unmounted while unplugged: its offs and the volume restore are sent once it is back', () => {
    let plugged = true;
    const sent: number[][] = [];
    const midi = { send: (b: number[]) => { if (!plugged) return false; sent.push([...b]); return true; } };
    const { unmount } = renderHook(() => useHeldChord({ midi, config, notes: [60, 64, 67], active: true }));
    tick();
    sent.splice(0);
    plugged = false;
    unmount();
    expect(sent).toEqual([]);
    plugged = true;
    resendDroppedOffs(midi);
    expect(sent).toEqual([[0x83, 60, 0], [0x83, 64, 0], [0x83, 67, 0], [0xb3, 123, 0], [0xb3, 7, 100]]);
  });

  it('"again" lights it once more after it went dark', () => {
    const midi = fakeMidi();
    const { result } = renderHook(() => useHeldChord({ midi, config: { ...config, muteChannel: false }, notes: [62], active: true, holdMs: 100 }));
    tick();
    act(() => { vi.advanceTimersByTime(100); });
    midi.take();
    act(() => result.current.again());
    expect(midi.take()).toEqual([[0x93, 62, 100]]);
    expect(result.current).toMatchObject({ lit: true, sent: 2 });
  });
});
