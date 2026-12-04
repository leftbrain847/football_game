/**
 * The AI move chooser (`config.moves.ai`): an engine-run carrier (`yac.carrier.control: 'auto'`, every carrier no
 * person is driving) makes moves through the same `startMove` a person's input reaches, with the same cooldowns,
 * stamina and odds.
 *
 * Each tick: the tackler who reaches him soonest (`threatOf`). The first time a man comes inside `ai.seeMs` and is
 * closing, the carrier decides on him once (seeded): whether to try a move (`ai.attempt`, by his ratings), which one
 * (`ai.lean`: log-weights from the move's own odds on this man, the two men's real weights, his height, his ratings
 * and the angle), and when (the middle of the move's window plus a timing error that shrinks with his awareness).
 * When the tackler is that close he sends it. A carrier a person drives never gets here.
 */
import type { ResolvedConfig } from '../config/game';
import { AI_MOVE_KINDS, type AiMoveKind } from '../config/moves';
import * as det from '../math/det';
import { nextFloat } from '../math/rng';
import { massUnits, weightEdgeUnits } from './body';
import { inchesOver } from './height';
import { canMove, carrierOf, headingOf, moveChance, startMove, threatOf, type Threat } from './moves';
import { ratingDelta } from './ratings';
import type { AiMoveMemory, PlayState, Stone } from './state';
import { diskOf } from './state';

/** Whether the chooser runs for this play's carrier at all. */
export const aiMovesOn = (config: ResolvedConfig): boolean => config.moves.enabled && config.moves.ai.enabled && config.yac.carrier.control === 'auto';

/** The log-weight of each kind for this carrier on this tackler (no roll: the odds `chooseMove` draws from). */
export function moveLeans(carrier: Stone, tackler: Stone, threat: Pick<Threat, 'headOn' | 'closingYdsPerS'>, config: ResolvedConfig): Record<AiMoveKind, number> {
  const A = config.moves.ai;
  const r = config.ratings;
  const edge = weightEdgeUnits(carrier, tackler, config);
  const own = massUnits(carrier, config);
  const inch = inchesOver(carrier, config);
  const square = Math.max(0, threat.headOn);
  const out = {} as Record<AiMoveKind, number>;
  for (const k of AI_MOVE_KINDS) {
    const L = A.lean[k];
    let w = L.prior + L.perChance * moveChance(config.moves.moves[k], carrier, tackler, threat, config, k) + L.perWeightUnit * edge + L.perOwnUnit * own + L.perInch * inch + L.perSquare * square;
    for (const [key, x] of Object.entries(L.ratings) as [keyof typeof L.ratings, number][]) w += x * ratingDelta(carrier, key, r);
    out[k] = w;
  }
  return out;
}

/** Odds from log-weights (softmax), in `AI_MOVE_KINDS` order. */
export function leanOdds(leans: Record<AiMoveKind, number>): number[] {
  const top = Math.max(...AI_MOVE_KINDS.map((k) => leans[k]));
  const e = AI_MOVE_KINDS.map((k) => det.exp(leans[k] - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / sum);
}

/** The chance he tries a move on a tackler at all. */
export function attemptChance(carrier: Stone, config: ResolvedConfig): number {
  const a = config.moves.ai.attempt;
  let p = a.base;
  for (const [k, w] of Object.entries(a.ratings) as [keyof typeof a.ratings, number][]) p += w * ratingDelta(carrier, k, config.ratings);
  return Math.max(a.min, Math.min(a.max, p));
}

/** His timing error's spread, ms: smaller the better he reads the play. */
export function timingSdMs(carrier: Stone, config: ResolvedConfig): number {
  const t = config.moves.ai.timing;
  return Math.max(t.minSdMs, t.sdMs * (1 - t.perAwareness * ratingDelta(carrier, 'awareness', config.ratings)));
}

const memoryOf = (state: PlayState, carrierId: string): AiMoveMemory =>
  state.aiMove && state.aiMove.carrierId === carrierId ? state.aiMove : { carrierId, seen: [], plan: null };

/** Decide on a tackler (once): maybe a plan. Draws its rolls from the play's rng. */
function decide(state: PlayState, carrier: Stone, tackler: Stone, threat: Threat, mem: AiMoveMemory, config: ResolvedConfig): PlayState {
  let rng = state.rng;
  const roll = (): number => {
    const x = nextFloat(rng);
    rng = x.state;
    return x.value;
  };
  const seen = [...mem.seen, tackler.id];
  let plan: AiMoveMemory['plan'] = null;
  if (roll() < attemptChance(carrier, config)) {
    const odds = leanOdds(moveLeans(carrier, tackler, threat, config));
    const pick = roll();
    let acc = 0;
    let move: AiMoveKind = AI_MOVE_KINDS[AI_MOVE_KINDS.length - 1]!;
    for (let i = 0; i < AI_MOVE_KINDS.length; i++) {
      acc += odds[i]!;
      if (pick < acc) {
        move = AI_MOVE_KINDS[i]!;
        break;
      }
    }
    const w = config.moves.moves[move].window;
    // A normal error from three uniforms (sd of their sum is 1/2).
    const z = (roll() + roll() + roll() - 1.5) * 2;
    const fireAtMs = (w ? (w.fromMs + w.toMs) / 2 : 0) + config.moves.ai.timing.biasMs + z * timingSdMs(carrier, config);
    // A juke steps away from the side he's coming from (his right is the heading turned clockwise).
    const h = headingOf(carrier);
    const across = (tackler.pos.x - carrier.pos.x) * h.y - (tackler.pos.y - carrier.pos.y) * h.x;
    plan = { defenderId: tackler.id, move, dir: move === 'juke' ? (across > 0 ? -1 : 1) : undefined, fireAtMs };
  }
  return { ...state, rng, aiMove: { carrierId: carrier.id, seen, plan } };
}

/** One tick of the chooser (before the players move, like a person's input). */
export function aiMoveTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (!aiMovesOn(config) || state.phase !== 'live' || !state.yac || state.ball.status !== 'held') return state;
  const carrier = carrierOf(state);
  if (!carrier || carrier.side !== 'offense') return state;
  const threat = threatOf(state, config);
  if (!threat) return state;
  const A = config.moves.ai;
  let s = state;
  let mem = memoryOf(s, carrier.id);
  if (!mem.seen.includes(threat.defenderId) && threat.contactMs <= A.seeMs && threat.closingYdsPerS >= A.minClosingYdsPerS) {
    const tackler = diskOf(s.disks, threat.defenderId);
    if (tackler) {
      s = decide(s, carrier, tackler, threat, mem, config);
      mem = s.aiMove!;
    }
  }
  const plan = mem.plan;
  // He goes on the tick nearest his aim; aimed past contact, on the last tick before the man reaches him (late: the
  // window says how late).
  const tick = config.sim.tickMs;
  if (!plan || plan.defenderId !== threat.defenderId || (threat.contactMs > plan.fireAtMs + tick / 2 && threat.contactMs >= tick)) return s;
  // Send it now if he can (a move still cooling down: he waits, and gives up once the man is on him).
  if (canMove(s, config, plan.move)) return { ...startMove(s, plan.move, plan.dir, config), aiMove: { ...mem, plan: null } };
  return threat.contactMs < tick ? { ...s, aiMove: { ...mem, plan: null } } : s;
}
