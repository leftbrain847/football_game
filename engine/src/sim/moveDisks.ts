import type { ResolvedConfig } from '../config/game';
import { afterCatchPolicy, defensePolicy } from '../policies/registry';
import { advanceDisk } from './advanceDisk';
import type { PlayState, Stone } from './state';
import { speedScale } from './yac';
import { lineCommands } from './trenches';
import { moveSteer } from './moves';

/** Steer every disk one tick: offense follows its path, defense its policy (which may update its memory). */
export function moveDisks(state: PlayState, config: ResolvedConfig): PlayState {
  const { commands, memory } = defensePolicy(config.defense.policy).commands(state, config);
  // After the catch (and while a lateral is in the air), the man with the ball and the blockers take orders; anyone not ordered keeps running the route.
  const lateralUp = state.ball.status === 'inFlight' && state.ball.lateral !== null;
  const offense = state.yac || lateralUp ? afterCatchPolicy(config.yac.policy).commands(state, config) : {};
  // While the passer holds the ball the trenches steer the protectors and the rushers.
  const line = lineCommands(state, config);
  const disks = state.disks.map((d): Stone => {
    // A carrier's move (sim/moves.ts) changes his speed and turn, and a juke steps him across.
    const mv = moveSteer(state, d, config);
    const slow = speedScale(d, state.timeMs, config, state.yac) * (mv?.speed ?? 1);
    const cmd = d.side === 'defense' ? (line[d.id] ?? commands[d.id] ?? { type: 'stop' as const }) : (mv?.cmd ?? offense[d.id] ?? line[d.id]);
    // A person steering the carrier gets a quicker turn, so what the keys say is what you see.
    const steered = d.id === state.yac?.carrierId && config.yac.carrier.control === 'player';
    return advanceDisk(d, config, state.phase, state.losY, state.timeMs, cmd, slow, (steered ? config.yac.carrier.steeredTurnFactor : 1) * (mv?.turn ?? 1));
  });
  return { ...state, disks, defense: memory };
}
