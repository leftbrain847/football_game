import type { ResolvedConfig } from '../config/game';
import type { Concept, DistanceBand } from '../config/playbook';
import { pickWeighted } from '../math/pickWeighted';
import { drawer } from '../math/rng';
import { ballX } from '../sim/field';
import type { PlayerInput } from '../sim/inputs';
import { generatePlay } from './generatePlay';
import { compareIds, isReceiver, type Stone, type PlayState } from '../sim/state';
import * as det from '../math/det';

export interface CalledPlay {
  conceptId: string;
  inputs: PlayerInput[];
}

export { pickWeighted } from '../math/pickWeighted';

/** Short, medium or long yardage, from the yards still needed. */
export function distanceBand(distance: number, config: ResolvedConfig): DistanceBand {
  const s = config.playbook.situational;
  return distance <= s.shortMaxYds ? 'short' : distance >= s.longMinYds ? 'long' : 'medium';
}

/**
 * The automatic play-caller. `generated` mode: a fresh, rules-checked route
 * combination every play (see `generatePlay`). `concepts` mode: a concept that
 * roughly fits the coverage and the down and distance (weighted, so it varies),
 * routes assigned outside → in on each side. Either way, `motionsPerPlay`
 * receivers in motion when motion is allowed.
 */
export function callPlay(state: PlayState, config: ResolvedConfig, seed: number): CalledPlay {
  const rand = drawer(seed);
  const book = config.playbook;
  const coverage = config.defense.coverage;
  const band = distanceBand(state.situation.distance, config);
  const receivers = state.disks.filter(isReceiver);
  const inputs: PlayerInput[] = [];
  const generated = book.mode === 'generated' ? generatePlay(state, receivers, band, config, rand) : null;
  const known = new Set(config.routes.entries.map((r) => r.id));
  const usable = book.concepts.filter((c) => [...c.strong, ...c.weak].every((id) => known.has(id)));
  const lean = book.situational.weights[band];
  const concept: Concept | undefined = generated ? undefined : pickWeighted(usable, (c) => det.pow(c.fit[coverage], book.fitSharpness) * lean[c.depth], rand());
  const cx = ballX(config.sport);
  const left = receivers.filter((d) => d.pos.x < cx);
  const right = receivers.filter((d) => d.pos.x >= cx);
  const coin = rand();
  const strongIsLeft = left.length !== right.length ? left.length > right.length : coin < 0.5;

  const assign = (side: Stone[], routes: string[]) => {
    const outsideIn = [...side].sort((a, b) => Math.abs(b.pos.x - cx) - Math.abs(a.pos.x - cx) || compareIds(a.id, b.id));
    outsideIn.forEach((d, i) => {
      const routeId = routes[Math.min(i, routes.length - 1)];
      if (routeId) inputs.push({ type: 'setRoute', diskId: d.id, routeId });
    });
  };
  for (const c of generated ?? []) inputs.push({ type: 'setRoute', diskId: c.diskId, routeId: c.routeId });
  if (concept) {
    assign(strongIsLeft ? left : right, concept.strong);
    assign(strongIsLeft ? right : left, concept.weak);
  }

  const motions = book.motionIds.filter((id) => config.motions.entries.some((m) => m.id === id));
  const pool = [...receivers];
  for (let i = 0; book.allowMotion && i < book.motionsPerPlay && pool.length > 0 && motions.length > 0; i++) {
    const [d] = pool.splice(Math.floor(rand() * pool.length), 1);
    const motionId = motions[Math.floor(rand() * motions.length)];
    if (d && motionId) inputs.push({ type: 'setMotion', diskId: d.id, motionId });
  }
  const conceptId = generated ? generated.map((c) => c.routeId).join('+') : (concept?.id ?? '');
  return { conceptId, inputs };
}
