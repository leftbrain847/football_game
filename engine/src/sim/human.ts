import { pressCounts } from './next/bl_loose';
import { slideSafe } from './next/mq_legs';
import type { ResolvedConfig } from '../config/game';
import { nextFloat } from '../math/rng';
import { clamp, distance, length, type Vec } from '../math/vec';
import type { ContestBoost } from './contest';
import { diskParams } from './diskParams';
import type { PlayerInput } from './inputs';
import { ratingDelta } from './ratings';
import { duBallMove, duBodyCommand, duCarry, duContestBoost, duInTheAir, duStrafeSpeed, duWhiff } from './next/du_ball';
import { duGetOff, duRushMove, rushesFor } from './next/du_rush';
import { compareIds, holder, type PlayState, type Stone } from './state';
import type { SteerCommand } from './steering';
import { bulkMove, sizedTackle } from './next/bz_size';
import { ballHolder, engagementDiff, engagementOf, lineActive, sack } from './trenches';
import { tackleChance, tackleReach, tackled, screened } from './yac';
import { finishHeld, isHolding } from './next/tk_grip';
import { missStun } from './next/st_stars';
import { hitPower } from './next/tk_hit';
import { isGrasping, sackNow } from './next/tk_sack';

/**
 * Playing defense: the person controls one defender. The AI plays everyone else, and plays him too whenever the dial
 * is let go (his assignment is kept, only dropped while he's steered). One context action:
 *
 * - **play the ball**: a pass in the air coming down near him. Timing is the skill: pressed `playBall.idealMs` before
 *   it arrives his reach and contest score are best and he holds on for the pick more often; pressed before the
 *   window he jumped too soon and plays it worse than the AI would have.
 * - **dive** at the ball carrier (or the passer still holding it) in range: a tackle (or sack) roll, better than a
 *   normal one from contact range, worse from further out; a miss leaves him on the ground.
 * - **rush move** while he's blocked: a roll to shed the block now, then a cooldown.
 */

export type DefenderAction = 'playBall' | 'tackle' | 'rushMove';

const isDefender = (d: Stone | undefined): d is Stone => !!d && d.side === 'defense';
const stunned = (d: Stone, now: number): boolean => d.stunUntilMs !== null && d.stunUntilMs > now;

/** The defender the person controls, if any. */
export function humanOf(state: Pick<PlayState, 'disks' | 'human'>): Stone | null {
  const id = state.human?.id;
  return (id && state.disks.find((d) => d.id === id && d.side === 'defense')) || null;
}

/** The default pick before the snap: the first role in `defender.defaultRoles` that has a player, the one nearest the ball. */
export function defaultDefender(state: Pick<PlayState, 'disks' | 'spotX' | 'losY'>, config: ResolvedConfig): string | null {
  for (const role of config.defender.defaultRoles) {
    const pick = state.disks
      .filter((d) => d.side === 'defense' && d.role === role)
      .sort((a, b) => distance(a.home, { x: state.spotX, y: state.losY }) - distance(b.home, { x: state.spotX, y: state.losY }) || compareIds(a.id, b.id))[0];
    if (pick) return pick.id;
  }
  return state.disks.find((d) => d.side === 'defense')?.id ?? null;
}

/** Where the ball is (or will come down, if it's in the air). */
export function ballSpot(state: PlayState): Vec {
  const b = state.ball;
  if (b.status === 'inFlight') return b.to;
  if (b.status === 'dead') return b.pos;
  return state.disks.find((d) => d.id === b.carrierId)?.pos ?? { x: state.spotX, y: state.losY };
}

/** The defender nearest the ball (or where it will come down): who a "switch" tap takes. */
export function nearestDefenderToBall(state: PlayState): string | null {
  const at = ballSpot(state);
  let best: Stone | null = null;
  for (const d of state.disks) {
    if (d.side !== 'defense') continue;
    if (!best || distance(d.pos, at) < distance(best.pos, at) || (distance(d.pos, at) === distance(best.pos, at) && compareIds(d.id, best.id) < 0)) best = d;
  }
  return best?.id ?? null;
}

/** Jump timing, 0–1, for a press `leadMs` before the ball arrives; `null` = too soon (before the window). */
export function jumpQuality(leadMs: number, config: ResolvedConfig): number | null {
  const p = config.defender.playBall;
  if (leadMs > p.windowMs) return null;
  const spread = Math.max(1, p.idealMs, p.windowMs - p.idealMs);
  return clamp(1 - Math.abs(leadMs - p.idealMs) / spread, 0, 1);
}

/** What the action button would do right now (`null` = nothing): the button's label reads this. */
export function defenderAction(state: PlayState, config: ResolvedConfig): DefenderAction | null {
  const me = humanOf(state);
  if (!me || state.phase !== 'live' || !state.human) return null;
  const now = state.timeMs;
  const ball = state.ball;
  const C = config.defender;
  if (ball.status === 'inFlight') {
    // Nobody goes up for a pitch with `next.du` on.
    if (config.next.du.enabled && ball.lateral !== null) return null;
    const jumped = state.human.jump?.launchMs === ball.launchMs;
    return !jumped && distance(me.pos, ball.to) <= C.playBall.rangeYds ? 'playBall' : null;
  }
  const line = lineActive(state) ? state.line : null;
  const e = line?.engagements.find((x) => x.rusherId === me.id);
  if (e) return now >= state.human.moveReadyMs ? 'rushMove' : null;
  const carrier = ballHolder(state);
  if (!carrier || carrier.side !== 'offense' || stunned(me, now) || engagementOf(line, me.id)) return null;
  return distance(me.pos, carrier.pos) <= C.dive.rangeYds ? 'tackle' : null;
}

/** Chance a dive brings the carrier down from where he is now. */
export function diveChance(me: Stone, carrier: Stone, state: PlayState, config: ResolvedConfig): number {
  const D = config.defender.dive;
  const contact = tackleReach(config, carrier, me);
  const beyond = Math.max(0, distance(me.pos, carrier.pos) - contact);
  const s = config.line.sack;
  const base = holder(state)
    ? sizedTackle(s.chancePerTick + s.perTackling * ratingDelta(me, 'tackling', config.ratings) - s.perElusiveness * ratingDelta(carrier, 'elusiveness', config.ratings), me, carrier, config)
    : tackleChance(me, carrier, config);
  return clamp(base + D.bonus - D.perYdBeyond * beyond, D.minChance, D.maxChance);
}

function putDisk(state: PlayState, d: Stone): PlayState {
  return { ...state, disks: state.disks.map((x) => (x.id === d.id ? d : x)) };
}

/** The action press, resolved now (seeded). */
export function defenderAct(state: PlayState, config: ResolvedConfig): PlayState {
  const action = defenderAction(state, config);
  const me = humanOf(state);
  const human = state.human;
  if (!action || !me || !human || human.du?.hit) return state;
  const now = state.timeMs;
  // One button with `next.du`: knock it down, the safe play.
  if (action === 'playBall' && config.next.du.enabled) return duBallMove(state, 'swat', config);
  if (action === 'playBall' && state.ball.status === 'inFlight') {
    // A loose ball (`next.bl`): he goes all out for it (`looseTick`); nothing to jump for, nothing to time.
    if (state.loose) return !pressCounts(state, human.jump?.atMs, config) ? state : { ...state, human: { ...human, jump: { atMs: now, launchMs: state.ball.launchMs } } };
    const quality = jumpQuality(state.ball.arriveMs - now, config) ?? 0;
    return {
      ...state,
      human: { ...human, jump: { atMs: now, launchMs: state.ball.launchMs } },
      events: [...state.events, { type: 'jump', defenderId: me.id, timeMs: now, quality }],
    };
  }
  if (action === 'rushMove' && config.next.du.enabled) return duRushMove(state, 'rip', undefined, config, true);
  if (action === 'rushMove' && state.line) {
    const line = state.line;
    const e = line.engagements.find((x) => x.rusherId === me.id);
    if (!e) return state;
    const R = config.defender.rushMove;
    const blockers = e.blockerIds.map((id) => state.disks.find((d) => d.id === id)).filter((b): b is Stone => !!b);
    const chance = clamp(R.chance + R.perPower * engagementDiff(me, blockers, config, line.mode), R.minChance, R.maxChance);
    const roll = nextFloat(state.rng);
    const made = roll.value < bulkMove(chance, me, blockers, config);
    const events = [...state.events, { type: 'rushMove' as const, defenderId: me.id, timeMs: now, made }, ...(made ? [{ type: 'shed' as const, rusherId: me.id, timeMs: now }] : [])];
    return {
      ...state,
      rng: roll.state,
      human: { ...human, moveReadyMs: now + R.cooldownMs },
      line: made ? { ...line, engagements: line.engagements.filter((x) => x !== e), freeUntil: { ...line.freeUntil, [me.id]: now + R.freeMs } } : line,
      events,
    };
  }
  const carrier = ballHolder(state);
  if (action === 'tackle' && carrier) {
    // He already has him (`next.tk`): nothing to dive at.
    if (isHolding(state.yac, me.id) || isGrasping(state, me.id)) return state;
    const roll = nextFloat(state.rng);
    // Next gameplay: nobody can hit a quarterback who is already down in his slide, so the dive misses.
    // Nor through a blocker's body (`moves.contact`): the engine's men get no try there either.
    const made = roll.value < diveChance(me, carrier, state, config) && !(config.next.mq.enabled && slideSafe(state, config)) && !(state.yac && screened(state.disks, me, carrier, config));
    const s: PlayState = { ...state, rng: roll.state, events: [...state.events, { type: 'dive', defenderId: me.id, carrierId: carrier.id, timeMs: now, made }] };
    if (made) return state.yac ? (state.yac.grip ? finishHeld(s, me, config, tackled) : tackled(s, carrier, me, config)) : config.next.tk.enabled ? sackNow(s, carrier, me, hitPower(me, carrier, config), config, sack) : sack(s, carrier, me, config);
    return putDisk(s, { ...me, stunUntilMs: now + config.defender.dive.missStunMs * missStun(me, config) });
  }
  return state;
}

/**
 * The person's defense inputs for one tick: `controlDefender` (any phase), `defSteer`, and `defAction` (live). Others
 * are left to the rest of `step`.
 */
export function applyHumanInputs(state: PlayState, inputs: readonly PlayerInput[], config: ResolvedConfig): PlayState {
  let s = state;
  for (const input of inputs) {
    if (input.type === 'controlDefender') {
      // Gone up for this ball, you are with him until it is down (`next.du`).
      if (duInTheAir(s, config)) continue;
      if (input.defenderId !== s.human?.id) s = duWhiff(s, config);
      if (input.defenderId === null) s = { ...s, human: null };
      else if (isDefender(s.disks.find((d) => d.id === input.defenderId))) {
        s = { ...s, human: { id: input.defenderId, steer: { x: 0, y: 0 }, jump: null, moveReadyMs: s.human?.moveReadyMs ?? 0, ...rushesFor(s.human, input.defenderId), ...duCarry(s.human) } };
      }
    } else if (input.type === 'defSteer' && s.human) {
      s = { ...s, human: { ...s.human, steer: { x: input.x, y: input.y } } };
    } else if (input.type === 'defAction' && s.phase === 'live') {
      s = defenderAct(s, config);
    } else if (input.type === 'defMove' && s.phase === 'live') {
      s = input.move === 'getOff' ? duGetOff(s, config) : duRushMove(duBallMove(s, input.move, config), input.move, input.dir, config);
    }
  }
  return s;
}

/** Is the person steering his defender right now (dial held past the dead zone)? */
export const isSteering = (state: Pick<PlayState, 'human'>, config: ResolvedConfig): boolean =>
  !!state.human && length(state.human.steer) > config.defender.deadZone;

/**
 * The controlled defender's command this tick, or `null` to leave him to the AI: after a jump he goes for the ball;
 * while steered he runs where the dial points (unless he's locked in a block, which the trenches place).
 */
export function humanCommand(state: PlayState, config: ResolvedConfig): SteerCommand | null {
  const me = humanOf(state);
  const human = state.human;
  if (!me || !human || state.phase !== 'live') return null;
  const speed = diskParams(config, me).maxSpeed * config.defense.speedMultiplier;
  const ball = state.ball;
  const body = duBodyCommand(state, me, config);
  if (body && !(lineActive(state) && engagementOf(state.line, me.id))) return body;
  if (ball.status === 'inFlight' && human.jump?.launchMs === ball.launchMs) return { type: 'seek', point: ball.to, speed, arrive: false };
  if (!isSteering(state, config) || (lineActive(state) && engagementOf(state.line, me.id))) return null;
  const len = length(human.steer);
  const aim = config.defender.aimYds;
  return { type: 'seek', point: { x: me.pos.x + (human.steer.x / len) * aim, y: me.pos.y + (human.steer.y / len) * aim }, speed: speed * duStrafeSpeed(state, config), arrive: false };
}

/**
 * A steered defender who crosses into the backfield while the passer still holds the ball joins the rush, so a spare
 * blocker can pick him up (and once let go, the AI keeps rushing him).
 */
export function joinRush(state: PlayState, config: ResolvedConfig): PlayState {
  const me = humanOf(state);
  const line = state.line;
  if (!me || !line || line.mode !== 'pass' || !lineActive(state) || line.rushers.includes(me.id) || !isSteering(state, config)) return state;
  if (me.pos.y > state.losY - config.defender.joinRushPastLosYds) return state;
  return { ...state, line: { ...line, rushers: [...line.rushers, me.id] } };
}

/** The controlled defender's edge (or penalty) at the catch, from his jump on this throw; `null` without one. */
export function contestBoost(state: PlayState, config: ResolvedConfig): ContestBoost | null {
  const me = humanOf(state);
  const ball = state.ball;
  const jump = state.human?.jump;
  if (!me || !jump || ball.status !== 'inFlight' || jump.launchMs !== ball.launchMs) return null;
  const chosen = duContestBoost(state, me, config);
  if (chosen) return chosen;
  const P = config.defender.playBall;
  const q = jumpQuality(ball.arriveMs - jump.atMs, config);
  if (q === null) return { id: me.id, bonus: -P.earlyPenalty, reachScale: 1, interceptChance: null };
  const base = config.resolution.interceptChance;
  const ic = clamp(base + q * (P.interceptChance - base) + P.perHands * ratingDelta(me, 'hands', config.ratings), 0, 1);
  return { id: me.id, bonus: q * P.bonus, reachScale: 1 + q * P.reachScale, interceptChance: ic };
}
