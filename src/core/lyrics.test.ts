import { describe, expect, it } from 'vitest';
import { CHRISTMAS_SONGS } from './carols';
import { parseTune, type HummedTune } from './carolTunes';
import { SWEDISH_CHRISTMAS_SONGS } from './julsanger';
import {
  assertLyrics, builtInTune, checkLyrics, droppedSyllables, karaokeAt, lineText, lyricLayout, lyricTimeline, passAt, safeLyricLayout,
  syllableCount, tokenizeVerse, verseByBar, type LyricLayout,
} from './lyrics';
import { CAROL_LYRICS } from './lyrics/carolLyrics';
import { JULSANG_LYRICS } from './lyrics/julsangerLyrics';
import type { Song, SongLyrics } from './types';

const BUILT_IN = [...CHRISTMAS_SONGS, ...SWEDISH_CHRISTMAS_SONGS];
const song = (id: string): Song => BUILT_IN.find((s) => s.id === id)!;
const noteCount = (s: Song): number => parseTune(builtInTune(s.id)!, s.chart.beatsPerBar).notes.length;

/**
 * Test words: `n` syllables named `<tag><i>` (i = the tune note it is sung on), a line break every
 * `perLine` syllables. Never real song words.
 */
function numbered(tag: string, n: number, perLine = 8): string {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0 && i % perLine === 0) out.push('/');
    out.push(`${tag}${i}`);
  }
  return out.join(' ');
}

/** The song with its chart set to `n` passes of its tune (tests that count passes, whatever the song's repeats). */
function withPasses(s: Song, n: number): Song {
  const { bars } = parseTune(builtInTune(s.id)!, s.chart.beatsPerBar);
  return { ...s, chart: { ...s.chart, totalBeats: n * bars * s.chart.beatsPerBar } };
}

function withLyrics(s: Song, lyrics: SongLyrics): Song {
  return { ...s, lyrics };
}

/** Fixture words for a built-in song: one numbered verse per tag, each fitting the tune exactly. */
function fixture(s: Song, tags: string[], perLine = 8): Song {
  return withLyrics(s, { credit: 'Words: Test Fixture (1850)', verses: tags.map((t) => numbered(t, noteCount(s), perLine)) });
}

/** The singer track's note starts, as tuneNotes sings them (one run of the chart, without the loop-back pickup). */
function singerStarts(s: Song): number[] {
  const { pickupBeats } = parseTune(builtInTune(s.id)!, s.chart.beatsPerBar);
  const notes = s.backingTracks!.find((t) => t.role === 'singer')!.notes;
  return notes.map((n) => n.startBeat).filter((b) => b < s.chart.totalBeats - pickupBeats - 1e-9);
}

describe('lyrics: the tokenizer', () => {
  it("splits words into syllables on '-', one unit per note, punctuation on its syllable", () => {
    const u = tokenizeVerse('Tom-te-gub-bar, slå i glas-en!');
    expect(u.map((x) => x.text)).toEqual(['Tom', 'te', 'gub', 'bar,', 'slå', 'i', 'glas', 'en!']);
    expect(u.map((x) => x.wordEnd)).toEqual([false, false, false, true, true, true, false, true]);
    expect(u.every((x) => !x.hold && x.line === 0)).toBe(true);
  });

  it("'_' holds the syllable before over the next note, as a token or inside a word", () => {
    const u = tokenizeVerse('Glo-_-ri-a sing _ _ on');
    expect(u.map((x) => (x.hold ? '_' : x.text))).toEqual(['Glo', '_', 'ri', 'a', 'sing', '_', '_', 'on']);
    // The word end stays on the syllable, never on a hold.
    expect(u.filter((x) => x.wordEnd).map((x) => x.text)).toEqual(['a', 'sing', 'on']);
    expect(u.filter((x) => x.hold).every((x) => !x.wordEnd && x.text === '')).toBe(true);
  });

  it("'/' on its own starts the next display line", () => {
    const u = tokenizeVerse('one two / three-four / five');
    expect(u.map((x) => `${x.line}:${x.text}`)).toEqual(['0:one', '0:two', '1:three', '1:four', '2:five']);
    expect(lineText([{ text: 'three', wordEnd: false }, { text: 'four,', wordEnd: true }, { text: 'go', wordEnd: true }])).toBe('threefour, go');
  });

  it('refuses what cannot be sung, saying where', () => {
    expect(() => tokenizeVerse('_ la', 'x verse 1')).toThrow(/x verse 1: starts with a hold/);
    expect(() => tokenizeVerse('', 'x verse 2')).toThrow(/x verse 2: no words/);
    expect(() => tokenizeVerse('tom--te')).toThrow(/empty syllable/);
    expect(() => tokenizeVerse('-ing')).toThrow(/empty syllable/);
    expect(() => tokenizeVerse('/ la')).toThrow(/empty line/);
    expect(() => tokenizeVerse('la / / la')).toThrow(/empty line/);
    expect(() => tokenizeVerse('la /')).toThrow(/ends with a line break/);
    expect(() => tokenizeVerse('la/la')).toThrow(/on its own/);
    expect(() => tokenizeVerse('la_ la')).toThrow(/own part/);
  });
});

describe('lyrics: alignment with the tune', () => {
  const lucia = song('jul-sankta-lucia');
  const tune = builtInTune(lucia.id)!;
  const n = noteCount(lucia);

  it('accepts a verse with exactly one syllable or hold per note (a tie is one note)', () => {
    expect(checkLyrics(lucia.id, { credit: 'Words: X (1900)', verses: [numbered('a', n)] }, tune, 3)).toEqual([]);
    // Holds count as notes: n − 2 syllables and 2 holds fit too.
    const held = `${numbered('a', n - 2)} _ _`;
    expect(checkLyrics(lucia.id, { credit: 'Words: X (1900)', verses: [held] }, tune, 3)).toEqual([]);
    // Ties are one note: Silent Night's tied last C is one syllable.
    const sn = song('carol-silent-night');
    const tied = parseTune(builtInTune(sn.id)!, 3).notes;
    expect(tied[tied.length - 1].beats).toBe(6);
  });

  it('says which song and verse is out, and by how many', () => {
    const lyrics: SongLyrics = { credit: 'Words: X (1900)', verses: [numbered('a', n), numbered('b', n - 1), numbered('c', n + 2)] };
    expect(checkLyrics(lucia.id, lyrics, tune, 3)).toEqual([
      `jul-sankta-lucia verse 2: ${n - 1} syllables and holds for ${n} notes (1 too few)`,
      `jul-sankta-lucia verse 3: ${n + 2} syllables and holds for ${n} notes (2 too many)`,
    ]);
    expect(() => assertLyrics(lucia.id, lyrics, tune, 3)).toThrow(/verse 2: .*\(1 too few\)\njul-sankta-lucia verse 3: .*\(2 too many\)/);
    expect(() => lyricLayout(withLyrics(lucia, lyrics))).toThrow(/jul-sankta-lucia verse 2/);
    expect(safeLyricLayout(withLyrics(lucia, lyrics))).toBeNull();
  });

  it('wants a credit and at least one verse, and passes on tokenizer errors with the verse', () => {
    expect(checkLyrics(lucia.id, { credit: ' ', verses: [numbered('a', n)] }, tune, 3)).toEqual(['jul-sankta-lucia: no credit for the words']);
    expect(checkLyrics(lucia.id, { credit: 'Words: X', verses: [] }, tune, 3)).toEqual(['jul-sankta-lucia: no verses']);
    expect(checkLyrics(lucia.id, { credit: 'Words: X', verses: [`_ ${numbered('a', n - 1)}`] }, tune, 3))
      .toEqual(['jul-sankta-lucia verse 1: starts with a hold \'_\' (a verse starts on a syllable)']);
  });

  it('lays a verse out bar by bar, to find where it goes out of step', () => {
    const t: HummedTune = { pickup: 'G4', bars: 'C5 D5 E5 C5 | G5:4' };
    expect(verseByBar('Up-on the house-top _ reins', t, 4)).toEqual(['pickup: Up', 'bar 1: on the house top', 'bar 2: _', 'extra: reins']);
    expect(verseByBar('Up-on the', t, 4)).toEqual(['pickup: Up', 'bar 1: on the · ·', 'bar 2: ·']);
  });

  it('lists a syllable on a note that is never sung (inside the pickup window at the pass end)', () => {
    const t: HummedTune = { pickup: 'G4', bars: 'C4 C4 C4 C4 | C4 C4 C4 D4' };
    expect(droppedSyllables({ credit: 'x', verses: ['p a b c d e f g h'] }, t, 4)).toEqual(["verse 1 note 8 'h'"]);
    // A hold there is harmless.
    expect(droppedSyllables({ credit: 'x', verses: ['p a b c d e f g _'] }, t, 4)).toEqual([]);
    // None of the built-in tunes has such a note today.
    for (const s of BUILT_IN) {
      const verse = numbered('a', noteCount(s));
      expect(droppedSyllables({ credit: 'x', verses: [verse] }, builtInTune(s.id)!, s.chart.beatsPerBar), s.id).toEqual([]);
    }
  });
});

describe('lyrics: the timeline', () => {
  it('a song without a pickup: one syllable per tune note, on the tune\'s beats, verse = pass % verses', () => {
    const staffan = fixture(withPasses(song('jul-staffan'), 3), ['a', 'b']); // 3 passes, 2 verses
    const tl = lyricTimeline(staffan);
    const n = noteCount(staffan);
    expect(tl).toHaveLength(3 * n);
    expect(tl.map((s) => s.startBeat)).toEqual(singerStarts(staffan));
    expect(tl[0]).toMatchObject({ verse: 0, line: 0, text: 'a0', startBeat: 0 });
    const pass = staffan.chart.totalBeats / 3;
    expect(tl[n]).toMatchObject({ verse: 1, text: 'b0', startBeat: pass });
    expect(tl[2 * n]).toMatchObject({ verse: 0, text: 'a0', startBeat: 2 * pass }); // back to verse 1
    expect(tl.every((s) => s.wordEnd)).toBe(true);
    expect(tl[8].line).toBe(1);
  });

  it('a pickup song: verse 1 starts in the count-in (negative beats), every later verse at the end of the pass before', () => {
    const weWish = fixture(withPasses(song('carol-we-wish'), 3), ['a', 'b', 'c']); // pickup of 1 beat, 3 passes of 24 beats
    const tl = lyricTimeline(weWish);
    expect(tl.map((s) => s.startBeat)).toEqual(singerStarts(weWish));
    const first = (tag: string) => tl.find((s) => s.text === `${tag}0`)!;
    expect(first('a').startBeat).toBe(-1);
    expect(first('b').startBeat).toBe(23);
    expect(first('c').startBeat).toBe(47);
    expect(first('b').verse).toBe(1);
    // O Christmas Tree: a half-beat pickup; the last held note is shortened before the next pickup.
    const tree = fixture(song('carol-christmas-tree'), ['a']);
    const t2 = lyricTimeline(tree, { loops: 2 });
    expect(t2[0]).toMatchObject({ text: 'a0', startBeat: -0.5, beats: 0.5 });
    const last = t2[noteCount(tree) - 1];
    expect(last.startBeat + last.beats).toBe(47.5);
    expect(t2[noteCount(tree)]).toMatchObject({ text: 'a0', startBeat: 47.5 });
  });

  it("a hold lengthens its syllable through the held note; the held note gets no syllable of its own", () => {
    const s = withPasses(song('jul-nu-tandas'), 2);
    const n = noteCount(s);
    const verse = `a0 a1 _ ${numbered('b', n - 3)}`;
    const tl = lyricTimeline(withLyrics(s, { credit: 'Words: X', verses: [verse] }));
    const notes = s.backingTracks![0].notes;
    expect(tl[1]).toMatchObject({ text: 'a1', startBeat: notes[1].startBeat });
    expect(tl[1].beats).toBe(notes[2].startBeat + notes[2].beats - notes[1].startBeat);
    expect(tl[2]).toMatchObject({ text: 'b0', startBeat: notes[3].startBeat });
    expect(tl).toHaveLength(2 * (n - 1)); // two passes, one note held
  });

  it("practice's loops carry on through the verses", () => {
    const staffan = fixture(withPasses(song('jul-staffan'), 3), ['a', 'b']);
    const tl = lyricTimeline(staffan, { loops: 2 });
    const n = noteCount(staffan);
    // Loop 2 starts with pass 4 overall: verse 2 (4th pass → index 3 → 3 % 2 = 1).
    expect(tl[3 * n]).toMatchObject({ verse: 1, text: 'b0', startBeat: staffan.chart.totalBeats });
  });

  it('can re-time the syllables (e.g. swing) and has no words for a song without them', () => {
    const s = fixture(song('jul-staffan'), ['a']);
    const plain = lyricTimeline(s);
    const shifted = lyricTimeline(s, { beatMap: (b) => b + 0.25 });
    expect(shifted.map((x) => x.startBeat)).toEqual(plain.map((x) => x.startBeat + 0.25));
    expect(lyricTimeline({ ...s, lyrics: undefined })).toEqual([]);
    expect(lyricLayout({ ...s, id: 'prog-pop-axis' })).toBeNull(); // no built-in tune
  });
});

describe('lyrics: the karaoke line', () => {
  const weWish = fixture(withPasses(song('carol-we-wish'), 3), ['a', 'b', 'c'], 8);
  const layout = lyricLayout(weWish)!;
  const text = (v: ReturnType<typeof karaokeAt>) => v.line.map((s) => `${s.text}${s.state === 'now' ? '*' : s.state === 'sung' ? '+' : ''}`).join(' ');
  const tl = lyricTimeline(weWish, { loops: 2 });

  it('before Start: the first line, nothing highlighted, the next line below', () => {
    const v = karaokeAt(layout, null);
    expect(v).toMatchObject({ verse: 1, verses: 3, next: 'a8 a9 a10 a11 a12 a13 a14 a15' });
    expect(text(v)).toBe('a0 a1 a2 a3 a4 a5 a6 a7');
  });

  it('the syllable sounding is highlighted, the ones before it sung (the pickup in the count-in)', () => {
    expect(text(karaokeAt(layout, -3))).toBe('a0 a1 a2 a3 a4 a5 a6 a7'); // count-in, before the pickup
    expect(text(karaokeAt(layout, -0.5))).toBe('a0* a1 a2 a3 a4 a5 a6 a7');
    const s3 = tl.find((s) => s.text === 'a3')!;
    expect(text(karaokeAt(layout, s3.startBeat + 0.01))).toBe('a0+ a1+ a2+ a3* a4 a5 a6 a7');
  });

  it("a finished line gives way to the next; a finished verse to the next verse's first line", () => {
    const a7 = tl.find((s) => s.text === 'a7')!;
    const a8 = tl.find((s) => s.text === 'a8')!;
    if (a8.startBeat > a7.startBeat + a7.beats) {
      const v = karaokeAt(layout, a7.startBeat + a7.beats + 0.001);
      expect(text(v)).toMatch(/^a8 a9/);
    }
    // The last syllable of verse 1 ends at beat 23 (C5 for 2 beats), then verse 2's pickup.
    const lastA = tl.filter((s) => s.verse === 0 && s.startBeat < 23).pop()!;
    expect(text(karaokeAt(layout, lastA.startBeat + 0.1))).toMatch(/\*$/);
    const v2 = karaokeAt(layout, 23.5);
    expect(v2.verse).toBe(2);
    expect(text(v2)).toMatch(/^b0\* b1 /);
    // Between: in the rest at the end of the last line the next verse's first line shows, nothing lit.
    const staffan = fixture(withPasses(song('jul-staffan'), 3), ['a', 'b']);
    const sl = lyricLayout(staffan)!;
    const st = lyricTimeline(staffan);
    const endA = st.filter((s) => s.verse === 0)[noteCount(staffan) - 1];
    if (endA.startBeat + endA.beats < sl.passBeats - 1e-6) {
      const between = karaokeAt(sl, endA.startBeat + endA.beats + 0.001);
      expect(between.verse).toBe(2);
      expect(between.line.every((s) => s.state === 'todo')).toBe(true);
      expect(between.line[0].text).toBe('b0');
    }
  });

  it('counts the verse on through loops: the 2nd time round continues with the next verse', () => {
    const chart = weWish.chart.totalBeats; // 3 passes = 3 verses
    expect(karaokeAt(layout, chart + 0.1).verse).toBe(1); // 4th pass overall: back to verse 1
    const staffan = fixture(withPasses(song('jul-staffan'), 3), ['a', 'b']); // 3 passes, 2 verses
    const sl = lyricLayout(staffan)!;
    expect(karaokeAt(sl, staffan.chart.totalBeats + 0.01).verse).toBe(2);
    expect(karaokeAt(sl, staffan.chart.totalBeats + 0.01).line[0]).toMatchObject({ text: 'b0', state: 'now' });
    expect(passAt(sl, staffan.chart.totalBeats)).toBe(3);
    expect(passAt(layout, -1)).toBe(0);
    expect(passAt(layout, 23)).toBe(1); // a pickup belongs to the pass it leads into
  });

  it('in rests: mid-line the sung part stays; after a line the next line; after a verse the next verse (a test tune)', () => {
    const tune: HummedTune = { pickup: '', bars: 'C4 r D4 E4 | F4 G4 A4 r' };
    const base = song('jul-staffan');
    const s: Song = {
      ...base, id: 'test-rests', backingTracks: undefined,
      chart: { ...base.chart, beatsPerBar: 4, totalBeats: 16 }, // two passes
      lyrics: { credit: 'Words: Test', verses: ['a0 a1-a2 / a3 a4 a5', 'b0 b1 b2 / b3 b4 b5'] },
    };
    const l = lyricLayout(s, { tune })!;
    const at = (beat: number) => {
      const v = karaokeAt(l, beat);
      return `${v.verse}: ${text(v)} | ${v.next}`;
    };
    expect(at(0.5)).toBe('1: a0* a1 a2 | a3 a4 a5');
    expect(at(1.5)).toBe('1: a0+ a1 a2 | a3 a4 a5'); // the rest inside the line
    expect(at(3.5)).toBe('1: a0+ a1+ a2* | a3 a4 a5');
    expect(at(4)).toBe('1: a3* a4 a5 | b0 b1 b2');
    expect(at(7.5)).toBe('2: b0 b1 b2 | b3 b4 b5'); // the verse is done: the next verse's first line, nothing lit
    expect(at(8)).toBe('2: b0* b1 b2 | b3 b4 b5');
    expect(at(15.5)).toBe('1: a0 a1 a2 | a3 a4 a5'); // loops round to verse 1
    expect(karaokeAt(l, 0.5).line.map((x) => x.wordEnd)).toEqual([true, false, true]);
  });

  it('gives each line a key that changes with the line', () => {
    const keys = new Set(tl.slice(0, 40).map((s) => karaokeAt(layout, s.startBeat + 0.01).lineKey));
    expect(keys.size).toBeGreaterThanOrEqual(4);
  });
});

describe('lyrics: the words of the built-in songs', () => {
  const withWords = BUILT_IN.filter((s) => s.lyrics);

  /** Every check a song's words must pass. */
  function wordProblems(s: Song): string[] {
    const tune = builtInTune(s.id);
    if (!tune) return [`${s.id}: words but no tune`];
    const lyrics = s.lyrics!;
    const out = checkLyrics(s.id, lyrics, tune, s.chart.beatsPerBar);
    if (!/^Words:/.test(lyrics.credit)) out.push(`${s.id}: the credit should start "Words:" (it is "${lyrics.credit}")`);
    lyrics.verses.forEach((v, i) => {
      if (/^\s*_/.test(v)) out.push(`${s.id} verse ${i + 1}: starts with '_'`);
    });
    out.push(...droppedSyllables(lyrics, tune, s.chart.beatsPerBar).map((d) => `${s.id}: ${d} is never sung`));
    if (out.length === 0) {
      // The first syllable of each verse is on the first note (the pickup when there is one).
      const layout = lyricLayout(s)!;
      const firstNote = Math.min(...s.backingTracks!.find((t) => t.role === 'singer')!.notes.map((n) => n.startBeat));
      layout.verses.forEach((syls, i) => {
        if (Math.abs(syls[0].offset - firstNote) > 1e-9) out.push(`${s.id} verse ${i + 1}: the first syllable is not on the first note`);
      });
    }
    return out;
  }

  it('every set of words belongs to a shipped song with a tune', () => {
    for (const id of Object.keys(CAROL_LYRICS)) expect(CHRISTMAS_SONGS.some((s) => s.id === id), id).toBe(true);
    for (const id of Object.keys(JULSANG_LYRICS)) expect(SWEDISH_CHRISTMAS_SONGS.some((s) => s.id === id), id).toBe(true);
    for (const s of BUILT_IN) expect(s.lyrics, s.id).toBe(CAROL_LYRICS[s.id] ?? JULSANG_LYRICS[s.id]);
  });

  it('every verse of every song with words fits its tune exactly, starts on the first note, with a credit', () => {
    for (const s of withWords) expect(wordProblems(s), s.id).toEqual([]);
  });

  it('the checks catch bad words (fixtures)', () => {
    const lucia = song('jul-sankta-lucia');
    const n = noteCount(lucia);
    expect(wordProblems(fixture(lucia, ['a', 'b', 'c']))).toEqual([]);
    expect(wordProblems(withLyrics(lucia, { credit: 'Words: X', verses: [numbered('a', n - 1)] }))[0]).toMatch(/verse 1: .* \(1 too few\)/);
    expect(wordProblems(withLyrics(lucia, { credit: 'Elmblad', verses: [numbered('a', n)] }))).toEqual([
      'jul-sankta-lucia: the credit should start "Words:" (it is "Elmblad")',
    ]);
    expect(wordProblems(withLyrics(lucia, { credit: 'Words: X', verses: [`_ ${numbered('a', n - 1)}`] })).join('\n')).toMatch(/starts with/);
    // Pickup songs too: the first syllable is the pickup's.
    for (const id of ['carol-we-wish', 'carol-christmas-tree', 'jul-nu-tandas', 'jul-hosianna']) {
      expect(wordProblems(fixture(song(id), ['a', 'b'])), id).toEqual([]);
    }
  });

  it('a layout knows its passes and pickup', () => {
    const l: LyricLayout = lyricLayout(fixture(song('jul-hosianna'), ['a']))!;
    expect(l).toMatchObject({ songId: 'jul-hosianna', passesPerChart: 1, pickupBeats: 1, passBeats: 128 });
    expect(l.lineCounts[0]).toBeGreaterThan(1);
  });
});

describe('lyrics: each song with words (the checked texts)', () => {
  /** Every built-in song with a tune, and how many verses its words have (Nov 2026). */
  const VERSES: Record<string, number> = {
    'carol-jingle-bells': 4, // each with the chorus; 1 pass (4 would be ~4.6 min), verses 2–4 on the loop
    'carol-silent-night': 3,
    'carol-we-wish': 5,
    'carol-deck-halls': 3,
    'carol-christmas-tree': 5,
    'carol-housetop': 6,
    'carol-jolly-old': 3,
    'jul-nu-tandas': 4,
    'jul-hej-tomtegubbar': 1,
    'jul-nu-ar-det-jul-igen': 1,
    'jul-raven-raskar': 4,
    'jul-staffan': 4,
    'jul-sankta-lucia': 4,
    'jul-glans-over-sjo': 4,
    'jul-tomtarnas-julnatt': 8,
    'jul-jul-stralande-jul': 2,
    'jul-hosianna': 1,
  };
  const passBeats = (s: Song): number => parseTune(builtInTune(s.id)!, s.chart.beatsPerBar).bars * s.chart.beatsPerBar;
  const minutes = (s: Song, passes: number): number => (passes * passBeats(s)) / s.chart.bpm;

  it('every built-in song with a tune has its words, all their verses', () => {
    expect(BUILT_IN.filter((s) => builtInTune(s.id)).map((s) => s.id).sort()).toEqual(Object.keys(VERSES).sort());
    for (const [id, n] of Object.entries(VERSES)) expect(song(id).lyrics?.verses.length, id).toBe(n);
  });

  for (const id of Object.keys(VERSES)) {
    it(`${id}: every verse fits the tune note for note, starts on a syllable, and the words have a credit`, () => {
      const s = song(id);
      const lyrics = s.lyrics!;
      const tune = builtInTune(id)!;
      const n = noteCount(s);
      expect(lyrics.credit).toMatch(/^Words: \S/);
      expect(checkLyrics(id, lyrics, tune, s.chart.beatsPerBar)).toEqual([]);
      expect(droppedSyllables(lyrics, tune, s.chart.beatsPerBar)).toEqual([]);
      lyrics.verses.forEach((v, i) => {
        const units = tokenizeVerse(v, `${id} verse ${i + 1}`);
        expect(units, `${id} verse ${i + 1}`).toHaveLength(n);
        expect(units[0].hold, `${id} verse ${i + 1}`).toBe(false);
        expect(v.trim().startsWith('_'), `${id} verse ${i + 1}`).toBe(false);
        // Every display line has a syllable to show.
        const lines = new Set(units.map((u) => u.line));
        for (const l of lines) expect(units.some((u) => u.line === l && !u.hold), `${id} verse ${i + 1} line ${l + 1}`).toBe(true);
      });
      // Pass p sings verse p % verses, from its first syllable, over the whole chart.
      const tl = lyricTimeline(s);
      const passes = s.chart.totalBeats / passBeats(s);
      let at = 0;
      for (let p = 0; p < passes; p++) {
        const v = p % lyrics.verses.length;
        expect(tl[at], `${id} pass ${p + 1}`).toMatchObject({ verse: v, line: 0, text: tokenizeVerse(lyrics.verses[v])[0].text });
        at += syllableCount(tokenizeVerse(lyrics.verses[v]));
      }
      expect(tl).toHaveLength(at);
    });
  }

  it("repeats: one pass per verse, unless that would run over about 4 minutes (the rest of the verses come on the practice loop)", () => {
    for (const id of Object.keys(VERSES)) {
      const s = song(id);
      const verses = s.lyrics!.verses.length;
      const passes = s.chart.totalBeats / passBeats(s);
      if (minutes(s, verses) <= 4) expect(passes, id).toBe(verses);
      else expect(passes < verses && minutes(s, passes) <= 4, id).toBe(true);
    }
    // Gläns över sjö och strand: 4 verses would be about 5.5 minutes, so 2 passes and the loop sings on.
    expect(song('jul-glans-over-sjo').chart.totalBeats / passBeats(song('jul-glans-over-sjo'))).toBe(2);
  });

  it('Sankta Lucia is Elmblad\'s older text, verse after verse through the passes and on round the loop', () => {
    const lucia = song('jul-sankta-lucia');
    expect(lucia.lyrics!.credit).toMatch(/Sigrid Elmblad/);
    expect(lucia.lyrics!.verses.join(' ')).not.toMatch(/tunga fjät/); // not Rosén's text (in copyright)
    const layout = lyricLayout(lucia)!;
    const firstLine = (beat: number) => lineText(karaokeAt(layout, beat).line);
    expect(firstLine(0.1)).toBe('Sankta Lucia, ljusklara hägring,');
    const pass = layout.passBeats;
    expect(layout.passesPerChart).toBe(4);
    expect([1, 2, 3].map((p) => firstLine(p * pass + 0.1))).toEqual([
      'Kom i din vita skrud, huld med din maning.',
      'Trollsejd och mörkermakt ljust du betvingar,',
      'Stjärnor som leda oss vägen att finna,',
    ]);
    expect(karaokeAt(layout, 4 * pass + 0.1).verse).toBe(1); // the loop starts over with verse 1
    expect(karaokeAt(layout, 2 * pass + 0.1).line[0]).toMatchObject({ text: 'Troll', state: 'now' });
  });

  it('Jingle Bells has all four of Pierpont\'s verses, each with the chorus; verses 2–4 come on the loop', () => {
    const jb = song('carol-jingle-bells');
    const layout = lyricLayout(jb)!;
    expect(layout.passesPerChart).toBe(1); // 4 passes would be about 4.6 minutes
    const pass = layout.passBeats;
    const firstLine = (beat: number) => lineText(karaokeAt(layout, beat).line);
    expect([0, 1, 2, 3].map((p) => [karaokeAt(layout, p * pass + 0.1).verse, firstLine(p * pass + 0.1)])).toEqual([
      [1, "Dashing through the snow, in a one horse open sleigh,"],
      [2, "A‿day or two ago, I thought I'd take a ride;"],
      [3, 'A‿day or two ago, The story I must tell'],
      [4, "Now the ground is white, Go it while you're young;"],
    ]);
    // Every verse ends with the same chorus, on the same notes.
    const chorus = (v: string) => tokenizeVerse(v).slice(-52).map((u) => u.text).join(' ');
    const verses = jb.lyrics!.verses;
    for (const v of verses.slice(1)) expect(chorus(v)).toBe(chorus(verses[0]));
    expect(verses.join(' ')).toMatch(/Miss Fan-ny Bright.*sto-ry I must tell.*crack! you'll take the lead/s);
  });

  it("Staffan verses 2–3 are sv.wikisource's anonymous wording; Gläns verse 3 holds the stressed syllable of 'fängsel'", () => {
    const staffan = song('jul-staffan').lyrics!.verses;
    expect(staffan[1]).toMatch(/^Nu är eld i var-je spis\. .* Med ju-le-gröt och ju-le-gris\./);
    expect(staffan[2]).toMatch(/^Nu är frid i var-je hus\. .* Med ju-le-gran och ju-le-ljus\./);
    expect(staffan.join(' ')).not.toMatch(/u-ti var|Båd'|fröjd/); // not Brodin's (1898–1986) wording
    const glans3 = tokenizeVerse(song('jul-glans-over-sjo').lyrics!.verses[2]);
    const at = glans3.findIndex((u) => u.text === 'fäng');
    expect(glans3.slice(at, at + 3).map((u) => (u.hold ? '_' : u.text))).toEqual(['fäng', '_', 'sel']);
  });

  it('an undertie (‿) joins two syllables on one note and shows as one', () => {
    const staffan = song('jul-staffan');
    const v4 = tokenizeVerse(staffan.lyrics!.verses[3]);
    expect(v4.slice(0, 5).map((u) => u.text)).toEqual(['Finns', 'det‿en', 'kvin', 'na‿i', 'det']);
  });
});
