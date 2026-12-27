import type { ResolvedConfig } from '../config/game';
import type { ThrowStyle } from '../config/qb';
import type { ContestKind } from '../config/sport';
import { nextFloat } from '../math/rng';
import { clamp, distance, type Vec } from '../math/vec';
import { diskParams } from './diskParams';
import { highPoint } from './height';
import { placementEdge, type BallPlace } from './next/qb_placement';
import type { PlayState, Side } from './state';
import * as det from '../math/det';
import { noteDecision, shrunkEpaEdges, softmax } from './learning';
import type { Tendencies } from '../config/learning';
import { hawkChance, starContest } from './next/st_stars';
import { handsLost } from './next/wx_weather';

export interface Contestant {
  id: string;
  side: Side;
  /** Distance to the target point, in yards. */
  dist: number;
  /** Speed toward the target point, in yd/s. */
  closingSpeed: number;
  contestAttribute: number;
  catchRadiusYds: number;
  /** Added to the score (how the ball was thrown); 0 when absent. */
  bonus?: number;
}

/** How the ball got there, when it was thrown. */
export interface Flight {
  from: Vec;
  style: ThrowStyle;
  /** Only this offense player may play the ball (a lateral's target); absent = any. */
  onlyOffenseId?: string;
  /** That player's reach is multiplied by this, and his score gets `targetBonus` (sure hands on a lateral). */
  targetRadiusScale?: number;
  targetBonus?: number;
  /** The person's defender went up for this ball (`sim/human.ts`). */
  boost?: ContestBoost | null;
  /** Engine-run defenders who went up for it (`next.du.ai`, `sim/next/du_ai.ts`): the same edge, one each. */
  boosts?: readonly ContestBoost[];
  /** A thrown pass coming down, which a defender can go up for (`next.du.jump`); never a lateral or a tipped ball. Only then is a man who stays down flat-footed (`next.du.flat`). */
  jumpable?: boolean;
  /** Defenders playing the man at the catch point (`defense.catchPoint`): their bonus, and their own interception chance. */
  playMan?: readonly string[];
  /** How the receiver goes for it (`next.ct`, `sim/next/ct_catch.ts`): his edge, and what it adds to the ball's own score. */
  catchEdge?: { id: string; bonus: number; reachScale: number; ground: number };
  /** How the passer placed it (`next.qb.placement`). */
  place?: BallPlace;
  /** A tipped ball (`next.ct.tip`): everyone's reach is multiplied by this, and his score gets `everyScore`. */
  everyReachScale?: number;
  everyScore?: number;
  /** The chance a defender who gets there first holds on, in place of the usual ones. */
  interceptChance?: number;
}

/** One contestant's edge from the person's timing: added score, reach multiplier, and his own interception chance (`null` = the usual). */
export interface ContestBoost {
  id: string;
  bonus: number;
  reachScale: number;
  interceptChance: number | null;
}

export interface ContestOdds {
  scores: number[];
  probabilities: number[];
  /** Chance nobody holds on (`resolution.groundScore`; 0 without it). */
  ground: number;
  /** Top two scores are from opposite sides and within `tipMargin`. */
  tipped: boolean;
}

/** The edge of the man who went up for this ball, if `id` did: the person's man, or an engine-run one. */
const boostOf = (flight: Flight | null, id: string): ContestBoost | null =>
  (flight?.boost && flight.boost.id === id ? flight.boost : flight?.boosts?.find((b) => b.id === id)) ?? null;

/** `score = w_d·(1 − dist/catchRadius) + w_v·closingSpeed + w_a·contestAttribute + bonus`, softmaxed (with the ground, when it plays). */
export function contestOdds(contestants: Contestant[], config: ResolvedConfig, groundAdd = 0): ContestOdds {
  const w = config.resolution.weights;
  const scores = contestants.map(
    (c) => w.distance * (1 - c.dist / c.catchRadiusYds) + w.closingSpeed * c.closingSpeed + w.attribute * c.contestAttribute + (c.bonus ?? 0),
  );
  const t = config.resolution.temperature;
  const base = config.resolution.groundScore;
  const g = base === null ? null : base + groundAdd;
  const max = Math.max(...scores, g ?? Number.NEGATIVE_INFINITY);
  const exps = scores.map((s) => det.exp((s - max) / t));
  const groundExp = g === null ? 0 : det.exp((g - max) / t);
  const sum = exps.reduce((a, b) => a + b, groundExp);
  const probabilities = exps.map((e) => e / sum);
  const ground = groundExp / sum;
  const order = scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
  const [first, second] = order;
  const tipped =
    !!first &&
    !!second &&
    contestants[first.i]?.side !== contestants[second.i]?.side &&
    first.s - second.s <= config.resolution.tipMargin;
  return { scores, probabilities, ground, tipped };
}

/**
 * The throw's effect on one contestant: a bullet is harder for the offense to
 * hold; a touch ball floats over a defender underneath it (between the QB and
 * the target), the more so the further underneath.
 */
function styleBonus(side: Side, pos: Vec, target: Vec, catchRadiusYds: number, flight: Flight, config: ResolvedConfig): number {
  const st = config.qb.throwStyles[flight.style];
  if (side === 'offense') return st.catchBonus;
  const len = distance(flight.from, target);
  if (len === 0 || st.overUnderneath === 0) return 0;
  const under = ((pos.x - target.x) * (flight.from.x - target.x) + (pos.y - target.y) * (flight.from.y - target.y)) / len;
  return -st.overUnderneath * clamp(under / catchRadiusYds, 0, 1);
}

/** Every disk (except `excludeId`) close enough to the target point to play the ball. */
export function contestantsAt(state: PlayState, target: Vec, config: ResolvedConfig, excludeId: string | null, flight: Flight | null = null): Contestant[] {
  const out: Contestant[] = [];
  for (const d of state.disks) {
    if (d.id === excludeId || (d.side === 'offense' && flight?.onlyOffenseId !== undefined && d.id !== flight.onlyOffenseId)) continue;
    const p = diskParams(config, d);
    const isTarget = d.id === flight?.onlyOffenseId;
    const scale = (isTarget ? (flight?.targetRadiusScale ?? 1) : 1) * (flight?.everyReachScale ?? 1);
    const boost = boostOf(flight, d.id);
    const edge = flight?.catchEdge?.id === d.id ? flight.catchEdge : null;
    const reach = Math.min(p.catchRadiusYds, config.resolution.incompleteRadiusYds) * scale * (boost?.reachScale ?? 1) * (edge?.reachScale ?? 1);
    const dist = distance(d.pos, target);
    if (dist > reach) continue;
    const closingSpeed = dist > 0 ? (d.vel.x * (target.x - d.pos.x) + d.vel.y * (target.y - d.pos.y)) / dist : 0;
    const playsMan = flight?.playMan?.includes(d.id) ?? false;
    const man = playsMan ? config.defense.catchPoint.manBonus : 0;
    // Playing a ball he could have gone up for without going up (`next.du.flat`; 0 unless engine-run defenders go up too).
    const flat = flight?.jumpable && d.side === 'defense' && !boost && !playsMan && config.next.du.enabled ? config.next.du.flat : 0;
    const bonus = (flight ? styleBonus(d.side, d.pos, target, p.catchRadiusYds, flight, config) : 0) + (isTarget ? (flight?.targetBonus ?? 0) : 0) + (boost?.bonus ?? 0) - flat + highPoint(d, config) + man + (edge?.bonus ?? 0) + (flight?.place ? placementEdge(d, target, flight.place, state, config) : 0) + (flight?.everyScore ?? 0);
    out.push({ id: d.id, side: d.side, dist, closingSpeed, contestAttribute: p.contestAttribute, catchRadiusYds: p.catchRadiusYds * scale * (boost?.reachScale ?? 1) * (edge?.reachScale ?? 1), bonus });
  }
  return out;
}

export interface ContestResult {
  kind: ContestKind;
  winnerId: string | null;
  /** The winner's probability. */
  odds: number | null;
  rng: number;
  /**
   * Nobody held on, and with dry hands the same roll is a catch by the offense: the weather's share of every man's
   * hands (`handsLost`) is what put it on the ground. Read for the words only (`PlayResult.weather`).
   */
  dryCatch?: true;
}

/** A ball in flight that both sides can play at its target (within catch radius + `slackYds`). */
export function isContested(state: PlayState, config: ResolvedConfig, slackYds: number): boolean {
  const ball = state.ball;
  if (ball.status !== 'inFlight') return false;
  let offense = false;
  let defense = false;
  for (const d of state.disks) {
    if (d.role === 'QB') continue;
    if (distance(d.pos, ball.to) > diskParams(config, d).catchRadiusYds + slackYds) continue;
    if (d.side === 'offense') offense = true;
    else defense = true;
  }
  return offense && defense;
}

/** The one resolution function: who comes down with the ball at `target`. */
export function resolveContest(state: PlayState, target: Vec, config: ResolvedConfig, excludeId: string | null, flight: Flight | null = null): ContestResult {
  const men = contestantsAt(state, target, config, excludeId, flight);
  const contestants = config.next.st.enabled && flight ? starContest(men, state, flight.from, target, config) : men;
  if (contestants.length === 0) return { kind: 'noContest', winnerId: null, odds: null, rng: state.rng };
  if (config.resolution.winner === 'nearest') {
    // The ball reaches the closest man first. "Odds" = how clear it was: 1 alone, ½ when the next man was as close.
    const [first, second] = [...contestants].sort((a, b) => a.dist - b.dist);
    if (!first) return { kind: 'noContest', winnerId: null, odds: null, rng: state.rng };
    const odds = second ? second.dist / Math.max(1e-9, first.dist + second.dist) : 1;
    return { kind: first.side === 'offense' ? 'receiverWins' : 'defenderWins', winnerId: first.id, odds, rng: state.rng };
  }
  const { probabilities, tipped } = contestOdds(contestants, config, flight?.catchEdge?.ground);
  if (tipped) return { kind: 'tipped', winnerId: null, odds: null, rng: state.rng };
  const draw = nextFloat(state.rng);
  let acc = 0;
  // Past every contestant: the ground won (nobody held on).
  let w = config.resolution.groundScore === null ? contestants.length - 1 : -1;
  for (let i = 0; i < contestants.length; i++) {
    acc += probabilities[i] ?? 0;
    if (draw.value < acc) {
      w = i;
      break;
    }
  }
  const winner = contestants[w];
  if (!winner) return { kind: 'noContest', winnerId: null, odds: null, rng: draw.state, ...(w === -1 && dryCatch(contestants, draw.value, config, flight?.catchEdge?.ground) ? { dryCatch: true as const } : {}) };
  const boost = boostOf(flight, winner.id);
  const usual = boost?.interceptChance ?? flight?.interceptChance ?? (flight?.playMan?.includes(winner.id) ? config.defense.catchPoint.manInterceptChance : config.resolution.interceptChance);
  // A man playing the receiver, not the ball, is no hawk on it.
  const interceptChance = config.next.st.enabled && !flight?.playMan?.includes(winner.id) ? hawkChance(state, winner.id, usual, config) : usual;
  if (winner.side === 'defense' && interceptChance < 1) {
    // He got there first: does he hold on, or knock it away?
    const pick = nextFloat(draw.state);
    if (pick.value >= interceptChance) return { kind: 'tipped', winnerId: null, odds: null, rng: pick.state };
    return { kind: 'defenderWins', winnerId: winner.id, odds: probabilities[w] ?? null, rng: pick.state };
  }
  const kind = winner.side === 'offense' ? 'receiverWins' : 'defenderWins';
  return { kind, winnerId: winner.id, odds: probabilities[w] ?? null, rng: draw.state };
}

/**
 * The same roll with the weather's share of every man's hands given back: does an offense man come down with it? No
 * roll is spent and nothing is changed; false with no weather on the hands.
 */
function dryCatch(contestants: Contestant[], roll: number, config: ResolvedConfig, groundAdd?: number): boolean {
  const lost = handsLost(config);
  if (!(lost > 0)) return false;
  const { probabilities } = contestOdds(contestants.map((c) => ({ ...c, contestAttribute: c.contestAttribute + lost })), config, groundAdd);
  let acc = 0;
  for (let i = 0; i < contestants.length; i++) {
    acc += probabilities[i] ?? 0;
    if (roll < acc) return contestants[i]!.side === 'offense';
  }
  return false;
}

/**
 * The catch-point odds for one defender (`defense.catchPoint`, decision `catchPoint` order: ball, man) from the model's
 * call (the ball), the man's prior and his record.
 */
export function catchPointOdds(config: ResolvedConfig, record?: Tendencies): number[] {
  const C = config.defense.catchPoint;
  const e = shrunkEpaEdges(record, 'catchPoint', C);
  return softmax([C.modelWeight, C.manPrior].map((x, i) => x + Math.max(-C.maxShift, Math.min(C.maxShift, C.leanPerEpa * (e[i] ?? 0)))));
}

/**
 * Each engine-run defender in reach of a thrown ball at its target calls ball or man (a seeded roll each, in contest
 * order, written down as his `catchPoint` decision). The state with the rolls spent and the decisions, and who plays
 * the man. Off, `nearest` resolution or nobody in reach: the state as it was, nobody.
 */
export function catchPointCalls(state: PlayState, target: Vec, config: ResolvedConfig, excludeId: string | null, flight: Flight, humanId: string | null, wentUp: readonly string[] = []): { state: PlayState; playMan: string[] } {
  const C = config.defense.catchPoint;
  if (!C.enabled || config.resolution.winner === 'nearest') return { state, playMan: [] };
  let s = state;
  const playMan: string[] = [];
  for (const c of contestantsAt(state, target, config, excludeId, flight)) {
    // A man who has gone up for it (`next.du.ai`) has said how he plays it.
    if (c.side !== 'defense' || c.id === humanId || wentUp.includes(c.id)) continue;
    const odds = catchPointOdds(config, state.tendencies?.[c.id]);
    const roll = nextFloat(s.rng);
    const option = roll.value < (odds[0] ?? 1) ? 0 : 1;
    if (option === 1) playMan.push(c.id);
    s = noteDecision({ ...s, rng: roll.state }, [c.id, 'catchPoint', option]);
  }
  return { state: s, playMan };
}
