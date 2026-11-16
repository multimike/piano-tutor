/**
 * Regression tests for course copy: the words a beginner reads must match what the app checks and plays.
 * Each block pins one fixed review finding.
 */
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../registry';
import { PlayChecker, type PlayInput } from '../playCheck';
import { CHRISTMAS_SONGS } from '../../core/carols';
import { chordSymbol, parseNoteName } from '../../core/theory';
import type { Lesson, PlayStep, ReadStep, RecapCard, Step } from '../types';

function lesson(id: string): Lesson {
  const ref = CATALOG.findLesson(id);
  if (!ref) throw new Error(`no lesson ${id}`);
  return ref.lesson;
}

function step<K extends Step['kind']>(l: Lesson, id: string, kind: K): Extract<Step, { kind: K }> {
  const s = l.steps.find((x) => x.id === id);
  if (!s || s.kind !== kind) throw new Error(`${l.id}: no ${kind} step ${id}`);
  return s as Extract<Step, { kind: K }>;
}

function card(l: Lesson, id: string): RecapCard {
  const c = l.recap.find((x) => x.id === id);
  if (!c) throw new Error(`${l.id}: no recap card ${id}`);
  return c;
}

/** Every piece of text in a lesson's steps (not its recap). */
function stepText(l: Lesson): string {
  return l.steps
    .flatMap((s) => {
      if (s.kind === 'read') return s.text;
      if (s.kind === 'play') return [s.play.prompt, ...(s.play.hints ?? [])];
      if (s.kind === 'quiz') return s.quiz.type === 'fixed' ? [s.quiz.spec.question] : [];
      return [s.text];
    })
    .join('\n');
}

function recapText(l: Lesson): string {
  return l.recap
    .flatMap((c) => (c.kind === 'quiz' ? [c.quiz.question, c.quiz.explain] : c.kind === 'play' ? [c.play.prompt] : []))
    .join('\n');
}

describe('First Steps: A minor', () => {
  const l = lesson('fs-f-g-am');
  it('never says A minor is the C shape one white key lower (that is B D F)', () => {
    const text = `${step(l, 'r3', 'read').text.join(' ')} ${(step(l, 'p3', 'play').play.hints ?? []).join(' ')}`;
    expect(text).not.toMatch(/one white key lower/i);
    expect(text).toMatch(/two white keys below C|move G up/i);
  });
});

describe('First Steps: terms used by recap cards are taught in the lesson', () => {
  it('fs-steady-beat explains 4/4 before its recap asks about it', () => {
    const l = lesson('fs-steady-beat');
    expect(recapText(l)).toMatch(/4\/4/);
    expect(stepText(l)).toMatch(/4\/4/);
  });

  it('fs-first-play-along explains the home chord before its recap asks about it', () => {
    const l = lesson('fs-first-play-along');
    expect(recapText(l)).toMatch(/home/i);
    expect((step(l, 'r1', 'read') as ReadStep).text.join(' ')).toMatch(/C is the home chord/);
    // "key" means a piano key in First Steps; the recap must not lean on "the key of C".
    expect(recapText(l)).not.toMatch(/key of/i);
  });
});

describe('Boogie-Woogie: the shuffle drill', () => {
  const p1 = step(lesson('bw-shuffle-lh'), 'p1', 'play') as PlayStep;

  it('lists the dyads in the same order as the target', () => {
    const t = p1.play.target;
    if (t.kind !== 'sequence') throw new Error('expected a sequence');
    const fromTarget = t.items.map((it) => ('notes' in it ? it.notes.map((n) => n.replace(/\d+$/, '')).join('+') : '?'));
    const fromPrompt = [...p1.play.prompt.matchAll(/\b([A-G])\+([A-G])\b/g)].map((m) => `${m[1]}+${m[2]}`);
    expect(fromPrompt).toEqual(fromTarget);
  });

  it('accepts playing exactly what the prompt says, with no misses', () => {
    const c = new PlayChecker(p1.play);
    let t = 0;
    const send = (type: PlayInput['type'], note: string) =>
      c.input({ type, midi: parseNoteName(note), timeMs: (t += 100), source: 'screen' });
    let last = null;
    for (const [lo, hi] of [['C2', 'G2'], ['C2', 'G2'], ['C2', 'A2'], ['C2', 'A2']]) {
      send('on', lo);
      last = send('on', hi);
      send('off', hi);
      send('off', lo);
    }
    expect(last).toMatchObject({ status: 'done', misses: 0 });
  });
});

describe('Colour Chords: open voicing', () => {
  it('counts G as four white keys above C', () => {
    const l = lesson('cc-open-voicing');
    const text = stepText(l);
    expect(text).not.toMatch(/five white keys/i);
    expect(text).toMatch(/four white keys/i);
  });
});

describe('Colour Chords: the add9 card tests hearing', () => {
  it('is not a fixed quiz whose answer never changes', () => {
    const c = card(lesson('cc-add9'), 'hear-add9');
    expect(c.kind).toBe('play');
    if (c.kind !== 'play') return;
    expect(c.play.show).toBe('none');
    expect(c.play.sound).toBeDefined();
  });
});

describe('Rhythm Patterns: Alberti bass', () => {
  it('says why a right-hand pattern is called a bass', () => {
    const text = step(lesson('rp-alberti'), 'r1', 'read').text.join(' ');
    expect(text).toMatch(/left hand usually plays it/);
  });
});

describe('Play by Ear: memory lessons', () => {
  it('ear-memory-chords describes level 1 of the memory game (root notes, subtler not longer)', () => {
    const l = lesson('ear-memory-chords');
    const m1 = step(l, 'm1', 'memory');
    expect(m1.startLevel).toBe(1);
    const text = stepText(l);
    expect(text).not.toMatch(/one more each round/i);
    expect(text).toMatch(/root note/i);
    expect(m1.text).not.toMatch(/four chords/i);
  });

  it.each(['ear-memory-chords', 'ear-memory-songs'])('%s has a recap card that recalls a loop by ear', (id) => {
    const l = lesson(id);
    const byEar = l.recap.filter((c) => c.kind === 'play' && c.play.show === 'none' && c.play.target.kind === 'sequence' && c.play.sound);
    expect(byEar.length).toBeGreaterThan(0);
  });
});

describe('Christmas Carols: the chords named match the charts', () => {
  const chartChords = (songId: string) => {
    const song = CHRISTMAS_SONGS.find((s) => s.id === songId)!;
    return [...new Set(song.chart.events.map((e) => chordSymbol(e.chord, song.chart.key)))].sort();
  };
  const readChords = (l: Lesson) => [...new Set(l.steps.flatMap((s) => (s.kind === 'read' ? (s.chords ?? []) : [])))].sort();

  it('O Christmas Tree names C, G7 and F (bar 9 is C then F)', () => {
    const l = lesson('xm-christmas-tree');
    expect(readChords(l)).toEqual(chartChords('carol-christmas-tree'));
    expect(stepText(l)).toMatch(/three chords: C, G7 .* F/);
  });

  it('Jolly Old Saint Nicholas names D minor (bar 15 is Dm then G7)', () => {
    const l = lesson('xm-jolly-old');
    expect(readChords(l)).toEqual(chartChords('carol-jolly-old'));
    expect(stepText(l)).toMatch(/D minor for 2 counts, then G7 for 2/);
  });

  it('never says the carols have no melody (the app hums the tune)', () => {
    const course = CATALOG.courses.find((c) => c.id === 'christmas-carols')!;
    const all = [course.description, ...course.units.flatMap((u) => u.lessons.map((l) => `${l.summary}\n${stepText(l)}`))].join('\n');
    expect(all).not.toMatch(/no melody|chord chart only|melody isn't included/i);
    expect(all).toMatch(/hum the tune|hum it/);
  });
});
