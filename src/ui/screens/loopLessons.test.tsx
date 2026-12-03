// @vitest-environment jsdom
/**
 * Chord loops and carols: the intro page (chords you hear and see), the band step that opens Practice at
 * a level, the lesson banner in Practice, the level picker and easy chords — and no light controls
 * anywhere without a lit-key keyboard.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Profile, SessionSummary } from '../../core/types';
import { useApp } from '../AppContext';
import { createTestServices, renderWithApp, settle } from '../testUtils';
import { LessonScreen } from './LessonScreen';
import { PracticeScreen } from './PracticeScreen';
import { PracticeLessonBanner } from './practice/PracticeLessonBanner';
import type { SessionResult } from './practice/usePracticeSession';
import { fakeLights } from './lesson/testCourse';

afterEach(() => { vi.restoreAllMocks(); });

function Probe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as Record<string, unknown>;

const withLitKeys = (p: Profile): Profile => ({ ...p, settings: { ...p.settings, lights: { ...p.settings.lights, enabled: true, outputId: 'out-1' } } });

describe('a Chord loops lesson', () => {
  it('opens on the intro page: chords you tap to hear and see, the mood, famous songs and rhythms — nothing lit', async () => {
    const r = renderWithApp(<><LessonScreen courseId="chord-loops" lessonId="cl-pop-axis" /><Probe /></>);
    await settle();
    const lights = fakeLights();
    r.services.lights = lights.driver;
    expect(screen.getByRole('heading', { level: 2, name: 'Meet the loop' })).toBeTruthy();
    expect(screen.getByText('I – V – vi – IV')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Rhythms that suit it' })).toBeTruthy();
    const chips = screen.getByRole('list', { name: /The chords/ });
    // The first chord is shown before anything is tapped; tapping G plays it and shows G B D.
    const marked = () => [...r.container.querySelectorAll('.ls-chip-keys .pk-colour')].map(el => Number((el as HTMLElement).dataset.midi)).sort((a, b) => a - b);
    expect(new Set(marked().map(m => m % 12))).toEqual(new Set([0, 4, 7]));
    const play = vi.spyOn(r.services.audio, 'playNotes');
    fireEvent.click(within(chips).getByRole('button', { name: /^G/ }));
    expect(play).toHaveBeenCalledTimes(1);
    expect(new Set(marked().map(m => m % 12))).toEqual(new Set([7, 11, 2]));
    expect(lights.renders).toHaveLength(0);
    expect(r.container.querySelectorAll('.pk-now').length).toBe(0);
    // The intro needs nothing answered: Next is open.
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('the band step opens Practice on the loop at the chosen level and rhythm, linked back to the lesson', async () => {
    renderWithApp(<><LessonScreen courseId="chord-loops" lessonId="cl-pop-axis" stepId="band" /><Probe /></>);
    await settle();
    expect(screen.getByRole('heading', { level: 2, name: 'Play it with the band' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Broken ballad' }));
    fireEvent.click(screen.getByRole('button', { name: /^2 · With the band/ }));
    fireEvent.click(screen.getByRole('button', { name: /Start practising/ }));
    expect(current()).toEqual({
      name: 'practice', songId: 'prog-pop-axis', styleId: 'broken', playLevel: 2,
      lesson: { courseId: 'chord-loops', lessonId: 'cl-pop-axis', stepId: 'band' },
    });
  });
});

describe('Practice: levels, easy chords and lights', () => {
  it('without a lit-key keyboard there is no light choice; with one there is', async () => {
    const { unmount } = renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    expect(screen.getByRole('group', { name: 'Level' })).toBeTruthy();
    expect(screen.queryByLabelText('Guide lights')).toBeNull();
    expect(screen.queryByText(/fewer lights/)).toBeNull();
    unmount();

    const services = createTestServices();
    const p = services.profiles.create('Lit', '🎹');
    services.profiles.setLastProfileId(p.id);
    services.profiles.update(p.id, withLitKeys);
    renderWithApp(<PracticeScreen songId="prog-pop-axis" />, { services, withProfile: false });
    await settle();
    expect(screen.getByLabelText('Guide lights')).toBeTruthy();
    expect(screen.getByText(/fewer lights/)).toBeTruthy();
  });

  it('a level sets hands, mode and speed in one tap', async () => {
    renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^1 · First go/ }));
    expect(screen.getByRole('button', { name: /^1 · First go/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Wait for me' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Right' }).getAttribute('aria-pressed')).toBe('true');
    // Changing a setting by hand leaves the levels unpressed.
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    expect(screen.getByRole('button', { name: /^1 · First go/ }).getAttribute('aria-pressed')).toBe('false');
  });

  it('opened at level 1 on a carol with sevenths, it starts with easy chords (G7 → G); the chord strip shows them', async () => {
    renderWithApp(<PracticeScreen songId="carol-jingle-bells" playLevel={1} />);
    await settle();
    expect(screen.getByRole('button', { name: 'Easy chords' }).getAttribute('aria-pressed')).toBe('true');
    const strip = document.querySelector('.pr-strip') as HTMLElement;
    expect(strip.textContent).not.toMatch(/G7|D7/);
    fireEvent.click(screen.getByRole('button', { name: 'As written' }));
    expect((document.querySelector('.pr-strip') as HTMLElement).textContent).toMatch(/G7/);
  });

  it('choosing another rhythm keeps the lesson link and the level being played', async () => {
    const link = { courseId: 'chord-loops', lessonId: 'cl-pop-axis', stepId: 'band' };
    renderWithApp(<><PracticeScreen songId="prog-pop-axis" playLevel={2} lesson={link} /><Probe /></>);
    await settle();
    const remix = [...document.querySelectorAll<HTMLButtonElement>('.pr-remix-list button')].find(b => /Pop drive/.test(b.textContent ?? ''));
    expect(remix).toBeTruthy();
    fireEvent.click(remix!);
    expect(current()).toMatchObject({ name: 'practice', songId: 'prog-pop-axis', styleId: 'pop8', playLevel: 2, lesson: link });
  });

  it('songs without sevenths have no Chords choice', async () => {
    renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    expect(screen.queryByRole('button', { name: 'Easy chords' })).toBeNull();
  });
});

describe('the lesson banner in Practice', () => {
  const summary = (accuracy: number, extra: Partial<SessionSummary> = {}): SessionSummary => ({
    id: `s-${accuracy}`, songId: 'prog-pop-axis', styleId: 'pulse', mode: 'playalong', handsMode: 'right', tempoFactor: 0.7, guideLevel: 0,
    startedAt: new Date().toISOString(),
    stats: { stepsTotal: 16, stepsHit: Math.round(16 * accuracy), wrongNotes: 0, timingErrorsMs: [], transitions: [], accuracy, velocityStdDev: 5, durationMs: 40_000 },
    ...extra,
  });
  const result = (s: SessionSummary) => ({ summary: s } as unknown as SessionResult);
  const link = { courseId: 'chord-loops', lessonId: 'cl-pop-axis', stepId: 'band' };

  it('saves the band step once a session counts (any level, 70% or better) and says which level it was', async () => {
    const r = renderWithApp(<><PracticeLessonBanner link={link} songId="prog-pop-axis" result={null} /><Probe /></>);
    await settle();
    expect(screen.getByText('Play it through with the band at 70% or better — any level.')).toBeTruthy();
    r.rerender(<><PracticeLessonBanner link={link} songId="prog-pop-axis" result={result(summary(0.5))} /><Probe /></>);
    expect(r.services.profiles.get(r.profile!.id)!.courses['chord-loops']?.current?.results.band).toBeUndefined();
    // A take that does not count says why.
    expect(screen.getByText(/Nearly — that one was 50%/)).toBeTruthy();
    act(() => { r.rerender(<><PracticeLessonBanner link={link} songId="prog-pop-axis" result={result(summary(0.9))} /><Probe /></>); });
    expect(r.services.profiles.get(r.profile!.id)!.courses['chord-loops']?.current?.results.band).toBe(0.9);
    expect(screen.getByText(/you played it at level 2/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to lesson' }));
    expect(current()).toEqual({ name: 'lesson', courseId: 'chord-loops', lessonId: 'cl-pop-axis', stepId: 'band' });
  });
});
