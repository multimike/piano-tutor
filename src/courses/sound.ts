/**
 * "Hear it" sounds for lessons: a SoundSpec becomes NoteEvents for audio.playNotes(notes, bpm).
 * Pure. Sounds never light keys.
 */
import type { Chord, Midi, NoteEvent, Song } from '../core/types';
import { parseChordSymbol, parseNoteName } from '../core/theory';
import { bassNotes, voiceChord } from '../core/voicing';
import { arrange } from '../core/patterns';
import { chartForSpec } from './songs';
import type { SoundSpec } from './types';

type Part = Exclude<SoundSpec, { kind: 'sequence' }>;

const NOTE_VELOCITY = 84;
const RH_VELOCITY = 72;
const BASS_VELOCITY = 76;

interface Rendered {
  notes: NoteEvent[];
  beats: number;
  /** Tempo of the groove's chart (groove parts only). */
  grooveBpm?: number;
}

function handOf(midi: Midi): 'L' | 'R' {
  return midi < 60 ? 'L' : 'R';
}

function renderPart(part: Part, resolve: (id: string) => Song | undefined): Rendered {
  switch (part.kind) {
    case 'notes': {
      const midis = part.notes.map(parseNoteName);
      if (part.together) {
        const beats = part.beats ?? 2;
        return {
          notes: midis.map((midi) => ({ midi, startBeat: 0, beats, hand: handOf(midi), velocity: NOTE_VELOCITY })),
          beats: midis.length ? beats : 0,
        };
      }
      const beats = part.beats ?? 1;
      return {
        notes: midis.map((midi, i) => ({ midi, startBeat: i * beats, beats, hand: handOf(midi), velocity: NOTE_VELOCITY })),
        beats: midis.length * beats,
      };
    }
    case 'chords': {
      const beats = part.beats ?? 2;
      const notes: NoteEvent[] = [];
      let previous: Midi[] | undefined;
      part.chords.forEach((symbol, i) => {
        const chord: Chord = parseChordSymbol(symbol);
        const start = i * beats;
        const rh = voiceChord(chord, previous ? { previous } : {});
        previous = rh;
        const bass = bassNotes(chord, { lowest: 48 })[0];
        notes.push({ midi: bass, startBeat: start, beats, hand: 'L', velocity: BASS_VELOCITY });
        rh.forEach((midi, j) => {
          const offset = part.broken ? Math.min(j * 0.5, beats) : 0;
          notes.push({ midi, startBeat: start + offset, beats: Math.max(0.25, beats - offset), hand: 'R', velocity: RH_VELOCITY });
        });
      });
      return { notes, beats: part.chords.length * beats };
    }
    case 'groove': {
      const chart = chartForSpec(part.chart, part.styleId, resolve);
      const arr = arrange(chart, part.styleId);
      const bpb = arr.chart.beatsPerBar;
      const end = Math.min(arr.totalBeats, (part.bars ?? 2) * bpb);
      const hands = part.hands ?? 'both';
      const notes = arr.notes
        .filter((n) => n.startBeat < end - 1e-9)
        .filter((n) => hands === 'both' || (hands === 'left' ? n.hand === 'L' : n.hand === 'R'))
        .map((n) => ({ ...n, beats: Math.min(n.beats, end - n.startBeat) }));
      return { notes, beats: end, grooveBpm: chart.bpm };
    }
  }
}

/**
 * Notes (beats from 0, sorted) and the tempo for a SoundSpec.
 * - notes: one after another, `beats` each (default 1); `together` = one block, 2 beats by default.
 * - chords: each chord voiced in the right hand (voice-led from the previous one) plus its bass note from
 *   C3 up, `beats` each (default 2); `broken` staggers the right hand by half a beat.
 * - groove: the style's arrangement of the chart, cut to the first `bars` (default 2), filtered by hand.
 * - sequence: parts one after another with `gapBeats` (default 1) between them.
 * bpm = spec.bpm, else the (first) groove chart's bpm, else 80.
 */
export function soundNotes(spec: SoundSpec, resolve: (id: string) => Song | undefined): { notes: NoteEvent[]; bpm: number } {
  const parts: Part[] = spec.kind === 'sequence' ? spec.parts : [spec];
  const gap = spec.kind === 'sequence' ? Math.max(0, spec.gapBeats ?? 1) : 0;
  const notes: NoteEvent[] = [];
  let offset = 0;
  let grooveBpm: number | undefined;
  parts.forEach((part, i) => {
    const r = renderPart(part, resolve);
    if (grooveBpm === undefined && r.grooveBpm !== undefined) grooveBpm = r.grooveBpm;
    for (const n of r.notes) notes.push({ ...n, startBeat: n.startBeat + offset });
    offset += r.beats + (i < parts.length - 1 ? gap : 0);
  });
  notes.sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
  return { notes, bpm: spec.bpm ?? grooveBpm ?? 80 };
}
