// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestServices, renderWithApp, settle } from '../../testUtils';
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
    // Widened to a whole octave (C4–C5, eight white keys); the frame is still capped so a key is never a wide block (80px each + 12px frame).
    const pk = r.container.querySelector<HTMLElement>('.pk')!;
    expect(pk.classList.contains('pk-piano')).toBe(true);
    expect(pk.style.maxWidth).toBe('652px');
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

