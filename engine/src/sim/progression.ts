import type { ResolvedConfig } from '../config/game';
import { trajectory } from './advanceDisk';
import { playDefOf, slotsOf } from './playbook';
import { compareIds, isReceiver, type PlayState, type Stone } from './state';

/** Ms until a receiver's route first opens as a read (its first break less the anticipation), looking at most `horizonMs` ahead; `Infinity` if it never does. */
function msToOpen(r: Stone, state: PlayState, config: ResolvedConfig, horizonMs: number): number {
  const path = r.path;
  if (!path || path.kind !== 'route') return Number.POSITIVE_INFINITY;
  const future = trajectory(r, config, state.losY, state.timeMs);
  const single = path.waypoints.length === 1;
  for (let i = 0; i * config.sim.tickMs <= horizonMs; i++) {
    const d = future.at(i);
    if ((d.path?.index ?? 0) > 0 && !single) return Math.max(0, i * config.sim.tickMs - config.qb.reads.anticipationMs);
    if (d.pos.y - state.losY >= config.qb.reads.verticalOpenYds) return i * config.sim.tickMs;
  }
  return Number.POSITIVE_INFINITY;
}

/**
 * The QB's progression at the snap, as receiver ids: the called play's
 * `reads` (by slot) first, then every other receiver with a route in the
 * order the routes open, backs last (the checkdown). Empty when the
 * progression is off.
 */
export function progressionOf(state: PlayState, config: ResolvedConfig): string[] {
  const q = config.qb.reads;
  if (!q.enabled || !q.progression.enabled || state.call.type !== 'pass') return [];
  const runners = state.disks.filter((d) => isReceiver(d) && d.path?.kind === 'route');
  const def = state.playId ? playDefOf(config, state.playId) : undefined;
  const listed: string[] = [];
  if (def?.type === 'pass' && def.reads) {
    const slots = slotsOf(state);
    for (const slot of def.reads) {
      for (const r of runners.filter((d) => slots[d.id] === slot).sort((a, b) => compareIds(a.id, b.id))) if (!listed.includes(r.id)) listed.push(r.id);
    }
  }
  const open = new Map(runners.map((r) => [r.id, msToOpen(r, state, config, config.sim.pocketTimerMs)]));
  const rest = runners
    .filter((r) => !listed.includes(r.id))
    .sort((a, b) => Number(a.role === 'RB') - Number(b.role === 'RB') || (open.get(a.id) ?? 0) - (open.get(b.id) ?? 0) || compareIds(a.id, b.id));
  return [...listed, ...rest.map((r) => r.id)];
}
