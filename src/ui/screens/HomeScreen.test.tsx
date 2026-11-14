// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LEARNING_PATH } from '../../core/curriculum';
import type { Profile, SessionSummary, SongProgress } from '../../core/types';
import { localDate } from '../../practice/coach';
import { useApp } from '../AppContext';
import { createTestServices, renderWithApp } from '../testUtils';
import { HomeScreen } from './HomeScreen';
import { chordPreview, continueTarget, songRoles, weekDays } from './home/homeModel';

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as { name: string; songId?: string };

const ui = <><HomeScreen /><ScreenProbe /></>;

function summary(songId: string, startedAt: string): SessionSummary {
  return {
    id: `s-${songId}-${startedAt}`, songId, styleId: 'pulse', mode: 'wait', handsMode: 'both', tempoFactor: 0.7,
    guideLevel: 0, startedAt,
    stats: { stepsTotal: 10, stepsHit: 8, wrongNotes: 1, timingErrorsMs: [], transitions: [], accuracy: 0.8, velocityStdDev: 5, durationMs: 60000 },
  };
}
function progress(songId: string, bestAccuracy: number, lastPracticed?: string): SongProgress {
  return {
    songId, stage: 'pattern', bestAccuracy, bestTempoFactor: 0.7, tempoFactor: 0.7, guideLevel: 1,
    transitionHistory: {}, sessions: 2, lastPracticed,
  };
}

describe('HomeScreen', () => {
  it('greets a first-time profile and starts the first chord loop', () => {
    renderWithApp(ui);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Sam');
    expect(screen.getByRole('heading', { name: 'Play your first chord loop — takes a minute' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Add from Library' })).toHaveLength(3);
    expect(screen.getByText(/A fresh week/)).toBeTruthy();
    expect(screen.getByText(`0 of ${LEARNING_PATH.length} steps`)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Start playing/ }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[0].id}` });
  });

  it('continues the most recent active song, shows roles and removes a song after confirming', () => {
    const services = createTestServices();
    const p = services.profiles.create('Robin', '🎸');
    services.profiles.setLastProfileId(p.id);
    const now = new Date();
    const earlier = new Date(now.getTime() - 86_400_000).toISOString();
    services.profiles.update(p.id, (q: Profile) => ({
      ...q,
      activeSongIds: ['prog-pop-axis', 'prog-sad-axis', 'someone-you-loved-chords'],
      sessions: [summary('prog-pop-axis', earlier), summary('prog-sad-axis', now.toISOString())],
      songProgress: {
        'prog-pop-axis': progress('prog-pop-axis', 0.9, earlier),
        'prog-sad-axis': progress('prog-sad-axis', 0.6, now.toISOString()),
        'someone-you-loved-chords': progress('someone-you-loved-chords', 0.3),
      },
      pathCompleted: ['pop-whole-c'],
      chordsKnown: ['C', 'G', 'Am', 'F'],
      practiceLog: [{ date: localDate(now), minutes: 10, sessions: 1 }],
    }));
    renderWithApp(ui, { services, withProfile: false });

    // Hero resumes the most recently practised active song.
    const hero = screen.getByRole('heading', { name: 'The Sad Axis loop', level: 2 }).closest('section') as HTMLElement;
    fireEvent.click(within(hero).getByRole('button', { name: /Continue/ }));
    expect(current()).toEqual({ name: 'practice', songId: 'prog-sad-axis' });

    // Roles: lowest = Stretch, highest = Comfort, middle = Fun.
    const card = (id: string) => document.querySelector(`[data-song="${id}"]`) as HTMLElement;
    expect(within(card('someone-you-loved-chords')).getByText('Stretch')).toBeTruthy();
    expect(within(card('prog-pop-axis')).getByText('Comfort')).toBeTruthy();
    expect(within(card('prog-sad-axis')).getByText('Fun')).toBeTruthy();
    expect(within(card('prog-pop-axis')).getAllByRole('listitem').map(li => li.textContent)).toEqual(['C', 'G', 'Am', 'F']);
    expect(within(card('someone-you-loved-chords')).getByText(/This loop also appears in/)).toBeTruthy();

    // Card actions navigate.
    fireEvent.click(within(card('prog-pop-axis')).getByRole('button', { name: 'Memory game' }));
    expect(current()).toEqual({ name: 'memory', songId: 'prog-pop-axis' });
    fireEvent.click(within(card('prog-pop-axis')).getByRole('button', { name: 'Colour lab' }));
    expect(current()).toEqual({ name: 'colour', songId: 'prog-pop-axis' });

    // Week + progressions.
    expect(screen.getByText(/You played today/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /You can now play \d+ progression/ })).toBeTruthy();

    // Remove with confirm (Keep it first, then Remove).
    fireEvent.click(screen.getByRole('button', { name: 'Remove The Pop Axis loop from your active songs' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(services.profiles.get(p.id)?.activeSongIds).toContain('prog-pop-axis');

    fireEvent.click(screen.getByRole('button', { name: 'Remove The Pop Axis loop from your active songs' }));
    act(() => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' })); });
    expect(services.profiles.get(p.id)?.activeSongIds).toEqual(['prog-sad-axis', 'someone-you-loved-chords']);
    expect(screen.getAllByRole('button', { name: 'Add from Library' })).toHaveLength(1);
  });

  it('falls back to the next path step and lists the repertoire', () => {
    const services = createTestServices();
    const p = services.profiles.create('Ada');
    services.profiles.setLastProfileId(p.id);
    services.profiles.completePathStep(p.id, LEARNING_PATH[0].id);
    services.profiles.update(p.id, q => ({ ...q, repertoire: [{ songId: 'prog-folk', completedAt: new Date().toISOString() }] }));
    renderWithApp(ui, { services, withProfile: false });

    expect(screen.getByText('Next on your path')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    expect(current()).toEqual({ name: 'practice', songId: `path-${LEARNING_PATH[1].id}` });

    fireEvent.click(screen.getByRole('button', { name: /Play .* again/ }));
    expect(current()).toEqual({ name: 'practice', songId: 'prog-folk' });

    fireEvent.click(screen.getByRole('button', { name: 'Play the memory game' }));
    expect(current()).toEqual({ name: 'memory', songId: `path-${LEARNING_PATH[1].id}` });

    fireEvent.click(screen.getByRole('button', { name: 'See the whole path' }));
    expect(current()).toEqual({ name: 'path' });
  });
});

describe('home model', () => {
  it('Continue and roles ignore path exercises left in activeSongIds by older versions', () => {
    const services = createTestServices();
    const base = services.profiles.create('T');
    const step = LEARNING_PATH[0];
    const pathId = `path-${step.id}`;
    const p: Profile = {
      ...base,
      activeSongIds: [pathId, 'prog-pop-axis'],
      sessions: [summary('prog-pop-axis', '2026-11-10T10:00:00.000Z'), summary(pathId, '2026-11-12T10:00:00.000Z')],
      songProgress: { [pathId]: progress(pathId, 0.2), 'prog-pop-axis': progress('prog-pop-axis', 0.9) },
    };
    expect(songRoles(p)).toEqual({});
    expect(continueTarget(p)).toMatchObject({ kind: 'song', songId: 'prog-pop-axis' });
  });

  it('previews one pass of a repeating loop', () => {
    expect(chordPreview(['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F'])).toEqual({ chords: ['C', 'G', 'Am', 'F'], more: false });
    expect(chordPreview(Array.from({ length: 12 }, (_, i) => `X${i}`)).more).toBe(true);
    expect(chordPreview(['C', 'F', 'C', 'F']).chords).toEqual(['C', 'F', 'C', 'F']);
  });

  it('computes roles and week days', () => {
    const services = createTestServices();
    const p = services.profiles.create('T');
    expect(songRoles(p)).toEqual({});
    expect(continueTarget(p).kind).toBe('first');
    const days = weekDays(p, new Date(2026, 10, 14)); // a Saturday
    expect(days.map(d => d.short)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(days[5].isToday).toBe(true);
    expect(days[6].isFuture).toBe(true);
  });
});
