/**
 * A carrier the engine runs may toss a lateral (`yac.lateral.aiChancePerTick`, 0 by default: no roll, nothing
 * changes). He tosses to the nearest eligible teammate level with or behind him within `aiMaxYds`. Seeded. Each roll
 * is his `lateral` decision for the play (keep or toss; the last call stands), and his own record moves the chance
 * (`yac.lateral.learn`, `lateralChance`).
 */
import type { ResolvedConfig } from '../config/game';
import { nextFloat } from '../math/rng';
import { distance } from '../math/vec';
import { lateral } from '../sim/lateral';
import { isReceiver, type PlayState } from '../sim/state';
import { setDecision, shrunkEpaEdges } from '../sim/learning';
import type { Tendencies } from '../config/learning';
import * as det from '../math/det';

export function aiLateralTick(state: PlayState, config: ResolvedConfig): PlayState {
  const k = config.yac.lateral;
  const yac = state.yac;
  if (!(k.aiChancePerTick > 0) || !k.enabled || !yac || state.phase !== 'live' || state.ball.status !== 'held' || config.yac.carrier.control !== 'auto') return state;
  const from = state.disks.find((d) => d.id === yac.carrierId);
  if (!from) return state;
  const roll = nextFloat(state.rng);
  const s = { ...state, rng: roll.state };
  if (roll.value >= lateralChance(config, state.tendencies?.[from.id])) return setDecision(s, [from.id, 'lateral', 0]);
  let best: { id: string; dist: number } | null = null;
  for (const d of s.disks) {
    if (d.id === from.id || !isReceiver(d) || d.pos.y > from.pos.y + k.forwardToleranceYds) continue;
    const dist = distance(d.pos, from.pos);
    if (dist <= k.aiMaxYds && (!best || dist < best.dist)) best = { id: d.id, dist };
  }
  return best ? lateral(setDecision(s, [from.id, 'lateral', 1]), best.id, config) : setDecision(s, [from.id, 'lateral', 0]);
}

/** The chance a tick that an engine-run carrier tosses it: `aiChancePerTick`, its logit moved by his record (`yac.lateral.learn`). */
export function lateralChance(config: ResolvedConfig, record?: Tendencies): number {
  const k = config.yac.lateral, L = k.learn;
  const e = shrunkEpaEdges(record, 'lateral', L);
  const edge = (e[1] ?? 0) - (e[0] ?? 0);
  if (!edge || !(k.aiChancePerTick > 0)) return k.aiChancePerTick;
  const p = Math.max(1e-6, Math.min(1 - 1e-6, k.aiChancePerTick));
  const shift = Math.max(-L.maxShift, Math.min(L.maxShift, L.perEpa * edge));
  return 1 / (1 + det.exp(-(det.log(p / (1 - p)) + shift)));
}
