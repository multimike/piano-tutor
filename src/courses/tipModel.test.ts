import { describe, it, expect } from 'vitest';
import type { Profile, Song, SongProgress } from '../core/types';
import { chartFromSymbols } from '../core/theory';
import { newSongProgress } from '../practice/coach';
import { fnv1a32 } from '../core/hash';
import { addDays } from './recap';
import { dayHash, todaysTip } from './tipModel';
import { FIXTURE_CATALOG, FIXTURE_FIRST_STEPS, fixtureProfile } from './testFixtures';
import type { TechniqueTip, Tip } from './types';

const IN_SEASON = '2026-11-20';
const OFF_SEASON = '2027-03-10';
const TIPS: TechniqueTip[] = [
  { id: 'l1-b', level: 1, title: 'Slow is fast', text: 'Accuracy first.' },
  { id: 'l1-a', level: 1, title: 'Soft hands', text: 'Loose wrists.' },
  { id: 'l2-a', level: 2, title: 'Left hand alone', text: 'Try the left hand.', action: { label: 'Open the Library', target: { to: 'library' } } },
  { id: 'l3-a', level: 3, title: 'Leave space', text: 'Fewer notes.' },
  { id: 'l1-needs', level: 1, title: 'Needs F', text: 'Needs a chord.', requires: { chords: ['F'] } },
  { id: 'l1-xmas', level: 1, title: 'Carols', text: 'Carol time.', season: { from: '12-01', to: '12-31' } },
];

/** Not a beginner (First Steps all done), level 1. */
const FS_DONE = Object.fromEntries(
  FIXTURE_FIRST_STEPS.units.flatMap((u) => u.lessons).map((l) => [l.id, { done: '2026-11-01', score: 1, attempts: 1 }]),
);
const settled = (p: Partial<Profile> = {}): Profile => fixtureProfile({ lessons: FS_DONE, ...p });

/** A profile id whose dayHash on `today` satisfies `ok`. */
function idWhere(today: string, ok: (h: number) => boolean): string {
  for (let i = 0; i < 1000; i++) if (ok(dayHash(`p${i}`, today))) return `p${i}`;
  throw new Error('no id');
}

const progress = (songId: string, lastPracticed: string, sessions = 3): SongProgress => ({ ...newSongProgress(songId, 0), sessions, lastPracticed });

const CAROL: Song = {
  id: 'my-carol',
  title: 'My carol',
  source: 'imported',
  chart: chartFromSymbols(['C', 'G'], { key: 'C' }),
  defaultStyleId: 'pulse',
  tags: ['christmas'],
};

const LABEL_TRAPS = [/^Continue/, /Play .* again/, /^Play the memory game$/, /^See the whole path$/, /^Add from Library$/];
function expectSafeLabel(t: Tip): void {
  for (const re of LABEL_TRAPS) expect(t.action?.label ?? '').not.toMatch(re);
}

describe('todaysTip', () => {
  it('dayHash is fnv1a32 of "id|date"', () => {
    expect(dayHash('p1', IN_SEASON)).toBe(fnv1a32(`p1|${IN_SEASON}`));
  });

  it('1. due recap cards come first', () => {
    const p = fixtureProfile({
      lessons: { 'fs-fx-c-chord': { done: '2026-11-01', score: 1, attempts: 1 } },
      recap: {
        'fs-fx-c-chord:c1': { box: 1, due: '2026-11-19', lapses: 0, reviews: 0 },
        'fs-fx-c-chord:c2': { box: 1, due: '2026-11-20', lapses: 0, reviews: 0 },
        'gone:x': { box: 1, due: '2026-11-01', lapses: 0, reviews: 0 },
      },
    });
    const t = todaysTip(p, IN_SEASON, FIXTURE_CATALOG, TIPS);
    expect(t).toEqual({ id: 'recap', kind: 'recap', title: 'Quick recap', text: '2 cards ready — about 1 min.', action: { label: 'Start recap', target: { to: 'recap' } } });
    const one = { ...p, recap: { 'fs-fx-c-chord:c1': p.recap['fs-fx-c-chord:c1'] } };
    expect(todaysTip(one, IN_SEASON, FIXTURE_CATALOG, TIPS).text).toBe('1 card ready — about 1 min.');
  });

  it('the tip changes once the due cards are answered', () => {
    const due = { box: 1, due: '2026-11-19', lapses: 0, reviews: 0 };
    const p = settled({ lessons: { 'fs-fx-hello': { done: '2026-11-01', score: 1, attempts: 1 } }, recap: { 'fs-fx-hello:q1': due } });
    expect(todaysTip(p, IN_SEASON, FIXTURE_CATALOG, TIPS).kind).toBe('recap');
    const answered = { ...p, recap: { 'fs-fx-hello:q1': { ...due, box: 2, due: '2026-11-23', reviews: 1 } } };
    expect(todaysTip(answered, IN_SEASON, FIXTURE_CATALOG, TIPS).kind).not.toBe('recap');
  });

  it('2. a new beginner is pointed at First Steps until they start it', () => {
    const t = todaysTip(fixtureProfile(), IN_SEASON, FIXTURE_CATALOG, TIPS);
    expect(t).toMatchObject({ id: 'start-first-steps', kind: 'start', action: { label: 'Open First Steps', target: { to: 'course', courseId: 'first-steps' } } });
    const started = fixtureProfile({ courses: { 'first-steps': { startedAt: '2026-11-19', lastActive: '2026-11-19', checks: {} } } });
    expect(todaysTip(started, IN_SEASON, FIXTURE_CATALOG, TIPS).kind).toBe('lesson');
  });

  it('3. the most recently active course (within 21 days) with a next lesson', () => {
    const p = settled({
      courses: {
        'first-steps': { startedAt: '2026-11-01', lastActive: '2026-11-10', checks: {} },
        'christmas-carols': { startedAt: '2026-11-01', lastActive: '2026-11-18', checks: {} },
      },
    });
    expect(todaysTip(p, IN_SEASON, FIXTURE_CATALOG, TIPS)).toEqual({
      id: 'lesson-xm-fx-four',
      kind: 'lesson',
      title: 'Pick up your course',
      text: 'Christmas Carols: A carol in 4',
      action: { label: 'Open lesson', target: { to: 'lesson', courseId: 'christmas-carols', lessonId: 'xm-fx-four' } },
    });
    const old = settled({ courses: { 'first-steps': { startedAt: '2026-10-01', lastActive: '2026-10-29', checks: {} } } });
    expect(todaysTip(old, IN_SEASON, FIXTURE_CATALOG, TIPS).kind).not.toBe('lesson');
    // A finished course has nowhere to go: skipped.
    const all = Object.fromEntries(FIXTURE_CATALOG.allLessons().map((r) => [r.lesson.id, { done: '2026-11-01', score: 1, attempts: 1 }]));
    const done = settled({ lessons: all, courses: { 'first-steps': { startedAt: '2026-11-01', lastActive: '2026-11-19', checks: {} } } });
    expect(todaysTip(done, IN_SEASON, FIXTURE_CATALOG, TIPS).kind).not.toBe('lesson');
  });

  it('3. an unfinished replay of a done lesson does not take over "Pick up your course"', () => {
    const p = settled({
      lessons: { 'fs-fx-hello': { done: '2026-11-01', score: 1, attempts: 1 } },
      courses: { 'first-steps': { startedAt: '2026-11-01', lastActive: '2026-11-19', checks: {}, current: { lessonId: 'fs-fx-hello', stepId: 'p1', results: {} } } },
    });
    expect(todaysTip(p, IN_SEASON, FIXTURE_CATALOG, TIPS)).toMatchObject({ id: 'lesson-fs-fx-c-chord', text: 'First Steps: The C chord' });
  });

  it('4. carol season on one day in three, only when the course is not started', () => {
    const id = idWhere(IN_SEASON, (h) => h % 3 === 0);
    const t = todaysTip(settled({ id }), IN_SEASON, FIXTURE_CATALOG, TIPS);
    expect(t).toMatchObject({ id: 'seasonal-carols', kind: 'seasonal', title: "It's carol season", action: { label: 'See the carols', target: { to: 'course', courseId: 'christmas-carols' } } });
    const other = idWhere(IN_SEASON, (h) => h % 3 !== 0);
    expect(todaysTip(settled({ id: other }), IN_SEASON, FIXTURE_CATALOG, TIPS).kind).not.toBe('seasonal');
    const offId = idWhere(OFF_SEASON, (h) => h % 3 === 0);
    expect(todaysTip(settled({ id: offId }), OFF_SEASON, FIXTURE_CATALOG, TIPS).kind).not.toBe('seasonal');
  });

  it('5. freshen-up on even hashes: oldest eligible song, never course songs or out-of-season carols', () => {
    const today = OFF_SEASON;
    const id = idWhere(today, (h) => h % 2 === 0 && h % 3 !== 0);
    const p = settled({
      id,
      importedSongs: [CAROL],
      songProgress: {
        'prog-pop-axis': progress('prog-pop-axis', new Date(2027, 1, 20, 12).toISOString()), // local noon, 18 days before
        'jam-pop-axis--C--whole': progress('jam-pop-axis--C--whole', '2027-02-25T12:00:00.000Z'),
        'course-fs-fx-loop--pr1': progress('course-fs-fx-loop--pr1', '2026-12-01T12:00:00.000Z'),
        'my-carol': progress('my-carol', '2026-12-20T12:00:00.000Z'),
        'prog-folk': progress('prog-folk', '2026-01-01T12:00:00.000Z', 1), // only one session
        'prog-canon': progress('prog-canon', '2027-03-05T12:00:00.000Z'), // too recent
        'not-a-song': progress('not-a-song', '2026-01-01T12:00:00.000Z'),
      },
    });
    const t = todaysTip(p, today, FIXTURE_CATALOG, TIPS);
    expect(t.id).toBe('freshen-prog-pop-axis');
    expect(t.kind).toBe('freshen');
    expect(t.title).toMatch(/^Freshen up: /);
    expect(t.text).toBe('Last played 18 days ago. One relaxed run-through keeps it in your fingers.');
    expect(t.action).toEqual({ label: 'Play it now', target: { to: 'practice', songId: 'prog-pop-axis' } });
    // In carol season the carol is allowed (and older).
    const xmas = '2026-12-31';
    const xid = idWhere(xmas, (h) => h % 2 === 0 && h % 3 !== 0);
    const q = { ...p, id: xid, songProgress: { ...p.songProgress, 'prog-pop-axis': progress('prog-pop-axis', '2026-12-25T12:00:00.000Z') } };
    expect(todaysTip(q, xmas, FIXTURE_CATALOG, TIPS).id).toBe('freshen-my-carol');
    // Jams are allowed.
    const onlyJam = settled({ id, songProgress: { 'jam-pop-axis--C--whole': p.songProgress['jam-pop-axis--C--whole'] } });
    expect(todaysTip(onlyJam, today, FIXTURE_CATALOG, TIPS).id).toBe('freshen-jam-pop-axis--C--whole');
  });

  it('5. technique on odd hashes, from the level pool (requires and season respected)', () => {
    const today = OFF_SEASON;
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const id = `t${i}`;
      if (dayHash(id, today) % 2 === 0) continue;
      const t = todaysTip(settled({ id }), today, FIXTURE_CATALOG, TIPS);
      expect(t.kind).toBe('technique');
      seen.add(t.id);
    }
    expect([...seen].sort()).toEqual(['l1-a', 'l1-b']);
    // Level 2 draws from levels 1 and 2.
    const l2 = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const id = `u${i}`;
      if (dayHash(id, today) % 2 === 0) continue;
      l2.add(todaysTip(settled({ id, chordsKnown: ['C', 'G', 'Am', 'F', 'Dm', 'Em'] }), today, FIXTURE_CATALOG, TIPS).id);
    }
    expect([...l2].sort()).toEqual(['l1-a', 'l1-b', 'l1-needs', 'l2-a']);
  });

  it('falls back to freshen-up without a technique tip, then to "Little and often"', () => {
    const today = OFF_SEASON;
    const odd = idWhere(today, (h) => h % 2 === 1 && h % 3 !== 0);
    const withSong = settled({ id: odd, songProgress: { 'prog-pop-axis': progress('prog-pop-axis', '2027-01-01T12:00:00.000Z') } });
    expect(todaysTip(withSong, today, FIXTURE_CATALOG, []).kind).toBe('freshen');
    expect(todaysTip(settled({ id: odd }), today, FIXTURE_CATALOG, [])).toEqual({
      id: 'fallback-little-often',
      kind: 'technique',
      title: 'Little and often',
      text: 'Ten relaxed minutes most days beats one long session a week.',
    });
  });

  it('is deterministic for a state and date, and varies across days', () => {
    const p = settled({ id: 'sam', songProgress: { 'prog-pop-axis': progress('prog-pop-axis', '2026-01-01T12:00:00.000Z') } });
    expect(todaysTip(p, OFF_SEASON, FIXTURE_CATALOG, TIPS)).toEqual(todaysTip(p, OFF_SEASON, FIXTURE_CATALOG, TIPS));
    const ids = new Set<string>();
    for (let d = 0; d < 30; d++) {
      const t = todaysTip(p, addDays(OFF_SEASON, d), FIXTURE_CATALOG, TIPS);
      expectSafeLabel(t);
      ids.add(t.id);
    }
    expect(ids.size).toBeGreaterThan(1);
  });

  it('no label matches the Home test strings', () => {
    const profiles: Profile[] = [
      fixtureProfile(),
      settled({ courses: { 'first-steps': { startedAt: '2026-11-19', lastActive: '2026-11-19', checks: {} } } }),
      settled({ id: idWhere(IN_SEASON, (h) => h % 3 === 0) }),
      settled({ songProgress: { 'prog-pop-axis': progress('prog-pop-axis', '2026-01-01T12:00:00.000Z') } }),
    ];
    for (const p of profiles) expectSafeLabel(todaysTip(p, IN_SEASON, FIXTURE_CATALOG, TIPS));
  });
});
