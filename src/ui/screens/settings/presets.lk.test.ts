import { describe, expect, it } from 'vitest';
import { LIGHT_DEVICE_PRESETS, matchLightDevice, suggestLightDevice } from './presets';

describe('lit-key device presets', () => {
  const lk = LIGHT_DEVICE_PRESETS.find(p => p.id === 'casio-lk')!;
  it('Casio LK-280: navigate R channel 4, silent, 61 keys C2–C7', () => {
    expect(lk).toMatchObject({ channel: 4, muteChannel: true, lowest: 36, highest: 96 });
  });
  it('is suggested when a CASIO USB-MIDI output is connected', () => {
    expect(suggestLightDevice(['IAC Driver Bus 1', 'CASIO USB-MIDI'])?.id).toBe('casio-lk');
    expect(suggestLightDevice(['Roland Digital Piano'])).toBeUndefined();
  });
  it('recognises a config that already matches the preset', () => {
    expect(matchLightDevice({ channel: 4, lowest: 36, highest: 96 })?.id).toBe('casio-lk');
    expect(matchLightDevice({ channel: 1, lowest: 36, highest: 96 })).toBeUndefined();
  });
});
