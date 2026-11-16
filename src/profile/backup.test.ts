import { describe, expect, it, vi } from 'vitest';
import { indexedDB, IDBKeyRange } from 'fake-indexeddb';
import type { Recording, Song } from '../core/types';
import { exportProfileBackup, importProfileBackup } from './backup';
import { RecordingStore } from './recordings';
import { newSongProgress } from '../practice/coach';
import { MemoryStorage, ProfileStore, newId } from './store';

let n = 0;
const recStore = () => {
  n += 1;
  return new RecordingStore(`backup-test-${n}-${Math.random().toString(36).slice(2)}`, indexedDB, IDBKeyRange);
};

function rec(id: string, profileId: string, createdAt = '2026-11-01T10:00:00.000Z'): Recording {
  return { id, profileId, songId: 'song-1', createdAt, bpm: 90, notes: [{ midi: 60, velocity: 80, startMs: 0, durMs: 400 }] };
}

function profileWithRecordings(profiles: ProfileStore) {
  const p = profiles.create('Ana');
  const at = new Date(2026, 10, 10, 18).toISOString();
  const stats = { stepsTotal: 20, stepsHit: 18, wrongNotes: 0, timingErrorsMs: [50], transitions: [], accuracy: 0.9, velocityStdDev: 5, durationMs: 60000 };
  const base = { songId: 'song-1', styleId: 'pulse', mode: 'wait' as const, handsMode: 'both' as const, tempoFactor: 0.7, guideLevel: 0 as const, startedAt: at, stats };
  profiles.recordSession(p.id, { ...base, id: newId('s'), recordingId: 'r1' }, []);
  profiles.recordSession(p.id, { ...base, id: newId('s'), recordingId: 'r2' }, []);
  return p;
}

describe('profile backups include recordings (regression: export → delete → import lost them)', () => {
  it('round-trips profile and recordings through a delete', async () => {
    const profiles = new ProfileStore(new MemoryStorage());
    const recordings = recStore();
    const p = profileWithRecordings(profiles);
    await recordings.save(rec('r1', p.id, '2026-11-01T10:00:00.000Z'));
    await recordings.save(rec('r2', p.id, '2026-11-02T10:00:00.000Z'));
    await recordings.save(rec('other', 'someone-else'));

    const backup = await exportProfileBackup(profiles, recordings, p.id);
    expect(backup.recordingsIncluded).toBe(true);
    expect(backup.recordingCount).toBe(2);

    profiles.remove(p.id);
    await recordings.removeAllForProfile(p.id);
    expect(await recordings.list(p.id)).toEqual([]);

    const result = await importProfileBackup(profiles, recordings, backup.json);
    expect(result.profile.id).toBe(p.id);
    expect(result.recordingsRestored).toBe(2);
    expect(result.recordingsSkipped).toBe(0);
    const { first, latest } = await recordings.firstAndLatest(p.id, 'song-1');
    expect([first?.id, latest?.id]).toEqual(['r1', 'r2']);
    expect(profiles.get(p.id)?.sessions.map((s) => s.recordingId)).toEqual(['r1', 'r2']);
  });

  it('on an id clash gives the copy its own recordings and relinks its sessions', async () => {
    const profiles = new ProfileStore(new MemoryStorage());
    const recordings = recStore();
    const p = profileWithRecordings(profiles);
    await recordings.save(rec('r1', p.id));
    const { json } = await exportProfileBackup(profiles, recordings, p.id); // r2 was never saved

    const { profile: copy, recordingsRestored } = await importProfileBackup(profiles, recordings, json);
    expect(copy.id).not.toBe(p.id);
    expect(recordingsRestored).toBe(1);
    const copyRecs = await recordings.list(copy.id);
    expect(copyRecs).toHaveLength(1);
    expect(copyRecs[0].id).not.toBe('r1');
    expect(profiles.get(copy.id)?.sessions.map((s) => s.recordingId)).toEqual([copyRecs[0].id, undefined]);
    // The original is untouched.
    expect((await recordings.list(p.id)).map((r) => r.id)).toEqual(['r1']);
    expect(profiles.get(p.id)?.sessions.map((s) => s.recordingId)).toEqual(['r1', 'r2']);
  });

  it('still exports the profile when recordings cannot be read, and skips bad entries on import', async () => {
    const profiles = new ProfileStore(new MemoryStorage());
    const recordings = recStore();
    const p = profiles.create('Bo');
    vi.spyOn(recordings, 'list').mockRejectedValueOnce(new Error('IndexedDB is busy'));
    const backup = await exportProfileBackup(profiles, recordings, p.id);
    expect(backup.recordingsIncluded).toBe(false);
    expect(JSON.parse(backup.json)).toMatchObject({ app: 'piano-tutor', profile: { id: p.id } });

    const envelope = JSON.parse(backup.json) as Record<string, unknown>;
    envelope.recordings = [rec('ok', 'whoever'), { id: 'bad' }, rec('', 'x')];
    profiles.remove(p.id);
    const result = await importProfileBackup(profiles, recordings, JSON.stringify(envelope));
    expect(result.recordingsRestored).toBe(1);
    expect(result.recordingsSkipped).toBe(2);
    expect((await recordings.list(p.id)).map((r) => r.id)).toEqual(['ok']);
  });

  it('imports older files without recordings and keeps the friendly errors', async () => {
    const profiles = new ProfileStore(new MemoryStorage());
    const recordings = recStore();
    const old = JSON.stringify({ app: 'piano-tutor', version: 1, profile: { id: 'old', name: 'Old' } });
    expect((await importProfileBackup(profiles, recordings, old)).recordingsRestored).toBe(0);
    await expect(importProfileBackup(profiles, recordings, 'nope')).rejects.toThrow(/not valid JSON/);
    await expect(exportProfileBackup(profiles, recordings, 'missing')).rejects.toThrow(/not found/);
  });
});

describe('profile backups keep imported band / singer tracks and the mix', () => {
  it('round-trips backingTracks and SongProgress.mix through export → delete → import', async () => {
    const profiles = new ProfileStore(new MemoryStorage());
    const recordings = recStore();
    const p = profiles.create('Ana');
    const song: Song = {
      id: 'imp-1',
      title: 'My file',
      source: 'imported',
      chart: { key: 'C', mode: 'major', beatsPerBar: 4, bpm: 96, events: [{ chord: { root: 0, quality: 'maj' }, startBeat: 0, beats: 4 }], totalBeats: 4 },
      defaultStyleId: 'reference',
      reference: [{ midi: 60, startBeat: 0, beats: 1, hand: 'R', velocity: 80 }],
      tags: ['imported'],
      backingTracks: [
        { name: 'Pads', role: 'backing', sound: 'pad', notes: [{ midi: 48, startBeat: 0, beats: 4, hand: 'L', velocity: 60 }] },
        { name: 'Voice', role: 'singer', sound: 'voice', notes: [{ midi: 67, startBeat: 1 / 3, beats: 0.5, hand: 'R', velocity: 90 }] },
      ],
    };
    profiles.addImportedSong(p.id, song);
    profiles.recordSession(p.id, {
      id: newId('s'), songId: song.id, styleId: 'reference', mode: 'playalong', handsMode: 'both', tempoFactor: 0.8, guideLevel: 0,
      startedAt: new Date(2026, 10, 10, 18).toISOString(),
      stats: { stepsTotal: 20, stepsHit: 18, wrongNotes: 0, timingErrorsMs: [], transitions: [], accuracy: 0.9, velocityStdDev: 5, durationMs: 60000 },
    }, []);
    profiles.update(p.id, (q) => ({
      ...q,
      songProgress: { ...q.songProgress, [song.id]: { ...q.songProgress[song.id], mix: { backing: 0.5, singer: 0 } } },
    }));

    const backup = await exportProfileBackup(profiles, recordings, p.id);
    profiles.remove(p.id);
    const { profile } = await importProfileBackup(profiles, recordings, backup.json);
    expect(profile.importedSongs).toEqual([song]);
    expect(profile.songProgress[song.id].mix).toEqual({ backing: 0.5, singer: 0 });
  });
});

describe('profile backups keep each song\'s Key and Transpose', () => {
  it('round-trips SongProgress.key and .transpose (and absent stays absent)', async () => {
    const profiles = new ProfileStore(new MemoryStorage());
    const recordings = recStore();
    const p = profiles.create('Ana');
    profiles.update(p.id, (q) => ({
      ...q,
      songProgress: {
        'carol-jingle-bells': { ...newSongProgress('carol-jingle-bells', 1), key: 'G', transpose: -2 },
        'prog-pop-axis': { ...newSongProgress('prog-pop-axis', 1), transpose: 5 },
        'carol-silent-night': newSongProgress('carol-silent-night', 1),
      },
    }));
    const backup = await exportProfileBackup(profiles, recordings, p.id);
    profiles.remove(p.id);
    const { profile } = await importProfileBackup(profiles, recordings, backup.json);
    expect(profile.songProgress['carol-jingle-bells'].key).toBe('G');
    expect(profile.songProgress['carol-jingle-bells'].transpose).toBe(-2);
    expect('key' in profile.songProgress['prog-pop-axis']).toBe(false);
    expect(profile.songProgress['prog-pop-axis'].transpose).toBe(5);
    expect('key' in profile.songProgress['carol-silent-night']).toBe(false);
    expect('transpose' in profile.songProgress['carol-silent-night']).toBe(false);
  });
});

describe('profile backups carry course progress', () => {
  it('round-trips lessons, courses and recap through export → delete → import', async () => {
    const profiles = new ProfileStore(new MemoryStorage());
    const recordings = recStore();
    const p = profiles.create('Ana');
    profiles.completeLesson(p.id, 'first-steps', 'fs-a', 0.8, '2026-11-14', ['fs-a:q1']);
    profiles.answerRecap(p.id, 'fs-a:q1', false, '2026-11-15');
    profiles.passUnitCheck(p.id, 'first-steps', 'fs-u1', 0.9, '2026-11-15', [{ lessonId: 'fs-b', cardKeys: ['fs-b:q1'] }], 'fs-c');
    profiles.saveLessonStep(p.id, 'first-steps', 'fs-c', 'two', '2026-11-15', { stepId: 'one', score: 1 });
    const before = profiles.get(p.id)!;

    const backup = await exportProfileBackup(profiles, recordings, p.id);
    profiles.remove(p.id);
    const result = await importProfileBackup(profiles, recordings, backup.json);
    expect(result.profile.lessons).toEqual(before.lessons);
    expect(result.profile.courses).toEqual(before.courses);
    expect(result.profile.recap).toEqual(before.recap);
    expect(result.profile).toEqual(before);
    expect(Object.keys(before.recap).sort()).toEqual(['fs-a:q1', 'fs-b:q1']);
  });
});
