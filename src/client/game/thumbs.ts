/**
 * The two-thumbs drawing (src/game/two_thumbs.ts): one ghost thumb steering on the dial, the other flicking each move
 * in turn, every arrow labelled with its move. SVG as data (mounted by teams/svg.ts); the motion is game.css's
 * keyframes on classes (CSP 'self': no inline styles or scripts). The flick side's arrows lie along `flickPath`'s
 * directions, short and long as the gesture reads them; the words are `THUMB_FLICKS`' labels (a test holds them).
 */
import { THUMB_FLICKS, type FlickWay, type ThumbSide, type TwoThumbsConfig, DEFAULT_TWO_THUMBS } from '../../game/two_thumbs';
import { h, t, type SvgNode } from '../teams/svg';

export const THUMBS_VIEW = { w: 360, h: 244, flickW: 230 } as const;

/** Where each flick's arrow goes, from the thumb's tip (drawing units): its end, a side step so short and long don't overlap, and its label's spot. */
const ARROWS: Record<Exclude<FlickWay, 'circle'>, { from: [number, number]; to: [number, number]; label: [number, number]; anchor: 'start' | 'middle' | 'end' }> = {
  left: { from: [-20, 0], to: [-66, 0], label: [-44, -11], anchor: 'middle' },
  right: { from: [20, 0], to: [66, 0], label: [44, -11], anchor: 'middle' },
  up: { from: [-14, -18], to: [-14, -50], label: [-22, -44], anchor: 'end' },
  longUp: { from: [14, -18], to: [14, -92], label: [22, -84], anchor: 'start' },
  down: { from: [-14, 18], to: [-14, 50], label: [-22, 52], anchor: 'end' },
  longDown: { from: [14, 18], to: [14, 92], label: [22, 94], anchor: 'start' },
};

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

/** The drawing for this layout (`thumbSides`): the flick panel on the flick thumb's side, the dial on the other. */
export function twoThumbsSvg(sides: { steer: ThumbSide; flick: ThumbSide }, c: TwoThumbsConfig = DEFAULT_TWO_THUMBS): SvgNode {
  const V = THUMBS_VIEW;
  const fx = sides.flick === 'left' ? 0 : V.w - V.flickW;
  const sx = sides.flick === 'left' ? V.flickW : 0;
  const steerW = V.w - V.flickW;
  const tip = { x: fx + 130, y: 124 };
  const dial = { x: sx + steerW / 2, y: 156 };

  const flicks = THUMB_FLICKS.map((f, k) => {
    if (f.way === 'circle') {
      // Spin: draw a circle (off to the side, so it doesn't sit on the other arrows).
      const o = { x: fx + 34, y: 206 };
      // Clockwise from the top round to END (radians, screen y down); the head points along the way it's going.
      const R = 15, END = (-160 * Math.PI) / 180;
      const end = { x: o.x + R * Math.cos(END), y: o.y + R * Math.sin(END) };
      return h('g', { class: `tt-flick tt-k${k}`, 'data-way': f.way }, [
        h('path', { class: 'tt-arrow', d: `M ${o.x} ${o.y - R} A ${R} ${R} 0 1 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}` }),
        h('path', { class: 'tt-head', d: headAt(end, Math.atan2(Math.cos(END), -Math.sin(END))) }),
        t('text', { class: 'tt-label', x: o.x + 22, y: o.y + 4, 'text-anchor': 'start' }, f.label),
      ]);
    }
    const a = ARROWS[f.way];
    const x1 = tip.x + a.from[0], y1 = tip.y + a.from[1], x2 = tip.x + a.to[0], y2 = tip.y + a.to[1];
    return h('g', { class: `tt-flick tt-k${k}`, 'data-way': f.way }, [
      h('line', { class: 'tt-arrow', x1, y1, x2, y2 }),
      h('path', { class: 'tt-head', d: headAt({ x: x2, y: y2 }, Math.atan2(y2 - y1, x2 - x1)) }),
      t('text', { class: 'tt-label', x: tip.x + a.label[0], y: tip.y + a.label[1], 'text-anchor': a.anchor }, f.label),
    ]);
  });

  return h('svg', { class: `two-thumbs flick-${sides.flick}`, viewBox: `0 0 ${V.w} ${V.h}`, role: 'img', 'aria-label': 'Two thumbs: one steers on the dial, the other flicks a move' }, [
    h('line', { class: 'tt-divider', x1: sx === 0 ? steerW : V.flickW, y1: 24, x2: sx === 0 ? steerW : V.flickW, y2: V.h - 24 }),
    // The dial and the steering thumb: the knob and the thumb wander round it together.
    t('text', { class: 'tt-label tt-steer-label', x: dial.x, y: 96, 'text-anchor': 'middle' }, c.steer),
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
