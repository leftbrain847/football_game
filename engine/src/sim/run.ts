import type { ResolvedConfig } from '../config/game';
import type { PlayPoint, RunPlayDef } from '../config/run';
import { clamp, distance } from '../math/vec';
import { diskParams } from './diskParams';
import { fieldLength } from './field';
import { compareIds, holder, type ActivePath, type CarryState, type PlayState, type Stone } from './state';
import { drawToRun, engagementOf, runPlayOf } from './trenches';

/** The back who carries a designed run: the first running back. */
export const runCarrierOf = (state: Pick<PlayState, 'disks'>): Stone | null =>
  state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => compareIds(a.id, b.id))[0] ?? null;

/** A run play's points turned into a path on the field (mirrored by `dir`, clamped inside the field). */
function playPath(points: PlayPoint[], d: Stone, kind: ActivePath['kind'], defId: string, state: PlayState, dir: 1 | -1, end: ActivePath['end'], config: ResolvedConfig): ActivePath {
  const r = diskParams(config, d).radiusYds;
  return {
    kind,
    defId,
    waypoints: points.map((p) => ({
      x: clamp(state.spotX + p.x * dir, r, config.sport.field.widthYds - r),
      y: clamp(state.losY + p.y, r, fieldLength(config.sport) - r),
      speed: p.speed ?? 1,
      breakAtMs: null,
    })),
    index: 0,
    startMs: state.timeMs,
    end,
    afterCatch: 'block',
  };
}

/**
 * At the snap of a designed run: the QB heads for the mesh, the back runs his
 * path to the mesh and on to the hole, everyone else on offense has no route
 * (the line blocks; receivers block once the back has it).
 */
export function snapRun(state: PlayState, play: RunPlayDef, dir: 1 | -1, config: ResolvedConfig): PlayState {
  const carrier = runCarrierOf(state);
  const disks = state.disks.map((d): Stone => {
    if (d.side !== 'offense') return d;
    if (d.role === 'QB') return { ...d, path: play.directSnap || play.qbPath.length === 0 ? null : playPath(play.qbPath, d, 'slide', play.id, state, dir, 'stop', config) };
    if (d.id === carrier?.id) return { ...d, path: playPath(play.backPath, d, 'route', play.id, state, dir, 'continue', config) };
    return { ...d, path: null };
  });
  return { ...state, disks };
}

/** How open a lane at `x` is: room from the nearest defender not tied up in a block at its spot on the line, less `run.readCostPerYd` per yard off the design. */
function laneScore(state: PlayState, play: RunPlayDef, dir: 1 | -1, x: number, config: ResolvedConfig): number {
  const free = state.disks.filter((d) => d.side === 'defense' && !engagementOf(state.line, d.id));
  const y = state.losY + play.hole.y;
  const room = free.reduce((m, d) => Math.min(m, distance(d.pos, { x, y })), config.sport.field.widthYds);
  const off = Math.abs((x - state.spotX) * dir - play.hole.x);
  return room - config.run.readCostPerYd * off;
}

/**
 * The back's read: of the lanes the play gives him, the one whose spot at the
 * line is furthest from any defender not tied up in a block (each yard off
 * the design costs `run.readCostPerYd`).
 */
export function readLane(state: PlayState, play: RunPlayDef, dir: 1 | -1, config: ResolvedConfig): { x: number; untilY: number } {
  let bestX = state.spotX + play.hole.x * dir;
  let best = Number.NEGATIVE_INFINITY;
  for (const off of play.reads) {
    const x = clamp(state.spotX + (play.hole.x + off) * dir, 0, config.sport.field.widthYds);
    const score = laneScore(state, play, dir, x, config);
    if (score > best) {
      best = score;
      bestX = x;
    }
  }
  return { x: bestX, untilY: state.losY + config.run.laneDepthYds };
}

/**
 * Until he's through the line the back keeps reading: when a block breaks
 * down and another lane is clearly better (by `run.recutMarginYds`), he cuts to it.
 */
export function rereadLane(state: PlayState, config: ResolvedConfig): PlayState {
  const y = state.yac;
  if (state.phase !== 'live' || !y || y.kind !== 'run' || !y.lane || state.call.type !== 'run') return state;
  const play = runPlayOf(state, config);
  const carrier = state.disks.find((d) => d.id === y.carrierId);
  if (!play || !carrier || carrier.pos.y >= y.lane.untilY) return state;
  const dir = state.call.dir;
  const next = readLane(state, play, dir, config);
  if (next.x === y.lane.x) return state;
  const gain = laneScore(state, play, dir, next.x, config) - laneScore(state, play, dir, y.lane.x, config);
  return gain > config.run.recutMarginYds ? { ...state, yac: { ...y, lane: { ...y.lane, x: next.x } } } : state;
}

/** The mesh: once it's time and the back is close enough, the QB hands it to him and the run is on (a missed mesh: the QB keeps it). */
export function handoffTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (state.phase !== 'live' || state.call.type !== 'run' || state.yac) return state;
  const play = runPlayOf(state, config);
  const qb = holder(state);
  const back = runCarrierOf(state);
  if (!play || !qb || !back) return state;
  if (play.directSnap) return directSnap(state, play, back, config);
  const late = state.timeMs - (state.snapTimeMs ?? state.timeMs) - play.handoffAfterMs;
  if (late < 0) return state;
  const R = config.run;
  const gap = distance(qb.pos, back.pos);
  const give = gap <= R.meshRadiusYds || (late >= R.meshLateMs && gap <= R.meshReachYds);
  if (!give && late < R.keepAfterMs) return state;
  // No mesh at all: the QB keeps it.
  const carrier = give ? back : qb;
  const carry: CarryState = {
    kind: 'run',
    lane: readLane(state, play, state.call.dir, config),
    carrierId: carrier.id,
    catchMs: state.timeMs,
    catchYards: carrier.pos.y - state.losY,
    targetId: carrier.id,
    odds: null,
    bestY: carrier.pos.y,
    bestMs: state.timeMs,
  };
  const events = give ? [...state.events, { type: 'handoff' as const, fromId: qb.id, toId: back.id, timeMs: state.timeMs }] : state.events;
  const next: PlayState = { ...state, ball: { status: 'held', carrierId: carrier.id }, yac: carry, events };
  return play.scheme === 'draw' ? drawToRun(next, play, state.call.dir, config) : next;
}

/** A direct snap: the carrier has it from the first live tick. */
function directSnap(state: PlayState, play: RunPlayDef, back: Stone, config: ResolvedConfig): PlayState {
  const carry: CarryState = {
    kind: 'run',
    lane: readLane(state, play, state.call.type === 'run' ? state.call.dir : 1, config),
    carrierId: back.id,
    catchMs: state.timeMs,
    catchYards: back.pos.y - state.losY,
    targetId: back.id,
    odds: null,
    bestY: back.pos.y,
    bestMs: state.timeMs,
  };
  return { ...state, ball: { status: 'held', carrierId: back.id }, yac: carry, events: [...state.events, { type: 'directSnap', toId: back.id, timeMs: state.timeMs }] };
}

/** Play action: the back carries out the run's fake (its path, without the ball) instead of a route. */
export function snapFake(state: PlayState, config: ResolvedConfig): PlayState {
  const fake = state.call.type === 'pass' ? state.call.fake : undefined;
  const play = fake ? config.run.plays.find((p) => p.id === fake.runId) : undefined;
  const back = runCarrierOf(state);
  if (!fake || !play || !back) return state;
  return { ...state, disks: state.disks.map((d) => (d.id === back.id ? { ...d, path: playPath(play.backPath, d, 'route', play.id, state, fake.dir, 'continue', config) } : d)) };
}
