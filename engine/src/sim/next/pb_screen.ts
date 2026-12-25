/**
 * Screens (lane PB: `config/next/pb.ts`): a pass caught behind the line with blockers already on their way. The
 * target runs his own path instead of a library route, the receivers with no route block the men off the line, and
 * after `releaseMs` the named linemen let their men go and get out in front; from the catch they block downfield as
 * receivers do. Everything here is skipped unless the called play is a screen.
 */
import type { ResolvedConfig } from '../../config/game';
import type { PbScreenSpec } from '../../config/next/pb';
import type { ReceiverSlot } from '../../config/plays';
import { distance, type Vec } from '../../math/vec';
import { diskParams } from '../diskParams';
import { compareIds, diskOf, engagedIn, holder, isReceiver, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { pbEntries } from './pb_option';
import { pointsPath } from './pb_wide';

/** A screen's progress (`PlayState.screen`; absent on every other play). */
export interface ScreenState {
  targetId: string;
  /** The side it goes to. */
  dir: 1 | -1;
  /** The linemen who get out, the outside man first. */
  linemen: string[];
  /** They have let go of their men. */
  out: boolean;
}

export function screenOf(state: Pick<PlayState, 'playId' | 'call'>, config: ResolvedConfig): PbScreenSpec | undefined {
  return state.playId === null || state.call.type !== 'pass' ? undefined : pbEntries(config).find((e) => e.id === state.playId)?.screen;
}

const targetOf = (slots: Record<string, ReceiverSlot>, spec: PbScreenSpec): string | undefined => Object.entries(slots).find(([, s]) => s === spec.target)?.[0];
const sideOf = (state: Pick<PlayState, 'spotX'>, spec: PbScreenSpec, target: Stone, strong: 1 | -1): 1 | -1 =>
  spec.side === 'own' ? (target.pos.x < state.spotX ? -1 : 1) : spec.side === 'strong' ? strong : strong === 1 ? -1 : 1;
/** The target's points: from his own spot (x outward) or from the ball. */
const pointsOf = (state: Pick<PlayState, 'spotX' | 'losY'>, spec: PbScreenSpec, target: Stone, dir: 1 | -1) =>
  spec.from === 'man' ? spec.path.map((p) => ({ ...p, x: p.x + (target.pos.x - state.spotX) * dir, y: p.y + target.pos.y - state.losY })) : spec.path;

/** A screen's part of the call: who and which way, fixed when it is called (motion moves men between slots). */
export function screenCallOf(state: Pick<PlayState, 'disks' | 'spotX'>, spec: PbScreenSpec | undefined, slots: Record<string, ReceiverSlot>, strong: 1 | -1): { screen?: { targetId: string; dir: 1 | -1 } } {
  const target = spec && diskOf(state.disks, targetOf(slots, spec) ?? '');
  return spec && target ? { screen: { targetId: target.id, dir: sideOf(state, spec, target, strong) } } : {};
}

/** The called screen, its man and side; `null` for any other play, or once he has been given another route at the line. */
function calledScreen(state: Pick<PlayState, 'playId' | 'call' | 'disks'>, config: ResolvedConfig): { spec: PbScreenSpec; target: Stone; dir: 1 | -1 } | null {
  const spec = screenOf(state, config), sc = state.call.type === 'pass' ? state.call.screen : undefined;
  const target = sc && diskOf(state.disks, sc.targetId);
  return spec && sc && target && target.routeId === null ? { spec, target, dir: sc.dir } : null;
}

/** At the snap: the target's path and who will get out. */
export function snapScreen(state: PlayState, config: ResolvedConfig): PlayState {
  const called = calledScreen(state, config);
  if (!called) return state;
  const { spec, target, dir } = called;
  const line = state.disks.filter((d) => d.side === 'offense' && d.role === 'OL').sort((a, b) => (b.pos.x - a.pos.x) * dir || compareIds(a.id, b.id));
  const linemen = spec.linemen.flatMap((i) => (line[i] ? [line[i]!.id] : []));
  const path = pointsPath(pointsOf(state, spec, target, dir), target, dir, state, 'continue', config);
  return { ...state, disks: state.disks.map((d) => (d.id === target.id ? { ...d, path } : d)), screen: { targetId: target.id, dir, linemen, out: false } };
}

/** Each tick: the linemen's release, and an engine-run QB's throw once the screen is set. */
export function screenTick(state: PlayState, config: ResolvedConfig, throwTo: (s: PlayState, id: string, c: ResolvedConfig) => PlayState): PlayState {
  const sc = state.screen, spec = screenOf(state, config);
  if (!sc || !spec || state.phase !== 'live') return state;
  const t = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  let s = state;
  if (!sc.out && t >= spec.releaseMs) {
    const go = new Set(sc.linemen);
    const line = s.line && {
      ...s.line,
      assignments: Object.fromEntries(Object.entries(s.line.assignments).filter(([id]) => !go.has(id))),
      engagements: s.line.engagements.flatMap((e) => {
        const left = e.blockerIds.filter((id) => !go.has(id));
        return left.length === 0 ? [] : left.length === e.blockerIds.length ? [e] : [{ ...e, blockerIds: left }];
      }),
    };
    s = { ...s, line, disks: s.disks.map((d) => (go.has(d.id) ? { ...d, split: true as const } : d)), screen: { ...sc, out: true } };
  }
  // An engine-run QB doesn't throw it into a man standing on it: then he plays the snap out like any pass.
  const to = diskOf(s.disks, sc.targetId);
  const covered = !to || s.disks.some((d) => d.side === 'defense' && distance(d.pos, to.pos) <= config.next.pb.screen.coveredYds);
  if (config.qb.policy !== 'player' && !covered && t >= spec.throwMs && holder(s) && !s.yac && !s.qb.windup) return throwTo(s, sc.targetId, config);
  return s;
}

/** An engine-run QB on a screen looks at nobody else until it is time to throw it. */
export const setting = (state: PlayState, config: ResolvedConfig): boolean =>
  !!state.screen && config.qb.policy !== 'player' && state.timeMs - (state.snapTimeMs ?? state.timeMs) < (screenOf(state, config)?.throwMs ?? 0);

/**
 * Until the catch every blocker goes for a man: the defenders nearest the catch point first (not the rushers left
 * behind), each to the nearest blocker still free, who gets between him and the catch. A lineman with nobody to take
 * heads for his landmark.
 */
export function screenCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> | null {
  const sc = state.screen, spec = screenOf(state, config);
  if (!sc || !spec || state.phase !== 'live' || state.yac) return null;
  const C = config.next.pb.screen;
  const target = diskOf(state.disks, sc.targetId);
  const spot = target?.path?.waypoints[target.path.waypoints.length - 1] ?? target?.pos;
  if (!spot) return null;
  const out: Record<string, SteerCommand> = {};
  const free = new Map<string, Stone>();
  for (const d of state.disks) if (sc.out && sc.linemen.includes(d.id)) free.set(d.id, d);
  for (const d of state.disks) if (isReceiver(d) && d.role !== 'RB' && !d.path && d.id !== sc.targetId) free.set(d.id, d);
  const men = state.disks
    .filter((d) => d.side === 'defense' && d.role !== 'DL' && !engagedIn(state.line, d.id) && distance(d.pos, spot) <= C.reachYds)
    .sort((a, b) => distance(a.pos, spot) - distance(b.pos, spot) || compareIds(a.id, b.id));
  for (const m of men) {
    let pick: Stone | null = null;
    for (const b of free.values()) if (!pick || distance(b.pos, m.pos) < distance(pick.pos, m.pos)) pick = b;
    if (!pick) break;
    free.delete(pick.id);
    const gap = distance(m.pos, spot) || 1;
    const k = Math.min(C.blockGapYds, gap) / gap;
    out[pick.id] = { type: 'seek', point: { x: m.pos.x + (spot.x - m.pos.x) * k, y: m.pos.y + (spot.y - m.pos.y) * k }, speed: diskParams(config, pick).maxSpeed, arrive: true };
  }
  sc.linemen.forEach((id, i) => {
    const d = free.get(id);
    if (d) out[id] = { type: 'seek', point: { x: state.spotX + sc.dir * (spec.leadX - i * C.gapYds), y: state.losY + spec.leadY }, speed: diskParams(config, d).maxSpeed, arrive: true };
  });
  return out;
}

/** The target's path as lined up, for the cards and the turf. */
export function screenLines(state: PlayState, config: ResolvedConfig): { id: string; points: Vec[] }[] {
  const called = calledScreen(state, config);
  if (!called) return [];
  const { spec, target, dir } = called;
  return [{ id: target.id, points: [target.pos, ...pointsOf(state, spec, target, dir).map((p) => ({ x: state.spotX + p.x * dir, y: state.losY + p.y }))] }];
}
