import type { ResolvedConfig } from '../config/game';
import { distance } from '../math/vec';
import { catchPointCalls, resolveContest, type Flight } from './contest';
import { diskParams } from './diskParams';
import { endPlay } from './endPlay';
import { startYac } from './yac';
import { timeUp } from './timeUp';
import { contestBoost, humanOf } from './human';
import { catchEdge, catchPlan, drawCatch, drawnMeetYds, gather, settleReceiver } from './next/ct_catch';
import { duAiBoosts } from './next/du_ai';
import { throughCatch } from './next/qb_placement';
import { catchHolds, popUp, tipFlight } from './next/ct_contest';
import { passerOf, type PlayState, diskOf } from './state';
import { weatherDid } from './next/wx_weather';

/** Ball position at `timeMs` (linear flight from launch to the target point). */
export function ballPosition(state: PlayState, timeMs = state.timeMs): { x: number; y: number } | null {
  const ball = state.ball;
  if (ball.status === 'dead') return ball.pos;
  if (ball.status === 'held') return diskOf(state.disks, ball.carrierId)?.pos ?? null;
  const t = Math.min(1, Math.max(0, (timeMs - ball.launchMs) / (ball.arriveMs - ball.launchMs)));
  return { x: ball.from.x + (ball.to.x - ball.from.x) * t, y: ball.from.y + (ball.to.y - ball.from.y) * t };
}

/** Time ran out on a ball still in the air: incomplete, or for a lateral dead where it is. */
function deadInTheAir(state: PlayState, config: ResolvedConfig): PlayState {
  const ball = state.ball, at = ballPosition(state);
  if (ball.status !== 'inFlight' || !at) return state;
  const lat = ball.lateral;
  if (!lat) return endPlay(state, 'noContest', 'timeout', config, { targetId: ball.targetId, ballPos: at });
  const yards = at.y - state.losY;
  return endPlay(state, 'receiverWins', 'lateralDropped', config, { yards, yacYards: yards - lat.catchYards, targetId: lat.targetId, odds: lat.odds, ballPos: at });
}

/** When a ball in flight reaches its target point, resolve the contest there (once). */
export function arriveBall(state: PlayState, config: ResolvedConfig): PlayState {
  const ball = state.ball;
  if (ball.status !== 'inFlight') return state;
  if (state.timeMs < ball.arriveMs && timeUp(state, config)) return deadInTheAir(state, config);
  if (state.timeMs < ball.arriveMs) return drawCatch(settleReceiver(state, config), config);
  const lat = ball.lateral;
  // The passer (or whoever tossed a lateral) can't catch his own ball.
  const thrower = lat ? lat.fromId : (passerOf(state)?.id ?? null);
  const boost = contestBoost(state, config);
  // Engine-run defenders who went up for it (`next.du.ai`): the same edge a person's jump earns.
  const wentUp = state.duAi ? duAiBoosts(state, config) : [];
  let flight: Flight = { from: ball.from, style: ball.style, boost, ...(!lat && !ball.tip ? { jumpable: true } : {}), ...(wentUp.length ? { boosts: wentUp } : {}), ...(ball.place && !ball.tip ? { place: ball.place } : {}), ...(lat ? { onlyOffenseId: ball.targetId, targetRadiusScale: config.yac.lateral.catchRadiusScale, targetBonus: config.yac.lateral.catchBonus } : {}) };
  // A thrown ball: each engine-run defender in reach plays the ball or the man (`defense.catchPoint`); on a tip he has said it already, and everyone plays the ball.
  if (!lat && !ball.tip) {
    const calls = catchPointCalls(state, ball.to, config, thrower, flight, humanOf(state)?.id ?? null, wentUp.map((b) => b.id));
    state = calls.state;
    if (calls.playMan.length) flight = { ...flight, playMan: calls.playMan };
  }
  // How the receiver goes for it (`next.ct`; null when off).
  const plan = catchPlan(state, config);
  if (plan) {
    const { contested, ...edge } = catchEdge(state, plan, ball.to, config);
    flight = { ...flight, catchEdge: edge, ...(ball.tip ? tipFlight(config) : {}) };
    if (!ball.tip) state = { ...state, events: [...state.events, { type: 'catchCall', ...plan, contested, at: { ...ball.to }, heightYds: drawnMeetYds(state) ?? config.view.ball.catchYds, timeMs: state.timeMs }] };
  }
  let brokenUpBy: string | undefined;
  const contest = resolveContest(state, ball.to, config, thrower, flight);
  let { kind, winnerId, odds, rng } = contest;
  if (plan) {
    // Feet in bounds, a hit as it gets there, and a ball knocked away that stays alive.
    const held = catchHolds({ ...state, rng }, winnerId, plan, ball.to, config);
    state = held.state;
    rng = state.rng;
    if (!held.holds) { kind = held.knocked ? 'tipped' : 'noContest'; winnerId = null; odds = null; brokenUpBy = held.by; }
    const up = kind === 'tipped' ? popUp(state, config) : null;
    if (up?.popped) return up.state;
    if (up) rng = up.state.rng;
  }
  const caught = kind === 'receiverWins';
  if (lat) {
    // A lateral: caught, the carry goes on; picked off, it's a turnover; dropped, the ball is dead where it lands.
    if (caught && winnerId) return startYac({ ...state, rng }, winnerId, lat.targetId, lat.odds, ball.to.y, config, lat);
    const yards = ball.to.y - state.losY;
    if (kind === 'defenderWins') return endPlay({ ...state, rng }, kind, 'arrival', config, { targetId: lat.targetId, winnerId, odds, ballPos: ball.to });
    return endPlay({ ...state, rng }, 'receiverWins', 'lateralDropped', config, { yards, yacYards: yards - lat.catchYards, targetId: lat.targetId, odds: lat.odds, ballPos: ball.to });
  }
  // How far the intended receiver was from getting a hand on it (0 = in reach).
  const target = diskOf(state.disks, ball.targetId);
  const missYds = target ? Math.max(0, distance(target.pos, ball.to) - diskParams(config, target).catchRadiusYds) : null;
  // The weather's mark, for the words only (no roll, nothing changed): the ball nobody held that the same roll catches
  // with dry hands, or the one that fell out of its man's reach and lands in it in still air.
  const still = state.wx?.still, clean = kind === 'noContest' && !brokenUpBy && !ball.tip;
  const blown = clean && !!target && !!missYds && !!still && still.to.x === ball.to.x && still.to.y === ball.to.y && distance(target.pos, still.at) <= diskParams(config, target).catchRadiusYds;
  const weather = clean && contest.dryCatch ? weatherDid(config, 'hands') : blown ? weatherDid(config, 'wind') : undefined;
  if (caught && winnerId && config.yac.enabled) {
    const carry = startYac(throughCatch({ ...state, rng }, winnerId, ball.tip ? undefined : ball.place, config), winnerId, ball.targetId, odds, ball.to.y, config);
    // Caught: that flight is done being drawn, so nothing of it is left for a lateral.
    const done = plan ? { ...carry, catchDraw: undefined } : carry;
    return plan && !ball.tip ? gather(done, plan, config) : done;
  }
  return endPlay({ ...state, rng }, kind, 'arrival', config, {
    yards: caught ? ball.to.y - state.losY : 0,
    targetId: ball.targetId,
    winnerId,
    odds,
    missYds,
    ballPos: ball.to,
    ...(brokenUpBy ? { brokenUpBy } : {}),
    ...(weather ? { weather } : {}),
  });
}
