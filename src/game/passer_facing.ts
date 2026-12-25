/**
 * Which way a player is drawn facing. The engine turns a disk to its velocity, so a passer who drops back faces his own
 * end line. Presentation only: the sim never reads this.
 */
import type { PlayerView, PlayState, RenderView } from '../../engine/src';

/** Radians: π/2 = downfield (the offense's attacking direction, the engine's frame). */
export const DOWNFIELD = Math.PI / 2;

export interface PasserFacingConfig {
  /** After the throw he watches the ball while he moves no faster than this, yd/s (faster, he is running somewhere: the engine's facing). */
  watchMaxYps: number;
  /** A ball nearer than this, yds, gives no direction worth turning to (it has only just left his hand): he stays downfield. */
  minBallYds: number;
  /**
   * Coverage (J, 2026-12-24, the graphics pass): on a pass, while the ball is still held, a defender on his own feet who
   * moves away from the ball (his velocity at least `awayShare` of his speed against the line to it) between `minYps`
   * and `maxYps` is drawn backpedalling: his back to where he is going, turned toward the ball by at most `maxLeanRad`,
   * so his eyes stay on the quarterback. Faster, he has turned to run (the engine's facing). The engine turns every disk
   * to its velocity, so they all dropped with their backs to the play.
   */
  coverage: { maxYps: number; minYps: number; awayShare: number; maxLeanRad: number };
  /**
   * Before the snap (J, 2026-12-25: "defenders face sideways and glide ... and then stay facing sideways until the ball
   * is snapped"): a man moving slower than `setYps`, yd/s, is set and faces the line (his own side's way); faster, he
   * is on his way somewhere and faces where he goes. The engine leaves a disk facing the way it last moved.
   */
  presnap: { setYps: number };
  /**
   * The handoff (the graphics pass, 2026-12-25: he handed it off behind his back, the engine's facing being his own path):
   * on a run, a quarterback moving no faster than `maxYps` faces the back he is about to give it to (the nearest RB
   * within `yds`) while he has the ball, and the ball once a teammate within `afterYds` has it.
   */
  mesh: { yds: number; afterYds: number; maxYps: number };
  /**
   * Standing by (the graphics pass, 2026-12-25: once the ball was thrown the line and the passer stood in a row, eyes
   * front, while the play went on behind them): a man the engine has idle, moving no faster than `maxYps`, turns to watch
   * the ball when it is `minBallYds` or more away, each at his own pace between `turnRadPerS`'s two (`ownShare` of his id),
   * so they don't turn as one.
   */
  watch: { maxYps: number; minBallYds: number; turnRadPerS: [number, number] };
  /** A drawn figure turns no faster than this, rad/s (`turnToward`): a facing that flips in one tick is turned through, not snapped. */
  maxTurnRadPerS: number;
}

export const DEFAULT_PASSER_FACING: PasserFacingConfig = { watchMaxYps: 3, minBallYds: 1.5, coverage: { maxYps: 5.2, minYps: 1.4, awayShare: 0.1, maxLeanRad: 0.9 }, presnap: { setYps: 0.4 }, mesh: { yds: 2.5, afterYds: 5, maxYps: 4.5 }, watch: { maxYps: 0.6, minBallYds: 3, turnRadPerS: [2.2, 5] }, maxTurnRadPerS: 14 };

/**
 * The facing a player is drawn with. The QB on a pass keeps his face downfield from the snap through his drop until the
 * throw leaves his hand (the engine would turn him to his backpedal). On a run he faces the back he hands it to (`mesh`). Once it is away he faces the ball: where he threw
 * it, then the catch (J, 2026-12-24: "qb throwing (he faces the wrong way)": he used to snap round to the engine's
 * facing, his back to the throw, the moment he let go). A defender dropping into coverage faces the ball (`coverage`).
 * A man standing by watches the ball (`watch`). Everyone else keeps the engine's facing.
 */
export function shownFacing(p: PlayerView, view: Pick<RenderView, 'playType' | 'ball'> & { phase?: RenderView['phase']; players?: RenderView['players'] }, cfg: PasserFacingConfig = DEFAULT_PASSER_FACING): number {
  const ball = view.ball;
  if (view.phase === 'presnap') return Math.hypot(p.vel.x, p.vel.y) < cfg.presnap.setYps ? (p.side === 'offense' ? DOWNFIELD : -DOWNFIELD) : p.facing;
  if (isWatching(p, view, cfg)) return Math.atan2(ball.pos.y - p.pos.y, ball.pos.x - p.pos.x);
  if (p.side === 'defense') {
    if (view.playType !== 'pass' || ball.status !== 'held' || ball.carrierId === null || p.action !== 'run') return p.facing;
    const speed = Math.hypot(p.vel.x, p.vel.y), bx = ball.pos.x - p.pos.x, by = ball.pos.y - p.pos.y, far = Math.hypot(bx, by);
    if (speed < cfg.coverage.minYps || speed > cfg.coverage.maxYps || far < cfg.minBallYds) return p.facing;
    if ((p.vel.x * bx + p.vel.y * by) / (speed * far) > -cfg.coverage.awayShare) return p.facing;
    return turnToward(Math.atan2(-p.vel.y, -p.vel.x), Math.atan2(by, bx), cfg.coverage.maxLeanRad);
  }
  if (!(p.role === 'QB' && p.side === 'offense')) return p.facing;
  if (view.playType === 'run') {
    if (ball.status !== 'held' || ball.carrierId === null || Math.hypot(p.vel.x, p.vel.y) > cfg.mesh.maxYps) return p.facing;
    const to = (q: { x: number; y: number }, within: number): number => {
      const dx = q.x - p.pos.x, dy = q.y - p.pos.y, far = Math.hypot(dx, dy);
      return far > within || far < 1e-6 ? p.facing : Math.atan2(dy, dx);
    };
    if (ball.carrierId !== p.id) return (view.players ?? []).some((q) => q.id === ball.carrierId && q.side === 'offense') ? to(ball.pos, cfg.mesh.afterYds) : p.facing;
    let back: { x: number; y: number } | null = null, best = Infinity;
    for (const q of view.players ?? []) {
      const far = Math.hypot(q.pos.x - p.pos.x, q.pos.y - p.pos.y);
      if (q.role === 'RB' && q.side === 'offense' && far < best) { best = far; back = q.pos; }
    }
    return back ? to(back, cfg.mesh.yds) : p.facing;
  }
  if (view.playType !== 'pass') return p.facing;
  if (ball.status === 'held' && ball.carrierId === p.id) return DOWNFIELD;
  // Nobody has it and nobody has thrown it (the snap is on its way): the engine's facing, as it was.
  if (ball.status === 'held' && ball.carrierId === null) return p.facing;
  // Running hard he faces where he runs, unless that is back toward his own end line (J, 2026-12-25: "never
  // backwards"): still backing away from the throw, he watches it like a man standing.
  if (Math.hypot(p.vel.x, p.vel.y) > cfg.watchMaxYps && Math.sin(p.facing) >= 0) return p.facing;
  const dx = ball.pos.x - p.pos.x, dy = ball.pos.y - p.pos.y;
  return Math.hypot(dx, dy) < cfg.minBallYds ? DOWNFIELD : Math.atan2(dy, dx);
}

/**
 * A throw known ahead (a replay): from `leadS` before it leaves his hand the passer faces where it is going, not just
 * downfield. Null when there is none, it isn't his, or it is not time yet.
 */
export function aimFacing(p: PlayerView, view: Pick<RenderView, 'ball' | 'timeMs'>, due: { atMs: number; target: { x: number; y: number } } | null | undefined, leadS: number): number | null {
  if (!due || p.role !== 'QB' || p.side !== 'offense' || view.ball.status !== 'held' || view.ball.carrierId !== p.id) return null;
  if (view.timeMs >= due.atMs || view.timeMs < due.atMs - leadS * 1000) return null;
  const dx = due.target.x - p.pos.x, dy = due.target.y - p.pos.y;
  return Math.hypot(dx, dy) < 1e-6 ? null : Math.atan2(dy, dx);
}

/**
 * A throw that is coming in a live game (J, 2026-12-25: "I want the qb ... facing their target downfield while
 * throwing"): the next `ticks` states after `from`, as `next` hands them (the engine stepped on with nothing pressed,
 * or a watched league snap's own recording), and the first throw among them: when it leaves his hand and where it is
 * going, for `aimFacing` and the wind-up. Null when none is that near, the play ends first, or `next` has no more.
 * Only a passer the engine throws for can be known ahead; your own throw is your tap.
 */
export function throwWithin(from: PlayState, ticks: number, next: (s: PlayState, k: number) => PlayState | null): { atMs: number; target: { x: number; y: number } } | null {
  let s = from;
  for (let k = 0; k < ticks; k++) {
    const n = next(s, k);
    if (!n) return null;
    for (const e of n.events) if (e.type === 'throw') return { atMs: n.timeMs, target: { x: e.target.x, y: e.target.y } };
    if (n.phase !== 'live') return null;
    s = n;
  }
  return null;
}

/** A number in [0, 1) that is one player's own (FNV-1a of his id): what makes two men doing the same thing not do it as one. */
export function ownShare(id: string): number {
  let h = 0x811c9dc5;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 0x01000193) >>> 0;
  return (h >>> 0) / 2 ** 32;
}

/** Whether he is standing by, watching the ball (`watch`). */
export function isWatching(p: PlayerView, view: Pick<RenderView, 'ball'> & { phase?: RenderView['phase'] }, cfg: PasserFacingConfig = DEFAULT_PASSER_FACING): boolean {
  if (p.action !== 'idle' || view.phase === 'presnap' || view.ball.carrierId === p.id) return false;
  if (Math.hypot(p.vel.x, p.vel.y) > cfg.watch.maxYps) return false;
  return Math.hypot(view.ball.pos.x - p.pos.x, view.ball.pos.y - p.pos.y) >= cfg.watch.minBallYds;
}

/** How fast his drawn figure may turn this frame, rad/s: a man standing by turns his own unhurried way, anyone else at `maxTurnRadPerS`. */
export function turnRate(p: PlayerView, view: Pick<RenderView, 'ball'> & { phase?: RenderView['phase'] }, cfg: PasserFacingConfig = DEFAULT_PASSER_FACING): number {
  if (!isWatching(p, view, cfg)) return cfg.maxTurnRadPerS;
  const [lo, hi] = cfg.watch.turnRadPerS;
  return lo + (hi - lo) * ownShare(p.id);
}

/** `from` turned toward `to` (radians, the short way round) by at most `maxRad`. */
export function turnToward(from: number, to: number, maxRad: number): number {
  let d = (to - from) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d) <= maxRad ? to : from + Math.sign(d) * maxRad;
}
