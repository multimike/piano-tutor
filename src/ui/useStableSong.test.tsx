// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { findSong } from '../core/curriculum';
import type { Song } from '../core/types';
import { useProfile } from './AppContext';
import { useStableSong } from './hooks';
import { localDate } from '../profile/store';
import { renderWithApp, settle } from './testUtils';

vi.mock('../courses/registry', async () => (await import('./screens/lesson/testCourse')).mockRegistry());

const SONG_ID = 'course-tc-practice--c1';

describe('useStableSong', () => {
  it('keeps the same course Song across profile writes (a running Colour lab loop is not restarted)', async () => {
    // Precondition: a course song is rebuilt on every lookup.
    expect(findSong(SONG_ID)).not.toBe(findSong(SONG_ID));
    const seen: (Song | undefined)[] = [];
    function Probe() {
      const profile = useProfile();
      seen.push(useStableSong(SONG_ID, profile));
      return null;
    }
    const { services, profile } = renderWithApp(<Probe />);
    await settle();
    const before = seen.length;
    act(() => { services.profiles.saveLessonStep(profile!.id, 'tc', 'tc-practice', 'c1', localDate(new Date()), { stepId: 'c1', score: 1 }); });
    act(() => { services.profiles.markColourTried(profile!.id, 'maj7'); });
    expect(seen.length).toBeGreaterThan(before);
    expect(seen[0]).toBeDefined();
    expect(new Set(seen).size).toBe(1);
  });

  it('unknown songs give undefined', async () => {
    let got: Song | undefined = {} as Song;
    function Probe() {
      got = useStableSong('nope', useProfile());
      return null;
    }
    renderWithApp(<Probe />);
    await settle();
    expect(got).toBeUndefined();
  });
});
