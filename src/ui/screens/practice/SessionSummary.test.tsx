// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { findProgression, findSong } from '../../../core/curriculum';
import { getStyle, STYLE_LADDER } from '../../../core/patterns';
import { jamSongId } from '../../../core/songIds';
import { KEYS } from '../../../core/theory';
import type { Profile, Recording, SessionStats, SessionSummary, SongProgress } from '../../../core/types';
import { newSongProgress } from '../../../practice/coach';
import { useApp } from '../../AppContext';
import { createTestServices, renderWithApp, settle } from '../../testUtils';
import { PracticeSummary } from './SessionSummary';
import type { SessionResult } from './usePracticeSession';

const SONG_ID = 'prog-pop-axis';

function stats(over: Partial<SessionStats> = {}): SessionStats {
  return {
    stepsTotal: 12, stepsHit: 11, wrongNotes: 1, timingErrorsMs: [], transitions: [], accuracy: 11 / 12,
    velocityStdDev: 5, durationMs: 60000, ...over,
  };
}

describe('PracticeSummary', () => {
  it('a slow try is not reported as a tempo increase (compares with the saved tempo)', async () => {
    const song = findSong(SONG_ID)!;
    const services = createTestServices();
    const profile = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(profile.id);
    const before = { ...newSongProgress(SONG_ID, 1), tempoFactor: 0.85 };
    const after = { ...before, tempoFactor: 0.85, sessions: 1 };
    const summary: SessionSummary = {
      id: 's1', songId: SONG_ID, styleId: song.defaultStyleId, mode: 'wait', handsMode: 'both', tempoFactor: 0.6,
      guideLevel: 1, startedAt: '2026-11-14T10:00:00.000Z', stats: stats(),
    };
    const result: SessionResult = { summary, progressBefore: before, progressAfter: after, profileAfter: profile };
    renderWithApp(<PracticeSummary song={song} result={result} onAgain={() => undefined} />, { services, withProfile: false });
    await settle();
    expect(screen.queryByText(/up from 60%/)).toBeNull();
    expect(screen.getByText(/same again/)).toBeTruthy();
  });

  it('Day 1 vs today plays the takes as recorded, sounding at the song\'s Transpose', async () => {
    const song = findSong(SONG_ID)!;
    const services = createTestServices();
    const profile = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(profile.id);
    const take = (id: string, createdAt: string): Recording => ({
      id, profileId: profile.id, songId: SONG_ID, createdAt, bpm: 90, notes: [{ midi: 60, velocity: 80, startMs: 0, durMs: 400 }],
    });
    await services.recordings.save(take('r1', '2026-11-01T10:00:00.000Z'));
    await services.recordings.save(take('r2', '2026-11-14T10:00:00.000Z'));
    const play = vi.spyOn(services.audio, 'playRecording').mockResolvedValue(undefined);
    const before = newSongProgress(SONG_ID, 1);
    const summary: SessionSummary = {
      id: 's1', songId: SONG_ID, styleId: song.defaultStyleId, mode: 'wait', handsMode: 'both', tempoFactor: 0.7,
      guideLevel: 1, startedAt: '2026-11-14T10:00:00.000Z', stats: stats(), recordingId: 'r2',
    };
    const result: SessionResult = { summary, progressBefore: before, progressAfter: { ...before, sessions: 1 }, profileAfter: profile };
    renderWithApp(<PracticeSummary song={song} result={result} onAgain={() => undefined} transpose={-2} />, { services, withProfile: false });
    await settle();
    await waitFor(() => expect(screen.getByRole('button', { name: '▶ Today' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '▶ Today' }));
    expect(play).toHaveBeenCalledTimes(1);
    expect(play.mock.calls[0][0].id).toBe('r2');
    expect(play.mock.calls[0][0].notes[0].midi).toBe(60);
    expect(play.mock.calls[0][1]).toEqual({ transpose: -2 });
  });
});

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as Record<string, unknown>;

const JAM = 'jam-pop-axis--G--broken-octave';

/** Render the summary for `songId` with `progress` as this song's progress after the session. */
async function renderSummary(songId: string, progress: Partial<SongProgress>, extra: Partial<Profile> = {}) {
  const song = findSong(songId)!;
  const services = createTestServices();
  const profile = services.profiles.create('Sam', '🎹');
  services.profiles.setLastProfileId(profile.id);
  const before = newSongProgress(songId, 1);
  const after: SongProgress = { ...before, sessions: 1, ...progress };
  const profileAfter: Profile = { ...profile, ...extra, songProgress: { ...profile.songProgress, [songId]: after } };
  const summary: SessionSummary = {
    id: 's1', songId, styleId: song.defaultStyleId, mode: 'wait', handsMode: 'both', tempoFactor: 0.7,
    guideLevel: 1, startedAt: '2026-11-14T10:00:00.000Z', stats: stats(),
  };
  const result: SessionResult = { summary, progressBefore: before, progressAfter: after, profileAfter };
  renderWithApp(<><PracticeSummary song={song} result={result} onAgain={() => undefined} /><ScreenProbe /></>, { services, withProfile: false });
  await settle();
}

describe('PracticeSummary: jams', () => {
  it('an owned jam shows "Where next?" with one change at a time: pattern, chords, key', async () => {
    await renderSummary(JAM, { bestAccuracy: 0.9, bestTempoFactor: 0.95 }, { chordsKnown: ['G', 'D', 'Em', 'C'] });
    const card = screen.getByRole('region', { name: 'Where next?' });
    expect(within(card).getByText("You've got this one. Change one thing at a time:")).toBeTruthy();
    const buttons = within(card).getAllByRole('button').map(b => b.textContent);
    expect(buttons).toEqual([
      `Same chords, next pattern: ${getStyle('rocking').name}`,
      `Same pattern, new chords: ${findProgression('sad-axis')!.name}`,
      'Same jam in D major',
    ]);
    fireEvent.click(within(card).getByRole('button', { name: 'Same jam in D major' }));
    expect(current()).toEqual({ name: 'practice', songId: 'jam-pop-axis--D--broken-octave' });
  });

  it('an owned jam with nothing new nearby points back to Jam', async () => {
    // Owned, every other pattern and key of this loop is owned too, and no other chords are known.
    const owned = { ...newSongProgress('x', 1), bestAccuracy: 0.95, bestTempoFactor: 1 };
    const ids = [
      ...STYLE_LADDER.map(st => jamSongId('pop-axis', 'G', st)),
      ...KEYS.map(k => jamSongId('pop-axis', k, 'broken-octave')),
    ];
    const others = Object.fromEntries(ids.map(id => [id, { ...owned, songId: id }]));
    const song = findSong(JAM)!;
    const services = createTestServices();
    const profile = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(profile.id);
    const before = newSongProgress(JAM, 1);
    const after: SongProgress = { ...owned, songId: JAM, sessions: 3 };
    const profileAfter: Profile = { ...profile, chordsKnown: [], songProgress: { ...others, [JAM]: after } };
    const summary: SessionSummary = {
      id: 's1', songId: JAM, styleId: song.defaultStyleId, mode: 'playalong', handsMode: 'both', tempoFactor: 1,
      guideLevel: 1, startedAt: '2026-11-14T10:00:00.000Z', stats: stats(),
    };
    renderWithApp(
      <PracticeSummary song={song} result={{ summary, progressBefore: before, progressAfter: after, profileAfter }} onAgain={() => undefined} />,
      { services, withProfile: false },
    );
    await settle();
    const card = screen.getByRole('region', { name: 'Where next?' });
    expect(within(card).getByText("You've covered the nearby jams — pick anything in Jam.")).toBeTruthy();
    expect(within(card).queryAllByRole('button')).toHaveLength(0);
  });

  it('a jam not yet owned says what opens the next steps', async () => {
    await renderSummary(JAM, { bestAccuracy: 0.6, bestTempoFactor: 0.7 });
    const card = screen.getByRole('region', { name: 'Where next?' });
    expect(card.textContent).toContain(
      'Stay with this one a little longer: 85% of chords right at 90% speed or more opens your next steps. Best so far: 60% of chords right, at 70% speed.',
    );
    expect(card.textContent).not.toContain('now');
    expect(within(card).queryAllByRole('button')).toHaveLength(0);
  });

  it('fast but not accurate enough is not owned yet', async () => {
    await renderSummary(JAM, { bestAccuracy: 0.84, bestTempoFactor: 1 }, { chordsKnown: ['G', 'D', 'Em', 'C'] });
    expect(screen.getByText(/Stay with this one a little longer/)).toBeTruthy();
    expect(screen.getByText(/The speed is there — now aim for 85% of chords right\./)).toBeTruthy();
  });

  it('100% right but slow says the speed is what is missing', async () => {
    await renderSummary(JAM, { bestAccuracy: 1, bestTempoFactor: 0.7 });
    const card = screen.getByRole('region', { name: 'Where next?' });
    expect(card.textContent).toContain('Best so far: 100% of chords right, at 70% speed. The chords are there — now bring the speed up to 90%.');
  });

  it('"Back to Jam" sits before Home and goes back with the same picks', async () => {
    await renderSummary(JAM, { bestAccuracy: 0.6 });
    const nav = screen.getByRole('navigation', { name: 'After the session' });
    const labels = within(nav).getAllByRole('button').map(b => b.textContent);
    expect(labels.indexOf('Back to Jam')).toBe(labels.indexOf('Home') - 1);
    fireEvent.click(within(nav).getByRole('button', { name: 'Back to Jam' }));
    expect(current()).toEqual({ name: 'jam', progressionId: 'pop-axis', key: 'G', styleId: 'broken-octave' });
  });

  it('a non-jam song shows no "Where next?" card and no "Back to Jam"', async () => {
    await renderSummary(SONG_ID, { bestAccuracy: 0.95, bestTempoFactor: 1 });
    expect(screen.queryByRole('region', { name: 'Where next?' })).toBeNull();
    expect(screen.queryByText('Where next?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to Jam' })).toBeNull();
  });
});
