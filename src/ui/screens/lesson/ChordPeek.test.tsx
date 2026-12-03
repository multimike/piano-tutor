// @vitest-environment jsdom
/**
 * Tap a chord in the strip to hear it and see its keys: in Practice and in lesson practice steps, only
 * while nothing is playing, in the key of the song, and never on the lights.
 */
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chartFromBars } from '../../../core/chartText';
import type { ChordChart } from '../../../core/types';
import { ChordStrip } from '../../components/ChordStrip';
import { renderWithApp, settle } from '../../testUtils';
import { LessonScreen } from '../LessonScreen';
import { PracticeScreen } from '../PracticeScreen';
import { useStripPeek } from './ChordPeek';
import { fakeLights } from './testCourse';

afterEach(() => { vi.restoreAllMocks(); });

const peekKeys = (root: ParentNode) =>
  [...root.querySelectorAll('.cpk .pk-colour')].map(el => Number((el as HTMLElement).dataset.midi)).sort((a, b) => a - b);

function Harness({ chart, enabled }: { chart: ChordChart; enabled: boolean }): JSX.Element {
  const peek = useStripPeek(chart, enabled);
  return (
    <>
      <ChordStrip chart={chart} currentIndex={-1} onSelect={peek.onSelect} selected={peek.selected} selectHint={peek.selectHint} />
      {peek.panel}
    </>
  );
}

describe('useStripPeek', () => {
  const inF = chartFromBars('F | Bb | C7 | F', { key: 'F', beatsPerBar: 4, bpm: 90 });

  it('shows the chord from its root up, spelled in the song key (Bb in F), and closes', async () => {
    renderWithApp(<Harness chart={inF} enabled />);
    await settle();
    expect(screen.getByText('Tap a chord to hear it and see its keys.')).toBeTruthy();
    const strip = screen.getByRole('list', { name: 'Chord chart — choose a chord to hear it and see its keys' });
    const bb = within(strip).getByRole('button', { name: /^Bb/ });
    expect(bb.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(bb);
    expect(bb.getAttribute('aria-pressed')).toBe('true');
    const card = screen.getByRole('group', { name: 'Bb: its keys' });
    expect(peekKeys(card)).toEqual([70, 74, 77]);
    expect(card.textContent).toMatch(/Bb · D · F/);
    // Another chord swaps the picture without moving the keyboard.
    const range = () => [...card.querySelectorAll('[data-midi]')].map(el => Number((el as HTMLElement).dataset.midi));
    const before = range();
    fireEvent.click(within(strip).getByRole('button', { name: /^C7/ }));
    const c7 = screen.getByRole('group', { name: 'C7: its keys' });
    expect(peekKeys(c7)).toEqual([60, 64, 67, 70]);
    expect(range()).toEqual(before);
    fireEvent.click(screen.getByRole('button', { name: 'Close C7' }));
    expect(screen.queryByRole('group', { name: /its keys/ })).toBeNull();
    // Focus goes back to the chord that was open.
    expect(document.activeElement).toBe(within(strip).getByRole('button', { name: /^C7/ }));
    expect(screen.getByText('Tap a chord to hear it and see its keys.')).toBeTruthy();
  });

  it('is off while a take runs: plain strip, no panel, and a picked chord is closed', async () => {
    const r = renderWithApp(<Harness chart={inF} enabled />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^Bb/ }));
    expect(screen.getByRole('group', { name: 'Bb: its keys' })).toBeTruthy();
    r.rerender(<Harness chart={inF} enabled={false} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByRole('list', { name: 'Chord chart' })).toBeTruthy();
    expect(screen.queryByText(/Tap a chord/)).toBeNull();
    expect(r.container.querySelector('.cpk')).toBeNull();
    // Back between takes, nothing is picked any more.
    r.rerender(<Harness chart={inF} enabled />);
    expect(screen.getByText('Tap a chord to hear it and see its keys.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Bb/ }).getAttribute('aria-pressed')).toBe('false');
  });
});

describe('Practice: tap a chord in the strip', () => {
  it('between takes a tap plays the chord and shows its keys; nothing lights; Start closes it', async () => {
    const r = renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    const lights = fakeLights();
    r.services.lights = lights.driver;
    const play = vi.spyOn(r.services.audio, 'playNotes');
    const strip = screen.getByRole('list', { name: /^Chords of the loop — choose a chord/ });
    fireEvent.click(within(strip).getAllByRole('button', { name: /^G/ })[0]);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play.mock.calls[0][2]).toBeUndefined(); // no Transpose: the written pitch
    expect(peekKeys(r.container)).toEqual([67, 71, 74]);
    expect(lights.renders).toHaveLength(0);
    // "Hear it" plays it again.
    fireEvent.click(screen.getByRole('button', { name: /Hear it again/ }));
    expect(play).toHaveBeenCalledTimes(2);

    // Start stops the tapped chord before the take begins.
    const stopPhrases = vi.spyOn(r.services.audio, 'stopPhrases');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(stopPhrases).toHaveBeenCalled();
    await settle();
    expect(r.container.querySelector('.cpk')).toBeNull();
    expect(within(screen.getByRole('list', { name: /Chords of the loop/ })).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('Practice with Transpose', () => {
  it('a tapped chord shows the keys to press and sounds moved, like the band', async () => {
    const r = renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    fireEvent.click(within(r.container).getByRole('button', { name: /Transpose up/i }));
    await settle();
    const play = vi.spyOn(r.services.audio, 'playNotes');
    const strip = within(r.container).getByRole('list', { name: /^Chords of the loop — choose/ });
    fireEvent.click(within(strip).getAllByRole('button', { name: /^G/ })[0]);
    expect(peekKeys(r.container)).toEqual([67, 71, 74]);
    expect(play.mock.calls[0][2]).toEqual({ transpose: 1 });
  });
});

describe('Lesson practice step: tap a chord in the strip', () => {
  it('before Start the strip chords can be heard and seen', async () => {
    const r = renderWithApp(<LessonScreen courseId="first-steps" lessonId="fs-steady-beat" stepId="pr1" />);
    await settle();
    const strip = screen.getByRole('list', { name: /^Chords of the loop/ });
    fireEvent.click(within(strip).getAllByRole('button', { name: /^F/ })[0]);
    expect(peekKeys(r.container)).toEqual([65, 69, 72]);
  });
});
