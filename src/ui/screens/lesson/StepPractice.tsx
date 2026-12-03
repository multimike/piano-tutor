/**
 * A practice step: a compact practice panel inside the lesson (usePracticeSession + PianoKeyboard +
 * ChordStrip + LiveFeedback). The lesson sets the style, hands, starting mode, tempo and guide, and
 * reads the SessionResult itself against the step's goal.
 *
 * Lights come only from the practice hook (keys to press now, steady). This panel never shows a
 * celebration frame. Without a MIDI piano, mode and tempo rules are waived and 'both' hands become
 * the right hand (the band plays the left). Computer keys count by letter in any octave, and the
 * on-screen keyboard shows only the learner's own notes (narrower on a phone).
 *
 * Pedal & Touch steps (goal.pedal / goal.touch): the style's feel line is shown, and a step that uses the
 * pedal shows the Pedal control (press and hold, or Space / V), so it works without a pedal. A touch goal
 * is waived when the session has no touch to judge ("touch not checked").
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { findSong } from '../../../core/curriculum';
import { arrange, feelLine, type ArrangeOptions } from '../../../core/patterns';
import type { Arrangement, GuideLevel, PracticeMode } from '../../../core/types';
import { estimateLevel, goalLine, practiceHands, practicePassed, practiceStart, type PracticeSettings } from '../../../courses/model';
import { CATALOG } from '../../../courses/registry';
import { chartBars, courseSongId, songForStep } from '../../../courses/songs';
import type { LessonRef, PracticeStep } from '../../../courses/types';
import { keysToPressOnly } from '../../../lights/drivers';
import { GUIDE_LEVELS, hasLitKeys } from '../../../lights/guide';
import { hasPlayerNotes } from '../../../practice/engine';
import { useApp, useProfile } from '../../AppContext';
import { ChordStrip } from '../../components/ChordStrip';
import { Segmented } from '../../components/common';
import { PedalControl } from '../../components/PedalControl';
import { PianoKeyboard } from '../../components/PianoKeyboard';
import { useHeldNotes, useScreenKeys } from '../../hooks';
import { chordLoop, practiceRange } from '../practice/helpers';
import { LiveFeedback } from '../practice/LiveFeedback';
import { usePracticeSession } from '../practice/usePracticeSession';
import { useStripPeek } from './ChordPeek';
import { HearButton } from './HearButton';
import { isNarrow } from './StepPlay';

export interface StepPracticeProps {
  lessonRef: LessonRef;
  step: PracticeStep;
  /** Called on a pass: score = accuracy; waived = passed with on-screen / computer keys (rules relaxed). */
  onDone(score: number, waived: boolean): void;
}

/** Guide choices offered in a lesson: Full guide, Chord changes, No lights (plus the current level). */
const GUIDE_CHOICES: GuideLevel[] = [0, 1, 4];
const TEMPO_CHOICES = [50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];
const MIN_CHECK_SEC = 20;
const MIN_CHECK_STEPS = 16;

type Outcome =
  | { kind: 'pass'; accuracy: number; waived: boolean; touchWaived: boolean }
  | { kind: 'fail'; hint: string }
  | { kind: 'empty' };

const HANDS_TEXT = { both: 'Both hands', left: 'Left hand', right: 'Right hand' } as const;

/** Computer keys are judged by letter in practice steps (see SessionConfig.foldComputerKeys). */
export const ANY_OCTAVE_TEXT = 'Using the computer keys? Any octave counts here — no need to press Z or X.';

export function StepPractice({ lessonRef, step, onDone }: StepPracticeProps): JSX.Element {
  const profile = useProfile();
  const { midiStatus } = useApp();
  const song = useMemo(() => {
    const id = courseSongId(lessonRef.lesson.id, step.id);
    try {
      return findSong(id, profile) ?? songForStep(lessonRef, step, sid => findSong(sid, profile));
    } catch {
      return undefined;
    }
  }, [lessonRef, step]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!song) return <p className="ls-error" role="alert">This practice could not be set up. Skip it for now — nothing is lost.</p>;
  return <PracticePanel lessonRef={lessonRef} step={step} onDone={onDone} songId={song.id} chart={song.chart} midi={midiStatus.inputs.length > 0} />;
}

interface PanelProps extends StepPracticeProps {
  songId: string;
  chart: Arrangement['chart'];
  midi: boolean;
}

function PracticePanel({ step, onDone, songId, chart, midi }: PanelProps): JSX.Element {
  const profile = useProfile();
  const held = useHeldNotes();
  const screenKeys = useScreenKeys();
  const session = usePracticeSession(songId);
  const { view } = session;
  const lit = hasLitKeys(profile.settings.lights);
  const ctx = useMemo(() => ({ midi, lit }), [midi, lit]);
  const hands = practiceHands(step, ctx);
  const tempoId = useId();

  const { keyboardLowest, keyboardHighest } = profile.settings;
  const arrangement = useMemo<Arrangement | null>(() => {
    // Under 61 keys the notes are fitted onto the player's keyboard (core/keyboardFit); otherwise unchanged.
    const opts: ArrangeOptions = { simplify: step.simplify, lhSimple: step.lhSimple, keyboard: [keyboardLowest, keyboardHighest] };
    try { return arrange(chart, step.styleId, opts); } catch { return null; }
  }, [chart, step.styleId, step.simplify, step.lhSimple, keyboardLowest, keyboardHighest]);
  const loop = useMemo(() => (arrangement ? chordLoop(arrangement.chart) : null), [arrangement]);
  // Only the learner's own notes (not the band's other hand), and narrower on a phone.
  const [narrow] = useState(isNarrow);
  const range = useMemo(
    () => (arrangement ? practiceRange(arrangement, hands, profile.settings.keyboardLowest, narrow) : { lo: 48, hi: 84 }),
    [arrangement, hands, profile.settings.keyboardLowest, narrow],
  );
  const playable = arrangement !== null && hasPlayerNotes(arrangement, hands);

  const [level] = useState(() => estimateLevel(profile, CATALOG).level);
  const [settings, setSettings] = useState<PracticeSettings>(() => practiceStart(step.goal, level, ctx));
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const checking = useRef(false);

  const playing = view.status === 'running' || view.status === 'countIn';
  const busy = view.status !== 'idle';
  // Before a take, tap a chord in the strip to hear it and see its keys.
  const peek = useStripPeek(loop?.chart ?? null, !busy);
  const loopsGoal = step.goal.loops ?? (chartBars(chart) >= 16 ? 1 : 2);

  const start = () => {
    if (!arrangement || !loop || !playable) return;
    setOutcome(null);
    peek.silence();
    session.start({
      arrangement, mode: settings.mode, hands, tempoFactor: settings.tempoFactor, guideLevel: settings.guideLevel,
      styleId: step.styleId, loopBeats: loop.beats, foldComputerKeys: true,
    });
  };

  const check = async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const r = await session.stop({ silent: true });
      if (!r) { setOutcome({ kind: 'empty' }); return; }
      const res = practicePassed(step.goal, r.summary, ctx, step.hands);
      if (res.passed) {
        const accuracy = Math.round(r.summary.stats.accuracy * 100) / 100;
        setOutcome({ kind: 'pass', accuracy, waived: res.waived, touchWaived: res.touchWaived });
        onDone(accuracy, res.waived);
      } else {
        setOutcome({ kind: 'fail', hint: res.hint ?? 'Keep going a little longer — play the loop through.' });
      }
    } finally {
      checking.current = false;
    }
  };

  // Auto-check once the loop has been played through enough.
  useEffect(() => {
    if (view.status !== 'running') return;
    if (view.loops >= loopsGoal && view.elapsedSec >= MIN_CHECK_SEC && view.stepsTotal >= MIN_CHECK_STEPS) void check();
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const tryAgain = () => {
    const prev = { passed: outcome?.kind === 'pass', settings };
    setSettings(practiceStart(step.goal, level, ctx, prev));
    setOutcome(null);
  };

  const guideChoices = useMemo(() => {
    const min = step.goal.minGuideLevel ?? 0;
    const levels = new Set<GuideLevel>([...GUIDE_CHOICES.filter(l => l >= min), settings.guideLevel]);
    return [...levels].sort((a, b) => a - b).map(l => ({ value: l, label: GUIDE_LEVELS[l].name }));
  }, [settings.guideLevel, step.goal.minGuideLevel]);

  const stripIndex = playing && loop ? (view.soundingChord ?? 0) % Math.max(1, loop.period) : -1;
  // Steps that are about how it sounds show the style's feel line, and the pedal control when the pedal is used.
  const usesPedal = step.goal.pedal !== undefined && step.goal.pedal !== 'dry';
  const feelText = step.goal.pedal !== undefined || step.goal.touch !== undefined ? feelLine(step.styleId) : null;
  const reduced = step.hands === 'both' && hands !== 'both';
  // "Listen first": one time round the loop with the band — a sound only, so no keys light.
  const listenBars = loop ? Math.max(1, Math.round(loop.beats / Math.max(1, loop.chart.beatsPerBar))) : 0;
  const frame = busy ? keysToPressOnly(view.frame) : undefined;

  if (!arrangement || !loop || !playable) {
    return <p className="ls-error" role="alert">There's nothing for {HANDS_TEXT[hands].toLowerCase()} to play in this one. Skip it for now — nothing is lost.</p>;
  }

  return (
    <div className="stack ls-practice">
      <p className="ls-para">{step.text}</p>
      <p className="small ls-goal"><strong>{goalLine(step.goal, ctx)}</strong></p>
      <p className="small muted ls-hands">
        {reduced ? 'Right hand only for now — the band plays the left' : `Hands: ${HANDS_TEXT[hands]}`}
      </p>
      {!midi && <p className="small muted ls-anyoctave">{ANY_OCTAVE_TEXT}</p>}
      {feelText && <p className="small ls-feel">{feelText}</p>}

      <div className="ls-settings">
        <div className="ls-setting">
          <span className="ls-label">Mode</span>
          <Segmented<PracticeMode>
            ariaLabel="Practice mode"
            value={settings.mode}
            disabled={busy}
            onChange={mode => setSettings(s => ({ ...s, mode }))}
            options={[{ value: 'wait', label: 'Wait for me' }, { value: 'playalong', label: 'Play along' }]}
          />
        </div>
        <div className="ls-setting">
          <label className="ls-label" htmlFor={tempoId}>Speed</label>
          <select
            id={tempoId}
            className="input ls-tempo"
            value={Math.round(settings.tempoFactor * 100)}
            disabled={busy}
            onChange={e => setSettings(s => ({ ...s, tempoFactor: Number(e.target.value) / 100 }))}
          >
            {[...new Set([...TEMPO_CHOICES, Math.round(settings.tempoFactor * 100)])].sort((a, b) => a - b).map(t => (
              <option key={t} value={t}>{t}%</option>
            ))}
          </select>
        </div>
        {lit && (
          <div className="ls-setting">
            <span className="ls-label">Lights</span>
            <Segmented<GuideLevel>
              ariaLabel="Guide lights"
              value={settings.guideLevel}
              disabled={busy}
              onChange={guideLevel => setSettings(s => ({ ...s, guideLevel }))}
              options={guideChoices}
            />
          </div>
        )}
      </div>

      <ChordStrip
        chart={loop.chart}
        currentIndex={stripIndex}
        ariaLabel="Chords of the loop"
        className="ls-strip"
        onSelect={peek.onSelect}
        selected={peek.selected}
        selectHint={peek.selectHint}
      />
      {peek.panel}

      <div className="ls-keys">
        <PianoKeyboard
          lowest={range.lo}
          highest={range.hi}
          held={held}
          frame={frame}
          onNote={screenKeys}
          labels="none"
          keyName={chart.key}
          ariaLabel="Piano keyboard — play here or on your piano"
        />
      </div>

      {usesPedal && <PedalControl className="ls-pedal" />}

      <div className="row ls-practice-actions">
        {playing ? (
          <>
            <button type="button" className="btn btn-primary" onClick={() => void check()}>Stop &amp; check</button>
            <span className="small muted">Time {view.loops + 1} through</span>
          </>
        ) : view.status === 'saving' ? (
          <p className="muted small" role="status">Checking…</p>
        ) : outcome?.kind === 'fail' || outcome?.kind === 'empty' ? (
          <button type="button" className="btn btn-primary" onClick={tryAgain}>Try again</button>
        ) : outcome?.kind === 'pass' ? (
          <button type="button" className="btn" onClick={tryAgain}>Play it once more</button>
        ) : (
          <>
            {step.listenFirst && !busy && (
              <HearButton
                sound={{ kind: 'groove', chart: step.chart, styleId: step.styleId, bars: listenBars }}
                label="Listen first"
                className="btn"
              />
            )}
            <button type="button" className="btn btn-primary" onClick={start}>Start</button>
          </>
        )}
      </div>

      <div role="status" aria-live="polite" className="ls-practice-result">
        {outcome?.kind === 'pass' && (
          <p className="ls-feedback is-good">
            <span aria-hidden="true">✓ </span>Passed — {Math.round(outcome.accuracy * 100)}%
            {outcome.waived && !midi ? ' (on-screen keys)' : outcome.touchWaived ? ' (touch not checked)' : outcome.waived ? ' (on-screen keys)' : ''}
          </p>
        )}
        {outcome?.kind === 'fail' && <p className="ls-feedback">{outcome.hint}</p>}
        {outcome?.kind === 'empty' && <p className="ls-feedback">Play a few chords first, then we can check.</p>}
      </div>

      {busy && <LiveFeedback view={view} />}
    </div>
  );
}
