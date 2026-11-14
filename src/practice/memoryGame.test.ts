import { describe, it, expect } from 'vitest';
import type { ChordChart, Midi } from '../core/types';
import { chartFromNumerals, chartFromSymbols, keyToPc, pc, romanToChord } from '../core/theory';
import {
  DEFAULT_CHORD_WINDOW_MS,
  MemoryGame,
  generateRound,
  itemMatches,
  mulberry32,
  phraseLength,
  type MemoryItem,
} from './memoryGame';

const popC = chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C' });
const pcsOf = (v: Midi[]): number[] => [...new Set(v.map(pc))].sort((a, b) => a - b);

/** Play every item of the current round correctly, `gap` ms apart. Returns the time after. */
function playRound(game: MemoryGame, t0 = 0, gap = 1000): number {
  let t = t0;
  for (const item of game.getState().round.items) {
    for (const m of item.midis) game.input(m, t + 10);
    t += gap;
  }
  return t;
}

/** Make two wrong items in a row (fail the round). */
function failRound(game: MemoryGame, t0 = 0): number {
  const item = game.getState().round.items[0];
  const wrong = item.midis.map((m) => m + 1);
  for (const m of wrong) game.input(m, t0);
  for (const m of wrong) game.input(m, t0 + 1000);
  return t0 + 2000;
}

describe('mulberry32', () => {
  it('is deterministic per seed and in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 50 }, () => a());
    expect(Array.from({ length: 50 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(mulberry32(43)()).not.toBe(mulberry32(42)());
  });
});

describe('phraseLength', () => {
  it('is 3 + floor(level/2), capped at 5', () => {
    expect([1, 2, 3, 4, 5].map(phraseLength)).toEqual([3, 4, 4, 5, 5]);
    expect(phraseLength(9)).toBe(5);
    expect(phraseLength(0)).toBe(3);
  });
});

describe('generateRound', () => {
  it('is deterministic by seed', () => {
    for (let lv = 1; lv <= 5; lv++) {
      expect(generateRound(popC, lv, 1234)).toEqual(generateRound(popC, lv, 1234));
    }
  });
  it('different seeds give some variety', () => {
    const chunks = new Set<string>();
    for (let s = 0; s < 40; s++) chunks.add(generateRound(popC, 4, s).chunk + JSON.stringify(generateRound(popC, 4, s).items));
    expect(chunks.size).toBeGreaterThan(1);
  });
  it('has the level-dependent length and lands on the home chord', () => {
    for (let lv = 1; lv <= 5; lv++) {
      for (let s = 0; s < 20; s++) {
        const r = generateRound(popC, lv, s);
        expect(r.items).toHaveLength(phraseLength(lv));
        expect(r.items[r.items.length - 1].roman).toBe('I');
        // never two home chords in a row at the end
        expect(r.items[r.items.length - 2].roman).not.toMatch(/^I(?!V)/);
      }
    }
  });
  it('follows the chord order of the song (contiguous loop slice, then home)', () => {
    const order = ['I', 'V', 'vi', 'IV'];
    for (let s = 0; s < 30; s++) {
      const r = generateRound(popC, 3, s);
      const romans = r.items.map((i) => i.roman);
      const prefix = romans.slice(0, -1);
      const start = order.indexOf(prefix[0]);
      expect(start).toBeGreaterThanOrEqual(0);
      prefix.forEach((rn, i) => expect(rn).toBe(order[(start + i) % 4]));
      expect(r.chunk).toBe(romans.join('–'));
    }
  });
  it('level 1: single root notes in C4–B4', () => {
    const r = generateRound(popC, 1, 7);
    for (const it of r.items) {
      expect(it.midis).toHaveLength(1);
      expect(it.midis[0]).toBeGreaterThanOrEqual(60);
      expect(it.midis[0]).toBeLessThanOrEqual(71);
      const chord = romanToChord(it.roman, 'C');
      expect(pc(it.midis[0])).toBe(chord.root);
      expect(it.label).toMatch(/\(root\)$/);
    }
    // concrete: vi in C = A4 (69), I = C4 (60)
    const vi = r.items.find((i) => i.roman === 'vi');
    if (vi) expect(vi.midis).toEqual([69]);
    expect(r.items[r.items.length - 1].midis).toEqual([60]);
  });
  it('level 2: two-note shapes, root at the bottom, a fifth or a third above', () => {
    const intervals = new Set<number>();
    for (let s = 0; s < 30; s++) {
      const r = generateRound(popC, 2, s);
      const shape = r.items[0].midis[1] - r.items[0].midis[0];
      for (const it of r.items) {
        expect(it.midis).toHaveLength(2);
        const chord = romanToChord(it.roman, 'C');
        expect(pc(it.midis[0])).toBe(chord.root);
        const iv = it.midis[1] - it.midis[0];
        expect([3, 4, 7]).toContain(iv);
        expect(iv === 7).toBe(shape === 7); // one shape type per round
        intervals.add(iv);
      }
    }
    expect(intervals.has(7)).toBe(true);
    expect(intervals.has(3) || intervals.has(4)).toBe(true);
  });
  it('level 3: root-position triads; 7th chords reduced to triads', () => {
    const r = generateRound(popC, 3, 1);
    for (const it of r.items) {
      expect(it.midis).toHaveLength(3);
      const chord = romanToChord(it.roman, 'C');
      expect(pc(it.midis[0])).toBe(chord.root);
    }
    const home = r.items[r.items.length - 1];
    expect(home.midis).toEqual([60, 64, 67]);
    expect(home.label).toBe('C');

    const jazzy = chartFromSymbols(['Cmaj7', 'Am7', 'Dm7', 'G7'], { key: 'C' });
    for (let s = 0; s < 10; s++) {
      const rr = generateRound(jazzy, 3, s);
      for (const it of rr.items) {
        expect(it.label).toMatch(/^[A-G][b#]?m?$/);
        expect(it.midis).toHaveLength(3);
      }
      expect(rr.items[rr.items.length - 1].midis).toEqual([60, 64, 67]);
    }
  });
  it('level 4: voice-led triads including inversions, labelled', () => {
    let sawInversion = false;
    for (let s = 0; s < 20; s++) {
      const r = generateRound(popC, 4, s);
      for (const it of r.items) {
        expect(it.midis).toHaveLength(3);
        const chord = romanToChord(it.roman, 'C');
        expect(pcsOf(it.midis)).toEqual(pcsOf([chord.root, chord.root + (chord.quality === 'min' ? 3 : 4), chord.root + 7]));
        if (pc(it.midis[0]) !== chord.root) {
          sawInversion = true;
          expect(it.label).toMatch(/\((1st|2nd) inv\)$/);
        }
      }
      // voice-led: small moves between shapes
      for (let i = 1; i < r.items.length; i++) {
        const a = r.items[i - 1].midis;
        const b = r.items[i].midis;
        expect(Math.max(...a.map((x, k) => Math.abs(x - b[k])))).toBeLessThanOrEqual(5);
      }
    }
    expect(sawInversion).toBe(true);
  });
  it('level 5: colour tones mixed in (at least one), landing chord stays a plain triad', () => {
    for (let s = 0; s < 20; s++) {
      const r = generateRound(popC, 5, s);
      const coloured = r.items.filter((it) => /maj7|add9|7/.test(it.label));
      expect(coloured.length).toBeGreaterThanOrEqual(1);
      expect(r.items[r.items.length - 1].roman).toBe('I');
      for (const it of r.items) expect(it.midis.length).toBeLessThanOrEqual(3);
      // V is coloured as a dominant 7th: G7 shell = G B F
      const v = r.items.find((it) => it.roman === 'V7');
      if (v) expect(pcsOf(v.midis)).toEqual([5, 7, 11]);
    }
  });
  it('labels via chordSymbol and romans in a flat key / minor key', () => {
    const bb = chartFromNumerals(['I', 'IV', 'V'], { key: 'Bb' });
    const r = generateRound(bb, 3, 3);
    for (const it of r.items) expect(['Bb', 'Eb', 'F']).toContain(it.label);
    expect(r.items[r.items.length - 1].midis).toEqual([58, 62, 65]);

    const am = chartFromNumerals(['i', 'VI', 'III', 'VII'], { key: 'A', mode: 'minor' });
    const rm = generateRound(am, 3, 5);
    expect(rm.items[rm.items.length - 1].roman).toBe('i');
    expect(rm.items[rm.items.length - 1].label).toBe('Am');
  });
  it('falls back to the tonic triad when the song never plays the home chord', () => {
    const chart = chartFromNumerals(['ii', 'V'], { key: 'D' });
    const r = generateRound(chart, 1, 1);
    expect(r.items[r.items.length - 1].midis).toEqual([60 + keyToPc('D')]);
    expect(r.items[r.items.length - 1].roman).toBe('I');
  });
  it('handles an empty chart and repeated chords', () => {
    const empty: ChordChart = { key: 'G', mode: 'major', beatsPerBar: 4, bpm: 100, events: [], totalBeats: 0 };
    const r = generateRound(empty, 2, 1);
    expect(r.items).toHaveLength(4);
    expect(r.items.every((it) => it.label.startsWith('G'))).toBe(true);
    const rep = chartFromSymbols(['C', 'C', 'F', 'F', 'G', 'C'], { key: 'C' });
    const rr = generateRound(rep, 3, 2);
    for (let i = 1; i < rr.items.length; i++) expect(rr.items[i].label).not.toBe(rr.items[i - 1].label);
  });
  it('builds playback notes in tempo (2 beats each, landing a full bar) with clamped bpm', () => {
    const r = generateRound({ ...popC, bpm: 160 }, 3, 1);
    expect(r.bpm).toBe(110);
    expect(generateRound({ ...popC, bpm: 40 }, 3, 1).bpm).toBe(60);
    expect(r.notes).toHaveLength(12);
    const starts = [...new Set(r.notes.map((n) => n.startBeat))];
    expect(starts).toEqual([0, 2, 4, 6]);
    expect(r.notes.filter((n) => n.startBeat === 6).every((n) => n.beats === 4)).toBe(true);
    expect(r.notes.every((n) => n.hand === 'R' && n.velocity > 0)).toBe(true);
    const waltz = generateRound(chartFromNumerals(['I', 'IV', 'V'], { key: 'C', beatsPerBar: 3 }), 1, 1);
    expect([...new Set(waltz.notes.map((n) => n.startBeat))]).toEqual([0, 3, 6]);
  });
});

describe('itemMatches', () => {
  const cTriad: MemoryItem = { midis: [60, 64, 67], label: 'C', roman: 'I' };
  it('levels 1–3 are octave-agnostic but need the same bass', () => {
    expect(itemMatches(cTriad, [48, 52, 55], 3)).toBe(true);
    expect(itemMatches(cTriad, [72, 76, 67, 60], 3)).toBe(true);
    expect(itemMatches(cTriad, [64, 67, 72], 3)).toBe(false); // first inversion: bass E
    expect(itemMatches(cTriad, [60, 64], 3)).toBe(false);
    expect(itemMatches(cTriad, [60, 63, 67], 3)).toBe(false);
  });
  it('levels 4–5 need the exact notes', () => {
    expect(itemMatches(cTriad, [67, 60, 64], 4)).toBe(true);
    expect(itemMatches(cTriad, [48, 52, 55], 4)).toBe(false);
    expect(itemMatches(cTriad, [], 4)).toBe(false);
  });
});

describe('MemoryGame', () => {
  it('starts in listen and only accepts input after beginAnswer', () => {
    const g = new MemoryGame(popC, 1, 5);
    const s = g.getState();
    expect(s).toMatchObject({ phase: 'listen', position: 0, mistakes: 0, level: 1, score: 0, streak: 0 });
    g.input(s.round.items[0].midis[0], 0);
    expect(g.getState().position).toBe(0);
    g.beginAnswer();
    expect(g.getState().phase).toBe('yourTurn');
  });
  it('is deterministic by seed', () => {
    const a = new MemoryGame(popC, 4, 99);
    const b = new MemoryGame(popC, 4, 99);
    expect(a.getState()).toEqual(b.getState());
    expect(a.nextRound()).toEqual(b.nextRound());
  });
  it('a correct round succeeds and scores', () => {
    const g = new MemoryGame(popC, 3, 1);
    g.beginAnswer();
    playRound(g);
    const s = g.getState();
    expect(s.phase).toBe('success');
    expect(s.score).toBe(35);
    expect(s.streak).toBe(1);
  });
  it('groups notes within the chord window into one item', () => {
    const g = new MemoryGame(popC, 3, 1);
    g.beginAnswer();
    const item = g.getState().round.items[0];
    g.input(item.midis[0], 1000);
    g.input(item.midis[1], 1000 + DEFAULT_CHORD_WINDOW_MS - 1);
    expect(g.getState().collected).toEqual(item.midis.slice(0, 2));
    g.input(item.midis[2], 1000 + DEFAULT_CHORD_WINDOW_MS);
    expect(g.getState()).toMatchObject({ position: 1, mistakes: 0, collected: [] });
  });
  it('a note after the window closes the item (judged) and starts the next one', () => {
    const g = new MemoryGame(popC, 3, 1);
    g.beginAnswer();
    const item = g.getState().round.items[0];
    g.input(item.midis[0], 0);
    g.input(item.midis[1], 100);
    g.input(item.midis[2], 100 + DEFAULT_CHORD_WINDOW_MS + 1); // too late → partial item judged wrong
    const s = g.getState();
    expect(s.mistakes).toBe(1);
    expect(s.position).toBe(0);
    expect(s.collected).toEqual([item.midis[2]]);
  });
  it('tick() judges a partial item after the window', () => {
    const g = new MemoryGame(popC, 3, 1);
    g.beginAnswer();
    g.input(g.getState().round.items[0].midis[0], 0);
    expect(g.tick(200).mistakes).toBe(0);
    expect(g.tick(400).mistakes).toBe(1);
  });
  it('custom chord window', () => {
    const g = new MemoryGame(popC, 3, 1, 100);
    g.beginAnswer();
    const item = g.getState().round.items[0];
    g.input(item.midis[0], 0);
    g.input(item.midis[1], 150);
    expect(g.getState().mistakes).toBe(1);
  });
  it('ignores duplicate presses and accepts octave doubling at levels 1–3', () => {
    const g = new MemoryGame(popC, 2, 1);
    g.beginAnswer();
    const item = g.getState().round.items[0];
    g.input(item.midis[0], 0);
    g.input(item.midis[0], 10);
    g.input(item.midis[0] - 12, 20);
    expect(g.getState().collected).toEqual([item.midis[0], item.midis[0] - 12]);
    g.input(item.midis[1] + 12, 30);
    expect(g.getState()).toMatchObject({ position: 1, mistakes: 0 });
  });
  it('allows one retry of an item, fails the round on the second mistake', () => {
    const g = new MemoryGame(popC, 1, 3);
    g.beginAnswer();
    const items = g.getState().round.items;
    g.input(items[0].midis[0] + 1, 0);
    expect(g.getState()).toMatchObject({ phase: 'yourTurn', mistakes: 1, position: 0 });
    g.input(items[0].midis[0], 1000);
    expect(g.getState().position).toBe(1);
    g.input(items[1].midis[0] + 2, 2000);
    expect(g.getState()).toMatchObject({ phase: 'fail', mistakes: 2, streak: 0 });
    // further input ignored
    g.input(items[1].midis[0], 3000);
    expect(g.getState().phase).toBe('fail');
  });
  it('retry() repeats the same round from the start', () => {
    const g = new MemoryGame(popC, 2, 8);
    g.beginAnswer();
    const round = g.getState().round;
    failRound(g);
    const s = g.retry();
    expect(s).toMatchObject({ phase: 'listen', position: 0, mistakes: 0, collected: [] });
    expect(s.round).toEqual(round);
    g.beginAnswer();
    playRound(g);
    expect(g.getState().phase).toBe('success');
  });
  it('levels up after 2 consecutive successes (max 5)', () => {
    const g = new MemoryGame(popC, 1, 2);
    g.beginAnswer();
    playRound(g);
    expect(g.getState()).toMatchObject({ level: 1, streak: 1 });
    g.nextRound();
    g.beginAnswer();
    playRound(g);
    expect(g.getState()).toMatchObject({ level: 2, streak: 0 });
    const r = g.nextRound();
    expect(r.round.items).toHaveLength(phraseLength(2));
    expect(r.round.items[0].midis).toHaveLength(2);

    const top = new MemoryGame(popC, 5, 2);
    for (let i = 0; i < 3; i++) {
      top.beginAnswer();
      playRound(top);
      top.nextRound();
    }
    expect(top.getState().level).toBe(5);
  });
  it('levels down after 2 consecutive fails (min 1); a success in between resets', () => {
    const g = new MemoryGame(popC, 3, 4);
    g.beginAnswer();
    failRound(g);
    expect(g.getState().level).toBe(3);
    g.nextRound();
    g.beginAnswer();
    playRound(g);
    g.nextRound();
    g.beginAnswer();
    failRound(g);
    expect(g.getState().level).toBe(3);
    g.nextRound();
    g.beginAnswer();
    failRound(g);
    expect(g.getState()).toMatchObject({ level: 2, roundLevel: 3 });
    expect(g.retry()).toMatchObject({ level: 2, roundLevel: 3 });
    expect(g.nextRound()).toMatchObject({ level: 2, roundLevel: 2 });

    const low = new MemoryGame(popC, 1, 4);
    for (let i = 0; i < 4; i++) {
      low.beginAnswer();
      failRound(low);
      low.nextRound();
    }
    expect(low.getState().level).toBe(1);
  });
  it('a fail resets the success streak', () => {
    const g = new MemoryGame(popC, 2, 6);
    g.beginAnswer();
    playRound(g);
    expect(g.getState().streak).toBe(1);
    g.nextRound();
    g.beginAnswer();
    failRound(g);
    expect(g.getState().streak).toBe(0);
    g.nextRound();
    g.beginAnswer();
    playRound(g);
    expect(g.getState()).toMatchObject({ level: 2, streak: 1 });
  });
  it('levels 4–5 judge exact notes', () => {
    const g = new MemoryGame(popC, 4, 11);
    g.beginAnswer();
    const item = g.getState().round.items[0];
    for (const m of item.midis) g.input(m + 12, 0);
    expect(g.getState().mistakes).toBe(1);
    for (const m of item.midis) g.input(m, 1000);
    expect(g.getState()).toMatchObject({ position: 1, mistakes: 1 });
  });
  it('clamps the start level and getState returns a copy', () => {
    expect(new MemoryGame(popC, 9).getState().level).toBe(5);
    expect(new MemoryGame(popC, 0).getState().level).toBe(1);
    const g = new MemoryGame(popC, 1, 1);
    g.beginAnswer();
    const s = g.getState();
    s.collected.push(1);
    expect(g.getState().collected).toEqual([]);
  });
});

describe('level 5 colour comes from the song (regression)', () => {
  const inKey = (chart: ChordChart, extra: number[] = []): Set<number> => {
    const t = keyToPc(chart.key);
    const steps = chart.mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    return new Set([...steps, ...extra].map((i) => (t + i) % 12));
  };

  it('a blues keeps its own dominant 7ths (no Cmaj7 / B natural against the Bb)', () => {
    const blues = chartFromSymbols(['C7', 'F7', 'C7', 'G7'], { key: 'C' });
    let sevenths = 0;
    for (let s = 1; s <= 60; s++) {
      const r = generateRound(blues, 5, s);
      for (const it of r.items) {
        if (/^C/.test(it.label)) expect(it.midis.map(pc)).not.toContain(11); // no B natural on the I chord
        expect(it.label).not.toMatch(/maj7|add9/);
        if (/^[CFG]7/.test(it.label)) sevenths++;
      }
    }
    expect(sevenths).toBeGreaterThan(0); // the colour is the chart's own 7th
  });

  it('plain-triad songs only get colour tones from the key', () => {
    const canon = chartFromSymbols(['C', 'G', 'Am', 'Em', 'F', 'C', 'F', 'G'], { key: 'C' });
    const minorFall = chartFromSymbols(['Am', 'G', 'F', 'E'], { key: 'A', mode: 'minor' });
    for (const [chart, extra] of [[canon, []], [minorFall, [11]]] as [ChordChart, number[]][]) {
      const ok = inKey(chart, extra); // A minor also allows its raised leading tone (G#, from the E chord)
      let coloured = 0;
      for (let s = 1; s <= 60; s++) {
        const r = generateRound(chart, 5, s);
        for (const it of r.items) {
          for (const m of it.midis) expect(ok.has(pc(m))).toBe(true);
          if (/7|9/.test(it.label)) coloured++;
        }
      }
      expect(coloured).toBeGreaterThan(0);
    }
  });
});
