/**
 * Per-viewer conveniences of the "Band & singer" panel, kept in this browser (localStorage) with an
 * in-memory copy, keyed by profile + song:
 * - the level each role had before it was switched off, so switching it back on returns to it even
 *   after a session ran (the panel is unmounted while one runs) or the screen was left;
 * - whether the singer-stage nudge was dismissed (or the singer was switched off at that stage).
 *
 * Nothing depends on it for correctness: storage that is missing, blocked or full only means the
 * defaults come back (the 0–1 levels themselves are saved with the song's progress).
 */
import type { MixRole } from './BandMix';

const KEY = 'piano-tutor.band-mix.v1';
/** Most songs remembered (oldest dropped first), so the value stays small. */
const MAX_ENTRIES = 200;

export interface MixMemory {
  lastOn?: Partial<Record<MixRole, number>>;
  nudgeDismissed?: boolean;
}

let cache: Map<string, MixMemory> | null = null;

function storage(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

function load(): Map<string, MixMemory> {
  if (cache) return cache;
  cache = new Map();
  try {
    const raw = storage()?.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (v && typeof v === 'object') cache.set(k, sanitize(v as Record<string, unknown>));
      }
    }
  } catch {
    /* unreadable: start empty */
  }
  return cache;
}

function sanitize(v: Record<string, unknown>): MixMemory {
  const out: MixMemory = {};
  const lastOn = v.lastOn as Record<string, unknown> | undefined;
  if (lastOn && typeof lastOn === 'object') {
    const keep: Partial<Record<MixRole, number>> = {};
    for (const role of ['backing', 'singer'] as const) {
      const x = lastOn[role];
      if (typeof x === 'number' && Number.isFinite(x) && x > 0) keep[role] = Math.min(1, x);
    }
    out.lastOn = keep;
  }
  if (v.nudgeDismissed === true) out.nudgeDismissed = true;
  return out;
}

function save(map: Map<string, MixMemory>): void {
  while (map.size > MAX_ENTRIES) map.delete(map.keys().next().value as string);
  try {
    storage()?.setItem(KEY, JSON.stringify(Object.fromEntries(map)));
  } catch {
    /* full or blocked: the in-memory copy still works for this visit */
  }
}

export function readMixMemory(key: string): MixMemory {
  return load().get(key) ?? {};
}

export function writeMixMemory(key: string, change: MixMemory): void {
  const map = load();
  const prev = map.get(key) ?? {};
  map.delete(key); // re-insert: most recently used last
  map.set(key, {
    ...prev,
    ...change,
    lastOn: { ...prev.lastOn, ...change.lastOn },
  });
  save(map);
}

/** Test-only: forget the in-memory copy (the next read loads from storage again). */
export function resetMixMemoryCache(): void {
  cache = null;
}
