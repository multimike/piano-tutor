// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findSong } from '../../core/curriculum';
import { arrange, getStyle, playerNotes, STYLE_GROUPS } from '../../core/patterns';
import { chartFromSymbols } from '../../core/theory';
import type { BackingOptions } from '../../audio/audioEngine';
import { songInKey } from '../../core/songKey';
import type { Arrangement, GuideFrame, Song, SongProgress } from '../../core/types';
import type { LightDriver } from '../../lights/drivers';
import { MidiManager } from '../../midi/midiIO';
import { newSongProgress } from '../../practice/coach';
import { useApp } from '../AppContext';
import type { Services } from '../services';
import { createTestServices, playChord, pressKey, renderWithApp, settle } from '../testUtils';
import { PracticeScreen } from './PracticeScreen';
import { chordLoop, formatMs, gapText, guideView, keyboardRange, LoopTracker } from './practice/helpers';

const SONG = 'path-pop-whole-c';

function songArrangement(): Arrangement {
  const song = findSong(SONG)!;
  return arrange(song.chart, song.defaultStyleId);
}

function stepMidis(stepIndex: number): number[] {
  const arr = songArrangement();
  return [...new Set(playerNotes(arr.steps[stepIndex % arr.steps.length], 'both').map(n => n.midi))];
}

/** Move performance.now() forward (the session's clock) by `ms`. */
let clockOffset = 0;
function useFakeClock(): void {
  clockOffset = 0;
  const real = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => real() + clockOffset);
}
afterEach(() => { vi.restoreAllMocks(); });

describe('PracticeScreen', () => {
  it('shows the loop with roman numerals before starting', async () => {
    renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Your first chord loop' })).toBeTruthy();
    expect(screen.getByText('I – V – vi – IV')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Practice mode' })).toBeTruthy();
    expect(screen.getByText(/Original feel/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Listen first/ })).toBeTruthy();
  });

  it('runs a wait-mode session, gives live feedback and saves a summary', async () => {
    const { services, profile } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    // Wait mode is the default for a new song ("Learn the chords").
    expect(screen.getByRole('button', { name: 'Wait for me' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    expect(screen.getByText('How it\'s going')).toBeTruthy();

    // Play the first three chords (C, G, Am in the first path step).
    useFakeClock();
    // Two full passes of the loop at a relaxed pace (a meaningful session: ≥ 8 chords, ≥ 20 s).
    playChord(services, stepMidis(0));
    expect(screen.getByText('1 of 1 landed')).toBeTruthy();
    for (let i = 1; i < 8; i++) {
      clockOffset += 3000;
      playChord(services, stepMidis(i));
    }
    expect(screen.getByText('8 of 8 landed')).toBeTruthy();
    expect(screen.getAllByText('C→G').length).toBeGreaterThan(0);
    expect(screen.getAllByText('G→Am').length).toBeGreaterThan(0);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    expect(screen.getByText('Chord changes')).toBeTruthy();
    // Changes of about 3 s read as seconds; the first chord (getting settled) is not a "pause".
    expect(screen.getAllByText('3.0 s').length).toBeGreaterThan(0);

    const after = services.profiles.get(profile!.id)!;
    expect(after.sessions).toHaveLength(1);
    expect(after.sessions[0].stats.stepsHit).toBe(8);
    expect(after.sessions[0].stats.timingErrorsMs).toHaveLength(7);
    expect(after.sessions[0].recordingId).toBeTruthy();
    // 100% on a path step completes it and offers the next one.
    await waitFor(() => expect(screen.getByRole('button', { name: /Next step:/ })).toBeTruthy());
    expect(services.profiles.get(profile!.id)!.pathCompleted).toContain('pop-whole-c');
    // A path exercise never offers to take an active-song slot.
    expect(screen.queryByRole('button', { name: 'Add to my active songs' })).toBeNull();

    // Again → back to the set-up.
    fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });

  it('a few chords and Stop does not finish the path step — it says so kindly', async () => {
    const { services, profile } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    for (let i = 0; i < 3; i++) playChord(services, stepMidis(i));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    expect(screen.getByText('Play the loop all the way through to finish this step.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Next step:/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add to my active songs' })).toBeNull();
    expect(services.profiles.get(profile!.id)!.pathCompleted).not.toContain('pop-whole-c');
  });

  it('only offers "Add to my active songs" for a real song after a meaningful session', async () => {
    const { services } = renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    const song = findSong('prog-pop-axis')!;
    const arr = arrange(song.chart, song.defaultStyleId);
    const midis = (i: number) => [...new Set(playerNotes(arr.steps[i % arr.steps.length], 'both').map(n => n.midi))];
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    playChord(services, midis(0));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Add to my active songs' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    useFakeClock();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    // Wait mode plays steps in order: follow the engine through 8 steps.
    for (let i = 0; i < 8; i++) {
      clockOffset += 3000;
      playChord(services, midis(i));
    }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add to my active songs' })).toBeTruthy());
  });

  it('wait mode: the band plays a soft pad from the start and follows the chords the learner plays', async () => {
    const services = createTestServices();
    const pads: number[][] = [];
    vi.spyOn(services.audio, 'playPad').mockImplementation((pcs: number[]) => { pads.push([...pcs]); });
    renderWithApp(<PracticeScreen songId={SONG} />, { services });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(pads.map(p => [...new Set(p)].sort((a, b) => a - b))).toEqual([[0, 4, 7]]); // C, right away
    playChord(services, stepMidis(0)); // still C: the pad just keeps going
    expect(pads).toHaveLength(1);
    playChord(services, stepMidis(1)); // G landed → the band moves to G with the learner
    expect([...new Set(pads[1])].sort((a, b) => a - b)).toEqual([2, 7, 11]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('offers one slow try first, and a switch only after it', async () => {
    const services = createTestServices();
    const { profile } = renderWithApp(<PracticeScreen songId={SONG} />, { services });
    services.profiles.addActiveSong(profile!.id, 'prog-pop-axis');
    await settle();
    const arr = songArrangement();
    const struggle = () => {
      // Three chord loops, each chord with two wrong notes first → accuracy 0 per loop.
      for (let i = 0; i < arr.steps.length * 3; i++) {
        const right = stepMidis(i);
        const wrong = [61, 63, 66, 68, 70].filter(m => !right.includes(m)).slice(0, 2);
        playChord(services, wrong);
        playChord(services, right);
      }
    };
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    struggle();
    expect(screen.getByRole('button', { name: 'One slow try at 60%' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Switch to/ })).toBeNull();

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'One slow try at 60%' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy());
    struggle();
    expect(screen.queryByRole('button', { name: 'One slow try at 60%' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Switch to/ })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('lights only the keys to press — steady, no blinking "next" keys, no flash after a wrong note', async () => {
    const { services, container } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const expected = stepMidis(0);
    const wrong = [61, 63, 66].find(m => !expected.includes(m))!;
    playChord(services, [wrong]);
    expect(container.querySelectorAll('.pk-flash')).toHaveLength(0);
    expect(container.querySelectorAll('.pk-next')).toHaveLength(0);
    expect(container.querySelectorAll('.pk-now').length).toBe(new Set(expected).size);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('does not save when nothing was played', async () => {
    const { services, profile } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
    expect(services.profiles.get(profile!.id)!.sessions).toHaveLength(0);
  });

  it('disables Start (and says why) when the chosen hand has nothing to play', async () => {
    const services = createTestServices();
    const base = findSong('prog-pop-axis')!;
    const rhOnly: Song = {
      ...base,
      id: 'imported-rh-only',
      title: 'Right hand only',
      source: 'imported',
      reference: [0, 4, 8, 12].map(b => ({ midi: 72, startBeat: b, beats: 4, hand: 'R' as const, velocity: 80 })),
    };
    const { profile } = renderWithApp(<PracticeScreen songId={rhOnly.id} />, { services, withProfile: true });
    services.profiles.addImportedSong(profile!.id, rhOnly);
    await settle();
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', false);
    fireEvent.click(screen.getByRole('button', { name: 'Left' }));
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', true);
    expect(screen.getByText(/Nothing for the left hand at this level/)).toBeTruthy();
  });

  describe('imported parts: the app plays what the level leaves out', () => {
    const base = findSong('prog-pop-axis')!;
    // RH chord on every bar, LH bass + fifth on beats 1 and 3: level 1 = the RH, the app has the LH.
    const twoHands: Song = {
      ...base,
      id: 'imported-two-hands',
      title: 'Two hands',
      source: 'imported',
      reference: [0, 4, 8, 12].flatMap(b => [
        { midi: 64, startBeat: b, beats: 4, hand: 'R' as const, velocity: 80 },
        { midi: 67, startBeat: b, beats: 4, hand: 'R' as const, velocity: 80 },
        { midi: 36, startBeat: b, beats: 2, hand: 'L' as const, velocity: 80 },
        { midi: 43, startBeat: b + 2, beats: 2, hand: 'L' as const, velocity: 80 },
      ]),
    };
    const open = async (level?: number) => {
      const services = createTestServices();
      const r = renderWithApp(<PracticeScreen songId={twoHands.id} level={level} />, { services, withProfile: true });
      services.profiles.addImportedSong(r.profile!.id, twoHands);
      await settle();
      return { ...r, services };
    };

    it('offers the three levels by name and starts on the right-hand pattern', async () => {
      await open();
      const group = screen.getByRole('group', { name: 'Part' });
      const buttons = [...group.querySelectorAll('button')].map(b => b.textContent);
      expect(buttons).toEqual(['1Right-hand pattern', '2+ bass', '3Full part']);
      expect(screen.getByRole('button', { name: /Right-hand pattern/ }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByText('Level 1 · Right-hand pattern')).toBeTruthy();
      expect(screen.getByText(/The app plays the left hand/)).toBeTruthy();
    });

    it('an old level 4 from a link opens the full part', async () => {
      await open(4);
      expect(screen.getByText('Level 3 · Full part')).toBeTruthy();
    });

    it('wait mode: the step the learner plays carries the left hand for the app; only the RH is lit', async () => {
      const { services, container } = await open();
      const calls: { backing: number[]; notes: number[] }[] = [];
      vi.spyOn(services.audio, 'playStepAccompaniment').mockImplementation(step => {
        calls.push({ backing: (step.backing ?? []).map(n => n.midi), notes: step.notes.map(n => n.midi) });
      });
      fireEvent.click(screen.getByRole('button', { name: 'Start' }));
      const lit = () => [...container.querySelectorAll('.pr-keyboard .pk-now')].map(el => Number(el.getAttribute('data-midi'))).sort((a, b) => a - b);
      expect(lit()).toEqual([64, 67]);
      playChord(services, [64, 67]);
      expect(calls[0]).toEqual({ notes: [64, 67], backing: [36, 43] });
      expect(lit()).toEqual([64, 67]);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    });

    it('Listen first plays the left-out notes softly with the learner\'s part, and lights only the part', async () => {
      const { services, container } = await open();
      const playNotes = vi.spyOn(services.audio, 'playNotes').mockImplementation(() => new Promise<void>(() => undefined));
      fireEvent.click(screen.getByRole('button', { name: /Listen first/ }));
      expect(playNotes).toHaveBeenCalledTimes(1);
      const [notes, , opts] = playNotes.mock.calls[0];
      expect(notes.every(n => n.hand === 'R')).toBe(true);
      expect(opts?.backing?.every(n => n.hand === 'L')).toBe(true);
      expect(opts?.backing?.length).toBeGreaterThan(0);
      await settle();
      const lit = [...container.querySelectorAll('.pr-keyboard .pk-now')].map(el => Number(el.getAttribute('data-midi')));
      expect(lit.every(m => m === 64 || m === 67)).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }));
    });

    it('a recorded snippet is practised on the same ladder, the app playing the rest', async () => {
      const services = createTestServices();
      const snippet: Song = {
        ...twoHands,
        id: 'snippet-two-hands-0000abcd',
        source: 'recorded',
        tags: ['snippet'],
        snippet: { recordedAt: '2026-11-14T10:00:00.000Z', kind: 'chords', tempoConfidence: 0.8 },
      };
      const r = renderWithApp(<PracticeScreen songId={snippet.id} />, { services, withProfile: true });
      services.profiles.addImportedSong(r.profile!.id, snippet);
      await settle();
      expect(screen.getByText('Level 1 · Right-hand pattern')).toBeTruthy();
      const startBacking = vi.spyOn(services.audio, 'startBacking');
      fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
      fireEvent.click(screen.getByRole('button', { name: 'Start' }));
      await settle();
      const opts = startBacking.mock.calls[0][0];
      expect(opts.styleId).toBe('reference');
      expect(opts.parts.rest).toBe(true);
      expect(opts.arrangement.notes.every(n => n.hand === 'R')).toBe(true);
      expect(opts.arrangement.backingNotes!.every(n => n.hand === 'L')).toBe(true);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    });

    it('play-along: the backing gets the left-out notes and plays them', async () => {
      const { services } = await open();
      const startBacking = vi.spyOn(services.audio, 'startBacking');
      fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
      fireEvent.click(screen.getByRole('button', { name: 'Start' }));
      await settle();
      expect(startBacking).toHaveBeenCalledTimes(1);
      const opts = startBacking.mock.calls[0][0];
      expect(opts.parts.rest).toBe(true);
      expect(opts.arrangement.notes.every(n => n.hand === 'R')).toBe(true);
      expect(opts.arrangement.backingNotes!.map(n => n.midi)).toEqual([36, 43, 36, 43, 36, 43, 36, 43]);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    });
  });

  it('wait mode: a held key the engine needs struck again stays lit', async () => {
    const { services, container } = renderWithApp(<PracticeScreen songId={SONG} styleId="pulse" />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    // Hold the whole C chord: beat 2 of 'pulse' re-strikes the RH chord, and held notes don't count.
    const arr = arrange(findSong(SONG)!.chart, 'pulse');
    const c = [...new Set(playerNotes(arr.steps[0], 'both').map(n => n.midi))];
    const rh = [...new Set(playerNotes(arr.steps[1], 'both').map(n => n.midi))].sort((a, b) => a - b);
    for (const m of c) pressKey(services, m, true);
    const lit = [...container.querySelectorAll('.pr-keyboard .pk-now')].map(el => Number(el.getAttribute('data-midi'))).sort((a, b) => a - b);
    expect(lit).toEqual(rh);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('play-along starts the backing only once audio is running (the engine is anchored to it)', async () => {
    const services = createTestServices();
    let release: () => void = () => undefined;
    vi.spyOn(services.audio, 'resume').mockImplementation(() => new Promise<void>(r => { release = r; }));
    const startBacking = vi.spyOn(services.audio, 'startBacking');
    renderWithApp(<PracticeScreen songId={SONG} />, { services });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByText('get ready…')).toBeTruthy();
    await settle();
    expect(startBacking).not.toHaveBeenCalled();
    await act(async () => { release(); await Promise.resolve(); });
    expect(startBacking).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('starts play-along with a count-in', async () => {
    renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByText('get ready…')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('shows a friendly message for an unknown song', () => {
    renderWithApp(<PracticeScreen songId="nope" />);
    expect(screen.getByText("We couldn't find that song")).toBeTruthy();
  });

  it('the session recording follows the sustain pedal', async () => {
    const input = { id: 'in-1', name: 'Test Piano', type: 'input', state: 'connected', onmidimessage: null as ((e: { data: Uint8Array; timeStamp: number }) => void) | null };
    const access = { sysexEnabled: false, inputs: new Map<string, unknown>([[input.id, input]]), outputs: new Map<string, unknown>(), onstatechange: null };
    const services = createTestServices();
    services.midi = new MidiManager({ requestMIDIAccess: () => Promise.resolve(access as unknown as MIDIAccess) });
    const save = vi.spyOn(services.recordings, 'save');
    renderWithApp(<PracticeScreen songId={SONG} />, { services });
    await settle();
    const emit = (bytes: number[]) => act(() => { input.onmidimessage?.({ data: new Uint8Array(bytes), timeStamp: 0 }); });
    useFakeClock();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    emit([0xb0, 64, 127]); // pedal down
    emit([0x90, 60, 90]);
    clockOffset += 200;
    emit([0x80, 60, 0]); // key up, still ringing under the pedal
    clockOffset += 1000;
    emit([0xb0, 64, 0]); // pedal up
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(save).toHaveBeenCalled());
    const rec = save.mock.calls[0][0];
    const c4 = rec.notes.find(n => n.midi === 60);
    expect(c4).toBeDefined();
    expect(c4!.durMs).toBeGreaterThanOrEqual(1100);
  });
});

describe('practice helpers', () => {
  it('finds the repeating chord loop', () => {
    const chart = chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', mode: 'major', beatsPerBar: 4, bpm: 80, repeats: 4 });
    const loop = chordLoop(chart);
    expect(loop.period).toBe(4);
    expect(loop.beats).toBe(16);
    expect(loop.chart.events).toHaveLength(4);
  });

  it('formats long durations as seconds', () => {
    expect(formatMs(140.4)).toBe('140 ms');
    expect(formatMs(999)).toBe('999 ms');
    expect(formatMs(2400)).toBe('2.4 s');
    expect(formatMs(19_895)).toBe('20 s');
    expect(gapText(2400, 'wait')).toBe('2.4 s');
    expect(gapText(-1500, 'playalong')).toBe('1.5 s early');
  });

  it('guide view: only the player\'s steps, with chord changes judged for that hand (waltz, RH)', () => {
    const arr = arrange(chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', bpm: 80 }), 'waltz');
    const g = guideView(arr, 'right');
    expect(g.arrangement.steps.every(s => s.notes.some(n => n.hand === 'R'))).toBe(true);
    expect(g.arrangement.steps.filter(s => s.isChordChange)).toHaveLength(4);
    const lhOnly = arr.steps.findIndex(s => !s.notes.some(n => n.hand === 'R'));
    expect(g.index(lhOnly)).toBe(-1);
  });

  it('loop tracker: a late miss does not split a chord loop', () => {
    const arr = arrange(chartFromSymbols(['C', 'G', 'Am', 'F'], { key: 'C', bpm: 120 }), 'pulse'); // 16 steps, one 16-beat loop
    const t = new LoopTracker(arr, 16, 16);
    for (let i = 0; i < 16; i++) {
      if (i === 4) continue;
      t.track(i, 0, true);
      if (i === 5) t.track(4, 0, false); // step 4's miss resolves after step 5's hit
    }
    expect(t.accuracies).toEqual([]); // the loop is still open
    t.track(0, 1, true); // next pass
    expect(t.accuracies).toEqual([15 / 16]);
    // A late miss of the previous pass's last step (after pass 2 started) updates that loop.
    const u = new LoopTracker(arr, 16, 16);
    for (let i = 0; i < 15; i++) u.track(i, 0, true);
    u.track(0, 1, true);
    expect(u.accuracies).toEqual([1]);
    expect(u.track(15, 0, false)).toBe(true);
    expect(u.accuracies).toEqual([15 / 16]);
  });

  it('formats gaps per mode', () => {
    expect(gapText(140.4, 'wait')).toBe('140 ms');
    expect(gapText(10, 'playalong')).toBe('right on the beat');
    expect(gapText(80, 'playalong')).toBe('80 ms late');
    expect(gapText(-50, 'playalong')).toBe('50 ms early');
  });

  it('pads the keyboard to at least two octaves', () => {
    const song = findSong(SONG)!;
    const r = keyboardRange(arrange(song.chart, song.defaultStyleId), 21);
    expect(r.hi - r.lo).toBeGreaterThanOrEqual(24);
    expect(r.lo % 12).toBe(0);
  });
});

// ─── Jam songs ───────────────────────────────────────────────────────────────

function ScreenProbe(): JSX.Element {
  const { screen: s } = useApp();
  return <output data-testid="screen">{JSON.stringify(s)}</output>;
}
const current = () => JSON.parse(screen.getByTestId('screen').textContent ?? '{}') as Record<string, unknown>;

const JAM = 'jam-pop-axis--G--broken-octave';

describe('PracticeScreen: jams', () => {
  it('"← Jam" goes back to Jam with the same picks (non-jam songs keep "← Home")', async () => {
    renderWithApp(<><PracticeScreen songId={JAM} /><ScreenProbe /></>);
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'The Pop Axis in G · Broken over octaves' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '← Home' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '← Jam' }));
    expect(current()).toEqual({ name: 'jam', progressionId: 'pop-axis', key: 'G', styleId: 'broken-octave' });
  });

  it('a non-jam song keeps "← Home"', async () => {
    renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    expect(screen.getByRole('button', { name: '← Home' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '← Jam' })).toBeNull();
  });

  it('shows "Pattern" instead of the remix feel; swapping navigates to the sibling jam and writes nothing', async () => {
    const { services, profile } = renderWithApp(<><PracticeScreen songId={JAM} /><ScreenProbe /></>);
    await settle();
    expect(screen.getByText('Pattern: Broken over octaves')).toBeTruthy();
    expect(screen.queryByText(/Original feel/)).toBeNull();
    expect(screen.getByText('Swap pattern')).toBeTruthy();
    expect(screen.getByText('Same chords and key, another pattern. Each combination keeps its own progress.')).toBeTruthy();
    // Nothing is excluded: the current pattern is listed and pressed.
    expect(screen.getByRole('button', { name: /Broken over octaves/, pressed: true })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${getStyle('cascade').name}`) }));
    expect(current()).toEqual({ name: 'practice', songId: 'jam-pop-axis--G--cascade' });
    const after = services.profiles.get(profile!.id)!;
    expect(after.songProgress[JAM]?.styleId).toBeUndefined();
    expect(after.songProgress['jam-pop-axis--G--cascade']).toBeUndefined();
  });

  it('a jam ignores a styleId prop and a stored remix: the id decides the pattern', async () => {
    const services = createTestServices();
    const p = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(p.id);
    services.profiles.update(p.id, x => ({
      ...x, songProgress: { ...x.songProgress, [JAM]: { ...newSongProgress(JAM, 1), styleId: 'pop8' } },
    }));
    renderWithApp(<PracticeScreen songId={JAM} styleId="waltz" />, { services, withProfile: false });
    await settle();
    expect(screen.getByText('Pattern: Broken over octaves')).toBeTruthy();
    expect(screen.getAllByText('Broken over octaves').length).toBeGreaterThan(0); // header feel chip
  });

  it('the Key select lists all 12 keys (✓ where every chord is known) and navigates to the sibling jam', async () => {
    const services = createTestServices();
    const p = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(p.id);
    services.profiles.update(p.id, x => ({ ...x, chordsKnown: ['G', 'D', 'Em', 'C'] }));
    renderWithApp(<><PracticeScreen songId={JAM} /><ScreenProbe /></>, { services, withProfile: false });
    await settle();
    const select = screen.getByRole('combobox', { name: 'Key' }) as HTMLSelectElement;
    expect(select.value).toBe('G');
    const options = [...select.options].map(o => o.textContent);
    expect(options).toHaveLength(12);
    expect(options[0]).toBe('C major');
    expect(options[7]).toBe('G major ✓');
    expect(options.filter(o => o?.endsWith('✓'))).toEqual(['G major ✓']);
    expect(screen.getByText('✓ = you know every chord in that key.')).toBeTruthy();
    fireEvent.change(select, { target: { value: 'D' } });
    expect(current()).toEqual({ name: 'practice', songId: 'jam-pop-axis--D--broken-octave' });
    expect(services.profiles.get(p.id)!.songProgress[JAM]).toBeUndefined();
  });

  it('the Key select: arrow keys only move the selection; Enter, leaving it or "Go to …" opens the key', async () => {
    renderWithApp(<><PracticeScreen songId={JAM} /><ScreenProbe /></>);
    await settle();
    const before = current();
    const select = screen.getByRole('combobox', { name: 'Key' }) as HTMLSelectElement;
    select.focus();
    // Windows / Linux: ArrowDown on a closed select fires change at every step.
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.change(select, { target: { value: 'Ab' } });
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.change(select, { target: { value: 'A' } });
    expect(current()).toEqual(before);
    expect(document.activeElement).toBe(select);
    expect(select.value).toBe('A');
    expect(screen.getByRole('button', { name: 'Go to A major' })).toBeTruthy();
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(current()).toEqual({ name: 'practice', songId: 'jam-pop-axis--A--broken-octave' });
  });

  it('the Key select commits a keyboard-stepped key on blur, and Escape puts it back', async () => {
    renderWithApp(<><PracticeScreen songId={JAM} /><ScreenProbe /></>);
    await settle();
    const before = current();
    const select = screen.getByRole('combobox', { name: 'Key' }) as HTMLSelectElement;
    fireEvent.keyDown(select, { key: 'ArrowUp' });
    fireEvent.change(select, { target: { value: 'Gb' } });
    fireEvent.keyDown(select, { key: 'Escape' });
    expect(select.value).toBe('G');
    fireEvent.blur(select);
    expect(current()).toEqual(before);
    fireEvent.keyDown(select, { key: 'ArrowUp' });
    fireEvent.change(select, { target: { value: 'Gb' } });
    fireEvent.blur(select);
    expect(current()).toEqual({ name: 'practice', songId: 'jam-pop-axis--Gb--broken-octave' });
  });

  it('a minor jam labels its keys as minor keys', async () => {
    renderWithApp(<PracticeScreen songId="jam-minor-sway--E--rocking" />);
    await settle();
    const select = screen.getByRole('combobox', { name: 'Key' }) as HTMLSelectElement;
    expect(select.value).toBe('E');
    expect([...select.options].map(o => o.textContent)).toContain('E minor');
    expect([...document.querySelectorAll('.pr-meta .chip')].map(c => c.textContent)).toContain('E minor');
  });

  it('a jam in Db minor is shown as C# minor, matching its C#m chords (the id keeps Db)', async () => {
    renderWithApp(<PracticeScreen songId="jam-minor-sway--Db--pulse" />);
    await settle();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Minor Sway in C#m');
    expect([...document.querySelectorAll('.pr-meta .chip')].map(c => c.textContent)).toContain('C# minor');
    const select = screen.getByRole('combobox', { name: 'Key' }) as HTMLSelectElement;
    expect(select.value).toBe('Db');
    expect(select.selectedOptions[0].textContent).toBe('C# minor');
  });

  it('numerals come from the progression: a Bittersweet Turn jam reads I – III – IV – iv', async () => {
    renderWithApp(<PracticeScreen songId="jam-bittersweet--C--pulse" />);
    await settle();
    expect(screen.getByText('I – III – IV – iv')).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Chords of the loop with roman numerals' });
    expect([...list.querySelectorAll('.pr-loop-num')].map(e => e.textContent)).toEqual(['I', 'III', 'IV', 'iv']);
  });

  it('"As written on your sheet" shows for a sheet pattern on G – D – Em – C, not in another key', async () => {
    renderWithApp(<PracticeScreen songId="jam-pop-axis--G--cascade" />);
    await settle();
    expect(screen.getByText('As written on your sheet')).toBeTruthy();
  });

  it('no sheet chip for the same pattern in C', async () => {
    renderWithApp(<PracticeScreen songId="jam-pop-axis--C--cascade" />);
    await settle();
    expect(screen.queryByText('As written on your sheet')).toBeNull();
  });

  it('an unknown jam id shows the friendly empty state', () => {
    renderWithApp(<PracticeScreen songId="jam-pop-axis--H--cascade" />);
    expect(screen.getByText("We couldn't find that song")).toBeTruthy();
  });

  it('lights: every frame sent to the lights during a jam is keys-to-press only (no next, no flash)', async () => {
    const services = createTestServices();
    const frames: GuideFrame[] = [];
    const lights: LightDriver = {
      id: 'stub', label: 'Stub', render: f => { frames.push(f); }, clear: () => undefined, celebrate: () => undefined, dispose: () => undefined,
    };
    const id = 'jam-pop-axis--G--cascade';
    renderWithApp(<PracticeScreen songId={id} />, { services });
    await settle();
    services.lights = lights; // after mount: the app clears services.lights while lit keys are off in settings
    const song = findSong(id)!;
    const arr = arrange(song.chart, song.defaultStyleId);
    const want = (i: number) => [...new Set(playerNotes(arr.steps[i % arr.steps.length], 'both').map(n => n.midi))].sort((a, b) => a - b);

    // Wait mode: right chords, a wrong note, more right chords.
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(frames.length).toBeGreaterThan(0);
    expect(frames[frames.length - 1].now).toEqual(want(0));
    for (let i = 0; i < 6; i++) {
      if (i === 2) playChord(services, [[61, 63, 66].find(m => !want(i).includes(m))!]);
      playChord(services, want(i));
      expect(frames[frames.length - 1].now).toEqual(want(i + 1));
    }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Again' }));

    // Play along and Listen first.
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();

    expect(frames.length).toBeGreaterThan(6);
    for (const f of frames) {
      expect(f.next).toEqual([]);
      expect(f.flash).toEqual([]);
      expect(f.colour).toEqual([]);
      expect(f.safe).toEqual([]);
    }
  });
});

describe('PracticeScreen: remix (non-jam songs)', () => {
  it('picking a remix still stores progress.styleId and navigates with it', async () => {
    const { services, profile } = renderWithApp(<><PracticeScreen songId="prog-pop-axis" /><ScreenProbe /></>);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${getStyle('rocking').name}`) }));
    expect(services.profiles.get(profile!.id)!.songProgress['prog-pop-axis']?.styleId).toBe('rocking');
    expect(current()).toEqual({ name: 'practice', songId: 'prog-pop-axis', styleId: 'rocking' });
  });

  it('the remix list is grouped by pattern family, sheet patterns first, the song\'s own feel left out', async () => {
    const { container } = renderWithApp(<PracticeScreen songId="prog-pop-axis" />);
    await settle();
    const song = findSong('prog-pop-axis')!;
    const headings = [...container.querySelectorAll('h3.pr-remix-group')];
    expect(headings.map(h => h.firstChild?.textContent)).toEqual(STYLE_GROUPS.map(g => g.title));
    expect(headings[0].textContent).toContain('From the sheets');
    expect(screen.getByText('Remix it')).toBeTruthy();
    const names = [...container.querySelectorAll('.pr-remix-item .pr-remix-name')].map(e => e.textContent);
    expect(names).not.toContain(getStyle(song.defaultStyleId).name);
    expect(names).toHaveLength(STYLE_GROUPS.reduce((n, g) => n + g.styleIds.length, 0) - 1);
  });

  it('a built-in progression loop offers "Jam with these chords →"', async () => {
    renderWithApp(<><PracticeScreen songId="prog-sad-axis" /><ScreenProbe /></>);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Jam with these chords →' }));
    expect(current()).toEqual({ name: 'jam', progressionId: 'sad-axis' });
  });

  it('path songs and jams do not offer "Jam with these chords →"', async () => {
    renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    expect(screen.queryByRole('button', { name: 'Jam with these chords →' })).toBeNull();
  });
});

// ─── Key (the song moves) and Transpose (only the sound moves) ──────────────

describe('PracticeScreen: Key and Transpose', () => {
  const CAROL = 'carol-jingle-bells';
  const FULL = { lowest: 21, highest: 108 };

  /** A fresh profile with `progress` for `songId` (and the chords it knows), rendered at Practice. */
  function setup(songId: string, progress: Partial<SongProgress> = {}, opts: { chordsKnown?: string[]; services?: Services } = {}) {
    const services = opts.services ?? createTestServices();
    const p = services.profiles.create('Sam', '🎹');
    services.profiles.setLastProfileId(p.id);
    services.profiles.update(p.id, x => ({
      ...x,
      chordsKnown: opts.chordsKnown ?? x.chordsKnown,
      songProgress: { ...x.songProgress, [songId]: { ...newSongProgress(songId, 1), ...progress } },
    }));
    const r = renderWithApp(<><PracticeScreen songId={songId} /><ScreenProbe /></>, { services, withProfile: false });
    return { ...r, services, pid: p.id, saved: () => services.profiles.get(p.id)!.songProgress[songId] };
  }
  const keySelect = () => screen.getByRole('combobox', { name: 'Key' }) as HTMLSelectElement;
  const loopSymbols = () => [...document.querySelectorAll('.pr-loop-sym')].map(e => e.textContent);
  const headerChips = () => [...document.querySelectorAll('.pr-meta .chip')].map(e => e.textContent);
  const transposeValue = () => within(screen.getByRole('group', { name: 'Transpose, semitones' })).getByRole('status').textContent;
  const up = () => screen.getByRole('button', { name: 'Transpose up a semitone' }) as HTMLButtonElement;
  const down = () => screen.getByRole('button', { name: 'Transpose down a semitone' }) as HTMLButtonElement;

  it('a carol: 12 keys with the written one "(original)"; a pick re-arranges in place (no navigation) and is remembered', async () => {
    const { services, saved } = setup(CAROL);
    await settle();
    const before = current();
    expect(keySelect().value).toBe('C');
    const options = [...keySelect().options].map(o => o.textContent);
    expect(options).toHaveLength(12);
    expect(options[0]).toBe('C major (original)');
    expect(options[7]).toBe('G major');
    expect(screen.getByText('✓ = you know every chord of this song in that key.')).toBeTruthy();
    expect(loopSymbols()[0]).toBe('C');
    expect(headerChips()).toContain('C major');

    fireEvent.change(keySelect(), { target: { value: 'G' } });
    expect(current()).toEqual(before);
    expect(saved().key).toBe('G');
    expect(keySelect().value).toBe('G');
    expect(new Set(loopSymbols())).toEqual(new Set(['G', 'C', 'D', 'D7', 'A7']));
    expect(headerChips()).toContain('G major');
    expect(screen.getByRole('heading', { level: 1, name: 'Jingle Bells' })).toBeTruthy();

    // Next visit: still in G. Back to the original removes the choice.
    cleanup();
    renderWithApp(<PracticeScreen songId={CAROL} />, { services, withProfile: false });
    await settle();
    expect(keySelect().value).toBe('G');
    fireEvent.change(keySelect(), { target: { value: 'C' } });
    expect('key' in saved()).toBe(false);
    expect(loopSymbols()[0]).toBe('C');
  });

  it('✓ marks the keys where every chord of the song is known', async () => {
    setup(CAROL, {}, { chordsKnown: ['C', 'F', 'G', 'G7', 'D7', 'D', 'A7'] });
    await settle();
    const ticked = [...keySelect().options].map(o => o.textContent).filter(t => t?.endsWith('✓'));
    expect(ticked).toEqual(['C major (original) ✓', 'G major ✓']);
  });

  it('the Key select commits on purpose: arrows only move it; Enter or "Use …" picks the key', async () => {
    const { saved } = setup(CAROL);
    await settle();
    fireEvent.keyDown(keySelect(), { key: 'ArrowDown' });
    fireEvent.change(keySelect(), { target: { value: 'Db' } });
    expect('key' in saved()).toBe(false);
    expect(screen.getByRole('button', { name: 'Use Db major' })).toBeTruthy();
    fireEvent.keyDown(keySelect(), { key: 'Enter' });
    expect(saved().key).toBe('Db');
  });

  it('a keyed carol plays its tune (pickup included) moved with the chart, and learns the chords it played', async () => {
    const services = createTestServices();
    const startBacking = vi.spyOn(services.audio, 'startBacking');
    const record = vi.spyOn(services.profiles, 'recordSession');
    setup(CAROL, { key: 'G', stage: 'singer' }, { services });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    const opts = startBacking.mock.calls[0][0] as BackingOptions;
    expect(opts.arrangement.chart.key).toBe('G');
    const written = findSong(CAROL)!.backingTracks![0].notes;
    const sung = opts.tracks!.find(t => t.part === 'singer')!.notes;
    expect(sung.map(n => n.midi)).toEqual(written.map(n => n.midi - 5)); // C → G: down a fourth
    expect(opts.transpose ?? 0).toBe(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle(); // nothing played: nothing saved, straight back to the set-up

    // Wait mode in G: play the first chords; the session's chords are the G chart's.
    fireEvent.click(screen.getByRole('button', { name: 'Wait for me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const arr = arrange(songInKey(findSong(CAROL)!, 'G', FULL).chart, 'pulse');
    for (let i = 0; i < 3; i++) playChord(services, [...new Set(playerNotes(arr.steps[i], 'both').map(n => n.midi))]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(record).toHaveBeenCalled());
    expect(new Set(record.mock.calls[record.mock.calls.length - 1][2])).toEqual(new Set(['G', 'C', 'D', 'D7', 'A7']));
  });

  it('a Swedish song in A minor (Staffan): minor keys, "A minor (original)"; in D minor its chords and hummed tune move', async () => {
    const STAFFAN = 'jul-staffan';
    const services = createTestServices();
    const startBacking = vi.spyOn(services.audio, 'startBacking');
    const { saved } = setup(STAFFAN, { stage: 'singer' }, { services });
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Staffan var en stalledräng' })).toBeTruthy();
    expect(keySelect().value).toBe('A');
    const options = [...keySelect().options].map(o => o.textContent);
    expect(options).toHaveLength(12);
    expect(options).toContain('A minor (original)');
    expect(options.every(o => o!.includes('minor'))).toBe(true);
    expect(headerChips()).toContain('A minor');
    expect(new Set(loopSymbols())).toEqual(new Set(['Am', 'E7', 'Dm']));

    fireEvent.change(keySelect(), { target: { value: 'D' } });
    expect(saved().key).toBe('D');
    expect(headerChips()).toContain('D minor');
    expect(new Set(loopSymbols())).toEqual(new Set(['Dm', 'A7', 'Gm']));

    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    const opts = startBacking.mock.calls[0][0] as BackingOptions;
    expect(opts.arrangement.chart.key).toBe('D');
    expect(opts.arrangement.chart.mode).toBe('minor');
    const written = findSong(STAFFAN)!.backingTracks![0].notes;
    const sung = opts.tracks!.find(t => t.part === 'singer')!.notes;
    expect(sung.map(n => n.midi)).toEqual(written.map(n => n.midi + 5)); // A minor → D minor: up a fourth
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('a jam keeps its own Key (navigates, no "(original)"); a path step has no Key; both have Transpose', async () => {
    setup(JAM);
    await settle();
    expect([...keySelect().options].some(o => o.textContent?.includes('(original)'))).toBe(false);
    fireEvent.change(keySelect(), { target: { value: 'D' } });
    expect(current()).toEqual({ name: 'practice', songId: 'jam-pop-axis--D--broken-octave' });
    expect(screen.getByRole('group', { name: 'Transpose, semitones' })).toBeTruthy();
    cleanup();
    setup(SONG);
    await settle();
    expect(screen.queryByRole('combobox', { name: 'Key' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Transpose, semitones' })).toBeTruthy();
  });

  it('Transpose: −/+ within ±6, saved per song, says the key it sounds in, moves the live piano until you leave', async () => {
    const { services, saved, unmount } = setup('prog-pop-axis');
    await settle();
    expect(transposeValue()).toBe('0');
    expect(services.audio.getLiveTranspose()).toBe(0);
    fireEvent.click(up());
    fireEvent.click(up());
    expect(transposeValue()).toBe('+2');
    expect(saved().transpose).toBe(2);
    expect(screen.getByText('sounds in D')).toBeTruthy();
    expect(headerChips()).toContain('C major · sounds in D');
    expect(screen.getByText("Leave your keyboard's own Transpose off — the app needs the real keys.")).toBeTruthy();
    expect(services.audio.getLiveTranspose()).toBe(2);
    for (let i = 0; i < 6; i++) fireEvent.click(up());
    expect(transposeValue()).toBe('+6');
    expect(up().disabled).toBe(true);
    for (let i = 0; i < 12; i++) fireEvent.click(down());
    expect(transposeValue()).toBe('−6');
    expect(down().disabled).toBe(true);
    expect(saved().transpose).toBe(-6);
    for (let i = 0; i < 6; i++) fireEvent.click(down());
    for (let i = 0; i < 6; i++) fireEvent.click(up());
    expect(transposeValue()).toBe('0');
    expect('transpose' in saved()).toBe(false);
    fireEvent.click(down());
    expect(services.audio.getLiveTranspose()).toBe(-1);
    unmount();
    expect(services.audio.getLiveTranspose()).toBe(0);
  });

  it('a transposed session sounds moved (pad, backing, Listen) while the lights stay on the keys to press', async () => {
    const services = createTestServices();
    const pads: { opts?: { transpose?: number } }[] = [];
    vi.spyOn(services.audio, 'playPad').mockImplementation((_pcs, _d, opts) => { pads.push({ opts }); });
    const startBacking = vi.spyOn(services.audio, 'startBacking');
    const playNotes = vi.spyOn(services.audio, 'playNotes').mockResolvedValue(undefined);
    const frames: GuideFrame[] = [];
    setup(SONG, { transpose: 3 }, { services });
    await settle();
    services.lights = {
      id: 'stub', label: 'Stub', render: f => { frames.push(f); }, clear: () => undefined, celebrate: () => undefined, dispose: () => undefined,
    };
    expect(services.audio.getLiveTranspose()).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(pads[0].opts?.transpose).toBe(3);
    expect(frames[frames.length - 1].now).toEqual([...stepMidis(0)].sort((a, b) => a - b));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();
    if (screen.queryByRole('button', { name: 'Again' })) fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect((startBacking.mock.calls[0][0] as BackingOptions).transpose).toBe(3);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();
    if (screen.queryByRole('button', { name: 'Again' })) fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    fireEvent.click(screen.getByRole('button', { name: /Listen first/ }));
    expect(playNotes.mock.calls[0][2]?.transpose).toBe(3);
    // The notes handed over (and lit) are the written ones.
    expect(playNotes.mock.calls[0][0][0].midi).toBe(songArrangement().notes[0].midi);
  });

  it('a MIDI piano not heard through the app: Transpose is off (0), with the way to Settings; monitoring on turns it back on', async () => {
    const services = createTestServices();
    vi.spyOn(services.midi, 'inputs').mockReturnValue([{ id: 'in-1', name: 'CASIO USB-MIDI' }]);
    const startBacking = vi.spyOn(services.audio, 'startBacking');
    const { pid } = setup('prog-pop-axis', { transpose: 4 }, { services });
    await settle();
    expect(transposeValue()).toBe('0');
    expect(up().disabled).toBe(true);
    expect(down().disabled).toBe(true);
    expect(screen.getByText('Your piano plays its own sound, so Transpose is off.')).toBeTruthy();
    expect(services.audio.getLiveTranspose()).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    expect((startBacking.mock.calls[0][0] as BackingOptions).transpose).toBe(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();
    if (screen.queryByRole('button', { name: 'Again' })) fireEvent.click(screen.getByRole('button', { name: 'Again' }));

    act(() => { services.profiles.update(pid, p => ({ ...p, settings: { ...p.settings, monitorInput: true } })); });
    expect(transposeValue()).toBe('+4');
    expect(services.audio.getLiveTranspose()).toBe(4);
    act(() => { services.profiles.update(pid, p => ({ ...p, settings: { ...p.settings, monitorInput: false } })); });
    fireEvent.click(screen.getByRole('button', { name: 'Settings: Hear notes through the app' }));
    expect(current()).toEqual({ name: 'settings' });
  });

  it('a running session keeps its Transpose for the live piano when Transpose turns off meanwhile', async () => {
    const services = createTestServices();
    vi.spyOn(services.midi, 'inputs').mockReturnValue([{ id: 'in-1', name: 'CASIO USB-MIDI' }]);
    const { pid } = setup('prog-pop-axis', { transpose: 4 }, { services });
    await settle();
    act(() => { services.profiles.update(pid, p => ({ ...p, settings: { ...p.settings, monitorInput: true } })); });
    expect(services.audio.getLiveTranspose()).toBe(4);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await settle();
    // The piano stops being heard through the app (or one is plugged in): Transpose is off for the
    // next session, not this one, so the live piano stays with the band.
    act(() => { services.profiles.update(pid, p => ({ ...p, settings: { ...p.settings, monitorInput: false } })); });
    expect(services.audio.getLiveTranspose()).toBe(4);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await settle();
    if (screen.queryByRole('button', { name: 'Again' })) fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    expect(transposeValue()).toBe('0');
    expect(services.audio.getLiveTranspose()).toBe(0);
  });
});

describe('PracticeScreen: feel line and pedal', () => {
  const pedalButton = () => screen.getByRole('button', { name: /^Pedal — press and hold/ });
  const pedalKey = (type: 'keydown' | 'keyup') => act(() => {
    document.body.dispatchEvent(new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
  });

  it('shows one short line on how the pattern should sound, next to the live pedal indicator', async () => {
    renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    // The first path step is whole notes.
    expect(screen.getByText('Feel: even, and let each chord ring · Pedal: change with each chord')).toBeTruthy();
    expect(document.querySelectorAll('.pr-feel')).toHaveLength(1);
    expect(pedalButton().getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('pedal-state').textContent).toBe('up ▲');
  });

  it('the line follows the chosen pattern', async () => {
    renderWithApp(<PracticeScreen songId="prog-pop-axis" styleId="waltz" />);
    await settle();
    expect(screen.getByText('Feel: firm on 1, light on 2 and 3 · Pedal: a little, or none')).toBeTruthy();
  });

  it('the pedal never changes what is lit', async () => {
    const renders: GuideFrame[] = [];
    const lights: LightDriver = {
      id: 'stub', label: 'Stub', render: f => { renders.push(f); }, clear: () => undefined, celebrate: () => undefined, dispose: () => undefined,
    };
    const { services } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    services.lights = lights; // after mount: the app clears services.lights while lit keys are off in settings
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const litNow = () => [...document.querySelectorAll('.pk-now')].map(el => (el as HTMLElement).dataset.midi).join(',');
    const before = litNow();
    const count = renders.length;
    expect(before).not.toBe('');
    expect(count).toBeGreaterThan(0);
    pedalKey('keydown');
    expect(screen.getByTestId('pedal-state').textContent).toBe('down ▼');
    expect(litNow()).toBe(before);
    pedalKey('keyup');
    expect(litNow()).toBe(before);
    expect(renders.length).toBe(count);
    expect(document.querySelectorAll('.pk-next, .pk-flash').length).toBe(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
  });

  it('a session played with the virtual pedal measures the pedal changes and reports them', async () => {
    const { services, profile } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    useFakeClock();
    // Hold the pedal through the first change (blurred), then change it cleanly on every chord.
    pedalKey('keydown');
    playChord(services, stepMidis(0));
    clockOffset += 3000;
    playChord(services, stepMidis(1));
    for (let i = 2; i < 8; i++) {
      clockOffset += 3000;
      pedalKey('keyup');
      playChord(services, stepMidis(i));
      clockOffset += 150;
      pedalKey('keydown');
    }
    clockOffset += 1000;
    pedalKey('keyup');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());

    const saved = services.profiles.get(profile!.id)!.sessions[0].stats;
    expect(saved.accuracy).toBe(1);
    expect(saved.pedal).toEqual({ changes: 7, clean: 6, blurred: 1, dry: 0, blurredTransitions: [{ key: 'C→G', count: 1 }] });
    // Computer keys have no touch to judge; the notes rang under the pedal.
    expect(saved.touch).toBeUndefined();
    expect(saved.length?.notes).toBeGreaterThan(0);
    // Stages do not depend on it: 100% in wait mode moves on as before.
    expect(services.profiles.get(profile!.id)!.songProgress[SONG].stage).toBe('pattern');

    const block = document.querySelector('.pr-sound');
    expect(block?.querySelector('h3')?.textContent).toBe('Pedal and touch');
    expect(within(block as HTMLElement).getByText('Pedal: 6 of 7 changes clean. C→G blurred — lift just as you play the new chord.')).toBeTruthy();
    // The recording followed the pedal too (same sustain path).
    expect(services.profiles.get(profile!.id)!.sessions[0].recordingId).toBeTruthy();
  });

  it('without the pedal the summary has no "Pedal and touch" block on computer keys', async () => {
    const { services } = renderWithApp(<PracticeScreen songId={SONG} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    useFakeClock();
    for (let i = 0; i < 8; i++) {
      // Hold each chord for most of its bar, so the note lengths are fine too.
      for (const m of stepMidis(i)) pressKey(services, m);
      clockOffset += 2800;
      for (const m of stepMidis(i)) pressKey(services, m, false);
      clockOffset += 200;
    }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy());
    const lines = [...document.querySelectorAll('.pr-sound-list li')].map(li => li.textContent ?? '');
    expect(lines.some(l => /^(Pedal|Touch):/.test(l))).toBe(false);
  });
});
