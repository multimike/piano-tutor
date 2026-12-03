import { describe, expect, it } from 'vitest';
import { chartFromSymbols } from '../core/theory';
import { easyChart, easyChord, hasHardChords } from '../core/easyChords';
import { parseChordSymbol, chordSymbol } from '../core/theory';
import { levelDetail, levelOfSettings, levelPlayed, PLAY_LEVELS } from './levels';

describe('easy chords', () => {
  it('plays sevenths, sixths and ninths as plain triads and drops slash basses', () => {
    const easy = (s: string) => chordSymbol(easyChord(parseChordSymbol(s)));
    expect(['G7', 'Cmaj7', 'Dm7', 'Bm7b5', 'C6', 'Am7', 'G7sus4', 'C/E', 'F', 'Am'].map(easy)).toEqual(['G', 'C', 'Dm', 'Bdim', 'C', 'Am', 'Gsus4', 'C', 'F', 'Am']);
  });

  it('keeps the timing, and leaves a chart of plain chords alone', () => {
    const chart = chartFromSymbols(['C', 'G7', 'Am', 'F'], { key: 'C', beatsPerBar: 4 });
    const easy = easyChart(chart);
    expect(easy.events.map(e => [e.startBeat, e.beats])).toEqual(chart.events.map(e => [e.startBeat, e.beats]));
    expect(easy.events.map(e => chordSymbol(e.chord))).toEqual(['C', 'G', 'Am', 'F']);
    expect(hasHardChords(chart)).toBe(true);
    const plain = chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', beatsPerBar: 4 });
    expect(hasHardChords(plain)).toBe(false);
    expect(easyChart(plain)).toBe(plain);
  });
});

describe('playing levels', () => {
  it('four levels from "First go" to "Performer"; levels 1–2 use easy chords', () => {
    expect(PLAY_LEVELS.map(l => [l.level, l.hands, l.mode, l.tempo, l.easy])).toEqual([
      [1, 'right', 'wait', 0.6, true], [2, 'right', 'playalong', 0.7, true], [3, 'both', 'playalong', 0.8, false], [4, 'both', 'playalong', 1, false],
    ]);
  });

  it('only mentions lights with a lit-key keyboard, and easy chords only for songs that have them', () => {
    const four = PLAY_LEVELS[3];
    expect(levelDetail(four, true)).toMatch(/fewer lights/);
    expect(levelDetail(four, false)).not.toMatch(/light/);
    expect(levelDetail(PLAY_LEVELS[0], false, true)).toMatch(/easy chords/);
    expect(levelDetail(PLAY_LEVELS[0], false, false)).not.toMatch(/easy chords/);
  });

  it('knows which level the settings match (lights only with lit keys, easy chords only when they matter)', () => {
    expect(levelOfSettings({ hands: 'right', mode: 'wait', tempo: 0.6, guide: 3, easy: false }, false)).toBe(1);
    // With lit keys the level's lights are the least fade: a guide faded further still matches, less fade does not.
    expect(levelOfSettings({ hands: 'right', mode: 'wait', tempo: 0.6, guide: 3, easy: false }, true)).toBe(1);
    expect(levelOfSettings({ hands: 'both', mode: 'playalong', tempo: 1, guide: 0, easy: false }, true)).toBeNull();
    expect(levelOfSettings({ hands: 'right', mode: 'wait', tempo: 0.6, guide: 0, easy: false }, false, true)).toBeNull();
    expect(levelOfSettings({ hands: 'both', mode: 'playalong', tempo: 1, guide: 1, easy: false }, true, true)).toBe(4);
    expect(levelOfSettings({ hands: 'left', mode: 'wait', tempo: 0.6, guide: 0, easy: false }, false)).toBeNull();
  });

  it('a session counts for the level it was played at', () => {
    expect(levelPlayed({ handsMode: 'right', mode: 'wait', tempoFactor: 0.6 })).toBe(1);
    expect(levelPlayed({ handsMode: 'right', mode: 'playalong', tempoFactor: 0.7 })).toBe(2);
    expect(levelPlayed({ handsMode: 'both', mode: 'playalong', tempoFactor: 0.8 })).toBe(3);
    expect(levelPlayed({ handsMode: 'both', mode: 'playalong', tempoFactor: 1 })).toBe(4);
    expect(levelPlayed({ handsMode: 'both', mode: 'wait', tempoFactor: 1 })).toBe(1);
    // Easy chords count for level 2 at most: levels 3–4 mean all the chords.
    expect(levelPlayed({ handsMode: 'both', mode: 'playalong', tempoFactor: 1, easyChords: true })).toBe(2);
  });
});
