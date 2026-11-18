import { describe, expect, it, vi } from 'vitest';
import type { Profile, TodayPlan } from '../core/types';
import { MemoryStorage, ProfileStore, STORAGE_KEY, normalizeProfile, normalizeTodayPlan } from './store';

const TODAY = '2026-11-18';

const PLAN: TodayPlan = {
  date: TODAY,
  done: ['warmup'],
  items: [
    { id: 'warmup', kind: 'warmup', title: 'Quick recap', why: 'A few quick cards.', minutes: 2, target: { name: 'recap' } },
    { id: 'new', kind: 'new', title: 'The C chord', why: 'The next lesson in First Steps.', minutes: 4, target: { name: 'lesson', courseId: 'first-steps', lessonId: 'fs-c-chord' }, from: 'p1:1' },
    { id: 'song', kind: 'song', title: 'The Pop Axis loop', why: 'Your stretch song.', minutes: 4, target: { name: 'practice', songId: 'prog-pop-axis' } },
    { id: 'high', kind: 'high', title: 'The Folk loop', why: 'Feels good.', minutes: 2, target: { name: 'practice', songId: 'prog-folk' } },
  ],
};

function load(fields: Record<string, unknown>): Profile {
  const storage = new MemoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profiles: [{ id: 'p', name: 'Ana', ...fields }] }));
  return new ProfileStore(storage).get('p') as Profile;
}

describe("today's session: the stored plan", () => {
  it('older saves load without the field (it stays absent)', () => {
    const p = load({});
    expect(p.today).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(p, 'today')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(normalizeProfile({ id: 'x' }), 'today')).toBe(false);
  });

  it('a good plan is kept exactly, and normalising twice changes nothing', () => {
    expect(load({ today: PLAN }).today).toEqual(PLAN);
    expect(normalizeTodayPlan(normalizeTodayPlan(PLAN))).toEqual(PLAN);
    const first = { ...PLAN, first: true as const, done: [] };
    expect(normalizeTodayPlan(first)).toEqual(first);
  });

  it('a corrupt plan is dropped whole', () => {
    for (const bad of [
      'tomorrow', 42, null, [],
      { ...PLAN, date: 'today' },
      { ...PLAN, date: undefined },
      { ...PLAN, items: 'none' },
      { ...PLAN, items: [] },
      { ...PLAN, items: [{ id: 'new', kind: 'new', title: 'No target', why: '', minutes: 4 }] },
    ]) {
      const p = load({ today: bad });
      expect(p.today, JSON.stringify(bad)).toBeUndefined();
      expect(p.name).toBe('Ana'); // the rest of the profile is fine
    }
  });

  it('unusable items are dropped, the rest is tidied', () => {
    const p = load({
      today: {
        date: TODAY,
        first: 'yes',
        done: ['song', 'song', 'gone', 7],
        items: [
          { id: 'x', kind: 'high', title: 'Comfort', why: 5, minutes: 2.4, target: { name: 'practice', songId: 'prog-folk', extra: 1 } },
          { id: 'song', kind: 'song', title: 'A song', why: 'Why not.', minutes: 9999, target: { name: 'practice', songId: 'prog-pop-axis' }, from: 3 },
          { id: 'song2', kind: 'song', title: 'A second song', why: '', minutes: 4, target: { name: 'practice', songId: 'prog-sad-axis' } },
          { id: 'new', kind: 'new', title: 'Bad lesson', why: '', minutes: 4, target: { name: 'lesson', lessonId: 'fs-c-chord' } },
          { id: 'warmup', kind: 'warmup', title: '', why: '', minutes: 2, target: { name: 'recap' } },
          { id: 'w', kind: 'warmup', title: 'No minutes', why: '', minutes: 0, target: { name: 'recap' } },
          { id: 'j', kind: 'jam', title: 'Not a slot', why: '', minutes: 2, target: { name: 'practice', songId: 'prog-folk' } },
          { id: 'm', kind: 'warmup', title: 'Unknown screen', why: '', minutes: 2, target: { name: 'settings' } },
          'nonsense',
        ],
      },
    });
    expect(p.today).toEqual({
      date: TODAY,
      done: ['song'],
      items: [
        // Slot order, one per kind (the first wins), the id is the kind, minutes rounded and capped.
        { id: 'song', kind: 'song', title: 'A song', why: 'Why not.', minutes: 240, target: { name: 'practice', songId: 'prog-pop-axis' } },
        { id: 'high', kind: 'high', title: 'Comfort', why: '', minutes: 2, target: { name: 'practice', songId: 'prog-folk' } },
      ],
    });
  });

  it('round-trips through export and import', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.setTodayPlan(p.id, PLAN);
    const json = store.exportProfile(p.id);
    expect(JSON.parse(json).profile.today).toEqual(PLAN);

    const other = new ProfileStore(new MemoryStorage());
    expect(other.importProfile(json).today).toEqual(PLAN);
    // The same file into the store it came from: a copy, plan included.
    const copy = store.importProfile(json);
    expect(copy.id).not.toBe(p.id);
    expect(copy.today).toEqual(PLAN);
  });

  it('an import with a corrupt plan still works: the plan is dropped', () => {
    const store = new ProfileStore(new MemoryStorage());
    const imported = store.importProfile(JSON.stringify({ app: 'piano-tutor', version: 1, profile: { id: 'old', name: 'Old', today: { date: 'x', items: 3 } } }));
    expect(imported.name).toBe('Old');
    expect(imported.today).toBeUndefined();
    expect(store.importProfile(JSON.stringify({ id: 'older', name: 'Older', today: 'yes please' })).today).toBeUndefined();
  });

  it('survives a reload from storage', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    store.setTodayPlan(p.id, PLAN);
    expect(new ProfileStore(storage).get(p.id)?.today).toEqual(PLAN);
  });
});

describe("today's session: store helpers", () => {
  it('setTodayPlan stores a plan once per day and replaces it the next day', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    const cb = vi.fn();
    store.subscribe(cb);

    expect(store.setTodayPlan(p.id, { ...PLAN, done: [] }).today?.items).toHaveLength(4);
    expect(cb).toHaveBeenCalledTimes(1);

    // The same day: the stored plan stays, nothing is written.
    const other: TodayPlan = { date: TODAY, done: [], items: [PLAN.items[2]] };
    expect(store.setTodayPlan(p.id, other).today?.items).toHaveLength(4);
    expect(cb).toHaveBeenCalledTimes(1);

    // The next day: replaced.
    const next: TodayPlan = { date: '2026-11-19', done: [], items: [PLAN.items[2]] };
    expect(store.setTodayPlan(p.id, next).today).toEqual(next);
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it('setTodayPlan never stores an empty or broken plan', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    const cb = vi.fn();
    store.subscribe(cb);
    expect(store.setTodayPlan(p.id, { date: TODAY, done: [], items: [] }).today).toBeUndefined();
    expect(store.setTodayPlan(p.id, { ...PLAN, date: 'soon' }).today).toBeUndefined();
    expect(cb).not.toHaveBeenCalled();
  });

  it('markTodayDone ticks an item of today\'s plan once, and nothing else', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    expect(store.markTodayDone(p.id, 'song', TODAY).today).toBeUndefined(); // no plan yet
    store.setTodayPlan(p.id, { ...PLAN, done: [] });
    const cb = vi.fn();
    store.subscribe(cb);

    expect(store.markTodayDone(p.id, 'song', TODAY).today?.done).toEqual(['song']);
    expect(cb).toHaveBeenCalledTimes(1);
    store.markTodayDone(p.id, 'song', TODAY); // already ticked
    store.markTodayDone(p.id, 'nope', TODAY); // not an item
    store.markTodayDone(p.id, 'new', '2026-11-19'); // not this plan's day
    expect(cb).toHaveBeenCalledTimes(1);
    expect(store.get(p.id)?.today?.done).toEqual(['song']);
    expect(() => store.markTodayDone(p.id, 'new', 'today')).toThrow('Invalid date');
  });
});
