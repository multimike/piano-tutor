/**
 * The introduction page of a chord loop or a song (IntroStep): name line (chord numbers and mood), the
 * chords as chips you hear and see, why it sounds the way it does, the famous songs that use it (titles
 * only) or the song's story, and the rhythms that suit it — each with ▶ to hear the loop in that rhythm.
 * Nothing to answer. Sound and on-screen pictures only: it never lights keys.
 */
import { findSong } from '../../../core/curriculum';
import { getStyle, hasStyle } from '../../../core/patterns';
import type { IntroStep } from '../../../courses/types';
import { ChordChips } from './ChordChips';
import { HearButton } from './HearButton';

export function StepIntro({ step }: { step: IntroStep }): JSX.Element {
  const mainStyle = step.styleId ?? step.rhythms[0]?.styleId ?? 'pulse';
  const keyName = step.chart.from === 'song' ? findSong(step.chart.songId)?.chart.key ?? 'C' : step.chart.key;
  return (
    <div className="stack ls-intro">
      <p className="ls-intro-line">
        {step.numerals && <span className="ls-intro-numerals">{step.numerals}</span>}
        <span className="muted">{step.mood}</span>
      </p>
      <div className="row ls-sounds">
        <HearButton sound={{ kind: 'groove', chart: step.chart, styleId: mainStyle, bars: 4 }} label="Hear it" />
      </div>
      <ChordChips chords={step.chords} keyName={keyName} />
      {step.text.map((p, i) => <p key={i} className="ls-para">{p}</p>)}
      {step.story && <p className="ls-para ls-intro-story">{step.story}</p>}
      <div className="ls-intro-cols">
        {step.heardIn && step.heardIn.length > 0 && (
          <section className="ls-intro-col" aria-labelledby={`${step.id}-heard`}>
            <h3 id={`${step.id}-heard`} className="ls-intro-h">Heard in</h3>
            <ul className="ls-intro-list">
              {step.heardIn.map(s => (
                <li key={`${s.title}-${s.artist}`}>
                  <span className="ls-intro-song">{s.title}</span>
                  <span className="muted"> · {s.artist}{s.year ? ` (${s.year})` : ''}</span>
                </li>
              ))}
            </ul>
            <p className="small muted">Most are in other keys — the chord numbers are the same.</p>
          </section>
        )}
        <section className="ls-intro-col" aria-labelledby={`${step.id}-rhythms`}>
          <h3 id={`${step.id}-rhythms`} className="ls-intro-h">Rhythms that suit it</h3>
          <ul className="ls-intro-list">
            {step.rhythms.filter(r => hasStyle(r.styleId)).map(r => (
              <li key={r.styleId} className="ls-intro-rhythm">
                <HearButton
                  sound={{ kind: 'groove', chart: step.chart, styleId: r.styleId, bars: 2 }}
                  label={getStyle(r.styleId).name}
                  className="btn btn-sm btn-ghost"
                />
                <span className="small muted">{r.note}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
