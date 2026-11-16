/**
 * The welcome picture on the first-run profile screen: one octave of a piano (C to C) under its key
 * cover, with C, E and G — the first chord the app teaches — lit steadily in the key-light amber,
 * glowing a little onto their neighbours. Decorative (aria-hidden); colours come from the theme
 * tokens, so it follows light and dark. Nothing moves: lit keys are steady.
 */

const WHITE_W = 20;
const STEP = 21;
const TOP = 9;
const WHITE_H = 58;
const BLACK_W = 12;
const BLACK_H = 35;
const WHITES = 8; // C D E F G A B C
/** White-key indexes followed by a black key (C#, D#, F#, G#, A#). */
const BLACK_AFTER = [0, 1, 3, 4, 5];
/** C, E and G. */
const LIT = new Set([0, 2, 4]);
const WIDTH = WHITES * STEP + 1;
const HEIGHT = TOP + WHITE_H + 5;

/** A key: square top (it runs under the cover), rounded front corners. */
function keyPath(x: number, w: number, h: number, r: number): string {
  return `M${x} ${TOP}h${w}v${h - r}q0 ${r} ${-r} ${r}h${-(w - 2 * r)}q${-r} 0 ${-r} ${-r}z`;
}

const whiteX = (i: number) => 1 + i * STEP;
const blackX = (i: number) => whiteX(i + 1) - 0.5 - BLACK_W / 2;

export function HeroKeyboard() {
  const whites = Array.from({ length: WHITES }, (_, i) => i);
  return (
    <svg
      className="pf-hero-keys"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="pf-hk-white" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="pf-hk-white-top" />
          <stop offset="0.16" className="pf-hk-white" />
          <stop offset="1" className="pf-hk-white" />
        </linearGradient>
        <linearGradient id="pf-hk-lit" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="pf-hk-lit-top" />
          <stop offset="0.3" className="pf-hk-lit" />
          <stop offset="1" className="pf-hk-lit-low" />
        </linearGradient>
        <linearGradient id="pf-hk-black" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="pf-hk-black" />
          <stop offset="0.8" className="pf-hk-black-low" />
          <stop offset="1" className="pf-hk-black" />
        </linearGradient>
        <linearGradient id="pf-hk-cover" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="pf-hk-cover-top" />
          <stop offset="1" className="pf-hk-black" />
        </linearGradient>
        <filter id="pf-hk-glow" x="-60%" y="-20%" width="220%" height="140%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="pf-hk-soft" x="-10%" y="-100%" width="120%" height="300%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>

      {/* A soft shadow under the keyboard. */}
      <ellipse className="pf-hk-shadow" cx={WIDTH / 2} cy={TOP + WHITE_H + 1} rx={WIDTH / 2 - 6} ry="3" filter="url(#pf-hk-soft)" />

      {whites.filter(i => !LIT.has(i)).map(i => (
        <path key={i} className="pf-hk-wk" d={keyPath(whiteX(i), WHITE_W, WHITE_H, 3.5)} fill="url(#pf-hk-white)" />
      ))}
      {/* Lit keys after the others, so their glow spills onto the neighbours. */}
      <g filter="url(#pf-hk-glow)">
        {whites.filter(i => LIT.has(i)).map(i => (
          <path key={i} className="pf-hk-wk pf-hk-wk-lit" d={keyPath(whiteX(i), WHITE_W, WHITE_H, 3.5)} fill="url(#pf-hk-lit)" />
        ))}
      </g>

      {BLACK_AFTER.map(i => (
        <g key={i}>
          <path className="pf-hk-bk" d={keyPath(blackX(i), BLACK_W, BLACK_H, 2)} fill="url(#pf-hk-black)" />
          {/* The bevelled front catching the light. */}
          <rect className="pf-hk-bk-shine" x={blackX(i) + 1.5} y={TOP + BLACK_H - 4.5} width={BLACK_W - 3} height="1.4" rx="0.7" />
        </g>
      ))}

      {/* The key cover the keys run under, with its felt strip. */}
      <rect className="pf-hk-cover" x="0" y="0" width={WIDTH} height={TOP + 1} rx="3" fill="url(#pf-hk-cover)" />
      <rect className="pf-hk-felt" x="1" y={TOP - 0.6} width={WIDTH - 2} height="2" />
    </svg>
  );
}
