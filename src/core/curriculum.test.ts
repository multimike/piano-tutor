import { describe, it, expect, vi } from 'vitest';
import type { KeyName, PathStep, Profile, Song } from './types';
import type { Course } from '../courses/types';
import { chartFromSymbols, chartSymbols, keyToPc } from './theory';
import { STYLES, getStyle } from './patterns';
import { CHRISTMAS_SONGS } from './carols';
import { SWEDISH_CHRISTMAS_SONGS } from './julsanger';
import { courseSongId, isExerciseSongId } from './songIds';
import { CATALOG } from '../courses/registry';
import {
  BUILTIN_SONGS,
  LEARNING_PATH,
  PROGRESSIONS,
  allSongs,
  chartPlayableKeys,
  comfortableBpm,
  findSong,
  getPathStep,
  getProgression,
  nextPathStep,
  playableKeys,
  playableProgressions,
  relatedSongs,
  songForPathStep,
  songNumerals,
} from './curriculum';

// The real registry plus one small test-only course (ids prefixed 'zz-test-', never shipped), so the
// course-song lookup is tested independently of the real course content.
vi.mock('../courses/registry', async (importOriginal) => {
  const real = await importOriginal<typeof import('../courses/registry')>();
  const { makeCatalog } = await import('../courses/catalog');
  const testCourse: Course = {
    id: 'zz-test-course',
    title: 'Test course',
    tagline: 'Test',
    description: 'Only used by curriculum.test.ts.',
    icon: 'keys',
    units: [
      {
        id: 'zz-test-unit',
        title: 'Unit',
        summary: 'Unit',
        lessons: [
          {
            id: 'zz-test-lesson',
            title: 'Test lesson',
            level: 1,
            minutes: 5,
            summary: 'A lesson',
            steps: [
              { id: 'intro', kind: 'read', title: 'Intro', text: ['Hello.'] },
              {
                id: 'loop',
                kind: 'practice',
                title: 'Play the loop',
                text: 'Play C, G, Am and F.',
                chart: { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' },
                styleId: 'pulse',
                hands: 'both',
                goal: { accuracy: 0.8 },
              },
              {
                id: 'mine',
                kind: 'memory',
                title: 'From my song',
                text: 'Remember the chords of your song.',
                chart: { from: 'song', songId: 'imp-course' },
                goal: { roundsWon: 2 },
              },
            ],
            recap: [{ id: 'q1', kind: 'drill', gen: { gen: 'high-low' } }],
          },
        ],
      },
    ],
  };
  const courses = [...real.COURSES, testCourse];
  return { ...real, COURSES: courses, CATALOG: makeCatalog(courses) };
});

function makeProfile(over: Partial<Profile> = {}): Profile {
  return {
    id: 'p1',
    name: 'Test',
    avatar: '🎹',
    color: '#3366ff',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: {
      lights: {
        enabled: false,
        channel: 1,
        velocity: 1,
        muteChannel: true,
        lowest: 21,
        highest: 108,
        blinkMs: 400,
      },
      keyboardLowest: 21,
      keyboardHighest: 108,
      monitorInput: true,
      backingVolume: 0.8,
      defaultGuideLevel: 0,
      sessionMinutes: 10,
    },
    activeSongIds: [],
    repertoire: [],
    songProgress: {},
    patternMastery: {},
    chordsKnown: [],
    pathCompleted: [],
    colourTechniquesTried: [],
    practiceLog: [],
    sessions: [],
    importedSongs: [],
    memoryBest: {},
    lessons: {},
    courses: {},
    recap: {},
    ...over,
  };
}

function importedSong(id: string, symbols: string[], key: KeyName = 'C', title = id): Song {
  return {
    id,
    title,
    source: 'imported',
    chart: chartFromSymbols(symbols, { key }),
    defaultStyleId: 'pulse',
    tags: ['imported'],
  };
}

const STYLE_IDS = new Set(STYLES.map((s) => s.id));
const prog = (id: string) => getProgression(id);
const songSymbols = (s: Song, n?: number): string[] => chartSymbols(s.chart).slice(0, n);

// ─── Progressions ────────────────────────────────────────────────────────────

describe('PROGRESSIONS', () => {
  const REQUIRED: Record<string, string[]> = {
    'pop-axis': ['I', 'V', 'vi', 'IV'],
    'sad-axis': ['vi', 'IV', 'I', 'V'],
    lift: ['I', 'IV', 'V', 'vi'],
    'doo-wop': ['I', 'vi', 'IV', 'V'],
    folk: ['I', 'IV', 'I', 'V'],
    'minor-fall': ['i', 'VII', 'VI', 'V'],
    canon: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'],
    'plagal-soul': ['I', 'IV', 'iv', 'I'],
  };

  it('has exactly the 10 required ids, unique', () => {
    const ids = PROGRESSIONS.map((p) => p.id);
    expect(new Set(ids).size).toBe(10);
    expect([...ids].sort()).toEqual(
      ['blues', 'canon', 'doo-wop', 'folk', 'jazz-251', 'lift', 'minor-fall', 'plagal-soul', 'pop-axis', 'sad-axis'].sort(),
    );
  });

  it('uses the specified numerals', () => {
    for (const [id, numerals] of Object.entries(REQUIRED)) expect(prog(id).numerals).toEqual(numerals);
    expect(prog('jazz-251').numerals.slice(0, 3)).toEqual(['ii7', 'V7', 'Imaj7']);
    const blues = prog('blues').numerals;
    expect(blues).toHaveLength(12);
    expect(blues).toEqual(['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7']);
  });

  it('only minor-fall is minor', () => {
    expect(PROGRESSIONS.filter((p) => p.mode === 'minor').map((p) => p.id)).toEqual(['minor-fall']);
  });

  it('has unique ascending orders, pop-axis first, array sorted by order', () => {
    const orders = PROGRESSIONS.map((p) => p.order);
    expect(new Set(orders).size).toBe(orders.length);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(PROGRESSIONS[0].id).toBe('pop-axis');
  });

  it('has non-trivial names, descriptions and feel words', () => {
    for (const p of PROGRESSIONS) {
      expect(p.name.length).toBeGreaterThan(3);
      expect(p.description.length).toBeGreaterThan(40);
      expect(p.feel.length).toBeGreaterThan(3);
    }
  });

  it('getProgression returns by id and throws on unknown', () => {
    expect(getProgression('lift').numerals).toEqual(['I', 'IV', 'V', 'vi']);
    expect(() => getProgression('nope')).toThrow();
  });

  it('order matches the order progressions first appear on the learning path', () => {
    const firstSeen: string[] = [];
    for (const s of LEARNING_PATH) if (!firstSeen.includes(s.progressionId)) firstSeen.push(s.progressionId);
    expect(firstSeen).toEqual([...PROGRESSIONS].sort((a, b) => a.order - b.order).map((p) => p.id));
  });
});

// ─── Built-in songs ──────────────────────────────────────────────────────────

describe('BUILTIN_SONGS', () => {
  it('has a prog-<id> song for each progression plus the Someone You Loved loop, unique ids', () => {
    const ids = BUILTIN_SONGS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PROGRESSIONS) expect(ids).toContain(`prog-${p.id}`);
    expect(ids).toContain('someone-you-loved-chords');
    expect(BUILTIN_SONGS).toHaveLength(PROGRESSIONS.length + 1 + CHRISTMAS_SONGS.length + SWEDISH_CHRISTMAS_SONGS.length);
  });

  it('includes every Christmas carol (carol-* ids) and Swedish Christmas song (jul-*), tagged christmas, findable and in the Library list', () => {
    const ids = BUILTIN_SONGS.map((s) => s.id);
    for (const carol of [...CHRISTMAS_SONGS, ...SWEDISH_CHRISTMAS_SONGS]) {
      expect(carol.id.startsWith(CHRISTMAS_SONGS.includes(carol) ? 'carol-' : 'jul-')).toBe(true);
      expect(carol.tags).toContain('christmas');
      expect(ids).toContain(carol.id);
      expect(findSong(carol.id)).toBe(carol);
      expect(allSongs()).toContain(carol);
    }
    expect(BUILTIN_SONGS.slice(PROGRESSIONS.length + 1)).toEqual([...CHRISTMAS_SONGS, ...SWEDISH_CHRISTMAS_SONGS]);
  });

  it('never lists generated exercise songs (path / course) as built-ins', () => {
    expect(BUILTIN_SONGS.filter((s) => isExerciseSongId(s.id))).toEqual([]);
  });

  it('progression songs are chord charts in C (A minor for minor) with concrete chords', () => {
    expect(songSymbols(findSong('prog-pop-axis')!, 4)).toEqual(['C', 'G', 'Am', 'F']);
    expect(songSymbols(findSong('prog-sad-axis')!, 4)).toEqual(['Am', 'F', 'C', 'G']);
    expect(songSymbols(findSong('prog-lift')!, 4)).toEqual(['C', 'F', 'G', 'Am']);
    expect(songSymbols(findSong('prog-doo-wop')!, 4)).toEqual(['C', 'Am', 'F', 'G']);
    expect(songSymbols(findSong('prog-folk')!, 4)).toEqual(['C', 'F', 'C', 'G']);
    expect(songSymbols(findSong('prog-plagal-soul')!, 4)).toEqual(['C', 'F', 'Fm', 'C']);
    expect(songSymbols(findSong('prog-canon')!, 8)).toEqual(['C', 'G', 'Am', 'Em', 'F', 'C', 'F', 'G']);
    expect(songSymbols(findSong('prog-jazz-251')!, 3)).toEqual(['Dm7', 'G7', 'Cmaj7']);
    expect(songSymbols(findSong('prog-blues')!, 12)).toEqual(
      ['C7', 'C7', 'C7', 'C7', 'F7', 'F7', 'C7', 'C7', 'G7', 'F7', 'C7', 'G7'],
    );
    const minor = findSong('prog-minor-fall')!;
    expect(minor.chart.key).toBe('A');
    expect(minor.chart.mode).toBe('minor');
    expect(songSymbols(minor, 4)).toEqual(['Am', 'G', 'F', 'E']);
    // The V chord is major: E G# B.
    expect(minor.chart.events[3].chord).toEqual({ root: 4, quality: 'maj' });
  });

  it('progression songs: source, progressionId, valid style, bpm in range, bar length matches style', () => {
    for (const p of PROGRESSIONS) {
      const s = findSong(`prog-${p.id}`)!;
      expect(s.source).toBe('progression');
      expect(s.progressionId).toBe(p.id);
      expect(s.chart.key).toBe(p.mode === 'minor' ? 'A' : 'C');
      expect(s.chart.mode).toBe(p.mode);
      expect(STYLE_IDS.has(s.defaultStyleId)).toBe(true);
      const st = getStyle(s.defaultStyleId);
      expect(s.chart.bpm).toBeGreaterThanOrEqual(st.bpmRange[0]);
      expect(s.chart.bpm).toBeLessThanOrEqual(st.bpmRange[1]);
      expect(s.chart.beatsPerBar).toBe(st.beatsPerBar);
      expect(s.reference).toBeUndefined();
      expect(s.chart.totalBeats).toBe(s.chart.events.reduce((t, e) => t + e.beats, 0));
      // Loops are long enough to settle into (≥ 16 bars).
      expect(s.chart.totalBeats / s.chart.beatsPerBar).toBeGreaterThanOrEqual(16);
    }
  });

  it("'someone-you-loved-chords' is exactly as specified", () => {
    const s = findSong('someone-you-loved-chords')!;
    expect(s.title).toBe('Someone You Loved (chord loop)');
    expect(s.artist).toBe('Lewis Capaldi');
    expect(s.source).toBe('builtin');
    expect(s.defaultStyleId).toBe('pulse');
    expect(s.chart.key).toBe('Db');
    expect(s.chart.mode).toBe('major');
    expect(s.chart.beatsPerBar).toBe(4);
    expect(s.chart.bpm).toBe(110);
    expect(s.chart.events).toHaveLength(16);
    expect(s.chart.totalBeats).toBe(64);
    const syms = chartSymbols(s.chart);
    for (let r = 0; r < 4; r++) expect(syms.slice(r * 4, r * 4 + 4)).toEqual(['Db', 'Gb', 'Ab', 'Bbm']);
    s.chart.events.forEach((e, i) => {
      expect(e.startBeat).toBe(i * 4);
      expect(e.beats).toBe(4);
    });
    expect(s.chart.events.slice(0, 4).map((e) => e.chord)).toEqual([
      { root: 1, quality: 'maj' },
      { root: 6, quality: 'maj' },
      { root: 8, quality: 'maj' },
      { root: 10, quality: 'min' },
    ]);
    expect(s.notes).toMatch(/chord/i);
    expect(s.notes).toMatch(/MIDI/);
    expect(s.reference).toBeUndefined();
    // Pulse tempo range must contain 110.
    const [lo, hi] = getStyle('pulse').bpmRange;
    expect(110).toBeGreaterThanOrEqual(lo);
    expect(110).toBeLessThanOrEqual(hi);
  });
});

// ─── Learning path ───────────────────────────────────────────────────────────

describe('LEARNING_PATH', () => {
  it('has 16–24 steps with unique ids and non-empty text', () => {
    expect(LEARNING_PATH.length).toBeGreaterThanOrEqual(16);
    expect(LEARNING_PATH.length).toBeLessThanOrEqual(24);
    expect(new Set(LEARNING_PATH.map((s) => s.id)).size).toBe(LEARNING_PATH.length);
    for (const s of LEARNING_PATH) {
      expect(s.title.trim().length).toBeGreaterThan(0);
      expect(s.goal.trim().length).toBeGreaterThan(20);
    }
  });

  it('every styleId exists in STYLES and every progressionId in PROGRESSIONS', () => {
    const progIds = new Set(PROGRESSIONS.map((p) => p.id));
    for (const s of LEARNING_PATH) {
      expect(STYLE_IDS.has(s.styleId), `${s.id} style ${s.styleId}`).toBe(true);
      expect(progIds.has(s.progressionId), `${s.id} progression ${s.progressionId}`).toBe(true);
    }
  });

  it("starts with pop-axis whole → half → pulse in C, then sad-axis pulse", () => {
    const head = LEARNING_PATH.slice(0, 4).map((s) => [s.progressionId, s.styleId, s.key]);
    expect(head).toEqual([
      ['pop-axis', 'whole', 'C'],
      ['pop-axis', 'half', 'C'],
      ['pop-axis', 'pulse', 'C'],
      ['sad-axis', 'pulse', 'C'],
    ]);
    expect(LEARNING_PATH[4]).toMatchObject({ progressionId: 'lift', styleId: 'pulse' });
    expect(LEARNING_PATH[5]).toMatchObject({ progressionId: 'doo-wop', styleId: 'pulse' });
  });

  it('covers all progressions and the core style ladder', () => {
    const progs = new Set(LEARNING_PATH.map((s) => s.progressionId));
    for (const p of PROGRESSIONS) expect(progs.has(p.id)).toBe(true);
    const styles = new Set(LEARNING_PATH.map((s) => s.styleId));
    for (const id of ['whole', 'half', 'pulse', 'broken', 'waltz', 'pop8', 'ballad-push', 'arpeggio', 'reggae', 'swing']) {
      expect(styles.has(id), id).toBe(true);
    }
    expect(LEARNING_PATH.find((s) => s.progressionId === 'jazz-251')?.styleId).toBe('swing');
  });

  it('changes the rhythm OR the chords at each step — never both, and never nothing', () => {
    for (let i = 1; i < LEARNING_PATH.length; i++) {
      const a = LEARNING_PATH[i - 1];
      const b = LEARNING_PATH[i];
      const styleChanged = a.styleId !== b.styleId;
      const chordsChanged = a.progressionId !== b.progressionId || a.key !== b.key;
      expect(styleChanged && chordsChanged, `${a.id} → ${b.id}`).toBe(false);
      expect(styleChanged || chordsChanged, `${a.id} → ${b.id}`).toBe(true);
    }
  });

  it('introduces new styles only on known progressions and new progressions only in known styles', () => {
    const seenStyles = new Set<string>();
    const seenProgs = new Set<string>();
    LEARNING_PATH.forEach((s, i) => {
      if (i > 0) {
        if (!seenStyles.has(s.styleId)) expect(seenProgs.has(s.progressionId), s.id).toBe(true);
        if (!seenProgs.has(s.progressionId)) expect(seenStyles.has(s.styleId), s.id).toBe(true);
      }
      seenStyles.add(s.styleId);
      seenProgs.add(s.progressionId);
    });
  });

  it('stays in C / G / F (or their relative minors) for the first half', () => {
    const easySig = new Set([0, 7, 5]); // C, G, F major signatures
    const sig = (s: PathStep): number => {
      const tonic = keyToPc(s.key);
      return prog(s.progressionId).mode === 'minor' ? (tonic + 3) % 12 : tonic;
    };
    const half = Math.ceil(LEARNING_PATH.length / 2);
    for (const s of LEARNING_PATH.slice(0, half)) {
      if (s.key === 'Db') continue; // the one deliberate "Someone You Loved" key step
      expect(easySig.has(sig(s)), s.id).toBe(true);
    }
    // Later keys include D and Bb.
    const keys = new Set(LEARNING_PATH.map((s) => s.key));
    expect(keys.has('D')).toBe(true);
    expect(keys.has('Bb')).toBe(true);
  });

  it("includes exactly one step in Db, on 'lift' (the Someone You Loved key)", () => {
    const db = LEARNING_PATH.filter((s) => s.key === 'Db');
    expect(db).toHaveLength(1);
    expect(db[0].progressionId).toBe('lift');
    expect(songSymbols(songForPathStep(db[0]), 4)).toEqual(['Db', 'Gb', 'Ab', 'Bbm']);
  });

  it('getPathStep finds by id', () => {
    expect(getPathStep(LEARNING_PATH[3].id)).toBe(LEARNING_PATH[3]);
    expect(getPathStep('missing')).toBeUndefined();
  });
});

// ─── songForPathStep ─────────────────────────────────────────────────────────

describe('songForPathStep', () => {
  it('builds the first step as C G Am F whole notes in 4/4', () => {
    const s = songForPathStep(LEARNING_PATH[0]);
    expect(s.id).toBe(`path-${LEARNING_PATH[0].id}`);
    expect(s.source).toBe('progression');
    expect(s.defaultStyleId).toBe('whole');
    expect(s.progressionId).toBe('pop-axis');
    expect(s.chart.key).toBe('C');
    expect(s.chart.beatsPerBar).toBe(4);
    expect(songSymbols(s, 4)).toEqual(['C', 'G', 'Am', 'F']);
    expect(s.chart.events[0]).toMatchObject({ startBeat: 0, beats: 4 });
    expect(s.chart.totalBeats).toBe(64); // 4 chords × 4 repeats × 4 beats
  });

  it('every step song uses the step key, mode, style bar length and an in-range bpm', () => {
    for (const step of LEARNING_PATH) {
      const s = songForPathStep(step);
      const st = getStyle(step.styleId);
      const p = prog(step.progressionId);
      expect(s.chart.key).toBe(step.key);
      expect(s.chart.mode).toBe(p.mode);
      expect(s.chart.beatsPerBar).toBe(st.beatsPerBar);
      expect(s.chart.bpm).toBeGreaterThanOrEqual(st.bpmRange[0]);
      expect(s.chart.bpm).toBeLessThanOrEqual(st.bpmRange[1]);
      expect(s.chart.events.length % p.numerals.length).toBe(0);
      expect(s.chart.totalBeats / s.chart.beatsPerBar).toBeGreaterThanOrEqual(16);
    }
  });

  it('transposes concretely: folk in G, minor-fall in D minor, jazz in Bb, blues in Bb', () => {
    const find = (p: string, k: KeyName) => LEARNING_PATH.find((s) => s.progressionId === p && s.key === k)!;
    expect(songSymbols(songForPathStep(find('folk', 'G')), 4)).toEqual(['G', 'C', 'G', 'D']);
    const mf = songForPathStep(find('minor-fall', 'D'));
    expect(mf.chart.mode).toBe('minor');
    expect(songSymbols(mf, 4)).toEqual(['Dm', 'C', 'Bb', 'A']);
    expect(songSymbols(songForPathStep(find('jazz-251', 'Bb')), 3)).toEqual(['Cm7', 'F7', 'Bbmaj7']);
    const blues = songForPathStep(find('blues', 'Bb'));
    expect(songSymbols(blues, 12)).toEqual(['Bb7', 'Bb7', 'Bb7', 'Bb7', 'Eb7', 'Eb7', 'Bb7', 'Bb7', 'F7', 'Eb7', 'Bb7', 'F7']);
  });

  it('waltz steps get 3-beat bars', () => {
    const w = LEARNING_PATH.find((s) => s.styleId === 'waltz')!;
    const s = songForPathStep(w);
    expect(s.chart.beatsPerBar).toBe(3);
    expect(s.chart.events[1].startBeat).toBe(3);
  });

  it('comfortableBpm sits inside every style range', () => {
    for (const st of STYLES) {
      const b = comfortableBpm(st.id);
      expect(b).toBeGreaterThanOrEqual(st.bpmRange[0]);
      expect(b).toBeLessThanOrEqual(st.bpmRange[1]);
    }
    expect(comfortableBpm('no-such-style')).toBe(80);
  });
});

// ─── Lookup ──────────────────────────────────────────────────────────────────

describe('findSong / allSongs', () => {
  const imp = importedSong('imp-1', ['C', 'G', 'Am', 'F']);

  it('finds built-ins without a profile and imported songs with one', () => {
    expect(findSong('prog-lift')?.progressionId).toBe('lift');
    expect(findSong('imp-1')).toBeUndefined();
    expect(findSong('imp-1', makeProfile({ importedSongs: [imp] }))).toBe(imp);
    expect(findSong('nope', makeProfile())).toBeUndefined();
  });

  it('resolves path-<stepId> ids to the step song', () => {
    const step = LEARNING_PATH[2];
    const s = findSong(`path-${step.id}`);
    expect(s?.defaultStyleId).toBe(step.styleId);
    expect(findSong('path-does-not-exist')).toBeUndefined();
  });

  it('resolves course-<lessonId>--<stepId> ids to the lesson step song', () => {
    const s = findSong(courseSongId('zz-test-lesson', 'loop'));
    expect(s?.id).toBe('course-zz-test-lesson--loop');
    expect(s?.defaultStyleId).toBe('pulse');
    expect(s?.tags).toContain('course');
    expect(s?.tags).toContain('zz-test-course');
    expect(s && chartSymbols(s.chart).slice(0, 4)).toEqual(['C', 'G', 'Am', 'F']);
    // Course songs never show up in the Library list.
    expect(allSongs(makeProfile()).some((x) => x.id === s?.id)).toBe(false);
  });

  it("a course step charted from a song resolves it through the profile's imported songs", () => {
    const imp = importedSong('imp-course', ['D', 'A', 'Bm', 'G'], 'D');
    const id = courseSongId('zz-test-lesson', 'mine');
    const s = findSong(id, makeProfile({ importedSongs: [imp] }));
    expect(s && chartSymbols(s.chart).slice(0, 4)).toEqual(['D', 'A', 'Bm', 'G']);
    // Without that song (another profile) the lookup quietly finds nothing.
    expect(findSong(id, makeProfile())).toBeUndefined();
    expect(findSong(id)).toBeUndefined();
  });

  it('unknown or malformed course song ids → undefined', () => {
    for (const id of ['course-x--y', 'course-zz-test-lesson--nope', 'course-zz-test-lesson--intro', 'course-zz-test-lesson', 'course-a--b--c', 'course---loop']) {
      expect(findSong(id, makeProfile())).toBeUndefined();
    }
  });

  it('every song step of the real course catalog resolves', () => {
    for (const ref of CATALOG.allLessons()) {
      for (const step of ref.lesson.steps) {
        if (step.kind !== 'practice' && step.kind !== 'memory' && step.kind !== 'colour') continue;
        if (step.chart.from === 'song' && step.chart.songId === 'imp-course') continue; // test course: needs the profile
        expect(findSong(courseSongId(ref.lesson.id, step.id)), `${ref.lesson.id}/${step.id}`).toBeDefined();
      }
    }
  });

  it('built-ins win over an imported song with the same id', () => {
    const clash = { ...imp, id: 'prog-lift', title: 'Clash' };
    const p = makeProfile({ importedSongs: [clash] });
    expect(findSong('prog-lift', p)?.title).not.toBe('Clash');
    expect(allSongs(p).filter((s) => s.id === 'prog-lift')).toHaveLength(1);
  });

  it('allSongs = built-ins then imported', () => {
    expect(allSongs()).toEqual(BUILTIN_SONGS);
    const all = allSongs(makeProfile({ importedSongs: [imp] }));
    expect(all).toHaveLength(BUILTIN_SONGS.length + 1);
    expect(all[all.length - 1]).toBe(imp);
  });
});

describe('nextPathStep', () => {
  it('returns the first step for a new profile', () => {
    expect(nextPathStep(makeProfile())).toBe(LEARNING_PATH[0]);
  });

  it('returns the first not-completed step in path order', () => {
    const p = makeProfile({ pathCompleted: [LEARNING_PATH[0].id, LEARNING_PATH[1].id] });
    expect(nextPathStep(p)).toBe(LEARNING_PATH[2]);
    // Out-of-order completion: a gap earlier in the path comes first.
    const gap = makeProfile({ pathCompleted: [LEARNING_PATH[0].id, LEARNING_PATH[2].id] });
    expect(nextPathStep(gap)).toBe(LEARNING_PATH[1]);
  });

  it('ignores unknown ids and returns null when everything is done', () => {
    expect(nextPathStep(makeProfile({ pathCompleted: ['bogus'] }))).toBe(LEARNING_PATH[0]);
    expect(nextPathStep(makeProfile({ pathCompleted: LEARNING_PATH.map((s) => s.id) }))).toBeNull();
  });
});

// ─── Playable progressions ───────────────────────────────────────────────────

describe('chartPlayableKeys (a song\'s ✓ keys)', () => {
  it('lists the keys where every chord of the chart is known, in KEYS order', () => {
    const jingle = findSong('carol-jingle-bells')!; // C F G G7 D7
    expect(chartPlayableKeys(jingle.chart, ['C', 'F', 'G', 'G7', 'D7'])).toEqual(['C']);
    // The same chords a fifth up: G C D D7 A7.
    expect(chartPlayableKeys(jingle.chart, ['C', 'F', 'G', 'G7', 'D7', 'D', 'D7', 'A7'])).toEqual(['C', 'G']);
  });

  it('matches qualities exactly, merges enharmonics and ignores slash basses', () => {
    const chart = chartFromSymbols(['Db', 'Gb', 'Ab', 'Bbm'], { key: 'Db' });
    expect(chartPlayableKeys(chart, ['C#', 'F#', 'G#', 'A#m'])).toEqual(['Db']);
    expect(chartPlayableKeys(chart, ['C#', 'F#', 'G#7', 'A#m'])).toEqual([]);
    const slash = chartFromSymbols(['C', 'G/B', 'Am', 'F'], { key: 'C' });
    expect(chartPlayableKeys(slash, ['C', 'G', 'Am', 'F'])).toEqual(['C']);
  });

  it('works from any written key (a minor chart keeps its minor tonic)', () => {
    const am = chartFromSymbols(['Am', 'Dm', 'E'], { key: 'A', mode: 'minor' });
    expect(chartPlayableKeys(am, ['Em', 'Am', 'B'])).toEqual(['E']);
    expect(chartPlayableKeys(am, [])).toEqual([]);
  });
});

describe('playableProgressions / playableKeys', () => {
  const ids = (chords: string[]) => playableProgressions(chords).map((p) => p.id);

  it('C G Am F unlocks the four-chord loops (and nothing needing other chords)', () => {
    expect(ids(['C', 'G', 'Am', 'F'])).toEqual(['pop-axis', 'sad-axis', 'lift', 'doo-wop', 'folk']);
  });

  it('works in any key: G D Em C unlocks the same loops, in G', () => {
    expect(ids(['G', 'D', 'Em', 'C'])).toEqual(['pop-axis', 'sad-axis', 'lift', 'doo-wop', 'folk']);
    expect(playableKeys(prog('pop-axis'), ['G', 'D', 'Em', 'C'])).toEqual(['G']);
  });

  it('a chord set that fits two keys reports both', () => {
    // C F G Am Dm Em Bb → pop-axis in C (C G Am F) and F (F C Dm Bb).
    expect(playableKeys(prog('pop-axis'), ['C', 'F', 'G', 'Am', 'Dm', 'Em', 'Bb'])).toEqual(['C', 'F']);
  });

  it('normalises enharmonics (C# = Db, F# = Gb, A#m = Bbm)', () => {
    expect(playableKeys(prog('lift'), ['C#', 'F#', 'G#', 'A#m'])).toEqual(['Db']);
    expect(ids(['Db', 'Gb', 'Ab', 'Bbm'])).toContain('lift');
  });

  it('ignores slash basses, whitespace and junk symbols', () => {
    expect(ids([' C ', 'G/B', 'Am', 'F', 'not-a-chord', ''])).toContain('pop-axis');
  });

  it('folk only needs three chords', () => {
    expect(ids(['C', 'F', 'G'])).toEqual(['folk']);
  });

  it('qualities must match: triads do not unlock the blues or jazz', () => {
    expect(ids(['C', 'F', 'G', 'Dm'])).not.toContain('blues');
    expect(ids(['C7', 'F7', 'G7'])).toEqual(['blues']);
    expect(ids(['Dm7', 'G7', 'Cmaj7'])).toEqual(['jazz-251']);
  });

  it('minor-fall needs the major V (Am G F E)', () => {
    expect(ids(['Am', 'G', 'F', 'Em'])).not.toContain('minor-fall');
    expect(ids(['Am', 'G', 'F', 'E'])).toContain('minor-fall');
    expect(playableKeys(prog('minor-fall'), ['Am', 'G', 'F', 'E'])).toEqual(['A']);
  });

  it('plagal-soul needs the minor iv; canon needs iii', () => {
    expect(ids(['C', 'F', 'Fm'])).toEqual(['plagal-soul']);
    expect(ids(['C', 'G', 'Am', 'F', 'Em'])).toContain('canon');
  });

  it('empty or unknown input → nothing playable; results sorted by order', () => {
    expect(playableProgressions([])).toEqual([]);
    expect(playableProgressions(['xyz'])).toEqual([]);
    const res = playableProgressions(['C', 'G', 'Am', 'F', 'Em', 'Fm', 'E', 'Dm7', 'G7', 'Cmaj7', 'C7', 'F7']);
    const orders = res.map((p) => p.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(res.map((p) => p.id)).toEqual(PROGRESSIONS.map((p) => p.id));
  });
});

// ─── Related songs ───────────────────────────────────────────────────────────

describe('relatedSongs / songNumerals', () => {
  it('songNumerals reduces to triad functions in the song key', () => {
    expect([...songNumerals(findSong('someone-you-loved-chords')!)].sort()).toEqual(['I', 'IV', 'V', 'vi'].sort());
    expect([...songNumerals(findSong('prog-jazz-251')!)].sort()).toEqual(['I', 'V', 'ii'].sort());
    expect([...songNumerals(findSong('prog-blues')!)].sort()).toEqual(['I', 'IV', 'V'].sort());
    expect([...songNumerals(findSong('prog-minor-fall')!)].sort()).toEqual(['V', 'VI', 'VII', 'i'].sort());
  });

  it('Someone You Loved (Db) relates to the C-major four-chord loops by numeral, not by key', () => {
    const rel = relatedSongs(findSong('someone-you-loved-chords')!).map((s) => s.id);
    expect(rel).toContain('prog-lift');
    expect(rel).toContain('prog-pop-axis');
    expect(rel).toContain('prog-folk'); // shares I, IV, V
    expect(rel).not.toContain('someone-you-loved-chords');
    expect(rel).not.toContain('prog-minor-fall'); // i VII VI V in A minor: only V shared
    // The full four-numeral matches come before three-numeral ones.
    const idxLift = rel.indexOf('prog-lift');
    const idxFolk = rel.indexOf('prog-folk');
    expect(idxLift).toBeLessThan(idxFolk);
  });

  it('includes imported songs in any key', () => {
    const imp = importedSong('imp-g', ['G', 'D', 'Em', 'C'], 'G', 'My G song');
    const lonely = importedSong('imp-x', ['C', 'Db'], 'C', 'Odd');
    const p = makeProfile({ importedSongs: [imp, lonely] });
    const rel = relatedSongs(findSong('prog-pop-axis')!, p).map((s) => s.id);
    expect(rel).toContain('imp-g');
    expect(rel).not.toContain('imp-x');
    // And from the imported song's side.
    expect(relatedSongs(imp, p).map((s) => s.id)).toContain('prog-pop-axis');
  });

  it('requires at least two shared numerals', () => {
    const one = importedSong('one', ['C', 'Eb', 'Ab'], 'C'); // I, bIII, bVI
    expect(relatedSongs(one, makeProfile({ importedSongs: [one] })).map((s) => s.id)).not.toContain('prog-pop-axis');
    const single = importedSong('single', ['C', 'C'], 'C');
    expect(relatedSongs(single)).toEqual([]);
  });

  it('jazz ii–V–I relates to the blues (I and V) via reduced numerals', () => {
    expect(relatedSongs(findSong('prog-jazz-251')!).map((s) => s.id)).toContain('prog-blues');
  });
});

describe('path text matches the notes (regression)', () => {
  it('D minor steps name the C# the A chord brings in, and D major does not present it as new', () => {
    const goal = (id: string): string => LEARNING_PATH.find((s) => s.id === id)?.goal ?? '';
    expect(goal('minorfall-arpeggio-dm')).toMatch(/C#/);
    expect(goal('minorfall-arpeggio-dm')).not.toMatch(/same black key as F major/);
    expect(goal('pop-reggae-d')).toMatch(/C# is the one you met in D minor/);
  });
});
