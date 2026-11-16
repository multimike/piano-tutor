// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BackingOptions } from '../../../audio/audioEngine';
import type { Song, SongProgress, SongStage } from '../../../core/types';
import { importSongFromMidi } from '../../../midi/midiFile';
import { newSongProgress, STAGE_INFO } from '../../../practice/coach';
import { createTestServices, renderWithApp, settle } from '../../testUtils';
import { bandFile } from '../library/testBandFile';
import { PracticeScreen } from '../PracticeScreen';
import { CHRISTMAS_SONGS } from '../../../core/carols';
import { arrange } from '../../../core/patterns';
import {
  backingTracksFor, DEFAULT_BAND_MIX, DEFAULT_SINGER_MIX, hasTrackRole, hummedTune, stageGoal, swungTune, trackMix, tuneFits,
} from './helpers';

afterEach(() => { vi.restoreAllMocks(); });

/** The generated band file: Piano to learn, Voice as the singer, Pads as the band. */
function bandSong(roles: { singer?: boolean; backing?: boolean } = { singer: true, backing: true }): Song {
  const backing: { index: number; role: 'backing' | 'singer' }[] = [];
  if (roles.singer) backing.push({ index: 1, role: 'singer' });
  if (roles.backing) backing.push({ index: 2, role: 'backing' });
  return importSongFromMidi(bandFile(), { title: 'Band take', tracks: [0], backing });
}

const progressAt = (song: Song, stage: SongStage, mix?: SongProgress['mix']): SongProgress => ({
  ...newSongProgress(song.id, 0), stage, ...(mix ? { mix } : {}),
});

function setup(song: Song, progress?: SongProgress) {
  const services = createTestServices();
  const profile = services.profiles.create('Sam', '🎹');
  services.profiles.setLastProfileId(profile.id);
  services.profiles.addImportedSong(profile.id, song);
  if (progress) services.profiles.update(profile.id, p => ({ ...p, songProgress: { ...p.songProgress, [song.id]: progress } }));
  const startBacking = vi.spyOn(services.audio, 'startBacking');
  renderWithApp(<PracticeScreen songId={song.id} />, { services, withProfile: false });
  const saved = () => services.profiles.get(profile.id)!.songProgress[song.id];
  return { services, profile, startBacking, saved };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

describe('trackMix', () => {
  const song = bandSong();

  it('plays the band by default and keeps the singer for the singer stage', () => {
    expect(trackMix(song, progressAt(song, 'chords'))).toEqual({ backing: DEFAULT_BAND_MIX, singer: 0 });
    expect(trackMix(song, progressAt(song, 'noLights'))).toEqual({ backing: 0.7, singer: 0 });
    expect(trackMix(song, progressAt(song, 'singer'))).toEqual({ backing: 0.7, singer: DEFAULT_SINGER_MIX });
    expect(trackMix(song, progressAt(song, 'done'))).toEqual({ backing: 0.7, singer: 0.8 });
    expect(trackMix(song, undefined)).toEqual({ backing: 0.7, singer: 0 });
  });

  it('uses the learner\'s own levels when set (0 = off), each on its own, clamped to 0–1', () => {
    expect(trackMix(song, progressAt(song, 'singer', { singer: 0 }))).toEqual({ backing: 0.7, singer: 0 });
    expect(trackMix(song, progressAt(song, 'chords', { backing: 0.25, singer: 0.5 }))).toEqual({ backing: 0.25, singer: 0.5 });
    expect(trackMix(song, progressAt(song, 'chords', { backing: 3, singer: -1 }))).toEqual({ backing: 1, singer: 0 });
    expect(trackMix(song, progressAt(song, 'singer', { backing: Number.NaN }))).toEqual({ backing: 0.7, singer: 0.8 });
  });

  it('is 0 for a role the song has no track for', () => {
    const noSinger = bandSong({ backing: true });
    expect(hasTrackRole(noSinger, 'singer')).toBe(false);
    expect(trackMix(noSinger, progressAt(noSinger, 'singer', { singer: 1 }))).toEqual({ backing: 0.7, singer: 0 });
    const plain = bandSong({});
    expect(trackMix(plain, progressAt(plain, 'done'))).toEqual({ backing: 0, singer: 0 });
  });
});

describe('backingTracksFor', () => {
  const song = bandSong();

  it('maps backing to the band and singer to the singer, at their levels', () => {
    const parts = backingTracksFor(song, { backing: 0.4, singer: 0.9 });
    expect(parts.map(p => [p.part, p.sound, p.gain])).toEqual([['singer', 'voice', 0.9], ['band', 'pad', 0.4]]);
    expect(parts[1].notes).toBe(song.backingTracks![1].notes);
  });

  it('leaves out what would be silent', () => {
    expect(backingTracksFor(song, { backing: 0.7, singer: 0 }).map(p => p.part)).toEqual(['band']);
    expect(backingTracksFor(song, { backing: 0, singer: 0 })).toEqual([]);
    expect(backingTracksFor(bandSong({}), { backing: 1, singer: 1 })).toEqual([]);
  });
});

describe('stageGoal', () => {
  it('mentions the recorded singer only at the singer stage of a song that has one', () => {
    expect(stageGoal('singer', bandSong())).toBe(`${STAGE_INFO.singer.goal}, or play along with the recorded singer`);
    expect(stageGoal('singer', bandSong({ backing: true }))).toBe(STAGE_INFO.singer.goal);
    expect(stageGoal('pattern', bandSong())).toBe(STAGE_INFO.pattern.goal);
  });
});

// ─── Practice screen ────────────────────────────────────────────────────────

describe('PracticeScreen: band & singer', () => {
  it('shows a row per role, with a wait-mode hint, and saves the levels to the song', async () => {
    const song = bandSong();
    const { saved } = setup(song);
    await settle();
    expect(screen.getByRole('heading', { name: 'Band & singer' })).toBeTruthy();
    const band = screen.getByRole('switch', { name: 'Backing' });
    const singer = screen.getByRole('switch', { name: 'Singer' });
    expect(band.getAttribute('aria-checked')).toBe('true');
    expect(singer.getAttribute('aria-checked')).toBe('false');
    expect((screen.getByRole('slider', { name: 'Backing volume' }) as HTMLInputElement).value).toBe('70');
    expect(screen.getByText('Pads')).toBeTruthy();
    // A new song starts in wait mode: the tracks are heard in play-along only.
    expect(screen.getByText(/You’ll hear them when you play along/)).toBeTruthy();

    fireEvent.click(singer);
    expect(singer.getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getByRole('slider', { name: 'Backing volume' }), { target: { value: '40' } });
    expect(screen.getByRole('slider', { name: 'Backing volume' }).getAttribute('aria-valuetext')).toBe('40 percent');
    await waitFor(() => expect(saved()?.mix).toEqual({ singer: DEFAULT_SINGER_MIX, backing: 0.4 }));

    // Off is 0, and back on returns to the level it had.
    fireEvent.click(band);
    expect(band.getAttribute('aria-checked')).toBe('false');
    await waitFor(() => expect(saved()?.mix?.backing).toBe(0));
    fireEvent.click(band);
    expect((screen.getByRole('slider', { name: 'Backing volume' }) as HTMLInputElement).value).toBe('40');
  });

  it('two changes before the next render both count', async () => {
    // Regression: the second toggle was built on the stale draft and undid the first.
    const song = bandSong();
    const { saved } = setup(song, progressAt(song, 'singer'));
    await settle();
    const band = screen.getByRole('switch', { name: 'Backing' });
    const singer = screen.getByRole('switch', { name: 'Singer' });
    act(() => { band.click(); singer.click(); });
    expect(band.getAttribute('aria-checked')).toBe('false');
    expect(singer.getAttribute('aria-checked')).toBe('false');
    await waitFor(() => expect(saved()?.mix).toEqual({ backing: 0, singer: 0 }));
  });

  it('play-along hands the tracks to the backing; the part to learn stays the piano alone', async () => {
    const song = bandSong();
    const { startBacking } = setup(song);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    expect(screen.getByText(/They play along with you and stay under your own part/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect(startBacking).toHaveBeenCalledTimes(1);
    const opts = startBacking.mock.calls[0][0] as BackingOptions;
    // Chords stage: the band plays, the singer waits for the singer stage.
    expect(opts.tracks?.map(t => [t.part, t.sound, t.gain])).toEqual([['band', 'pad', DEFAULT_BAND_MIX]]);
    expect(opts.tracks?.[0].notes).toEqual(song.backingTracks!.find(t => t.role === 'backing')!.notes);
    // Nothing of the band or the singer reaches the steps, the scoring or the lights.
    const learnt = new Set(song.reference!.map(n => n.midi));
    expect(opts.arrangement.notes.every(n => learnt.has(n.midi))).toBe(true);
    expect(opts.arrangement.steps.flatMap(s => s.notes).every(n => learnt.has(n.midi))).toBe(true);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('wait mode never starts the band', async () => {
    const song = bandSong();
    const { startBacking } = setup(song);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect(startBacking).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('a level moved just before Start is used straight away', async () => {
    const song = bandSong();
    const { startBacking } = setup(song, progressAt(song, 'pattern'));
    await settle();
    fireEvent.click(screen.getByRole('switch', { name: 'Backing' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Singer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    const opts = startBacking.mock.calls[0][0] as BackingOptions;
    expect(opts.tracks?.map(t => [t.part, t.gain])).toEqual([['singer', DEFAULT_SINGER_MIX]]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('nudges towards the recorded singer at the singer stage while it is off', async () => {
    const song = bandSong();
    const { saved } = setup(song, progressAt(song, 'singer', { singer: 0 }));
    await settle();
    expect(screen.getByText('Ready for a singer? Turn on the recorded singer and play along.')).toBeTruthy();
    expect(screen.getByText(/or play along with the recorded singer/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on the singer' }));
    expect(screen.getByRole('switch', { name: 'Singer' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText(/Ready for a singer\?/)).toBeNull();
    await waitFor(() => expect(saved()?.mix?.singer).toBe(DEFAULT_SINGER_MIX));
  });

  it('no nudge right after the player switches the singer off at the singer stage, nor on later visits', async () => {
    // Regression: switching the singer off (to sing yourself) made the nudge appear at once, every visit.
    const song = bandSong();
    const { saved, services } = setup(song, progressAt(song, 'singer'));
    await settle();
    const singer = screen.getByRole('switch', { name: 'Singer' });
    expect(singer.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(singer);
    expect(singer.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText(/Ready for a singer\?/)).toBeNull();
    await waitFor(() => expect(saved()?.mix?.singer).toBe(0));
    cleanup();
    renderWithApp(<PracticeScreen songId={song.id} />, { services, withProfile: false });
    await settle();
    expect(screen.getByRole('switch', { name: 'Singer' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText(/Ready for a singer\?/)).toBeNull();
  });

  it('the nudge can be dismissed, and stays dismissed', async () => {
    const song = bandSong();
    const { services } = setup(song, progressAt(song, 'singer', { singer: 0 }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(/Ready for a singer\?/)).toBeNull();
    expect(screen.getByRole('switch', { name: 'Singer' }).getAttribute('aria-checked')).toBe('false');
    cleanup();
    renderWithApp(<PracticeScreen songId={song.id} />, { services, withProfile: false });
    await settle();
    expect(screen.queryByText(/Ready for a singer\?/)).toBeNull();
  });

  it('switching a role back on after a session (or a revisit) returns to the level it had', async () => {
    // Regression: the panel unmounts while a session runs, and the level came back at the default.
    const song = bandSong();
    const { services } = setup(song);
    await settle();
    fireEvent.change(screen.getByRole('slider', { name: 'Backing volume' }), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Backing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();
    fireEvent.click(screen.getByRole('switch', { name: 'Backing' }));
    expect((screen.getByRole('slider', { name: 'Backing volume' }) as HTMLInputElement).value).toBe('30');
    // Off again, leave the screen, come back: still 30 %.
    fireEvent.click(screen.getByRole('switch', { name: 'Backing' }));
    cleanup();
    renderWithApp(<PracticeScreen songId={song.id} />, { services, withProfile: false });
    await settle();
    fireEvent.click(screen.getByRole('switch', { name: 'Backing' }));
    expect((screen.getByRole('slider', { name: 'Backing volume' }) as HTMLInputElement).value).toBe('30');
  });

  it('does not nudge when the song has no singer, and shows only the band row', async () => {
    const song = bandSong({ backing: true });
    setup(song, progressAt(song, 'singer'));
    await settle();
    expect(screen.getByRole('switch', { name: 'Backing' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Singer' })).toBeNull();
    expect(screen.queryByText(/Ready for a singer\?/)).toBeNull();
  });

  it('is locked while the song is playing, and says the change applies next time', async () => {
    const song = bandSong();
    const { services } = setup(song);
    vi.spyOn(services.audio, 'playNotes').mockImplementation(() => new Promise<void>(() => undefined));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Listen first/ }));
    await settle();
    const band = screen.getByRole('switch', { name: 'Backing' }) as HTMLButtonElement;
    expect(band.disabled).toBe(true);
    expect((screen.getByRole('slider', { name: 'Backing volume' }) as HTMLInputElement).disabled).toBe(true);
    expect(band.closest('section')?.getAttribute('title')).toMatch(/next time you press Start/);
    fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }));
  });

  it('is not shown for songs without imported tracks', async () => {
    const song = bandSong({});
    setup(song);
    await settle();
    expect(screen.queryByRole('heading', { name: 'Band & singer' })).toBeNull();
  });
});

// ─── Carols: the tune, hummed by the app ───────────────────────────────────

const carol = (id: string): Song => CHRISTMAS_SONGS.find(s => s.id === id)!;

function setupCarol(song: Song, progress?: SongProgress) {
  const services = createTestServices();
  const profile = services.profiles.create('Sam', '🎹');
  services.profiles.setLastProfileId(profile.id);
  if (progress) services.profiles.update(profile.id, p => ({ ...p, songProgress: { ...p.songProgress, [song.id]: progress } }));
  const startBacking = vi.spyOn(services.audio, 'startBacking');
  renderWithApp(<PracticeScreen songId={song.id} />, { services, withProfile: false });
  return { services, startBacking };
}

describe('carols: a singer part (the hummed tune)', () => {
  it('every carol has a singer part and no band; the helpers treat it like an import\'s singer', () => {
    for (const s of CHRISTMAS_SONGS) {
      expect(hasTrackRole(s, 'singer'), s.id).toBe(true);
      expect(hasTrackRole(s, 'backing'), s.id).toBe(false);
      expect(hummedTune(s), s.id).toBe(true);
      // Quiet until the singer stage, like a recorded singer; the learner's level wins.
      expect(trackMix(s, progressAt(s, 'pattern'))).toEqual({ backing: 0, singer: 0 });
      const mix = trackMix(s, progressAt(s, 'singer'));
      expect(mix).toEqual({ backing: 0, singer: DEFAULT_SINGER_MIX });
      const parts = backingTracksFor(s, mix);
      expect(parts.map(p => [p.part, p.sound, p.gain])).toEqual([['singer', 'voice', DEFAULT_SINGER_MIX]]);
      expect(parts[0].notes).toBe(s.backingTracks![0].notes);
    }
    expect(hummedTune(bandSong())).toBe(false);
  });

  it('the stage goal says "play along with the tune" for a carol', () => {
    const s = carol('carol-silent-night');
    expect(stageGoal('singer', s)).toBe(`${STAGE_INFO.singer.goal}, or play along with the tune`);
    expect(stageGoal('noLights', s)).toBe(STAGE_INFO.noLights.goal);
  });

  it('play-along hums the tune with the band (pickup in the count-in); the steps stay the chords', async () => {
    const s = carol('carol-we-wish');
    const { startBacking } = setupCarol(s, progressAt(s, 'singer'));
    await settle();
    expect(screen.getByRole('switch', { name: 'Singer' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('switch', { name: 'Backing' })).toBeNull();
    expect(screen.getByText('Tune')).toBeTruthy();
    expect(screen.getByText(/or play along with the tune/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect(startBacking).toHaveBeenCalledTimes(1);
    const opts = startBacking.mock.calls[0][0] as BackingOptions;
    expect(opts.countIn).toBe(true);
    expect(opts.tracks?.map(t => [t.part, t.sound, t.gain])).toEqual([['singer', 'voice', DEFAULT_SINGER_MIX]]);
    expect(opts.tracks![0].notes[0]).toMatchObject({ startBeat: -1, midi: 67 });
    // Never lit or scored: the steps are the arrangement's chords, not the tune.
    expect(opts.arrangement.notes).toEqual(arrange(s.chart, s.defaultStyleId).notes);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('the singer volume reaches the backing, and switching it off leaves the tune out', async () => {
    const s = carol('carol-jingle-bells');
    const { startBacking } = setupCarol(s, progressAt(s, 'singer', { singer: 0.35 }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect((startBacking.mock.calls[0][0] as BackingOptions).tracks?.map(t => t.gain)).toEqual([0.35]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();
    fireEvent.click(screen.getByRole('switch', { name: 'Singer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect((startBacking.mock.calls.at(-1)![0] as BackingOptions).tracks).toBeUndefined();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('wait mode never starts the tune, as for an imported singer', async () => {
    const s = carol('carol-christmas-tree');
    const { startBacking } = setupCarol(s, progressAt(s, 'chords'));
    await settle();
    expect(screen.getByText(/You’ll hear them when you play along/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect(startBacking).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('the tune is fitted to the style: left out when a 4/4 carol is remixed as a waltz, swung with a swung style', () => {
    const bells = carol('carol-jingle-bells');
    const mix = trackMix(bells, progressAt(bells, 'singer'));
    const tune = bells.backingTracks![0].notes;
    // Its own style (and any other 4/4 one): the tune as written.
    const own = arrange(bells.chart, bells.defaultStyleId);
    expect(tuneFits(bells, own)).toBe(true);
    expect(backingTracksFor(bells, mix, { arrangement: own, styleId: bells.defaultStyleId })[0].notes).toBe(tune);
    // Waltz re-times it to 3/4: a 4/4 tune would drift and be cut off, so it rests.
    const waltz = arrange(bells.chart, 'waltz');
    expect(waltz.chart.beatsPerBar).toBe(3);
    expect(tuneFits(bells, waltz)).toBe(false);
    expect(backingTracksFor(bells, mix, { arrangement: waltz, styleId: 'waltz' })).toEqual([]);
    // A 3/4 carol as a waltz keeps its tune.
    const night = carol('carol-silent-night');
    expect(tuneFits(night, arrange(night.chart, 'waltz'))).toBe(true);
    // Swing: offbeat 8ths move to x + 0.66 (starts and ends), on the beat stays put.
    const swung = backingTracksFor(bells, mix, { arrangement: arrange(bells.chart, 'swing'), styleId: 'swing' })[0].notes;
    expect(swung).toHaveLength(tune.length);
    tune.forEach((n, i) => {
      const off = (x: number) => Math.abs(x - Math.floor(x) - 0.5) < 1e-9;
      const start = off(n.startBeat) ? Math.floor(n.startBeat) + 0.66 : n.startBeat;
      const endAt = n.startBeat + n.beats;
      const end = off(endAt) ? Math.floor(endAt) + 0.66 : endAt;
      expect(swung[i].startBeat).toBeCloseTo(start, 9);
      expect(swung[i].beats).toBeCloseTo(end - start, 9);
    });
    expect(tune.some(n => Math.abs(n.startBeat % 1 - 0.5) < 1e-9)).toBe(true);
    // The pickup before beat 0 swings too (O Christmas Tree's at -0.5).
    const [pickup] = swungTune([{ midi: 55, startBeat: -0.5, beats: 0.5, velocity: 80, hand: 'R' }], 0.66);
    expect(pickup.startBeat).toBeCloseTo(-0.34, 9);
    expect(pickup.beats).toBeCloseTo(0.34, 9);
    // An import's tracks always go through untouched.
    const band = bandSong();
    const bandParts = backingTracksFor(band, { backing: 0.7, singer: 0.8 }, { arrangement: waltz, styleId: 'swing' });
    expect(bandParts.map(p => p.notes)).toEqual(band.backingTracks!.map(t => t.notes));
  });

  it('a 4/4 carol remixed as a waltz rests its tune in play-along, and says why', async () => {
    const s = carol('carol-jingle-bells');
    const { startBacking } = setupCarol(s, { ...progressAt(s, 'singer'), styleId: 'waltz' });
    await settle();
    expect(screen.queryByRole('switch', { name: 'Singer' })).toBeNull();
    expect(screen.getByText('The tune is written in 4/4, so it rests while this style plays in 3/4.')).toBeTruthy();
    expect(screen.queryByText(/Turn on the hummed tune/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect(startBacking).toHaveBeenCalledTimes(1);
    expect((startBacking.mock.calls[0][0] as BackingOptions).tracks).toBeUndefined();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('a carol remixed in a swung style hums its eighths swung', async () => {
    const s = carol('carol-christmas-tree');
    const { startBacking } = setupCarol(s, { ...progressAt(s, 'singer'), styleId: 'swing' });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    const notes = (startBacking.mock.calls[0][0] as BackingOptions).tracks![0].notes;
    expect(notes[0].startBeat).toBeCloseTo(-0.34, 9);
    expect(notes.some(n => Math.abs(n.startBeat - Math.floor(n.startBeat) - 0.5) < 1e-9)).toBe(false);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('the singer-stage nudge offers the hummed tune', async () => {
    const s = carol('carol-housetop');
    setupCarol(s, progressAt(s, 'singer', { singer: 0 }));
    await settle();
    expect(screen.getByText('Ready for a singer? Turn on the hummed tune and play along.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on the singer' }));
    expect(screen.getByRole('switch', { name: 'Singer' }).getAttribute('aria-checked')).toBe('true');
  });
});
