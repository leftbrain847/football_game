import type { ResolvedConfig } from '../config/game';
import type { MoveKind, MoveSpec, MoveWindow, TouchConfig } from '../config/moves';
import * as det from '../math/det';
import { nextFloat } from '../math/rng';
import type { Vec } from '../math/vec';
import { diskParams } from './diskParams';
import { ratingDelta } from './ratings';
import { speedShare, weightEdgeUnits } from './body';
import { shoveScale, sizedHurdle } from './next/bz_size';
import type { ActiveMove, CarrierMoves, MoveOutcome, PlayState, SimEvent, Stone } from './state';
import { diskOf } from './state';
import type { SteerCommand } from './steering';
import { engagementOf, lineActive } from './trenches';
import { carrierDown, tackleHolds, tackleReach } from './yac';
import { canChain, chainOdds, chainSpec, holdMove, noteMove } from './next/bc_chain';
import { reachFumble, reachOf, reachReady, startReach } from './next/bc_reach';
import { stumbleFumbleFactor, stumbleOf, stumbleTackleFactor } from './next/bc_stumble';
import { gripAllows, gripMoveFactor } from './next/tk_grip';
import { missStun, shiftyCooldown } from './next/st_stars';
import { pushShare, roundStep, touching, wayRound } from './touch';

/**
 * Ball-carrier moves (`config.moves`). A `move` input starts one if someone is carrying the ball, it's off cooldown
 * and moves are on. A move that works on a tackler is aimed at the nearest threat (`threatOf`); its chance comes from
 * the two players' ratings, the angle and closing speed, times how well it was timed and how much stamina is left.
 * One seeded roll, at the start. Beaten: the tackler is stunned (`stunUntilMs`, the missed-tackle rule), so he can't
 * tackle for `beatMs`. Held: the carrier is exposed (tackles and fumbles likelier for a while). `moves.contact`
 * (config/moves.ts `ContactConfig`, off until its re-pin) changes what a held move, a late one, the two men's speed and
 * a beaten man's time out mean.
 *
 * The rest of the sim reads moves through three hooks: `moveSteer` (moveDisks), `moveTackleFactor` and
 * `moveFumbleFactor` (yac). A person sends moves as inputs; an engine-run carrier sends them through `sim/aiMoves.ts`.
 */

/** The nearest tackler: who, how far (yards, centre to centre), when he gets there (ms; 0 = in reach now) and from what angle. */
export interface Threat {
  defenderId: string;
  distYds: number;
  contactMs: number;
  /** Cosine of his angle off the carrier's heading: +1 dead ahead, −1 right behind. */
  headOn: number;
  /** How fast the gap is closing, yd/s. */
  closingYdsPerS: number;
}

/** Smoothstep: 0 at 0, 1 at 1, flat at both ends (a hop eases off the plant and onto the landing). */
const ease = (u: number): number => {
  const x = Math.max(0, Math.min(1, u));
  return x * x * (3 - 2 * x);
};

const unit = (v: Vec): Vec | null => {
  const l = det.hypot(v.x, v.y);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l } : null;
};

/** The carrier's heading: where he's running, else where he faces. */
export function headingOf(d: Stone): Vec {
  return unit(d.vel) ?? { x: det.cos(d.facing), y: det.sin(d.facing) };
}

/** The man with the ball after the catch or handoff, if any. */
export const carrierOf = (state: PlayState): Stone | null => (state.yac ? (diskOf(state.disks, state.yac.carrierId) ?? null) : null);

/** Stamina at `nowMs` (it comes back over time, up to the max). */
export function staminaAt(m: CarrierMoves | undefined, carrierId: string, nowMs: number, config: ResolvedConfig): number {
  const s = config.moves.stamina;
  if (!m || m.carrierId !== carrierId) return s.max;
  return Math.min(s.max, m.stamina + (s.regenPerS * Math.max(0, nowMs - m.staminaMs)) / 1000);
}

/** This carrier's moves state (a fresh one for a new carrier). */
const movesOf = (state: PlayState, carrierId: string, config: ResolvedConfig): CarrierMoves =>
  state.moves && state.moves.carrierId === carrierId
    ? state.moves
    : { carrierId, stamina: config.moves.stamina.max, staminaMs: state.timeMs, cooldownUntilMs: 0, active: null, exposed: null };

/**
 * The tackler a move would work on: the free defender (not in a block, not stunned) within `moves.threatYds` who
 * reaches the carrier soonest (ties: nearest, then id). `null` if nobody is coming.
 */
export function threatOf(state: PlayState, config: ResolvedConfig): Threat | null {
  const c = carrierOf(state);
  if (!c || state.phase !== 'live') return null;
  const heading = headingOf(c);
  const trenches = lineActive(state) ? state.line : null;
  let best: Threat | null = null;
  for (const d of state.disks) {
    if (d.side !== 'defense' || d.dormant || d.block || engagementOf(trenches, d.id)) continue;
    if (d.stunUntilMs !== null && d.stunUntilMs > state.timeMs) continue;
    const dx = d.pos.x - c.pos.x;
    const dy = d.pos.y - c.pos.y;
    const dist = det.hypot(dx, dy);
    if (dist > config.moves.threatYds) continue;
    const to = unit({ x: dx, y: dy }) ?? heading;
    // Closing speed: how fast the gap shrinks (both men's velocities along the line between them).
    const closing = (c.vel.x - d.vel.x) * to.x + (c.vel.y - d.vel.y) * to.y;
    const gap = dist - tackleReach(config, c, d);
    const contactMs = gap <= 0 ? 0 : closing > 1e-6 ? (gap / closing) * 1000 : Number.POSITIVE_INFINITY;
    const t: Threat = { defenderId: d.id, distYds: dist, contactMs, headOn: heading.x * to.x + heading.y * to.y, closingYdsPerS: closing };
    if (!best || t.contactMs < best.contactMs || (t.contactMs === best.contactMs && (t.distYds < best.distYds || (t.distYds === best.distYds && t.defenderId < best.defenderId)))) best = t;
  }
  return best;
}

/** How well a move is timed for contact in `contactMs`: 1 inside the window, fading to 0 over the slack either side. */
export function timingShare(contactMs: number, w: MoveWindow): number {
  if (!Number.isFinite(contactMs)) return 0;
  if (contactMs >= w.fromMs && contactMs <= w.toMs) return 1;
  const off = contactMs < w.fromMs ? w.fromMs - contactMs : contactMs - w.toMs;
  return w.slackMs <= 0 ? 0 : Math.max(0, 1 - off / w.slackMs);
}

/** The share of his top speed a man is carrying at another (−1 running straight away from him … +1 flat out at him; 0 if they stand on one spot). */
export function into(a: Stone, b: Stone, config: ResolvedConfig): number {
  const to = unit({ x: b.pos.x - a.pos.x, y: b.pos.y - a.pos.y });
  const top = diskParams(config, a).maxSpeed;
  return to && top > 0 ? Math.max(-1, Math.min(1, (a.vel.x * to.x + a.vel.y * to.y) / top)) : 0;
}

/**
 * The share of a juke's hop he has made when the man arrives in `contactMs` (`moves.contact`): 0 while he is planted
 * (`hopFromMs`), eased up to 1 once he has landed (`hopMs` later). 1 for a move with no hop.
 */
export function hopShare(spec: Pick<MoveSpec, 'hopYds' | 'hopFromMs' | 'hopMs'>, contactMs: number): number {
  if (spec.hopYds <= 0) return 1;
  return spec.hopMs > 0 ? ease((contactMs - spec.hopFromMs) / spec.hopMs) : contactMs >= spec.hopFromMs ? 1 : 0;
}

/**
 * How long a man beaten by a move is out once it has happened, ms (`moves.contact`): knocked down or shoved off, the
 * move's `beatMs`; got around, the time his own acceleration takes to kill the speed he had when
 * the move was made, and never less than a missed tackle's.
 */
export function beatenMs(spec: Pick<MoveSpec, 'shoveYds' | 'beatMs'>, tackler: Stone, config: ResolvedConfig): number {
  if (spec.shoveYds > 0) return spec.beatMs;
  const accel = diskParams(config, tackler).accel;
  const stop = accel > 0 ? (det.hypot(tackler.vel.x, tackler.vel.y) / accel) * 1000 : 0;
  return Math.max(config.yac.tackle.missStunMs, stop);
}

/**
 * What the angle adds to a move (`moves.contact`), with its own weight (`headOn`). A move made on a man square in front
 * (weight above 0) gains by how square he is. One made on a man coming from the side (below 0: the stiff-arm) gains by
 * how far he is off square, and nothing on a man dead ahead, who is inside the arm. Off, that weight is a penalty
 * square on and nothing from the side: a move that started from its own fixed 0.45 could carry it, but from how
 * often this man misses anyway it left the stiff-arm worse than no move at every angle, whoever the two men were.
 */
export const angleTerm = (weight: number, headOn: number): number => (weight >= 0 ? weight * headOn : -weight * (1 - Math.max(0, headOn)));

/** The chance a move beats a tackler, before timing and stamina: ratings, the angle and the closing speed, clamped. */
export function moveChance(spec: MoveSpec, carrier: Stone, tackler: Stone, threat: Pick<Threat, 'headOn' | 'closingYdsPerS'>, config: ResolvedConfig, kind?: MoveKind): number {
  const r = config.ratings;
  const C = config.moves.contact, B = config.body.moves;
  const hits = kind === 'truck' || kind === 'stiffArm';
  let p: number;
  if (C.enabled && kind) {
    // `moves.contact`: a move is his try at making this man miss, so it starts from how often this man misses him anyway
    // (every way his tackle on this carrier fails, `tackleHolds`), not from the move's own fixed `base`. Each man's speed
    // at the other counts: a collision is won by the carrier's and lost by the tackler's; a man got around at speed
    // could not change direction.
    const his = into(tackler, carrier, config);
    p = 1 - tackleHolds(tackler, carrier, config) + angleTerm(spec.headOn, threat.headOn) + B.momentum * (hits ? into(carrier, tackler, config) - his : his);
    if (hits) p += B[kind] * weightEdgeUnits(carrier, tackler, config);
  } else {
    p = spec.base + spec.headOn * threat.headOn + spec.perClosingYdsPerS * Math.max(0, threat.closingYdsPerS);
    // Contact moves: the heavier man wins more, and a carrier at speed hits harder (`body.moves`: the two men's real
    // weights against each other, not each against his position's usual).
    if (hits) p += B[kind] * weightEdgeUnits(carrier, tackler, config) + B.momentum * speedShare(carrier, config);
  }
  for (const [k, w] of Object.entries(spec.carrier) as [keyof typeof spec.carrier, number][]) p += w * ratingDelta(carrier, k, r);
  for (const [k, w] of Object.entries(spec.tackler) as [keyof typeof spec.tackler, number][]) p -= w * ratingDelta(tackler, k, r);
  const chance = Math.max(spec.minChance, Math.min(spec.maxChance, p));
  if (kind !== 'hurdle') return chance;
  // `moves.contact`: he can only go over a man who is coming in at him (pads down, leaving his feet); a man who has
  // broken down is standing up with his arms free, and catches him in the air. By the share of his top speed the
  // tackler carries at him; never a man chasing him from behind. A stated floor (`minChance`) still holds.
  const over = sizedHurdle(chance, carrier, tackler, config);
  if (!C.enabled) return over;
  const coming = threat.headOn > 0 ? Math.max(0, into(tackler, carrier, config)) : 0;
  return Math.min(over, Math.max(spec.minChance, over * coming));
}

/**
 * Whether a move input would start a move now (`kind`: that move; without it, any move). A move in `moves.giveWay`
 * (burst, protect) doesn't hold up a different move.
 */
export function canMove(state: PlayState, config: ResolvedConfig, kind?: MoveKind): boolean {
  const c = carrierOf(state);
  if (!c || state.phase !== 'live' || !config.moves.enabled || c.side !== 'offense' || !gripAllows(state.yac, kind, config)) return false;
  // Next gameplay: a dive with the ball out can't be called back; close to a line this press may be one.
  if (reachOf(state, c.id)) return false;
  if (reachReady(state, kind, config)) return true;
  // Stumbling (next gameplay): no new move until he has his feet, but he can cover the ball.
  if (kind !== 'protect' && stumbleOf(state, c.id)) return false;
  const m = state.moves?.carrierId === c.id ? state.moves : undefined;
  if (!m) return true;
  if (m.active?.kind === 'slide') return false;
  if (state.timeMs >= m.cooldownUntilMs || canChain(state, m, kind, config)) return true;
  const last = m.active?.kind;
  return !!last && kind !== undefined && kind !== last && (config.moves.giveWay ?? []).includes(last);
}

/** The moves that take a side from the input besides the juke: the stiff-arm's arm, the spin's way (recorded for the renderer). */
const SIDED: readonly MoveKind[] = ['stiffArm', 'spin'];

/** The `pace` input: the person's carrier runs at `share` of his speed (clamped to 0–1; 1 = full, the field dropped). */
export function setPace(state: PlayState, share: number): PlayState {
  const p = Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : 1;
  if (p >= 1) {
    if (state.pace === undefined) return state;
    const { pace: _full, ...rest } = state;
    void _full;
    return rest;
  }
  return state.pace === p ? state : { ...state, pace: p };
}

/**
 * Auto patience (`moves.pace.auto`): the carrier is right behind one of his own blockers who is still engaged, and a
 * free defender shuts the lane ahead. Pure geometry; the offense attacks +y.
 */
export function autoPatient(state: PlayState, config: ResolvedConfig): boolean {
  const A = config.moves.pace.auto;
  const c = carrierOf(state);
  if (!A.enabled || !c || c.side !== 'offense') return false;
  const now = state.timeMs;
  const trenches = lineActive(state) ? state.line : null;
  const engaged = (d: Stone): boolean => (d.block !== null && d.block.untilMs > now) || !!trenches?.engagements.some((e) => e.blockerIds.includes(d.id));
  const behind = state.disks.some((d) => {
    if (d.side !== 'offense' || d.id === c.id || !engaged(d)) return false;
    const dy = d.pos.y - c.pos.y;
    return dy > 0 && dy <= A.behindYds && Math.abs(d.pos.x - c.pos.x) <= A.besideYds;
  });
  if (!behind) return false;
  return state.disks.some((d) => {
    if (d.side !== 'defense' || (d.block !== null && d.block.untilMs > now) || engagementOf(trenches, d.id)) return false;
    if (d.stunUntilMs !== null && d.stunUntilMs > now) return false;
    const dy = d.pos.y - c.pos.y;
    return dy > 0 && dy <= A.laneYds && Math.abs(d.pos.x - c.pos.x) <= A.laneHalfYds;
  });
}

/**
 * Hook for moveDisks: a person's carrier's pace (`moves.pace`): the slower of his `pace` input and auto patience; 1
 * for anyone else, for an engine-run carrier, or while a move is under way.
 */
export function paceFactor(state: PlayState, d: Stone, config: ResolvedConfig): number {
  if (d.id !== state.yac?.carrierId || config.yac.carrier.control !== 'player') return 1;
  if (state.pace === undefined && !config.moves.pace.auto.enabled) return 1;
  if (activeMove(state)) return 1;
  const auto = autoPatient(state, config) ? config.moves.pace.auto.share : 1;
  return Math.min(state.pace ?? 1, auto);
}

/** A `move` input: start the move (one seeded roll if it works on a tackler). Ignored when `canMove` is false. */
export function startMove(state: PlayState, kind: MoveKind, dir: -1 | 1 | undefined, config: ResolvedConfig): PlayState {
  if (!canMove(state, config, kind)) return state;
  if (reachReady(state, kind, config)) return startReach(state, config);
  // Pressed before the move it follows is done (next gameplay): it waits its turn.
  const held = holdMove(state, kind, dir, config);
  if (held) return held;
  const carrier = carrierOf(state);
  const spec = chainSpec(state, kind, config);
  if (!carrier || !spec) return state;
  const now = state.timeMs;
  const prior = movesOf(state, carrier.id, config);
  const stamina = staminaAt(prior, carrier.id, now, config);
  const fresh = spec.cost > 0 ? Math.min(1, stamina / spec.cost) : 1;
  const axis = headingOf(carrier);
  // A juke always goes a way (his right unless told); a stiff-arm's arm and a spin's way only when one was asked for.
  let side: -1 | 0 | 1 = kind === 'juke' ? (dir ?? 1) : SIDED.includes(kind) ? (dir ?? 0) : 0;

  let rng = state.rng;
  let outcome: MoveOutcome = 'clear';
  let defenderId: string | null = null;
  let timing = 1;
  let disks = state.disks;
  let exposed = prior.exposed;
  const contactOn = config.moves.contact.enabled;
  let outMs: number | null = null, backMs: number | null = null;
  let round: ActiveMove['round'];
  if (spec.window) {
    const threat = threatOf(state, config);
    const tackler = threat && diskOf(state.disks, threat.defenderId);
    timing = threat ? timingShare(threat.contactMs, spec.window) : 0;
    if (!threat || !tackler || timing <= 0) outcome = 'whiff';
    else {
      defenderId = tackler.id;
      const roll = nextFloat(rng);
      rng = roll.state;
      const made = contactOn ? hopShare(spec, threat.contactMs) : 1;
      const chance = moveChance(spec, carrier, tackler, threat, config, kind) * timing * made * fresh * gripMoveFactor(state.yac, config) * chainOdds(state, carrier.id, kind, config);
      outcome = roll.value < chance ? 'beat' : 'held';
    }
    // Beaten: out of it from now; the shove waits for the hit (`moveTick`). With `moves.contact` his time out is
    // counted from the hit too (`beatenTick`); from now until then he is stunned as well, so he cannot make the tackle.
    if (outcome === 'beat' && tackler) {
      if (contactOn) {
        outMs = beatenMs(spec, tackler, config) * missStun(tackler, config);
        // From the move: until the two meet (or the move ends, if they don't), then his time out.
        backMs = Math.min(threat?.contactMs ?? spec.durationMs, spec.durationMs) + outMs;
      }
      const until = contactOn ? now + spec.durationMs + config.yac.tackle.missStunMs : now + spec.beatMs * missStun(tackler, config);
      disks = disks.map((d) => (d.id === tackler.id ? { ...d, stunUntilMs: until } : d));
    }
    // `moves.touch`: a spin that beat him goes round him.
    if (outcome === 'beat' && tackler && kind === 'spin' && config.moves.touch) {
      side = wayRound(carrier, tackler, axis, side, config.moves.touch, config);
      round = { side, done: 0 };
    }
    if (outcome === 'held') exposed = { untilMs: now + spec.durationMs + spec.exposedMs, tackleFactor: spec.failTackleFactor, fumbleFactor: spec.fumbleFactor, ...(config.moves.contact.enabled && tackler ? { byId: tackler.id } : {}) };
  }
  // The momentum cost.
  disks = disks.map((d) => (d.id === carrier.id && spec.speedKeep !== 1 ? { ...d, vel: { x: d.vel.x * spec.speedKeep, y: d.vel.y * spec.speedKeep } } : d));
  const hop = spec.hopYds > 0 && side !== 0 ? { hop: { yds: spec.hopYds * fresh, done: 0 } } : {};
  const active: ActiveMove = { kind, dir: side, outcome, defenderId, startMs: now, untilMs: now + spec.durationMs, axis, ...(outcome === 'beat' && spec.shoveYds > 0 ? { shove: true as const } : {}), ...(outMs !== null ? { beaten: outMs } : {}), ...(round ? { round } : {}), ...hop };
  const moves: CarrierMoves = { carrierId: carrier.id, stamina: Math.max(0, stamina - spec.cost), staminaMs: now, cooldownUntilMs: now + shiftyCooldown(state, carrier, outcome === 'beat' ? defenderId : null, spec, config), active, exposed };
  const moveEvent: SimEvent = { type: 'move', carrierId: carrier.id, move: kind, dir: side, outcome, defenderId, timing, timeMs: now, ...(backMs !== null ? { outMs: backMs } : {}) };
  // A beaten tackler is a broken tackle too (once per defender per tick; no RNG).
  const beaten = outcome === 'beat' ? defenderId : null;
  const broke = beaten !== null && !state.events.some((e) => e.type === 'brokenTackle' && e.defenderId === beaten && e.timeMs === now);
  const brokeEvent: SimEvent[] = beaten !== null && broke ? [{ type: 'brokenTackle', defenderId: beaten, timeMs: now }] : [];
  return noteMove(state, {
    ...state,
    rng,
    disks,
    moves,
    events: [...state.events, moveEvent, ...brokeEvent],
  }, kind, config);
}

/** The carrier's move this tick, if one is under way. */
export function activeMove(state: Pick<PlayState, 'moves' | 'yac' | 'timeMs'>): ActiveMove | null {
  const m = state.moves;
  if (!m || m.carrierId !== state.yac?.carrierId || !m.active) return null;
  return m.active.untilMs > state.timeMs ? m.active : null;
}

/**
 * Hook for moveDisks: how a move changes the carrier's running this tick (top speed and turn multipliers; a juke
 * steps across his heading, or runs on along it while `hopTick` hops him across). `null` for anyone else, or no move.
 */
export function moveSteer(state: PlayState, d: Stone, config: ResolvedConfig): { speed: number; turn: number; cmd: SteerCommand | null } | null {
  if (d.id !== state.yac?.carrierId) return null;
  const a = activeMove(state);
  if (!a) return null;
  const spec = config.moves.moves[a.kind];
  let cmd: SteerCommand | null = null;
  if ((spec.sideStep > 0 || a.hop || a.round) && a.dir !== 0) {
    // His right is the heading turned clockwise: (y, −x). A hop (`hopTick`) carries him across; he runs on along his line.
    const side = { x: a.axis.y * a.dir, y: -a.axis.x * a.dir };
    const ahead = config.yac.carrier.lookaheadYds;
    cmd = {
      type: 'seek',
      point: { x: d.pos.x + (a.axis.x + side.x * spec.sideStep) * ahead, y: d.pos.y + (a.axis.y + side.y * spec.sideStep) * ahead },
      speed: diskParams(config, d).maxSpeed,
      arrive: false,
    };
  }
  return { speed: spec.speedScale, turn: spec.turnScale, cmd };
}

/** Hook for tackles: how much likelier a tackle on the carrier is now (a move's own factor, or exposure after a failed one). */
export function moveTackleFactor(state: PlayState, carrierId: string, config: ResolvedConfig): number {
  const m = state.moves, off = stumbleTackleFactor(state, carrierId, config);
  if (!m || m.carrierId !== carrierId) return off;
  const a = activeMove(state);
  const own = a ? config.moves.moves[a.kind].tackleFactor : 1;
  const exp = m.exposed && m.exposed.untilMs > state.timeMs ? m.exposed.tackleFactor : 1;
  return own * exp * off;
}

/** Hook for tackles (`moves.contact`): this defender held the carrier's move and the carrier is still exposed, so his tackle holds. */
export function heldManHas(state: PlayState, carrierId: string, defenderId: string, config: ResolvedConfig): boolean {
  const ex = config.moves.contact.enabled && state.moves?.carrierId === carrierId ? state.moves.exposed : null;
  return !!ex && ex.byId === defenderId && ex.untilMs > state.timeMs;
}

/** Hook for fumbles (only read when `yac.fumbles.enabled`): protecting the ball lowers it; a risky move raises it. */
export function moveFumbleFactor(state: PlayState, carrierId: string, config: ResolvedConfig): number {
  const m = state.moves, off = stumbleFumbleFactor(state, carrierId, config);
  if (!m || m.carrierId !== carrierId) return reachFumble(state, carrierId, off, config);
  const a = activeMove(state);
  const own = a ? config.moves.moves[a.kind].fumbleFactor : 1;
  const exp = m.exposed && m.exposed.untilMs > state.timeMs ? m.exposed.fumbleFactor : 1;
  return reachFumble(state, carrierId, own * exp * off, config);
}

/**
 * The shove of a move that beat its man, once: when the two meet (inside tackle reach) or when the move ends, whichever
 * is first. Across the carrier's heading to the tackler's side (`shoveAside`, the stiff-arm), else straight away from him.
 */
function shoveTick(state: PlayState, c: Stone, a: ActiveMove, config: ResolvedConfig): PlayState {
  const spec = config.moves.moves[a.kind];
  const t = a.defenderId ? diskOf(state.disks, a.defenderId) : undefined;
  if (!t) return state;
  const dx = t.pos.x - c.pos.x, dy = t.pos.y - c.pos.y;
  const T = config.moves.touch;
  if (T ? !touching(c, t, T, config) : det.hypot(dx, dy) > tackleReach(config, c, t) && state.timeMs < a.untilMs) return state;
  const away = unit({ x: dx, y: dy }) ?? a.axis;
  const right = { x: a.axis.y, y: -a.axis.x };
  const side = right.x * away.x + right.y * away.y >= 0 ? 1 : -1;
  const dir = spec.shoveAside ? { x: right.x * side, y: right.y * side } : away;
  const yds = spec.shoveYds * shoveScale(c, t, config);
  const { shove: _done, ...rest } = a;
  void _done;
  // `moves.touch`: it takes a hit's time (`pushTick`), from here.
  if (T) return { ...state, moves: { ...state.moves!, active: { ...rest, push: { dir, yds, done: 0, fromMs: state.timeMs } } } };
  const disks = state.disks.map((d) => (d.id === t.id ? { ...d, pos: { x: d.pos.x + dir.x * yds, y: d.pos.y + dir.y * yds } } : d));
  return { ...state, disks, moves: { ...state.moves!, active: rest } };
}

/** `moves.touch`: a spin's step round the man it beat (`roundStep`); over once he is behind. */
function roundTick(state: PlayState, c: Stone, a: ActiveMove, round: NonNullable<ActiveMove['round']>, T: TouchConfig, config: ResolvedConfig): PlayState {
  const t = a.defenderId ? diskOf(state.disks, a.defenderId) : undefined;
  const by = t ? roundStep(c, t, a.axis, round, T, config) : null;
  if (by === null) {
    const { round: _past, ...rest } = a;
    void _past;
    return { ...state, moves: { ...state.moves!, active: rest } };
  }
  const x = a.axis.y * round.side * by, y = -a.axis.x * round.side * by;
  const disks = state.disks.map((d) => (d.id === c.id ? { ...d, pos: { x: d.pos.x + x, y: d.pos.y + y } } : d));
  return { ...state, disks, moves: { ...state.moves!, active: { ...a, round: { side: round.side, done: round.done + by } } } };
}

/** `moves.touch`: this tick's part of a shove that has landed (`pushShare`). */
function pushTick(state: PlayState, a: ActiveMove, push: NonNullable<ActiveMove['push']>, T: TouchConfig): PlayState {
  const want = push.yds * pushShare(state.timeMs - push.fromMs, T), by = want - push.done;
  if (by === 0) return state;
  const disks = state.disks.map((d) => (d.id === a.defenderId ? { ...d, pos: { x: d.pos.x + push.dir.x * by, y: d.pos.y + push.dir.y * by } } : d));
  const { push: _over, ...rest } = a;
  void _over;
  return { ...state, disks, moves: { ...state.moves!, active: want >= push.yds ? rest : { ...a, push: { ...push, done: want } } } };
}

/**
 * A beaten man's time out (`moves.contact`), once: it starts when the two meet (inside tackle reach) or when the move
 * ends, whichever is first, and lasts what `startMove` worked out for him (`beatenMs`).
 */
function beatenTick(state: PlayState, c: Stone, a: ActiveMove, config: ResolvedConfig): PlayState {
  const { beaten: ms, ...rest } = a;
  const t = a.defenderId ? diskOf(state.disks, a.defenderId) : undefined;
  if (t && det.hypot(t.pos.x - c.pos.x, t.pos.y - c.pos.y) > tackleReach(config, c, t) && state.timeMs < a.untilMs) return state;
  const disks = t && ms !== undefined ? state.disks.map((d) => (d.id === t.id ? { ...d, stunUntilMs: state.timeMs + ms } : d)) : state.disks;
  return { ...state, disks, moves: { ...state.moves!, active: rest } };
}

/**
 * A juke's lateral hop, this tick: after the plant (`hopFromMs`) he is carried across his heading at the move's start
 * (to `dir`) toward `hop.yds` over `hopMs`, eased; his velocity is left alone, so he lands running on along his line.
 */
function hopTick(state: PlayState, c: Stone, a: ActiveMove, config: ResolvedConfig): PlayState {
  const hop = a.hop;
  if (!hop || a.dir === 0) return state;
  const spec = config.moves.moves[a.kind];
  const u = spec.hopMs > 0 ? (state.timeMs - a.startMs - spec.hopFromMs) / spec.hopMs : state.timeMs - a.startMs >= spec.hopFromMs ? 1 : 0;
  const want = hop.yds * ease(u);
  const by = want - hop.done;
  if (by === 0) return state;
  const side = { x: a.axis.y * a.dir, y: -a.axis.x * a.dir };
  // The man who held the move wasn't fooled: he goes with the hop (`moves.contact`).
  // Not if a blocker has him since: then he goes where the block takes him.
  const him = config.moves.contact.enabled && a.outcome === 'held' && a.defenderId ? diskOf(state.disks, a.defenderId) : undefined;
  const with_ = him && !him.block && !(lineActive(state) && engagementOf(state.line, him.id)) ? him.id : null;
  const disks = state.disks.map((d) => (d.id === c.id || d.id === with_ ? { ...d, pos: { x: d.pos.x + side.x * by, y: d.pos.y + side.y * by } } : d));
  const { hop: _landed, ...rest } = a;
  void _landed;
  const active: ActiveMove = want >= hop.yds ? rest : { ...a, hop: { yds: hop.yds, done: want } };
  return { ...state, disks, moves: { ...state.moves!, active } };
}

/** End of a tick: a juke's hop; a beaten man's shove when the hit lands; a slide that has run its course ends the play where he went down (he gave himself up). */
export function moveTick(state: PlayState, config: ResolvedConfig): PlayState {
  const m = state.moves;
  const c = carrierOf(state);
  if (!m?.active || !c || m.carrierId !== c.id || state.phase !== 'live') return state;
  if (m.active.hop) state = hopTick(state, c, m.active, config);
  if (state.moves!.active!.round && config.moves.touch) state = roundTick(state, carrierOf(state)!, state.moves!.active!, state.moves!.active!.round, config.moves.touch, config);
  // Before the shove, which moves him out of reach.
  if (state.moves!.active!.beaten !== undefined) state = beatenTick(state, carrierOf(state)!, state.moves!.active!, config);
  if (state.moves!.active!.shove) state = shoveTick(state, carrierOf(state)!, state.moves!.active!, config);
  if (state.moves!.active!.push && config.moves.touch) state = pushTick(state, state.moves!.active!, state.moves!.active!.push, config.moves.touch);
  const a = state.moves!.active!;
  if (config.moves.moves[a.kind].endsPlay && state.timeMs >= a.untilMs) return carrierDown(state, c, 'whistle', config);
  return state;
}
