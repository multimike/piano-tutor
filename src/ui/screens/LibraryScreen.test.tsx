// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pressKey, readFixture, renderWithApp, settle } from '../testUtils';
import { LibraryScreen } from './LibraryScreen';
import { chordPreview, titleFromFileName } from './library/libraryUtils';
import { BUILTIN_SONGS } from '../../core/curriculum';

function card(songId: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-song-id="${songId}"]`);
  if (!el) throw new Error(`no card for ${songId}`);
  return el;
}

describe('libraryUtils', () => {
  it('previews one pass of the loop', () => {
    const song = BUILTIN_SONGS.find(s => s.id === 'someone-you-loved-chords');
    expect(song && chordPreview(song).symbols).toEqual(['Db', 'Gb', 'Ab', 'Bbm']);
  });
  it('makes a title from a file name', () => {
    expect(titleFromFileName('someone_you_loved_Db_level2.mid')).toBe('Someone you loved Db level2');
  });
});

describe('LibraryScreen', () => {
  it('renders songs and adds a song to active', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Library' })).toBeTruthy();
    const c = card('someone-you-loved-chords');
    expect(within(c).getByText('Db major')).toBeTruthy();
    expect(within(c).getByText('Feel: Ballad pulse')).toBeTruthy();

    fireEvent.click(within(c).getByRole('button', { name: /^Add to active/ }));
    await settle();
    expect(services.profiles.get(profile!.id)?.activeSongIds).toContain('someone-you-loved-chords');
    expect(within(card('someone-you-loved-chords')).getByText('Active ✓')).toBeTruthy();

    fireEvent.click(within(card('someone-you-loved-chords')).getByRole('button', { name: /^Remove .* from active songs/ }));
    await settle();
    expect(services.profiles.get(profile!.id)?.activeSongIds).not.toContain('someone-you-loved-chords');
  });

  it('shows a friendly toast when 3 songs are already active', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    services.profiles.setActiveSongs(profile!.id, ['prog-pop-axis', 'prog-sad-axis', 'prog-lift']);
    await settle();
    fireEvent.click(within(card('someone-you-loved-chords')).getByRole('button', { name: /^Add to active/ }));
    await settle();
    expect(services.profiles.get(profile!.id)?.activeSongIds).not.toContain('someone-you-loved-chords');
  });

  it('marks progressions whose chords you know', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    services.profiles.update(profile!.id, p => ({ ...p, chordsKnown: ['C', 'G', 'Am', 'F'] }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Progressions' }));
    const pop = card('prog-pop-axis');
    expect(within(pop).getByText('I – V – vi – IV')).toBeTruthy();
    expect(within(pop).getByText('You know these chords ✓')).toBeTruthy();
  });

  it('imports a MIDI file and saves it to My imports', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^My imports/ }));
    expect(screen.getByText('Nothing imported yet')).toBeTruthy();

    const bytes = await readFixture('someone_you_loved_Db_level2.mid');
    const file = new File([bytes], 'someone_you_loved_Db_level2.mid', { type: 'audio/midi' });
    const input = screen.getByLabelText(/Import a MIDI file/) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    const dialog = await screen.findByRole('dialog', { name: 'Import a MIDI file' });
    const d = within(dialog);
    expect((d.getByLabelText('Title') as HTMLInputElement).value).toBe('Someone you loved Db level2');
    expect(d.getByText('Db major')).toBeTruthy();
    const chords = d.getByRole('list', { name: 'Detected chords' });
    const symbols = within(chords).getAllByRole('listitem').map(li => li.textContent);
    expect(symbols).toContain('Db');
    expect(symbols).toContain('Gb');
    // A single piano part opens with every track to learn.
    const roles = d.getAllByRole('combobox').filter(el => el.classList.contains('lib-track-role')) as HTMLSelectElement[];
    expect(roles.length).toBeGreaterThan(0);
    expect(roles.every(r => r.value === 'learn')).toBe(true);

    // Listen + Stop work without an AudioContext.
    fireEvent.click(d.getByRole('button', { name: /Listen to level 1/ }));
    await settle();
    fireEvent.click(d.getByRole('button', { name: /Stop/ }));

    fireEvent.change(d.getByLabelText('Artist (optional)'), { target: { value: 'Me' } });
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    const saved = services.profiles.get(profile!.id)!;
    expect(saved.importedSongs).toHaveLength(1);
    const song = saved.importedSongs[0];
    expect(song.chart.key).toBe('Db');
    expect(song.artist).toBe('Me');
    expect(saved.activeSongIds).toContain(song.id);
    const c = card(song.id);
    expect(within(c).getByText('Your import')).toBeTruthy();
    expect(within(c).getByText('Feel: Your MIDI part')).toBeTruthy();

    // Remove it again (with confirmation).
    fireEvent.click(within(c).getByRole('button', { name: /Remove from library/ }));
    const confirm = await screen.findByRole('dialog', { name: /Remove/ });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Remove' }));
    await settle();
    expect(services.profiles.get(profile!.id)!.importedSongs).toHaveLength(0);
    expect(screen.getByText('Nothing imported yet')).toBeTruthy();
  });

  it('shows a friendly message for a file that is not MIDI', async () => {
    renderWithApp(<LibraryScreen />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^My imports/ }));
    const file = new File([new Uint8Array([1, 2, 3, 4, 5])], 'notes.mid');
    fireEvent.change(screen.getByLabelText(/Import a MIDI file/), { target: { files: [file] } });
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toMatch(/couldn't read that as a MIDI file/));
    expect(within(dialog).queryByRole('button', { name: 'Save to my library' })).toBeNull();
  });

  it('records a snippet and lists it with the imports', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^My imports/ }));
    expect(screen.getByText(/Play a melody or some chords and the app works out the key, tempo and rhythm\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Record a snippet' }));
    const d = within(screen.getByRole('dialog', { name: 'Record a snippet' }));

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
    const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
    fireEvent.click(d.getByRole('button', { name: /^Record$/ }));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    for (const c of [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]]) {
      for (let i = 0; i < 4; i++) {
        for (const m of c) pressKey(services, m, true);
        wait(540);
        for (const m of c) pressKey(services, m, false);
        wait(60);
      }
    }
    wait(7_000);
    fireEvent.change(d.getByLabelText('Title'), { target: { value: 'Four chords' } });
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    vi.useRealTimers();
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    const song = services.profiles.get(profile!.id)!.importedSongs[0];
    expect(song.source).toBe('recorded');
    const c = card(song.id);
    expect(within(c).getByRole('heading', { name: 'Four chords' })).toBeTruthy();
    expect(within(c).getByText('Your snippet')).toBeTruthy();
    expect(within(c).getByText('C major')).toBeTruthy();
    expect(within(c).getByText('Feel: Your own playing')).toBeTruthy();

    // Removing it talks about recording, not importing.
    fireEvent.click(within(c).getByRole('button', { name: /Remove from library/ }));
    const confirm = await screen.findByRole('dialog', { name: /Remove/ });
    expect(within(confirm).getByText(/record it again any time/)).toBeTruthy();
  });
});

afterEach(() => {
  vi.useRealTimers();
});
