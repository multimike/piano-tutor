import { describe, it, expect } from 'vitest';
import type { NoteEvent } from '../core/types';
import { chartSymbols } from '../core/theory';
import {
  MAX_BACKING_NOTES,
  importSongFromMidi,
  isDrumTrack,
  parseMidiFile,
  suggestTrackRoles,
  trackSoundFor,
  type ParsedMidi,
} from './midiFile';

// ─── Small multi-track SMF builder ──────────────────────────────────────────

function vlq(v: number): number[] {
  const out = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return out;
}

function chunk(id: string, body: number[]): number[] {
  const len = body.length;
  return [...[...id].map((c) => c.charCodeAt(0)), (len >>> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff, ...body];
}

const TPQ = 480;

function smf(tracks: number[][]): Uint8Array {
  const header = chunk('MThd', [0, 1, 0, tracks.length, (TPQ >> 8) & 0xff, TPQ & 0xff]);
  return new Uint8Array([...header, ...tracks.flatMap((t) => chunk('MTrk', t))]);
}

type Ev = { tick: number; bytes: number[] };

/** Absolute-tick events → one track chunk body (note-offs before note-ons at equal ticks). */
function track(events: Ev[], name?: string): number[] {
  const order = (b: number[]): number => ((b[0] & 0xf0) === 0x80 ? 0 : (b[0] & 0xf0) === 0xc0 ? 1 : 2);
  const sorted = [...events].sort((a, b) => a.tick - b.tick || order(a.bytes) - order(b.bytes));
  const out: number[] = name ? [0, 0xff, 0x03, name.length, ...[...name].map((c) => c.charCodeAt(0))] : [];
  let last = 0;
  for (const e of sorted) {
    out.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  return [...out, 0, 0xff, 0x2f, 0];
}

const noteEv = (midi: number, beat: number, beats: number, ch = 0): Ev[] => [
  { tick: Math.round(beat * TPQ), bytes: [0x90 | ch, midi, 80] },
  { tick: Math.round((beat + beats) * TPQ), bytes: [0x80 | ch, midi, 0] },
];
const programEv = (program: number, ch = 0, beat = 0): Ev => ({ tick: beat * TPQ, bytes: [0xc0 | ch, program] });

/** C – G – Am – F, one whole-note chord per bar (bass + triad), starting at `from`. */
const CHORDS = [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]];
const progression = (from: number) => CHORDS.flatMap((c, i) => c.flatMap((m) => noteEv(m, from + 4 * i, 4)));

/** FNV-1a 32-bit, exactly as the importer hashed files before backing tracks existed. */
function legacyHash(bytes: Uint8Array, tracks: number[]): string {
  let h = 0x811c9dc5;
  for (const b of [...bytes, ...tracks.flatMap((i) => [i & 0xff, (i >> 8) & 0xff])]) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// ─── Programs ───────────────────────────────────────────────────────────────

describe('parseMidiFile: programs', () => {
  it('reports the first program change on each track\'s channel, null without one', () => {
    const data = smf([
      track([], 'Conductor'),
      track([programEv(0), ...noteEv(60, 0, 1), programEv(5, 0, 1)], 'Piano'),
      track([programEv(52, 1), ...noteEv(72, 0, 1, 1)], 'Voice'),
      track(noteEv(48, 0, 1, 2), 'Plain'),
    ]);
    const p = parseMidiFile(data);
    expect(p.tracks.map((t) => [t.name, t.program])).toEqual([
      ['Conductor', null],
      ['Piano', 0],
      ['Voice', 52],
      ['Plain', null],
    ]);
  });

  it('falls back on a program set for the channel in another chunk', () => {
    const data = smf([track([programEv(89, 3)], 'Setup'), track(noteEv(60, 0, 1, 3), 'Pads')]);
    expect(parseMidiFile(data).tracks.map((t) => t.program)).toEqual([null, 89]);
  });

  it('gives each channel of a split track its own program', () => {
    const data = smf([track([programEv(0, 0), programEv(33, 1), ...noteEv(64, 0, 1, 0), ...noteEv(36, 0, 1, 1)], 'All')]);
    expect(parseMidiFile(data).tracks.map((t) => [t.name, t.program])).toEqual([
      ['All (ch 1)', 0],
      ['All (ch 2)', 33],
    ]);
  });
});

// ─── Role suggestion ────────────────────────────────────────────────────────

const note = (midi = 60, startBeat = 0): NoteEvent => ({ midi, startBeat, beats: 1, hand: 'R', velocity: 80 });
const t = (name: string, program: number | null = null, count = 4): ParsedMidi['tracks'][number] => ({
  name,
  channel: count > 0 ? 1 : null,
  program,
  notes: Array.from({ length: count }, (_, i) => note(60, i)),
});

describe('suggestTrackRoles', () => {
  it('a band file: Piano to learn, Voice sung, Pads as backing', () => {
    expect(suggestTrackRoles([t('Piano'), t('Voice'), t('Pads')])).toEqual(['learn', 'singer', 'backing']);
  });

  it('reads common names case-insensitively, with or without a channel suffix', () => {
    expect(suggestTrackRoles([t('Grand Piano'), t('Lead Vocal'), t('STRINGS'), t('Bass'), t('Voice (ch 2)')]))
      .toEqual(['learn', 'singer', 'backing', 'backing', 'singer']);
    expect(suggestTrackRoles([t('Piano_RH'), t('melody'), t('Synth Pad 2'), t('Acoustic Guitar'), t('Choir')]))
      .toEqual(['learn', 'singer', 'backing', 'backing', 'backing']);
  });

  it('piano words win over hand and band words', () => {
    expect(suggestTrackRoles([t('Piano RH'), t('Piano LH'), t('Strings')])).toEqual(['learn', 'learn', 'backing']);
    expect(suggestTrackRoles([t('Piano Bass'), t('Synth Keys'), t('Voice')])).toEqual(['learn', 'learn', 'singer']);
  });

  it('hand names alone are learnt', () => {
    expect(suggestTrackRoles([t('Right'), t('Left'), t('Vox')])).toEqual(['learn', 'learn', 'singer']);
    expect(suggestTrackRoles([t('Upper'), t('Lower')])).toEqual(['learn', 'learn']);
  });

  it('"Bass" is the band\'s bass, unless it is a piano score\'s left hand', () => {
    expect(suggestTrackRoles([t('Piano'), t('Bass', 33)])).toEqual(['learn', 'backing']);
    expect(suggestTrackRoles([t('Treble'), t('Bass')])).toEqual(['learn', 'learn']);
    expect(suggestTrackRoles([t('Melody'), t('Bass', 0)])).toEqual(['learn', 'learn']);
    expect(suggestTrackRoles([t('Treble'), t('Synth Bass')])).toEqual(['learn', 'backing']);
  });

  it('a piano score\'s "Melody" stays to learn; next to a named piano (or on a non-piano program) it is the singer', () => {
    // Regression: two-staff piano exports lost their right hand to the Singer role.
    expect(suggestTrackRoles([t('Right Hand Melody', 0), t('Left Hand', 0)])).toEqual(['learn', 'learn']);
    expect(suggestTrackRoles([t('Right Hand Melody'), t('Left Hand')])).toEqual(['learn', 'learn']);
    for (const other of ['Chords', 'Accompaniment', 'Bass']) {
      expect(suggestTrackRoles([t('Melody', 0), t(other, 0)])).toEqual(['learn', 'learn']);
      expect(suggestTrackRoles([t('Melody'), t(other)])).toEqual(['learn', 'learn']);
    }
    // Band files keep the sung melody.
    expect(suggestTrackRoles([t('Piano'), t('Melody'), t('Pads')])).toEqual(['learn', 'singer', 'backing']);
    expect(suggestTrackRoles([t('Piano', 0), t('Melody', 73)])).toEqual(['learn', 'singer']);
    // A hand word keeps any sung-sounding name on the piano.
    expect(suggestTrackRoles([t('Voice RH'), t('Voice LH')])).toEqual(['learn', 'learn']);
    expect(suggestTrackRoles([t('Piano'), t('Voice', 0)])).toEqual(['learn', 'singer']);
  });

  it('drum and percussion parts off channel 10 are left out (the app plays its own drums)', () => {
    // Regression: they defaulted to Backing and droned kick/snare/hat keys as pitched pad notes.
    expect(suggestTrackRoles([t('Piano', 0), t('Drums'), t('Perc', 115), t('Kick'), t('Voice')]))
      .toEqual(['learn', 'skip', 'skip', 'skip', 'singer']);
    expect(suggestTrackRoles([t('Piano', 0), t('', 118)])).toEqual(['learn', 'skip']);
    expect(isDrumTrack({ name: 'Drum Kit (ch 16)', program: null })).toBe(true);
    expect(isDrumTrack({ name: 'Percussion', program: 0 })).toBe(true);
    expect(isDrumTrack({ name: 'Strings', program: 48 })).toBe(false);
    // A drums-only file still has something to learn.
    expect(suggestTrackRoles([t('Drums')])).toEqual(['learn']);
    expect(suggestTrackRoles([t('Drums', null, 2), t('Melody', 73, 8)])).toEqual(['skip', 'learn']);
  });

  it('unnamed tracks use their General MIDI program', () => {
    expect(suggestTrackRoles([t('', 0), t('', 33), t('', 48), t('', 52), t('', 89), t('', 85), t('Track 7', 19), t('', 26)]))
      .toEqual(['learn', 'backing', 'backing', 'singer', 'backing', 'singer', 'backing', 'backing']);
  });

  it('unknown tracks are learnt only when nothing else is', () => {
    // Trumpet (56) and no program say nothing: backing next to a piano, learnt on their own.
    expect(suggestTrackRoles([t('Piano'), t('', 56), t('Track 3')])).toEqual(['learn', 'backing', 'backing']);
    expect(suggestTrackRoles([t('', null), t('', null)])).toEqual(['learn', 'learn']);
    expect(suggestTrackRoles([t('Voice'), t('', 56)])).toEqual(['singer', 'learn']);
  });

  it('tracks without notes are skipped', () => {
    expect(suggestTrackRoles([t('Conductor', null, 0), t('Piano'), t('Voice', 52, 0)])).toEqual(['skip', 'learn', 'skip']);
    expect(suggestTrackRoles([])).toEqual([]);
    expect(suggestTrackRoles([t('Tempo', null, 0)])).toEqual(['skip']);
  });

  it('always leaves at least one track to learn: the busiest non-singer track', () => {
    expect(suggestTrackRoles([t('Strings', null, 5), t('Bass', 33, 12), t('Voice', null, 30)]))
      .toEqual(['backing', 'learn', 'singer']);
  });

  it('all singers: the busiest one becomes the part to learn', () => {
    expect(suggestTrackRoles([t('Voice', null, 10), t('Vocals', null, 20), t('Choir Aahs', 52, 0)]))
      .toEqual(['singer', 'learn', 'skip']);
  });
});

describe('trackSoundFor', () => {
  it('reads the name first', () => {
    expect(trackSoundFor({ name: 'Bass', program: 0 })).toBe('bass');
    expect(trackSoundFor({ name: 'Synth Bass (ch 3)', program: null })).toBe('bass');
    expect(trackSoundFor({ name: 'Lead Vocal', program: 48 })).toBe('voice');
    expect(trackSoundFor({ name: 'Flute', program: null })).toBe('voice');
    expect(trackSoundFor({ name: 'Electric Piano', program: 89 })).toBe('piano');
    expect(trackSoundFor({ name: 'Acoustic Guitar', program: null })).toBe('piano');
    expect(trackSoundFor({ name: 'Strings', program: 0 })).toBe('pad');
    expect(trackSoundFor({ name: 'Organ', program: null })).toBe('pad');
  });

  it('then the General MIDI program, else a pad', () => {
    expect(trackSoundFor({ name: '', program: 34 })).toBe('bass');
    expect(trackSoundFor({ name: '', program: 53 })).toBe('voice');
    expect(trackSoundFor({ name: '', program: 73 })).toBe('voice'); // flute
    expect(trackSoundFor({ name: '', program: 25 })).toBe('piano'); // steel guitar
    expect(trackSoundFor({ name: '', program: 11 })).toBe('piano'); // vibraphone
    expect(trackSoundFor({ name: '', program: 48 })).toBe('pad'); // string ensemble
    expect(trackSoundFor({ name: '', program: 19 })).toBe('pad'); // church organ
    expect(trackSoundFor({ name: '', program: null })).toBe('pad');
  });
});

// ─── Import with backing / singer tracks ────────────────────────────────────

describe('importSongFromMidi: backing and singer tracks', () => {
  // Track 0: tempo/conductor; 1: piano with a 1-beat pickup; 2: pads; 3: voice.
  const piano = track([programEv(0), ...noteEv(67, 0, 1), ...progression(1)], 'Piano');
  const pads = track([programEv(89, 1), ...noteEv(55, 0, 1, 1), ...noteEv(52, 1, 4, 1), ...noteEv(53, 15, 4, 1), ...noteEv(57, 17, 2, 1)], 'Pads');
  const voice = track([...noteEv(72, 1, 2, 2), ...noteEv(74, 3, 1, 2)], 'Voice');
  const data = smf([track([], 'Song'), piano, pads, voice]);

  it('a backing note played with a reference note lands on the same beat (same pickup shift)', () => {
    const song = importSongFromMidi(data, { title: 'Band', tracks: [1], backing: [{ index: 2, role: 'backing' }, { index: 3, role: 'singer' }] });
    expect(song.notes).toMatch(/1-beat pickup/);
    const refPickup = song.reference!.find((x) => x.midi === 67 && x.beats === 1)!;
    const refBass = song.reference!.find((x) => x.midi === 48)!;
    expect(refPickup.startBeat).toBe(3);
    expect(refBass.startBeat).toBe(4);
    const [band, singer] = song.backingTracks!;
    expect(band).toMatchObject({ name: 'Pads', role: 'backing', sound: 'pad' });
    expect(band.notes.find((x) => x.midi === 55)!.startBeat).toBe(refPickup.startBeat);
    expect(band.notes.find((x) => x.midi === 52)!.startBeat).toBe(refBass.startBeat);
    expect(singer).toMatchObject({ name: 'Voice', role: 'singer', sound: 'voice' });
    expect(singer.notes.map((x) => [x.midi, x.startBeat, x.beats])).toEqual([[72, 4, 2], [74, 6, 1]]);
    expect(song.notes).toMatch(/Play-along: band “Pads”; singer “Voice”\./);
  });

  it('backing notes after the part to learn make the song longer (never cut), and never carry a left hand', () => {
    const plain = importSongFromMidi(data, { title: 'Band', tracks: [1] });
    expect(plain.chart.totalBeats).toBe(20);
    const song = importSongFromMidi(data, { title: 'Band', tracks: [1], backing: [{ index: 2, role: 'backing' }] });
    const band = song.backingTracks![0].notes;
    // 53 at file beat 15 → song beat 18, 4 beats long; 57 at 17 → 20: both kept whole.
    expect(band.map((x) => [x.midi, x.startBeat, x.beats])).toEqual([[55, 3, 1], [52, 4, 4], [53, 18, 4], [57, 20, 2]]);
    expect(band.every((x) => x.hand === 'R')).toBe(true);
    // The song runs to the end of the bar the band ends in; the last chord carries on.
    expect(song.chart.totalBeats).toBe(24);
    expect(song.chart.events.slice(0, -1)).toEqual(plain.chart.events.slice(0, -1));
    const last = song.chart.events[song.chart.events.length - 1];
    expect(last.startBeat + last.beats).toBe(24);
    expect(song.reference).toEqual(plain.reference);
    expect(song.notes).toMatch(/plays on for 1 bar after the part to learn ends/);
  });

  it('an outro played only by the band and singer is kept: the loop wraps at the end of the file', () => {
    // Regression: Piano ends at bar 56, Voice and Pads carry an 8-bar outro to bar 64.
    const pianoPart = track(Array.from({ length: 56 }, (_, bar) => CHORDS[bar % 4].flatMap((m) => noteEv(m, bar * 4, 4))).flat(), 'Piano');
    const voicePart = track([...noteEv(72, 220, 2, 1), ...noteEv(74, 222, 10, 1), ...noteEv(76, 252, 4, 1)], 'Voice');
    const padsPart = track(Array.from({ length: 64 }, (_, bar) => noteEv(55, bar * 4, 4, 2)).flat(), 'Pads');
    const file = smf([pianoPart, voicePart, padsPart]);
    const song = importSongFromMidi(file, { title: 'Outro', tracks: [0], backing: [{ index: 1, role: 'singer' }, { index: 2, role: 'backing' }] });
    expect(song.chart.totalBeats).toBe(256);
    const [voice, pads] = song.backingTracks!;
    expect(voice.notes.map((x) => [x.startBeat, x.beats])).toEqual([[220, 2], [222, 10], [252, 4]]);
    expect(pads.notes).toHaveLength(64);
    expect(song.notes).toMatch(/plays on for 8 bars after the part to learn ends/);
  });

  it('leaves the learn part, key and chords untouched, even under a wildly off-key band', () => {
    const clash = track([0, 1, 2, 3].flatMap((bar) => [61, 66, 70, 63].flatMap((m) => noteEv(m, 4 * bar, 4, 4))), 'Strings');
    const file = smf([track(progression(0), 'Piano'), clash]);
    const plain = importSongFromMidi(file, { title: 'C', tracks: [0] });
    const banded = importSongFromMidi(file, { title: 'C', tracks: [0], backing: [{ index: 1, role: 'backing' }] });
    expect(banded.backingTracks![0].notes).toHaveLength(16);
    expect(banded.chart).toEqual(plain.chart);
    expect(chartSymbols(banded.chart)).toEqual(['C', 'G', 'Am', 'F']);
    expect(banded.chart.key).toBe('C');
    expect(banded.reference).toEqual(plain.reference);
    // Learning both shows the clash would change the detection: the backing really is excluded.
    const both = importSongFromMidi(file, { title: 'C', tracks: [0, 1] });
    expect(chartSymbols(both.chart)).not.toEqual(['C', 'G', 'Am', 'F']);
  });

  it('drops tracks left empty, and keeps the id when nothing is backing', () => {
    const plain = importSongFromMidi(data, { title: 'Band', tracks: [1] });
    expect(plain.backingTracks).toBeUndefined();
    expect(plain.id).toBe(`import-band-${legacyHash(data, [1])}`);
    // Conductor (no notes), the learn track itself, out-of-range: nothing left to back.
    const none = importSongFromMidi(data, {
      title: 'Band',
      tracks: [1],
      backing: [{ index: 0, role: 'backing' }, { index: 1, role: 'singer' }, { index: 9, role: 'backing' }],
    });
    expect(none.backingTracks).toBeUndefined();
    expect(none.id).toBe(plain.id);
    expect(none.notes).toBe(plain.notes);
    // A track that only plays after the part to learn is kept, and the song runs on to it.
    const late = smf([track(progression(0), 'Piano'), track(noteEv(60, 30, 1, 1), 'Coda')]);
    const lateSong = importSongFromMidi(late, { title: 'L', tracks: [0], backing: [{ index: 1, role: 'backing' }] });
    expect(lateSong.backingTracks![0].notes.map((x) => x.startBeat)).toEqual([30]);
    expect(lateSong.chart.totalBeats).toBe(32);
    expect(lateSong.id).toBe(importSongFromMidi(late, { title: 'L', tracks: [0] }).id);
  });

  it('the id is the file and the Learn tracks: changing only the play-along roles replaces the same song', () => {
    // Regression: a re-import with another Backing / Singer / Leave-out choice used to add a copy.
    const plain = importSongFromMidi(data, { title: 'Band', tracks: [1] });
    const band = importSongFromMidi(data, { title: 'Band', tracks: [1], backing: [{ index: 2, role: 'backing' }] });
    const sung = importSongFromMidi(data, { title: 'Band', tracks: [1], backing: [{ index: 2, role: 'singer' }] });
    const both = importSongFromMidi(data, { title: 'Band', tracks: [1], backing: [{ index: 2, role: 'backing' }, { index: 3, role: 'singer' }] });
    const ids = new Set([plain.id, band.id, sung.id, both.id]);
    expect(ids.size).toBe(1);
    // Another Learn track is another song.
    expect(importSongFromMidi(data, { title: 'Band', tracks: [1, 2] }).id).not.toBe(plain.id);
    // Same roles, another sound: the same song.
    const again = importSongFromMidi(data, { title: 'Band', tracks: [1], backing: [{ index: 2, role: 'backing', sound: 'piano' }] });
    expect(again.id).toBe(band.id);
    expect(again.backingTracks![0].sound).toBe('piano');
  });

  it('singers always sound as a voice; unnamed tracks are called "Track n"; duplicates keep the first role', () => {
    const file = smf([track(progression(0), 'Piano'), track([programEv(33, 1), ...noteEv(36, 0, 4, 1)])]);
    const song = importSongFromMidi(file, {
      title: 'S',
      tracks: [0],
      backing: [{ index: 1, role: 'singer', sound: 'bass' }, { index: 1, role: 'backing' }],
    });
    expect(song.backingTracks).toHaveLength(1);
    expect(song.backingTracks![0]).toMatchObject({ name: 'Track 2', role: 'singer', sound: 'voice' });
    const asBand = importSongFromMidi(file, { title: 'S', tracks: [0], backing: [{ index: 1, role: 'backing' }] });
    expect(asBand.backingTracks![0].sound).toBe('bass'); // from the GM program
  });

  it(`caps the band at ${MAX_BACKING_NOTES} notes, keeping the earliest across all tracks`, () => {
    const beats = 3200;
    const learn = track(noteEv(60, 0, beats), 'Piano');
    const busy = (ch: number, midi: number): number[] =>
      track(Array.from({ length: beats * 4 }, (_, i) => noteEv(midi, i / 4, 0.25, ch)).flat(), `Busy ${ch}`);
    const song = importSongFromMidi(smf([learn, busy(1, 48), busy(2, 72)]), {
      title: 'Busy',
      tracks: [0],
      backing: [{ index: 1, role: 'backing' }, { index: 2, role: 'backing' }],
    });
    const [a, b] = song.backingTracks!;
    expect(a.notes.length + b.notes.length).toBe(MAX_BACKING_NOTES);
    expect(a.notes.length).toBe(MAX_BACKING_NOTES / 2);
    expect(b.notes.length).toBe(MAX_BACKING_NOTES / 2);
    // Both tracks stop at the same moment.
    expect(a.notes[a.notes.length - 1].startBeat).toBe(b.notes[b.notes.length - 1].startBeat);
    // Regression: the cut used to be silent. The song says where the band stops (bar 626 of 800).
    expect(song.notes).toMatch(new RegExp(`more play-along notes than we can keep \\(${MAX_BACKING_NOTES}\\), so the band and singer stop in bar 626 of 800\\.`));
    expect(song.chart.totalBeats).toBe(beats);
  });
});
