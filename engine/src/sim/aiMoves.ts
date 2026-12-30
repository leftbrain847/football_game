/**
 * The AI move chooser (`config.moves.ai`): an engine-run carrier (`yac.carrier.control: 'auto'`, every carrier no
 * person is driving) makes moves through the same `startMove` a person's input reaches, with the same cooldowns,
 * stamina and odds.
 *
 * Each tick: the tackler who reaches him soonest (`threatOf`). The first time a man comes inside `ai.seeMs` and is
 * closing, the carrier decides on him once (seeded): whether to try a move (`ai.attempt`, by what the move he'd pick is
 * worth on this man in expected points over no move, `ai.value`), which one (`ai.lean`: log-weights from each move's odds on this man, the two men's real weights,
 * his height, his ratings and the angle), and when (the middle of the move's window plus a timing error that shrinks with his awareness).
 * When the tackler is that close he sends it, a juke, spin or stiff-arm to the side where the two stand then
 * (`aiMoveSide`: no roll). A carrier a person drives never gets here. Each move's odds are the
 * model's (`moveChance`), shrunk toward his own record when the setup carries one (`ai.learn`, `PlaySetup.moveRecords`):
 * a back whose trucks keep working trucks more, one whose jukes keep failing tries fewer.
 *
 * `ai.ev.enabled` (off until its re-pin): the decision is made by expected points instead (`evChoice`): the option
 * worth the most among no move and each kind: a kind's worth is its odds of beating this man, of being held and of
 * never being sent, each times what that was measured to be worth, plus what the league's house rules pay for it
 * (sim/moveRules.ts). No roll on the choice.
 */
import type { ResolvedConfig } from '../config/game';
import { AI_MOVE_KINDS, AI_SIDED_KINDS, evCellIndex, type AiMoveKind, type AiSidedKind, type MoveKind } from '../config/moves';
import { DECISIONS, type Tendencies } from '../config/learning';
import { noteDecision, shrunkEpaEdges, tendencyOf } from './learning';
import * as det from '../math/det';
import { nextFloat } from '../math/rng';
import { massUnits, weightEdgeUnits } from './body';
import { inchesOver } from './height';
import { canMove, carrierOf, headingOf, hopShare, moveChance, staminaAt, startMove, threatOf, timingShare, type Threat } from './moves';
import { passYds, tackleReach } from './yac';
import { evMeasured, NO_PLAY, rulePay, type MoveOdds, type MoveOption } from './moveRules';
import { chainOdds } from './next/bc_chain';
import { ratingDelta } from './ratings';
import type { AiMoveMemory, PlaySoFar, PlayState, Stone } from './state';
import { diskOf } from './state';

/** Whether the chooser runs for this play's carrier at all. */
export const aiMovesOn = (config: ResolvedConfig): boolean => config.moves.enabled && config.moves.ai.enabled && config.yac.carrier.control === 'auto';

/**
 * The share of a kind's odds he can count on for a man arriving in `contactMs` (`moves.contact`): he sends it at his
 * aim (the middle of its window plus `timing.biasMs`) or now, if the man is already closer than that, and the move is
 * worth its window's share and the share of its hop made by then. A man seen late leaves no time for a juke.
 */
export function planShare(kind: AiMoveKind, contactMs: number, config: ResolvedConfig): number {
  const spec = config.moves.moves[kind], w = spec.window;
  if (!w) return 1;
  const at = Math.min(contactMs, (w.fromMs + w.toMs) / 2 + config.moves.ai.timing.biasMs);
  return timingShare(at, w) * hopShare(spec, at);
}

/**
 * Each kind's chance to beat this tackler, timed perfectly (`moveChance`: weights, speed, ratings, the angle). With
 * `moves.contact` on and the time to contact given: times the share of it the time left allows (`planShare`).
 */
export function moveEstimates(carrier: Stone, tackler: Stone, threat: Pick<Threat, 'headOn' | 'closingYdsPerS'> & { contactMs?: number }, config: ResolvedConfig): Record<AiMoveKind, number> {
  const out = {} as Record<AiMoveKind, number>;
  const timed = config.moves.contact.enabled && threat.contactMs !== undefined ? threat.contactMs : null;
  for (const k of AI_MOVE_KINDS) out[k] = moveChance(config.moves.moves[k], carrier, tackler, threat, config, k) * (timed === null ? 1 : planShare(k, timed, config));
  return out;
}

/**
 * The log-weight of each kind for this carrier on this tackler (no roll: the odds `decide` draws from). `edges`: his
 * own record's EPA edge per option of the `move` decision (`shrunkEpaEdges`; index 0 is no move).
 */
export function moveLeans(carrier: Stone, tackler: Stone, threat: Pick<Threat, 'headOn' | 'closingYdsPerS'>, config: ResolvedConfig, est: Record<AiMoveKind, number> = moveEstimates(carrier, tackler, threat, config), edges?: readonly number[]): Record<AiMoveKind, number> {
  const A = config.moves.ai;
  const r = config.ratings;
  const edge = weightEdgeUnits(carrier, tackler, config);
  const own = massUnits(carrier, config);
  const inch = inchesOver(carrier, config);
  const square = Math.max(0, threat.headOn);
  const out = {} as Record<AiMoveKind, number>;
  for (const k of AI_MOVE_KINDS) {
    const L = A.lean[k];
    let w = L.prior + L.perChance * est[k] + L.perWeightUnit * edge + L.perOwnUnit * own + L.perInch * inch + L.perSquare * square;
    for (const [key, x] of Object.entries(L.ratings) as [keyof typeof L.ratings, number][]) w += x * ratingDelta(carrier, key, r);
    const e = edges?.[MOVE_OPTIONS.indexOf(k)] ?? 0;
    if (e) w += clampShift(A.learn.leanPerEpa * e, A.learn.maxShift);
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

/**
 * What each kind is worth on this man, in expected points against taking him on with no move (`moves.ai.value`):
 * its odds of beating him (the estimate × `hit`) × the points a win adds, minus the odds it fails × what a failed move costs.
 */
export function kindValues(est: Record<AiMoveKind, number>, config: ResolvedConfig): Record<AiMoveKind, number> {
  const out = {} as Record<AiMoveKind, number>;
  for (const k of AI_MOVE_KINDS) {
    const v = config.moves.ai.value[k];
    const w = Math.max(0, Math.min(1, est[k] * v.hit));
    out[k] = w * v.gain - (1 - w) * v.cost;
  }
  return out;
}

/** What a move on this man is worth to him, in expected points over no move: each kind's value × the odds he picks it. */
export const moveValue = (values: Record<AiMoveKind, number>, odds: readonly number[]): number => AI_MOVE_KINDS.reduce((a, k, i) => a + values[k] * odds[i]!, 0);

/**
 * The chance he tries a move on a tackler at all, by what it's worth in expected points over no move (`value`,
 * `moveValue`), his ratings, and `shift`: logits his own record adds (`aiChoice`).
 */
export function attemptChance(carrier: Stone, value: number, config: ResolvedConfig, shift = 0): number {
  const a = config.moves.ai.attempt;
  let p = a.min + (a.max - a.min) / (1 + det.exp(-(a.perValue * (value - a.pivot) + shift)));
  for (const [k, w] of Object.entries(a.ratings) as [keyof typeof a.ratings, number][]) p += w * ratingDelta(carrier, k, config.ratings);
  return Math.max(a.min, Math.min(a.max, p));
}

/** The `move` decision's options (config/learning.ts `DECISIONS.move`): 0 is no move, then the kinds. */
const MOVE_OPTIONS: readonly string[] = DECISIONS.move;
const clampShift = (x: number, max: number): number => Math.max(-max, Math.min(max, x));

/**
 * Everything the chooser weighs on one tackler: each kind's odds (`est`) and worth in points over no move (`values`),
 * his record's EPA edges (`edges`, by `DECISIONS.move` option), the lean odds, what the move he'd pick is worth
 * (`value`, points over no move) and the chance he tries one (`attempt`).
 */
export function aiChoice(carrier: Stone, tackler: Stone, threat: Pick<Threat, 'headOn' | 'closingYdsPerS'>, config: ResolvedConfig, record?: Tendencies): { est: Record<AiMoveKind, number>; values: Record<AiMoveKind, number>; edges: number[]; odds: number[]; value: number; attempt: number } {
  const L = config.moves.ai.learn;
  const est = moveEstimates(carrier, tackler, threat, config);
  const edges = shrunkEpaEdges(record, 'move', L);
  const odds = leanOdds(moveLeans(carrier, tackler, threat, config, est, edges));
  const values = kindValues(est, config);
  const value = moveValue(values, odds);
  // His moves' edge (as he'd pick them) over his no-move plays, in points a play.
  const moved = AI_MOVE_KINDS.reduce((a, k, i) => a + odds[i]! * edges[MOVE_OPTIONS.indexOf(k)]!, 0);
  const shift = edges.some((e) => e !== 0) ? clampShift(L.attemptPerEpa * (moved - edges[0]!), L.maxShift) : 0;
  return { est, values, edges, odds, value, attempt: attemptChance(carrier, value, config, shift) };
}

/**
 * Room behind the man: how far from the carrier the nearest other defender not behind him is, in yards (none:
 * Infinity). `behindYds` (`moves.ai.ev.behindYds`): a man up to this far back of the carrier still counts as ahead.
 */
export function roomBehind(state: Pick<PlayState, 'disks'>, carrier: Stone, tackler: Stone, behindYds: number): number {
  let room = Number.POSITIVE_INFINITY;
  for (const d of state.disks) {
    if (d.side !== 'defense' || d.id === tackler.id || d.pos.y <= carrier.pos.y - behindYds) continue;
    room = Math.min(room, det.hypot(d.pos.x - carrier.pos.x, d.pos.y - carrier.pos.y));
  }
  return room;
}

/** Whether he will have recovered from his last move by the time the man arrives (`contactMs`; not given: yes). */
export function readyBy(state: Pick<PlayState, 'moves' | 'timeMs'>, carrier: Stone, contactMs?: number): boolean {
  const m = state.moves;
  if (!m || m.carrierId !== carrier.id || contactMs === undefined) return true;
  return m.cooldownUntilMs <= state.timeMs + contactMs;
}

/** The carrier's weight class for the expected-points table (0 light, 1 middle, 2 heavy; `moves.ai.ev.weightCutsLb`). No body: his position's neutral weight. */
export function evWeightClass(carrier: Pick<Stone, 'role' | 'body'>, config: ResolvedConfig): number {
  const [light, heavy] = config.moves.ai.ev.weightCutsLb;
  const lb = carrier.body?.weightLb ?? config.body.neutral[carrier.role].weightLb;
  return lb < light ? 0 : lb >= heavy ? 2 : 1;
}

/** The table's cell for this carrier on this man (`config/moves.ts` `evCellIndex`): his weight class, open field behind the man or help, square on or off his line. */
export function evCellOf(carrier: Pick<Stone, 'role' | 'body'>, room: number, headOn: number, config: ResolvedConfig): number {
  const E = config.moves.ai.ev;
  return evCellIndex(evWeightClass(carrier, config), room >= E.openYds, headOn >= E.squareOn);
}

/**
 * The choice by expected points (`moves.ai.ev`, config/moves.ts has the model). For each kind: `odds`, the chances he
 * beats this man, is held, or never sends it; `base`, what that is worth over no move (`beat` × the cell's `gain` −
 * `held` × the cell's cost of being held; `cell`: who is carrying and where, `evCellOf`); `pay`, what the house rules
 * add for the option over no move (`rulePay`). `ev` = `base` + `pay`; no move is 0. `pick`: the highest, the earlier
 * option on a tie. `fresh`: each kind's stamina share (1 when not given). With `ev.record` his own record of wins
 * moves the odds he gives himself (`ownWins`).
 */
export function evChoice(state: PlayState, carrier: Stone, tackler: Stone, threat: Pick<Threat, 'headOn' | 'closingYdsPerS'> & { contactMs?: number }, config: ResolvedConfig, soFar: PlaySoFar = state.soFar ?? NO_PLAY, fresh?: Readonly<Record<AiMoveKind, number>>): { odds: Record<AiMoveKind, MoveOdds>; /** The model's chance to win each kind once sent, his own record left out. */ given: Record<AiMoveKind, number>; open: boolean; cell: number; base: Record<MoveOption, number>; pay: Record<MoveOption, number>; ev: Record<MoveOption, number>; pick: MoveOption } {
  const E = config.moves.ai.ev, M = evMeasured(config);
  const est = moveEstimates(carrier, tackler, threat, config);
  const ready = readyBy(state, carrier, threat.contactMs);
  const room = roomBehind(state, carrier, tackler, E.behindYds);
  const cell = evCellOf(carrier, room, threat.headOn, config);
  const odds = {} as Record<AiMoveKind, MoveOdds>, given = {} as Record<AiMoveKind, number>;
  const own = E.record.enabled ? state.tendencies?.[carrier.id] : undefined;
  for (const k of AI_MOVE_KINDS) {
    const V = M.value[k][cell]!;
    const sent = ready ? Math.max(0, Math.min(1, V.sent)) : 0;
    let beat = Math.min(sent, Math.max(0, est[k] * V.hit * (fresh?.[k] ?? 1)));
    given[k] = sent > 0 ? beat / sent : 0;
    // What his own moves have shown him (`record`): the odds he gives himself, not the odds he has.
    if (own) beat = Math.min(sent, Math.max(0, beat + sent * ownWins(own, k, E.record.priorTries)));
    odds[k] = { beat, held: sent - beat, unsent: 1 - sent };
  }
  const paid = rulePay(state, carrier, odds, soFar, config);
  const base = { none: 0 } as Record<MoveOption, number>;
  const pay = { none: 0 } as Record<MoveOption, number>;
  const ev = { none: 0 } as Record<MoveOption, number>;
  let pick: MoveOption = 'none';
  for (const k of AI_MOVE_KINDS) {
    const V = M.value[k][cell]!;
    base[k] = odds[k].beat * V.gain - odds[k].held * V.held;
    pay[k] = paid[k] - paid.none;
    ev[k] = base[k] + pay[k];
    if (ev[k] > ev[pick]) pick = k;
  }
  return { odds, given, open: room >= E.openYds, cell, base, pay, ev, pick };
}

/** His wins on a kind beyond what was expected, a try, shrunk toward none as if by `priorTries` ordinary tries (`moves.ai.ev.record`). */
export function ownWins(record: Tendencies | undefined, kind: AiMoveKind, priorTries: number): number {
  const [n, won] = tendencyOf(record, 'moveWon', DECISIONS.moveWon.indexOf(kind));
  const tries = Math.max(0, priorTries) + n;
  return tries > 0 ? won / 100 / tries : 0;
}

/** The share of each kind his stamina covers right now (`startMove`'s `fresh`). */
export function freshNow(state: PlayState, carrier: Stone, config: ResolvedConfig): Record<AiMoveKind, number> {
  const stamina = staminaAt(state.moves, carrier.id, state.timeMs, config);
  const out = {} as Record<AiMoveKind, number>;
  for (const k of AI_MOVE_KINDS) {
    const cost = config.moves.moves[k].cost;
    out[k] = cost > 0 ? Math.min(1, stamina / cost) : 1;
  }
  return out;
}

/** His timing error's spread, ms: smaller the better he reads the play. */
export function timingSdMs(carrier: Stone, config: ResolvedConfig): number {
  const t = config.moves.ai.timing;
  return Math.max(t.minSdMs, t.sdMs * (1 - t.perAwareness * ratingDelta(carrier, 'awareness', config.ratings)));
}

const isSided = (k: MoveKind): k is AiSidedKind => (AI_SIDED_KINDS as readonly MoveKind[]).includes(k);

/**
 * The way an engine-run carrier takes a move on this tackler (+1 his right, −1 his left; undefined for a move with no
 * side), from where the two stand (`moves.ai.side`; no roll, so the play's rng is untouched). His right is his heading
 * turned clockwise. A tackler off his line by `squareYds` or more has a side: the juke and the spin go away from it,
 * the stiff-arm's arm toward it (`rule`). A square one: the move goes to the open field (more room to that sideline;
 * so the stiff-arm is the inside arm), and dead in the middle, his right.
 */
export function aiMoveSide(move: MoveKind, carrier: Stone, tackler: Stone, config: ResolvedConfig): -1 | 1 | undefined {
  if (!isSided(move)) return undefined;
  const S = config.moves.ai.side;
  const h = headingOf(carrier);
  // Where he comes from: his spot `fromS` back along his path relative to the carrier.
  const ox = tackler.pos.x - carrier.pos.x - (tackler.vel.x - carrier.vel.x) * S.fromS;
  const oy = tackler.pos.y - carrier.pos.y - (tackler.vel.y - carrier.vel.y) * S.fromS;
  const across = ox * h.y - oy * h.x;
  if (Math.abs(across) >= S.squareYds) {
    const his: -1 | 1 = across > 0 ? 1 : -1;
    return S.rule[move] === 'toward' ? his : his === 1 ? -1 : 1;
  }
  // The field's middle, across his line: positive when it lies to his right.
  const middle = (config.sport.field.widthYds / 2 - carrier.pos.x) * h.y;
  return middle < 0 ? -1 : 1;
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
  let move: AiMoveKind | null = null, won: number | undefined;
  if (config.moves.ai.ev.enabled) {
    // By expected points: no roll on the choice.
    const { pick, given } = evChoice(state, carrier, tackler, threat, config, state.soFar ?? NO_PLAY, freshNow(state, carrier, config));
    move = pick === 'none' ? null : pick;
    if (move && config.moves.ai.ev.record.enabled) won = given[move];
  } else {
    const choice = aiChoice(carrier, tackler, threat, config, state.tendencies?.[carrier.id]);
    if (roll() < choice.attempt) {
      const odds = choice.odds;
      const pick = roll();
      let acc = 0;
      move = AI_MOVE_KINDS[AI_MOVE_KINDS.length - 1]!;
      for (let i = 0; i < AI_MOVE_KINDS.length; i++) {
        acc += odds[i]!;
        if (pick < acc) {
          move = AI_MOVE_KINDS[i]!;
          break;
        }
      }
    }
  }
  if (move) {
    const w = config.moves.moves[move].window;
    // A normal error from three uniforms (sd of their sum is 1/2).
    const z = (roll() + roll() + roll() - 1.5) * 2;
    const fireAtMs = (w ? (w.fromMs + w.toMs) / 2 : 0) + config.moves.ai.timing.biasMs + z * timingSdMs(carrier, config);
    plan = { defenderId: tackler.id, move, fireAtMs, ...(won !== undefined ? { won } : {}) };
  }
  // Written down for his record (the host adds the play's EPA): no move (0) or the kind he picked.
  const decided = noteDecision(state, [carrier.id, 'move', plan ? MOVE_OPTIONS.indexOf(plan.move) : 0]);
  return { ...decided, rng, aiMove: { carrierId: carrier.id, seen, plan } };
}

/**
 * When he decides on a man (`moves.contact`): not when he first sees him (`seeMs`) but once contact is as near as the
 * earliest any kind is aimed (the middle of its window, where `decide` aims it): the last moment every move can
 * still be made on time. Before that most men he sees never reach him.
 */
export function decideMs(config: ResolvedConfig): number {
  let ms = 0;
  for (const k of AI_MOVE_KINDS) {
    const w = config.moves.moves[k].window;
    ms = Math.max(ms, (w ? (w.fromMs + w.toMs) / 2 : 0) + config.moves.ai.timing.biasMs);
  }
  return ms;
}

/** Will this man get to him if both keep their lines (`moves.contact`): his run brings him inside his own reach (`passYds`). */
export const reaches = (tackler: Stone, carrier: Stone, config: ResolvedConfig): boolean => passYds(tackler, carrier) <= tackleReach(config, carrier, tackler);

type Plan = NonNullable<AiMoveMemory['plan']>;
/** The move just sent written down for his record: beat the man he aimed it at (1) or not (0), less the chance he was given. */
function noteWin(after: PlayState, before: PlayState, carrierId: string, plan: Plan, config: ResolvedConfig): PlayState {
  const e = after.events.slice(before.events.length).find((x) => x.type === 'move');
  const option = (DECISIONS.moveWon as readonly string[]).indexOf(plan.move);
  if (e?.type !== 'move' || option < 0) return after;
  const beat = e.outcome === 'beat' && e.defenderId === plan.defenderId ? 1 : 0;
  // A move he has used already this carry, or chained on, was worth less from the start: that is no news about him.
  const given = (plan.won ?? 0) * chainOdds(before, carrierId, plan.move, config);
  return noteDecision(after, [carrierId, 'moveWon', option, Math.round(100 * (beat - given))]);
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
  if (!mem.seen.includes(threat.defenderId) && threat.contactMs <= (config.moves.contact.enabled ? decideMs(config) : A.seeMs) && threat.closingYdsPerS >= A.minClosingYdsPerS) {
    const tackler = diskOf(s.disks, threat.defenderId);
    // `moves.contact`: a man whose run takes him past is not decided on (yet): running on is what beats him.
    if (tackler && (!config.moves.contact.enabled || reaches(tackler, carrier, config))) {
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
  if (canMove(s, config, plan.move)) {
    const tackler = diskOf(s.disks, plan.defenderId);
    const dir = tackler ? aiMoveSide(plan.move, carrier, tackler, config) : undefined;
    const sent = startMove(s, plan.move, dir, config);
    return { ...(plan.won === undefined ? sent : noteWin(sent, s, carrier.id, plan as Plan, config)), aiMove: { ...mem, plan: null } };
  }
  return threat.contactMs < tick ? { ...s, aiMove: { ...mem, plan: null } } : s;
}
