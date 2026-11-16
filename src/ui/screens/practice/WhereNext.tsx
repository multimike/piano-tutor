/**
 * "Where next?" after a jam session: change one thing at a time. Once the jam is owned (85% of chords
 * right at 90% speed or more), offer the next pattern, new chords and a new key (nextJamSuggestions);
 * until then, say what opens them, the best accuracy and speed so far, and which of the two is missing. Navigation only: no profile writes, no lights.
 */
import { isOwned, nextJamSuggestions, OWN_ACCURACY, OWN_TEMPO } from '../../../core/jams';
import type { JamCombo, Profile, Song } from '../../../core/types';
import { useApp } from '../../AppContext';

export interface WhereNextProps {
  song: Song;
  /** The profile after the session (its progress decides what is offered). */
  profile: Profile;
  combo: JamCombo;
}

const pctOf = (f: number): number => Math.round(f * 100);

export function WhereNext({ song, profile, combo }: WhereNextProps): JSX.Element {
  const { navigate } = useApp();
  const progress = profile.songProgress[song.id];
  const owned = isOwned(progress);
  const suggestions = owned ? nextJamSuggestions(profile, combo) : [];
  const best = progress?.bestAccuracy ?? 0;
  const bestTempo = progress?.bestTempoFactor ?? 0;
  // Name what is still missing: 100% at 70% speed is not "owned", and the learner should see why.
  const missing = !progress
    ? ''
    : best >= OWN_ACCURACY && bestTempo < OWN_TEMPO
      ? ` The chords are there — now bring the speed up to ${pctOf(OWN_TEMPO)}%.`
      : bestTempo >= OWN_TEMPO && best < OWN_ACCURACY
        ? ` The speed is there — now aim for ${pctOf(OWN_ACCURACY)}% of chords right.`
        : '';

  return (
    <section className="card stack pr-where" aria-labelledby="pr-where-h">
      <h2 id="pr-where-h" className="pr-card-title">Where next?</h2>
      {!owned ? (
        <p className="small">
          Stay with this one a little longer: {pctOf(OWN_ACCURACY)}% of chords right at {pctOf(OWN_TEMPO)}% speed or more
          opens your next steps. Best so far: {pctOf(best)}% of chords right, at {pctOf(bestTempo)}% speed.{missing}
        </p>
      ) : suggestions.length === 0 ? (
        <p className="small">You've covered the nearby jams — pick anything in Jam.</p>
      ) : (
        <>
          <p className="small">You've got this one. Change one thing at a time:</p>
          <div className="pr-where-list">
            {suggestions.map(s => (
              <button key={s.kind} type="button" className="btn" onClick={() => navigate({ name: 'practice', songId: s.songId })}>
                {s.label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
