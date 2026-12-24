/**
 * The pump fake's control (engine `sim/next/qb_pump.ts`; only while Passing is on): with the ball in your quarterback's
 * hands on a pass, a press or a swipe on the d-pad shows a throw that way. It aims at the catch dot nearest that way, so
 * it looks like the throw the zone fears, else at open grass. The d-pad did nothing here before; tap to pass is as it was.
 */
import { holder, type PlayState, type Vec } from '../../../engine/src';
import { screenToField } from '../camera_dial';
import { PAD_WAYS } from '../pad_swipe';
import type { PadDirection } from '../pad_plays';

export { canPump } from '../../../engine/src';

export interface PumpControlConfig {
  /** A dot this close to the way pressed is the one he fakes to, in degrees. */
  dotDeg: number;
  /** With no dot that way, he fakes this far, in yards. */
  yds: number;
  /** A way pointing back by up to this much (sideways on a turned camera) still fakes, square across, in degrees. */
  behindDeg: number;
  /** The ball going up into his throwing hand, staying there and coming back, in ms from the fake. */
  ball: { upMs: number; downFromMs: number; downMs: number };
  /** The word over the d-pad while he can, and what the hint says when he does and nobody or somebody bites. */
  words: { pad: string; bit: string; cold: string };
}

export const DEFAULT_PUMP_CONTROL: PumpControlConfig = { dotDeg: 40, yds: 14, behindDeg: 25, ball: { upMs: 120, downFromMs: 450, downMs: 180 }, words: { pad: 'Fake', bit: 'He bit', cold: 'Nobody bit' } };

/** Where a press toward `way` fakes to, with the camera turned `yawDeg`; null when that way is behind him. */
export function pumpAim(way: PadDirection, yawDeg: number, qb: Vec, dots: readonly { at: Vec }[], c: PumpControlConfig = DEFAULT_PUMP_CONTROL): Vec | null {
  const a = (PAD_WAYS.indexOf(way) * Math.PI) / 4;
  const dir = screenToField({ x: Math.cos(a), y: -Math.sin(a) }, yawDeg);
  if (dir.y < -Math.sin((c.behindDeg * Math.PI) / 180)) return null;
  let best: { at: Vec; cos: number } | null = null;
  for (const d of dots) {
    const dx = d.at.x - qb.x, dy = d.at.y - qb.y, len = Math.hypot(dx, dy);
    if (len < 1 || dy < 0) continue;
    const cos = (dx * dir.x + dy * dir.y) / len;
    if (cos >= Math.cos((c.dotDeg * Math.PI) / 180) && (!best || cos > best.cos)) best = { at: d.at, cos };
  }
  return best ? { x: best.at.x, y: best.at.y } : { x: qb.x + dir.x * c.yds, y: qb.y + Math.max(0, dir.y) * c.yds };
}

/** The ball's trip into his throwing hand on a fake, at `timeMs` (the drawn time); null when no fake is showing. */
export function pumpShown(state: PlayState, timeMs: number, c: PumpControlConfig = DEFAULT_PUMP_CONTROL): { playerId: string; share: number } | null {
  const pump = state.qb.pump, qb = pump && !state.yac && state.phase === 'live' ? holder(state) : null;
  if (!pump || !qb) return null;
  const t = timeMs - pump.atMs, B = c.ball;
  const share = Math.max(0, Math.min(1, t / B.upMs, 1 - (t - B.downFromMs) / B.downMs));
  return share > 0 ? { playerId: qb.id, share: share * share * (3 - 2 * share) } : null;
}
