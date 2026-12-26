/**
 * Input to response (lane PF): a press waits for no tick it doesn't have to.
 *
 * The engine ticks every `tickMs` and the screen draws one tick behind it, so a press waited up to a whole tick to enter
 * `step` and only then began to show. When a press is waiting (a snap, a move, a throw, a take-over) the screen now runs
 * the next tick on the very next frame and owes the time back:
 *  - **a press by itself reaches the engine on the same tick number**, and no tick is added (the clock goes `tickMs` into
 *    debt, so the tick after comes when it would have). Timed snaps (their snap count) are presses too, so they run early;
 *  - **what follows it may not**: an input that arrives while the tick is owed goes into the tick after, one later than
 *    on the plain clock (up to a tick more waiting, longer in real time at slow game speeds). So with a thumb dragging a
 *    stick through a press, later samples can land a tick later and the play can differ. The log records what the engine
 *    took, at the tick it took it, so it replays;
 *  - **nothing jumps**: the picture blends from where it was drawn last to the new tick, arriving when the plain clock
 *    would have arrived there. That straight line is never longer than the path it cuts across, so nobody moves faster.
 *
 * **The sticks never bring a tick forward.** A thumb's first sample out of the dead zone is often not where it is going;
 * ticking on it at once left the final direction a whole tick behind (measured: docs/decisions/input_response.md).
 *
 * Pure and clock-free. On with Next gameplay, which is on by default (`early: false`: the screen exactly as it was); on with Next gameplay's master
 * switch (`withNext`), until J picks what becomes the default.
 */
import type { PlayerInput, PlayerView, RenderView } from '../../engine/src';
import { shownFacing } from './passer_facing';

export interface InputResponseConfig {
  /** Run the next tick at once when a fresh input waits. Off: every input waits for its tick. */
  early: boolean;
  /** On too while Next gameplay is switched on. */
  withNext: boolean;
  /** Input types that are a press by themselves (never a stick's: see above). */
  presses: readonly PlayerInput['type'][];
}

export const DEFAULT_INPUT_RESPONSE: InputResponseConfig = {
  early: false,
  withNext: true,
  presses: ['snap', 'move', 'lateral', 'scramble', 'throw', 'throwAt', 'throwAway', 'controlDefender', 'defAction'],
};

/** The config in force: early ticks on their own, or with Next gameplay on. */
export const responseNow = (c: InputResponseConfig, nextIsOn: boolean): InputResponseConfig => ({ ...c, early: c.early || (c.withNext && nextIsOn) });

/** Whether something in `pending` is worth an early tick. */
export const freshPress = (pending: readonly PlayerInput[], c: InputResponseConfig): boolean => pending.some((i) => c.presses.includes(i.type));

/**
 * Whether to run the next tick now. `drawnMs`: the clock (ms into the tick) at the frame drawn last; `accMs`: with this
 * frame's time added. Only between ticks, and never while one is still owed (so the engine is at most one tick ahead).
 */
export function tickEarly(pending: readonly PlayerInput[], drawnMs: number, accMs: number, tickMs: number, c: InputResponseConfig): boolean {
  return c.early && drawnMs >= 0 && accMs < tickMs && freshPress(pending, c);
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
