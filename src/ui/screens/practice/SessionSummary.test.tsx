// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { findSong } from '../../../core/curriculum';
import type { SessionStats, SessionSummary } from '../../../core/types';
import { newSongProgress } from '../../../practice/coach';
import { createTestServices, renderWithApp, settle } from '../../testUtils';
import { PracticeSummary } from './SessionSummary';
import type { SessionResult } from './usePracticeSession';

const SONG_ID = 'prog-pop-axis';

function stats(over: Partial<SessionStats> = {}): SessionStats {
  return {
    stepsTotal: 12, stepsHit: 11, wrongNotes: 1, timingErrorsMs: [], transitions: [], accuracy: 11 / 12,
    velocityStdDev: 5, durationMs: 60000, ...over,
  };
}

describe('PracticeSummary', () => {
  it('a slow try is not reported as a tempo increase (compares with the saved tempo)', async () => {
    const song = findSong(SONG_ID)!;
    const services = createTestServices();
    const profile = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(profile.id);
    const before = { ...newSongProgress(SONG_ID, 1), tempoFactor: 0.85 };
    const after = { ...before, tempoFactor: 0.85, sessions: 1 };
    const summary: SessionSummary = {
      id: 's1', songId: SONG_ID, styleId: song.defaultStyleId, mode: 'wait', handsMode: 'both', tempoFactor: 0.6,
      guideLevel: 1, startedAt: '2026-11-14T10:00:00.000Z', stats: stats(),
    };
    const result: SessionResult = { summary, progressBefore: before, progressAfter: after, profileAfter: profile };
    renderWithApp(<PracticeSummary song={song} result={result} onAgain={() => undefined} />, { services, withProfile: false });
    await settle();
    expect(screen.queryByText(/up from 60%/)).toBeNull();
    expect(screen.getByText(/same again/)).toBeTruthy();
  });
});
