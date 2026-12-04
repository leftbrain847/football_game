/**
 * A carrier the engine runs may toss a lateral (`yac.lateral.aiChancePerTick`, 0 by default: no roll, nothing
 * changes). He tosses to the nearest eligible teammate level with or behind him within `aiMaxYds`. Seeded.
 */
import type { ResolvedConfig } from '../config/game';
import { nextFloat } from '../math/rng';
import { distance } from '../math/vec';
import { lateral } from '../sim/lateral';
import { isReceiver, type PlayState } from '../sim/state';

export function aiLateralTick(state: PlayState, config: ResolvedConfig): PlayState {
  const k = config.yac.lateral;
  const yac = state.yac;
  if (!(k.aiChancePerTick > 0) || !k.enabled || !yac || state.phase !== 'live' || state.ball.status !== 'held' || config.yac.carrier.control !== 'auto') return state;
  const from = state.disks.find((d) => d.id === yac.carrierId);
  if (!from) return state;
  const roll = nextFloat(state.rng);
  const s = { ...state, rng: roll.state };
  if (roll.value >= k.aiChancePerTick) return s;
  let best: { id: string; dist: number } | null = null;
  for (const d of s.disks) {
    if (d.id === from.id || !isReceiver(d) || d.pos.y > from.pos.y + k.forwardToleranceYds) continue;
    const dist = distance(d.pos, from.pos);
    if (dist <= k.aiMaxYds && (!best || dist < best.dist)) best = { id: d.id, dist };
  }
  return best ? lateral(s, best.id, config) : s;
}
