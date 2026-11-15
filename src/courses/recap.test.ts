import { describe, it, expect } from 'vitest';
import type { RecapCardState } from '../core/types';
import { GRADUATED_DAYS, MAX_RECAP_SESSION, RECAP_INTERVALS, addDays, answerCard, daysBetween, dueKeys, nextDue, scheduleNew } from './recap';

const card = (box: number, due: string, extra: Partial<RecapCardState> = {}): RecapCardState => ({ box, due, lapses: 0, reviews: 0, ...extra });

describe('recap dates', () => {
  it('addDays crosses month, year end and leap days', () => {
    expect(addDays('2026-11-14', 1)).toBe('2026-11-15');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-01-31', 30)).toBe('2026-03-02');
  });

  it('addDays is DST-safe (local clocks change in March and October)', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
  });

  it('daysBetween is b − a', () => {
    expect(daysBetween('2026-11-14', '2026-11-15')).toBe(1);
    expect(daysBetween('2026-12-25', '2027-01-06')).toBe(12);
    expect(daysBetween('2026-11-15', '2026-11-14')).toBe(-1);
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
  });

  it('rejects malformed dates', () => {
    expect(() => addDays('2026-1-1', 1)).toThrow();
    expect(() => daysBetween('today', '2026-01-01')).toThrow();
  });
});

describe('recap scheduling', () => {
  it('uses the interval table per box', () => {
    expect(RECAP_INTERVALS).toEqual([1, 3, 7, 16, 35]);
    expect(MAX_RECAP_SESSION).toBe(5);
    expect(GRADUATED_DAYS).toBe(90);
    expect(scheduleNew('2026-11-15')).toEqual({ box: 1, due: '2026-11-16', lapses: 0, reviews: 0 });
    expect(scheduleNew('2026-11-15', 2)).toEqual({ box: 2, due: '2026-11-18', lapses: 0, reviews: 0 });
    expect(scheduleNew('2026-11-15', 5).due).toBe('2026-12-20');
  });

  it('a correct answer moves up a box', () => {
    const today = '2026-11-15';
    expect(answerCard(card(1, today), true, today)).toEqual({ box: 2, due: '2026-11-18', lapses: 0, reviews: 1, lastSeen: today });
    expect(answerCard(card(2, today), true, today).due).toBe('2026-11-22');
    expect(answerCard(card(3, today), true, today).due).toBe('2026-12-01');
    expect(answerCard(card(4, today), true, today)).toMatchObject({ box: 5, due: '2026-12-20' });
  });

  it('box 5 correct graduates for 90 days', () => {
    expect(answerCard(card(5, '2026-11-15', { reviews: 7 }), true, '2026-11-15')).toEqual({
      box: 5,
      due: '2027-02-13',
      lapses: 0,
      reviews: 8,
      lastSeen: '2026-11-15',
    });
  });

  it('a wrong answer goes back to box 1, due tomorrow', () => {
    expect(answerCard(card(4, '2026-11-15', { lapses: 2, reviews: 5 }), false, '2026-11-15')).toEqual({
      box: 1,
      due: '2026-11-16',
      lapses: 3,
      reviews: 6,
      lastSeen: '2026-11-15',
    });
  });
});

describe('dueKeys / nextDue', () => {
  const recap: Record<string, RecapCardState> = {
    'b:1': card(2, '2026-11-10'),
    'a:1': card(1, '2026-11-12'),
    'a:2': card(1, '2026-11-10'),
    'c:1': card(1, '2026-11-15'),
    'd:1': card(1, '2026-11-16'),
    'e:1': card(3, '2026-11-01'),
    'gone:1': card(1, '2026-11-01'),
  };
  const known = (k: string): boolean => !k.startsWith('gone');

  it('sorts by due, then box, then key, and filters unknown keys', () => {
    expect(dueKeys(recap, '2026-11-15', known, Infinity)).toEqual(['e:1', 'a:2', 'b:1', 'a:1', 'c:1']);
  });

  it('limits to a session by default', () => {
    const many: Record<string, RecapCardState> = {};
    for (let i = 0; i < 9; i++) many[`l${i}:c`] = card(1, '2026-11-01');
    expect(dueKeys(many, '2026-11-15', () => true)).toHaveLength(5);
    expect(dueKeys(many, '2026-11-15', () => true, 2)).toEqual(['l0:c', 'l1:c']);
  });

  it('nextDue gives the earliest known due date, or null', () => {
    expect(nextDue(recap, known)).toBe('2026-11-01');
    expect(nextDue({ 'x:1': card(1, '2026-12-01'), 'y:1': card(1, '2026-11-20') }, () => true)).toBe('2026-11-20');
    expect(nextDue(recap, () => false)).toBeNull();
    expect(nextDue({}, () => true)).toBeNull();
  });
});
