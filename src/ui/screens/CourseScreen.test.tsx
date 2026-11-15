// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LEARNING_PATH } from '../../core/curriculum';
import type { Profile } from '../../core/types';
import { localDate } from '../../practice/coach';
import { useApp } from '../AppContext';
import { createTestServices, renderWithApp } from '../testUtils';
import { CourseScreen } from './CourseScreen';

vi.mock('../../courses/registry', async () => (await import('./courses/testCourses')).testRegistry());

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as Record<string, unknown>;

function setup(courseId: string, mut?: (p: Profile) => Profile) {
  const services = createTestServices();
  const p = services.profiles.create('Sam', '🎹');
  services.profiles.setLastProfileId(p.id);
  if (mut) services.profiles.update(p.id, mut);
  const result = renderWithApp(<><CourseScreen courseId={courseId} /><ScreenProbe /></>, { services, withProfile: false });
  return { ...result, services, profileId: p.id };
}

const today = () => localDate(new Date());
const done = (score = 0.9, via?: 'check' | 'screen') => ({ done: today(), score, attempts: via === 'check' ? 0 : 1, ...(via ? { via } : {}) });
const lessonItem = (id: string) => {
  const el = document.querySelector<HTMLElement>(`[data-lesson="${id}"]`);
  if (!el) throw new Error(`no lesson ${id}`);
  return el;
};
const improver = (p: Profile): Profile => ({ ...p, pathCompleted: LEARNING_PATH.slice(0, 6).map(s => s.id) });

describe('CourseScreen', () => {
  it('shows the course, its units and lessons, and recommends the first lesson to a new learner', () => {
    setup('first-steps');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'First Steps' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Unit 1: Get started' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: '0 of 3 lessons' })).toBeTruthy();
    expect(document.querySelectorAll('li.co-lesson[data-lesson]')).toHaveLength(3);
    expect(document.querySelector('[data-step], [data-state]')).toBeNull();

    expect(screen.getByText('Recommended start: “Get set up” — a good first lesson')).toBeTruthy();
    expect(lessonItem('fs-setup').getAttribute('data-lesson-state')).toBe('recommended');
    expect(within(lessonItem('fs-setup')).getByText('Recommended')).toBeTruthy();
    expect(within(lessonItem('fs-c-chord')).getByText('Open')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Start “Get set up”' }));
    expect(current()).toEqual({ name: 'lesson', courseId: 'first-steps', lessonId: 'fs-setup' });
  });

  it('gives the reason for the start: next after the last one, or resume where you left off', () => {
    const { unmount } = setup('first-steps', p => ({ ...p, lessons: { 'fs-setup': done(0.92) } }));
    expect(screen.getByText('Recommended start: “The C chord” — the next lesson after your last one')).toBeTruthy();
    expect(within(lessonItem('fs-setup')).getByText('Done · 92%')).toBeTruthy();
    expect(within(lessonItem('fs-setup')).getByRole('button', { name: 'Play it again' })).toBeTruthy();
    unmount();

    setup('first-steps', p => ({
      ...p,
      courses: { 'first-steps': { startedAt: today(), lastActive: today(), checks: {}, current: { lessonId: 'fs-f-chord', stepId: 'q1', results: {} } } },
    }));
    expect(screen.getByText('Recommended start: “The F chord” — where you left off')).toBeTruthy();
    expect(lessonItem('fs-f-chord').getAttribute('data-lesson-state')).toBe('current');
    expect(within(lessonItem('fs-f-chord')).getByText('In progress')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume “The F chord”' }));
    expect(current()).toEqual({ name: 'lesson', courseId: 'first-steps', lessonId: 'fs-f-chord' });
  });

  it('an unfinished replay of a done lesson: the header recommends the next new lesson, the row offers Resume', () => {
    setup('first-steps', p => ({
      ...p,
      lessons: { 'fs-setup': done(0.5) },
      courses: { 'first-steps': { startedAt: today(), lastActive: today(), checks: {}, current: { lessonId: 'fs-setup', stepId: 'q1', results: {} } } },
    }));
    expect(screen.getByText('Recommended start: “The C chord” — the next lesson after your last one')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Resume “/ })).toBeNull();
    expect(lessonItem('fs-setup').getAttribute('data-lesson-state')).toBe('done');
    expect(within(lessonItem('fs-setup')).getByText(/Done · 50% · going through it again/)).toBeTruthy();
    fireEvent.click(within(lessonItem('fs-setup')).getByRole('button', { name: 'Resume' }));
    expect(current()).toEqual({ name: 'lesson', courseId: 'first-steps', lessonId: 'fs-setup' });
  });

  it('opens a lesson from a click anywhere on its row, and links helpful-first lessons', () => {
    setup('first-steps');
    fireEvent.click(within(lessonItem('fs-f-chord')).getByText('The F chord in a few minutes.'));
    expect(current()).toEqual({ name: 'lesson', courseId: 'first-steps', lessonId: 'fs-f-chord' });
    const helpful = within(lessonItem('fs-f-chord')).getByText(/Helpful first:/);
    fireEvent.click(within(helpful).getByRole('button', { name: 'The C chord' }));
    expect(current()).toEqual({ name: 'lesson', courseId: 'first-steps', lessonId: 'fs-c-chord' });
  });

  it('marks tested-out and on-screen lessons, and probably-known ones', () => {
    setup('first-steps', p => ({
      ...p,
      chordsKnown: ['C'],
      lessons: { 'fs-setup': done(0.8, 'check'), 'fs-f-chord': done(1, 'screen') },
    }));
    expect(within(lessonItem('fs-setup')).getByText('Done · 80% · tested out')).toBeTruthy();
    expect(within(lessonItem('fs-f-chord')).getByText('Done · 100% · on-screen keys')).toBeTruthy();
    // The only lesson left is recommended even though it is probably known (it is the one remaining).
    expect(lessonItem('fs-c-chord').getAttribute('data-lesson-state')).toBe('recommended');
  });

  it('offers Quick checks on easier lessons to a level-2 player, and a primary unit Check', () => {
    setup('first-steps', improver);
    const quick = screen.getAllByRole('button', { name: 'Know this already? Quick check (1 min)' });
    expect(quick).toHaveLength(3);
    fireEvent.click(within(lessonItem('fs-c-chord')).getByRole('button', { name: 'Know this already? Quick check (1 min)' }));
    expect(current()).toEqual({ name: 'check', courseId: 'first-steps', lessonId: 'fs-c-chord' });

    const check = screen.getByRole('button', { name: 'Take the Check to skip ahead' });
    expect(check.className).toContain('btn-primary');
    fireEvent.click(check);
    expect(current()).toEqual({ name: 'check', courseId: 'first-steps', unitId: 'fs-start' });
  });

  it('a beginner gets no Quick checks and a quiet unit Check', () => {
    setup('first-steps');
    expect(screen.queryByRole('button', { name: /Quick check/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Take the Check to skip ahead' }).className).toContain('btn-ghost');
  });

  it('hides the unit Check once every lesson in the unit is done', () => {
    setup('first-steps', p => ({ ...p, lessons: { 'fs-setup': done(), 'fs-c-chord': done() } }));
    expect(screen.queryByRole('button', { name: 'Take the Check to skip ahead' })).toBeNull();
  });

  it('says when the course is complete and offers the recap when cards are due', () => {
    setup('first-steps', p => ({
      ...p,
      lessons: { 'fs-setup': done(), 'fs-c-chord': done(), 'fs-f-chord': done() },
      recap: { 'fs-setup:c1': { box: 1, due: today(), lapses: 0, reviews: 0 } },
    }));
    expect(screen.getByText('Course complete — your recap cards will keep it fresh.').getAttribute('role')).toBe('status');
    fireEvent.click(screen.getByRole('button', { name: 'Start recap' }));
    expect(current()).toEqual({ name: 'recap', courseId: 'first-steps' });
  });

  it('resets the course after confirming', () => {
    const { services, profileId } = setup('first-steps', p => ({
      ...p,
      lessons: { 'fs-setup': done(), 'th-triads': done() },
      courses: { 'first-steps': { startedAt: today(), lastActive: today(), checks: {} } },
      recap: { 'fs-setup:c1': { box: 1, due: today(), lapses: 0, reviews: 0 }, 'th-triads:c1': { box: 1, due: today(), lapses: 0, reviews: 0 } },
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset this course' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('This clears your progress and recap cards for this course.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset course' }));
    const after = services.profiles.get(profileId)!;
    expect(after.lessons).toEqual({ 'th-triads': done() });
    expect(after.courses['first-steps']).toBeUndefined();
    expect(Object.keys(after.recap)).toEqual(['th-triads:c1']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a friendly empty state for an unknown course', () => {
    setup('no-such-course');
    expect(screen.getByRole('heading', { name: "We couldn't find that course" })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See all courses' }));
    expect(current()).toEqual({ name: 'courses' });
  });

  it('goes back to all courses', () => {
    setup('theory-basics');
    fireEvent.click(screen.getByRole('button', { name: /All courses/ }));
    expect(current()).toEqual({ name: 'courses' });
  });
});
