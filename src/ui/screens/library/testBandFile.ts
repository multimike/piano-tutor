/**
 * Test-only: a small generated band file — "Piano" (C – G – Am – F), "Voice" (a sung line on top) and
 * "Pads" (Eb chords, outside the song's key, so detection that wrongly listened to it would show).
 * Made up here note by note: no song content.
 */
const TPQ = 480;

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
  return [...[...id].map(c => c.charCodeAt(0)), (len >>> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff, ...body];
}

type Ev = { tick: number; bytes: number[] };

function track(name: string, events: Ev[]): number[] {
  const order = (b: number[]) => ((b[0] & 0xf0) === 0x80 ? 0 : (b[0] & 0xf0) === 0xc0 ? 1 : 2);
  const sorted = [...events].sort((a, b) => a.tick - b.tick || order(a.bytes) - order(b.bytes));
  const out: number[] = [0, 0xff, 0x03, name.length, ...[...name].map(c => c.charCodeAt(0))];
  let last = 0;
  for (const e of sorted) {
    out.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  return [...out, 0, 0xff, 0x2f, 0];
}

const note = (midi: number, beat: number, beats: number, ch: number): Ev[] => [
  { tick: Math.round(beat * TPQ), bytes: [0x90 | ch, midi, 80] },
  { tick: Math.round((beat + beats) * TPQ), bytes: [0x80 | ch, midi, 0] },
];

/**
 * C – G – Am – F for the piano, a sung line on top, and a pad holding Eb chords (not the song's key).
 * `outroBars`: the voice and pads carry on that many bars after the piano stops. `drums`: adds a
 * "Drums" track on channel 16 (kick / snare / hat keys), as non-GM exports do.
 */
export function bandFile(opts: { outroBars?: number; drums?: boolean } = {}): Uint8Array {
  const outro = opts.outroBars ?? 0;
  const chords = [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]];
  const piano = chords.flatMap((c, bar) => [0, 1, 2, 3].flatMap(b => c.flatMap(m => note(m, bar * 4 + b, 1, 0))));
  const sung = [72, 74, 76, 77, 79, 77, 76, 74];
  const voice = Array.from({ length: 8 + outro * 2 }, (_, i) => note(sung[i % 8], i * 2, 2, 1)).flat();
  const pads = Array.from({ length: 4 + outro }, (_, bar) => [51, 55, 58].flatMap(m => note(m, bar * 4, 4, 2))).flat();
  const tracks = [track('Piano', piano), track('Voice', voice), track('Pads', pads)];
  if (opts.drums) tracks.push(track('Drums', [0, 1, 2, 3, 4, 5, 6, 7].flatMap(b => note(b % 2 === 0 ? 36 : 38, b, 0.25, 15))));
  const header = chunk('MThd', [0, 1, 0, tracks.length, (TPQ >> 8) & 0xff, TPQ & 0xff]);
  return new Uint8Array([...header, ...tracks.flatMap(t => chunk('MTrk', t))]);
}

