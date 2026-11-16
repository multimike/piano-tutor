// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestServices, pressKey, readFixture, renderWithApp, settle } from '../testUtils';
import { LibraryScreen } from './LibraryScreen';
import { chordPreview, titleFromFileName } from './library/libraryUtils';
import { LISTEN_WORDS_NOTE } from './library/SongCard';
import { BUILTIN_SONGS } from '../../core/curriculum';
import { CHRISTMAS_SONGS } from '../../core/carols';
import { SWEDISH_CHRISTMAS_SONGS } from '../../core/julsanger';
import { ALL_PROGRESSIONS, PROGRESSIONS } from '../../core/curriculum';
import { MORE_PROGRESSIONS, PROGRESSION_GROUPS } from '../../core/progressionLibrary';
import { useApp } from '../AppContext';

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as unknown;
function progCard(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-progression-id="${id}"]`);
  if (!el) throw new Error(`no progression card for ${id}`);
  return el;
}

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
    expect(within(c).getByText('Ballad pulse')).toBeTruthy();
    // Built-in cards carry no "Song" chip: every card is a song.
    expect(within(c).queryByText('Song')).toBeNull();

    const activeBtn = () => within(card('someone-you-loved-chords')).getByRole('button', { name: /^Active/ });
    expect(activeBtn().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(activeBtn());
    await settle();
    expect(services.profiles.get(profile!.id)?.activeSongIds).toContain('someone-you-loved-chords');
    expect(activeBtn().getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(activeBtn());
    await settle();
    expect(services.profiles.get(profile!.id)?.activeSongIds).not.toContain('someone-you-loved-chords');
  });

  it('shows a friendly toast when 3 songs are already active', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    services.profiles.setActiveSongs(profile!.id, ['prog-pop-axis', 'prog-sad-axis', 'prog-lift']);
    await settle();
    fireEvent.click(within(card('someone-you-loved-chords')).getByRole('button', { name: /^Active/ }));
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
    expect(within(c).getByText('Your MIDI part')).toBeTruthy();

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
    expect(within(c).getByText('Your own playing')).toBeTruthy();

    // Removing it talks about recording, not importing.
    fireEvent.click(within(c).getByRole('button', { name: /Remove from library/ }));
    const confirm = await screen.findByRole('dialog', { name: /Remove/ });
    expect(within(confirm).getByText(/record it again any time/)).toBeTruthy();
  });
});

describe('LibraryScreen Christmas carols', () => {
  const songCards = (root: ParentNode = document) =>
    [...root.querySelectorAll<HTMLElement>('[data-song-id]')].map(el => el.dataset.songId!);
  const carolIds = CHRISTMAS_SONGS.map(s => s.id);
  const julIds = SWEDISH_CHRISTMAS_SONGS.map(s => s.id);
  const christmasIds = [...carolIds, ...julIds];
  const atDate = (iso: string) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${iso}T12:00:00`));
  };

  it('shows regular songs first, then a "Christmas carols" group, then "Svenska julsånger", by default', async () => {
    atDate('2026-07-01');
    renderWithApp(<LibraryScreen />);
    await settle();
    const filter = screen.getByRole('group', { name: 'Show songs' });
    expect(within(filter).getByRole('button', { name: 'All songs' }).getAttribute('aria-pressed')).toBe('true');
    const ids = songCards();
    expect(ids).toContain('someone-you-loved-chords');
    expect(ids).toEqual(expect.arrayContaining(christmasIds));
    // Every Christmas song comes after every regular song: the carols, then the Swedish songs.
    const firstCarol = ids.findIndex(id => carolIds.includes(id));
    expect(ids.slice(firstCarol)).toEqual(christmasIds);
    const group = screen.getByRole('heading', { level: 2, name: 'Christmas carols' }).closest('section')!;
    expect(songCards(group).sort()).toEqual([...carolIds].sort());
    const jul = screen.getByRole('heading', { level: 2, name: 'Svenska julsånger' });
    expect(jul.getAttribute('lang')).toBe('sv');
    const julGroup = jul.closest('section')!;
    expect(songCards(julGroup)).toEqual(julIds);
    expect(within(julGroup).getByText(/Swedish Christmas songs — dance round the tree/)).toBeTruthy();
    expect(within(julGroup).getByRole('heading', { level: 3, name: 'Räven raskar över isen' })).toBeTruthy();
  });

  it('a Swedish song card: its Swedish title, the tune\'s author, Christmas and 3/4 chips, a Listen with the tune (the words in Practice)', async () => {
    atDate('2026-07-01');
    renderWithApp(<LibraryScreen />);
    await settle();
    const tomte = card('jul-hej-tomtegubbar');
    expect(within(tomte).getByRole('heading', { level: 3, name: 'Hej tomtegubbar' })).toBeTruthy();
    expect(within(tomte).getByRole('heading', { level: 3 }).getAttribute('lang')).toBe('sv');
    expect(within(tomte).getByText('Traditionell').getAttribute('lang')).toBe('sv');
    expect(within(tomte).getByText('Traditionell')).toBeTruthy();
    expect(within(tomte).getByText('Christmas')).toBeTruthy();
    expect(within(tomte).getByText('3/4')).toBeTruthy();
    expect(within(tomte).getByText(LISTEN_WORDS_NOTE)).toBeTruthy();
    expect(within(tomte).getByText('Words: traditional')).toBeTruthy();
    const staffan = card('jul-staffan');
    expect(within(staffan).getByText('A minor')).toBeTruthy();
    expect(within(card('jul-glans-over-sjo')).getByText('Alice Tegnér')).toBeTruthy();
  });

  it('the Christmas filter shows only the carols and the Swedish Christmas songs', async () => {
    atDate('2026-07-01');
    renderWithApp(<LibraryScreen />);
    await settle();
    fireEvent.click(within(screen.getByRole('group', { name: 'Show songs' })).getByRole('button', { name: 'Christmas' }));
    await settle();
    expect(songCards()).toEqual(christmasIds);
    expect(screen.getByRole('heading', { level: 2, name: 'Svenska julsånger' })).toBeTruthy();
    expect(screen.queryByText('Got the real piano part?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All songs' }));
    await settle();
    expect(songCards()).toContain('someone-you-loved-chords');
  });

  it('marks carols with a Christmas chip, and 3/4 carols with a 3/4 chip', async () => {
    atDate('2026-07-01');
    renderWithApp(<LibraryScreen />);
    await settle();
    const silent = card('carol-silent-night');
    expect(within(silent).getByText('Christmas')).toBeTruthy();
    expect(within(silent).getByText('3/4')).toBeTruthy();
    const jingle = card('carol-jingle-bells');
    expect(within(jingle).getByText('Christmas')).toBeTruthy();
    expect(within(jingle).queryByText('3/4')).toBeNull();
    expect(within(card('someone-you-loved-chords')).queryByText('Christmas')).toBeNull();
  });

  it('shows the carol-season banner in season, and its button filters to carols', async () => {
    atDate('2026-11-20');
    renderWithApp(<LibraryScreen />);
    await settle();
    expect(screen.getByText(`It's carol season — ${carolIds.length} carols and ${julIds.length} Swedish Christmas songs to accompany.`)).toBeTruthy();
    expect(screen.getByText("It's carol season — 7 carols and 10 Swedish Christmas songs to accompany.")).toBeTruthy();
    // The default filter never depends on the date.
    expect(screen.getByRole('button', { name: 'All songs' }).getAttribute('aria-pressed')).toBe('true');
    const banner = screen.getByRole('button', { name: 'Show Christmas songs' });
    banner.focus();
    fireEvent.click(banner);
    await settle();
    expect(songCards()).toEqual(christmasIds);
    expect(screen.getByRole('button', { name: 'Christmas' }).getAttribute('aria-pressed')).toBe('true');
    // The banner went away with its button: focus lands on the "Christmas" choice, not <body>.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Christmas' }));
  });

  it('shows the banner across the year end and hides it out of season', async () => {
    atDate('2027-01-06');
    const first = renderWithApp(<LibraryScreen />);
    await settle();
    expect(screen.getByText(/It's carol season/)).toBeTruthy();
    first.unmount();

    atDate('2026-11-14');
    renderWithApp(<LibraryScreen />);
    await settle();
    expect(screen.queryByText(/It's carol season/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show Christmas songs' })).toBeNull();
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('LibraryScreen: Progressions tab and Jam', () => {
  it('renders all 36 progressions across the 6 groups, in group order', async () => {
    renderWithApp(<LibraryScreen />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Progressions' }));
    expect(ALL_PROGRESSIONS).toHaveLength(36);
    expect(screen.getByText(/The loops behind thousands of songs — 36 progressions\. Pick one and jam with any pattern in any key\./)).toBeTruthy();

    const groups = [...document.querySelectorAll<HTMLElement>('.lib-prog-group')];
    expect(groups.map(g => g.dataset.group)).toEqual(PROGRESSION_GROUPS.map(g => g.id));
    for (const g of PROGRESSION_GROUPS) {
      expect(screen.getByRole('heading', { level: 3, name: g.title })).toBeTruthy();
      expect(screen.getByText(g.blurb)).toBeTruthy();
    }
    // 10 path progressions keep their SongCard; the 26 library ones get a ProgressionCard.
    const pathCards = document.querySelectorAll('.lib-prog-group [data-song-id^="prog-"]');
    const libCards = document.querySelectorAll('.lib-prog-group [data-progression-id]');
    expect(pathCards).toHaveLength(PROGRESSIONS.length);
    expect(libCards).toHaveLength(MORE_PROGRESSIONS.length);
    expect(pathCards.length + libCards.length).toBe(36);
    // Every card has a "Jam with it" button.
    expect(screen.getAllByRole('button', { name: /^Jam with it/ })).toHaveLength(36);
    // The vamps come first and hold only library progressions.
    expect([...groups[0].querySelectorAll<HTMLElement>('[data-progression-id]')].map(e => e.dataset.progressionId))
      .toEqual(['vamp-one-four', 'vamp-one-five', 'vamp-minor']);
  });

  it('a library progression card: level, numerals, chords in C or A minor, heard in, and the known badge', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    services.profiles.update(profile!.id, p => ({ ...p, chordsKnown: ['C', 'G', 'Am', 'F'] }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Progressions' }));
    const flip = progCard('four-flip');
    expect(within(flip).getByRole('heading', { level: 3, name: 'The Flip' })).toBeTruthy();
    expect(within(flip).getByText('Easy')).toBeTruthy();
    expect(within(flip).getByText('I – IV – vi – V')).toBeTruthy();
    expect(within(flip).getByText('In C: C – F – Am – G')).toBeTruthy();
    expect(within(flip).getByText('Heard in: pop and pop-punk choruses')).toBeTruthy();
    expect(within(flip).getByText('You know these chords ✓')).toBeTruthy();
    expect(within(flip).getByText('in C')).toBeTruthy();

    const minor = progCard('minor-cadence');
    expect(within(minor).getByText('In A minor: Am – Dm – E – Am')).toBeTruthy();
    expect(within(minor).queryByText('You know these chords ✓')).toBeNull();
    expect(within(progCard('minor-251')).getByText('Hard')).toBeTruthy();
    expect(within(progCard('jazz-turnaround')).getByText('Medium')).toBeTruthy();

    // The known count covers path (home key) and library (any key) progressions, out of 36.
    expect(screen.getByText(/You already know the chords for/).textContent).toMatch(/for \d+ of 36\./);
  });

  it('lists the first three keys you know a library progression in', async () => {
    const { services, profile } = renderWithApp(<LibraryScreen />);
    // C, F, G, D, A, E majors: I–V vamp is playable in C, F, G, D and A.
    services.profiles.update(profile!.id, p => ({ ...p, chordsKnown: ['C', 'F', 'G', 'D', 'A', 'E'] }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Progressions' }));
    expect(within(progCard('vamp-one-five')).getByText('in C, D, F')).toBeTruthy();
    // Minor keys use the chip label (Em, not E).
    services.profiles.update(profile!.id, p => ({ ...p, chordsKnown: ['Em', 'Am', 'Bm'] }));
    await settle();
    expect(within(progCard('vamp-minor')).getByText('in Em, Bm')).toBeTruthy();
  });

  it('"Jam with it" opens Jam on that progression (library and path cards)', async () => {
    const services = createTestServices();
    const resume = vi.spyOn(services.audio, 'resume');
    renderWithApp(<><LibraryScreen /><ScreenProbe /></>, { services });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Progressions' }));
    fireEvent.click(within(progCard('four-flip')).getByRole('button', { name: /^Jam with it/ }));
    expect(current()).toEqual({ name: 'jam', progressionId: 'four-flip' });
    expect(resume).toHaveBeenCalled();
  });

  it('path progression cards keep Practise and gain "Jam with it"', async () => {
    renderWithApp(<><LibraryScreen /><ScreenProbe /></>);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Progressions' }));
    const pop = card('prog-pop-axis');
    expect(within(pop).getByRole('button', { name: /^Practise/ })).toBeTruthy();
    fireEvent.click(within(pop).getByRole('button', { name: /^Jam with it\s*: The Pop Axis$/ }));
    expect(current()).toEqual({ name: 'jam', progressionId: 'pop-axis' });
  });
});
