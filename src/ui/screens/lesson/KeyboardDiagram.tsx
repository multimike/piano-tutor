/**
 * A keyboard picture for read steps and quizzes. Marked keys use the STATIC `colour` layer only — never
 * `now`, `next` or `flash` — and never reach the lit-key keyboard (no services.lights here).
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { noteName } from '../../../core/theory';
import { diagramView, stepWord, type DiagramStep } from '../../../courses/diagram';
import type { KeyboardDiagram as Diagram } from '../../../courses/types';
import type { GuideFrame, Midi } from '../../../core/types';
import { EMPTY_FRAME } from '../../../lights/guide';
import { keyCentre, PIANO_WHITE_MAX_PX, PianoKeyboard } from '../../components/PianoKeyboard';

export interface KeyboardDiagramProps {
  diagram: Diagram;
  held: Midi[];
  onNote?: (midi: Midi, on: boolean) => void;
  ariaLabel?: string;
  /**
   * In a quiz the picture is the question: when its letters are hidden (labels 'none', or a '?' mark)
   * the keys' spoken names are hidden too, so a screen reader never reads out the answer.
   */
  quiz?: boolean;
}

/** Whether a diagram hides its note names from sighted readers (so spoken names must hide too). */
export function hidesNames(view: { labels: string; annotations: Record<number, string> }): boolean {
  return view.labels === 'none' || Object.values(view.annotations).some(a => a.trim() === '?');
}

export function KeyboardDiagram({ diagram, held, onNote, ariaLabel, quiz = false }: KeyboardDiagramProps): JSX.Element | null {
  const view = useMemo(() => {
    try { return diagramView(diagram); } catch { return null; }
  }, [diagram]);
  const frame = useMemo<GuideFrame>(() => ({ ...EMPTY_FRAME, colour: view ? view.marked : [] }), [view]);
  if (!view) return null;
  return (
    <div className="ls-diagram">
      <PianoKeyboard
        lowest={view.lo}
        highest={view.hi}
        held={held}
        frame={frame}
        onNote={onNote}
        labels={view.labels}
        keyName={view.keyName}
        annotations={view.annotations}
        keyNames={quiz && hidesNames(view) ? 'hidden' : 'notes'}
        colourWord="marked"
        shape="piano"
        blackLabels="both"
        ariaLabel={ariaLabel ?? 'Keyboard picture — the marked keys are the ones this is about'}
      />
      {view.steps.length > 0 && <StepRow steps={view.steps} lo={view.lo} hi={view.hi} />}
      {Object.keys(view.annotations).length > 0 && !(quiz && hidesNames(view)) && (
        <p className="ls-sr">Marked keys: {view.marked.map(m => {
          const a = view.annotations[m];
          return a !== undefined && a !== spokenName(m, view.keyName) ? `${spokenName(m, view.keyName)}, ${a}` : spokenName(m, view.keyName);
        }).join('; ')}.</p>
      )}
    </div>
  );
}

/** A key's letter name for a screen reader, without the octave (D♯, not D#4). */
function spokenName(midi: Midi, keyName: Diagram['keyName']): string {
  return noteName(midi, keyName ?? 'C').replace(/-?\d+$/, '').replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭');
}

/**
 * How the step words fit, by the width of a white key (px): full words from FULL_WORDS_MIN_KEY_PX, full
 * words in a smaller type from SMALL_WORDS_MIN_KEY_PX, and below that short ones (W, H) with a key line
 * under them. Before the row is measured (and in tests), pictures with more than SHORT_WORDS_ABOVE white
 * keys use the short words.
 */
const FULL_WORDS_MIN_KEY_PX = 46;
const SMALL_WORDS_MIN_KEY_PX = 34;
const SHORT_WORDS_ABOVE = 10;

/**
 * The row under a diagram that names each step between neighbouring marked keys: a bracket from one key's
 * centre to the next, and "whole" or "half" under it (half steps stand out). Lined up with the keys by the
 * keyboard's own sums (keyCentre); a screen reader hears the steps as one sentence.
 */
function StepRow({ steps, lo, hi }: { steps: DiagramStep[]; lo: Midi; hi: Midi }): JSX.Element {
  const whites = keyCentre(lo, lo, hi).whites;
  const rowRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Measured before paint, so the words never jump from one size to another as the page opens.
  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    const check = () => setWidth(el.clientWidth);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const keyPx = width / whites;
  const short = width > 0 ? keyPx < SMALL_WORDS_MIN_KEY_PX : whites > SHORT_WORDS_ABOVE;
  const small = width > 0 && !short && keyPx < FULL_WORDS_MIN_KEY_PX;
  const words = steps.map(s => stepWord(s.halfSteps));
  return (
    <div className="ls-steps" style={{ maxWidth: `${whites * PIANO_WHITE_MAX_PX + 12}px` }}>
      <div className={`ls-steps-row${small ? ' is-small' : ''}`} ref={rowRef} aria-hidden="true">
        {steps.map(s => {
          const a = keyCentre(s.from, lo, hi).pct;
          const b = keyCentre(s.to, lo, hi).pct;
          return (
            <span
              key={s.from}
              className={`ls-gap${s.halfSteps === 1 ? ' is-half' : ''}`}
              style={{ left: `calc(${a}% + 3px)`, width: `calc(${b - a}% - 6px)` }}
            >
              <span className="ls-gap-word">{stepWord(s.halfSteps, short)}</span>
            </span>
          );
        })}
      </div>
      {short && <p className="ls-steps-key small muted" aria-hidden="true">W = whole step · H = half step</p>}
      <p className="ls-sr">Steps between the marked keys: {words.join(', ')}.</p>
    </div>
  );
}
