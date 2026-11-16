/**
 * "Find my channel" wizard: lights middle C on channel 1, 2, … 16 and asks whether it is lit.
 * Yes → onFound(channel). No → next channel. The note stays lit (steady) until the learner answers;
 * the probing and its clean-up live in useChannelProbe (shared with onboarding).
 * While the output is unplugged nothing is sent and the answers wait.
 */
import type { LightMidiOut } from '../../../lights/drivers';
import { Modal } from '../../components/common';
import { PROBE_CHANNELS, useChannelProbe } from './lightChecks';

export function ChannelWizard({ midi, outputId, outputName, connected = true, onFound, onClose }: {
  midi: LightMidiOut;
  outputId: string;
  outputName: string;
  /** Whether the output is plugged in right now (probes to an unplugged output would vanish). */
  connected?: boolean;
  onFound: (channel: number) => void;
  onClose: () => void;
}): JSX.Element {
  const probe = useChannelProbe({ midi, outputId, connected });
  const { channel, phase } = probe;

  const footer = phase !== 'exhausted'
    ? (
      <>
        <button type="button" className="btn btn-ghost" onClick={probe.again} disabled={!connected}>Light it again</button>
        <button type="button" className="btn" onClick={probe.next} disabled={!connected}>No</button>
        <button type="button" className="btn btn-primary" onClick={() => onFound(probe.found())}>Yes, it's lit</button>
      </>
    )
    : (
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        <button type="button" className="btn btn-primary" onClick={probe.restart} disabled={!connected}>Try again from channel 1</button>
      </>
    );

  return (
    <Modal title="Find my channel" onClose={onClose} footer={footer}>
      {!connected && (
        <p className="st-wiz-q" role="status">
          {outputName === 'your saved device' ? 'Your keyboard' : outputName} isn't connected right now. Plug it in and
          switch it on — we'll pick up from channel {channel} as soon as it's back.
        </p>
      )}
      {phase !== 'exhausted' ? (
        <div className="stack st-wiz">
          <p className="muted small">
            Sending to <strong>{outputName}</strong>. Watch the key just left of the middle of your keyboard —
            you might hear it too, that's fine.
          </p>
          <div className="st-wiz-step" aria-live="polite" aria-atomic="true">
            <span className="chip chip-accent mono">Channel {channel} of {PROBE_CHANNELS}</span>
            <p className="st-wiz-q">Is middle C lit?</p>
            <span className="cm-sr-only">Middle C sent {probe.sent} {probe.sent === 1 ? 'time' : 'times'}.</span>
          </div>
          <div className="st-wiz-dots" aria-hidden="true">
            {Array.from({ length: PROBE_CHANNELS }, (_, i) => (
              <i key={i} className={i + 1 < channel ? 'done' : i + 1 === channel ? 'on' : undefined} />
            ))}
          </div>
          <p className="muted small">
            {probe.lit || !connected || probe.sent === 0
              ? 'It stays lit until you answer.'
              : 'It went dark to be safe — press "Light it again" to see it once more.'}
          </p>
        </div>
      ) : (
        <div className="stack st-wiz" aria-live="polite">
          <p className="st-wiz-q">No luck on any channel this time.</p>
          <p className="muted small">
            That's not you — models differ, and some keyboards light their keys with their own (proprietary)
            messages instead of plain notes. Check that the right output is selected and the keyboard's
            light mode is on, then try again. You can still use the on-screen guide lights.
          </p>
        </div>
      )}
    </Modal>
  );
}
