/**
 * Chips (`config.next.ol.chip`; lane OL's stretch item): a back or tight end bumps a dangerous edge rusher on his way into his
 * route. Called at the snap from what the line can see (the matchup), no rolls. Off, none of it runs. Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import type { Vec } from '../../math/vec';
import * as det from '../../math/det';
import { massUnits } from '../body';
import { contactYds } from '../collide';
import { diskParams } from '../diskParams';
import { compareIds, diskOf, isReceiver, type LineState, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { isEdge, nobodyHas, sideOf } from './ol_pocket';

export const chipsOn = (config: ResolvedConfig): boolean => config.next.ol.enabled && config.next.ol.chip.enabled;

/** At the snap: who chips whom. `diffOf` is the matchup of a rusher with his blockers. The state as it was when nobody does. */
export function callChips(state: PlayState, config: ResolvedConfig, diffOf: (r: Stone, blockers: Stone[]) => number): PlayState {
  const C = config.next.ol.chip;
  const line = state.line;
  if (!chipsOn(config) || !line || line.mode !== 'pass' || state.call.type !== 'pass' || state.call.fake) return state;
  // A rusher nobody has: the back is needed for him (`next.ol.pickup`), not for a chip.
  const short = config.next.ol.pickup.enabled && line.rushers.some((id) => nobodyHas({ id }, line));
  const early = new Set(state.qb.progression.slice(0, C.keepReads));
  const free = state.disks
    .filter((d) => isReceiver(d) && d.path?.kind === 'route' && !early.has(d.id) && (C.roles as string[]).includes(d.role) && !(short && d.role === 'RB'))
    .sort((a, b) => (C.roles as string[]).indexOf(a.role) - (C.roles as string[]).indexOf(b.role) || compareIds(a.id, b.id));
  const needs: { r: Stone; diff: number }[] = [];
  for (const id of line.rushers) {
    const r = diskOf(state.disks, id);
    if (!r || !isEdge(r, state)) continue;
    const b = Object.keys(line.assignments).filter((k) => line.assignments[k] === id).map((k) => diskOf(state.disks, k)).filter((x): x is Stone => !!x);
    const diff = b.length ? diffOf(r, b) : Number.POSITIVE_INFINITY;
    if (diff >= C.fromMatchup) needs.push({ r, diff });
  }
  needs.sort((a, b) => (a.diff === b.diff ? 0 : b.diff > a.diff ? 1 : -1) || compareIds(a.r.id, b.r.id));
  const chips: NonNullable<LineState['chips']> = {};
  for (const { r } of needs) {
    const side = sideOf(r, state.spotX);
    const c = free.find((d) => !chips[d.id] && (d.pos.x - state.spotX) * side >= 0 && Math.abs(d.pos.x - r.home.x) <= C.reachYds);
    if (c) chips[c.id] = { rusherId: r.id, untilMs: state.timeMs + C.giveUpMs };
  }
  return Object.keys(chips).length ? { ...state, line: { ...line, chips } } : state;
}

/** The chippers still on their way: each runs at his man, where he's heading. */
export function chipCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> {
  const out: Record<string, SteerCommand> = {};
  const chips = state.line?.chips;
  if (!chips) return out;
  for (const [id, c] of Object.entries(chips)) {
    const d = diskOf(state.disks, id), r = diskOf(state.disks, c.rusherId);
    if (!d || !r) continue;
    const speed = diskParams(config, d).maxSpeed;
    const lead = Math.min(0.5, det.hypot(r.pos.x - d.pos.x, r.pos.y - d.pos.y) / speed);
    const point: Vec = { x: r.pos.x + r.vel.x * lead, y: r.pos.y + r.vel.y * lead };
    out[id] = { type: 'seek', point, speed, arrive: false };
  }
  return out;
}

/** One tick: chips that land or run out. The chipper then runs his route, its clock starting now. */
export function chipTick(state: PlayState, config: ResolvedConfig): PlayState {
  const line = state.line;
  if (!line?.chips) return state;
  const C = config.next.ol.chip;
  const left: NonNullable<LineState['chips']> = {};
  let chipped = line.chipped;
  let disks = state.disks;
  const events = [...state.events];
  for (const [id, c] of Object.entries(line.chips)) {
    const d = diskOf(disks, id), r = diskOf(disks, c.rusherId);
    if (!d || !r) continue;
    const hit = det.hypot(r.pos.x - d.pos.x, r.pos.y - d.pos.y) <= contactYds(d, r, config) + C.marginYds;
    if (!hit && state.timeMs < c.untilMs) {
      left[id] = c;
      continue;
    }
    if (hit) {
      // How hard: 1 for two men of a size, more from a heavier chipper.
      const force = Math.max(0.3, Math.min(1.6, 1 + C.perMass * (massUnits(d, config) - massUnits(r, config))));
      chipped = { ...chipped, [r.id]: { atMs: state.timeMs, force } };
      events.push({ type: 'chip', blockerId: id, rusherId: r.id, timeMs: state.timeMs });
      const slow = chipSpeed({ atMs: state.timeMs, force }, state.timeMs, config);
      disks = disks.map((x) => (x.id === r.id ? { ...x, vel: { x: x.vel.x * slow, y: x.vel.y * slow } } : x));
    }
    disks = disks.map((x) => (x.id === id && x.path ? { ...x, path: { ...x.path, startMs: Math.max(x.path.startMs, state.timeMs) } } : x));
  }
  const { chips: _, ...rest } = line;
  return { ...state, disks, events, line: { ...rest, ...(Object.keys(left).length ? { chips: left } : {}), ...(chipped ? { chipped } : {}) } };
}

/** The share of his speed a chipped man has now (1 once it has worn off). */
export function chipSpeed(c: { atMs: number; force: number } | undefined, now: number, config: ResolvedConfig): number {
  const C = config.next.ol.chip;
  return c && now - c.atMs < C.slowMs ? Math.max(0.1, 1 - (1 - C.speedFactor) * c.force) : 1;
}

/** What a chip does to his chance to get off his block now (1 once it has worn off). */
export function chipShed(c: { atMs: number; force: number } | undefined, now: number, config: ResolvedConfig): number {
  const C = config.next.ol.chip;
  return c && now - c.atMs < C.steadyMs ? Math.max(0.1, 1 - (1 - C.shedFactor) * c.force) : 1;
}
