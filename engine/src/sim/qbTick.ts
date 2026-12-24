import type { ResolvedConfig } from '../config/game';
import { qbPolicy } from '../policies/registry';
import { endPlay } from './endPlay';
import { holder, type CarryState, type PlayState, type Stone } from './state';
import { aimAt, launch } from './throwBall';
import { feetTick } from './next/qb_body';
import { pocketFeet } from './next/qb_feet';
import { engagementOf, pressureOn } from './trenches';
import { distance } from '../math/vec';
import { diskParams } from './diskParams';
import * as det from '../math/det';
import { nextFloat } from '../math/rng';
import { ratingDelta, ratingFactor } from './ratings';
import { setDecision, shrunkEpaEdges, softmax } from './learning';
import type { Tendencies } from '../config/learning';
import { escapeLane, tuck, tucks } from './next/mq_legs';
import { THROW_STYLES, type ThrowStyle } from '../config/qb';
import type { QbDecision } from '../policies/qbPolicy';

/**
 * Live phase, while the QB holds the ball: on each decision tick (every
 * `decisionCadenceMs`, and always once the pocket timer has expired) ask
 * the QB policy what to do. A throw launches the ball toward its target point.
 */
export function qbTick(state: PlayState, config: ResolvedConfig): PlayState {
  const qb = holder(state);
  // Scrambling: he's a runner now.
  if (!qb || state.yac) return state;
  state = pocketFeet(feetTick(state, qb, config), qb, config);
  // Mid-throw: the ball leaves his hand once the motion is done.
  const w = state.qb.windup;
  if (w) {
    if (state.timeMs < w.releaseAtMs) return state;
    const released = { ...state, qb: { ...state.qb, windup: null } };
    if (w.away) return endPlay(released, 'noContest', 'throwaway', config);
    return launch(released, w.targetId, w.aim, Math.max(config.sim.tickMs, w.arriveMs - state.timeMs), config, w.style ?? config.qb.defaultThrowStyle, 0);
  }

  const elapsedMs = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  const forced = elapsedMs >= config.sim.pocketTimerMs;
  const last = state.qb.lastDecisionMs;
  // A rusher in his face: he feels it only some of the time (`qb.pressure.feelPerTick`, his awareness helps).
  let rng = state.rng;
  let pressured = false;
  if (pressureOn(state, config)) {
    const roll = nextFloat(rng);
    rng = roll.state;
    const feel = config.qb.pressure.feelPerTick * ratingFactor(qb, 'awareness', config.ratings.effects.awareness, config.ratings);
    pressured = roll.value < feel;
  }
  const since = state.qb.pressuredSinceMs ?? (pressured ? elapsedMs : null);
  const due = forced || pressured || last === null || elapsedMs - last >= config.qb.decisionCadenceMs;
  if (!due) return rng === state.rng && since === state.qb.pressuredSinceMs ? state : { ...state, rng, qb: { ...state.qb, pressuredSinceMs: since } };

  const pressuredMs = since === null ? 0 : elapsedMs - since;
  const ev = qbPolicy(config.qb.policy).evaluate({ ...state, rng }, config, { elapsedMs, forced, pressured, pressuredMs });
  const { decision, scores, read } = ev;
  let next: PlayState = { ...state, rng: ev.rng ?? rng, qb: { ...state.qb, lastDecisionMs: elapsedMs, scores, decision, pressuredSinceMs: since, ...(read ?? {}) } };
  if (ev.decided) next = setDecision(next, ev.decided);
  if (decision.type === 'throw') {
    // Touch or bullet: his call (`qb.style`), re-aimed for a bullet's flight.
    const picked = pickThrowStyle(next, qb, decision, config);
    next = picked.state;
    const { style, throw: t } = picked;
    const releaseMs = Math.ceil(config.qb.releaseMs / config.sim.tickMs) * config.sim.tickMs;
    if (releaseMs === 0) return launch(next, t.targetId, t.target, t.flightMs, config, style);
    // The throwing motion: the aim already allows for it (`flightMs` counts the release).
    const windup = { targetId: t.targetId, aim: t.target, arriveMs: state.timeMs + t.flightMs, releaseAtMs: state.timeMs + releaseMs, ...(style === config.qb.defaultThrowStyle ? {} : { style }) };
    return { ...next, qb: { ...next.qb, windup } };
  }
  // Next gameplay: on his way out through a lane he runs rather than throw it away.
  if (decision.type === 'throwaway' && config.next.mq.enabled && tucks(next, qb, config)) return tuck(next, qb);
  // Nobody to throw to (he'd throw it away or the pocket timer ran out, or he's past his last read and still holding after `scramble.afterMs`) and room to run: he tucks it and goes (`qb.scramble`).
  if (decision.type === 'throwaway' || forced || (decision.type === 'hold' && elapsedMs >= config.qb.scramble.afterMs && next.qb.read >= next.qb.progression.length)) {
    const sc = tryScramble(next, qb, config);
    if (sc?.yac) return sc;
    if (sc) next = sc;
  }
  // The pocket timer is a rule, not a suggestion: a forced QB that holds throws it away.
  if (decision.type === 'throwaway') {
    // Throwing it away takes the same motion (with `qb.throwAwayWindup`): he can be sacked before it's gone.
    const releaseMs = config.qb.throwAwayWindup ? Math.ceil(config.qb.releaseMs / config.sim.tickMs) * config.sim.tickMs : 0;
    if (releaseMs === 0 || forced) return endPlay(next, 'noContest', 'throwaway', config);
    const windup = { targetId: '', aim: qb.pos, arriveMs: state.timeMs + releaseMs, releaseAtMs: state.timeMs + releaseMs, away: true };
    return { ...next, qb: { ...next.qb, windup } };
  }
  if (forced) return endPlay(next, 'noContest', 'pocketExpired', config);
  return next;
}

type ThrowDecision = Extract<QbDecision, { type: 'throw' }>;

/**
 * The auto QB's throw style (`qb.style`, decisions `styleShort` / `styleDeep`): the odds of each of `THROW_STYLES`
 * from the model's call (`defaultThrowStyle`), the other style's prior and his record; `deep` picks the decision.
 */
export function throwStyleOdds(deep: boolean, config: ResolvedConfig, record?: Tendencies): number[] {
  const S = config.qb.style;
  const e = shrunkEpaEdges(record, deep ? 'styleDeep' : 'styleShort', S);
  const w = THROW_STYLES.map((st) => (st === config.qb.defaultThrowStyle ? S.modelWeight : S.otherPrior));
  return softmax(w.map((x, i) => x + Math.max(-S.maxShift, Math.min(S.maxShift, S.leanPerEpa * (e[i] ?? 0)))));
}

/**
 * Touch or bullet on this throw: a seeded pick by `throwStyleOdds`, written down as his decision; a style other than
 * the one the throw was aimed with is re-aimed for its own flight. Off (`qb.style.enabled`), a person's QB, or no
 * such receiver: the default style, no roll.
 */
export function pickThrowStyle(state: PlayState, qb: Stone, t: ThrowDecision, config: ResolvedConfig): { state: PlayState; style: ThrowStyle; throw: ThrowDecision } {
  const S = config.qb.style, base = config.qb.defaultThrowStyle;
  const r = state.disks.find((d) => d.id === t.targetId);
  if (!S.enabled || config.qb.policy === 'player' || !r) return { state, style: base, throw: t };
  const deep = t.target.y - state.losY >= S.deepAirYds;
  const odds = throwStyleOdds(deep, config, state.tendencies?.[qb.id]);
  const roll = nextFloat(state.rng);
  let option = THROW_STYLES.length - 1;
  for (let i = 0, acc = 0; i < THROW_STYLES.length; i++) { acc += odds[i] ?? 0; if (roll.value < acc) { option = i; break; } }
  const style = THROW_STYLES[option]!;
  const next = setDecision({ ...state, rng: roll.state }, [qb.id, deep ? 'styleDeep' : 'styleShort', option]);
  if (style === base) return { state: next, style, throw: t };
  const aim = aimAt(qb, r, next, config, style);
  const flightMs = aim.ticks * config.sim.tickMs;
  const thrown: ThrowDecision = { ...t, target: aim.target, flightMs };
  return { state: { ...next, qb: { ...next.qb, decision: thrown } }, style, throw: thrown };
}

/**
 * Room to run: nobody unblocked within `scramble.clearYds` of him (blocked: `clearBlockedYds`), and some escape lane (`scramble.angles`, degrees off
 * straight upfield) whose spot `aheadYds` out he reaches (from a standing start) at least `marginS` before any
 * unblocked defender could.
 */
export function scrambleRoom(state: PlayState, qb: Stone, config: ResolvedConfig): boolean {
  const S = config.qb.scramble;
  const free = state.disks.filter((d) => d.side === 'defense' && !engagementOf(state.line, d.id));
  if (state.disks.some((d) => d.side === 'defense' && distance(d.pos, qb.pos) < (free.includes(d) ? S.clearYds : S.clearBlockedYds))) return false;
  const me = diskParams(config, qb);
  // Standing start: accelerate to top speed, then run.
  const tQb = (yds: number) => {
    const accelYds = (me.maxSpeed * me.maxSpeed) / (2 * me.accel);
    return yds <= accelYds ? Math.sqrt((2 * yds) / me.accel) : me.maxSpeed / me.accel + (yds - accelYds) / me.maxSpeed;
  };
  return S.angles.some((deg) => {
    const a = (deg * Math.PI) / 180;
    const spot = { x: qb.pos.x + det.sin(a) * S.aheadYds, y: qb.pos.y + det.cos(a) * S.aheadYds };
    const mine = tQb(S.aheadYds) + S.marginS;
    return free.every((d) => distance(d.pos, spot) / diskParams(config, d).maxSpeed > mine);
  });
}

/**
 * The QB tucks it and runs, if the rules, the room and a seeded roll (faster, more elusive QBs go more; his own record
 * of scrambles against stays moves it, `scramble.learn`) allow: the state with the carry, the state with the roll spent
 * (he stays), or `null` (no roll). Each roll is his `scramble` decision for the play (the last one stands).
 */
export function tryScramble(state: PlayState, qb: Stone, config: ResolvedConfig): PlayState | null {
  const S = config.qb.scramble;
  // A person playing QB scrambles when he says so (the `scramble` input), never on his own.
  if (!S.enabled || state.yac || config.qb.policy === 'player' || !scrambleRoom(state, qb, config)) return null;
  // Next gameplay: no lane to the line, no run.
  if (config.next.mq.enabled && escapeLane(state, qb, config) === null) return null;
  const chance = scrambleChance(qb, config, state.tendencies?.[qb.id]);
  const roll = nextFloat(state.rng);
  if (roll.value >= chance) return setDecision({ ...state, rng: roll.state }, [qb.id, 'scramble', 0]);
  return scrambleNow(setDecision({ ...state, rng: roll.state }, [qb.id, 'scramble', 1]), qb);
}

/** The chance he goes when he has room: `scramble.chance` × his speed and elusiveness, moved by his record (`scramble.learn`). */
export function scrambleChance(qb: Stone, config: ResolvedConfig, record?: Tendencies): number {
  const S = config.qb.scramble;
  const r = config.ratings;
  const chance = S.chance * Math.max(0, 1 + S.perSpeed * ratingDelta(qb, 'speed', r)) * Math.max(0, 1 + S.perElusiveness * ratingDelta(qb, 'elusiveness', r));
  const e = shrunkEpaEdges(record, 'scramble', S.learn);
  const edge = (e[1] ?? 0) - (e[0] ?? 0);
  if (!edge) return chance;
  const p = Math.max(1e-3, Math.min(1 - 1e-3, chance));
  const shift = Math.max(-S.learn.maxShift, Math.min(S.learn.maxShift, S.learn.perEpa * edge));
  return 1 / (1 + det.exp(-(det.log(p / (1 - p)) + shift)));
}

/** He's a runner now. */
export function scrambleNow(state: PlayState, qb: Stone): PlayState {
  const carry: CarryState = { kind: 'run', lane: null, carrierId: qb.id, catchMs: state.timeMs, catchYards: qb.pos.y - state.losY, targetId: qb.id, odds: null, bestY: qb.pos.y, bestMs: state.timeMs };
  return { ...state, yac: carry, qb: { ...state.qb, windup: null }, events: [...state.events, { type: 'scramble', qbId: qb.id, timeMs: state.timeMs }] };
}

/** The `scramble` input: the QB still holding the ball on a pass, not mid-throw, tucks it and runs (with `qb.scramble.enabled`). */
export function startScramble(state: PlayState, config: ResolvedConfig): PlayState {
  const qb = holder(state);
  if (!config.qb.scramble.enabled || !qb || state.yac || state.call.type !== 'pass' || state.qb.windup) return state;
  return scrambleNow(state, qb);
}
