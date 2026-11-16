import { describe, expect, it } from 'vitest';
import { CAROL_PICKUP_NOTE, CHRISTMAS_SONGS } from './carols';
import { BUILTIN_SONGS, findSong } from './curriculum';
import { JUL_NOTES, JUL_PICKUP, JUL_WORDS_NOTES, SWEDISH_CHRISTMAS_SONGS } from './julsanger';
import { JULSANG_TUNES } from './julsangerTunes';
import { arrange, getStyle, hasStyle } from './patterns';
import { songInKey } from './songKey';
import { chordSymbol, parseChordSymbol, parseNoteName } from './theory';
import { offChordNotes, trackOverlaps, tuneOnChart, tuneShapeProblems } from './tuneTestUtils';
import type { Song } from './types';
import { hasPlayerNotes } from '../practice/engine';

/** Title, tune's author, meter, bars per pass, verses, pickup and key of each song, as checked against the scores. */
const EXPECTED: Record<string, { title: string; artist: string; meter: 3 | 4; bars: number; repeats: number; pickup: boolean; key: string }> = {
  'jul-nu-tandas': { title: 'Nu tändas tusen juleljus', artist: 'Emmy Köhler', meter: 4, bars: 8, repeats: 4, pickup: true, key: 'C' },
  'jul-hej-tomtegubbar': { title: 'Hej tomtegubbar', artist: 'Traditionell', meter: 3, bars: 16, repeats: 1, pickup: false, key: 'C' },
  'jul-nu-ar-det-jul-igen': { title: 'Nu är det jul igen', artist: 'Traditionell', meter: 3, bars: 16, repeats: 1, pickup: false, key: 'C' },
  'jul-raven-raskar': { title: 'Räven raskar över isen', artist: 'Traditionell', meter: 3, bars: 16, repeats: 4, pickup: false, key: 'C' },
  'jul-staffan': { title: 'Staffan var en stalledräng', artist: 'Traditionell', meter: 4, bars: 7, repeats: 4, pickup: false, key: 'Am' },
  'jul-sankta-lucia': { title: 'Sankta Lucia', artist: 'Teodoro Cottrau', meter: 3, bars: 24, repeats: 4, pickup: false, key: 'C' },
  'jul-glans-over-sjo': { title: 'Gläns över sjö och strand', artist: 'Alice Tegnér', meter: 4, bars: 26, repeats: 2, pickup: false, key: 'C' },
  'jul-tomtarnas-julnatt': { title: 'Tomtarnas julnatt', artist: 'Vilhelm Sefve', meter: 4, bars: 6, repeats: 8, pickup: false, key: 'C' },
  'jul-jul-stralande-jul': { title: 'Jul, jul, strålande jul', artist: 'Gustaf Nordqvist', meter: 3, bars: 32, repeats: 2, pickup: false, key: 'C' },
  'jul-hosianna': { title: 'Hosianna, Davids son', artist: 'Abbé Vogler', meter: 4, bars: 32, repeats: 1, pickup: true, key: 'C' },
};

/**
 * Non-chord tones on a beat 1 or a chord change, judged normal: Sankta Lucia's appoggiaturas (checked
 * against three public-domain scores; the chart stays). Key: `song@bar:beat` (bar 1-based, beat 0-based).
 */
const JUDGED_NON_CHORD_TONES: Record<string, string> = {
  // Eighth-note appoggiatura falling to B4.
  'jul-sankta-lucia@2:0': 'C5 over G7',
  // Quarter-note appoggiatura (the 6th) resolving to G4.
  'jul-sankta-lucia@4:0': 'A4 over C',
  'jul-sankta-lucia@8:0': 'A4 over C',
  // Eighth-note appoggiatura falling G4, F#4, F4.
  'jul-sankta-lucia@6:0': 'G4 over Dm',
  // Accented passing eighth into a held D5.
  'jul-sankta-lucia@10:0': 'B4 over Dm',
  'jul-sankta-lucia@18:0': 'B4 over Dm',
  // Chromatic lower appoggiatura to G4.
  'jul-sankta-lucia@12:0': 'F#4 over C',
  'jul-sankta-lucia@20:0': 'F#4 over C',
  // Hej tomtegubbar: the D7 on "stort" in today's chord sheets sounds under the tune's B4 (the 6th), which
  // falls to A4 a sixteenth later.
  'jul-hej-tomtegubbar@12:0': 'B4 over D7',
};

const songOf = (id: string): Song => {
  const s = SWEDISH_CHRISTMAS_SONGS.find((x) => x.id === id);
  if (!s) throw new Error(`no song ${id}`);
  return s;
};
const tuneOf = (s: Song) => tuneOnChart(s, JULSANG_TUNES[s.id]);
const track = (s: Song) => s.backingTracks![0].notes;
const symbolsOf = (s: Song) => s.chart.events.map((e) => chordSymbol(e.chord, s.chart.key, s.chart.mode));

describe('SWEDISH_CHRISTMAS_SONGS', () => {
  it('ships the ten songs, with their Swedish titles and the tune\'s author', () => {
    expect(SWEDISH_CHRISTMAS_SONGS.map((s) => s.id)).toEqual(Object.keys(EXPECTED));
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      expect(s.title, s.id).toBe(EXPECTED[s.id].title);
      expect(s.artist, s.id).toBe(EXPECTED[s.id].artist);
    }
  });

  it('has unique jul-* ids (no "--"), apart from every other built-in, and resolves through findSong', () => {
    const ids = SWEDISH_CHRISTMAS_SONGS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^jul-[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(id).not.toContain('--');
      expect(BUILTIN_SONGS.filter((s) => s.id === id)).toHaveLength(1);
      expect(findSong(id)).toBe(songOf(id));
    }
    const all = BUILTIN_SONGS.map((s) => s.id);
    expect(new Set(all).size).toBe(all.length);
    // Right after the carols.
    expect(BUILTIN_SONGS.slice(-SWEDISH_CHRISTMAS_SONGS.length - CHRISTMAS_SONGS.length).map((s) => s.id))
      .toEqual([...CHRISTMAS_SONGS, ...SWEDISH_CHRISTMAS_SONGS].map((s) => s.id));
  });

  it('are built-in Christmas songs tagged swedish, with their meter', () => {
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      expect(s.source).toBe('builtin');
      expect(s.tags).toEqual(['christmas', 'swedish', s.chart.beatsPerBar === 3 ? 'three-four' : 'four-four']);
    }
  });

  it('every chart parses: the checked meter, bars and verses, home chord first and last', () => {
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      const e = EXPECTED[s.id];
      expect(s.chart.beatsPerBar, s.id).toBe(e.meter);
      expect(s.chart.totalBeats, s.id).toBe(e.bars * e.meter * e.repeats);
      const last = s.chart.events[s.chart.events.length - 1];
      expect(last.startBeat + last.beats, s.id).toBe(s.chart.totalBeats);
      const symbols = symbolsOf(s);
      for (const sym of symbols) expect(() => parseChordSymbol(sym), `${s.id} ${sym}`).not.toThrow();
      expect(symbols[0] === e.key || s.id === 'jul-glans-over-sjo', s.id).toBe(true); // Gläns opens on G7
      expect(symbols[symbols.length - 1], s.id).toBe(e.key);
    }
  });

  it('Staffan is in A minor (A, minor), chords Am, Dm and E7', () => {
    const s = songOf('jul-staffan');
    expect(s.chart.key).toBe('A');
    expect(s.chart.mode).toBe('minor');
    expect(new Set(symbolsOf(s))).toEqual(new Set(['Am', 'Dm', 'E7']));
    for (const o of SWEDISH_CHRISTMAS_SONGS.filter((x) => x.id !== 'jul-staffan')) expect(o.chart.mode, o.id).toBe('major');
  });

  it('uses a default style that works in its meter, with notes for each hand', () => {
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      expect(hasStyle(s.defaultStyleId), s.id).toBe(true);
      if (getStyle(s.defaultStyleId).beatsPerBar === 3 || s.defaultStyleId === 'waltz') expect(s.chart.beatsPerBar, s.id).toBe(3);
      const arr = arrange(s.chart, s.defaultStyleId);
      expect(hasPlayerNotes(arr, 'right'), s.id).toBe(true);
      expect(hasPlayerNotes(arr, 'left'), s.id).toBe(true);
      expect(hasPlayerNotes(arrange(s.chart, s.defaultStyleId, { lhSimple: true }), 'both'), s.id).toBe(true);
    }
  });

  it('says the tune is hummed (with no words, or with the words on screen), who wrote it, and the pickup sentence only for pickup songs', () => {
    expect(JUL_NOTES).toMatch(/hum the tune/);
    expect(JUL_NOTES).toMatch(/no words/);
    expect(JUL_WORDS_NOTES).toMatch(/hum the tune/);
    expect(JUL_WORDS_NOTES).toMatch(/words on screen/);
    expect(JUL_WORDS_NOTES).not.toMatch(/no words/);
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      const e = EXPECTED[s.id];
      expect(s.notes!.startsWith(s.lyrics ? JUL_WORDS_NOTES : JUL_NOTES), s.id).toBe(true);
      expect(s.notes!.endsWith(CAROL_PICKUP_NOTE), s.id).toBe(e.pickup);
      expect(s.notes!.includes(e.artist === 'Traditionell' ? 'Traditional, public domain.' : `Tune by ${e.artist}`), s.id).toBe(true);
      expect(JUL_PICKUP.has(s.id), s.id).toBe(e.pickup);
    }
  });
});

describe('Swedish Christmas songs: their tunes', () => {
  it('every song has a tune, and every tune belongs to a song', () => {
    expect(Object.keys(JULSANG_TUNES).sort()).toEqual(SWEDISH_CHRISTMAS_SONGS.map((s) => s.id).sort());
  });

  it('one pass of each tune is one pass of its chart, with a pickup only for pickup songs', () => {
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      const t = tuneOf(s);
      expect(t.bars, s.id).toBe(EXPECTED[s.id].bars);
      expect(s.chart.totalBeats / t.passBeats, s.id).toBe(EXPECTED[s.id].repeats);
      expect(t.pickupBeats > 0, s.id).toBe(EXPECTED[s.id].pickup);
    }
    const pickup = (id: string) => tuneOf(songOf(id)).notes.filter((n) => n.bar === 0);
    expect(pickup('jul-nu-tandas')).toEqual([{ pitch: 'G4', bar: 0, beat: 3, beats: 1 }]);
    expect(pickup('jul-hosianna')).toEqual([
      { pitch: 'G4', bar: 0, beat: 3, beats: 0.75 },
      { pitch: 'F4', bar: 0, beat: 3.75, beats: 0.25 },
    ]);
  });

  it('notes stay inside the pass (the pickup ends on bar 1), in order, never overlapping', () => {
    for (const s of SWEDISH_CHRISTMAS_SONGS) expect(tuneShapeProblems(s, JULSANG_TUNES[s.id]), s.id).toEqual([]);
  });

  it('stays in a hummable range: G3 to A5', () => {
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      for (const n of tuneOf(s).notes) {
        const midi = parseNoteName(n.pitch);
        expect(midi, `${s.id} ${n.pitch}`).toBeGreaterThanOrEqual(parseNoteName('G3'));
        expect(midi, `${s.id} ${n.pitch}`).toBeLessThanOrEqual(parseNoteName('A5'));
      }
    }
  });

  it('fits the chart: the note on every beat 1 and every chord change is a chord tone, apart from Sankta Lucia\'s appoggiaturas', () => {
    const found: string[] = [];
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      for (const { key, what } of offChordNotes(s, JULSANG_TUNES[s.id])) {
        expect(JUDGED_NON_CHORD_TONES[key], `${key}: ${what}`).toBe(what);
        found.push(key);
      }
    }
    // Exactly those: every entry is still a non-chord tone.
    expect(found.sort()).toEqual(Object.keys(JUDGED_NON_CHORD_TONES).sort());
  });
});

describe('Swedish Christmas songs: the singer track', () => {
  it('is one hummed Tune (never lit or scored), over the whole chart, never overlapping', () => {
    for (const s of SWEDISH_CHRISTMAS_SONGS) {
      expect(s.reference, s.id).toBeUndefined();
      expect(s.backingTracks?.map((t) => [t.name, t.role, t.sound]), s.id).toEqual([['Tune', 'singer', 'voice']]);
      const notes = track(s);
      const bpb = s.chart.beatsPerBar;
      expect(trackOverlaps(notes), s.id).toEqual([]);
      for (const n of notes) {
        expect(n.startBeat, s.id).toBeGreaterThanOrEqual(-bpb);
        expect(n.startBeat + n.beats, s.id).toBeLessThanOrEqual(s.chart.totalBeats + 1e-9);
        expect(n.hand, s.id).toBe('R');
      }
      expect(notes.some((n) => n.startBeat < 0), s.id).toBe(EXPECTED[s.id].pickup);
      expect(Math.max(...notes.map((n) => n.startBeat + n.beats)), s.id).toBeGreaterThan(s.chart.totalBeats - bpb);
    }
  });

  it('songs without a pickup are their transcription, verse after verse, and nothing extra', () => {
    for (const s of SWEDISH_CHRISTMAS_SONGS.filter((x) => !EXPECTED[x.id].pickup)) {
      const { notes, passBeats } = tuneOf(s);
      const bpb = s.chart.beatsPerBar;
      const want = Array.from({ length: EXPECTED[s.id].repeats }, (_, k) =>
        notes.map((n) => [parseNoteName(n.pitch), k * passBeats + (n.bar - 1) * bpb + n.beat, n.beats]),
      ).flat();
      expect(track(s).map((n) => [n.midi, n.startBeat, n.beats]), s.id).toEqual(want);
    }
  });

  it('Nu tändas: G4 in the count-in, and again in the empty beat 4 at the end of each verse', () => {
    const notes = track(songOf('jul-nu-tandas'));
    const g4 = parseNoteName('G4');
    expect(notes[0]).toMatchObject({ midi: g4, startBeat: -1, beats: 1 });
    for (const end of [32, 64]) {
      expect(notes.filter((n) => n.startBeat >= end - 4 && n.startBeat < end).map((n) => [n.midi, n.startBeat, n.beats]))
        .toEqual([[parseNoteName('C5'), end - 4, 3], [g4, end - 1, 1]]);
    }
  });

  it('Hosianna: the G4–F4 pickup in the count-in, and at the end the last C5 is shortened for it', () => {
    const notes = track(songOf('jul-hosianna'));
    const [g4, f4] = [parseNoteName('G4'), parseNoteName('F4')];
    expect(notes.slice(0, 2).map((n) => [n.midi, n.startBeat, n.beats])).toEqual([[g4, -1, 0.75], [f4, -0.25, 0.25]]);
    expect(notes.slice(-3).map((n) => [n.midi, n.startBeat, n.beats])).toEqual([
      [parseNoteName('C5'), 126, 1],
      [g4, 127, 0.75],
      [f4, 127.75, 0.25],
    ]);
  });

  it('Staffan in another key: the chart and its tune move together (A minor to D minor: the tune up a fourth)', () => {
    const s = songOf('jul-staffan');
    const keyed = songInKey(s, 'D', { lowest: 21, highest: 108 });
    expect(keyed.chart.key).toBe('D');
    expect(keyed.chart.mode).toBe('minor');
    expect(chordSymbol(keyed.chart.events[0].chord, 'D', 'minor')).toBe('Dm');
    expect(track(keyed).map((n) => n.midi)).toEqual(track(s).map((n) => n.midi + 5));
  });
});
