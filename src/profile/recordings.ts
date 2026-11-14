/**
 * Recording storage in IndexedDB (recordings can be large). Falls back to in-memory when IndexedDB is
 * unavailable. DB name 'piano-tutor', store 'recordings', indexes on profileId and [profileId, songId].
 *
 * Implementation decisions:
 * - The database is opened lazily on first use. If IndexedDB is missing or opening fails (e.g. private
 *   browsing modes that block it), the store transparently keeps recordings in memory for the session
 *   ({@link RecordingStore.persistent} tells which).
 * - An extra index [profileId, songId, createdAt] lets firstAndLatest() read just two records with cursors
 *   instead of loading every recording of a song. It needs IDBKeyRange; pass the matching constructor
 *   (third argument) when the factory isn't the global one (e.g. fake-indexeddb in tests). Without a key
 *   range it falls back to loading the song's recordings.
 * - "Newest last" order = ascending createdAt (ISO strings), ties broken by id.
 * - save() overwrites an existing recording with the same id. Stored and returned objects are copies.
 */
import type { Recording } from '../core/types';

export const RECORDINGS_DB_NAME = 'piano-tutor';
export const RECORDINGS_DB_VERSION = 1;
export const RECORDINGS_STORE = 'recordings';
const IDX_PROFILE = 'profileId';
const IDX_PROFILE_SONG = 'profileId_songId';
const IDX_PROFILE_SONG_CREATED = 'profileId_songId_createdAt';

/** Wrap an IDBRequest in a promise. */
function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/** Resolves when a transaction commits; rejects when it fails or aborts. */
function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function compareRecordings(a: Recording, b: Recording): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function clone<T>(x: T): T {
  if (typeof structuredClone === 'function') return structuredClone(x);
  return JSON.parse(JSON.stringify(x)) as T;
}

function validate(rec: Recording): void {
  if (!rec || typeof rec.id !== 'string' || rec.id === '') throw new Error('A recording needs an id.');
  if (typeof rec.profileId !== 'string' || typeof rec.songId !== 'string') {
    throw new Error('A recording needs a profileId and a songId.');
  }
  if (typeof rec.createdAt !== 'string') throw new Error('A recording needs a createdAt timestamp.');
  if (!Array.isArray(rec.notes)) throw new Error('A recording needs a notes list.');
}

export class RecordingStore {
  private readonly dbName: string;
  private readonly factory: IDBFactory | undefined;
  private readonly keyRange: typeof IDBKeyRange | undefined;
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memory: Map<string, Recording> | null = null;

  constructor(dbName?: string, idb?: IDBFactory, keyRange?: typeof IDBKeyRange) {
    this.dbName = dbName ?? RECORDINGS_DB_NAME;
    const g = globalThis as { indexedDB?: IDBFactory; IDBKeyRange?: typeof IDBKeyRange };
    let factory: IDBFactory | undefined;
    try {
      factory = idb ?? g.indexedDB;
    } catch {
      factory = undefined;
    }
    this.factory = factory;
    // Only use the global IDBKeyRange with the global factory (key ranges are realm/implementation bound).
    this.keyRange = keyRange ?? (idb === undefined || idb === g.indexedDB ? g.IDBKeyRange : undefined);
    if (!this.factory) this.memory = new Map();
  }

  /** False when recordings are only kept in memory (IndexedDB unavailable). Resolves after opening. */
  async persistent(): Promise<boolean> {
    return (await this.db()) !== null;
  }

  async save(rec: Recording): Promise<void> {
    validate(rec);
    const db = await this.db();
    if (!db) {
      this.mem().set(rec.id, clone(rec));
      return;
    }
    const tx = db.transaction(RECORDINGS_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(RECORDINGS_STORE).put(clone(rec));
    await done;
  }

  async get(id: string): Promise<Recording | undefined> {
    const db = await this.db();
    if (!db) {
      const r = this.mem().get(id);
      return r ? clone(r) : undefined;
    }
    const tx = db.transaction(RECORDINGS_STORE, 'readonly');
    const result = await request<Recording | undefined>(tx.objectStore(RECORDINGS_STORE).get(id));
    return result ?? undefined;
  }

  /** Newest last. */
  async list(profileId: string, songId?: string): Promise<Recording[]> {
    const db = await this.db();
    let out: Recording[];
    if (!db) {
      out = [...this.mem().values()]
        .filter((r) => r.profileId === profileId && (songId === undefined || r.songId === songId))
        .map((r) => clone(r));
    } else {
      const store = db.transaction(RECORDINGS_STORE, 'readonly').objectStore(RECORDINGS_STORE);
      out =
        songId === undefined
          ? await request<Recording[]>(store.index(IDX_PROFILE).getAll(profileId))
          : await request<Recording[]>(store.index(IDX_PROFILE_SONG).getAll([profileId, songId]));
    }
    return out.sort(compareRecordings);
  }

  async remove(id: string): Promise<void> {
    const db = await this.db();
    if (!db) {
      this.mem().delete(id);
      return;
    }
    const tx = db.transaction(RECORDINGS_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(RECORDINGS_STORE).delete(id);
    await done;
  }

  async removeAllForProfile(profileId: string): Promise<void> {
    const db = await this.db();
    if (!db) {
      const m = this.mem();
      for (const [id, r] of m) if (r.profileId === profileId) m.delete(id);
      return;
    }
    const tx = db.transaction(RECORDINGS_STORE, 'readwrite');
    const done = transactionDone(tx);
    const store = tx.objectStore(RECORDINGS_STORE);
    // Delete inside the request callback so the transaction stays active.
    const keysReq = store.index(IDX_PROFILE).getAllKeys(profileId);
    keysReq.onsuccess = () => {
      for (const key of keysReq.result) store.delete(key);
    };
    await done;
  }

  /**
   * Remove recordings whose profile no longer exists (e.g. a profile delete whose recording clean-up
   * failed). `keepProfileIds` must be the COMPLETE list of existing profiles — callers should skip the
   * sweep when that list can't be trusted (profiles not persisted, or recovered from unreadable data).
   * Resolves with the number of recordings removed.
   */
  async removeOrphans(keepProfileIds: readonly string[]): Promise<number> {
    const keep = new Set(keepProfileIds);
    const db = await this.db();
    if (!db) {
      const m = this.mem();
      let removed = 0;
      for (const [id, r] of m) {
        if (!keep.has(r.profileId)) {
          m.delete(id);
          removed += 1;
        }
      }
      return removed;
    }
    const tx = db.transaction(RECORDINGS_STORE, 'readwrite');
    const done = transactionDone(tx);
    const store = tx.objectStore(RECORDINGS_STORE);
    let removed = 0;
    // Walk the profileId index by key only (no recording bodies are loaded).
    const cursorReq = store.index(IDX_PROFILE).openKeyCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      if (typeof cursor.key !== 'string' || !keep.has(cursor.key)) {
        store.delete(cursor.primaryKey);
        removed += 1;
      }
      cursor.continue();
    };
    await done;
    return removed;
  }

  /** First recording ever and the latest, for "Day 1 vs today". */
  async firstAndLatest(profileId: string, songId: string): Promise<{ first?: Recording; latest?: Recording }> {
    const db = await this.db();
    if (db && this.keyRange) {
      const store = db.transaction(RECORDINGS_STORE, 'readonly').objectStore(RECORDINGS_STORE);
      const index = store.index(IDX_PROFILE_SONG_CREATED);
      // createdAt is an ISO string; [] sorts after every string in IndexedDB key order.
      const range = this.keyRange.bound([profileId, songId, ''], [profileId, songId, []]);
      const [firstCursor, lastCursor] = await Promise.all([
        request(index.openCursor(range, 'next')),
        request(index.openCursor(range, 'prev')),
      ]);
      const first = firstCursor ? (firstCursor.value as Recording) : undefined;
      const latest = lastCursor ? (lastCursor.value as Recording) : undefined;
      return withFirstAndLatest(first, latest);
    }
    const all = await this.list(profileId, songId);
    return withFirstAndLatest(all[0], all[all.length - 1]);
  }

  /** Close the database connection (it reopens on the next call). */
  close(): void {
    const p = this.dbPromise;
    this.dbPromise = null;
    if (p) void p.then((db) => db?.close());
  }

  // ─── internals ───

  private mem(): Map<string, Recording> {
    if (!this.memory) this.memory = new Map();
    return this.memory;
  }

  private db(): Promise<IDBDatabase | null> {
    if (this.memory && !this.dbPromise) return Promise.resolve(null);
    if (!this.dbPromise) this.dbPromise = this.open();
    return this.dbPromise;
  }

  private open(): Promise<IDBDatabase | null> {
    const factory = this.factory;
    if (!factory) return Promise.resolve(null);
    return new Promise<IDBDatabase | null>((resolve) => {
      const fallback = (reason: unknown) => {
        console.warn('IndexedDB unavailable, keeping recordings in memory for this session.', reason);
        this.mem();
        resolve(null);
      };
      let req: IDBOpenDBRequest;
      try {
        req = factory.open(this.dbName, RECORDINGS_DB_VERSION);
      } catch (err) {
        fallback(err);
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        const store = db.objectStoreNames.contains(RECORDINGS_STORE)
          ? (req.transaction as IDBTransaction).objectStore(RECORDINGS_STORE)
          : db.createObjectStore(RECORDINGS_STORE, { keyPath: 'id' });
        if (!store.indexNames.contains(IDX_PROFILE)) store.createIndex(IDX_PROFILE, 'profileId');
        if (!store.indexNames.contains(IDX_PROFILE_SONG)) store.createIndex(IDX_PROFILE_SONG, ['profileId', 'songId']);
        if (!store.indexNames.contains(IDX_PROFILE_SONG_CREATED)) {
          store.createIndex(IDX_PROFILE_SONG_CREATED, ['profileId', 'songId', 'createdAt']);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        // Another tab wants to upgrade: step aside and reopen lazily next time.
        db.onversionchange = () => {
          db.close();
          if (this.dbPromise) this.dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => fallback(req.error);
      req.onblocked = () => {
        // Wait: onsuccess follows once the other connection closes.
      };
    });
  }
}

function withFirstAndLatest(first?: Recording, latest?: Recording): { first?: Recording; latest?: Recording } {
  const out: { first?: Recording; latest?: Recording } = {};
  if (first) out.first = first;
  if (latest) out.latest = latest;
  return out;
}
