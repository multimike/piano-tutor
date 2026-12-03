/**
 * Playing levels: one tap in Practice sets hands, mode, speed (and, with a lit-key keyboard, the lights)
 * together. Every setting can still be changed afterwards. Pure.
 *
 *  1 First go       right hand · the band waits      · 60%  · easy chords
 *  2 With the band  right hand · the band plays on   · 70%  · easy chords
 *  3 Both hands     both hands · the band plays on   · 80%
 *  4 Performer      both hands · full speed (with lit keys: only the chord changes light up)
 * "Easy chords" (core/easyChords: G7 → G …) only matters for songs that have such chords.
 *
 * The level a session counts for comes from how it was played (levelPlayed), so changing a setting by
 * hand still counts: e.g. both hands in play-along at full speed is level 4, whatever the lights.
 */
import type { GuideLevel, HandsMode, PracticeMode, SessionSummary } from '../core/types';

export type PlayLevel = 1 | 2 | 3 | 4;

export interface LevelPreset {
  level: PlayLevel;
  title: string;
  hands: HandsMode;
  mode: PracticeMode;
  tempo: number;
  /** The lights for this level when a lit-key keyboard is set up (without one the help is left alone). */
  guide: GuideLevel;
  /** Play sevenths and other extended chords as plain triads (songs that have them). */
  easy: boolean;
}

export const PLAY_LEVELS: readonly LevelPreset[] = [
  { level: 1, title: 'First go', hands: 'right', mode: 'wait', tempo: 0.6, guide: 0, easy: true },
  { level: 2, title: 'With the band', hands: 'right', mode: 'playalong', tempo: 0.7, guide: 0, easy: true },
  { level: 3, title: 'Both hands', hands: 'both', mode: 'playalong', tempo: 0.8, guide: 0, easy: false },
  { level: 4, title: 'Performer', hands: 'both', mode: 'playalong', tempo: 1, guide: 1, easy: false },
];

/** One short line under a level's title (`hardChords`: the song has chords that easy chords simplify). */
export function levelDetail(p: LevelPreset, litKeys: boolean, hardChords = false): string {
  const easy = hardChords && p.easy ? ' · easy chords' : '';
  switch (p.level) {
    case 1: return `Right hand · the band waits for you${easy}`;
    case 2: return `Right hand · the band plays on${easy}`;
    case 3: return hardChords ? 'Both hands · all the chords' : 'Both hands · the band plays on';
    case 4: return litKeys ? 'Both hands · full speed · fewer lights' : 'Both hands · full speed';
  }
}

/**
 * The preset the current settings match, or null. Lights only count with lit keys (at least the level's
 * fade — a guide faded further by the coach still matches), and easy chords only for songs that have
 * chords to simplify.
 */
export function levelOfSettings(
  s: { hands: HandsMode; mode: PracticeMode; tempo: number; guide: GuideLevel; easy: boolean },
  litKeys: boolean,
  hardChords = false,
): PlayLevel | null {
  const p = PLAY_LEVELS.find(l =>
    l.hands === s.hands && l.mode === s.mode && Math.abs(l.tempo - s.tempo) < 0.005
    && (!litKeys || s.guide >= l.guide) && (!hardChords || l.easy === s.easy));
  return p ? p.level : null;
}

/** The level a session was played at, from its hands, mode and speed (easy chords count for level 2 at most). */
export function levelPlayed(s: Pick<SessionSummary, 'handsMode' | 'mode' | 'tempoFactor' | 'easyChords'>): PlayLevel {
  if (s.handsMode === 'both' && s.mode === 'playalong' && !s.easyChords) return s.tempoFactor >= 0.95 - 1e-9 ? 4 : 3;
  if (s.mode === 'playalong') return 2;
  return 1;
}
