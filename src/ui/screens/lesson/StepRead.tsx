/** A read step: a few short paragraphs, chord chips, a drawn picture (hands), a keyboard picture and "Hear it". Lights nothing. */
import type { ReadStep } from '../../../courses/types';
import { useHeldNotes, useScreenKeys } from '../../hooks';
import { HandsPicture } from './HandsPicture';
import { HearButton } from './HearButton';
import { KeyboardDiagram } from './KeyboardDiagram';
import { RefButtons } from './RefButtons';

export function StepRead({ step }: { step: ReadStep }): JSX.Element {
  const held = useHeldNotes();
  const screenKeys = useScreenKeys();
  return (
    <div className="stack ls-read">
      {step.text.map((p, i) => <p key={i} className="ls-para">{p}</p>)}
      {step.chords && step.chords.length > 0 && (
        <ul className="ls-chords" aria-label="Chords in this step">
          {step.chords.map(c => <li key={c} className="chip chip-accent ls-chord">{c}</li>)}
        </ul>
      )}
      {step.picture === 'finger-numbers' && <HandsPicture />}
      {step.diagram && <KeyboardDiagram diagram={step.diagram} held={held} onNote={screenKeys} />}
      {(step.sound || (step.refs && step.refs.length > 0)) && (
        <div className="row ls-sounds">
          {step.sound && <HearButton sound={step.sound} />}
          <RefButtons refs={step.refs} />
        </div>
      )}
    </div>
  );
}
