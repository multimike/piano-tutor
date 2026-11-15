// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '../../courses/recap';
import { localDate } from '../../profile/store';
import { useApp } from '../AppContext';
import { pressKey, renderWithApp, settle } from '../testUtils';
import { fakeLights } from './lesson/testCourse';
import { LessonScreen } from './LessonScreen';

vi.mock('../../courses/registry', async () => (await import('./lesson/testCourse')).mockRegistry());

function ScreenProbe() {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const probe = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}');
const today = () => localDate(new Date());
const keyEl = (midi: number) => document.querySelector(`.pk-key[data-midi="${midi}"]`) as HTMLElement;
const stepHeading = () => screen.getByRole('heading', { level: 2 });

let errors: unknown[][] = [];
beforeEach(() => {
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { errors.push(args); });
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(errors).toEqual([]);
});

function renderLesson(lessonId = 'tc-basics', stepId?: string) {
  return renderWithApp(<><LessonScreen courseId="tc" lessonId={lessonId} stepId={stepId} /><ScreenProbe /></>);
}

describe('LessonScreen', () => {
  it('starts at the first step, writes nothing on mount, and Next saves the place', async () => {
    const { services, profile } = renderLesson();
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Basics' })).toBeTruthy();
    expect(screen.getByText(/Unit 1 · Lesson 1 · Beginner/)).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Step 1 of 4' })).toBeTruthy();
    expect(stepHeading().textContent).toBe('Welcome');
    // A read step is complete at once.
    const next = screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    expect(screen.queryByRole('button', { name: 'Skip for now' })).toBeNull();
    // Nothing written on mount.
    const before = services.profiles.get(profile!.id)!;
    expect(before.courses).toEqual({});
    expect(before.lessons).toEqual({});

    fireEvent.click(next);
    expect(stepHeading().textContent).toBe('Play a C chord');
    expect(document.activeElement).toBe(stepHeading());
    const after = services.profiles.get(profile!.id)!;
    expect(after.courses.tc.current).toMatchObject({ lessonId: 'tc-basics', stepId: 'p1', results: {} });
    // Back returns without a write.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(stepHeading().textContent).toBe('Welcome');
  });

  it('a play step completes from computer keys and saves the result; the no-piano hint shows', async () => {
    const { services, profile } = renderLesson('tc-basics', 'p1');
    await settle();
    expect(screen.getByText(/No piano connected — tap the keys, or use A S D F G H J K/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    // Computer keys are judged by pitch class: any octave is fine.
    pressKey(services, 48);
    pressKey(services, 52);
    pressKey(services, 55);
    expect(screen.getByText('That is a C chord.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
    const p = services.profiles.get(profile!.id)!;
    expect(p.courses.tc.current).toMatchObject({ lessonId: 'tc-basics', stepId: 'p1', results: { p1: 1 } });
  });

  it('an on-screen chord clicked one key at a time completes', async () => {
    const { services, profile } = renderLesson('tc-basics', 'p1');
    await settle();
    for (const m of [60, 64, 67]) {
      act(() => { fireEvent.pointerDown(keyEl(m), { pointerId: 1, button: 0 }); });
      act(() => { fireEvent.pointerUp(keyEl(m), { pointerId: 1 }); });
    }
    expect(screen.getByText('That is a C chord.')).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.courses.tc.current?.results.p1).toBe(1);
  });

  it('the hint ladder lights only the answer keys (steady, now only) after three misses', async () => {
    const { services, profile, unmount } = renderLesson('tc-basics', 'p1');
    await settle();
    const lights = fakeLights();
    services.lights = lights.driver;

    pressKey(services, 61);
    pressKey(services, 61, false);
    expect(document.querySelector('.ls-hint')?.textContent).toMatch(/Thumb on C/);
    pressKey(services, 63);
    pressKey(services, 63, false);
    expect(document.querySelector('.ls-hint')?.textContent).toMatch(/C, E and G$/);
    expect(lights.renders.filter(f => f.now.length > 0)).toHaveLength(0);
    pressKey(services, 66);
    pressKey(services, 66, false);

    // Lit: the answer keys only, on screen and on the lit keyboard.
    const lit = [...document.querySelectorAll('.pk-now')].map(el => Number((el as HTMLElement).dataset.midi));
    expect(lit.map(m => m % 12).sort((a, b) => a - b)).toEqual([0, 4, 7]);
    const last = lights.renders[lights.renders.length - 1];
    expect([...last.now].sort((a, b) => a - b)).toEqual([...lit].sort((a, b) => a - b));
    expect(last.next).toEqual([]);
    expect(last.flash).toEqual([]);
    expect(last.colour).toEqual([]);
    expect(last.celebrate).toBeFalsy();
    expect(document.querySelectorAll('.pk-next, .pk-flash').length).toBe(0);

    // Playing the lit keys completes it (revealed → 0.5); the lights go off.
    const clearsBefore = lights.clears();
    for (const m of lit) pressKey(services, m);
    expect(screen.getByText('That is a C chord.')).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.courses.tc.current?.results.p1).toBe(0.5);
    expect(lights.clears()).toBeGreaterThan(clearsBefore);
    expect(document.querySelectorAll('.pk-now').length).toBe(0);
    expect(lights.celebrates()).toBe(0);

    const clearsAtUnmount = lights.clears();
    unmount();
    expect(lights.clears()).toBeGreaterThan(clearsAtUnmount);
  });

  it('hints are announced (live region), and "Show me" keeps keyboard focus on the item', async () => {
    const { services } = renderLesson('tc-basics', 'p1');
    await settle();
    const live = document.querySelector('.ls-hint-live') as HTMLElement;
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toBe('');
    pressKey(services, 61);
    pressKey(services, 61, false);
    expect(live.textContent).toMatch(/Thumb on C/);
    const showMe = screen.getByRole('button', { name: 'Show me' });
    showMe.focus();
    fireEvent.click(showMe);
    expect(screen.queryByRole('button', { name: 'Show me' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByText('Play C, E and G together.'));
    expect(live.textContent).toMatch(/the lit keys show you/);
  });

  it('read-step diagrams call marked keys "marked", not "colour note"', async () => {
    renderLesson('tc-basics', 'r1');
    await settle();
    expect(keyEl(60).getAttribute('aria-label')).toBe('C4, marked');
    expect(keyEl(62).getAttribute('aria-label')).toBe('D4');
  });

  it('read and quiz steps light nothing', async () => {
    const { services } = renderLesson('tc-basics', 'r1');
    await settle();
    const lights = fakeLights();
    services.lights = lights.driver;
    pressKey(services, 60);
    pressKey(services, 60, false);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(stepHeading().textContent).toBe('A quick question');
    fireEvent.click(screen.getByRole('button', { name: 'Press it now' }));
    expect(lights.renders.filter(f => f.now.length > 0)).toHaveLength(0);
    expect(lights.celebrates()).toBe(0);
    expect(document.querySelectorAll('.pk-now, .pk-next, .pk-flash').length).toBe(0);
  });

  it('fixed quiz: a wrong answer disables that option (keeping focus), the second try scores 0.5', async () => {
    const { services, profile } = renderLesson('tc-basics', 'q1');
    await settle();
    const group = screen.getByRole('group', { name: /A lit key means/ });
    const wrong = within(group).getByRole('button', { name: /Do not touch it/ }) as HTMLButtonElement;
    wrong.focus();
    fireEvent.click(wrong);
    expect(screen.getByText('Not quite — have another go.')).toBeTruthy();
    expect(wrong.getAttribute('aria-disabled')).toBe('true');
    // aria-disabled, not the disabled attribute: keyboard focus is not dropped to <body>.
    expect(wrong.disabled).toBe(false);
    expect(document.activeElement).toBe(wrong);
    fireEvent.click(wrong);
    expect(services.profiles.get(profile!.id)!.courses.tc?.current?.results.q1).toBeUndefined();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(group).getByRole('button', { name: /Press it now/ }));
    expect(screen.getByText(/^Right — Lit keys are the ones to press now/)).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.courses.tc.current?.results.q1).toBe(0.5);
  });

  it('drill: counts questions, scores right/count; the last step completes the lesson and schedules recap', async () => {
    const { services, profile } = renderLesson('tc-basics', 'd1');
    await settle();
    expect(screen.getByText('Question 1 of 2')).toBeTruthy();
    fireEvent.click(document.querySelector('.ls-opt') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
    expect(screen.getByText('Question 2 of 2')).toBeTruthy();
    // "Next question" went away: focus moved to the new question, not <body>.
    expect(document.activeElement?.tagName).toBe('FIELDSET');
    fireEvent.click(document.querySelector('.ls-opt') as HTMLElement);
    expect(screen.getByText(/of 2 right\./)).toBeTruthy();
    const d1 = services.profiles.get(profile!.id)!.courses.tc.current?.results.d1;
    expect([0, 0.5, 1]).toContain(d1);

    fireEvent.click(screen.getByRole('button', { name: 'Finish lesson' }));
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeTruthy();
    expect(screen.getByText("We'll check in on this tomorrow.")).toBeTruthy();
    const p = services.profiles.get(profile!.id)!;
    expect(p.lessons['tc-basics']).toMatchObject({ done: today(), attempts: 1 });
    expect(p.lessons['tc-basics'].via).toBeUndefined();
    expect(p.recap['tc-basics:c1']).toMatchObject({ box: 1, due: addDays(today(), 1) });
    expect(p.recap['tc-basics:c2']).toMatchObject({ box: 1, due: addDays(today(), 1) });
    expect(p.courses.tc.current).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Do this lesson again' }));
    expect(probe()).toEqual({ name: 'lesson', courseId: 'tc', lessonId: 'tc-basics', stepId: 'r1', run: 1 });
  });

  it('resumes from the saved step; Skip for now records 0 for a required step', async () => {
    const r = renderLesson('tc-basics');
    await settle();
    const { services, profile } = r;
    act(() => { services.profiles.saveLessonStep(profile!.id, 'tc', 'tc-basics', 'q1', today(), { stepId: 'p1', score: 1 }); });
    r.rerender(<><LessonScreen key="again" courseId="tc" lessonId="tc-basics" /><ScreenProbe /></>);
    expect(stepHeading().textContent).toBe('A quick question');
    expect(screen.getByRole('progressbar', { name: 'Step 3 of 4' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(stepHeading().textContent).toBe('High or low');
    const cur = services.profiles.get(profile!.id)!.courses.tc.current!;
    expect(cur.stepId).toBe('d1');
    expect(cur.results).toEqual({ p1: 1, q1: 0 });
  });

  it('the completion panel offers the next lesson', async () => {
    renderLesson('tc-practice', 'c1');
    await settle();
    // A colour launch step: not done yet, so Skip for now is offered.
    expect(screen.getByRole('button', { name: 'Open the Colour lab' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeTruthy();
    expect(screen.getByText('Done — the recap will bring this back so it sticks.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next lesson: “Next lesson”' }));
    expect(probe()).toEqual({ name: 'lesson', courseId: 'tc', lessonId: 'tc-next' });
  });

  it('memory launch saves the place and opens the game with a lesson link; a saved result shows Done', async () => {
    const r = renderLesson('tc-practice', 'm1');
    await settle();
    expect(screen.getByText('Play back the same shape — the lowest note matters.')).toBeTruthy();
    expect(screen.getByText('Win 1 round')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open the memory game' }));
    expect(probe()).toEqual({
      name: 'memory', songId: 'course-tc-practice--m1', lesson: { courseId: 'tc', lessonId: 'tc-practice', stepId: 'm1' },
    });
    const { services, profile } = r;
    expect(services.profiles.get(profile!.id)!.courses.tc.current?.stepId).toBe('m1');
    act(() => { services.profiles.saveLessonStep(profile!.id, 'tc', 'tc-practice', 'm1', today(), { stepId: 'm1', score: 1 }); });
    r.rerender(<><LessonScreen key="back" courseId="tc" lessonId="tc-practice" stepId="m1" /><ScreenProbe /></>);
    expect(screen.getByText(/Done ✓/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('a skipped launch step says so (not "Done"), and the last step points at "Finish lesson"', async () => {
    const r = renderLesson('tc-practice', 'm1');
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Memory game');
    expect(screen.queryByText(/Done ✓/)).toBeNull();
    expect(screen.getByText(/Skipped for now/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open the memory game' }).className).toMatch(/btn-primary/);

    // c1 (the colour step) is the last step: once done it says "press Finish lesson".
    const { services, profile } = r;
    act(() => { services.profiles.saveLessonStep(profile!.id, 'tc', 'tc-practice', 'c1', today(), { stepId: 'c1', score: 1 }); });
    r.rerender(<><LessonScreen key="last" courseId="tc" lessonId="tc-practice" stepId="c1" /><ScreenProbe /></>);
    expect(screen.getByText(/press Finish lesson to carry on/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Finish lesson' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  it('an unknown lesson shows a friendly empty state', async () => {
    renderWithApp(<LessonScreen courseId="tc" lessonId="nope" />);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Lesson' })).toBeTruthy();
    expect(screen.getByText("We couldn't find that lesson")).toBeTruthy();
  });
});

describe('LessonScreen practice step (real engine, wait mode, no MIDI)', () => {
  /** Move performance.now() forward (the session's clock) by `ms`. */
  let clockOffset = 0;
  function useFakeClock(): void {
    clockOffset = 0;
    const real = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => real() + clockOffset);
  }

  async function stepNotes(stepId: string): Promise<number[][]> {
    const { findSong } = await import('../../core/curriculum');
    const { arrange, playerNotes } = await import('../../core/patterns');
    const song = findSong(`course-tc-practice--${stepId}`)!;
    const arr = arrange(song.chart, 'whole');
    return arr.steps.map(s => [...new Set(playerNotes(s, 'right').map(n => n.midi))]).filter(ns => ns.length > 0);
  }

  function playStep(services: Parameters<typeof pressKey>[0], notes: number[]): void {
    for (const m of notes) pressKey(services, m);
    for (const m of notes) pressKey(services, m, false);
  }

  it('passes with on-screen keys: mode and tempo are waived (marked on-screen keys)', async () => {
    const notes = await stepNotes('pr1');
    const { services, profile } = renderLesson('tc-practice', 'pr1');
    await settle();
    expect(screen.getByText(/Pass: 70% of chords/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Wait for me' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    useFakeClock();
    for (let i = 0; i < 17; i++) {
      clockOffset += 2000;
      playStep(services, notes[i % notes.length]);
    }
    await waitFor(() => expect(screen.getByText(/Passed — 100% \(on-screen keys\)/)).toBeTruthy());
    const cur = services.profiles.get(profile!.id)!.courses.tc.current!;
    expect(cur.results.pr1).toBe(1);
    expect(cur.screen).toBe(true);
    expect(document.querySelectorAll('.pk-next, .pk-flash').length).toBe(0);
  });

  it('computer keys count in any octave (after Z/X moved them), and the keyboard shows only the learner\'s notes', async () => {
    const notes = await stepNotes('pr2');
    const { services, profile } = renderLesson('tc-practice', 'pr2');
    await settle();
    expect(screen.getByText(/Any octave counts here/)).toBeTruthy();
    const drawn = [...document.querySelectorAll('.pk-key')].map(el => Number((el as HTMLElement).dataset.midi));
    const all = notes.flat();
    expect(Math.min(...drawn)).toBe(Math.min(...all) - (Math.min(...all) % 12));
    expect(Math.max(...drawn) - Math.min(...drawn)).toBeLessThanOrEqual(24);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    useFakeClock();
    for (let i = 0; i < 17; i++) {
      clockOffset += 2000;
      // An octave up on even chords, two down on odd ones — as Z/X might have left the computer keys.
      playStep(services, notes[i % notes.length].map(m => m + (i % 2 === 0 ? 12 : -24)));
    }
    await waitFor(() => expect(screen.getByText(/^Passed — 100%$/)).toBeTruthy());
    expect(services.profiles.get(profile!.id)!.courses.tc.current!.results.pr2).toBe(1);
  });

  it('a plain pass (no rules to waive) and a fail with a friendly hint', async () => {
    const notes = await stepNotes('pr2');
    const { services, profile } = renderLesson('tc-practice', 'pr2');
    await settle();
    expect(screen.getByText('Stretch — optional')).toBeTruthy();

    // Fail: two wrong notes before every chord, then Stop & check.
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    useFakeClock();
    for (let i = 0; i < 10; i++) {
      clockOffset += 2500;
      pressKey(services, 61); pressKey(services, 61, false);
      pressKey(services, 66); pressKey(services, 66, false);
      playStep(services, notes[i % notes.length]);
    }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Stop & check/ })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy());
    expect(screen.getByText(/Nearly|slower|Keep going/)).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.courses.tc?.current?.results.pr2).toBeUndefined();

    // Pass: clean chords through two loops.
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    for (let i = 0; i < 17; i++) {
      clockOffset += 2000;
      playStep(services, notes[i % notes.length]);
    }
    await waitFor(() => expect(screen.getByText(/^Passed — 100%$/)).toBeTruthy());
    const cur = services.profiles.get(profile!.id)!.courses.tc.current!;
    expect(cur.results.pr2).toBe(1);
    expect(cur.screen).toBeUndefined();
  });
});
