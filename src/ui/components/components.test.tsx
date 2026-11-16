// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { GuideFrame } from '../../core/types';
import { chartFromSymbols } from '../../core/theory';
import { STAGE_INFO } from '../../practice/coach';
import { useApp } from '../AppContext';
import { useHeldNotes, useScreenKeys } from '../hooks';
import type { Screen } from '../services';
import { MidiManager } from '../../midi/midiIO';
import { createTestServices, pressKey, renderWithApp, settle } from '../testUtils';
import { AppHeader } from './AppHeader';
import { ChordStrip } from './ChordStrip';
import { EmptyState, Modal, ProgressBar, Segmented, StageBadge, StatTile } from './common';
import { PianoKeyboard } from './PianoKeyboard';
import { Toasts } from './Toasts';

const frame = (p: Partial<GuideFrame>): GuideFrame => ({ now: [], next: [], colour: [], safe: [], flash: [], ...p });
const keyEl = (container: HTMLElement, midi: number) => container.querySelector(`[data-midi="${midi}"]`) as HTMLElement;

describe('PianoKeyboard', () => {
  it('renders the right number of white and black keys', () => {
    const { container, getByRole } = render(<PianoKeyboard lowest={21} highest={108} held={[]} />);
    expect(getByRole('group', { name: 'Piano keyboard' })).toBeTruthy();
    expect(container.querySelectorAll('.pk-white')).toHaveLength(52);
    expect(container.querySelectorAll('.pk-black')).toHaveLength(36);
  });

  it('handles a two-octave range and labels C keys', () => {
    const { container, getByRole } = render(<PianoKeyboard lowest={48} highest={72} held={[]} />);
    expect(container.querySelectorAll('.pk-white')).toHaveLength(15);
    expect(container.querySelectorAll('.pk-black')).toHaveLength(10);
    const labels = [...container.querySelectorAll('.pk-label')].map(l => l.textContent);
    expect(labels).toEqual(['C3', 'C4', 'C5']);
    expect(getByRole('button', { name: 'C4' })).toBeTruthy();
    expect(getByRole('button', { name: 'Db4' })).toBeTruthy();
  });

  it('spells labels in the given key and supports all / lit modes', () => {
    const { container, rerender } = render(<PianoKeyboard lowest={60} highest={71} held={[]} labels="all" />);
    expect([...container.querySelectorAll('.pk-label')].map(l => l.textContent)).toEqual(['C4', 'D', 'E', 'F', 'G', 'A', 'B']);
    rerender(<PianoKeyboard lowest={60} highest={71} held={[]} labels="lit" keyName="E" frame={frame({ now: [66], next: [64] })} />);
    expect([...container.querySelectorAll('.pk-label')].map(l => l.textContent)).toEqual(['E4', 'F#']);
  });

  it('applies light and held classes with priority', () => {
    const f = frame({ now: [60, 64], next: [62], colour: [71], safe: [69, 60], flash: [65] });
    const { container } = render(<PianoKeyboard lowest={60} highest={72} held={[64, 67]} frame={f} annotations={{ 64: '3' }} />);
    expect(keyEl(container, 60).className).toContain('pk-now');
    expect(keyEl(container, 60).className).not.toContain('pk-safe');
    expect(keyEl(container, 62).className).toContain('pk-next');
    expect(keyEl(container, 71).className).toContain('pk-colour');
    expect(keyEl(container, 69).className).toContain('pk-safe');
    expect(keyEl(container, 65).className).toContain('pk-flash');
    expect(keyEl(container, 64).className).toMatch(/pk-now.*pk-held/);
    expect(keyEl(container, 67).className).toContain('pk-held');
    expect(keyEl(container, 67).getAttribute('aria-pressed')).toBe('true');
    expect(keyEl(container, 64).getAttribute('aria-label')).toBe('E4, play now');
    expect(keyEl(container, 64).querySelector('.pk-anno')?.textContent).toBe('3');
  });

  it('does not re-render unchanged keys when the frame changes', () => {
    const { container, rerender } = render(<PianoKeyboard lowest={60} highest={72} held={[]} frame={frame({ now: [60] })} />);
    const untouched = keyEl(container, 70);
    rerender(<PianoKeyboard lowest={60} highest={72} held={[]} frame={frame({ now: [62] })} />);
    expect(keyEl(container, 70)).toBe(untouched);
    expect(keyEl(container, 60).className).not.toContain('pk-now');
    expect(keyEl(container, 62).className).toContain('pk-now');
  });

  it('pointer down/up and glissando call onNote', () => {
    const onNote = vi.fn();
    const { container } = render(<PianoKeyboard lowest={60} highest={72} held={[]} onNote={onNote} />);
    fireEvent.pointerDown(keyEl(container, 60), { pointerId: 1, button: 0 });
    expect(onNote).toHaveBeenLastCalledWith(60, true);
    fireEvent.pointerMove(keyEl(container, 62), { pointerId: 1 });
    expect(onNote.mock.calls).toEqual([[60, true], [60, false], [62, true]]);
    fireEvent.pointerUp(keyEl(container, 62), { pointerId: 1 });
    expect(onNote).toHaveBeenLastCalledWith(62, false);
    // A move without a press does nothing.
    onNote.mockClear();
    fireEvent.pointerMove(keyEl(container, 64), { pointerId: 1 });
    expect(onNote).not.toHaveBeenCalled();
    // Leaving the keyboard releases.
    fireEvent.pointerDown(keyEl(container, 61), { pointerId: 2, button: 0 });
    fireEvent.pointerLeave(container.querySelector('.pk-board') as HTMLElement, { pointerId: 2 });
    expect(onNote.mock.calls).toEqual([[61, true], [61, false]]);
  });

  it('is keyboard operable with a single tab stop', () => {
    const onNote = vi.fn();
    const { container } = render(<PianoKeyboard lowest={48} highest={72} held={[]} onNote={onNote} />);
    const tabbable = container.querySelectorAll('.pk-key[tabindex="0"]');
    expect(tabbable).toHaveLength(1);
    expect((tabbable[0] as HTMLElement).dataset.midi).toBe('60');
    const c4 = keyEl(container, 60);
    c4.focus();
    fireEvent.keyDown(c4, { key: 'Enter' });
    fireEvent.keyUp(c4, { key: 'Enter' });
    expect(onNote.mock.calls).toEqual([[60, true], [60, false]]);
    fireEvent.keyDown(c4, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(keyEl(container, 61));
    expect(keyEl(container, 61).getAttribute('tabindex')).toBe('0');
  });

  it('shimmers on celebrate', () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<PianoKeyboard lowest={60} highest={72} held={[]} frame={frame({})} />);
      rerender(<PianoKeyboard lowest={60} highest={72} held={[]} frame={frame({ celebrate: true })} />);
      expect(container.querySelector('.pk')?.className).toContain('pk-celebrate');
      act(() => { vi.advanceTimersByTime(1500); });
      expect(container.querySelector('.pk')?.className).not.toContain('pk-celebrate');
    } finally {
      vi.useRealTimers();
    }
  });

  it('screen presses reach the app as held notes', () => {
    function Harness() {
      const held = useHeldNotes();
      const play = useScreenKeys();
      return <PianoKeyboard lowest={60} highest={72} held={held} onNote={play} />;
    }
    const { container, services } = renderWithApp(<Harness />);
    fireEvent.pointerDown(keyEl(container, 64), { pointerId: 1, button: 0 });
    expect(keyEl(container, 64).className).toContain('pk-held');
    fireEvent.pointerUp(keyEl(container, 64), { pointerId: 1 });
    expect(keyEl(container, 64).className).not.toContain('pk-held');
    pressKey(services, 67);
    expect(keyEl(container, 67).className).toContain('pk-held');
    pressKey(services, 67, false);
    expect(keyEl(container, 67).className).not.toContain('pk-held');
  });
});

describe('ChordStrip', () => {
  const chart = chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C' });

  it('shows chords, numerals, current and next', () => {
    const { container, getByText } = render(<ChordStrip chart={chart} currentIndex={1} showRoman />);
    const cells = container.querySelectorAll('.cs-cell');
    expect(cells).toHaveLength(4);
    expect(getByText('Am')).toBeTruthy();
    expect(getByText('vi')).toBeTruthy();
    expect(cells[1].className).toContain('cs-current');
    expect(cells[1].getAttribute('aria-current')).toBe('step');
    expect(cells[2].className).toContain('cs-next');
    expect(within(cells[2] as HTMLElement).getByText('up next')).toBeTruthy();
    expect(container.querySelectorAll('.cs-bar-start')).toHaveLength(4);
  });

  it('wraps "next" to the start and highlights a chunk', () => {
    const { container } = render(<ChordStrip chart={chart} currentIndex={3} highlight={[0, 1]} />);
    const cells = container.querySelectorAll('.cs-cell');
    expect(cells[0].className).toContain('cs-next');
    expect(cells[0].className).toContain('cs-hl');
    expect(cells[1].className).toContain('cs-hl');
    expect(container.querySelector('.cs-roman')).toBeNull();
  });

  it('marks bar boundaries for several chords per bar', () => {
    const halfBars = chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', beats: 2 });
    const { container } = render(<ChordStrip chart={halfBars} currentIndex={0} />);
    expect(container.querySelectorAll('.cs-bar-start')).toHaveLength(2);
  });

  it('calls onSelect with the index', () => {
    const onSelect = vi.fn();
    render(<ChordStrip chart={chart} currentIndex={0} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /^Am/ }));
    expect(onSelect).toHaveBeenCalledWith(2);
  });
});

describe('common primitives', () => {
  it('Modal: focuses first button, closes on Escape and backdrop', () => {
    const onClose = vi.fn();
    render(
      <Modal title="Delete profile?" onClose={onClose} footer={<button>Keep it</button>}>
        <p>This can’t be undone.</p>
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete profile?' });
    expect(document.activeElement?.textContent).toBe('Keep it');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    const backdrop = dialog.parentElement as HTMLElement;
    fireEvent.mouseDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('Segmented: aria-pressed and onChange', () => {
    function Harness() {
      const [v, setV] = useState<'wait' | 'playalong'>('wait');
      return <Segmented ariaLabel="Mode" value={v} onChange={setV} options={[{ value: 'wait', label: 'Wait for me' }, { value: 'playalong', label: 'Play along' }]} />;
    }
    render(<Harness />);
    const group = screen.getByRole('group', { name: 'Mode' });
    const along = within(group).getByRole('button', { name: 'Play along' });
    expect(along.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(along);
    expect(along.getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: 'Wait for me' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('Segmented: disabled buttons ignore clicks', () => {
    const onChange = vi.fn();
    render(<Segmented ariaLabel="Hands" value="left" disabled onChange={onChange} options={[{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]} />);
    const right = screen.getByRole('button', { name: 'Right' }) as HTMLButtonElement;
    expect(right.disabled).toBe(true);
    fireEvent.click(right);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ProgressBar clamps and labels', () => {
    render(<ProgressBar value={1.4} label="Path" />);
    const bar = screen.getByRole('progressbar', { name: 'Path' });
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    expect(screen.getByText('100%')).toBeTruthy();
  });

  it('StatTile, StageBadge and EmptyState render', () => {
    render(
      <>
        <StatTile value="4" label="days played this week" trend="up" hint="Any day you play counts" />
        <StageBadge stage="pattern" />
        <StageBadge stage="noLights" short />
        <EmptyState icon="🎵" title="No songs yet" text="Pick one from the library." action={<button>Open library</button>} />
      </>,
    );
    expect(screen.getByText('days played this week')).toBeTruthy();
    expect(screen.getByLabelText('trending up')).toBeTruthy();
    expect(screen.getByText(STAGE_INFO.pattern.title)).toBeTruthy();
    expect(screen.getByText('Lights off').getAttribute('title')).toContain(STAGE_INFO.noLights.goal);
    expect(screen.getByRole('heading', { name: 'No songs yet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open library' })).toBeTruthy();
  });
});

describe('AppHeader + Toasts with renderWithApp', () => {
  it('shows profile, computer-keyboard pill, and navigates', () => {
    function ScreenName() {
      const { screen: s } = useApp();
      return <output data-testid="screen">{s.name}</output>;
    }
    const { profile, getByRole, getByTestId } = renderWithApp(<><AppHeader /><ScreenName /></>, { profileName: 'Robin' });
    expect(profile?.name).toBe('Robin');
    expect(getByTestId('screen').textContent).toBe('home');
    expect(getByRole('button', { name: /Computer keyboard/ })).toBeTruthy();
    const home = getByRole('button', { name: 'Home' });
    expect(home.getAttribute('aria-current')).toBe('page');
    fireEvent.click(getByRole('button', { name: 'Library' }));
    expect(getByTestId('screen').textContent).toBe('library');
    expect(getByRole('button', { name: 'Library' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(getByRole('button', { name: /Robin/ }));
    expect(getByTestId('screen').textContent).toBe('profiles');
  });

  it('has six nav buttons in order (Jam second), and Courses is current on every course screen', () => {
    let nav: ((s: Screen) => void) | null = null;
    function NavProbe() {
      nav = useApp().navigate;
      return null;
    }
    const { getByRole } = renderWithApp(<><AppHeader /><NavProbe /></>);
    const main = getByRole('navigation', { name: 'Main' });
    const buttons = within(main).getAllByRole('button');
    expect(buttons.map(b => b.textContent)).toEqual(['Home', 'Jam', 'Path', 'Courses', 'Library', 'Settings']);
    fireEvent.click(within(main).getByRole('button', { name: 'Courses' }));
    expect(within(main).getByRole('button', { name: 'Courses' }).getAttribute('aria-current')).toBe('page');
    const screens: Screen[] = [
      { name: 'course', courseId: 'first-steps' },
      { name: 'lesson', courseId: 'first-steps', lessonId: 'fs-setup' },
      { name: 'check', courseId: 'first-steps', unitId: 'fs-start' },
      { name: 'recap' },
    ];
    for (const s of screens) {
      act(() => nav!(s));
      expect(within(main).getByRole('button', { name: 'Courses' }).getAttribute('aria-current')).toBe('page');
      expect(within(main).getAllByRole('button').filter(b => b.getAttribute('aria-current'))).toHaveLength(1);
    }
    act(() => nav!({ name: 'jam', progressionId: 'minor-sway' }));
    expect(within(main).getByRole('button', { name: 'Jam' }).getAttribute('aria-current')).toBe('page');
    expect(within(main).getAllByRole('button').filter(b => b.getAttribute('aria-current'))).toHaveLength(1);
    act(() => nav!({ name: 'practice', songId: 'prog-pop-axis' }));
    expect(within(main).getAllByRole('button').filter(b => b.getAttribute('aria-current'))).toHaveLength(0);
  });

  it('while the MIDI permission prompt is open, the pill says so (not "not available")', async () => {
    const nav = navigator as Navigator & { requestMIDIAccess?: unknown };
    Object.defineProperty(nav, 'requestMIDIAccess', { value: () => new Promise(() => undefined), configurable: true });
    try {
      const services = createTestServices();
      services.midi = new MidiManager({ requestMIDIAccess: () => new Promise<MIDIAccess>(() => undefined) });
      const { getByRole } = renderWithApp(<AppHeader />, { services });
      await settle();
      const title = getByRole('button', { name: /Open MIDI settings/ }).getAttribute('title') ?? '';
      expect(title).toMatch(/Waiting for permission/);
      expect(title).not.toMatch(/not available/);
    } finally {
      delete (nav as { requestMIDIAccess?: unknown }).requestMIDIAccess;
    }
  });

  it('renders toasts in a live region', () => {
    function Toaster() {
      const { toast } = useApp();
      return <button onClick={() => toast('Nice — G→Am got 60 ms quicker', 'success')}>toast</button>;
    }
    renderWithApp(<><Toaster /><Toasts /></>);
    fireEvent.click(screen.getByRole('button', { name: 'toast' }));
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(within(region).getByText(/G→Am/).className).toContain('success');
  });

  it('works without a profile', () => {
    const { profile, getByRole } = renderWithApp(<Toasts />, { withProfile: false });
    expect(profile).toBeNull();
    expect(getByRole('status')).toBeTruthy();
  });
});
