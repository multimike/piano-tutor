import { describe, expect, it } from 'vitest';
import {
  COURSE_SONG_PREFIX,
  JAM_SONG_PREFIX,
  PATH_SONG_PREFIX,
  courseSongId,
  isCourseSongId,
  isExerciseSongId,
  isJamSongId,
  isPathSongId,
  jamSongId,
  parseCourseSongId,
  parseJamSongId,
} from './songIds';

describe('jam song ids', () => {
  it('round-trips progression, key and style', () => {
    const id = jamSongId('pop-axis', 'G', 'broken-octave');
    expect(id).toBe('jam-pop-axis--G--broken-octave');
    expect(id.startsWith(JAM_SONG_PREFIX)).toBe(true);
    expect(parseJamSongId(id)).toEqual({ progressionId: 'pop-axis', key: 'G', styleId: 'broken-octave' });
    expect(parseJamSongId(jamSongId('minor-sway', 'E', 'kick-bass'))).toEqual({ progressionId: 'minor-sway', key: 'E', styleId: 'kick-bass' });
  });

  it('rejects malformed ids', () => {
    for (const bad of ['jam-a--G', 'jam-a--G--s--x', 'jam---G--s', 'jam-a----s', 'jam-a--G--', 'pp-a--G--s']) {
      expect(parseJamSongId(bad), bad).toBeNull();
    }
  });

  it('does not validate the key spelling (callers do)', () => {
    expect(parseJamSongId('jam-a--H--s')).toEqual({ progressionId: 'a', key: 'H', styleId: 's' });
  });

  it('isJamSongId checks the prefix only', () => {
    expect(isJamSongId('jam-x')).toBe(true);
    expect(isJamSongId('prog-pop-axis')).toBe(false);
    expect(isJamSongId('course-a--b')).toBe(false);
  });

  it('jam songs are not exercises', () => {
    expect(isExerciseSongId('jam-pop-axis--G--pulse')).toBe(false);
  });
});

describe('course and path helpers (unchanged)', () => {
  it('build and parse course ids', () => {
    expect(courseSongId('rp-pulse', 'pr1')).toBe(`${COURSE_SONG_PREFIX}rp-pulse--pr1`);
    expect(parseCourseSongId('course-rp-pulse--pr1')).toEqual({ lessonId: 'rp-pulse', stepId: 'pr1' });
    expect(parseCourseSongId('course-a--b--c')).toBeNull();
    expect(parseCourseSongId('course---b')).toBeNull();
    expect(parseCourseSongId('course-a--')).toBeNull();
    expect(parseCourseSongId('path-a--b')).toBeNull();
  });

  it('classify path and course ids as exercises', () => {
    expect(isPathSongId(`${PATH_SONG_PREFIX}step-1`)).toBe(true);
    expect(isCourseSongId('course-a--b')).toBe(true);
    expect(isExerciseSongId('path-step-1')).toBe(true);
    expect(isExerciseSongId('course-a--b')).toBe(true);
    expect(isExerciseSongId('prog-pop-axis')).toBe(false);
  });
});
