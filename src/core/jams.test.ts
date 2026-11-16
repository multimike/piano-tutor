import { describe, it, expect } from 'vitest';
import type { JamCombo, KeyName, Profile, Song, SongProgress, SongStage } from './types';
import { START_TEMPO } from '../practice/coach';
import { ALL_PROGRESSIONS, findProgression, findSong, jamBpm } from './curriculum';
import { getStyle } from './patterns';
import { KEYS } from './theory';
import { jamSongId } from './songIds';
import {
  DEFAULT_JAM,
  JAM_START_FACTOR,
  MAX_RECENT_JAMS,
  OWN_ACCURACY,
  OWN_TEMPO,
  comboOfSongId,
  defaultKey,
  initialCombo,
  isOwned,
  isValidCombo,
  jamRows,
  jamStartBpm,
  keyChipLabel,
  keyLabel,
  levelLabel,
  loopNumerals,
  nextJamSuggestions,
  nextKeyClockwise,
  patternBoard,
  progressionBoard,
  progressionChords,
  recentJams,
  unknownChords,
} from './jams';

function makeProfile(over: Partial<Profile> = {}): Profile {
  return {
    id: 'p1',
    name: 'Test',
    avatar: '🎹',
    color: '#3366ff',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: {
      lights: { enabled: false, channel: 1, velocity: 1, muteChannel: true, lowest: 21, highest: 108, blinkMs: 400 },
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

function progress(songId: string, over: Partial<SongProgress> = {}): SongProgress {
  return {
    songId,
    stage: 'chords',
    bestAccuracy: 0.5,
    bestTempoFactor: 0.7,
    tempoFactor: 0.7,
    guideLevel: 0,
    transitionHistory: {},
    sessions: 1,
    ...over,
  };
}

const OWNED: Partial<SongProgress> = { bestAccuracy: 0.9, bestTempoFactor: 0.95, stage: 'noLights' };
const id = (c: JamCombo): string => jamSongId(c.progressionId, c.key, c.styleId);
const combo = (progressionId: string, key: KeyName, styleId: string): JamCombo => ({ progressionId, key, styleId });

/** A profile whose songProgress holds the given jam entries (id → overrides). */
function withJams(entries: Record<string, Partial<SongProgress>>, over: Partial<Profile> = {}): Profile {
  const songProgress: Record<string, SongProgress> = {};
  for (const [sid, o] of Object.entries(entries)) songProgress[sid] = progress(sid, o);
  return makeProfile({ songProgress, ...over });
}

const SHEET_CHORDS = ['G', 'D', 'Em', 'C'];

describe('constants', () => {
  it('starts jams at the coach start tempo', () => {
    expect(JAM_START_FACTOR).toBe(START_TEMPO);
  });

  it('owning a jam means 85% at 90% speed, and up to 6 recent jams', () => {
    expect(OWN_ACCURACY).toBe(0.85);
    expect(OWN_TEMPO).toBe(0.9);
    expect(MAX_RECENT_JAMS).toBe(6);
  });

  it('the default jam is the easiest sheet pattern on the sheets\' loop, and resolves', () => {
    expect(DEFAULT_JAM).toEqual({ progressionId: 'pop-axis', key: 'G', styleId: 'broken-octave' });
    expect(isValidCombo(DEFAULT_JAM)).toBe(true);
    expect(findSong(id(DEFAULT_JAM))?.title).toBe('The Pop Axis in G · Broken over octaves');
  });
});

describe('isValidCombo / comboOfSongId', () => {
  it('accepts known progressions (path and library), known styles and canonical keys', () => {
    expect(isValidCombo(combo('minor-sway', 'E', 'kick-bass'))).toBe(true);
    expect(isValidCombo(combo('jazz-251', 'Db', 'swing'))).toBe(true);
  });

  it('rejects unknown progressions, styles, keys and missing fields', () => {
    expect(isValidCombo(combo('nope', 'G', 'pulse'))).toBe(false);
    expect(isValidCombo(combo('pop-axis', 'G', 'nope'))).toBe(false);
    expect(isValidCombo({ progressionId: 'pop-axis', key: 'g' as KeyName, styleId: 'pulse' })).toBe(false);
    expect(isValidCombo({ progressionId: 'pop-axis', key: 'C#' as KeyName, styleId: 'pulse' })).toBe(false);
    expect(isValidCombo({ progressionId: 'pop-axis', styleId: 'pulse' })).toBe(false);
    expect(isValidCombo({ key: 'G', styleId: 'pulse' })).toBe(false);
    expect(isValidCombo({})).toBe(false);
  });

  it('reads valid jam ids only', () => {
    expect(comboOfSongId('jam-pop-axis--G--pulse')).toEqual(combo('pop-axis', 'G', 'pulse'));
    expect(comboOfSongId('jam-minor-sway--E--kick-bass')).toEqual(combo('minor-sway', 'E', 'kick-bass'));
    for (const bad of [
      'jam-pop-axis--g--pulse', 'jam-pop-axis--C#--pulse', 'jam-pop-axis--H--pulse', 'jam-nope--G--pulse',
      'jam-pop-axis--G--nope', 'jam-pop-axis--G', 'jam-x', 'prog-pop-axis', 'path-pop-axis--G--pulse', '',
    ]) {
      expect(comboOfSongId(bad), bad).toBeNull();
    }
  });

  it('round-trips with jamSongId', () => {
    const c = combo('walking-down', 'Bb', 'ballad-sync');
    expect(comboOfSongId(id(c))).toEqual(c);
  });
});

describe('key labels', () => {
  it('names keys in plain words and as short chips', () => {
    expect(keyLabel('G', 'major')).toBe('G major');
    expect(keyLabel('E', 'minor')).toBe('E minor');
    expect(keyLabel('Bb', 'major')).toBe('Bb major');
    expect(keyChipLabel('G', 'major')).toBe('G');
    expect(keyChipLabel('E', 'minor')).toBe('Em');
    expect(keyChipLabel('Eb', 'minor')).toBe('Ebm');
  });

  it('spells minor Db / Gb / Ab as C# / F# / G# minor, like their chords (ids keep the KeyName)', () => {
    expect(keyChipLabel('Db', 'minor')).toBe('C#m');
    expect(keyLabel('Gb', 'minor')).toBe('F# minor');
    expect(keyChipLabel('Ab', 'minor')).toBe('G#m');
    expect(keyChipLabel('Db', 'major')).toBe('Db');
    expect(keyLabel('Gb', 'major')).toBe('Gb major');
    expect(jamSongId('minor-sway', 'Db', 'pulse')).toBe('jam-minor-sway--Db--pulse');
  });

  it('in all 12 keys, both modes, the key label, the jam title and the tonic chord agree', () => {
    for (const progressionId of ['pop-axis', 'minor-sway']) {
      const p = findProgression(progressionId)!;
      for (const key of KEYS) {
        const chip = keyChipLabel(key, p.mode);
        expect(progressionChords(p, key)[0], `${progressionId} ${key}`).toBe(chip);
        const song = findSong(jamSongId(progressionId, key, 'pulse'))!;
        expect(song.title).toContain(` in ${chip} · `);
        expect(song.notes).toContain(` in ${keyLabel(key, p.mode)}.`);
      }
    }
  });

  it('walks the circle of fifths clockwise', () => {
    const chain: KeyName[] = ['C'];
    for (let i = 0; i < 12; i++) chain.push(nextKeyClockwise(chain[chain.length - 1]));
    expect(chain).toEqual(['C', 'G', 'D', 'A', 'E', 'B', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C']);
  });

  it('labels levels Easy / Medium / Hard', () => {
    expect([1, 2, 3, 4, 5].map((l) => levelLabel(l as 1 | 2 | 3 | 4 | 5))).toEqual(['Easy', 'Easy', 'Medium', 'Hard', 'Hard']);
  });
});

describe('defaultKey', () => {
  const popAxis = findProgression('pop-axis')!;
  const minorFall = findProgression('minor-fall')!;

  it('uses G major / E minor (the sheet key and its relative minor) with no previous key', () => {
    expect(defaultKey(popAxis)).toBe('G');
    expect(defaultKey(minorFall)).toBe('E');
  });

  it('keeps the key when the mode stays the same (or is not given)', () => {
    expect(defaultKey(popAxis, 'D', 'major')).toBe('D');
    expect(defaultKey(minorFall, 'A', 'minor')).toBe('A');
    expect(defaultKey(popAxis, 'Bb')).toBe('Bb');
  });

  it('moves to the relative minor / major when the mode changes', () => {
    expect(defaultKey(minorFall, 'G', 'major')).toBe('E');
    expect(defaultKey(minorFall, 'C', 'major')).toBe('A');
    expect(defaultKey(minorFall, 'D', 'major')).toBe('B');
    expect(defaultKey(minorFall, 'Eb', 'major')).toBe('C');
    expect(defaultKey(popAxis, 'E', 'minor')).toBe('G');
    expect(defaultKey(popAxis, 'A', 'minor')).toBe('C');
    expect(defaultKey(popAxis, 'B', 'minor')).toBe('D');
  });
});

describe('initialCombo', () => {
  it('opens on the default jam for a fresh profile', () => {
    expect(initialCombo(makeProfile())).toEqual(DEFAULT_JAM);
    expect(initialCombo(makeProfile(), {})).toEqual(DEFAULT_JAM);
    expect(initialCombo(makeProfile(), { progressionId: undefined, key: undefined, styleId: undefined })).toEqual(DEFAULT_JAM);
  });

  it('opens on the newest jam', () => {
    const p = withJams({
      'jam-lift--D--pop8': { lastPracticed: '2026-03-01T10:00:00.000Z' },
      'jam-folk--C--waltz': { lastPracticed: '2026-03-02T10:00:00.000Z' },
    });
    expect(initialCombo(p)).toEqual(combo('folk', 'C', 'waltz'));
  });

  it('switches to the relative minor for a minor preset progression and keeps the pattern', () => {
    expect(initialCombo(makeProfile(), { progressionId: 'minor-sway' })).toEqual(combo('minor-sway', 'E', 'broken-octave'));
    const p = withJams({ 'jam-pop-axis--C--cascade': { lastPracticed: '2026-03-01T10:00:00.000Z' } });
    expect(initialCombo(p, { progressionId: 'minor-fall' })).toEqual(combo('minor-fall', 'A', 'cascade'));
  });

  it('keeps the key for a preset progression in the same mode', () => {
    const p = withJams({ 'jam-pop-axis--D--rocking': { lastPracticed: '2026-03-01T10:00:00.000Z' } });
    expect(initialCombo(p, { progressionId: 'four-flip' })).toEqual(combo('four-flip', 'D', 'rocking'));
  });

  it('uses a preset key and style when they are valid', () => {
    expect(initialCombo(makeProfile(), { progressionId: 'minor-sway', key: 'A', styleId: 'kick-bass' }))
      .toEqual(combo('minor-sway', 'A', 'kick-bass'));
    expect(initialCombo(makeProfile(), { key: 'F' })).toEqual(combo('pop-axis', 'F', 'broken-octave'));
    expect(initialCombo(makeProfile(), { styleId: 'waltz' })).toEqual(combo('pop-axis', 'G', 'waltz'));
  });

  it('ignores invalid preset fields', () => {
    expect(initialCombo(makeProfile(), { progressionId: 'nope', key: 'g' as KeyName, styleId: 'nope' })).toEqual(DEFAULT_JAM);
  });

  it('keeps the base key when the preset names the base progression', () => {
    const p = withJams({ 'jam-pop-axis--A--pulse': { lastPracticed: '2026-03-01T10:00:00.000Z' } });
    expect(initialCombo(p, { progressionId: 'pop-axis' })).toEqual(combo('pop-axis', 'A', 'pulse'));
  });

  it('always returns a valid combo', () => {
    expect(isValidCombo(initialCombo(makeProfile(), { progressionId: 'blues-minor' }))).toBe(true);
  });

  it('a preset progression the learner can play opens in a key they know (Home chips, Library "Jam with it")', () => {
    const known = ['G', 'D', 'Em', 'C', 'Am'];
    const p = withJams({ 'jam-pop-axis--A--cascade': { lastPracticed: '2026-03-01T10:00:00.000Z' } }, { chordsKnown: known });
    // defaultKey would say A (Sad Axis) / F# minor (Minor Vamp): chords this learner does not know.
    expect(initialCombo(p, { progressionId: 'sad-axis' })).toEqual(combo('sad-axis', 'G', 'cascade'));
    const vamp = initialCombo(p, { progressionId: 'vamp-minor' });
    expect(vamp.key).toBe('E');
    expect(unknownChords(findProgression('vamp-minor')!, vamp.key, known)).toEqual([]);
    // The defaultKey is kept when it is playable, and when nothing is playable yet.
    const inG = withJams({ 'jam-pop-axis--G--cascade': { lastPracticed: '2026-03-01T10:00:00.000Z' } }, { chordsKnown: known });
    expect(initialCombo(inG, { progressionId: 'sad-axis' }).key).toBe('G');
    expect(initialCombo(withJams({ 'jam-pop-axis--A--cascade': {} }), { progressionId: 'sad-axis' }).key).toBe('A');
    // An explicit preset key always wins.
    expect(initialCombo(p, { progressionId: 'sad-axis', key: 'D' }).key).toBe('D');
  });
});

describe('jamRows / recentJams', () => {
  const profile = withJams({
    'jam-pop-axis--G--pulse': { lastPracticed: '2026-03-01T10:00:00.000Z' },
    'jam-lift--G--pop8': { lastPracticed: '2026-03-03T10:00:00.000Z' },
    'jam-folk--C--waltz': {},
    'jam-canon--D--arpeggio': { lastPracticed: '2026-03-03T10:00:00.000Z' },
    'jam-nope--G--pulse': { lastPracticed: '2026-04-01T10:00:00.000Z' },
    'jam-pop-axis--g--pulse': { lastPracticed: '2026-04-01T10:00:00.000Z' },
    'jam-pop-axis--G--gone': { lastPracticed: '2026-04-01T10:00:00.000Z' },
    'prog-pop-axis': { lastPracticed: '2026-04-01T10:00:00.000Z' },
  });

  it('lists valid jam entries only, newest first (missing dates last, ties by id)', () => {
    expect(jamRows(profile).map((r) => r.songId)).toEqual([
      'jam-canon--D--arpeggio', 'jam-lift--G--pop8', 'jam-pop-axis--G--pulse', 'jam-folk--C--waltz',
    ]);
  });

  it('carries the combo and the progress entry', () => {
    const row = jamRows(profile)[0];
    expect(row.combo).toEqual(combo('canon', 'D', 'arpeggio'));
    expect(row.progress).toBe(profile.songProgress['jam-canon--D--arpeggio']);
    expect(row.songId).toBe(id(row.combo));
  });

  it('caps recent jams at MAX_RECENT_JAMS or the given max', () => {
    const many: Record<string, Partial<SongProgress>> = {};
    KEYS.forEach((k, i) => { many[`jam-pop-axis--${k}--pulse`] = { lastPracticed: `2026-03-${String(10 + i)}T10:00:00.000Z` }; });
    const p = withJams(many);
    expect(recentJams(p)).toHaveLength(MAX_RECENT_JAMS);
    expect(recentJams(p)[0].combo.key).toBe('B');
    expect(recentJams(p, 2).map((r) => r.combo.key)).toEqual(['B', 'Bb']);
    expect(recentJams(makeProfile())).toEqual([]);
  });

  it('leaves out a jam never played (only a saved preference, such as Transpose)', () => {
    const p = withJams({
      'jam-pop-axis--G--pulse': { lastPracticed: '2026-03-01T10:00:00.000Z' },
      'jam-lift--D--pulse': { sessions: 0, transpose: 2 },
    });
    expect(jamRows(p).map((r) => r.songId)).toEqual(['jam-pop-axis--G--pulse']);
  });
});

describe('isOwned / jamStartBpm', () => {
  it('owns a jam at 85% accuracy and 90% speed', () => {
    expect(isOwned(undefined)).toBe(false);
    expect(isOwned(progress('x', { bestAccuracy: 0.85, bestTempoFactor: 0.9 }))).toBe(true);
    expect(isOwned(progress('x', { bestAccuracy: 0.84, bestTempoFactor: 1 }))).toBe(false);
    expect(isOwned(progress('x', { bestAccuracy: 1, bestTempoFactor: 0.89 }))).toBe(false);
  });

  it('starts at 70% of the jam tempo, then at the coach tempo clamped to 50–100%', () => {
    const bpm = jamBpm('broken-octave');
    expect(bpm).toBe(84);
    expect(jamStartBpm('broken-octave')).toBe(Math.round(84 * 0.7));
    expect(jamStartBpm('broken-octave', progress('x', { tempoFactor: 0.85 }))).toBe(Math.round(84 * 0.85));
    expect(jamStartBpm('broken-octave', progress('x', { tempoFactor: 1 }))).toBe(84);
    expect(jamStartBpm('broken-octave', progress('x', { tempoFactor: 1.4 }))).toBe(84);
    expect(jamStartBpm('broken-octave', progress('x', { tempoFactor: 0.2 }))).toBe(42);
    expect(jamStartBpm('broken-octave', progress('x', { tempoFactor: Number.NaN }))).toBe(Math.round(84 * 0.7));
    expect(jamStartBpm('kick-bass')).toBe(Math.round(jamBpm('kick-bass') * 0.7));
  });
});

describe('progressionChords / unknownChords', () => {
  it('spells each slot in the key', () => {
    expect(progressionChords(findProgression('pop-axis')!, 'G')).toEqual(SHEET_CHORDS);
    expect(progressionChords(findProgression('pop-axis')!, 'Db')).toEqual(['Db', 'Ab', 'Bbm', 'Gb']);
    expect(progressionChords(findProgression('minor-fall')!, 'E')).toEqual(['Em', 'D', 'C', 'B']);
    expect(progressionChords(findProgression('minor-sway')!, 'E')).toEqual(['Em', 'D', 'C', 'D']);
    expect(progressionChords(findProgression('walkdown-axis')!, 'C')).toEqual(['C', 'G/B', 'Am', 'F']);
  });

  it('collapses consecutive repeats', () => {
    expect(progressionChords(findProgression('blues')!, 'C')).toEqual(['C7', 'F7', 'C7', 'G7', 'F7', 'C7', 'G7']);
    expect(progressionChords(findProgression('jazz-251')!, 'C')).toEqual(['Dm7', 'G7', 'Cmaj7']);
    expect(progressionChords(findProgression('vamp-one-four')!, 'G')).toEqual(['G', 'C']);
  });

  it('lists the chords not yet known, once each, in slot order', () => {
    const popAxis = findProgression('pop-axis')!;
    expect(unknownChords(popAxis, 'D', ['D', 'A', 'G'])).toEqual(['Bm']);
    expect(unknownChords(popAxis, 'G', [])).toEqual(SHEET_CHORDS);
    expect(unknownChords(popAxis, 'G', SHEET_CHORDS)).toEqual([]);
    expect(unknownChords(findProgression('jazz-251')!, 'C', ['Dm7'])).toEqual(['G7', 'Cmaj7']);
    expect(unknownChords(findProgression('blues')!, 'C', [])).toEqual(['C7', 'F7', 'G7']);
  });

  it('merges enharmonics, ignores slash basses and skips symbols it cannot read', () => {
    const popAxis = findProgression('pop-axis')!;
    expect(unknownChords(popAxis, 'E', ['E', 'B', 'Dbm', 'A'])).toEqual([]);
    expect(unknownChords(popAxis, 'G', ['', '  ', 'xyz', 'G/B'])).toEqual(['D', 'Em', 'C']);
    expect(unknownChords(findProgression('walkdown-axis')!, 'C', ['C', 'G', 'Am', 'F'])).toEqual([]);
    expect(unknownChords(findProgression('walkdown-axis')!, 'C', [])).toEqual(['C', 'G', 'Am', 'F']);
  });

  it('needs exact qualities (knowing G is not knowing G7)', () => {
    expect(unknownChords(findProgression('jazz-251')!, 'C', ['Dm', 'G', 'C'])).toEqual(['Dm7', 'G7', 'Cmaj7']);
  });
});

describe('nextJamSuggestions', () => {
  const sheet = combo('pop-axis', 'G', 'broken-octave');
  const owned = (c: JamCombo, more: Record<string, Partial<SongProgress>> = {}, over: Partial<Profile> = {}): Profile =>
    withJams({ [id(c)]: OWNED, ...more }, { chordsKnown: SHEET_CHORDS, ...over });

  it('suggests nothing until the jam is owned', () => {
    expect(nextJamSuggestions(makeProfile({ chordsKnown: SHEET_CHORDS }), sheet)).toEqual([]);
    expect(nextJamSuggestions(withJams({ [id(sheet)]: { bestAccuracy: 0.84, bestTempoFactor: 1 } }), sheet)).toEqual([]);
    expect(nextJamSuggestions(owned(sheet), combo('nope', 'G', 'pulse'))).toEqual([]);
  });

  it('changes one thing at a time: next pattern, new chords, new key', () => {
    const s = nextJamSuggestions(owned(sheet), sheet);
    expect(s.map((x) => x.kind)).toEqual(['pattern', 'chords', 'key']);
    expect(s[0]).toEqual({
      kind: 'pattern', combo: combo('pop-axis', 'G', 'rocking'), songId: 'jam-pop-axis--G--rocking',
      label: 'Same chords, next pattern: Rocking 8ths',
    });
    expect(s[1]).toEqual({
      kind: 'chords', combo: combo('sad-axis', 'G', 'broken-octave'), songId: 'jam-sad-axis--G--broken-octave',
      label: 'Same pattern, new chords: The Sad Axis',
    });
    expect(s[2]).toEqual({
      kind: 'key', combo: combo('pop-axis', 'D', 'broken-octave'), songId: 'jam-pop-axis--D--broken-octave',
      label: 'Same jam in D major',
    });
  });

  it('skips combos that are already owned', () => {
    const p = owned(sheet, {
      'jam-pop-axis--G--rocking': OWNED,
      'jam-sad-axis--G--broken-octave': OWNED,
      'jam-pop-axis--D--broken-octave': OWNED,
    });
    const s = nextJamSuggestions(p, sheet);
    expect(s.map((x) => x.combo)).toEqual([
      combo('pop-axis', 'G', 'waltz'),
      combo('lift', 'G', 'broken-octave'),
      combo('pop-axis', 'A', 'broken-octave'),
    ]);
  });

  it('only suggests chords the learner knows in that key', () => {
    const s = nextJamSuggestions(owned(sheet, {}, { chordsKnown: [] }), sheet);
    expect(s.map((x) => x.kind)).toEqual(['pattern', 'key']);
  });

  it('looks in the other groups (in display order) when its own group has nothing playable', () => {
    const c = combo('jazz-251', 'C', 'swing');
    const p = owned(c, {}, { chordsKnown: ['Dm7', 'G7', 'Cmaj7', 'C', 'F', 'Am', 'Dm'] });
    const chords = nextJamSuggestions(p, c).find((x) => x.kind === 'chords');
    expect(chords?.combo).toEqual(combo('vamp-one-four', 'C', 'swing'));
  });

  it('moves to the relative key when the new chords change mode', () => {
    const c = combo('minor-fall', 'E', 'arpeggio');
    const p = owned(c, {}, { chordsKnown: ['G', 'C', 'D'] });
    const s = nextJamSuggestions(p, c);
    expect(s.find((x) => x.kind === 'chords')?.combo).toEqual(combo('vamp-one-four', 'G', 'arpeggio'));
    expect(s.find((x) => x.kind === 'key')?.label).toBe('Same jam in B minor');
  });

  it('prefers its own group first', () => {
    const c = combo('minor-fall', 'E', 'arpeggio');
    const p = owned(c, {}, { chordsKnown: ['Em', 'D', 'C', 'B'] });
    expect(nextJamSuggestions(p, c).find((x) => x.kind === 'chords')?.combo).toEqual(combo('minor-sway', 'E', 'arpeggio'));
  });

  it('every suggestion resolves through findSong, for many owned jams', () => {
    const known = ['C', 'G', 'Am', 'F', 'Em', 'Dm', 'D', 'E', 'Bb', 'A7', 'G7', 'Dm7', 'Cmaj7', 'Am7'];
    let checked = 0;
    for (const p of ALL_PROGRESSIONS) {
      for (const styleId of ['broken-octave', 'gospel', 'waltz']) {
        const key: KeyName = p.mode === 'minor' ? 'A' : 'C';
        const c = combo(p.id, key, styleId);
        const s = nextJamSuggestions(owned(c, {}, { chordsKnown: known }), c);
        expect(s.length).toBeLessThanOrEqual(3);
        expect(new Set(s.map((x) => x.kind)).size).toBe(s.length);
        for (const x of s) {
          expect(x.songId).toBe(id(x.combo));
          expect(isValidCombo(x.combo)).toBe(true);
          expect(findSong(x.songId)?.id).toBe(x.songId);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(ALL_PROGRESSIONS.length * 3);
  });
});

describe('patternBoard', () => {
  it('lists styles with mastery or jams, in ladder order, with the progressions jammed', () => {
    const p = withJams(
      {
        'jam-pop-axis--G--kick-bass': { lastPracticed: '2026-03-01T10:00:00.000Z' },
        'jam-pop-axis--D--kick-bass': { lastPracticed: '2026-03-02T10:00:00.000Z' },
        'jam-minor-sway--E--kick-bass': { lastPracticed: '2026-03-03T10:00:00.000Z' },
        'jam-pop-axis--G--cascade': { lastPracticed: '2026-03-04T10:00:00.000Z' },
      },
      { patternMastery: { pulse: 0.5, whole: 0, 'kick-bass': 0.3, gone: 0.9 } },
    );
    expect(patternBoard(p)).toEqual([
      { styleId: 'pulse', name: getStyle('pulse').name, mastery: 0.5, progressions: 0 },
      { styleId: 'cascade', name: 'Falling cascade', mastery: 0, progressions: 1 },
      { styleId: 'kick-bass', name: 'Kick-drum bass', mastery: 0.3, progressions: 2 },
    ]);
  });

  it('is empty for a fresh profile', () => {
    expect(patternBoard(makeProfile())).toEqual([]);
  });
});

describe('progressionBoard', () => {
  it('lists jammed progressions newest first with best stage, patterns and keys', () => {
    const stage = (s: SongStage, t: string): Partial<SongProgress> => ({ stage: s, lastPracticed: t });
    const p = withJams({
      'jam-pop-axis--G--kick-bass': stage('singer', '2026-03-01T10:00:00.000Z'),
      'jam-pop-axis--C--kick-bass': stage('chords', '2026-03-02T10:00:00.000Z'),
      'jam-pop-axis--G--cascade': stage('pattern', '2026-03-03T10:00:00.000Z'),
      'jam-minor-sway--E--rocking': stage('noLights', '2026-03-04T10:00:00.000Z'),
    });
    expect(progressionBoard(p)).toEqual([
      { progressionId: 'minor-sway', name: 'Minor Sway', bestStage: 'noLights', patterns: 1, keys: ['E'] },
      { progressionId: 'pop-axis', name: 'The Pop Axis', bestStage: 'singer', patterns: 2, keys: ['C', 'G'] },
    ]);
  });

  it('is empty for a fresh profile', () => {
    expect(progressionBoard(makeProfile())).toEqual([]);
  });
});

describe('loopNumerals', () => {
  it('uses the progression\'s own numerals (III stays III)', () => {
    const song = findSong('jam-bittersweet--G--pulse')!;
    expect(loopNumerals(song, 4)).toEqual(['I', 'III', 'IV', 'iv']);
    expect(loopNumerals(findSong('jam-lydian-lift--C--pulse')!, 4)).toEqual(['I', 'II', 'IV', 'I']);
    expect(loopNumerals(findSong('prog-pop-axis')!, 4)).toEqual(['I', 'V', 'vi', 'IV']);
  });

  it('returns null when the loop does not match the numerals or there is no progression', () => {
    const song = findSong('jam-bittersweet--G--pulse')!;
    expect(loopNumerals(song, 3)).toBeNull();
    const loose: Song = { ...song, progressionId: undefined };
    expect(loopNumerals(loose, 4)).toBeNull();
    expect(loopNumerals({ ...song, progressionId: 'nope' }, 4)).toBeNull();
  });

  it('returns a copy', () => {
    const song = findSong('jam-bittersweet--G--pulse')!;
    loopNumerals(song, 4)!.push('x');
    expect(findProgression('bittersweet')!.numerals).toEqual(['I', 'III', 'IV', 'iv']);
  });
});
