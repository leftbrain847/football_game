import type { ResolvedConfig } from '../../config/game';
import { BALL_MOVES, type DefMove, type DuBallMove, type DuJumpSpec } from '../../config/next/du';
import { DEFAULT_YAC } from '../../config/yac';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { angleOf, clamp, distance, type Vec } from '../../math/vec';
import type { ContestBoost } from '../contest';
import { diskParams } from '../diskParams';
import { endPlay } from '../endPlay';
import { inchesOver } from '../height';
import { moveTackleFactor } from '../moves';
import { pursuitPoint } from '../pursuit';
import { ratingDelta } from '../ratings';
import { isHolding } from './tk_grip';
import { compareIds, holder, type HumanDefender, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { ballHolder, engagementOf, lineActive, sack } from '../trenches';
import { approachFactor, tackleChance, tackleGeometry, tackled, screened } from '../yac';

/**
 * Playing the ball and the hit stick yourself (`next.du`): go up for the pick or swat it, get your hands up as he
 * throws, or launch into the man with the ball. A launch is a commitment: a straight line, and the ground if he isn't there.
 */
export interface DuBody {
  /** Launched into a hit: when, and along which line (unit). */
  hit?: { atMs: number; way: Vec } | undefined;
  /** Hands up until then, and not again before. */
  handsUntilMs?: number;
  handsReadyMs?: number;
  /** The snap's one get-off: who, and how well, 0–1 (absent: nobody has gone). It goes with you to the next man; its edge stays his. */
  getOff?: { id: string; q: number };
  /** Last time he was strafing, ms. */
  strafeMs?: number;
}

const meOf = (state: PlayState): Stone | null => (state.human && state.disks.find((d) => d.id === state.human!.id)) || null;
const stunned = (d: Stone, now: number): boolean => d.stunUntilMs !== null && d.stunUntilMs > now;
const put = (state: PlayState, d: Stone): PlayState => ({ ...state, disks: state.disks.map((x) => (x.id === d.id ? d : x)) });
const blocked = (state: PlayState, id: string): boolean => lineActive(state) && engagementOf(state.line, id) !== undefined;

export const isBallMove = (m: DefMove): m is DuBallMove => (BALL_MOVES as readonly string[]).includes(m);

/** Launched, or hands up, right now. */
export const handsUp = (human: HumanDefender | null, now: number): boolean => (human?.du?.handsUntilMs ?? -1) > now;

/** Your man has gone up for the ball in the air: a switch waits until it is down. */
export const duInTheAir = (state: PlayState, config: ResolvedConfig): boolean =>
  config.next.du.enabled && state.phase === 'live' && state.ball.status === 'inFlight' && state.human?.jump?.how !== undefined && state.human.jump.launchMs === state.ball.launchMs;

/** What goes with you to the next man: the wait before hands can go up again (as `moveReadyMs` does), and the snap's get-off. */
export function duCarry(human: HumanDefender | null): Pick<HumanDefender, 'du'> {
  const { handsReadyMs, getOff } = human?.du ?? {};
  return handsReadyMs === undefined && !getOff ? {} : { du: { ...(handsReadyMs === undefined ? {} : { handsReadyMs }), ...(getOff ? { getOff } : {}) } };
}

/** What he could do with the ball right now (the d-pad's words read this). */
export function duBallMoves(state: PlayState, config: ResolvedConfig): DuBallMove[] {
  const D = config.next.du;
  const human = state.human, me = meOf(state);
  if (!D.enabled || !human || !me || state.phase !== 'live') return [];
  const now = state.timeMs;
  // Hanging on the man with the ball (`next.tk`), he has him already.
  if (stunned(me, now) || human.du?.hit || isHolding(state.yac, me.id)) return [];
  const ball = state.ball;
  if (ball.status === 'inFlight') {
    return ball.lateral === null && human.jump?.launchMs !== ball.launchMs && distance(me.pos, ball.to) <= config.defender.playBall.rangeYds ? ['pick', 'swat'] : [];
  }
  const out: DuBallMove[] = [];
  const carrier = ballHolder(state);
  if (!carrier || carrier.side !== 'offense') return out;
  const gap = distance(me.pos, carrier.pos);
  if (!blocked(state, me.id) && !me.block && gap <= D.hit.rangeYds) out.push('hit');
  if (holder(state) && state.call.type === 'pass' && !state.yac && gap <= D.hands.reachYds && now >= (human.du?.handsReadyMs ?? 0)) out.push('hands');
  return out;
}

/** When to press, as a countdown the screen can draw: `bestInMs` to the best moment (below 0: just gone), its timing now, and where. */
export interface DuBallCue {
  kind: 'jump' | 'hit';
  at: Vec;
  /** The man with the ball, for a hit. */
  carrierId: string | null;
  bestInMs: number;
  timing: number;
}

/** The launch he would make now: along which line, and how soon it would reach the man (ms). */
function launchAt(state: PlayState, me: Stone, carrier: Stone, config: ResolvedConfig): { way: Vec; ms: number } {
  const speed = diskParams(config, me).maxSpeed * config.next.du.hit.speed;
  const at = pursuitPoint(me.pos, carrier.pos, carrier.vel, speed, config);
  const dx = at.x - me.pos.x, dy = at.y - me.pos.y, len = det.hypot(dx, dy);
  const way = len < 1e-6 ? { x: 0, y: -1 } : { x: dx / len, y: dy / len };
  // Closing speed along the line between them, he at full tilt.
  const gx = carrier.pos.x - me.pos.x, gy = carrier.pos.y - me.pos.y, gap = det.hypot(gx, gy);
  if (gap < 1e-6) return { way, ms: 0 };
  const closing = ((way.x * speed - carrier.vel.x) * gx + (way.y * speed - carrier.vel.y) * gy) / gap;
  const room = Math.max(0, gap - tackleGeometry(config, carrier, me).reach);
  return { way, ms: closing > 0.5 ? (room / closing) * 1000 : Number.POSITIVE_INFINITY };
}

/** The cue for a jump at a ball in the air or a hit on the man with it; `null` when he can do neither. */
export function duBallCue(state: PlayState, config: ResolvedConfig): DuBallCue | null {
  const can = duBallMoves(state, config), ball = state.ball;
  if (can.includes('pick') && ball.status === 'inFlight') {
    const lead = ball.arriveMs - state.timeMs;
    return { kind: 'jump', at: ball.to, carrierId: null, bestInMs: lead - config.defender.playBall.idealMs, timing: leadQuality(lead, config) ?? 0 };
  }
  const me = meOf(state), carrier = ballHolder(state);
  if (!can.includes('hit') || !me || !carrier) return null;
  const { ms } = launchAt(state, me, carrier, config);
  if (ms > config.next.du.hit.lungeMs * 2) return null;
  return { kind: 'hit', at: carrier.pos, carrierId: carrier.id, bestInMs: ms - config.next.du.hit.idealMs, timing: hitTiming(ms, config) };
}

/** A ball move, begun now. Only a jump, raised hands or a launch: what comes of it is settled when the ball or the man gets there. */
export function duBallMove(state: PlayState, move: DefMove, config: ResolvedConfig): PlayState {
  if (!isBallMove(move) || !duBallMoves(state, config).includes(move)) return state;
  const D = config.next.du;
  const human = state.human!, me = meOf(state)!, now = state.timeMs, ball = state.ball;
  if ((move === 'pick' || move === 'swat') && ball.status === 'inFlight') {
    return {
      ...state,
      human: { ...human, jump: { atMs: now, launchMs: ball.launchMs, how: move } },
      events: [...state.events, { type: 'jump', defenderId: me.id, timeMs: now, quality: leadQuality(ball.arriveMs - now, config) ?? 0, how: move }],
    };
  }
  if (move === 'hands') return { ...state, human: { ...human, du: { ...human.du, handsUntilMs: now + D.hands.upMs, handsReadyMs: now + D.hands.cooldownMs } } };
  // The launch: at where the man with the ball will be, from how both are running now; then no steering.
  const carrier = ballHolder(state)!;
  const { way } = launchAt(state, me, carrier, config);
  // He is off at once: what you press is what you see.
  const v = diskParams(config, me).maxSpeed * D.hit.speed;
  return { ...put(state, { ...me, vel: { x: way.x * v, y: way.y * v } }), human: { ...human, du: { ...human.du, hit: { atMs: now, way } } } };
}

/** The play-the-ball timing (`defender.playBall`), 0–1; `null` too soon. (As `jumpQuality`, which lives above this file.) */
export function leadQuality(leadMs: number, config: ResolvedConfig): number | null {
  const p = config.defender.playBall;
  if (leadMs > p.windowMs) return null;
  return clamp(1 - Math.abs(leadMs - p.idealMs) / Math.max(1, p.idealMs, p.windowMs - p.idealMs), 0, 1);
}

/**
 * What a chosen jump is worth at the catch to the man who made it `leadMs` before the ball got there: the one rule for
 * a person's man and an engine-run one (`sim/next/du_ai.ts`).
 */
export function jumpBoost(me: Stone, how: 'pick' | 'swat', leadMs: number, config: ResolvedConfig): ContestBoost {
  const J: DuJumpSpec = config.next.du.jump[how];
  const q = leadQuality(leadMs, config);
  // Gone up too soon he has come down: flat-footed like a man who never went up (`flat`), and out of position besides.
  if (q === null) return { id: me.id, bonus: -J.earlyPenalty - config.next.du.flat, reachScale: 1, interceptChance: J.interceptChance === 0 ? 0 : null };
  const base = config.resolution.interceptChance;
  const interceptChance = J.interceptChance === 0 ? 0 : clamp(base + q * (J.interceptChance - base) + config.defender.playBall.perHands * ratingDelta(me, 'hands', config.ratings), 0, 1);
  // A jump with no timing in it is worth what standing is (`flat` down); only its timing earns the rest. `flat` is 0 unless engine-run defenders go up too.
  const flat = config.next.du.flat;
  return { id: me.id, bonus: q * (J.bonus + flat) - flat, reachScale: 1 + q * J.reachScale, interceptChance };
}

/** His edge at the catch from a chosen jump; `undefined` when he didn't choose (the ordinary play on the ball stands). */
export function duContestBoost(state: PlayState, me: Stone, config: ResolvedConfig): ContestBoost | undefined {
  const jump = state.human?.jump, ball = state.ball;
  if (!config.next.du.enabled || !jump?.how || ball.status !== 'inFlight' || jump.launchMs !== ball.launchMs) return undefined;
  return jumpBoost(me, jump.how, ball.arriveMs - jump.atMs, config);
}

/** Where he goes while launched or with his hands up; `null` = as he otherwise would. */
export function duBodyCommand(state: PlayState, me: Stone, config: ResolvedConfig): SteerCommand | null {
  const du = state.human?.du;
  if (!config.next.du.enabled || !du) return null;
  if (du.hit) return { type: 'seek', point: { x: me.pos.x + du.hit.way.x * 5, y: me.pos.y + du.hit.way.y * 5 }, speed: diskParams(config, me).maxSpeed * config.next.du.hit.speed, arrive: false };
  return handsUp(state.human, state.timeMs) && holder(state) ? { type: 'stop' } : null;
}

/** Is he strafing (steered, short of a full stick)? */
export function duStrafing(state: Pick<PlayState, 'human'>, config: ResolvedConfig): boolean {
  const h = state.human;
  if (!config.next.du.enabled || !h) return false;
  const len = det.hypot(h.steer.x, h.steer.y);
  return len > config.defender.deadZone && len < config.next.du.strafe.below;
}

/** What strafing does to a steered man's speed, and to how quickly he turns (and for a moment after): 1 with the feature off. */
export const duStrafeSpeed = (state: PlayState, config: ResolvedConfig): number => (duStrafing(state, config) ? config.next.du.strafe.speed : 1);
export function duTurn(state: PlayState, config: ResolvedConfig): number {
  if (!config.next.du.enabled) return 1;
  const S = config.next.du.strafe, last = state.human?.du?.strafeMs;
  return duStrafing(state, config) || (last !== undefined && state.timeMs - last <= S.breakMs) ? S.turn : 1;
}

/** One tick of his feet, after he has moved: strafing, he keeps his eyes on the ball. */
export function duFeetTick(state: PlayState, config: ResolvedConfig): PlayState {
  const me = meOf(state), human = state.human;
  if (!human || !me || state.phase !== 'live' || !duStrafing(state, config) || blocked(state, me.id)) return state;
  const at = state.ball.status === 'inFlight' ? state.ball.to : ballHolder(state)?.pos;
  const s = { ...state, human: { ...human, du: { ...human.du, strafeMs: state.timeMs } } };
  return at && distance(at, me.pos) > 1e-6 ? put(s, { ...me, facing: angleOf({ x: at.x - me.pos.x, y: at.y - me.pos.y }) }) : s;
}

/** Timing 0–1 of a hit that lands `ms` after the press. */
export const hitTiming = (ms: number, config: ResolvedConfig): number => clamp(1 - Math.abs(ms - config.next.du.hit.idealMs) / Math.max(1, config.next.du.hit.windowMs), 0, 1);

/** He went for it and is on the ground (also when you switch away from a man in the air). */
export function duWhiff(state: PlayState, config: ResolvedConfig): PlayState {
  const human = state.human, me = meOf(state);
  if (!human?.du?.hit || !me) return state;
  const du: DuBody = { ...human.du, hit: undefined };
  return { ...put(state, { ...me, stunUntilMs: state.timeMs + config.next.du.hit.missStunMs }), human: { ...human, du } };
}

/** The ball knocked out of the passer's hand: a turnover, or his own side falls on it (still the sack); `null`, he held on. */
function stripped(state: PlayState, qb: Stone, me: Stone, config: ResolvedConfig): PlayState | null {
  const H = config.next.du.hit, F = config.yac.fumbles;
  // The league's own fumble dial (`chancePerTackle`) turns this one too; at 0 the ball never comes out. Nor on a run he hasn't handed off.
  const dial = F.chancePerTackle / DEFAULT_YAC.fumbles.chancePerTackle;
  if (!F.enabled || dial <= 0 || state.call.type !== 'pass' || qb.pos.y <= config.sport.field.endZoneYds) return null;
  const out = nextFloat(state.rng);
  const held: PlayState = { ...state, rng: out.state };
  if (out.value >= Math.min(1, dial * (H.strip - H.perBallSecurity * ratingDelta(qb, 'ballSecurity', config.ratings)))) return sack(held, qb, me, config);
  const fell = nextFloat(out.state);
  const lost = fell.value >= F.offenseRecoveryChance;
  const s: PlayState = { ...held, rng: fell.state, events: [...held.events, { type: 'fumble', carrierId: qb.id, recoveredById: lost ? me.id : qb.id, timeMs: held.timeMs }] };
  if (!lost) return sack(s, qb, me, config);
  const yards = qb.pos.y - s.losY;
  return endPlay({ ...s, events: [...s.events, { type: 'sack', rusherId: me.id, qbId: qb.id, timeMs: s.timeMs, yards }] }, 'fumbleLost', 'sack', config, { yards, targetId: qb.id, winnerId: me.id, tacklerId: me.id, ballPos: { ...qb.pos } });
}

/** One tick of a launch, before the ordinary tackles: he reaches the man with the ball (one seeded roll), or runs out of air. */
export function duHitTick(state: PlayState, config: ResolvedConfig): PlayState {
  const human = state.human, hit = human?.du?.hit, me = meOf(state);
  if (!config.next.du.enabled || !hit || !me || state.phase !== 'live') return state;
  const H = config.next.du.hit;
  const now = state.timeMs;
  const carrier = ballHolder(state);
  // Picked up by a blocker on the way: he is in a block, not on the ground.
  if (me.block || blocked(state, me.id)) return { ...state, human: { ...human, du: { ...human.du, hit: undefined } } };
  // The ball has gone: the launch is wasted.
  if (!carrier || carrier.side !== 'offense') return duWhiff(state, config);
  const geom = tackleGeometry(config, carrier, me);
  const missed = (s: PlayState): PlayState => ({ ...duWhiff(s, config), events: [...s.events, { type: 'dive', defenderId: me.id, carrierId: carrier.id, timeMs: now, made: false, how: 'hit' }] });
  // Out of reach, or a blocker's body in the way (`moves.contact`): no hit yet.
  if (distance(me.pos, carrier.pos) > geom.reach || (state.yac && screened(state.disks, me, carrier, config))) return now - hit.atMs >= H.lungeMs ? missed(state) : state;
  const q = hitTiming(now - hit.atMs, config);
  const passer = !state.yac && holder(state) !== null;
  const S = config.line.sack;
  const base = passer
    ? S.chancePerTick + S.perTackling * ratingDelta(me, 'tackling', config.ratings) - S.perElusiveness * ratingDelta(carrier, 'elusiveness', config.ratings)
    : tackleChance(me, carrier, config) * approachFactor(me, carrier, config) * moveTackleFactor(state, carrier.id, config) * geom.chance;
  const roll = nextFloat(state.rng);
  const s: PlayState = { ...state, rng: roll.state };
  if (roll.value >= base * (H.worst + (H.best - H.worst) * q)) return missed(s);
  const du: DuBody = { ...human.du, hit: undefined };
  const big = q >= H.bigAt;
  const made: PlayState = { ...s, human: { ...human, du }, events: [...s.events, { type: 'dive', defenderId: me.id, carrierId: carrier.id, timeMs: now, made: true, how: big ? 'bigHit' : 'hit' }] };
  if (passer && big) {
    const out = stripped(made, carrier, me, config);
    if (out) return out;
  }
  return passer ? sack(made, carrier, me, config) : tackled(made, carrier, me, config, big ? 'hit' : 'wrap');
}

/** The ball has come down: a man who went up and was beaten to it is out of the play for a moment. `before`: the tick's state with it in the air. */
export function duCatchTick(before: PlayState, after: PlayState, config: ResolvedConfig): PlayState {
  const jump = before.human?.jump, ball = before.ball;
  if (!config.next.du.enabled || !jump?.how || ball.status !== 'inFlight' || jump.launchMs !== ball.launchMs || after.phase !== 'live' || after.ball.status !== 'held') return after;
  const me = meOf(after);
  return me ? put(after, { ...me, stunUntilMs: after.timeMs + config.next.du.jump[jump.how].beatenStunMs }) : after;
}

/** A throw past your raised hands: batted down (the play is over), or `null` and on its way (`rng` spent only when he was in its lane). */
export function duBat(thrown: PlayState, qb: Stone, to: Vec, targetId: string, config: ResolvedConfig): PlayState {
  const me = meOf(thrown);
  if (!config.next.du.enabled || !me || me.id === qb.id || !handsUp(thrown.human, thrown.timeMs) || stunned(me, thrown.timeMs)) return thrown;
  const H = config.next.du.hands;
  const dx = to.x - qb.pos.x, dy = to.y - qb.pos.y, len = det.hypot(dx, dy);
  const ox = me.pos.x - qb.pos.x, oy = me.pos.y - qb.pos.y, gap = det.hypot(ox, oy);
  if (len === 0 || gap === 0 || gap > H.reachYds || gap >= len || (ox * dx + oy * dy) / (gap * len) < det.cos((H.laneDeg * Math.PI) / 180)) return thrown;
  const roll = nextFloat(thrown.rng);
  const s: PlayState = { ...thrown, rng: roll.state };
  if (roll.value >= clamp(H.chance + H.perInch * inchesOver(me, config) - H.perYd * gap, 0, H.maxChance)) return s;
  return endPlay({ ...s, events: [...s.events, { type: 'bat', defenderId: me.id, timeMs: s.timeMs }] }, 'tipped', 'arrival', config, { targetId, ballPos: { ...me.pos } });
}

/**
 * The defender a switch tap takes with `next.du` on: the free man who gets to the ball first (where it comes down, or on
 * an angle to whoever has it), leaving out the one you have, anyone blocked and anyone on the ground.
 */
export function duSwitchTo(state: PlayState, config: ResolvedConfig): string | null {
  const ball = state.ball;
  const carrier = ballHolder(state);
  let best: { id: string; ms: number } | null = null;
  for (const d of state.disks) {
    if (d.side !== 'defense' || d.id === state.human?.id || stunned(d, state.timeMs) || d.block || d.dormant || blocked(state, d.id)) continue;
    const speed = diskParams(config, d).maxSpeed;
    const at = ball.status === 'inFlight' ? ball.to : carrier ? pursuitPoint(d.pos, carrier.pos, carrier.vel, speed, config) : null;
    if (!at) return null;
    const ms = distance(d.pos, at) / speed;
    if (!best || ms < best.ms || (ms === best.ms && compareIds(d.id, best.id) < 0)) best = { id: d.id, ms };
  }
  return best?.id ?? null;
}
