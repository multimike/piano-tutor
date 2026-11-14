/**
 * Complete profile backups: the profile (localStorage, via ProfileStore) PLUS its recordings (IndexedDB,
 * via RecordingStore), in one JSON file.
 *
 * File format: the ProfileStore export envelope `{ app: 'piano-tutor', version: 1, profile }` with an
 * extra `recordings: Recording[]`. Older files without `recordings` (and bare profile objects) import as
 * before; older app versions ignore the extra field.
 *
 * Implementation decisions:
 * - If the recordings can't be read, the export still happens without them and says so
 *   (`recordingsIncluded: false`), so a backup is never blocked by IndexedDB trouble.
 * - Import: the profile is imported first (ProfileStore.importProfile — it throws the friendly messages).
 *   Recordings are then restored for the imported profile. When the profile got a new id (id clash), the
 *   recordings get new ids too (so the original profile's recordings are never overwritten) and the
 *   sessions' recordingId links are rewritten; links to recordings that were not restored are dropped.
 *   Invalid recording entries are skipped and counted, never fatal.
 */
import type { Profile, RecordedNote, Recording } from '../core/types';
import type { RecordingStore } from './recordings';
import { EXPORT_APP, newId, type ProfileStore } from './store';

export interface BackupExport {
  json: string;
  /** Recordings written into the file. */
  recordingCount: number;
  /** False when the recordings could not be read (the file holds the profile only). */
  recordingsIncluded: boolean;
}

export interface BackupImport {
  profile: Profile;
  recordingsRestored: number;
  /** Recording entries that were invalid or could not be saved. */
  recordingsSkipped: number;
}

/** JSON backup of a profile including its recordings. Throws (friendly) if the profile doesn't exist. */
export async function exportProfileBackup(
  profiles: ProfileStore,
  recordings: RecordingStore,
  profileId: string,
): Promise<BackupExport> {
  if (!profiles.get(profileId)) profiles.exportProfile(profileId); // throws "Profile not found"
  let recs: Recording[] | undefined;
  try {
    recs = await recordings.list(profileId);
  } catch {
    recs = undefined;
  }
  const json = profiles.exportProfile(profileId, recs);
  return { json, recordingCount: recs?.length ?? 0, recordingsIncluded: recs !== undefined };
}

/** Import a backup file's profile and restore its recordings. Throws the store's friendly errors. */
export async function importProfileBackup(
  profiles: ProfileStore,
  recordings: RecordingStore,
  json: string,
): Promise<BackupImport> {
  const imported = profiles.importProfile(json);
  const { originalId, entries } = readBackupExtras(json);
  if (entries.length === 0) return { profile: imported, recordingsRestored: 0, recordingsSkipped: 0 };

  const reassigned = originalId !== undefined && originalId !== imported.id;
  const idMap = new Map<string, string>();
  let restored = 0;
  let skipped = 0;
  for (const entry of entries) {
    const rec = toRecording(entry);
    if (!rec) {
      skipped += 1;
      continue;
    }
    const id = reassigned ? newId('rec') : rec.id;
    try {
      await recordings.save({ ...rec, id, profileId: imported.id });
      idMap.set(rec.id, id);
      restored += 1;
    } catch {
      skipped += 1;
    }
  }

  let profile = imported;
  // Same profile id → recording ids were kept and the links still hold. New profile id → relink.
  if (reassigned && imported.sessions.some((s) => s.recordingId !== undefined)) {
    profile = profiles.update(imported.id, (p) => ({
      ...p,
      sessions: p.sessions.map((s) => {
        if (s.recordingId === undefined) return s;
        const mapped = idMap.get(s.recordingId);
        if (mapped !== undefined) return { ...s, recordingId: mapped };
        // Not restored: the old link would point at the original profile's recording.
        const { recordingId: _dropped, ...rest } = s;
        return rest;
      }),
    }));
  }
  return { profile, recordingsRestored: restored, recordingsSkipped: skipped };
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function isFiniteNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

/** The original profile id and the `recordings` entries of a backup file (empty when there are none). */
function readBackupExtras(json: string): { originalId?: string; entries: unknown[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { entries: [] };
  }
  if (!isRecord(parsed)) return { entries: [] };
  const envelope = parsed.app === EXPORT_APP;
  const profile = envelope ? parsed.profile : parsed;
  const originalId = isRecord(profile) && typeof profile.id === 'string' ? profile.id : undefined;
  const entries = envelope && Array.isArray(parsed.recordings) ? (parsed.recordings as unknown[]) : [];
  return { originalId, entries };
}

function toNote(x: unknown): RecordedNote | undefined {
  if (!isRecord(x)) return undefined;
  const { midi, velocity, startMs, durMs } = x;
  if (!isFiniteNumber(midi) || !isFiniteNumber(velocity) || !isFiniteNumber(startMs) || !isFiniteNumber(durMs)) return undefined;
  return { midi, velocity, startMs, durMs };
}

function toRecording(x: unknown): Recording | undefined {
  if (!isRecord(x)) return undefined;
  const { id, songId, createdAt, bpm, notes } = x;
  if (typeof id !== 'string' || id === '' || typeof songId !== 'string' || typeof createdAt !== 'string') return undefined;
  if (!isFiniteNumber(bpm) || bpm <= 0 || !Array.isArray(notes)) return undefined;
  const parsedNotes: RecordedNote[] = [];
  for (const n of notes) {
    const note = toNote(n);
    if (!note) return undefined;
    parsedNotes.push(note);
  }
  return { id, profileId: '', songId, createdAt, bpm, notes: parsedNotes };
}
