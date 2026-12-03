/**
 * Play it with the band (BandStep): pick a rhythm (when the step offers more than one) and a level, then
 * "Start practising" opens the full Practice screen on the song — rhythm, key, speed, hands, Wait for me
 * and the rest all to hand there — with a "Back to lesson" banner. The step is done once you play it
 * through at any level (PracticeScreen saves it). Lights nothing here.
 */
import { useState } from 'react';
import { findSong } from '../../../core/curriculum';
import { hasHardChords } from '../../../core/easyChords';
import { getStyle, hasStyle } from '../../../core/patterns';
import type { BandStep, LessonRef } from '../../../courses/types';
import { hasLitKeys } from '../../../lights/guide';
import type { PlayLevel } from '../../../practice/levels';
import { LevelCards } from '../../components/LevelCards';
import { useApp, useProfile } from '../../AppContext';
import { HearButton } from './HearButton';

export interface StepBandProps {
  lessonRef: LessonRef;
  step: BandStep;
  result: number | undefined;
}

export function StepBand({ lessonRef, step, result }: StepBandProps): JSX.Element {
  const { navigate, unlockAudio } = useApp();
  const profile = useProfile();
  const song = findSong(step.song, profile);
  const styles = (step.styles ?? []).filter(hasStyle);
  const [styleId, setStyleId] = useState<string | undefined>(styles[0]);
  const best = profile.songProgress[step.song]?.bestLevel;
  const [level, setLevel] = useState<PlayLevel>(() => (best ? (Math.min(4, best + 1) as PlayLevel) : 1));
  const lit = hasLitKeys(profile.settings.lights);

  if (!song) return <p className="ls-error" role="alert">This song could not be found. Skip it for now — nothing is lost.</p>;

  const start = () => {
    void unlockAudio().catch(() => undefined);
    navigate({
      name: 'practice',
      songId: step.song,
      ...(styleId ? { styleId } : {}),
      playLevel: level,
      lesson: { courseId: lessonRef.course.id, lessonId: lessonRef.lesson.id, stepId: step.id },
    });
  };

  return (
    <div className="stack ls-band">
      <p className="ls-para">{step.text}</p>

      {styles.length > 1 && (
        <div className="ls-band-row">
          <span className="ls-label" id={`${step.id}-rhythm`}>Rhythm</span>
          <ul className="ls-band-rhythms" aria-labelledby={`${step.id}-rhythm`}>
            {styles.map(id => (
              <li key={id} className="ls-band-rhythm">
                <button type="button" className="ls-chip" aria-pressed={styleId === id} onClick={() => setStyleId(id)}>
                  <span className="ls-chip-name">{getStyle(id).name}</span>
                </button>
                <HearButton
                  sound={{ kind: 'groove', chart: { from: 'song', songId: step.song }, styleId: id, bars: 2 }}
                  label={`Hear ${getStyle(id).name}`}
                  className="btn btn-sm btn-ghost"
                  compact
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="ls-band-row">
        <span className="ls-label" id={`${step.id}-level`}>Your level</span>
        <LevelCards labelledBy={`${step.id}-level`} current={level} best={best} litKeys={lit} hardChords={hasHardChords(song.chart)} onLevel={setLevel} />
      </div>

      <div className="row ls-band-actions">
        <button type="button" className="btn btn-primary" onClick={start}>
          <span aria-hidden="true">▶ </span>Start practising
        </button>
        <span className="small muted">Key, speed, hands and rhythm can all be changed in Practice.</span>
      </div>
      {result !== undefined && result > 0 && (
        <p className="ls-feedback is-good" role="status">
          <span aria-hidden="true">✓ </span>Played with the band{best ? ` — best so far: level ${best}` : ''}. Try the next level any time.
        </p>
      )}
    </div>
  );
}
