import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuideFrame, LightConfig } from '../core/types';
import {
  DEFAULT_LIGHT_CONFIG,
  MidiChannelLightDriver,
  probeChannel,
} from './drivers';

interface Sent {
  bytes: number[];
  outputId?: string;
}

function fakeMidi(): { send: (bytes: number[], outputId?: string) => void; sent: Sent[]; take: () => number[][] } {
  const sent: Sent[] = [];
  return {
    sent,
    send: (bytes, outputId) => {
      sent.push(outputId === undefined ? { bytes: [...bytes] } : { bytes: [...bytes], outputId });
    },
    /** Return the byte arrays sent since the last take() and reset. */
    take: () => sent.splice(0).map((s) => s.bytes),
  };
}

const cfg = (over: Partial<LightConfig> = {}): LightConfig => ({
  ...DEFAULT_LIGHT_CONFIG,
  enabled: true,
  outputId: 'lights',
  muteChannel: false,
  ...over,
});

const frame = (over: Partial<GuideFrame> = {}): GuideFrame => ({ now: [], next: [], colour: [], safe: [], flash: [], ...over });

/** Like MidiManager.send: drops (returns false) while the output is not reachable. */
function unpluggableMidi(): { send: (bytes: number[], outputId?: string) => boolean; sent: number[][]; online: boolean } {
  const m = {
    sent: [] as number[][],
    online: false,
    send(bytes: number[]): boolean {
      if (!m.online) return false;
      m.sent.push([...bytes]);
      return true;
    },
  };
  return m;
}

describe('MidiChannelLightDriver', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('has the documented id and label', () => {
    const d = new MidiChannelLightDriver(fakeMidi(), cfg());
    expect(d.id).toBe('midi-channel');
    expect(d.label).toMatch(/Lit keys/);
  });

  it('muteChannel sends CC7=0 (0xB0|ch-1, 7, 0) once on start, to the configured output', () => {
    const m = fakeMidi();
    new MidiChannelLightDriver(m, cfg({ muteChannel: true, channel: 4 }));
    expect(m.sent).toEqual([{ bytes: [0xb3, 7, 0], outputId: 'lights' }]);
  });

  it('does not mute when muteChannel is false or the config is disabled', () => {
    const m = fakeMidi();
    new MidiChannelLightDriver(m, cfg({ muteChannel: false }));
    new MidiChannelLightDriver(m, cfg({ muteChannel: true, enabled: false }));
    expect(m.sent).toEqual([]);
  });

  it('lights `now` keys steadily on the configured channel (C major triad)', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ channel: 1, velocity: 100 }));
    d.render(frame({ now: [60, 64, 67] }));
    expect(m.sent).toEqual([
      { bytes: [0x90, 60, 100], outputId: 'lights' },
      { bytes: [0x90, 64, 100], outputId: 'lights' },
      { bytes: [0x90, 67, 100], outputId: 'lights' },
    ]);
    vi.advanceTimersByTime(5000);
    expect(m.sent).toHaveLength(3); // steady: no timer traffic
  });

  it('diffs frames: C → Am only sends changes (G off, A on; C and E stay)', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ channel: 2 }));
    d.render(frame({ now: [60, 64, 67] }));
    m.take();
    d.render(frame({ now: [60, 64, 67] }));
    expect(m.take()).toEqual([]);
    d.render(frame({ now: [57, 60, 64] }));
    expect(m.take()).toEqual([[0x81, 67, 0], [0x91, 57, 100]]);
  });

  it('lights only the keys to press: `next`, flash, colour and safe layers are ignored', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ velocity: 100, blinkMs: 400 }));
    d.render(frame({ now: [60, 64, 67], next: [65, 69], flash: [62], colour: [71], safe: [62, 69] }));
    expect(m.take()).toEqual([[0x90, 60, 100], [0x90, 64, 100], [0x90, 67, 100]]);
    vi.advanceTimersByTime(5000);
    expect(m.take()).toEqual([]); // nothing blinks or flashes
  });

  it('a frame with only `next` keys leaves the keyboard dark', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg());
    d.render(frame({ next: [65] }));
    vi.advanceTimersByTime(1000);
    expect(m.take()).toEqual([]);
  });

  it('when the next chord becomes the chord to press, it lights steadily', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg());
    d.render(frame({ now: [60, 64, 67], next: [55, 59, 62] }));
    m.take();
    d.render(frame({ now: [55, 59, 62] }));
    expect(m.take()).toEqual([[0x80, 60, 0], [0x80, 64, 0], [0x80, 67, 0], [0x90, 55, 100], [0x90, 59, 100], [0x90, 62, 100]]);
    vi.advanceTimersByTime(1000);
    expect(m.take()).toEqual([]);
  });

  it('relight() re-lights a key the keyboard switched off when the player let go (off, then on)', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ channel: 4, velocity: 100 }));
    d.render(frame({ now: [43, 55, 59, 62, 67] })); // G chord; G4 (67) was also in the C chord
    m.take();
    d.relight([67]);
    expect(m.take()).toEqual([[0x83, 67, 0], [0x93, 67, 100]]);
  });

  it('relight() leaves keys that are not lit alone (a wrong note stays dark)', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg());
    d.render(frame({ now: [60, 64, 67] }));
    m.take();
    d.relight([61, 66]);
    expect(m.take()).toEqual([]);
  });

  it('relight() does nothing when disabled or disposed', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg());
    d.render(frame({ now: [60] }));
    d.dispose();
    m.take();
    d.relight([60]);
    expect(m.take()).toEqual([]);
  });

  it('octave-shifts out-of-range notes into the keyboard range', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ lowest: 48, highest: 72 })); // 25-key C3–C5
    d.render(frame({ now: [36, 40, 43, 84, 88] })); // C2 E2 G2 below, C6 E6 above
    // C2→C3(48), E2→E3(52), G2→G3(55), C6→C5(72), E6→E4(64)
    expect(m.take().map((b) => b[1])).toEqual([48, 52, 55, 64, 72]);
  });

  it('de-duplicates notes that land on the same key after shifting', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ lowest: 48, highest: 72 }));
    d.render(frame({ now: [36, 48, 60] })); // 36 → 48
    expect(m.take()).toEqual([[0x90, 48, 100], [0x90, 60, 100]]);
  });

  it('drops notes that cannot fit a range narrower than an octave', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ lowest: 60, highest: 64 }));
    d.render(frame({ now: [62, 67] })); // 67 → 55 or 67, neither fits
    expect(m.take()).toEqual([[0x90, 62, 100]]);
  });

  it('clear() sends note-offs for everything lit plus CC123 and stops timers', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ channel: 3 }));
    d.render(frame({ now: [60, 64, 67] }));
    m.take();
    d.clear();
    expect(m.take()).toEqual([[0x82, 60, 0], [0x82, 64, 0], [0x82, 67, 0], [0xb2, 123, 0]]);
    vi.advanceTimersByTime(5000);
    expect(m.take()).toEqual([]);
    // After clear, the same frame lights again (diff state was reset)
    d.render(frame({ now: [60] }));
    expect(m.take()).toEqual([[0x92, 60, 100]]);
  });

  it('clear() with nothing lit still sends CC123', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ channel: 16 }));
    d.clear();
    expect(m.sent).toEqual([{ bytes: [0xbf, 123, 0], outputId: 'lights' }]);
  });

  it('celebrate() sweeps left to right across the range and ends dark', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ lowest: 60, highest: 71 }));
    d.celebrate();
    vi.advanceTimersByTime(5000);
    const sent = m.take();
    const ons = sent.filter((b) => b[0] === 0x90).map((b) => b[1]);
    const offs = sent.filter((b) => b[0] === 0x80).map((b) => b[1]);
    expect(ons).toEqual([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71]);
    expect(offs).toEqual(ons);
    // Every key goes off after it went on
    for (const n of ons) {
      expect(sent.findIndex((b) => b[0] === 0x80 && b[1] === n)).toBeGreaterThan(sent.findIndex((b) => b[0] === 0x90 && b[1] === n));
    }
  });

  it('celebrate() restores the current frame afterwards', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ lowest: 60, highest: 71 }));
    d.render(frame({ now: [64] }));
    m.take();
    d.celebrate();
    vi.advanceTimersByTime(5000);
    const sent = m.take();
    expect(sent.some((b) => b[0] === 0x80 && b[1] === 64)).toBe(false);
    expect(sent.some((b) => b[0] === 0x90 && b[1] === 65)).toBe(true);
  });

  it('frame.celebrate triggers one sweep (edge-triggered)', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ lowest: 60, highest: 63 }));
    d.render(frame({ celebrate: true }));
    vi.advanceTimersByTime(5000);
    const first = m.take().filter((b) => b[0] === 0x90).length;
    expect(first).toBe(4);
    d.render(frame({ celebrate: true }));
    vi.advanceTimersByTime(5000);
    expect(m.take()).toEqual([]);
  });

  it('updateConfig to another channel turns off old lights, re-mutes and re-lights on the new channel', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ channel: 1, muteChannel: true }));
    d.render(frame({ now: [60] }));
    m.take();
    d.updateConfig(cfg({ channel: 2, muteChannel: true }));
    expect(m.take()).toEqual([
      [0x80, 60, 0],
      [0xb0, 123, 0],
      [0xb0, 7, 100], // restore old channel volume
      [0xb1, 7, 0], // mute new channel
      [0x91, 60, 100],
    ]);
  });

  it('updateConfig with a new range refits the current frame; toggling mute off restores CC7', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ muteChannel: true, lowest: 36, highest: 96 }));
    d.render(frame({ now: [40] }));
    m.take();
    d.updateConfig(cfg({ muteChannel: false, lowest: 48, highest: 72 }));
    expect(m.take()).toEqual([[0xb0, 7, 100], [0x80, 40, 0], [0x90, 52, 100]]);
  });

  it('updateConfig to disabled turns everything off and ignores renders', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg());
    d.render(frame({ now: [60, 62] }));
    m.take();
    d.updateConfig(cfg({ enabled: false }));
    expect(m.take()).toEqual([[0x80, 60, 0], [0x80, 62, 0], [0xb0, 123, 0]]);
    d.render(frame({ now: [64] }));
    d.celebrate();
    vi.advanceTimersByTime(5000);
    expect(m.take()).toEqual([]);
  });

  it('sanitises channel and velocity', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ channel: 99, velocity: 500 }));
    d.render(frame({ now: [60] }));
    expect(m.take()).toEqual([[0x9f, 60, 127]]);
  });

  it('dispose() clears, restores muted volume, and becomes inert', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ muteChannel: true }));
    d.render(frame({ now: [60, 62] }));
    m.take();
    d.dispose();
    expect(m.take()).toEqual([[0x80, 60, 0], [0x80, 62, 0], [0xb0, 123, 0], [0xb0, 7, 100]]);
    d.render(frame({ now: [60] }));
    d.clear();
    d.dispose();
    vi.advanceTimersByTime(5000);
    expect(m.take()).toEqual([]);
  });

  it('uses injected timers when provided', () => {
    const m = fakeMidi();
    const pending: { fn: () => void; ms: number }[] = [];
    const timers = {
      setTimeout: ((fn: () => void, ms?: number) => {
        pending.push({ fn, ms: ms ?? 0 });
        return pending.length;
      }) as unknown as typeof setTimeout,
      clearTimeout: (() => undefined) as typeof clearTimeout,
    };
    const d = new MidiChannelLightDriver(m, cfg({ lowest: 60, highest: 61 }), timers);
    d.celebrate();
    expect(pending.length).toBeGreaterThan(0); // the sweep runs on the injected timers
    m.take();
    while (pending.length) pending.shift()!.fn();
    expect(m.take().some((b) => b[0] === 0x80)).toBe(true);
  });
});

describe('MidiChannelLightDriver when the output is not reachable yet', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retries a dropped channel mute before lighting keys (MIDI access not granted yet at start)', () => {
    const m = unpluggableMidi();
    const d = new MidiChannelLightDriver(m, cfg({ muteChannel: true, channel: 4 }));
    expect(m.sent).toEqual([]); // dropped
    m.online = true;
    d.render(frame({ now: [60] }));
    expect(m.sent).toEqual([[0xb3, 7, 0], [0x93, 60, 100]]); // mute first, then the light
    d.render(frame({ now: [60, 64] }));
    expect(m.sent.slice(2)).toEqual([[0x93, 64, 100]]); // muted once only
  });

  it('resync() re-mutes and re-lights after the piano is switched off and on again', () => {
    const m = unpluggableMidi();
    m.online = true;
    const d = new MidiChannelLightDriver(m, cfg({ muteChannel: true, channel: 1 }));
    d.render(frame({ now: [60, 64, 67] }));
    m.online = false; // piano switched off: it forgets its mute and lights
    d.render(frame({ now: [60, 64, 67] }));
    m.online = true;
    m.sent.length = 0;
    d.resync();
    expect(m.sent).toEqual([[0xb0, 7, 0], [0x90, 60, 100], [0x90, 64, 100], [0x90, 67, 100]]);
  });

  it('a note-on dropped while unplugged is sent on the next render instead of being treated as lit', () => {
    const m = unpluggableMidi();
    const d = new MidiChannelLightDriver(m, cfg());
    d.render(frame({ now: [60] }));
    m.online = true;
    d.render(frame({ now: [60] }));
    expect(m.sent).toEqual([[0x90, 60, 100]]);
  });

  it('release() turns lights off and restores the channel volume; the next render mutes again', () => {
    const m = fakeMidi();
    const d = new MidiChannelLightDriver(m, cfg({ muteChannel: true, channel: 2 }));
    d.render(frame({ now: [60] }));
    m.take();
    d.release();
    expect(m.take()).toEqual([[0x81, 60, 0], [0xb1, 123, 0], [0xb1, 7, 100]]);
    d.render(frame({ now: [62] }));
    expect(m.take()).toEqual([[0xb1, 7, 0], [0x91, 62, 100]]);
    d.dispose();
    expect(m.take()).toEqual([[0x81, 62, 0], [0xb1, 123, 0], [0xb1, 7, 100]]);
  });
});

describe('probeChannel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lights the note on the given channel, then turns it off after ms', () => {
    const m = fakeMidi();
    probeChannel(m, 'out-1', 5, 64, 500);
    expect(m.sent).toEqual([{ bytes: [0x94, 64, 127], outputId: 'out-1' }]);
    vi.advanceTimersByTime(499);
    expect(m.sent).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(m.sent[1]).toEqual({ bytes: [0x84, 64, 0], outputId: 'out-1' });
  });

  it('defaults to middle C', () => {
    const m = fakeMidi();
    probeChannel(m, 'o', 1);
    vi.runAllTimers();
    expect(m.take()).toEqual([[0x90, 60, 127], [0x80, 60, 0]]);
  });

  it('stop() sends the note-off at once and cancels the scheduled one, so a re-flash is not cut short', () => {
    const m = fakeMidi();
    const stop = probeChannel(m, 'o', 1, 60, 600);
    vi.advanceTimersByTime(500);
    stop();
    expect(m.take()).toEqual([[0x90, 60, 127], [0x80, 60, 0]]);
    probeChannel(m, 'o', 1, 60, 600); // "Flash again"
    vi.advanceTimersByTime(300); // the first probe's old 600 ms deadline has passed
    expect(m.take()).toEqual([[0x90, 60, 127]]); // still lit
    vi.advanceTimersByTime(300);
    expect(m.take()).toEqual([[0x80, 60, 0]]);
    stop(); // idempotent
    expect(m.take()).toEqual([]);
  });

  it('ignores invalid channels and notes', () => {
    const m = fakeMidi();
    probeChannel(m, 'o', 0)();
    probeChannel(m, 'o', 17);
    probeChannel(m, 'o', 2, 128);
    vi.runAllTimers();
    expect(m.sent).toEqual([]);
  });
});
