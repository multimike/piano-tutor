/**
 * Web MIDI input/output + virtual input (computer keyboard / on-screen keys, and a virtual sustain
 * pedal: hold Space or V, or the on-screen Pedal control).
 * Works without MIDI support (virtual input only).
 */
import type { Midi, MidiPortInfo, NoteInput } from '../core/types';

/** Computer keyboard → semitone offset from the base note (two rows like a piano):
 *  a w s e d f t g y h u j k o l p ; → C C# D D# E F F# G G# A A# B C C# D D# E */
export const COMPUTER_KEYMAP: Record<string, number> = Object.freeze({
  a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11,
  k: 12, o: 13, l: 14, p: 15, ';': 16,
});

/** Keys that shift the computer-keyboard octave. */
export const OCTAVE_DOWN_KEY = 'z';
export const OCTAVE_UP_KEY = 'x';
/** Velocity used for computer-keyboard notes (same as on-screen keys). */
export const COMPUTER_KEYBOARD_VELOCITY = 80;
/**
 * The virtual sustain pedal's letter key (see attachVirtualPedal): hold V. It is not a note key, and
 * unlike Space it also works while a button has focus.
 */
export const PEDAL_KEY = 'v';
/** Who is holding the virtual pedal: a computer key or the on-screen control. */
export type VirtualPedalSource = 'keyboard' | 'screen';

/** The bit of `navigator` the manager needs; injectable for tests. `Navigator` satisfies it. */
export interface MidiNavigatorLike {
  requestMIDIAccess?: (options?: MIDIOptions) => Promise<MIDIAccess>;
}

const UNSUPPORTED_MESSAGE =
  'Web MIDI is not available in this browser (try Chrome or Edge). You can still play with the computer keyboard or the on-screen keys.';

const KEYMAP_SPAN = Math.max(...Object.values(COMPUTER_KEYMAP));

/** Input types that don't take typed text: letters pressed while they have focus still play notes. */
const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function portInfo(port: MIDIPort, fallbackName: string): MidiPortInfo {
  const info: MidiPortInfo = { id: port.id, name: port.name || fallbackName };
  if (port.manufacturer) info.manufacturer = port.manufacturer;
  return info;
}

function isConnected(port: MIDIPort): boolean {
  // Chrome keeps unplugged ports in the maps with state 'disconnected'.
  return port.state !== 'disconnected';
}

function describeAccessError(err: unknown): string {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
  const message = err instanceof Error ? err.message : err !== undefined && err !== null ? String(err) : '';
  if (name === 'SecurityError' || name === 'NotAllowedError') {
    return 'MIDI access was blocked. Allow MIDI for this site in the browser settings, or play with the computer keyboard.';
  }
  return message ? `MIDI is unavailable: ${message}` : 'MIDI is unavailable.';
}

interface ElementLike {
  tagName: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

function asElement(x: unknown): ElementLike | null {
  if (!x || typeof x !== 'object') return null;
  return typeof (x as { tagName?: unknown }).tagName === 'string' ? (x as ElementLike) : null;
}

/** ARIA roles that take Space themselves. */
const CONTROL_ROLES = new Set([
  'button', 'link', 'checkbox', 'radio', 'switch', 'slider', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'combobox', 'textbox', 'spinbutton', 'listbox',
]);
const CONTROL_TAGS = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'OPTION', 'AUDIO', 'VIDEO']);

/**
 * True when the element is a control that uses Space itself (a button, an input, a select, a link, an
 * on-screen piano key, anything in the tab order or editable). A heading or paragraph focused from
 * code (tabindex="-1") is not a control. The virtual pedal never takes Space from a control.
 */
function isControlElement(x: unknown): boolean {
  const el = asElement(x);
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  if (CONTROL_TAGS.has(tag)) return true;
  if (tag === 'A' && el.getAttribute?.('href') != null) return true;
  if (isEditableElement(el)) return true;
  const role = el.getAttribute?.('role');
  if (role && CONTROL_ROLES.has(role.toLowerCase())) return true;
  const tab = el.getAttribute?.('tabindex');
  if (tab != null && tab !== '' && Number(tab) >= 0) return true;
  return false;
}

function isEditableElement(x: unknown): boolean {
  const el = asElement(x);
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  // SELECT is deliberately not "typing": a focused dropdown (e.g. the one just used in Settings) must
  // not swallow notes, and preventDefault on mapped keys also stops its letter typeahead from
  // silently picking another option.
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute?.('type') ?? 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  if (el.isContentEditable === true) return true;
  if (typeof el.closest === 'function') {
    try {
      if (el.closest('[contenteditable]:not([contenteditable="false"])')) return true;
    } catch {
      /* selector unsupported — treat as not editable */
    }
  }
  return false;
}

/**
 * Which logical key an event refers to. The physical position (`code`) is preferred so the piano
 * layout works on any keyboard layout (AZERTY, Dvorak…); `key` is the fallback when `code` is absent.
 */
function keyOf(e: KeyboardEvent): string | null {
  const code = e.code;
  if (code) {
    const m = /^Key([A-Z])$/.exec(code);
    if (m) return m[1].toLowerCase();
    if (code === 'Semicolon') return ';';
    return null;
  }
  return typeof e.key === 'string' && e.key.length === 1 ? e.key.toLowerCase() : null;
}

export class MidiManager {
  /** `undefined` = use the global `navigator` lazily; `null` = no Web MIDI (virtual input only). */
  private readonly nav: MidiNavigatorLike | null | undefined;
  private access: MIDIAccess | null = null;
  private initPromise: Promise<{ ok: boolean; error?: string }> | null = null;
  private disposed = false;

  private selectedInput: string | null = null;
  private selectedOutput: string | null = null;
  /** Inputs we currently listen to (id → port object we set onmidimessage on). */
  private readonly bound = new Map<string, MIDIInput>();
  /** Port keys ("in:id" / "out:id") seen as connected at the last scan. */
  private known = new Set<string>();
  /**
   * Notes held per MIDI input: pitch → the MIDI channels (0–15) currently holding it. Pianos in
   * Dual/Layer mode send every key on two channels; the app hears one note per key (on when the
   * first channel presses it, off when the last one releases it). Released if the input goes away.
   */
  private readonly heldByInput = new Map<string, Map<Midi, Set<number>>>();
  /** Sustain pedal state per MIDI input; the manager reports "down" if any input holds it. */
  private readonly sustainByInput = new Map<string, boolean>();
  private sustainDown = false;
  /** A real pedal has sent CC64 on some MIDI input (the virtual pedal never sets this). */
  private realPedal = false;
  private readonly realPedalListeners = new Set<() => void>();

  private readonly noteListeners = new Set<(e: NoteInput) => void>();
  private readonly sustainListeners = new Set<(down: boolean) => void>();
  private readonly deviceListeners = new Set<(connected: MidiPortInfo[]) => void>();
  private readonly keyboardDetachers = new Set<() => void>();

  /**
   * @param nav navigator-like object providing `requestMIDIAccess` (tests inject a fake). Omit to use
   *            the browser's `navigator`; pass `null` to force virtual-input-only mode.
   */
  constructor(nav?: MidiNavigatorLike | null) {
    this.nav = nav;
  }

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  /** Request access (sysex: false). Resolves even if unsupported/denied (then only virtual input). */
  async init(): Promise<{ ok: boolean; error?: string }> {
    // Concurrent calls share one request; a failed request may be retried by calling init() again.
    if (!this.initPromise) {
      const p = this.requestAccess();
      this.initPromise = p;
      p.then((res) => {
        if (!res.ok && this.initPromise === p) this.initPromise = null;
      }, () => undefined);
    }
    return this.initPromise;
  }

  private resolveNav(): MidiNavigatorLike | null {
    if (this.nav !== undefined) return this.nav;
    return typeof navigator !== 'undefined' ? navigator : null;
  }

  private async requestAccess(): Promise<{ ok: boolean; error?: string }> {
    if (this.disposed) return { ok: false, error: 'MIDI manager was disposed.' };
    const nav = this.resolveNav();
    const request = nav?.requestMIDIAccess;
    if (!nav || typeof request !== 'function') return { ok: false, error: UNSUPPORTED_MESSAGE };
    try {
      const access = await request.call(nav, { sysex: false });
      if (this.disposed) return { ok: false, error: 'MIDI manager was disposed.' };
      this.attachAccess(access);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: describeAccessError(err) };
    }
  }

  private attachAccess(access: MIDIAccess): void {
    this.access = access;
    access.onstatechange = () => this.handleStateChange();
    this.known = this.scanPortKeys();
    this.rebindInputs();
  }

  private connectedInputs(): MIDIInput[] {
    if (!this.access) return [];
    return [...this.access.inputs.values()].filter(isConnected);
  }

  private connectedOutputs(): MIDIOutput[] {
    if (!this.access) return [];
    return [...this.access.outputs.values()].filter(isConnected);
  }

  private scanPortKeys(): Set<string> {
    const keys = new Set<string>();
    for (const p of this.connectedInputs()) keys.add(`in:${p.id}`);
    for (const p of this.connectedOutputs()) keys.add(`out:${p.id}`);
    return keys;
  }

  inputs(): MidiPortInfo[] {
    return this.connectedInputs().map((p) => portInfo(p, 'MIDI input'));
  }

  outputs(): MidiPortInfo[] {
    return this.connectedOutputs().map((p) => portInfo(p, 'MIDI output'));
  }

  /**
   * null = listen to ALL inputs.
   * If the selected input is not currently connected we listen to all inputs instead (so a newly
   * plugged-in piano works straight away); the selection is kept and re-applied when it reappears.
   */
  selectInput(id: string | null): void {
    this.selectedInput = id;
    this.rebindInputs();
  }

  selectOutput(id: string | null): void {
    this.selectedOutput = id;
  }

  selectedOutputId(): string | null {
    return this.selectedOutput;
  }

  /** Note on/off from any source. Note-on with velocity 0 is delivered as 'off'. Returns unsubscribe. */
  onNote(cb: (e: NoteInput) => void): () => void {
    this.noteListeners.add(cb);
    return () => {
      this.noteListeners.delete(cb);
    };
  }

  /** Sustain pedal (CC64) changes. Only state changes are reported (value ≥ 64 = down). */
  onSustain(cb: (down: boolean) => void): () => void {
    this.sustainListeners.add(cb);
    return () => {
      this.sustainListeners.delete(cb);
    };
  }

  /** Whether the sustain pedal is down right now (on any listened-to input, or the virtual pedal). */
  isSustainDown(): boolean {
    return this.sustainDown;
  }

  /**
   * The virtual sustain pedal, for learners without a MIDI pedal: the on-screen Pedal control
   * (`source` 'screen') and the computer keys (attachVirtualPedal, 'keyboard'). It joins the same
   * sustain state as CC64, so onSustain / isSustainDown — and with them the monitored sound, the
   * session recording and every pedal check — follow it. Each source holds the pedal on its own: it
   * stays down until every source (and every real pedal) has let go.
   */
  setVirtualSustain(down: boolean, source: VirtualPedalSource = 'screen'): void {
    if (this.disposed) return;
    const id = `virtual:${source}`;
    if (down) this.sustainByInput.set(id, true);
    else if (!this.sustainByInput.delete(id)) return;
    this.updateSustain();
  }

  /** True once a real pedal has been seen: a CC64 message from a MIDI input (never the virtual pedal). */
  realPedalSeen(): boolean {
    return this.realPedal;
  }

  /** Called once, the first time a real pedal sends CC64. Returns unsubscribe. */
  onRealPedal(cb: () => void): () => void {
    this.realPedalListeners.add(cb);
    return () => {
      this.realPedalListeners.delete(cb);
    };
  }

  /** Device list changed; `connected` lists ports that just appeared (used to "wake up" the app). */
  onDevicesChanged(cb: (connected: MidiPortInfo[]) => void): () => void {
    this.deviceListeners.add(cb);
    return () => {
      this.deviceListeners.delete(cb);
    };
  }

  /**
   * Send raw bytes to an output (default: selected output). No-op if none.
   * Returns true when the bytes were handed to a connected port, false when they were dropped (no
   * access yet, no/unknown/disconnected output, or the port threw) — callers that need a message to
   * arrive (e.g. the lit-key channel mute) retry later.
   */
  send(bytes: number[], outputId?: string, timestamp?: number): boolean {
    const id = outputId ?? this.selectedOutput;
    if (!id || !this.access) return false;
    const out = this.access.outputs.get(id);
    if (!out || !isConnected(out)) return false;
    try {
      if (timestamp !== undefined && Number.isFinite(timestamp)) out.send(bytes, timestamp);
      else out.send(bytes);
      return true;
    } catch (err) {
      // Port vanished mid-send or invalid bytes: never let a light/backing message crash the app.
      console.warn('MIDI send failed', err);
      return false;
    }
  }

  /**
   * Inject a virtual note (computer keyboard / screen).
   * Invalid note numbers are ignored; velocity is clamped to 0–127 and a note-on with velocity 0
   * is delivered as 'off' (same rule as hardware input).
   */
  inject(e: Omit<NoteInput, 'timeMs'> & { timeMs?: number }): void {
    if (this.disposed) return;
    if (!Number.isInteger(e.midi) || e.midi < 0 || e.midi > 127) return;
    const velocity = Number.isFinite(e.velocity) ? Math.max(0, Math.min(127, Math.round(e.velocity))) : 0;
    const timeMs = e.timeMs !== undefined && Number.isFinite(e.timeMs) ? e.timeMs : nowMs();
    const type = e.type === 'on' && velocity > 0 ? 'on' : 'off';
    this.emitNote({ type, midi: e.midi, velocity, timeMs, source: e.source });
  }

  /**
   * Attach computer-keyboard input to a window. Base note default 60.
   * 'z'/'x' shift octave down/up. Ignores key repeat and typing in inputs/textareas.
   *
   * Details: ignores keys with Ctrl/Alt/Meta (browser shortcuts) and while focus is in a text input,
   * textarea or contenteditable (a focused select still plays, and its typeahead is suppressed). Physical key positions are used (see keyOf). Octave shifts
   * keep the whole mapped span inside MIDI 0–127. A key's note-off always releases the note it
   * started, even if the octave changed in between. Held notes are released on window blur and detach.
   */
  attachComputerKeyboard(target: Window, baseNote = 60): () => void {
    const base = Number.isFinite(baseNote) ? Math.round(baseNote) : 60;
    const held = new Map<string, Midi>();
    let octave = 0;

    const lowestFor = (o: number): number => base + 12 * o;
    const canShift = (o: number): boolean => lowestFor(o) >= 0 && lowestFor(o) + KEYMAP_SPAN <= 127;

    const isTyping = (e: KeyboardEvent): boolean => {
      if (isEditableElement(e.target)) return true;
      const active = target.document?.activeElement;
      return isEditableElement(active);
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = keyOf(e);
      if (!key) return;
      const isOctaveKey = key === OCTAVE_DOWN_KEY || key === OCTAVE_UP_KEY;
      if (!isOctaveKey && !hasOwn(COMPUTER_KEYMAP, key)) return;
      if (isTyping(e)) return;
      e.preventDefault();
      if (e.repeat) return;
      if (isOctaveKey) {
        const next = octave + (key === OCTAVE_UP_KEY ? 1 : -1);
        if (canShift(next)) octave = next;
        return;
      }
      if (held.has(key)) return; // missed keyup / duplicate keydown
      const midi = base + 12 * octave + COMPUTER_KEYMAP[key];
      if (midi < 0 || midi > 127) return;
      held.set(key, midi);
      this.inject({ type: 'on', midi, velocity: COMPUTER_KEYBOARD_VELOCITY, source: 'keyboard' });
    };

    const onKeyUp = (e: KeyboardEvent): void => {
      const key = keyOf(e);
      if (!key) return;
      const midi = held.get(key);
      if (midi === undefined) return;
      held.delete(key);
      this.inject({ type: 'off', midi, velocity: 0, source: 'keyboard' });
    };

    const releaseAll = (): void => {
      const notes = [...held.values()];
      held.clear();
      for (const midi of notes) this.inject({ type: 'off', midi, velocity: 0, source: 'keyboard' });
    };

    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    target.addEventListener('blur', releaseAll);

    let attached = true;
    const detach = (): void => {
      if (!attached) return;
      attached = false;
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', releaseAll);
      releaseAll();
      this.keyboardDetachers.delete(detach);
    };
    this.keyboardDetachers.add(detach);
    return detach;
  }

  /**
   * Attach the virtual pedal's computer keys to a window: hold Space or V ({@link PEDAL_KEY}) for
   * pedal down, let go for pedal up. Screens that use the pedal attach it while they are shown
   * (ui/components/PedalControl), so Space keeps scrolling the page everywhere else.
   *
   * Space is the pedal only when NO control has focus (see isControlElement): a focused button,
   * input, select, link or on-screen piano key keeps its Space. V works with a button focused too,
   * but like the note keys it is ignored while typing in a text box and with Ctrl / Alt / Meta.
   * Key repeat is ignored. The pedal comes up when the key comes up, when the window loses focus and
   * on detach — it can never stay stuck down.
   */
  attachVirtualPedal(target: Window): () => void {
    const held = new Set<'space' | 'letter'>();
    const sync = (): void => this.setVirtualSustain(held.size > 0, 'keyboard');

    const pedalKey = (e: KeyboardEvent): 'space' | 'letter' | null => {
      if (e.code === 'Space' || (!e.code && e.key === ' ')) return 'space';
      return keyOf(e) === PEDAL_KEY ? 'letter' : null;
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = pedalKey(e);
      if (!key) return;
      const active = target.document?.activeElement;
      if (key === 'space') {
        if (isControlElement(e.target) || isControlElement(active)) return;
      } else if (isEditableElement(e.target) || isEditableElement(active)) {
        return;
      }
      e.preventDefault(); // no page scroll (Space) and no select typeahead (V)
      if (e.repeat || held.has(key)) return;
      held.add(key);
      sync();
    };

    const onKeyUp = (e: KeyboardEvent): void => {
      const key = pedalKey(e);
      if (!key || !held.delete(key)) return;
      sync();
    };

    const releaseAll = (): void => {
      if (held.size === 0) return;
      held.clear();
      sync();
    };

    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    target.addEventListener('blur', releaseAll);

    let attached = true;
    const detach = (): void => {
      if (!attached) return;
      attached = false;
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', releaseAll);
      releaseAll();
      this.keyboardDetachers.delete(detach);
    };
    this.keyboardDetachers.add(detach);
    return detach;
  }

  dispose(): void {
    if (this.disposed) return;
    for (const detach of [...this.keyboardDetachers]) detach();
    for (const id of [...this.bound.keys()]) this.unbindInput(id);
    if (this.access) this.access.onstatechange = null;
    this.access = null;
    this.initPromise = null;
    this.known.clear();
    this.disposed = true;
    this.noteListeners.clear();
    this.sustainListeners.clear();
    this.deviceListeners.clear();
    this.realPedalListeners.clear();
  }

  // ─── internals ───────────────────────────────────────────────────────────────

  private rebindInputs(): void {
    const connected = this.connectedInputs();
    const selected = this.selectedInput !== null ? connected.find((p) => p.id === this.selectedInput) : undefined;
    const targets = selected ? [selected] : connected;
    const targetIds = new Set(targets.map((p) => p.id));

    for (const [id, port] of [...this.bound]) {
      const current = targets.find((p) => p.id === id);
      if (!targetIds.has(id) || current !== port) this.unbindInput(id);
    }
    for (const port of targets) {
      if (this.bound.has(port.id)) continue;
      const id = port.id;
      port.onmidimessage = (ev: MIDIMessageEvent) => this.handleMessage(id, ev);
      this.bound.set(id, port);
    }
  }

  /** Stop listening to an input and release whatever it was holding (no stuck notes / pedal). */
  private unbindInput(id: string): void {
    const port = this.bound.get(id);
    if (port) {
      try {
        port.onmidimessage = null;
      } catch {
        /* ignore */
      }
    }
    this.bound.delete(id);
    const held = this.heldByInput.get(id);
    this.heldByInput.delete(id);
    if (held) {
      const t = nowMs();
      for (const midi of [...held.keys()].sort((a, b) => a - b)) {
        this.emitNote({ type: 'off', midi, velocity: 0, timeMs: t, source: 'midi', inputId: id });
      }
    }
    if (this.sustainByInput.delete(id)) this.updateSustain();
  }

  private handleMessage(inputId: string, ev: MIDIMessageEvent): void {
    if (this.disposed) return;
    const data = ev.data;
    if (!data || data.length < 1) return;
    const status = data[0];
    if (status < 0x80 || status >= 0xf0) return; // running-status fragments / system messages
    const kind = status & 0xf0;
    const timeMs = Number.isFinite(ev.timeStamp) && ev.timeStamp > 0 ? ev.timeStamp : nowMs();

    const channel = status & 0x0f;

    if (kind === 0x90 || kind === 0x80) {
      if (data.length < 3) return;
      const midi = data[1] & 0x7f;
      const velocity = data[2] & 0x7f;
      let held = this.heldByInput.get(inputId);
      if (kind === 0x90 && velocity > 0) {
        if (!held) {
          held = new Map();
          this.heldByInput.set(inputId, held);
        }
        let channels = held.get(midi);
        if (!channels) held.set(midi, (channels = new Set()));
        // First channel to press the key → note-on. The same key on another channel while it is held
        // is a Dual/Layer copy → silent. A re-strike on the key's main (lowest) channel still counts.
        const report = channels.size === 0 || (channels.has(channel) && channel === Math.min(...channels));
        channels.add(channel);
        if (report) this.emitNote({ type: 'on', midi, velocity, timeMs, source: 'midi', inputId });
      } else {
        const channels = held?.get(midi);
        if (channels) {
          if (!channels.delete(channel)) return; // another channel's key-up for a key this one never pressed
          if (channels.size > 0) return; // still held on a layered channel
          held?.delete(midi);
        }
        this.emitNote({ type: 'off', midi, velocity: kind === 0x80 ? velocity : 0, timeMs, source: 'midi', inputId });
      }
      return;
    }

    if (kind === 0xb0) {
      if (data.length < 3) return;
      const cc = data[1] & 0x7f;
      const value = data[2] & 0x7f;
      if (cc === 64) {
        if (!this.realPedal) {
          this.realPedal = true;
          for (const cb of [...this.realPedalListeners]) {
            try {
              cb();
            } catch (err) {
              console.error('Pedal listener failed', err);
            }
          }
        }
        this.sustainByInput.set(inputId, value >= 64);
        this.updateSustain();
      } else if (cc === 120 || cc === 123) {
        // All sound / all notes off from the device: release what it was holding on that channel.
        const held = this.heldByInput.get(inputId);
        if (!held) return;
        const released: Midi[] = [];
        for (const [midi, channels] of held) {
          if (!channels.delete(channel) || channels.size > 0) continue;
          held.delete(midi);
          released.push(midi);
        }
        if (held.size === 0) this.heldByInput.delete(inputId);
        for (const midi of released.sort((a, b) => a - b)) {
          this.emitNote({ type: 'off', midi, velocity: 0, timeMs, source: 'midi', inputId });
        }
      }
    }
  }

  private updateSustain(): void {
    const down = [...this.sustainByInput.values()].some(Boolean);
    if (down === this.sustainDown) return;
    this.sustainDown = down;
    for (const cb of [...this.sustainListeners]) {
      try {
        cb(down);
      } catch (err) {
        console.error('Sustain listener failed', err);
      }
    }
  }

  private handleStateChange(): void {
    if (this.disposed || !this.access) return;
    const current = this.scanPortKeys();
    const appeared: MidiPortInfo[] = [];
    for (const p of this.connectedInputs()) if (!this.known.has(`in:${p.id}`)) appeared.push(portInfo(p, 'MIDI input'));
    for (const p of this.connectedOutputs()) if (!this.known.has(`out:${p.id}`)) appeared.push(portInfo(p, 'MIDI output'));
    const disappeared = [...this.known].some((k) => !current.has(k));
    this.known = current;
    this.rebindInputs();
    // Chrome also fires statechange when a port merely opens; only report real list changes.
    if (appeared.length === 0 && !disappeared) return;
    for (const cb of [...this.deviceListeners]) {
      try {
        cb(appeared);
      } catch (err) {
        console.error('Device listener failed', err);
      }
    }
  }

  private emitNote(e: NoteInput): void {
    for (const cb of [...this.noteListeners]) {
      try {
        cb(e);
      } catch (err) {
        console.error('Note listener failed', err);
      }
    }
  }
}
