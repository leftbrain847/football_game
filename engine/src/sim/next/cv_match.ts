import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { clamp, length, type Vec } from '../../math/vec';
import { depthScale } from '../defenseRoles';
import { fieldLength } from '../field';
import { compareIds, isActiveDefender, passerOf, type Assignment, type Observation, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { breakBase, eyesOn, lateFactor, planEyes, sawThrow, type Look } from './cv_eyes';

/**
 * Zones that match (`next.cv`, off by default): the underneath zones of any call share out the receivers as one unit
 * each tick, instead of each taking the man nearest his spot. Pure: it reads only what the defense sees (`seen`) and
 * who had whom last tick (`CvMemory`, kept with the defense's memory while the feature is on).
 */
type Seen = Observation['offense'][number];
type ZoneAssignment = Extract<Assignment, { type: 'zone' }>;

/** What the zones carry from tick to tick: defender id → the receiver he has. */
export interface CvMemory {
  has: Record<string, string>;
  /** Verticals an underneath zone is running with: he stays with one until it breaks off, even when a deep zone comes free. */
  carry: string[];
  /** Eyes (`next.cv.eyes`): where the passer has looked, who is ready to jump a stare, and how far across each man leaned at the throw. */
  looks: Look[];
  jump: Record<string, string | -1 | 1>;
  lean: Record<string, Vec>;
  /** The passer is out of the pocket (`next.cv.plaster`). */
  out?: true;
  /** While a throw is in the air: who sees it sooner or later than his usual time, and by what factor. */
  late?: { launchMs: number; by: Record<string, number> };
}

export interface ZonePlan {
  /** Zone defender id → his receiver, or `null` with nobody in his area. */
  has: ReadonlyMap<string, string | null>;
  /** The passer has left the pocket: stay with your man. */
  plaster: boolean;
  /** Where they see the passer (their reaction time ago). */
  passer: Vec | undefined;
  /** The free man who goes for him as he comes at the line (`null` = nobody). */
  attacks: string | null;
  /** The deep zones' threats: receivers running deep, or already past the underneath zones. */
  threats: ReadonlySet<string>;
  /** Which of them no deep zone has, by the deep defender nearest across. */
  loose: ReadonlyMap<string, readonly string[]>;
  /** Receivers running deep that the deep zones can't take: whoever has one runs with him, however deep. */
  carry: ReadonlySet<string>;
  /** Receivers running deep whom a deep zone has. */
  owned: ReadonlySet<string>;
  /** How far the landmarks have slid with the passer. */
  shift: number;
  /** How far off his spot each man leans with the passer's eyes. */
  lean: ReadonlyMap<string, Vec>;
  memory: CvMemory;
}

/** Heading upfield at the deep zones, not across (`zone.laneVerticalRatio`), and past the underneath zones within `zone.deepBailS`. */
function runsDeep(r: Seen, losY: number, config: ResolvedConfig): boolean {
  const z = config.defense.zone;
  return r.vel.y >= z.laneVerticalRatio * Math.abs(r.vel.x) && r.vel.y > 0 && r.pos.y + r.vel.y * z.deepBailS >= losY + depthScale(losY, config) * z.underneathDepthYds;
}

/**
 * Share receivers out among zone defenders at the least total cost (every way of doing it is tried: at most
 * a handful of receivers). Ties go to the first defender and receiver by id.
 */
export function shareOut(cost: readonly (readonly number[])[], receivers: number, uncovered: readonly number[], reach: number): (number | null)[] {
  const full = 1 << receivers;
  // best[mask] = the cheapest way for the defenders so far to have taken exactly the receivers in `mask`.
  let best = new Array<number>(full).fill(Infinity);
  best[0] = 0;
  const picks: Int8Array[] = [];
  for (const row of cost) {
    const next = best.slice();
    const pick = new Int8Array(full).fill(-1);
    for (let mask = 0; mask < full; mask++) {
      const b = best[mask]!;
      if (b === Infinity) continue;
      for (let r = 0; r < receivers; r++) {
        if (mask & (1 << r) || row[r]! > reach) continue;
        const to = mask | (1 << r), c = b + row[r]!;
        if (c < next[to]!) { next[to] = c; pick[to] = r; }
      }
    }
    picks.push(pick);
    best = next;
  }
  let end = 0, low = Infinity;
  for (let mask = 0; mask < full; mask++) {
    let c = best[mask]!;
    for (let r = 0; r < receivers; r++) if (!(mask & (1 << r))) c += uncovered[r]!;
    if (c < low) { low = c; end = mask; }
  }
  const out = new Array<number | null>(cost.length).fill(null);
  for (let i = cost.length - 1; i >= 0; i--) {
    const r = picks[i]![end]!;
    if (r >= 0) { out[i] = r; end &= ~(1 << r); }
  }
  return out;
}

/** This tick's plan for the zone defenders, deep and underneath, from the receivers they see and everyone on offense `all` (the passer too) (`null` = the feature is off, or nobody plays zone). */
export function planZones(state: PlayState, seen: Observation, assignments: Record<string, Assignment>, all: Observation, config: ResolvedConfig, steered?: (id: string) => boolean): ZonePlan | null {
  if (!config.next.cv.enabled) return null;
  const M = config.next.cv.match, P = config.next.cv.plaster;
  const qb = passerOf(state), qbAt = qb ? all.offense.find((o) => o.id === qb.id)?.pos : undefined;
  // Out of the pocket (as they see it): slide with him, then plaster.
  const L = config.defense.match;
  const shift = P.enabled && qb && qbAt ? clamp((qbAt.x - qb.home.x) * L.launchShift, -L.maxLaunchShiftYds, L.maxLaunchShiftYds) : 0;
  // Once he is out it holds until he is well back in, so nobody drops his man over a step.
  const plaster = P.enabled && !!qbAt && Math.abs(qbAt.x - state.spotX) > (state.defense.cv?.out ? P.backInYds : P.pocketYds);
  const under: { d: Stone; at: Vec }[] = [];
  const deep: { d: Stone; at: Vec }[] = [];
  const manned = new Set<string>();
  for (const d of state.disks) {
    const a = assignments[d.id];
    // A man somebody else steers (a person) is nobody's help: he gets no receiver, so his teammates cover for him.
    if (!a || !isActiveDefender(d) || steered?.(d.id)) continue;
    if (a.type === 'man') manned.add(a.targetId);
    else if (a.deep) deep.push({ d, at: a.landmark });
    else under.push({ d, at: slide(a.landmark, shift, config) });
  }
  if (under.length + deep.length === 0) return null;
  under.sort((a, b) => compareIds(a.d.id, b.d.id));
  deep.sort((a, b) => compareIds(a.d.id, b.d.id));
  const had = state.defense.cv?.has ?? {}, ran = state.defense.cv?.carry ?? [];
  const has = new Map<string, string | null>();
  const eyes = eyesOn(config) ? planEyes(state, seen, assignments, config, steered, qbAt) : null;
  // On their men while the passer runs around, the underneath zones aren't watching his eyes.
  if (eyes && plaster && state.ball.status === 'held') for (const { d } of under) { eyes.lean.delete(d.id); delete eyes.jump[d.id]; }
  const memory: CvMemory = { has: {}, carry: [], looks: eyes?.looks ?? [], jump: eyes?.jump ?? {}, lean: {}, ...(plaster ? { out: true as const } : {}) };
  if (eyes) for (const [id, v] of eyes.lean) memory.lean[id] = v;
  if (eyes && state.ball.status === 'inFlight') {
    const { from, to, targetId, launchMs, lateral } = state.ball;
    const old = state.defense.cv?.late;
    memory.late = old?.launchMs === launchMs ? old : { launchMs, by: {} };
    // A lateral isn't a throw anybody read.
    if (memory.late !== old && !lateral) for (const d of state.disks) {
      const f = assignments[d.id]?.type === 'zone' ? lateFactor(d, eyes.lean.get(d.id)?.x ?? 0, eyes.jump[d.id], from, to, targetId, config) : 1;
      if (f !== 1) memory.late.by[d.id] = f;
    }
  }
  const z = config.defense.zone;
  // The deep zones first: one man each, nearest across, who runs deep or is already past the underneath zones (a deep crosser).
  const past = state.losY + depthScale(state.losY, config) * z.underneathDepthYds + z.carryYds;
  const deepMen = seen.offense.filter((r) => runsDeep(r, state.losY, config) || r.pos.y + r.vel.y * M.leadS >= past).sort((a, b) => compareIds(a.id, b.id));
  // A vertical an underneath zone is running with goes to whoever is still free, over the top of the two of them.
  const isRan = (r: Seen): boolean => ran.includes(r.id) && runsDeep(r, state.losY, config);
  const deepShare = shareOut(
    deep.map(({ d, at }) =>
      deepMen.map((r) => {
        const x = r.pos.x + r.vel.x * M.leadS;
        return (isRan(r) ? M.deepReachYds : 0) + Math.max(0, M.deepLandmarkShare * Math.abs(x - at.x) + (1 - M.deepLandmarkShare) * Math.abs(x - d.pos.x) - (had[d.id] === r.id ? M.stickYds : 0));
      }),
    ),
    deepMen.length,
    deepMen.map((r) => (isRan(r) ? 2 : 1) * M.deepReachYds),
    2 * M.deepReachYds,
  );
  const taken = new Set<string>();
  deep.forEach(({ d }, i) => {
    const r = deepShare[i], id = r === null || r === undefined ? null : deepMen[r]!.id;
    has.set(d.id, id);
    if (!id) return;
    if (!isRan(deepMen[r!]!)) taken.add(id);
    memory.has[d.id] = id;
  });
  // A vertical they can't take is run with underneath, and stays so until he breaks it off.
  // Let go once he is well past everybody short (`carryToYds`), but never with the throw up, nor with nobody deep at all.
  const carry = new Set<string>(), thrown = all.ball.status !== 'held';
  for (const r of seen.offense) if (!manned.has(r.id) && !taken.has(r.id) && runsDeep(r, state.losY, config) && (deep.length === 0 || r.pos.y <= past + M.carryToYds || (thrown && ran.includes(r.id)))) carry.add(r.id);
  const loose = new Map<string, string[]>();
  const over = new Set(deep.map(({ d }) => has.get(d.id)));
  for (const r of deepMen) {
    if (over.has(r.id) || deep.length === 0) continue;
    const near = deep.reduce((b, e) => (Math.abs(e.d.pos.x - r.pos.x) < Math.abs(b.d.pos.x - r.pos.x) ? e : b));
    loose.set(near.d.id, [...(loose.get(near.d.id) ?? []), r.id]);
  }
  // In the pattern: past the backfield by where he's headed, and not a man-to-man defender's.
  const men = seen.offense.filter((r) => !manned.has(r.id) && r.pos.y + r.vel.y * M.leadS >= state.losY - M.backfieldYds).sort((a, b) => compareIds(a.id, b.id));
  const cap = config.defense.zone.carryYds;
  const cost = under.map(({ d, at }) =>
    men.map((r) => {
      const x = r.pos.x + r.vel.x * M.leadS, y = r.pos.y + r.vel.y * M.leadS;
      // Past his depth he is the deep zones', unless they have nobody for him.
      if (y > at.y + cap && !carry.has(r.id) && !(plaster && had[d.id] === r.id)) return Infinity;
      const dy = y - at.y;
      const spot = det.hypot(x - at.x, dy < 0 ? dy * M.frontWeight : carry.has(r.id) ? 0 : dy);
      const near = det.hypot(x - d.pos.x, y - d.pos.y);
      return Math.max(0, M.landmarkShare * spot + (1 - M.landmarkShare) * near - (had[d.id] === r.id ? (plaster ? P.stickYds : M.stickYds) : 0));
    }),
  );
  const front = state.losY + (depthScale(state.losY, config) * z.underneathDepthYds) / 2;
  const left = men.map((r) => (plaster && !taken.has(r.id) ? P.uncoveredYds : carry.has(r.id) ? M.reachYds : taken.has(r.id) ? M.uncoveredDeepYds : r.pos.y + r.vel.y * M.leadS < front ? M.uncoveredFrontYds : M.uncoveredYds));
  // A call that keeps its zones small and carries nobody across (sink, tampa) keeps doing so.
  const reach = plaster ? P.reachYds : Math.min(M.reachYds, z.radiusYds + config.defense.match.carryYds);
  const share = shareOut(cost, men.length, left, reach);
  under.forEach(({ d }, i) => {
    const r = share[i];
    const id = r === null || r === undefined ? null : men[r]!.id;
    has.set(d.id, id);
    if (!id) return;
    memory.has[d.id] = id;
    if (carry.has(id)) memory.carry.push(id);
  });
  return { has, plaster, passer: qbAt, attacks: plaster && qbAt && all.ball.status === 'held' && state.losY - qbAt.y <= P.attackYds ? attacker(under, has, seen.offense.filter((r) => !manned.has(r.id) && ![...has.values()].includes(r.id)), qbAt, state.losY, config) : null, threats: new Set(deepMen.map((r) => r.id)), loose, carry, owned: taken, shift, lean: eyes?.lean ?? new Map<string, Vec>(), memory };
}

/**
 * The free underneath man nearest the passer, unless a receiver nobody has (`open`) is his to worry about: in front of
 * him across, no deeper than the underneath zones, and out for a pass (running, or past the line). A back standing in
 * to block, or leading the passer, isn't.
 */
function attacker(under: readonly { d: Stone; at: Vec }[], has: ReadonlyMap<string, string | null>, open: readonly Seen[], p: Vec, losY: number, config: ResolvedConfig): string | null {
  const z = config.defense.zone, leadYds = config.next.cv.plaster.leadYds;
  let best: string | null = null, far = Infinity;
  for (const { d, at } of under) {
    const his = (o: Seen): boolean =>
      Math.abs(o.pos.x - d.pos.x) <= z.radiusYds && o.pos.y <= at.y + z.carryYds && (o.pos.y > losY || length(o.vel) > config.next.cv.plaster.outYdsPerS) && det.hypot(o.pos.x - p.x, o.pos.y - p.y) > leadYds;
    if (has.get(d.id) !== null || open.some(his)) continue;
    const g = det.hypot(d.pos.x - p.x, d.pos.y - p.y);
    if (g < far) { far = g; best = d.id; }
  }
  return best;
}

/** An underneath landmark slid with the passer, on the field. */
const slide = (p: Vec, shift: number, config: ResolvedConfig): Vec => ({ x: clamp(p.x + shift, 0, config.sport.field.widthYds), y: p.y });

/** Where he reckons a receiver is now, from what he saw. */
const now = (r: Seen, seen: Observation, state: PlayState): Vec => {
  const t = (state.timeMs - seen.timeMs) / 1000;
  return { x: r.pos.x + r.vel.x * t, y: r.pos.y + r.vel.y * t };
};

/** Run with a moving spot, closing on it at `trackGainPerS`. */
function run(d: Stone, spot: Vec, vel: Vec, speed: number, config: ResolvedConfig): SteerCommand {
  const k = config.defense.trackGainPerS;
  const want = { x: vel.x + k * (spot.x - d.pos.x), y: vel.y + k * (spot.y - d.pos.y) };
  const v = length(want);
  return v < config.sim.restSpeedEpsilon ? { type: 'stop' } : { type: 'seek', point: { x: d.pos.x + want.x, y: d.pos.y + want.y }, speed: Math.min(speed, v), arrive: false };
}

/**
 * A deep zone: over the top of the man he has and on his line, over any threat nobody has who is nearest him as well.
 * With no man he stays on top of the nearest threat's depth and slides toward him, no further than `deepSlideYds`.
 */
function deepCommand(d: Stone, a: ZoneAssignment, plan: ZonePlan, seen: Observation, state: PlayState, speed: number, config: ResolvedConfig): SteerCommand {
  const M = config.next.cv.match, z = config.defense.zone;
  // Near the goal he stops short of the end line (a trade: less room behind him than in front) and waits there.
  const last = fieldLength(config.sport) - Math.min(M.endLineYds, config.sport.field.endZoneYds / 2);
  const top = (r: Seen): number => Math.min(last, now(r, seen, state).y + z.deepCushionYds + Math.max(0, r.vel.y) * z.deepBailS);
  const find = (id: string): Seen | undefined => seen.offense.find((o) => o.id === id);
  const id = plan.has.get(d.id), mine = id ? find(id) : undefined;
  const loose = (plan.loose.get(d.id) ?? []).map(find).filter((r): r is Seen => r !== undefined);
  if (mine) {
    const p = now(mine, seen, state);
    let y = Math.max(a.landmark.y, top(mine)), vy = top(mine) >= a.landmark.y && top(mine) < last ? mine.vel.y : 0, x = p.x;
    // Between the outermost of them, however many there are.
    const xs = loose.map((r) => now(r, seen, state).x);
    if (xs.length > 0) x += ((Math.min(...xs) + Math.max(...xs)) / 2 - p.x) * M.looseShade;
    for (const r of loose) {
      if (top(r) > y) { y = top(r); vy = y < last ? r.vel.y : 0; }
    }
    return run(d, { x, y }, { x: mine.vel.x, y: vy }, speed, config);
  }
  let near: Seen | undefined;
  for (const r of seen.offense) if (plan.threats.has(r.id) && (!near || Math.abs(r.pos.x - a.landmark.x) < Math.abs(near.pos.x - a.landmark.x))) near = r;
  if (!near) return { type: 'seek', point: a.landmark, speed, arrive: true };
  const p = now(near, seen, state);
  return { type: 'seek', point: { x: a.landmark.x + clamp(p.x - a.landmark.x, -M.deepSlideYds, M.deepSlideYds), y: Math.max(a.landmark.y, top(near)) }, speed, arrive: true };
}

/**
 * What a zone defender does before he breaks on a throw (`null` = not one of the plan's): his match, leaning with the
 * passer's eyes. A man running with a vertical doesn't lean.
 */
export function zoneCommand(d: Stone, a: ZoneAssignment, plan: ZonePlan, seen: Observation, state: PlayState, speed: number, config: ResolvedConfig): SteerCommand | null {
  const id = plan.has.get(d.id);
  if (id === undefined) return null;
  const c = matchCommand(d, a, plan, id, seen, state, speed, config);
  const lean = plan.lean.get(d.id);
  if (!lean || (id !== null && plan.carry.has(id)) || sawThrow(d, a, state, config)) return c;
  if (c.type !== 'seek') return { type: 'seek', point: { x: d.pos.x + lean.x, y: d.pos.y + lean.y }, speed, arrive: true };
  // A tracking command's point is a velocity ahead of him: the lean closes at the same rate as the rest of it.
  const k = c.arrive ? 1 : config.defense.trackGainPerS;
  const point = { x: c.point.x + k * lean.x, y: c.point.y + k * lean.y };
  return { ...c, point, speed: c.arrive ? c.speed : Math.min(speed, length({ x: point.x - d.pos.x, y: point.y - d.pos.y })) };
}

/**
 * Breaking on a throw with the eyes on: on his own clock (`sawThrow`) and within his range or his lane, he drives at
 * where it comes down. `null` = he hasn't seen it, or it isn't his.
 */
export function zoneBreak(d: Stone, a: ZoneAssignment, inLane: (to: Vec) => boolean, state: PlayState, speed: number, config: ResolvedConfig): SteerCommand | null {
  const b = state.ball;
  if (b.status !== 'inFlight' || !sawThrow(d, a, state, config)) return null;
  return det.hypot(b.to.x - d.pos.x, b.to.y - d.pos.y) <= breakBase(a, config).rangeYds || inLane(b.to) ? { type: 'seek', point: b.to, speed, arrive: config.defense.ballBreak.arrive } : null;
}

/** His match (or his spot), as `planZones` shared it out. */
function matchCommand(d: Stone, a: ZoneAssignment, plan: ZonePlan, id: string | null, seen: Observation, state: PlayState, speed: number, config: ResolvedConfig): SteerCommand {
  if (a.deep) return deepCommand(d, a, plan, seen, state, speed, config);
  const M = config.next.cv.match, z = config.defense.zone;
  const at = slide(a.landmark, plan.shift, config);
  const mine = id === null ? undefined : seen.offense.find((o) => o.id === id);
  if (!mine) {
    // No guarding grass: into the throwing lane of the nearest threat, but only so far off his spot.
    const from = plan.passer;
    let threat: Vec | null = null, best = Infinity;
    for (const r of seen.offense) {
      const p = now(r, seen, state);
      if (p.y < state.losY - M.backfieldYds) continue;
      const far = det.hypot(p.x - at.x, p.y - at.y);
      if (far < best) { best = far; threat = p; }
    }
    if (plan.attacks === d.id && plan.passer) return { type: 'seek', point: plan.passer, speed, arrive: false };
    if (!threat || !from) return { type: 'seek', point: at, speed, arrive: true };
    const lane = { x: threat.x + (from.x - threat.x) * M.laneShare, y: threat.y + (from.y - threat.y) * M.laneShare };
    const off = { x: lane.x - at.x, y: lane.y - at.y };
    const share = Math.min(1, M.squeezeYds / Math.max(1e-6, length(off)));
    return { type: 'seek', point: { x: at.x + off.x * share, y: Math.max(at.y, at.y + off.y * share) }, speed, arrive: true };
  }
  const p = now(mine, seen, state);
  const x = p.x + (p.x < state.spotX ? z.leverageYds : p.x > state.spotX ? -z.leverageYds : 0);
  // Plastering: tight on him, over the top of him or not, wherever he goes.
  if (plan.plaster) {
    const t = config.next.cv.plaster.tightYds;
    return run(d, { x: p.x + (p.x < state.spotX ? t : -t), y: p.y + t }, mine.vel, speed, config);
  }
  // Nobody deep for him: run with him, just underneath.
  if (plan.carry.has(mine.id)) return run(d, { x, y: Math.max(at.y, p.y - M.trailYds) }, mine.vel, speed, config);
  // A route coming in behind him keeps him at his depth; with none he can come down on the man he has.
  const behind = seen.offense.some((r) => r.id !== mine.id && !plan.owned.has(r.id) && Math.abs(r.pos.x - at.x) <= z.radiusYds && r.pos.y + r.vel.y * M.leadS > p.y + M.behindYds);
  const outward = (p.x - state.spotX) * mine.vel.x > 0 && Math.abs(mine.vel.x) > Math.abs(mine.vel.y);
  const want = p.y + z.underneathCushionYds + Math.max(0, mine.vel.y) * config.defense.match.sinkS;
  const y = clamp(want, at.y - (behind || !outward ? 0 : M.downYds), at.y + (a.technique === 'trap' ? config.defense.trap.carryYds : z.carryYds));
  return run(d, { x, y }, { x: mine.vel.x, y: y === want ? mine.vel.y : 0 }, speed, config);
}
