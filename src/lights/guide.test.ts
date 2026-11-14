import { describe, it, expect } from 'vitest';
import { arrange } from '../core/patterns';
import { chartFromNumerals } from '../core/theory';
import type { Arrangement, GuideFrame, GuideLevel } from '../core/types';
import {
  EMPTY_FRAME,
  GUIDE_LEVELS,
  anchorNotes,
  computeGuide,
  fitFrameToRange,
  fitToRange,
  suggestGuideLevel,
  type GuideInput,
} from './guide';

// I–V–vi–IV in C, 'pulse': LH octave held on beat 1, RH triad on every beat.
//  step 0  (C,  change): L36 L48 R60 R64 R67
//  step 1–3 (C)        : R60 R64 R67
//  step 4  (G,  change): L43 L55 R59 R62 R67
//  step 8  (Am, change): L45 L57 R60 R64 R69
//  step 12 (F,  change): L41 L53 R60 R65 R69
const arr: Arrangement = arrange(chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C' }), 'pulse');

function guide(over: Partial<GuideInput>): GuideFrame {
  return computeGuide({ arrangement: arr, hands: 'both', stepIndex: 0, held: [], msSinceStepActive: 0, level: 0, ...over });
}

describe('fixture sanity', () => {
  it('pulse arrangement has the expected shape', () => {
    expect(arr.steps).toHaveLength(16);
    expect(arr.steps.filter((s) => s.isChordChange).map((s) => s.index)).toEqual([0, 4, 8, 12]);
    expect(arr.steps[0].notes.map((n) => n.midi).sort((a, b) => a - b)).toEqual([36, 48, 60, 64, 67]);
  });
});

describe('GUIDE_LEVELS', () => {
  it('describes all five levels in order with friendly names', () => {
    expect(GUIDE_LEVELS.map((g) => g.level)).toEqual([0, 1, 2, 3, 4]);
    expect(GUIDE_LEVELS.map((g) => g.name)).toEqual(['Full guide', 'Chord changes', 'Anchor note', 'Hint when stuck', 'No lights']);
    for (const g of GUIDE_LEVELS) expect(g.description.length).toBeGreaterThan(10);
  });
  it('EMPTY_FRAME is empty', () => {
    expect(EMPTY_FRAME).toEqual({ now: [], next: [], colour: [], safe: [], flash: [] });
  });
});

describe('computeGuide level 0 (full guide)', () => {
  it('lights all player notes of the current step, both hands', () => {
    const f = guide({ stepIndex: 0 });
    expect(f.now).toEqual([36, 48, 60, 64, 67]);
    // next step is the same C triad → all excluded because already in now
    expect(f.next).toEqual([]);
    expect(f.colour).toEqual([]);
    expect(f.safe).toEqual([]);
    expect(f.flash).toEqual([]);
  });

  it('filters by hand', () => {
    expect(guide({ hands: 'left' }).now).toEqual([36, 48]);
    expect(guide({ hands: 'right' }).now).toEqual([60, 64, 67]);
    // non-change step has no LH notes
    expect(guide({ hands: 'left', stepIndex: 1 }).now).toEqual([]);
  });

  it('removes notes already held (satisfied)', () => {
    expect(guide({ held: [36, 48, 64] }).now).toEqual([60, 67]);
    expect(guide({ held: [36, 48, 60, 64, 67, 70] }).now).toEqual([]);
  });

  it('shows the next chord (G) before the change, minus notes in now', () => {
    const f = guide({ stepIndex: 3 }); // C triad, next = G change
    expect(f.now).toEqual([60, 64, 67]);
    expect(f.next).toEqual([43, 55, 59, 62]); // 67 (G) is shared → excluded
  });

  it('next shows notes the player is holding if they are not in now', () => {
    const f = guide({ stepIndex: 1, held: [60, 64, 67] });
    expect(f.now).toEqual([]);
    expect(f.next).toEqual([60, 64, 67]);
  });

  it('lookahead=false disables next', () => {
    expect(guide({ stepIndex: 3, lookahead: false }).next).toEqual([]);
  });

  it('non-change next step is only lit when ≥ lookaheadBeats away', () => {
    const held = [60, 64, 67];
    expect(guide({ stepIndex: 1, held, beatsToNext: 0.5 }).next).toEqual([]);
    expect(guide({ stepIndex: 1, held, beatsToNext: 1 }).next).toEqual([60, 64, 67]);
    expect(guide({ stepIndex: 1, held, beatsToNext: 1, lookaheadBeats: 2 }).next).toEqual([]);
    // default distance = step spacing (1 beat) with lookaheadBeats 1
    expect(guide({ stepIndex: 1, held, lookaheadBeats: 1.5 }).next).toEqual([]);
  });

  it('a chord-change next step is lit regardless of distance', () => {
    expect(guide({ stepIndex: 3, beatsToNext: 0.25, lookaheadBeats: 4 }).next).toEqual([43, 55, 59, 62]);
  });

  it('last step has no next unless looping', () => {
    expect(guide({ stepIndex: 15 }).next).toEqual([]);
    const f = guide({ stepIndex: 15, loop: true }); // F triad → C change
    expect(f.now).toEqual([60, 65, 69]);
    expect(f.next).toEqual([36, 48, 64, 67]);
  });

  it('out-of-range step index gives an empty frame', () => {
    expect(guide({ stepIndex: -1 })).toEqual(EMPTY_FRAME);
    expect(guide({ stepIndex: 16 })).toEqual(EMPTY_FRAME);
    expect(guide({ stepIndex: 1.5 })).toEqual(EMPTY_FRAME);
  });

  it('returns fresh arrays (never mutates EMPTY_FRAME)', () => {
    const f = guide({ level: 4 });
    f.now.push(1);
    expect(EMPTY_FRAME.now).toEqual([]);
  });
});

describe('computeGuide level 1 (chord changes)', () => {
  it('lights full chord on chord-change steps', () => {
    expect(guide({ level: 1, stepIndex: 4 }).now).toEqual([43, 55, 59, 62, 67]);
    expect(guide({ level: 1, stepIndex: 8, hands: 'right' }).now).toEqual([60, 64, 69]);
  });
  it('lights nothing now on repeated steps', () => {
    expect(guide({ level: 1, stepIndex: 5 }).now).toEqual([]);
    expect(guide({ level: 1, stepIndex: 2 }).now).toEqual([]);
  });
  it('next only before chord changes', () => {
    expect(guide({ level: 1, stepIndex: 5 }).next).toEqual([]);
    expect(guide({ level: 1, stepIndex: 1, held: [60, 64, 67] }).next).toEqual([]);
    // step 7 (G) → step 8 Am change; now is empty so whole Am lit as next
    expect(guide({ level: 1, stepIndex: 7 }).next).toEqual([45, 57, 60, 64, 69]);
    // step 4 (G change) → step 5 not a change → no next
    expect(guide({ level: 1, stepIndex: 4 }).next).toEqual([]);
  });
  it('respects held notes', () => {
    expect(guide({ level: 1, stepIndex: 12, held: [41, 53] }).now).toEqual([60, 65, 69]);
  });
});

describe('computeGuide level 2 (anchor note)', () => {
  it('both hands: bass + top of chord-change steps', () => {
    expect(guide({ level: 2, stepIndex: 0 }).now).toEqual([36, 67]);
    expect(guide({ level: 2, stepIndex: 4 }).now).toEqual([43, 67]);
    expect(guide({ level: 2, stepIndex: 8 }).now).toEqual([45, 69]);
    expect(guide({ level: 2, stepIndex: 12 }).now).toEqual([41, 69]);
  });
  it('left hand: lowest LH note; right hand: top RH note', () => {
    expect(guide({ level: 2, stepIndex: 4, hands: 'left' }).now).toEqual([43]);
    expect(guide({ level: 2, stepIndex: 4, hands: 'right' }).now).toEqual([67]);
    expect(guide({ level: 2, stepIndex: 12, hands: 'right' }).now).toEqual([69]);
  });
  it('nothing on non-change steps', () => {
    expect(guide({ level: 2, stepIndex: 6 }).now).toEqual([]);
  });
  it('next shows the anchor of an upcoming chord change, minus now', () => {
    expect(guide({ level: 2, stepIndex: 11 }).next).toEqual([41, 69]);
    expect(guide({ level: 2, stepIndex: 11, hands: 'left' }).next).toEqual([41]);
    expect(guide({ level: 2, stepIndex: 10 }).next).toEqual([]);
  });
  it('held anchor is satisfied', () => {
    expect(guide({ level: 2, stepIndex: 0, held: [36] }).now).toEqual([67]);
  });
  it('anchorNotes helper', () => {
    expect(anchorNotes(arr.steps[8], 'both')).toEqual([45, 69]);
    expect(anchorNotes(arr.steps[9], 'left')).toEqual([]);
    expect(anchorNotes(arr.steps[9], 'right')).toEqual([69]);
  });
});

describe('computeGuide level 3 (hint when stuck)', () => {
  it('nothing until 1.5 × default hesitation (900 ms)', () => {
    expect(guide({ level: 3, msSinceStepActive: 0 })).toEqual(EMPTY_FRAME);
    expect(guide({ level: 3, msSinceStepActive: 900 })).toEqual(EMPTY_FRAME);
    expect(guide({ level: 3, msSinceStepActive: 901 }).now).toEqual([36, 48, 60, 64, 67]);
  });
  it('uses the learner typical hesitation', () => {
    expect(guide({ level: 3, msSinceStepActive: 500, typicalHesitationMs: 300 }).now).toEqual([36, 48, 60, 64, 67]);
    expect(guide({ level: 3, msSinceStepActive: 1400, typicalHesitationMs: 1000 }).now).toEqual([]);
    expect(guide({ level: 3, msSinceStepActive: 1501, typicalHesitationMs: 1000 }).now).toEqual([36, 48, 60, 64, 67]);
  });
  it('falls back to default for invalid hesitation', () => {
    expect(guide({ level: 3, msSinceStepActive: 800, typicalHesitationMs: 0 }).now).toEqual([]);
    expect(guide({ level: 3, msSinceStepActive: 800, typicalHesitationMs: Number.NaN }).now).toEqual([]);
  });
  it('hints on non-change steps too, unsatisfied notes only, never next', () => {
    const f = guide({ level: 3, stepIndex: 3, msSinceStepActive: 2000, held: [64], hands: 'right' });
    expect(f.now).toEqual([60, 67]);
    expect(f.next).toEqual([]);
  });
});

describe('computeGuide level 4 (no lights)', () => {
  it('always empty', () => {
    for (const stepIndex of [0, 3, 4]) {
      expect(guide({ level: 4, stepIndex, msSinceStepActive: 10000 })).toEqual(EMPTY_FRAME);
    }
  });
});

describe('suggestGuideLevel', () => {
  it('goes up one level after consistently good sessions with quick changes', () => {
    expect(suggestGuideLevel(0, [0.95, 0.92, 0.9], 300)).toBe(1);
    expect(suggestGuideLevel(2, [0.95, 0.97], 499)).toBe(3);
  });
  it('only looks at the last 3 sessions', () => {
    expect(suggestGuideLevel(1, [0.2, 0.95, 0.95, 0.95], 300)).toBe(2);
  });
  it('needs at least two sessions to go up', () => {
    expect(suggestGuideLevel(1, [1], 100)).toBe(1);
  });
  it('does not go up with slow hesitation or one weak session', () => {
    expect(suggestGuideLevel(1, [0.95, 0.95, 0.95], 500)).toBe(1);
    expect(suggestGuideLevel(1, [0.95, 0.85, 0.95], 300)).toBe(1);
    expect(suggestGuideLevel(1, [0.95, 0.95], Number.NaN)).toBe(1);
  });
  it('goes down one level when the latest accuracy is < 0.6', () => {
    expect(suggestGuideLevel(3, [0.95, 0.95, 0.5], 300)).toBe(2);
    expect(suggestGuideLevel(4, [0.1], 2000)).toBe(3);
  });
  it('stays in the middle band and with no data', () => {
    expect(suggestGuideLevel(2, [0.7, 0.8], 300)).toBe(2);
    expect(suggestGuideLevel(2, [0.6], 300)).toBe(2);
    expect(suggestGuideLevel(2, [], 100)).toBe(2);
    expect(suggestGuideLevel(2, [Number.NaN], 100)).toBe(2);
  });
  it('clamps at both ends', () => {
    expect(suggestGuideLevel(4, [1, 1, 1], 100)).toBe(4);
    expect(suggestGuideLevel(0, [0.2], 100)).toBe(0);
  });
  it('moves at most one level per call', () => {
    let level: GuideLevel = 0;
    level = suggestGuideLevel(level, [1, 1, 1], 0);
    expect(level).toBe(1);
  });
});

describe('fitToRange', () => {
  it('leaves in-range notes alone (inclusive bounds)', () => {
    expect(fitToRange(60, 36, 96)).toEqual({ midi: 60, shifted: false });
    expect(fitToRange(36, 36, 96)).toEqual({ midi: 36, shifted: false });
    expect(fitToRange(96, 36, 96)).toEqual({ midi: 96, shifted: false });
  });
  it('shifts up by octaves', () => {
    expect(fitToRange(24, 36, 96)).toEqual({ midi: 36, shifted: true });
    expect(fitToRange(21, 36, 96)).toEqual({ midi: 45, shifted: true }); // A0 → A2
    expect(fitToRange(35, 36, 96)).toEqual({ midi: 47, shifted: true });
  });
  it('shifts down by octaves', () => {
    expect(fitToRange(108, 36, 96)).toEqual({ midi: 96, shifted: true }); // C8 → C7
    expect(fitToRange(100, 36, 96)).toEqual({ midi: 88, shifted: true });
    expect(fitToRange(127, 48, 72)).toEqual({ midi: 67, shifted: true });
  });
  it('preserves pitch class', () => {
    for (let m = 0; m <= 127; m++) {
      const r = fitToRange(m, 48, 84);
      expect(r.midi % 12).toBe(m % 12);
      expect(r.midi).toBeGreaterThanOrEqual(48);
      expect(r.midi).toBeLessThanOrEqual(84);
      expect(r.shifted).toBe(r.midi !== m);
    }
  });
  it('handles reversed ranges', () => {
    expect(fitToRange(24, 96, 36)).toEqual({ midi: 36, shifted: true });
  });
  it('narrow range without a fitting octave returns the closest octave', () => {
    // range 61–63 (C#..D#) cannot hold any C; 60 is 1 below, 72 is 9 above → 60
    expect(fitToRange(48, 61, 63)).toEqual({ midi: 60, shifted: true });
    expect(fitToRange(84, 61, 63)).toEqual({ midi: 60, shifted: true });
  });
});

describe('fitFrameToRange', () => {
  it('fits and de-duplicates every list', () => {
    const f = fitFrameToRange({ now: [24, 36, 60], next: [108], colour: [], safe: [100], flash: [], celebrate: true }, 36, 96);
    expect(f).toEqual({ now: [36, 60], next: [96], colour: [], safe: [88], flash: [], celebrate: true });
  });
  it('works on a computed frame for a 49-key keyboard (C2–C6)', () => {
    const f = fitFrameToRange(guide({ stepIndex: 0 }), 36, 84);
    expect(f.now).toEqual([36, 48, 60, 64, 67]);
  });
});
