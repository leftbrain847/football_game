/**
 * Next gameplay, lane MQ: the quarterback's legs (`config.next.mq`). The engine's own passer escapes through a lane with
 * his eyes up, goes or throws at the line, and as a runner slides or steps out rather than take a hit he doesn't need.
 * A person's passer keeps his controls: he only steps up faster, and his slide is safe once he is down.
 * One seeded side draw a play (the play's own rolls are untouched). Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { distance, type Vec } from '../../math/vec';
import { diskParams } from '../diskParams';
import { activeMove, startMove, threatOf } from '../moves';
import { scrambleNow } from '../qbTick';
import { ratingDelta } from '../ratings';
import { diskOf, holder, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { throwAway } from '../throwBall';
import { engagementOf } from '../trenches';

/** The passer's legs this play (`PlayState.mq`; absent until he first looks to run). */
export interface MqState {
  /** He is a man to run this play (the one draw). */
  runs: boolean;
  /** The lane he is in: the x he makes for at the line; null = none yet. */
  lane: number | null;
  /** When he started holding at the line, eyes up. */
  holdMs: number | null;
}

const free = (state: PlayState, d: Stone): boolean =>
  d.side === 'defense' && !d.dormant && !d.block && !engagementOf(state.line, d.id) && !(d.stunUntilMs !== null && d.stunUntilMs > state.timeMs);

/** Where the lane at `x` crosses: `lanes.pastYds` past the line. */
const mouthOf = (state: PlayState, x: number, config: ResolvedConfig): Vec => ({ x, y: state.losY + config.next.mq.escape.lanes.pastYds });

/** The unit vector from `a` to `b` (straight upfield when they meet). */
function toward(a: Vec, b: Vec): Vec {
  const x = b.x - a.x, y = b.y - a.y, l = det.hypot(x, y);
  return l > 1e-9 ? { x: x / l, y: y / l } : { x: 0, y: 1 };
}

/** A seeded draw (0..1) that leaves the play's own rolls alone. */
function draw(state: PlayState, id: string): number {
  let h = 0x3c6ef372;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return nextFloat(nextFloat((state.rng ^ h) >>> 0).state ^ 0x9e3779b9).value;
}

/** The chance this passer runs when it breaks down (`escape.chance`). */
export function legsChance(qb: Stone, config: ResolvedConfig): number {
  const c = config.next.mq.escape.chance, r = config.ratings;
  const p = c.base + c.perSpeed * ratingDelta(qb, 'speed', r) + c.perElusiveness * ratingDelta(qb, 'elusiveness', r) + c.perAwareness * ratingDelta(qb, 'awareness', r);
  return Math.max(c.min, Math.min(c.max, p));
}

/**
 * How open the lane to `x` is: the least time, in seconds, by which he beats a free man to any spot on it. Shut
 * (`-Infinity`) if a blocked man or a blocker stands on it, or it runs out of the field.
 */
export function laneMargin(state: PlayState, qb: Stone, x: number, config: ResolvedConfig): number {
  const E = config.next.mq.escape, L = E.lanes, mouth = mouthOf(state, x, config), u = toward(qb.pos, mouth), look = distance(qb.pos, mouth);
  const speed = diskParams(config, qb).maxSpeed * E.speedShare, mine = diskParams(config, qb).radiusYds;
  if (x < mine || x > config.sport.field.widthYds - mine) return Number.NEGATIVE_INFINITY;
  let margin = Number.POSITIVE_INFINITY;
  for (const d of state.disks) {
    if (d.id === qb.id) continue;
    if (d.side === 'defense' && free(state, d)) {
      const v = diskParams(config, d).maxSpeed, late = state.line?.rushers.includes(d.id) || d.id === state.mqAnswer?.spyId ? 0 : L.coverS;
      for (let at = L.stepYds; at <= look; at += L.stepYds) {
        const spot = { x: qb.pos.x + u.x * at, y: qb.pos.y + u.y * at };
        margin = Math.min(margin, late + distance(d.pos, spot) / v - at / speed);
      }
      continue;
    }
    // A body in the way: how far off the line he stands, if he is ahead on it.
    const ox = d.pos.x - qb.pos.x, oy = d.pos.y - qb.pos.y, along = ox * u.x + oy * u.y;
    if (along > 0 && along < look && (d.side === 'defense' || engagementOf(state.line, d.id)) && Math.abs(ox * u.y - oy * u.x) < L.bodyYds) return Number.NEGATIVE_INFINITY;
  }
  return margin;
}

/** The lane he'd take now, or null when none is open. */
export function escapeLane(state: PlayState, qb: Stone, config: ResolvedConfig): number | null {
  const L = config.next.mq.escape.lanes, was = state.mq?.lane ?? null;
  let pick: number | null = null, best = L.marginS;
  for (const off of L.xs) {
    const x = state.spotX + off;
    const score = laneMargin(state, qb, x, config) - L.perYdS * Math.abs(x - qb.pos.x) + (x === was ? L.keepS : 0);
    if (score > best) { best = score; pick = x; }
  }
  return pick;
}

/** He tucks it and runs his lane out before he looks for daylight. */
export function tuck(state: PlayState, qb: Stone): PlayState {
  const s = scrambleNow(state, qb), lane = state.mq?.lane ?? null;
  return s.yac && lane !== null ? { ...s, yac: { ...s.yac, lane: { x: lane, untilY: state.losY } } } : s;
}

/** He stops to throw. */
const setFeet = (state: PlayState): PlayState => (state.qb.move && (state.qb.move.x !== 0 || state.qb.move.y !== 0) ? { ...state, qb: { ...state.qb, move: { x: 0, y: 0 } } } : state);

/** The engine's own passer, before he decides on a throw this tick. */
function escapeTick(state: PlayState, qb: Stone, config: ResolvedConfig): PlayState {
  const E = config.next.mq.escape;
  const elapsed = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  if (elapsed < E.afterMs) return state;
  let s = state;
  if (!s.mq) {
    const hot = s.disks.some((d) => free(s, d) && s.line?.rushers.includes(d.id) && distance(d.pos, qb.pos) <= E.heatYds);
    const done = elapsed >= E.idleMs && s.qb.read >= s.qb.progression.length;
    const given = (): boolean => elapsed >= E.takeMs && s.qb.read >= E.takeReads && E.lanes.xs.some((off) => laneMargin(s, qb, s.spotX + off, config) >= E.takeMarginS);
    if (!hot && !done && !given()) return s;
    s = { ...s, mq: { runs: draw(s, qb.id) < legsChance(qb, config), lane: null, holdMs: null } };
  }
  const mq = s.mq!;
  if (!mq.runs) return s;
  // Shut: he runs on only from a man on his heels, else he sets his feet and is a passer again.
  const chased = (): boolean => s.disks.some((d) => free(s, d) && distance(d.pos, qb.pos) <= E.heatYds);
  const lane = escapeLane(s, qb, config) ?? (mq.lane !== null && chased() ? mq.lane : null);
  if (lane === null) return mq.lane === null ? s : setFeet({ ...s, mq: { ...mq, lane: null, holdMs: null } });
  const move = toward(qb.pos, mouthOf(s, lane, config));
  const go = (m: Vec, next: MqState): PlayState => ({ ...s, mq: next, qb: { ...s.qb, move: m } });
  if (s.losY - qb.pos.y > E.line.atYds) return go(move, { ...mq, lane });
  // At the line: go, or make the man who came up pay for it.
  const spot = { x: qb.pos.x + move.x * E.line.pastYds, y: s.losY + E.line.pastYds };
  const mine = distance(qb.pos, spot) / diskParams(config, qb).maxSpeed + E.line.goS;
  const met = s.disks.some((d) => free(s, d) && distance(d.pos, spot) / diskParams(config, d).maxSpeed < mine);
  const since = mq.holdMs ?? s.timeMs;
  if (met && s.timeMs - since < E.line.holdMs) return go({ x: (move.x < 0 ? -1 : 1) * E.line.holdShare, y: 0 }, { ...mq, lane, holdMs: since });
  if (met && Math.abs(qb.pos.x - s.spotX) > config.qb.pocket.boxYds) return throwAway({ ...s, mq: { ...mq, lane, holdMs: since } }, config);
  return tuck({ ...s, mq: { ...mq, lane } }, qb);
}

/** Hook for the passer's decision: he would throw it away, but he is a man to run and his lane is still open, so he tucks it. */
export const tucks = (state: PlayState, qb: Stone, config: ResolvedConfig): boolean => config.qb.policy !== 'player' && !state.yac && !!state.mq?.runs && escapeLane(state, qb, config) !== null;

/** The engine's own quarterback running with it, or null. Never one a person steers (`yac.carrier.control: 'player'`). */
function ownRunner(state: PlayState, config: ResolvedConfig): Stone | null {
  if (!state.yac || state.yac.kind !== 'run' || config.yac.carrier.control === 'player') return null;
  const c = diskOf(state.disks, state.yac.carrierId);
  return c && c.role === 'QB' && c.pos.y > state.losY ? c : null;
}

/** He needs these yards more than he needs his health. */
export function fights(state: PlayState, c: Stone, config: ResolvedConfig): boolean {
  const R = config.next.mq.runner, sit = state.situation;
  const sticks = state.losY + sit.distance - c.pos.y, goal = state.losY + sit.yardsToGoal - c.pos.y;
  if (goal <= R.fightGoalYds || (state.call.type === 'run' && c.pos.y < state.losY + R.designedYds)) return true;
  return sticks > 0 && (sit.down >= 4 || sticks <= R.fightSticksYds);
}

function slideTick(state: PlayState, c: Stone, config: ResolvedConfig): PlayState {
  const R = config.next.mq.runner;
  if (activeMove(state)?.kind === 'slide' || fights(state, c, config)) return state;
  const t = threatOf(state, config);
  return t && (t.contactMs <= R.slideMs || t.distYds <= R.slideYds) ? startMove(state, 'slide', undefined, config) : state;
}

/** Hook for step: the quarterback's legs, before the carrier's moves and the passer's decision. */
export function legsTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (state.phase !== 'live') return state;
  const runner = ownRunner(state, config);
  if (runner) return slideTick(state, runner, config);
  const qb = holder(state);
  if (!qb || state.yac || state.call.type !== 'pass' || config.qb.policy === 'player') return state;
  if (state.qb.windup) return state.mq && state.mq.lane !== null ? setFeet(state) : state;
  return escapeTick(state, qb, config);
}

/** Hook for the pocket's speed: his share of his top speed on the way out, or null for the pocket's own. */
export function legsSpeedShare(state: PlayState, config: ResolvedConfig): number | null {
  const E = config.next.mq.escape;
  if (config.qb.policy === 'player') return state.qb.move && state.qb.move.y >= E.personUpY ? E.personUpShare : null;
  return state.mq?.runs && state.mq.lane !== null ? E.speedShare : null;
}

/** Hook for moveDisks: he heads for the sideline when it is near and the hit is coming; null = he runs as he would. */
export function sidelineCommand(state: PlayState, config: ResolvedConfig): { id: string; cmd: SteerCommand } | null {
  const c = ownRunner(state, config);
  if (!c || fights(state, c, config)) return null;
  const R = config.next.mq.runner, width = config.sport.field.widthYds;
  const right = c.pos.x > width / 2, room = right ? width - c.pos.x : c.pos.x;
  if (room > R.sidelineYds || !state.disks.some((d) => free(state, d) && distance(d.pos, c.pos) <= R.sidelineThreatYds)) return null;
  return { id: c.id, cmd: { type: 'seek', point: { x: right ? width : 0, y: c.pos.y + R.sidelineUpYds }, speed: diskParams(config, c).maxSpeed, arrive: false } };
}

/** The quarterback is in a slide (not `activeMove`: he is still down on the tick it runs out, before the play is blown dead). */
export function sliding(state: PlayState): boolean {
  const m = state.moves;
  return !!m && m.carrierId === state.yac?.carrierId && m.active?.kind === 'slide' && diskOf(state.disks, m.carrierId)?.role === 'QB';
}

/** Hook for the tackles (`yac`, and a person's dive in `human`): a quarterback already down in his slide can't be hit. */
export const slideSafe = (state: PlayState, config: ResolvedConfig): boolean =>
  sliding(state) && state.timeMs - state.moves!.active!.startMs >= config.next.mq.runner.safeAfterMs;
