import type { ResolvedConfig } from '../config/game';
import type { AfterCatch } from '../config/path';
import { nextFloat } from '../math/rng';
import { distance } from '../math/vec';
import { diskParams } from './diskParams';
import { endPlay } from './endPlay';
import { goalLineY } from './field';
import { isReceiver, type CarryState, type PlayState, type Stone } from './state';

/** Float slack when testing the sideline, in yards. */
const EDGE_EPS_YDS = 1e-6;

const active = (until: number | null, now: number): boolean => until !== null && until > now;

/** A receiver's job after a teammate's catch, from the route it's running (default `block`). */
export function afterCatchOf(d: Stone): AfterCatch {
  return d.path?.kind === 'route' ? d.path.afterCatch : 'block';
}

/** Speed multiplier for a player this tick: held up in a block, or stumbling after a missed tackle. */
export function speedScale(d: Stone, now: number, config: ResolvedConfig, carry: CarryState | null = null): number {
  const y = config.yac;
  if (d.id === carry?.carrierId) return y.carrier.speedFactor;
  if (d.block && d.block.untilMs > now) return d.side === 'defense' ? y.block.defenderSlow : y.block.blockerSlow;
  if (active(d.stunUntilMs, now)) return y.tackle.stunSlow;
  return 1;
}

/** End the play with the carrier down where he stands. */
function down(state: PlayState, carrier: Stone, reason: 'tackle' | 'outOfBounds' | 'touchdown' | 'whistle', config: ResolvedConfig): PlayState {
  const y = state.yac;
  const yards = carrier.pos.y - state.losY;
  return endPlay(state, 'receiverWins', reason, config, {
    yards,
    yacYards: yards - (y?.catchYards ?? yards),
    targetId: y?.targetId ?? carrier.id,
    winnerId: carrier.id,
    odds: y?.odds ?? null,
    ballPos: carrier.pos,
  });
}

/** The catch: the receiver now carries the ball (or it's a touchdown already). */
export function startYac(
  state: PlayState,
  carrierId: string,
  targetId: string,
  odds: number | null,
  catchY: number,
  config: ResolvedConfig,
  /** A lateral continues the carry it came from (its catch time and yards). */
  continues: Pick<CarryState, 'catchMs' | 'catchYards'> | null = null,
): PlayState {
  const catchYards = continues?.catchYards ?? catchY - state.losY;
  const carrier = state.disks.find((d) => d.id === carrierId);
  const s: PlayState = {
    ...state,
    ball: { status: 'held', carrierId },
    yac: { carrierId, catchMs: continues?.catchMs ?? state.timeMs, catchYards, targetId, odds, bestY: catchY, bestMs: state.timeMs },
    events: [...state.events, { type: 'catch', receiverId: carrierId, timeMs: state.timeMs, yards: catchYards }],
  };
  return carrier && catchY >= goalLineY(config.sport) ? down(s, { ...carrier, pos: { x: carrier.pos.x, y: catchY } }, 'touchdown', config) : s;
}

/**
 * One tick after the catch: blocks start and end, free defenders in reach
 * try to tackle (seeded), and the play ends on a touchdown, the sideline,
 * a tackle or the whistle.
 */
export function yacTick(state: PlayState, config: ResolvedConfig): PlayState {
  const yac = state.yac;
  if (!yac || state.phase !== 'live') return state;
  const y = config.yac;
  const now = state.timeMs;
  const carrier = state.disks.find((d) => d.id === yac.carrierId);
  if (!carrier) return state;
  const r = diskParams(config, carrier).radiusYds;

  if (carrier.pos.y >= goalLineY(config.sport)) return down(state, carrier, 'touchdown', config);
  if (y.sidelineEndsPlay && (carrier.pos.x <= r + EDGE_EPS_YDS || carrier.pos.x >= config.sport.field.widthYds - r - EDGE_EPS_YDS)) {
    return down(state, carrier, 'outOfBounds', config);
  }

  // One working copy for the tick; each change replaces that player's entry.
  const disks = [...state.disks];
  const events = [...state.events];
  disks.forEach((d, i) => {
    // Blocks that ran out: both free; the defender can't be picked up again right away.
    if (d.block && d.block.untilMs <= now) disks[i] = { ...d, block: null, shedUntilMs: d.side === 'defense' ? now + y.block.cooldownMs : d.shedUntilMs };
  });

  // New blocks: each free blocker engages the nearest free defender in reach.
  for (let bi = 0; bi < disks.length; bi++) {
    const b = disks[bi];
    if (!b || !isReceiver(b) || b.id === carrier.id || b.block || afterCatchOf(b) !== 'block') continue;
    const br = diskParams(config, b).radiusYds + y.block.engageMarginYds;
    let ti = -1;
    let best = Number.POSITIVE_INFINITY;
    disks.forEach((d, i) => {
      if (d.side !== 'defense' || d.block || active(d.shedUntilMs, now)) return;
      const dist = distance(b.pos, d.pos);
      if (dist <= br + diskParams(config, d).radiusYds && dist < best) {
        best = dist;
        ti = i;
      }
    });
    const target = disks[ti];
    if (!target) continue;
    const untilMs = now + y.block.durationMs;
    disks[bi] = { ...b, block: { withId: target.id, untilMs } };
    disks[ti] = { ...target, block: { withId: b.id, untilMs } };
    events.push({ type: 'block', blockerId: b.id, defenderId: target.id, timeMs: now });
  }

  // Tackles: free defenders in reach each get one try per tick.
  let rng = state.rng;
  for (let i = 0; i < disks.length; i++) {
    const d = disks[i];
    if (!d || d.side !== 'defense' || d.block || active(d.stunUntilMs, now)) continue;
    if (distance(d.pos, carrier.pos) > r + diskParams(config, d).radiusYds + y.tackle.marginYds) continue;
    const roll = nextFloat(rng);
    rng = roll.state;
    if (roll.value < y.tackle.chancePerTick) return down({ ...state, disks, rng, events }, carrier, 'tackle', config);
    disks[i] = { ...d, stunUntilMs: now + y.tackle.missStunMs };
    events.push({ type: 'brokenTackle', defenderId: d.id, timeMs: now });
  }

  // Forward progress: the whistle blows after `maxMs` in all, or `stallMs` without gaining ground.
  const gained = carrier.pos.y > yac.bestY;
  const carry = gained ? { ...yac, bestY: carrier.pos.y, bestMs: now } : yac;
  const next = { ...state, disks, rng, events, yac: carry };
  const stalled = y.stallMs > 0 && now - carry.bestMs >= y.stallMs;
  return now - yac.catchMs >= y.maxMs || stalled ? down(next, carrier, 'whistle', config) : next;
}
