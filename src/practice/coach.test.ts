import { describe, it, expect } from 'vitest';
import type { Profile, SessionStats, SessionSummary, Song, SongProgress } from '../core/types';
import { chartFromNumerals } from '../core/theory';
import {
  MAX_TEMPO,
  MIN_TEMPO,
  START_TEMPO,
  STAGE_INFO,
  applySession,
  assessStruggle,
  daysPlayedThisWeek,
  encouragement,
  localDate,
  median,
  newSongProgress,
  nextStage,
  overnightEffect,
  suggestSwitch,
  suggestTempo,
  transitionReport,
} from './coach';

function stats(p: Partial<SessionStats> = {}): SessionStats {
  return {
    stepsTotal: 20,
    stepsHit: 18,
    wrongNotes: 1,
    timingErrorsMs: [50, 60, 70],
    transitions: [],
    accuracy: 0.9,
    velocityStdDev: 12,
    durationMs: 120000,
    ...p,
  };
}

function summary(p: Partial<SessionSummary> = {}, s: Partial<SessionStats> = {}): SessionSummary {
  return {
    id: 's1',
    songId: 'song',
    styleId: 'pulse',
    mode: 'wait',
    handsMode: 'both',
    tempoFactor: 0.7,
    guideLevel: 0,
    startedAt: new Date(2026, 10, 10, 18, 30).toISOString(),
    stats: stats(s),
    ...p,
  };
}

function progress(p: Partial<SongProgress> = {}): SongProgress {
  return { ...newSongProgress('song', 0), ...p };
}

function profile(p: Partial<Profile> = {}): Profile {
  return {
    id: 'p1',
    name: 'Test',
    avatar: '🎹',
    color: '#336699',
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
    ...p,
  };
}

function song(id: string, title: string): Song {
  return {
    id,
    title,
    source: 'progression',
    chart: chartFromNumerals(['I', 'V', 'vi', 'IV'], { key: 'C' }),
    defaultStyleId: 'pulse',
    tags: [],
  };
}

describe('median', () => {
  it('handles empty, odd and even lengths without mutating input', () => {
    expect(median([])).toBe(0);
    expect(median([5])).toBe(5);
    const xs = [30, 10, 20];
    expect(median(xs)).toBe(20);
    expect(xs).toEqual([30, 10, 20]);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('suggestTempo', () => {
  it('steps up by 0.05 when accurate and steady', () => {
    expect(suggestTempo(0.7, stats({ accuracy: 0.9, timingErrorsMs: [100, 110, 119] }))).toBe(0.75);
    expect(suggestTempo(0.75, stats({ accuracy: 1 }))).toBe(0.8);
  });
  it('does not drift with repeated steps', () => {
    let t = START_TEMPO;
    for (let i = 0; i < 6; i++) t = suggestTempo(t, stats({ accuracy: 0.95 }));
    expect(t).toBe(1.0);
  });
  it('holds when timing is loose even if accurate', () => {
    expect(suggestTempo(0.7, stats({ accuracy: 0.95, timingErrorsMs: [100, 150, 200] }))).toBe(0.7);
    expect(suggestTempo(0.7, stats({ accuracy: 0.95, timingErrorsMs: [100, 150] }))).toBe(0.7); // median 125
  });
  it('uses absolute timing errors', () => {
    expect(suggestTempo(0.7, stats({ accuracy: 0.95, timingErrorsMs: [-200, -150, -130] }))).toBe(0.7);
  });
  it('holds in the middle band', () => {
    expect(suggestTempo(0.8, stats({ accuracy: 0.75 }))).toBe(0.8);
    expect(suggestTempo(0.8, stats({ accuracy: 0.6 }))).toBe(0.8);
  });
  it('steps down by 0.05 below 0.6', () => {
    expect(suggestTempo(0.8, stats({ accuracy: 0.59 }))).toBe(0.75);
  });
  it('clamps to [MIN, MAX]', () => {
    expect(suggestTempo(MAX_TEMPO, stats({ accuracy: 1 }))).toBe(MAX_TEMPO);
    expect(suggestTempo(MIN_TEMPO, stats({ accuracy: 0.1 }))).toBe(MIN_TEMPO);
    expect(suggestTempo(0.52, stats({ accuracy: 0.1 }))).toBe(MIN_TEMPO);
    expect(suggestTempo(1.3, stats({ accuracy: 0.75 }))).toBe(MAX_TEMPO);
    expect(suggestTempo(Number.NaN, stats({ accuracy: 0.75 }))).toBe(START_TEMPO);
  });
  it('does not change when no steps were attempted', () => {
    expect(suggestTempo(0.7, stats({ stepsTotal: 0, accuracy: 0 }))).toBe(0.7);
  });
});

describe('suggestTempo median boundary', () => {
  it('median exactly 120 does not step up', () => {
    expect(suggestTempo(0.7, stats({ accuracy: 0.95, timingErrorsMs: [110, 120, 130] }))).toBe(0.7);
  });
});

describe('assessStruggle', () => {
  it('is fine with no data or a latest ≥ 0.85', () => {
    expect(assessStruggle([])).toBe('fine');
    expect(assessStruggle([0.2, 0.3, 0.85])).toBe('fine');
  });
  it('is productive when ≥ 0.6 or improving', () => {
    expect(assessStruggle([0.7])).toBe('productive');
    expect(assessStruggle([0.7, 0.7, 0.65])).toBe('productive');
    expect(assessStruggle([0.3, 0.4, 0.5])).toBe('productive'); // improving trend
  });
  it('is unproductive after ≥ 3 attempts without improvement below 0.6', () => {
    expect(assessStruggle([0.5, 0.5, 0.5])).toBe('unproductive');
    expect(assessStruggle([0.55, 0.4, 0.42])).toBe('unproductive');
  });
  it('needs 3 attempts before calling it unproductive by accuracy', () => {
    expect(assessStruggle([0.4, 0.4])).toBe('productive');
  });
  it('rising hesitation makes it unproductive', () => {
    expect(assessStruggle([0.7, 0.7, 0.7], [300, 400, 500])).toBe('unproductive');
    // small rise (< 20%) is noise
    expect(assessStruggle([0.7, 0.7, 0.7], [400, 410, 420])).toBe('productive');
    // still climbing in accuracy → productive
    expect(assessStruggle([0.6, 0.7, 0.8], [300, 400, 500])).toBe('productive');
    // fine wins
    expect(assessStruggle([0.9], [300, 400, 500])).toBe('fine');
  });
  it('ignores non-finite values', () => {
    expect(assessStruggle([Number.NaN, 0.9])).toBe('fine');
  });
});

describe('transitionReport', () => {
  it('reports per-transition medians, worst first, merging duplicate keys', () => {
    const r = transitionReport(
      stats({
        transitions: [
          { key: 'C→G', gapsMs: [100, 120, 140] },
          { key: 'G→Am', gapsMs: [200, 180] },
          { key: 'Am→F', gapsMs: [] },
          { key: 'C→G', gapsMs: [400] },
        ],
      }),
    );
    expect(r).toEqual([
      { key: 'G→Am', medianMs: 190, count: 2 },
      { key: 'C→G', medianMs: 130, count: 4 },
    ]);
  });
});

describe('newSongProgress', () => {
  it('starts at the chords stage with the start tempo', () => {
    const p = newSongProgress('x', 2);
    expect(p).toEqual({
      songId: 'x',
      stage: 'chords',
      bestAccuracy: 0,
      bestTempoFactor: 0,
      tempoFactor: START_TEMPO,
      guideLevel: 2,
      transitionHistory: {},
      sessions: 0,
    });
  });
});

describe('applySession', () => {
  it('returns a new object and updates bests, tempo and sessions', () => {
    const before = progress();
    const after = applySession(before, summary({ tempoFactor: 0.7 }, { accuracy: 0.92 }));
    expect(after).not.toBe(before);
    expect(before.sessions).toBe(0);
    expect(after.sessions).toBe(1);
    expect(after.bestAccuracy).toBe(0.92);
    expect(after.bestTempoFactor).toBe(0.7);
    expect(after.tempoFactor).toBe(0.75);
    expect(after.lastPracticed).toBe(summary().startedAt);
  });
  it('does not lower bests and only counts tempos played well', () => {
    const p = progress({ bestAccuracy: 0.95, bestTempoFactor: 0.8, sessions: 3 });
    const after = applySession(p, summary({ tempoFactor: 0.9 }, { accuracy: 0.7 }));
    expect(after.bestAccuracy).toBe(0.95);
    expect(after.bestTempoFactor).toBe(0.8);
  });
  it('slows down after a hard session', () => {
    const after = applySession(progress({ tempoFactor: 0.8 }), summary({ tempoFactor: 0.8 }, { accuracy: 0.4 }));
    expect(after.tempoFactor).toBe(0.75);
  });
  it('fades the guide with good sessions and brings help back after a struggle', () => {
    const p = progress({ guideLevel: 1, sessions: 2, bestAccuracy: 0.95 });
    expect(applySession(p, summary({}, { accuracy: 0.95, timingErrorsMs: [200] })).guideLevel).toBe(2);
    expect(applySession(p, summary({}, { accuracy: 0.5 })).guideLevel).toBe(0);
    // explicit history: one earlier weak session blocks the fade
    expect(applySession(p, summary({}, { accuracy: 0.95, timingErrorsMs: [200] }), [0.95, 0.7]).guideLevel).toBe(1);
    // first ever session can't fade (needs ≥ 2 sessions)
    expect(applySession(progress({ guideLevel: 1 }), summary({}, { accuracy: 1 })).guideLevel).toBe(1);
  });
  it('records transition medians by local date and blends repeat sessions on the same day', () => {
    const s1 = summary({ startedAt: new Date(2026, 10, 10, 23, 30).toISOString() }, { transitions: [{ key: 'G→Am', gapsMs: [200, 220, 240] }] });
    const p1 = applySession(progress(), s1);
    expect(p1.transitionHistory['G→Am']).toEqual([{ date: '2026-11-10', medianMs: 220 }]);
    const s2 = summary({ startedAt: new Date(2026, 10, 10, 23, 50).toISOString() }, { transitions: [{ key: 'G→Am', gapsMs: [180] }] });
    const p2 = applySession(p1, s2);
    expect(p2.transitionHistory['G→Am']).toEqual([{ date: '2026-11-10', medianMs: 200 }]);
    expect(p1.transitionHistory['G→Am']).toEqual([{ date: '2026-11-10', medianMs: 220 }]); // untouched
  });

  describe('stage transitions', () => {
    it('chords → pattern needs ≥ 0.85 in wait mode with guide ≤ 1', () => {
      expect(applySession(progress(), summary({ mode: 'wait', guideLevel: 1 }, { accuracy: 0.85 })).stage).toBe('pattern');
      expect(applySession(progress(), summary({ mode: 'wait', guideLevel: 2 }, { accuracy: 0.95 })).stage).toBe('chords');
      expect(applySession(progress(), summary({ mode: 'playalong', guideLevel: 0 }, { accuracy: 0.95 })).stage).toBe('chords');
      expect(applySession(progress(), summary({ mode: 'wait', guideLevel: 0 }, { accuracy: 0.84 })).stage).toBe('chords');
    });
    it('pattern → noLights needs ≥ 0.85 playalong at tempo ≥ 0.8', () => {
      const p = progress({ stage: 'pattern' });
      expect(applySession(p, summary({ mode: 'playalong', tempoFactor: 0.8 }, { accuracy: 0.85 })).stage).toBe('noLights');
      // float-accumulated 0.8 still counts
      expect(applySession(p, summary({ mode: 'playalong', tempoFactor: 0.7 + 0.05 + 0.05 }, { accuracy: 0.9 })).stage).toBe('noLights');
      expect(applySession(p, summary({ mode: 'playalong', tempoFactor: 0.75 }, { accuracy: 0.95 })).stage).toBe('pattern');
      expect(applySession(p, summary({ mode: 'wait', tempoFactor: 1 }, { accuracy: 0.95 })).stage).toBe('pattern');
    });
    it('noLights → singer needs playalong, guide 4, tempo ≥ 0.95', () => {
      const p = progress({ stage: 'noLights' });
      expect(applySession(p, summary({ mode: 'playalong', guideLevel: 4, tempoFactor: 0.95 }, { accuracy: 0.85 })).stage).toBe('singer');
      expect(applySession(p, summary({ mode: 'playalong', guideLevel: 3, tempoFactor: 1 }, { accuracy: 0.95 })).stage).toBe('noLights');
      expect(applySession(p, summary({ mode: 'playalong', guideLevel: 4, tempoFactor: 0.9 }, { accuracy: 0.95 })).stage).toBe('noLights');
    });
    it('singer → done needs ≥ 0.9 playalong, guide 4, tempo 1.0, both hands', () => {
      const p = progress({ stage: 'singer' });
      const ok = { mode: 'playalong' as const, guideLevel: 4 as const, tempoFactor: 1, handsMode: 'both' as const };
      expect(applySession(p, summary(ok, { accuracy: 0.9 })).stage).toBe('done');
      expect(applySession(p, summary({ ...ok, handsMode: 'right' }, { accuracy: 1 })).stage).toBe('singer');
      expect(applySession(p, summary({ ...ok, tempoFactor: 0.95 }, { accuracy: 1 })).stage).toBe('singer');
      expect(applySession(p, summary(ok, { accuracy: 0.89 })).stage).toBe('singer');
    });
    it('advances at most one stage per session and done stays done', () => {
      const perfect = summary({ mode: 'playalong', guideLevel: 4, tempoFactor: 1, handsMode: 'both' }, { accuracy: 1 });
      expect(applySession(progress({ stage: 'pattern' }), perfect).stage).toBe('noLights');
      expect(applySession(progress({ stage: 'done' }), summary({}, { accuracy: 0.1 })).stage).toBe('done');
      expect(nextStage('chords', summary({ mode: 'wait' }, { stepsTotal: 0, accuracy: 1 }))).toBe('chords');
    });
  });
});

describe('overnightEffect', () => {
  it('shows a transition that got faster after sleep (two dates via applySession)', () => {
    let p = progress();
    p = applySession(
      p,
      summary({ startedAt: new Date(2026, 10, 10, 20, 0).toISOString() }, {
        transitions: [
          { key: 'G→Am', gapsMs: [200, 200, 200] },
          { key: 'C→G', gapsMs: [150] },
          { key: 'Am→F', gapsMs: [100] },
        ],
      }),
    );
    p = applySession(
      p,
      summary({ startedAt: new Date(2026, 10, 11, 9, 0).toISOString() }, {
        transitions: [
          { key: 'G→Am', gapsMs: [120, 120] },
          { key: 'C→G', gapsMs: [140] },
          { key: 'Am→F', gapsMs: [130] }, // slower: not shown
        ],
      }),
    );
    const fx = overnightEffect(p);
    expect(fx.map((f) => f.key)).toEqual(['G→Am', 'C→G']);
    expect(fx[0]).toMatchObject({ beforeMs: 200, afterMs: 120, deltaMs: 80, message: 'G→Am: 200 ms yesterday → 120 ms today' });
  });
  it('says "last time" when days were skipped and ignores transitions not played on the latest day', () => {
    const p = progress({
      transitionHistory: {
        'G→Am': [
          { date: '2026-11-08', medianMs: 300 },
          { date: '2026-11-11', medianMs: 200 },
        ],
        'F→C': [
          { date: '2026-11-01', medianMs: 400 },
          { date: '2026-11-08', medianMs: 200 },
        ],
      },
    });
    const fx = overnightEffect(p);
    expect(fx).toHaveLength(1);
    expect(fx[0].message).toBe('G→Am: 300 ms last time → 200 ms today');
  });
  it('is empty with no history or a single day', () => {
    expect(overnightEffect(progress())).toEqual([]);
    expect(overnightEffect(progress({ transitionHistory: { 'C→G': [{ date: '2026-11-10', medianMs: 100 }] } }))).toEqual([]);
  });
  it('handles month boundaries as "yesterday"', () => {
    const p = progress({
      transitionHistory: { 'C→G': [{ date: '2026-10-31', medianMs: 300 }, { date: '2026-11-01', medianMs: 250 }] },
    });
    expect(overnightEffect(p)[0].message).toContain('yesterday');
  });
});

describe('STAGE_INFO', () => {
  it('has friendly titles for every stage', () => {
    expect(STAGE_INFO.chords).toEqual({ title: 'Learn the chords', goal: 'Play the changes with the lights' });
    expect(STAGE_INFO.pattern.title).toBe('Get the groove');
    expect(STAGE_INFO.noLights.title).toBe('Lights off');
    expect(STAGE_INFO.singer.title).toBe('Ready for a singer');
    expect(STAGE_INFO.done.title).toBe('In your repertoire');
    for (const v of Object.values(STAGE_INFO)) expect(v.goal.length).toBeGreaterThan(5);
  });
});

describe('suggestSwitch', () => {
  const songs = [song('a', 'Alpha'), song('b', 'Bravo'), song('c', 'Charlie')];
  const prof = profile({
    activeSongIds: ['a', 'b', 'c'],
    songProgress: {
      a: progress({ songId: 'a', bestAccuracy: 0.5 }),
      b: progress({ songId: 'b', bestAccuracy: 0.7 }),
      c: progress({ songId: 'c', bestAccuracy: 0.95 }),
    },
  });
  it('only suggests when struggle is unproductive', () => {
    expect(suggestSwitch(prof, 'a', 'fine', songs)).toBeNull();
    expect(suggestSwitch(prof, 'a', 'productive', songs)).toBeNull();
  });
  it('picks the comfort song (highest best accuracy, not current) and suggests a slow try first', () => {
    const s = suggestSwitch(prof, 'a', 'unproductive', songs);
    expect(s?.songId).toBe('c');
    expect(s?.message).toMatch(/slow/);
    expect(s?.message).toContain('Charlie');
    expect(suggestSwitch(prof, 'c', 'unproductive', songs)?.songId).toBe('b');
  });
  it('returns null when there is no other active song', () => {
    expect(suggestSwitch(profile({ activeSongIds: ['a'] }), 'a', 'unproductive', songs)).toBeNull();
    expect(suggestSwitch(profile({ activeSongIds: ['a', 'zzz'] }), 'a', 'unproductive', songs)).toBeNull();
  });
  it('treats songs without progress as 0 and keeps order on ties', () => {
    expect(suggestSwitch(profile({ activeSongIds: ['a', 'b', 'c'] }), 'a', 'unproductive', songs)?.songId).toBe('b');
  });
});

describe('daysPlayedThisWeek', () => {
  const log = (dates: string[]): Profile['practiceLog'] => dates.map((date) => ({ date, minutes: 10, sessions: 1 }));
  it('counts Monday–Sunday of the current week', () => {
    // 2026-11-14 is a Saturday; week = Mon 9 … Sun 15
    const p = profile({ practiceLog: log(['2026-11-08', '2026-11-09', '2026-11-11', '2026-11-14', '2026-11-15', '2026-11-16']) });
    expect(daysPlayedThisWeek(p, new Date(2026, 10, 14, 12))).toBe(4);
  });
  it('on Sunday the week started the Monday before; on Monday only Monday counts', () => {
    const p = profile({ practiceLog: log(['2026-11-09', '2026-11-15', '2026-11-16']) });
    expect(daysPlayedThisWeek(p, new Date(2026, 10, 15, 23, 59))).toBe(2);
    expect(daysPlayedThisWeek(p, new Date(2026, 10, 16, 0, 1))).toBe(1);
  });
  it('ignores empty days and duplicates; works across months', () => {
    const p = profile({
      practiceLog: [
        { date: '2026-11-30', minutes: 5, sessions: 1 },
        { date: '2026-11-30', minutes: 5, sessions: 1 },
        { date: '2026-12-01', minutes: 0, sessions: 0 },
        { date: '2026-12-02', minutes: 3, sessions: 1 },
      ],
    });
    expect(daysPlayedThisWeek(p, new Date(2026, 11, 3))).toBe(2);
    expect(daysPlayedThisWeek(profile(), new Date(2026, 11, 3))).toBe(0);
  });
});

describe('localDate', () => {
  it('formats the local calendar date', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('encouragement', () => {
  const shaming = /bad|poor|fail|wrong|terrible|disappoint|only \d/i;
  it('is deterministic for the same input', () => {
    const s = stats({ accuracy: 0.7 });
    expect(encouragement(s, progress())).toBe(encouragement(s, progress()));
  });
  it('is specific: names the accuracy and a transition', () => {
    const msg = encouragement(
      stats({ accuracy: 0.88, transitions: [{ key: 'C→G', gapsMs: [400] }, { key: 'G→Am', gapsMs: [150] }] }),
      progress({ sessions: 1, bestAccuracy: 0.95 }),
    );
    expect(msg).toContain('88%');
    expect(msg).toContain('G→Am');
    expect(msg).toContain('150 ms');
  });
  it('celebrates a personal best', () => {
    expect(encouragement(stats({ accuracy: 0.9 }), progress({ sessions: 4, bestAccuracy: 0.9 }))).toContain('best');
  });
  it('is kind on a hard session and points at what to practise', () => {
    const msg = encouragement(stats({ accuracy: 0.3, transitions: [{ key: 'F→G', gapsMs: [900] }] }), progress({ sessions: 2, bestAccuracy: 0.8 }));
    expect(msg).not.toMatch(shaming);
    expect(msg).toContain('F→G');
    expect(msg).not.toContain('30%');
  });
  it('varies wording across different sessions and never shames', () => {
    const msgs = new Set<string>();
    for (let hit = 0; hit <= 20; hit++) {
      const msg = encouragement(stats({ stepsHit: hit, accuracy: hit / 20 }), progress());
      expect(msg).not.toMatch(shaming);
      expect(msg.length).toBeGreaterThan(10);
      msgs.add(msg.split(' ')[0]);
    }
    expect(msgs.size).toBeGreaterThan(3);
  });
  it('handles an empty session', () => {
    expect(encouragement(stats({ stepsTotal: 0, stepsHit: 0, accuracy: 0 }), progress())).toMatch(/\w/);
  });
});
