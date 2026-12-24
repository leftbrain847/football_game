import type { ResolvedConfig } from '../config/game';
import { distance } from '../math/vec';
import { sliding } from './next/mq_legs';
import { isReceiver, type PlayState } from './state';

/**
 * The carrier tosses it to a teammate. Never forward: the teammate can't be
 * ahead of the carrier (beyond a small tolerance), and the ball is aimed where
 * he'll be, but no further upfield than the carrier. The carry pauses while
 * it's in the air; whoever comes down with it (`arriveBall`) carries on.
 */
export function lateral(state: PlayState, receiverId: string, config: ResolvedConfig): PlayState {
  const k = config.yac.lateral;
  const yac = state.yac;
  if (!k.enabled || !yac || state.phase !== 'live' || state.ball.status !== 'held') return state;
  // Next gameplay: a quarterback who slides has given himself up; he can't pitch it out of a slide nobody can hit.
  if (config.next.mq.enabled && sliding(state)) return state;
  const from = state.disks.find((d) => d.id === yac.carrierId);
  const to = state.disks.find((d) => d.id === receiverId);
  if (!from || !to || to.id === from.id || !isReceiver(to) || to.pos.y > from.pos.y + k.forwardToleranceYds) return state;
  // Lead him by his current velocity over the toss, solved once more for the led distance.
  let flightS = distance(from.pos, to.pos) / k.speedYdsPerS;
  let aim = { x: to.pos.x + to.vel.x * flightS, y: to.pos.y + to.vel.y * flightS };
  flightS = distance(from.pos, aim) / k.speedYdsPerS;
  aim = { x: to.pos.x + to.vel.x * flightS, y: Math.min(from.pos.y, to.pos.y + to.vel.y * flightS) };
  const ticks = Math.max(1, Math.ceil((distance(from.pos, aim) / k.speedYdsPerS) * 1000 / config.sim.tickMs));
  const arriveMs = state.timeMs + ticks * config.sim.tickMs;
  return {
    ...state,
    yac: null,
    ball: { status: 'inFlight', from: { ...from.pos }, to: aim, targetId: to.id, style: config.qb.defaultThrowStyle, lateral: { kind: yac.kind, lane: null, catchMs: yac.catchMs, catchYards: yac.catchYards, targetId: yac.targetId, odds: yac.odds, fromId: from.id }, launchMs: state.timeMs, arriveMs },
    events: [...state.events, { type: 'lateral', fromId: from.id, toId: to.id, timeMs: state.timeMs, arriveMs }],
  };
}
