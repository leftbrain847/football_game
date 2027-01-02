import { angleOf, length, type Vec } from '../math/vec';
import type { DiskParams } from '../config/disk';
import type { ResolvedConfig } from '../config/game';
import { applyLos, reflectFieldEdges } from './boundaries';
import { diskParams } from './diskParams';
import { bodiesOn, bodyRadius } from './collide';
import { ratingFactor } from './ratings';
import { followPath } from './pathFollow';
import { breaksOn, cutOf, routeCut } from './next/mn_breaks';
import { isReceiver, type Stone, type Phase } from './state';
import { integrate, type SteerCommand } from './steering';
import { MINDS } from '../config/minds';
import { burnerGear } from './next/st_stars';

const STOP: SteerCommand = { type: 'stop' };

/**
 * One tick of movement for one disk: follow its own path (or `command`
 * when given), then field edges and LOS rules. Offense movement depends only
 * on the disk itself, which is what makes receiver projection exact.
 */
export function advanceDisk(
  disk: Stone,
  config: ResolvedConfig,
  phase: Phase,
  losY: number,
  timeMs: number,
  command?: SteerCommand,
  speedScale = 1,
  turnScale = 1,
  carrier: boolean | 'exempt' = false,
): Stone {
  const base = diskParams(config, disk);
  // A burner's extra gear (`next.st`): his top speed, and the speed he is asked to run with it.
  const gear = disk.star ? burnerGear(disk, base.maxSpeed * speedScale, config) : 1;
  if (gear !== 1) {
    speedScale *= gear;
    if (command?.type === 'seek') command = { ...command, speed: command.speed * gear };
  }
  // Route running sharpens cuts on a route (exactly 1 for a neutral player, so projections stay exact).
  const route = (disk.path?.kind === 'route' && !command) || (disk.drive !== undefined && !carrier && isReceiver(disk)) ? ratingFactor(disk, 'routeRunning', config.ratings.effects.routeRunning, config.ratings) : 1;
  const turn = turnScale * route;
  const jam = command ? undefined : disk.path?.jam, jammed = jam !== undefined && timeMs < jam.untilMs;
  // Field by field (one fixed shape, no spread of a frozen object on the hot path).
  let params: DiskParams = speedScale === 1 && turn === 1 && !jammed ? base : {
    radiusYds: base.radiusYds, maxSpeed: base.maxSpeed * speedScale, accel: jammed ? base.accel * jam.accel : base.accel, turnRate: base.turnRate * turn,
    catchRadiusYds: base.catchRadiusYds, contestAttribute: base.contestAttribute,
  };
  let path = disk.path;
  let cmd = command ?? STOP;
  // Sharper routes (`next.mn.breaks`): the stem's lean, and out of his break he turns and drives by his route running.
  const sharp = !command && path?.sellYds !== undefined;
  if (!command && disk.drive) cmd = wayAhead(disk, base.maxSpeed);
  else if (!command && path) ({ path, command: cmd } = followPath(path, disk.pos, timeMs, params, config.sim, sharp ? config.next.mn.breaks.sell.lastYds : 0));
  // A driven receiver (sim/minds.ts) cuts as sharply as on a drawn route, while he is turning onto his new way.
  const cut = sharp && path && cmd.type === 'seek' ? routeCut(disk, path, config) : disk.drive !== undefined && !carrier && cmd.type === 'seek' && isReceiver(disk) && breaksOn(config) && turning(disk.vel, disk.drive) ? cutOf(disk, config) : null;
  if (cut) params = { ...params, turnRate: params.turnRate * cut.turn, accel: params.accel * cut.accel };
  const dt = config.sim.tickMs / 1000;
  // His heading as last worked out (the angle of the same velocity, so the same number), else integrate works it out.
  const seen = headings.get(disk.id);
  const heading = seen !== undefined && seen.x === disk.vel.x && seen.y === disk.vel.y ? seen.angle : undefined;
  // A turn's cost in speed (`sim.turnCost`, for `who` pays it) reads his own agility (and route running), not a person's quicker steering.
  const tc = config.sim.turnCost;
  // A coverage defender before the catch already pays for momentum by his plant and drive (`defense.plant`).
  const covering = !carrier && cmd.type === 'seek' && cmd.plant === true;
  // `'exempt'`: a carrier in a move runs the move's own speed and turn: no turn cost on top.
  const agility = tc.enabled && carrier !== 'exempt' && (tc.who === 'all' || carrier) && !covering ? base.turnRate * route * (cut ? cut.turn : 1) : undefined;
  // The field's edges hold his body (`body.collision`), else his disk.
  const moved = reflectFieldEdges(integrate(disk, cmd, params, cut ? cut.sim : config.sim, dt, heading, agility), bodiesOn(config) ? bodyRadius(disk, config) : params.radiusYds, config);
  const { pos, vel, crossedLos } = applyLos(moved, disk, params.radiusYds, phase, losY, config);
  let facing = disk.facing;
  if (length(vel) > config.sim.restSpeedEpsilon) {
    facing = angleOf(vel);
    if (seen) {
      seen.x = vel.x;
      seen.y = vel.y;
      seen.angle = facing;
    } else headings.set(disk.id, { x: vel.x, y: vel.y, angle: facing });
  }
  return { ...disk, pos, vel, path, crossedLos, facing };
}

/** Is he running well off the way he means to go? */
const turning = (vel: Vec, go: Vec): boolean => vel.x * go.x + vel.y * go.y < MINDS.cutCos * length(vel) * length(go);

/** A driven man's standing order (sim/minds.ts) as a command: on the way he is going, so a throw to him leads him along it. */
export function wayAhead(d: Pick<Stone, 'pos' | 'drive'>, topSpeed: number, plant = true): SteerCommand {
  const go = d.drive ?? { x: 0, y: 0 }, share = length(go);
  if (share <= MINDS.deadZone) return STOP;
  const k = MINDS.aimYds / share;
  return { type: 'seek', point: { x: d.pos.x + go.x * k, y: d.pos.y + go.y * k }, speed: topSpeed * share, arrive: false, plant };
}

/**
 * Per player id, the last velocity whose angle was worked out and that angle (`angleOf` is a pure function of the two
 * numbers, so a match on both is the same answer): next tick's turn starts from it. A cache, never state.
 */
const headings = new Map<string, { x: number; y: number; angle: number }>();

/** Where an offense disk will be after `ticks` more live ticks, starting at `timeMs`. */
export function projectDisk(disk: Stone, config: ResolvedConfig, losY: number, timeMs: number, ticks: number): Stone {
  return trajectory(disk, config, losY, timeMs).at(ticks);
}

/** An offense disk's future, tick by tick, computed lazily and once: `at(n)` = the disk after `n` live ticks. */
export interface Trajectory {
  at(ticks: number): Stone;
}

export function trajectory(disk: Stone, config: ResolvedConfig, losY: number, timeMs: number): Trajectory {
  // A future already worked out (by an earlier look this play) that passes through this exact disk at this time is
  // this disk's future: advanceDisk is a pure function of the disk, the config, the LOS and the time.
  let byId = futures.get(config);
  if (!byId) futures.set(config, (byId = new Map()));
  const known = byId.get(disk.id);
  if (known && known.losY === losY) {
    const k = (timeMs - known.timeMs) / config.sim.tickMs;
    const at = known.steps[k];
    if (Number.isInteger(k) && at && sameStone(at, disk)) return view(known, k, config);
  }
  const fresh: Future = { steps: [disk], timeMs, losY, disk };
  byId.set(disk.id, fresh);
  return view(fresh, 0, config);
}

/** One disk's future from `timeMs`, tick by tick, computed as far as anyone has asked. */
interface Future { steps: Stone[]; timeMs: number; losY: number; disk: Stone }
/** The latest future per config and disk id (a resolved config lives for a snap). */
const futures = new WeakMap<ResolvedConfig, Map<string, Future>>();

function view(f: Future, offset: number, config: ResolvedConfig): Trajectory {
  const { steps } = f;
  return {
    at(ticks) {
      const want = offset + ticks;
      let d = steps[steps.length - 1] ?? f.disk;
      while (steps.length <= want) {
        d = advanceDisk(d, config, 'live', f.losY, f.timeMs + (steps.length - 1) * config.sim.tickMs);
        steps.push(d);
      }
      return steps[want] ?? d;
    },
  };
}

/** Equal for advanceDisk: every field the same value (Object.is, so −0 ≠ 0), nested plain objects compared one level down. */
function sameStone(a: Stone, b: Stone): boolean {
  if (a === b) return true;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  const A = a as unknown as Record<string, unknown>, B = b as unknown as Record<string, unknown>;
  for (const k of ka) if (!(k in B) || !sameValue(A[k], B[k], 1)) return false;
  return true;
}

function sameValue(x: unknown, y: unknown, depth: number): boolean {
  if (Object.is(x, y)) return true;
  if (depth <= 0 || typeof x !== 'object' || typeof y !== 'object' || x === null || y === null || Array.isArray(x) || Array.isArray(y)) return false;
  const X = x as Record<string, unknown>, Y = y as Record<string, unknown>, kx = Object.keys(X);
  if (kx.length !== Object.keys(Y).length) return false;
  for (const k of kx) if (!(k in Y) || !sameValue(X[k], Y[k], depth - 1)) return false;
  return true;
}
