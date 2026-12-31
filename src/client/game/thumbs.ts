/**
 * The two-thumbs drawing (src/game/two_thumbs.ts): one ghost thumb steering on the dial, the other flicking each move
 * in turn, every arrow labelled with its move. SVG as data (mounted by teams/svg.ts); the motion is game.css's
 * keyframes on classes (CSP 'self': no inline styles or scripts). The flick side's arrows lie along the ways
 * `flickPath` draws (the eight flicks from the thumb's tip; ↑ and ↓ out and back as hairpins beside them); the words
 * are `THUMB_FLICKS`' labels (a test holds them).
 */
import { FLICK_UNIT, THUMB_FLICKS, type FlickWay, type ThumbSide, type TwoThumbsConfig, DEFAULT_TWO_THUMBS } from '../../game/two_thumbs';
import { h, t, type SvgNode } from '../teams/svg';

export const THUMBS_VIEW = { w: 380, h: 260, flickW: 260 } as const;

/** A plain flick's arrow from the thumb's tip (drawing units): it starts `ARROW.from` out along its way and ends `ARROW.to` out. */
const ARROW = { from: 20, to: 56, diagFrom: 21, diagTo: 57 } as const;
/** Each plain flick's label spot (from the tip) and anchor. */
const LABELS: Record<Exclude<FlickWay, 'upBack' | 'downBack'>, { at: [number, number]; anchor: 'start' | 'middle' | 'end' }> = {
  left: { at: [-40, -9], anchor: 'middle' },
  right: { at: [40, -9], anchor: 'middle' },
  up: { at: [0, -62], anchor: 'middle' },
  down: { at: [0, 68], anchor: 'middle' },
  upLeft: { at: [-44, -44], anchor: 'end' },
  upRight: { at: [44, -44], anchor: 'start' },
  downLeft: { at: [-44, 52], anchor: 'end' },
  downRight: { at: [44, 52], anchor: 'start' },
};
/** Out and back, drawn as a hairpin off to the side: out along `x0`, round, home along `x1`, between `near` and `far` from the tip (up: negative). */
const HAIRPIN = { x0: -118, x1: -106, near: 24, far: 84, labelGap: 12 } as const;

/** An arrowhead with its point at `p`, pointing along `ang` (radians). */
function headAt(p: { x: number; y: number }, ang: number): string {
  const back = (d: number) => `${(p.x - 8 * Math.cos(ang + d)).toFixed(1)} ${(p.y - 8 * Math.sin(ang + d)).toFixed(1)}`;
  return `M ${back(0.5)} L ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${back(-0.5)}`;
}

/** A ghost thumb with its tip at 0,0 (the pad of the thumb), the body running down toward its side of the phone. */
function thumbShape(side: ThumbSide): SvgNode {
  const tilt = side === 'left' ? 24 : -24;
  return h('g', { class: 'tt-thumb', transform: `rotate(${tilt})` }, [
    h('ellipse', { class: 'tt-skin', cx: 0, cy: 38, rx: 17, ry: 40 }),
    h('ellipse', { class: 'tt-nail', cx: 0, cy: 12, rx: 8, ry: 10 }),
  ]);
}

/** The drawing for this layout (`thumbSides`): the flick panel on the flick thumb's side, the dial on the other. `lit` (after a miss): the flicks glow, the dial goes quiet. */
export function twoThumbsSvg(sides: { steer: ThumbSide; flick: ThumbSide }, c: TwoThumbsConfig = DEFAULT_TWO_THUMBS, lit = false): SvgNode {
  const V = THUMBS_VIEW;
  const fx = sides.flick === 'left' ? 0 : V.w - V.flickW;
  const sx = sides.flick === 'left' ? V.flickW : 0;
  const steerW = V.w - V.flickW;
  const tip = { x: fx + 140, y: 132 };
  const dial = { x: sx + steerW / 2, y: 166 };

  const flicks = THUMB_FLICKS.map((f, k) => {
    if (f.way === 'upBack' || f.way === 'downBack') {
      // Out and back: a hairpin, out along one side and home along the other, the head pointing home.
      const sgn = f.way === 'upBack' ? -1 : 1;
      const H = HAIRPIN, r = (H.x1 - H.x0) / 2;
      const X0 = tip.x + H.x0, X1 = tip.x + H.x1, Yn = tip.y + sgn * H.near, Yf = tip.y + sgn * H.far;
      const sweep = sgn < 0 ? 1 : 0;
      return h('g', { class: `tt-flick tt-k${k}`, 'data-way': f.way }, [
        h('path', { class: 'tt-arrow', d: `M ${X0} ${Yn} L ${X0} ${Yf} A ${r} ${r} 0 0 ${sweep} ${X1} ${Yf} L ${X1} ${Yn}` }),
        h('path', { class: 'tt-head', d: headAt({ x: X1, y: Yn }, sgn < 0 ? Math.PI / 2 : -Math.PI / 2) }),
        t('text', { class: 'tt-label', x: (X0 + X1) / 2, y: Yf + sgn * H.labelGap + (sgn > 0 ? 4 : 0), 'text-anchor': 'middle' }, f.label),
      ]);
    }
    const [ux, uy] = FLICK_UNIT[f.way];
    const diag = ux !== 0 && uy !== 0;
    const a = diag ? ARROW.diagFrom : ARROW.from, b = diag ? ARROW.diagTo : ARROW.to;
    const x1 = tip.x + ux * a, y1 = tip.y + uy * a, x2 = tip.x + ux * b, y2 = tip.y + uy * b;
    const L = LABELS[f.way];
    return h('g', { class: `tt-flick tt-k${k}`, 'data-way': f.way }, [
      h('line', { class: 'tt-arrow', x1: +x1.toFixed(1), y1: +y1.toFixed(1), x2: +x2.toFixed(1), y2: +y2.toFixed(1) }),
      h('path', { class: 'tt-head', d: headAt({ x: x2, y: y2 }, Math.atan2(y2 - y1, x2 - x1)) }),
      t('text', { class: 'tt-label', x: tip.x + L.at[0], y: tip.y + L.at[1], 'text-anchor': L.anchor }, f.label),
    ]);
  });

  return h('svg', { class: `two-thumbs flick-${sides.flick}${lit ? ' lit' : ''}`, viewBox: `0 0 ${V.w} ${V.h}`, role: 'img', 'aria-label': 'Two thumbs: one steers on the dial, the other flicks a move' }, [
    h('line', { class: 'tt-divider', x1: sx === 0 ? steerW : V.flickW, y1: 24, x2: sx === 0 ? steerW : V.flickW, y2: V.h - 24 }),
    // The dial and the steering thumb: the knob and the thumb wander round it together.
    t('text', { class: 'tt-label tt-steer-label', x: dial.x, y: dial.y - 64, 'text-anchor': 'middle' }, c.steer),
    h('circle', { class: 'tt-dial', cx: dial.x, cy: dial.y, r: 46 }),
    h('g', { transform: `translate(${dial.x} ${dial.y})` }, [
      h('g', { class: 'tt-steer-hand' }, [h('circle', { class: 'tt-knob', cx: 0, cy: 0, r: 15 }), thumbShape(sides.steer)]),
    ]),
    // The flicking thumb: plays each flick in turn while its arrow lights.
    h('g', { transform: `translate(${tip.x} ${tip.y})` }, [h('g', { class: 'tt-flick-hand' }, [thumbShape(sides.flick), h('circle', { class: 'tt-touch', cx: 0, cy: 0, r: 6 })])]),
    ...flicks,
  ]);
}

/** Every word on the drawing (for the test: the labels are the move mapping's). */
export function svgLabels(n: SvgNode): string[] {
  return [...(n.text !== undefined ? [n.text] : []), ...n.children.flatMap(svgLabels)];
}
