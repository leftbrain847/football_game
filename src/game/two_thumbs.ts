/**
 * Two thumbs (J, 2026-12-04: "Right thumb moves the stick, left thumb makes the move. Spell that out visually and with
 * text in tutorial."): what the run lesson's card and the Controls sheet draw. One thumb steers on the dial; the other
 * flicks a move anywhere off it (`classifyGesture` in moves.ts reads those touches; the stick's own flicks,
 * stick_moves.ts, still work too).
 *
 * Which thumb is which comes from where the screen puts the stick (`controlSpots` in flick_pad.ts, J 2026-12-05): bottom
 * left in portrait and sideways alike (J, 2026-12-21), so the left thumb steers and the right flicks, over the d-pad bottom right.
 *
 * Every flick here is one `classifyGesture` reads as that move: `flickPath` draws it as the gesture's own samples, and
 * a test runs each through `classifyGesture` (and the drawing's labels against this list), so the picture can't drift
 * from the controls. Pure: no DOM.
 */
import type { MoveKind } from '../../engine/src';
import type { Sample } from './controls';
import type { FlickDir, GestureConfig } from './moves';

/** The eight plain flicks, and ↑ / ↓ out and back. */
export type FlickWay = FlickDir | 'upBack' | 'downBack';
export type ThumbSide = 'left' | 'right';

export interface ThumbFlick {
  way: FlickWay;
  /** The word on the drawing. */
  label: string;
  /** What `classifyGesture` makes of it, and the screen side it carries (−1 left, +1 right) if any. */
  move: MoveKind;
  dir?: -1 | 1;
}

/** The flicks the drawing shows (the whole map, J 2026-12-05), in the order the ghost thumb plays them. */
export const THUMB_FLICKS: readonly ThumbFlick[] = [
  { way: 'left', label: 'Juke', move: 'juke', dir: -1 },
  { way: 'right', label: 'Juke', move: 'juke', dir: 1 },
  { way: 'up', label: 'Truck', move: 'truck' },
  { way: 'upLeft', label: 'Stiff-arm', move: 'stiffArm', dir: -1 },
  { way: 'upRight', label: 'Stiff-arm', move: 'stiffArm', dir: 1 },
  { way: 'down', label: 'Protect', move: 'protect' },
  { way: 'downLeft', label: 'Spin', move: 'spin', dir: -1 },
  { way: 'downRight', label: 'Spin', move: 'spin', dir: 1 },
  { way: 'upBack', label: 'Hurdle', move: 'hurdle' },
  { way: 'downBack', label: 'Slide', move: 'slide' },
];

/** Each way as a unit step on screen (y down). */
export const FLICK_UNIT: Readonly<Record<FlickDir, [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
  upLeft: [-Math.SQRT1_2, -Math.SQRT1_2],
  upRight: [Math.SQRT1_2, -Math.SQRT1_2],
  downLeft: [-Math.SQRT1_2, Math.SQRT1_2],
  downRight: [Math.SQRT1_2, Math.SQRT1_2],
};

export interface TwoThumbsConfig {
  /** The card's title and the dial's label. */
  title: string;
  steer: string;
  /** "<Right> thumb steers." and "<Left> thumb flicks a move." */
  steerLine: string;
  flickLine: string;
  /** The smaller line under it: where the flicks go, and what a tap does. */
  more: string;
  /** The one line after a miss. */
  again: string;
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
  more: 'Flick anywhere off the stick: the pad bottom right shows how. Up and back hurdles, down and back slides.',
  again: 'Wait for him. Flick as he closes.',
  go: 'Tap to go',
  helpAction: 'Two thumbs',
  helpHow: 'One thumb steers on the dial, the other flicks a move anywhere off it (drawn above):',
};

/**
 * Which side the steering stick sits on (J, 2026-12-07: "L and R stick / d pad to flip. All game modes."): 'stickLeft'
 * (the running stick under the left thumb, the d-pad and camera dial under the right: the default, J 2026-12-21) or
 * 'stickRight' (mirrored, for a left-handed player). Either way up.
 */
export type ControlsSide = 'stickRight' | 'stickLeft';
export const CONTROLS_SIDES: readonly ControlsSide[] = ['stickLeft', 'stickRight'];
export const DEFAULT_CONTROLS_SIDE: ControlsSide = 'stickLeft';

/** Which thumb is on the dial: the screen's rule (`controlSpots`: the stick bottom left, the d-pad bottom right, either way up; mirrored for 'stickRight'). */
export function thumbSides(_landscape: boolean, side: ControlsSide = DEFAULT_CONTROLS_SIDE): { steer: ThumbSide; flick: ThumbSide } {
  return side === 'stickLeft' ? { steer: 'left', flick: 'right' } : { steer: 'right', flick: 'left' };
}

const SWAP: Record<string, string> = { right: 'left', left: 'right', Right: 'Left', Left: 'Right' };
/** Controls words written for the default sides ("Left thumb steers", "the pad bottom right"), with right and left swapped for the mirror. */
export function sideWords(text: string, side: ControlsSide = DEFAULT_CONTROLS_SIDE): string {
  return side !== DEFAULT_CONTROLS_SIDE ? text.replace(/\b(right|left|Right|Left)\b/g, (w) => SWAP[w] ?? w) : text;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The card's line: "Right thumb steers. Left thumb flicks a move." (sides per `thumbSides`). */
export function thumbsLine(sides: { steer: ThumbSide; flick: ThumbSide }, c: TwoThumbsConfig = DEFAULT_TWO_THUMBS): string {
  return `${c.steerLine.replace('{steer}', cap(sides.steer))} ${c.flickLine.replace('{flick}', cap(sides.flick))}`;
}

/**
 * A flick as the finger draws it (screen px, y down, from 0,0), sized from the gesture's own thresholds: out twice
 * `flickMinPx` inside its time limit; out and back returns to where it started, inside `backMaxMs`. The drawing's
 * arrows follow these ways; the test classifies them.
 */
export function flickPath(way: FlickWay, g: GestureConfig, steps = 8): Sample[] {
  const reach = g.flickMinPx * 2;
  const back = way === 'upBack' || way === 'downBack';
  const [ux, uy] = FLICK_UNIT[way === 'upBack' ? 'up' : way === 'downBack' ? 'down' : way];
  const ms = (back ? g.backMaxMs : g.flickMaxMs) * 0.6;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    const k = back ? 1 - Math.abs(2 * u - 1) : u;
    return { x: ux * reach * k, y: uy * reach * k, at: ms * u };
  });
}
