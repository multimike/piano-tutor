import { describe, it, expect } from 'vitest';
import type { Profile } from './types';
import { chartSymbols } from './theory';
import { STYLES, getStyle } from './patterns';
import { jamSongId } from './songIds';
import { ALL_PROGRESSIONS, BUILTIN_SONGS, allSongs, findProgression, findSong, jamBpm, jamSong, relatedSongs } from './curriculum';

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

const bars = (s: { chart: { totalBeats: number; beatsPerBar: number } }): number => s.chart.totalBeats / s.chart.beatsPerBar;

describe('jam songs (findSong)', () => {
  it('jam-pop-axis--G--broken-octave is the sheet loop: G major, 4/4, 16 bars, 84 bpm', () => {
    const s = findSong('jam-pop-axis--G--broken-octave');
    expect(s).toBeDefined();
    if (!s) return;
    expect(s.id).toBe('jam-pop-axis--G--broken-octave');
    expect(s.title).toBe('The Pop Axis in G · Broken over octaves');
    expect(s.source).toBe('progression');
    expect(s.chart.key).toBe('G');
    expect(s.chart.mode).toBe('major');
    expect(s.chart.beatsPerBar).toBe(4);
    expect(bars(s)).toBe(16);
    expect(s.chart.bpm).toBe(84);
    expect(s.defaultStyleId).toBe('broken-octave');
    expect(s.progressionId).toBe('pop-axis');
    expect(s.tags).toEqual(['jam', 'pop-axis', 'major', 'broken-octave']);
    expect(chartSymbols(s.chart).slice(0, 4)).toEqual(['G', 'D', 'Em', 'C']);
    expect(s.notes).toContain('I – V – vi – IV in G major.');
  });

  it("a jam's notes name its own chords, and label the description's key when it differs", () => {
    expect(findSong('jam-pop-axis--C--broken-octave')?.notes).toBe(
      `I – V – vi – IV in C major. ${findProgression('pop-axis')!.description}`,
    );
    const g = findSong('jam-pop-axis--G--broken-octave')!.notes!;
    expect(g.startsWith('I – V – vi – IV in G major. Your chords: G – D – Em – C. Described in C major: ')).toBe(true);
    const dm = findSong('jam-minor-sway--D--cascade')!.notes!;
    expect(dm.startsWith('i – VII – VI – VII in D minor. Your chords: Dm – C – Bb – C. Described in A minor: ')).toBe(true);
    // Repeated chords (vamps hold each chord two bars) are listed once.
    expect(findSong('jam-vamp-one-four--G--rocking')!.notes).toContain('Your chords: G – C.');
  });

  it('a waltz jam gets a 3/4 chart', () => {
    const s = findSong('jam-doo-wop--C--waltz');
    expect(s?.chart.beatsPerBar).toBe(3);
    expect(s?.chart.events[0].beats).toBe(3);
    expect(s && chartSymbols(s.chart).slice(0, 4)).toEqual(['C', 'Am', 'F', 'G']);
  });

  it('a minor jam is keyed by its minor tonic: minor-sway in E = Em D C D', () => {
    const s = findSong('jam-minor-sway--E--rocking');
    expect(s?.chart.key).toBe('E');
    expect(s?.chart.mode).toBe('minor');
    expect(s?.title).toBe('Minor Sway in Em · Rocking 8ths');
    expect(s && chartSymbols(s.chart).slice(0, 4)).toEqual(['Em', 'D', 'C', 'D']);
  });

  it('a vamp holds each chord for two bars and still fills at least 16 bars', () => {
    const s = findSong('jam-vamp-one-four--G--cascade');
    expect(s).toBeDefined();
    if (!s) return;
    expect(s.chart.events.every((e) => e.beats === 2 * s.chart.beatsPerBar)).toBe(true);
    expect(bars(s)).toBeGreaterThanOrEqual(16);
    expect(chartSymbols(s.chart).slice(0, 2)).toEqual(['G', 'C']);
  });

  it('library progressions resolve too, and slash chords survive (walkdown-axis in G)', () => {
    const s = findSong('jam-walkdown-axis--G--ballad-sync');
    expect(s && chartSymbols(s.chart).slice(0, 4)).toEqual(['G', 'D/F#', 'Em', 'C']);
    expect(s?.progressionId).toBe('walkdown-axis');
  });

  it('every progression × key × style id resolves to a song with that id and the jam tempo', () => {
    for (const p of ALL_PROGRESSIONS) {
      for (const style of STYLES) {
        const id = jamSongId(p.id, 'D', style.id);
        const s = findSong(id);
        expect(s?.id, id).toBe(id);
        expect(s?.chart.bpm, id).toBe(jamBpm(style.id));
        expect(s?.chart.beatsPerBar, id).toBe(style.beatsPerBar);
        expect(s && bars(s), id).toBeGreaterThanOrEqual(16);
        expect(s?.chart.mode, id).toBe(p.mode);
      }
    }
  });

  it('unknown progressions, styles, keys and malformed ids → undefined, never a throw', () => {
    const bad = [
      'jam-nope--G--pulse',
      'jam-pop-axis--G--nope',
      'jam-pop-axis--g--pulse',
      'jam-pop-axis--C#--pulse',
      'jam-pop-axis--H--pulse',
      'jam-pop-axis--G',
      'jam-pop-axis--G--pulse--x',
      'jam---G--pulse',
      'jam-pop-axis----pulse',
      'jam-pop-axis--G--',
      'jam-',
      'jam-x',
    ];
    for (const id of bad) {
      expect(() => findSong(id), id).not.toThrow();
      expect(findSong(id), id).toBeUndefined();
      expect(findSong(id, makeProfile()), id).toBeUndefined();
    }
  });

  it('jamSong throws for an unknown progression (findSong does not)', () => {
    expect(() => jamSong({ progressionId: 'nope', key: 'C', styleId: 'pulse' })).toThrow();
  });

  it('jam songs are not built-ins', () => {
    expect(BUILTIN_SONGS.some((s) => s.id.startsWith('jam-'))).toBe(false);
  });
});

describe('jamBpm', () => {
  it('is 60% into the range for the five sheet patterns: 84 / 106 / 90 / 84 / 110', () => {
    expect(['broken-octave', 'rocking', 'cascade', 'ballad-sync', 'kick-bass'].map(jamBpm)).toEqual([84, 106, 90, 84, 110]);
  });

  it('is frozen for every style (stored bestTempoFactor / tempoFactor are relative to it: never change a bpmRange without a migration)', () => {
    expect(Object.fromEntries(STYLES.map((s) => [s.id, jamBpm(s.id)]))).toEqual({
      whole: 84, half: 90, pulse: 96, broken: 84, pop8: 120, 'ballad-push': 84, shuffle: 112, arpeggio: 84,
      waltz: 130, reggae: 94, alberti: 100, swing: 144, bossa: 134, 'boogie-shuffle': 122, 'boogie-walk': 122,
      'boogie-riff': 116, gospel: 84, 'broken-octave': 84, rocking: 106, cascade: 90, 'ballad-sync': 84, 'kick-bass': 110,
    });
  });

  it('stays inside every style range', () => {
    for (const s of STYLES) {
      const [lo, hi] = getStyle(s.id).bpmRange;
      expect(jamBpm(s.id), s.id).toBeGreaterThanOrEqual(lo);
      expect(jamBpm(s.id), s.id).toBeLessThanOrEqual(hi);
    }
  });

  it('falls back to 80 for an unknown style', () => {
    expect(jamBpm('nope')).toBe(80);
  });
});

describe('findProgression', () => {
  it('finds path and library progressions; unknown → undefined', () => {
    expect(findProgression('pop-axis')?.name).toBe('The Pop Axis');
    expect(findProgression('minor-sway')?.mode).toBe('minor');
    expect(findProgression('nope')).toBeUndefined();
  });
});

describe('allSongs with jams', () => {
  it('appends active and repertoire jams (once each) and skips ids that no longer resolve', () => {
    const p = makeProfile({
      activeSongIds: ['prog-lift', 'jam-pop-axis--G--cascade', 'jam-nope--G--pulse'],
      repertoire: [
        { songId: 'jam-minor-sway--E--kick-bass', completedAt: '2026-02-01T00:00:00.000Z' },
        { songId: 'jam-pop-axis--G--cascade', completedAt: '2026-02-02T00:00:00.000Z' },
        { songId: 'path-pop-whole-c', completedAt: '2026-02-03T00:00:00.000Z' },
      ],
    });
    const all = allSongs(p);
    expect(all.slice(0, BUILTIN_SONGS.length)).toEqual(BUILTIN_SONGS);
    expect(all.slice(BUILTIN_SONGS.length).map((s) => s.id)).toEqual(['jam-pop-axis--G--cascade', 'jam-minor-sway--E--kick-bass']);
  });

  it('without jams it is unchanged: built-ins, then imported', () => {
    expect(allSongs()).toEqual(BUILTIN_SONGS);
    expect(allSongs(makeProfile())).toEqual(BUILTIN_SONGS);
  });

  it('relatedSongs can now find an active jam', () => {
    const p = makeProfile({ activeSongIds: ['jam-four-flip--G--rocking'] });
    const rel = relatedSongs(findSong('prog-pop-axis')!, p).map((s) => s.id);
    expect(rel).toContain('jam-four-flip--G--rocking');
  });
});
