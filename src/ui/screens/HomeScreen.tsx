/**
 * Home — the practice room. A big "Continue", the 2–3 active songs, the Jam card (start jamming, or your
 * last jam again), today's tip (recap, a course to pick up, a technique or a song to freshen up), a gentle
 * week view, what you can already play (each progression opens Jam), path progress, a warm-up memory game
 * and the repertoire.
 */
import { useEffect, useMemo } from 'react';
import { LEARNING_PATH, findSong, nextPathStep, playableProgressions, relatedSongs } from '../../core/curriculum';
import { MAX_ACTIVE_SONGS, type Profile, type Song } from '../../core/types';
import { CATALOG } from '../../courses/registry';
import { todaysTip } from '../../courses/tipModel';
import { TECHNIQUE_TIPS } from '../../courses/tipsLibrary';
import type { Tip } from '../../courses/types';
import { STAGE_INFO, daysPlayedThisWeek } from '../../practice/coach';
import { useApp, useProfile } from '../AppContext';
import { ProgressBar, StageBadge } from '../components/common';
import { useToday } from '../hooks';
import type { Screen } from '../services';
import { needsAudio, tipScreen } from './courses/courseNav';
import { ActiveSongCard } from './home/ActiveSongCard';
import { JamCard } from './home/JamCard';
import {
  activeSongIds, continueTarget, greeting, pathSongId, relativeDay, songRoles, weekDays, weekMessage, type ContinueTarget,
} from './home/homeModel';
import './HomeScreen.css';

export function HomeScreen(): JSX.Element {
  const { navigate, unlockAudio, services, toast } = useApp();
  const profile = useProfile();
  const today = new Date();

  // Home is a resting place: make sure no lit keys are left on from another screen.
  useEffect(() => {
    services.lights?.clear();
  }, [services]);

  const go = (screen: Screen) => {
    if (needsAudio(screen)) void unlockAudio(); // must run inside the click
    navigate(screen);
  };

  const target = continueTarget(profile);
  const roles = songRoles(profile);
  const activeIds = activeSongIds(profile);
  const active = activeIds.map(id => ({ id, song: findSong(id, profile) }));
  const stretchId = activeIds.find(id => roles[id] === 'Stretch') ?? (activeIds.length === 1 ? activeIds[0] : undefined);
  const related = useMemo(() => {
    const song = stretchId ? findSong(stretchId, profile) : undefined;
    if (!song) return [];
    const activeSet = new Set(profile.activeSongIds);
    return relatedSongs(song, profile).filter(s => !activeSet.has(s.id)).slice(0, 3).map(s => s.title);
  }, [stretchId, profile]);

  const removeSong = (song: Song) => {
    try {
      services.profiles.removeActiveSong(profile.id, song.id);
      toast(`“${song.title}” is resting for now — your progress is saved.`, 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove that song.', 'warn');
    }
  };
  const graduate = (song: Song) => {
    try {
      services.profiles.addToRepertoire(profile.id, song.id);
      toast(`🎉 “${song.title}” is in your repertoire now. Yours to keep.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not move that song.', 'warn');
    }
  };

  const emptySlots = Math.max(0, MAX_ACTIVE_SONGS - active.length);

  return (
    <div className="hm stack-lg">
      <Greeting profile={profile} today={today} />

      <ContinueHero target={target} profile={profile} today={today} onGo={go} />

      <section className="hm-section" aria-labelledby="hm-songs-h">
        <div className="row-between hm-section-head">
          <h2 id="hm-songs-h">Your songs</h2>
          <span className="muted small">{active.length} of {MAX_ACTIVE_SONGS} — a stretch, a comfort, a fun one</span>
        </div>
        <ul className="hm-songs">
          {active.map(({ id, song }) => (
            <li key={id}>
              {song ? (
                <ActiveSongCard
                  song={song}
                  progress={profile.songProgress[id]}
                  role={roles[id]}
                  related={id === stretchId ? related : undefined}
                  today={today}
                  onPractise={() => go({ name: 'practice', songId: id })}
                  onMemory={() => go({ name: 'memory', songId: id })}
                  onColour={() => go({ name: 'colour', songId: id })}
                  onRemove={() => removeSong(song)}
                  onGraduate={() => graduate(song)}
                />
              ) : (
                <MissingSongCard onRemove={() => services.profiles.removeActiveSong(profile.id, id)} />
              )}
            </li>
          ))}
          {Array.from({ length: emptySlots }, (_, i) => (
            <li key={`empty-${i}`}>
              <div className="hm-slot">
                <span className="hm-slot-icon" aria-hidden="true">＋</span>
                <p className="hm-slot-text">
                  {active.length === 0 && i === 0
                    ? 'Pick a song to learn alongside the path.'
                    : 'Room for one more — something to stretch you, something comfy, or just for fun.'}
                </p>
                <button type="button" className="btn btn-sm" onClick={() => go({ name: 'library' })}>
                  Add from Library
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="hm-board">
        <JamCard profile={profile} onGo={go} />
        <TipCard profile={profile} onGo={go} />
        <WeekCard profile={profile} today={today} />
        <PathCard profile={profile} onGo={go} />
        <WarmUpCard profile={profile} onGo={go} />
        <ProgressionsCard profile={profile} onGo={go} />
      </div>

      <RepertoireSection profile={profile} today={today} onGo={go} />
    </div>
  );
}

// ─── Greeting ────────────────────────────────────────────────────────────────

function Greeting({ profile, today }: { profile: Profile; today: Date }): JSX.Element {
  return (
    <div className="hm-greet">
      <span className="hm-avatar" style={{ ['--hm-avatar' as string]: profile.color }} aria-hidden="true">
        {profile.avatar}
      </span>
      <div>
        <h1 className="hm-greet-title">{greeting(today)}, {profile.name}</h1>
        <p className="muted hm-greet-sub">The piano’s ready when you are.</p>
      </div>
    </div>
  );
}

// ─── Continue hero ───────────────────────────────────────────────────────────

function ContinueHero({ target, profile, today, onGo }: { target: ContinueTarget; profile: Profile; today: Date; onGo: (s: Screen) => void }): JSX.Element {
  let eyebrow: string;
  let title: string;
  let body: string;
  let label = 'Continue';
  let screen: Screen;
  let badge: JSX.Element | null = null;

  switch (target.kind) {
    case 'first':
      eyebrow = 'Welcome';
      title = 'Play your first chord loop — takes a minute';
      body = 'Four chords on the white keys. The lights show you where, and the band plays along with you.';
      label = 'Start playing';
      screen = { name: 'practice', songId: target.songId };
      break;
    case 'song': {
      const p = profile.songProgress[target.songId];
      const when = relativeDay(target.lastPracticed, today);
      eyebrow = 'Pick up where you left off';
      title = target.song.title;
      body = `${STAGE_INFO[p?.stage ?? 'chords'].goal}.${when ? ` Last played ${when}.` : ''}`;
      badge = <StageBadge stage={p?.stage ?? 'chords'} />;
      screen = { name: 'practice', songId: target.songId };
      break;
    }
    case 'path':
      eyebrow = 'Next on your path';
      title = target.step.title;
      body = target.step.goal;
      screen = { name: 'practice', songId: target.songId };
      break;
    default:
      eyebrow = 'Path complete 🎉';
      title = 'Pick your next song';
      body = 'You’ve walked the whole learning path. Choose something new from the Library to keep the spark going.';
      label = 'Open the Library';
      screen = { name: 'library' };
  }

  return (
    <section className="hero hm-hero" aria-labelledby="hm-hero-h">
      <div className="hm-hero-text">
        <p className="hm-eyebrow">{eyebrow}</p>
        <h2 id="hm-hero-h" className="hm-hero-title">{title}</h2>
        {badge && <div className="hm-hero-badge">{badge}</div>}
        <p className="hm-hero-body">{body}</p>
      </div>
      <div className="hm-hero-actions">
        <button
          type="button"
          className="btn btn-primary btn-big hm-hero-btn"
          onClick={() => onGo(screen)}
          aria-describedby="hm-hero-h"
        >
          {label} <span aria-hidden="true">→</span>
        </button>
        {target.kind === 'first' && CATALOG.getCourse('first-steps') && (
          <button type="button" className="btn btn-ghost btn-sm hm-hero-alt" onClick={() => onGo({ name: 'course', courseId: 'first-steps' })}>
            Or start the First Steps course
          </button>
        )}
      </div>
      <span className="hm-hero-keys" aria-hidden="true"><i /><i className="on" /><i /><i className="on" /><i /></span>
    </section>
  );
}

function MissingSongCard({ onRemove }: { onRemove: () => void }): JSX.Element {
  return (
    <div className="hm-slot">
      <p className="hm-slot-text">This song isn’t in your library any more.</p>
      <button type="button" className="btn btn-sm" onClick={onRemove}>Free up the spot</button>
    </div>
  );
}

// ─── Today's tip ─────────────────────────────────────────────────────────────

const TIP_CHIP: Record<Tip['kind'], { text: string; cls: string }> = {
  recap: { text: 'Recap', cls: 'chip-accent' },
  start: { text: 'Course', cls: 'chip-teal' },
  lesson: { text: 'Course', cls: 'chip-teal' },
  technique: { text: 'Technique', cls: '' },
  freshen: { text: 'Freshen up', cls: 'chip-good' },
  seasonal: { text: 'Seasonal', cls: 'chip-accent' },
};

/** One tip a day (deterministic for the profile and date; it moves on once due recap cards are answered). */
function TipCard({ profile, onGo }: { profile: Profile; onGo: (s: Screen) => void }): JSX.Element {
  const today = useToday();
  const tip = useMemo(() => todaysTip(profile, today, CATALOG, TECHNIQUE_TIPS), [profile, today]);
  const chip = TIP_CHIP[tip.kind];
  const action = tip.action;
  return (
    <section className="card hm-card hm-tip" aria-labelledby="hm-tip-h" data-tip={tip.id}>
      <div className="row-between hm-tip-head">
        <h2 id="hm-tip-h" className="hm-card-title">Today's tip</h2>
        <span className={`chip ${chip.cls}`}>{chip.text}</span>
      </div>
      <p className="hm-tip-title">{tip.title}</p>
      <p className="hm-tip-text">{tip.text}</p>
      {action && (
        <div>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onGo(tipScreen(action.target))}>
            {action.label}
          </button>
        </div>
      )}
    </section>
  );
}

// ─── This week ───────────────────────────────────────────────────────────────

function WeekCard({ profile, today }: { profile: Profile; today: Date }): JSX.Element {
  const days = weekDays(profile, today);
  const count = daysPlayedThisWeek(profile, today);
  const playedToday = days.some(d => d.isToday && d.played);
  return (
    <section className="card hm-card hm-week" aria-labelledby="hm-week-h">
      <h2 id="hm-week-h" className="hm-card-title">This week</h2>
      <ol className="hm-dots" aria-label={`Days played this week: ${count} of 7`}>
        {days.map(d => (
          <li
            key={d.date}
            className={`hm-day${d.played ? ' is-played' : ''}${d.isToday ? ' is-today' : ''}${d.isFuture ? ' is-future' : ''}`}
          >
            <span className="hm-dot" aria-hidden="true" />
            <span className="hm-day-label" aria-hidden="true">{d.short.slice(0, 1)}</span>
            <span className="hm-sr">{`${d.long}${d.isToday ? ' (today)' : ''}: ${d.played ? 'played' : d.isFuture ? 'still to come' : 'a rest day'}`}</span>
          </li>
        ))}
      </ol>
      <p className="hm-week-text">{weekMessage(count, playedToday)}</p>
    </section>
  );
}

// ─── Learning path ───────────────────────────────────────────────────────────

function PathCard({ profile, onGo }: { profile: Profile; onGo: (s: Screen) => void }): JSX.Element {
  const done = new Set(profile.pathCompleted);
  const completed = LEARNING_PATH.filter(s => done.has(s.id)).length;
  const total = LEARNING_PATH.length;
  const next = nextPathStep(profile);
  return (
    <section className="card hm-card hm-path" aria-labelledby="hm-path-h">
      <h2 id="hm-path-h" className="hm-card-title">Learning path</h2>
      <ProgressBar value={total ? completed / total : 0} label={`${completed} of ${total} steps`} />
      {next ? (
        <div className="hm-path-next">
          <p className="small muted hm-path-label">Next up</p>
          <p className="hm-path-step">{next.title}</p>
          <p className="small hm-path-goal">{next.goal}</p>
        </div>
      ) : (
        <p className="hm-path-step">All {total} steps done. Lovely work. 🎉</p>
      )}
      <div className="row">
        {next && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onGo({ name: 'practice', songId: pathSongId(next) })}>
            Start this step
          </button>
        )}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onGo({ name: 'path' })}>
          See the whole path
        </button>
      </div>
    </section>
  );
}

// ─── Warm-up ─────────────────────────────────────────────────────────────────

function warmUpSong(profile: Profile): Song | undefined {
  for (const id of activeSongIds(profile)) {
    const s = findSong(id, profile);
    if (s) return s;
  }
  const step = nextPathStep(profile) ?? LEARNING_PATH[LEARNING_PATH.length - 1];
  return step ? findSong(pathSongId(step), profile) : undefined;
}

function WarmUpCard({ profile, onGo }: { profile: Profile; onGo: (s: Screen) => void }): JSX.Element | null {
  const song = warmUpSong(profile);
  if (!song) return null;
  const best = profile.memoryBest[song.id];
  return (
    <section className="card hm-card hm-warm" aria-labelledby="hm-warm-h">
      <h2 id="hm-warm-h" className="hm-card-title">Warm-up</h2>
      <p className="hm-warm-text">
        <span aria-hidden="true">👂 </span>
        Listen to a little phrase from <strong>{song.title}</strong>, then play it back. Two easy minutes.
      </p>
      {best !== undefined && <p className="small muted">Your best so far: level {best}</p>}
      <div>
        <button type="button" className="btn btn-sm" onClick={() => onGo({ name: 'memory', songId: song.id })}>
          Play the memory game
        </button>
      </div>
    </section>
  );
}

// ─── Progressions ────────────────────────────────────────────────────────────

function ProgressionsCard({ profile, onGo }: { profile: Profile; onGo: (s: Screen) => void }): JSX.Element {
  const progs = playableProgressions(profile.chordsKnown);
  const n = progs.length;
  return (
    <section className="card hm-card hm-progs" aria-labelledby="hm-progs-h">
      <h2 id="hm-progs-h" className="hm-card-title">
        {n === 0 ? 'Your first progression is one loop away' : `You can now play ${n} progression${n === 1 ? '' : 's'}`}
      </h2>
      {n === 0 ? (
        <p className="small muted">Play the first path step and the chords you learn start showing up here.</p>
      ) : (
        <>
          <ul className="hm-chips" aria-label="Progressions you can play">
            {progs.map(p => (
              <li key={p.id} className="chip chip-accent" title={p.feel}>
                <button
                  type="button"
                  className="hm-chip-btn"
                  aria-label={`Jam with ${p.name}`}
                  onClick={() => onGo({ name: 'jam', progressionId: p.id })}
                >
                  {p.name} <span className="hm-chip-num">{p.numerals.join('–')}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="small muted">
            {profile.chordsKnown.length} chord{profile.chordsKnown.length === 1 ? '' : 's'} under your fingers — that’s a lot of songs.
          </p>
        </>
      )}
      <div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onGo({ name: 'library' })}>
          Browse the Library
        </button>
      </div>
    </section>
  );
}

// ─── Repertoire ──────────────────────────────────────────────────────────────

function RepertoireSection({ profile, today, onGo }: { profile: Profile; today: Date; onGo: (s: Screen) => void }): JSX.Element {
  const items = profile.repertoire
    .map(r => ({ ...r, song: findSong(r.songId, profile) }))
    .filter((r): r is typeof r & { song: Song } => r.song !== undefined)
    .reverse();
  return (
    <section className="hm-section" aria-labelledby="hm-rep-h">
      <div className="row-between hm-section-head">
        <h2 id="hm-rep-h">Repertoire</h2>
        {items.length > 0 && <span className="muted small">Play one now and then to keep it warm</span>}
      </div>
      {items.length === 0 ? (
        <p className="card-flat muted hm-rep-empty">
          Songs you finish land here — yours to keep and come back to any time.
        </p>
      ) : (
        <ul className="hm-rep">
          {items.map(({ songId, song, completedAt }) => {
            const last = relativeDay(profile.songProgress[songId]?.lastPracticed ?? completedAt, today);
            return (
              <li key={songId} className="hm-rep-item">
                <div className="hm-rep-text">
                  <span className="hm-rep-title">{song.title}</span>
                  {last && <span className="small muted">Last played {last}</span>}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onGo({ name: 'practice', songId })}
                  aria-label={`Play ${song.title} again`}
                >
                  Play again
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
