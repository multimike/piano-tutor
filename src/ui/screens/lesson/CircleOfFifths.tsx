/**
 * The circle-of-fifths picture for read steps (ReadStep.picture 'circle-of-fifths'): the twelve major keys
 * round a clock face with C at the top. Clockwise each key is a 5th up and has one more sharp; anticlockwise
 * each is a 5th down and has one more flat. Under each key name: how many sharps or flats it has.
 *
 * Drawn in the theme's colours (light and dark). A picture only: no keys, no lights.
 */

/** Clockwise from the top: key name and its sharps (+) or flats (−). F♯ and G♭ share the bottom. */
const KEYS: readonly [name: string, accidentals: string][] = [
  ['C', 'none'], ['G', '1♯'], ['D', '2♯'], ['A', '3♯'], ['E', '4♯'], ['B', '5♯'],
  ['F♯/G♭', '6♯/6♭'], ['D♭', '5♭'], ['A♭', '4♭'], ['E♭', '3♭'], ['B♭', '2♭'], ['F', '1♭'],
];

const C = 180;      // centre
const RING = 138;   // key circles
const ARROW = 84;   // the two arrows inside

const at = (i: number, r: number): [number, number] => {
  const a = (i * 30 - 90) * (Math.PI / 180);
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};

/** An arc of radius ARROW from clock position a to b (in twelfths; b > a draws clockwise). */
function arc(a: number, b: number): string {
  const [x1, y1] = at(a, ARROW);
  const [x2, y2] = at(b, ARROW);
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${ARROW} ${ARROW} 0 0 ${b > a ? 1 : 0} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export function CircleOfFifths(): JSX.Element {
  return (
    <figure className="ls-circle">
      <svg
        className="ls-circle-svg"
        viewBox="0 0 360 360"
        role="img"
        aria-label={
          'The circle of fifths. C is at the top with no sharps or flats. Going clockwise, each key is a 5th up ' +
          'and has one more sharp: G, D, A, E, B, then F sharp. Going anticlockwise, each key is a 5th down and ' +
          'has one more flat: F, B flat, E flat, A flat, D flat, then G flat — the same key as F sharp.'
        }
      >
        <defs>
          <marker id="ls-circle-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" className="ls-circle-head" />
          </marker>
          <marker id="ls-circle-head-flat" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" className="ls-circle-head is-flat" />
          </marker>
        </defs>
        <circle cx={C} cy={C} r={RING} className="ls-circle-track" />
        <path d={arc(0.6, 2.9)} className="ls-circle-arrow is-sharp" markerEnd="url(#ls-circle-head)" />
        <path d={arc(-0.6, -2.9)} className="ls-circle-arrow is-flat" markerEnd="url(#ls-circle-head-flat)" />
        <text x={C + 36} y={C - 8} className="ls-circle-note">up a 5th</text>
        <text x={C + 36} y={C + 10} className="ls-circle-note">+1 ♯</text>
        <text x={C - 36} y={C - 8} className="ls-circle-note">down a 5th</text>
        <text x={C - 36} y={C + 10} className="ls-circle-note">+1 ♭</text>
        {KEYS.map(([name, acc], i) => {
          const [x, y] = at(i, RING);
          const wide = name.length > 2;
          return (
            <g key={name} className={`ls-circle-key${i === 0 ? ' is-home' : i < 6 ? ' is-sharp' : i > 6 ? ' is-flat' : ''}`}>
              <circle cx={x} cy={y} r={wide ? 30 : 24} />
              <text x={x} y={y - (wide ? 5 : 4)} className="ls-circle-name" style={wide ? { fontSize: '13px' } : undefined}>{name}</text>
              <text x={x} y={y + 11} className="ls-circle-acc">{acc}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
