/**
 * Practice — the core experience. Set up (mode, hands, tempo, lights, feel), play with live guide lights
 * and feedback, then a summary that shows real progress.
 *
 * Jam songs (`jam-<progression>--<key>--<style>`): the id fixes the pattern and the key, so the remix
 * preference is ignored and picking a pattern or key navigates to the sibling jam id (no profile write;
 * each combination keeps its own progress). Lights are untouched: usePracticeSession lights only the keys
 * to press now, steady.
 *
 * Key (every other song but path / course exercises): the song really moves. The chosen key is saved
 * per song (SongProgress.key) and the keyed song (core/songKey songInKey) is built here, so the
 * arrangement, chords, lights, scoring, band, tune and summary all follow; progress stays with the song id.
 * Transpose: only the app's sound moves (SongProgress.transpose), for a singer's comfort. The session
 * takes it at Start (SessionConfig.transpose) and the monitored piano follows AudioEngine.setLiveTranspose
 * while this screen is open. With a MIDI piano not heard through the app it is off (its own speaker
 * would clash with the band).
 *
 * Words: a carol or Swedish song with public-domain words (Song.lyrics) shows them as a karaoke line
 * above the chord strip (practice/KaraokeLine), timed by the session (PracticeSession.lyricBeat), the
 * verses carrying on through the loops. The Words switch (Controls) is remembered per profile
 * (settings.showWords); Key and Transpose don't touch the words, and the lit keys never change for them.
 *
 * Feel and pedal: one short line under the keyboard says how the pattern should sound (core/patterns
 * feelLine: "Feel: firm on 1, light on 2 and 3 · Pedal: a little, or none"), next to the live pedal
 * indicator, which is also the virtual pedal (components/PedalControl: press and hold, or Space / V).
 * Both are advice: no stage depends on pedal or touch, and neither ever lights a key.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { safeBpm } from '../../audio/tempoMap';
import { allSongs, chartPlayableKeys, findProgression, findSong, playableKeys } from '../../core/curriculum';
import { comboOfSongId, keyChipLabel, loopNumerals } from '../../core/jams';
import { arrange, feelLine, getStyle, hasStyle, playerNotes, sheetVoicingApplies } from '../../core/patterns';
import { keyChoiceApplies, keyRangeOf, songInKey, type KeyRange } from '../../core/songKey';
import { jamSongId } from '../../core/songIds';
import { chordSymbol, chordToRoman, keyDisplayName, keyToPc, pcToKey } from '../../core/theory';
import type { Arrangement, GuideFrame, GuideLevel, HandsMode, KeyName, PracticeMode, Song, Step, SongProgress, TrackMix } from '../../core/types';
import { reduceReference } from '../../midi/midiFile';
import { CATALOG } from '../../courses/registry';
import { newSongProgress, suggestSwitch } from '../../practice/coach';
import { hasPlayerNotes } from '../../practice/engine';
import { planStatus, practiceNudge, sameTarget } from '../../practice/todaySession';
import { MAX_TRANSPOSE, normalizeTranspose } from '../../profile/store';
import { useApp, useProfile } from '../AppContext';
import { ChordStrip } from '../components/ChordStrip';
import { EmptyState, ProgressBar, StageBadge } from '../components/common';
import { PedalControl } from '../components/PedalControl';
import { PianoKeyboard } from '../components/PianoKeyboard';
import { useHeldNotes, useScreenKeys, useToday } from '../hooks';
import { BandMix, type MixRole } from './practice/BandMix';
import { Controls } from './practice/Controls';
import {
  asRefLevel, backingTracksFor, refLevelLabel, chordLoop, defaultMode, defaultRefLevel, EMPTY, handsLabel, hasTrackRole, isImported, keyboardRange,
  hummedTune, songLyricLayout, stageGoal, trackMix, tuneFits, type RefLevel,
} from './practice/helpers';
import { KaraokeLine } from './practice/KaraokeLine';
import { LiveFeedback } from './practice/LiveFeedback';
import { PracticeSummary } from './practice/SessionSummary';
import { usePracticeSession, type SessionConfig } from './practice/usePracticeSession';
import './PracticeScreen.css';
import { hasLitKeys } from '../../lights/guide';
import { levelOfSettings, PLAY_LEVELS, type PlayLevel } from '../../practice/levels';
import { easyChart, hasHardChords } from '../../core/easyChords';
import type { LessonLink } from '../services';
import { PracticeLessonBanner } from './practice/PracticeLessonBanner';
import { useStripPeek } from './lesson/ChordPeek';

const SLOW_TRY = 0.6;
/** Band / singer volume changes are saved once the slider rests this long (a drag is many changes). */
const MIX_SAVE_MS = 300;
const CELEBRATE_FRAME: GuideFrame = { ...EMPTY, celebrate: true };

export function PracticeScreen({ songId, styleId, level, playLevel, lesson }: { songId: string; styleId?: string; level?: number; playLevel?: PlayLevel; lesson?: LessonLink }): JSX.Element {
  const { navigate } = useApp();
  const profile = useProfile();
  const written = useMemo(() => findSong(songId, profile), [songId, profile]);
  // The key the learner practises it in (absent = written; jams and exercises have none, see songInKey).
  const chosen = profile.songProgress[songId]?.key;
  const range = useKeyRange();
  const song = useMemo(() => (written ? songInKey(written, chosen, range) : undefined), [written, chosen, range]);
  if (!song || !written) {
    return (
      <EmptyState
        icon="🎼"
        title="We couldn't find that song"
        text="It may have been removed. Pick another one from your library."
        action={<button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'library' })}>Open the library</button>}
      />
    );
  }
  return <Practice song={song} writtenKey={written.chart.key} styleIdProp={styleId} levelProp={level} playLevel={playLevel} lesson={lesson} />;
}

/** The player's keyboard (and lit keys, when lights are on): which way an imported song moves to a key. */
function useKeyRange(): KeyRange {
  const r = keyRangeOf(useProfile().settings);
  // The same object while the numbers stay the same, so the keyed song (and its arrangement) is kept.
  return useMemo<KeyRange>(() => r, [r.lowest, r.highest, r.litLowest, r.litHighest]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A song's saved progress with one preference set, or removed when `value` is undefined. */
function withPref<K extends 'key' | 'transpose'>(prog: SongProgress, field: K, value: SongProgress[K] | undefined): SongProgress {
  const next = { ...prog };
  if (value === undefined) delete next[field];
  else next[field] = value;
  return next;
}

function clampTempo(f: number): number {
  return Math.min(1, Math.max(0.5, Number.isFinite(f) ? f : 0.7));
}

function Practice({ song, writtenKey, styleIdProp, levelProp, playLevel, lesson }: {
  song: Song; writtenKey: KeyName; styleIdProp?: string; levelProp?: number; playLevel?: PlayLevel; lesson?: LessonLink;
}): JSX.Element {
  const { navigate, toast, updateProfile, unlockAudio, services, midiStatus } = useApp();
  const profile = useProfile();
  const progress = profile.songProgress[song.id] ?? newSongProgress(song.id, profile.settings.defaultGuideLevel);
  const imported = isImported(song);
  const held = useHeldNotes();
  const screenKeys = useScreenKeys();
  const session = usePracticeSession(song.id);
  const { view, result } = session;

  // A jam's id fixes its pattern and key (null for every other song).
  const jam = useMemo(() => comboOfSongId(song.id), [song.id]);
  const jamProgression = jam ? findProgression(jam.progressionId) : undefined;
  const jamKnownKeys = useMemo(
    () => (jamProgression ? playableKeys(jamProgression, profile.chordsKnown) : []),
    [jamProgression, profile.chordsKnown],
  );
  // Every other song (but path / course exercises) has a Key of its own: ✓ where every chord is known.
  const keyChoice = !jam && keyChoiceApplies(song.id);
  const songKnownKeys = useMemo(
    () => (keyChoice ? chartPlayableKeys(song.chart, profile.chordsKnown) : []),
    [keyChoice, song.chart, profile.chordsKnown],
  );
  const keyMoved = song.chart.key !== writtenKey;

  // ── Transpose (the app's sound only) ────────────────────────────────────
  // A MIDI piano that isn't heard through the app plays the keys pressed from its own speaker: moving
  // the band away from it would clash, so Transpose is off until "Hear notes through the app" is on.
  const transposeBlocked = midiStatus.inputs.length > 0 && !profile.settings.monitorInput;
  const transpose = transposeBlocked ? 0 : progress.transpose ?? 0;
  const soundsIn = transpose !== 0 ? keyChipLabel(pcToKey(keyToPc(song.chart.key) + transpose), song.chart.mode) : null;
  const audio = services.audio;
  // A running session keeps the Transpose it started with (SessionConfig.transpose), even when a MIDI
  // piano is plugged in or out meanwhile; set in start() / listen() below.
  const [sessionTranspose, setSessionTranspose] = useState(0);

  // ── Arrangement ─────────────────────────────────────────────────────────
  const defaultStyleId = hasStyle(song.defaultStyleId) ? song.defaultStyleId : 'pulse';
  const wanted = jam ? defaultStyleId : styleIdProp ?? progress.styleId ?? defaultStyleId;
  const styleId = hasStyle(wanted) ? wanted : defaultStyleId;
  const [refLevel, setRefLevel] = useState<RefLevel>(() => asRefLevel(levelProp) ?? defaultRefLevel(progress.stage));

  // The player's keyboard: under 61 keys the notes are fitted onto it (core/keyboardFit); otherwise unchanged.
  const { keyboardLowest, keyboardHighest } = profile.settings;
  // Easy chords (core/easyChords): songs with sevenths can be played as plain triads; levels 1–2 switch it on.
  const hardChords = !imported && hasHardChords(song.chart);
  const [easyOn, setEasyOn] = useState(() => (playLevel ? PLAY_LEVELS.find(l => l.level === playLevel)?.easy ?? false : false));
  const easy = hardChords && easyOn;
  const arrangement = useMemo<Arrangement>(() => {
    const keyboard = [keyboardLowest, keyboardHighest] as const;
    if (imported) return reduceReference(song, refLevel, keyboard);
    return arrange(easy ? easyChart(song.chart) : song.chart, styleId, { keyboard });
  }, [song, imported, refLevel, styleId, keyboardLowest, keyboardHighest, easy]);
  const chart = arrangement.chart;
  const loop = useMemo(() => chordLoop(chart), [chart]);
  const symbols = useMemo(() => chart.events.map(e => chordSymbol(e.chord, chart.key, chart.mode)), [chart]);
  // The progression's own numerals when they line up with the loop (so III stays III, not V/vi).
  // With easy chords the song's own numerals (ii7, V7 …) would name chords not being played: derive them.
  const numerals = useMemo(() => (easy ? null : loopNumerals(song, loop.chart.events.length)) ?? loop.chart.events.map(e => {
    try { return chordToRoman(e.chord, chart.key, chart.mode); } catch { return ''; }
  }), [song, loop, chart, easy]);
  /** Built-in progression loops (`prog-*`) offer Jam: the same chords with any pattern, in any key. */
  const loopProgressionId = song.id.startsWith('prog-') ? song.progressionId : undefined;
  const asOnSheet = useMemo(() => !imported && sheetVoicingApplies(song.chart, styleId), [imported, song.chart, styleId]);
  const range = useMemo(() => keyboardRange(arrangement, profile.settings.keyboardLowest), [arrangement, profile.settings.keyboardLowest]);

  // ── Settings ────────────────────────────────────────────────────────────
  // Opened at a playing level (a lesson's band step): start with that level's settings.
  const startPreset = playLevel ? PLAY_LEVELS.find(l => l.level === playLevel) : undefined;
  const litKeys = hasLitKeys(profile.settings.lights);
  const [mode, setMode] = useState<PracticeMode>(() => startPreset?.mode ?? defaultMode(progress.stage));
  const [hands, setHands] = useState<HandsMode>(() => startPreset?.hands ?? 'both');
  const [tempoOverride, setTempoOverride] = useState<number | null>(() => (startPreset ? clampTempo(startPreset.tempo) : null));
  // A level's lights are the least fade: never more help than the coach has already faded to.
  const [guideOverride, setGuideOverride] = useState<GuideLevel | null>(() =>
    (startPreset && litKeys ? (Math.max(startPreset.guide, progress.guideLevel) as GuideLevel) : null));
  const tempo = clampTempo(tempoOverride ?? progress.tempoFactor);
  const guideLevel: GuideLevel = guideOverride ?? progress.guideLevel;
  const bpm = safeBpm(chart.bpm * tempo); // the tempo you will hear (audio clamps to 20–400)
  const [struggleDismissed, setStruggleDismissed] = useState(false);
  /** The coach offers one slow try first; a switch only once that slow try has been taken. */
  const [slowTried, setSlowTried] = useState(false);
  const [highDismissed, setHighDismissed] = useState(false);
  const busy = view.status !== 'idle';
  const playing = view.status === 'running' || view.status === 'countIn';
  // Between takes, tap a chord in the strip to hear it and see its keys (in the key you are playing in).
  const peek = useStripPeek(loop.chart, !busy, transpose);
  // The learner's own monitored notes follow too, while this song is open (and never on another screen);
  // during a session, at the session's own Transpose so they stay with the band.
  const liveTranspose = busy ? sessionTranspose : transpose;
  useEffect(() => {
    audio.setLiveTranspose(liveTranspose);
    return () => audio.setLiveTranspose(0);
  }, [audio, liveTranspose, song.id]);

  // ── Imported band & singer ──────────────────────────────────────────────
  // Levels the learner just moved, kept here until saved (and used straight away by Start).
  const [mixDraft, setMixDraft] = useState<{ songId: string; mix: TrackMix } | null>(null);
  const mixSave = useRef<{ timer: ReturnType<typeof setTimeout>; flush: () => void } | null>(null);
  const draft = mixDraft?.songId === song.id ? mixDraft.mix : undefined;
  const mix = trackMix(song, { stage: progress.stage, mix: draft ? { ...progress.mix, ...draft } : progress.mix });
  // An import's own tracks, or a built-in carol's hummed tune (its singer, see core/carolTunes). The
  // tune rests when the chosen style re-times the song to another bar length (a 4/4 carol as a waltz).
  const tuneRests = !tuneFits(song, arrangement);
  const roles = { backing: hasTrackRole(song, 'backing'), singer: hasTrackRole(song, 'singer') && !tuneRests };
  const trackNames = (role: 'backing' | 'singer') => (song.backingTracks ?? []).filter(t => t.role === role).map(t => t.name);
  // The latest draft, so two changes before the next render (e.g. two quick toggles) both count.
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const setMix = (role: MixRole, value: number) => {
    if (busy) return;
    const next = { ...draftRef.current, [role]: value };
    draftRef.current = next;
    setMixDraft({ songId: song.id, mix: next });
    if (mixSave.current) clearTimeout(mixSave.current.timer);
    const id = song.id;
    const flush = () => {
      mixSave.current = null;
      updateProfile(p => {
        const prog = p.songProgress[id] ?? newSongProgress(id, p.settings.defaultGuideLevel);
        return { ...p, songProgress: { ...p.songProgress, [id]: { ...prog, mix: { ...prog.mix, ...next } } } };
      });
    };
    mixSave.current = { timer: setTimeout(flush, MIX_SAVE_MS), flush };
  };
  // Leaving the screen (or the song) saves a level still waiting for the slider to rest.
  useEffect(() => () => {
    const pending = mixSave.current;
    if (pending) { clearTimeout(pending.timer); pending.flush(); }
  }, [song.id]);

  // ── Words (the karaoke line) ────────────────────────────────────────────
  // A carol's or Swedish song's public-domain words, on the tune as the singer sings it here: none when
  // a remix re-times the tune (it rests, and the words with it). Key and Transpose don't touch them.
  const words = useMemo(() => songLyricLayout(song, arrangement, imported ? 'reference' : styleId), [song, arrangement, imported, styleId]);
  const wordsOn = profile.settings.showWords !== false;
  const setWordsOn = (on: boolean) => updateProfile(p => ({ ...p, settings: { ...p.settings, showWords: on } }));

  const cfg = (tempoFactor = tempo): SessionConfig => ({
    arrangement, mode, hands, tempoFactor, guideLevel, styleId: imported ? 'reference' : styleId, loopBeats: loop.beats,
    // Heard in play-along only (the session ignores them in wait mode); never lit or scored.
    // A carol's tune is fitted to the arrangement: left out on another grid, swung with a swung style.
    tracks: mode === 'playalong' ? backingTracksFor(song, mix, { arrangement, styleId }) : undefined,
    transpose,
    ...(easy ? { easyChords: true } : {}),
  });

  // ── Actions ─────────────────────────────────────────────────────────────
  const start = (tempoFactor?: number) => {
    setStruggleDismissed(false);
    setHighDismissed(false);
    setSessionTranspose(transpose);
    peek.silence();
    session.start(cfg(tempoFactor));
  };
  const listen = () => {
    setSessionTranspose(transpose);
    peek.silence();
    session.listen(cfg());
  };
  const stop = async () => {
    const r = await session.stop();
    if (!r) toast('No notes that time, so nothing was saved. Ready when you are.');
  };
  const slowTry = async () => {
    await session.stop({ silent: true });
    setSlowTried(true);
    setTempoOverride(SLOW_TRY);
    toast('Saved. Now one slow, easy pass — just enjoy the changes.', 'success');
    start(SLOW_TRY);
  };
  const switchTo = async (id: string) => {
    await session.stop({ silent: true });
    navigate({ name: 'practice', songId: id });
  };
  const pickStyle = (id: string) => {
    if (id === styleId || busy) return;
    if (jam) {
      // Another pattern is another jam: navigate to it, never store a remix on this one.
      navigate({ name: 'practice', songId: jamSongId(jam.progressionId, jam.key, id) });
      return;
    }
    updateProfile(p => {
      const prog = p.songProgress[song.id] ?? newSongProgress(song.id, p.settings.defaultGuideLevel);
      return { ...p, songProgress: { ...p.songProgress, [song.id]: { ...prog, styleId: id } } };
    });
    // Keep a lesson's link and the level being played across the remount.
    const lvl = levelOfSettings({ hands, mode, tempo, guide: guideLevel, easy }, litKeys, hardChords);
    navigate({ name: 'practice', songId: song.id, styleId: id, ...(lvl ? { playLevel: lvl } : {}), ...(lesson ? { lesson } : {}) });
  };
  const pickKey = (k: KeyName) => {
    if (!jam || k === jam.key || busy) return;
    navigate({ name: 'practice', songId: jamSongId(jam.progressionId, k, jam.styleId) });
  };
  /** Another key for this song: saved, and the screen re-arranges in place (no navigation). */
  const pickSongKey = (k: KeyName) => {
    if (!keyChoice || k === song.chart.key || busy) return;
    const id = song.id;
    updateProfile(p => {
      const prog = p.songProgress[id] ?? newSongProgress(id, p.settings.defaultGuideLevel);
      return { ...p, songProgress: { ...p.songProgress, [id]: withPref(prog, 'key', k === writtenKey ? undefined : k) } };
    });
  };
  const setTranspose = (n: number) => {
    if (busy || transposeBlocked) return;
    const id = song.id;
    const value = normalizeTranspose(Math.max(-MAX_TRANSPOSE, Math.min(MAX_TRANSPOSE, n)));
    updateProfile(p => {
      const prog = p.songProgress[id] ?? newSongProgress(id, p.settings.defaultGuideLevel);
      return { ...p, songProgress: { ...p.songProgress, [id]: withPref(prog, 'transpose', value) } };
    });
  };
  const toJam = (screen: { progressionId: string; key?: KeyName; styleId?: string }) => {
    void unlockAudio();
    navigate({ name: 'jam', ...screen });
  };
  const again = () => {
    // Playing at a level: keep it (its speed and lights). Otherwise the coach's suggestions come back.
    if (levelOfSettings({ hands, mode, tempo, guide: guideLevel, easy }, litKeys, hardChords) === null) {
      setTempoOverride(null);
      setGuideOverride(null);
    }
    session.clearResult();
  };

  // ── Live derived bits ───────────────────────────────────────────────────
  const steps = arrangement.steps;
  const step = steps[Math.min(view.stepIndex, Math.max(0, steps.length - 1))];
  // The chord to play next (what the lights show) …
  const chordIdx = step ? step.chordIndex : 0;
  // … and the chord the band is playing right now. The strip and the big chord follow the SOUND, so the
  // screen never runs a chord ahead of what you hear; the target is shown as "next" with its keys lit.
  const soundingIdx = view.soundingChord ?? chordIdx;
  const stripIndex = playing ? soundingIdx % Math.max(1, loop.period) : -1;
  const nEvents = Math.max(1, chart.events.length);
  const afterSounding = (soundingIdx + 1) % nEvents;
  // Wait mode: the chord you're asked for (may equal the sounding one at the start or on repeated strikes).
  const waitTarget = chordIdx;
  const passPos = step && arrangement.totalBeats > 0 ? step.startBeat / arrangement.totalBeats : 0;

  const playable = useMemo(() => hasPlayerNotes(arrangement, hands), [arrangement, hands]);
  const nothingToPlay = steps.length > 0 && !playable
    ? `Nothing for the ${handsLabel(hands)} ${imported ? 'at this level' : 'in this feel'} — try both hands${imported ? ' or a fuller level' : ''}.`
    : null;

  // Before a take: the whole first chord is lit. A broken or flowing pattern spreads the chord over
  // several steps, so the first step's keys burn steady ("start here") and the chord's other keys
  // pulse as "next" — you see the shape you are about to play, not just its first note.
  const previewFrame = useMemo<GuideFrame>(() => {
    const steps = arrangement.steps;
    const at = steps.findIndex(s => playerNotes(s, hands).length > 0);
    if (at < 0) return EMPTY;
    const keysOf = (s: Step) => playerNotes(s, hands).map(n => n.midi);
    const now = new Set(keysOf(steps[at]));
    const rest = new Set<number>();
    for (let i = at + 1; i < steps.length && steps[i].chordIndex === steps[at].chordIndex; i++) {
      for (const m of keysOf(steps[i])) if (!now.has(m)) rest.add(m);
    }
    const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b);
    return { ...EMPTY, now: sorted(now), next: sorted(rest) };
  }, [arrangement, hands]);
  const previewSpread = previewFrame.next.length > 0;

  const stageUp = result !== null && result.progressAfter.stage !== result.progressBefore.stage;
  const frame = result ? (stageUp ? CELEBRATE_FRAME : EMPTY) : busy ? view.frame : previewFrame;

  const comfort = useMemo(
    () => (view.struggle === 'unproductive' && slowTried ? suggestSwitch(profile, song.id, 'unproductive', allSongs(profile)) : null),
    [view.struggle, slowTried, profile, song.id],
  );
  const comfortTitle = comfort ? findSong(comfort.songId, profile)?.title ?? 'your comfort song' : null;
  const showStruggle = playing && view.struggle === 'unproductive' && !struggleDismissed;
  const lastPass = view.passAccuracies[view.passAccuracies.length - 1];
  // Today's session: opened as a plan item that was still to do, the "that's your time" nudge waits for
  // the item's minutes (not the whole session length) and points at the plan's next item. The item is
  // remembered for as long as this song stays open, so "Again" keeps the same nudge. Outside the plan
  // nothing changes.
  const today = useToday();
  const planItemRef = useRef<{ songId: string; itemId: string | null } | null>(null);
  const plan = useMemo(() => (profile.today?.date === today ? planStatus(profile, CATALOG, today) : null), [profile, today]);
  if (planItemRef.current?.songId !== song.id) {
    const open = plan?.entries.find(e => !e.done && sameTarget(e.item.target, { name: 'practice', songId: song.id }));
    planItemRef.current = { songId: song.id, itemId: open?.item.id ?? null };
  }
  const planItem = plan?.entries.find(e => e.item.id === planItemRef.current?.itemId)?.item ?? null;
  const planNext = planItem ? plan?.entries.find(e => !e.done && e.item !== planItem)?.item ?? null : null;
  const nudge = practiceNudge(profile.settings.sessionMinutes, planItem, planNext);
  const showHigh = playing && !showStruggle && !highDismissed
    && view.elapsedSec >= nudge.minutes * 60 && lastPass !== undefined && lastPass >= 0.85;

  const feelName = imported ? 'Your imported part' : hasStyle(styleId) ? getStyle(styleId).name : styleId;
  // How this pattern should sound, in one line (none for an imported part: it has no feel record).
  const feelText = imported ? null : feelLine(styleId);
  const keyLabel = `${keyDisplayName(chart.key, chart.mode)} ${chart.mode === 'minor' ? 'minor' : 'major'}${soundsIn ? ` · sounds in ${soundsIn}` : ''}`;

  const keyboard = (
    <PianoKeyboard
      lowest={range.lo}
      highest={range.hi}
      held={held}
      frame={frame}
      onNote={screenKeys}
      keyName={chart.key}
      labels="c"
      className="pr-keyboard"
    />
  );

  return (
    <div className="pr stack-lg">
      {lesson && (
        <PracticeLessonBanner
          link={lesson}
          songId={song.id}
          result={result}
          // Back to lesson mid-session: finish the take first, so a run that counts is counted.
          stopSession={() => (busy ? session.stop({ silent: true }) : Promise.resolve(null))}
        />
      )}
      <header className="pr-head">
        <div className="pr-head-text">
          <h1 className="pr-title">{song.title}</h1>
          <div className="row pr-meta">
            {song.artist && <span className="muted small">{song.artist}</span>}
            <StageBadge stage={progress.stage} />
            <span className="chip">{keyLabel}</span>
            <span className="chip">{imported ? `Level ${refLevel} · ${refLevelLabel(refLevel)}` : feelName}</span>
            {asOnSheet && <span className="chip chip-teal">As written on your sheet</span>}
          </div>
        </div>
        {!busy && !result && (jam ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => toJam({ progressionId: jam.progressionId, key: jam.key, styleId: jam.styleId })}
          >
            ← Jam
          </button>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate({ name: 'home' })}>← Home</button>
        ))}
      </header>

      {result ? (
        <>
          {stageUp && <div className="card pr-stage pr-stage-celebrate">{keyboard}</div>}
          <PracticeSummary song={song} result={result} onAgain={again} transpose={transpose} />
        </>
      ) : (
        <>
          <section className="card pr-stage" aria-label="Your piano">
            {words && wordsOn && (
              <KaraokeLine
                layout={words}
                beat={session.lyricBeat}
                active={playing || view.status === 'listening'}
                lang={song.tags.includes('swedish') ? 'sv' : undefined}
              />
            )}
            <ChordStrip
              chart={loop.chart}
              currentIndex={stripIndex}
              showRoman
              ariaLabel={playing ? 'Chords of the loop, current chord highlighted' : 'Chords of the loop'}
              className="pr-strip"
              onSelect={peek.onSelect}
              selected={peek.selected}
              selectHint={peek.selectHint}
            />
            {peek.panel}

            <div className="pr-status">
              {view.status === 'countIn' && view.countIn !== null ? (
                <p className="pr-countin" aria-live="assertive">
                  <span className="pr-countin-n" key={view.countIn}>{view.countIn}</span>
                  <span className="muted small">get ready…</span>
                </p>
              ) : playing ? (
                <div className="pr-now">
                  <p className="pr-now-chord">
                    {mode === 'wait' && waitTarget === soundingIdx ? (
                      <>
                        <span className="muted small">Play</span>
                        <strong>{symbols[waitTarget] ?? ''}</strong>
                        {symbols.length > 1 && <span className="muted small">then {symbols[afterSounding]}</span>}
                      </>
                    ) : mode === 'wait' ? (
                      <>
                        <span className="muted small">Now</span>
                        <strong>{symbols[soundingIdx] ?? ''}</strong>
                        <span className="muted small">next {symbols[waitTarget]} — play it when you're ready</span>
                      </>
                    ) : (
                      <>
                        <span className="muted small">Now</span>
                        <strong>{symbols[soundingIdx] ?? ''}</strong>
                        {symbols.length > 1 && <span className="muted small">then {symbols[afterSounding]}</span>}
                      </>
                    )}
                  </p>
                  <ProgressBar value={passPos} label={`Time ${view.loops + 1} through`} />
                </div>
              ) : view.status === 'listening' ? (
                <p className="pr-now-chord"><span className="muted small">Listen…</span><strong>{loop.period > 1 ? `${loop.period} chords` : symbols[0]}</strong></p>
              ) : view.status === 'saving' ? (
                <p className="muted" role="status">Saving your session…</p>
              ) : (
                <p className="pr-loopline">
                  <span className="muted small">The loop</span>{' '}
                  <span className="pr-numerals">{numerals.filter(Boolean).join(' – ') || symbols.slice(0, loop.period).join(' – ')}</span>
                  {nothingToPlay
                    ? <span className="small pr-nothing" role="status"> · {nothingToPlay}</span>
                    : <span className="muted small"> · your first chord is lit{previewSpread ? ' — start on the steady key' : ''}</span>}
                </p>
              )}
            </div>

            {keyboard}

            <div className="pr-feelrow">
              {feelText && <p className="small pr-feel">{feelText}</p>}
              <PedalControl hint={!busy} className="pr-pedal" />
            </div>

            <div className="pr-actions">
              {playing ? (
                <button type="button" className="btn btn-primary btn-big" onClick={() => void stop()}>Stop</button>
              ) : view.status === 'listening' ? (
                <button type="button" className="btn btn-big" onClick={session.stopListening}>Stop listening</button>
              ) : (
                <>
                  <button type="button" className="btn btn-primary btn-big" onClick={() => start()} disabled={view.status === 'saving' || !playable}>
                    Start
                  </button>
                  <button type="button" className="btn" onClick={listen} disabled={view.status === 'saving'}>
                    <span aria-hidden="true">🎧</span> Listen first
                  </button>
                </>
              )}
              <span className="small muted pr-recap">
                {mode === 'wait' ? 'Wait mode' : 'Play along'} · {handsLabel(hands)} · {Math.round(tempo * 100)}%
              </span>
            </div>
          </section>

          {showStruggle && (
            <section className="card pr-banner" role="status" aria-label="A suggestion">
              <p>
                {!slowTried
                  ? "This one is putting up a fight — that's normal. Let's try one slow, easy pass. Your brain keeps working on it in the background."
                  : comfort && comfortTitle
                    ? `Thanks for giving it a slow try. How about some time with "${comfortTitle}" now? This one will feel easier after a break — your brain keeps working on it.`
                    : "Thanks for giving it a slow try. It might be a good moment for a break — come back to it tomorrow and it will often feel easier."}
              </p>
              <div className="row">
                {!slowTried ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void slowTry()}>One slow try at 60%</button>
                ) : comfort && comfortTitle ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void switchTo(comfort.songId)}>
                    Switch to {comfortTitle}
                  </button>
                ) : null}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStruggleDismissed(true)}>Keep going</button>
              </div>
            </section>
          )}
          {showHigh && (
            <section className="card pr-banner pr-banner-good" role="status" aria-label="End on a high">
              <p>{nudge.text}</p>
              <div className="row">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void stop()}>Finish here</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHighDismissed(true)}>Keep playing</button>
              </div>
            </section>
          )}

          {busy && view.status !== 'listening' ? (
            <LiveFeedback view={view} />
          ) : (
            <div className="pr-setup">
              <div className="pr-setup-main">
                <Controls
                  disabled={busy}
                  mode={mode}
                  onMode={setMode}
                  hands={hands}
                  onHands={setHands}
                  tempo={tempo}
                  autoTempo={tempoOverride === null}
                  onTempo={f => setTempoOverride(f === null ? null : clampTempo(f))}
                  bpm={bpm}
                  guideLevel={guideLevel}
                  onGuide={setGuideOverride}
                  litKeys={litKeys}
                  onLevel={level => {
                    const preset = PLAY_LEVELS.find(l => l.level === level);
                    if (!preset) return;
                    setHands(preset.hands);
                    setMode(preset.mode);
                    setTempoOverride(clampTempo(preset.tempo));
                    if (litKeys) setGuideOverride(Math.max(preset.guide, progress.guideLevel) as GuideLevel);
                    setEasyOn(preset.easy);
                  }}
                  easyChords={hardChords ? { on: easyOn, onChange: setEasyOn } : undefined}
                  bestLevel={progress.bestLevel}
                  imported={imported}
                  refLevel={refLevel}
                  onRefLevel={setRefLevel}
                  styleId={styleId}
                  defaultStyleId={defaultStyleId}
                  onStyle={pickStyle}
                  jam={jam && jamProgression
                    ? { mode: jamProgression.mode, keyName: jam.key, knownKeys: jamKnownKeys, onKey: pickKey }
                    : undefined}
                  songKey={keyChoice
                    ? { mode: song.chart.mode, keyName: song.chart.key, writtenKey, knownKeys: songKnownKeys, onKey: pickSongKey, detected: imported }
                    : undefined}
                  transpose={{
                    value: transpose,
                    soundsIn,
                    onChange: setTranspose,
                    blocked: transposeBlocked,
                    onOpenSettings: () => navigate({ name: 'settings' }),
                    max: MAX_TRANSPOSE,
                  }}
                  words={song.lyrics ? {
                    on: wordsOn,
                    onChange: setWordsOn,
                    note: words ? undefined : 'The words follow the tune, which rests in this feel — go back to the original feel to see them.',
                  } : undefined}
                />
                {(roles.backing || roles.singer || tuneRests) && (
                  <BandMix
                    roles={roles}
                    names={{ backing: trackNames('backing'), singer: trackNames('singer') }}
                    mix={mix}
                    onChange={setMix}
                    disabled={busy}
                    mode={mode}
                    singerStage={progress.stage === 'singer'}
                    hummed={hummedTune(song)}
                    singerNote={tuneRests
                      ? `The tune is written in ${song.chart.beatsPerBar}/4, so it rests while this style plays in ${chart.beatsPerBar}/4.`
                      : undefined}
                    memoryKey={`${profile.id}:${song.id}`}
                  />
                )}
              </div>
              <section className="card pr-about" aria-labelledby="pr-about-h">
                <h2 id="pr-about-h" className="pr-card-title">This song</h2>
                <ol className="pr-loop-list" aria-label="Chords of the loop with roman numerals">
                  {loop.chart.events.map((e, i) => (
                    <li key={i}>
                      <span className="pr-loop-sym">{symbols[i]}</span>
                      <span className="pr-loop-num">{numerals[i]}</span>
                      <span className="pr-loop-beats small muted">{e.beats} beat{e.beats === 1 ? '' : 's'}</span>
                    </li>
                  ))}
                </ol>
                {song.notes && <p className="small muted">{song.notes}</p>}
                {song.lyrics && <p className="small muted pr-words-credit">{song.lyrics.credit}</p>}
                <p className="small"><strong>Goal right now:</strong> {stageGoal(progress.stage, song)}.</p>
                {progress.sessions > 0 && (
                  <p className="small muted">
                    {progress.sessions} session{progress.sessions === 1 ? '' : 's'} so far · best {Math.round(progress.bestAccuracy * 100)}%
                  </p>
                )}
                {loopProgressionId && (
                  <button
                    type="button"
                    className="btn btn-sm pr-jam-link"
                    onClick={() => toJam({ progressionId: loopProgressionId, ...(keyMoved ? { key: song.chart.key } : {}) })}
                  >
                    Jam with these chords →
                  </button>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
