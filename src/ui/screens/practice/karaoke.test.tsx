// @vitest-environment jsdom
/**
 * Practice's karaoke line, with FIXTURE words (numbered syllables, never real song words) put on one
 * carol and one Swedish song through the lyrics data modules.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findSong } from '../../../core/curriculum';
import { karaokeAt, lyricLayout } from '../../../core/lyrics';
import { arrange, playerNotes } from '../../../core/patterns';
import type { BackingHandle } from '../../../audio/audioEngine';
import { createTestServices, playChord, renderWithApp, settle } from '../../testUtils';
import { LibraryScreen } from '../LibraryScreen';
import { LISTEN_TUNE_NOTE, LISTEN_WORDS_NOTE } from '../library/SongCard';
import { PracticeScreen } from '../PracticeScreen';

/** `n` numbered syllables (`<tag>0 <tag>1 …`), a line break every 8. Test words only. */
async function fixtureVerses(id: string, tags: string[]): Promise<string[]> {
  const { parseTune, CAROL_TUNES } = await vi.importActual<typeof import('../../../core/carolTunes')>('../../../core/carolTunes');
  const { JULSANG_TUNES } = await vi.importActual<typeof import('../../../core/julsangerTunes')>('../../../core/julsangerTunes');
  const tune = CAROL_TUNES[id] ?? JULSANG_TUNES[id];
  const n = parseTune(tune, 4).notes.length;
  return tags.map((tag) => {
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      if (i > 0 && i % 8 === 0) out.push('/');
      out.push(`${tag}${i}`);
    }
    return out.join(' ');
  });
}

vi.mock('../../../core/lyrics/carolLyrics', async () => ({
  CAROL_LYRICS: { 'carol-jolly-old': { credit: 'Words: Test Fixture (1870)', verses: await fixtureVerses('carol-jolly-old', ['ja', 'jb']) } },
}));
vi.mock('../../../core/lyrics/julsangerLyrics', async () => ({
  JULSANG_LYRICS: { 'jul-staffan': { credit: 'Words: Testförfattare (1890)', verses: await fixtureVerses('jul-staffan', ['sa', 'sb']) } },
}));

const CAROL = 'carol-jolly-old'; // 4/4, no pickup, three passes of 16 bars, 2 fixture verses
const SWEDISH = 'jul-staffan'; // 4/4, four passes, 2 fixture verses

let clockOffset = 0;
function useFakeClock(): void {
  clockOffset = 0;
  const real = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => real() + clockOffset);
}
afterEach(() => { vi.restoreAllMocks(); });

const words = () => screen.queryByRole('region', { name: 'Words' });
const now = (): string | null => words()?.querySelector('.pr-syl-now')?.textContent ?? null;
const sung = (): string[] => [...(words()?.querySelectorAll('.pr-syl-sung') ?? [])].map((e) => e.textContent ?? '');
const line = (): string => words()?.querySelector('.pr-words-line')?.textContent ?? '';

describe('Practice: the karaoke line', () => {
  it('a carol with words: the first line above the chords before Start, nothing lit, the next line below, the credit with the notes', async () => {
    renderWithApp(<PracticeScreen songId={CAROL} />);
    await settle();
    const region = words()!;
    expect(region).toBeTruthy();
    expect(region.getAttribute('aria-live')).toBeNull();
    expect(region.querySelector('[aria-live]')).toBeNull();
    expect(line()).toBe('ja0 ja1 ja2 ja3 ja4 ja5 ja6 ja7');
    expect(now()).toBeNull();
    expect(sung()).toEqual([]);
    expect(within(region).getByText('ja8 ja9 ja10 ja11 ja12 ja13 ja14 ja15')).toBeTruthy();
    expect(within(region).getByText('Verse 1 of 2')).toBeTruthy();
    // Above the chord strip.
    const strip = within(region.closest('.pr-stage') as HTMLElement).getByRole('list', { name: /^Chords of the loop/ });
    expect(region.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The credit where the song's notes are, and the notes tell the truth about the words.
    expect(screen.getByText('Words: Test Fixture (1870)')).toBeTruthy();
    expect(screen.getByText(/with the words on screen to sing/)).toBeTruthy();
    expect(screen.queryByText(/\(no words\)/)).toBeNull();
  });

  it('a Swedish song with words: in Swedish, its verses counted', async () => {
    renderWithApp(<PracticeScreen songId={SWEDISH} />);
    await settle();
    const region = words()!;
    // The words are Swedish; the region's name and the verse count stay in the page's language (English).
    expect(region.getAttribute('lang')).toBeNull();
    expect(region.closest('[lang]')?.getAttribute('lang') ?? 'en').not.toBe('sv');
    expect(region.querySelector('.pr-words-line')!.getAttribute('lang')).toBe('sv');
    expect(region.querySelector('.pr-words-next')!.getAttribute('lang')).toBe('sv');
    expect(line()).toBe('sa0 sa1 sa2 sa3 sa4 sa5 sa6 sa7');
    const verse = within(region).getByText('Verse 1 of 2');
    expect(verse.closest('[lang]')?.getAttribute('lang') ?? 'en').not.toBe('sv');
    expect(screen.getByText('Words: Testförfattare (1890)')).toBeTruthy();
  });

  it('no line (and no Words switch) for a song without words', async () => {
    renderWithApp(<PracticeScreen songId="carol-deck-halls" />);
    await settle();
    expect(words()).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Words' })).toBeNull();
    renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    expect(words()).toBeNull();
  });

  it('play-along: the highlight follows the song beat (the backing clock), through the count-in and on into the next verse', async () => {
    const services = createTestServices();
    const startBacking = vi.spyOn(services.audio, 'startBacking');
    renderWithApp(<PracticeScreen songId={CAROL} />, { services });
    await settle();
    useFakeClock();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    const backing = startBacking.mock.results[0].value as BackingHandle;
    /** Move the clock to song beat `b` of the first time through (the count-in is negative). */
    const toBeat = (b: number) => { clockOffset += backing.beatToPerfMs(b) - performance.now(); };

    // The count-in: no pickup in this carol, so nothing is lit yet.
    expect(backing.currentBeat()).toBeLessThan(0);
    expect(now()).toBeNull();
    expect(line()).toBe('ja0 ja1 ja2 ja3 ja4 ja5 ja6 ja7');

    toBeat(0.2);
    await waitFor(() => expect(now()).toBe('ja0'));
    toBeat(5.5); // bar 2: E5 E5 E5 E5 | D5 D5 D5:2 → the 6th note
    await waitFor(() => expect(now()).toBe('ja5'));
    expect(sung()).toEqual(['ja0', 'ja1', 'ja2', 'ja3', 'ja4']);
    toBeat(9.2); // bar 3, 2nd note: the 2nd line
    await waitFor(() => expect(now()).toBe('ja8'));
    expect(line()).toMatch(/^ja8 ja9/);
    // Once round the chart (three passes: verses 1, 2, 1) the loop carries on with verse 2, not verse 1 again.
    const chart = findSong(CAROL)!.chart.totalBeats;
    expect(chart / 64).toBe(3);
    const msPerBeat = backing.beatToPerfMs(chart - 0.5) - backing.beatToPerfMs(chart - 1.5);
    clockOffset += backing.beatToPerfMs(chart - 0.5) - performance.now() + 0.7 * msPerBeat;
    await waitFor(() => expect(now()).toBe('jb0'));
    expect(within(words()!).getByText('Verse 2 of 2')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    // Stopped (the summary, then Again): back to the first line, nothing lit.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    expect(now()).toBeNull();
    expect(line()).toBe('ja0 ja1 ja2 ja3 ja4 ja5 ja6 ja7');
  });

  it('wait mode: the line moves with the step the learner is on', async () => {
    const { services } = renderWithApp(<PracticeScreen songId={CAROL} />);
    await settle();
    expect(screen.getByRole('button', { name: 'Wait for me' }).getAttribute('aria-pressed')).toBe('true');
    const song = findSong(CAROL)!;
    const arr = arrange(song.chart, song.defaultStyleId);
    const layout = lyricLayout(song)!;
    const expectedAt = (stepIdx: number) => karaokeAt(layout, arr.steps[stepIdx].startBeat).line.find((s) => s.state === 'now')?.text ?? null;
    const midis = (i: number) => [...new Set(playerNotes(arr.steps[i], 'both').map((n) => n.midi))];

    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(now()).toBe(expectedAt(0));
    const seen = new Set<string | null>([now()]);
    for (let i = 0; i < 6; i++) {
      playChord(services, midis(i));
      expect(now()).toBe(expectedAt(i + 1));
      seen.add(now());
    }
    expect(seen.size).toBeGreaterThan(2); // it really moved
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('Listen first: the line follows the playback', async () => {
    renderWithApp(<PracticeScreen songId={CAROL} />);
    await settle();
    useFakeClock();
    fireEvent.click(screen.getByRole('button', { name: /Listen first/ }));
    expect(screen.getByRole('button', { name: 'Stop listening' })).toBeTruthy();
    clockOffset += 50 + 1.5 * (60000 / (findSong(CAROL)!.chart.bpm * 0.5)); // ≥ 1.5 beats at any tempo ≥ 50%
    await waitFor(() => expect(now()).not.toBeNull());
    expect(sung().length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }));
  });

  it('the Words switch hides the line, and the choice is remembered for the profile', async () => {
    const services = createTestServices();
    const { profile, unmount } = renderWithApp(<PracticeScreen songId={CAROL} />, { services });
    await settle();
    const sw = screen.getByRole('switch', { name: 'Words' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    await settle();
    expect(words()).toBeNull();
    expect(screen.getByRole('switch', { name: 'Words' }).getAttribute('aria-checked')).toBe('false');
    expect(services.profiles.get(profile!.id)!.settings.showWords).toBe(false);
    // The singer is a separate switch (Band & singer): the hummed tune is still there.
    expect(screen.getByRole('switch', { name: 'Singer' })).toBeTruthy();
    unmount();

    // Another visit, another song with words: still off.
    renderWithApp(<PracticeScreen songId={SWEDISH} />, { services, withProfile: false });
    await settle();
    expect(words()).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Words' }));
    await settle();
    expect(words()).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.settings.showWords).toBe(true);
  });

  it('a remix on another bar length rests the tune, and the words with it (the switch says why)', async () => {
    renderWithApp(<PracticeScreen songId={CAROL} styleId="waltz" />);
    await settle();
    expect(words()).toBeNull();
    expect(screen.getByText(/The words follow the tune, which rests in this feel/)).toBeTruthy();
  });

  it('lit keys are untouched: only the keys to press are lit, steady', async () => {
    const { container } = renderWithApp(<PracticeScreen songId={CAROL} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(container.querySelectorAll('.pk-next')).toHaveLength(0);
    expect(container.querySelectorAll('.pk-flash')).toHaveLength(0);
    expect(container.querySelectorAll('.pr-keyboard .pk-now').length).toBeGreaterThan(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });
});

describe('Library: the words', () => {
  it("a song with words shows who wrote them on its card; the groups' intros tell the truth", async () => {
    renderWithApp(<LibraryScreen />);
    await settle();
    const card = (id: string) => document.querySelector<HTMLElement>(`[data-song-id="${id}"]`)!;
    expect(within(card(CAROL)).getByText('Words: Test Fixture (1870)')).toBeTruthy();
    expect(within(card(SWEDISH)).getByText('Words: Testförfattare (1890)')).toBeTruthy();
    expect(card('carol-deck-halls').querySelector('.lib-words-credit')).toBeNull();
    const carols = screen.getByRole('heading', { level: 2, name: 'Christmas carols' }).closest('section')!;
    expect(within(carols).getByText(/the words run along on screen in Practice/)).toBeTruthy();
    expect(carols.querySelector('.lib-panel-intro')!.textContent).not.toMatch(/no words/);
    // Listen hums the tune; the card says where the words are.
    expect(within(card(CAROL)).getByText(LISTEN_WORDS_NOTE)).toBeTruthy();
    expect(within(card('carol-deck-halls')).getByText(LISTEN_TUNE_NOTE)).toBeTruthy();
    const jul = screen.getByRole('heading', { level: 2, name: 'Svenska julsånger' }).closest('section')!;
    expect(within(jul).getByText(/the tune hummed along, and the words on screen in Practice\./)).toBeTruthy();
  });
});

// node:fs without @types/node: import through a variable specifier and type it locally.
interface FsLike { readFileSync(path: string, enc: 'utf8'): string }
const FS_MODULE = 'node:fs';

describe('Practice: the karaoke line CSS', () => {
  async function css(): Promise<string> {
    const fs = (await import(/* @vite-ignore */ FS_MODULE)) as FsLike;
    const here = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));
    return fs.readFileSync(here.replace(/practice\/karaoke\.test\.tsx$/, 'PracticeScreen.css'), 'utf8');
  }
  /** The declarations of every rule whose selector mentions `.pr-words` or `.pr-syl`. */
  function karaokeRules(text: string): string[] {
    return [...text.matchAll(/([^{}]*\.pr-(?:words|syl)[^{}]*)\{([^{}]*)\}/g)].map((m) => `${m[1].trim()} { ${m[2].trim()} }`);
  }

  it('fits a 375px phone: lines wrap, nothing forces a width, nothing scrolls sideways', async () => {
    const text = await css();
    const rules = karaokeRules(text);
    expect(rules.length).toBeGreaterThan(4);
    const all = rules.join('\n');
    expect(all).not.toMatch(/white-space:\s*nowrap/);
    expect(all).not.toMatch(/(?:^|[\s;{])(?:min-)?width:\s*\d{3,}px/);
    expect(all).not.toMatch(/overflow-x:\s*(?:auto|scroll)/);
    expect(rules.find((r) => r.startsWith('.pr-words-line {'))).toMatch(/overflow-wrap:\s*anywhere/);
    expect(rules.find((r) => r.startsWith('.pr-words-next {'))).toMatch(/overflow-wrap:\s*anywhere/);
    // A smaller line on a phone.
    const phone = text.slice(text.indexOf('@media (max-width: 640px)'));
    expect(phone.slice(0, phone.indexOf('\n}'))).toMatch(/\.pr-words-line \{[^}]*font-size/);
  });

  it('the sung syllables read at body size: at least 4.5:1 on the box, light and dark, and not the ink colour', async () => {
    const fs = (await import(/* @vite-ignore */ FS_MODULE)) as FsLike;
    const here = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));
    const tokens = fs.readFileSync(here.replace(/screens\/practice\/karaoke\.test\.tsx$/, 'styles.css'), 'utf8');
    expect(karaokeRules(await css()).find((r) => r.startsWith('.pr-syl-sung {'))).toMatch(/color:\s*var\(--lyric-sung\)/);
    const at = (block: string, name: string): string => block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))![1];
    const lum = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string): number => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    const light = tokens.slice(tokens.indexOf(':root {'));
    const darkAuto = tokens.slice(tokens.indexOf("@media (prefers-color-scheme: dark)"));
    const darkSet = tokens.slice(tokens.indexOf(":root[data-theme='dark']"));
    for (const [name, block] of [['light', light], ['dark (system)', darkAuto], ['dark (chosen)', darkSet]] as const) {
      const sung = at(block, 'lyric-sung');
      expect(ratio(sung, at(block, 'surface')), name).toBeGreaterThanOrEqual(4.5);
      expect(sung.toLowerCase(), name).not.toBe(at(block, 'ink').toLowerCase()); // amber: sung, ink: still to come
    }
  });

  it('light and dark from the theme tokens, and no motion with reduced motion', async () => {
    const text = await css();
    const all = karaokeRules(text).filter((r) => !r.includes('forced-colors')).join('\n');
    // Colours only from the theme's tokens (which switch for dark mode), apart from forced-colours keywords.
    const colours = [...all.matchAll(/(?:color|background|border(?:-left)?):\s*([^;}]+)/g)].map((m) => m[1]);
    for (const c of colours) {
      if (/Highlight|CanvasText/.test(c)) continue;
      expect(c, c).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    }
    expect(all).not.toMatch(/transition:(?!\s*none)/);
    expect(all).not.toMatch(/animation:(?!\s*none)/);
    const reduced = text.slice(text.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced.slice(0, reduced.indexOf('\n}'))).toMatch(/\.pr-words[^{]*\{[^}]*transition:\s*none/);
  });
});
