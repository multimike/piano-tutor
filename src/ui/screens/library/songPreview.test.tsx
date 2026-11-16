// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BackingHandle, BackingOptions } from '../../../audio/audioEngine';
import { buildBackingTimeline } from '../../../audio/backingTimeline';
import { BUILTIN_SONGS } from '../../../core/curriculum';
import { CHRISTMAS_SONGS } from '../../../core/carols';
import { SWEDISH_CHRISTMAS_SONGS } from '../../../core/julsanger';
import { arrange } from '../../../core/patterns';
import { KEYS } from '../../../core/theory';
import type { NoteEvent, Song } from '../../../core/types';
import { newSongProgress } from '../../../practice/coach';
import { importSongFromMidi } from '../../../midi/midiFile';
import { useApp } from '../../AppContext';
import { renderWithApp, settle } from '../../testUtils';
import type { Services } from '../../services';
import { LibraryScreen } from '../LibraryScreen';
import { LISTEN_NOTE, LISTEN_TUNE_NOTE, LISTEN_WORDS_NOTE } from './SongCard';
import { PREVIEW_MIN_VOLUME } from './useSongPreview';
import { PREVIEW_BARS, PREVIEW_PIANO_LEVEL, PREVIEW_SINGER_LEVEL, arrangementWindow, previewPlan, previewStart } from './songPreview';
import { bandFile } from './testBandFile';

const SONG_ID = 'someone-you-loved-chords';
const builtin = (id: string): Song => {
  const s = BUILTIN_SONGS.find(x => x.id === id);
  if (!s) throw new Error(`no song ${id}`);
  return s;
};
/** Another song on the Songs tab (a carol). */
const OTHER_ID = CHRISTMAS_SONGS[0].id;

/** An import with its piano part to learn, a singer (Voice) and a band track (Pads). */
function bandSong(): Song {
  return importSongFromMidi(bandFile(), {
    title: 'Band take',
    tracks: [0],
    backing: [{ index: 1, role: 'singer' }, { index: 2, role: 'backing' }],
  });
}

function card(songId: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-song-id="${songId}"]`);
  if (!el) throw new Error(`no card for ${songId}`);
  return el;
}
const listenIn = (songId: string) => within(card(songId)).getByRole('button', { name: /^(Listen to|Stop listening to) / });

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{s.name}</output>;
}

/** Spy on startBacking: every call's options and a fake handle whose stop() is a spy. */
function spyBacking(services: Services) {
  const runs: { opts: BackingOptions; handle: BackingHandle & { stop: ReturnType<typeof vi.fn> } }[] = [];
  const spy = vi.spyOn(services.audio, 'startBacking').mockImplementation((opts: BackingOptions) => {
    const handle = { stop: vi.fn(), currentBeat: () => 0, setBpm: () => undefined, beatToPerfMs: () => 0 };
    runs.push({ opts, handle });
    return handle;
  });
  return { runs, spy };
}

/** Let the unlockAudio() promise resolve so the preview actually starts. */
const unlocked = () => settle();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('songPreview (what Listen plays)', () => {
  it('starts at 0, or at the bar the part comes in after a long intro', () => {
    const at = (beat: number): NoteEvent => ({ midi: 60, startBeat: beat, beats: 1, hand: 'R', velocity: 80 });
    expect(previewStart([at(3), at(5)], 4)).toBe(0);
    expect(previewStart([at(31.5)], 4)).toBe(0);
    expect(previewStart([at(32)], 4)).toBe(32);
    expect(previewStart([at(45), at(50)], 4)).toBe(44);
    expect(previewStart([at(25)], 3)).toBe(24);
    expect(previewStart([], 4)).toBe(0);
  });

  it('a window of an arrangement starts at beat 0 and keeps the chord sounding there', () => {
    const song = builtin(SONG_ID);
    const full = arrange(song.chart, song.defaultStyleId);
    const w = arrangementWindow(full, 8, 16);
    expect(w.totalBeats).toBe(16);
    expect(w.chart.events[0].startBeat).toBe(0);
    expect(w.notes.every(n => n.startBeat >= 0 && n.startBeat < 16)).toBe(true);
    expect(w.notes.length).toBe(full.notes.filter(n => n.startBeat >= 8 && n.startBeat < 24).length);
    expect(w.steps.every(s => s.chordIndex >= 0 && s.chordIndex < w.chart.events.length)).toBe(true);
  });

  it('a built-in song plays its default-style arrangement with drums and bass — no melody, no tracks', () => {
    const song = builtin(SONG_ID);
    const plan = previewPlan(song);
    expect(plan?.kind).toBe('backing');
    if (plan?.kind !== 'backing') return;
    const o = plan.options;
    const full = arrange(song.chart, song.defaultStyleId);
    const beats = full.chart.beatsPerBar * PREVIEW_BARS;
    // Exactly the arrangement's notes in the first 8 bars: nothing added.
    const expected = full.notes.filter(n => n.startBeat < beats).map(n => `${n.midi}@${n.startBeat}`).sort();
    expect(o.arrangement.notes.map(n => `${n.midi}@${n.startBeat}`).sort()).toEqual(expected);
    expect(o.arrangement.steps.flatMap(s => s.notes).length).toBe(expected.length);
    expect(o.tracks).toBeUndefined();
    expect(o.styleId).toBe(song.defaultStyleId);
    expect(o.parts).toMatchObject({ drums: true, bass: true, accompaniment: true, guide: false, click: false });
    expect(o.loop).toBe(false);
    expect(o.countIn).toBe(false);
    expect(o.bpm).toBe(song.chart.bpm);
    expect(o.arrangement.totalBeats).toBe(beats);
  });

  it('the backing sounds every note of the part at full level (stepped back when a singer leads), with drums and bass (and no guide)', () => {
    for (const song of [builtin(SONG_ID), bandSong()]) {
      const plan = previewPlan(song);
      if (plan?.kind !== 'backing') throw new Error('expected a backing plan');
      const tl = buildBackingTimeline(plan.options);
      const part = tl.events.filter(e => e.type === 'note' && e.part === 'accompaniment');
      expect(part).toHaveLength(plan.options.arrangement.notes.length);
      const level = plan.options.levels?.piano ?? 1;
      expect(part.every(e => e.type === 'note' && e.gain === level)).toBe(true);
      expect(tl.events.some(e => e.type === 'drum' && e.part === 'drums')).toBe(true);
      expect(tl.events.some(e => e.type === 'note' && e.part === 'guide')).toBe(false);
      expect(tl.countIn).toEqual([]);
    }
    const tl = buildBackingTimeline((previewPlan(builtin(SONG_ID)) as Extract<ReturnType<typeof previewPlan>, { kind: 'backing' }>).options);
    expect(tl.events.some(e => e.type === 'note' && e.part === 'bass')).toBe(true);
    expect(tl.events.some(e => e.type === 'note' && (e.part === 'band' || e.part === 'singer'))).toBe(false);
  });

  it('a carol or a Swedish Christmas song plays its arrangement and band with its tune hummed (the singer track)', () => {
    for (const carol of [...CHRISTMAS_SONGS, ...SWEDISH_CHRISTMAS_SONGS]) {
      const plan = previewPlan(carol);
      expect(plan?.kind).toBe('backing');
      if (plan?.kind !== 'backing') return;
      const full = arrange(carol.chart, carol.defaultStyleId);
      const set = new Set(full.notes.map(n => `${n.midi}@${n.startBeat}`));
      expect(plan.options.arrangement.notes.every(n => set.has(`${n.midi}@${n.startBeat}`))).toBe(true);
      const tracks = plan.options.tracks ?? [];
      expect(tracks.map(t => [t.part, t.sound]), carol.id).toEqual([['singer', 'voice']]);
      const beats = carol.chart.beatsPerBar * PREVIEW_BARS;
      // Every tune note up to the window's end, but not the pickup into what comes after it.
      const all = carol.backingTracks![0].notes;
      const pickupLen = Math.max(0, ...all.filter(n => n.startBeat < 0).map(n => -n.startBeat));
      const tune = all.filter(n => n.startBeat < (pickupLen > 0 ? beats - pickupLen : beats));
      expect(tracks[0].notes.map(n => [n.midi, n.startBeat]), carol.id).toEqual(tune.map(n => [n.midi, n.startBeat]));
      expect(tracks[0].gain).toBeGreaterThan(0);
    }
  });

  it('a carol\'s preview ends on the cadence, not on the pickup into the next pass', () => {
    const weWish = CHRISTMAS_SONGS.find(s => s.id === 'carol-we-wish')!;
    // The tune repeats its pickup (G4) at the end of each pass: beat 23 is the lead-in to pass 2.
    expect(weWish.backingTracks![0].notes.some(n => n.startBeat === 23 && n.midi === 67)).toBe(true);
    const plan = previewPlan(weWish);
    if (plan?.kind !== 'backing') throw new Error('expected a backing plan');
    const sung = plan.options.tracks![0].notes;
    expect(sung[0]).toMatchObject({ startBeat: -1, midi: 67 });
    expect(sung.at(-1)).toMatchObject({ startBeat: 21, midi: 72 });
    const tl = buildBackingTimeline(plan.options);
    const last = tl.events.filter(e => e.type === 'note' && e.part === 'singer').at(-1);
    expect(last).toMatchObject({ beat: 21, midi: 72 });
  });

  it('Listen brings a tune forward: the hummed tune leads, the piano steps back (songs without one unchanged)', () => {
    const bells = CHRISTMAS_SONGS.find(s => s.id === 'carol-jingle-bells')!;
    const plan = previewPlan(bells);
    if (plan?.kind !== 'backing') throw new Error('expected a backing plan');
    expect(plan.options.levels).toEqual({ piano: PREVIEW_PIANO_LEVEL, singer: PREVIEW_SINGER_LEVEL });
    const loud = buildBackingTimeline(plan.options);
    const plain = buildBackingTimeline({ ...plan.options, levels: undefined });
    const sum = (tl: typeof loud, part: string) =>
      tl.events.reduce((a, e) => a + (e.type === 'note' && e.part === part ? e.gain : 0), 0);
    expect(sum(loud, 'singer')).toBeCloseTo(sum(plain, 'singer') * PREVIEW_SINGER_LEVEL, 6);
    expect(sum(loud, 'accompaniment')).toBeCloseTo(sum(plain, 'accompaniment') * PREVIEW_PIANO_LEVEL, 6);
    // At the first downbeat the tune note is now louder than any one piano note under it.
    const at0 = loud.events.filter(e => e.type === 'note' && e.beat === 0);
    const tune = Math.max(...at0.filter(e => e.type === 'note' && e.part === 'singer').map(e => (e.type === 'note' ? e.gain : 0)));
    const piano = Math.max(...at0.filter(e => e.type === 'note' && e.part === 'accompaniment').map(e => (e.type === 'note' ? e.gain : 0)));
    expect(tune).toBeGreaterThan(piano * 0.25);
    // A built-in song without a tune keeps the normal balance.
    const plainSong = previewPlan(BUILTIN_SONGS[0]);
    if (plainSong?.kind === 'backing') expect(plainSong.options.levels).toBeUndefined();
  });

  it('a carol\'s pickup is heard: the preview leads in a beat early, with no count-in clicks', () => {
    const tree = CHRISTMAS_SONGS.find(s => s.id === 'carol-christmas-tree')!;
    const plan = previewPlan(tree);
    if (plan?.kind !== 'backing') throw new Error('expected a backing plan');
    expect(plan.options.countIn).toBe(false);
    expect(plan.options.leadIn).toBe(true);
    const tl = buildBackingTimeline(plan.options);
    expect(tl.countIn).toEqual([]);
    expect(tl.pickup.map(e => [e.beat, e.type === 'note' && e.part, e.type === 'note' && e.midi])).toEqual([[-0.5, 'singer', 55]]);
    expect(tl.leadBeats).toBe(1);
    expect(tl.events.some(e => e.type === 'note' && e.part === 'singer' && e.beat === 0)).toBe(true);
    // A carol without a pickup starts on beat 0 as before.
    const bells = buildBackingTimeline((previewPlan(CHRISTMAS_SONGS.find(s => s.id === 'carol-jingle-bells')!) as Extract<ReturnType<typeof previewPlan>, { kind: 'backing' }>).options);
    expect(bells.pickup).toEqual([]);
    expect(bells.leadBeats).toBe(0);
  });

  it('a Swedish song\'s pickup is heard too: Hosianna leads in with G4–F4; Staffan (A minor) starts on beat 0', () => {
    const plan = previewPlan(builtin('jul-hosianna'));
    if (plan?.kind !== 'backing') throw new Error('expected a backing plan');
    const tl = buildBackingTimeline(plan.options);
    expect(tl.countIn).toEqual([]);
    expect(tl.pickup.map(e => [e.beat, e.type === 'note' && e.part, e.type === 'note' && e.midi])).toEqual([[-1, 'singer', 67], [-0.25, 'singer', 65]]);
    expect(tl.leadBeats).toBe(1);
    const staffan = previewPlan(builtin('jul-staffan'));
    if (staffan?.kind !== 'backing') throw new Error('expected a backing plan');
    expect(staffan.options.arrangement.chart.key).toBe('A');
    expect(staffan.options.arrangement.chart.mode).toBe('minor');
    const st = buildBackingTimeline(staffan.options);
    expect(st.pickup).toEqual([]);
    expect(st.events.find(e => e.type === 'note' && e.part === 'singer')).toMatchObject({ beat: 0, midi: 69 });
  });

  it('an imported song plays its whole part with its band and singer tracks', () => {
    const song = bandSong();
    const plan = previewPlan(song);
    expect(plan?.kind).toBe('backing');
    if (plan?.kind !== 'backing') return;
    const o = plan.options;
    expect(o.arrangement.notes.length).toBe(song.reference!.length); // the whole (4-bar) part
    expect(o.arrangement.backingNotes ?? []).toEqual([]);
    expect(o.styleId).toBe('reference');
    const parts = (o.tracks ?? []).map(t => t.part).sort();
    expect(parts).toEqual(['band', 'singer']);
    expect(o.tracks!.every(t => t.gain > 0 && t.notes.length > 0)).toBe(true);
  });

  it('a recorded snippet plays its own notes, nothing else', () => {
    const song: Song = { ...bandSong(), id: 'snippet-test', source: 'recorded', backingTracks: undefined, tags: ['snippet'] };
    const plan = previewPlan(song);
    expect(plan?.kind).toBe('notes');
    if (plan?.kind !== 'notes') return;
    expect(plan.notes.length).toBe(song.reference!.length);
    expect(plan.bpm).toBe(song.chart.bpm);
  });

  it('Transpose: the plan carries it (whole semitones) and leaves the notes as written; 0 adds nothing', () => {
    const carol = builtin(OTHER_ID);
    const plain = previewPlan(carol);
    const up = previewPlan(carol, { transpose: 2 });
    if (plain?.kind !== 'backing' || up?.kind !== 'backing') throw new Error('expected a backing plan');
    expect('transpose' in plain.options).toBe(false);
    expect(up.options.transpose).toBe(2);
    expect(up.options.arrangement).toEqual(plain.options.arrangement);
    expect(up.options.tracks).toEqual(plain.options.tracks);
    const zero = previewPlan(carol, { transpose: 0 });
    expect(zero?.kind === 'backing' && 'transpose' in zero.options).toBe(false);
    const snippet: Song = { ...bandSong(), id: 'snippet-test', source: 'recorded', backingTracks: undefined, tags: ['snippet'] };
    const down = previewPlan(snippet, { transpose: -1.2 });
    expect(down?.kind === 'notes' && down.transpose).toBe(-1);
  });
});

describe('LibraryScreen: Listen', () => {
  it('Listen plays the preview and toggles to Stop; Stop stops it', async () => {
    const { services } = renderWithApp(<LibraryScreen />);
    await settle();
    const { runs } = spyBacking(services);
    const unlock = vi.spyOn(services.audio, 'resume');

    const b = listenIn(SONG_ID);
    expect(b.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(b);
    expect(unlock).toHaveBeenCalledTimes(1); // inside the click
    await unlocked();
    expect(runs).toHaveLength(1);
    const on = listenIn(SONG_ID);
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(on.textContent).toMatch(/Stop/);
    expect(on.textContent).not.toMatch(/Listen/);

    fireEvent.click(on);
    expect(runs[0].handle.stop).toHaveBeenCalled();
    expect(listenIn(SONG_ID).getAttribute('aria-pressed')).toBe('false');
    expect(listenIn(SONG_ID).textContent).toMatch(/Listen/);
  });

  it('only one preview at a time: a second card stops the first', async () => {
    const { services } = renderWithApp(<LibraryScreen />);
    await settle();
    const { runs } = spyBacking(services);
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    fireEvent.click(listenIn(OTHER_ID));
    expect(runs[0].handle.stop).toHaveBeenCalled();
    await unlocked();
    expect(runs).toHaveLength(2);
    expect(listenIn(SONG_ID).getAttribute('aria-pressed')).toBe('false');
    expect(listenIn(OTHER_ID).getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelectorAll('button[aria-pressed="true"].lib-listen-btn')).toHaveLength(1);
  });

  it('a second click before audio is unlocked never starts the first preview', async () => {
    const { services } = renderWithApp(<LibraryScreen />);
    await settle();
    const { runs } = spyBacking(services);
    fireEvent.click(listenIn(SONG_ID));
    fireEvent.click(listenIn(OTHER_ID));
    await unlocked();
    expect(runs).toHaveLength(1);
    const plan = previewPlan(CHRISTMAS_SONGS[0]);
    expect(plan?.kind === 'backing' && plan.options.arrangement.notes).toEqual(runs[0].opts.arrangement.notes);
  });

  it('returns to Listen when the preview finishes', async () => {
    const { services } = renderWithApp(<LibraryScreen />);
    await settle();
    const { runs } = spyBacking(services);
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    expect(listenIn(SONG_ID).getAttribute('aria-pressed')).toBe('true');
    act(() => { (runs[0].opts as BackingOptions).onEnd?.(); });
    expect(listenIn(SONG_ID).getAttribute('aria-pressed')).toBe('false');
    expect(listenIn(SONG_ID).textContent).toMatch(/Listen/);
  });

  it('stops when the card goes away (another tab) and when the Library unmounts', async () => {
    const { services, unmount } = renderWithApp(<LibraryScreen />);
    await settle();
    const { runs } = spyBacking(services);
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    fireEvent.click(screen.getByRole('button', { name: 'Progressions' }));
    expect(runs[0].handle.stop).toHaveBeenCalled();

    fireEvent.click(listenIn('prog-pop-axis'));
    await unlocked();
    expect(runs).toHaveLength(2);
    unmount();
    expect(runs[1].handle.stop).toHaveBeenCalled();
  });

  it('a real preview (no mock) is stopped on unmount', async () => {
    const { services, unmount } = renderWithApp(<LibraryScreen />);
    await settle();
    const start = vi.spyOn(services.audio, 'startBacking');
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    expect(start).toHaveBeenCalledTimes(1);
    const handle = start.mock.results[0].value as BackingHandle;
    const stop = vi.spyOn(handle, 'stop');
    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('Practise stops the preview and opens practice', async () => {
    const { services } = renderWithApp(<><LibraryScreen /><ScreenProbe /></>);
    await settle();
    const { runs } = spyBacking(services);
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    fireEvent.click(within(card(SONG_ID)).getByRole('button', { name: /^Practise/ }));
    expect(runs[0].handle.stop).toHaveBeenCalled();
    expect(screen.getByTestId('screen').textContent).toBe('practice');
  });

  it('a built-in song says the tune is not included and plays no melody (arrangement + band only)', async () => {
    const { services } = renderWithApp(<LibraryScreen />);
    await settle();
    const { runs } = spyBacking(services);
    const notes = vi.spyOn(services.audio, 'playNotes');
    const c = card(SONG_ID);
    expect(within(c).getByText(LISTEN_NOTE)).toBeTruthy();
    expect(listenIn(SONG_ID).getAttribute('aria-describedby')).toBeTruthy();
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    expect(notes).not.toHaveBeenCalled();
    const o = runs[0].opts;
    expect(o.tracks).toBeUndefined();
    expect(o.parts.drums && o.parts.bass).toBe(true);
    const song = builtin(SONG_ID);
    const arranged = new Set(arrange(song.chart, song.defaultStyleId).notes.map(n => `${n.midi}@${n.startBeat}`));
    expect(o.arrangement.notes.length).toBeGreaterThan(0);
    expect(o.arrangement.notes.every(n => arranged.has(`${n.midi}@${n.startBeat}`))).toBe(true);
  });

  it('a carol says Listen includes the hummed tune (its words are in Practice), and plays it', async () => {
    const { services } = renderWithApp(<LibraryScreen />);
    await settle();
    const { runs } = spyBacking(services);
    const c = card(OTHER_ID);
    expect(within(c).getByText(LISTEN_WORDS_NOTE)).toBeTruthy();
    expect(within(c).queryByText(LISTEN_NOTE)).toBeNull();
    expect(within(c).queryByText(LISTEN_TUNE_NOTE)).toBeNull();
    expect(listenIn(OTHER_ID).getAttribute('title')).toBe(LISTEN_WORDS_NOTE);
    fireEvent.click(listenIn(OTHER_ID));
    await unlocked();
    expect((runs[0].opts.tracks ?? []).map(t => t.part)).toEqual(['singer']);
  });

  it("plays a song in the learner's chosen Key and at their Transpose (tune and chords moved together)", async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    services.profiles.update(profile!.id, p => ({
      ...p,
      songProgress: { ...p.songProgress, [OTHER_ID]: { ...newSongProgress(OTHER_ID, 1), key: 'G', transpose: 3 } },
    }));
    await settle();
    const { runs } = spyBacking(services);
    fireEvent.click(listenIn(OTHER_ID));
    await unlocked();
    const written = previewPlan(builtin(OTHER_ID));
    if (written?.kind !== 'backing') throw new Error('expected a backing plan');
    const opts = runs[0].opts;
    expect(opts.transpose).toBe(3);
    expect(opts.arrangement.chart.key).toBe('G');
    expect(written.options.arrangement.chart.key).toBe('C');
    const tuneOf = (o: Pick<BackingOptions, 'tracks'>) => (o.tracks ?? []).find(t => t.part === 'singer')!.notes.map(n => n.midi);
    // C → G: the tune moves the smaller way (down a fourth), with its pickup.
    expect(tuneOf(opts)).toEqual(tuneOf(written.options).map(m => m - 5));
  });

  it('a recorded snippet plays in its chosen Key and at its Transpose', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    const song: Song = { ...bandSong(), id: 'snippet-band-take', source: 'recorded', backingTracks: undefined, tags: ['snippet'] };
    services.profiles.addImportedSong(profile!.id, song);
    const target = song.chart.key === 'D' ? 'E' : 'D';
    services.profiles.update(profile!.id, p => ({
      ...p,
      songProgress: { ...p.songProgress, [song.id]: { ...newSongProgress(song.id, 1), key: target, transpose: -2 } },
    }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^My imports/ }));
    const notes = vi.spyOn(services.audio, 'playNotes').mockResolvedValue(undefined);
    fireEvent.click(listenIn(song.id));
    await unlocked();
    expect(notes).toHaveBeenCalledTimes(1);
    const played = notes.mock.calls[0][0].map(n => n.midi);
    const written = song.reference!.map(n => n.midi);
    const shift = played[0] - written[0];
    expect(shift).not.toBe(0);
    expect(((shift % 12) + 12) % 12).toBe(((KEYS.indexOf(target) - KEYS.indexOf(song.chart.key)) % 12 + 12) % 12);
    expect(played).toEqual(written.map(m => m + shift));
    expect(notes.mock.calls[0][2]).toEqual({ transpose: -2 });
  });

  it('an imported song plays with its band and singer tracks, and has no "tune" note', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    const song = bandSong();
    services.profiles.addImportedSong(profile!.id, song);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^My imports/ }));
    const { runs } = spyBacking(services);
    expect(within(card(song.id)).queryByText(LISTEN_NOTE)).toBeNull();
    expect(within(card(song.id)).queryByText(LISTEN_TUNE_NOTE)).toBeNull();
    expect(within(card(song.id)).queryByText(LISTEN_WORDS_NOTE)).toBeNull();
    fireEvent.click(listenIn(song.id));
    await unlocked();
    expect(runs).toHaveLength(1);
    const tracks = runs[0].opts.tracks ?? [];
    expect(tracks.map(t => t.part).sort()).toEqual(['band', 'singer']);
    expect(runs[0].opts.arrangement.notes.length).toBe(song.reference!.length);
  });

  it('a recorded snippet plays its notes (no band) and returns to Listen when done', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    const song: Song = { ...bandSong(), id: 'snippet-band-take', source: 'recorded', backingTracks: undefined, tags: ['snippet'] };
    services.profiles.addImportedSong(profile!.id, song);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^My imports/ }));
    const { runs } = spyBacking(services);
    let done: () => void = () => undefined;
    const notes = vi.spyOn(services.audio, 'playNotes').mockImplementation(() => new Promise<void>(r => { done = r; }));
    const stopPhrases = vi.spyOn(services.audio, 'stopPhrases');
    fireEvent.click(listenIn(song.id));
    await unlocked();
    expect(runs).toHaveLength(0);
    expect(notes).toHaveBeenCalledTimes(1);
    expect(notes.mock.calls[0][0]).toHaveLength(song.reference!.length);
    expect(notes.mock.calls[0][1]).toBe(song.chart.bpm);
    expect(listenIn(song.id).getAttribute('aria-pressed')).toBe('true');
    await act(async () => { done(); await Promise.resolve(); });
    expect(listenIn(song.id).getAttribute('aria-pressed')).toBe('false');
    expect(stopPhrases).not.toHaveBeenCalled();

    // Stop while playing stops the phrase.
    fireEvent.click(listenIn(song.id));
    await unlocked();
    fireEvent.click(listenIn(song.id));
    expect(stopPhrases).toHaveBeenCalled();
  });

  it('is audible with Backing volume off: raises the level while it plays, then puts the setting back', async () => {
    const { services, profile, unmount } = renderWithApp(<LibraryScreen />);
    services.profiles.update(profile!.id, p => ({ ...p, settings: { ...p.settings, backingVolume: 0 } }));
    await settle();
    const { runs } = spyBacking(services);
    const vol = vi.spyOn(services.audio, 'setBackingVolume');
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    expect(vol).toHaveBeenLastCalledWith(PREVIEW_MIN_VOLUME);
    // Stopped by the learner: back to the setting.
    fireEvent.click(listenIn(SONG_ID));
    expect(vol).toHaveBeenLastCalledWith(0);

    // Finishing on its own also puts the setting back.
    vol.mockClear();
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    expect(vol).toHaveBeenLastCalledWith(PREVIEW_MIN_VOLUME);
    act(() => { (runs[1].opts as BackingOptions).onEnd?.(); });
    expect(vol).toHaveBeenLastCalledWith(0);

    // Switching straight to another card keeps it audible and restores only once, at the end.
    vol.mockClear();
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    fireEvent.click(listenIn(OTHER_ID));
    await unlocked();
    expect(vol).toHaveBeenLastCalledWith(PREVIEW_MIN_VOLUME);
    fireEvent.click(listenIn(OTHER_ID));
    expect(vol).toHaveBeenLastCalledWith(0);

    // Leaving the Library mid-preview puts it back too.
    vol.mockClear();
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    unmount();
    expect(vol).toHaveBeenLastCalledWith(0);
  });

  it('leaves an audible Backing volume alone', async () => {
    const { services, profile, unmount } = renderWithApp(<LibraryScreen />);
    services.profiles.update(profile!.id, p => ({ ...p, settings: { ...p.settings, backingVolume: 0.6 } }));
    await settle();
    spyBacking(services);
    const vol = vi.spyOn(services.audio, 'setBackingVolume');
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    fireEvent.click(listenIn(SONG_ID));
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    unmount();
    expect(vol).not.toHaveBeenCalled();
  });

  it('never touches the lights', async () => {
    const { services } = renderWithApp(<LibraryScreen />);
    const render = vi.fn();
    services.lights = { id: 'spy', label: 'Spy', render, clear: vi.fn(), celebrate: vi.fn(), dispose: vi.fn() };
    await settle();
    spyBacking(services);
    fireEvent.click(listenIn(SONG_ID));
    await unlocked();
    fireEvent.click(listenIn(SONG_ID));
    expect(render).not.toHaveBeenCalled();
  });
});
