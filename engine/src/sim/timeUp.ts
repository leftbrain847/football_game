import type { ResolvedConfig } from '../config/game';
import { ballPosition } from './ballFlight';
import { endPlay } from './endPlay';
import { looseTimeUp } from './next/bl_loose';
import { furthest } from './next/tk_grip';
import { diskOf, type PlayState } from './state';
import { carrierDown } from './yac';

/**
 * The longest any play runs, ms from the snap: `sim.maxPlayDurationMs`, then as long as a carry may last after it, or
 * as long again when that is longer (a ball thrown at the last moment has time to come down). At it the play ends
 * whatever is going on (`timeUpTick`): with a very slow throw, or almost no gravity, a pass can hang for minutes.
 */
export const playCapMs = (config: ResolvedConfig): number =>
  config.sim.maxPlayDurationMs + Math.max(config.sim.maxPlayDurationMs, config.yac.enabled ? config.yac.maxMs : 0);

/**
 * The end of a live tick: past `maxPlayDurationMs` a man still holding the ball behind the line has run out of time;
 * at `playCapMs` everything has. A pass in the air is incomplete, a lateral is dead where it is, a carrier is whistled
 * down, a loose ball is fallen on. Last in the tick, so what the tick itself started (a catch, a fumble) ends too.
 */
export function timeUpTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (state.phase !== 'live') return state;
  const elapsed = state.timeMs - (state.snapTimeMs ?? state.timeMs), ball = state.ball;
  if (!state.yac && ball.status !== 'inFlight' && elapsed >= config.sim.maxPlayDurationMs) return endPlay(state, 'noContest', 'timeout', config);
  if (elapsed < playCapMs(config)) return state;
  if (state.loose) return looseTimeUp(state, config);
  if (ball.status !== 'inFlight') {
    const carrier = state.yac ? diskOf(state.disks, state.yac.carrierId) : undefined;
    return carrier ? carrierDown(state, carrier, 'whistle', config, furthest(state, carrier)) : endPlay(state, 'noContest', 'timeout', config);
  }
  const at = ballPosition(state)!, lat = ball.lateral;
  if (!lat) return endPlay(state, 'noContest', 'timeout', config, { targetId: ball.targetId, ballPos: at });
  const yards = at.y - state.losY;
  return endPlay(state, 'receiverWins', 'lateralDropped', config, { yards, yacYards: yards - lat.catchYards, targetId: lat.targetId, odds: lat.odds, ballPos: at });
}
