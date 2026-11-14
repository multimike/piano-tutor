// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { parseMidiFile } from '../../../midi/midiFile';
import { StorageFullError } from '../../../profile/store';
import { renderWithApp, settle } from '../../testUtils';
import { bandFile } from './testBandFile';
import { ImportMidiModal, roleOptions, ROLE_OPTIONS, type PickedFile } from './ImportMidiModal';

function picked(bytes: Uint8Array): PickedFile {
  return { id: 1, name: 'my_band_take.mid', bytes };
}

function renderModal(bytes = bandFile()) {
  const onSaved = vi.fn();
  const r = renderWithApp(<ImportMidiModal file={picked(bytes)} onClose={() => undefined} onSaved={onSaved} onPickAnother={() => undefined} />);
  const dialog = screen.getByRole('dialog', { name: 'Import a MIDI file' });
  return { ...r, onSaved, d: within(dialog) };
}

const roleOf = (d: ReturnType<typeof within>, name: RegExp) => d.getByLabelText(name) as HTMLSelectElement;

describe('roleOptions', () => {
  it('sends Learn tracks as tracks, Backing and Singer as backing, and leaves the rest out', () => {
    const tracks = parseMidiFile(bandFile()).tracks.map((t, index) => ({ ...t, index }));
    expect(roleOptions(tracks, { 0: 'learn', 1: 'singer', 2: 'backing' })).toEqual({
      tracks: [0],
      backing: [{ index: 1, role: 'singer', sound: 'voice' }, { index: 2, role: 'backing', sound: 'pad' }],
    });
    expect(roleOptions(tracks, { 0: 'learn', 1: 'skip', 2: 'learn' })).toEqual({ tracks: [0, 2], backing: [] });
  });

  it('offers the four roles in plain words', () => {
    expect(ROLE_OPTIONS.map(o => o.label)).toEqual(['Learn', 'Backing', 'Singer', 'Leave out']);
  });
});

describe('ImportMidiModal: track roles', () => {
  it('suggests a role for each track and explains Backing and Singer', async () => {
    const { d } = renderModal();
    await settle();
    expect(roleOf(d, /^Piano/).value).toBe('learn');
    expect(roleOf(d, /^Voice/).value).toBe('singer');
    expect(roleOf(d, /^Pads/).value).toBe('backing');
    // The track meta stays.
    expect(d.getByText(/Channel 1 · 64 notes/)).toBeTruthy();
    expect(d.getByText(/Backing and Singer tracks are heard when you play along\. They’re never lit or scored\./)).toBeTruthy();
  });

  it('detects the key and chords from the Learn tracks only', async () => {
    const { d } = renderModal();
    await settle();
    // The Eb pad would pull the key away from C if it took part.
    expect(d.getByText('C major')).toBeTruthy();
    const symbols = within(d.getByRole('list', { name: 'Detected chords' })).getAllByRole('listitem').map(li => li.textContent);
    expect(symbols.slice(0, 4)).toEqual(['C', 'G', 'Am', 'F']);
  });

  it('needs at least one Learn track before it can be heard or saved', async () => {
    const { d } = renderModal();
    await settle();
    fireEvent.change(roleOf(d, /^Piano/), { target: { value: 'skip' } });
    expect(d.getByText(/Choose at least one track to Learn/)).toBeTruthy();
    expect((d.getByRole('button', { name: 'Save to my library' }) as HTMLButtonElement).disabled).toBe(true);
    expect((d.getByRole('button', { name: /Listen to level 1/ }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(roleOf(d, /^Piano/), { target: { value: 'learn' } });
    expect(d.queryByText(/Choose at least one track to Learn/)).toBeNull();
    expect((d.getByRole('button', { name: 'Save to my library' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('saves the band and the singer as play-along tracks, never in the part to learn', async () => {
    const { d, services, profile, onSaved } = renderModal();
    await settle();
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    await settle();
    expect(onSaved).toHaveBeenCalledTimes(1);
    const song = services.profiles.get(profile!.id)!.importedSongs[0];
    // The part to learn is the piano alone (its notes sit at or below G4; the voice is above).
    expect(song.reference!.every(n => n.midi <= 69)).toBe(true);
    expect(song.backingTracks?.map(t => [t.name, t.role, t.sound])).toEqual([
      ['Voice', 'singer', 'voice'],
      ['Pads', 'backing', 'pad'],
    ]);
  });

  it('leaves a track out, or learns it instead, as chosen', async () => {
    const { d, services, profile } = renderModal();
    await settle();
    fireEvent.change(roleOf(d, /^Pads/), { target: { value: 'skip' } });
    fireEvent.change(roleOf(d, /^Voice/), { target: { value: 'backing' } });
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    await settle();
    const song = services.profiles.get(profile!.id)!.importedSongs[0];
    // A voice used as backing gets the sound its name suggests.
    expect(song.backingTracks?.map(t => [t.name, t.role, t.sound])).toEqual([['Voice', 'backing', 'voice']]);
  });

  it('a song too big to store says so, adds nothing and reports no success', async () => {
    // Regression: the import showed "is in your library" while the save had failed.
    const { d, services, profile, onSaved } = renderModal();
    await settle();
    const add = vi.spyOn(services.profiles, 'addImportedSong').mockImplementation(() => {
      throw new StorageFullError('This song is too big to store on this device — try leaving some tracks out.');
    });
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    await settle();
    expect(add).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(d.getByRole('alert').textContent).toMatch(/too big to store on this device/);
    expect(services.profiles.get(profile!.id)!.importedSongs).toHaveLength(0);
    expect(screen.queryByText(/is in your library/)).toBeNull();
  });

  it('says when the band and singer play on after the part to learn (the song gets longer)', async () => {
    const { d } = renderModal(bandFile({ outroBars: 2 }));
    await settle();
    expect(d.getByText(/It plays on for 2 bars after the part to learn ends\./)).toBeTruthy();
    fireEvent.change(roleOf(d, /^Pads/), { target: { value: 'skip' } });
    fireEvent.change(roleOf(d, /^Voice/), { target: { value: 'skip' } });
    expect(d.queryByText(/plays on for/)).toBeNull();
  });

  it('a drum part off channel 10 is left out by default, with a hint', async () => {
    const { d } = renderModal(bandFile({ drums: true }));
    await settle();
    expect(roleOf(d, /^Drums/).value).toBe('skip');
    expect(d.getByText(/Drum part: the app plays its own drums/)).toBeTruthy();
  });

  it('a file with only a part to learn saves no play-along tracks', async () => {
    const { d, services, profile } = renderModal();
    await settle();
    fireEvent.change(roleOf(d, /^Pads/), { target: { value: 'skip' } });
    fireEvent.change(roleOf(d, /^Voice/), { target: { value: 'skip' } });
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    await settle();
    expect(services.profiles.get(profile!.id)!.importedSongs[0].backingTracks).toBeUndefined();
  });
});
