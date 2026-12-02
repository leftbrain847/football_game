import type { ResolvedConfig } from '../config/game';
import type { DistanceBand, RouteBreak, RouteTag } from '../config/playbook';
import { pickWeighted } from '../math/pickWeighted';
import { distance } from '../math/vec';
import { findPath, pathFor } from '../routes/resolvePath';
import { ballX } from '../sim/field';
import { compareIds, type PlayState, type Stone } from '../sim/state';

/** One receiver's route in a generated play. */
export interface RouteCall {
  diskId: string;
  routeId: string;
}

interface Slot {
  disk: Stone;
  outside: boolean;
}

/** Each receiver, marked outside (widest on his side) or inside. */
function slots(receivers: Stone[], cx: number): Slot[] {
  const out: Slot[] = [];
  for (const side of [receivers.filter((d) => d.pos.x < cx), receivers.filter((d) => d.pos.x >= cx)]) {
    const outsideIn = [...side].sort((a, b) => Math.abs(b.pos.x - cx) - Math.abs(a.pos.x - cx) || compareIds(a.id, b.id));
    outsideIn.forEach((disk, i) => out.push({ disk, outside: i === 0 }));
  }
  return out.sort((a, b) => compareIds(a.disk.id, b.disk.id));
}

/** How many of the play's rules a combination breaks (0 = sensible football). */
function violations(calls: RouteCall[], tags: Record<string, RouteTag>, state: PlayState, config: ResolvedConfig): number {
  const rules = config.playbook.generator;
  let broken = 0;
  const depths = calls.map((c) => tags[c.routeId]?.depth);
  if (rules.needHighLow && calls.length >= 3 && !(depths.includes('deep') && depths.includes('short'))) broken++;
  if (rules.needHighLow && calls.length === 2 && depths[0] === depths[1]) broken++;
  const breaks = new Map<RouteBreak, number>();
  for (const c of calls) {
    const b = tags[c.routeId]?.breaks;
    if (b) breaks.set(b, (breaks.get(b) ?? 0) + 1);
  }
  for (const n of breaks.values()) if (n > rules.maxSameBreak) broken++;
  const seen = new Set<string>();
  for (const c of calls) {
    if (seen.has(c.routeId) && !rules.canRepeat.includes(c.routeId)) broken++;
    seen.add(c.routeId);
  }
  const ends = calls.map((c) => {
    const disk = state.disks.find((d) => d.id === c.diskId);
    const def = findPath(config.routes.entries, c.routeId);
    const wps = disk && def ? pathFor(disk, def, 'route', 'live', state, config).waypoints : [];
    return wps[wps.length - 1] ?? disk?.pos ?? { x: 0, y: 0 };
  });
  for (let i = 0; i < ends.length; i++) {
    for (let j = i + 1; j < ends.length; j++) {
      const a = ends[i];
      const b = ends[j];
      if (a && b && distance(a, b) < rules.minEndGapYds) broken++;
    }
  }
  return broken;
}

/**
 * A random but sensible combination: each receiver draws a route his
 * alignment can run (weighted, leaning on the down and distance), and the
 * draw is kept only if the whole play passes the generator's rules —
 * high and low, not everyone breaking the same way, no doubled routes,
 * nobody ending in the same spot. After `maxTries` it settles for the
 * draw that broke the fewest rules.
 */
export function generatePlay(
  state: PlayState,
  receivers: Stone[],
  band: DistanceBand,
  config: ResolvedConfig,
  rand: () => number,
): RouteCall[] {
  const book = config.playbook;
  const rules = book.generator;
  const lean = book.situational.weights[band];
  const known = new Set(config.routes.entries.map((r) => r.id));
  const ids = Object.keys(rules.routes).filter((id) => known.has(id));
  const tagOf = (id: string): RouteTag | undefined => rules.routes[id];
  const fits = (id: string, outside: boolean) => {
    const align = tagOf(id)?.align;
    return align === 'any' || align === (outside ? 'outside' : 'inside');
  };
  const weight = (id: string) => {
    const t = tagOf(id);
    return t ? t.weight * lean[t.depth] : 0;
  };

  const roster = slots(receivers, ballX(config.sport));
  let best: RouteCall[] = [];
  let bestBroken = Infinity;
  for (let t = 0; t < Math.max(1, rules.maxTries) && bestBroken > 0; t++) {
    const calls: RouteCall[] = [];
    for (const s of roster) {
      const pool = ids.filter((id) => fits(id, s.outside));
      const routeId = pickWeighted(pool.length > 0 ? pool : ids, weight, rand());
      if (routeId) calls.push({ diskId: s.disk.id, routeId });
    }
    const broken = violations(calls, rules.routes, state, config);
    if (broken < bestBroken) {
      best = calls;
      bestBroken = broken;
    }
  }
  return best;
}
