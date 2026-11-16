/**
 * Jam (prefix .jm-): pick a chord progression, a pattern (style) and a key, hear it, then play them
 * together in Practice. A combination is the song `jam-<progressionId>--<key>--<styleId>` (see
 * core/jams.ts and docs/JAM.md), so Practice, the coach, the summary and the lights all work unchanged.
 *
 * Rules:
 *  - Browsing is free: changing a picker is local state only and writes nothing to the profile.
 *  - Lights: this screen only ever calls services.lights.clear() (on mount and unmount). Lit keys come
 *    only from the practice session (keys to press now, steady). The PatternGrid is a static picture.
 *  - Props come from the Screen (`key` is reserved in JSX, so the key arrives as `keyName`).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { findProgression, findSong, jamBpm, jamSong, playableKeys } from '../../core/curriculum';
import {
  DEFAULT_JAM, defaultKey, initialCombo, isValidCombo, jamStartBpm, levelLabel, progressionChords, recentJams, unknownChords,
} from '../../core/jams';
import { patternPicture } from '../../core/patternPicture';
import { arrange, getStyle, sheetVoicingApplies, SHEET_STYLE_IDS } from '../../core/patterns';
import { PROGRESSION_META } from '../../core/progressionLibrary';
import { jamSongId } from '../../core/songIds';
import type { JamCombo, KeyName } from '../../core/types';
import { useApp, useProfile } from '../AppContext';
import { StageBadge } from '../components/common';
import { PatternGrid } from '../components/PatternGrid';
import { HearButton } from './lesson/HearButton';
import { JamProgress } from './jam/JamProgress';
import { KeyPicker } from './jam/KeyPicker';
import { Dots, PatternPicker } from './jam/PatternPicker';
import { ProgressionPicker } from './jam/ProgressionPicker';
import { RecentJams } from './jam/RecentJams';
import './JamScreen.css';

export interface JamScreenProps { progressionId?: string; keyName?: KeyName; styleId?: string }

type Picker = 'chords' | 'pattern' | null;

const pct = (x: number): number => Math.round((Number.isFinite(x) ? x : 0) * 100);

export function JamScreen({ progressionId, keyName, styleId }: JamScreenProps): JSX.Element {
  const { services, navigate, unlockAudio } = useApp();
  const profile = useProfile();
  const [combo, setCombo] = useState<JamCombo>(() => initialCombo(profile, { progressionId, key: keyName, styleId }));
  const [picker, setPicker] = useState<Picker>(null);
  const topRef = useRef<HTMLHeadingElement>(null);

  // Leave the piano dark here (Home and Library do the same); lit keys belong to Practice only.
  useEffect(() => {
    services.lights?.clear();
    return () => { services.lights?.clear(); };
  }, [services]);

  const safe = isValidCombo(combo) ? combo : DEFAULT_JAM;
  const p = findProgression(safe.progressionId)!;
  const songId = jamSongId(safe.progressionId, safe.key, safe.styleId);
  const song = useMemo(() => findSong(songId, profile) ?? jamSong(safe), [songId, profile, safe]);
  const arr = useMemo(() => arrange(song.chart, safe.styleId), [song, safe.styleId]);
  const picture = useMemo(() => patternPicture(arr), [arr]);
  const style = getStyle(safe.styleId);
  const progress = profile.songProgress[songId];
  const meta = PROGRESSION_META[p.id];
  const knownKeys = useMemo(() => playableKeys(p, profile.chordsKnown), [p, profile.chordsKnown]);
  const newChords = profile.chordsKnown.length > 0 ? unknownChords(p, safe.key, profile.chordsKnown) : [];
  const asWritten = sheetVoicingApplies(song.chart, safe.styleId);
  const target = jamBpm(safe.styleId);
  const recent = recentJams(profile);

  const backToTop = () => {
    const page = document.scrollingElement ?? document.documentElement;
    if (page) page.scrollTop = 0;
    topRef.current?.focus({ preventScroll: true });
  };

  const chooseProgression = (id: string) => {
    const next = findProgression(id);
    setPicker(null);
    if (!next) return;
    setCombo((c) => ({ ...c, progressionId: next.id, key: defaultKey(next, c.key, findProgression(c.progressionId)?.mode) }));
  };
  const chooseStyle = (id: string) => {
    setPicker(null);
    setCombo((c) => ({ ...c, styleId: id }));
  };
  const play = (id: string) => {
    void unlockAudio();
    navigate({ name: 'practice', songId: id });
  };

  return (
    <div className="jm stack-lg">
      <div>
        <button type="button" className="btn btn-ghost btn-sm jm-back" onClick={() => navigate({ name: 'home' })}>← Home</button>
      </div>

      <header className="jm-head">
        <h1 ref={topRef} tabIndex={-1}>Jam</h1>
        <p className="muted jm-intro">
          Pick a chord progression and a pattern, choose a key, then play them together with the lights.
        </p>
      </header>

      <section className="card jm-pick" aria-labelledby="jm-h-chords">
        <h2 id="jm-h-chords">1 · Chords</h2>
        <button type="button" className="btn btn-sm jm-change" onClick={() => setPicker('chords')}>
          Change<span className="cm-sr-only"> the chords</span>
        </button>
        <div className="jm-pick-title">
          <strong className="jm-name">{p.name}</strong>
          {meta && <span className="chip">{levelLabel(meta.level)}</span>}
        </div>
        <p className="mono jm-chords">
          <span className="jm-chord-names">{progressionChords(p, safe.key).join(' – ')}</span>
          <span className="jm-sep" aria-hidden="true"> · </span>
          <span className="muted">{p.numerals.join(' – ')}</span>
        </p>
        <p className="muted jm-feel">{p.feel}</p>
        {knownKeys.includes(safe.key) ? (
          <p className="jm-chip-line"><span className="chip chip-good">You know these chords ✓</span></p>
        ) : newChords.length > 0 ? (
          <p className="jm-chip-line"><span className="chip chip-warn">New chords: {newChords.join(', ')}</span></p>
        ) : null}
      </section>

      <section className="card jm-pick" aria-labelledby="jm-h-pattern">
        <h2 id="jm-h-pattern">2 · Pattern</h2>
        <button type="button" className="btn btn-sm jm-change" onClick={() => setPicker('pattern')}>
          Change<span className="cm-sr-only"> the pattern</span>
        </button>
        <div className="jm-pick-title">
          <strong className="jm-name">{style.name}</strong>
          <Dots value={style.difficulty} />
          {SHEET_STYLE_IDS.includes(safe.styleId) && <span className="chip chip-teal">From the sheets</span>}
        </div>
        <PatternGrid picture={picture} className="jm-grid" />
        <p className="small jm-skill">{style.newSkill}</p>
      </section>

      <section className="card jm-pick" aria-labelledby="jm-h-key">
        <h2 id="jm-h-key">3 · Key</h2>
        <KeyPicker mode={p.mode} value={safe.key} known={knownKeys} onChange={(k) => setCombo((c) => ({ ...c, key: k }))} />
        <p className="small muted jm-key-hint">✓ = you know every chord in this key.</p>
      </section>

      <section className="card jm-go" aria-labelledby="jm-h-go">
        <h2 id="jm-h-go" className="jm-go-title">{song.title}</h2>
        {asWritten && <p className="jm-chip-line"><span className="chip chip-teal">As written on your sheet</span></p>}
        {progress ? (
          <p className="jm-status">
            <StageBadge stage={progress.stage} />
            <span>
              Best {pct(progress.bestAccuracy)}% · {progress.sessions} {progress.sessions === 1 ? 'session' : 'sessions'} ·
              next time {jamStartBpm(safe.styleId, progress)} of {target} bpm
            </span>
          </p>
        ) : (
          <p className="jm-status">
            New combo. You'll start in Wait for me at {jamStartBpm(safe.styleId)} bpm; the coach speeds you up towards {target} bpm.
          </p>
        )}
        <div className="jm-actions">
          <HearButton
            className="btn btn-big jm-hear"
            label="Hear it"
            sound={{ kind: 'groove', chart: { from: 'song', songId }, styleId: safe.styleId, bars: 4 }}
          />
          <button type="button" className="btn btn-primary btn-big jm-play" onClick={() => play(songId)}>Play it</button>
        </div>
        <p className="small muted jm-tip">Tip: in Practice you can set Hands to Right first — the band plays your left hand.</p>
      </section>

      <section className="jm-section" aria-labelledby="jm-h-recent">
        <h2 id="jm-h-recent">Recent jams</h2>
        <RecentJams
          rows={recent}
          profile={profile}
          onPlay={play}
          onEdit={(c) => { setCombo(c); backToTop(); }}
        />
      </section>

      <section className="jm-section" aria-labelledby="jm-h-progress">
        <h2 id="jm-h-progress">Your progress</h2>
        <JamProgress
          profile={profile}
          onStyle={(id) => { chooseStyle(id); backToTop(); }}
          onProgression={(id) => { chooseProgression(id); backToTop(); }}
        />
      </section>

      {picker === 'chords' && (
        <ProgressionPicker
          combo={safe}
          chordsKnown={profile.chordsKnown}
          onPick={chooseProgression}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === 'pattern' && (
        <PatternPicker
          combo={safe}
          patternMastery={profile.patternMastery}
          onPick={chooseStyle}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
