// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Midi } from '../../../core/types';
import type { LightDriver } from '../../../lights/drivers';
import { StorageFullError } from '../../../profile/store';
import type { Services } from '../../services';
import { pressKey, renderWithApp, settle } from '../../testUtils';
import { AUTO_STOP_SILENCE_MS, PEDAL_RING_MAX_MS, RecordSnippetModal, defaultSnippetTitle, formatElapsed, kindLabel } from './RecordSnippetModal';

const C = [48, 60, 64, 67];
const G = [43, 59, 62, 67];
const AM = [45, 60, 64, 69];
const F = [41, 60, 65, 69];

afterEach(() => {
  vi.useRealTimers();
});

/** Advance the fake clock (timers and performance.now()) inside act. */
function wait(ms: number): void {
  act(() => { vi.advanceTimersByTime(ms); });
}

/** Let the Record click's await (audio unlock) finish. */
async function flush(): Promise<void> {
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
}

function chord(services: Services, midis: Midi[], holdMs: number): void {
  for (const m of midis) pressKey(services, m, true);
  wait(holdMs);
  for (const m of midis) pressKey(services, m, false);
}

/** C G Am F, a chord on every beat, four beats each (16 beats, 64 notes). */
function playLoop(services: Services, bpm = 100): void {
  const beat = 60_000 / bpm;
  for (const c of [C, G, AM, F]) {
    for (let i = 0; i < 4; i++) {
      chord(services, c, beat * 0.9);
      wait(beat * 0.1);
    }
  }
}

function stubLights(): LightDriver & { render: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> } {
  return { id: 'stub', label: 'Stub', render: vi.fn(), clear: vi.fn(), celebrate: vi.fn(), dispose: vi.fn() };
}

async function setup() {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const r = renderWithApp(<RecordSnippetModal onClose={onClose} onSaved={onSaved} />);
  await settle();
  // Set after the app's lit-key effect ran (it resets services.lights when lit keys are off).
  const lights = stubLights();
  r.services.lights = lights;
  const send = vi.spyOn(r.services.midi, 'send');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  const d = within(screen.getByRole('dialog', { name: 'Record a snippet' }));
  const expectDark = () => {
    expect(lights.render).not.toHaveBeenCalled();
    expect(lights.clear).not.toHaveBeenCalled();
    expect(lights.celebrate).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  };
  return { ...r, onSaved, onClose, d, lights, expectDark };
}

async function startRecording(d: ReturnType<typeof within>): Promise<void> {
  fireEvent.click(d.getByRole('button', { name: /^Record$/ }));
  await flush();
}

const tempoField = (d: ReturnType<typeof within>) => d.getByLabelText('Tempo (bpm)') as HTMLInputElement;
const chordsOf = (d: ReturnType<typeof within>) =>
  within(d.getByRole('list', { name: 'Detected chords' })).getAllByRole('listitem').map(li => li.textContent);

describe('helpers', () => {
  it('formats the elapsed time and names the kinds plainly', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(65_400)).toBe('1:05');
    expect(kindLabel('melody')).toBe('Melody');
    expect(kindLabel('chords')).toBe('Chords');
    expect(kindLabel('mixed')).toBe('Melody and chords');
    expect(defaultSnippetTitle(new Date(2026, 10, 14, 15, 42))).toMatch(/^Snippet .*14/);
  });
});

describe('RecordSnippetModal', () => {
  it('records from the first note, stops after a quiet moment, and saves a recorded song', async () => {
    const { d, services, profile, onSaved, expectDark } = await setup();
    // Ready: says which input is listened to; the click is off by default.
    expect(d.getByText(/computer keyboard/)).toBeTruthy();
    expect((d.getByRole('checkbox', { name: /Play with a click/ }) as HTMLInputElement).checked).toBe(false);

    await startRecording(d);
    expect(d.getByRole('status').textContent).toMatch(/starts with your first note/);
    // No dead time: waiting before the first note isn't counted.
    wait(3_000);
    expect(d.getByText('0:00')).toBeTruthy();

    playLoop(services);
    expect(d.getByRole('status').textContent).toBe('Recording');
    expect(d.getByText('64')).toBeTruthy();
    expect(d.getByText('0:09')).toBeTruthy();

    // A few quiet seconds end the take by itself.
    wait(AUTO_STOP_SILENCE_MS - 1_000);
    expect(d.getByRole('status').textContent).toBe('Recording');
    wait(1_500);
    expect(d.getByRole('heading', { name: 'What we heard' })).toBeTruthy();
    expect(d.getByText(/stopped after a few quiet seconds/)).toBeTruthy();

    expect(d.getByText('C major')).toBeTruthy();
    expect(tempoField(d).value).toBe('100');
    expect((d.getByLabelText('Beats per bar') as HTMLSelectElement).value).toBe('4');
    expect(d.getByText('Chords')).toBeTruthy();
    expect(chordsOf(d)).toEqual(['C', 'G', 'Am', 'F']);
    expect((d.getByLabelText('Title') as HTMLInputElement).value).toMatch(/^Snippet /);

    // Listening works without an AudioContext (and still lights nothing).
    fireEvent.click(d.getByRole('button', { name: /As you played it/ }));
    await flush();
    fireEvent.click(d.getByRole('button', { name: /Tidied up/ }));
    await flush();

    fireEvent.change(d.getByLabelText('Title'), { target: { value: 'My loop' } });
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    expect(onSaved).toHaveBeenCalledTimes(1);

    const saved = services.profiles.get(profile!.id)!;
    expect(saved.importedSongs).toHaveLength(1);
    const song = saved.importedSongs[0];
    expect(song.title).toBe('My loop');
    expect(song.source).toBe('recorded');
    expect(song.defaultStyleId).toBe('reference');
    expect(song.reference!.length).toBe(64);
    expect(song.chart.bpm).toBe(100);
    expect(song.chart.beatsPerBar).toBe(4);
    expect(song.snippet).toMatchObject({ kind: 'chords' });
    expect(song.snippet!.tempoConfidence).toBeGreaterThan(0.5);
    expect(Number.isNaN(Date.parse(song.snippet!.recordedAt))).toBe(false);
    expect(saved.activeSongIds).toContain(song.id);
    expect(onSaved.mock.calls[0][0].id).toBe(song.id);

    expectDark();
  });

  it('re-analyses with a tempo or metre override', async () => {
    const { d, services, profile, expectDark } = await setup();
    await startRecording(d);
    playLoop(services);
    wait(AUTO_STOP_SILENCE_MS + 500);
    expect(tempoField(d).value).toBe('100');

    fireEvent.click(d.getByRole('button', { name: /^Double time: 200 bpm/ }));
    expect(tempoField(d).value).toBe('200');
    expect(d.getByText('200 bpm')).toBeTruthy();
    fireEvent.click(d.getByRole('button', { name: /^Half time: 100 bpm/ }));
    expect(tempoField(d).value).toBe('100');

    // A typed tempo applies on Enter.
    fireEvent.change(tempoField(d), { target: { value: '50' } });
    fireEvent.keyDown(tempoField(d), { key: 'Enter' });
    expect(tempoField(d).value).toBe('50');
    expect(d.getByText('50 bpm')).toBeTruthy();
    expect(chordsOf(d)).not.toEqual(['C', 'G', 'Am', 'F']);

    // Back to what we heard, then three beats a bar.
    fireEvent.click(d.getByRole('button', { name: /^Double time/ }));
    expect(tempoField(d).value).toBe('100');
    fireEvent.change(d.getByLabelText('Beats per bar'), { target: { value: '3' } });
    expect(d.getByText('3 beats a bar')).toBeTruthy();

    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    const song = services.profiles.get(profile!.id)!.importedSongs[0];
    expect(song.chart.beatsPerBar).toBe(3);
    expect(song.chart.bpm).toBe(100);
    expectDark();
  });

  it('a key override is saved', async () => {
    const { d, services, profile } = await setup();
    await startRecording(d);
    playLoop(services);
    wait(AUTO_STOP_SILENCE_MS + 500);
    fireEvent.change(d.getByLabelText('Key'), { target: { value: 'A' } });
    fireEvent.change(d.getByLabelText('Mode'), { target: { value: 'minor' } });
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    const song = services.profiles.get(profile!.id)!.importedSongs[0];
    expect([song.chart.key, song.chart.mode]).toEqual(['A', 'minor']);
  });

  it('too few notes shows a friendly error, and Record again goes back', async () => {
    const { d, services, profile, expectDark } = await setup();
    await startRecording(d);
    chord(services, [60], 300);
    wait(200);
    chord(services, [64], 300);
    fireEvent.click(d.getByRole('button', { name: /Stop/ }));
    expect(d.getByRole('alert').textContent).toMatch(/a bit short to find the beat/);
    expect(d.queryByRole('button', { name: 'Save to my library' })).toBeNull();

    fireEvent.click(d.getByRole('button', { name: /Record again/ }));
    expect(d.getByRole('button', { name: /^Record$/ })).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.importedSongs).toHaveLength(0);
    expectDark();
  });

  it('Space stops the take', async () => {
    const { d, services } = await setup();
    await startRecording(d);
    playLoop(services);
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(d.getByRole('heading', { name: 'What we heard' })).toBeTruthy();
    expect(d.queryByText(/quiet seconds/)).toBeNull();
  });

  it('stopping before any note says nothing was heard', async () => {
    const { d } = await setup();
    await startRecording(d);
    wait(1_000);
    fireEvent.click(d.getByRole('button', { name: /Stop/ }));
    expect(d.getByRole('alert').textContent).toMatch(/didn't hear any notes/);
    expect(d.getByRole('button', { name: /^Record$/ })).toBeTruthy();
  });

  it('with the click: a one-bar count-in, then the tempo comes from the click', async () => {
    const { d, services, profile, expectDark } = await setup();
    fireEvent.click(d.getByRole('checkbox', { name: /Play with a click/ }));
    fireEvent.change(d.getByLabelText('Click tempo (bpm)'), { target: { value: '120' } });
    fireEvent.change(d.getByLabelText('Beats per bar'), { target: { value: '4' } });
    await startRecording(d);
    expect(d.getByRole('status').textContent).toBe('Get ready…');
    wait(200);
    expect(d.getByRole('status').textContent).toBe('Count-in: 1');
    wait(500);
    expect(d.getByRole('status').textContent).toBe('Count-in: 2');
    // Land on beat 0: the count-in started 150 ms after Record and lasts 4 × 500 ms.
    wait(1_450);
    for (const c of [C, G, AM, F]) {
      chord(services, c, 1_900);
      wait(100);
    }
    expect(d.getByRole('status').textContent).toBe('Recording');
    wait(AUTO_STOP_SILENCE_MS + 500);
    expect(d.getByText(/come from the click/)).toBeTruthy();
    expect(d.queryByLabelText('Tempo (bpm)')).toBeNull();
    expect(chordsOf(d)).toEqual(['C', 'G', 'Am', 'F']);

    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    const song = services.profiles.get(profile!.id)!.importedSongs[0];
    expect(song.chart.bpm).toBe(120);
    expect(song.snippet!.tempoConfidence).toBe(1);
    expect(song.notes).not.toMatch(/pickup/);
    expectDark();
  });

  it('stops by itself at 3 minutes', async () => {
    const { d, services } = await setup();
    await startRecording(d);
    const scale = [60, 62, 64, 65, 67, 65, 64, 62];
    for (let i = 0; i < 95; i++) {
      chord(services, [scale[i % scale.length]], 1_500);
      wait(500);
    }
    expect(d.getByRole('heading', { name: 'What we heard' })).toBeTruthy();
    expect(d.getByText(/stopped at 3 minutes/)).toBeTruthy();
  });

  it('a snippet too big to store says so and adds nothing', async () => {
    const { d, services, onSaved } = await setup();
    await startRecording(d);
    playLoop(services);
    wait(AUTO_STOP_SILENCE_MS + 500);
    const add = vi.spyOn(services.profiles, 'addImportedSong').mockImplementation(() => {
      throw new StorageFullError('This song is too big to store on this device.');
    });
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    expect(add).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(d.getByRole('alert').textContent).toMatch(/too big to store/);
  });

  it('Cancel while recording closes without saving', async () => {
    const { d, services, profile, onClose } = await setup();
    await startRecording(d);
    playLoop(services);
    fireEvent.click(d.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(services.profiles.get(profile!.id)!.importedSongs).toHaveLength(0);
  });

  it('a typed tempo close to what was played is kept, shown and saved', async () => {
    const { d, services, profile } = await setup();
    await startRecording(d);
    playLoop(services, 100);
    wait(AUTO_STOP_SILENCE_MS + 500);
    expect(tempoField(d).value).toBe('100');
    for (let i = 0; i < 2; i++) {
      // Typing the same number twice changes nothing either: the field and the heard tempo agree.
      fireEvent.change(tempoField(d), { target: { value: '92' } });
      fireEvent.keyDown(tempoField(d), { key: 'Enter' });
      expect(tempoField(d).value).toBe('92');
      expect(d.getByText('92 bpm')).toBeTruthy();
      expect(d.getByText(/at 92 bpm/)).toBeTruthy();
    }
    // The rhythm is still read as played: the same four chords.
    expect(chordsOf(d)).toEqual(['C', 'G', 'Am', 'F']);
    // Close to the detected tempo, but typed: still kept.
    fireEvent.change(tempoField(d), { target: { value: '98' } });
    fireEvent.keyDown(tempoField(d), { key: 'Enter' });
    expect(tempoField(d).value).toBe('98');
    expect(d.getByText('98 bpm')).toBeTruthy();
    fireEvent.click(d.getByRole('button', { name: 'Save to my library' }));
    expect(services.profiles.get(profile!.id)!.importedSongs[0].chart.bpm).toBe(98);
  });

  it('notes still ringing on the sustain pedal are not quiet: the take waits for the pedal', async () => {
    const r = renderWithApp(<RecordSnippetModal onClose={() => undefined} onSaved={() => undefined} />);
    await settle();
    const pedal: ((down: boolean) => void)[] = [];
    vi.spyOn(r.services.midi, 'onSustain').mockImplementation(cb => {
      pedal.push(cb);
      return () => undefined;
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
    const d = within(screen.getByRole('dialog', { name: 'Record a snippet' }));
    const press = (down: boolean) => act(() => { for (const cb of pedal) cb(down); });
    await startRecording(d);
    playLoop(r.services, 100);
    // Pedal down, one more chord, hands off: it rings for 8 s (a two-bar chord at 60 bpm).
    press(true);
    chord(r.services, C, 300);
    wait(AUTO_STOP_SILENCE_MS + 2_000);
    expect(d.getByRole('status').textContent).toBe('Recording');
    // Pedal up: now it is quiet, and the take ends a few seconds later.
    press(false);
    wait(AUTO_STOP_SILENCE_MS - 1_000);
    expect(d.getByRole('status').textContent).toBe('Recording');
    wait(1_500);
    expect(d.getByText(/stopped after a few quiet seconds/)).toBeTruthy();
    expect(PEDAL_RING_MAX_MS).toBeGreaterThan(AUTO_STOP_SILENCE_MS);
  });

  it('with a slow click, one short chord a bar does not end the take', async () => {
    const { d, services } = await setup();
    fireEvent.click(d.getByRole('checkbox', { name: /Play with a click/ }));
    fireEvent.change(d.getByLabelText('Click tempo (bpm)'), { target: { value: '35' } });
    await startRecording(d);
    const bar = (4 * 60_000) / 35; // ≈ 6.9 s
    wait(150 + bar); // past the count-in
    for (const c of [C, G, AM, F]) {
      chord(services, c, 400);
      wait(bar - 400);
    }
    expect(d.getByRole('status').textContent).toBe('Recording');
    // Two quiet bars end it.
    wait(bar * 2 + 500);
    expect(d.getByText(/stopped after a few quiet seconds/)).toBeTruthy();
    expect(d.getByText(/come from the click/)).toBeTruthy();
  });

  it('with the click and nothing played, the take stops by itself after the count-in', async () => {
    const { d } = await setup();
    fireEvent.click(d.getByRole('checkbox', { name: /Play with a click/ }));
    fireEvent.change(d.getByLabelText('Click tempo (bpm)'), { target: { value: '120' } });
    await startRecording(d);
    wait(150 + 2_000 + AUTO_STOP_SILENCE_MS - 500);
    expect(d.getByRole('status').textContent).toBe('Recording');
    wait(1_000);
    expect(d.getByRole('alert').textContent).toMatch(/didn't hear any notes/);
    expect(d.getByRole('button', { name: /^Record$/ })).toBeTruthy();
  });

  it('the Listen buttons are toggles: pressing the one playing stops it', async () => {
    const { d, services } = await setup();
    await startRecording(d);
    playLoop(services);
    wait(AUTO_STOP_SILENCE_MS + 500);
    vi.spyOn(services.audio, 'playRecording').mockReturnValue(new Promise<void>(() => undefined));
    const stopPhrases = vi.spyOn(services.audio, 'stopPhrases');
    const raw = d.getByRole('button', { name: /As you played it/ });
    fireEvent.click(raw);
    await flush();
    expect(raw.getAttribute('aria-pressed')).toBe('true');
    stopPhrases.mockClear();
    fireEvent.click(raw);
    await flush();
    expect(raw.getAttribute('aria-pressed')).toBe('false');
    expect(stopPhrases).toHaveBeenCalled();
    expect(services.audio.playRecording).toHaveBeenCalledTimes(1);
  });
});
