/**
 * Catch types (`config/next/ct.ts`): how the receiver goes for a pass. A person calls it while the ball is in the air
 * (`catchCall`); an engine-run receiver, or a person who says nothing, gets the automatic pick from who is near the ball
 * as it comes down. Seeded like every contest; it makes no rolls of its own. Off: `catchPlan` is null, no call is taken.
 */
import type { ResolvedConfig } from '../../config/game';
import type { CatchCall } from '../../config/next/ct';
import { distance, type Vec } from '../../math/vec';
import { trajectory } from '../advanceDisk';
import { diskParams } from '../diskParams';
import { goalLineY } from '../field';
import { diskOf, isReceiver, type PlayState, type Stone } from '../state';

/** His height against the man's, by their bodies (a role's neutral body when unknown), in inches. */
function tallerBy(a: Stone, b: Stone, config: ResolvedConfig): number {
  const inches = (d: Stone): number => d.body?.heightIn ?? config.body.neutral[d.role].heightIn;
  const m = config.next.ct.maxInches;
  return Math.max(-m, Math.min(m, inches(a) - inches(b)));
}

function nearestDefender(state: PlayState, at: Vec): { d: Stone; yds: number } | null {
  let best: { d: Stone; yds: number } | null = null;
  for (const d of state.disks) {
    if (d.side !== 'defense' || d.dormant) continue;
    const yds = distance(d.pos, at);
    if (!best || yds < best.yds) best = { d, yds };
  }
  return best;
}

/** The automatic pick for a ball coming down at `to`, from where everyone is now. */
export function autoCatchCall(state: PlayState, to: Vec, config: ResolvedConfig): CatchCall {
  const A = config.next.ct.auto;
  const yds = nearestDefender(state, to)?.yds ?? Infinity;
  if (yds <= A.contestYds) return to.y - state.losY >= A.highFromYds || to.y >= goalLineY(config.sport) ? 'high' : 'secure';
  return yds <= A.hitYds ? 'secure' : 'run';
}

/** How well he is placed against his man for a ball from `from` to `to`: 1 with the man behind him, −1 with the man in front (nearer the passer). */
export function bodyPosition(me: Vec, man: Vec, from: Vec, to: Vec, fullYds: number): number {
  const len = distance(from, to);
  if (len === 0) return 0;
  const ahead = ((man.x - me.x) * (to.x - from.x) + (man.y - me.y) * (to.y - from.y)) / len;
  return Math.max(-1, Math.min(1, ahead / fullYds));
}

/** The man the pass in the air is for (`catchFor`), else the one the throw named; '' with none up. */
export function receiverOf(state: PlayState): string {
  const ball = state.ball;
  if (ball.status !== 'inFlight') return '';
  return state.catchFor?.launchMs === ball.launchMs ? state.catchFor.id : ball.targetId;
}

/**
 * Once a pass, on the tick it goes up: whose route really meets it (`track.namedYds`). When that isn't the man the throw
 * named, he is named instead everywhere the name goes: the ball, this tick's `throw` event and the passer's decision, so the coach, the
 * stats and "Intended for" speak of him too. Mostly a throw to a spot; also a throw to a man that misses him by yards. No rolls.
 */
export function settleReceiver(state: PlayState, config: ResolvedConfig): PlayState {
  const ball = state.ball;
  if (!config.next.ct.enabled || config.resolution.winner === 'nearest' || ball.status !== 'inFlight' || ball.lateral || state.catchFor?.launchMs === ball.launchMs) return state;
  const ticks = Math.max(1, Math.ceil((ball.arriveMs - state.timeMs) / config.sim.tickMs));
  const missOf = (d: Stone): number => distance(trajectory(d, config, state.losY, state.timeMs).at(ticks).pos, ball.to);
  const named = diskOf(state.disks, ball.targetId);
  let best = named ? { id: named.id, yds: missOf(named) - config.next.ct.track.namedYds } : { id: ball.targetId, yds: Infinity };
  for (const d of state.disks) {
    if (d.id === ball.targetId || !isReceiver(d)) continue;
    const yds = missOf(d);
    if (yds < best.yds) best = { id: d.id, yds };
  }
  const settled: PlayState = { ...state, catchFor: { launchMs: ball.launchMs, id: best.id } };
  if (best.id === ball.targetId) return settled;
  const D = state.qb.decision;
  return {
    ...settled,
    ball: { ...ball, targetId: best.id },
    events: state.events.map((e) => (e.type === 'throw' && e.receiverId === ball.targetId ? { ...e, receiverId: best.id } : e)),
    qb: D?.type === 'throw' ? { ...state.qb, decision: { ...D, targetId: best.id } } : state.qb,
  };
}

export interface CatchPlan {
  receiverId: string;
  call: CatchCall;
  by: 'person' | 'auto';
}

/** Who goes for the pass in the air and how, as things stand now; `null` with the feature off, no pass up, or the nearest man simply taking it (`resolution.winner`). */
export function catchPlan(state: PlayState, config: ResolvedConfig): CatchPlan | null {
  const ball = state.ball;
  if (!config.next.ct.enabled || state.phase !== 'live' || ball.status !== 'inFlight' || ball.lateral || config.resolution.winner === 'nearest') return null;
  const mine = state.catchCall?.launchMs === ball.launchMs ? state.catchCall.call : null;
  return { receiverId: receiverOf(state), call: mine ?? autoCatchCall(state, ball.to, config), by: mine ? 'person' : 'auto' };
}

/** The person's call for the ball in the air; the last one in time stands. Ignored with no pass up, or too late. */
export function callCatch(state: PlayState, call: CatchCall, config: ResolvedConfig): PlayState {
  const ball = state.ball;
  if (!config.next.ct.enabled || !config.next.ct.calls[call] || ball.status !== 'inFlight' || ball.lateral) return state;
  if (ball.tip || ball.arriveMs - state.timeMs < config.next.ct.lateMs) return state;
  return { ...state, catchCall: { call, launchMs: ball.launchMs } };
}

/** What the plan does to the contest at `to`: the receiver's edge, and the ball's own. */
export function catchEdge(state: PlayState, plan: CatchPlan, to: Vec, config: ResolvedConfig): { id: string; bonus: number; reachScale: number; ground: number; contested: boolean } {
  const C = config.next.ct, spec = C.calls[plan.call];
  const me = diskOf(state.disks, plan.receiverId);
  const near = nearestDefender(state, to);
  const contested = !!near && near.yds <= Math.max(C.auto.contestYds, diskParams(config, near.d).catchRadiusYds);
  const height = contested && me ? spec.perInch * tallerBy(me, near.d, config) : 0;
  // A tip is anyone's: no call, no position, just whoever gets a hand to it.
  if (state.ball.status === 'inFlight' && state.ball.tip) return { id: plan.receiverId, bonus: 0, reachScale: 1, ground: 0, contested };
  const inside = contested && me && state.ball.status === 'inFlight' ? C.position.score * bodyPosition(me.pos, near.d.pos, state.ball.from, to, C.position.fullYds) : 0;
  const alone = contested && plan.by === 'auto' && plan.call === 'high' ? C.auto.highEdge : 0;
  // A ball he can't reach is no easier or harder for anyone else.
  const reachScale = spec.reachScale * C.track.reachScale;
  const reaches = !!me && distance(me.pos, to) <= Math.min(diskParams(config, me).catchRadiusYds, config.resolution.incompleteRadiusYds) * reachScale;
  return { id: plan.receiverId, bonus: (contested ? spec.contested : spec.open) + height + inside + alone, reachScale, ground: reaches ? spec.ground + C.track.ground : 0, contested };
}

/** Just caught by the planned receiver: he gathers himself as the call has it (his speed now, and his top speed for a while). */
export function gather(state: PlayState, plan: CatchPlan, config: ResolvedConfig): PlayState {
  const spec = config.next.ct.calls[plan.call];
  if (!state.yac || state.phase !== 'live' || state.yac.carrierId !== plan.receiverId || spec.speedShare >= 1) return state;
  return {
    ...state,
    disks: state.disks.map((d) => (d.id === plan.receiverId ? { ...d, vel: { x: d.vel.x * spec.speedShare, y: d.vel.y * spec.speedShare } } : d)),
    yac: { ...state.yac, gather: { factor: spec.speedShare, untilMs: state.timeMs + spec.gatherMs } },
  };
}
