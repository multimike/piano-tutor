import { describe, expect, it } from 'vitest';
import { samePlayed } from './usePracticeSession';

describe('samePlayed', () => {
  it('matches the asked voicing regardless of order', () => {
    expect(samePlayed([65, 37, 49, 61, 68], [37, 49, 61, 65, 68])).toBe(true);
  });
  it('differs when the learner adds a colour note', () => {
    expect(samePlayed([37, 49, 61, 65, 68, 72], [37, 49, 61, 65, 68])).toBe(false);
  });
  it('differs for a different inversion', () => {
    expect(samePlayed([37, 49, 65, 68, 73], [37, 49, 61, 65, 68])).toBe(false);
  });
});
