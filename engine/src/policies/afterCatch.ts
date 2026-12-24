import type { ResolvedConfig } from '../config/game';
import { distance, type Vec } from '../math/vec';
import { diskParams } from '../sim/diskParams';
import { aroundBodies } from '../sim/collide';
import { isActiveDefender, isFieldBlocker, isReceiver, passerOf, type PlayState, type Stone } from '../sim/state';
import type { SteerCommand } from '../sim/steering';
import { afterCatchOf } from '../sim/yac';
import { lineActive } from '../sim/trenches';
import { visionAim } from '../sim/next/pu_vision';
import * as det from '../math/det';

/** Offense brains after the catch: where the carrier runs and how blockers pick their man. */
export interface AfterCatchPolicy {
  /** Commands for the carrier and blockers; offense players it omits keep running their route. */
  commands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand>;
}

/** Upfield, bent away from nearby defenders ahead and from the sideline. */
function carrierAim(c: Stone, defenders: Stone[], config: ResolvedConfig): Vec {
  const k = config.yac.carrier;
  let dx = 0;
  let dy = 1;
  for (const d of defenders) {
    if (d.block) continue;
    const ox = c.pos.x - d.pos.x;
    const oy = c.pos.y - d.pos.y;
    const dist = det.hypot(ox, oy);
    if (dist > k.avoidRadiusYds || d.pos.y < c.pos.y - k.ignoreBehindYds || dist === 0) continue;
    const w = (k.avoidWeight * (k.avoidRadiusYds - dist)) / k.avoidRadiusYds / dist;
    dx += ox * w;
    dy += oy * w * k.avoidAlongWeight;
  }
  const width = config.sport.field.widthYds;
  if (c.pos.x < k.sidelineBufferYds) dx += (k.sidelineBufferYds - c.pos.x) / k.sidelineBufferYds;
  if (c.pos.x > width - k.sidelineBufferYds) dx -= (c.pos.x - (width - k.sidelineBufferYds)) / k.sidelineBufferYds;
  dy = Math.max(dy, k.minUpfield);
  const len = det.hypot(dx, dy) || 1;
  return { x: c.pos.x + (dx / len) * k.lookaheadYds, y: c.pos.y + (dy / len) * k.lookaheadYds };
}

/** The person steers: the carrier heads where the control points (straight upfield when it's centred). */
function steeredAim(c: Stone, control: Vec, config: ResolvedConfig): Vec {
  const len = det.hypot(control.x, control.y);
  const dir = len === 0 ? { x: 0, y: 1 } : { x: control.x / len, y: control.y / len };
  const k = config.yac.carrier.lookaheadYds;
  return { x: c.pos.x + dir.x * k, y: c.pos.y + dir.y * k };
}

/** The player everyone else protects: the carrier, or the man a lateral is tossed to. */
function protectedOf(state: PlayState): { id: string; lateralTo: Vec | null } | null {
  if (state.yac) return { id: state.yac.carrierId, lateralTo: null };
  const ball = state.ball;
  return ball.status === 'inFlight' && ball.lateral ? { id: ball.targetId, lateralTo: ball.to } : null;
}

/**
 * After the catch every receiver without the ball blocks for the man with it.
 * The carrier runs to daylight (or where the person steers). While a lateral
 * is in the air only its target goes for the ball; the rest block for him.
 * Each blocker takes the free defender most dangerous to the protected man
 * (near him, near the blocker; behind him costs extra) and gets in between; blockers left over run ahead of him as escorts.
 */
export const heuristicAfterCatch: AfterCatchPolicy = {
  commands(state, config) {
    const out: Record<string, SteerCommand> = {};
    const guard = protectedOf(state);
    const man = guard && state.disks.find((d) => d.id === guard.id);
    if (!guard || !man) return out;
    const defenders = state.disks.filter(isActiveDefender);
    const k = config.yac.block;
    const ahead = (d: Stone) => d.pos.y - man.pos.y;
    const targets = defenders;
    const manSpeed = diskParams(config, man).maxSpeed;
    if (guard.lateralTo) out[man.id] = { type: 'seek', point: guard.lateralTo, speed: manSpeed, arrive: false };
    else {
      const steering = config.yac.carrier.control === 'player';
      const centred = state.control.x === 0 && state.control.y === 0;
      const lane = state.yac?.lane;
      let aim: Vec;
      // A run with nobody steering follows the designed hole (the lane he read), then finds daylight.
      if (lane && man.pos.y < lane.untilY && (!steering || centred)) aim = { x: lane.x, y: lane.untilY + config.yac.carrier.lookaheadYds };
      else if (steering && !(centred && state.yac?.kind === 'run')) aim = steeredAim(man, state.control, config);
      else aim = (!steering && config.next.pu.enabled ? visionAim(man, state, config) : null) ?? carrierAim(man, defenders, config);
      // An engine-run carrier steers round the bodies in his way (`body.collision.avoid`); a person's goes where he's steered.
      if (!steering || centred) aim = aroundBodies(man, aim, state, config);
      out[man.id] = { type: 'seek', point: aim, speed: manSpeed, arrive: false };
    }
    const qb = passerOf(state);
    if (qb && qb.id !== man.id) out[qb.id] = { type: 'stop' };

    const taken = new Set<string>();
    // Players blocking in the trenches on a run are left to them.
    const trenches = lineActive(state) && state.line?.mode === 'run' ? state.line : null;
    const blockers = state.disks.filter((d) => isFieldBlocker(d) && d.id !== man.id && afterCatchOf(d) === 'block' && trenches?.assignments[d.id] === undefined);
    let escorts = 0;
    for (const b of blockers) {
      const speed = diskParams(config, b).maxSpeed;
      if (b.block) {
        const held = state.disks.find((d) => d.id === b.block?.withId);
        if (held) out[b.id] = { type: 'seek', point: held.pos, speed, arrive: false };
        continue;
      }
      let pick: Stone | null = null;
      let best = Number.POSITIVE_INFINITY;
      for (const d of targets) {
        if (taken.has(d.id) || d.block) continue;
        const cost = distance(b.pos, d.pos) + distance(d.pos, man.pos) + k.behindCostPerYd * Math.max(0, -ahead(d));
        if (cost < best) {
          best = cost;
          pick = d;
        }
      }
      if (!pick) {
        // Nobody left to pick up: run ahead of him, fanned out, ready for whoever comes.
        const side = escorts % 2 === 0 ? 1 : -1;
        const lane = Math.ceil((escorts + 1) / 2) * side * k.escortSpreadYds;
        escorts++;
        out[b.id] = { type: 'seek', point: { x: man.pos.x + lane, y: man.pos.y + k.escortAheadYds }, speed, arrive: false };
        continue;
      }
      taken.add(pick.id);
      const toC = { x: man.pos.x - pick.pos.x, y: man.pos.y - pick.pos.y };
      const len = det.hypot(toC.x, toC.y) || 1;
      out[b.id] = { type: 'seek', point: { x: pick.pos.x + (toC.x / len) * k.leadYds, y: pick.pos.y + (toC.y / len) * k.leadYds }, speed, arrive: false };
    }
    return out;
  },
};
