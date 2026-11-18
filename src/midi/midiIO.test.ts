// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MidiPortInfo, NoteInput } from '../core/types';
import { COMPUTER_KEYMAP, COMPUTER_KEYBOARD_VELOCITY, MidiManager, OCTAVE_DOWN_KEY, OCTAVE_UP_KEY, PEDAL_KEY, type MidiNavigatorLike } from './midiIO';

// ─── Fakes ─────────────────────────────────────────────────────────────────────

type PortState = 'connected' | 'disconnected';

class FakeInput {
  readonly type = 'input';
  state: PortState = 'connected';
  onmidimessage: ((e: { data: Uint8Array | null; timeStamp: number }) => void) | null = null;
  constructor(readonly id: string, readonly name: string | null, readonly manufacturer: string | null = 'Acme') {}
  emit(bytes: number[], timeStamp = 1000): void {
    this.onmidimessage?.({ data: new Uint8Array(bytes), timeStamp });
  }
}

class FakeOutput {
  readonly type = 'output';
  state: PortState = 'connected';
  sent: { bytes: number[]; timestamp?: number }[] = [];
  throwOnSend = false;
  constructor(readonly id: string, readonly name: string | null, readonly manufacturer: string | null = 'Acme') {}
  send(bytes: number[], timestamp?: number): void {
    if (this.throwOnSend) throw new Error('InvalidStateError');
    this.sent.push(timestamp === undefined ? { bytes } : { bytes, timestamp });
  }
}

class FakeAccess {
  readonly sysexEnabled = false;
  inputs = new Map<string, FakeInput>();
  outputs = new Map<string, FakeOutput>();
  onstatechange: ((e: { port: FakeInput | FakeOutput }) => void) | null = null;
  addInput(i: FakeInput): FakeInput {
    this.inputs.set(i.id, i);
    return i;
  }
  addOutput(o: FakeOutput): FakeOutput {
    this.outputs.set(o.id, o);
    return o;
  }
  plugIn(port: FakeInput | FakeOutput): void {
    port.state = 'connected';
    if (port instanceof FakeInput) this.inputs.set(port.id, port);
    else this.outputs.set(port.id, port);
    this.onstatechange?.({ port });
  }
  unplug(port: FakeInput | FakeOutput): void {
    port.state = 'disconnected'; // Chrome keeps the port in the map
    this.onstatechange?.({ port });
  }
}

function fakeNav(access: FakeAccess): MidiNavigatorLike & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    requestMIDIAccess: (options?: MIDIOptions) => {
      calls.push(options);
      return Promise.resolve(access as unknown as MIDIAccess);
    },
  };
}

async function setup(): Promise<{ mgr: MidiManager; access: FakeAccess; piano: FakeInput; out: FakeOutput; notes: NoteInput[] }> {
  const access = new FakeAccess();
  const piano = access.addInput(new FakeInput('in-1', 'Digital Piano'));
  const out = access.addOutput(new FakeOutput('out-1', 'Digital Piano'));
  const mgr = new MidiManager(fakeNav(access));
  const res = await mgr.init();
  expect(res).toEqual({ ok: true });
  const notes: NoteInput[] = [];
  mgr.onNote((e) => notes.push(e));
  return { mgr, access, piano, out, notes };
}

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('COMPUTER_KEYMAP', () => {
  it('maps two rows like a piano from C to E an octave up', () => {
    const expected: [string, number][] = [
      ['a', 0], ['w', 1], ['s', 2], ['e', 3], ['d', 4], ['f', 5], ['t', 6], ['g', 7], ['y', 8], ['h', 9],
      ['u', 10], ['j', 11], ['k', 12], ['o', 13], ['l', 14], ['p', 15], [';', 16],
    ];
    expect(Object.entries(COMPUTER_KEYMAP).sort((a, b) => a[1] - b[1])).toEqual(expected);
  });

  it('white keys are on the home row (C D E F G A B C D E)', () => {
    const white = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';'].map((k) => 60 + COMPUTER_KEYMAP[k]);
    expect(white).toEqual([60, 62, 64, 65, 67, 69, 71, 72, 74, 76]);
  });
});

describe('MidiManager init / support', () => {
  it('requests access without sysex', async () => {
    const access = new FakeAccess();
    const nav = fakeNav(access);
    const mgr = new MidiManager(nav);
    await mgr.init();
    expect(nav.calls).toEqual([{ sysex: false }]);
  });

  it('resolves with ok:false when Web MIDI is not available (virtual input still works)', async () => {
    const mgr = new MidiManager({});
    const res = await mgr.init();
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/not available/i);
    expect(mgr.inputs()).toEqual([]);
    expect(mgr.outputs()).toEqual([]);
    const got: NoteInput[] = [];
    mgr.onNote((e) => got.push(e));
    mgr.inject({ type: 'on', midi: 60, velocity: 90, source: 'screen', timeMs: 5 });
    expect(got).toEqual([{ type: 'on', midi: 60, velocity: 90, timeMs: 5, source: 'screen' }]);
  });

  it('null navigator = unsupported', async () => {
    const res = await new MidiManager(null).init();
    expect(res.ok).toBe(false);
  });

  it('resolves with a friendly error when permission is denied, and allows retry', async () => {
    let deny = true;
    const access = new FakeAccess();
    access.addInput(new FakeInput('in-1', 'Piano'));
    const nav: MidiNavigatorLike = {
      requestMIDIAccess: () =>
        deny
          ? Promise.reject(Object.assign(new Error('denied'), { name: 'SecurityError' }))
          : Promise.resolve(access as unknown as MIDIAccess),
    };
    const mgr = new MidiManager(nav);
    const res = await mgr.init();
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/blocked/i);
    deny = false;
    expect(await mgr.init()).toEqual({ ok: true });
    expect(mgr.inputs().map((p) => p.id)).toEqual(['in-1']);
  });

  it('concurrent init calls share one request', async () => {
    const access = new FakeAccess();
    const nav = fakeNav(access);
    const mgr = new MidiManager(nav);
    const [a, b] = await Promise.all([mgr.init(), mgr.init()]);
    expect(a.ok && b.ok).toBe(true);
    expect(nav.calls).toHaveLength(1);
  });

  it('isSupported reflects the global navigator', () => {
    const had = 'requestMIDIAccess' in navigator;
    expect(MidiManager.isSupported()).toBe(had);
  });

  it('lists connected ports with names and manufacturers, hiding disconnected ones', async () => {
    const access = new FakeAccess();
    access.addInput(new FakeInput('a', 'Piano', 'Yamaha'));
    access.addInput(new FakeInput('b', null, ''));
    const gone = access.addInput(new FakeInput('c', 'Old'));
    gone.state = 'disconnected';
    access.addOutput(new FakeOutput('o', 'Piano', 'Yamaha'));
    const mgr = new MidiManager(fakeNav(access));
    await mgr.init();
    expect(mgr.inputs()).toEqual([
      { id: 'a', name: 'Piano', manufacturer: 'Yamaha' },
      { id: 'b', name: 'MIDI input' },
    ]);
    expect(mgr.outputs()).toEqual([{ id: 'o', name: 'Piano', manufacturer: 'Yamaha' }]);
  });
});

describe('MidiManager MIDI input parsing', () => {
  it('note-on 0x90 on any channel → on, with event timestamp', async () => {
    const { piano, notes } = await setup();
    piano.emit([0x90, 60, 100], 1234.5);
    piano.emit([0x93, 64, 80], 1300); // channel 4
    piano.emit([0x9f, 67, 1], 1400); // channel 16
    expect(notes).toEqual([
      { type: 'on', midi: 60, velocity: 100, timeMs: 1234.5, source: 'midi', inputId: 'in-1' },
      { type: 'on', midi: 64, velocity: 80, timeMs: 1300, source: 'midi', inputId: 'in-1' },
      { type: 'on', midi: 67, velocity: 1, timeMs: 1400, source: 'midi', inputId: 'in-1' },
    ]);
  });

  it('note-on with velocity 0 is delivered as off', async () => {
    const { piano, notes } = await setup();
    piano.emit([0x90, 60, 100]);
    piano.emit([0x90, 60, 0], 2000);
    expect(notes[1]).toEqual({ type: 'off', midi: 60, velocity: 0, timeMs: 2000, source: 'midi', inputId: 'in-1' });
  });

  it('note-off 0x80 on any channel → off with release velocity', async () => {
    const { piano, notes } = await setup();
    piano.emit([0x85, 72, 64], 3000);
    expect(notes).toEqual([{ type: 'off', midi: 72, velocity: 64, timeMs: 3000, source: 'midi', inputId: 'in-1' }]);
  });

  it('falls back to performance.now() when the event has no usable timestamp', async () => {
    const { piano, notes } = await setup();
    const spy = vi.spyOn(performance, 'now').mockReturnValue(777);
    piano.emit([0x90, 60, 100], 0);
    spy.mockRestore();
    expect(notes[0].timeMs).toBe(777);
  });

  it('ignores system messages, other channel messages and truncated messages', async () => {
    const { piano, notes } = await setup();
    piano.emit([0xf8]); // clock
    piano.emit([0xfe]); // active sensing
    piano.emit([0xf0, 0x7e, 0xf7]); // sysex
    piano.emit([0xe0, 0, 64]); // pitch bend
    piano.emit([0xc0, 5]); // program change
    piano.emit([0x90, 60]); // truncated
    piano.emit([60, 100]); // data bytes without status
    piano.onmidimessage?.({ data: null, timeStamp: 1 });
    expect(notes).toEqual([]);
  });

  it('CC64 sustain reports state changes only (≥64 = down)', async () => {
    const { mgr, piano } = await setup();
    const pedal: boolean[] = [];
    mgr.onSustain((d) => pedal.push(d));
    piano.emit([0xb0, 64, 127]);
    piano.emit([0xb0, 64, 100]); // still down (half-pedal stream)
    piano.emit([0xb2, 64, 30]); // up, channel 3
    piano.emit([0xb0, 64, 0]); // still up
    piano.emit([0xb0, 64, 64]); // threshold = down
    piano.emit([0xb0, 7, 100]); // volume CC ignored
    expect(pedal).toEqual([true, false, true]);
  });

  it('device "all notes off" (CC123) releases notes held on that input', async () => {
    const { piano, notes } = await setup();
    piano.emit([0x90, 60, 100]);
    piano.emit([0x90, 64, 100]);
    notes.length = 0;
    piano.emit([0xb0, 123, 0], 5000);
    expect(notes.map((n) => [n.type, n.midi])).toEqual([['off', 60], ['off', 64]]);
  });

  it('Dual/Layer pianos (same key on two channels) produce one note per key', async () => {
    const { piano, notes } = await setup();
    piano.emit([0x90, 60, 100], 1000); // main voice, ch 1
    piano.emit([0x91, 60, 90], 1000); // layer voice, ch 2
    piano.emit([0x80, 60, 0], 1500); // ch 1 up first: the key is still held on ch 2
    expect(notes.map((n) => [n.type, n.midi])).toEqual([['on', 60]]);
    piano.emit([0x81, 60, 0], 1500); // last channel releases → off
    expect(notes.map((n) => [n.type, n.midi])).toEqual([['on', 60], ['off', 60]]);
    // A fresh press works again, and CC123 on the other channel doesn't release ch 1's notes.
    piano.emit([0x90, 62, 100], 2000);
    piano.emit([0xb1, 123, 0], 2100);
    expect(notes).toHaveLength(3);
    piano.emit([0xb0, 123, 0], 2200);
    expect(notes.map((n) => [n.type, n.midi])).toEqual([['on', 60], ['off', 60], ['on', 62], ['off', 62]]);
  });

  it('a repeated note-on on the same channel is still reported (re-strike)', async () => {
    const { piano, notes } = await setup();
    piano.emit([0x90, 60, 100]);
    piano.emit([0x90, 60, 90]);
    expect(notes.map((n) => [n.type, n.midi])).toEqual([['on', 60], ['on', 60]]);
  });

  it('unsubscribe stops delivery and a throwing listener does not break others', async () => {
    const { mgr, piano, notes } = await setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mgr.onNote(() => {
      throw new Error('boom');
    });
    const seen: number[] = [];
    const off = mgr.onNote((e) => seen.push(e.midi));
    piano.emit([0x90, 60, 100]);
    off();
    piano.emit([0x90, 62, 100]);
    expect(seen).toEqual([60]);
    expect(notes.map((n) => n.midi)).toEqual([60, 62]);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('MidiManager input selection', () => {
  it('null listens to all inputs; an id listens to that input only', async () => {
    const { mgr, access, piano, notes } = await setup();
    const pads = access.addInput(new FakeInput('in-2', 'Pads'));
    access.plugIn(pads);
    piano.emit([0x90, 60, 100]);
    pads.emit([0x90, 36, 100]);
    expect(notes.map((n) => n.midi)).toEqual([60, 36]);

    notes.length = 0;
    mgr.selectInput('in-2');
    expect(piano.onmidimessage).toBeNull();
    expect(notes.map((n) => [n.type, n.midi])).toEqual([['off', 60]]); // held note released
    notes.length = 0;
    piano.emit([0x90, 61, 100]);
    pads.emit([0x90, 37, 100]);
    expect(notes.map((n) => n.midi)).toEqual([37]);

    notes.length = 0;
    mgr.selectInput(null);
    piano.emit([0x90, 62, 100]);
    expect(notes.map((n) => n.midi)).toEqual([62]);
  });

  it('switching away from an input releases the notes it was holding', async () => {
    const { mgr, access, piano, notes } = await setup();
    access.plugIn(new FakeInput('in-2', 'Pads'));
    piano.emit([0x90, 60, 100]);
    piano.emit([0x90, 67, 100]);
    notes.length = 0;
    mgr.selectInput('in-2');
    expect(notes.map((n) => [n.type, n.midi])).toEqual([['off', 60], ['off', 67]]);
  });

  it('a selected input that is not connected falls back to listening to all', async () => {
    const { mgr, piano, notes } = await setup();
    mgr.selectInput('missing');
    piano.emit([0x90, 60, 100]);
    expect(notes).toHaveLength(1);
  });
});

describe('MidiManager hot-plug', () => {
  it('reports newly connected ports and starts listening to them', async () => {
    const { mgr, access, notes } = await setup();
    const changes: MidiPortInfo[][] = [];
    mgr.onDevicesChanged((c) => changes.push(c));
    const keys = new FakeInput('in-9', 'Stage Keys', 'Roland');
    const keysOut = new FakeOutput('out-9', 'Stage Keys', 'Roland');
    access.inputs.set(keys.id, keys);
    access.plugIn(keysOut); // both ports present at this statechange
    expect(changes).toEqual([[
      { id: 'in-9', name: 'Stage Keys', manufacturer: 'Roland' },
      { id: 'out-9', name: 'Stage Keys', manufacturer: 'Roland' },
    ]]);
    keys.emit([0x90, 48, 90]);
    expect(notes.map((n) => n.midi)).toEqual([48]);
    expect(mgr.inputs().map((p) => p.id)).toContain('in-9');
  });

  it('ignores statechange events that do not change the device list (port opened)', async () => {
    const { mgr, access, piano } = await setup();
    const cb = vi.fn();
    mgr.onDevicesChanged(cb);
    access.onstatechange?.({ port: piano });
    expect(cb).not.toHaveBeenCalled();
  });

  it('unplugging reports an empty "connected" list, releases held notes and sustain', async () => {
    const { mgr, access, piano, out, notes } = await setup();
    const pedal: boolean[] = [];
    mgr.onSustain((d) => pedal.push(d));
    const changes: MidiPortInfo[][] = [];
    mgr.onDevicesChanged((c) => changes.push(c));
    piano.emit([0x90, 60, 100]);
    piano.emit([0xb0, 64, 127]);
    notes.length = 0;
    access.unplug(piano);
    expect(changes).toEqual([[]]);
    expect(notes.map((n) => [n.type, n.midi])).toEqual([['off', 60]]);
    expect(pedal).toEqual([true, false]);
    expect(mgr.inputs()).toEqual([]);
    expect(mgr.outputs().map((p) => p.id)).toEqual([out.id]);
  });

  it('re-plugging the same device reports it again', async () => {
    const { mgr, access, piano } = await setup();
    const changes: MidiPortInfo[][] = [];
    mgr.onDevicesChanged((c) => changes.push(c));
    access.unplug(piano);
    access.plugIn(piano);
    expect(changes[1]).toEqual([{ id: 'in-1', name: 'Digital Piano', manufacturer: 'Acme' }]);
  });
});

describe('MidiManager output', () => {
  it('send goes to the selected output, or to an explicit output id, with optional timestamp', async () => {
    const { mgr, access, out } = await setup();
    const lights = access.addOutput(new FakeOutput('out-2', 'Lights'));
    mgr.send([0x90, 60, 100]); // nothing selected → no-op
    expect(out.sent).toEqual([]);
    mgr.selectOutput('out-1');
    expect(mgr.selectedOutputId()).toBe('out-1');
    mgr.send([0x90, 60, 100]);
    mgr.send([0x80, 60, 0], undefined, 500);
    mgr.send([0x9f, 64, 100], 'out-2');
    expect(out.sent).toEqual([{ bytes: [0x90, 60, 100] }, { bytes: [0x80, 60, 0], timestamp: 500 }]);
    expect(lights.sent).toEqual([{ bytes: [0x9f, 64, 100] }]);
    mgr.selectOutput(null);
    expect(mgr.selectedOutputId()).toBeNull();
  });

  it('send is a no-op for unknown/disconnected outputs and swallows port errors', async () => {
    const { mgr, access, out } = await setup();
    expect(mgr.send([0x90, 60, 100], 'nope')).toBe(false);
    access.unplug(out);
    expect(mgr.send([0x90, 60, 100], 'out-1')).toBe(false);
    expect(out.sent).toEqual([]);
    access.plugIn(out);
    expect(mgr.send([0x90, 60, 100], 'out-1')).toBe(true);
    out.throwOnSend = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(() => mgr.send([0x90, 60, 100], 'out-1')).not.toThrow();
    expect(mgr.send([0x90, 60, 100], 'out-1')).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('send before init is a no-op', () => {
    const mgr = new MidiManager(null);
    expect(() => mgr.send([0x90, 60, 100], 'x')).not.toThrow();
    expect(mgr.send([0x90, 60, 100], 'x')).toBe(false); // dropped — callers can retry
  });
});

describe('MidiManager inject', () => {
  it('routes virtual notes to the same listeners as MIDI', async () => {
    const { mgr, piano, notes } = await setup();
    piano.emit([0x90, 60, 100], 10);
    mgr.inject({ type: 'on', midi: 64, velocity: 80, source: 'screen', timeMs: 20 });
    mgr.inject({ type: 'off', midi: 64, velocity: 0, source: 'screen', timeMs: 30 });
    expect(notes.map((n) => [n.source, n.type, n.midi, n.timeMs])).toEqual([
      ['midi', 'on', 60, 10],
      ['screen', 'on', 64, 20],
      ['screen', 'off', 64, 30],
    ]);
  });

  it('defaults timeMs to performance.now(), turns velocity-0 on into off, clamps velocity', () => {
    const mgr = new MidiManager(null);
    const got: NoteInput[] = [];
    mgr.onNote((e) => got.push(e));
    const spy = vi.spyOn(performance, 'now').mockReturnValue(42);
    mgr.inject({ type: 'on', midi: 60, velocity: 0, source: 'screen' });
    mgr.inject({ type: 'on', midi: 61, velocity: 300, source: 'screen' });
    spy.mockRestore();
    expect(got).toEqual([
      { type: 'off', midi: 60, velocity: 0, timeMs: 42, source: 'screen' },
      { type: 'on', midi: 61, velocity: 127, timeMs: 42, source: 'screen' },
    ]);
  });

  it('ignores invalid note numbers', () => {
    const mgr = new MidiManager(null);
    const cb = vi.fn();
    mgr.onNote(cb);
    mgr.inject({ type: 'on', midi: -1, velocity: 80, source: 'screen' });
    mgr.inject({ type: 'on', midi: 128, velocity: 80, source: 'screen' });
    mgr.inject({ type: 'on', midi: 60.5, velocity: 80, source: 'screen' });
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('MidiManager computer keyboard', () => {
  let mgr: MidiManager;
  let got: NoteInput[];
  let detach: () => void;

  const down = (code: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const e = new KeyboardEvent('keydown', { code, key: code.replace(/^Key/, '').toLowerCase(), bubbles: true, cancelable: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(e);
    return e;
  };
  const up = (code: string): void => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  };
  const played = (): [string, number][] => got.map((n) => [n.type, n.midi]);

  beforeEach(() => {
    document.body.innerHTML = '';
    mgr = new MidiManager(null);
    got = [];
    mgr.onNote((e) => got.push(e));
    detach = mgr.attachComputerKeyboard(window);
  });
  afterEach(() => {
    detach();
    mgr.dispose();
  });

  it('keydown/keyup play and release notes from middle C', () => {
    const e = down('KeyA');
    up('KeyA');
    down('KeyW');
    down('KeyK');
    down('Semicolon', { key: ';' });
    expect(played()).toEqual([['on', 60], ['off', 60], ['on', 61], ['on', 72], ['on', 76]]);
    expect(got[0]).toMatchObject({ source: 'keyboard', velocity: COMPUTER_KEYBOARD_VELOCITY });
    expect(e.defaultPrevented).toBe(true);
  });

  it('ignores key repeat', () => {
    down('KeyD');
    down('KeyD', { repeat: true });
    down('KeyD', { repeat: true });
    expect(played()).toEqual([['on', 64]]);
  });

  it('ignores unmapped keys and shortcuts with modifiers', () => {
    const e = down('KeyQ');
    down('KeyA', { metaKey: true });
    down('KeyS', { ctrlKey: true });
    down('Digit1', { key: '1' });
    expect(got).toEqual([]);
    expect(e.defaultPrevented).toBe(false);
  });

  it('uses the physical key position (code) and falls back to key when code is absent', () => {
    down('KeyA', { key: 'q' }); // AZERTY: physical A position prints "q"
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'G' })); // no code, shifted letter
    expect(played()).toEqual([['on', 60], ['on', 67]]);
  });

  it('z/x shift the octave; keyup releases the note it started', () => {
    down('KeyA');
    down('KeyX');
    up('KeyX');
    up('KeyA'); // releases 60 even though octave is now +1
    down('KeyA');
    up('KeyA');
    down('KeyZ');
    down('KeyZ', { repeat: true }); // repeat ignored
    down('KeyZ');
    down('KeyA');
    expect(played()).toEqual([['on', 60], ['off', 60], ['on', 72], ['off', 72], ['on', 48]]);
  });

  it('octave shifting stops at the MIDI range edges', () => {
    for (let i = 0; i < 10; i++) {
      down('KeyX');
      up('KeyX');
    }
    down('Semicolon', { key: ';' });
    down('KeyA');
    expect(played()).toEqual([['on', 124], ['on', 108]]);
    got.length = 0;
    for (let i = 0; i < 20; i++) {
      down('KeyZ');
      up('KeyZ');
    }
    up('KeyA');
    down('KeyA');
    expect(played()).toEqual([['off', 108], ['on', 0]]);
  });

  it('honours a custom base note', () => {
    detach();
    const d2 = mgr.attachComputerKeyboard(window, 48);
    down('KeyH');
    d2();
    expect(played()).toEqual([['on', 57], ['off', 57]]);
  });

  it('ignores typing in inputs, textareas and contenteditable', () => {
    const els: HTMLElement[] = [
      document.createElement('input'),
      document.createElement('textarea'),
    ];
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const inner = document.createElement('span');
    editable.appendChild(inner);
    els.push(editable);
    for (const el of els) {
      document.body.appendChild(el);
      el.tabIndex = 0;
      el.focus();
      const e = down('KeyA');
      expect(e.defaultPrevented).toBe(false);
      up('KeyA');
      el.blur();
    }
    // Event targeted at an element inside a contenteditable
    inner.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS', bubbles: true }));
    expect(got).toEqual([]);
  });

  it('still plays when a select has focus, and stops its typeahead from changing the value', () => {
    const sel = document.createElement('select');
    for (const v of ['a-option', 'd-option', 'f-option']) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      sel.appendChild(o);
    }
    document.body.appendChild(sel);
    sel.focus();
    const e = down('KeyD');
    up('KeyD');
    expect(played()).toEqual([['on', 64], ['off', 64]]);
    expect(e.defaultPrevented).toBe(true); // no typeahead → no accidental setting change
    expect(sel.value).toBe('a-option');
  });

  it('still plays when a checkbox or button has focus', () => {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    document.body.appendChild(cb);
    cb.focus();
    down('KeyA');
    expect(played()).toEqual([['on', 60]]);
  });

  it('releases held notes when the window loses focus', () => {
    down('KeyA');
    down('KeyD');
    window.dispatchEvent(new Event('blur'));
    expect(played()).toEqual([['on', 60], ['on', 64], ['off', 60], ['off', 64]]);
    up('KeyA'); // no double off
    expect(got).toHaveLength(4);
  });

  it('detach removes listeners and releases held notes', () => {
    down('KeyG');
    detach();
    down('KeyA');
    expect(played()).toEqual([['on', 67], ['off', 67]]);
  });

  it('dispose detaches keyboards too', () => {
    down('KeyG');
    mgr.dispose();
    down('KeyA');
    expect(played()).toEqual([['on', 67], ['off', 67]]);
  });
});

describe('MidiManager dispose', () => {
  it('stops listening to inputs and device changes', async () => {
    const { mgr, access, piano, notes } = await setup();
    mgr.dispose();
    expect(piano.onmidimessage).toBeNull();
    expect(access.onstatechange).toBeNull();
    piano.emit([0x90, 60, 100]);
    expect(notes).toEqual([]);
  });
});

describe('MidiManager virtual sustain pedal', () => {
  let mgr: MidiManager;
  let pedal: boolean[];
  let detach: () => void;

  const down = (code: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const key = code === 'Space' ? ' ' : code.replace(/^Key/, '').toLowerCase();
    const e = new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(e);
    return e;
  };
  const up = (code: string): void => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  };
  const focus = (html: string): HTMLElement => {
    document.body.innerHTML = html;
    const el = document.body.firstElementChild as HTMLElement;
    el.focus();
    expect(document.activeElement).toBe(el);
    return el;
  };

  beforeEach(() => {
    document.body.innerHTML = '';
    mgr = new MidiManager(null);
    pedal = [];
    mgr.onSustain((d) => pedal.push(d));
    detach = mgr.attachVirtualPedal(window);
  });
  afterEach(() => {
    detach();
    mgr.dispose();
  });

  it('the pedal key is V, a letter the note keys and octave keys do not use', () => {
    expect(PEDAL_KEY).toBe('v');
    expect(Object.keys(COMPUTER_KEYMAP)).not.toContain(PEDAL_KEY);
    expect([OCTAVE_DOWN_KEY, OCTAVE_UP_KEY]).not.toContain(PEDAL_KEY);
  });

  it('Space holds the pedal while nothing is focused, and goes through the sustain path', () => {
    const e = down('Space');
    expect(e.defaultPrevented).toBe(true); // no page scroll
    expect(mgr.isSustainDown()).toBe(true);
    down('Space', { repeat: true });
    up('Space');
    expect(mgr.isSustainDown()).toBe(false);
    expect(pedal).toEqual([true, false]);
    expect(mgr.realPedalSeen()).toBe(false);
  });

  it('Space is never taken from a focused control', () => {
    const controls = [
      '<button>Stop</button>', '<input type="text">', '<input type="checkbox">', '<select><option>a</option></select>',
      '<textarea></textarea>', '<a href="#x">link</a>', '<div role="button" tabindex="0">key</div>', '<div tabindex="0">key</div>',
      '<div contenteditable="true">x</div>',
    ];
    for (const html of controls) {
      focus(html);
      const e = down('Space');
      up('Space');
      expect(e.defaultPrevented, html).toBe(false);
    }
    expect(pedal).toEqual([]);
  });

  it('Space still works on something focused from code that is not a control (tabindex -1)', () => {
    focus('<h2 tabindex="-1">Heading</h2>');
    down('Space');
    expect(mgr.isSustainDown()).toBe(true);
    up('Space');
    expect(pedal).toEqual([true, false]);
  });

  it('V holds the pedal, also with a button focused — but not while typing or with a modifier', () => {
    focus('<button>Stop</button>');
    const e = down('KeyV');
    expect(e.defaultPrevented).toBe(true);
    expect(mgr.isSustainDown()).toBe(true);
    up('KeyV');
    focus('<input type="text">');
    down('KeyV');
    up('KeyV');
    document.body.innerHTML = '';
    down('KeyV', { metaKey: true });
    down('Space', { ctrlKey: true });
    expect(pedal).toEqual([true, false]);
  });

  it('Space and V together: the pedal stays down until both are up', () => {
    down('Space');
    down('KeyV');
    up('Space');
    expect(mgr.isSustainDown()).toBe(true);
    up('KeyV');
    expect(pedal).toEqual([true, false]);
  });

  it('comes up when the window loses focus, on detach and on dispose (no stuck pedal)', () => {
    down('Space');
    window.dispatchEvent(new Event('blur'));
    expect(pedal).toEqual([true, false]);
    down('KeyV');
    detach();
    expect(pedal).toEqual([true, false, true, false]);
    down('Space'); // detached: nothing
    expect(pedal).toHaveLength(4);
    const again = mgr.attachVirtualPedal(window);
    down('Space');
    mgr.dispose();
    expect(pedal).toEqual([true, false, true, false, true, false]);
    again();
  });

  it('is only active while attached: without it Space is left alone', () => {
    detach();
    const e = down('Space');
    expect(e.defaultPrevented).toBe(false);
    expect(mgr.isSustainDown()).toBe(false);
  });

  it('the on-screen control and the keys hold the pedal independently', () => {
    mgr.setVirtualSustain(true);
    down('Space');
    up('Space');
    expect(mgr.isSustainDown()).toBe(true);
    mgr.setVirtualSustain(false);
    mgr.setVirtualSustain(false); // letting go twice is harmless
    expect(pedal).toEqual([true, false]);
  });

  it('joins a real pedal: down while either holds it; only CC64 marks a real pedal as seen', async () => {
    const { mgr: m, piano } = await setup();
    const states: boolean[] = [];
    let seen = 0;
    m.onSustain((d) => states.push(d));
    m.onRealPedal(() => seen++);
    m.setVirtualSustain(true, 'screen');
    expect(m.realPedalSeen()).toBe(false);
    piano.emit([0xb0, 64, 127]);
    m.setVirtualSustain(false, 'screen');
    expect(m.isSustainDown()).toBe(true);
    piano.emit([0xb0, 64, 0]);
    piano.emit([0xb0, 64, 127]);
    expect(states).toEqual([true, false, true]);
    expect(m.realPedalSeen()).toBe(true);
    expect(seen).toBe(1);
    m.dispose();
  });
});
