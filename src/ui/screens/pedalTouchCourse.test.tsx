// @vitest-environment jsdom
/**
 * The Pedal & Touch course in the real app (real registry): it is in the catalog and on the Courses
 * screen, every step of every lesson opens, and its new kinds of task are doable WITHOUT a piano —
 * the pedal with Space, touch waived on the computer keys.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATALOG, COURSES } from '../../courses/registry';
import { useApp } from '../AppContext';
import { PEDAL_HINT_NO_PEDAL } from '../components/PedalControl';
import { MidiManager } from '../../midi/midiIO';
import type { Services } from '../services';
import { createTestServices, playChord, pressKey, renderWithApp, settle } from '../testUtils';
import { CheckScreen } from './CheckScreen';
import { CourseScreen } from './CourseScreen';
import { CoursesScreen } from './CoursesScreen';
import { TOUCH_FIXED_TEXT, TOUCH_NO_PIANO_TEXT } from './lesson/StepPlay';
import { LessonScreen } from './LessonScreen';

const COURSE = 'pedal-touch';
const C = [60, 64, 67];
const G = [67, 71, 74];

function ScreenProbe() {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}

let errors: unknown[][] = [];
beforeEach(() => {
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { errors.push(args); });
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(errors).toEqual([]);
});

const key = (type: 'keydown' | 'keyup', code: string) => {
  const k = code === 'Space' ? ' ' : code.replace(/^Key/, '').toLowerCase();
  act(() => { document.body.dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true, cancelable: true })); });
};
const next = () => screen.getByRole('button', { name: /^(Next|Finish lesson)$/ }) as HTMLButtonElement;
const feedback = () => document.querySelector('.ls-feedback')?.textContent ?? '';
const lit = () => document.querySelectorAll('.pk-now, .pk-next, .pk-flash').length;

function renderLesson(lessonId: string, stepId?: string) {
  return renderWithApp(<><LessonScreen courseId={COURSE} lessonId={lessonId} stepId={stepId} /><ScreenProbe /></>);
}

describe('Pedal & Touch: in the catalog', () => {
  it('is registered right after Chord loops, with its three units and eleven lessons', () => {
    const ids = COURSES.map(c => c.id);
    expect(ids.indexOf(COURSE)).toBe(ids.indexOf('chord-loops') + 1);
    const course = CATALOG.getCourse(COURSE)!;
    expect(course.title).toBe('Pedal & Touch');
    expect(course.units.map(u => u.id)).toEqual(['pt-touch', 'pt-pedal', 'pt-together']);
    expect(CATALOG.lessonsOf(course).map(r => r.lesson.id)).toEqual([
      'pt-soft-loud', 'pt-even', 'pt-lean-on-one', 'pt-long-short', 'pt-bass-under',
      'pt-what-pedal-does', 'pt-change-with-chord', 'pt-pedal-ballad', 'pt-leave-it',
      'pt-ballad-feel', 'pt-waltz-feel',
    ]);
    expect(CATALOG.lessonsOf(course).map(r => r.lesson.level)).toEqual([1, 1, 1, 2, 2, 1, 2, 2, 2, 3, 3]);
  });

  it('shows on the Courses screen and opens as a course', async () => {
    const view = renderWithApp(<CoursesScreen />);
    await settle();
    expect(screen.getAllByText('Pedal & Touch').length).toBeGreaterThan(0);
    view.unmount();
    renderWithApp(<CourseScreen courseId={COURSE} />);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Pedal & Touch' })).toBeTruthy();
    expect(document.getElementById('co-unit-pt-touch')?.textContent).toMatch(/Touch$/);
    expect(document.getElementById('co-unit-pt-pedal')?.textContent).toMatch(/The pedal$/);
    expect(document.getElementById('co-unit-pt-together')?.textContent).toMatch(/Put it together$/);
    for (const ref of CATALOG.lessonsOf(CATALOG.getCourse(COURSE)!)) {
      expect(document.querySelector(`[data-lesson="${ref.lesson.id}"]`), ref.lesson.id).toBeTruthy();
    }
  });
});

describe('Pedal & Touch: smoke — every step of every lesson opens', () => {
  const course = CATALOG.getCourse(COURSE)!;
  for (const ref of CATALOG.lessonsOf(course)) {
    it(`${ref.lesson.id} (${ref.lesson.steps.length} steps)`, async () => {
      for (const step of ref.lesson.steps) {
        const view = renderLesson(ref.lesson.id, step.id);
        await settle();
        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
        expect(screen.getByRole('heading', { level: 1, name: ref.lesson.title })).toBeTruthy();
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(step.title);
        // Nothing is lit by opening a step, unless it is a "with the lights" play step (none in this course).
        expect(lit(), `${ref.lesson.id} › ${step.id}`).toBe(0);
        // Pedal steps offer the virtual pedal; other steps don't take Space away.
        const usesPedal = (step.kind === 'play' && step.play.pedal !== undefined)
          || (step.kind === 'practice' && step.goal.pedal !== undefined && step.goal.pedal !== 'dry');
        expect(screen.queryAllByRole('button', { name: /^Pedal — press and hold/ }).length, `${ref.lesson.id} › ${step.id}`).toBe(usesPedal ? 1 : 0);
        view.unmount();
      }
    });
  }

  it('the unit Checks open', async () => {
    for (const unitId of ['pt-touch', 'pt-pedal']) {
      const view = renderWithApp(<CheckScreen courseId={COURSE} unitId={unitId} />);
      await settle();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      view.unmount();
    }
  });
});

describe('Pedal & Touch: touch with a piano connected', () => {
  /** Services whose MIDI has one fake piano that can send notes. */
  function pianoServices(): { services: Services; send(bytes: number[]): void } {
    const input = { id: 'in-1', name: 'Test Piano', type: 'input', state: 'connected', onmidimessage: null as ((e: { data: Uint8Array; timeStamp: number }) => void) | null };
    const access = { sysexEnabled: false, inputs: new Map([[input.id, input]]), outputs: new Map(), onstatechange: null };
    const services = createTestServices();
    services.midi = new MidiManager({ requestMIDIAccess: () => Promise.resolve(access as unknown as MIDIAccess) });
    let t = 1000;
    return { services, send: bytes => act(() => { input.onmidimessage?.({ data: new Uint8Array(bytes), timeStamp: (t += 40) }); }) };
  }
  const chord = (send: (b: number[]) => void, velocity: number) => {
    for (const m of C) send([0x90, m, velocity]);
    for (const m of C) send([0x80, m, 0]);
  };
  const open = async (services: Services) => {
    const view = renderWithApp(<><LessonScreen courseId={COURSE} lessonId="pt-soft-loud" stepId="p1" /><ScreenProbe /></>, { services });
    await settle();
    return view;
  };

  it('soft then loud is really checked: a flat touch gets a kind retry, the real thing passes', async () => {
    const { services, send } = pianoServices();
    const { profile } = await open(services);
    expect(screen.queryByText(TOUCH_NO_PIANO_TEXT)).toBeNull(); // a piano is connected
    chord(send, 70);
    chord(send, 74);
    expect(feedback()).toMatch(/Right notes — the second time was not clearly louder yet/);
    expect(next().disabled).toBe(true);
    expect(document.querySelector('.ls-hint')).toBeNull(); // a retry is not a miss: no hint ladder
    expect(lit()).toBe(0);
    chord(send, 42);
    chord(send, 100);
    expect(feedback()).toMatch(/Soft, then loud\. That is touch\./);
    const cur = services.profiles.get(profile!.id)!.courses[COURSE].current!;
    expect(cur.results.p1).toBe(1);
    expect(cur.screen).toBeUndefined(); // checked for real: no waiver recorded
  });

  it('a keyboard that sends one strength for every note is waived, and told how to switch touch on', async () => {
    const { services, send } = pianoServices();
    const { profile } = await open(services);
    chord(send, 100);
    chord(send, 100);
    expect(feedback()).toMatch(/Soft, then loud\. That is touch\./);
    expect(screen.getByText(TOUCH_FIXED_TEXT)).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.courses[COURSE].current).toMatchObject({ results: { p1: 1 }, screen: true });
  });
});

describe('Pedal & Touch: doable without a piano', () => {
  it('"Let it ring": Space is the pedal — down, play, hands off, up', async () => {
    const { services, profile } = renderLesson('pt-what-pedal-does', 'p1');
    await settle();
    expect(screen.getByText(PEDAL_HINT_NO_PEDAL)).toBeTruthy();
    expect(screen.getByTestId('pedal-state').textContent).toBe('up ▲');
    expect(next().disabled).toBe(true);

    key('keydown', 'Space');
    expect(screen.getByTestId('pedal-state').textContent).toBe('down ▼');
    expect(feedback()).toBe('The pedal is down — now play.');
    for (const m of C) pressKey(services, m);
    expect(feedback()).toBe('Now lift your hands — keep the pedal down.');
    for (const m of C) pressKey(services, m, false);
    expect(feedback()).toBe('Hear it ring? Now lift the pedal.');
    expect(next().disabled).toBe(true);
    key('keyup', 'Space');
    expect(feedback()).toMatch(/It rang until you lifted the pedal\./);
    expect(next().disabled).toBe(false);
    expect(lit()).toBe(0);
    const cur = services.profiles.get(profile!.id)!.courses[COURSE].current;
    expect(cur).toMatchObject({ lessonId: 'pt-what-pedal-does', results: { p1: 1 } });
    expect(services.midi.isSustainDown()).toBe(false);
  });

  it('"Let it ring": letting go without the pedal is a kind retry, not a miss', async () => {
    const { services } = renderLesson('pt-what-pedal-does', 'p1');
    await settle();
    playChord(services, C);
    expect(feedback()).toMatch(/The sound stopped with your hands\. Try again: pedal down first, then play\./);
    expect(document.querySelector('.ls-hint')).toBeNull(); // no hint ladder, nothing lit for it
    expect(lit()).toBe(0);
    expect(next().disabled).toBe(true);
  });

  it('"One clean change": V as the pedal, up as the new chord sounds and straight back down', async () => {
    const { services } = renderLesson('pt-change-with-chord', 'p1');
    await settle();
    let t = 0;
    const real = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => real() + t);
    key('keydown', 'KeyV');
    playChord(services, C);
    expect(feedback()).toMatch(/now the next chord: pedal up as you play it/);
    t += 800;
    key('keyup', 'KeyV');
    for (const m of G) pressKey(services, m);
    expect(feedback()).toBe('Good — and the pedal down again now.');
    t += 150;
    key('keydown', 'KeyV');
    expect(feedback()).toMatch(/A clean change: C stopped, G rings\./);
    expect(next().disabled).toBe(false);
  });

  it('"One clean change": holding the pedal through the change blurs — said kindly, start again', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    try {
      const { services } = renderLesson('pt-change-with-chord', 'p1');
      await act(async () => { await Promise.resolve(); });
      key('keydown', 'Space');
      playChord(services, C);
      act(() => { vi.advanceTimersByTime(500); });
      for (const m of G) pressKey(services, m);
      act(() => { vi.advanceTimersByTime(600); });
      expect(feedback()).toMatch(/The pedal stayed down, so the two chords blurred together\./);
      expect(next().disabled).toBe(true);
      key('keyup', 'Space');
    } finally {
      vi.useRealTimers();
    }
  });

  it('"Soft, then loud": on computer keys any touch passes, and the step says why', async () => {
    const { services, profile } = renderLesson('pt-soft-loud', 'p1');
    await settle();
    expect(screen.getByText(TOUCH_NO_PIANO_TEXT)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Hear it/ })).toBeTruthy(); // the example teaches the touch
    playChord(services, C);
    playChord(services, C);
    expect(feedback()).toMatch(/Soft, then loud\. That is touch\./);
    expect(next().disabled).toBe(false);
    const cur = services.profiles.get(profile!.id)!.courses[COURSE].current;
    // Recorded like the other no-piano waivers.
    expect(cur).toMatchObject({ results: { p1: 1 }, screen: true });
  });

  it('"Hold it": a held chord completes while it is held; let go early and it asks again', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    try {
      const { services } = renderLesson('pt-long-short', 'p1');
      await act(async () => { await Promise.resolve(); });
      for (const m of C) pressKey(services, m);
      act(() => { vi.advanceTimersByTime(600); });
      for (const m of C) pressKey(services, m, false);
      expect(feedback()).toMatch(/hold them longer/);
      for (const m of C) pressKey(services, m);
      expect(feedback()).toBe('Good — keep holding…');
      act(() => { vi.advanceTimersByTime(2600); });
      expect(feedback()).toMatch(/A full, long chord\./);
      expect(next().disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a pedal practice step shows the feel, the goal and the virtual pedal; a dry one shows no pedal', async () => {
    const view = renderLesson('pt-pedal-ballad', 'pr1');
    await settle();
    expect(screen.getByText('Pass: 70% of chords · 60% of pedal changes clean')).toBeTruthy();
    expect(screen.getByText('Feel: even and connected · Pedal: change with each chord')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Pedal — press and hold/ })).toBeTruthy();
    view.unmount();
    renderLesson('pt-leave-it', 'pr1');
    await settle();
    expect(screen.getByText('Pass: 70% of chords · no pedal')).toBeTruthy();
    expect(screen.getByText('Feel: short, crisp off-beat chords · Pedal: leave it alone')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Pedal — press and hold/ })).toBeNull();
  });

  it('a touch practice step says touch is checked with a piano, and falls back to the right hand', async () => {
    renderLesson('pt-waltz-feel', 'pr1');
    await settle();
    expect(screen.getByText(/Pass: 80% of chords \(on-screen keys: Wait for me is fine\) \(touch is checked when a piano is connected\)/)).toBeTruthy();
    expect(screen.getByText('Right hand only for now — the band plays the left')).toBeTruthy();
    expect(screen.getByText('Feel: firm on 1, light on 2 and 3 · Pedal: a little, or none')).toBeTruthy();
    expect(within(document.querySelector('main') ?? document.body).queryByRole('button', { name: /^Pedal — press and hold/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('button', { name: /Stop/ })).toBeTruthy();
  });
});
