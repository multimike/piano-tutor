// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestServices, pressKey, renderWithApp, settle } from '../../testUtils';
import { HearButton } from './HearButton';
import { KeyboardDiagram } from './KeyboardDiagram';
import { optionOrder } from './StepQuiz';
import { dayText, onDayText } from './stepViews';
import { fakeLights } from './testCourse';
import { useSteadyLights } from './useSteadyLights';

afterEach(() => { vi.restoreAllMocks(); });

function Lit({ keys }: { keys: number[] }) {
  useSteadyLights(keys);
  return null;
}

describe('lesson components', () => {
  it('KeyboardDiagram marks keys on the static colour layer only and never touches the lit keys', async () => {
    const diagram = { from: 'C4', to: 'C5', keys: [{ note: 'C4', label: '1' }, { note: 'E4', label: '3' }] };
    const r = renderWithApp(<KeyboardDiagram diagram={diagram} held={[]} />);
    await settle();
    const lights = fakeLights();
    r.services.lights = lights.driver;
    r.rerender(<KeyboardDiagram diagram={{ ...diagram }} held={[60]} />);
    const marked = [...r.container.querySelectorAll('.pk-colour')].map(el => Number((el as HTMLElement).dataset.midi));
    expect(marked.sort()).toEqual([60, 64]);
    expect(r.container.querySelectorAll('.pk-now, .pk-next, .pk-flash').length).toBe(0);
    expect(lights.renders).toHaveLength(0);
  });

  it('KeyboardDiagram gives a marked black key both names and keeps piano proportions', async () => {
    // The "two names for one key" picture: each black key shows its sharp AND flat name; a chip that just
    // repeats one of them is dropped, a different chip (a half-step count) stays.
    const diagram = { from: 'C4', to: 'E4', keys: [{ note: 'C#4', label: 'C♯' }, { note: 'D#4', label: '1' }] };
    const r = renderWithApp(<KeyboardDiagram diagram={diagram} held={[]} />);
    await settle();
    const key = (m: number) => r.container.querySelector<HTMLElement>(`.pk-key[data-midi="${m}"]`)!;
    expect(key(61).querySelector('.pk-label')!.textContent).toBe('C♯\nD♭');
    expect(key(61).querySelector('.pk-anno')).toBeNull();
    expect(key(63).querySelector('.pk-label')!.textContent).toBe('D♯\nE♭');
    expect(key(63).querySelector('.pk-anno')!.textContent).toBe('1');
    // Three white keys: the frame is capped so a key is never a wide block (80px each + 12px frame).
    const pk = r.container.querySelector<HTMLElement>('.pk')!;
    expect(pk.classList.contains('pk-piano')).toBe(true);
    expect(pk.style.maxWidth).toBe('252px');
  });

  it('useSteadyLights renders now-only frames and clears when empty and on unmount', async () => {
    const services = createTestServices();
    const r = renderWithApp(<Lit keys={[]} />, { services });
    await settle();
    const lights = fakeLights();
    services.lights = lights.driver;
    r.rerender(<Lit keys={[60, 64]} />);
    expect(lights.renders).toHaveLength(1);
    expect(lights.renders[0]).toEqual({ now: [60, 64], next: [], colour: [], safe: [], flash: [] });
    r.rerender(<Lit keys={[60, 64]} />);
    expect(lights.renders).toHaveLength(1);
    r.rerender(<Lit keys={[]} />);
    const clears = lights.clears();
    expect(clears).toBeGreaterThan(0);
    r.unmount();
    expect(lights.clears()).toBeGreaterThan(clears);
    expect(lights.celebrates()).toBe(0);
  });

  it('KeyboardDiagram in a quiz never speaks the answer: hidden letters → hidden key names', async () => {
    const diagram = { from: 'C4', to: 'C5', keys: [{ note: 'E4', label: '?' }], labels: 'none' as const };
    const r = renderWithApp(<KeyboardDiagram diagram={diagram} held={[]} quiz />);
    await settle();
    const key = (m: number) => r.container.querySelector(`.pk-key[data-midi="${m}"]`)!.getAttribute('aria-label');
    expect(key(64)).toBe('White key, marked');
    expect(key(61)).toBe('Black key');
    expect(r.container.textContent).not.toMatch(/E4/);
    // Outside a quiz (a read step) the names help: "E4, marked" — never the jargon "colour note".
    r.rerender(<KeyboardDiagram diagram={diagram} held={[]} />);
    expect(key(64)).toBe('E4, marked');
  });

  it('HearButton plays once at a time (aria-busy) and stops phrases on unmount; never autoplays', async () => {
    const services = createTestServices();
    let finish: () => void = () => undefined;
    const playNotes = vi.spyOn(services.audio, 'playNotes').mockImplementation(() => new Promise<void>(r => { finish = r; }));
    const stop = vi.spyOn(services.audio, 'stopPhrases');
    const r = renderWithApp(<HearButton sound={{ kind: 'notes', notes: ['C4', 'G4'] }} />, { services });
    await settle();
    expect(playNotes).not.toHaveBeenCalled();
    const hear = screen.getByRole('button', { name: /Hear it/ }) as HTMLButtonElement;
    hear.focus();
    fireEvent.click(hear);
    expect(playNotes).toHaveBeenCalledTimes(1);
    const btn = screen.getByRole('button', { name: /Playing/ }) as HTMLButtonElement;
    // aria-disabled (not disabled), so keyboard focus stays on the button while it plays.
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.disabled).toBe(false);
    expect(document.activeElement).toBe(btn);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(btn);
    expect(playNotes).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    expect(screen.getByRole('button', { name: /Hear it/ }).getAttribute('aria-disabled')).toBeNull();
    r.unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('option order is seeded and a permutation', () => {
    expect(optionOrder(4, false, 7)).toEqual([0, 1, 2, 3]);
    const a = optionOrder(5, true, 1234);
    expect(optionOrder(5, true, 1234)).toEqual(a);
    expect([...a].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('day text: today, tomorrow, weekday, then weekday and date', () => {
    expect(dayText('2026-11-15', '2026-11-15')).toBe('today');
    expect(dayText('2026-11-16', '2026-11-15')).toBe('tomorrow');
    expect(dayText('2026-11-19', '2026-11-15')).toBe('Thursday');
    expect(dayText('2026-12-03', '2026-11-15')).toBe('Thursday 3 December');
    expect(onDayText('2026-11-16', '2026-11-15')).toBe('tomorrow');
    expect(onDayText('2026-11-19', '2026-11-15')).toBe('on Thursday');
  });
});

describe('StepRead: the finger-numbers picture', () => {
  it('First Steps "Finger numbers" shows both hands numbered 1–5, and no keyboard', async () => {
    const { StepRead } = await import('./StepRead');
    const { COURSES } = await import('../../../courses/registry');
    const step = COURSES.flatMap(c => c.units).flatMap(u => u.lessons).find(l => l.id === 'fs-fingers')!.steps[0];
    expect(step.kind).toBe('read');
    renderWithApp(<StepRead step={step as import('../../../courses/types').ReadStep} />);
    await settle();
    const pic = screen.getByRole('img', { name: /thumb is 1.*little finger is 5/ });
    expect(pic.querySelectorAll('path.ls-hand')).toHaveLength(2);
    expect([...pic.querySelectorAll('.ls-hand-num-text')].map(t => t.textContent).sort().join('')).toBe('1122334455');
    expect(document.querySelector('.ls-diagram')).toBeNull();
  });
});

describe('livelier lesson steps', () => {
  it('a hook quiz: every answer has its own ▶, and any pick completes the step at full score', async () => {
    const { StepQuiz } = await import('./StepQuiz');
    const onDone = vi.fn();
    renderWithApp(
      <StepQuiz
        source={{ type: 'fixed', spec: {
          question: 'Which one is dark?', options: ['G', 'A minor', 'F'], answer: 1, explain: 'A minor is minor.',
          sound: { kind: 'chords', chords: ['C', 'G', 'Am', 'F'] },
          optionSounds: [{ kind: 'chords', chords: ['C', 'G'] }, { kind: 'chords', chords: ['C', 'Am'] }, { kind: 'chords', chords: ['C', 'F'] }],
          hook: true, shuffle: false,
        } }}
        seedText="t"
        mode="lesson"
        onDone={onDone}
      />,
    );
    await settle();
    for (const o of ['G', 'A minor', 'F']) expect(screen.getByRole('button', { name: `Hear ${o}` })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'G' }));
    expect(onDone).toHaveBeenCalledWith(1, true);
    expect(screen.getByText("Good try — it's “A minor”. A minor is minor.")).toBeTruthy();
    // A hook never marks the pick wrong.
    expect(document.querySelector('.ls-opt.is-wrong')).toBeNull();
  });

  it('the build-the-loop game: tap chords into place, check, fix the ✗ ones, and it scores by tries', async () => {
    const { StepQuiz } = await import('./StepQuiz');
    const onDone = vi.fn();
    const { services } = renderWithApp(
      <StepQuiz
        source={{ type: 'order', order: { question: 'Order?', chords: ['C', 'G', 'Am', 'F'], sound: { kind: 'chords', chords: ['C', 'G', 'Am', 'F'] }, explain: 'I – V – vi – IV.' } }}
        seedText="t"
        mode="lesson"
        onDone={onDone}
      />,
    );
    await settle();
    const play = vi.spyOn(services.audio, 'playNotes');
    const pool = (name: string) => screen.getByRole('list', { name: /Chords to place/ }).querySelector(`button[aria-label^="${name}"]`) as HTMLButtonElement;
    // Wrong first: G C Am F.
    for (const c of ['G', 'C', 'Am', 'F']) fireEvent.click(pool(c));
    expect(play).toHaveBeenCalledTimes(4); // every tap plays its chord
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText(/Nearly — the ✓ ones are in the right place/)).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    // Take out the two ✗ chords: their places empty, the ✓ ones (Am, F) stay put with their marks.
    fireEvent.click(screen.getByRole('button', { name: /^Place 1: G, not here/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Place 2: C, not here/ }));
    expect(screen.getByRole('button', { name: /^Place 3: Am, right/ })).toBeTruthy();
    expect(screen.getByText(/Now fill the gaps/)).toBeTruthy();
    fireEvent.click(pool('C'));
    fireEvent.click(pool('G'));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(onDone).toHaveBeenCalledWith(0.7, false);
    expect(screen.getByText(/Got it — I – V – vi – IV\./)).toBeTruthy();
  });

  it('the build-the-loop game waits for a change before a second Check, and keeps focus when a chord comes out', async () => {
    const { StepQuiz } = await import('./StepQuiz');
    const onDone = vi.fn();
    renderWithApp(
      <StepQuiz
        source={{ type: 'order', order: { question: 'Order?', chords: ['C', 'G', 'Am', 'F'], sound: { kind: 'chords', chords: ['C', 'G', 'Am', 'F'] }, explain: 'I – V – vi – IV.' } }}
        seedText="t"
        mode="lesson"
        onDone={onDone}
      />,
    );
    await settle();
    const pool = (name: string) => screen.getByRole('list', { name: /Chords to place/ }).querySelector(`button[aria-label^="${name}"]`) as HTMLButtonElement;
    for (const c of ['F', 'Am', 'G', 'C']) fireEvent.click(pool(c));
    const check = screen.getByRole('button', { name: 'Check' });
    fireEvent.click(check);
    expect(screen.getByText(/None in place yet/)).toBeTruthy();
    // Pressing Check again with nothing changed does not use up the second go.
    expect(check.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(check);
    expect(onDone).not.toHaveBeenCalled();
    // Taking a chord out moves focus to that chord in the pool.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Place 1: F/ }));
      await new Promise(r => requestAnimationFrame(() => r(undefined)));
    });
    expect(document.activeElement).toBe(pool('F'));
  });

  it('chord chips play on tap, tick as their chord is played, and never light a key', async () => {
    const { StepPlay } = await import('./StepPlay');
    const onDone = vi.fn();
    const r = renderWithApp(
      <StepPlay
        spec={{ prompt: 'Play C then F.', target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'F' }] }, chips: ['C', 'F'], show: 'hint', hints: ['a', 'b'] }}
        mode="lesson"
        onDone={onDone}
      />,
    );
    await settle();
    const lights = fakeLights();
    r.services.lights = lights.driver;
    const play = vi.spyOn(r.services.audio, 'playNotes');
    fireEvent.click(screen.getByRole('button', { name: /^C\. Tap to hear it/ }));
    expect(play).toHaveBeenCalledTimes(1);
    expect(lights.renders).toHaveLength(0);
    expect(r.container.querySelectorAll('.pk-now').length).toBe(0);
    for (const m of [60, 64, 67]) pressKey(r.services, m);
    for (const m of [60, 64, 67]) pressKey(r.services, m, false);
    expect(screen.getByRole('button', { name: /^C — played/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^F\. Tap to hear it/ })).toBeTruthy();
    for (const m of [60, 65, 69]) pressKey(r.services, m);
    for (const m of [60, 65, 69]) pressKey(r.services, m, false);
    expect(screen.getByRole('button', { name: /^F — played/ })).toBeTruthy();
    expect(onDone).toHaveBeenCalled();
  });

  it('stars: finishing ★, one slip still ★★, clean ★★★; practice by accuracy; nothing for a skip', async () => {
    const { starsFor } = await import('../../../courses/model');
    expect([undefined, 0, 0.25, 0.4, 0.5, 0.7, 1].map(s => starsFor(s))).toEqual([0, 0, 1, 1, 1, 2, 3]);
    expect([0.75, 0.84, 0.85, 0.94, 0.95].map(s => starsFor(s, 'practice'))).toEqual([1, 1, 2, 2, 3]);
  });
});
