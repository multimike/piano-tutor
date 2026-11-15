/**
 * The only way course screens light the lit-key keyboard (Casio LK-280) outside a practice session:
 * the keys to press NOW, steady — never `next`, `flash` or a celebration sweep. An empty list clears
 * the lights, and they are cleared when the component unmounts.
 */
import { useEffect } from 'react';
import type { Midi } from '../../../core/types';
import { keysToPressOnly } from '../../../lights/drivers';
import { EMPTY_FRAME } from '../../../lights/guide';
import { useApp } from '../../AppContext';

export function useSteadyLights(keys: Midi[]): void {
  const { services } = useApp();
  const sig = keys.join(',');
  useEffect(() => {
    const lights = services.lights;
    if (!lights) return;
    const now = sig ? sig.split(',').map(Number) : [];
    if (now.length) lights.render(keysToPressOnly({ ...EMPTY_FRAME, now }));
    else lights.clear();
  }, [sig, services]);
  useEffect(() => () => services.lights?.clear(), [services]);
}
