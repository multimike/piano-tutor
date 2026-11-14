import { describe, it, expect, vi } from 'vitest';
import { indexedDB, IDBKeyRange } from 'fake-indexeddb';
import type { Recording } from '../core/types';
import { RECORDINGS_STORE, RecordingStore } from './recordings';

let dbCounter = 0;
function freshName(): string {
  dbCounter += 1;
  return `piano-tutor-test-${dbCounter}-${Math.random().toString(36).slice(2)}`;
}

function rec(id: string, profileId: string, songId: string, createdAt: string, notes = 1): Recording {
  return {
    id,
    profileId,
    songId,
    createdAt,
    bpm: 90,
    notes: Array.from({ length: notes }, (_, i) => ({ midi: 60 + i, velocity: 80, startMs: i * 500, durMs: 400 })),
  };
}

type Variant = { label: string; make: () => RecordingStore };
const variants: Variant[] = [
  { label: 'IndexedDB (with key range)', make: () => new RecordingStore(freshName(), indexedDB, IDBKeyRange) },
  { label: 'IndexedDB (no key range)', make: () => new RecordingStore(freshName(), indexedDB) },
  { label: 'in-memory fallback', make: () => new RecordingStore(freshName()) },
];

for (const { label, make } of variants) {
  describe(`RecordingStore — ${label}`, () => {
    it('saves, gets, overwrites and removes', async () => {
      const store = make();
      const r = rec('r1', 'p1', 's1', '2026-11-01T10:00:00.000Z', 3);
      await store.save(r);
      const got = await store.get('r1');
      expect(got).toEqual(r);
      expect(got).not.toBe(r);
      expect(got?.notes.map((n) => n.midi)).toEqual([60, 61, 62]);
      expect(await store.get('missing')).toBeUndefined();

      await store.save({ ...r, bpm: 120 });
      expect((await store.get('r1'))?.bpm).toBe(120);
      expect(await store.list('p1')).toHaveLength(1);

      await store.remove('r1');
      expect(await store.get('r1')).toBeUndefined();
      await store.remove('r1'); // removing again is harmless
    });

    it('stores a copy (later mutation of the input does not leak in)', async () => {
      const store = make();
      const r = rec('r1', 'p1', 's1', '2026-11-01T10:00:00.000Z');
      await store.save(r);
      r.notes.push({ midi: 72, velocity: 1, startMs: 0, durMs: 1 });
      expect((await store.get('r1'))?.notes).toHaveLength(1);
    });

    it('lists by profile and song, newest last', async () => {
      const store = make();
      await store.save(rec('c', 'p1', 's1', '2026-11-03T10:00:00.000Z'));
      await store.save(rec('a', 'p1', 's1', '2026-11-01T10:00:00.000Z'));
      await store.save(rec('b', 'p1', 's2', '2026-11-02T10:00:00.000Z'));
      await store.save(rec('z', 'p2', 's1', '2026-10-01T10:00:00.000Z'));
      await store.save(rec('d', 'p1', 's1', '2026-11-03T10:00:00.000Z')); // same time as 'c' → by id

      expect((await store.list('p1')).map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
      expect((await store.list('p1', 's1')).map((r) => r.id)).toEqual(['a', 'c', 'd']);
      expect((await store.list('p1', 's2')).map((r) => r.id)).toEqual(['b']);
      expect((await store.list('p2')).map((r) => r.id)).toEqual(['z']);
      expect(await store.list('nobody')).toEqual([]);
      expect(await store.list('p1', 'nosong')).toEqual([]);
    });

    it('firstAndLatest returns Day 1 and today', async () => {
      const store = make();
      expect(await store.firstAndLatest('p1', 's1')).toEqual({});
      await store.save(rec('mid', 'p1', 's1', '2026-11-05T10:00:00.000Z'));
      const only = await store.firstAndLatest('p1', 's1');
      expect(only.first?.id).toBe('mid');
      expect(only.latest?.id).toBe('mid');

      await store.save(rec('last', 'p1', 's1', '2026-11-14T18:00:00.000Z'));
      await store.save(rec('first', 'p1', 's1', '2026-11-01T09:00:00.000Z', 4));
      await store.save(rec('other-song', 'p1', 's2', '2026-12-01T09:00:00.000Z'));
      await store.save(rec('other-profile', 'p2', 's1', '2025-01-01T09:00:00.000Z'));
      const fl = await store.firstAndLatest('p1', 's1');
      expect(fl.first?.id).toBe('first');
      expect(fl.first?.notes).toHaveLength(4);
      expect(fl.latest?.id).toBe('last');
    });

    it('removeAllForProfile deletes only that profile', async () => {
      const store = make();
      await store.save(rec('a', 'p1', 's1', '2026-11-01T10:00:00.000Z'));
      await store.save(rec('b', 'p1', 's2', '2026-11-02T10:00:00.000Z'));
      await store.save(rec('c', 'p2', 's1', '2026-11-03T10:00:00.000Z'));
      await store.removeAllForProfile('p1');
      expect(await store.list('p1')).toEqual([]);
      expect((await store.list('p2')).map((r) => r.id)).toEqual(['c']);
      await store.removeAllForProfile('nobody');
    });

    it('rejects recordings without the required fields', async () => {
      const store = make();
      await expect(store.save({ ...rec('', 'p1', 's1', 'x') })).rejects.toThrow(/id/);
      const noNotes = { ...rec('n', 'p1', 's1', 'x') } as unknown as Record<string, unknown>;
      delete noNotes.notes;
      await expect(store.save(noNotes as unknown as Recording)).rejects.toThrow(/notes/);
    });
  });
}

describe('RecordingStore persistence & fallback', () => {
  it('persists across store instances on the same database', async () => {
    const name = freshName();
    const a = new RecordingStore(name, indexedDB, IDBKeyRange);
    expect(await a.persistent()).toBe(true);
    await a.save(rec('r1', 'p1', 's1', '2026-11-01T10:00:00.000Z'));
    a.close();
    const b = new RecordingStore(name, indexedDB, IDBKeyRange);
    expect((await b.get('r1'))?.id).toBe('r1');
    expect((await b.firstAndLatest('p1', 's1')).first?.id).toBe('r1');
  });

  it('creates the recordings store and indexes', async () => {
    const name = freshName();
    const store = new RecordingStore(name, indexedDB);
    await store.list('p');
    store.close();
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const os = db.transaction(RECORDINGS_STORE, 'readonly').objectStore(RECORDINGS_STORE);
    expect(os.keyPath).toBe('id');
    expect([...os.indexNames].sort()).toEqual(['profileId', 'profileId_songId', 'profileId_songId_createdAt']);
    expect(os.index('profileId_songId').keyPath).toEqual(['profileId', 'songId']);
    db.close();
  });

  it('falls back to memory when no IndexedDB exists', async () => {
    const store = new RecordingStore();
    expect(await store.persistent()).toBe(false);
    await store.save(rec('r1', 'p1', 's1', '2026-11-01T10:00:00.000Z'));
    expect((await store.list('p1')).map((r) => r.id)).toEqual(['r1']);
  });

  it('falls back to memory when opening the database fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const broken = {
      open: () => {
        throw new Error('SecurityError');
      },
    } as unknown as IDBFactory;
    const store = new RecordingStore('x', broken);
    expect(await store.persistent()).toBe(false);
    await store.save(rec('r1', 'p1', 's1', '2026-11-01T10:00:00.000Z'));
    expect((await store.get('r1'))?.id).toBe('r1');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

for (const { label, make } of variants) {
  describe(`RecordingStore.removeOrphans — ${label}`, () => {
    it('removes recordings of profiles that no longer exist and keeps the rest', async () => {
      const store = make();
      await store.save(rec('a1', 'alive', 's1', '2026-11-01T10:00:00.000Z'));
      await store.save(rec('g1', 'gone', 's1', '2026-11-01T10:00:00.000Z'));
      await store.save(rec('g2', 'gone', 's2', '2026-11-02T10:00:00.000Z'));
      await store.save(rec('x1', 'also-gone', 's1', '2026-11-03T10:00:00.000Z'));
      expect(await store.removeOrphans(['alive', 'never-recorded'])).toBe(3);
      expect((await store.list('alive')).map((r) => r.id)).toEqual(['a1']);
      expect(await store.list('gone')).toEqual([]);
      expect(await store.get('x1')).toBeUndefined();
      expect(await store.removeOrphans(['alive'])).toBe(0);
    });
  });
}
