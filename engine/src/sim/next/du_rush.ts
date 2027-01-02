import type { ResolvedConfig } from '../../config/game';
import { RUSH_MOVES, type DefMove, type DuRushMove } from '../../config/next/du';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { clamp, distance, type Vec } from '../../math/vec';
import { sideDraw } from '../learning';
import { ratingDelta } from '../ratings';
import type { Engagement, HumanDefender, PlayState, Stone } from '../state';
import { handsUp } from './du_ball';
import { ballHolder, engagementDiff, engagementOf, lineActive } from '../trenches';

/**
 * Rushing the passer yourself (`next.du`): swim, rip, bull and spin on the d-pad while your man is blocked, timed off
 * the blocker's hands, with a counter once he has overset. The same moves get him off a run block.
 *
 * The blocker is a small readable opponent (`HumanDefender.rush`): when his next punch lands, which way he leans, and
 * whether he has sat down against a bull. All of it follows from the play's state and seed; only a press spends a roll.
 */
export interface DuRush {
  /** The engagement this reads (its blocker and when it began); a new block starts his hands over. */
  blockerId: string;
  sinceMs: number;
  /** When his next punch lands, ms. */
  punchMs: number;
  /** When his last one landed, ms (absent: none yet). */
  lastMs?: number;
  /** −1…1: how far he leans to the rusher's side (+ is the +side of `acrossOf`), and until when a beaten-to-the-spot lean holds. */
  lean: number;
  overUntilMs: number;
  /** He has sat down against a bull until this, ms; a bull that works drives him until `driveUntilMs`. */
  anchorUntilMs: number;
  driveUntilMs: number;
  /** How often each move has been tried this play. */
  used: Partial<Record<DuRushMove, number>>;
}

interface Block {
  me: Stone;
  human: HumanDefender;
  e: Engagement;
  blockers: Stone[];
  ball: Stone;
}

/** Your man's block, if he is in one the trenches run. */
function blockOf(state: PlayState): Block | null {
  const human = state.human;
  if (!human || state.phase !== 'live' || !lineActive(state)) return null;
  const e = engagementOf(state.line, human.id);
  const ball = ballHolder(state);
  if (!e || e.rusherId !== human.id || !ball) return null;
  const me = state.disks.find((d) => d.id === human.id);
  const blockers = e.blockerIds.map((id) => state.disks.find((d) => d.id === id)).filter((b): b is Stone => !!b);
  return me && blockers.length > 0 ? { me, human, e, blockers, ball } : null;
}

/** From the block toward the ball (toward the offense's end line when he is on top of it). */
function towardOf(b: Block): Vec {
  const dx = b.ball.pos.x - b.e.contact.x, dy = b.ball.pos.y - b.e.contact.y;
  const len = det.hypot(dx, dy);
  return len < 1e-6 ? { x: 0, y: -1 } : { x: dx / len, y: dy / len };
}

/**
 * Across the block: a quarter turn from `toward`, so it swings round with him as he bends the edge and never jumps to
 * the other side. The field's right (+x) for a rusher in front of the ball.
 */
const acrossOf = (toward: Vec): Vec => ({ x: -toward.y, y: toward.x });

/** The side of `across` that is the field's left or right (`dir`); only a rusher the ball has got behind has them the other way round. */
const sideOf = (across: Vec, dir: -1 | 1): -1 | 1 => (across.x < -0.25 ? (-dir as -1 | 1) : dir);

/** How far a press now is from the best moment, ms: + too soon (for the next punch), − too late (for the one just gone), whichever is nearer. */
function rushOff(rush: Pick<DuRush, 'punchMs' | 'lastMs'>, now: number, config: ResolvedConfig): number {
  const ideal = config.next.du.rush.hands.idealMs;
  const next = rush.punchMs - now - ideal, last = rush.lastMs === undefined ? -Infinity : rush.lastMs - now - ideal;
  return Math.abs(last) < Math.abs(next) ? last : next;
}

/** Timing 0–1 for a press now: 1 at `idealMs` before a punch lands, 0 from `windowMs` either side of that. */
export const rushTiming = (rush: Pick<DuRush, 'punchMs' | 'lastMs'>, now: number, config: ResolvedConfig): number =>
  clamp(1 - Math.abs(rushOff(rush, now, config)) / Math.max(1, config.next.du.rush.hands.windowMs), 0, 1);

/** What the blocker shows the person right now (the screen's cue), or `null` while he isn't blocked or the feature is off. */
export interface DuRushCue {
  blockerId: string;
  /** Until the best moment to press, ms (below 0: just gone). */
  bestInMs: number;
  timing: number;
  lean: number;
  /** The way + lean is, on the field (unit). */
  across: Vec;
  anchored: boolean;
  /** A move can start now. */
  ready: boolean;
}

export function duRushCue(state: PlayState, config: ResolvedConfig): DuRushCue | null {
  if (!config.next.du.enabled) return null;
  const b = blockOf(state);
  const r = b?.human.rush;
  if (!b || !r || r.blockerId !== b.e.blockerIds[0] || r.sinceMs !== b.e.sinceMs) return null;
  const now = state.timeMs;
  return {
    blockerId: r.blockerId,
    bestInMs: r.punchMs - config.next.du.rush.hands.idealMs - now,
    timing: rushTiming(r, now, config),
    lean: r.lean,
    across: acrossOf(towardOf(b)),
    anchored: r.anchorUntilMs > now,
    ready: now >= b.human.moveReadyMs,
  };
}

/** The chance a move works now, to `side` (−1 / +1 along `acrossOf`), pressed with timing `q`. */
export function rushChance(b: { me: Stone; blockers: Stone[] }, move: DuRushMove, side: -1 | 1, q: number, rush: DuRush, state: PlayState, config: ResolvedConfig, auto = false): number {
  const R = config.next.du.rush;
  const M = R.moves[move];
  const first = b.blockers[0]!;
  const mode = state.line?.mode ?? 'pass';
  const c = M.base
    + M.perPower * engagementDiff(b.me, b.blockers, config, mode)
    + M.perRating * (ratingDelta(b.me, M.rating, config.ratings) - ratingDelta(first, M.against, config.ratings))
    + M.timing * (2 * q - 1)
    + M.counter * -rush.lean * side
    + (rush.anchorUntilMs > state.timeMs ? M.vsAnchor : 0)
    + getOffEdge(state, config)
    - R.repeat * (rush.used[move] ?? 0)
    - (b.blockers.length > 1 ? R.double : 0)
    - (auto ? R.auto : 0);
  return clamp(c, R.minChance, R.maxChance);
}

/** What a good get-off is still worth to a move now. */
const getOffEdge = (state: PlayState, config: ResolvedConfig): number => {
  const G = config.next.du.getOff, off = state.human?.du?.getOff;
  return !off || off.id !== state.human!.id || state.timeMs - (state.snapTimeMs ?? -Infinity) > G.edgeMs ? 0 : G.edge * off.q;
};

/** Can your man still beat the snap? In the rush, within the window, one get-off a snap whoever makes it. */
export function canGetOff(state: PlayState, config: ResolvedConfig): boolean {
  const D = config.next.du, h = state.human;
  return D.enabled && state.phase === 'live' && !!h && state.snapTimeMs !== null && lineActive(state) && state.line!.rushers.includes(h.id) && h.du?.getOff === undefined
    && state.timeMs - state.snapTimeMs <= D.getOff.windowMs;
}

/** Off the ball, now: no roll, only how soon. */
export function duGetOff(state: PlayState, config: ResolvedConfig): PlayState {
  if (!canGetOff(state, config)) return state;
  const G = config.next.du.getOff, h = state.human!;
  const after = state.timeMs - state.snapTimeMs!;
  const q = clamp(1 - (after - G.bestMs) / Math.max(1, G.windowMs - G.bestMs), 0, 1);
  const s: PlayState = { ...state, human: { ...h, du: { ...h.du, getOff: { id: h.id, q } } }, events: [...state.events, { type: 'getOff', defenderId: h.id, timeMs: state.timeMs, quality: q }] };
  // Not yet met by anyone: he fires out at the ball.
  const me = s.disks.find((d) => d.id === h.id), ball = ballHolder(s);
  if (!me || !ball || engagementOf(s.line, h.id)) return s;
  const dx = ball.pos.x - me.pos.x, dy = ball.pos.y - me.pos.y, len = det.hypot(dx, dy), v = G.yps + (G.bestYps - G.yps) * q;
  return len < 1e-6 ? s : { ...s, disks: s.disks.map((d) => (d.id === me.id ? { ...d, vel: { x: (dx / len) * v, y: (dy / len) * v } } : d)) };
}

const isRushMove = (m: DefMove): m is DuRushMove => (RUSH_MOVES as readonly string[]).includes(m);

/** What the blockers have learned about the men you have rushed with this play, for when you switch: `rush` and `rushes` for `id`. */
export function rushesFor(human: HumanDefender | null, id: string): Pick<HumanDefender, 'rush' | 'rushes'> {
  if (!human?.rush && !human?.rushes) return {};
  const rushes = human.rush ? { ...human.rushes, [human.id]: human.rush } : human.rushes!;
  return { rushes, ...(Object.hasOwn(rushes, id) ? { rush: rushes[id]! } : {}) };
}

/** A move, resolved now (one seeded roll). Nothing happens off a block, too soon after the last one, or with the feature off. */
export function duRushMove(state: PlayState, move: DefMove, dir: -1 | 1 | undefined, config: ResolvedConfig, auto = false): PlayState {
  if (!config.next.du.enabled || !isRushMove(move)) return state;
  const b = blockOf(state);
  const now = state.timeMs;
  if (!b || !state.line || now < b.human.moveReadyMs) return state;
  const R = config.next.du.rush;
  const M = R.moves[move];
  const rush = readHands(state, b, config);
  const toward = towardOf(b);
  const across = acrossOf(toward);
  // No side asked for: the ball's.
  const side = sideOf(across, dir ?? (b.ball.pos.x < b.me.pos.x ? -1 : 1));
  const q = rushTiming(rush, now, config);
  const roll = nextFloat(state.rng);
  const made = roll.value < rushChance(b, move, side, q, rush, state, config, auto);
  const used = { ...rush.used, [move]: (rush.used[move] ?? 0) + 1 };
  const bull = move === 'bull';
  const next: DuRush = bull
    ? { ...rush, used, anchorUntilMs: now + R.bull.anchorMs, driveUntilMs: made ? now + R.bull.ms : rush.driveUntilMs }
    : { ...rush, used, ...(made ? {} : { lean: side, overUntilMs: now + R.setUp.overMs }) };
  const human: HumanDefender = { ...b.human, moveReadyMs: now + M.cooldownMs, rush: next };
  const events: PlayState['events'] = [...state.events, { type: 'rushMove', defenderId: b.me.id, timeMs: now, made, move, dir: sideOf(across, side), quality: q, early: rushOff(rush, now, config) > 0 }];
  const base = { ...state, rng: roll.state, human, events };
  if (made && !bull) {
    const W = R.win;
    const v = W.burstYdsPerS + (W.cleanBurstYdsPerS - W.burstYdsPerS) * q;
    const n = det.hypot(1, W.aside);
    const vel = { x: ((toward.x + across.x * side * W.aside) / n) * v, y: ((toward.y + across.y * side * W.aside) / n) * v };
    return {
      ...base,
      events: [...events, { type: 'shed', rusherId: b.me.id, timeMs: now }],
      disks: state.disks.map((d) => (d.id === b.me.id ? { ...d, vel } : d)),
      line: {
        ...state.line,
        engagements: state.line.engagements.filter((x) => x !== b.e),
        freeUntil: { ...state.line.freeUntil, [b.me.id]: now + W.freeMs + (W.cleanFreeMs - W.freeMs) * q },
      },
    };
  }
  return made ? base : moveContact(base, b.e, toward, -M.knockBackYds * (1 - q / 2));
}

/** Slide one block's meeting point `yds` along `way` (its men follow it on the next tick, as the trenches place them). */
function moveContact(state: PlayState, e: Engagement, way: Vec, yds: number): PlayState {
  if (!state.line || yds === 0) return state;
  const moved = { ...e, contact: { x: e.contact.x + way.x * yds, y: e.contact.y + way.y * yds } };
  return { ...state, line: { ...state.line, engagements: state.line.engagements.map((x) => (x === e ? moved : x)) } };
}

/** His hands now: started over on a new block (what he has seen this play stays), moved on to the next punch once one has landed. */
function readHands(state: PlayState, b: Block, config: ResolvedConfig): DuRush {
  const H = config.next.du.rush.hands;
  const now = state.timeMs;
  const blockerId = b.e.blockerIds[0]!;
  let r = b.human.rush;
  if (!r || r.blockerId !== blockerId || r.sinceMs !== b.e.sinceMs) {
    r = { blockerId, sinceMs: b.e.sinceMs, punchMs: b.e.sinceMs + H.firstMs, lean: 0, overUntilMs: 0, anchorUntilMs: 0, driveUntilMs: 0, used: r?.used ?? {} };
  }
  if (r.punchMs > now) return r;
  const vary = Math.max(0, H.jitter + H.perAwareness * ratingDelta(b.blockers[0]!, 'awareness', config.ratings));
  const cycle = H.cycleMs * (1 + vary * (2 * sideDraw(state.rng, blockerId, 'rush') - 1));
  // A block met late (you switched to a man already in one) picks up his rhythm at the next punch still to come.
  const behind = Math.floor((now - r.punchMs) / cycle) + 1;
  return { ...r, punchMs: r.punchMs + behind * cycle, lastMs: r.punchMs + (behind - 1) * cycle };
}

/**
 * One tick of your man's block, after the trenches have placed everyone: the blocker's hands and lean move on, the
 * stick works the block to a side, and a bull that worked walks it back. No rolls.
 */
export function duRushTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (!config.next.du.enabled) return state;
  const b = blockOf(state);
  if (!b) return state;
  const R = config.next.du.rush;
  const now = state.timeMs;
  const dt = config.sim.tickMs / 1000;
  let rush = readHands(state, b, config);
  const toward = towardOf(b);
  const across = acrossOf(toward);
  const steer = clamp(b.human.steer.x * across.x + b.human.steer.y * across.y, -1, 1);
  if (rush.overUntilMs <= now) {
    // A driven blocker (`sim/minds.ts`) leans the way he works, not the way his man does.
    const own = state.minds?.[b.blockers[0]!.id]?.go;
    const to = (own ? clamp(own.x * across.x + own.y * across.y, -1, 1) : steer) * R.setUp.steerLean;
    const stepBy = R.setUp.leanPerS * dt;
    const lean = rush.lean < to ? Math.min(to, rush.lean + stepBy) : Math.max(to, rush.lean - stepBy);
    if (lean !== rush.lean) rush = { ...rush, lean };
  }
  const s = rush === b.human.rush ? state : { ...state, human: { ...b.human, rush } };
  // A bull stops short of the ball, as the pocket push does.
  const H = config.next.du.hands;
  if (handsUp(b.human, now)) return moveContact(s, b.e, toward, -H.giveYdsPerS * dt);
  const room = Math.max(0, distance(b.e.contact, b.ball.pos) - R.bull.shortYds);
  const on = rush.driveUntilMs > now ? Math.min(R.bull.ydsPerS * dt, room) : 0;
  const aside = steer * R.setUp.workYdsPerS * dt;
  if (on === 0 && aside === 0) return s;
  return moveContact(s, b.e, { x: toward.x * on + across.x * aside, y: toward.y * on + across.y * aside }, 1);
}
