/**
 * Which way a player is drawn facing. The engine turns a disk to its velocity, so a passer who drops back faces his own
 * end line. Presentation only: the sim never reads this.
 */
import type { PlayerView, RenderView } from '../../engine/src';

/** Radians: π/2 = downfield (the offense's attacking direction, the engine's frame). */
export const DOWNFIELD = Math.PI / 2;

export interface PasserFacingConfig {
  /** After the throw he watches the ball while he moves no faster than this, yd/s (faster, he is running somewhere: the engine's facing). */
  watchMaxYps: number;
  /** A ball nearer than this, yds, gives no direction worth turning to (it has only just left his hand): he stays downfield. */
  minBallYds: number;
  /** A drawn figure turns no faster than this, rad/s (`turnToward`): a facing that flips in one tick is turned through, not snapped. */
  maxTurnRadPerS: number;
}

export const DEFAULT_PASSER_FACING: PasserFacingConfig = { watchMaxYps: 3, minBallYds: 1.5, maxTurnRadPerS: 14 };

/**
 * The facing a player is drawn with. The QB on a pass keeps his face downfield from the snap through his drop until the
 * throw leaves his hand (the engine would turn him to his backpedal). Once it is away he faces the ball: where he threw
 * it, then the catch (J, 2026-12-24: "qb throwing (he faces the wrong way)": he used to snap round to the engine's
 * facing, his back to the throw, the moment he let go). Everyone else keeps the engine's facing.
 */
export function shownFacing(p: PlayerView, view: Pick<RenderView, 'playType' | 'ball'> & { phase?: RenderView['phase'] }, cfg: PasserFacingConfig = DEFAULT_PASSER_FACING): number {
  if (!(p.role === 'QB' && p.side === 'offense' && view.playType === 'pass')) return p.facing;
  const ball = view.ball;
  if (ball.status === 'held' && ball.carrierId === p.id) return DOWNFIELD;
  // Before the snap nobody has thrown anything: the engine's facing, as it was.
  if (view.phase === 'presnap' || (ball.status === 'held' && ball.carrierId === null)) return p.facing;
  if (Math.hypot(p.vel.x, p.vel.y) > cfg.watchMaxYps) return p.facing;
  const dx = ball.pos.x - p.pos.x, dy = ball.pos.y - p.pos.y;
  return Math.hypot(dx, dy) < cfg.minBallYds ? DOWNFIELD : Math.atan2(dy, dx);
}

/** `from` turned toward `to` (radians, the short way round) by at most `maxRad`. */
export function turnToward(from: number, to: number, maxRad: number): number {
  let d = (to - from) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d) <= maxRad ? to : from + Math.sign(d) * maxRad;
}
