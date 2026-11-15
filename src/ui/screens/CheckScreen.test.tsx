// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '../../courses/recap';
import { localDate } from '../../profile/store';
import { useApp } from '../AppContext';
import { pressKey, renderWithApp, settle } from '../testUtils';
import { CheckScreen } from './CheckScreen';
import { fakeLights } from './lesson/testCourse';

vi.mock('../../courses/registry', async () => (await import('./lesson/testCourse')).mockRegistry());

function ScreenProbe() {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const probe = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}');
const today = () => localDate(new Date());
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

let errors: unknown[][] = [];
beforeEach(() => {
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { errors.push(args); });
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(errors).toEqual([]);
});

describe('CheckScreen — unit Check', () => {
  it('a pass marks the unit lessons done (via check, box 2) and places the learner at the next unit', async () => {
    const { services, profile } = renderWithApp(<><CheckScreen courseId="tc" unitId="tc-u1" /><ScreenProbe /></>);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Check: First things' })).toBeTruthy();
    expect(screen.getByText('Show what you know.')).toBeTruthy();
    expect(screen.getByText('No pressure — every lesson stays open whatever happens.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Question 1 of 2' })).toBeTruthy();
    const lights = fakeLights();
    services.lights = lights.driver;

    click(/C E G/);
    expect(lights.renders.filter(f => f.now.length > 0)).toHaveLength(0);
    click('Next question');
    expect(screen.getByText(/No piano connected/)).toBeTruthy();
    pressKey(services, 72);
    click('See how you did');

    expect(screen.getByText("You've tested out of Unit 1 — those lessons are marked done.")).toBeTruthy();
    const p = services.profiles.get(profile!.id)!;
    expect(p.lessons['tc-basics']).toMatchObject({ via: 'check', attempts: 0 });
    expect(p.lessons['tc-practice']).toMatchObject({ via: 'check', attempts: 0 });
    expect(p.recap['tc-basics:c1']).toMatchObject({ box: 2, due: addDays(today(), 3) });
    expect(p.courses.tc.placement).toBe('tc-next');
    expect(p.courses.tc.checks['tc-u1']).toMatchObject({ passed: today(), score: 1 });
    expect(lights.celebrates()).toBe(0);

    click('Start the next unit');
    expect(probe()).toEqual({ name: 'lesson', courseId: 'tc', lessonId: 'tc-next' });
  });

  it('moves keyboard focus to the next question, then to the result', async () => {
    const { services } = renderWithApp(<CheckScreen courseId="tc" unitId="tc-u1" />);
    await settle();
    expect(document.activeElement).not.toBe(screen.getByRole('heading', { name: 'Question 1 of 2' }));
    click(/C E G/);
    click('Next question');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Question 2 of 2' }));
    pressKey(services, 72);
    click('See how you did');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Check passed' }));
  });

  it('a fail writes nothing and suggests the first lesson not done', async () => {
    const { services, profile } = renderWithApp(<><CheckScreen courseId="tc" unitId="tc-u1" /><ScreenProbe /></>);
    await settle();
    click(/C D E/);
    expect(screen.getByText(/Not quite — it's “C E G”/)).toBeTruthy();
    click('Next question');
    // Two misses → this item is wrong (no hints in a Check).
    pressKey(services, 61);
    pressKey(services, 61, false);
    pressKey(services, 62);
    pressKey(services, 62, false);
    click('See how you did');
    expect(screen.getByText('Good to know! We suggest starting with “Basics”.')).toBeTruthy();
    const p = services.profiles.get(profile!.id)!;
    expect(p.lessons).toEqual({});
    expect(p.recap).toEqual({});
    click('Start “Basics”');
    expect(probe()).toEqual({ name: 'lesson', courseId: 'tc', lessonId: 'tc-basics' });
  });
});

describe('CheckScreen — lesson Quick check', () => {
  it('every item right marks the lesson done via check', async () => {
    const { services, profile } = renderWithApp(<><CheckScreen courseId="tc" lessonId="tc-basics" /><ScreenProbe /></>);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Quick check: Basics' })).toBeTruthy();
    click(/Press it now/);
    click('Next question');
    pressKey(services, 60);
    click('See how you did');
    expect(screen.getByText("Marked done — it'll come back in your recap.")).toBeTruthy();
    const p = services.profiles.get(profile!.id)!;
    expect(p.lessons['tc-basics']).toMatchObject({ via: 'check', attempts: 0, score: 1 });
    expect(p.recap['tc-basics:c2']).toMatchObject({ box: 2 });
  });

  it('a wrong item suggests opening the lesson', async () => {
    const { services, profile } = renderWithApp(<><CheckScreen courseId="tc" lessonId="tc-basics" /><ScreenProbe /></>);
    await settle();
    click(/Do not touch it/);
    click('Next question');
    pressKey(services, 60);
    click('See how you did');
    expect(screen.getByText('Worth a look — open the lesson?')).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.lessons).toEqual({});
    click('Open lesson');
    expect(probe()).toEqual({ name: 'lesson', courseId: 'tc', lessonId: 'tc-basics' });
  });

  it('an unknown check shows a friendly empty state with one h1', async () => {
    renderWithApp(<CheckScreen courseId="tc" unitId="tc-u2" />);
    await settle();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText("We couldn't find that check")).toBeTruthy();
  });
});
