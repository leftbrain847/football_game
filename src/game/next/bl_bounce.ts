/**
 * An incomplete pass on the ground (`next.bl`), for the eye only: the play is dead where it landed, and the ball hops and
 * rolls on from there as an oval ball does. The same seed gives the same bounce, so a replay shows it again.
 */
import { DEFAULT_NEXT_BL, type NextBlConfig } from '../../../engine/src/config/next/bl';
import { drawer } from '../../../engine/src/math/rng';

export interface DeadBounceConfig {
  /** How high it was when nobody caught it, yards. */
  fromYds: number;
  /** The share of its flight speed it lands with (it is coming down, and hands or turf take some), and the most, yd/s. */
  share: number;
  maxYps: number;
  /** It lies still by now, s. */
  maxS: number;
}

export const DEFAULT_DEAD_BOUNCE: DeadBounceConfig = { fromYds: 1.3, share: 0.35, maxYps: 8, maxS: 3 };

export interface BouncePoint {
  dx: number;
  dy: number;
  /** Above the ground, yards. */
  height: number;
  moving: boolean;
}

/** Where the ball is `tS` seconds after a pass flying at `vel` (yd/s) fell incomplete, from where it landed. */
export function deadBounce(vel: { x: number; y: number }, seed: number, c: DeadBounceConfig = DEFAULT_DEAD_BOUNCE, bl: Pick<NextBlConfig, 'bounce' | 'roll'> = DEFAULT_NEXT_BL): (tS: number) => BouncePoint {
  const B = bl.bounce, R = bl.roll, next = drawer(seed);
  const fly = Math.hypot(vel.x, vel.y), v0 = Math.min(c.maxYps, fly * c.share);
  let speed = v0, dir = Math.atan2(vel.y, vel.x), from = c.fromYds, up = 0, at = 0, x = 0, y = 0;
  const legs: { at: number; s: number; x: number; y: number; vx: number; vy: number; from: number; up: number; g: number }[] = [];
  let rolling = false;
  while (at < c.maxS && speed > 0.05) {
    const s = rolling ? R.legMs / 1000 : (up + Math.sqrt(up * up + 2 * B.gravityYdsPerS2 * from)) / B.gravityYdsPerS2;
    const vx = Math.cos(dir) * speed, vy = Math.sin(dir) * speed;
    legs.push({ at, s, x, y, vx, vy, from, up, g: rolling ? 0 : B.gravityYdsPerS2 });
    at += s; x += vx * s; y += vy * s;
    if (rolling) {
      speed = Math.max(0, speed - R.decelYps2 * s);
      dir += ((next() * 2 - 1) * R.wobbleDeg * Math.PI) / 180;
      continue;
    }
    const impact = Math.sqrt(up * up + 2 * B.gravityYdsPerS2 * from);
    up = impact * B.restitution * (B.minLively + (B.maxLively - B.minLively) * next());
    dir += ((next() - next()) * B.kickDeg * Math.PI) / 180;
    speed *= B.keep;
    from = 0;
    if (up < B.minUpYps) { up = 0; rolling = true; }
  }
  const end = { x, y, at };
  return (tS) => {
    const t = Math.max(0, tS), l = t < end.at ? legs.find((q) => t < q.at + q.s) : undefined;
    if (!l) return { dx: end.x, dy: end.y, height: 0, moving: false };
    const u = t - l.at;
    return { dx: l.x + l.vx * u, dy: l.y + l.vy * u, height: Math.max(0, l.from + l.up * u - (l.g * u * u) / 2), moving: true };
  };
}
