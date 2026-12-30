import type { ResolvedConfig } from '../config/game';
import type { ContestKind } from '../config/sport';
import type { Vec } from '../math/vec';
import type { WeatherDid } from '../config/next/wx_weather';
import { goalLineY } from './field';
import type { BallState, EndReason, PlayState, SimEvent } from './state';

function deadBall(state: PlayState): BallState {
  const ball = state.ball;
  if (ball.status === 'dead') return ball;
  if (ball.status === 'inFlight') return { status: 'dead', pos: { ...ball.to } };
  const carrier = state.disks.find((d) => d.id === ball.carrierId);
  return { status: 'dead', pos: carrier ? { ...carrier.pos } : { x: 0, y: state.losY } };
}

/** Move to `resolved`, mapping the contest kind to the sport's outcome and points. */
export interface EndDetails {
  yards?: number;
  yacYards?: number;
  targetId?: string | null;
  winnerId?: string | null;
  tacklerId?: string | null;
  odds?: number | null;
  missYds?: number | null;
  /** The defender whose hit jarred it loose (`next.ct.hit`): he broke it up, wherever it lands. */
  brokenUpBy?: string;
  /** Where the ball ends up (defaults to the carrier, else the LOS). */
  ballPos?: Vec;
  /** The weather decided it (`sim/next/wx_weather.ts` `weatherDid`): onto the result, for the words. */
  weather?: WeatherDid;
}

export function endPlay(
  state: PlayState,
  kind: ContestKind,
  reason: EndReason,
  config: ResolvedConfig,
  details: EndDetails = {},
): PlayState {
  const yards = details.yards ?? 0;
  const inGoal = (kind === 'receiverWins' || kind === 'run') && state.losY + yards >= goalLineY(config.sport);
  const outcome = inGoal ? config.sport.outcomeMapping.receiverWinsInGoal : config.sport.outcomeMapping.byKind[kind];
  const result = {
      kind,
      outcome,
      reason,
      points: config.sport.scoring[outcome] ?? 0,
      timeMs: state.timeMs - (state.snapTimeMs ?? state.timeMs),
      yards,
      yacYards: details.yacYards ?? 0,
      targetId: details.targetId ?? null,
      winnerId: details.winnerId ?? null,
      tacklerId: details.tacklerId ?? null,
      odds: details.odds ?? null,
      missYds: details.missYds ?? null,
      ...(details.weather ? { weather: details.weather } : {}),
  };
  const ball: BallState = details.ballPos ? { status: 'dead', pos: { ...details.ballPos } } : deadBall(state);
  return {
    ...state,
    phase: 'resolved',
    ball,
    result,
    events: [...state.events, ...outcomeEvents(kind, outcome, reason, result.winnerId, result.targetId, state.timeMs, config, state, ball, details.brokenUpBy), { type: 'ball_down', timeMs: state.timeMs, result }],
  };
}

/** The defender nearest `at` within `reach` yards (ties: the first in disk order), or null. */
function nearestDefenderWithin(state: PlayState, at: Vec, reach: number): string | null {
  // Squared distances, plain multiplication (no Math call): a defender is in reach when his squared distance to `at` is at most `reach` squared (boundary inclusive). Ties keep the earlier disk.
  const reach2 = reach * reach;
  let best: { id: string; d2: number } | null = null;
  for (const d of state.disks) {
    if (d.side !== 'defense') continue;
    const dx = d.pos.x - at.x;
    const dy = d.pos.y - at.y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= reach2 && (!best || d2 < best.d2)) best = { id: d.id, d2 };
  }
  return best?.id ?? null;
}

/** The headline of the play, as an event: a touchdown, an interception, or an incomplete pass. */
function outcomeEvents(kind: ContestKind, outcome: string, reason: EndReason, winnerId: string | null, targetId: string | null, timeMs: number, config: ResolvedConfig, state: PlayState, ball: BallState, brokenUpBy?: string): SimEvent[] {
  if (outcome === config.sport.outcomeMapping.receiverWinsInGoal) return winnerId ? [{ type: 'touchdown', scorerId: winnerId, timeMs }] : [];
  if (kind === 'defenderWins' && winnerId) return [{ type: 'interception', defenderId: winnerId, timeMs }];
  if ((kind === 'noContest' || kind === 'tipped') && (reason === 'arrival' || reason === 'throwaway' || reason === 'spike' || reason === 'pocketExpired' || (reason === 'timeout' && state.ball.status === 'inFlight'))) {
    // Only a ball that arrives can be broken up: it lands at `ball`. A throwaway is not a landing.
    const at = reason === 'arrival' && ball.status === 'dead' ? ball.pos : null;
    const defenderId = brokenUpBy ?? (at ? nearestDefenderWithin(state, at, config.resolution.breakupReachYds) : null);
    return [{ type: 'incomplete', targetId, ...(defenderId ? { defenderId } : {}), timeMs }];
  }
  return [];
}
