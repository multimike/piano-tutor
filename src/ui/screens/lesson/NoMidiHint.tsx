/** Shown above play and practice items when no piano is connected (and MIDI is not still asking). */
import { useApp } from '../../AppContext';

export const NO_MIDI_TEXT = 'No piano connected — tap the keys, or use A S D F G H J K on your computer (Z/X change octave).';

export function NoMidiHint(): JSX.Element | null {
  const { midiStatus } = useApp();
  if (midiStatus.pending || midiStatus.inputs.length > 0) return null;
  return (
    <p className="card-flat small ls-nomidi">
      <span aria-hidden="true">⌨ </span>{NO_MIDI_TEXT}
    </p>
  );
}
