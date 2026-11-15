// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '../../courses/recap';
import { localDate, type ProfileStore } from '../../profile/store';
import { useApp } from '../AppContext';
import { createTestServices, pressKey, renderWithApp, settle } from '../testUtils';
import { fakeLights } from './lesson/testCourse';
import { RecapScreen } from './RecapScreen';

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

/** Create the profile and its saved state BEFORE the screen mounts (Recap captures its cards on mount). */
function setup(prep: (store: ProfileStore, id: string) => void, ui: ReactElement = <><RecapScreen /><ScreenProbe /></>) {
  const services = createTestServices();
  const p = services.profiles.create('Sam', '🎹');
  services.profiles.setLastProfileId(p.id);
  prep(services.profiles, p.id);
  const r = renderWithApp(ui, { services, withProfile: false });
  return { ...r, id: p.id, store: services.profiles };
}

const DUE_KEYS = ['tc-basics:c1', 'tc-basics:c2', 'tc-next:c1', 'tc-next:c2', 'tc-next:c3'];

describe('RecapScreen', () => {
  it('runs due cards once each (deduped), saves answers, and a "can\'t play now" skip changes nothing', async () => {
    const { store, id, services } = setup((s, pid) => { s.scheduleCards(pid, DUE_KEYS, addDays(today(), -3), 1); });
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Recap' })).toBeTruthy();
    // tc-next:c2 (same question as tc-basics:c1) and tc-next:c3 (same generator as tc-next:c1) are deduped.
    expect(screen.getByRole('heading', { name: 'Card 1 of 3' })).toBeTruthy();
    expect(screen.getByText('From: Test Course · Basics')).toBeTruthy();
    const lights = fakeLights();
    services.lights = lights.driver;

    // Card 1: a quiz, right → box 2.
    click(/Press it now/);
    expect(lights.renders.filter(f => f.now.length > 0)).toHaveLength(0);
    expect(store.get(id)!.recap['tc-basics:c1']).toMatchObject({ box: 2, due: addDays(today(), 3), reviews: 1 });
    click('Next card');

    // Card 2: a play card, skipped → unchanged.
    const before = store.get(id)!.recap['tc-basics:c2'];
    expect(screen.getByText(/No piano connected/)).toBeTruthy();
    click("Skip — can't play now");
    expect(store.get(id)!.recap['tc-basics:c2']).toEqual(before);
    click('Next card');

    // Card 3: one generated question.
    expect(screen.getByText('From: Test Course · Next lesson')).toBeTruthy();
    fireEvent.click(document.querySelector('.ls-opt') as HTMLElement);
    const drill = store.get(id)!.recap['tc-next:c1'];
    expect(drill.reviews).toBe(1);
    const right = drill.box === 2;
    click('Finish');

    expect(screen.getByText(new RegExp(`^${right ? 2 : 1} of 2 remembered\\.`))).toBeTruthy();
    expect(screen.getByText(/Skipped cards stay as they were/)).toBeTruthy();
    // The deduped twins were answered with their shown card, so they don't come back today.
    expect(store.get(id)!.recap['tc-next:c2']).toMatchObject({ box: 2, reviews: 1 });
    expect(store.get(id)!.recap['tc-next:c3'].reviews).toBe(1);
    expect(store.get(id)!.recap['tc-next:c3'].due > today()).toBe(true);
    // Only the skipped play card is still due today (that's the "more cards" the summary means).
    const stillDue = Object.entries(store.get(id)!.recap).filter(([, c]) => c.due <= today()).map(([k]) => k);
    expect(stillDue).toEqual(['tc-basics:c2']);
    click('Back to courses');
    expect(probe()).toEqual({ name: 'courses' });
  });

  it('a play card answered on screen counts; two misses count as not remembered (box 1)', async () => {
    const { store, id, services } = setup((s, pid) => { s.scheduleCards(pid, ['tc-basics:c2'], addDays(today(), -10), 3); });
    await settle();
    expect(screen.getByRole('heading', { name: 'Card 1 of 1' })).toBeTruthy();
    pressKey(services, 61);
    pressKey(services, 61, false);
    pressKey(services, 62);
    pressKey(services, 62, false);
    expect(store.get(id)!.recap['tc-basics:c2']).toMatchObject({ box: 1, lapses: 1, due: addDays(today(), 1) });
    click('Finish');
    expect(screen.getByText(/0 of 1 remembered\. Next recap: tomorrow\./)).toBeTruthy();
  });

  it('reconciles done lessons without cards; nothing due → empty state; practise anyway writes nothing', async () => {
    const { store, id } = setup((s, pid) => {
      s.completeLesson(pid, 'tc', 'tc-next', 1, today(), ['tc-next:c1', 'tc-next:c2', 'tc-next:c3']);
      s.update(pid, p => ({ ...p, recap: {} }));
    });
    await settle();
    // Scheduled on mount (box 2 → due in 3 days), so nothing is due today.
    const recap = store.get(id)!.recap;
    expect(Object.keys(recap).sort()).toEqual(['tc-next:c1', 'tc-next:c2', 'tc-next:c3']);
    expect(recap['tc-next:c1']).toMatchObject({ box: 2, due: addDays(today(), 3) });
    expect(screen.getByText('Nothing to recap today')).toBeTruthy();
    expect(screen.getByText(/^Your next cards are due on [A-Z][a-z]+day\.$/)).toBeTruthy();

    const snapshot = JSON.stringify(store.get(id)!.recap);
    click('Practise a few anyway');
    expect(screen.getByText(/Practice run — nothing is saved/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Card 1 of 2' })).toBeTruthy();
    fireEvent.click(document.querySelector('.ls-opt') as HTMLElement);
    click('Next card');
    click(/Press it now/);
    click('Finish');
    expect(screen.getByText(/This was a practice run/)).toBeTruthy();
    expect(JSON.stringify(store.get(id)!.recap)).toBe(snapshot);
  });

  it('moves keyboard focus to each new card, then to the summary', async () => {
    setup((s, pid) => { s.scheduleCards(pid, ['tc-basics:c1', 'tc-practice:c1'], addDays(today(), -2), 1); });
    await settle();
    const first = screen.getByRole('heading', { name: 'Card 1 of 2' });
    expect(document.activeElement).not.toBe(first); // not on mount
    click(/Press it now/);
    const nextBtn = screen.getByRole('button', { name: 'Next card' });
    nextBtn.focus();
    fireEvent.click(nextBtn);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Card 2 of 2' }));
    click(/^4$/);
    click('Finish');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'All done' }));
  });

  it('with no cards at all it explains where cards come from', async () => {
    setup(() => undefined);
    await settle();
    expect(screen.getByText('Nothing to recap today')).toBeTruthy();
    expect(screen.getByText('Finish a lesson and its key ideas will come back here.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Practise a few anyway' })).toBeNull();
  });
});
