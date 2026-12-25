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
import { diskOf, isReceiver, type PlayState, type SimEvent, type Stone } from '../state';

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
  // A screen is caught to be run behind blockers (`next/pb_screen.ts`): securing it with a rusher near loses the play.
  if (state.screen) return 'run';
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
  // (A loose ball hops "in flight" too, `next.bl`: that is nobody's pass.)
  if (!config.next.ct.enabled || config.resolution.winner === 'nearest' || ball.status !== 'inFlight' || ball.lateral || state.loose || state.catchFor?.launchMs === ball.launchMs) return state;
  const ticks = Math.max(1, Math.ceil((ball.arriveMs - state.timeMs) / config.sim.tickMs));
  const missOf = (d: Stone): number => distance(trajectory(d, config, state.losY, state.timeMs).at(ticks).pos, ball.to);
  const named = diskOf(state.disks, ball.targetId);
  // Placed (`next.qb.placement`): the passer said whom it is for.
  if (ball.place) return { ...state, catchFor: { launchMs: ball.launchMs, id: ball.targetId } };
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
  if (!config.next.ct.enabled || state.phase !== 'live' || ball.status !== 'inFlight' || ball.lateral || state.loose || config.resolution.winner === 'nearest') return null;
  const mine = state.catchCall?.launchMs === ball.launchMs ? state.catchCall.call : null;
  return { receiverId: receiverOf(state), call: mine ?? autoCatchCall(state, ball.to, config), by: mine ? 'person' : 'auto' };
}

/** Will he only just get to it (`meet.low`)? Never when he goes up. */
function goesDown(me: Stone, plan: CatchPlan, to: Vec, leftMs: number, config: ResolvedConfig): boolean {
  const short = distance(me.pos, to) - diskParams(config, me).maxSpeed * (Math.max(0, leftMs) / 1000);
  return plan.call !== 'high' && short >= config.next.ct.meet.lowFromYds;
}

/**
 * One tick of a pass in the air, for the drawing (`meet`): where its arc will end (bending toward the plan of the
 * moment, never jumping) and the tick each man puts his hands out. Only `catchDraw` and `handsOut` events: no rolls, nothing decided.
 */
export function drawCatch(state: PlayState, config: ResolvedConfig): PlayState {
  const plan = catchPlan(state, config), ball = state.ball;
  const me = plan && diskOf(state.disks, plan.receiverId);
  if (!plan || !me || ball.status !== 'inFlight') return state;
  const M = config.next.ct.meet, left = ball.arriveMs - state.timeMs;
  // A ball placed high or low (`next.qb.placement`) is taken there, unless he was told otherwise.
  const place = plan.by === 'auto' && !ball.tip ? ball.place?.height : undefined;
  const low = place === 'low' || (place !== 'high' && goesDown(me, plan, ball.to, left, config));
  const call = place === 'high' ? 'high' : plan.call;
  const tallYds = (me.body?.heightIn ?? config.body.neutral[me.role].heightIn) / 36;
  const want = tallYds * (low ? M.low : M.byCall[call]);
  const was = state.catchDraw?.launchMs === ball.launchMs ? state.catchDraw : null;
  const most = (M.bendYps * tallYds * config.sim.tickMs) / 1000;
  const yds = was ? was.yds + Math.max(-most, Math.min(most, want - was.yds)) : want;
  const wantBend = bendWanted(me, plan, ball, left, config), from = was?.bend ?? { x: 0, y: 0 };
  const off = distance(wantBend, from), share = Math.min(1, (M.handsYps * config.sim.tickMs) / 1000 / Math.max(off, 1e-9));
  const bend = { x: from.x + (wantBend.x - from.x) * share, y: from.y + (wantBend.y - from.y) * share };
  const how = low ? 'low' : call === 'high' ? 'high' : 'level';
  const lead = low ? M.lowReachMs : M.reachMs[call];
  // His hands are out already: a change of plan changes them, whatever its own lead (on the run he pulls them back in).
  const reaches = !ball.tip && (was?.reach ? was.reach !== how && left >= M.settleMs : left <= lead);
  const next: PlayState = { ...state, catchDraw: { launchMs: ball.launchMs, yds, bend, reach: reaches ? how : (was?.reach ?? null), ...(was?.tipYds !== undefined ? { tipYds: was.tipYds } : {}) } };
  if (!reaches) return next;
  const events: SimEvent[] = [{ type: 'handsOut', playerId: me.id, how, leftMs: left, timeMs: state.timeMs }];
  const near = how === 'high' ? nearestDefender(state, ball.to) : null;
  if (near && near.yds <= config.next.ct.auto.contestYds) events.push({ type: 'handsOut', playerId: near.d.id, how, leftMs: left, timeMs: state.timeMs });
  return { ...next, events: [...state.events, ...events] };
}

/** How high the pass in the air is drawn to meet him, yards; null when nothing says (the feature off, or not up yet). */
export const drawnMeetYds = (state: PlayState): number | null =>
  state.ball.status === 'inFlight' && state.catchDraw?.launchMs === state.ball.launchMs ? state.catchDraw.yds : null;

/** How far off its true line the pass wants to be drawn, `leftMs` before it gets there: to his hands at the end (`meet.handsMs`) when it is in his reach. A tip flies true. */
function bendWanted(me: Stone, plan: CatchPlan, ball: Extract<PlayState['ball'], { status: 'inFlight' }>, leftMs: number, config: ResolvedConfig): Vec {
  const C = config.next.ct, M = C.meet;
  const u = ball.tip || leftMs >= M.handsMs ? 0 : 1 - Math.max(0, leftMs) / M.handsMs;
  if (u === 0) return { x: 0, y: 0 };
  const reach = Math.min(diskParams(config, me).catchRadiusYds, config.resolution.incompleteRadiusYds) * C.calls[plan.call].reachScale * C.track.reachScale;
  const inside = reach - distance(me.pos, ball.to);
  const k = u * u * (3 - 2 * u) * (inside <= 0 ? 0 : inside >= M.handsYds ? 1 : inside / M.handsYds);
  return { x: (me.pos.x - ball.to.x) * k, y: (me.pos.y - ball.to.y) * k };
}

/**
 * Where the ball is drawn, `pos` being where it is: a pass in the air bent to his hands (`catchDraw.bend`), and a pass that
 * has just hit the ground where that flight came down, so it never hops back. Picked off, it is in the hands that took it. Drawing only.
 */
export function drawnBallPos(state: PlayState, pos: Vec): Vec {
  const ball = state.ball, bend = state.catchDraw?.bend;
  const taker = bend && ball.status === 'dead' && state.result?.kind === 'defenderWins' && state.result.reason === 'arrival' ? diskOf(state.disks, state.result.winnerId ?? '') : undefined;
  if (taker) return { ...taker.pos };
  const his = ball.status === 'inFlight' ? state.catchDraw?.launchMs === ball.launchMs : ball.status === 'dead' && state.result?.reason === 'arrival';
  return bend && his ? { x: pos.x + bend.x, y: pos.y + bend.y } : pos;
}

/** The person's call for the ball in the air; the last one in time stands. Ignored with no pass up, or too late. */
export function callCatch(state: PlayState, call: CatchCall, config: ResolvedConfig): PlayState {
  const ball = state.ball;
  if (!config.next.ct.enabled || !config.next.ct.calls[call] || ball.status !== 'inFlight' || ball.lateral) return state;
  if (state.loose || ball.tip || ball.arriveMs - state.timeMs < config.next.ct.lateMs) return state;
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
