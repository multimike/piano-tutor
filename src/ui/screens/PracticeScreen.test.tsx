// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { findSong } from '../../core/curriculum';
import { arrange, playerNotes } from '../../core/patterns';
import { chartFromSymbols } from '../../core/theory';
import { playChord, renderWithApp, settle } from '../testUtils';
import { PracticeScreen } from './PracticeScreen';
import { chordLoop, gapText, keyboardRange } from './practice/helpers';

const SONG = 'path-pop-whole-c';

function stepMidis(stepIndex: number): number[] {
  const song = findSong(SONG)!;
  const arr = arrange(song.chart, song.defaultStyleId);
  return [...new Set(playerNotes(arr.steps[stepIndex], 'both').map(n => n.midi))];
}

describe('PracticeScreen', () => {
  it('shows the loop with roman numerals before starting', async () => {
    renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Your first chord loop' })).toBeTruthy();
    expect(screen.getByText('I – V – vi – IV')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Practice mode' })).toBeTruthy();
    expect(screen.getByText(/Original feel/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Listen first/ })).toBeTruthy();
  });

  it('runs a wait-mode session, gives live feedback and saves a summary', async () => {
    const { services, profile } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    // Wait mode is the default for a new song ("Learn the chords").
    expect(screen.getByRole('button', { name: 'Wait for me' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    expect(screen.getByText('How it\'s going')).toBeTruthy();

    // Play the first three chords (C, G, Am in the first path step).
    playChord(services, stepMidis(0));
    expect(screen.getByText('1 of 1 landed')).toBeTruthy();
    playChord(services, stepMidis(1));
    playChord(services, stepMidis(2));
    expect(screen.getByText('3 of 3 landed')).toBeTruthy();
    expect(screen.getAllByText('C→G').length).toBeGreaterThan(0);
    expect(screen.getAllByText('G→Am').length).toBeGreaterThan(0);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    expect(screen.getByText('Chord changes')).toBeTruthy();

    const after = services.profiles.get(profile!.id)!;
    expect(after.sessions).toHaveLength(1);
    expect(after.sessions[0].stats.stepsHit).toBe(3);
    expect(after.sessions[0].recordingId).toBeTruthy();
    // 100% on a path step completes it and offers the next one.
    await waitFor(() => expect(screen.getByRole('button', { name: /Next step:/ })).toBeTruthy());
    expect(services.profiles.get(profile!.id)!.pathCompleted).toContain('pop-whole-c');

    // Again → back to the set-up.
    fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });

  it('flashes the expected keys after a wrong note', async () => {
    const { services, container } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const expected = stepMidis(0);
    const wrong = [61, 63, 66].find(m => !expected.includes(m))!;
    playChord(services, [wrong]);
    const flashed = container.querySelectorAll('.pk-flash');
    expect(flashed.length).toBeGreaterThan(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('does not save when nothing was played', async () => {
    const { services, profile } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.sessions).toHaveLength(0);
  });

  it('starts play-along with a count-in', async () => {
    renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByText('get ready…')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('shows a friendly message for an unknown song', () => {
    renderWithApp(<PracticeScreen songId="nope" />);
    expect(screen.getByText("We couldn't find that song")).toBeTruthy();
  });
});

describe('practice helpers', () => {
  it('finds the repeating chord loop', () => {
    const chart = chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', mode: 'major', beatsPerBar: 4, bpm: 80, repeats: 4 });
    const loop = chordLoop(chart);
    expect(loop.period).toBe(4);
    expect(loop.beats).toBe(16);
    expect(loop.chart.events).toHaveLength(4);
  });

  it('formats gaps per mode', () => {
    expect(gapText(140.4, 'wait')).toBe('140 ms');
    expect(gapText(10, 'playalong')).toBe('right on the beat');
    expect(gapText(80, 'playalong')).toBe('80 ms late');
    expect(gapText(-50, 'playalong')).toBe('50 ms early');
  });

  it('pads the keyboard to at least two octaves', () => {
    const song = findSong(SONG)!;
    const r = keyboardRange(arrange(song.chart, song.defaultStyleId), 21);
    expect(r.hi - r.lo).toBeGreaterThanOrEqual(24);
    expect(r.lo % 12).toBe(0);
  });
});
