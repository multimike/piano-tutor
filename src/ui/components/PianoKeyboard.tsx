/**
 * On-screen piano keyboard that shows guide lights (GuideFrame) and held notes; clickable/touchable.
 * CONTRACT — props are fixed; implement the rendering.
 *  - Renders keys lowest..highest (white keys equal width, black keys overlaid), fits container width
 *    (scroll horizontally only if a white key would be < 14px), height ~ 0.18 × width clamped [90, 190].
 *  - Classes/colours: now = --lit-now (steady), next = --lit-next (gentle pulse animation), colour =
 *    --lit-colour, safe = --lit-safe, flash = --lit-flash (brief), held = --held ring/fill.
 *  - Labels: 'c' = label C keys ("C4"), 'all' = all white keys, 'lit' = label lit keys only, 'none'.
 *  - Pointer: pointerdown → onNote(midi, true), pointerup/leave → onNote(midi, false); supports
 *    sliding (glissando) across keys while pressed.
 *  - Accessible: role="group" aria-label="Piano keyboard"; keys are buttons with aria-label note names.
 *  - celebrate in frame → quick left-to-right shimmer animation.
 *
 * Implementation notes:
 *  - Layout (positions, names) is computed once per range; each key is a memoised component whose
 *    props are primitives + a stable style object, so a new frame only re-renders keys whose light
 *    state actually changed.
 *  - Pointer handling is delegated to the container (one set of handlers, no per-key closures).
 *  - Classes on keys: .pk-key .pk-white|.pk-black, light state .pk-now|.pk-next|.pk-colour|.pk-safe|
 *    .pk-flash, and .pk-held. Keys carry data-midi.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { GuideFrame, KeyName, Midi } from '../../core/types';
import { noteName } from '../../core/theory';
import './components.css';

export interface PianoKeyboardProps {
  lowest: Midi;
  highest: Midi;
  held: Midi[];
  frame?: GuideFrame;
  onNote?: (midi: Midi, on: boolean) => void;
  labels?: 'none' | 'c' | 'all' | 'lit';
  /** For note spelling in labels. */
  keyName?: KeyName;
  /** Optional per-note text shown on lit keys (e.g. finger numbers or chord-tone labels '3','7'). */
  annotations?: Record<number, string>;
  className?: string;
  /** Accessible name (default "Piano keyboard"). */
  ariaLabel?: string;
  /**
   * Key names for screen readers: 'notes' (default, e.g. "E4, colour note") or 'hidden' ("White key",
   * "Black key, marked") when the picture must not give the answer away (a "name this key" quiz).
   */
  keyNames?: 'notes' | 'hidden';
  /** Spoken word for keys on the colour layer (default "colour note"; diagrams say "marked"). */
  colourWord?: string;
  /**
   * 'fill' (default) stretches the keys across the container. 'piano' keeps a real keyboard's
   * proportions: white keys at most PIANO_WHITE_MAX_PX wide and about 3.3× as tall as wide, centred —
   * so a close-up of a few keys still looks like a piano rather than wide blocks.
   */
  shape?: 'fill' | 'piano';
  /**
   * How lit black keys are named in 'lit' label mode: 'one' (default, the key's spelling) or 'both'
   * (both names stacked, e.g. C♯ over D♭ — a black key has two names). With 'both', an annotation that
   * just repeats one of the key's names is left out (the two names already say it).
   */
  blackLabels?: 'one' | 'both';
}

type Light = 'now' | 'next' | 'colour' | 'safe' | 'flash' | '';

const LIGHT_WORDS: Record<Exclude<Light, ''>, string> = {
  now: 'play now',
  next: 'coming next',
  colour: 'colour note',
  safe: 'safe note',
  flash: 'this one',
};

const BLACK_PCS = new Set([1, 3, 6, 8, 10]);
/** Black key centre offset from the white-key boundary, in white-key widths (C#, D#, F#, G#, A#). */
const BLACK_OFFSET: Record<number, number> = { 1: -0.07, 3: 0.07, 6: -0.09, 8: 0, 10: 0.09 };
const BLACK_WIDTH = 0.6;
const MIN_WHITE_PX = 14;
/** Widest a white key gets in shape 'piano' (px). */
export const PIANO_WHITE_MAX_PX = 80;
/** Both names of each black key (pitch class → [sharp, flat]). */
const BLACK_NAMES: Record<number, readonly [string, string]> = {
  1: ['C♯', 'D♭'], 3: ['D♯', 'E♭'], 6: ['F♯', 'G♭'], 8: ['G♯', 'A♭'], 10: ['A♯', 'B♭'],
};
/** 'C#' / 'Db' / 'C♯' → 'C♯' / 'D♭' (for comparing an annotation with a key's names). */
function prettyAccidental(s: string): string {
  return s.trim().replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭');
}
/** The two names of a black key, stacked on two lines; undefined for a white key. */
export function blackKeyNames(midi: Midi): readonly [string, string] | undefined {
  return BLACK_NAMES[((midi % 12) + 12) % 12];
}
const CELEBRATE_MS = 1100;

export function isBlackKey(midi: Midi): boolean {
  return BLACK_PCS.has(((midi % 12) + 12) % 12);
}

interface KeyLayout {
  midi: Midi;
  black: boolean;
  isC: boolean;
  name: string;
  /** Short label for white keys in 'all' mode (C keys keep their octave). */
  shortName: string;
  style: CSSProperties;
}

/**
 * Where a key's centre sits across the board, in % of its width (0 at the left edge of `lowest`, 100 at
 * the right edge of `highest`) — the same sums the keys are drawn with, so a picture can line things up
 * under them. Also returns the number of white keys.
 */
export function keyCentre(midi: Midi, lowest: Midi, highest: Midi): { pct: number; whites: number } {
  const lo = Math.round(Math.min(lowest, highest));
  const hi = Math.round(Math.max(lowest, highest));
  let whites = 0;
  let before = 0;
  for (let m = lo; m <= hi; m++) {
    if (isBlackKey(m)) continue;
    if (m < midi) before++;
    whites++;
  }
  whites = Math.max(1, whites);
  const w = 100 / whites;
  if (!isBlackKey(midi)) return { pct: (before + 0.5) * w, whites };
  const bw = w * BLACK_WIDTH;
  const centre = (before + BLACK_OFFSET[((midi % 12) + 12) % 12]) * w;
  const left = Math.max(0, Math.min(100 - bw, centre - bw / 2));
  return { pct: left + bw / 2, whites };
}

function buildLayout(lowest: Midi, highest: Midi, keyName: KeyName): { keys: KeyLayout[]; whites: number } {
  const lo = Math.max(0, Math.min(127, Math.round(Math.min(lowest, highest))));
  const hi = Math.max(0, Math.min(127, Math.round(Math.max(lowest, highest))));
  let whites = 0;
  for (let m = lo; m <= hi; m++) if (!isBlackKey(m)) whites++;
  if (whites === 0) whites = 1; // a single black key: give it a slot
  const w = 100 / whites;
  const keys: KeyLayout[] = [];
  let whiteIndex = 0;
  for (let m = lo; m <= hi; m++) {
    const black = isBlackKey(m);
    const name = noteName(m, keyName);
    const pcv = m % 12;
    let style: CSSProperties;
    if (black) {
      const bw = w * BLACK_WIDTH;
      const centre = (whiteIndex + BLACK_OFFSET[pcv]) * w;
      const left = Math.max(0, Math.min(100 - bw, centre - bw / 2));
      style = { left: `${left}%`, width: `${bw}%`, ['--pk-d' as string]: (left + bw / 2) / 100 };
    } else {
      style = { left: `${whiteIndex * w}%`, width: `${w}%`, ['--pk-d' as string]: (whiteIndex + 0.5) / whites };
      whiteIndex++;
    }
    keys.push({
      midi: m,
      black,
      isC: pcv === 0,
      name,
      shortName: pcv === 0 ? name : name.replace(/-?\d+$/, ''),
      style,
    });
  }
  return { keys, whites };
}

interface KeyProps {
  layout: KeyLayout;
  light: Light;
  aria: string;
  held: boolean;
  label: string | undefined;
  annotation: string | undefined;
  focusable: boolean;
  interactive: boolean;
}

const Key = memo(function Key({ layout, light, aria, held, label, annotation, focusable, interactive }: KeyProps) {
  const cls = `pk-key ${layout.black ? 'pk-black' : 'pk-white'}${light ? ` pk-${light}` : ''}${held ? ' pk-held' : ''}${layout.isC ? ' pk-c' : ''}${label?.includes('\n') ? ' pk-two-names' : ''}`;
  return (
    <button
      type="button"
      className={cls}
      style={layout.style}
      data-midi={layout.midi}
      aria-label={aria}
      aria-pressed={held}
      aria-disabled={interactive ? undefined : true}
      tabIndex={focusable ? 0 : -1}
    >
      <span className="pk-light" aria-hidden="true" />
      {annotation !== undefined && <span className="pk-anno" aria-hidden="true">{annotation}</span>}
      {label !== undefined && <span className="pk-label" aria-hidden="true">{label}</span>}
    </button>
  );
});

function midiFromTarget(target: EventTarget | null): Midi | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>('[data-midi]');
  if (!el) return null;
  const m = Number(el.dataset.midi);
  return Number.isFinite(m) ? m : null;
}

export function PianoKeyboard({
  lowest, highest, held, frame, onNote, labels = 'c', keyName = 'C', annotations, className, ariaLabel,
  keyNames = 'notes', colourWord, shape = 'fill', blackLabels = 'one',
}: PianoKeyboardProps): JSX.Element {
  const { keys, whites } = useMemo(() => buildLayout(lowest, highest, keyName), [lowest, highest, keyName]);

  // Latest onNote without re-binding handlers.
  const onNoteRef = useRef(onNote);
  onNoteRef.current = onNote;
  const interactive = onNote !== undefined;

  // ── Light state per key (sets rebuilt only when the frame object changes) ──
  const lights = useMemo(() => {
    const map = new Map<Midi, Light>();
    if (!frame) return map;
    // Lowest priority first; later writes win.
    for (const m of frame.safe) map.set(m, 'safe');
    for (const m of frame.colour) map.set(m, 'colour');
    for (const m of frame.next) map.set(m, 'next');
    for (const m of frame.now) map.set(m, 'now');
    for (const m of frame.flash) map.set(m, 'flash');
    return map;
  }, [frame]);
  const heldSet = useMemo(() => new Set(held), [held]);

  // ── Celebration shimmer on the rising edge of frame.celebrate ──
  const [celebrate, setCelebrate] = useState(0);
  const celebrating = !!frame?.celebrate;
  useEffect(() => {
    if (!celebrating) return;
    setCelebrate(c => Math.abs(c) + 1);
    const t = window.setTimeout(() => setCelebrate(c => (c > 0 ? -c : c)), CELEBRATE_MS);
    return () => window.clearTimeout(t);
  }, [celebrating]);

  // ── Width: fit unless a white key would be narrower than MIN_WHITE_PX (then scroll) ──
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const check = () => setScrollable(el.clientWidth > 0 && el.clientWidth / whites < MIN_WHITE_PX);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [whites]);

  // When scrollable, start centred on middle C (or the first lit key).
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !scrollable) return;
    const target = el.querySelector<HTMLElement>('[data-midi="60"]');
    if (target) el.scrollLeft = Math.max(0, target.offsetLeft - el.clientWidth / 2);
  }, [scrollable]);

  // ── Pointer handling (delegated) ──
  const active = useRef(new Map<number, Midi | null>());
  const release = useCallback((pointerId: number) => {
    const map = active.current;
    if (!map.has(pointerId)) return;
    const m = map.get(pointerId);
    map.delete(pointerId);
    if (m !== null && m !== undefined) onNoteRef.current?.(m, false);
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!onNoteRef.current) return;
    if (e.button !== undefined && e.button > 0) return;
    const m = midiFromTarget(e.target);
    if (m === null) return;
    e.preventDefault(); // no text selection / focus stealing while playing
    // Touch pointers are implicitly captured by the pressed key; release so moves hit other keys.
    const t = e.target as Element;
    if (typeof t.hasPointerCapture === 'function' && t.hasPointerCapture(e.pointerId)) t.releasePointerCapture(e.pointerId);
    release(e.pointerId);
    active.current.set(e.pointerId, m);
    onNoteRef.current(m, true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const map = active.current;
    if (!map.has(e.pointerId)) return;
    const m = midiFromTarget(e.target);
    const prev = map.get(e.pointerId) ?? null;
    if (m === prev) return;
    if (prev !== null) onNoteRef.current?.(prev, false);
    map.set(e.pointerId, m);
    if (m !== null) onNoteRef.current?.(m, true);
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => release(e.pointerId);

  // Release everything on unmount (don't leave notes hanging).
  useEffect(() => () => {
    const map = active.current;
    for (const m of map.values()) if (m !== null) onNoteRef.current?.(m, false);
    map.clear();
  }, []);

  // ── Keyboard: roving focus (one tab stop), arrows move, Enter/Space plays ──
  const lo = keys.length ? keys[0].midi : 0;
  const hi = keys.length ? keys[keys.length - 1].midi : 0;
  const [focusMidi, setFocusMidi] = useState<Midi>(() => (lo <= 60 && hi >= 60 ? 60 : lo));
  const focusTarget = focusMidi >= lo && focusMidi <= hi ? focusMidi : lo;
  const keyDown = useRef(new Set<Midi>());

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const m = midiFromTarget(e.target);
    if (m === null) return;
    let to: Midi | null = null;
    if (e.key === 'ArrowRight') to = Math.min(hi, m + 1);
    else if (e.key === 'ArrowLeft') to = Math.max(lo, m - 1);
    else if (e.key === 'ArrowUp') to = Math.min(hi, m + 12);
    else if (e.key === 'ArrowDown') to = Math.max(lo, m - 12);
    else if (e.key === 'Home') to = lo;
    else if (e.key === 'End') to = hi;
    if (to !== null) {
      e.preventDefault();
      setFocusMidi(to);
      scrollerRef.current?.querySelector<HTMLElement>(`[data-midi="${to}"]`)?.focus();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && onNoteRef.current) {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || keyDown.current.has(m)) return;
      keyDown.current.add(m);
      onNoteRef.current(m, true);
    }
  };
  const onKeyUp = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const m = midiFromTarget(e.target);
    if (m === null || !keyDown.current.has(m)) return;
    e.preventDefault();
    keyDown.current.delete(m);
    onNoteRef.current?.(m, false);
  };
  const onBlur = () => {
    if (!keyDown.current.size) return;
    for (const m of keyDown.current) onNoteRef.current?.(m, false);
    keyDown.current.clear();
  };
  const onFocus = (e: ReactFocusEvent<HTMLDivElement>) => {
    const m = midiFromTarget(e.target);
    if (m !== null && m !== focusMidi) setFocusMidi(m);
  };

  const cls = [
    'pk',
    scrollable ? 'pk-scroll' : 'pk-fit',
    interactive ? 'pk-interactive' : '',
    shape === 'piano' ? 'pk-piano' : '',
    celebrate > 0 ? `pk-celebrate pk-celebrate-${celebrate % 2}` : '',
    className ?? '',
  ].filter(Boolean).join(' ');

  const boardStyle: CSSProperties = scrollable ? { width: `${whites * MIN_WHITE_PX}px` } : {};
  // 'piano': cap the frame so a white key is at most PIANO_WHITE_MAX_PX (+ the frame's 12px padding).
  const rootStyle: CSSProperties | undefined = shape === 'piano'
    ? { maxWidth: `${whites * PIANO_WHITE_MAX_PX + 12}px`, ['--pk-whites' as string]: whites }
    : undefined;

  return (
    <div className={cls} ref={scrollerRef} style={rootStyle}>
      <div
        className="pk-board"
        style={boardStyle}
        role="group"
        aria-label={ariaLabel ?? 'Piano keyboard'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={onPointerEnd}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={onBlur}
        onFocus={onFocus}
        onContextMenu={e => { if (interactive) e.preventDefault(); }}
      >
        {keys.map(k => {
          const light = lights.get(k.midi) ?? '';
          let label: string | undefined;
          if (labels === 'c') label = k.isC ? k.name : undefined;
          else if (labels === 'all') label = k.black ? undefined : k.shortName;
          // 'lit': letter names (C, not C4) — octave numbers mean nothing to a beginner.
          else if (labels === 'lit') label = light ? k.name.replace(/-?\d+$/, '') : undefined;
          const both = k.black && blackLabels === 'both' ? blackKeyNames(k.midi) : undefined;
          if (both && labels === 'lit' && light) label = both.join('\n');
          let anno = light && annotations ? annotations[k.midi] : undefined;
          if (both && labels === 'lit' && anno !== undefined && both.includes(prettyAccidental(anno))) anno = undefined;
          // …and on a white key, a chip that just repeats its letter (the letter is already under it).
          if (!k.black && labels === 'lit' && anno !== undefined && label !== undefined && prettyAccidental(anno) === label) anno = undefined;
          const name = keyNames === 'hidden' ? (k.black ? 'Black key' : 'White key') : k.name;
          const word = light ? (light === 'colour' && colourWord ? colourWord : LIGHT_WORDS[light]) : '';
          return (
            <Key
              key={k.midi}
              layout={k}
              light={light}
              aria={word ? `${name}, ${word}` : name}
              held={heldSet.has(k.midi)}
              label={label}
              annotation={anno}
              focusable={interactive && k.midi === focusTarget}
              interactive={interactive}
            />
          );
        })}
      </div>
    </div>
  );
}
