/**
 * Saved data stays backward compatible: sessions saved before the "how it sounds" stats existed load as
 * they are, the new optional fields round-trip, and the "a real pedal has been seen" flag is normalised.
 */
import { describe, expect, it } from 'vitest';
import type { SessionStats, SessionSummary } from '../core/types';
import { MemoryStorage, normalizeProfile, ProfileStore } from './store';

const OLD_STATS = {
  stepsTotal: 20, stepsHit: 18, wrongNotes: 2, timingErrorsMs: [50, 60, 70],
  transitions: [{ key: 'G→Am', gapsMs: [180, 200] }], accuracy: 0.9, velocityStdDev: 10, durationMs: 300000,
};

function session(stats: unknown, id = 's1'): Record<string, unknown> {
  return {
    id, songId: 'prog-pop-axis', styleId: 'waltz', mode: 'wait', handsMode: 'both', tempoFactor: 0.7, guideLevel: 0,
    startedAt: new Date(2026, 10, 14, 18, 30).toISOString(), stats,
  };
}

const NEW: Pick<SessionStats, 'pedal' | 'touch' | 'length'> = {
  pedal: { changes: 8, clean: 6, blurred: 2, dry: 0, blurredTransitions: [{ key: 'G→Am', count: 2 }] },
  touch: { accent: { mean: 92.4, sd: 5.1, n: 8 }, other: { mean: 63, sd: 4, n: 16 }, left: { mean: 92.4, sd: 5.1, n: 8 }, right: { mean: 63, sd: 4, n: 16 } },
  length: { notes: 56, held: 40, short: 3 },
};

describe('SessionStats: the optional pedal / touch / length fields', () => {
  it('an old session without them loads exactly as it was', () => {
    const p = normalizeProfile({ id: 'p1', name: 'Ana', sessions: [session(OLD_STATS)] })!;
    expect(p.sessions).toHaveLength(1);
    expect(p.sessions[0].stats).toEqual(OLD_STATS);
    expect('pedal' in p.sessions[0].stats).toBe(false);
    expect('touch' in p.sessions[0].stats).toBe(false);
    expect('length' in p.sessions[0].stats).toBe(false);
  });

  it('new sessions keep them through normalisation', () => {
    const p = normalizeProfile({ id: 'p1', name: 'Ana', sessions: [session({ ...OLD_STATS, ...NEW })] })!;
    expect(p.sessions[0].stats).toEqual({ ...OLD_STATS, ...NEW });
  });

  it('round-trips through recordSession, storage and export / import', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    store.recordSession(p.id, session({ ...OLD_STATS, ...NEW }) as unknown as SessionSummary, []);
    store.recordSession(p.id, session(OLD_STATS, 's2') as unknown as SessionSummary, []);
    // A fresh store over the same storage (a reload).
    const reloaded = new ProfileStore(storage).get(p.id)!;
    expect(reloaded.sessions[0].stats).toEqual({ ...OLD_STATS, ...NEW });
    expect(reloaded.sessions[1].stats).toEqual(OLD_STATS);
    // Export, delete, import.
    const json = store.exportProfile(p.id);
    store.remove(p.id);
    const back = store.importProfile(json);
    expect(back.sessions.map((s) => s.stats)).toEqual([{ ...OLD_STATS, ...NEW }, OLD_STATS]);
  });

  it('malformed values are dropped, never repaired into something untrue', () => {
    const stats = (over: Record<string, unknown>) => normalizeProfile({ id: 'p1', name: 'Ana', sessions: [session({ ...OLD_STATS, ...over })] })!.sessions[0].stats;
    expect(stats({ pedal: 'yes', touch: 5, length: null })).toEqual(OLD_STATS);
    expect(stats({ pedal: { clean: 3 } })).toEqual(OLD_STATS);
    expect(stats({ touch: { accent: { mean: 'loud', sd: 1, n: 3 }, bogus: { mean: 1, sd: 1, n: 1 } } })).toEqual(OLD_STATS);
    expect(stats({ length: { notes: 0, held: 0, short: 0 } })).toEqual(OLD_STATS);
    // The total is rebuilt from its parts; a group is clamped to the velocity range; counts fit inside notes.
    expect(stats({ pedal: { changes: 99, clean: 2.7, blurred: 1, dry: 0, blurredTransitions: [{ key: 'C→G', count: 1 }, { nope: 1 }] } }).pedal).toEqual({
      changes: 3, clean: 2, blurred: 1, dry: 0, blurredTransitions: [{ key: 'C→G', count: 1 }],
    });
    expect(stats({ touch: { other: { mean: 300, sd: -2, n: 4.9 } } }).touch).toEqual({ other: { mean: 127, sd: 0, n: 4 } });
    expect(stats({ length: { notes: 10, held: 30, short: 2 } }).length).toEqual({ notes: 10, held: 10, short: 2 });
  });
});

describe('settings.pedalSeen: a real pedal has been seen', () => {
  const base = { id: 'p1', name: 'Ana' };

  it('is absent on old profiles and only a real true is kept', () => {
    expect(normalizeProfile(base)!.settings.pedalSeen).toBeUndefined();
    expect('pedalSeen' in normalizeProfile(base)!.settings).toBe(false);
    expect(normalizeProfile({ ...base, settings: { pedalSeen: true } })!.settings.pedalSeen).toBe(true);
    for (const bad of [false, 'yes', 1, null]) {
      expect('pedalSeen' in normalizeProfile({ ...base, settings: { pedalSeen: bad } })!.settings).toBe(false);
    }
  });

  it('round-trips through storage and export / import', () => {
    const storage = new MemoryStorage();
    const store = new ProfileStore(storage);
    const p = store.create('Ana');
    expect(p.settings.pedalSeen).toBeUndefined();
    store.update(p.id, (x) => ({ ...x, settings: { ...x.settings, pedalSeen: true } }));
    expect(new ProfileStore(storage).get(p.id)!.settings.pedalSeen).toBe(true);
    const json = store.exportProfile(p.id);
    store.remove(p.id);
    expect(store.importProfile(json).settings.pedalSeen).toBe(true);
  });
});
