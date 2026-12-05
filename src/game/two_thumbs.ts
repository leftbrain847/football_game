/**
 * Two thumbs (J, 2026-12-04: "Right thumb moves the stick, left thumb makes the move. Spell that out visually and with
 * text in tutorial."): what the run lesson's card and the Controls sheet draw. One thumb steers on the dial; the other
 * flicks a move anywhere off it (`classifyGesture` in moves.ts reads those touches; the stick's own flicks,
 * stick_moves.ts, still work too).
 *
 * Which thumb is which comes from where the screen puts the dial (`dialCentre` in src/client/game/screen.ts): in
 * portrait it sits at the bottom centre, in reach of either thumb, so the card shows the right thumb on it (J's way);
 * held sideways it moves under the left thumb, so the right thumb flicks.
 *
 * Every flick here is one `classifyGesture` reads as that move: `flickPath` draws it as the gesture's own samples, and
 * a test runs each through `classifyGesture` (and the drawing's labels against this list), so the picture can't drift
 * from the controls. Pure: no DOM.
 */
import type { MoveKind } from '../../engine/src';
import type { Sample } from './controls';
import type { GestureConfig } from './moves';

export type FlickWay = 'left' | 'right' | 'up' | 'longUp' | 'down' | 'longDown' | 'circle';
export type ThumbSide = 'left' | 'right';

export interface ThumbFlick {
  way: FlickWay;
  /** The word on the drawing. */
  label: string;
  /** What `classifyGesture` makes of it ('power': truck if he's head-on, else stiff-arm: `powerMove`). */
  move: MoveKind | 'power';
}

/** The flicks the drawing shows, in the order the ghost thumb plays them. */
export const THUMB_FLICKS: readonly ThumbFlick[] = [
  { way: 'left', label: 'Juke', move: 'juke' },
  { way: 'right', label: 'Juke', move: 'juke' },
  { way: 'up', label: 'Truck / Stiff-arm', move: 'power' },
  { way: 'longUp', label: 'Hurdle', move: 'hurdle' },
  { way: 'down', label: 'Protect', move: 'protect' },
  { way: 'longDown', label: 'Slide', move: 'slide' },
  { way: 'circle', label: 'Spin', move: 'spin' },
];

export interface TwoThumbsConfig {
  /** The card's title and the dial's label. */
  title: string;
  steer: string;
  /** "<Right> thumb steers." and "<Left> thumb flicks a move." */
  steerLine: string;
  flickLine: string;
  /** The smaller line under it: where the flicks go, and what a tap does. */
  more: string;
  /** The card's button (a tap anywhere on the card does the same). */
  go: string;
  /** The help sheet's row for the two-thumb way. */
  helpAction: string;
  helpHow: string;
}

export const DEFAULT_TWO_THUMBS: TwoThumbsConfig = {
  title: 'Run with two thumbs',
  steer: 'Steer',
  steerLine: '{steer} thumb steers.',
  flickLine: '{flick} thumb flicks a move.',
  more: 'Flick anywhere off the dial. Short or long up and down are different moves.',
  go: 'Tap to go',
  helpAction: 'Two thumbs',
  helpHow: 'One thumb steers on the dial, the other flicks a move anywhere off it (drawn above). Or make every move on the stick itself:',
};

/** Which thumb is on the dial: the screen's rule (portrait: bottom centre, drawn under the right thumb; sideways: left). */
export function thumbSides(landscape: boolean): { steer: ThumbSide; flick: ThumbSide } {
  return landscape ? { steer: 'left', flick: 'right' } : { steer: 'right', flick: 'left' };
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The card's line: "Right thumb steers. Left thumb flicks a move." (sides per `thumbSides`). */
export function thumbsLine(sides: { steer: ThumbSide; flick: ThumbSide }, c: TwoThumbsConfig = DEFAULT_TWO_THUMBS): string {
  return `${c.steerLine.replace('{steer}', cap(sides.steer))} ${c.flickLine.replace('{flick}', cap(sides.flick))}`;
}

/**
 * A flick as the finger draws it (screen px, y down, from 0,0), sized from the gesture's own thresholds: a short flick
 * well past `flickMinPx` and under `longFlickPx`, a long one past `longFlickPx`, a circle past `circleTurnRad` and
 * `circleMinPx`, each inside its time limit. The drawing's arrows follow these paths; the test classifies them.
 */
export function flickPath(way: FlickWay, g: GestureConfig, steps = 8): Sample[] {
  const short = (g.flickMinPx + g.longFlickPx) / 2;
  const long = g.longFlickPx * 1.25;
  const line = (dx: number, dy: number, ms: number): Sample[] =>
    Array.from({ length: steps + 1 }, (_, i) => ({ x: (dx * i) / steps, y: (dy * i) / steps, at: (ms * i) / steps }));
  const flickMs = g.flickMaxMs * 0.6;
  switch (way) {
    case 'left':
      return line(-short, 0, flickMs);
    case 'right':
      return line(short, 0, flickMs);
    case 'up':
      return line(0, -short, flickMs);
    case 'longUp':
      return line(0, -long, flickMs);
    case 'down':
      return line(0, short, flickMs);
    case 'longDown':
      return line(0, long, flickMs);
    case 'circle': {
      // Most of a turn and a bit more, big enough to be well past circleMinPx, from the top of the circle.
      const turn = g.circleTurnRad * 1.2;
      const r = Math.max(28, (g.circleMinPx * 1.3) / turn);
      const n = Math.max(steps, 24);
      return Array.from({ length: n + 1 }, (_, i) => {
        const a = -Math.PI / 2 + (turn * i) / n;
        return { x: r * Math.cos(a), y: r + r * Math.sin(a), at: (g.circleMaxMs * 0.6 * i) / n };
      });
    }
  }
}
