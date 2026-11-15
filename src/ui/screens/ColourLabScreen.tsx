/**
 * Colour lab — learn to decorate the song's chords (core/colour).
 *
 * Left: the technique palette (by level). Main: plain vs coloured chord strips with A/B listening and
 * a loop (drums + bass; the learner plays the chords), an on-screen keyboard lighting the suggested
 * voicing (now), its colour tones (colour) and — when improvising — the safe notes, plus live naming
 * of what is played. Below: an ear-training mini game and the two principles.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyColour, COLOUR_TECHNIQUES, getTechnique, techniqueForKey } from '../../core/colour';
import { arrange, getStyle, hasStyle } from '../../core/patterns';
import { chordAtBeat, chordSymbol } from '../../core/theory';
import type { BackingHandle } from '../../audio/audioEngine';
import type { Arrangement, GuideFrame, Midi, Song } from '../../core/types';
import { voiceSequence } from '../../core/voicing';
import { EMPTY_FRAME } from '../../lights/guide';
import { useApp, useProfile } from '../AppContext';
import type { LessonLink } from '../services';
import { ChordStrip } from '../components/ChordStrip';
import { EmptyState, Segmented } from '../components/common';
import { PianoKeyboard } from '../components/PianoKeyboard';
import { useHeldNotes, useScreenKeys, useStableSong } from '../hooks';
import { LessonTaskBanner, useLessonTask } from './lesson/LessonTaskBanner';
import {
  chartsEqual, colourFrameParts, firstDifferenceBeat, liveFeedback, notesInWindow, phraseWindow, plainIndexFor,
  type LiveFeedback,
} from './colour/colourLabModel';
import { EarTraining } from './colour/EarTraining';
import { TechniquePalette } from './colour/TechniquePalette';
import './ColourLabScreen.css';

const HEAR_BARS = 4;
const EAR_BARS = 2;
const KB_LOW: Midi = 48;
const KB_HIGH: Midi = 84;
const LOOP_PARTS = { drums: true, bass: true, accompaniment: false, guide: false, click: false };

type Feel = 'whole' | 'song';

interface Feedback extends LiveFeedback {
  /** Names of techniques this chord marked as tried for the first time. */
  fresh: string[];
}

function pickDefaultTechnique(song: Song, tried: string[]): string {
  const byLevel = [...COLOUR_TECHNIQUES].sort((a, b) => a.level - b.level);
  const changes = byLevel.filter(t => !chartsEqual(song.chart, applyColour(song.chart, t.id)));
  return (changes.find(t => !tried.includes(t.id)) ?? changes[0] ?? byLevel[0]).id;
}

function safeArrange(chart: Song['chart'], styleId: string): Arrangement {
  try {
    return arrange(chart, styleId);
  } catch {
    return arrange(chart, 'whole');
  }
}

export interface ColourLabScreenProps {
  songId: string;
  /** Set when a course lesson step launched this screen: a task banner and the step's technique. */
  lesson?: LessonLink;
}

function knownTechnique(id: string | undefined): string | undefined {
  if (!id) return undefined;
  try { getTechnique(id); return id; } catch { return undefined; }
}

export function ColourLabScreen({ songId, lesson }: ColourLabScreenProps): JSX.Element {
  const { navigate, back } = useApp();
  const profile = useProfile();
  // Stable across profile writes: a course song is rebuilt on each lookup (see useStableSong).
  const song = useStableSong(songId, profile);
  const task = useLessonTask(lesson, 'colour');
  if (!song) {
    return (
      <EmptyState
        icon="🎨"
        title="We couldn't find that song"
        text="It may have been removed. Pick another one from the library."
        action={<button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'library' })}>Open the library</button>}
      />
    );
  }
  if (!task) return <ColourLab song={song} onBack={back} />;
  const technique = task.step.technique;
  const bump = task.bump;
  return (
    <div className="stack">
      <LessonTaskBanner {...task.banner} />
      <ColourLab
        song={song}
        onBack={back}
        initialTechnique={knownTechnique(technique)}
        onTried={id => { if (id === technique) bump(); }}
      />
    </div>
  );
}

interface ColourLabProps {
  song: Song;
  onBack: () => void;
  /** Technique to open with (overrides the default pick). */
  initialTechnique?: string;
  /** Called each time the learner plays a technique (where markColourTried runs). */
  onTried?: (id: string) => void;
}

function ColourLab({ song, onBack, initialTechnique, onTried }: ColourLabProps): JSX.Element {
  const { services, navigate, unlockAudio } = useApp();
  const profile = useProfile();
  const { audio, profiles } = services;
  const tried = profile.colourTechniquesTried;

  // ── Technique & feel ──
  const [techniqueId, setTechniqueId] = useState(() => initialTechnique ?? pickDefaultTechnique(song, tried));
  const onTriedRef = useRef(onTried);
  onTriedRef.current = onTried;
  // Descriptions and tips are worded for the song's key ("On D♭ just add E♭" in Db).
  const songKey = song.chart.key;
  const songMode = song.chart.mode;
  const techniques = useMemo(() => COLOUR_TECHNIQUES.map(t => techniqueForKey(t, songKey, songMode)), [songKey, songMode]);
  const technique = useMemo(() => techniqueForKey(getTechnique(techniqueId), songKey, songMode), [techniqueId, songKey, songMode]);
  const songStyle = hasStyle(song.defaultStyleId) ? song.defaultStyleId : null;
  const [feel, setFeel] = useState<Feel>('whole');
  const styleId = feel === 'song' && songStyle ? songStyle : 'whole';

  const plainArr = useMemo(() => safeArrange(song.chart, styleId), [song.chart, styleId]);
  const colouredArr = useMemo(() => safeArrange(applyColour(song.chart, techniqueId), styleId), [song.chart, techniqueId, styleId]);
  const plainChart = plainArr.chart;
  const colouredChart = colouredArr.chart;
  const { key, mode } = colouredChart;
  const bpm = colouredChart.bpm;
  const unchanged = useMemo(() => firstDifferenceBeat(plainChart, colouredChart) < 0, [plainChart, colouredChart]);
  const changedCount = useMemo(
    () => colouredChart.events.filter(e => {
      const p = chordAtBeat(plainChart, e.startBeat);
      return !p || p.event.startBeat !== e.startBeat || chordSymbol(p.event.chord, key, mode) !== chordSymbol(e.chord, key, mode);
    }).length,
    [plainChart, colouredChart, key, mode],
  );

  // ── Position (beat of the current chord; survives technique changes) ──
  const [posBeat, setPosBeat] = useState(0);
  const at = chordAtBeat(colouredChart, posBeat) ?? { event: colouredChart.events[0], index: 0 };
  const currentIndex = colouredChart.events.length ? at.index : -1;
  const colouredChord = at.event?.chord;
  const plainAt = at.event ? chordAtBeat(plainChart, at.event.startBeat) : undefined;
  const plainChord = plainAt?.event.chord ?? colouredChord;
  const plainIndex = plainIndexFor(plainChart, colouredChart, currentIndex);

  const selectChord = useCallback((i: number) => {
    const ev = colouredChart.events[i];
    if (ev) setPosBeat(ev.startBeat);
  }, [colouredChart]);

  // ── Audio: A/B, loop ──
  const [hearing, setHearing] = useState<'plain' | 'coloured' | null>(null);
  const [looping, setLooping] = useState(false);
  const [audioEpoch, setAudioEpoch] = useState(0);
  const hearToken = useRef(0);
  const handleRef = useRef<BackingHandle | null>(null);

  const hearWindow = useMemo(() => phraseWindow(plainChart, colouredChart, HEAR_BARS), [plainChart, colouredChart]);
  const earWindow = useMemo(() => phraseWindow(plainChart, colouredChart, EAR_BARS), [plainChart, colouredChart]);
  const earPlain = useMemo(() => notesInWindow(plainArr, earWindow), [plainArr, earWindow]);
  const earColoured = useMemo(() => notesInWindow(colouredArr, earWindow), [colouredArr, earWindow]);

  const silence = useCallback(() => {
    hearToken.current += 1;
    setHearing(null);
    setLooping(false);
    audio.stopAll();
  }, [audio]);

  const hear = async (which: 'plain' | 'coloured') => {
    silence();
    setAudioEpoch(e => e + 1);
    void unlockAudio();
    const my = hearToken.current;
    const arr = which === 'plain' ? plainArr : colouredArr;
    setHearing(which);
    setPosBeat(hearWindow[0]);
    await audio.playNotes(notesInWindow(arr, hearWindow), bpm);
    if (hearToken.current === my) setHearing(null);
  };

  const toggleLoop = () => {
    const on = !looping;
    silence();
    setAudioEpoch(e => e + 1);
    if (on) {
      void unlockAudio();
      setLooping(true);
    }
  };

  useEffect(() => {
    if (!looping) return;
    const total = colouredArr.chart.totalBeats || colouredArr.totalBeats;
    const handle = audio.startBacking({
      arrangement: colouredArr,
      bpm: colouredArr.chart.bpm,
      hands: 'both',
      parts: LOOP_PARTS,
      styleId: colouredArr.styleId,
      loop: true,
      onBeat: beat => {
        if (beat < 0 || total <= 0) return;
        setPosBeat(((beat % total) + total) % total);
      },
    });
    handleRef.current = handle;
    return () => {
      handle.stop();
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [looping, colouredArr, audio]);

  // ── Keyboard frame ──
  const [improvise, setImprovise] = useState(false);
  const lo = Math.max(profile.settings.keyboardLowest, KB_LOW);
  const hi = Math.min(profile.settings.keyboardHighest, KB_HIGH);
  const [kbLo, kbHi] = hi - lo >= 12 ? [lo, hi] : [profile.settings.keyboardLowest, profile.settings.keyboardHighest];
  const voicings = useMemo(() => {
    const rLo = Math.max(kbLo, 53);
    const rHi = Math.min(kbHi, 79);
    const range: [Midi, Midi] | undefined = rHi - rLo >= 12 ? [rLo, rHi] : undefined;
    return voiceSequence(colouredChart.events.map(e => e.chord), range ? { range } : {});
  }, [colouredChart, kbLo, kbHi]);

  const parts = useMemo(
    () => (colouredChord ? colourFrameParts(colouredChord, voicings[currentIndex] ?? [], key, mode, kbLo, kbHi, improvise) : null),
    [colouredChord, voicings, currentIndex, key, mode, kbLo, kbHi, improvise],
  );
  const frame = useMemo<GuideFrame>(
    () => (parts ? { ...EMPTY_FRAME, now: parts.now, colour: parts.colour, safe: parts.safe } : EMPTY_FRAME),
    [parts],
  );

  useEffect(() => {
    services.lights?.render(frame);
  }, [frame, services]);

  // ── Cleanup on unmount ──
  useEffect(() => () => {
    hearToken.current += 1;
    handleRef.current?.stop();
    audio.stopAll();
    services.lights?.clear();
  }, [audio, services]);

  // ── Live naming ──
  const held = useHeldNotes();
  const screenKeys = useScreenKeys();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const previousHeld = useRef<Midi[] | undefined>(undefined);
  const advanceOnRelease = useRef(false);
  const heldKey = held.join(',');
  const latest = useRef({ plainChord, colouredChord, techniqueId, key, mode, looping, currentIndex, colouredChart, tried });
  latest.current = { plainChord, colouredChord, techniqueId, key, mode, looping, currentIndex, colouredChart, tried };

  useEffect(() => {
    const ctx = latest.current;
    if (held.length === 0) {
      // Wait-style stepping when not looping: after the coloured chord, the next one lights up.
      if (advanceOnRelease.current && !ctx.looping) {
        const evs = ctx.colouredChart.events;
        const next = evs[(ctx.currentIndex + 1) % Math.max(1, evs.length)];
        if (next) setPosBeat(next.startBeat);
      }
      advanceOnRelease.current = false;
      return;
    }
    if (!ctx.colouredChord || !ctx.plainChord || held.length < 2) return;
    const fb = liveFeedback({
      held, previous: previousHeld.current, plain: ctx.plainChord, coloured: ctx.colouredChord,
      key: ctx.key, mode: ctx.mode, techniqueId: ctx.techniqueId,
    });
    if (new Set(held.map(m => m % 12)).size >= 3) previousHeld.current = held;
    if (!fb) return;
    const fresh = fb.tried.filter(id => !ctx.tried.includes(id));
    for (const id of fb.tried) {
      profiles.markColourTried(profile.id, id);
      onTriedRef.current?.(id);
    }
    if (fb.tone !== 'hint') advanceOnRelease.current = true;
    setFeedback({ ...fb, fresh: fresh.map(id => getTechnique(id).name) });
  }, [heldKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new technique starts fresh.
  useEffect(() => {
    setFeedback(null);
    previousHeld.current = undefined;
  }, [techniqueId]);

  const selectTechnique = useCallback((id: string) => setTechniqueId(id), []);

  const nextIndex = colouredChart.events.length > 1 ? (currentIndex + 1) % colouredChart.events.length : -1;
  const colouredSym = colouredChord ? chordSymbol(colouredChord, key, mode) : '';
  const plainSym = plainChord ? chordSymbol(plainChord, key, mode) : '';
  const nextSym = nextIndex >= 0 ? chordSymbol(colouredChart.events[nextIndex].chord, key, mode) : '';

  const earUnavailable = unchanged
    ? `${technique.name} changes how you play, not which chords sound — so there's nothing to tell apart here. Pick a harmony colour like Major 7th to train your ear.`
    : undefined;

  return (
    <div className="cl">
      <header className="row-between cl-head">
        <div>
          <p className="cl-eyebrow">Colour lab</p>
          <h1>{song.title}</h1>
          <p className="muted cl-sub">Same chords, new colours. Try one idea at a time and listen to what it does.</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={onBack}>Back</button>
          <button type="button" className="btn" onClick={() => navigate({ name: 'practice', songId: song.id })}>Practise this song</button>
        </div>
      </header>

      <div className="cl-layout">
        <TechniquePalette techniques={techniques} selectedId={techniqueId} tried={tried} onSelect={selectTechnique} />

        <div className="cl-main">
          <section className="card cl-compare" aria-labelledby="cl-compare-title">
            <div className="row-between">
              <h2 id="cl-compare-title">{technique.name}</h2>
              <span className="small muted">
                {unchanged ? 'Same chords — it’s in your hands' : `${changedCount} of ${colouredChart.events.length} chords coloured`}
              </span>
            </div>
            <p className="cl-desc">{technique.description}</p>
            {unchanged && (
              <p className="cl-note small">This one is about <em>how</em> you play the chords, so the chart stays the same. Loop it and try it on the keys.</p>
            )}

            <div className="cl-strip-block">
              <h3 className="cl-strip-label"><span className="cl-ab">A</span> Plain</h3>
              <ChordStrip chart={plainChart} currentIndex={plainIndex} ariaLabel="Plain chords" className="cl-strip cl-strip-plain" />
            </div>
            <div className="cl-strip-block">
              <h3 className="cl-strip-label"><span className="cl-ab cl-ab-b">B</span> Coloured <span className="small muted">— tap a chord to try it</span></h3>
              <ChordStrip chart={colouredChart} currentIndex={currentIndex} onSelect={selectChord} ariaLabel="Coloured chords" className="cl-strip cl-strip-coloured" />
            </div>

            <div className="row cl-controls">
              <button type="button" className="btn" onClick={() => void hear('plain')} aria-pressed={hearing === 'plain'}>
                {hearing === 'plain' ? '♪ Playing…' : 'Hear plain'}
              </button>
              <button type="button" className="btn" onClick={() => void hear('coloured')} aria-pressed={hearing === 'coloured'}>
                {hearing === 'coloured' ? '♪ Playing…' : 'Hear coloured'}
              </button>
              <button type="button" className={`btn ${looping ? 'btn-primary' : ''}`} onClick={toggleLoop} aria-pressed={looping}>
                {looping ? 'Stop loop' : 'Loop it'}
              </button>
              {hearing && <button type="button" className="btn btn-ghost btn-sm" onClick={silence}>Stop</button>}
              <span className="spacer" />
              {songStyle && songStyle !== 'whole' && (
                <Segmented<Feel>
                  ariaLabel="Backing feel"
                  value={feel}
                  onChange={setFeel}
                  options={[
                    { value: 'whole', label: 'Long chords', title: 'Whole-note chords — easiest to hear the colour' },
                    { value: 'song', label: getStyle(songStyle).name, title: "The song's own feel" },
                  ]}
                />
              )}
            </div>
            <p className="small muted cl-loop-note" aria-live="polite">
              {looping ? 'Looping with drums and bass — you play the chords. Follow the lit keys.' : ' '}
            </p>
          </section>

          <section className="card cl-play" aria-labelledby="cl-play-title">
            <div className="row-between">
              <h2 id="cl-play-title">Your turn</h2>
              <label className="cl-toggle">
                <input type="checkbox" checked={improvise} onChange={e => setImprovise(e.target.checked)} />
                <span>Improvise</span>
                <span className="small muted">— light the safe notes</span>
              </label>
            </div>

            <div className="cl-now-row">
              <div className="cl-now" aria-live="polite">
                <span className="cl-now-label">Now</span>
                <span className="cl-now-sym">{colouredSym}</span>
                {plainSym && plainSym !== colouredSym && <span className="small muted">colouring {plainSym}</span>}
              </div>
              {nextSym && (
                <div className="cl-next">
                  <span className="cl-now-label">Up next</span>
                  <span className="cl-next-sym">{nextSym}</span>
                </div>
              )}
              <ul className="cl-legend" aria-label="Key colours">
                <li><span className="cl-swatch cl-sw-now" aria-hidden="true" /> Chord</li>
                <li><span className="cl-swatch cl-sw-colour" aria-hidden="true" /> Colour notes</li>
                {improvise && <li><span className="cl-swatch cl-sw-safe" aria-hidden="true" /> Safe to improvise</li>}
              </ul>
            </div>

            <PianoKeyboard
              lowest={kbLo}
              highest={kbHi}
              held={held}
              frame={frame}
              onNote={screenKeys}
              labels="c"
              keyName={key}
              annotations={parts?.annotations}
              ariaLabel="Piano keyboard — colour lab"
            />

            <div
              className={`cl-feedback${feedback ? ` cl-fb-${feedback.tone}` : ''}`}
              role="status"
              aria-live="polite"
              aria-label="What you played"
            >
              {feedback ? (
                <>
                  {feedback.symbol && <span className="cl-fb-sym">{feedback.symbol}</span>}
                  <span className="cl-fb-msg">{feedback.message}</span>
                  {feedback.fresh.length > 0 && (
                    <span className="chip chip-good cl-fb-new">New colour tried: {feedback.fresh.join(', ')}</span>
                  )}
                </>
              ) : (
                <span className="muted">Play the lit chord — add a blue note if you like — and I'll name what you played.</span>
              )}
            </div>
          </section>

          <div className="cl-bottom">
            <EarTraining
              plainNotes={earPlain}
              colouredNotes={earColoured}
              bpm={bpm}
              techniqueName={technique.name}
              unavailable={earUnavailable}
              onBeforePlay={silence}
              audioEpoch={audioEpoch}
            />

            <aside className="card-flat cl-principles" aria-labelledby="cl-principles-title">
              <h2 id="cl-principles-title">Two things to remember</h2>
              <dl>
                <dt>Tension wants to resolve</dt>
                <dd>A sus4 or a 7th leans somewhere. Let it land — the release is the magic.</dd>
                <dt>Less is more</dt>
                <dd>One colour per phrase is plenty. Leave space for the singer.</dd>
              </dl>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
