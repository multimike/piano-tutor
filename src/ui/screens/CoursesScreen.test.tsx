// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEARNING_PATH } from '../../core/curriculum';
import type { Profile } from '../../core/types';
import { localDate } from '../../practice/coach';
import { useApp } from '../AppContext';
import { createTestServices, renderWithApp } from '../testUtils';
import { CoursesScreen } from './CoursesScreen';
import { LEVEL_NAME, levelSpan, needsAudio, seasonStartLabel, tipScreen } from './courses/courseNav';
import { TEST_COURSES } from './courses/testCourses';

vi.mock('../../courses/registry', async () => (await import('./courses/testCourses')).testRegistry());

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as Record<string, unknown>;
const ui = <><CoursesScreen /><ScreenProbe /></>;

function setup(mut?: (p: Profile) => Profile) {
  const services = createTestServices();
  const p = services.profiles.create('Sam', '🎹');
  services.profiles.setLastProfileId(p.id);
  if (mut) services.profiles.update(p.id, mut);
  const result = renderWithApp(ui, { services, withProfile: false });
  return { ...result, services, profileId: p.id };
}

const card = (courseId: string) => {
  const el = document.querySelector<HTMLElement>(`.co-grid [data-course="${courseId}"]`);
  if (!el) throw new Error(`no card for ${courseId}`);
  return el;
};

const improver = (p: Profile): Profile => ({ ...p, pathCompleted: LEARNING_PATH.slice(0, 6).map(s => s.id) });

afterEach(() => {
  vi.useRealTimers();
});

describe('CoursesScreen', () => {
  it('shows one h1 and one card per course, each with its lessons progress', () => {
    setup();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Courses' })).toBeTruthy();
    expect(document.querySelectorAll('.co-grid [data-course]')).toHaveLength(TEST_COURSES.length);
    for (const c of TEST_COURSES) {
      const total = c.units.reduce((n, u) => n + u.lessons.length, 0);
      expect(within(card(c.id)).getByRole('progressbar', { name: `0 of ${total} lessons` })).toBeTruthy();
      expect(within(card(c.id)).getByRole('heading', { level: 3, name: c.title })).toBeTruthy();
    }
    // No "steps" wording (that belongs to the learning path on Home).
    expect(screen.queryByText(/of \d+ steps/)).toBeNull();
  });

  it('a beginner is told to start with First Steps, and it is the recommended course', () => {
    setup();
    expect(screen.getByText('Brand new? Perfect — start with First Steps.')).toBeTruthy();
    const rec = screen.getByRole('region', { name: 'Recommended for you' });
    expect(within(rec).getByRole('heading', { level: 3, name: 'First Steps' })).toBeTruthy();
    expect(document.querySelector('.co-grid [data-course]')?.getAttribute('data-course')).toBe('first-steps');
    fireEvent.click(within(rec).getByRole('button', { name: 'Open First Steps' }));
    expect(current()).toEqual({ name: 'course', courseId: 'first-steps' });
  });

  it('shows the estimated level with its reasons for a more experienced player', () => {
    setup(improver);
    const level = screen.getByRole('region', { name: 'Your level' });
    expect(level.textContent).toMatch(/We think you're an Improver/);
    expect(level.textContent).toMatch(/Courses adapt/);
    expect(within(level).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Brand new\?/)).toBeNull();
  });

  it('opens a course from anywhere on its card, and shows fit chips', () => {
    setup(improver);
    const theory = card('theory-basics');
    expect(within(theory).getByText('Beginner → Advanced')).toBeTruthy();
    expect(within(theory).getByText('Good fit')).toBeTruthy();
    expect(within(card('first-steps')).getByText('Mostly review')).toBeTruthy();
    fireEvent.click(within(theory).getByText('Why chords sound the way they do'));
    expect(current()).toEqual({ name: 'course', courseId: 'theory-basics' });
  });

  it('a beginner sees "Best after First Steps" on a course that builds on First Steps, "Good fit" on one that does not', () => {
    // The carols' first lesson points to First Steps' C chord lesson.
    const { unmount } = setup();
    expect(within(card('christmas-carols')).getByText('Best after First Steps')).toBeTruthy();
    expect(within(card('christmas-carols')).queryByText('Good fit')).toBeNull();
    expect(within(card('theory-basics')).getByText('Good fit')).toBeTruthy();
    unmount();
    // With that lesson done, the carols are a good fit.
    setup(p => ({ ...p, lessons: { 'fs-c-chord': { done: '2026-11-01', score: 1, attempts: 1 } } }));
    expect(within(card('christmas-carols')).getByText('Good fit')).toBeTruthy();
  });

  it('marks the carols "Seasonal" in season and says when they start out of season', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00'));
    const { unmount } = setup();
    expect(within(card('christmas-carols')).getByText('Seasonal')).toBeTruthy();
    unmount();

    vi.setSystemTime(new Date('2026-07-01T12:00:00'));
    setup();
    expect(within(card('christmas-carols')).getByText('In season from mid-November')).toBeTruthy();
    expect(within(card('christmas-carols')).queryByText('Seasonal')).toBeNull();
  });

  it('shows ready recap cards and starts the recap', () => {
    const today = localDate(new Date());
    setup(p => ({
      ...p,
      lessons: { 'fs-setup': { done: today, score: 1, attempts: 1 } },
      recap: { 'fs-setup:c1': { box: 1, due: today, lapses: 0, reviews: 0 } },
    }));
    expect(screen.getByText('1 recap card ready')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start recap' }));
    expect(current()).toEqual({ name: 'recap' });
  });

  it('schedules recap cards for finished lessons that have none (reconciliation on mount)', () => {
    const today = localDate(new Date());
    const { services, profileId } = setup(p => ({
      ...p,
      lessons: { 'fs-setup': { done: today, score: 0.9, attempts: 1 }, 'gone-lesson': { done: today, score: 1, attempts: 1 } },
    }));
    const recap = services.profiles.get(profileId)?.recap ?? {};
    expect(Object.keys(recap)).toEqual(['fs-setup:c1']);
    expect(recap['fs-setup:c1'].due > today).toBe(true);
  });

  it('does not write to the store on mount when nothing is missing', () => {
    const services = createTestServices();
    const p = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(p.id);
    const writes = vi.fn();
    services.profiles.subscribe(writes);
    renderWithApp(ui, { services, withProfile: false });
    expect(writes).not.toHaveBeenCalled();
  });
});

describe('courseNav', () => {
  it('maps every tip action to a screen', () => {
    expect(tipScreen({ to: 'recap' })).toEqual({ name: 'recap' });
    expect(tipScreen({ to: 'course', courseId: 'first-steps' })).toEqual({ name: 'course', courseId: 'first-steps' });
    expect(tipScreen({ to: 'lesson', courseId: 'a', lessonId: 'b' })).toEqual({ name: 'lesson', courseId: 'a', lessonId: 'b' });
    expect(tipScreen({ to: 'practice', songId: 's' })).toEqual({ name: 'practice', songId: 's' });
    expect(tipScreen({ to: 'practice', songId: 's', styleId: 'pulse' })).toEqual({ name: 'practice', songId: 's', styleId: 'pulse' });
    expect(tipScreen({ to: 'memory', songId: 's' })).toEqual({ name: 'memory', songId: 's' });
    expect(tipScreen({ to: 'colour', songId: 's' })).toEqual({ name: 'colour', songId: 's' });
    expect(tipScreen({ to: 'library' })).toEqual({ name: 'library' });
    expect(tipScreen({ to: 'path' })).toEqual({ name: 'path' });
  });

  it('knows which screens make sound, and names levels and seasons in plain English', () => {
    for (const name of ['lesson', 'check', 'recap', 'practice', 'memory', 'colour'] as const) {
      expect(needsAudio({ name, courseId: 'c', lessonId: 'l', songId: 's' } as never)).toBe(true);
    }
    expect(needsAudio({ name: 'course', courseId: 'c' })).toBe(false);
    expect(needsAudio({ name: 'courses' })).toBe(false);
    expect(needsAudio({ name: 'home' })).toBe(false);
    expect(LEVEL_NAME).toEqual({ 1: 'Beginner', 2: 'Improver', 3: 'Advanced' });
    expect(levelSpan([1, 3])).toBe('Beginner → Advanced');
    expect(levelSpan([2, 2])).toBe('Improver');
    expect(seasonStartLabel({ from: '11-15', to: '01-06' })).toBe('In season from mid-November');
    expect(seasonStartLabel({ from: '12-01', to: '12-31' })).toBe('In season from early December');
  });
});
