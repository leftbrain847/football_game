/**
 * Input to response (lane PF): a press waits for no tick it doesn't have to.
 *
 * The engine ticks every `tickMs` and the screen draws one tick behind it, so a press waited up to a whole tick to enter
 * `step` and only then began to show. When a fresh input is waiting (a snap, a move, a throw, a take-over, a stick's
 * first push) the screen now runs the next tick on the very next frame and owes the time back:
 *  - **the engine gets exactly what it got**: the input goes into the same tick number as before, and no tick is added
 *    (the clock goes `tickMs` into debt, so the tick after comes when it would have). An input that arrives while a tick
 *    is owed goes into the tick after, never a second early one;
 *  - **nothing jumps**: the picture blends from where it was drawn last to the new tick, arriving when the plain clock
 *    would have arrived there. That straight line is never longer than the path it cuts across, so nobody moves faster.
 *
 * Pure and clock-free. Off by default (`early: false`: the screen exactly as it was); on with Next gameplay's master
 * switch (`withNext`), until J picks what becomes the default.
 */
import type { PlayerInput, PlayerView, RenderView } from '../../engine/src';
import { shownFacing } from './passer_facing';

export interface InputResponseConfig {
  /** Run the next tick at once when a fresh input waits. Off: every input waits for its tick. */
  early: boolean;
  /** On too while Next gameplay is switched on. */
  withNext: boolean;
  /** Input types that are a press by themselves. */
  presses: readonly PlayerInput['type'][];
  /** Stick input types that count only as the push from rest (dragging an already pushed stick waits for its tick). */
  pushes: readonly StickType[];
}

export type StickType = 'steer' | 'defSteer' | 'qbMove';

export const DEFAULT_INPUT_RESPONSE: InputResponseConfig = {
  early: false,
  withNext: true,
  presses: ['snap', 'move', 'lateral', 'scramble', 'throw', 'throwAt', 'throwAway', 'controlDefender', 'defAction'],
  pushes: ['steer', 'defSteer', 'qbMove'],
};

/** The config in force: early ticks on their own, or with Next gameplay on. */
export const responseNow = (c: InputResponseConfig, nextIsOn: boolean): InputResponseConfig => ({ ...c, early: c.early || (c.withNext && nextIsOn) });

/** Which sticks the engine was last told are pushed. */
export type Pushed = Readonly<Partial<Record<StickType, boolean>>>;

const stickOf = (i: PlayerInput): { type: StickType; out: boolean } | null =>
  i.type === 'steer' || i.type === 'defSteer' || i.type === 'qbMove' ? { type: i.type, out: i.x !== 0 || i.y !== 0 } : null;

/** The sticks after the engine takes `inputs`. */
export function pushedAfter(before: Pushed, inputs: readonly PlayerInput[]): Pushed {
  const next: Partial<Record<StickType, boolean>> = { ...before };
  for (const i of inputs) {
    const s = stickOf(i);
    if (s) next[s.type] = s.out;
  }
  return next;
}

/** Whether something in `pending` is worth an early tick. */
export function freshPress(pending: readonly PlayerInput[], pushed: Pushed, c: InputResponseConfig): boolean {
  return pending.some((i) => {
    const s = stickOf(i);
    return s ? s.out && !pushed[s.type] && c.pushes.includes(s.type) : c.presses.includes(i.type);
  });
}

/**
 * Whether to run the next tick now. `drawnMs`: the clock (ms into the tick) at the frame drawn last; `accMs`: with this
 * frame's time added. Only between ticks, and never while one is still owed (so the engine is at most one tick ahead).
 */
export function tickEarly(pending: readonly PlayerInput[], pushed: Pushed, drawnMs: number, accMs: number, tickMs: number, c: InputResponseConfig): boolean {
  return c.early && drawnMs >= 0 && accMs < tickMs && freshPress(pending, pushed, c);
}

/** How far the picture is from the blend's start to the newest tick, 0..1; the blend starts with the clock at `fromMs` (0: a plain tick). */
export function blendShare(accMs: number, fromMs: number, tickMs: number): number {
  return Math.max(0, Math.min(1, (accMs - fromMs) / (tickMs - fromMs)));
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixAngle = (a: number, b: number, t: number): number => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

/** Whether the ball is in the same hands in both views: only then can the picture between them stand for one view. */
export const sameHold = (a: RenderView, b: RenderView): boolean =>
  a.ball.status === b.ball.status && a.ball.carrierId === b.ball.carrierId && a.playType === b.playType;

/** The picture drawn `t` of the way from `prev` to `curr`, as a view: what the next blend starts from. */
export function viewBetween(prev: RenderView, curr: RenderView, t: number): RenderView {
  const now = new Map<string, PlayerView>(curr.players.map((p) => [p.id, p]));
  return {
    ...prev,
    timeMs: mix(prev.timeMs, curr.timeMs, t),
    players: prev.players.map((a) => {
      const b = now.get(a.id);
      if (!b) return a;
      return { ...a, pos: { x: mix(a.pos.x, b.pos.x, t), y: mix(a.pos.y, b.pos.y, t) }, facing: mixAngle(shownFacing(a, prev), shownFacing(b, curr), t) };
    }),
    ball: {
      ...prev.ball,
      pos: { x: mix(prev.ball.pos.x, curr.ball.pos.x, t), y: mix(prev.ball.pos.y, curr.ball.pos.y, t) },
      height: mix(prev.ball.height, curr.ball.height, t),
    },
  };
}
