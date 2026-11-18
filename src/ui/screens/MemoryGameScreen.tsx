/**
 * Memory game — a 2–3 minute musical call & response built from the song being learned.
 *
 * Flow: Listen (the app plays a short phrase and lights each shape as it sounds, unless "Ears only")
 * → Your turn (note-ons go to MemoryGame.input, tick every 100 ms) → success (chunk name, score, maybe
 * a level up) or fail (the right shapes are shown one by one, then Try again / Hear it again).
 * After ~3 minutes the screen suggests moving on to practice.
 * Today's session: as the plan's warm-up it is ticked once a round is won (or after its minutes), and
 * from then on one button goes on to the plan's next item. Not when a course lesson launched the game.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { noteName } from '../../core/theory';
import type { ChordChart, GuideFrame, KeyName, Midi } from '../../core/types';
import { EMPTY_FRAME } from '../../lights/guide';
import { MAX_LEVEL, MemoryGame, type MemoryRound, type MemoryState } from '../../practice/memoryGame';
import { useApp, useProfile } from '../AppContext';
import type { LessonLink } from '../services';
import { EmptyState } from '../components/common';
import { PianoKeyboard } from '../components/PianoKeyboard';
import { TodayNext } from '../components/TodayNext';
import { useHeldNotes, useNoteInput, useScreenKeys, useStableSong, useToday } from '../hooks';
import { LessonTaskBanner, useLessonTask } from './lesson/LessonTaskBanner';
import './MemoryGameScreen.css';

// ─── Constants & copy ────────────────────────────────────────────────────────

const LEVELS: { level: number; name: string; what: string }[] = [
  { level: 1, name: 'Single notes', what: 'the root of each chord' },
  { level: 2, name: 'Two-note shapes', what: 'root plus a third or fifth' },
  { level: 3, name: 'Triads', what: 'full chords, root position' },
  { level: 4, name: 'Inversions', what: 'chords the way accompanists move' },
  { level: 5, name: 'Colours', what: '7ths and add9s mixed in' },
];


const TICK_MS = 100;
const WARM_UP_MS = 3 * 60 * 1000;
const PHRASE_LEAD_MS = 50;
const REVEAL_STEP_MS = 750;
const CELEBRATE_MS = 1300;
const EARS_ONLY_SUGGEST_LEVEL = 3;
const KB_LOW: Midi = 48;
const KB_HIGH: Midi = 84;

/** Games started in this page session (varies the seed when the screen is reopened). */
let gamesStarted = 0;

function levelInfo(level: number) {
  return LEVELS[Math.max(1, Math.min(MAX_LEVEL, level)) - 1];
}

function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Start time (ms from phrase start) of each item, from the round's notes (one start beat per item). */
function itemStartTimes(round: MemoryRound): number[] {
  const beats = [...new Set(round.notes.map(n => n.startBeat))].sort((a, b) => a - b);
  const b0 = beats.length ? beats[0] : 0;
  const msPerBeat = 60000 / Math.max(1, round.bpm);
  return beats.map(b => PHRASE_LEAD_MS + (b - b0) * msPerBeat);
}

/** "notes" / "shapes" / "chords" for a round, from the size of its shapes. */
function shapeWordOf(round: MemoryRound): string {
  const size = Math.max(0, ...round.items.map(it => it.midis.length));
  return size <= 1 ? 'notes' : size === 2 ? 'shapes' : 'chords';
}

function frameOf(now: Midi[], celebrate = false): GuideFrame {
  return { ...EMPTY_FRAME, now, celebrate };
}

type View = 'ready' | 'playing' | 'yourTurn' | 'success' | 'fail';

interface Outcome {
  chunk: string;
  labels: string[];
  points: number;
  perfect: boolean;
  levelChange: 'up' | 'down' | null;
  level: number;
}

// ─── Screen ──────────────────────────────────────────────────────────────────

export interface MemoryGameScreenProps {
  songId: string;
  /** Set when a course lesson step launched this screen: a task banner, the step's start level, no celebration lights. */
  lesson?: LessonLink;
}

export function MemoryGameScreen({ songId, lesson }: MemoryGameScreenProps): JSX.Element {
  const profile = useProfile();
  const { navigate } = useApp();
  // Stable across profile writes: a course song is rebuilt on each lookup (see useStableSong).
  const song = useStableSong(songId, profile);
  const task = useLessonTask(lesson, 'memory');

  if (!song) {
    return (
      <div className="mg">
        <EmptyState
          icon="🎧"
          title="That song isn't here any more"
          text="Pick another song from the library and the warm-up will build itself from its chords."
          action={<button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'library' })}>Open the library</button>}
        />
      </div>
    );
  }
  const body = (
    <MemoryGameBody
      songId={songId}
      songTitle={song.title}
      chart={song.chart}
      keyName={song.chart.key}
      inLesson={!!task}
      onRoundWon={task?.bump}
      startLevel={task ? task.step.startLevel ?? 1 : undefined}
      listenLights={task ? !task.step.byEar : true}
    />
  );
  if (!task) return body;
  return (
    <div className="stack">
      <LessonTaskBanner {...task.banner} />
      {body}
    </div>
  );
}

interface BodyProps {
  songId: string;
  songTitle: string;
  chart: ChordChart;
  keyName: KeyName;
  /** Called once per round won. */
  onRoundWon?: () => void;
  /** Level to start at (default: the best level reached on this song, else 1). */
  startLevel?: number;
  /** Light each shape while the phrase plays (default true; false = by ear: screen and lit keys stay dark). */
  listenLights?: boolean;
  /** Launched from a course lesson: no celebration lights, no "practise the song" detour. */
  inLesson?: boolean;
}

function MemoryGameBody({ songId, songTitle, chart, keyName, onRoundWon, startLevel, listenLights = true, inLesson = false }: BodyProps): JSX.Element {
  const profile = useProfile();
  const { services, navigate, back, unlockAudio } = useApp();
  const { audio, profiles } = services;
  const onRoundWonRef = useRef(onRoundWon);
  onRoundWonRef.current = onRoundWon;

  const [game] = useState(() => {
    gamesStarted += 1;
    const seed = profile.sessions.length * 7919 + gamesStarted;
    return new MemoryGame(chart, startLevel ?? profile.memoryBest[songId] ?? 1, seed);
  });
  const [gs, setGs] = useState<MemoryState>(() => game.getState());
  const [playing, setPlaying] = useState(false);
  const [activeItem, setActiveItem] = useState<number | null>(null);
  const [revealItem, setRevealItem] = useState<number | null>(null);
  const [revealDone, setRevealDone] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [earsOnly, setEarsOnly] = useState(!listenLights);
  const [message, setMessage] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [roundsWon, setRoundsWon] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const held = useHeldNotes();
  const screenKeys = useScreenKeys();

  // Timers & cancellation of phrase playback.
  const timers = useRef(new Set<number>());
  const playToken = useRef(0);
  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => { timers.current.delete(id); fn(); }, ms);
    timers.current.add(id);
  }, []);
  const clearTimers = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current.clear();
  }, []);

  const view: View = playing ? 'playing' : gs.phase === 'listen' ? 'ready' : gs.phase;
  const round = gs.round;
  // The level of the round on screen (a retry after a level-down still replays the old level).
  const level = gs.roundLevel;
  const lvl = levelInfo(level);

  // ── Elapsed warm-up timer ──
  useEffect(() => {
    const start = performance.now();
    const id = window.setInterval(() => setElapsed(performance.now() - start), 1000);
    return () => window.clearInterval(id);
  }, []);
  const warmedUp = elapsed >= WARM_UP_MS;

  // ── Today's session: the warm-up counts once a round is won, or after its minutes (no record says so) ──
  const today = useToday();
  const planItem = !inLesson && profile.today?.date === today
    ? profile.today.items.find(i => i.target.name === 'memory' && i.target.songId === songId)
    : undefined;
  const planItemId = planItem?.id;
  const warmUpPlayed = roundsWon >= 1 || warmedUp || (planItem !== undefined && elapsed >= planItem.minutes * 60_000);
  useEffect(() => {
    if (!planItemId || !warmUpPlayed) return;
    try { profiles.markTodayDone(profile.id, planItemId, today); } catch { /* the plan is only a suggestion */ }
  }, [planItemId, warmUpPlayed, profile.id, profiles, today]);

  // ── Cleanup on unmount: stop sound, clear lights, cancel timers ──
  useEffect(() => () => {
    playToken.current += 1;
    for (const id of timers.current) window.clearTimeout(id);
    timers.current.clear();
    audio.stopAll();
    services.lights?.clear();
  }, [audio, services]);

  // ── Listen: play the current round and light each item as it sounds ──
  const play = useCallback(() => {
    void unlockAudio();
    clearTimers();
    const token = ++playToken.current;
    const r = game.getState().round;
    setGs(game.getState());
    setOutcome(null);
    setRevealItem(null);
    setRevealDone(false);
    setCelebrating(false);
    setPlaying(true);
    setActiveItem(null);
    setMessage(`Listen — ${r.items.length} ${shapeWordOf(r)} coming up.`);
    itemStartTimes(r).forEach((t, i) => later(() => setActiveItem(i), t));
    audio.playNotes(r.notes, r.bpm).then(() => {
      if (token !== playToken.current) return;
      clearTimers();
      setPlaying(false);
      setActiveItem(null);
      game.beginAnswer();
      setGs(game.getState());
      setMessage('Your turn — play it back.');
    }, () => undefined);
  }, [audio, clearTimers, game, later, unlockAudio]);

  /** Skip the rest of the phrase (stopPhrases resolves the pending playNotes promise; live notes keep sounding). */
  const skipToTurn = () => audio.stopPhrases();

  // ── Your turn: judge input ──
  const afterStep = useCallback((before: MemoryState, after: MemoryState) => {
    const changed = before.phase !== after.phase || before.position !== after.position
      || before.mistakes !== after.mistakes || before.collected.length !== after.collected.length;
    if (!changed) return;
    setGs(after);
    const n = after.round.items.length;

    if (after.phase === 'success') {
      const levelUp = after.level > before.level;
      const out: Outcome = {
        chunk: after.round.chunk,
        labels: after.round.items.map(it => it.label),
        points: after.score - before.score,
        perfect: after.mistakes === 0,
        levelChange: levelUp ? 'up' : null,
        level: after.level,
      };
      setOutcome(out);
      setRoundsWon(r => r + 1);
      onRoundWonRef.current?.();
      setCelebrating(true);
      later(() => setCelebrating(false), CELEBRATE_MS);
      audio.celebrate();
      // Course lessons never sweep the lit keys (steady keys-to-press only).
      if (!inLesson) services.lights?.celebrate();
      if (levelUp) {
        try { profiles.setMemoryBest(profile.id, songId, after.level); } catch { /* keep playing */ }
      }
      setMessage(`That was ${out.chunk} — one chunk! +${out.points}.${levelUp ? ` Level up: ${levelInfo(after.level).name}.` : ''}`);
      return;
    }

    if (after.phase === 'fail') {
      const levelDown = after.level < before.level;
      setOutcome({
        chunk: after.round.chunk,
        labels: after.round.items.map(it => it.label),
        points: 0,
        perfect: false,
        levelChange: levelDown ? 'down' : null,
        level: after.level,
      });
      setMessage(`Nearly! Here's how it goes — watch the keys.${levelDown ? ` Next round we'll ease off to ${levelInfo(after.level).name.toLowerCase()}.` : ''}`);
      // Show the right shapes one by one, then hold them all off.
      clearTimers();
      setRevealDone(false);
      after.round.items.forEach((_, i) => later(() => setRevealItem(i), 250 + i * REVEAL_STEP_MS));
      later(() => { setRevealItem(null); setRevealDone(true); }, 250 + n * REVEAL_STEP_MS);
      return;
    }

    if (after.mistakes > before.mistakes) {
      setMessage(`Not quite — have another go at ${after.position + 1} of ${n}.`);
    } else if (after.position > before.position) {
      setMessage(`${after.position} of ${n} — keep going.`);
    }
  }, [audio, clearTimers, inLesson, later, profile.id, profiles, services, songId]);

  useNoteInput(e => {
    if (e.type !== 'on') return;
    if (game.getState().phase !== 'yourTurn') return;
    const before = game.getState();
    afterStep(before, game.input(e.midi, e.timeMs));
  });

  useEffect(() => {
    if (gs.phase !== 'yourTurn') return;
    const id = window.setInterval(() => {
      const before = game.getState();
      afterStep(before, game.tick(performance.now()));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [afterStep, game, gs.phase]);

  // ── Actions ──
  const onListen = () => play();
  const onHearAgain = () => { game.retry(); play(); };
  const onNext = () => { game.nextRound(); play(); };
  const onRetry = () => {
    clearTimers();
    playToken.current += 1;
    game.retry();
    game.beginAnswer();
    setGs(game.getState());
    setOutcome(null);
    setRevealItem(null);
    setRevealDone(false);
    setCelebrating(false);
    setMessage('Your turn — from the top.');
  };

  // ── Lights (screen + lit keys) ──
  const frame = useMemo<GuideFrame>(() => {
    if (celebrating && !inLesson) return frameOf([], true);
    if (view === 'playing' && !earsOnly && listenLights && activeItem !== null) return frameOf(round.items[activeItem]?.midis ?? []);
    if (view === 'fail' && revealItem !== null) return frameOf(round.items[revealItem]?.midis ?? []);
    return EMPTY_FRAME;
  }, [activeItem, celebrating, earsOnly, inLesson, listenLights, revealItem, round, view]);

  useEffect(() => {
    const lights = services.lights;
    if (!lights || frame.celebrate) return;
    if (frame.now.length) lights.render(frame);
    else lights.clear();
  }, [frame, services]);

  // ── Progress dots ──
  const dotState = (i: number): 'done' | 'current' | 'pending' | 'miss' => {
    if (view === 'success') return 'done';
    if (view === 'playing') return activeItem === null ? 'pending' : i < activeItem ? 'done' : i === activeItem ? 'current' : 'pending';
    if (view === 'yourTurn') return i < gs.position ? 'done' : i === gs.position ? 'current' : 'pending';
    if (view === 'fail') {
      if (revealItem !== null) return i < revealItem ? 'done' : i === revealItem ? 'current' : 'pending';
      return i < gs.position ? 'done' : i === gs.position ? 'miss' : 'pending';
    }
    return 'pending';
  };
  const DOT_WORDS = { done: 'done', current: 'now', pending: 'to come', miss: 'missed' } as const;

  const shapeWord = shapeWordOf(round);
  const heldNames = held.map(m => noteName(m, keyName, chart.mode)).join(' ');

  // ── Stage copy ──
  let title: string;
  let text: string;
  switch (view) {
    case 'ready':
      title = 'Listen first';
      text = `I'll play a short phrase from ${songTitle}. Then it's your turn to play it back.`;
      break;
    case 'playing':
      title = 'Listening…';
      text = earsOnly || !listenLights ? 'Ears only — no lights. Picture the shapes as they go by.' : 'Watch the lit keys as each shape sounds.';
      break;
    case 'yourTurn':
      title = 'Your turn';
      text = `Play the ${round.items.length} ${shapeWord} back, in order. No rush — tempo doesn't count.`;
      break;
    case 'success':
      title = `That was ${outcome?.chunk ?? round.chunk} — one chunk!`;
      text = outcome?.perfect ? 'First try, every shape. Lovely.' : 'Got there — that recovery counts too.';
      break;
    case 'fail':
      title = 'Nearly there';
      text = revealDone ? 'Ready for another go? It sticks better each time.' : "Here's how it goes — watch the keys.";
      break;
  }

  const showEarsHint = listenLights && !earsOnly && level >= EARS_ONLY_SUGGEST_LEVEL && (view === 'ready' || view === 'success');

  return (
    <div className="mg">
      <header className="mg-head">
        <div className="mg-head-text">
          <p className="mg-eyebrow">Warm-up · 2–3 minutes</p>
          <h1 className="mg-title">Memory game</h1>
          <p className="muted mg-sub">Call &amp; response from <strong>{songTitle}</strong>.</p>
        </div>
        <div className="mg-head-side">
          <span className="chip mono mg-timer" role="timer" aria-label={`Warm-up time ${formatClock(elapsed)}`}>
            <span aria-hidden="true">⏱</span> {formatClock(elapsed)}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={back}>Back</button>
        </div>
      </header>

      {warmUpPlayed && !inLesson && <TodayNext here={{ name: 'memory', songId }} />}

      {warmedUp && !inLesson && (
        <section className="mg-warm card" aria-label="Warm-up done">
          <div>
            <h2 className="mg-warm-title">Warmed up — let's practise</h2>
            <p className="muted small mg-warm-text">Your ears and hands are awake. A good moment to play the song itself.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'practice', songId })}>
            Practise {songTitle}
          </button>
        </section>
      )}

      <div className="mg-layout">
        <section className={`card mg-stage mg-view-${view}${celebrating ? ' mg-celebrate' : ''}`} aria-labelledby="mg-stage-title">
          <div className="mg-stage-top">
            <span className={`chip ${view === 'yourTurn' ? 'chip-accent' : view === 'success' ? 'chip-good' : view === 'fail' ? 'chip-warn' : 'chip-teal'}`}>
              {view === 'ready' ? 'Ready' : view === 'playing' ? 'Listen' : view === 'yourTurn' ? 'Your turn' : view === 'success' ? 'Got it' : 'Nearly'}
            </span>
            <span className="muted small">Level {level} · {lvl.name}</span>
          </div>

          <h2 id="mg-stage-title" className="mg-stage-title">{title}</h2>
          <p className="mg-stage-text">{text}</p>

          <ol className="mg-dots" aria-label="Phrase progress">
            {round.items.map((_, i) => {
              const st = dotState(i);
              return (
                <li key={i} className={`mg-dot is-${st}`} aria-label={`Shape ${i + 1} of ${round.items.length}: ${DOT_WORDS[st]}`}>
                  <span aria-hidden="true">{i + 1}</span>
                </li>
              );
            })}
          </ol>

          {(view === 'success' || view === 'fail') && outcome && (
            <div className="mg-result">
              <ul className="mg-shapes" aria-label="The phrase">
                {outcome.labels.map((l, i) => (
                  <li key={i} className={`mg-shape${view === 'fail' && revealItem === i ? ' is-lit' : ''}`}>{l}</li>
                ))}
              </ul>
              {view === 'success' && (
                <p className="mg-points">
                  <span className="mg-plus">+{outcome.points}</span>
                  {outcome.perfect && <span className="chip chip-good">first try</span>}
                  {outcome.levelChange === 'up' && (
                    <span className="chip chip-accent">Level up → {levelInfo(outcome.level).name}</span>
                  )}
                </p>
              )}
              {view === 'fail' && outcome.levelChange === 'down' && (
                <p className="small muted">Next round eases off to {levelInfo(outcome.level).name.toLowerCase()} — then we build back up.</p>
              )}
            </div>
          )}

          {view === 'yourTurn' && (
            <p className="mg-held small">
              <span className="muted">Holding:</span> <span className="mono">{heldNames || '—'}</span>
              {gs.mistakes > 0 && <span className="chip chip-warn mg-retry-chip">one more try on this one</span>}
            </p>
          )}

          <div className="mg-actions">
            {view === 'ready' && (
              <button type="button" className="btn btn-primary btn-big" onClick={onListen}>
                <span aria-hidden="true">▶</span> Listen
              </button>
            )}
            {view === 'playing' && (
              <button type="button" className="btn" onClick={skipToTurn}>I've got it — my turn</button>
            )}
            {view === 'yourTurn' && (
              <button type="button" className="btn" onClick={onHearAgain}>
                <span aria-hidden="true">↻</span> Hear it again
              </button>
            )}
            {view === 'success' && (
              <button type="button" className="btn btn-primary btn-big" onClick={onNext}>
                Next round <span aria-hidden="true">→</span>
              </button>
            )}
            {view === 'fail' && (
              <>
                <button type="button" className="btn btn-primary btn-big" onClick={onRetry}>Try again</button>
                <button type="button" className="btn" onClick={onHearAgain}>
                  <span aria-hidden="true">↻</span> Hear it again
                </button>
              </>
            )}
          </div>

          <p className="cm-sr-only" aria-live="polite" role="status">{message}</p>
        </section>

        <aside className="card mg-side" aria-label="Your progress">
          <div className="mg-stats">
            <div className="stat">
              <span className="stat-value">{gs.score}</span>
              <span className="stat-label">Score</span>
            </div>
            <div className="stat">
              <span className="stat-value">{roundsWon}</span>
              <span className="stat-label">Rounds won</span>
            </div>
          </div>

          <h3 className="mg-side-title">Level</h3>
          <ol className="mg-levels">
            {LEVELS.map(l => (
              <li
                key={l.level}
                className={`mg-level${l.level === level ? ' is-current' : ''}${l.level < level ? ' is-past' : ''}`}
                aria-current={l.level === level ? 'step' : undefined}
              >
                <span className="mg-level-n" aria-hidden="true">{l.level}</span>
                <span className="mg-level-text">
                  <span className="mg-level-name">{l.name}</span>
                  <span className="mg-level-what">{l.what}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="small muted mg-level-note">Two clean rounds in a row move you up. Phrases get subtler, not longer.</p>

          <label className="mg-switch">
            <input
              type="checkbox"
              role="switch"
              checked={earsOnly || !listenLights}
              disabled={!listenLights}
              onChange={e => setEarsOnly(e.target.checked)}
              aria-describedby="mg-ears-desc"
            />
            <span className="mg-switch-track" aria-hidden="true"><span className="mg-switch-thumb" /></span>
            <span className="mg-switch-label">Ears only</span>
          </label>
          <p id="mg-ears-desc" className="small muted mg-ears-desc">No lights while the phrase plays.</p>
          {showEarsHint && (
            <p className="mg-ears-hint small">
              <span aria-hidden="true">👂</span> You're on {lvl.name.toLowerCase()} — ready to try it by ear?{' '}
              <button type="button" className="btn btn-sm" onClick={() => setEarsOnly(true)}>Turn on</button>
            </p>
          )}
        </aside>
      </div>

      <section className="card mg-keys" aria-label="Keyboard">
        <PianoKeyboard
          lowest={KB_LOW}
          highest={KB_HIGH}
          held={held}
          frame={frame}
          onNote={screenKeys}
          labels={frame.now.length ? 'lit' : 'c'}
          keyName={keyName}
          ariaLabel="Piano keyboard — play your answer here or on your piano"
        />
      </section>
    </div>
  );
}
