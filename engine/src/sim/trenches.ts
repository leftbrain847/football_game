import { graspOrSack, isGrasping } from './next/tk_sack';
import { bodiesOn, bodyRadius, contactYds, sizeOf } from './collide';
import type { ResolvedConfig } from '../config/game';
import { dutiesOf } from './duties';
import type { RunPlayDef } from '../config/run';
import { techniquesOf } from '../config/defense';
import { nextFloat } from '../math/rng';
import { angleOf, distance, length, type Vec } from '../math/vec';
import { MINDS } from '../config/minds';
import { diskParams } from './diskParams';
import { endPlay } from './endPlay';
import { pursuitPoint } from './pursuit';
import { runDefOf } from './next/pb_option';
import { ratingDelta } from './ratings';
import { massUnits, weightEdgeUnits } from './body';
import { staminaBlock } from './next/wx_stamina';
import { armScale, bulkShed, sizedTackle } from './next/bz_size';
import { compareIds, diskIndex, diskOf, driven, holder, inTrenches, type Engagement, type LineState, type PlayState, type Stone } from './state';
import type { Tendencies } from '../config/learning';
import type { SteerCommand } from './steering';
import * as det from '../math/det';
import { DECISIONS } from '../config/learning';
import type { RushMove } from '../config/line';
import { decisionOf, learnedOdds, pickOption, sideDraw } from './learning';
import { anyRunOf, qbRunner } from './next/mq_runs';
import { chipCommands, chipShed, chipSpeed, chipTick } from './next/ol_chip';
import { pickedUpBy, pickupCommands, pickupTick } from './next/ol_pickup';
import { climbPocket, dodgeFactor, edgesOf, edgeRushPoint, feltWithin, heldReachFactor, isEdge, kickSetPoint, pocketMove, pocketOn, shieldPoint, slideProtection } from './next/ol_pocket';
import { protection, shedScale } from './next/ps_line';
import { laneBlock, laneFight } from './next/ru_lanes';
import { climbing, climbPoint, comboTick, helpTarget, leadTarget, leadSpot, leadThrough, pullStep, stepTo, isCombo, ruStart } from './next/ru_second_level';
import { mindBlock } from './minds_block';
import { mindTarget } from './minds_tick';
import { rfCommand, rfShedFactor, rfSort, rfStart } from './next/rf_fits';
import { closerBurst, closerPower, closerShed } from './next/st_stars';
import { rushCommand, rushHelp, rushPhase } from './next/ol_rush';

const unit = (from: Vec, to: Vec, fallback: Vec): Vec => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = det.hypot(dx, dy);
  return len === 0 ? fallback : { x: dx / len, y: dy / len };
};

/** Toward the offense's own end line: where a rusher goes when there's nobody to aim at. */
const BACKFIELD: Vec = { x: 0, y: -1 };
/** Downfield: a run block's drive when the two are level. */
const UPFIELD: Vec = { x: 0, y: 1 };

const hasRole = (roles: readonly string[], d: Stone): boolean => roles.includes(d.role);

/** The called run's definition, if the call is a run. */
export function runPlayOf(state: Pick<PlayState, 'call'>, config: ResolvedConfig): RunPlayDef | null {
  const call = state.call;
  return call.type === 'run' ? (runDefOf(config, call.runId) ?? null) : null;
}

/** Whoever holds the ball (the QB, or the carrier after a handoff or catch). */
export function ballHolder(state: Pick<PlayState, 'disks' | 'ball'>): Stone | null {
  const ball = state.ball;
  return ball.status === 'held' ? (diskOf(state.disks, ball.carrierId) ?? null) : null;
}

/** The trenches matter while the QB holds the ball or a designed run is being carried; a pass in the air ends them, and so does a snap thrown to a man out wide. */
export function lineActive(state: PlayState): boolean {
  if (!state.line || state.phase !== 'live') return false;
  return holder(state) !== null || (state.yac?.kind === 'run' && !state.yac.far && ballHolder(state) !== null);
}

/**
 * The defenders who rush this play: every player in a rushing role, plus
 * `blitzers` linebackers, nearest the ball first.
 */
export function rushersOf(state: Pick<PlayState, 'disks' | 'spotX'>, config: ResolvedConfig): string[] {
  if (!state.disks.some((d) => d.job)) return calledRushers(state, config);
  // Jobs given at the line (`next.ps`): whoever the call sends, less the men told to drop, plus the men told to come.
  // A blitzer keeps his place in the call's count, so nobody extra comes with him and nobody comes for him.
  const called = calledRushers({ ...state, disks: state.disks.map(({ job: _, ...d }) => d) }, config);
  const told = (id: string): string | undefined => state.disks.find((d) => d.id === id)?.job?.kind;
  return [...called.filter((id) => told(id) === undefined || told(id) === 'pressure'), ...state.disks.filter((d) => d.job?.kind === 'pressure' && !called.includes(d.id)).map((d) => d.id)];
}

/** Who the call and the coach's jobs send. */
function calledRushers(state: Pick<PlayState, 'disks' | 'spotX'>, config: ResolvedConfig): string[] {
  const r = config.defense.rush;
  // The coach's jobs (`defense.duties`): a man told to `pressure` rushes; a man in a rushing role (a lineman) or a linebacker with a valid guard, cover or watch drops out of the rush and plays it (J, 2026-12-13).
  const job = (id: string) => (Object.hasOwn(config.defense.duties, id) ? config.defense.duties[id]?.kind : undefined);
  const linemen = state.disks.filter((d) => d.side === 'defense' && hasRole(r.roles, d) && job(d.id) !== 'pressure');
  const dropped = dutiesOf(state.disks, linemen, config);
  const front = state.disks.filter((d) => d.side === 'defense' && (hasRole(r.roles, d) || job(d.id) === 'pressure') && !dropped.has(d.id)).map((d) => d.id);
  const lbPool = state.disks.filter((d) => d.side === 'defense' && d.role === 'LB' && !front.includes(d.id) && !dropped.has(d.id));
  const dutied = dutiesOf(state.disks, lbPool, config);
  const lbs = lbPool
    .filter((d) => !dutied.has(d.id))
    .sort((a, b) => Math.abs(a.home.x - state.spotX) - Math.abs(b.home.x - state.spotX) || compareIds(a.id, b.id))
    .slice(0, Math.max(0, r.blitzers + (techniquesOf(config, config.defense.coverage).runBlitz ? config.defense.runBlitz.extraRushers : 0)))
    .map((d) => d.id);
  return [...front, ...lbs];
}

/** The run blitz's box safety (`defense.runBlitz`): the shallowest safety, or none when the call isn't a run blitz. */
export function boxSafetyOf(state: Pick<PlayState, 'disks'>, config: ResolvedConfig): Stone | undefined {
  if (!techniquesOf(config, config.defense.coverage).runBlitz) return undefined;
  return state.disks.filter((d) => d.side === 'defense' && d.role === 'S').sort((a, b) => a.home.y - b.home.y || compareIds(a.id, b.id))[0];
}

/** Box defenders on a run: the `run.front` roles, and the run blitz's box safety. */
const runFront = (state: PlayState, config: ResolvedConfig): Stone[] => {
  const box = boxSafetyOf(state, config);
  return state.disks.filter((d) => d.side === 'defense' && (hasRole(config.run.front, d) || d.id === box?.id));
};

/** Greedy assignment: each blocker in `order` takes the unassigned defender with the lowest `cost`. */
function assign(blockers: Stone[], defenders: Stone[], cost: (b: Stone, d: Stone) => number): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const taken = new Set<string>();
  for (const b of blockers) {
    let pick: Stone | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const d of defenders) {
      if (taken.has(d.id)) continue;
      const c = cost(b, d);
      if (c < best || (c === best && pick && compareIds(d.id, pick.id) < 0)) {
        best = c;
        pick = d;
      }
    }
    out[b.id] = pick?.id ?? null;
    if (pick) taken.add(pick.id);
  }
  return out;
}

/**
 * Pass protection: rushers inside out, each to the nearest unassigned
 * protector across the field; leftovers are spare (they help, or pick up
 * whoever comes free).
 */
function passLine(state: PlayState, config: ResolvedConfig): LineState | null {
  const rushers = rushersOf(state, config);
  const protectors = state.disks.filter((d) => d.side === 'offense' && hasRole(config.line.protectors, d) && inTrenches(d));
  if (rushers.length === 0 || protectors.length === 0) return null;
  const byId = new Map(state.disks.map((d) => [d.id, d]));
  // Protection called at the line (`next.ps`); the pocket keeps its shape round it (`next.ol`).
  const called = protection(state, rushers, protectors, config);
  if (called) return config.next.ol.enabled ? { ...called, edges: edgesOf(rushers.map((id) => byId.get(id)).filter((d): d is Stone => !!d), state.spotX, config) } : called;
  // A pocket with a shape (`next.ol`): the line slides to its rushers.
  if (config.next.ol.enabled) {
    const men = rushers.map((id) => byId.get(id)).filter((d): d is Stone => !!d);
    return { mode: 'pass', rushers, assignments: slideProtection(men, protectors, state.spotX), engagements: [], freeUntil: {}, edges: edgesOf(men, state.spotX, config) };
  }
  const order = [...rushers].sort((a, b) => {
    const da = Math.abs((byId.get(a)?.pos.x ?? 0) - state.spotX);
    const db = Math.abs((byId.get(b)?.pos.x ?? 0) - state.spotX);
    return da - db || compareIds(a, b);
  });
  const assignments: Record<string, string | null> = Object.fromEntries(protectors.map((p) => [p.id, null]));
  for (const id of order) {
    const r = byId.get(id);
    if (!r) continue;
    let pick: Stone | null = null;
    for (const p of protectors) {
      if (assignments[p.id] !== null) continue;
      if (!pick || Math.abs(p.pos.x - r.pos.x) < Math.abs(pick.pos.x - r.pos.x)) pick = p;
    }
    if (pick) assignments[pick.id] = id;
  }
  return { mode: 'pass', rushers, assignments, engagements: [], freeUntil: {} };
}

/**
 * The man a call names to carry a designed run (`carrierId`), if he is on the offense and his role may carry
 * (`run.carrierRoles`); `null` for no name or an invalid one (the call then falls back to the back).
 */
export const namedCarrierOf = (state: Pick<PlayState, 'disks' | 'call'>, config: ResolvedConfig): Stone | null => {
  const id = state.call.type === 'run' ? state.call.carrierId : undefined;
  if (id === undefined) return qbRunner(state, config);
  const d = state.disks.find((x) => x.id === id);
  return d && d.side === 'offense' && ((config.run.carrierRoles as string[]).includes(d.role) || (state.call.type === 'run' && state.call.wideId === id)) ? d : null;
};

/**
 * Run blocking. Zone: from the play side back, each blocker takes the man in
 * his play-side gap. Gap: the line down-blocks toward the back side and the
 * pullers take whoever is left at the point of attack (play side first).
 * Line before linebackers either way (`depthCostPerYd`).
 */
function runLine(state: PlayState, play: RunPlayDef, dir: 1 | -1, config: ResolvedConfig): LineState | null {
  const R = config.run;
  const named = namedCarrierOf(state, config);
  const front = runFront(state, config);
  // A run's blockers: an eligible lineman blocks too (nobody runs a route), a split one blocks downfield instead.
  const blockers = state.disks.filter((d) => d.side === 'offense' && hasRole(R.blockers, d) && d.split !== true && d.id !== named?.id);
  if (front.length === 0 || blockers.length === 0) return null;
  const playSide = (x: number) => (x - state.spotX) * dir;
  const depth = (d: Stone) => Math.max(0, d.pos.y - state.losY) * R.depthCostPerYd;
  const ol = blockers.filter((b) => b.role === 'OL').sort((a, b) => playSide(a.pos.x) - playSide(b.pos.x) || compareIds(a.id, b.id));
  const pullerIds = new Set<string>();
  for (const p of play.pullers) {
    const b = p === 'backsideTackle' ? ol[0] : ol[1];
    if (b) pullerIds.add(b.id);
  }
  const fromPlaySide = [...blockers].sort((a, b) => playSide(b.pos.x) - playSide(a.pos.x) || compareIds(a.id, b.id));
  const reach = play.scheme === 'gap' ? -R.downReachYds : R.zoneReachYds;
  // Zone: the line first (each blocker's man in his gap); whoever is left climbs to the nearest second-level defender.
  // (Zone only: gap schemes down-block the line and pull for the rest.)
  const onLine = (d: Stone) => play.scheme !== 'zone' || d.pos.y - state.losY <= R.secondLevelYds;
  const gapBlockers = fromPlaySide.filter((b) => !pullerIds.has(b.id));
  const gapCost = (b: Stone, d: Stone) => Math.abs(playSide(d.pos.x) - (playSide(b.pos.x) + reach)) + depth(d);
  let first: Record<string, string | null>;
  if (play.scheme === 'zone' && R.zoneByDefender) {
    // Zone: the line from the play side, each defender to the blocker whose play-side gap he's in (uncovered blockers climb).
    const line = front.filter(onLine).sort((a, b) => playSide(b.pos.x) - playSide(a.pos.x) || compareIds(a.id, b.id));
    const byDefender = assign(line, gapBlockers, (d, b) => gapCost(b, d));
    first = Object.fromEntries(gapBlockers.map((b) => [b.id, null]));
    for (const [d, b] of Object.entries(byDefender)) if (b) first[b] = d;
  } else first = assign(gapBlockers, front.filter(onLine), gapCost);
  const climbers = gapBlockers.filter((b) => !first[b.id]);
  // Second level, play side first: each linebacker gets the nearest blocker still free to climb to him.
  const backers = front.filter((d) => !onLine(d)).sort((a, b) => playSide(b.pos.x) - playSide(a.pos.x) || compareIds(a.id, b.id));
  const climbed = assign(backers, climbers, (d, b) => distance(b.pos, d.pos));
  const second: Record<string, string | null> = {};
  for (const [lb, blocker] of Object.entries(climbed)) if (blocker) second[blocker] = lb;
  const base = { ...first, ...Object.fromEntries(climbers.map((b) => [b.id, second[b.id] ?? null])) };
  const taken = new Set(Object.values(base).filter((x): x is string => x !== null));
  const left = front.filter((d) => !taken.has(d.id));
  // Pullers and lead backs (fullbacks) take whoever is left at the point of attack.
  const carrier = named ?? state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => compareIds(a.id, b.id))[0];
  const leads = R.leadBacks ? state.disks.filter((d) => d.side === 'offense' && d.role === 'RB' && d.id !== carrier?.id && d.pos.y < state.losY) : [];
  const pulled = assign(
    [...fromPlaySide.filter((b) => pullerIds.has(b.id)), ...leads],
    left,
    (_b, d) => Math.abs(playSide(d.pos.x) - play.hole.x) + depth(d),
  );
  const fits = R.fit.enabled ? fitsOf(state, front, blockers, config) : undefined;
  const line: LineState = { mode: 'run', rushers: front.map((d) => d.id), assignments: { ...base, ...pulled }, engagements: [], freeUntil: {}, ...(fits ? { fits } : {}), ...(pullerIds.size ? { pullers: [...pullerIds] } : {}) };
  const ruLine = config.next.ru.enabled ? ruStart(state, line, play, dir, carrier?.id, config) : line;
  return config.next.rf.enabled ? rfStart(state, ruLine, play, dir, front, blockers, rushersOf(state, config), carrier?.id ?? null, config) : ruLine;
}

/**
 * Run fits (`run.fit`): the gaps are the spaces between neighbouring blockers on the line, plus one outside each
 * end. Linemen take the nearest free gap first, then linebackers; once every gap is taken the rest double the
 * nearest one. Returns defender id → the gap's x.
 */
export function fitsOf(state: Pick<PlayState, 'losY'>, front: Stone[], blockers: Stone[], config: ResolvedConfig): Record<string, number> {
  const F = config.run.fit;
  const onLine = blockers.filter((b) => b.pos.y - state.losY > -config.run.secondLevelYds).map((b) => b.pos.x).sort((a, b) => a - b);
  if (onLine.length === 0) return {};
  const gaps: number[] = [onLine[0]! - F.outsideGapYds];
  for (let i = 1; i < onLine.length; i++) gaps.push((onLine[i - 1]! + onLine[i]!) / 2);
  gaps.push(onLine[onLine.length - 1]! + F.outsideGapYds);
  const order = [...front].sort((a, b) => (a.role === 'DL' ? 0 : 1) - (b.role === 'DL' ? 0 : 1) || a.pos.y - b.pos.y || compareIds(a.id, b.id));
  const taken = new Set<number>();
  const out: Record<string, number> = {};
  for (const d of order) {
    let pick = -1;
    for (let i = 0; i < gaps.length; i++) {
      if (taken.has(i) && taken.size < gaps.length) continue;
      if (pick < 0 || Math.abs(gaps[i]! - d.pos.x) < Math.abs(gaps[pick]! - d.pos.x)) pick = i;
    }
    taken.add(pick);
    out[d.id] = gaps[pick]!;
  }
  return out;
}

/**
 * Where a box defender plays his run fit, or `null` once the ball has declared (he pursues): his gap, slid with the
 * ball's flow (the widest man on the side the ball leaves stays home with `contain`); linemen attack through it,
 * linebackers fill it.
 */
export function fitPoint(r: Stone, ball: Stone, state: PlayState, config: ResolvedConfig): Vec | null {
  const F = config.run.fit;
  const gap = state.line?.fits?.[r.id];
  if (!F.enabled || gap === undefined) return null;
  const moved = ball.pos.x - state.spotX;
  let flow = r.role === 'DL' ? F.flow.DL : F.flow.LB;
  if (F.contain && moved !== 0) {
    const fits = state.line?.fits ?? {};
    const side = Math.sign(gap - state.spotX);
    const widest = Object.values(fits).every((x) => Math.sign(x - state.spotX) !== side || Math.abs(x - state.spotX) <= Math.abs(gap - state.spotX));
    if (widest && side === -Math.sign(moved)) flow = 0;
  }
  const x = gap + Math.max(-F.maxFlowYds, Math.min(F.maxFlowYds, moved * flow));
  const carried = state.yac?.kind === 'run';
  if (carried && (ball.pos.y > state.losY + F.declareYds || Math.abs(ball.pos.x - x) <= F.releaseYds)) return null;
  return { x, y: state.losY + (r.role === 'DL' ? -F.penetrateYds : F.fillYds) };
}

/** At the snap: who blocks whom. Designed runs block for the run (a draw pass-sets); anything else protects the passer. */
export function startLine(state: PlayState, config: ResolvedConfig): LineState | null {
  const play = runPlayOf(state, config);
  if (play && state.call.type === 'run' && play.scheme !== 'draw') return runLine(state, play, state.call.dir, config);
  return passLine(state, config);
}

/**
 * A draw's handoff: the line stops pass-setting and run-blocks (blocks already
 * engaged keep their man, now driven away from the ball; the rest climb to the
 * box defenders still free).
 */
export function drawToRun(state: PlayState, play: RunPlayDef, dir: 1 | -1, config: ResolvedConfig): PlayState {
  const old = state.line;
  const fresh = runLine(state, { ...play, scheme: 'zone', pullers: [] }, dir, config);
  if (!old || !fresh) return state;
  const byId = new Map(state.disks.map((d) => [d.id, d]));
  const engagements = old.engagements.map((e) => {
    const r = byId.get(e.rusherId);
    const b = byId.get(e.blockerIds[0] ?? '');
    return { ...e, drive: r && b ? unit(b.pos, r.pos, UPFIELD) : UPFIELD, ...(fresh.ru && r ? { ...laneFight(fresh, r, state.spotX + play.hole.x * dir, dir), sinceMs: state.timeMs } : {}) };
  });
  const held = new Map(engagements.flatMap((e) => e.blockerIds.map((id) => [id, e.rusherId] as const)));
  const assignments = Object.fromEntries(Object.entries(fresh.assignments).map(([b, r]) => [b, held.get(b) ?? r]));
  return { ...state, line: { ...fresh, assignments, engagements, freeUntil: old.freeUntil } };
}

/** The engagement a player is in, if any. */
export const engagementOf = (line: LineState | null, id: string): Engagement | undefined => (line ? engagementIn(line.engagements, id) : undefined);

/** The engagement in `engagements` a player is in, if any. */
function engagementIn(engagements: readonly Engagement[], id: string): Engagement | undefined {
  for (const e of engagements) if (e.rusherId === id || e.blockerIds.includes(id)) return e;
  return undefined;
}

/** A free rusher is within `qb.pressure.radiusYds` of the passer while he holds the ball, or one still blocked is within `engagedRadiusYds` (the pocket has collapsed on him). */
export function pressureOn(state: PlayState, config: ResolvedConfig): boolean {
  const qb = holder(state);
  const line = state.line;
  if (!qb || !line || line.mode !== 'pass' || state.yac) return false;
  const p = config.qb.pressure;
  const rushing = rusherSet(line);
  return state.disks.some((d) => rushing.has(d.id) && distance(d.pos, qb.pos) <= (engagementOf(line, d.id) ? p.engagedRadiusYds : config.next.ol.enabled ? feltWithin(d, p.radiusYds, state, config) : p.radiusYds));
}

/**
 * Contain (`defense.contain`): the extra chance per second this engaged rusher sheds his block because the passer has
 * left the pocket. The edge rusher (the widest on his side) on the side the passer has gone to keeps outside leverage
 * and gets off his block to force him (`edgeShedPerS`); the edge on the far side chases (`chaseShedPerS`). Interior
 * rushers and a passer still in the pocket: 0.
 */
export function containShedPerS(state: Pick<PlayState, 'disks' | 'spotX'>, rusherId: string, rushers: readonly string[], passer: Stone, config: ResolvedConfig): number {
  const c = config.defense.contain;
  if (!c.enabled) return 0;
  const off = passer.pos.x - state.spotX;
  if (Math.abs(off) <= c.pocketYds) return 0;
  const r = diskOf(state.disks, rusherId);
  if (!r) return 0;
  const side = r.home.x < state.spotX ? -1 : 1;
  // The edge: nobody rushing from further out on his side.
  const wider = state.disks.some((d) => d.id !== r.id && rushers.includes(d.id) && (d.home.x < state.spotX ? -1 : 1) === side && Math.abs(d.home.x - state.spotX) > Math.abs(r.home.x - state.spotX));
  if (wider) return 0;
  return (off < 0 ? -1 : 1) === side ? c.edgeShedPerS : c.chaseShedPerS;
}

/** Power of one player in a block, −1…1-ish (pass: rush / pass block; run: block shedding / run block). */
function power(p: Stone, rushing: boolean, mode: LineState['mode'], config: ResolvedConfig): number {
  const r = config.ratings;
  const mass = config.body.block[mode] * massUnits(p, config);
  if (mode === 'run') {
    const w = config.run.power;
    return mass + w.technique * ratingDelta(p, rushing ? 'blockShedding' : 'runBlock', r) + w.strength * ratingDelta(p, 'strength', r);
  }
  const w = config.line.power;
  return mass + (rushing
    ? w.passRush * ratingDelta(p, 'passRush', r) + w.strength * ratingDelta(p, 'strength', r)
    : w.passBlock * ratingDelta(p, 'passBlock', r) + w.strength * ratingDelta(p, 'strength', r));
}

/**
 * Defender power minus the block's (extra blockers add `line.doubleTeamWeight` of theirs). With `run.bodies` on, mass in
 * a run block is each blocker's real weight against the defender's (`weightEdgeUnits`), not each man's against his own
 * position's average; ratings and strength as before.
 */
export function engagementDiff(rusher: Stone, blockers: Stone[], config: ResolvedConfig, mode: LineState['mode'] = 'pass'): number {
  // The two bodies against each other (`run.bodies`): each blocker's mass counts as his real weight against the defender's.
  const real = mode === 'run' && config.run.bodies.enabled;
  const block = blockers.reduce((sum, b, i) => sum + (power(b, false, mode, config) + (real ? config.body.block.run * (weightEdgeUnits(b, rusher, config) - massUnits(b, config)) : 0)) * (i === 0 ? 1 : config.line.doubleTeamWeight), 0);
  return staminaBlock(power(rusher, true, mode, config) - (real ? config.body.block.run * massUnits(rusher, config) : 0) - block, rusher, blockers, config);
}

/**
 * The rush move odds for one rusher (`line.rushMoves`, decision `rush` order: power, speed, bull) from the model's
 * call (power) and his record.
 */
export function rushMoveOdds(config: ResolvedConfig, record?: Tendencies): number[] {
  return learnedOdds('rush', config.line.rushMoves, record);
}

/** The rush move a rusher called this play (`power` until he's called one, or with rush moves off). */
export function rushMoveOf(state: Pick<PlayState, 'decisions'>, rusherId: string, config: ResolvedConfig): RushMove {
  const R = config.line.rushMoves;
  const o = R.enabled ? decisionOf(state, rusherId, 'rush') : -1;
  return R.moves[DECISIONS.rush[o < 0 ? 0 : o]!];
}

/** Where a run's blockers fit: the carrier once he has it, else the designed hole. */
export function runAim(state: PlayState, config: ResolvedConfig): Vec {
  const carrier = state.yac ? ballHolder(state) : null;
  if (carrier) return carrier.pos;
  const play = runPlayOf(state, config);
  const dir = state.call.type === 'run' ? state.call.dir : 1;
  return play ? { x: state.spotX + play.hole.x * dir, y: state.losY + play.hole.y } : { x: state.spotX, y: state.losY };
}

/**
 * Steering for the trenches while they're active: free rushers go at the
 * ball (the passer, or a pursuit angle on a runner); unengaged blockers step
 * in front of their man (or of whoever is coming free, or toward a
 * teammate's block to double it). Engaged players are placed by
 * `trenchTick`, so they just brake here. On a run, linebackers play their
 * coverage until they read it (`run.lbReadMs`).
 */
export function lineCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> {
  const line = state.line;
  const out: Record<string, SteerCommand> = {};
  const ball = ballHolder(state);
  if (!line || !ball || !lineActive(state)) return out;
  // Backs and tight ends on their way to a chip (`next.ol.chip`).
  if (line.chips) Object.assign(out, chipCommands(state, config));
  const disks = state.disks;
  const byId = { get: (id: string): Stone | undefined => diskOf(disks, id) };
  const elapsed = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  for (const id of line.rushers) {
    const r = byId.get(id);
    if (!r) continue;
    // A stunt's looper or a late blitzer (`next.ol.rush`) has his own way in.
    const planned = line.plan && !engagementOf(line, id) ? rushCommand(r, ball, state, config) : null;
    if (planned) {
      out[id] = planned;
      continue;
    }
    if (engagementOf(line, id)) {
      out[id] = { type: 'stop' };
      continue;
    }
    if (line.mode === 'run' && r.role !== 'DL' && (line.rf ? state.timeMs < (line.rf.readAt[id] ?? 0) : elapsed < config.run.lbReadMs)) continue;
    const speed = diskParams(config, r).maxSpeed * config.defense.speedMultiplier * (line.chipped ? chipSpeed(line.chipped[id], state.timeMs, config) : 1);
    // Run fits that hold (`next.rf`).
    const held = line.rf ? rfCommand(state, r, config) : null;
    if (held) {
      out[id] = held;
      continue;
    }
    // On a run the box plays its fits until the ball declares (`run.fit`).
    const fit = line.mode === 'run' && !line.rf ? fitPoint(r, ball, state, config) : null;
    // A passer on the move gets an angle taken on him too (`defense.contain.leadPasser`).
    const lead = ball.role !== 'QB' || (config.defense.contain.enabled && config.defense.contain.leadPasser);
    // A pocket with a shape (`next.ol`): a free edge rusher goes round, not through.
    const point = fit ?? (config.next.ol.enabled ? edgeRushPoint(r, ball, state, config) : null) ?? (lead ? pursuitPoint(r.pos, ball.pos, ball.vel, speed, config, ball.id === state.yac?.carrierId) : ball.pos);
    out[id] = { type: 'seek', point, speed, arrive: false };
  }
  // Blockers who have picked up a man off the count (`next.ol.pickup`).
  const taking = line.coming ? pickupCommands(state, ball, config) : null;
  if (taking) Object.assign(out, taking);
  const fit = line.mode === 'run' ? runAim(state, config) : ball.pos;
  const rushers = rushersOnField(state.disks, line);
  for (const [id, assigned] of entriesOf(line.assignments)) {
    const b = byId.get(id);
    if (!b || taking?.[id]) continue;
    if (engagementOf(line, id)) {
      out[id] = { type: 'stop' };
      continue;
    }
    const help = line.ru && helpTarget(line, b, line.engagements, line.freeUntil, state.timeMs, rushers, config);
    const lead = line.ru && !help ? leadTarget(state, line, b, leadSpot(line, fit, state.losY), line.engagements, line.freeUntil, state.timeMs, rushers, config) : undefined;
    if (lead === null) {
      out[id] = { type: 'seek', point: leadThrough(b, leadSpot(line, fit, state.losY), state, config), speed: diskParams(config, b).maxSpeed, arrive: false };
      continue;
    }
    const target = help ?? lead ?? (line.plan ? rushHelp(b, line, line.engagements, rushers, state.timeMs, config.line.maxBlockersPerRusher) : null) ?? blockTarget(b, assigned, line.engagements, line.freeUntil, state.timeMs, rushers, config);
    if (!target) {
      out[id] = { type: 'stop' };
      continue;
    }
    // An edge a person plays (`next.ol`): his blocker stays between him and the passer, and plants to change direction.
    const shield = shieldPoint(b, target, ball.pos, state, config);
    if (shield) {
      out[id] = { type: 'seek', point: shield, speed: diskParams(config, b).maxSpeed, arrive: true, plant: true };
      continue;
    }
    // A pocket with a shape (`next.ol`): the man on an edge kicks out and back to meet him.
    const kick = config.next.ol.enabled ? kickSetPoint(b, target, state, config) : null;
    if (kick) {
      out[id] = { type: 'seek', point: kick, speed: diskParams(config, b).maxSpeed, arrive: true };
      continue;
    }
    // Get between him and the ball.
    const u = unit(target.pos, fit, BACKFIELD);
    const reach = sizeOf(config, target) + sizeOf(config, b);
    let point = line.ru && climbing(b, target, line, state.losY, config) ? climbPoint(b, target, fit, reach, state, config) : { x: target.pos.x + u.x * reach, y: target.pos.y + u.y * reach };
    // Bodies (`body.collision.pull`): a man far across is pulled to, along behind the line until he's level with him
    // (bodies would stop him running through the line).
    if (pulls(b, point.x, line, state.losY, config)) point = { x: point.x, y: Math.min(b.pos.y, state.losY - (line.ru?.wide !== undefined ? config.next.ru.wide.depthYds : config.body.collision.pull.depthYds)) };
    out[id] = { type: 'seek', point, speed: diskParams(config, b).maxSpeed, arrive: false };
  }
  return out;
}

/** The rushers, in the order they stand in `disks`. */
const rushersOnField = (disks: readonly Stone[], line: LineState): Stone[] => { const set = rusherSet(line); return disks.filter((d) => set.has(d.id)); };

/** `Object.entries` of a line's assignments (carried unchanged from tick to tick, so each is listed once). */
const assignmentEntries = new WeakMap<Readonly<Record<string, string | null>>, readonly [string, string | null][]>();
function entriesOf(a: Readonly<Record<string, string | null>>): readonly [string, string | null][] {
  let e = assignmentEntries.get(a);
  if (!e) assignmentEntries.set(a, (e = Object.entries(a)));
  return e;
}

/** `line.rushers` as a set (the list is carried unchanged from tick to tick, so each is built once). */
const rusherSets = new WeakMap<readonly string[], ReadonlySet<string>>();
function rusherSet(line: LineState): ReadonlySet<string> {
  let s = rusherSets.get(line.rushers);
  if (!s) rusherSets.set(line.rushers, (s = new Set(line.rushers)));
  return s;
}

/** Who a blocker goes for: his man if he's blockable, else the nearest free defender, else the nearest block he can double. */
function blockTarget(b: Stone, assigned: string | null, engagements: readonly Engagement[], freeUntil: Readonly<Record<string, number>>, now: number, rushers: readonly Stone[], config: ResolvedConfig): Stone | null {
  const blockable = (r: Stone) => !engagementIn(engagements, r.id) && (freeUntil[r.id] ?? -Infinity) <= now;
  const mine = rushers.find((r) => r.id === assigned);
  if (mine && blockable(mine)) return mine;
  let best: Stone | null = null;
  for (const r of rushers) if (blockable(r) && (!best || distance(b.pos, r.pos) < distance(b.pos, best.pos))) best = r;
  if (best) return best;
  for (const e of engagements) {
    const r = rushers.find((x) => x.id === e.rusherId);
    if (r && e.blockerIds.length < config.line.maxBlockersPerRusher && (!best || distance(b.pos, r.pos) < distance(b.pos, best.pos))) best = r;
  }
  return best;
}

/**
 * One tick of the trenches, after everyone has moved: blocks start, engaged
 * pairs move (pass: toward the passer, at a pace set by ratings and a pocket
 * that collapses over time; run: along the blocker's drive), defenders roll
 * to shed their block, and a free rusher who reaches the passer rolls for the
 * sack. When the trenches stop mattering (a pass is thrown) every block breaks up.
 */
export function trenchTick(state: PlayState, config: ResolvedConfig): PlayState {
  const line = state.line;
  if (!line || state.phase !== 'live') return state;
  const ball = ballHolder(state);
  if (!ball || !lineActive(state)) return line.engagements.length === 0 ? state : { ...state, line: { ...line, engagements: [] } };
  const L = config.line;
  const run = line.mode === 'run';
  const now = state.timeMs;
  const dt = config.sim.tickMs / 1000;
  const playS = (now - (state.snapTimeMs ?? now)) / 1000;
  const disks = [...state.disks];
  const get = (id: string): Stone | undefined => diskOf(disks, id);
  const put = (d: Stone) => {
    const i = diskIndex(disks, d.id);
    if (i >= 0) disks[i] = d;
  };
  // Events and the free times are copied on their first change this tick (most ticks have none).
  let events = state.events;
  const emit = (e: PlayState['events'][number]): void => {
    if (events === state.events) events = [...events];
    events.push(e);
  };
  // Engagements are copied when one changes (a second blocker joins), not every tick.
  let engagements = [...line.engagements];
  let freeUntil = line.freeUntil;
  const setFree = (id: string, ms: number): void => {
    if (freeUntil === line.freeUntil) freeUntil = { ...freeUntil };
    freeUntil[id] = ms;
  };
  const engaged = (id: string) => engagementIn(engagements, id) !== undefined;

  // New blocks: each free blocker takes on his target once they meet (nobody moves until they have).
  const rushers = rushersOnField(disks, line);
  const lead = line.ru ? leadSpot(line, runAim(state, config), state.losY) : null;
  // Lanes that develop (`next.ru.lanes`): the run called, its way and its hole.
  const called = line.ru && config.next.ru.lanes.enabled ? runPlayOf(state, config) : null;
  const lanes = called && state.call.type === 'run' ? { play: called, dir: state.call.dir, holeX: state.spotX + called.hole.x * state.call.dir } : null;
  let rngT = state.rng;
  // Rush moves called this tick (`line.rushMoves`): copied on the first.
  let decisions = state.decisions;
  const RM = config.line.rushMoves;
  // A back who has picked up a blitzer blocks too, and a man off the count joins the rushers once he is blocked (`next.ol.pickup`).
  let counted = line.rushers;
  const helpers = line.coming ? Object.values(line.coming).filter((c) => c.by && line.assignments[c.by] === undefined).map((c) => [c.by!, null] as const) : [];
  // The two have met: he joins the block on him, or starts one.
  const meet = (bid: string, b: Stone, target: Stone): void => {
    const existing = engagements.find((e) => e.rusherId === target.id);
    // (A driven defender who stands still beats nothing.)
    if (!existing && run && !(state.minds?.[target.id] && length(state.minds[target.id]!.go) <= MINDS.deadZone)) {
      // A run block: the defender may beat it at once (penetration).
      const P = config.run.penetration;
      const roll = nextFloat(rngT);
      rngT = roll.state;
      if (roll.value < P.chance * Math.max(P.minFactor, 1 + P.perPower * engagementDiff(target, [b], config, 'run'))) {
        setFree(target.id, now + config.run.shed.freeMs);
        emit({ type: 'shed', rusherId: target.id, timeMs: now });
        return;
      }
    }
    if (existing) {
      if (existing.blockerIds.length >= L.maxBlockersPerRusher) return;
      engagements[engagements.indexOf(existing)] = { ...existing, blockerIds: [...existing.blockerIds, bid] };
    } else {
      // A pass rusher the engine plays calls his rush move when he's first engaged (a side draw: no roll spent).
      if (!run && RM.enabled && !driven(state, target.id) && decisionOf({ decisions }, target.id, 'rush') < 0) {
        const option = line.plan?.first[target.id] ?? pickOption(rushMoveOdds(config, state.tendencies?.[target.id]), sideDraw(rngT, target.id, 'rush'));
        decisions = [...(decisions ?? []), [target.id, 'rush', option]];
      }
      const contact = { x: (b.pos.x + target.pos.x) / 2, y: (b.pos.y + target.pos.y) / 2 };
      engagements.push({ rusherId: target.id, blockerIds: [bid], contact, sinceMs: now, drive: run ? unit(b.pos, target.pos, UPFIELD) : null, ...(lanes ? laneFight(line, target, lanes.holeX, lanes.dir) : {}) });
    }
    if (!counted.includes(target.id)) counted = [...counted, target.id];
    emit({ type: 'engage', blockerId: bid, rusherId: target.id, timeMs: now });
  };
  for (const [bid, assigned] of helpers.length ? [...entriesOf(line.assignments), ...helpers] : entriesOf(line.assignments)) {
    const b = get(bid);
    if (!b || engaged(bid) || state.minds?.[bid]) continue;
    const picked = line.coming ? pickedUpBy(bid, line, disks, now) : null;
    const bodies = bodiesOn(config);
    const reachOf = (t: Stone): number => bodies
      ? contactYds(b, t, config) + config.body.collision.contactMarginYds
      : diskParams(config, b).radiusYds + diskParams(config, t).radiusYds + (run ? config.run.engageMarginYds : L.engageMarginYds);
    const help = lead && helpTarget(line, b, engagements, freeUntil, now, rushers, config);
    const led = lead && !help ? leadTarget(state, line, b, lead, engagements, freeUntil, now, rushers, config) : undefined;
    // A man leading through with nobody at the hole blocks only a man in his way.
    const through = lead && led === null ? leadThrough(b, lead, state, config) : null;
    let target = (picked && !engaged(picked.id) ? picked : null) ?? help ?? led ?? (through ? metRusher(b, through, rushers, engagements, freeUntil, now, reachOf, config.body.collision.meetConeCos) : (line.plan ? rushHelp(b, line, engagements, rushers, now, L.maxBlockersPerRusher) : null) ?? blockTarget(b, assigned, engagements, freeUntil, now, rushers, config));
    if (!target) continue;
    // Bodies (`body.collision`): a block starts when the two bodies meet, and a blocker who runs into another free
    // rusher on his way blocks the man in front of him.
    // A man leading on the run gets his hands on a defender from a little further (`next.ru.lead.armsYds`).
    const arms = lead && led !== undefined ? config.next.ru.lead.armsYds : 0;
    if (distance(b.pos, target.pos) > reachOf(target) + arms) {
      if (config.next.ol.enabled && !run) {
        // Pass-setting, he keeps his chest to his man all the way to the block.
        if (distance(b.pos, target.pos) <= config.next.ol.pocket.set.faceYds) put({ ...b, facing: angleOf({ x: target.pos.x - b.pos.x, y: target.pos.y - b.pos.y }) });
        if (kickSetPoint(b, target, state, config)) continue;
      }
      if (!bodies) continue;
      // A puller's way is along the line (he runs past the man over him, and kicks out one who crosses his path).
      const way = pulls(b, target.pos.x, line, state.losY, config) ? { x: target.pos.x, y: b.pos.y } : target.pos;
      const met = metRusher(b, way, rushers, engagements, freeUntil, now, reachOf, config.body.collision.meetConeCos);
      if (!met) continue;
      target = met;
    }
    meet(bid, b, target);
  }
  // A driven blocker (`sim/minds.ts`) blocks whom he means to, once they meet.
  if (state.minds) for (const id of Object.keys(state.minds)) {
    const b = get(id), target = b && !engaged(id) ? mindTarget({ ...state, disks }, b, engagements, freeUntil, config) : null;
    if (b && target) meet(id, b, target);
  }

  // Engaged pairs: move, place, and roll for the shed.
  let rng = rngT;
  const hole = run ? runAim(state, config) : ball.pos;
  const kept: Engagement[] = [];
  const pocket = !run && pocketOn(state, config);
  for (const e of engagements) {
    const r = get(e.rusherId);
    const blockers = e.blockerIds.map(get).filter((b): b is Stone => !!b);
    if (!r || blockers.length === 0) continue;
    // A pass rush is played with his move (`power`, the plain matchup, until he's called one).
    const rm = run ? null : rushPhase(e, r, blockers[0]!, { ...state, decisions }, config) ?? rushMoveOf({ decisions }, r.id, config);
    const diff = engagementDiff(r, blockers, config, line.mode) + (rm?.rating ? rm.ratingWeight * (ratingDelta(r, rm.rating, config.ratings) - ratingDelta(blockers[0]!, rm.rating, config.ratings)) : 0) + (r.star ? closerPower(r, line.mode, config) : 0);
    const rr = sizeOf(config, r);
    let u: Vec;
    let move: number;
    // A pocket with a shape (`next.ol`): the block's own step, and what the passer's depth does to the shed.
    let shaped: { step: Vec; shedFactor: number } | null = null;
    // With a driven man in it (`sim/minds.ts`) the block goes where the two of them work it.
    const mind = state.minds ? mindBlock({ ...state, disks }, r, blockers[0]!, ball, e.drive, diff, line.mode, playS, distance(e.contact, ball.pos) - sizeOf(config, ball) - rr - L.push.stopShortYds, rr + sizeOf(config, blockers[0]!), config) : null;
    if (mind) {
      u = mind.u;
      move = 0;
      // The same odds to get off it as anyone in this pocket has.
      shaped = { step: mind.step, shedFactor: pocket ? pocketMove(e, r, ball, diff, 0, 0, state, config).shedFactor : 1 };
    } else if (e.drive) {
      // Run block: the blocker drives him along the drive (back toward the ball if the defender wins).
      const P = config.run.push;
      const v = Math.max(P.minYdsPerS, Math.min(P.maxYdsPerS, P.baseYdsPerS - P.perPowerYdsPerS * diff));
      const turned = lanes ? laneBlock(state, e, lanes.play, lanes.dir, diff, v, blockers.length < 2 && isCombo(line, e), dt, config) : null;
      u = turned?.drive ?? e.drive;
      move = (turned?.speed ?? v) * dt;
    } else {
      u = unit(e.contact, ball.pos, BACKFIELD);
      const room = distance(e.contact, ball.pos) - sizeOf(config, ball) - rr - L.push.stopShortYds;
      let v = L.push.baseYdsPerS + L.push.perPowerYdsPerS * diff + L.push.collapseYdsPerS2 * playS;
      if (rm && v > 0) v *= rm.pushFactor;
      v = Math.max(L.push.minYdsPerS, Math.min(L.push.maxYdsPerS, v));
      // Pass block: the contact point moves toward the passer (u), the rusher on the far side of it.
      u = { x: -u.x, y: -u.y };
      move = -Math.min(v * dt, Math.max(0, room));
      if (pocket) {
        shaped = pocketMove(e, r, ball, diff, v, room, state, config);
        const c = line.chipped?.[r.id];
        if (c) {
          const slow = chipSpeed(c, now, config);
          shaped = { step: { x: shaped.step.x * slow, y: shaped.step.y * slow }, shedFactor: shaped.shedFactor * chipShed(c, now, config) };
        }
      }
    }
    // `u` points from the blocker to the defender; the contact point moves `move` along it.
    const contact = shaped ? { x: e.contact.x + shaped.step.x, y: e.contact.y + shaped.step.y } : { x: e.contact.x + u.x * move, y: e.contact.y + u.y * move };
    const vel = shaped ? { x: shaped.step.x / dt, y: shaped.step.y / dt } : { x: (u.x * move) / dt, y: (u.y * move) / dt };
    // Face each other across the block.
    const toBlocker = angleOf({ x: -u.x, y: -u.y });
    const place = { x: contact.x + u.x * rr, y: contact.y + u.y * rr };
    put({ ...r, pos: line.ru ? stepTo(r.pos, place, config.next.ru.combo.joinYdsPerS * dt) : place, vel, facing: toBlocker });
    // The second man fits in beside the first, along the perpendicular (-u.y, u.x): `side` is picked when he joins (on
    // a run away from the hole, the carrier or the play's hole before the handoff, so he walls it off without standing
    // in it; on a pass the side he came from) and changes only once the hole is clearly on his side
    // (`line.double.flipYds`); `lean` is where he stands now, sliding to `side` at `line.double.slideYdsPerS`. (Reading
    // the side by x every tick put him on the other side each tick whenever the drive ran upfield: J's "pulling
    // lineman glitches side to side", 2026-12-06.)
    const second = blockers[1];
    let side = e.side;
    let lean = e.lean;
    if (second) {
      const D = L.double;
      const across = (q: Vec): number => (q.x - contact.x) * -u.y + (q.y - contact.y) * u.x;
      // A combination's helper stays on the side he came from: he is about to climb (`next.ru.combo`).
      const combo = !!line.ru && isCombo(line, e);
      if (side === undefined) lean = side = (run && !combo ? -across(hole) : across(second.pos)) < 0 ? -1 : 1;
      else if (run && !combo && across(hole) * side > D.flipYds) side = side === 1 ? -1 : 1;
      // His path round the first man (below) is 2r·(l, 1 − l²) for lean l: d/dl has length 2r·√(1 + 4l²).
      const at = lean ?? side;
      const step = (D.slideYdsPerS * dt) / (2 * sizeOf(config, second) * Math.sqrt(1 + 4 * at * at));
      lean = at < side ? Math.min(side, at + step) : Math.max(side, at - step);
    }
    blockers.forEach((b, i) => {
      const rb = sizeOf(config, b);
      // Beside the first man, or on his way round behind him (a parabola, two bodies back at the middle) while he slides.
      const l = i === 0 ? 0 : lean ?? 1;
      const off = i === 0 ? 0 : 2 * rb * l;
      const back = rb + (i === 0 ? 0 : 2 * rb * (1 - l * l));
      const at = { x: contact.x - u.x * back - u.y * off, y: contact.y - u.y * back + u.x * off };
      put({ ...b, pos: line.ru ? stepTo(b.pos, at, config.next.ru.combo.joinYdsPerS * dt) : at, vel, facing: angleOf(u) });
    });

    const shed = run ? config.run.shed : L.shed;
    const double = (blockers.length > 1 ? L.shed.doubleTeamFactor : 1) * bulkShed(r, blockers, config);
    // A passer on the move: the edge he's gone to gets off his block to force him, the far edge chases (`defense.contain`).
    const contain = !run && ball.role === 'QB' ? containShedPerS(state, e.rusherId, line.rushers, ball, config) : 0;
    // Past the line (`next.ru.climb.shedFactor`): a linebacker in space gets off a block sooner than a lineman.
    const space = lanes && r.role !== 'DL' ? config.next.ru.climb.shedFactor : 1;
    const perS = space * (shed.basePerS + shed.growthPerS2 * playS + contain) * Math.max(shed.minFactor, 1 + shed.perPower * diff) * double * (rm?.shedFactor ?? 1) * (shaped?.shedFactor ?? 1) * shedScale(state, e.rusherId, config) * (line.rf ? rfShedFactor(state, r, ball.pos, config) : 1) * (r.star ? closerShed(r, blockers.length, line.mode, playS, config) : 1);
    const roll = nextFloat(rng);
    rng = roll.state;
    if (roll.value < (mind ? (mind.idle ? 0 : perS + mind.clearPerS) : perS) * dt) {
      setFree(e.rusherId, now + shed.freeMs);
      // Pass rush: he comes off the block already moving at the passer.
      if (!run && L.shed.burstYdsPerS > 0) {
        const cur = get(e.rusherId);
        if (cur) {
          const to = mind && state.minds?.[cur.id] ? unit({ x: 0, y: 0 }, mind.way, BACKFIELD) : unit(cur.pos, ball.pos, BACKFIELD);
          const burst = (pocket && isEdge(cur, state) ? config.next.ol.pocket.edge.burstYdsPerS : L.shed.burstYdsPerS) * (cur.star ? closerBurst(cur, config) : 1);
          put({ ...cur, vel: { x: to.x * burst, y: to.y * burst } });
        }
      }
      emit({ type: 'shed', rusherId: e.rusherId, timeMs: now });
      continue;
    }
    kept.push(side === undefined ? { ...e, contact, ...(lanes && run ? { drive: u } : {}) } : { ...e, contact, ...(lanes && run ? { drive: u } : {}), side, ...(lean !== undefined ? { lean } : {}) });
  }
  engagements = kept;

  // A free rusher on the passer: the sack.
  const qb = holder(state);
  if (qb && !run && !state.yac) {
    const qbNow = get(qb.id) ?? qb;
    const qr = sizeOf(config, qbNow);
    for (const id of line.rushers) {
      const r = get(id);
      if (!r || (r.stunUntilMs !== null && r.stunUntilMs > now) || isGrasping(state, id)) continue;
      const s = L.sack;
      // Still blocked, he can only reach round his man once the pocket has caved in on the passer.
      const held = engaged(id);
      if (held && s.engagedFactor <= 0) continue;
      if (distance(r.pos, qbNow.pos) > qr + sizeOf(config, r) + (bodiesOn(config) ? config.body.collision.sackArmYds * (held ? 1 : armScale(r, config)) : L.sack.marginYds) + (held ? s.engagedReachYds : 0)) continue;
      const chance = (s.chancePerTick + s.perTackling * ratingDelta(r, 'tackling', config.ratings) - s.perElusiveness * ratingDelta(qbNow, 'elusiveness', config.ratings)) * (held ? s.engagedFactor * (pocket ? heldReachFactor(r, qbNow, state, config) : 1) : pocket ? dodgeFactor(r, qbNow, state, config) : 1);
      const roll = nextFloat(rng);
      rng = roll.state;
      const next: PlayState = { ...state, disks, rng, events, line: { ...line, rushers: counted, engagements, freeUntil }, ...(decisions ? { decisions } : {}) };
      if (roll.value < sizedTackle(chance, r, qbNow, config)) return config.next.tk.enabled ? graspOrSack(next, qbNow, r, config, sack) : sack(next, qbNow, r, config);
      put({ ...r, stunUntilMs: now + s.missStunMs });
    }
  }
  const after: PlayState = { ...state, disks, rng, events, line: { ...line, rushers: counted, engagements, freeUntil }, ...(decisions ? { decisions } : {}) };
  // The pocket is a pass's, the double teams' climb a run's: never both on one snap.
  if (pocket && qb) {
    const passer = get(qb.id) ?? qb;
    return climbPocket(pickupTick(chipTick(after, config), passer, config), passer, after.line!, config);
  }
  const blocked = lead ? comboTick(pullStep(after, lead.x, config), config) : after;
  return line.rf ? rfSort(blocked, config) : blocked;
}

/** The passer goes down with the ball behind the line. */
export function sack(state: PlayState, qb: Stone, rusher: Stone, config: ResolvedConfig): PlayState {
  const yards = qb.pos.y - state.losY;
  const withEvent = { ...state, events: [...state.events, { type: 'sack' as const, rusherId: rusher.id, qbId: qb.id, timeMs: state.timeMs, yards }] };
  return endPlay(withEvent, 'sack', 'sack', config, { yards, winnerId: rusher.id, tacklerId: rusher.id, ballPos: qb.pos });
}

/** Whether a puller is still pulling to his man (`body.collision.pull`): behind the line, his man far across. */
const pulls = (b: Stone, toX: number, line: LineState, losY: number, config: ResolvedConfig): boolean =>
  bodiesOn(config) && !!line.pullers?.includes(b.id) && b.pos.y < losY && Math.abs(toX - b.pos.x) > config.body.collision.pull.lateralYds;

/**
 * The nearest free rusher a blocker's body is up against on his way `toward` a spot (`body.collision`): within his
 * reach, not in a block, and in his way (within `cone`, a cosine, of his line to the spot).
 */
function metRusher(b: Stone, toward: Vec, rushers: readonly Stone[], engagements: readonly Engagement[], freeUntil: Readonly<Record<string, number>>, now: number, reachOf: (t: Stone) => number, cone: number): Stone | null {
  const tx = toward.x - b.pos.x, ty = toward.y - b.pos.y;
  const tl = Math.sqrt(tx * tx + ty * ty);
  let best: Stone | null = null, bestD = Number.POSITIVE_INFINITY;
  for (const r of rushers) {
    if (engagementIn(engagements, r.id) || (freeUntil[r.id] ?? -Infinity) > now) continue;
    const d = distance(b.pos, r.pos);
    if (d > reachOf(r) || d >= bestD) continue;
    if (tl > 0 && d > 0 && ((r.pos.x - b.pos.x) * tx + (r.pos.y - b.pos.y) * ty) / (d * tl) < cone) continue;
    best = r; bestD = d;
  }
  return best;
}
