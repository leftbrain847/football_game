/**
 * Lane KI: punt and kickoff returns played on the real engine. `returnSetup` gives the play and the config layer;
 * `createPlay` calls `startReturn`, which (with `next.ki` on and `returns.play` set) puts the returner at the catch
 * spot with the ball, live, 10 blockers in front of him and 11 cover men coming down. From there it is the engine's
 * own after-catch play: its tackles, moves, blocks, bodies, fumbles and whistles. The men's brains are
 * `ki_return_ai.ts`; what the finished return does to the series is `ki_return_series.ts`. Pure and seeded.
 */
import type { ResolvedConfig, LayeredConfig } from '../../config/game';
import type { NextKiReturnPlay, NextKiSpot } from '../../config/next/ki';
import type { DiskRole } from '../../config/disk';
import type { DeepPartial } from '../../math/merge';
import { nextFloat } from '../../math/rng';
import type { PlaySetup } from '../createPlay';
import { fieldLength, goalLineY } from '../field';
import { snapshot } from '../observe';
import type { PlayState, Stone } from '../state';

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
      next: { ki: { returns: { play } } },
      defense: { policy: 'ki_return' },
      drill: { enabled: false },
      yac: {
        enabled: true,
        policy: 'ki_return',
        maxMs: R.maxMs,
        stallMs: 0,
        block: { durationMs: B.durationMs, cooldownMs: B.cooldownMs, defenderSlow: B.defenderSlow, blockerSlow: B.blockerSlow },
        tackle: { blockedFactor: B.armTackleFactor },
      },
    },
  };
}

/** Blockers' roles after the returner: all receivers, so the engine lets them block (`isFieldBlocker`). */
const BLOCKER_ROLES: readonly DiskRole[] = ['WR', 'WR', 'TE', 'TE', 'TE', 'RB', 'RB', 'WR', 'WR', 'TE'];
const GUNNERS = 2;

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
  const speedOf = (role: DiskRole): number => -config.disks.roles[role].maxSpeed * R[play.kind].pursuit.speedShare * R.cover.startSpeedShare;
  const last = cover.length - 1;
  const down: Stone[] = [];
  const up: Stone[] = [man(returner, R.returnerRole, catchX, catchY, 0)];
  const block = (i: number, x: number, y: number): void => {
    const d = blockers[i];
    if (d) up.push(man(d, BLOCKER_ROLES[i % BLOCKER_ROLES.length]!, x, y, 0));
  };
  const at = (spot: NextKiSpot, of: number): number => of * (spot.gapYds + spread(spot.jitterYds));

  if (play.kind === 'punt') {
    const P = R.punt;
    const hang = P.hangBaseS + P.hangPerYdS * play.grossYds + spread(P.hangJitterS);
    const gapOf = (g: { releaseS: number; paceYdsPerS: number; minGapYds: number }): number =>
      Math.max(g.minGapYds, play.grossYds - g.paceYdsPerS * Math.max(0, hang - g.releaseS));
    const coreGap = gapOf(P.core), gunnerGap = gapOf(P.gunner);
    const gunnerX = [margin, width - margin];
    let core = 0;
    /** Maybe slips his block: unblockable for a while (the engine's own shed). */
    const slips = (s: Stone, chance: number): Stone => (draw() < chance ? { ...s, shedUntilMs: state.timeMs + P.freeMs } : s);
    // The first man down: a seeded gunner, closer and coming at an angle.
    const lead = draw() < 0.5 ? 0 : 1;
    const side = lead === 0 ? -1 : 1;
    // A long hang or a short one moves him as it moves the rest.
    const leadGap = Math.max(P.gunner.minGapYds, P.lead.gapYds + spread(P.lead.jitterYds) + (gunnerGap - gapOf({ ...P.gunner, releaseS: P.gunner.releaseS + P.hangBaseS + P.hangPerYdS * play.grossYds - hang })));
    const leadX = clampX(catchX + side * P.lead.angleYds);
    gunnerX[lead] = leadX;
    cover.forEach((d, i) => {
      if (i < GUNNERS) down.push(slips(man(d, 'CB', gunnerX[i]!, catchY + (i === lead ? leadGap : leadGap + P.trailYds) + spread(P.jitterYds), speedOf('CB')), P.gunnerFreeChance));
      else if (i === last) down.push(man(d, 'S', width / 2 + spread(P.laneJitterYds), catchY + play.grossYds + P.safetyBehindYds, speedOf('S') / 2));
      // The eight in the middle leave lanes for the gunners outside them.
      else down.push(slips(man(d, 'LB', lane(++core, cover.length - 1) + spread(P.laneJitterYds), catchY + coreGap + spread(P.jitterYds), speedOf('LB')), P.coreFreeChance));
    });
    // Two jammers on the gunners, the rest a wall between him and the pack.
    for (let i = 0; i < GUNNERS; i++) block(i, gunnerX[i]!, down[i]!.pos.y - P.jammerYds);
    const wall = blockers.length - GUNNERS;
    for (let i = 0; i < wall; i++) block(GUNNERS + i, lane(i + 1, wall + 2) + spread(P.laneJitterYds), catchY + at(P.wallShare, coreGap));
  } else {
    const Q = R.kickoff;
    const coverGap = Q.cover.gapYds + spread(Q.hangJitterYds);
    const slips = (s: Stone): Stone => (draw() < Q.freeChance ? { ...s, shedUntilMs: state.timeMs + Q.freeMs } : s);
    cover.forEach((d, i) => {
      if (i === last) down.push(man(d, 'S', width / 2 + spread(Q.cover.jitterYds), catchY + coverGap + Q.safetyBehindYds, speedOf('S') / 2));
      else {
        const role: DiskRole = i < GUNNERS ? 'CB' : 'LB';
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
