/**
 * The d-pad on defense, with "Your defender" on (lane DU): while your man is blocked, a swipe on it (or a flick anywhere
 * off the stick) is a rush move, and a tap on it is the one-button move the big button made before.
 *
 * Pure: no DOM, no clock. Screen px are CSS px, y down.
 */
import type { DefenderAction, PlayerInput, PlayState, Vec } from '../../../engine/src';
import type { DefMove } from '../../../engine/src/config/next/du';
import { DEFAULT_CAMERA_DIAL, screenToField } from '../camera_dial';
import { PAD_ARMS, type PadArm, type PadArmSpec } from '../flick_pad';
import { PAD_WAYS, padWay } from '../pad_swipe';

export interface DuPadConfig {
  /** A finger this far from where it landed has swiped: the move goes at once, before it lifts. Off the d-pad it takes a little more. */
  swipePx: number;
  flickPx: number;
  /** What each way does while he is blocked (nothing: no word, no move). */
  rush: Partial<Record<PadArm, { move: DefMove; label: string }>>;
  /** The same moves on a keyboard, by way. */
  keys: Record<string, PadArm>;
  /** The word in the d-pad's middle when a tap there does something. */
  tap: Record<DefenderAction | 'sack', string>;
  /** The words for a move, by how it went: won, won cleanly, stopped, stopped because it was nowhere near his hands. */
  words: { won: Record<string, string>; clean: string; stopped: string; mistimed: string; cleanAt: number; mistimedUnder: number };
  /** Said the first few times you are blocked with the ball still back there. */
  hint: { touch: string; keys: string; times: number };
}

export const DEFAULT_DU_PAD: DuPadConfig = {
  swipePx: 22,
  flickPx: 34,
  rush: {
    left: { move: 'swim', label: 'Swim' },
    right: { move: 'swim', label: 'Swim' },
    upLeft: { move: 'rip', label: 'Rip' },
    upRight: { move: 'rip', label: 'Rip' },
    up: { move: 'bull', label: 'Bull' },
    downLeft: { move: 'spin', label: 'Spin' },
    downRight: { move: 'spin', label: 'Spin' },
  },
  keys: { a: 'left', d: 'right', e: 'upLeft', r: 'upRight', w: 'up', z: 'downLeft', x: 'downRight' },
  tap: { playBall: 'Play ball', tackle: 'Dive', sack: 'Sack', rushMove: 'Rip' },
  words: {
    won: { swim: 'Swam past him!', rip: 'Ripped through!', bull: 'Driving him back!', spin: 'Spun him!' },
    clean: 'Clean win!',
    stopped: 'He had it',
    mistimed: 'Into his hands',
    cleanAt: 0.75,
    mistimedUnder: 0.25,
  },
  hint: {
    touch: 'Swipe the pad as the ring closes · lean him with the stick, then go the other way',
    keys: 'A D swim · E R rip · W bull · Z X spin, as the ring closes',
    times: 2,
  },
};

const PLAIN = PAD_ARMS.filter((a) => a.glyph !== 'back');

/** The d-pad's marks while he is blocked: only the ways that do something, with their words. */
export const duRushArms = (c: DuPadConfig = DEFAULT_DU_PAD): PadArmSpec[] => PLAIN.flatMap((a) => (c.rush[a.arm] ? [{ ...a, label: c.rush[a.arm]!.label }] : []));

/** The words round the d-pad, in `PAD_WAYS` order. */
export const duRushWords = (c: DuPadConfig = DEFAULT_DU_PAD): string[] => PAD_WAYS.map((w) => c.rush[w]?.label ?? '');

/** The way a finger has swiped, once it has gone far enough (`onPad`: it landed on the d-pad). */
export function duSwipe(start: Vec, at: Vec, onPad: boolean, c: DuPadConfig = DEFAULT_DU_PAD): PadArm | null {
  const dx = at.x - start.x, dy = at.y - start.y;
  return Math.hypot(dx, dy) >= (onPad ? c.swipePx : c.flickPx) ? padWay(dx, dy) : null;
}

const SCREEN_X: Partial<Record<PadArm, -1 | 1>> = { left: -1, upLeft: -1, downLeft: -1, right: 1, upRight: 1, downRight: 1 };

/** The rush move a way asks for: its screen side as the field's, whatever way the camera looks (`yawDeg`). */
export function duRushInput(way: PadArm, yawDeg: number, c: DuPadConfig = DEFAULT_DU_PAD): PlayerInput | null {
  const pick = c.rush[way];
  if (!pick) return null;
  const side = SCREEN_X[way];
  if (!side) return { type: 'defMove', move: pick.move };
  const x = screenToField({ x: side, y: 0 }, yawDeg, DEFAULT_CAMERA_DIAL).x;
  return { type: 'defMove', move: pick.move, dir: x < 0 ? -1 : 1 };
}

/** What your last move did, in a word or two; `null` when this tick held none of yours. */
export function duCallout(events: PlayState['events'], youId: string | null, c: DuPadConfig = DEFAULT_DU_PAD): string | null {
  for (const e of events) {
    if (e.type !== 'rushMove' || e.defenderId !== youId || !e.move) continue;
    const q = e.quality ?? 0;
    if (e.made) return e.move !== 'bull' && q >= c.words.cleanAt ? c.words.clean : (c.words.won[e.move] ?? c.words.clean);
    return q < c.words.mistimedUnder ? c.words.mistimed : c.words.stopped;
  }
  return null;
}
