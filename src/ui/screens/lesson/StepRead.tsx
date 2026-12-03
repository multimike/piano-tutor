/**
 * A read step: a few short paragraphs, chord chips, a drawn picture (hands, the circle of fifths), a keyboard
 * picture and "Hear it".
 * Chord chips play their chord on tap and show its keys on a keyboard — unless the page has its own keyboard
 * picture, which then shows the keys. Lights nothing.
 */
import type { ReadStep } from '../../../courses/types';
import { useHeldNotes, useScreenKeys } from '../../hooks';
import { ChordChips } from './ChordChips';
import { CircleOfFifths } from './CircleOfFifths';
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
      {step.chords && step.chords.length > 0 && <ChordChips chords={step.chords} showKeys={!step.diagram} />}
      {step.picture === 'finger-numbers' && <HandsPicture />}
      {step.picture === 'circle-of-fifths' && <CircleOfFifths />}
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
