// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LEARNING_PATH } from '../../core/curriculum';
import { useApp } from '../AppContext';
import { renderWithApp } from '../testUtils';
import { PathScreen } from './PathScreen';
import { buildChapters } from './path/pathModel';

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as { name: string; songId?: string };
const stepEl = (id: string) => document.querySelector(`[data-step="${id}"]`) as HTMLElement;

describe('PathScreen', () => {
  it('shows every step in chapters, with the first step highlighted', () => {
    renderWithApp(<><PathScreen /><ScreenProbe /></>);
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /First loop/, level: 2 })).toBeTruthy();
    expect(document.querySelectorAll('[data-step]')).toHaveLength(LEARNING_PATH.length);
    expect(document.querySelectorAll('[data-state="next"]')).toHaveLength(1);
    const first = stepEl(LEARNING_PATH[0].id);
    expect(first.dataset.state).toBe('next');
    expect(within(first).getByText('Whole notes')).toBeTruthy();
    expect(within(first).getByText('C major')).toBeTruthy();
    expect(within(first).getByText('I – V – vi – IV')).toBeTruthy();

    fireEvent.click(within(first).getByRole('button', { name: 'Start' }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[0].id}` });
  });

  it('moves the highlight when a step is completed, and later steps stay open', () => {
    const { services, profile } = renderWithApp(<><PathScreen /><ScreenProbe /></>);
    const [s1, s2, s3] = LEARNING_PATH;
    act(() => { services.profiles.completePathStep(profile!.id, s1.id); });
    expect(stepEl(s1.id).dataset.state).toBe('done');
    expect(within(stepEl(s1.id)).getByRole('button', { name: 'Play again' })).toBeTruthy();
    expect(stepEl(s2.id).dataset.state).toBe('next');
    expect(screen.getByText(`1 of ${LEARNING_PATH.length} steps`)).toBeTruthy();

    // A later step is still clickable (button and card).
    fireEvent.click(within(stepEl(s3.id)).getByRole('button', { name: 'Try it' }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${s3.id}` });
    const last = LEARNING_PATH[LEARNING_PATH.length - 1];
    fireEvent.click(within(stepEl(last.id)).getByText(last.goal));
    expect(current()).toEqual({ name: 'practice', songId: `path-${last.id}` });
  });

  it('celebrates a finished path', () => {
    const { services, profile } = renderWithApp(<PathScreen />);
    act(() => { services.profiles.update(profile!.id, p => ({ ...p, pathCompleted: LEARNING_PATH.map(s => s.id) })); });
    expect(screen.getByText(/walked the whole path/)).toBeTruthy();
    expect(document.querySelectorAll('[data-state="next"]')).toHaveLength(0);
  });
});

describe('path chapters', () => {
  it('covers every step once, in order, in chapters of a sensible size with unique names', () => {
    const chapters = buildChapters();
    const ids = chapters.flatMap(c => c.steps.map(s => s.step.id));
    expect(ids).toEqual(LEARNING_PATH.map(s => s.id));
    for (const c of chapters) {
      expect(c.steps.length).toBeGreaterThanOrEqual(1);
      expect(c.steps.length).toBeLessThanOrEqual(6);
    }
    expect(chapters[0].title).toBe('First loop');
    expect(new Set(chapters.map(c => c.title)).size).toBe(chapters.length);
    expect(chapters.length).toBeGreaterThanOrEqual(3);
  });
});
