/**
 * "Find my channel" wizard: lights middle C on channel 1, 2, … 16 and asks whether it lit up.
 * Yes → onFound(channel). No → next channel. "Flash again" repeats the current channel.
 */
import { useEffect, useRef, useState } from 'react';
import { PROBE_NOTE, probeChannel } from '../../../lights/drivers';
import type { MidiManager } from '../../../midi/midiIO';
import { Modal } from '../../components/common';

type Phase = 'asking' | 'exhausted';

export function ChannelWizard({ midi, outputId, outputName, onFound, onClose }: {
  midi: Pick<MidiManager, 'send'>;
  outputId: string;
  outputName: string;
  onFound: (channel: number) => void;
  onClose: () => void;
}): JSX.Element {
  const [channel, setChannel] = useState(1);
  const [phase, setPhase] = useState<Phase>('asking');
  const [flashes, setFlashes] = useState(0);
  const probed = useRef(false);

  const probe = (ch: number) => {
    probeChannel(midi, outputId, ch, PROBE_NOTE);
    setFlashes(n => n + 1);
  };

  // First flash as soon as the wizard opens (guarded so StrictMode's double effect sends it once).
  useEffect(() => {
    if (probed.current) return;
    probed.current = true;
    probe(1);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const no = () => {
    if (channel >= 16) { setPhase('exhausted'); return; }
    const next = channel + 1;
    setChannel(next);
    probe(next);
  };

  const restart = () => {
    setPhase('asking');
    setChannel(1);
    probe(1);
  };

  const footer = phase === 'asking'
    ? (
      <>
        <button type="button" className="btn btn-ghost" onClick={() => probe(channel)}>Flash again</button>
        <button type="button" className="btn" onClick={no}>No</button>
        <button type="button" className="btn btn-primary" onClick={() => onFound(channel)}>Yes, it lit up</button>
      </>
    )
    : (
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        <button type="button" className="btn btn-primary" onClick={restart}>Try again from channel 1</button>
      </>
    );

  return (
    <Modal title="Find my channel" onClose={onClose} footer={footer}>
      {phase === 'asking' ? (
        <div className="stack st-wiz">
          <p className="muted small">
            Sending to <strong>{outputName}</strong>. Watch the key just left of the middle of your keyboard —
            you might hear it too, that's fine.
          </p>
          <div className="st-wiz-step" aria-live="polite" aria-atomic="true">
            <span className="chip chip-accent mono">Channel {channel} of 16</span>
            <p className="st-wiz-q">Did middle C light up?</p>
            <span className="cm-sr-only">Flash {flashes} sent.</span>
          </div>
          <div className="st-wiz-dots" aria-hidden="true">
            {Array.from({ length: 16 }, (_, i) => (
              <i key={i} className={i + 1 < channel ? 'done' : i + 1 === channel ? 'on' : undefined} />
            ))}
          </div>
          <p className="muted small">It blinks for about half a second. Missed it? Press "Flash again".</p>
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
