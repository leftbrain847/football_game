import type { ResolvedConfig } from '../config/game';
import { distance } from '../math/vec';
import { resolveContest } from './contest';
import { diskParams } from './diskParams';
import { endPlay } from './endPlay';
import { startYac } from './yac';
import { contestBoost } from './human';
import { passerOf, type PlayState } from './state';

/** Ball position at `timeMs` (linear flight from launch to the target point). */
export function ballPosition(state: PlayState, timeMs = state.timeMs): { x: number; y: number } | null {
  const ball = state.ball;
  if (ball.status === 'dead') return ball.pos;
  if (ball.status === 'held') return state.disks.find((d) => d.id === ball.carrierId)?.pos ?? null;
  const t = Math.min(1, Math.max(0, (timeMs - ball.launchMs) / (ball.arriveMs - ball.launchMs)));
  return { x: ball.from.x + (ball.to.x - ball.from.x) * t, y: ball.from.y + (ball.to.y - ball.from.y) * t };
}

/** When a ball in flight reaches its target point, resolve the contest there (once). */
export function arriveBall(state: PlayState, config: ResolvedConfig): PlayState {
  const ball = state.ball;
  if (ball.status !== 'inFlight' || state.timeMs < ball.arriveMs) return state;
  const lat = ball.lateral;
  // The passer (or whoever tossed a lateral) can't catch his own ball.
  const thrower = lat ? lat.fromId : (passerOf(state)?.id ?? null);
  const { kind, winnerId, odds, rng } = resolveContest(state, ball.to, config, thrower, { from: ball.from, style: ball.style, boost: contestBoost(state, config), ...(lat ? { onlyOffenseId: ball.targetId, targetRadiusScale: config.yac.lateral.catchRadiusScale, targetBonus: config.yac.lateral.catchBonus } : {}) });
  const caught = kind === 'receiverWins';
  if (lat) {
    // A lateral: caught, the carry goes on; picked off, it's a turnover; dropped, the ball is dead where it lands.
    if (caught && winnerId) return startYac({ ...state, rng }, winnerId, lat.targetId, lat.odds, ball.to.y, config, lat);
    const yards = ball.to.y - state.losY;
    if (kind === 'defenderWins') return endPlay({ ...state, rng }, kind, 'arrival', config, { targetId: lat.targetId, winnerId, odds, ballPos: ball.to });
    return endPlay({ ...state, rng }, 'receiverWins', 'lateralDropped', config, { yards, yacYards: yards - lat.catchYards, targetId: lat.targetId, odds: lat.odds, ballPos: ball.to });
  }
  // How far the intended receiver was from getting a hand on it (0 = in reach).
  const target = state.disks.find((d) => d.id === ball.targetId);
  const missYds = target ? Math.max(0, distance(target.pos, ball.to) - diskParams(config, target).catchRadiusYds) : null;
  if (caught && winnerId && config.yac.enabled) return startYac({ ...state, rng }, winnerId, ball.targetId, odds, ball.to.y, config);
  return endPlay({ ...state, rng }, kind, 'arrival', config, {
    yards: caught ? ball.to.y - state.losY : 0,
    targetId: ball.targetId,
    winnerId,
    odds,
    missYds,
    ballPos: ball.to,
  });
}
