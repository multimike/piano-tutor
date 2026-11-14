import { describe, it, expect, vi } from 'vitest';
import type { NoteEvent, Profile, Recording, SessionStats, SessionSummary, Song } from '../core/types';
import { MAX_ACTIVE_SONGS } from '../core/types';
import { DEFAULT_LIGHT_CONFIG } from '../lights/drivers';
import { START_TEMPO } from '../practice/coach';
import {
  CORRUPT_BACKUP_KEY,
  LAST_PROFILE_KEY,
  MAX_SESSIONS_KEPT,
  MemoryStorage,
  ProfileStore,
  STORAGE_KEY,
  defaultSettings,
  localDate,
  newId,
  normalizeProfile,
  type KVStorage,
  type StorageEventLike,
  type StorageEventSource,
  StorageFullError,
} from './store';

function stats(over: Partial<SessionStats> = {}): SessionStats {
  return {
    stepsTotal: 20,
    stepsHit: 18,
    wrongNotes: 2,
    timingErrorsMs: [50, 60, 70],
    transitions: [{ key: 'G→Am', gapsMs: [180, 200, 220] }],
    accuracy: 0.9,
    velocityStdDev: 10,
    durationMs: 5 * 60000,
    ...over,
  };
}

function summary(over: Partial<SessionSummary> = {}, statsOver: Partial<SessionStats> = {}): SessionSummary {
  return {
    id: newId('s'),
    songId: 'song-1',
    styleId: 'whole-notes',
    mode: 'wait',
    handsMode: 'both',
    tempoFactor: 0.7,
    guideLevel: 0,
    startedAt: new Date(2026, 10, 14, 18, 30).toISOString(),
    stats: stats(statsOver),
    ...over,
  };
}

function song(id: string): Song {
  return {
    id,
    title: `Imported ${id}`,
    source: 'imported',
    chart: {
      key: 'C',
      mode: 'major',
      beatsPerBar: 4,
      bpm: 90,
      events: [
        { chord: { root: 0, quality: 'maj' }, startBeat: 0, beats: 4 },
        { chord: { root: 7, quality: 'maj' }, startBeat: 4, beats: 4 },
      ],
      totalBeats: 8,
    },
    defaultStyleId: 'reference',
    reference: [{ midi: 60, startBeat: 0, beats: 1, hand: 'R', velocity: 80 }],
    tags: ['imported'],
  };
}

describe('defaultSettings', () => {
  it('uses the documented defaults', () => {
    const s = defaultSettings();
    expect(s.lights).toEqual(DEFAULT_LIGHT_CONFIG);
    expect(s.lights).not.toBe(DEFAULT_LIGHT_CONFIG);
    expect(s.keyboardLowest).toBe(21); // A0
    expect(s.keyboardHighest).toBe(108); // C8
    expect(s.keyboardHighest - s.keyboardLowest + 1).toBe(88);
    expect(s.monitorInput).toBe(false);
    expect(s.backingVolume).toBe(0.7);
    expect(s.defaultGuideLevel).toBe(0);
    expect(s.sessionMinutes).toBe(10);
  });
  it('returns a fresh object each time', () => {
    const a = defaultSettings();
    a.lights.channel = 5;
    expect(defaultSettings().lights.channel).toBe(DEFAULT_LIGHT_CONFIG.channel);
  });
});

describe('helpers', () => {
  it('newId is unique and prefixed', () => {
    const ids = new Set(Array.from({ length: 100 }, () => newId('p')));
    expect(ids.size).toBe(100);
    for (const id of ids) expect(id.startsWith('p-')).toBe(true);
    expect(newId()).not.toContain('undefined');
  });
  it('newId works without crypto.randomUUID', () => {
    // Shadow the prototype method with an own non-function property, then remove it again.
    const c = globalThis.crypto as unknown as Record<string, unknown>;
    Object.defineProperty(c, 'randomUUID', { value: undefined, configurable: true });
    try {
      const a = newId('x');
      const b = newId('x');
      expect(a).not.toBe(b);
      expect(a.startsWith('x-')).toBe(true);
    } finally {
      delete c.randomUUID;
    }
    expect(typeof globalThis.crypto.randomUUID).toBe('function');
  });
  it('localDate formats the local calendar date', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDate(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31');
  });
});

describe('ProfileStore CRUD', () => {
  it('creates, lists, gets, renames and removes', () => {
    const store = new ProfileStore(new MemoryStorage());
    expect(store.list()).toEqual([]);
    const a = store.create('  Ana ', '🦊', '#ff0000');
    const b = store.create('Ben');
    expect(a.name).toBe('Ana');
    expect(a.avatar).toBe('🦊');
    expect(a.color).toBe('#ff0000');
    expect(b.avatar).toBe('🎹');
    expect(b.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(a.id).not.toBe(b.id);
    expect(a.settings).toEqual(defaultSettings());
    expect(a.activeSongIds).toEqual([]);
    expect(a.practiceLog).toEqual([]);
    expect(Number.isNaN(Date.parse(a.createdAt))).toBe(false);
    expect(store.list().map((p) => p.name)).toEqual(['Ana', 'Ben']);
    expect(store.get(a.id)).toEqual(a);
    expect(store.get('nope')).toBeUndefined();

    const renamed = store.rename(a.id, 'Anna');
    expect(renamed.name).toBe('Anna');
    expect(store.get(a.id)?.name).toBe('Anna');
    expect(() => store.rename(a.id, '   ')).toThrow(/name/);

    store.remove(a.id);
    expect(store.list().map((p) => p.id)).toEqual([b.id]);
    store.remove('unknown'); // no-op
    expect(store.list()).toHaveLength(1);
  });

  it('rejects an empty name on create', () => {
    const store = new ProfileStore(new MemoryStorage());
    expect(() => store.create('  ')).toThrow(/name/);
  });

  it('update is immutable and throws when not found', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    const before = store.get(p.id) as Profile;
    const listBefore = store.list();
    const after = store.update(p.id, (q) => {
      q.chordsKnown.push('C'); // mutating the draft must not touch the stored snapshot
      return { ...q, name: 'Changed' };
    });
    expect(before.name).toBe('Ana');
    expect(before.chordsKnown).toEqual([]);
    expect(after.name).toBe('Changed');
    expect(after.chordsKnown).toEqual(['C']);
    expect(store.list()).not.toBe(listBefore);
    expect(() => store.update('missing', (q) => q)).toThrow(/not found/);
  });

  it('update cannot change the id', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    const after = store.update(p.id, (q) => ({ ...q, id: 'other' }));
    expect(after.id).toBe(p.id);
    expect(store.get('other')).toBeUndefined();
  });

  it('list() keeps the same array until something changes', () => {
    const store = new ProfileStore(new MemoryStorage());
    store.create('Ana');
    const l1 = store.list();
    expect(store.list()).toBe(l1);
  });
});

describe('persistence', () => {
  it('persists across store instances as { version: 1, profiles }', () => {
    const storage = new MemoryStorage();
    const s1 = new ProfileStore(storage);
    const p = s1.create('Ana');
    s1.addActiveSong(p.id, 'song-1');
    s1.setLastProfileId(p.id);

    const raw = JSON.parse(storage.getItem(STORAGE_KEY) as string) as { version: number; profiles: Profile[] };
    expect(raw.version).toBe(1);
    expect(raw.profiles).toHaveLength(1);

    const s2 = new ProfileStore(storage);
    expect(s2.list()).toEqual(s1.list());
    expect(s2.get(p.id)?.activeSongIds).toEqual(['song-1']);
    expect(s2.lastProfileId()).toBe(p.id);
  });

  it('lastProfileId: null by default, cleared when the profile is removed, null for unknown ids', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    expect(store.lastProfileId()).toBeNull();
    const p = store.create('Ana');
    store.setLastProfileId(p.id);
    expect(store.lastProfileId()).toBe(p.id);
    expect(storage.getItem(LAST_PROFILE_KEY)).toBe(p.id);
    store.remove(p.id);
    expect(store.lastProfileId()).toBeNull();
    expect(storage.getItem(LAST_PROFILE_KEY)).toBeNull();

    storage.setItem(LAST_PROFILE_KEY, 'ghost');
    expect(new ProfileStore(storage).lastProfileId()).toBeNull();

    const q = store.create('Ben');
    store.setLastProfileId(q.id);
    store.setLastProfileId(null);
    expect(store.lastProfileId()).toBeNull();
  });

  it('migrates older saves by filling missing fields with defaults', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        profiles: [
          {
            id: 'old',
            name: 'Old Timer',
            avatar: '🐢',
            color: '#123456',
            createdAt: '2025-01-01T00:00:00.000Z',
            settings: { keyboardLowest: 36, keyboardHighest: 96, lights: { enabled: true, channel: 4 } },
            activeSongIds: ['a', 'b'],
            songProgress: { a: { songId: 'a', stage: 'pattern', bestAccuracy: 0.8 } },
            chordsKnown: ['C', 'G'],
          },
        ],
      }),
    );
    const store = new ProfileStore(storage);
    const p = store.get('old') as Profile;
    expect(p.name).toBe('Old Timer');
    expect(p.settings.keyboardLowest).toBe(36);
    expect(p.settings.keyboardHighest).toBe(96);
    expect(p.settings.lights).toEqual({ ...DEFAULT_LIGHT_CONFIG, enabled: true, channel: 4 });
    expect(p.settings.monitorInput).toBe(false);
    expect(p.settings.backingVolume).toBe(0.7);
    expect(p.settings.sessionMinutes).toBe(10);
    expect(p.repertoire).toEqual([]);
    expect(p.practiceLog).toEqual([]);
    expect(p.sessions).toEqual([]);
    expect(p.importedSongs).toEqual([]);
    expect(p.memoryBest).toEqual({});
    expect(p.patternMastery).toEqual({});
    expect(p.pathCompleted).toEqual([]);
    expect(p.colourTechniquesTried).toEqual([]);
    expect(p.chordsKnown).toEqual(['C', 'G']);
    const prog = p.songProgress.a;
    expect(prog.stage).toBe('pattern');
    expect(prog.bestAccuracy).toBe(0.8);
    expect(prog.tempoFactor).toBe(START_TEMPO);
    expect(prog.transitionHistory).toEqual({});
    expect(prog.sessions).toBe(0);
    expect(store.recoveredFromCorruption).toBe(false);
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBeNull();
  });

  it('replaces wrongly typed fields with defaults on load', () => {
    const p = normalizeProfile({
      id: 'x',
      name: 42,
      settings: { backingVolume: 'loud', defaultGuideLevel: 9, keyboardLowest: 108, keyboardHighest: 21 },
      activeSongIds: ['a', 'a', 'b', 'c', 'd'],
      songProgress: { s: { stage: 'bogus', guideLevel: 2 } },
    }) as Profile;
    expect(p.name).toBe('Player');
    expect(p.settings.backingVolume).toBe(0.7);
    expect(p.settings.defaultGuideLevel).toBe(0);
    expect(p.settings.keyboardLowest).toBe(21);
    expect(p.settings.keyboardHighest).toBe(108);
    expect(p.activeSongIds).toEqual(['a', 'b', 'c']);
    expect(p.songProgress.s.stage).toBe('chords');
    expect(p.songProgress.s.guideLevel).toBe(2);
    expect(p.songProgress.s.songId).toBe('s');
    expect(normalizeProfile({ name: 'no id' })).toBeUndefined();
    expect(normalizeProfile('nope')).toBeUndefined();
  });

  it('tolerates corrupt storage: starts empty and keeps a backup', () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, '{not json');
    const store = new ProfileStore(storage);
    expect(store.list()).toEqual([]);
    expect(store.recoveredFromCorruption).toBe(true);
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe('{not json');
    expect(CORRUPT_BACKUP_KEY).toBe(STORAGE_KEY + '.corrupt');
    // The store still works and later saves don't destroy the backup.
    store.create('Fresh');
    expect(new ProfileStore(storage).list().map((p) => p.name)).toEqual(['Fresh']);
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe('{not json');
  });

  it('treats a wrong shape as corrupt', () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ hello: 'world' }));
    const store = new ProfileStore(storage);
    expect(store.list()).toEqual([]);
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe(JSON.stringify({ hello: 'world' }));
  });

  it('recovers the valid profiles when some entries are unusable', () => {
    const storage = new MemoryStorage();
    const raw = JSON.stringify({ version: 1, profiles: [{ id: 'ok', name: 'Ok' }, 'garbage', { name: 'no id' }, { id: 'ok', name: 'dup' }] });
    storage.setItem(STORAGE_KEY, raw);
    const store = new ProfileStore(storage);
    expect(store.list().map((p) => [p.id, p.name])).toEqual([['ok', 'Ok']]);
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
  });

  it('falls back to memory when storage throws', () => {
    const throwing: KVStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const store = new ProfileStore(throwing);
    expect(store.persistent).toBe(false);
    const p = store.create('Ana');
    expect(store.get(p.id)?.name).toBe('Ana');
    store.setLastProfileId(p.id);
    expect(store.lastProfileId()).toBe(p.id);
  });

  it('keeps working in memory when writes fail (quota) and reports it', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    expect(store.persistent).toBe(true);
    const spy = vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const p = store.create('Ana');
    expect(store.get(p.id)).toBeDefined();
    expect(store.persistent).toBe(false);
    expect(store.lastSaveError?.message).toBe('QuotaExceededError');
    spy.mockRestore();
    store.rename(p.id, 'Anna'); // next write succeeds and persists everything
    expect(store.persistent).toBe(true);
    expect(new ProfileStore(storage).get(p.id)?.name).toBe('Anna');
  });

  it('uses an in-memory store when no localStorage exists', () => {
    const g = globalThis as { localStorage?: unknown };
    const had = Object.prototype.hasOwnProperty.call(g, 'localStorage');
    const original = g.localStorage;
    Object.defineProperty(g, 'localStorage', { value: undefined, configurable: true, writable: true });
    try {
      const store = new ProfileStore();
      expect(store.persistent).toBe(false);
      const p = store.create('Ana');
      expect(store.list()).toEqual([p]);
    } finally {
      if (had) Object.defineProperty(g, 'localStorage', { value: original, configurable: true, writable: true });
      else delete g.localStorage;
    }
  });

  it('reload() picks up external changes and notifies', () => {
    const storage = new MemoryStorage();
    const a = new ProfileStore(storage);
    const b = new ProfileStore(storage);
    const cb = vi.fn();
    b.subscribe(cb);
    a.create('Ana');
    expect(b.list()).toHaveLength(0);
    b.reload();
    expect(b.list()).toHaveLength(1);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe('subscribe', () => {
  it('notifies on changes and unsubscribes', () => {
    const store = new ProfileStore(new MemoryStorage());
    const cb = vi.fn();
    const unsub = store.subscribe(cb);
    const p = store.create('Ana');
    expect(cb).toHaveBeenCalledTimes(1);
    store.rename(p.id, 'Anna');
    expect(cb).toHaveBeenCalledTimes(2);
    store.setLastProfileId(p.id);
    expect(cb).toHaveBeenCalledTimes(3);
    store.setLastProfileId(p.id); // unchanged → no notification
    expect(cb).toHaveBeenCalledTimes(3);
    unsub();
    store.remove(p.id);
    expect(cb).toHaveBeenCalledTimes(3);
  });

  it('a failing listener does not break others', () => {
    const store = new ProfileStore(new MemoryStorage());
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bad = vi.fn(() => {
      throw new Error('boom');
    });
    const good = vi.fn();
    store.subscribe(bad);
    store.subscribe(good);
    store.create('Ana');
    expect(good).toHaveBeenCalledTimes(1);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('active songs and repertoire', () => {
  it('never gives a learning-path exercise an active-song slot (also cleans up older profiles)', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.addActiveSong(p.id, 'path-first-loop');
    expect(store.get(p.id)?.activeSongIds).toEqual([]);
    expect(store.setActiveSongs(p.id, ['a', 'path-first-loop']).activeSongIds).toEqual(['a']);
    const legacy = normalizeProfile({ ...p, activeSongIds: ['path-first-loop', 'a', 'b', 'c'] });
    expect(legacy?.activeSongIds).toEqual(['a', 'b', 'c']);
  });

  it(`allows at most ${MAX_ACTIVE_SONGS} active songs with a friendly error`, () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.addActiveSong(p.id, 'a');
    store.addActiveSong(p.id, 'b');
    store.addActiveSong(p.id, 'a'); // duplicate is a no-op
    store.addActiveSong(p.id, 'c');
    expect(store.get(p.id)?.activeSongIds).toEqual(['a', 'b', 'c']);
    expect(() => store.addActiveSong(p.id, 'd')).toThrow(/up to 3 active songs/);
    expect(store.get(p.id)?.activeSongIds).toEqual(['a', 'b', 'c']);
    expect(() => store.setActiveSongs(p.id, ['a', 'b', 'c', 'd'])).toThrow(/up to 3/);
    expect(store.setActiveSongs(p.id, ['x', 'x', 'y']).activeSongIds).toEqual(['x', 'y']);
    expect(store.removeActiveSong(p.id, 'x').activeSongIds).toEqual(['y']);
    expect(store.removeActiveSong(p.id, 'zzz').activeSongIds).toEqual(['y']);
  });

  it('moves a song from active to repertoire with completedAt', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.setActiveSongs(p.id, ['a', 'b']);
    const when = new Date('2026-11-01T10:00:00.000Z');
    const after = store.addToRepertoire(p.id, 'a', when);
    expect(after.activeSongIds).toEqual(['b']);
    expect(after.repertoire).toEqual([{ songId: 'a', completedAt: '2026-11-01T10:00:00.000Z' }]);
    // Adding again keeps the original date; a non-active song can go straight to the repertoire.
    store.addToRepertoire(p.id, 'a', new Date('2026-12-01T00:00:00.000Z'));
    const final = store.addToRepertoire(p.id, 'z', when);
    expect(final.repertoire).toEqual([
      { songId: 'a', completedAt: '2026-11-01T10:00:00.000Z' },
      { songId: 'z', completedAt: '2026-11-01T10:00:00.000Z' },
    ]);
    expect(final.activeSongIds).toEqual(['b']);
  });

  it('adds, replaces and removes imported songs', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.addImportedSong(p.id, song('m1'));
    store.addImportedSong(p.id, song('m2'));
    store.addImportedSong(p.id, { ...song('m1'), title: 'Renamed' });
    store.addActiveSong(p.id, 'm1');
    let q = store.get(p.id) as Profile;
    expect(q.importedSongs.map((s) => [s.id, s.title])).toEqual([
      ['m1', 'Renamed'],
      ['m2', 'Imported m2'],
    ]);
    q = store.removeImportedSong(p.id, 'm1');
    expect(q.importedSongs.map((s) => s.id)).toEqual(['m2']);
    expect(q.activeSongIds).toEqual([]);
    expect(new ProfileStore(new MemoryStorage()).list()).toEqual([]);
  });
});

describe('recordSession', () => {
  it('appends the summary, logs practice, creates progress and updates mastery & chords', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    const s = summary({ tempoFactor: 0.8 }, { durationMs: 5.04 * 60000, accuracy: 0.9 });
    const after = store.recordSession(p.id, s, ['C', 'G', 'Am', 'F']);

    expect(after.sessions).toHaveLength(1);
    expect(after.sessions[0].id).toBe(s.id);
    expect(after.practiceLog).toEqual([{ date: localDate(new Date(s.startedAt)), minutes: 5, sessions: 1 }]);

    const prog = after.songProgress['song-1'];
    expect(prog.songId).toBe('song-1');
    expect(prog.sessions).toBe(1);
    expect(prog.bestAccuracy).toBe(0.9);
    expect(prog.bestTempoFactor).toBe(0.8);
    expect(prog.tempoFactor).toBe(0.85); // 0.9 accuracy and 60 ms median timing → +0.05
    expect(prog.lastPracticed).toBe(s.startedAt);
    expect(prog.transitionHistory['G→Am']).toEqual([{ date: localDate(new Date(s.startedAt)), medianMs: 200 }]);
    expect(prog.stage).toBe('pattern'); // wait mode, guide 0, accuracy ≥ 0.85

    expect(after.patternMastery['whole-notes']).toBeCloseTo(0.72, 10); // 0.9 × 0.8
    expect(after.chordsKnown).toEqual(['C', 'G', 'Am', 'F']);
  });

  it('accumulates the practice day and keeps the best mastery', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.recordSession(p.id, summary({ tempoFactor: 1 }, { accuracy: 0.95, durationMs: 60000 * 2.26 }), ['C']);
    const after = store.recordSession(p.id, summary({ tempoFactor: 0.6 }, { accuracy: 0.5, durationMs: 60000 * 1.1 }), ['Bb']);
    expect(after.practiceLog).toHaveLength(1);
    expect(after.practiceLog[0].sessions).toBe(2);
    expect(after.practiceLog[0].minutes).toBe(3.4); // 2.3 + 1.1
    expect(after.patternMastery['whole-notes']).toBe(0.95); // max(0.95, 0.3)
    expect(after.chordsKnown).toEqual(['C']); // accuracy 0.5 < 0.8 → Bb not learnt
    expect(after.songProgress['song-1'].sessions).toBe(2);
    expect(after.sessions).toHaveLength(2);
  });

  it('uses separate practice days for sessions on different local dates, sorted', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.recordSession(p.id, summary({ startedAt: new Date(2026, 10, 14, 9).toISOString() }), []);
    const after = store.recordSession(p.id, summary({ startedAt: new Date(2026, 10, 12, 9).toISOString() }), []);
    expect(after.practiceLog.map((d) => d.date)).toEqual(['2026-11-12', '2026-11-14']);
  });

  it('chordsKnown threshold is accuracy ≥ 0.8 and skips duplicates/blank symbols', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.recordSession(p.id, summary({}, { accuracy: 0.79 }), ['Dm']);
    expect(store.get(p.id)?.chordsKnown).toEqual([]);
    const after = store.recordSession(p.id, summary({}, { accuracy: 0.8 }), ['Dm', 'Dm', ' ', 'Em7']);
    expect(after.chordsKnown).toEqual(['Dm', 'Em7']);
  });

  it('uses the profile default guide level for new song progress', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.update(p.id, (q) => ({ ...q, settings: { ...q.settings, defaultGuideLevel: 2 } }));
    // A session with no attempted steps leaves the guide level as created.
    const after = store.recordSession(p.id, summary({}, { stepsTotal: 0, stepsHit: 0, accuracy: 0 }), ['C']);
    expect(after.songProgress['song-1'].guideLevel).toBe(2);
    expect(after.chordsKnown).toEqual([]);
    expect(after.patternMastery).toEqual({});
    expect(after.practiceLog[0].sessions).toBe(1);
  });

  it(`caps stored sessions at ${MAX_SESSIONS_KEPT}, newest last`, () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    const many = Array.from({ length: MAX_SESSIONS_KEPT + 5 }, (_, i) => summary({ id: `s${i}` }));
    store.update(p.id, (q) => ({ ...q, sessions: many.slice(0, MAX_SESSIONS_KEPT) }));
    const after = store.recordSession(p.id, summary({ id: 'newest' }), []);
    expect(after.sessions).toHaveLength(MAX_SESSIONS_KEPT);
    expect(after.sessions[0].id).toBe('s1');
    expect(after.sessions[after.sessions.length - 1].id).toBe('newest');
  });

  it('throws for an unknown profile', () => {
    const store = new ProfileStore(new MemoryStorage());
    expect(() => store.recordSession('nope', summary(), [])).toThrow(/not found/);
  });
});

describe('path, colour and memory game', () => {
  it('records each path step and colour technique once', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.completePathStep(p.id, 'step-1');
    store.completePathStep(p.id, 'step-1');
    store.completePathStep(p.id, 'step-2');
    store.markColourTried(p.id, 'sus-swap');
    const q = store.markColourTried(p.id, 'sus-swap');
    expect(q.pathCompleted).toEqual(['step-1', 'step-2']);
    expect(q.colourTechniquesTried).toEqual(['sus-swap']);
  });

  it('keeps the best memory-game level', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    expect(store.setMemoryBest(p.id, 'song-1', 3).memoryBest).toEqual({ 'song-1': 3 });
    expect(store.setMemoryBest(p.id, 'song-1', 2).memoryBest).toEqual({ 'song-1': 3 });
    expect(store.setMemoryBest(p.id, 'song-1', 5).memoryBest).toEqual({ 'song-1': 5 });
    expect(() => store.setMemoryBest(p.id, 'song-1', Number.NaN)).toThrow();
  });
});

describe('export / import', () => {
  function richProfile(store: ProfileStore): Profile {
    const p = store.create('Ana', '🦊', '#ff7a59');
    store.setActiveSongs(p.id, ['song-1', 'm1']);
    store.addImportedSong(p.id, song('m1'));
    store.recordSession(p.id, summary(), ['C', 'G', 'Am', 'F']);
    store.completePathStep(p.id, 'step-1');
    store.setMemoryBest(p.id, 'song-1', 4);
    return store.addToRepertoire(p.id, 'song-1', new Date('2026-11-10T00:00:00.000Z'));
  }

  it('exports pretty JSON with a format header', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = richProfile(store);
    const json = store.exportProfile(p.id);
    expect(json).toContain('\n  "app": "piano-tutor"');
    const parsed = JSON.parse(json) as { app: string; version: number; profile: Profile };
    expect(parsed.app).toBe('piano-tutor');
    expect(parsed.version).toBe(1);
    expect(parsed.profile).toEqual(p);
    expect(() => store.exportProfile('nope')).toThrow(/not found/);
  });

  it('round-trips into another store unchanged', () => {
    const src = new ProfileStore(new MemoryStorage());
    const p = richProfile(src);
    const dst = new ProfileStore(new MemoryStorage());
    const imported = dst.importProfile(src.exportProfile(p.id));
    expect(imported).toEqual(p);
    expect(dst.get(p.id)).toEqual(p);
  });

  it('on id clash creates a new id and appends " (imported)"', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = richProfile(store);
    const cb = vi.fn();
    store.subscribe(cb);
    const copy = store.importProfile(store.exportProfile(p.id));
    expect(copy.id).not.toBe(p.id);
    expect(copy.name).toBe('Ana (imported)');
    expect(copy.chordsKnown).toEqual(p.chordsKnown);
    expect(copy.songProgress).toEqual(p.songProgress);
    expect(store.list()).toHaveLength(2);
    expect(store.get(p.id)?.name).toBe('Ana');
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('accepts a bare profile and fills missing fields', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.importProfile(JSON.stringify({ id: 'bare', name: 'Bare' }));
    expect(p.settings).toEqual(defaultSettings());
    expect(p.activeSongIds).toEqual([]);
    expect(p.avatar).toBe('🎹');
  });

  it('rejects invalid files with clear messages', () => {
    const store = new ProfileStore(new MemoryStorage());
    const wrap = (profile: unknown) => JSON.stringify({ app: 'piano-tutor', version: 1, profile });
    expect(() => store.importProfile('not json')).toThrow(/not valid JSON/);
    expect(() => store.importProfile('[1,2]')).toThrow(/not a Piano Tutor profile/);
    expect(() => store.importProfile(JSON.stringify({ app: 'other', profile: {} }))).toThrow(/not a Piano Tutor profile/);
    expect(() => store.importProfile(JSON.stringify({ app: 'piano-tutor', version: 2, profile: { id: 'a', name: 'A' } }))).toThrow(
      /newer version/,
    );
    expect(() => store.importProfile(JSON.stringify({ app: 'piano-tutor', version: 1 }))).toThrow(/profile is missing/);
    expect(() => store.importProfile(wrap({ name: 'No id' }))).toThrow(/"id" must be a non-empty string/);
    expect(() => store.importProfile(wrap({ id: 'a', name: '' }))).toThrow(/"name" must be a non-empty string/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', activeSongIds: 'x' }))).toThrow(/"activeSongIds"/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', chordsKnown: [1, 2] }))).toThrow(/"chordsKnown"/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', settings: 3 }))).toThrow(/"settings"/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', settings: { lights: 'on' } }))).toThrow(/"settings.lights"/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', patternMastery: { x: 'high' } }))).toThrow(/"patternMastery"/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', repertoire: [{ id: 'x' }] }))).toThrow(/"repertoire"/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', importedSongs: [{ id: 'x' }] }))).toThrow(/"importedSongs"/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', sessions: [{}] }))).toThrow(/"sessions"/);
    expect(() => store.importProfile(wrap({ id: 'a', name: 'A', memoryBest: [] }))).toThrow(/"memoryBest"/);
    expect(store.list()).toEqual([]);
  });

  it('imported profiles persist', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    const p = store.importProfile(JSON.stringify({ app: 'piano-tutor', version: 1, profile: { id: 'imp', name: 'Imp' } }));
    expect(new ProfileStore(storage).get(p.id)?.name).toBe('Imp');
  });
});

describe('ProfileStore — several tabs (regression: a stale tab overwrote newer data)', () => {
  it('a stale tab re-reads before writing, so the other tab’s session is kept', () => {
    const storage = new MemoryStorage();
    const a = new ProfileStore(storage);
    const p = a.create('Ana');
    const b = new ProfileStore(storage); // second tab, same localStorage
    a.recordSession(p.id, summary(), ['C', 'G']);
    b.addActiveSong(p.id, 'song-2'); // tab B still holds the old snapshot in memory
    const fresh = new ProfileStore(storage).get(p.id) as Profile;
    expect(fresh.sessions).toHaveLength(1);
    expect(fresh.songProgress['song-1']).toBeDefined();
    expect(fresh.activeSongIds).toEqual(['song-2']);
    expect(b.get(p.id)?.sessions).toHaveLength(1);
  });

  it('a profile deleted in one tab does not come back when the other tab saves', () => {
    const storage = new MemoryStorage();
    const a = new ProfileStore(storage);
    const gone = a.create('Gone');
    const kept = a.create('Kept');
    const b = new ProfileStore(storage);
    a.remove(gone.id);
    b.rename(kept.id, 'Kept too');
    expect(new ProfileStore(storage).list().map((p) => p.name)).toEqual(['Kept too']);
    expect(() => b.rename(gone.id, 'Back?')).toThrow(/not found/);
  });

  it('reloads and notifies on a storage event from another tab', () => {
    const storage = new MemoryStorage();
    const listeners = new Set<(e: StorageEventLike) => void>();
    const events: StorageEventSource = {
      addEventListener: (_type, l) => { listeners.add(l); },
      removeEventListener: (_type, l) => { listeners.delete(l); },
    };
    const a = new ProfileStore(storage);
    const b = new ProfileStore(storage, { events });
    const cb = vi.fn();
    b.subscribe(cb);
    const p = a.create('Ana');
    for (const l of listeners) l({ key: 'something.else' });
    expect(cb).not.toHaveBeenCalled();
    for (const l of listeners) l({ key: STORAGE_KEY });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(b.get(p.id)?.name).toBe('Ana');
    // Unchanged storage → no reload, no notification.
    for (const l of listeners) l({ key: STORAGE_KEY });
    expect(cb).toHaveBeenCalledTimes(1);
    b.dispose();
    expect(listeners.size).toBe(0);
  });

  it('refresh() reports whether anything changed', () => {
    const storage = new MemoryStorage();
    const a = new ProfileStore(storage);
    const b = new ProfileStore(storage);
    expect(b.refresh()).toBe(false);
    a.create('Ana');
    expect(b.refresh()).toBe(true);
    expect(b.list()).toHaveLength(1);
  });
});

/** Storage that refuses values longer than `limit` characters (like a full localStorage). */
class SmallStorage extends MemoryStorage {
  constructor(public limit: number, private readonly limitedKeys: string[] = [STORAGE_KEY]) {
    super();
  }
  override setItem(key: string, value: string): void {
    if (this.limitedKeys.includes(key) && value.length > this.limit) {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    super.setItem(key, value);
  }
}

describe('ProfileStore — full storage (regression: failed saves were silent)', () => {
  const heavy = (i: number) =>
    summary({ id: `s${i}` }, { timingErrorsMs: Array.from({ length: 200 }, (_, k) => 100 + k), transitions: [{ key: 'G→Am', gapsMs: Array.from({ length: 100 }, () => 180) }] });

  it('trims old sessions’ detail arrays and saves when the full value does not fit', () => {
    const roomy = new MemoryStorage();
    const store = new ProfileStore(roomy);
    const p = store.create('Ana');
    for (let i = 0; i < 30; i++) store.recordSession(p.id, heavy(i), []);
    const fullSize = roomy.getItem(STORAGE_KEY)?.length ?? 0;

    const small = new SmallStorage(Number.MAX_SAFE_INTEGER);
    small.setItem(STORAGE_KEY, roomy.getItem(STORAGE_KEY) as string);
    small.limit = Math.round(fullSize * 0.8);
    const s2 = new ProfileStore(small);
    s2.rename(p.id, 'Ana B');
    expect(s2.persistent).toBe(true);
    const saved = new ProfileStore(small).get(p.id) as Profile;
    expect(saved.name).toBe('Ana B');
    expect(saved.sessions).toHaveLength(30);
    expect(saved.sessions[0].stats.timingErrorsMs).toEqual([]);
    expect(saved.sessions[0].stats.accuracy).toBe(0.9);
    expect(saved.sessions[29].stats.timingErrorsMs).toHaveLength(200);
  });

  it('reports a save that still fails: persistent false, error kept, listeners told', () => {
    const storage = new SmallStorage(10);
    const store = new ProfileStore(storage);
    const cb = vi.fn();
    store.subscribe(cb);
    store.create('Ana');
    expect(store.persistent).toBe(false);
    expect(store.lastSaveError?.name).toBe('QuotaExceededError');
    expect(store.memoryOnlyMode).toBe(false);
    expect(cb).toHaveBeenCalled();
    expect(store.list()).toHaveLength(1); // kept in memory
    storage.limit = Number.MAX_SAFE_INTEGER;
    store.rename(store.list()[0].id, 'Ana B');
    expect(store.persistent).toBe(true);
    expect(new ProfileStore(storage).list().map((p) => p.name)).toEqual(['Ana B']);
  });
});

describe('ProfileStore — unreadable data backup (regression: backup could fail or be overwritten)', () => {
  it('never overwrites the only copy when the backup cannot be written', () => {
    const storage = new SmallStorage(5, [CORRUPT_BACKUP_KEY]);
    storage.setItem(STORAGE_KEY, '{not json at all');
    const store = new ProfileStore(storage);
    expect(store.recoveredFromCorruption).toBe(true);
    expect(store.corruptBackupKey).toBeNull();
    expect(store.persistent).toBe(false);
    store.create('Fresh');
    expect(storage.getItem(STORAGE_KEY)).toBe('{not json at all');
    expect(store.persistent).toBe(false);
    expect(store.lastSaveError?.message).toMatch(/kept safe/);
    expect(store.readCorruptBackup()).toBe('{not json at all');
    // Once there is room, the backup is written first, then the profiles.
    storage.limit = Number.MAX_SAFE_INTEGER;
    store.rename(store.list()[0].id, 'Fresh B');
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe('{not json at all');
    expect(store.corruptBackupKey).toBe(CORRUPT_BACKUP_KEY);
    expect(store.persistent).toBe(true);
    expect(new ProfileStore(storage).list().map((p) => p.name)).toEqual(['Fresh B']);
  });

  it('keeps an earlier, different backup and stays flagged for the session', () => {
    const storage = new MemoryStorage();
    storage.setItem(CORRUPT_BACKUP_KEY, 'older backup');
    storage.setItem(STORAGE_KEY, '{newer garbage');
    const store = new ProfileStore(storage);
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe('older backup');
    expect(store.corruptBackupKey).not.toBe(CORRUPT_BACKUP_KEY);
    expect(store.corruptBackupKey?.startsWith(CORRUPT_BACKUP_KEY + '.')).toBe(true);
    expect(store.readCorruptBackup()).toBe('{newer garbage');
    store.create('Fresh');
    store.reload();
    expect(store.recoveredFromCorruption).toBe(true);
  });
});

describe('ProfileStore — meaningful sessions and complete exports', () => {
  it('one chord then Stop does not count towards pattern mastery', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    const after = store.recordSession(p.id, summary({}, { stepsTotal: 1, stepsHit: 1, accuracy: 1, durationMs: 3000 }), ['C']);
    expect(after.patternMastery).toEqual({});
    expect(after.songProgress['song-1'].stage).toBe('chords');
    expect(after.sessions).toHaveLength(1);
  });

  it('exports the given recordings of that profile only', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    const rec = (id: string, profileId: string): Recording => ({ id, profileId, songId: 's', createdAt: '2026-11-01T00:00:00.000Z', bpm: 90, notes: [] });
    const json = JSON.parse(store.exportProfile(p.id, [rec('r1', p.id), rec('r2', 'other')])) as { recordings: Recording[] };
    expect(json.recordings.map((r) => r.id)).toEqual(['r1']);
    expect('recordings' in (JSON.parse(store.exportProfile(p.id)) as object)).toBe(false);
  });
});

describe('imported songs with backing / singer tracks', () => {
  const note = (over: Partial<NoteEvent> = {}): NoteEvent => ({ midi: 48, startBeat: 0, beats: 1, hand: 'L', velocity: 70, ...over });
  function withBand(id: string): Song {
    return {
      ...song(id),
      backingTracks: [
        { name: 'Pads', role: 'backing', sound: 'pad', notes: [note(), note({ startBeat: 4, midi: 52 })] },
        { name: 'Voice', role: 'singer', sound: 'voice', notes: [note({ midi: 67, hand: 'R', startBeat: 0.5, beats: 0.25 })] },
      ],
    };
  }
  /** A stored profile (as raw JSON) holding `songs`, loaded back through a new store. */
  const loadSongs = (songs: unknown[]): Song[] => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profiles: [{ id: 'p', name: 'Ana', importedSongs: songs }] }));
    return (new ProfileStore(storage).get('p') as Profile).importedSongs;
  };

  it('keeps valid backing tracks across a save and reload', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    store.addImportedSong(p.id, withBand('m1'));
    const loaded = (new ProfileStore(storage).get(p.id) as Profile).importedSongs[0];
    expect(loaded.backingTracks).toEqual(withBand('m1').backingTracks);
    expect(loaded.reference).toEqual(song('m1').reference);
  });

  it('leaves older songs without backing tracks unchanged', () => {
    const [loaded] = loadSongs([song('old')]);
    expect(loaded).toEqual(song('old'));
    expect('backingTracks' in loaded).toBe(false);
  });

  it('drops unplayable notes, invalid tracks and tracks left empty', () => {
    const good = note({ startBeat: 2 });
    const [loaded] = loadSongs([
      {
        ...song('m1'),
        backingTracks: [
          {
            name: 'Bass',
            role: 'backing',
            sound: 'bass',
            notes: [
              good,
              note({ midi: 128 }),
              note({ midi: 60.5 }),
              note({ midi: -1 }),
              note({ beats: 0 }),
              note({ startBeat: -0.5 }),
              note({ startBeat: Number.NaN }),
              note({ velocity: 0 }),
              note({ velocity: 128 }),
              { ...note(), beats: '1' },
              null,
              'C4',
            ],
          },
          { name: 'Only bad notes', role: 'singer', sound: 'voice', notes: [note({ beats: -1 })] },
          { name: 'No notes', role: 'backing', sound: 'pad', notes: [] },
          { name: 'Learn role', role: 'learn', sound: 'piano', notes: [note()] },
          { name: 'Skip role', role: 'skip', sound: 'piano', notes: [note()] },
          { name: 'Odd sound', role: 'backing', sound: 'kazoo', notes: [note()] },
          { role: 'backing', sound: 'piano', notes: [note()] },
          { name: 'No list', role: 'backing', sound: 'piano', notes: 'lots' },
          'Track 3',
        ],
      },
    ]);
    expect(loaded.backingTracks).toEqual([{ name: 'Bass', role: 'backing', sound: 'bass', notes: [good] }]);
  });

  it('omits backingTracks when none is usable (and the song itself is kept)', () => {
    const songs = loadSongs([
      { ...song('a'), backingTracks: [{ name: 'X', role: 'backing', sound: 'pad', notes: [note({ midi: 200 })] }] },
      { ...song('b'), backingTracks: 'not a list' },
      { ...song('c'), backingTracks: [] },
    ]);
    expect(songs.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    for (const s of songs) expect('backingTracks' in s).toBe(false);
  });

  it('stores only the NoteEvent fields (no extras, no undefined); a missing hand becomes R', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    const noisy = { ...note(), midiChannelOfTrack: 3, extra: undefined, hand: undefined } as unknown as NoteEvent;
    store.addImportedSong(p.id, { ...song('m1'), backingTracks: [{ name: 'Keys', role: 'backing', sound: 'piano', notes: [noisy] }] });
    const raw = storage.getItem(STORAGE_KEY) as string;
    expect(raw).not.toContain('midiChannelOfTrack');
    expect(store.get(p.id)?.importedSongs[0].backingTracks?.[0].notes).toEqual([{ ...note(), hand: 'R' }]);
  });

  it('a profile import keeps valid tracks and drops invalid ones instead of rejecting the file', () => {
    const store = new ProfileStore(new MemoryStorage());
    const bad = { ...song('bad'), backingTracks: [{ name: 'X', role: 'nope', sound: 'pad', notes: [note()] }] };
    const p = store.importProfile(JSON.stringify({ id: 'p', name: 'Ana', importedSongs: [withBand('m1'), bad] }));
    expect(p.importedSongs[0].backingTracks).toEqual(withBand('m1').backingTracks);
    expect('backingTracks' in p.importedSongs[1]).toBe(false);
  });

  it('a song with 20000 backing notes still saves within a localStorage-sized quota', () => {
    const storage = new SmallStorage(5_000_000); // ≈ the usual per-site localStorage limit, in characters
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    const tpq = 480; // ticks per quarter of a typical file → beats like 1/480, the longest JSON numbers
    const notes = Array.from({ length: 20000 }, (_, i) =>
      note({ midi: 36 + (i % 48), startBeat: (i * 97) / tpq, beats: (10 + ((i * 37) % 950)) / tpq, velocity: 40 + (i % 80) }),
    );
    const before = (storage.getItem(STORAGE_KEY) as string).length;
    store.addImportedSong(p.id, { ...song('big'), backingTracks: [{ name: 'Band', role: 'backing', sound: 'piano', notes }] });
    expect(store.persistent).toBe(true);
    const added = (storage.getItem(STORAGE_KEY) as string).length - before;
    expect(added).toBeLessThan(2_000_000); // ≈ 88 characters per note
    expect(new ProfileStore(storage).get(p.id)?.importedSongs[0].backingTracks?.[0].notes).toHaveLength(20000);
  });
});

describe('ProfileStore — a song or backup too big to store (regression: reported success, then blocked every save)', () => {
  const note = (over: Partial<NoteEvent> = {}): NoteEvent => ({ midi: 48, startBeat: 0, beats: 1, hand: 'R', velocity: 70, ...over });
  const bigSong = (id: string): Song => ({
    ...song(id),
    backingTracks: [{
      name: 'Band',
      role: 'backing',
      sound: 'pad',
      notes: Array.from({ length: 4000 }, (_, i) => note({ midi: 36 + (i % 48), startBeat: i / 480, beats: 37 / 480 })),
    }],
  });

  it('addImportedSong takes the song back and throws StorageFullError; later saves keep working', () => {
    const storage = new SmallStorage(Number.MAX_SAFE_INTEGER);
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    store.addImportedSong(p.id, bigSong('a'));
    storage.limit = (storage.getItem(STORAGE_KEY) as string).length + 1000; // no room for a second one
    const cb = vi.fn();
    store.subscribe(cb);
    expect(() => store.addImportedSong(p.id, bigSong('b'))).toThrow(StorageFullError);
    expect(() => store.addImportedSong(p.id, bigSong('b'))).toThrow(/too big to store on this device/);
    expect(store.get(p.id)?.importedSongs.map((s) => s.id)).toEqual(['a']);
    expect(store.persistent).toBe(true);
    expect(store.lastSaveError).toBeNull();
    expect(cb).not.toHaveBeenCalled();
    // The rest of the session still saves.
    store.rename(p.id, 'Ana B');
    expect(store.persistent).toBe(true);
    const reloaded = new ProfileStore(storage).get(p.id)!;
    expect(reloaded.name).toBe('Ana B');
    expect(reloaded.importedSongs.map((s) => s.id)).toEqual(['a']);
  });

  it('importProfile is all-or-nothing too', () => {
    const storage = new SmallStorage(Number.MAX_SAFE_INTEGER);
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    storage.limit = (storage.getItem(STORAGE_KEY) as string).length + 1000;
    const backup = JSON.stringify({ id: 'q', name: 'Ben', importedSongs: [bigSong('x')] });
    expect(() => store.importProfile(backup)).toThrow(/backup is too big/);
    expect(store.list().map((x) => x.id)).toEqual([p.id]);
    expect(store.persistent).toBe(true);
  });

  it('when saving already failed (or storage is memory-only), the song is still added in memory as before', () => {
    const storage = new SmallStorage(10);
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    expect(store.persistent).toBe(false);
    store.addImportedSong(p.id, bigSong('a'));
    expect(store.get(p.id)?.importedSongs).toHaveLength(1);
  });
});

describe('song progress: band / singer mix', () => {
  const loadProgress = (progress: unknown) => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profiles: [{ id: 'p', name: 'Ana', songProgress: { s: progress } }] }));
    return (new ProfileStore(storage).get('p') as Profile).songProgress.s;
  };

  it('keeps finite volumes clamped to 0–1, including 0 (off)', () => {
    expect(loadProgress({ mix: { backing: 0.4, singer: 0 } }).mix).toEqual({ backing: 0.4, singer: 0 });
    expect(loadProgress({ mix: { backing: 3, singer: -1 } }).mix).toEqual({ backing: 1, singer: 0 });
    expect(loadProgress({ mix: { singer: 0.5, other: 1 } }).mix).toEqual({ singer: 0.5 });
  });

  it('omits mix when empty or invalid, and leaves older progress unchanged', () => {
    for (const mix of [{}, { backing: 'loud', singer: Number.NaN }, 'loud', [0.5], null]) {
      expect('mix' in loadProgress({ mix })).toBe(false);
    }
    const old = loadProgress({ stage: 'pattern', sessions: 2 });
    expect('mix' in old).toBe(false);
    expect(old.stage).toBe('pattern');
  });

  it('survives a recorded session', () => {
    const store = new ProfileStore(new MemoryStorage());
    const p = store.create('Ana');
    store.recordSession(p.id, summary(), []);
    store.update(p.id, (q) => ({ ...q, songProgress: { ...q.songProgress, 'song-1': { ...q.songProgress['song-1'], mix: { singer: 0.3 } } } }));
    const after = store.recordSession(p.id, summary(), []);
    expect(after.songProgress['song-1'].mix).toEqual({ singer: 0.3 });
  });
});
