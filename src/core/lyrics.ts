/**
 * The words of the built-in carols and Swedish Christmas songs, as Practice's karaoke line.
 *
 * Copyright rule: only public-domain texts — traditional, or every author / translator died in 1955 or
 * earlier — in the author's own words (modern spelling allowed). The texts live in
 * core/lyrics/carolLyrics.ts and core/lyrics/julsangerLyrics.ts, keyed by song id; carols.ts and
 * julsanger.ts put them on the Song (`Song.lyrics`). A song without words keeps its hummed tune.
 *
 * Encoding (SongLyrics.verses, one verse per pass of the tune): tokens separated by whitespace —
 *   tom-te-gub-bar   one word, one syllable per tune note ('-' joins the syllables)
 *   _                the syllable before is held over the next note too (melisma / slur); inside a
 *                    word as one of its parts too: "Glo-_-ri-a" holds "Glo" over two notes
 *   /                a line break (a display line = one sung phrase, about 4–8 bars)
 *   glas-en,         punctuation stays on its syllable
 * The notes are `parseTune(tune, beatsPerBar).notes` in order: the pickup first (sung in the count-in
 * for verse 1, and at the end of the pass before for every later verse), then the bars; a tied note
 * ('~') is ONE note. Syllables + holds must equal the note count exactly (checkLyrics says where not).
 *
 * Timing is tuneNotes' (core/carolTunes): pass p of the chart starts at p × passBeats; its pickup is
 * sung just before, so pass 0's at negative beats (the count-in). A body note inside the pickup window
 * at a pass end is not sung (tuneNotes drops it): its syllable is left out of the timeline, and
 * droppedSyllables lists any such syllable so the tests can refuse it.
 *
 * Verses: pass p sings verse p % verses.length. Practice loops the chart, and the loop count carries
 * on through the verses (session beat B is in global pass floor((B + pickupBeats) / passBeats)), so the
 * second time round the chart continues with the next verse rather than starting again.
 */
import { CAROL_TUNES, parseTune, type HummedTune } from './carolTunes';
import { JULSANG_TUNES } from './julsangerTunes';
import type { Song, SongLyrics } from './types';

export type { SongLyrics } from './types';

const EPS = 1e-9;

// ─── Tokenizer ───────────────────────────────────────────────────────────────

/** One tune note's share of a verse: a syllable, or a hold of the syllable before. */
export interface LyricUnit {
  /** The syllable sung from this note ('' for a hold). */
  text: string;
  /** True for '_': the syllable before carries on over this note. */
  hold: boolean;
  /** The syllable ends a word (a space follows it on screen). Always false for a hold. */
  wordEnd: boolean;
  /** Display line within the verse, 0-based ('/' starts the next one). */
  line: number;
}

/**
 * A verse as one unit per tune note. Throws (with `where` in the message) on an empty verse, a verse
 * or line that starts with a hold, an empty line ('/ /'), or an empty syllable ("tom--te", "-ing").
 */
export function tokenizeVerse(verse: string, where = 'verse'): LyricUnit[] {
  const units: LyricUnit[] = [];
  let line = 0;
  let lineHasUnits = false;
  const tokens = verse.trim().split(/\s+/).filter((t) => t !== '');
  tokens.forEach((tok, i) => {
    if (tok === '/') {
      if (!lineHasUnits) throw new Error(`${where}: an empty line (a '/' ${i === 0 ? 'at the start' : "right after another '/'"})`);
      line++;
      lineHasUnits = false;
      return;
    }
    if (tok.includes('/')) throw new Error(`${where}: "${tok}" — write the line break '/' on its own, between spaces`);
    const parts = tok === '_' ? ['_'] : tok.split('-');
    for (const part of parts) {
      if (part === '') throw new Error(`${where}: "${tok}" has an empty syllable (a '-' at an end or doubled)`);
      if (part === '_') {
        if (units.length === 0) throw new Error(`${where}: starts with a hold '_' (a verse starts on a syllable)`);
        units.push({ text: '', hold: true, wordEnd: false, line });
      } else {
        if (part.includes('_')) throw new Error(`${where}: "${tok}" — a hold '_' is its own part ("Glo-_-ri-a") or token`);
        units.push({ text: part, hold: false, wordEnd: false, line });
      }
      lineHasUnits = true;
    }
    // The word's last syllable (holds after it don't count) ends the word.
    for (let k = units.length - 1; k >= 0; k--) {
      if (!units[k].hold) { units[k].wordEnd = true; break; }
    }
  });
  if (units.length === 0) throw new Error(`${where}: no words`);
  if (!lineHasUnits) throw new Error(`${where}: ends with a line break '/'`);
  return units;
}

/** The syllables (not holds) of a verse. */
export function syllableCount(units: LyricUnit[]): number {
  return units.filter((u) => !u.hold).length;
}

// ─── Tunes and alignment ─────────────────────────────────────────────────────

/** The hummed tune of a built-in carol or Swedish song (undefined for every other song). */
export function builtInTune(songId: string): HummedTune | undefined {
  return CAROL_TUNES[songId] ?? JULSANG_TUNES[songId];
}

/**
 * Everything wrong with a song's words against its tune ([] = nothing), each message naming the song,
 * the verse and the counts: "jul-x verse 2: 47 syllables and holds for 48 notes (1 too few)".
 */
export function checkLyrics(songId: string, lyrics: SongLyrics, tune: HummedTune, beatsPerBar: number): string[] {
  const out: string[] = [];
  if (!lyrics.credit || !lyrics.credit.trim()) out.push(`${songId}: no credit for the words`);
  if (lyrics.verses.length === 0) out.push(`${songId}: no verses`);
  const noteCount = parseTune(tune, beatsPerBar).notes.length;
  lyrics.verses.forEach((v, i) => {
    const where = `${songId} verse ${i + 1}`;
    let units: LyricUnit[];
    try {
      units = tokenizeVerse(v, where);
    } catch (err) {
      out.push(err instanceof Error ? err.message : String(err));
      return;
    }
    if (units.length !== noteCount) {
      const d = units.length - noteCount;
      out.push(`${where}: ${units.length} syllables and holds for ${noteCount} notes (${Math.abs(d)} too ${d < 0 ? 'few' : 'many'})`);
    }
  });
  return out;
}

/** checkLyrics, throwing the problems as one error. */
export function assertLyrics(songId: string, lyrics: SongLyrics, tune: HummedTune, beatsPerBar: number): void {
  const problems = checkLyrics(songId, lyrics, tune, beatsPerBar);
  if (problems.length > 0) throw new Error(problems.join('\n'));
}

/**
 * A verse laid out under its tune, one line per bar ("pickup: Nu", "bar 1: tän-das tu-sen ju-le-"), for
 * finding where a verse goes out of step. Units past the last note are listed as "extra: …".
 */
export function verseByBar(verse: string, tune: HummedTune, beatsPerBar: number): string[] {
  const { notes } = parseTune(tune, beatsPerBar);
  const units = tokenizeVerse(verse);
  const rows = new Map<number, string[]>();
  notes.forEach((n, i) => {
    const u = units[i];
    const list = rows.get(n.bar) ?? [];
    list.push(u === undefined ? '·' : u.hold ? '_' : u.text);
    rows.set(n.bar, list);
  });
  const out = [...rows].map(([bar, list]) => `${bar === 0 ? 'pickup' : `bar ${bar}`}: ${list.join(' ')}`);
  if (units.length > notes.length) out.push(`extra: ${units.slice(notes.length).map((u) => (u.hold ? '_' : u.text)).join(' ')}`);
  return out;
}

// ─── Layout and timeline ─────────────────────────────────────────────────────

/** One syllable placed in time. Beats are song beats on the chart's grid. */
export interface LyricSyllable {
  /** 0-based verse. */
  verse: number;
  /** 0-based display line within the verse. */
  line: number;
  text: string;
  startBeat: number;
  /** Through the end of its last held note (holds included). */
  beats: number;
  wordEnd: boolean;
}

/** A syllable within one pass, its start relative to the pass's first beat (pickup = negative). */
interface PassSyllable {
  line: number;
  text: string;
  offset: number;
  beats: number;
  wordEnd: boolean;
}

/** A song's words laid out on its tune: one template per verse, plus the pass geometry. */
export interface LyricLayout {
  songId: string;
  credit: string;
  /** Per verse: its syllables in order, relative to the start of the pass that sings it. */
  verses: PassSyllable[][];
  /** Per verse: the number of display lines. */
  lineCounts: number[];
  passBeats: number;
  pickupBeats: number;
  /** Passes of the tune in one run of the chart (the song's repeats). */
  passesPerChart: number;
}

/** A note's start and length within one pass, as tuneNotes sings it (null = not sung: in the pickup window). */
function passTiming(tune: HummedTune, beatsPerBar: number): { timing: ({ start: number; beats: number } | null)[]; passBeats: number; pickupBeats: number } {
  const { notes, pickupBeats, bars } = parseTune(tune, beatsPerBar);
  const passBeats = bars * beatsPerBar;
  const hasPickup = notes.some((n) => n.bar === 0);
  const pickupFrom = passBeats - pickupBeats;
  const timing = notes.map((n) => {
    if (n.bar === 0) return { start: n.beat - beatsPerBar, beats: n.beats };
    const start = (n.bar - 1) * beatsPerBar + n.beat;
    if (!hasPickup) return { start, beats: n.beats };
    if (start >= pickupFrom - EPS) return null; // where the next pickup is sung
    return { start, beats: Math.min(n.beats, pickupFrom - start) };
  });
  return { timing, passBeats, pickupBeats: hasPickup ? pickupBeats : 0 };
}

/**
 * The syllables of tune notes that are never sung (they fall in the pickup window at the pass end,
 * which tuneNotes leaves out): "verse 1 note 47 'snö'". Holds there are harmless and not listed.
 */
export function droppedSyllables(lyrics: SongLyrics, tune: HummedTune, beatsPerBar: number): string[] {
  const { timing } = passTiming(tune, beatsPerBar);
  const out: string[] = [];
  lyrics.verses.forEach((v, vi) => {
    let units: LyricUnit[];
    try {
      units = tokenizeVerse(v, `verse ${vi + 1}`);
    } catch {
      return; // checkLyrics reports it
    }
    units.forEach((u, i) => {
      if (!u.hold && i < timing.length && timing[i] === null) out.push(`verse ${vi + 1} note ${i} '${u.text}'`);
    });
  });
  return out;
}

/** A verse placed on one pass of the tune. `beatMap` re-times a beat (e.g. swing); identity by default. */
function verseTemplate(units: LyricUnit[], timing: ReturnType<typeof passTiming>['timing'], beatMap: (b: number) => number): PassSyllable[] {
  const out: PassSyllable[] = [];
  let last: PassSyllable | null = null;
  units.forEach((u, i) => {
    const t = timing[i];
    if (!t) { if (!u.hold) last = null; return; }
    if (u.hold) {
      if (last) last.beats = Math.max(last.beats, beatMap(t.start + t.beats) - last.offset);
      return;
    }
    const offset = beatMap(t.start);
    const syl: PassSyllable = { line: u.line, text: u.text, offset, beats: beatMap(t.start + t.beats) - offset, wordEnd: u.wordEnd };
    out.push(syl);
    last = syl;
  });
  return out;
}

export interface LayoutOptions {
  /** The tune (default: the built-in tune with the song's id). */
  tune?: HummedTune;
  /** Re-times a song beat, e.g. to swing it like the band (default: unchanged). */
  beatMap?: (beat: number) => number;
}

/**
 * The song's words laid out on its tune, or null when it has no words or no tune. Throws when the
 * words don't fit the tune (checkLyrics) or the chart is not whole passes of the tune.
 */
export function lyricLayout(song: Song, opts: LayoutOptions = {}): LyricLayout | null {
  const lyrics = song.lyrics;
  const tune = opts.tune ?? builtInTune(song.id);
  if (!lyrics || !tune || lyrics.verses.length === 0) return null;
  const bpb = song.chart.beatsPerBar;
  assertLyrics(song.id, lyrics, tune, bpb);
  const pt = passTiming(tune, bpb);
  const passes = song.chart.totalBeats / pt.passBeats;
  if (!(pt.passBeats > 0) || Math.abs(passes - Math.round(passes)) > 1e-6 || Math.round(passes) < 1) {
    throw new Error(`${song.id}: the chart (${song.chart.totalBeats} beats) is not whole passes of the tune (${pt.passBeats} beats)`);
  }
  const beatMap = opts.beatMap ?? ((b: number) => b);
  const verses = lyrics.verses.map((v, i) => verseTemplate(tokenizeVerse(v, `${song.id} verse ${i + 1}`), pt.timing, beatMap));
  return {
    songId: song.id,
    credit: lyrics.credit,
    verses,
    lineCounts: verses.map((syls) => (syls.length ? Math.max(...syls.map((s) => s.line)) + 1 : 0)),
    passBeats: pt.passBeats,
    pickupBeats: pt.pickupBeats,
    passesPerChart: Math.round(passes),
  };
}

/** lyricLayout that never throws: words that don't fit are not shown (the tests catch them). */
export function safeLyricLayout(song: Song, opts: LayoutOptions = {}): LyricLayout | null {
  try {
    return lyricLayout(song, opts);
  } catch {
    return null;
  }
}

/** The 0-based verse sung in global pass `pass` (passes count on through practice's loops). */
export function verseOfPass(layout: Pick<LyricLayout, 'verses'>, pass: number): number {
  const n = layout.verses.length;
  return ((pass % n) + n) % n;
}

/** The syllables of global pass `pass`, at absolute session beats. */
export function passSyllables(layout: LyricLayout, pass: number): LyricSyllable[] {
  const verse = verseOfPass(layout, pass);
  const base = pass * layout.passBeats;
  return layout.verses[verse].map((s) => ({ verse, line: s.line, text: s.text, startBeat: base + s.offset, beats: s.beats, wordEnd: s.wordEnd }));
}

/**
 * Every syllable over the song's whole chart (its passes = the song's repeats), in time order: pass p
 * sings verse p % verses; pass 0's pickup is at negative beats, every later pickup at the end of the pass
 * before. `loops` > 1 continues through practice's loops (the verses carry on). [] without words.
 */
export function lyricTimeline(song: Song, opts: LayoutOptions & { loops?: number } = {}): LyricSyllable[] {
  const layout = lyricLayout(song, opts);
  if (!layout) return [];
  const passes = layout.passesPerChart * Math.max(1, Math.floor(opts.loops ?? 1));
  const out: LyricSyllable[] = [];
  for (let p = 0; p < passes; p++) out.push(...passSyllables(layout, p));
  return out;
}

/** The global pass sung at session beat `beat` (its pickup belongs to it). Never below 0. */
export function passAt(layout: Pick<LyricLayout, 'passBeats' | 'pickupBeats'>, beat: number): number {
  return Math.max(0, Math.floor((beat + layout.pickupBeats + EPS) / layout.passBeats));
}

// ─── The karaoke line ────────────────────────────────────────────────────────

export type SyllableState = 'sung' | 'now' | 'todo';

export interface KaraokeSyllable {
  text: string;
  wordEnd: boolean;
  state: SyllableState;
}

/** What the karaoke line shows at a moment. */
export interface KaraokeView {
  /** 1-based verse of the line shown, and how many verses there are. */
  verse: number;
  verses: number;
  /** The line shown (the one being sung, or the one coming up during a rest). */
  line: KaraokeSyllable[];
  /** The next line, as plain text (the next verse's first line after a verse's last). */
  next: string;
  /** Changes when another line is shown (global pass and line), for keys. */
  lineKey: string;
}

/** A line's syllables as text: syllables of a word run together, words spaced. */
export function lineText(syls: { text: string; wordEnd: boolean }[]): string {
  return syls.map((s, i) => s.text + (s.wordEnd && i < syls.length - 1 ? ' ' : '')).join('').trim();
}

function linesOf(layout: LyricLayout, pass: number): LyricSyllable[][] {
  const lines: LyricSyllable[][] = [];
  for (const s of passSyllables(layout, pass)) (lines[s.line] ??= []).push(s);
  return lines.filter((l) => l && l.length > 0);
}

/**
 * The karaoke line at session beat `beat` (practice's beat: negative in the count-in, counting on
 * through loops), or before anything is sung (`beat` null: the first line, nothing highlighted).
 * The syllable sounding is 'now', the ones before it in the line 'sung'. In a rest after a line's last
 * syllable the next line is shown, nothing highlighted yet — after a verse's last line, that is the
 * next verse's first line.
 */
export function karaokeAt(layout: LyricLayout, beat: number | null): KaraokeView {
  let pass = beat === null ? 0 : passAt(layout, beat);
  let lines = linesOf(layout, pass);
  let li = 0;
  let nowIdx = -1; // index in the line of the syllable sounding
  let sungTo = -1; // syllables up to here are sung
  if (beat !== null) {
    // The last syllable of this pass that has started.
    let l = -1;
    let i = -1;
    lines.forEach((line, ln) => line.forEach((s, k) => { if (s.startBeat <= beat + EPS) { l = ln; i = k; } }));
    if (l >= 0) {
      const s = lines[l][i];
      if (beat < s.startBeat + s.beats - EPS) {
        li = l; nowIdx = i; sungTo = i - 1;
      } else if (i < lines[l].length - 1) {
        li = l; sungTo = i; // a rest inside the line
      } else if (l < lines.length - 1) {
        li = l + 1; // the line is done: the next one, nothing highlighted yet
      } else {
        pass += 1; lines = linesOf(layout, pass); li = 0; // the verse is done: the next verse's first line
      }
    }
  }
  const line = lines[li] ?? [];
  const nextLine = li + 1 < lines.length ? lines[li + 1] : linesOf(layout, pass + 1)[0] ?? [];
  return {
    verse: verseOfPass(layout, pass) + 1,
    verses: layout.verses.length,
    line: line.map((s, i) => ({ text: s.text, wordEnd: s.wordEnd, state: i === nowIdx ? 'now' : i <= sungTo ? 'sung' : 'todo' })),
    next: lineText(nextLine),
    lineKey: `${pass}:${li}`,
  };
}
