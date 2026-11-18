/**
 * End-of-session summary: encouragement, stats, transition report, progress you can hear.
 * Jam songs add "Where next?" (change one thing at a time) and "Back to Jam".
 * With a plan for today (Today's session), one button under the hero goes on to its next item.
 * "Pedal and touch": a compact block of one or two lines (coach.soundFeedback) when the pedal was used
 * or the touch / note length could be judged against the style's feel. Advice only.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { getPathStep, nextPathStep, allSongs } from '../../../core/curriculum';
import { comboOfSongId } from '../../../core/jams';
import type { PathStep, Recording, Song } from '../../../core/types';
import { GUIDE_LEVELS } from '../../../lights/guide';
import {
  assessStruggle, encouragement, isMeaningfulSession, median, overnightEffect, soundFeedback, STAGE_INFO, suggestSwitch, transitionReport,
} from '../../../practice/coach';
import { useApp, useProfile } from '../../AppContext';
import { StageBadge, StatTile } from '../../components/common';
import { TodayNext } from '../../components/TodayNext';
import { formatMs, gapText, isExerciseSong, isPathSong, pct, transitionAdvice } from './helpers';
import type { SessionResult } from './usePracticeSession';
import { WhereNext } from './WhereNext';

export interface SummaryProps {
  song: Song;
  result: SessionResult;
  onAgain(): void;
  /** Practice's Transpose: the takes are kept as played and sound this many semitones higher. */
  transpose?: number;
}

const PATH_PASS = 0.85;

export function PracticeSummary({ song, result, onAgain, transpose = 0 }: SummaryProps): JSX.Element {
  const { services, navigate, toast, unlockAudio } = useApp();
  const profile = useProfile();
  const { summary, progressBefore, progressAfter } = result;
  const { stats, mode } = summary;
  const songId = song.id;
  const jam = useMemo(() => comboOfSongId(songId), [songId]);
  const stageUp = progressAfter.stage !== progressBefore.stage;
  const headingRef = useRef<HTMLHeadingElement>(null);

  const message = useMemo(() => encouragement(stats, progressAfter, summary.styleId), [stats, progressAfter, summary.styleId]);
  // How it sounded: one or two lines on pedal, touch and note length — only when there is something to say.
  const sound = useMemo(() => soundFeedback(stats, summary.styleId), [stats, summary.styleId]);
  const report = useMemo(() => transitionReport(stats), [stats]);
  const overnight = useMemo(() => overnightEffect(progressAfter, new Date(summary.startedAt)), [progressAfter, summary.startedAt]);
  const timing = median(stats.timingErrorsMs.map(Math.abs));

  // Previous session of this song (for a gentle trend on accuracy).
  const previous = useMemo(() => {
    const list = result.profileAfter.sessions.filter(s => s.songId === songId && s.id !== summary.id);
    return list.length ? list[list.length - 1] : undefined;
  }, [result.profileAfter, songId, summary.id]);
  const accTrend = previous && previous.stats.stepsTotal > 0
    ? (stats.accuracy - previous.stats.accuracy > 0.03 ? 'up' : stats.accuracy - previous.stats.accuracy < -0.03 ? 'down' : 'flat')
    : undefined;

  // Celebrate a new stage (once).
  useEffect(() => {
    headingRef.current?.focus();
    if (!stageUp) return;
    services.audio.celebrate();
    services.lights?.celebrate();
  }, [stageUp, services]);

  // Learning-path step completion.
  const [nextStep, setNextStep] = useState<PathStep | null>(null);
  // Only a meaningful session (about one full pass of the loop) can finish a step or offer to keep a song.
  const meaningful = isMeaningfulSession(stats);
  const isPath = isPathSong(songId);
  const pathStepId = isPath ? songId.slice('path-'.length) : null;
  const isPathStep = pathStepId !== null && getPathStep(pathStepId) !== undefined;
  const pathPassed = isPathStep && meaningful && stats.accuracy >= PATH_PASS - 1e-9 && stats.stepsTotal > 0;
  const pathTooShort = isPathStep && !meaningful && !profile.pathCompleted.includes(pathStepId);
  useEffect(() => {
    if (!pathPassed || !pathStepId) return;
    try {
      const after = services.profiles.completePathStep(profile.id, pathStepId);
      setNextStep(nextPathStep(after));
    } catch {
      setNextStep(null);
    }
  }, [pathPassed, pathStepId, profile.id, services]);

  // "Day 1 vs today".
  const [pair, setPair] = useState<{ first: Recording; latest: Recording } | null>(null);
  const [playing, setPlaying] = useState<'first' | 'latest' | null>(null);
  useEffect(() => {
    let alive = true;
    services.recordings.firstAndLatest(profile.id, songId)
      .then(({ first, latest }) => { if (alive && first && latest && first.id !== latest.id) setPair({ first, latest }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [services, profile.id, songId]);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useEffect(() => () => { if (playingRef.current) services.audio.stopPhrases(); }, [services]);

  const play = (which: 'first' | 'latest') => {
    if (!pair) return;
    if (playing) services.audio.stopPhrases();
    if (playing === which) { setPlaying(null); return; }
    setPlaying(which);
    void services.audio.resume().catch(() => undefined);
    void services.audio.playRecording(pair[which], transpose ? { transpose } : undefined).then(() => setPlaying(p => (p === which ? null : p)));
  };

  // Struggle across sessions → a gentle switch suggestion.
  const switchTip = useMemo(() => {
    const accs = result.profileAfter.sessions.filter(s => s.songId === songId && s.stats.stepsTotal > 0).slice(-5).map(s => s.stats.accuracy);
    return suggestSwitch(profile, songId, assessStruggle(accs), allSongs(profile));
  }, [result.profileAfter, profile, songId]);

  const isActive = profile.activeSongIds.includes(songId);
  const inRepertoire = profile.repertoire.some(r => r.songId === songId);
  // Path and course exercises live on the path / in their lesson: they never take an active-song slot or join the repertoire.
  const isExercise = isExerciseSong(songId);
  const offerActive = !isExercise && meaningful && !isActive && !inRepertoire && progressAfter.stage !== 'done';
  const offerRepertoire = !isExercise && progressAfter.stage === 'done' && !inRepertoire;

  const addActive = () => {
    try {
      services.profiles.addActiveSong(profile.id, songId);
      toast(`"${song.title}" is one of your active songs now.`, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not add the song.', 'warn');
    }
  };
  const toRepertoire = () => {
    services.profiles.addToRepertoire(profile.id, songId);
    toast(`"${song.title}" is in your repertoire. Yours to keep! 🎉`, 'success');
  };

  // Compare with the saved tempo before this session, not the tempo of this try (a slow try is not a step back).
  const tempoBefore = progressBefore.tempoFactor;
  const tempoNext = progressAfter.tempoFactor;
  const guideNow = GUIDE_LEVELS.find(g => g.level === summary.guideLevel);
  const guideNext = GUIDE_LEVELS.find(g => g.level === progressAfter.guideLevel);
  const maxGap = Math.max(1, ...report.map(r => Math.abs(r.medianMs)));

  return (
    <div className="pr-summary stack-lg">
      <section className={`hero pr-summary-hero${stageUp ? ' pr-stage-up' : ''}`} aria-labelledby="pr-sum-h">
        <h2 id="pr-sum-h" ref={headingRef} tabIndex={-1}>
          {stageUp ? <>New stage: {STAGE_INFO[progressAfter.stage].title} <span aria-hidden="true">🎉</span></> : "That's a wrap"}
        </h2>
        <p className="pr-encourage" aria-live="polite">{message}</p>
        <div className="row">
          <StageBadge stage={progressAfter.stage} />
          <span className="small muted">{STAGE_INFO[progressAfter.stage].goal}</span>
        </div>
      </section>

      {/* Today's session: straight on to the next item (only while a plan for today is stored). */}
      <TodayNext here={{ name: 'practice', songId }} />

      <section className="card" aria-label="Session stats">
        <div className="pr-tiles">
          <StatTile value={stats.stepsTotal ? pct(stats.accuracy) : '—'} label="chords landed" trend={accTrend} hint={previous ? `Last time: ${pct(previous.stats.accuracy)}` : undefined} />
          <StatTile
            value={stats.timingErrorsMs.length ? formatMs(timing) : '—'}
            label={mode === 'wait' ? 'typical pause before a chord' : 'typical distance from the beat'}
            hint="Smaller is steadier"
          />
          <StatTile value={stats.stepsTotal} label="chords played" />
          <StatTile value={`${Math.max(1, Math.round(stats.durationMs / 60000))} min`} label="at the piano" />
        </div>
      </section>

      {sound.length > 0 && (
        <section className="card pr-sound" aria-labelledby="pr-sound-h">
          <h3 id="pr-sound-h">Pedal and touch</h3>
          <ul className="pr-sound-list">
            {sound.map(line => <li key={line} className="small">{line}</li>)}
          </ul>
        </section>
      )}

      {(pathPassed || pathTooShort || offerActive || offerRepertoire) && (
        <section className="card pr-next" aria-label="What's next">
          {pathPassed && (
            <div className="row-between">
              <p className="pr-next-text"><span aria-hidden="true">✓ </span>Path step done — {song.title}.</p>
              {nextStep && (
                <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'practice', songId: `path-${nextStep.id}` })}>
                  Next step: {nextStep.title}
                </button>
              )}
            </div>
          )}
          {pathTooShort && (
            <p className="pr-next-text">Play the loop all the way through to finish this step.</p>
          )}
          {offerRepertoire && (
            <div className="row-between">
              <p className="pr-next-text">You can play this one for real now.</p>
              <button type="button" className="btn btn-primary" onClick={toRepertoire}>Move to repertoire</button>
            </div>
          )}
          {offerActive && (
            <div className="row-between">
              <p className="pr-next-text small muted">Keep this song close at hand?</p>
              <button type="button" className="btn btn-sm" onClick={addActive}>Add to my active songs</button>
            </div>
          )}
        </section>
      )}

      <div className="grid-2">
        <section className="card" aria-labelledby="pr-tr-h">
          <h3 id="pr-tr-h">Chord changes</h3>
          {report.length === 0 ? (
            <p className="muted small">No chord changes measured this time — play a full loop to see them here.</p>
          ) : (
            <ol className="pr-report">
              {report.slice(0, 5).map((r, i) => (
                <li key={r.key}>
                  <div className="row-between">
                    <span className="pr-report-key">{r.key}</span>
                    <span className="mono small">{gapText(r.medianMs, mode)} <span className="muted">· {r.count}×</span></span>
                  </div>
                  <div className="bar pr-report-bar" aria-hidden="true"><span style={{ width: `${(Math.abs(r.medianMs) / maxGap) * 100}%` }} /></div>
                  {(i === 0 || i === 1) && <p className="small muted pr-report-tip">{transitionAdvice(r.key, r.medianMs, mode)}</p>}
                </li>
              ))}
            </ol>
          )}
          {overnight.length > 0 && (
            <div className="pr-overnight">
              <p className="pr-overnight-title"><span aria-hidden="true">🌙 </span>Sleep did its thing</p>
              <ul>{overnight.slice(0, 3).map(o => <li key={o.key} className="small">{o.message}</li>)}</ul>
            </div>
          )}
        </section>

        <section className="card stack" aria-labelledby="pr-nt-h">
          <h3 id="pr-nt-h">Next time</h3>
          <p className="small">
            <strong>Tempo {Math.round(tempoNext * 100)}%</strong>{' '}
            <span className="muted">
              {tempoNext > tempoBefore + 1e-6 ? `— up from ${Math.round(tempoBefore * 100)}%. You've earned it.`
                : tempoNext < tempoBefore - 1e-6 ? `— a little slower, so the changes feel easy again.`
                  : '— same again; it is settling in nicely.'}
            </span>
          </p>
          {guideNext && (
            <p className="small">
              <strong>Lights: {guideNext.name}</strong>{' '}
              <span className="muted">
                {progressAfter.guideLevel > summary.guideLevel ? `— a bit less help than ${guideNow?.name.toLowerCase() ?? 'before'}. Your hands know the way.`
                  : progressAfter.guideLevel < summary.guideLevel ? '— a little more help for now. It fades again as soon as it clicks.'
                    : '— staying the same.'}
              </span>
            </p>
          )}
          {pair && (
            <div className="pr-day1">
              <p className="pr-day1-title">Day 1 vs today</p>
              <div className="row">
                <button type="button" className="btn btn-sm" aria-pressed={playing === 'first'} onClick={() => play('first')}>
                  {playing === 'first' ? '■ Stop' : '▶ Day 1'}
                </button>
                <button type="button" className="btn btn-sm" aria-pressed={playing === 'latest'} onClick={() => play('latest')}>
                  {playing === 'latest' ? '■ Stop' : '▶ Today'}
                </button>
              </div>
              <p className="small muted">Hear how far you've come.</p>
            </div>
          )}
          {switchTip && (
            <div className="pr-switch-tip">
              <p className="small">{switchTip.message}</p>
              <button type="button" className="btn btn-sm" onClick={() => navigate({ name: 'practice', songId: switchTip.songId })}>Switch song</button>
            </div>
          )}
        </section>
      </div>

      {jam && <WhereNext song={song} profile={result.profileAfter} combo={jam} />}

      <nav className="pr-sum-actions" aria-label="After the session">
        <button type="button" className="btn btn-primary btn-big" onClick={onAgain}>Again</button>
        <button type="button" className="btn" onClick={() => navigate({ name: 'memory', songId })}>Memory warm-up</button>
        <button type="button" className="btn" onClick={() => navigate({ name: 'colour', songId })}>Colour lab</button>
        {jam && (
          <button type="button" className="btn" onClick={() => { void unlockAudio(); navigate({ name: 'jam', ...jam }); }}>
            Back to Jam
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={() => navigate({ name: 'home' })}>Home</button>
      </nav>
    </div>
  );
}
