/**
 * Play tasks that ask HOW it sounds: touch (velocity), the pedal and note length. Each rule passes and
 * fails as documented, a miss of the rule is a retry (never a miss), and everything can be done without
 * a MIDI piano (touch waived; pedal = the virtual one).
 */
import { describe, expect, it } from 'vitest';
import { PlayChecker, TOUCH_EVEN_RANGE, TOUCH_FIRM_MIN, TOUCH_LOUDER_MIN, type PlayInput } from './playCheck';
import type { PlaySpec } from './types';

type Src = PlayInput['source'];
const C = [60, 64, 67];
const F = [65, 69, 72];
const G = [67, 71, 74];

/** A little player with its own clock. */
function player(spec: PlaySpec) {
  const c = new PlayChecker(spec);
  let t = 1000;
  const api = {
    c,
    now: () => t,
    wait(ms: number) { t += ms; return api; },
    on(midi: number, velocity?: number, source: Src = 'midi') {
      return c.input({ type: 'on', midi, timeMs: t, source, ...(velocity !== undefined ? { velocity } : {}) });
    },
    off(midi: number, source: Src = 'midi') { return c.input({ type: 'off', midi, timeMs: t, source }); },
    /** Press a chord (all at once), hold `holdMs`, let go. */
    chord(midis: number[], velocity?: number, source: Src = 'midi', holdMs = 200) {
      for (const m of midis) api.on(m, velocity, source);
      t += holdMs;
      for (const m of midis) api.off(m, source);
      t += 100;
      return api;
    },
    pedal(down: boolean) { return c.pedal(down, t); },
    tick() { return c.tick(t); },
    st: () => c.state(),
  };
  return api;
}

const seq = (...chords: string[]): PlaySpec['target'] => ({ kind: 'sequence', items: chords.map((chord) => ({ chord })) });
const SOUND: PlaySpec['sound'] = { kind: 'chords', chords: ['C'] };

// ─── Touch ───────────────────────────────────────────────────────────────────

describe('touch: louder (soft, then loud)', () => {
  const spec: PlaySpec = { prompt: 'Soft then loud', target: seq('C', 'C'), touch: { kind: 'louder' }, sound: SOUND, success: 'Yes!' };

  it(`passes when the last item is at least ${TOUCH_LOUDER_MIN} louder than the first`, () => {
    const p = player(spec);
    p.chord(C, 50).chord(C, 50 + TOUCH_LOUDER_MIN);
    expect(p.st()).toMatchObject({ status: 'done', misses: 0, retries: 0, touch: 'checked', message: 'Yes!' });
  });

  it('otherwise it is a retry, not a miss: a kind line and the task starts again', () => {
    const p = player(spec);
    p.chord(C, 50).chord(C, 50 + TOUCH_LOUDER_MIN - 1);
    expect(p.st()).toMatchObject({ status: 'listening', done: 0, misses: 0, retries: 1 });
    expect(p.st().message).toMatch(/Right notes — the second time was not clearly louder yet/);
    expect(p.st().touch).toBeUndefined();
    // Second try works.
    p.chord(C, 40).chord(C, 100);
    expect(p.st()).toMatchObject({ status: 'done', misses: 0, retries: 1, touch: 'checked' });
  });

  it('uses each chord\'s mean velocity', () => {
    const p = player(spec);
    [40, 50, 60].forEach((v, i) => p.on(C[i], v));
    C.forEach((m) => p.off(m));
    [60, 70, 80].forEach((v, i) => p.on(C[i], v)); // mean 70 vs 50
    expect(p.st().status).toBe('done');
  });

  it('is waived on the computer keyboard and the on-screen keys: any touch passes', () => {
    for (const source of ['keyboard', 'screen'] as const) {
      const p = player(spec);
      p.chord(C, 80, source).chord(C, 80, source);
      expect(p.st(), source).toMatchObject({ status: 'done', misses: 0, retries: 0, touch: 'waived' });
      expect(p.st().fixedVelocity, source).toBeUndefined();
    }
  });

  it('is waived for a keyboard that sends one fixed velocity, and when no velocity is given', () => {
    const fixed = player(spec);
    fixed.chord(C, 100).chord(C, 100);
    expect(fixed.st()).toMatchObject({ status: 'done', retries: 0, touch: 'waived', fixedVelocity: true });
    const none = player(spec);
    none.chord(C).chord(C);
    expect(none.st()).toMatchObject({ status: 'done', touch: 'waived' });
    expect(none.st().fixedVelocity).toBeUndefined();
    // Three notes alone cannot tell a fixed keyboard from a very even hand: judged as played.
    const three: PlaySpec = { prompt: 'x', target: { kind: 'chord', chord: 'C' }, touch: { kind: 'even' }, sound: SOUND };
    const few = player(three);
    few.chord(C, 90);
    expect(few.st()).toMatchObject({ status: 'done', touch: 'checked' });
  });

  it('a wrong note is still a miss, and clears what was measured for that item', () => {
    const p = player(spec);
    p.on(60, 120);
    p.on(61, 120); // not in C
    expect(p.st()).toMatchObject({ status: 'miss', misses: 1, retries: 0 });
    p.off(60); p.off(61);
    p.chord(C, 40).chord(C, 90);
    expect(p.st()).toMatchObject({ status: 'done', misses: 1, retries: 0, touch: 'checked' });
  });
});

describe('touch: even', () => {
  const spec: PlaySpec = { prompt: 'Even', target: seq('C', 'F', 'G', 'C'), touch: { kind: 'even' }, sound: SOUND };

  it(`passes when the loudest and softest chord are within ${TOUCH_EVEN_RANGE}`, () => {
    const p = player(spec);
    p.chord(C, 70).chord(F, 76).chord(G, 64).chord(C, 70 + 6);
    expect(p.st()).toMatchObject({ status: 'done', retries: 0, touch: 'checked' });
  });

  it('retries when one chord jumps out', () => {
    const p = player(spec);
    p.chord(C, 70).chord(F, 70).chord(G, 70 + TOUCH_EVEN_RANGE + 1).chord(C, 71);
    expect(p.st()).toMatchObject({ status: 'listening', retries: 1, misses: 0 });
    expect(p.st().message).toMatch(/some came out louder than others/);
  });

  it('a single chord: its own notes must be even', () => {
    const one: PlaySpec = { prompt: 'x', target: { kind: 'chord', chord: 'C' }, touch: { kind: 'even' }, sound: SOUND };
    const ok = player(one);
    [70, 74, 78].forEach((v, i) => ok.on(C[i], v));
    expect(ok.st().status).toBe('done');
    const no = player(one);
    [50, 74, 90].forEach((v, i) => no.on(C[i], v));
    expect(no.st()).toMatchObject({ status: 'listening', retries: 1 });
  });
});

describe('touch: lean (firm, light, light)', () => {
  const waltz: PlaySpec = {
    prompt: 'Oom-pah-pah',
    target: { kind: 'sequence', octave: 'exact', items: [{ note: 'C3' }, { chord: 'C' }, { chord: 'C' }, { note: 'C3' }, { chord: 'C' }, { chord: 'C' }] },
    touch: { kind: 'lean', every: 3 },
    sound: SOUND,
  };
  const bar = (p: ReturnType<typeof player>, firm: number, light: number) => p.chord([48], firm).chord(C, light).chord(C, light);

  it(`passes when the firm items are at least ${TOUCH_FIRM_MIN} above the light ones`, () => {
    const p = player(waltz);
    bar(p, 90, 60); bar(p, 88, 62);
    expect(p.st()).toMatchObject({ status: 'done', retries: 0, touch: 'checked' });
  });

  it('retries, naming the count, when every beat is as loud', () => {
    const p = player(waltz);
    bar(p, 70, 66); bar(p, 72, 68);
    expect(p.st()).toMatchObject({ status: 'listening', retries: 1, misses: 0 });
    expect(p.st().message).toBe('Right notes — the firm ones did not stand out yet. Try again: firm, light, light.');
  });

  it('every 2 = bass under, chords over', () => {
    const spec: PlaySpec = {
      prompt: 'x', sound: SOUND, touch: { kind: 'lean', every: 2 },
      target: { kind: 'sequence', octave: 'exact', items: [{ note: 'C3' }, { chord: 'C' }, { note: 'F3' }, { chord: 'F' }] },
    };
    const p = player(spec);
    p.chord([48], 95).chord(C, 60).chord([53], 92).chord(F, 62);
    expect(p.st()).toMatchObject({ status: 'done', touch: 'checked' });
    const flat = player(spec);
    flat.chord([48], 70).chord(C, 68).chord([53], 71).chord(F, 69);
    expect(flat.st().message).toMatch(/firm, light\.$/);
  });

  it('without a piano the whole thing is doable with any touch', () => {
    const p = player(waltz);
    for (let i = 0; i < 2; i++) p.chord([48], 80, 'keyboard').chord(C, 80, 'keyboard').chord(C, 80, 'keyboard');
    expect(p.st()).toMatchObject({ status: 'done', misses: 0, retries: 0, touch: 'waived' });
  });
});

// ─── Length ──────────────────────────────────────────────────────────────────

describe('length: held', () => {
  const spec: PlaySpec = { prompt: 'Hold', target: { kind: 'chord', chord: 'C' }, length: { kind: 'held', ms: 2000 }, success: 'Long!' };

  it('completes while the keys are still down once the time has passed (tick)', () => {
    const p = player(spec);
    C.forEach((m) => p.on(m));
    expect(p.st()).toMatchObject({ status: 'progress', message: 'Good — keep holding…' });
    expect(p.c.answerKeys(48, 84)).toEqual([]); // nothing to press now, so nothing is lit
    p.wait(1999);
    expect(p.tick()).toBeNull();
    p.wait(1);
    expect(p.tick()).toMatchObject({ status: 'done', message: 'Long!', retries: 0 });
  });

  it('or at the release, if it was long enough', () => {
    const p = player(spec);
    C.forEach((m) => p.on(m));
    p.wait(2000);
    p.off(67);
    expect(p.st()).toMatchObject({ status: 'done', retries: 0, misses: 0 });
  });

  it('let go too soon: a retry of the item with a kind line', () => {
    const p = player(spec);
    C.forEach((m) => p.on(m));
    p.wait(800);
    C.forEach((m) => p.off(m));
    expect(p.st()).toMatchObject({ status: 'listening', retries: 1, misses: 0 });
    expect(p.st().message).toMatch(/hold them longer/);
    p.chord(C, undefined, 'midi', 2100);
    expect(p.st().status).toBe('done');
  });

  it('with a mouse: tap the other keys, then hold the last one', () => {
    const p = player(spec);
    p.chord([60], undefined, 'screen', 80).chord([64], undefined, 'screen', 80);
    p.on(67, undefined, 'screen');
    p.wait(2050);
    expect(p.tick()?.status).toBe('done');
  });
});

describe('length: short', () => {
  const spec: PlaySpec = { prompt: 'Short', target: seq('C', 'C'), length: { kind: 'short', ms: 300 } };

  it('passes when every key is let go within the time', () => {
    const p = player(spec);
    p.chord(C, 80, 'midi', 300);
    expect(p.st()).toMatchObject({ status: 'progress', done: 1, retries: 0 });
    p.chord(C, 80, 'midi', 120);
    expect(p.st()).toMatchObject({ status: 'done', retries: 0, misses: 0 });
  });

  it('a chord held too long is a retry of that chord only', () => {
    const p = player(spec);
    p.chord(C, 80, 'midi', 100);
    p.chord(C, 80, 'midi', 301);
    expect(p.st()).toMatchObject({ status: 'progress', done: 1, retries: 1, misses: 0 });
    expect(p.st().message).toMatch(/make them shorter/);
    p.chord(C, 80, 'midi', 100);
    expect(p.st().status).toBe('done');
  });

  it('waits for the keys to come up, and lights nothing meanwhile', () => {
    const p = player(spec);
    C.forEach((m) => p.on(m));
    expect(p.st().message).toBe('Now let go — short and crisp.');
    expect(p.c.answerKeys(48, 84)).toEqual([]);
    p.wait(50);
    p.off(60); p.off(64);
    expect(p.st().done).toBe(0);
    p.off(67);
    expect(p.st().done).toBe(1);
  });

  it('key by key on the on-screen keys', () => {
    const p = player(spec);
    for (let i = 0; i < 2; i++) for (const m of C) p.chord([m], undefined, 'screen', 90);
    expect(p.st()).toMatchObject({ status: 'done', retries: 0 });
  });
});

// ─── Pedal ───────────────────────────────────────────────────────────────────

describe('pedal: ring', () => {
  const spec: PlaySpec = { prompt: 'Ring', target: { kind: 'chord', chord: 'C' }, pedal: { kind: 'ring' }, success: 'It rang.' };

  it('pedal down, the chord, hands off, pedal up', () => {
    const p = player(spec);
    expect(p.pedal(true)?.message).toBe('The pedal is down — now play.');
    C.forEach((m) => p.wait(50).on(m));
    expect(p.st().message).toBe('Now lift your hands — keep the pedal down.');
    expect(p.c.answerKeys(48, 84)).toEqual([]);
    C.forEach((m) => p.wait(50).off(m));
    expect(p.st()).toMatchObject({ status: 'progress', message: 'Hear it ring? Now lift the pedal.' });
    p.wait(500);
    expect(p.pedal(false)).toMatchObject({ status: 'done', message: 'It rang.', misses: 0, retries: 0 });
  });

  it('the pedal may also go down after the chord, while the keys are still held', () => {
    const p = player(spec);
    C.forEach((m) => p.on(m));
    expect(p.st().message).toMatch(/Now press the pedal and keep it down/);
    p.wait(200).pedal(true);
    C.forEach((m) => p.off(m));
    p.wait(300).pedal(false);
    expect(p.st().status).toBe('done');
  });

  it('hands off without the pedal: the sound stopped — a retry', () => {
    const p = player(spec);
    p.chord(C);
    expect(p.st()).toMatchObject({ status: 'listening', retries: 1, misses: 0 });
    expect(p.st().message).toMatch(/pedal down first, then play/);
  });

  it('lifting the pedal before the hands asks for it again', () => {
    const p = player(spec);
    p.pedal(true);
    C.forEach((m) => p.on(m));
    p.wait(100);
    expect(p.pedal(false)?.message).toMatch(/Now press the pedal and keep it down/);
    p.wait(100).pedal(true);
    C.forEach((m) => p.off(m));
    p.wait(100).pedal(false);
    expect(p.st()).toMatchObject({ status: 'done', retries: 0 });
  });

  it('works on the computer keyboard with the virtual pedal, a key at a time', () => {
    const p = player(spec);
    p.pedal(true);
    for (const m of C) p.chord([m], 80, 'keyboard', 150);
    expect(p.st().message).toBe('Hear it ring? Now lift the pedal.');
    p.pedal(false);
    expect(p.st()).toMatchObject({ status: 'done', misses: 0, retries: 0 });
  });

  it('a repeated pedal message changes nothing', () => {
    const p = player(spec);
    p.pedal(true);
    expect(p.pedal(true)).toBeNull();
  });
});

describe('pedal: change (up as you play, then down)', () => {
  const spec: PlaySpec = { prompt: 'Change', target: seq('C', 'G'), pedal: { kind: 'change' }, success: 'Clean.' };

  function start(): ReturnType<typeof player> {
    const p = player(spec);
    p.pedal(true);
    p.wait(100);
    C.forEach((m) => p.on(m));
    expect(p.st().message).toMatch(/now the next chord: pedal up as you play it/);
    p.wait(600);
    C.forEach((m) => p.off(m)); // rings under the pedal
    p.wait(400);
    return p;
  }

  it('clean: up with the new chord, down again right after', () => {
    const p = start();
    p.pedal(false);
    G.forEach((m) => p.on(m));
    expect(p.st()).toMatchObject({ status: 'progress', message: 'Good — and the pedal down again now.' });
    expect(p.c.answerKeys(48, 84)).toEqual([]);
    p.wait(150);
    expect(p.pedal(true)).toMatchObject({ status: 'done', message: 'Clean.', misses: 0, retries: 0 });
  });

  it('blurred: the pedal stayed down — known once the window has passed, then the task starts again', () => {
    const p = start();
    G.forEach((m) => p.on(m));
    p.wait(250);
    expect(p.tick()).toBeNull(); // could still come up in time
    p.wait(1);
    const fb = p.tick();
    expect(fb).toMatchObject({ status: 'listening', done: 0, retries: 1, misses: 0 });
    expect(fb?.message).toMatch(/blurred together/);
  });

  it('a late lift (after 250 ms) is still blurred', () => {
    const p = start();
    G.forEach((m) => p.on(m));
    p.wait(251);
    expect(p.pedal(false)?.message).toMatch(/blurred together/);
  });

  it('dry: lifted but not pressed again within 600 ms', () => {
    const p = start();
    p.pedal(false);
    G.forEach((m) => p.on(m));
    p.wait(600);
    expect(p.tick()).toBeNull();
    p.wait(1);
    expect(p.tick()?.message).toMatch(/came up but did not go back down/);
    expect(p.st()).toMatchObject({ retries: 1, misses: 0, done: 0 });
  });

  it('the first chord has to sound under the pedal', () => {
    const p = player(spec);
    p.chord(C);
    p.wait(300);
    G.forEach((m) => p.on(m));
    expect(p.st()).toMatchObject({ status: 'listening', retries: 1, done: 0 });
    expect(p.st().message).toMatch(/Hold the pedal down while the first chord sounds/);
  });

  it('a chord built one key at a time: the lift may come anywhere between its first and last note', () => {
    const p = start();
    p.on(G[0], 80, 'keyboard');
    p.wait(700);
    p.pedal(false);
    p.wait(300);
    p.on(G[1], 80, 'keyboard');
    p.wait(700);
    p.on(G[2], 80, 'keyboard');
    p.wait(500);
    expect(p.pedal(true)).toMatchObject({ status: 'done', retries: 0 });
  });

  it('four chords: every change is judged, and a blurred one sends you back to the first chord', () => {
    const four: PlaySpec = { prompt: 'x', target: seq('C', 'G', 'Am', 'F'), pedal: { kind: 'change' } };
    const AM = [57, 60, 64];
    const p = player(four);
    p.pedal(true);
    p.chord(C, 80, 'midi', 400);
    for (const ch of [G, AM]) {
      p.pedal(false);
      ch.forEach((m) => p.on(m));
      p.wait(120).pedal(true);
      p.wait(300);
      ch.forEach((m) => p.off(m));
      p.wait(300);
    }
    expect(p.st()).toMatchObject({ status: 'progress', done: 3, retries: 0 });
    F.forEach((m) => p.on(m)); // no pedal change
    p.wait(300);
    expect(p.tick()).toMatchObject({ done: 0, retries: 1, misses: 0 });
  });
});

describe('sound rules and the rest of the checker', () => {
  it('reset clears retries and what was measured, but keeps the pedal where it is', () => {
    const spec: PlaySpec = { prompt: 'x', target: { kind: 'chord', chord: 'C' }, pedal: { kind: 'ring' } };
    const p = player(spec);
    p.chord(C);
    expect(p.st().retries).toBe(1);
    p.pedal(true);
    p.c.reset();
    expect(p.st()).toEqual({ status: 'listening', done: 0, total: 1, misses: 0, retries: 0 });
    C.forEach((m) => p.on(m));
    expect(p.st().message).toBe('Now lift your hands — keep the pedal down.');
  });

  it('a task without sound rules never reports touch and ignores the pedal and the clock', () => {
    const p = player({ prompt: 'x', target: { kind: 'chord', chord: 'C' } });
    expect(p.pedal(true)).toBeNull();
    expect(p.tick()).toBeNull();
    p.chord(C, 100);
    expect(p.st()).toEqual({ status: 'done', done: 1, total: 1, misses: 0, retries: 0, message: 'That’s it!' });
  });
});
