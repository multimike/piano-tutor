/** Extra reference-sound buttons ("Hear I", "Hear the bass"), each a HearButton. */
import type { RefSound } from '../../../courses/types';
import { HearButton } from './HearButton';

export function RefButtons({ refs }: { refs?: RefSound[] }): JSX.Element | null {
  if (!refs || refs.length === 0) return null;
  return (
    <div className="row ls-refs" role="group" aria-label="Reference sounds">
      {refs.map((r, i) => (
        <HearButton key={`${i}-${r.label}`} sound={r.sound} label={r.label} className="btn btn-sm" />
      ))}
    </div>
  );
}
