/**
 * Practice's karaoke line: the words of a song that has them (core/lyrics), a line at a time, above the
 * chord strip. The syllable being sung is highlighted, the ones before it in the line are in the accent
 * ink, and the next line waits below in small muted text (after a verse's last line, the next verse's
 * first). Before Start: the first line, nothing highlighted.
 *
 * Timing is the session's (PracticeSession.lyricBeat): the backing's beat in play-along, the current
 * step in wait mode, the playback in Listen first. It is read each animation frame and the line
 * re-renders only when what it shows changes. Nothing moves but the highlight (no transitions with
 * reduced motion). The region is named "Words" and is not a live region: a screen reader reads the line
 * when it gets there, rather than hearing every syllable.
 */
import { Fragment, useReducer, useRef } from 'react';
import { karaokeAt, type KaraokeSyllable, type KaraokeView, type LyricLayout } from '../../../core/lyrics';
import { useAnimationFrame } from '../../hooks';

export interface KaraokeLineProps {
  layout: LyricLayout;
  /** The beat the words follow now (null = nothing playing). Read on render and every animation frame. */
  beat(): number | null;
  /** A session (or Listen first) is running: follow the beat. Otherwise the first line, nothing lit. */
  active: boolean;
  /**
   * The language of the words ('sv' for the Swedish songs). Only the sung and next lines carry it: the
   * region's name and "Verse N of M" stay in the page's language, so a screen reader reads them in its own voice.
   */
  lang?: string;
}

/** What a view shows, as text: a new frame re-renders only when this changes. */
function signature(v: KaraokeView): string {
  return `${v.lineKey}|${v.line.map((s) => s.state[0]).join('')}`;
}

/** The syllables grouped into words, so a line wraps between words, never inside one. */
function words(line: KaraokeSyllable[]): KaraokeSyllable[][] {
  const out: KaraokeSyllable[][] = [];
  let cur: KaraokeSyllable[] = [];
  for (const s of line) {
    cur.push(s);
    if (s.wordEnd) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}

export function KaraokeLine({ layout, beat, active, lang }: KaraokeLineProps): JSX.Element {
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const shown = useRef('');
  const view = karaokeAt(layout, active ? beat() : null);
  shown.current = signature(view);
  const ws = words(view.line);
  useAnimationFrame(active, () => {
    if (signature(karaokeAt(layout, beat())) !== shown.current) rerender();
  });

  return (
    <section className="pr-words" aria-label="Words">
      {view.verses > 1 && <p className="pr-words-verse">Verse {view.verse} of {view.verses}</p>}
      <p className="pr-words-line" key={view.lineKey} lang={lang}>
        {ws.map((w, i) => (
          <Fragment key={i}>
            {i > 0 && ' '}
            <span className="pr-word">
              {w.map((s, j) => <span key={j} className={`pr-syl pr-syl-${s.state}`}>{s.text}</span>)}
            </span>
          </Fragment>
        ))}
      </p>
      {view.next && <p className="pr-words-next" lang={lang}>{view.next}</p>}
    </section>
  );
}
