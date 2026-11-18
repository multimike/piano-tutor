import { describe, expect, it } from 'vitest';
import { feelLine, getStyle, PEDAL_ADVICE_TEXT, STYLES, styleFeel } from './patterns';

describe('style feel records', () => {
  it('every style has one, and it is valid', () => {
    expect(STYLES).toHaveLength(22);
    for (const style of STYLES) {
      const feel = style.feel;
      expect(feel, style.id).toBeDefined();
      if (!feel) continue;
      expect(['change', 'light', 'none'], style.id).toContain(feel.pedal);
      expect([undefined, 'held', 'short'], style.id).toContain(feel.length);
      expect([undefined, 'bass'], style.id).toContain(feel.balance);
      // Accents: inside the bar, on a beat or an "and", in order, no doubles.
      for (const a of feel.accents) {
        expect(a, style.id).toBeGreaterThanOrEqual(0);
        expect(a, style.id).toBeLessThan(style.beatsPerBar);
        expect(Number.isInteger(a * 2), style.id).toBe(true);
      }
      expect([...feel.accents].sort((x, y) => x - y), style.id).toEqual(feel.accents);
      expect(new Set(feel.accents).size, style.id).toBe(feel.accents.length);
      // One short plain phrase: no full stop, no shouting, fits on a line.
      expect(feel.text.trim(), style.id).toBe(feel.text);
      expect(feel.text.length, style.id).toBeGreaterThan(5);
      expect(feel.text.length, style.id).toBeLessThanOrEqual(64);
      expect(feel.text.endsWith('.'), style.id).toBe(false);
      expect(styleFeel(style.id)).toBe(feel);
    }
  });

  it('pedal advice: change for the ballad family, none where the gaps are the groove', () => {
    const advice = (id: string) => styleFeel(id)?.pedal;
    for (const id of ['whole', 'half', 'pulse', 'broken', 'arpeggio', 'broken-octave', 'rocking', 'cascade', 'ballad-sync']) {
      expect(advice(id), id).toBe('change');
    }
    for (const id of ['reggae', 'shuffle', 'boogie-shuffle', 'boogie-walk', 'boogie-riff', 'swing', 'bossa']) {
      expect(advice(id), id).toBe('none');
    }
    for (const id of ['waltz', 'pop8', 'ballad-push', 'alberti', 'gospel', 'kick-bass']) expect(advice(id), id).toBe('light');
  });

  it('musically sensible defaults', () => {
    expect(styleFeel('waltz')).toMatchObject({ accents: [0], balance: 'bass', text: 'firm on 1, light on 2 and 3' });
    expect(styleFeel('pulse')?.accents).toEqual([0, 2]);
    expect(styleFeel('pop8')?.accents).toEqual([0, 1, 2, 3]);
    expect(styleFeel('reggae')).toMatchObject({ accents: [], length: 'short' });
    expect(styleFeel('arpeggio')).toMatchObject({ accents: [], length: 'held' });
    expect(styleFeel('broken')).toMatchObject({ accents: [], length: 'held' });
    expect(styleFeel('shuffle')?.text).toMatch(/long-short/);
    // The accented beats are the ones the pattern itself plays a little louder.
    expect(getStyle('ballad-push').feel?.accents).toEqual([0, 3.5]);
  });

  it('feelLine is one short line: the touch, then the pedal', () => {
    expect(feelLine('waltz')).toBe('Feel: firm on 1, light on 2 and 3 · Pedal: a little, or none');
    expect(feelLine('broken')).toBe('Feel: even and connected · Pedal: change with each chord');
    expect(feelLine('reggae')).toBe(`Feel: short, crisp off-beat chords · Pedal: ${PEDAL_ADVICE_TEXT.none}`);
    for (const style of STYLES) {
      const line = feelLine(style.id);
      expect(line, style.id).toMatch(/^Feel: .+ · Pedal: .+$/);
      expect((line ?? '').length, style.id).toBeLessThanOrEqual(110);
    }
  });

  it('an unknown style (an imported part) has no feel', () => {
    expect(styleFeel('reference')).toBeUndefined();
    expect(feelLine('reference')).toBeNull();
  });
});
