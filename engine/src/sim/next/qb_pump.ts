import type { ResolvedConfig } from '../../config/game';
import { nextFloat } from '../../math/rng';
import { clamp, distance } from '../../math/vec';
import type { PumpState } from './qb_pump_bite';
import { deepLanes, throwBreak } from '../../policies/coverageDefense';
import { fieldLength } from '../field';
import { ratingFactor } from '../ratings';
import { driven, compareIds, holder, type PlayState, type Stone } from '../state';

/**
 * The pump fake (`next.qb.pump`, off by default; the `pumpFake` input, a person's only): the passer shows a throw at a
 * spot and keeps the ball. A zone defender the throw would have pulled there may step to it, on the clock he sees a real
 * throw by: more likely the less aware he is, and less with every pump of the down. Men in man coverage watch their man
 * and don't bite. While his arm is going he throws wild (sim/next/qb_body.ts), and it takes time he may not have.
 */

/** Can he pump now: holding the ball on a pass, his arm not already going? */
export function canPump(state: PlayState, config: ResolvedConfig): boolean {
  const P = config.next.qb.pump;
  if (!config.next.qb.enabled || state.phase !== 'live' || state.call.type !== 'pass' || state.yac || state.qb.windup || !holder(state)) return false;
  return !state.qb.pump || state.timeMs - state.qb.pump.atMs >= P.againMs;
}

/** His arm is going on a pump right now. */
export const pumping = (state: PlayState, config: ResolvedConfig): boolean =>
  config.next.qb.enabled && !!state.qb.pump && state.timeMs - state.qb.pump.atMs < config.next.qb.pump.armMs;

/** The chance this defender bites on the `count`th pump of the down. */
export function pumpBiteChance(d: Stone, count: number, config: ResolvedConfig): number {
  const P = config.next.qb.pump;
  let chance = P.chance / ratingFactor(d, 'awareness', P.awareness, config.ratings);
  for (let i = 1; i < count; i++) chance *= P.repeat;
  return clamp(chance, 0, 1);
}

/** The `pumpFake` input. */
export function startPump(state: PlayState, x: number, y: number, config: ResolvedConfig): PlayState {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !canPump(state, config)) return state;
  const P = config.next.qb.pump;
  const aim = { x: clamp(x, 0, config.sport.field.widthYds), y: clamp(y, 0, fieldLength(config.sport)) };
  const count = (state.qb.pump?.count ?? 0) + 1;
  const bites: PumpState['bites'] = {};
  let rng = state.rng;
  const jobs = state.defense.assignments ?? {}, lanes = deepLanes(state, jobs, config);
  // Every zone man who would break on a throw there, on the clock he would see it by.
  const watching = state.disks
    .flatMap((d) => {
      const a = jobs[d.id];
      if (d.side !== 'defense' || driven(state, d.id) || a?.type !== 'zone') return [];
      const br = throwBreak(d, a, lanes.get(d.id), state, config);
      return distance(d.pos, aim) <= br.rangeYds || br.inLane(aim) ? [{ d, reactMs: br.reactMs }] : [];
    })
    .sort((a, b) => distance(a.d.pos, aim) - distance(b.d.pos, aim) || compareIds(a.d.id, b.d.id));
  for (const { d, reactMs } of watching) {
    if (Object.keys(bites).length >= P.men) break;
    const roll = nextFloat(rng);
    rng = roll.state;
    if (roll.value >= pumpBiteChance(d, count, config)) continue;
    const fromMs = state.timeMs + reactMs;
    bites[d.id] = { fromMs, untilMs: fromMs + P.biteMs / ratingFactor(d, 'awareness', P.awareness, config.ratings) };
  }
  return {
    ...state,
    rng,
    qb: { ...state.qb, pump: { aim, atMs: state.timeMs, count, bites } },
    events: [...state.events, { type: 'pumpFake', target: aim, bit: Object.keys(bites), timeMs: state.timeMs }],
  };
}
