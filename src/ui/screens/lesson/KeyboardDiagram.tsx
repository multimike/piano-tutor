/**
 * A keyboard picture for read steps and quizzes. Marked keys use the STATIC `colour` layer only — never
 * `now`, `next` or `flash` — and never reach the lit-key keyboard (no services.lights here).
 */
import { useMemo } from 'react';
import { diagramView } from '../../../courses/diagram';
import type { KeyboardDiagram as Diagram } from '../../../courses/types';
import type { GuideFrame, Midi } from '../../../core/types';
import { EMPTY_FRAME } from '../../../lights/guide';
import { PianoKeyboard } from '../../components/PianoKeyboard';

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
    </div>
  );
}
