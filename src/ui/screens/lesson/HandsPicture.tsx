/**
 * The finger-numbers picture for read steps (ReadStep.picture 'finger-numbers'): both hands, palms
 * down and fingers up, as they meet the keys, each finger numbered from the thumb (1) to the little
 * finger (5). The thumbs point towards each other, so on the left hand 1 is on the right.
 *
 * An outline drawing in the theme's colours (light and dark), one continuous outline per hand. Our own
 * drawing; the left hand is the right hand mirrored. It is a picture only: no keys, no lights.
 */

/** The right hand's outline (the left hand is this, mirrored). Palm down, fingers up, open at the wrist. */
const HAND =
  'M432 410 C428 370 412 345 402 322 C388 300 368 278 356 254 C348 238 358 224 372 230 ' +
  'C384 236 398 258 412 272 C418 278 422 276 422 262 L422 166 A15 15 0 0 1 452 166 ' +
  'L452 238 Q454 244 456 238 L456 148 A15 15 0 0 1 486 148 L486 236 Q488 242 490 236 ' +
  'L490 162 A14 14 0 0 1 518 162 L518 240 Q520 248 522 242 L522 200 A12 12 0 0 1 546 200 ' +
  'L546 262 C548 300 544 330 540 350 C536 375 532 395 530 410';

/** The right hand sits SHIFT to the right; the left hand is it mirrored about the picture's middle. */
const SHIFT = 40;
const MIDDLE = 340;
/** Where each number sits, just past its fingertip (right hand, before SHIFT): thumb, index … little. */
const NUMBERS: readonly [x: number, y: number][] = [[343, 215], [437, 132], [471, 114], [504, 128], [534, 168]];

const rightX = (x: number) => x + SHIFT;
const leftX = (x: number) => 2 * MIDDLE - rightX(x);

export function HandsPicture(): JSX.Element {
  return (
    <figure className="ls-hands">
      <svg
        className="ls-hands-svg"
        viewBox="80 96 520 356"
        role="img"
        aria-label="Finger numbers: on both hands the thumb is 1, then 2, 3 and 4, and the little finger is 5. The thumbs point towards each other."
      >
        <path className="ls-hand" d={HAND} transform={`translate(${SHIFT} 0)`} />
        <path className="ls-hand" d={HAND} transform={`translate(${2 * MIDDLE} 0) scale(-1 1) translate(${SHIFT} 0)`} />
        {NUMBERS.map(([x, y], i) => (
          <g key={i} aria-hidden="true">
            <circle className="ls-hand-num" cx={rightX(x)} cy={y} r="14" />
            <text className="ls-hand-num-text" x={rightX(x)} y={y}>{i + 1}</text>
            <circle className="ls-hand-num" cx={leftX(x)} cy={y} r="14" />
            <text className="ls-hand-num-text" x={leftX(x)} y={y}>{i + 1}</text>
          </g>
        ))}
        <text className="ls-hand-label" x={leftX(443)} y="440" aria-hidden="true">Left hand</text>
        <text className="ls-hand-label" x={rightX(443)} y="440" aria-hidden="true">Right hand</text>
      </svg>
    </figure>
  );
}
