/**
 * Receiver carries (lane PB: `config/next/pb.ts`): the jet sweep, the end-around and the reverse. A designed run whose
 * ball goes to a wide receiver crossing the backfield: his own path, the exchange when he gets there (not at a set
 * time), and on a reverse a second one from the back. Everything here is skipped unless the call is one of these.
 */
import type { ResolvedConfig } from '../../config/game';
import type { PbPlayDef, PbWideSpec } from '../../config/next/pb';
import type { PlayPoint } from '../../config/run';
import { clamp, distance, type Vec } from '../../math/vec';
import { diskParams } from '../diskParams';
import { fieldLength } from '../field';
import type { PlayerInput } from '../inputs';
import { handoffTick, readLane, snapRun } from '../run';
import { compareIds, diskOf, engagedIn, type ActivePath, type PlayCall, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { pbEntries, runDefOf, stalkCommands } from './pb_option';

/** A receiver carry's progress (`PlayState.wide`; absent on every other play). */
export interface WideState {
  carrierId: string;
  /** The back who fakes (or, on a reverse, hands it on). */
  fakeId: string | null;
  /** The way the receiver runs. */
  dir: 1 | -1;
  /** When he got the ball, ms (`null`: not yet; −1: it never came together). */
  gotMs: number | null;
}

/** The called play's receiver-carry design, if it is one. */
export function wideOf(state: Pick<PlayState, 'playId'>, config: ResolvedConfig): PbWideSpec | undefined {
  return state.playId === null ? undefined : pbEntries(config).find((e) => e.id === state.playId)?.wide;
}

const backOf = (state: Pick<PlayState, 'disks'>): Stone | undefined => state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => compareIds(a.id, b.id))[0];

/** Points in a play's frame (x to the side it goes, y from the line) as a path from now, kept on the field. */
export function pointsPath(points: readonly PlayPoint[], d: Stone, dir: 1 | -1, state: Pick<PlayState, 'spotX' | 'losY' | 'timeMs'>, end: ActivePath['end'], config: ResolvedConfig): ActivePath {
  const r = diskParams(config, d).radiusYds;
  return {
    kind: 'route',
    defId: 'pb',
    waypoints: points.map((p) => ({ x: clamp(state.spotX + p.x * dir, r, config.sport.field.widthYds - r), y: clamp(state.losY + p.y, r, fieldLength(config.sport) - r), speed: p.speed ?? 1, breakAtMs: null })),
    index: 0,
    startMs: state.timeMs,
    end,
    afterCatch: 'block',
  };
}

/** At the snap: the line blocks the run called, the receiver goes for the ball, the back fakes or leads. */
export function snapWide(state: PlayState, config: ResolvedConfig): PlayState | null {
  const spec = wideOf(state, config), call = state.call;
  if (!spec || call.type !== 'run' || !call.wideId) return null;
  const play = runDefOf(config, call.runId), who = diskOf(state.disks, call.wideId);
  // Another man named to carry it: a plain run.
  if (!play || !who || (call.carrierId !== undefined && (spec.reverse || call.carrierId !== who.id))) return null;
  const ran = snapRun(state, play, call.dir, config);
  // The receiver runs the way his carry goes: against the call on a reverse (it opens as the back's run).
  const dir = spec.reverse ? (call.dir === 1 ? -1 : 1) : call.dir;
  const back = backOf(state);
  const disks = ran.disks.map((d) => {
    if (d.id === who.id) return { ...d, path: pointsPath(spec.path, d, dir, state, 'continue', config) };
    if (d.id === back?.id && spec.fakePath) return { ...d, path: pointsPath(spec.fakePath, d, dir, state, 'continue', config) };
    return d;
  });
  return { ...ran, disks, wide: { carrierId: who.id, fakeId: back?.id ?? null, dir, gotMs: null } };
}

/** The exchanges, in place of the engine's timed handoff: to the receiver when he reaches the ball (sim/run.ts makes it). */
export function wideTick(state: PlayState, config: ResolvedConfig): PlayState {
  const w = state.wide, spec = wideOf(state, config);
  if (!w || !spec || state.phase !== 'live') return handoffTick(state, config);
  const C = config.next.pb.wide;
  const t = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  const who = diskOf(state.disks, w.carrierId);
  if (spec.reverse) {
    if (!state.yac) return handoffTick(state, config);
    const has = diskOf(state.disks, state.yac.carrierId);
    if (w.gotMs !== null || !who || !has) return state;
    // The back never got it (motion took him off the mesh): the QB's own run, with nothing left to hand on.
    if (has.id !== w.fakeId) return { ...state, wide: { ...w, gotMs: -1 } };
    // Past the line, or never close enough in time: the back keeps it.
    if (has.pos.y > state.losY || t >= C.lateMs) return { ...state, wide: { ...w, gotMs: -1 } };
    if (who.block || distance(has.pos, who.pos) > C.meshYds) return state;
    return exchange(state, has, who, spec, config);
  }
  if (state.yac || !who) return handoffTick(state, config);
  const qb = state.ball.status === 'held' ? diskOf(state.disks, state.ball.carrierId) : undefined;
  if (!qb) return state;
  if (distance(qb.pos, who.pos) > C.meshYds && t < C.lateMs) return state;
  const next = handoffTick(state, config);
  return next.yac ? { ...next, wide: { ...w, gotMs: next.yac.carrierId === who.id ? next.timeMs : -1 } } : next;
}

/** The back hands it on: the run is the receiver's now, the other way. */
function exchange(state: PlayState, from: Stone, to: Stone, spec: PbWideSpec, config: ResolvedConfig): PlayState {
  const w = state.wide!, play = runDefOf(config, spec.reverse!), { armSlow: _, ...yac } = state.yac!;
  if (!play) return state;
  const lane = readLane(state, play, w.dir, config, to.id);
  return {
    ...state,
    ball: { status: 'held', carrierId: to.id },
    call: { type: 'run', runId: play.id, dir: w.dir, carrierId: to.id, wideId: to.id },
    yac: { ...yac, lane, carrierId: to.id, targetId: to.id, catchMs: state.timeMs, catchYards: to.pos.y - state.losY, bestY: to.pos.y, bestMs: state.timeMs },
    wide: { ...w, gotMs: state.timeMs },
    events: [...state.events, { type: 'handoff', fromId: from.id, toId: to.id, timeMs: state.timeMs }],
  };
}

/** The defender who sets the edge against a receiver carry: off the line, not blocked, lined up nearest the edge he runs for. */
function forceOf(state: PlayState, w: WideState, config: ResolvedConfig): Stone | undefined {
  const x = state.spotX + w.dir * config.next.pb.wide.force.edgeYds;
  const gap = (d: Stone) => Math.abs(d.home.x - x) + Math.max(0, d.home.y - state.losY) * 0.5;
  return state.disks.filter((d) => d.side === 'defense' && (d.role === 'S' || d.role === 'LB' || d.role === 'CB') && !d.block && !engagedIn(state.line, d.id))
    .sort((a, b) => gap(a) - gap(b) || compareIds(a.id, b.id))[0];
}

/** On a reverse the first man has one job: no pitch until he has handed it on. */
export const noWidePitch = (state: PlayState, config: ResolvedConfig): boolean => state.wide?.gotMs === null && !!wideOf(state, config)?.reverse;

/** Orders until the receiver has it and the fake has worn off: the stalk blocks, the two men of a reverse, the men who bite. */
export function wideCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> | null {
  const w = state.wide, spec = wideOf(state, config);
  if (!w || !spec || state.phase !== 'live' || state.ball.status !== 'held') return null;
  const C = config.next.pb.wide;
  const out: Record<string, SteerCommand> = state.yac || spec.fakePath || spec.reverse ? {} : stalkCommands(state, config);
  const fake = w.fakeId ? diskOf(state.disks, w.fakeId) : undefined, who = diskOf(state.disks, w.carrierId);
  delete out[w.carrierId];
  if (spec.reverse && state.yac && w.gotMs === null && fake && who && state.yac.carrierId === fake.id) {
    // The two of them run at each other, the back a step nearer the line.
    const full = (d: Stone) => diskParams(config, d).maxSpeed;
    out[fake.id] = { type: 'seek', point: { x: fake.pos.x - w.dir * 6, y: state.losY + C.reverseY }, speed: full(fake), arrive: false };
    out[who.id] = { type: 'seek', point: { x: fake.pos.x + fake.vel.x * 0.1, y: fake.pos.y - 0.6 }, speed: full(who), arrive: false };
  }
  const t = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  const at = (d: Stone, point: Vec, share = 1): SteerCommand => ({ type: 'seek', point, speed: diskParams(config, d).maxSpeed * config.defense.speedMultiplier * share, arrive: true });
  // The force: the man nearest the edge he is running for reads him and sets it, outside in.
  const behind = !!spec.fakePath || !!spec.reverse;
  const force = w.gotMs !== -1 && (w.gotMs !== null || t >= (behind ? C.force.fooledMs : C.force.jetMs)) ? forceOf(state, w, config) : undefined;
  // He lets go once the ball is pitched on, or the runner is outside him.
  const mine = who && (w.gotMs === null || state.ball.carrierId === who.id) && !(force && (who.pos.x - force.pos.x) * w.dir > C.force.passedYds);
  if (force && mine && who.pos.y < state.losY + 1) out[force.id] = at(force, { x: state.spotX + w.dir * C.force.edgeYds, y: state.losY + C.force.pastYds });
  // The back leads the way: his man is the free defender nearest the runner's path inside the edge.
  const his = w.gotMs === null || state.ball.carrierId === w.carrierId;
  if (fake && who && !behind && his && !fake.block && !engagedIn(state.line, fake.id) && state.ball.carrierId !== fake.id && t >= C.lead.fromMs) {
    const spot = { x: state.spotX + w.dir * C.lead.x, y: state.losY + C.lead.y };
    const free = state.disks.filter((d) => d.side === 'defense' && !d.block && !engagedIn(state.line, d.id) && (d.pos.x - who.pos.x) * w.dir > -1 && d.pos.y > who.pos.y - 1);
    const man = free.sort((a, b) => distance(a.pos, spot) - distance(b.pos, spot) || compareIds(a.id, b.id))[0];
    if (man && distance(man.pos, spot) <= C.lead.reachYds) out[fake.id] = { type: 'seek', point: man.pos, speed: diskParams(config, fake).maxSpeed, arrive: false };
  }
  // The linebackers go with the fake while the ball could still be his.
  const has = state.ball.carrierId;
  if (fake && behind && w.gotMs === null && (has === fake.id || state.disks.some((d) => d.id === has && d.role === 'QB'))) {
    for (const d of state.disks) {
      if (d.side !== 'defense' || d.role !== 'LB' || d.id === force?.id || t < config.run.lbReadMs || engagedIn(state.line, d.id)) continue;
      out[d.id] = at(d, { x: fake.pos.x, y: Math.max(state.losY + 0.8, fake.pos.y) }, C.biteSpeed);
    }
  }
  return out;
}

/** A receiver with the ball tucked in traffic isn't at a sprinter's speed (`next.pb.wide.carrySpeed`); 1 for anyone else. */
export const wideSpeed = (state: PlayState, d: Stone, config: ResolvedConfig): number => ((state.wide?.gotMs ?? -1) >= 0 && state.yac?.carrierId === d.id && d.id === state.wide?.carrierId ? config.next.pb.wide.carrySpeed : 1);

/** A receiver-carry entry's expansion: the run, its direction and the man, or the run alone when nobody fills the slot. */
export function expandWide(def: PbPlayDef, slots: Record<string, string>, strong: 1 | -1): { inputs: PlayerInput[]; call: PlayCall } | null {
  const spec = def.wide;
  if (!spec || def.type !== 'run') return null;
  const dir = def.side === 'strong' ? strong : strong === 1 ? -1 : 1;
  const id = Object.entries(slots).find(([, s]) => s === spec.slot)?.[0];
  const call: PlayCall = { type: 'run', runId: def.runId, dir, ...(id ? { wideId: id, ...(spec.reverse ? {} : { carrierId: id }) } : {}) };
  return { inputs: [{ type: 'setRun', runId: def.runId, dir }], call };
}

/** The lines a receiver carry is drawn with: his path from where he stands, and the fake's. */
export function wideLines(state: PlayState, config: ResolvedConfig): { id: string; points: Vec[] }[] {
  const spec = wideOf(state, config), call = state.call;
  if (!spec || call.type !== 'run' || !call.wideId) return [];
  const who = diskOf(state.disks, call.wideId), back = backOf(state);
  if (!who) return [];
  const dir = spec.reverse ? (call.dir === 1 ? -1 : 1) : call.dir;
  const at = (p: PlayPoint): Vec => ({ x: state.spotX + p.x * dir, y: state.losY + p.y });
  const run = runDefOf(config, spec.reverse ?? call.runId);
  const end = run ? [at(run.hole), at({ x: run.hole.x + 1, y: run.hole.y + 5 })] : [];
  const fake = spec.fakePath ?? (spec.reverse ? runDefOf(config, call.runId)?.backPath.slice(0, 1).map((p) => ({ ...p, x: -p.x })) : undefined);
  return [
    ...(back && fake ? [{ id: back.id, points: [back.pos, ...fake.map(at)] }] : []),
    { id: who.id, points: [who.pos, ...spec.path.map(at), ...end] },
  ];
}
