/**
 * Lane KI: punt and kickoff returns played on the real engine. `returnSetup` gives the play and the config layer;
 * `createPlay` calls `startReturn`, which (with `next.ki` on and `returns.play` set) puts the returner at the catch
 * spot with the ball, live, 10 blockers in front of him and 11 cover men coming down. From there it is the engine's
 * own after-catch play: its tackles, moves, blocks, bodies, fumbles and whistles. The men's brains are
 * `ki_return_ai.ts`; what the finished return does to the series is `ki_return_series.ts`. Pure and seeded.
 */
import type { ResolvedConfig, LayeredConfig } from '../../config/game';
import type { NextKiMan, NextKiReturnPlay, NextKiSpot } from '../../config/next/ki';
import type { DiskRole } from '../../config/disk';
import type { DeepPartial } from '../../math/merge';
import { nextFloat } from '../../math/rng';
import type { PlaySetup } from '../createPlay';
import { roleSpeed } from '../diskParams';
import { fieldLength, goalLineY } from '../field';
import { snapshot } from '../observe';
import { isReceiver, type PlayState, type Stone } from '../state';

/** What `returnSetup` takes: the kick as it comes down. */
export interface ReturnSpec extends NextKiReturnPlay {
  seed: number;
}

/**
 * The play and the layer to resolve on top of the game's config (after any other layer), or `null` with `next.ki` off.
 * A person returns it by also layering `yac.carrier.control: 'player'`.
 */
export function returnSetup(spec: ReturnSpec, config: ResolvedConfig): { setup: PlaySetup; layer: DeepPartial<LayeredConfig> } | null {
  if (!config.next.ki.enabled) return null;
  const { seed, ...play } = spec;
  const R = config.next.ki.returns;
  const B = R.block;
  return {
    setup: { seed, down: 1, distance: config.sport.series.yardsForFirstDown, yardsToGoal: play.catchYardsToGoal, spotX: play.catchX },
    layer: {
      // A return is not a kick being struck: no press reaches it.
      // With everyone on his own legs (`run.bodies`) the returner runs like a back, and a punt's cover men at their own speed too.
      next: { ki: { press: null, returns: { play, ...(config.run.bodies.enabled ? { punt: { pursuit: { speedShare: 1 } } } : {}) } } },
      defense: { policy: 'ki_return' },
      drill: { enabled: false },
      yac: {
        enabled: true,
        policy: 'ki_return',
        maxMs: R.maxMs,
        stallMs: 0,
        block: { durationMs: play.kind === 'punt' ? R.punt.blockMs : B.durationMs, cooldownMs: B.cooldownMs, defenderSlow: B.defenderSlow, blockerSlow: B.blockerSlow },
        tackle: { blockedFactor: B.armTackleFactor },
      },
    },
  };
}

/** Blockers' roles after the returner: all receivers, so the engine lets them block (`isFieldBlocker`). */
const BLOCKER_ROLES: readonly DiskRole[] = ['WR', 'WR', 'TE', 'TE', 'TE', 'RB', 'RB', 'WR', 'WR', 'TE'];
const GUNNERS = 2;

/** The role a unit man plays: his position's; the kicker or punter is the last safety. */
const roleOf = (m: NextKiMan): DiskRole => (m === 'K' || m === 'P' ? 'S' : m);

/** This play is a kick return with its units by position (`units`, with `run.bodies`): a league sends its kick teams out, not a scrimmage package. */
export const kickUnitsOn = (config: ResolvedConfig): boolean => config.next.ki.enabled && config.next.ki.returns.play !== null && config.run.bodies.enabled;

/**
 * Who each spot of a played return is, by position (`units`), and the returner: what a league's personnel fills from
 * second-string men. Null for every other play, and with `run.bodies` off (the spots then go to the scrimmage lineup).
 */
export function returnSpots(state: Pick<PlayState, 'disks' | 'yac'>, config: ResolvedConfig): { kind: NextKiReturnPlay['kind']; returner: string; men: Record<string, NextKiMan> } | null {
  const play = config.next.ki.returns.play;
  if (!play || !kickUnitsOn(config) || !state.yac) return null;
  const men: Record<string, NextKiMan> = {};
  for (const d of state.disks) if (d.id !== state.yac.carrierId) men[d.id] = d.role as NextKiMan;
  // `startReturn` lines the cover up in the unit's order: the kicker is the last of them.
  const cover = state.disks.filter((d) => d.side === 'defense'), last = cover[cover.length - 1];
  if (last) men[last.id] = play.kind === 'punt' ? 'P' : 'K';
  return { kind: play.kind, returner: state.yac.carrierId, men };
}

/** The return lined up and live, or the state untouched (off, or no return asked for). Draws from the play's rng. */
export function startReturn(state: PlayState, config: ResolvedConfig): PlayState {
  const K = config.next.ki;
  const R = K.returns;
  const play = R?.play;
  if (!K.enabled || !play) return state;
  let rng = state.rng;
  const draw = (): number => {
    const x = nextFloat(rng);
    rng = x.state;
    return x.value;
  };
  const spread = (half: number): number => half * (2 * draw() - 1);
  const width = config.sport.field.widthYds;
  const length = fieldLength(config.sport);
  const catchY = goalLineY(config.sport) - play.catchYardsToGoal;
  const clampX = (x: number): number => Math.max(1, Math.min(width - 1, x));
  const clampY = (y: number): number => Math.max(1, Math.min(length - 1, y));
  const catchX = clampX(play.catchX);

  const offense = state.disks.filter((d) => d.side === 'offense');
  const returner = offense.find((d) => d.role === R.returnerRole) ?? offense[0]!;
  const blockers = offense.filter((d) => d !== returner);
  // Corners go as gunners, a safety as the last man.
  const rank = (d: Stone): number => (d.role === 'CB' ? 0 : d.role === 'S' ? 2 : 1);
  const cover = state.disks.filter((d) => d.side === 'defense').sort((a, b) => rank(a) - rank(b));

  const margin = R.cover.laneMarginYds;
  /** Lane `i` of `n`, across the field. */
  const lane = (i: number, n: number): number => margin + (n <= 1 ? 0.5 : i / (n - 1)) * (width - 2 * margin);
  const man = (d: Stone, role: DiskRole, x: number, y: number, speed: number): Stone => {
    const s: Stone = { ...d, role, pos: { x: clampX(x), y: clampY(y) }, vel: { x: 0, y: speed }, facing: d.side === 'offense' ? Math.PI / 2 : -Math.PI / 2, path: null, routeId: null, motionId: null };
    s.home = { x: s.pos.x, y: s.pos.y };
    delete s.split;
    delete s.eligible;
    return s;
  };
  const speedOf = (role: DiskRole): number => -roleSpeed(config, role) * R[play.kind].pursuit.speedShare * R.cover.startSpeedShare;
  const last = cover.length - 1;
  // The units by position with real bodies; a side with a man more or less than a unit keeps the old roles for him.
  const unit = config.run.bodies.enabled ? R.units[play.kind] : null;
  const coverRole = (i: number, was: DiskRole): DiskRole => (i === last ? 'S' : unit?.cover[i] ? roleOf(unit.cover[i]!) : was);
  const down: Stone[] = [];
  const up: Stone[] = [man(returner, R.returnerRole, catchX, catchY, 0)];
  const block = (i: number, x: number, y: number): void => {
    const d = blockers[i];
    if (!d) return;
    const role = unit?.blockers[i] ? roleOf(unit.blockers[i]!) : BLOCKER_ROLES[i % BLOCKER_ROLES.length]!, b = man(d, role, x, y, 0);
    // The engine lets receivers block downfield, and a man split out: a linebacker or a back from the defense is one here.
    up.push(isReceiver(b) ? b : { ...b, split: true });
  };
  const at = (spot: NextKiSpot, of: number): number => of * (spot.gapYds + spread(spot.jitterYds));

  if (play.kind === 'punt') {
    const P = R.punt;
    // A hung punt brings the cover closer; a long one leaves it further off.
    const moved = (play.grossYds - P.grossYds) * P.perGrossYd - spread(P.hangJitterS) * P.hangYdsPerS;
    const secondGap = P.second.gapYds + moved;
    const thirdGap = P.third.gapYds + moved;
    const gunnerX = [margin, width - margin];
    // Wave two takes the lanes nearest the ball, wave three the rest.
    const lanes = Array.from({ length: cover.length - GUNNERS - 1 }, (_, i) => lane(i + 1, cover.length - 1));
    const near = new Set([...lanes].sort((a, b) => Math.abs(a - catchX) - Math.abs(b - catchX) || a - b).slice(0, P.second.men));
    let core = 0;
    /** Maybe slips his block: unblockable for a while (the engine's own shed). */
    const slips = (s: Stone, chance: number): Stone => (draw() < chance ? { ...s, shedUntilMs: state.timeMs + P.freeMs } : s);
    // The first man down: a seeded gunner, closer and coming at an angle.
    const lead = draw() < 0.5 ? 0 : 1;
    const side = lead === 0 ? -1 : 1;
    const onHim = draw() < P.onHim.chance;
    const leadGap = onHim ? P.onHim.gapYds : P.lead.gapYds + spread(P.lead.jitterYds);
    // Right on him, he comes straight at the ball.
    const leadX = clampX(catchX + side * (onHim ? 1 : P.lead.angleYds));
    gunnerX[lead] = leadX;
    cover.forEach((d, i) => {
      if (i < GUNNERS) down.push(slips(man(d, coverRole(i, 'CB'), gunnerX[i]!, catchY + (i === lead ? leadGap : P.lead.gapYds + P.trailYds) + spread(i === lead && onHim ? 0 : P.jitterYds), speedOf(coverRole(i, 'CB'))), i === lead && onHim ? 1 : P.gunnerFreeChance));
      else if (i === last) down.push(man(d, 'S', width / 2 + spread(P.laneJitterYds), catchY + play.grossYds + P.safetyBehindYds, speedOf('S') / 2));
      // The eight in the middle leave lanes for the gunners outside them.
      else {
        const x = lanes[core++]!;
        down.push(slips(man(d, coverRole(i, 'LB'), x + spread(P.laneJitterYds), catchY + (near.has(x) ? secondGap : thirdGap) + spread(P.jitterYds), speedOf(coverRole(i, 'LB'))), P.coreFreeChance));
      }
    });
    // Two jammers on the gunners, the rest a wall between him and the pack.
    for (let i = 0; i < GUNNERS; i++) block(i, gunnerX[i]!, down[i]!.pos.y - P.jammerYds);
    const wall = blockers.length - GUNNERS;
    for (let i = 0; i < wall; i++) block(GUNNERS + i, lane(i + 1, wall + 2) + spread(P.laneJitterYds), catchY + at(P.wallShare, secondGap));
  } else {
    const Q = R.kickoff;
    const coverGap = Q.cover.gapYds + spread(Q.hangJitterYds);
    const slips = (s: Stone): Stone => (draw() < Q.freeChance ? { ...s, shedUntilMs: state.timeMs + Q.freeMs } : s);
    cover.forEach((d, i) => {
      if (i === last) down.push(man(d, 'S', width / 2 + spread(Q.cover.jitterYds), catchY + coverGap + Q.safetyBehindYds, speedOf('S') / 2));
      else {
        const role = coverRole(i, i < GUNNERS ? 'CB' : 'LB');
        // Gunners (the corners) take the outside lanes.
        const slot = i === 0 ? 0 : i === 1 ? last - 1 : i - 1;
        down.push(slips(man(d, role, lane(slot, last) + spread(1), catchY + coverGap + spread(Q.cover.jitterYds), speedOf(role))));
      }
    });
    const front = Math.min(blockers.length, Math.max(0, Q.frontMen));
    for (let i = 0; i < front; i++) block(i, lane(i, front) + spread(1), catchY + at(Q.frontShare, coverGap));
    const wedge = blockers.length - front;
    for (let i = 0; i < wedge; i++) block(front + i, catchX + (i - (wedge - 1) / 2) * R.block.escortSpreadYds, catchY + at(Q.wedge, 1));
  }

  const next: PlayState = {
    ...state,
    phase: 'live',
    rng,
    losY: catchY,
    spotX: catchX,
    snapTimeMs: state.timeMs,
    disks: [...up, ...down],
    ball: { status: 'held', carrierId: returner.id },
    call: { type: 'run', runId: 'ki_return', dir: 1 },
    yac: { kind: 'run', lane: null, carrierId: returner.id, catchMs: state.timeMs, catchYards: 0, targetId: returner.id, odds: null, bestY: catchY, bestMs: state.timeMs, ...(play.kind === 'punt' && R.punt.gather.ms > 0 ? { armSlow: { untilMs: state.timeMs + R.punt.gather.ms, factor: R.punt.gather.factor } } : {}) },
    events: [...state.events, { type: 'snap', timeMs: state.timeMs }],
  };
  return { ...next, observed: [snapshot(next)] };
}
