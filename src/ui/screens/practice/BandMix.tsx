/**
 * "Band & singer": on/off and volume for an imported song's own backing and singer tracks, or for a
 * built-in carol's tune, hummed by the app (its singer, see core/carolTunes).
 * Sound only — nothing here lights a key. They are heard in play-along (wait mode pauses for the
 * learner, and a band would stall mid-phrase), and they always sit under the learner's own part
 * (the audio mix shares out a fixed budget across however many notes and tracks sound at once — see
 * backingTimeline importedGains — so 100% here is still quieter than one of the player's notes).
 *
 * Switching a role back on returns to its level from before it was switched off, also after a session
 * ran or the screen was left (remembered per profile + song, see mixMemory). The singer-stage nudge
 * shows only while the singer is off from before, and goes away for good once dismissed, or once the
 * player switches the singer off at that stage themselves.
 */
import { useId, useState } from 'react';
import type { PracticeMode } from '../../../core/types';
import { DEFAULT_BAND_MIX, DEFAULT_SINGER_MIX, type ResolvedMix } from './helpers';
import { readMixMemory, writeMixMemory } from './mixMemory';

export type MixRole = keyof ResolvedMix;

export interface BandMixProps {
  /** Which roles the song has tracks for (a row is shown for each). */
  roles: { backing: boolean; singer: boolean };
  /** Track names per role, shown under the row label (e.g. "Pads, Bass"). */
  names: { backing: string[]; singer: string[] };
  mix: ResolvedMix;
  onChange(role: MixRole, level: number): void;
  /** True while a session runs: the levels apply from the next start. */
  disabled: boolean;
  mode: PracticeMode;
  /** The song is at the singer stage: nudge towards the recorded singer while it is off. */
  singerStage: boolean;
  /** The singer is the app humming a built-in tune (a carol's), not a recording: the nudge says so. */
  hummed?: boolean;
  /** Why the song's singer is left out this time (a carol's tune under a style in another time), shown in its place. */
  singerNote?: string;
  /** Profile + song: what this browser remembers for the panel (last levels, nudge dismissed). */
  memoryKey: string;
}

const ROW_LABEL: Record<MixRole, string> = { backing: 'Backing', singer: 'Singer' };
const DEFAULT_LEVEL: Record<MixRole, number> = { backing: DEFAULT_BAND_MIX, singer: DEFAULT_SINGER_MIX };
const NEXT_PLAY = 'Changes apply the next time you press Start';

/** Volume as a whole percentage on the slider's 5% grid. */
function percent(level: number): number {
  return Math.round(Math.min(1, Math.max(0, level)) * 100);
}

export function BandMix(p: BandMixProps): JSX.Element {
  const id = useId();
  // Switching a role back on returns to the level it had before it was switched off (remembered
  // across sessions and visits: this panel is unmounted while a session runs).
  const [lastOn, setLastOn] = useState<ResolvedMix>(() => {
    const remembered = readMixMemory(p.memoryKey).lastOn ?? {};
    return {
      backing: p.mix.backing > 0 ? p.mix.backing : remembered.backing ?? DEFAULT_LEVEL.backing,
      singer: p.mix.singer > 0 ? p.mix.singer : remembered.singer ?? DEFAULT_LEVEL.singer,
    };
  });
  const [nudgeDismissed, setNudgeDismissed] = useState(() => readMixMemory(p.memoryKey).nudgeDismissed === true);
  const dismissNudge = () => {
    setNudgeDismissed(true);
    writeMixMemory(p.memoryKey, { nudgeDismissed: true });
  };
  const set = (role: MixRole, level: number) => {
    if (level > 0) setLastOn(l => ({ ...l, [role]: level }));
    else if (p.mix[role] > 0) {
      // Going off: remember the level to come back to.
      writeMixMemory(p.memoryKey, { lastOn: { [role]: lastOn[role] } });
      // Switching the singer off at the singer stage is an answer to the nudge: don't argue with it.
      if (role === 'singer' && p.singerStage) dismissNudge();
    }
    p.onChange(role, level);
  };
  const rows = (['backing', 'singer'] as const).filter(r => p.roles[r]);
  const nudge = p.singerStage && p.roles.singer && p.mix.singer <= 0 && !nudgeDismissed;

  return (
    <section className="card pr-mix" aria-labelledby={`${id}-h`} title={p.disabled ? NEXT_PLAY : undefined}>
      <h2 id={`${id}-h`} className="pr-card-title">Band &amp; singer</h2>
      {rows.map(role => {
        const on = p.mix[role] > 0;
        const pc = percent(p.mix[role]);
        const labelId = `${id}-${role}`;
        const names = p.names[role].join(', ');
        return (
          <div key={role} className="pr-mix-row">
            <div className="pr-mix-head">
              <span className="pr-mix-name">
                <span id={labelId} className="pr-label">{ROW_LABEL[role]}</span>
                {names && <span className="small muted pr-mix-tracks">{names}</span>}
              </span>
              <button
                type="button"
                role="switch"
                className="pr-switch"
                aria-checked={on}
                aria-labelledby={labelId}
                disabled={p.disabled}
                onClick={() => set(role, on ? 0 : lastOn[role])}
              >
                <span className="pr-switch-thumb" aria-hidden="true" />
                <span className="pr-switch-text" aria-hidden="true">{on ? 'On' : 'Off'}</span>
              </button>
            </div>
            <div className="pr-mix-volume">
              <input
                type="range"
                className="pr-range"
                min={0}
                max={100}
                step={5}
                value={pc}
                disabled={p.disabled}
                aria-label={`${ROW_LABEL[role]} volume`}
                aria-valuetext={on ? `${pc} percent` : 'off'}
                onChange={e => set(role, Number(e.target.value) / 100)}
              />
              <span className="mono small pr-mix-pct" aria-hidden="true">{on ? `${pc}%` : 'Off'}</span>
            </div>
          </div>
        );
      })}
      {p.singerNote && <p className="small muted pr-mix-note">{p.singerNote}</p>}
      {nudge && (
        <div className="pr-mix-nudge">
          <p className="small">
            {p.hummed ? 'Ready for a singer? Turn on the hummed tune and play along.' : 'Ready for a singer? Turn on the recorded singer and play along.'}
          </p>
          <div className="pr-mix-nudge-actions">
            <button type="button" className="btn btn-sm" disabled={p.disabled} onClick={() => set('singer', lastOn.singer)}>
              Turn on the singer
            </button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={p.disabled} onClick={dismissNudge}>
              Not now
            </button>
          </div>
        </div>
      )}
      {rows.length > 0 && <p className="pr-hint small muted">
        {p.mode === 'wait'
          ? 'You’ll hear them when you play along — wait mode keeps them quiet so nothing runs ahead of you.'
          : 'They play along with you and stay under your own part. Never lit, never scored.'}
      </p>}
    </section>
  );
}
