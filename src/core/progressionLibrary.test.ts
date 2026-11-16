import { describe, it, expect } from 'vitest';
import type { Chord, ChordQuality, KeyName, NoteEvent, Progression } from './types';
import { KEYS, chartFromNumerals, chordSymbol, keyToPc, romanToChord } from './theory';
import { STYLES, arrange, hasStyle } from './patterns';
import { ALL_PROGRESSIONS, LEARNING_PATH, PROGRESSIONS, findProgression, jamSong, playableKeys } from './curriculum';
import { MORE_PROGRESSIONS, PROGRESSION_GROUPS, PROGRESSION_META } from './progressionLibrary';

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SHEET_STYLES = ['broken-octave', 'rocking', 'cascade', 'ballad-sync', 'kick-bass'];
const SEVENTHS = new Set<ChordQuality>(['7', 'maj7', 'm7', 'm7b5', 'dim7']);
const TRIADS = new Set<ChordQuality>(['maj', 'min']);

const homeKey = (p: Progression): KeyName => (p.mode === 'minor' ? 'A' : 'C');
const homeChords = (p: Progression): Chord[] => p.numerals.map((n) => romanToChord(n, homeKey(p), p.mode));
const homeSymbols = (p: Progression): string[] => homeChords(p).map((c) => chordSymbol(c, homeKey(p), p.mode));
const mod12 = (n: number): number => ((n % 12) + 12) % 12;

/** The chords each library progression is meant to have, in C major / A minor (as its description names them). */
const EXPECTED_HOME: Record<string, string> = {
  'vamp-one-four': 'C F',
  'vamp-one-five': 'C G',
  'vamp-minor': 'Am Dm',
  'four-flip': 'C F Am G',
  'axis-from-four': 'F C G Am',
  'royal-road': 'F G Em Am',
  'walkdown-axis': 'C G/B Am F',
  anthem: 'C G F G',
  garage: 'C F G F',
  'mixo-rock': 'C Bb F C',
  heroic: 'C Ab Bb C',
  bittersweet: 'C E F Fm',
  'lydian-lift': 'C D F C',
  'three-chord': 'C F G C',
  turnaround: 'C Am Dm G',
  'circle-home': 'Am Dm G C',
  'walking-down': 'C G/B Am Am/G F C/E Dm G',
  'minor-sway': 'Am G F G',
  'minor-lift': 'Am F G Am',
  'minor-cadence': 'Am Dm E Am',
  'minor-drama': 'Am Dm F E',
  'jazz-turnaround': 'Cmaj7 Am7 Dm7 G7',
  'minor-251': 'Bm7b5 E7 Am7 Am7',
  'blues-triads': 'C C C C F F C C G F C G',
  'blues-quick': 'C7 F7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7',
  'blues-minor': 'Am7 Am7 Am7 Am7 Dm7 Dm7 Am7 Am7 F7 E7 Am7 E7',
};

describe('MORE_PROGRESSIONS', () => {
  it('has 26 entries with unique, well-formed ids that never clash with the path progressions', () => {
    expect(MORE_PROGRESSIONS).toHaveLength(26);
    const ids = MORE_PROGRESSIONS.map((p) => p.id);
    expect(new Set(ids).size).toBe(26);
    const pathIds = new Set(PROGRESSIONS.map((p) => p.id));
    for (const id of ids) {
      expect(id, id).toMatch(ID_RE);
      expect(id.includes('--'), id).toBe(false);
      expect(pathIds.has(id), id).toBe(false);
    }
    expect(Object.keys(EXPECTED_HOME).sort()).toEqual([...ids].sort());
  });

  it('orders run 101..126, strictly ascending in array order', () => {
    expect(MORE_PROGRESSIONS.map((p) => p.order)).toEqual(Array.from({ length: 26 }, (_, i) => 101 + i));
  });

  it('is library-only: never on the learning path, and PROGRESSIONS is still the 10 path ones', () => {
    expect(PROGRESSIONS).toHaveLength(10);
    const lib = new Set(MORE_PROGRESSIONS.map((p) => p.id));
    for (const s of LEARNING_PATH) expect(lib.has(s.progressionId), s.id).toBe(false);
  });

  it('ALL_PROGRESSIONS = path then library; findProgression covers both tiers', () => {
    expect(ALL_PROGRESSIONS).toHaveLength(36);
    expect(ALL_PROGRESSIONS.map((p) => p.id)).toEqual([...PROGRESSIONS, ...MORE_PROGRESSIONS].map((p) => p.id));
    for (const p of ALL_PROGRESSIONS) expect(findProgression(p.id)).toBe(p);
    expect(findProgression('nope')).toBeUndefined();
  });

  it('only the three vamps hold each chord for two bars', () => {
    for (const p of MORE_PROGRESSIONS) {
      expect(p.barsPerChord ?? 1, p.id).toBe(p.id.startsWith('vamp-') ? 2 : 1);
    }
  });

  it('every numeral parses, in every key', () => {
    for (const p of ALL_PROGRESSIONS) {
      for (const k of KEYS) for (const n of p.numerals) expect(() => romanToChord(n, k, p.mode), `${p.id} ${n} in ${k}`).not.toThrow();
    }
  });

  it('gives the intended chords in C major / A minor', () => {
    for (const p of MORE_PROGRESSIONS) expect(homeSymbols(p).join(' '), p.id).toBe(EXPECTED_HOME[p.id]);
  });

  it('gives the same chords, moved, in every key (roots, qualities and slash basses all transpose)', () => {
    for (const p of ALL_PROGRESSIONS) {
      const home = homeChords(p);
      for (const k of KEYS) {
        const shift = keyToPc(k) - keyToPc(homeKey(p));
        p.numerals.forEach((n, i) => {
          const c = romanToChord(n, k, p.mode);
          const want = home[i];
          const label = `${p.id} ${n} in ${k} ${p.mode}`;
          expect(mod12(c.root), label).toBe(mod12(want.root + shift));
          expect(c.quality, label).toBe(want.quality);
          expect(c.bass === undefined ? undefined : mod12(c.bass), label).toBe(want.bass === undefined ? undefined : mod12(want.bass + shift));
        });
      }
    }
  });

  it('spot checks in other keys (borrowed chords, major V in minor, slash basses)', () => {
    const sym = (id: string, key: KeyName): string => {
      const p = findProgression(id)!;
      return p.numerals.map((n) => chordSymbol(romanToChord(n, key, p.mode), key, p.mode)).join(' ');
    };
    expect(sym('bittersweet', 'G')).toBe('G B C Cm');
    expect(sym('lydian-lift', 'G')).toBe('G A C G');
    expect(sym('mixo-rock', 'D')).toBe('D C G D');
    expect(sym('heroic', 'G')).toBe('G Eb F G');
    expect(sym('walkdown-axis', 'G')).toBe('G D/F# Em C');
    expect(sym('walking-down', 'G')).toBe('G D/F# Em Em/D C G/B Am D');
    expect(sym('minor-sway', 'E')).toBe('Em D C D');
    expect(sym('minor-cadence', 'E')).toBe('Em Am B Em');
    expect(sym('minor-drama', 'D')).toBe('Dm Gm Bb A');
    expect(sym('minor-251', 'D')).toBe('Em7b5 A7 Dm7 Dm7');
    expect(sym('blues-minor', 'E')).toBe('Em7 Em7 Em7 Em7 Am7 Am7 Em7 Em7 C7 B7 Em7 B7');
  });

  it('minor-mode numerals never carry an accidental (VII and VI are already the natural-minor degrees)', () => {
    for (const p of ALL_PROGRESSIONS.filter((x) => x.mode === 'minor')) {
      for (const n of p.numerals) expect(/^[b#♭♯]/.test(n), `${p.id} ${n}`).toBe(false);
    }
  });

  it('level floors: sevenths ≥ 3, half-diminished/diminished ≥ 4, more than 4 slots ≥ 2, level 1 = plain triads in ≤ 4 slots', () => {
    for (const p of ALL_PROGRESSIONS) {
      const { level } = PROGRESSION_META[p.id];
      const chords = homeChords(p);
      const qs = chords.map((c) => c.quality);
      if (qs.some((q) => SEVENTHS.has(q))) expect(level, p.id).toBeGreaterThanOrEqual(3);
      if (qs.some((q) => q === 'm7b5' || q === 'dim' || q === 'dim7')) expect(level, p.id).toBeGreaterThanOrEqual(4);
      if (p.numerals.length > 4) expect(level, p.id).toBeGreaterThanOrEqual(2);
      if (level === 1) {
        expect(p.numerals.length, p.id).toBeLessThanOrEqual(4);
        expect(qs.every((q) => TRIADS.has(q)), p.id).toBe(true);
        expect(chords.every((c) => c.bass === undefined), p.id).toBe(true);
      }
    }
  });

  it('no two of the 36 play the same loop (bar by bar, in C / A minor)', () => {
    const seen = new Map<string, string>();
    for (const p of ALL_PROGRESSIONS) {
      const bars = homeSymbols(p).flatMap((s) => Array<string>(p.barsPerChord ?? 1).fill(s)).join(' ');
      expect(seen.get(bars), `${p.id} duplicates ${seen.get(bars)}`).toBeUndefined();
      seen.set(bars, p.id);
    }
  });

  it('a loop that starts on the home chord is never described as never going home', () => {
    // Regression: minor-sway (Am – G – F – G) said "without ever going home", but Am is home and
    // comes back every 4 bars. What such a loop lacks is a strong V → I pull, not home itself.
    const NEVER_HOME = /\b(without (ever )?going|never (goes|going|gets|getting|returns?|returning)( back)?( to( the)?)?) home\b/i;
    for (const p of ALL_PROGRESSIONS) {
      if (p.numerals[0] !== 'I' && p.numerals[0] !== 'i') continue;
      expect(p.description, p.id).not.toMatch(NEVER_HOME);
    }
  });

  it('descriptions are 60–260 characters; names and feel words are non-trivial', () => {
    for (const p of MORE_PROGRESSIONS) {
      expect(p.description.length, p.id).toBeGreaterThanOrEqual(60);
      expect(p.description.length, p.id).toBeLessThanOrEqual(260);
      expect(p.name.length, p.id).toBeGreaterThan(3);
      expect(p.feel.length, p.id).toBeGreaterThan(3);
    }
  });
});

describe('PROGRESSION_GROUPS / PROGRESSION_META', () => {
  it('has the six groups in display order', () => {
    expect(PROGRESSION_GROUPS.map((g) => g.id)).toEqual(['vamps', 'pop', 'rock', 'classic', 'minor', 'jazz-blues']);
    for (const g of PROGRESSION_GROUPS) {
      expect(g.title.length, g.id).toBeGreaterThan(3);
      expect(g.blurb.length, g.id).toBeGreaterThan(10);
    }
  });

  it('has meta for exactly the 36 progressions, with a valid group, level, heardIn and 1–3 known styles', () => {
    const groups = new Set(PROGRESSION_GROUPS.map((g) => g.id));
    expect(Object.keys(PROGRESSION_META).sort()).toEqual(ALL_PROGRESSIONS.map((p) => p.id).sort());
    for (const p of ALL_PROGRESSIONS) {
      const m = PROGRESSION_META[p.id];
      expect(groups.has(m.group), p.id).toBe(true);
      expect([1, 2, 3, 4, 5]).toContain(m.level);
      expect(m.heardIn.length, p.id).toBeGreaterThanOrEqual(1);
      expect(m.heardIn.length, p.id).toBeLessThanOrEqual(60);
      expect(m.heardIn.includes('"'), p.id).toBe(false);
      expect(m.suggested.length, p.id).toBeGreaterThanOrEqual(1);
      expect(m.suggested.length, p.id).toBeLessThanOrEqual(3);
      expect(new Set(m.suggested).size, p.id).toBe(m.suggested.length);
      for (const s of m.suggested) expect(hasStyle(s), `${p.id}: ${s}`).toBe(true);
    }
  });

  it('group sizes: vamps 3, pop 9, rock 5, classic 7, minor 5, jazz-blues 7', () => {
    const size = (g: string): number => ALL_PROGRESSIONS.filter((p) => PROGRESSION_META[p.id].group === g).length;
    expect(PROGRESSION_GROUPS.map((g) => size(g.id))).toEqual([3, 9, 5, 7, 5, 7]);
  });

  it('minor progressions sit in Minor moods or Jazz & blues (or the minor vamp); major ones never in Minor moods', () => {
    for (const p of ALL_PROGRESSIONS) {
      const g = PROGRESSION_META[p.id].group;
      if (p.mode === 'major') expect(g, p.id).not.toBe('minor');
      else expect(['minor', 'jazz-blues', 'vamps'], p.id).toContain(g);
    }
  });

  it('each sheet pattern is suggested at least 5 times', () => {
    for (const s of SHEET_STYLES) {
      const n = ALL_PROGRESSIONS.filter((p) => PROGRESSION_META[p.id].suggested.includes(s)).length;
      expect(n, s).toBeGreaterThanOrEqual(5);
    }
  });

  it('the plain-triad loops are playable with the chords of their own home key', () => {
    // e.g. knowing C F G Am Dm Em unlocks the diatonic loops in C.
    const known = ['C', 'Dm', 'Em', 'F', 'G', 'Am'];
    for (const id of ['four-flip', 'axis-from-four', 'royal-road', 'anthem', 'garage', 'three-chord', 'turnaround', 'circle-home']) {
      expect(playableKeys(findProgression(id)!, known), id).toContain('C');
    }
    expect(playableKeys(findProgression('mixo-rock')!, known)).not.toContain('C'); // Bb is borrowed
  });
});

describe('every progression × key × style arranges cleanly', () => {
  /** True when a right-hand note sounds at or below a left-hand note that is sounding at the same time. */
  function handsCross(notes: NoteEvent[]): string | null {
    const lh = notes.filter((n) => n.hand === 'L');
    const eps = 1e-6;
    for (const r of notes) {
      if (r.hand !== 'R') continue;
      for (const l of lh) {
        if (l.startBeat < r.startBeat + r.beats - eps && r.startBeat < l.startBeat + l.beats - eps && l.midi >= r.midi) {
          return `RH ${r.midi}@${r.startBeat} vs LH ${l.midi}@${l.startBeat}`;
        }
      }
    }
    return null;
  }

  it('36 progressions × 12 keys × every style: both hands play, hands never cross, nothing throws', () => {
    const problems: string[] = [];
    let count = 0;
    for (const p of ALL_PROGRESSIONS) {
      for (const key of KEYS) {
        for (const style of STYLES) {
          const where = `${p.id} in ${key} ${p.mode}, ${style.id}`;
          count++;
          try {
            const chart = chartFromNumerals(p.numerals, {
              key, mode: p.mode, barsPerChord: p.barsPerChord ?? 1, beatsPerBar: style.beatsPerBar, repeats: 2,
            });
            const arr = arrange(chart, style.id);
            if (!arr.notes.some((n) => n.hand === 'R')) problems.push(`${where}: no right-hand notes`);
            if (!arr.notes.some((n) => n.hand === 'L')) problems.push(`${where}: no left-hand notes`);
            const cross = handsCross(arr.notes);
            if (cross) problems.push(`${where}: ${cross}`);
          } catch (e) {
            problems.push(`${where}: threw ${(e as Error).message}`);
          }
        }
      }
    }
    expect(count).toBe(36 * 12 * STYLES.length);
    expect(problems.slice(0, 20)).toEqual([]);
  }, 120_000);
});

describe('a bass that the description says walks down really walks down', () => {
  /**
   * Moves of the bass line (lowest LH note per chord) that must fall, from the first chord on, as
   * [smallest, largest] fall in semitones. walking-down: C B A G F E D, by step, in every key;
   * walkdown-axis: C B A by step (the step to F may go up in low keys, where the window has no room
   * below). (Regression: in G, Ab and A the window moved
   * the leap into bar 1, G2 → F#3, a 7th up instead of a step down.)
   */
  const WALKS: Record<string, Array<[number, number]>> = {
    'walking-down': [[1, 2], [1, 2], [1, 2], [1, 2], [1, 2], [1, 2]],
    'walkdown-axis': [[1, 2], [1, 2]],
  };
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const name = (m: number): string => `${NAMES[mod12(m)]}${Math.floor(m / 12) - 1}`;

  it.each(Object.keys(WALKS))('%s: every key, every style', (id) => {
    const p = findProgression(id)!;
    const falls = WALKS[id];
    const problems: string[] = [];
    for (const key of KEYS) {
      for (const style of STYLES) {
        const song = jamSong({ progressionId: id, key, styleId: style.id });
        const notes = arrange(song.chart, style.id).notes.filter((n) => n.hand === 'L');
        // The bass of a chord: the lowest LH note struck on its downbeat (else the lowest in its span, for
        // patterns that rest on beat 1) — approach notes between chords are not the bass line.
        const bass = song.chart.events.slice(0, p.numerals.length).map((e) => {
          const inSpan = notes.filter((n) => n.startBeat >= e.startBeat - 1e-6 && n.startBeat < e.startBeat + e.beats - 1e-6);
          const onBeat = inSpan.filter((n) => Math.abs(n.startBeat - e.startBeat) < 1e-6);
          return Math.min(...(onBeat.length ? onBeat : inSpan).map((n) => n.midi));
        });
        falls.forEach(([lo, hi], i) => {
          const fall = bass[i] - bass[i + 1];
          if (fall < lo || fall > hi) problems.push(`${key} ${style.id}: ${bass.map(name).join(' ')} (move ${i + 1})`);
        });
      }
    }
    expect(problems.slice(0, 40)).toEqual([]);
  }, 60_000);
});
