/**
 * "Find my channel" wizard: lights middle C on channel 1, 2, … 16 and asks whether it lit up.
 * Yes → onFound(channel). No → next channel. "Flash again" repeats the current channel.
 * Each new flash first ends the previous one (so its pending note-off can't cut the new one short);
 * closing ends it too. While the output is unplugged nothing is sent and the answers wait.
 */
import { useEffect, useRef, useState } from 'react';
import { PROBE_NOTE, probeChannel, type LightMidiOut, type StopProbe } from '../../../lights/drivers';
import { Modal } from '../../components/common';

type Phase = 'asking' | 'exhausted';

export function ChannelWizard({ midi, outputId, outputName, connected = true, onFound, onClose }: {
  midi: LightMidiOut;
  outputId: string;
  outputName: string;
  /** Whether the output is plugged in right now (probes to an unplugged output would vanish). */
  connected?: boolean;
  onFound: (channel: number) => void;
  onClose: () => void;
}): JSX.Element {
  const [channel, setChannel] = useState(1);
  const [phase, setPhase] = useState<Phase>('asking');
  const [flashes, setFlashes] = useState(0);
  const probed = useRef(false);
  const stopRef = useRef<StopProbe | null>(null);
  const channelRef = useRef(channel);
  channelRef.current = channel;

  const stopFlash = () => {
    stopRef.current?.();
    stopRef.current = null;
  };

  const probe = (ch: number) => {
    stopFlash();
    stopRef.current = probeChannel(midi, outputId, ch, PROBE_NOTE);
    setFlashes(n => n + 1);
  };

  // First flash as soon as the wizard opens (guarded so StrictMode's double effect sends it once).
  // When opened (or left open) while the output is unplugged, the first flash waits for it.
  useEffect(() => {
    if (probed.current || !connected || phase !== 'asking') return;
    probed.current = true;
    probe(channelRef.current);
  }, [connected]); // eslint-disable-line react-hooks/exhaustive-deps

  // Closing mid-flash turns middle C off straight away.
  useEffect(() => () => stopFlash(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Unplugged mid-way: the next flash should happen once it is back.
  useEffect(() => {
    if (!connected) probed.current = false;
  }, [connected]);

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
        <button type="button" className="btn btn-ghost" onClick={() => probe(channel)} disabled={!connected}>Flash again</button>
        <button type="button" className="btn" onClick={no} disabled={!connected}>No</button>
        <button type="button" className="btn btn-primary" onClick={() => onFound(channel)}>Yes, it lit up</button>
      </>
    )
    : (
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        <button type="button" className="btn btn-primary" onClick={restart} disabled={!connected}>Try again from channel 1</button>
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
