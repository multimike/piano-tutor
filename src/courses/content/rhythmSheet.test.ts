/**
 * Unit `rp-sheet` ("Pop piano patterns"): the five patterns from the learner's G-major sheets.
 * Pins the lesson shape (one chord first, then the whole loop, both hands last) and checks every claim
 * the copy makes against what the real styles actually play (core/patterns arrange), so the words a
 * beginner reads match the keys that light up. Also checks the three jam tips resolve to what they say.
 * content.test.ts validates the generic rules (charts, timing, wording, drills); this file adds the
 * pattern-specific ones.
 */
import { describe, expect, it } from 'vitest';
import type { Arrangement, ChordChart, NoteEvent, Song } from '../../core/types';
import { SHEET_STYLE_IDS, arrange, drumPatternFor, sheetVoicingApplies } from '../../core/patterns';
import { chordPitchClasses, chordSymbol, noteName, pcName } from '../../core/theory';
import { findSong } from '../../core/curriculum';
import { CATALOG } from '../registry';
import { TECHNIQUE_TIPS } from '../tipsLibrary';
import { chartForSpec } from '../songs';
import { RHYTHM_PATTERNS } from './rhythm-patterns';
import type { Lesson, PracticeStep, ReadStep, RecapCard, Step } from '../types';

const resolve = (id: string): Song | undefined => findSong(id);
const OCTAVE_NAME = /\b[A-G][#b♯♭]?[0-58]\b/;
const EPS = 0.01;

const unit = RHYTHM_PATTERNS.units.find((u) => u.id === 'rp-sheet');
if (!unit) throw new Error('no rp-sheet unit');
const LESSON_STYLE: Record<string, string> = {
  'rp-broken-octave': 'broken-octave',
  'rp-rocking': 'rocking',
  'rp-cascade': 'cascade',
  'rp-ballad-sync': 'ballad-sync',
  'rp-kick-bass': 'kick-bass',
};

function lesson(id: string): Lesson {
  const ref = CATALOG.findLesson(id);
  if (!ref) throw new Error(`no lesson ${id}`);
  return ref.lesson;
}
const practices = (l: Lesson): PracticeStep[] => l.steps.filter((s): s is PracticeStep => s.kind === 'practice');
const read = (l: Lesson): ReadStep => l.steps.find((s): s is ReadStep => s.kind === 'read')!;
const chartOf = (s: PracticeStep): ChordChart => chartForSpec(s.chart, s.styleId, resolve);
const symbols = (c: ChordChart): string[] => c.events.map((e) => chordSymbol(e.chord, c.key, c.mode));

/** Bar 0 of `styleId` on one chord (G) — the lesson's own pr1 chart. */
function oneChordBar(styleId: string): { rh: NoteEvent[]; lh: NoteEvent[]; arr: Arrangement } {
  const pr1 = practices(lesson(`rp-${styleId}`))[0];
  const arr = arrange(chartOf(pr1), styleId);
  const inBar = arr.notes.filter((n) => n.startBeat < arr.chart.beatsPerBar - EPS);
  return { rh: inBar.filter((n) => n.hand === 'R'), lh: inBar.filter((n) => n.hand === 'L'), arr };
}
/** Onsets (sorted, unique) and the notes at each onset. */
function onsets(notes: NoteEvent[]): { beat: number; notes: NoteEvent[] }[] {
  const beats = [...new Set(notes.map((n) => Math.round(n.startBeat * 100) / 100))].sort((a, b) => a - b);
  return beats.map((beat) => ({ beat, notes: notes.filter((n) => Math.abs(n.startBeat - beat) < EPS).sort((a, b) => a.midi - b.midi) }));
}
const letter = (midi: number): string => pcName(midi % 12, 'G');
const name = (midi: number): string => noteName(midi, 'G');

function texts(step: Step): string[] {
  if (step.kind === 'read') return [step.title, ...step.text, ...(step.refs ?? []).map((r) => r.label)];
  if (step.kind === 'practice') return [step.title, step.text];
  return [step.title];
}
function cardTexts(c: RecapCard): string[] {
  return c.kind === 'quiz' ? [c.quiz.question, ...c.quiz.options, c.quiz.explain] : [];
}

describe('rp-sheet: shape', () => {
  it('is the last unit of Rhythm & Accompaniment Patterns, with the five sheet lessons easiest first', () => {
    expect(RHYTHM_PATTERNS.units[RHYTHM_PATTERNS.units.length - 1].id).toBe('rp-sheet');
    expect(unit.title).toBe('Pop piano patterns');
    expect(unit.lessons.map((l) => l.id)).toEqual(['rp-broken-octave', 'rp-rocking', 'rp-cascade', 'rp-ballad-sync', 'rp-kick-bass']);
    expect(unit.lessons.map((l) => LESSON_STYLE[l.id])).toEqual([...SHEET_STYLE_IDS]);
    expect(unit.lessons.map((l) => l.level)).toEqual([1, 2, 2, 2, 2]);
  });

  it('has a check that names all five sheet patterns', () => {
    expect(unit.check?.items).toHaveLength(3);
    for (const item of unit.check?.items ?? []) {
      expect(item.kind).toBe('drill');
      if (item.kind === 'drill' && item.gen.gen === 'style') expect(item.gen.styleIds).toEqual([...SHEET_STYLE_IDS]);
    }
  });

  it.each(Object.entries(LESSON_STYLE))('%s teaches one pattern in small steps: one chord, the loop, both hands', (id, styleId) => {
    const l = lesson(id);
    const pr = practices(l);
    expect(l.steps[0].kind).toBe('read');
    expect(pr.every((s) => s.styleId === styleId)).toBe(true);
    // One chord first: G for the whole chart, on one hand.
    expect(new Set(symbols(chartOf(pr[0])))).toEqual(new Set(['G']));
    expect(pr[0].hands).not.toBe('both');
    expect(pr[0].goal.mode).toBe('wait');
    // Then the whole loop, G – D – Em – C, with one hand at a time …
    for (const s of pr.slice(1)) expect(symbols(chartOf(s)).slice(0, 4)).toEqual(['G', 'D', 'Em', 'C']);
    expect(pr.slice(1, -1).every((s) => s.hands !== 'both' && s.goal.mode === 'wait')).toBe(true);
    expect(pr.slice(1, -1).some((s) => s.hands === 'right')).toBe(true);
    // … and both hands with the band last.
    const last = pr[pr.length - 1];
    expect(last.hands).toBe('both');
    expect(last.goal.mode).toBe('playalong');
    expect(l.steps[l.steps.length - 1].kind).toBe('quiz');
    // Step ids follow the by-kind convention: pr1, pr2, … in order.
    expect(pr.map((s) => s.id)).toEqual(pr.map((_, i) => `pr${i + 1}`));
  });

  it.each(Object.entries(LESSON_STYLE))('%s: hears, drills and remembers its own pattern', (id, styleId) => {
    const l = lesson(id);
    const r1 = read(l);
    expect(r1.chords).toEqual(['G', 'D', 'Em', 'C']);
    expect(r1.sound).toMatchObject({ kind: 'groove', styleId });
    expect(r1.refs?.[0]).toMatchObject({ label: 'Hear the right hand', sound: { kind: 'groove', styleId, hands: 'right' } });
    expect(l.knownIf).toEqual({ styles: [{ styleId, mastery: 0.8 }] });
    const d1 = l.steps.find((s) => s.id === 'd1');
    expect(d1?.kind === 'quiz' && d1.quiz.type === 'drill' && d1.quiz.gen.gen === 'style' ? d1.quiz.gen.styleIds[0] : null).toBe(styleId);
    const drillCard = l.recap.find((c) => c.id === 'style');
    expect(drillCard?.kind === 'drill' && drillCard.gen.gen === 'style' ? drillCard.gen.styleIds[0] : null).toBe(styleId);
    expect(l.recap.some((c) => c.kind === 'quiz' && c.quiz.answer === 0)).toBe(true);
  });

  it('plays the sheets\' own right-hand shapes in every practice step', () => {
    for (const l of unit.lessons) {
      for (const s of practices(l)) {
        expect(sheetVoicingApplies(chartOf(s), s.styleId, { simplify: s.simplify, lhSimple: s.lhSimple }), `${l.id} › ${s.id}`).toBe(true);
      }
    }
  });

  it('never writes octave note names, in any step or recap card', () => {
    for (const l of unit.lessons) {
      const all = [l.title, l.summary, ...l.steps.flatMap(texts), ...l.recap.flatMap(cardTexts)];
      for (const t of all) expect(OCTAVE_NAME.test(t), `${l.id}: "${t}"`).toBe(false);
    }
  });

  it('names its pattern in every fixed recap question, so the card stands alone', () => {
    const names = ['Broken over octaves', 'Rocking 8ths', 'falling cascade', 'Syncopated ballad', 'Kick-drum bass'];
    unit.lessons.forEach((l, i) => {
      const q = l.recap.find((c) => c.kind === 'quiz');
      expect(q?.kind === 'quiz' ? q.quiz.question : '').toContain(names[i]);
    });
  });
});

describe('rp-sheet: the copy matches what the styles play (bar 1 on G)', () => {
  it('broken-octave: low, middle, high, middle twice, over a held octave', () => {
    const { rh, lh } = oneChordBar('broken-octave');
    expect(onsets(rh).map((o) => o.notes.map((n) => name(n.midi)).join('+'))).toEqual(['B3', 'D4', 'G4', 'D4', 'B3', 'D4', 'G4', 'D4']);
    expect(onsets(lh)).toHaveLength(1);
    const [lo, hi] = onsets(lh)[0].notes;
    expect(hi.midi - lo.midi).toBe(12);
    expect(letter(lo.midi)).toBe('G');
    expect(lo.beats).toBeGreaterThan(3.9);
  });

  it('rocking: the top two notes together, then the bottom note, four times; the left hand holds one note', () => {
    const { rh, lh } = oneChordBar('rocking');
    expect(onsets(rh).map((o) => o.notes.map((n) => name(n.midi)).join('+'))).toEqual([
      'D4+G4', 'B3', 'D4+G4', 'B3', 'D4+G4', 'B3', 'D4+G4', 'B3',
    ]);
    expect(lh).toHaveLength(1);
    expect(letter(lh[0].midi)).toBe('G');
    expect(lh[0].beats).toBeGreaterThan(3.9);
  });

  it('cascade: high, middle, low ×3 with the last group two notes; the high note (accented) on 1, the "&" of 2 and 4', () => {
    const { rh, lh } = oneChordBar('cascade');
    const os = onsets(rh);
    expect(os.map((o) => o.notes.map((n) => name(n.midi)).join('+'))).toEqual(['G4', 'D4', 'B3', 'G4', 'D4', 'B3', 'G4', 'D4']);
    const top = Math.max(...rh.map((n) => n.midi));
    expect(os.filter((o) => o.notes[0].midi === top).map((o) => o.beat)).toEqual([0, 1.5, 3]);
    expect(rh.filter((n) => n.velocity >= 72).map((n) => n.startBeat)).toEqual([0, 1.5, 3]);
    expect(lh).toHaveLength(1);
    expect(lh[0].beats).toBeGreaterThan(3.9);
  });

  it('ballad-sync: chords on 1, the "&" of 2 (held through 3) and 4; LH letter, five above, letter higher held to the end', () => {
    const { rh, lh } = oneChordBar('ballad-sync');
    const os = onsets(rh);
    expect(os.map((o) => o.beat)).toEqual([0, 1.5, 3]);
    expect(os.every((o) => o.notes.length === 3)).toBe(true);
    const second = os[1].notes[0];
    expect(second.startBeat + second.beats).toBeGreaterThan(2.9);
    expect(os[0].notes[0].beats).toBeGreaterThan(os[2].notes[0].beats);
    const lo = onsets(lh);
    expect(lo.map((o) => o.beat)).toEqual([0, 0.5, 1]);
    expect(lo.map((o) => name(o.notes[0].midi))).toEqual(['G2', 'D3', 'G3']);
    const held = lo[2].notes[0];
    expect(held.startBeat + held.beats).toBeGreaterThan(3.9);
  });

  it('kick-bass: a chord on every count; the left hand with the kick on 1, the "&" of 3 and the "&" of 4', () => {
    const { rh, lh } = oneChordBar('kick-bass');
    expect(onsets(rh).map((o) => [o.beat, o.notes.length])).toEqual([[0, 3], [1, 3], [2, 3], [3, 3]]);
    const lo = onsets(lh);
    expect(lo.map((o) => o.beat)).toEqual([0, 2.5, 3.5]);
    expect(lo.map((o) => o.beat)).toEqual(drumPatternFor('kick-bass', 4).kick);
    expect(lo.every((o) => o.notes.length === 1 && letter(o.notes[0].midi) === 'G')).toBe(true);
  });

  it('the loop steps light the sheets\' D chord: D, F#, A from the bottom', () => {
    for (const l of unit.lessons) {
      const loop = practices(l).find((s) => s.hands === 'right' && symbols(chartOf(s))[1] === 'D');
      if (!loop) continue;
      const arr = arrange(chartOf(loop), loop.styleId);
      const dBar = arr.notes.filter((n) => n.hand === 'R' && n.startBeat >= 4 - EPS && n.startBeat < 8 - EPS);
      expect([...new Set(dBar.map((n) => n.midi))].sort((a, b) => a - b).map(name), l.id).toEqual(['D4', 'F#4', 'A4']);
    }
  });
});

describe('jam tips', () => {
  const tip = (id: string) => {
    const t = TECHNIQUE_TIPS.find((x) => x.id === id);
    if (!t) throw new Error(`no tip ${id}`);
    return t;
  };
  const jamOf = (id: string): Song => {
    const target = tip(id).action?.target;
    if (target?.to !== 'practice') throw new Error(`${id}: not a practice action`);
    const song = findSong(target.songId);
    if (!song) throw new Error(`${id}: ${target.songId} does not resolve`);
    return song;
  };
  const loop = (s: Song): string[] => symbols(s.chart).slice(0, 4);

  it('jam-any-loop opens the default jam on the chords it requires', () => {
    const song = jamOf('jam-any-loop');
    expect(song.id).toBe('jam-pop-axis--G--broken-octave');
    expect(loop(song)).toEqual(tip('jam-any-loop').requires?.chords);
  });

  it('sheet-new-chords puts Broken over octaves on E minor, D, C, D', () => {
    const song = jamOf('sheet-new-chords');
    expect(song.defaultStyleId).toBe('broken-octave');
    expect(loop(song)).toEqual(['Em', 'D', 'C', 'D']);
    expect(tip('sheet-new-chords').requires?.styles?.[0].styleId).toBe('broken-octave');
  });

  it('sheet-new-key takes Rocking 8ths to D: D, A, B minor, G, with C# the one new black key', () => {
    const song = jamOf('sheet-new-key');
    expect(song.defaultStyleId).toBe('rocking');
    expect(loop(song)).toEqual(['D', 'A', 'Bm', 'G']);
    const black = new Set(song.chart.events.flatMap((e) => chordPitchClasses(e.chord)).filter((p) => [1, 3, 6, 8, 10].includes(p)));
    // F# is already in the D chord of the sheets; C# (in A) is the new one.
    expect([...black].sort((a, b) => a - b)).toEqual([1, 6]);
    expect(tip('sheet-new-key').requires?.styles?.[0].styleId).toBe('rocking');
  });
});
