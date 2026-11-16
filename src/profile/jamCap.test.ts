import { describe, it, expect } from 'vitest';
import type { Profile, SessionSummary, SongProgress } from '../core/types';
import { isJamSongId, jamSongId } from '../core/songIds';
import { newSongProgress } from '../practice/coach';
import { MAX_JAM_PROGRESS, MemoryStorage, ProfileStore, STORAGE_KEY, capJamProgress, newId, normalizeProfile } from './store';

/** A distinct jam id per index (synthetic progression ids: the store never resolves them). */
const jam = (i: number): string => jamSongId(`prog-${i}`, 'G', 'pulse');

/** Day `i` of 2026 at noon UTC: larger i = newer. */
const day = (i: number): string => new Date(Date.UTC(2026, 0, 1 + i, 12)).toISOString();

function progress(songId: string, lastPracticed?: string): SongProgress {
  const p = { ...newSongProgress(songId, 0), sessions: 1 };
  return lastPracticed === undefined ? p : { ...p, lastPracticed };
}

/** A complete profile with `n` jam entries (jam(i) practised on day(i)) plus any extra entries, not yet capped. */
function profileWithJams(n: number, extra: Record<string, SongProgress> = {}): Profile {
  const songProgress: Record<string, SongProgress> = { ...extra };
  for (let i = 0; i < n; i++) songProgress[jam(i)] = progress(jam(i), day(i));
  const p = normalizeProfile({ id: 'p1', name: 'Ana', createdAt: '2026-01-01T00:00:00.000Z' });
  if (!p) throw new Error('fixture');
  return { ...p, songProgress };
}

const jamIdsOf = (p: Profile): string[] => Object.keys(p.songProgress).filter(isJamSongId);

function summary(songId: string, startedAt: string): SessionSummary {
  return {
    id: newId('s'),
    songId,
    styleId: 'pulse',
    mode: 'wait',
    handsMode: 'both',
    tempoFactor: 0.7,
    guideLevel: 0,
    startedAt,
    stats: {
      stepsTotal: 20,
      stepsHit: 18,
      wrongNotes: 2,
      timingErrorsMs: [50, 60],
      transitions: [],
      accuracy: 0.9,
      velocityStdDev: 10,
      durationMs: 5 * 60000,
    },
  };
}

describe('capJamProgress', () => {
  it('is 60', () => {
    expect(MAX_JAM_PROGRESS).toBe(60);
  });

  it('keeps the 60 newest of 70 jam entries', () => {
    const p = profileWithJams(70);
    const songProgress = p.songProgress;
    const capped = capJamProgress(p);
    const kept = jamIdsOf(capped);
    expect(kept).toHaveLength(60);
    for (let i = 0; i < 10; i++) expect(capped.songProgress[jam(i)]).toBeUndefined();
    for (let i = 10; i < 70; i++) expect(capped.songProgress[jam(i)]).toBe(songProgress[jam(i)]);
  });

  it('returns the same object when nothing is dropped', () => {
    const p = profileWithJams(60);
    expect(capJamProgress(p)).toBe(p);
    const few = profileWithJams(3);
    expect(capJamProgress(few)).toBe(few);
    // Over the cap, but every jam is protected: nothing to drop.
    const ids = [jam(0), jam(1), jam(2)];
    const allProtected = { ...few, activeSongIds: [jam(0)], repertoire: [{ songId: jam(1), completedAt: '' }, { songId: jam(2), completedAt: '' }] };
    expect(ids.every((id) => allProtected.songProgress[id])).toBe(true);
    expect(capJamProgress(allProtected, 1)).toBe(allProtected);
  });

  it('honours a custom max', () => {
    const p = capJamProgress(profileWithJams(10), 4);
    expect(jamIdsOf(p).sort()).toEqual([jam(6), jam(7), jam(8), jam(9)].sort());
    expect(jamIdsOf(capJamProgress(profileWithJams(5), 0))).toEqual([]);
  });

  it('always keeps active and repertoire jams, even the oldest', () => {
    const base = profileWithJams(70);
    const p = { ...base, activeSongIds: [jam(0)], repertoire: [{ songId: jam(1), completedAt: '2026-02-01' }] };
    const capped = capJamProgress(p);
    expect(jamIdsOf(capped)).toHaveLength(60);
    expect(capped.songProgress[jam(0)]).toBeDefined();
    expect(capped.songProgress[jam(1)]).toBeDefined();
    // The two protected ones count toward the 60, so only the 58 newest of the rest stay.
    for (let i = 2; i < 12; i++) expect(capped.songProgress[jam(i)]).toBeUndefined();
    for (let i = 12; i < 70; i++) expect(capped.songProgress[jam(i)]).toBeDefined();
  });

  it('keeps every protected jam even when they alone exceed the cap', () => {
    const base = profileWithJams(6);
    const p = { ...base, activeSongIds: [jam(0), jam(1), jam(2)], repertoire: [{ songId: jam(3), completedAt: '' }] };
    const capped = capJamProgress(p, 2);
    expect(jamIdsOf(capped).sort()).toEqual([jam(0), jam(1), jam(2), jam(3)].sort());
  });

  it('treats a missing or unparsable lastPracticed as oldest and breaks ties by id', () => {
    const base = profileWithJams(0);
    const same = day(5);
    const songProgress: Record<string, SongProgress> = {
      [jam(1)]: progress(jam(1)), // missing
      [jam(2)]: progress(jam(2), 'not a date'),
      [jam(3)]: progress(jam(3), same),
      [jam(4)]: progress(jam(4), same),
      [jam(5)]: progress(jam(5), day(1)),
    };
    expect(jamIdsOf(capJamProgress({ ...base, songProgress }, 3)).sort()).toEqual([jam(3), jam(4), jam(5)].sort());
    // Tie between jam(3) and jam(4): the smaller id wins.
    expect(jamIdsOf(capJamProgress({ ...base, songProgress }, 1))).toEqual([jam(3) < jam(4) ? jam(3) : jam(4)]);
  });

  it('never touches non-jam entries and keeps the entry order', () => {
    const extra: Record<string, SongProgress> = {};
    const others = ['song-1', 'imported-abc', 'path-step-1', 'course-basics--1', 'jam', 'jamboree'];
    for (let i = 0; i < 80; i++) others.push(`song-${i + 2}`);
    // Old ones: these would all be dropped first if they counted as jams.
    for (const id of others) extra[id] = progress(id, '2000-01-01T00:00:00.000Z');
    const p = profileWithJams(70, extra);
    const capped = capJamProgress(p);
    for (const id of others) expect(capped.songProgress[id]).toBe(p.songProgress[id]);
    expect(Object.keys(capped.songProgress)).toEqual(Object.keys(p.songProgress).filter((id) => !isJamSongId(id) || capped.songProgress[id]));
    expect(jamIdsOf(capped)).toHaveLength(60);
  });

  it('does not mutate its input', () => {
    const p = profileWithJams(0);
    const songProgress: Record<string, SongProgress> = {};
    for (let i = 0; i < 65; i++) songProgress[jam(i)] = progress(jam(i), day(i));
    const input = { ...p, songProgress };
    const before = JSON.stringify(input);
    capJamProgress(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('normalizeProfile applies the jam cap', () => {
  it('caps 70 stored jam entries to the 60 newest', () => {
    const songProgress: Record<string, unknown> = {};
    for (let i = 0; i < 70; i++) songProgress[jam(i)] = { stage: 'pattern', lastPracticed: day(i), sessions: 2 };
    const p = normalizeProfile({ id: 'x', name: 'Ana', songProgress, activeSongIds: [jam(0)] })!;
    expect(jamIdsOf(p)).toHaveLength(60);
    expect(p.songProgress[jam(0)]).toBeDefined(); // active
    expect(p.songProgress[jam(1)]).toBeUndefined();
    expect(p.songProgress[jam(10)]).toBeUndefined();
    expect(p.songProgress[jam(11)]).toBeDefined();
    // Jams are songs, not exercises: they keep their active slot.
    expect(p.activeSongIds).toEqual([jam(0)]);
  });

  it('loads an old save (no jams) deep-equal to before', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    const ana = store.create('Ana');
    store.setActiveSongs(ana.id, ['song-1', 'song-2']);
    store.addToRepertoire(ana.id, 'song-3', new Date(2026, 0, 2));
    for (let i = 0; i < 80; i++) store.recordSession(ana.id, summary(`song-${i}`, day(i)), ['G', 'C']);
    store.recordSession(ana.id, summary('path-step-1', day(90)), []);
    store.setMemoryBest(ana.id, 'song-1', 3);
    const saved = storage.getItem(STORAGE_KEY)!;
    const before = (JSON.parse(saved) as { profiles: Profile[] }).profiles[0];

    expect(normalizeProfile(JSON.parse(JSON.stringify(before)))).toEqual(before);
    const reloaded = new ProfileStore(storage);
    expect(reloaded.get(ana.id)).toEqual(before);
    expect(Object.keys(reloaded.get(ana.id)!.songProgress)).toHaveLength(81);
  });
});

describe('ProfileStore.recordSession applies the jam cap', () => {
  function storeWith60Jams(): { storage: MemoryStorage; store: ProfileStore; id: string } {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    const { id } = store.create('Ana');
    store.update(id, (p) => {
      const songProgress = { ...p.songProgress };
      for (let i = 0; i < 60; i++) songProgress[jam(i)] = progress(jam(i), day(i));
      return { ...p, songProgress, memoryBest: { [jam(0)]: 2 } };
    });
    store.recordSession(id, summary(jam(0), day(0)), []); // a session for the oldest jam
    return { storage, store, id };
  }

  it('drops the oldest when the 61st jam is played', () => {
    const { storage, store, id } = storeWith60Jams();
    expect(jamIdsOf(store.get(id)!)).toHaveLength(60);

    const after = store.recordSession(id, summary(jam(60), day(100)), ['G']);
    expect(jamIdsOf(after)).toHaveLength(60);
    expect(after.songProgress[jam(60)]?.sessions).toBe(1);
    expect(after.songProgress[jam(0)]).toBeUndefined();
    for (let i = 1; i < 60; i++) expect(after.songProgress[jam(i)]).toBeDefined();
    // memoryBest and sessions of the dropped jam are left alone.
    expect(after.memoryBest[jam(0)]).toBe(2);
    expect(after.sessions.some((s) => s.songId === jam(0))).toBe(true);
    // Stored that way too.
    expect(store.get(id)).toEqual(after);
    expect(jamIdsOf(new ProfileStore(storage).get(id)!)).toHaveLength(60);
  });

  it('keeps an old active jam and drops the next oldest instead', () => {
    const { store, id } = storeWith60Jams();
    store.addActiveSong(id, jam(0));
    const after = store.recordSession(id, summary(jam(60), day(100)), []);
    expect(after.songProgress[jam(0)]).toBeDefined();
    expect(after.songProgress[jam(1)]).toBeUndefined();
    expect(jamIdsOf(after)).toHaveLength(60);
  });

  it('drops nothing when replaying a known jam or playing a non-jam song', () => {
    const { store, id } = storeWith60Jams();
    const replay = store.recordSession(id, summary(jam(30), day(100)), []);
    expect(jamIdsOf(replay)).toHaveLength(60);
    expect(replay.songProgress[jam(0)]).toBeDefined();
    const other = store.recordSession(id, summary('song-1', day(101)), []);
    expect(jamIdsOf(other)).toHaveLength(60);
    expect(other.songProgress['song-1']).toBeDefined();
  });
});

describe('export / import with jams', () => {
  it('round-trips a profile with jam progress', () => {
    const src = new ProfileStore(new MemoryStorage());
    const { id } = src.create('Ana');
    for (let i = 0; i < 61; i++) src.recordSession(id, summary(jam(i), day(i)), []);
    src.addActiveSong(id, jam(1));
    src.addToRepertoire(id, jam(2), new Date(2026, 5, 1));
    const exported = src.get(id)!;
    expect(jamIdsOf(exported)).toHaveLength(60);
    expect(exported.songProgress[jam(0)]).toBeUndefined();

    const dst = new ProfileStore(new MemoryStorage());
    const imported = dst.importProfile(src.exportProfile(id));
    expect(imported).toEqual(exported);
    expect(dst.get(id)).toEqual(exported);
  });

  it('caps an imported file with too many jams', () => {
    const songProgress: Record<string, unknown> = {};
    for (let i = 0; i < 70; i++) songProgress[jam(i)] = { stage: 'chords', lastPracticed: day(i) };
    const dst = new ProfileStore(new MemoryStorage());
    const p = dst.importProfile(JSON.stringify({ app: 'piano-tutor', version: 1, profile: { id: 'imp', name: 'Ben', songProgress, repertoire: [{ songId: jam(0), completedAt: '' }] } }));
    expect(jamIdsOf(p)).toHaveLength(60);
    expect(p.songProgress[jam(0)]).toBeDefined();
    expect(p.songProgress[jam(10)]).toBeUndefined();
    expect(p.songProgress[jam(11)]).toBeDefined();
  });
});
