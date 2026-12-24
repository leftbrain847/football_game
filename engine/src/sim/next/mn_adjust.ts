import type { ResolvedConfig } from '../../config/game';
import type { NextMnAdjustConfig } from '../../config/next/mn_adjust';
import * as det from '../../math/det';
import { clamp, distance, length, type Vec } from '../../math/vec';
import { diskParams } from '../diskParams';
import { dutiesOf } from '../duties';
import { fieldLength } from '../field';
import { isSteering } from '../human';
import { ratingDelta } from '../ratings';
import { compareIds, holder, isActiveDefender, isReceiver, type AbsWaypoint, type ActivePath, type PathAdjust, type PlayState, type Stone } from '../state';

/**
 * Receivers who adjust (`next.mn.adjust`). Each live tick while the passer still holds the ball: a receiver whose moment
 * has come gets a new path of his own, then runs it untouched, so everyone who projects him (the catch dots, a tap, the
 * engine's QB) stays exact between decisions. What he did is kept on the path (`ActivePath.adjust`), when the passer left
 * the pocket on the state (`PlayState.scrambleDrill`); neither key exists with the feature off. No rolls: his ratings
 * decide how quickly and how well. Everything is in field coordinates, so a flipped play needs nothing more.
 */
export function adjustRoutesTick(state: PlayState, config: ResolvedConfig): PlayState {
  const qb = holder(state);
  // Not on a run, nor once the ball is out, being thrown (the aim is set) or carried.
  if (state.call.type !== 'pass' || state.yac || state.qb.windup || !qb) return state;
  const A = config.next.mn.adjust;
  const drill = A.scramble.enabled ? drillOf(state, qb, config) : undefined;
  const defenders = state.disks.filter(isActiveDefender);
  let disks = state.disks;
  for (const d of state.disks) {
    if (!onRoute(d, state)) continue;
    const path = drill && state.timeMs >= drill.sinceMs + reactOf(A.scramble.reactMs, d, config)
      ? scramblePath(d, drill, qb, disks, defenders, state, config)
      : readPath(d, defenders, state, config);
    if (path !== d.path) disks = disks.map((x) => (x.id === d.id ? { ...x, path } : x));
  }
  if (disks === state.disks && drill === state.scrambleDrill) return state;
  const next: PlayState = { ...state, disks };
  if (drill) next.scrambleDrill = drill;
  return next;
}

/** A receiver out on a route past the line (not a blocker, nor a man waiting on a screen behind it), off the line of scrimmage already. */
function onRoute(d: Stone, state: PlayState): d is Stone & { path: ActivePath } {
  if (!isReceiver(d) || d.path?.kind !== 'route' || d.block || (d.path.holdUntilMs !== undefined && state.timeMs < d.path.holdUntilMs)) return false;
  const last = d.path.waypoints[d.path.waypoints.length - 1];
  return !!last && last.y > state.losY;
}

/** A time shortened by his awareness (`perAwareness`), lengthened without it. */
const reactOf = (ms: number, d: Stone, config: ResolvedConfig): number => ms * (1 - config.next.mn.adjust.perAwareness * ratingDelta(d, 'awareness', config.ratings));

/** His new path: past his own first break (kept, so a QB's read of him opens when it would have; one that ends in a stop stays open), on to `to`. */
function pathTo(d: Stone & { path: ActivePath }, to: AbsWaypoint, end: ActivePath['end'], adjust: PathAdjust): ActivePath {
  return { ...d.path, waypoints: [d.path.waypoints[0] ?? to, to], index: 1, end, adjust };
}

/** Kept off the edges, and past the line of scrimmage (nobody who crossed it can go back). */
function inField(p: Vec, minDepth: number, state: PlayState, config: ResolvedConfig): Vec {
  const e = config.next.mn.adjust.scramble.edgeYds;
  return { x: clamp(p.x, e, config.sport.field.widthYds - e), y: clamp(p.y, state.losY + minDepth, fieldLength(config.sport) - e) };
}

const roomAt = (p: Vec, defenders: readonly Stone[]): number => defenders.reduce((m, o) => Math.min(m, distance(o.pos, p)), Number.POSITIVE_INFINITY);

// ---------------------------------------------------------------- the scramble drill

/**
 * The drill in force: since when, and which way the passer is going (−1 left, +1 right). It starts when he is out of the
 * tackle box (on a called boot, only once he has been done with it `bootGraceMs`), or still in it under pressure after `lateMs`.
 */
function drillOf(state: PlayState, qb: Stone, config: ResolvedConfig): PlayState['scrambleDrill'] {
  const S = config.next.mn.adjust.scramble;
  const off = qb.pos.x - state.spotX;
  const was = state.scrambleDrill;
  const dir: -1 | 1 = Math.abs(qb.vel.x) >= S.dirYdsPerS ? (qb.vel.x < 0 ? -1 : 1) : was ? was.dir : off < 0 ? -1 : 1;
  if (was) return dir === was.dir ? was : { ...was, dir };
  const elapsed = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  const out = Math.abs(off) > (config.qb.pressure.tackleBoxYds ?? S.boxYds);
  // Under his called drop or boot (nobody is moving him): still the play as drawn until he has stood at the end of it.
  const path = qb.path;
  const designed = !state.qb.move && !!path && (path.index < path.waypoints.length || length(qb.vel) > config.sim.restSpeedEpsilon);
  const late = elapsed >= S.lateMs && state.qb.pressuredSinceMs !== null;
  if (late || (out && state.qb.move)) return { sinceMs: state.timeMs, dir };
  if (out && !designed) return { sinceMs: state.timeMs + S.bootGraceMs, dir };
  return undefined;
}

/** His path in the drill: the old one until it is time to look again, then the best of his spots clear of his teammates'. */
function scramblePath(d: Stone & { path: ActivePath }, drill: NonNullable<PlayState['scrambleDrill']>, qb: Stone, disks: readonly Stone[], defenders: readonly Stone[], state: PlayState, config: ResolvedConfig): ActivePath {
  const S = config.next.mn.adjust.scramble;
  const was = d.path.adjust?.kind === 'scramble' ? d.path.adjust : undefined;
  if (was) {
    const wait = was.dir === drill.dir ? S.againMs : reactOf(S.reactMs, d, config);
    if (state.timeMs - was.atMs < wait) return d.path;
  }
  // Where the others are headed: a man already in the drill to his spot, anyone else where he is.
  const others = disks.filter((o) => o.id !== d.id && onRoute(o, state)).map((o) => (o.path?.adjust?.kind === 'scramble' ? o.path.waypoints[o.path.waypoints.length - 1]! : o.pos));
  let best: { to: Vec; score: number } | null = null;
  for (const want of spotsFor(d, drill.dir, qb, disks, defenders, state, config)) {
    for (const dy of S.depthTriesYds) {
      const to = inField({ x: want.x, y: want.y + dy }, Math.min(S.minDepthYds, S.shortDepthYds), state, config);
      const crowd = others.reduce((m, p) => Math.min(m, distance(p, to)), S.spacingYds);
      // Never into a teammate: a yard short of the spacing costs more than any room gained.
      const score = Math.min(S.roomYds, roomAt(to, defenders)) - S.perRunYd * distance(d.pos, to) - S.roomYds * (S.spacingYds - crowd);
      if (!best || score > best.score) best = { to, score };
    }
  }
  if (!best) return d.path;
  const adjust: PathAdjust = { kind: 'scramble', atMs: state.timeMs, dir: drill.dir };
  const goal = was ? d.path.waypoints[d.path.waypoints.length - 1] : undefined;
  if (goal && distance(goal, best.to) <= S.sameYds) return { ...d.path, adjust };
  return pathTo(d, { ...best.to, speed: 1, breakAtMs: null }, 'stop', adjust);
}

/** The spots his job in the drill allows, by where he is: deep man, short man, the passer's sideline, or across the field. */
function spotsFor(d: Stone, dir: -1 | 1, qb: Stone, disks: readonly Stone[], defenders: readonly Stone[], state: PlayState, config: ResolvedConfig): Vec[] {
  const S = config.next.mn.adjust.scramble;
  const depth = d.pos.y - state.losY;
  const ahead = (x: number): number => dir * (x - qb.pos.x);
  const side = dir < 0 ? 0 : config.sport.field.widthYds;
  const near = ahead(d.pos.x) >= -S.nearSideYds;
  if (near && depth >= S.deepYds && !disks.some((o) => o.id !== d.id && onRoute(o, state) && ahead(o.pos.x) >= -S.nearSideYds && o.pos.y > d.pos.y)) {
    const capped = defenders.some((o) => o.pos.y >= d.pos.y && distance(o.pos, d.pos) <= S.topYds);
    return [{ x: d.pos.x + dir * (S.leadYds / 2), y: d.pos.y + (capped ? -S.backYds : S.goYds) }];
  }
  if (depth <= S.shortYds && Math.abs(d.pos.x - qb.pos.x) <= S.crossYds) return [S.leadYds, S.leadYds * 2, 0].map((x) => ({ x: qb.pos.x + dir * x, y: state.losY + S.shortDepthYds }));
  if (near && Math.abs(side - d.pos.x) <= S.sidelineYds) {
    const y = Math.max(state.losY + S.minDepthYds, d.pos.y - S.comeYds);
    return [{ x: side, y }, { x: d.pos.x, y }];
  }
  // Across: toward the passer's side at a depth of his own, coming back toward him from deep (never past where he's heading for).
  const toGo = Math.max(0, S.leadYds - ahead(d.pos.x));
  const step = Math.min(S.crossYds, near ? S.leadYds : toGo);
  return [step, step / 2].map((x) => ({ x: d.pos.x + dir * x, y: Math.max(d.pos.y - (depth >= S.deepYds ? S.backYds : 0), state.losY + S.minDepthYds) }));
}

/** A coach's job for him (`defense.duties`: cover this area), or a person steering him: he stays out of the plaster. */
const keepsJob = (d: Stone, state: PlayState, config: ResolvedConfig): boolean => dutiesOf(state.disks, [d], config).has(d.id) || (d.id === state.human?.id && isSteering(state, config));

/**
 * The defense's answer (`plaster`): zone defender id → the receiver he takes once the drill is on. Nearest pairs first
 * (then by id), one each; `null` while there is no drill, or the feature is off. Until the ball is out: then he breaks on it as he does.
 */
export function plasterOn(state: PlayState, config: ResolvedConfig): Map<string, Stone> | null {
  const drill = state.scrambleDrill, P = config.next.mn.adjust.plaster, given = state.defense.assignments;
  if (!drill || !P.enabled || !given || state.yac || state.ball.status !== 'held') return null;
  const manned = new Set(Object.values(given).flatMap((a) => (a.type === 'man' ? [a.targetId] : [])));
  const free = state.disks.filter((r) => onRoute(r, state) && !manned.has(r.id));
  const pairs: { d: Stone; r: Stone; gap: number }[] = [];
  for (const d of state.disks) {
    if (!isActiveDefender(d) || given[d.id]?.type !== 'zone' || keepsJob(d, state, config) || state.timeMs < drill.sinceMs + reactOf(P.reactMs, d, config)) continue;
    for (const r of free) {
      const gap = distance(d.pos, r.pos);
      if (gap <= P.rangeYds) pairs.push({ d, r, gap });
    }
  }
  pairs.sort((a, b) => a.gap - b.gap || compareIds(a.d.id, b.d.id) || compareIds(a.r.id, b.r.id));
  const out = new Map<string, Stone>(), taken = new Set<string>();
  for (const p of pairs) {
    if (out.has(p.d.id) || taken.has(p.r.id)) continue;
    out.set(p.d.id, p.r);
    taken.add(p.r.id);
  }
  return out;
}

/**
 * A throw during the drill: a zone defender within `rangeYds` of where it comes down goes to it once he has seen it
 * (`observed`: the ball as he sees it), further than he would leave his spot for on schedule. Null = his usual break.
 */
export function plasterBall(d: Stone, observed: PlayState['ball'], state: PlayState, config: ResolvedConfig): Vec | null {
  const P = config.next.mn.adjust.plaster, drill = state.scrambleDrill;
  if (!P.enabled || !drill || state.yac || observed.status !== 'inFlight' || observed.lateral || keepsJob(d, state, config) || state.defense.assignments?.[d.id]?.type !== 'zone') return null;
  return observed.launchMs >= drill.sinceMs && distance(d.pos, observed.to) <= P.rangeYds ? observed.to : null;
}

/** How far on top of his man a plastering defender plays. */
export const plasterCushion = (deep: boolean, config: ResolvedConfig): number => (deep ? config.next.mn.adjust.plaster.deepCushionYds : config.next.mn.adjust.plaster.cushionYds);

// ---------------------------------------------------------------- man or zone, after his break

/** The defender running with him (`man`), nearest first: null = nobody (zone, or he's lost him). */
export function manOn(d: Stone, defenders: readonly Stone[], A: NextMnAdjustConfig): Stone | null {
  const v = length(d.vel);
  if (v === 0) return null;
  let best: { o: Stone; gap: number } | null = null;
  for (const o of defenders) {
    const gap = distance(o.pos, d.pos), w = length(o.vel);
    if (gap > A.man.yds || w < A.man.speedShare * v || (o.vel.x * d.vel.x + o.vel.y * d.vel.y) < A.man.cos * v * w) continue;
    if (!best || gap < best.gap) best = { o, gap };
  }
  return best?.o ?? null;
}

/** Past his break: he notes the time, reads man or zone, and then once bends away from a man or sits in the hole. */
function readPath(d: Stone & { path: ActivePath }, defenders: readonly Stone[], state: PlayState, config: ResolvedConfig): ActivePath {
  const A = config.next.mn.adjust, path = d.path;
  if (path.waypoints.length < 2 || path.index < 1) return path;
  if (!path.adjust) return { ...path, adjust: { kind: 'read', atMs: state.timeMs } };
  if (path.adjust.kind !== 'read' || state.timeMs - path.adjust.atMs < reactOf(A.readMs, d, config)) return path;
  if (path.end === 'stop') return path.index >= path.waypoints.length && A.sit.enabled ? driftPath(d, defenders, state, config) : path;
  if (path.index < path.waypoints.length - 1) return path;
  const man = manOn(d, defenders, A);
  if (man) return A.away.enabled ? awayPath(d, man, state, config) : path;
  return A.sit.enabled ? sitPath(d, defenders, state, config) : path;
}

/** Man: his way turned a few degrees from the side the defender is on. */
function awayPath(d: Stone & { path: ActivePath }, man: Stone, state: PlayState, config: ResolvedConfig): ActivePath {
  const A = config.next.mn.adjust, W = A.away;
  const v = length(d.vel);
  if (Math.abs(d.vel.x) < W.acrossShare * v) return d.path;
  const u = { x: d.vel.x / v, y: d.vel.y / v };
  // Which side of his way the defender is on (+ = to his left).
  const left = u.x * (man.pos.y - d.pos.y) - u.y * (man.pos.x - d.pos.x);
  if (Math.abs(left) < W.squareYds) return d.path;
  const deg = Math.min(W.maxBendDeg, W.bendDeg * Math.max(0, 1 + A.perRouteRunning * ratingDelta(d, 'routeRunning', config.ratings)));
  const a = ((left > 0 ? -1 : 1) * deg * Math.PI) / 180;
  const cos = det.cos(a), sin = det.sin(a);
  const raw = { x: d.pos.x + (u.x * cos - u.y * sin) * W.runYds, y: d.pos.y + (u.x * sin + u.y * cos) * W.runYds };
  // Out of grass that way (the sideline, the end line, back at the line of scrimmage): he runs what he was running.
  const to = inField(raw, W.minDepthYds, state, config);
  if (to.y !== raw.y || (to.x !== raw.x && Math.abs(to.x - d.pos.x) < W.runYds / 2)) return d.path;
  return pathTo(d, { ...raw, x: to.x, speed: 1, breakAtMs: null }, 'continue', { kind: 'away', atMs: state.timeMs });
}

/** Zone, running across: he pulls up in the middle of the hole between the man he has left behind and the next one. */
function sitPath(d: Stone & { path: ActivePath }, defenders: readonly Stone[], state: PlayState, config: ResolvedConfig): ActivePath {
  const A = config.next.mn.adjust, S = A.sit;
  const v = length(d.vel);
  if (v === 0 || Math.abs(d.vel.x) < S.acrossShare * v || d.vel.x * (d.home.x - state.spotX) >= 0) return d.path;
  const u = { x: d.vel.x / v, y: d.vel.y / v };
  let next = Number.POSITIVE_INFINITY, last = Number.NEGATIVE_INFINITY;
  for (const o of defenders) {
    const dx = o.pos.x - d.pos.x, dy = o.pos.y - d.pos.y;
    // Someone is chasing him: he has a step on a man, not a hole in a zone.
    if (det.hypot(dx, dy) <= S.chaseYds && u.x * o.vel.x + u.y * o.vel.y >= v / 2) return d.path;
    if (Math.abs(u.x * dy - u.y * dx) > S.wideYds) continue;
    const on = u.x * dx + u.y * dy;
    if (on > 0 && on <= S.aheadYds) next = Math.min(next, on);
    else if (on <= 0 && on >= -S.aheadYds) last = Math.max(last, on);
  }
  if (next === Number.POSITIVE_INFINITY) return d.path;
  if (last !== Number.NEGATIVE_INFINITY && next - last < S.minHoleYds) return d.path;
  const mid = last === Number.NEGATIVE_INFINITY ? next - S.shortOfYds : (next + last) / 2;
  const a = diskParams(config, d).accel;
  const brake = (v * v) / (2 * a);
  // Not there yet. A heady receiver starts to pull up in time; one who isn't runs a little past it.
  if (mid > brake + v * (config.sim.tickMs / 1000)) return d.path;
  const late = (S.lateYds * (1 - ratingDelta(d, 'awareness', config.ratings))) / 2;
  const at = Math.max(mid, brake) + late;
  if (at > next - S.shortOfYds / 2) return d.path;
  const to = inField({ x: d.pos.x + u.x * at, y: d.pos.y + u.y * at }, A.away.minDepthYds, state, config);
  return pathTo(d, { ...to, speed: 1, breakAtMs: null }, 'stop', { kind: 'sit', atMs: state.timeMs });
}

/** Zone, already settled (a hitch, a curl, a comeback): a short slide to the middle of the hole either side of him. */
function driftPath(d: Stone & { path: ActivePath }, defenders: readonly Stone[], state: PlayState, config: ResolvedConfig): ActivePath {
  const A = config.next.mn.adjust, S = A.sit;
  let left = Number.NEGATIVE_INFINITY, right = Number.POSITIVE_INFINITY;
  for (const o of defenders) {
    if (Math.abs(o.pos.y - d.pos.y) > S.wideYds) continue;
    // A man on top of him: he has to win where he is.
    if (distance(o.pos, d.pos) < S.shortOfYds / 2) return d.path;
    const dx = o.pos.x - d.pos.x;
    if (Math.abs(dx) > S.aheadYds) continue;
    if (dx < 0) left = Math.max(left, dx);
    else right = Math.min(right, dx);
  }
  if (left === Number.NEGATIVE_INFINITY || right === Number.POSITIVE_INFINITY || right - left < S.minHoleYds) return d.path;
  const by = clamp((left + right) / 2, -S.driftMaxYds, S.driftMaxYds);
  if (Math.abs(by) < S.driftMinYds) return d.path;
  const to = inField({ x: d.pos.x + by, y: d.pos.y }, A.away.minDepthYds, state, config);
  return pathTo(d, { ...to, speed: S.driftSpeed, breakAtMs: null }, 'stop', { kind: 'sit', atMs: state.timeMs });
}
