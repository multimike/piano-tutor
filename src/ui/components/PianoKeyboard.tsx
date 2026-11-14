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
 */
import type { GuideFrame, KeyName, Midi } from '../../core/types';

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
}

export function PianoKeyboard(_props: PianoKeyboardProps): JSX.Element { throw new Error('TODO'); }
