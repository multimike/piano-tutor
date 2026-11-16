/**
 * Pure helpers behind the Path screen: chapters derived from the learning-path data, and per-step
 * display details (style name, key, numerals, chord symbols).
 *
 * Chapter grouping (data-driven, no step ids hard-coded):
 *  1. The opening run on the first progression in the first key is "First loop".
 *  2. The rest is grouped by key signature (C major / A minor share one, F major / D minor another…),
 *     since moving to a new key signature is the biggest change a learner feels.
 *  3. Groups shorter than 3 steps merge into a neighbour; groups longer than 6 are split evenly.
 *  4. Each chapter is named after what is mostly new in it (orders, grooves, keys, sounds).
 */
import { LEARNING_PATH, getProgression, songForPathStep } from '../../../core/curriculum';
import { getStyle, hasStyle } from '../../../core/patterns';
import { chartSymbols, keyDisplayName, keyToPc } from '../../../core/theory';
import type { KeyName, Mode, PathStep } from '../../../core/types';

export interface StepInfo {
  step: PathStep;
  /** 1-based position on the whole path. */
  number: number;
  styleName: string;
  keyLabel: string;
  numerals: string;
  /** Distinct chord symbols used, in order of first appearance. */
  chords: string[];
  progressionName: string;
  /** What this step introduces compared with everything before it. */
  newStyle: boolean;
  newProgression: boolean;
  newKey: boolean;
}

export interface Chapter {
  id: string;
  title: string;
  /** One line about what is new, e.g. "New: Waltz, Broken ballad · Key of G major". */
  summary: string;
  steps: StepInfo[];
}

const MIN_CHAPTER = 3;
const MAX_CHAPTER = 6;

function modeOf(step: PathStep): Mode {
  try {
    return getProgression(step.progressionId).mode;
  } catch {
    return 'major';
  }
}

function keyLabel(key: KeyName, mode: Mode): string {
  return `${keyDisplayName(key, mode)} ${mode}`;
}

/** Sharps (positive) or flats (negative) in the key signature. */
function keySignature(key: KeyName, mode: Mode): number {
  const majorTonic = (keyToPc(key) + (mode === 'minor' ? 3 : 0)) % 12;
  // Circle of fifths position: C=0, G=1, D=2 … F=-1, Bb=-2 … (Gb/F# counted as 6 flats).
  const fifths = (majorTonic * 7) % 12;
  return fifths > 5 ? fifths - 12 : fifths;
}

function chordsFor(step: PathStep): string[] {
  try {
    return [...new Set(chartSymbols(songForPathStep(step).chart))];
  } catch {
    return [];
  }
}

export function describeSteps(path: PathStep[] = LEARNING_PATH): StepInfo[] {
  const styles = new Set<string>();
  const progs = new Set<string>();
  const keys = new Set<string>();
  return path.map((step, i) => {
    const mode = modeOf(step);
    const k = keyLabel(step.key, mode);
    let progressionName = step.progressionId;
    let numerals = '';
    try {
      const p = getProgression(step.progressionId);
      progressionName = p.name;
      numerals = p.numerals.join(' – ');
    } catch {
      // Unknown progression: show what we have.
    }
    const info: StepInfo = {
      step,
      number: i + 1,
      styleName: hasStyle(step.styleId) ? getStyle(step.styleId).name : step.styleId,
      keyLabel: k,
      numerals,
      chords: chordsFor(step),
      progressionName,
      newStyle: i > 0 && !styles.has(step.styleId),
      newProgression: i > 0 && !progs.has(step.progressionId),
      newKey: i > 0 && !keys.has(k),
    };
    styles.add(step.styleId);
    progs.add(step.progressionId);
    keys.add(k);
    return info;
  });
}

function splitEvenly<T>(items: T[]): T[][] {
  if (items.length <= MAX_CHAPTER) return [items];
  const parts = Math.ceil(items.length / MAX_CHAPTER);
  const size = Math.ceil(items.length / parts);
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type Theme = 'orders' | 'grooves' | 'keys' | 'sounds';
const THEME_TITLE: Record<Theme, string> = {
  orders: 'New orders',
  grooves: 'New grooves',
  keys: 'New keys',
  sounds: 'New sounds',
};
// Preferred on ties.
const THEME_PRIORITY: Theme[] = ['grooves', 'keys', 'orders', 'sounds'];

function summarise(steps: StepInfo[]): string {
  const parts: string[] = [];
  const progs = steps.filter(s => s.newProgression).map(s => s.progressionName);
  const styles = steps.filter(s => s.newStyle).map(s => s.styleName);
  const keys = steps.filter(s => s.newKey).map(s => s.keyLabel);
  if (progs.length) parts.push(`${progs.join(', ')}`);
  if (styles.length) parts.push(`${styles.join(', ')}`);
  if (keys.length) parts.push(`${keys.length === 1 ? 'key of' : 'keys of'} ${keys.join(', ')}`);
  return parts.length ? `New here: ${parts.join(' · ')}` : 'Old friends, played a new way';
}

export function buildChapters(path: PathStep[] = LEARNING_PATH): Chapter[] {
  const infos = describeSteps(path);
  if (infos.length === 0) return [];

  // 1. Opening run: same progression and key as step 1.
  const first = infos[0];
  let openLen = 1;
  while (
    openLen < infos.length && openLen < MAX_CHAPTER &&
    infos[openLen].step.progressionId === first.step.progressionId && infos[openLen].keyLabel === first.keyLabel
  ) openLen++;
  const groups: StepInfo[][] = [infos.slice(0, openLen)];

  // 2. Group the rest by key signature (consecutive runs).
  const runs: StepInfo[][] = [];
  for (const info of infos.slice(openLen)) {
    const sig = keySignature(info.step.key, modeOf(info.step));
    const last = runs[runs.length - 1];
    if (last && keySignature(last[0].step.key, modeOf(last[0].step)) === sig) last.push(info);
    else runs.push([info]);
  }

  // 3. Merge short runs: consecutive short runs join each other, then a short run joins its
  //    previous neighbour when that fits, else the next one.
  const merged: StepInfo[][] = [];
  for (const run of runs) {
    const prev = merged[merged.length - 1];
    if (prev && (run.length < MIN_CHAPTER || prev.length < MIN_CHAPTER) && prev.length + run.length <= MAX_CHAPTER) {
      prev.push(...run);
    } else {
      merged.push([...run]);
    }
  }
  for (const g of merged) groups.push(...splitEvenly(g));

  // 4. Name chapters.
  const used = new Set<string>();
  return groups.map((steps, i) => {
    let title: string;
    if (i === 0) {
      title = 'First loop';
    } else {
      const p = steps.filter(s => s.newProgression).length;
      const s = steps.filter(x => x.newStyle).length;
      const k = steps.filter(x => x.newKey).length;
      const score: Record<Theme, number> = { orders: k === 0 ? p : 0, sounds: k > 0 ? p : 0, grooves: s, keys: k };
      const ranked = [...THEME_PRIORITY].sort((a, b) => score[b] - score[a] || THEME_PRIORITY.indexOf(a) - THEME_PRIORITY.indexOf(b));
      const pick = ranked.find(t => !used.has(THEME_TITLE[t]));
      title = pick ? THEME_TITLE[pick] : `More to explore`;
    }
    if (used.has(title)) title = `${title} ${i + 1}`;
    used.add(title);
    return {
      id: `chapter-${i + 1}`,
      title,
      summary: i === 0 ? `${first.progressionName} in ${first.keyLabel} — the loop everything else builds on` : summarise(steps),
      steps,
    };
  });
}

export type StepState = 'done' | 'next' | 'later';

export function stepState(stepId: string, completed: ReadonlySet<string>, nextId: string | null): StepState {
  if (completed.has(stepId)) return 'done';
  return stepId === nextId ? 'next' : 'later';
}
