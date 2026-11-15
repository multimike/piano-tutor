/**
 * Ids snapshot: saved progress is keyed by course, unit, lesson, step and recap-card ids, so an id that
 * has shipped must never silently disappear. Every id in ids.snapshot.json must still exist in the
 * catalog or be listed in RETIRED_IDS (registry.ts), and every catalog id must be in the snapshot.
 *
 * After adding content on purpose, record the new ids once:
 *   UPDATE_IDS_SNAPSHOT=1 npx vitest run src/courses/ids.test.ts
 * Update mode only ever ADDS ids: the saved ids are kept (a retired id stays in the snapshot for good),
 * and it refuses to write while a saved id is neither live nor retired — so a rename or removal can't
 * slip through by regenerating the snapshot. Only the per-course lesson counts are replaced.
 * Never remove an id from the snapshot by hand — retire it in RETIRED_IDS instead.
 */
import { describe, expect, it } from 'vitest';
import { CATALOG, COURSES, RETIRED_IDS } from './registry';
import snapshotJson from './ids.snapshot.json';

interface IdsSnapshot {
  courses: string[];
  units: string[];
  lessons: string[];
  /** `${lessonId}:${stepId}` */
  steps: string[];
  /** `${lessonId}:${cardId}` (the recap key) */
  cards: string[];
  /** courseId → number of lessons (a count snapshot) */
  lessonCounts: Record<string, number>;
}

// node:fs without @types/node: import through a variable specifier and type it locally.
interface FsLike {
  writeFileSync(path: URL, data: string): void;
}

function currentIds(): IdsSnapshot {
  const refs = CATALOG.allLessons();
  return {
    courses: COURSES.map((c) => c.id),
    units: COURSES.flatMap((c) => c.units.map((u) => u.id)),
    lessons: refs.map((r) => r.lesson.id),
    steps: refs.flatMap((r) => r.lesson.steps.map((s) => `${r.lesson.id}:${s.id}`)),
    cards: refs.flatMap((r) => CATALOG.lessonCardKeys(r.lesson)),
    lessonCounts: Object.fromEntries(COURSES.map((c) => [c.id, CATALOG.lessonsOf(c).length])),
  };
}

const KINDS = ['courses', 'units', 'lessons', 'steps', 'cards'] as const;
const RETIRED_PREFIX: Record<(typeof KINDS)[number], string> = {
  courses: 'course:',
  units: 'unit:',
  lessons: 'lesson:',
  steps: 'step:',
  cards: 'card:',
};

/** Saved ids of `kind` that are neither in the catalog nor retired (renamed or removed by mistake). */
function missingIds(saved: IdsSnapshot, now: IdsSnapshot, retired: ReadonlySet<string>, kind: (typeof KINDS)[number]): string[] {
  const live = new Set(now[kind]);
  return saved[kind].filter((id) => !live.has(id) && !retired.has(RETIRED_PREFIX[kind] + id));
}

/**
 * The snapshot update mode writes: the saved ids in their saved order plus the new ones (never fewer),
 * and the current lesson counts. `missing` lists saved ids that are neither live nor retired; while it
 * is non-empty, update mode must not write.
 */
function mergeSnapshot(saved: IdsSnapshot, now: IdsSnapshot, retired: ReadonlySet<string>): {
  next: IdsSnapshot;
  missing: string[];
} {
  const missing = KINDS.flatMap((k) => missingIds(saved, now, retired, k).map((id) => RETIRED_PREFIX[k] + id));
  const union = (k: (typeof KINDS)[number]): string[] => {
    const known = new Set(saved[k]);
    return [...saved[k], ...now[k].filter((id) => !known.has(id))];
  };
  return {
    next: {
      courses: union('courses'),
      units: union('units'),
      lessons: union('lessons'),
      steps: union('steps'),
      cards: union('cards'),
      lessonCounts: now.lessonCounts,
    },
    missing,
  };
}

const update = import.meta.env.UPDATE_IDS_SNAPSHOT === '1';
const saved = snapshotJson as IdsSnapshot;
const now = currentIds();
const retired = new Set(RETIRED_IDS);

describe('course ids snapshot', () => {
  if (update) {
    it('adds the new ids to ids.snapshot.json (never drops a saved one)', async () => {
      const { next, missing } = mergeSnapshot(saved, now, retired);
      expect(
        missing,
        'Not written: these saved ids are gone. Put the old id back, or add it to RETIRED_IDS in registry.ts, then run the update again',
      ).toEqual([]);
      const fsModule = 'node:fs';
      const fs = (await import(/* @vite-ignore */ fsModule)) as FsLike;
      fs.writeFileSync(new URL('./ids.snapshot.json', import.meta.url), `${JSON.stringify(next, null, 2)}\n`);
      expect(now.courses.length).toBe(COURSES.length);
    });
    return;
  }

  it.each(KINDS)('every saved %s id still exists or is retired', (kind) => {
    const missing = missingIds(saved, now, retired, kind);
    expect(missing, 'Renamed or removed? Put the old id back, or add it to RETIRED_IDS in registry.ts').toEqual([]);
  });

  it.each(KINDS)('every %s id in the catalog is in the snapshot', (kind) => {
    const known = new Set(saved[kind]);
    const added = now[kind].filter((id) => !known.has(id));
    expect(added, 'New ids: run UPDATE_IDS_SNAPSHOT=1 npx vitest run src/courses/ids.test.ts').toEqual([]);
  });

  it('matches the lesson count per course', () => {
    expect(now.lessonCounts).toEqual(saved.lessonCounts);
  });

  it('never reuses a retired id, and retired ids are well-formed', () => {
    const pattern = /^(course|unit|lesson):[^:]+$|^(step|card):[^:]+:[^:]+$/;
    expect(RETIRED_IDS.filter((id) => !pattern.test(id))).toEqual([]);
    const live = new Set(KINDS.flatMap((k) => now[k].map((id) => RETIRED_PREFIX[k] + id)));
    expect(RETIRED_IDS.filter((id) => live.has(id))).toEqual([]);
  });

  it('update mode keeps saved and retired ids, adds new ones, and refuses to drop an unretired one', () => {
    const base: IdsSnapshot = {
      courses: ['c'], units: ['u'], lessons: ['l-old', 'l-gone', 'l-keep'], steps: ['l-keep:s1'], cards: ['l-keep:c1'],
      lessonCounts: { c: 3 },
    };
    const live: IdsSnapshot = {
      courses: ['c'], units: ['u'], lessons: ['l-keep', 'l-new'], steps: ['l-keep:s1', 'l-new:s1'], cards: ['l-keep:c1'],
      lessonCounts: { c: 2 },
    };
    // l-old renamed to l-new without retiring it: nothing may be written.
    const bad = mergeSnapshot(base, live, new Set(['lesson:l-gone']));
    expect(bad.missing).toEqual(['lesson:l-old']);
    // Once retired, the merge keeps both old ids (in saved order) and appends the new ones.
    const ok = mergeSnapshot(base, live, new Set(['lesson:l-gone', 'lesson:l-old']));
    expect(ok.missing).toEqual([]);
    expect(ok.next.lessons).toEqual(['l-old', 'l-gone', 'l-keep', 'l-new']);
    expect(ok.next.steps).toEqual(['l-keep:s1', 'l-new:s1']);
    expect(ok.next.lessonCounts).toEqual({ c: 2 });
  });
});
