import type { ResolvedConfig } from '../config/game';
import { clamp, distance, length, type Vec } from '../math/vec';
import * as det from '../math/det';
import { ballBreakFor, depthScale, isDeep, reactionDelayOf } from '../sim/defenseRoles';
import { boxSafetyOf, rushersOf } from '../sim/trenches';
import { pursuitPoint } from '../sim/pursuit';
import { isReceiverRole } from '../config/disk';
import { dutiesOf, watchTargetOf } from '../sim/duties';
import { diskParams } from '../sim/diskParams';
import { observedAt } from '../sim/observe';
import { pumpBite } from '../sim/next/qb_pump_bite';
import { techniquesOf, type CoverageType } from '../config/defense';
import { compareIds, diskOf, isActiveDefender, type Assignment, type Stone, type Observation, type PlayState } from '../sim/state';
import type { SteerCommand } from '../sim/steering';
import { manAlign, manSpot, pressOn, trailReactMs } from '../sim/next/mn_press';
import { plasterBall, plasterCushion, plasterOn } from '../sim/next/mn_adjust';
import { ridesHisMan } from '../sim/next/mn_recover';
import type { DefensePolicy } from './defensePolicy';
import { preSnapSpot, readDelay } from '../sim/next/ps_line';
import { planZones, zoneBreak, zoneCommand, type ZonePlan } from '../sim/next/cv_match';
import { eyesOn } from '../sim/next/cv_eyes';

type Seen = Observation['offense'][number];

/**
 * Lateral pull on the zone: how far the receivers' average has moved from
 * where they lined up (motion and shifts drag the zone with them).
 */
function zoneShift(receivers: Seen[], state: PlayState, config: ResolvedConfig): number {
  const r = config.defense.realign;
  if (!r.enabled || receivers.length === 0) return 0;
  const moved = receivers.reduce((sum, s) => sum + (s.pos.x - (diskOf(state.disks, s.id)?.home.x ?? s.pos.x)), 0) / receivers.length;
  return clamp(moved * r.followFraction, -r.maxShiftYds, r.maxShiftYds);
}

function spreadX(count: number, i: number, spotX: number, config: ResolvedConfig, deep: boolean): number {
  const z = config.defense.zone;
  const margin = deep ? (count >= 3 ? z.thirdsSidelineMarginYds : z.deepSidelineMarginYds) : z.sidelineMarginYds;
  if (count === 1) return spotX;
  return margin + ((config.sport.field.widthYds - 2 * margin) * i) / (count - 1);
}

/** The widest corner on one side of the ball. */
const widestCorner = (zone: Stone[], state: PlayState, left: boolean): Stone | undefined =>
  zone.filter((d) => d.role === 'CB' && (d.home.x < state.spotX) === left).sort((a, b) => Math.abs(b.home.x - state.spotX) - Math.abs(a.home.x - state.spotX) || compareIds(a.id, b.id))[0];

/** The deepest safety, then the one nearest the ball: Cover 3's middle third, Cover 1's free safety (a safety rolled into the box never is). */
const middleSafety = (zone: Stone[], state: PlayState): Stone | undefined =>
  zone.filter((d) => d.role === 'S').sort((a, b) => b.home.y - a.home.y || Math.abs(a.home.x - state.spotX) - Math.abs(b.home.x - state.spotX) || compareIds(a.id, b.id))[0];

/** Cover 3's deep players: the widest corner on each side and the safety nearest the ball (the other safety rolls down). */
function thirdsOf(zone: Stone[], state: PlayState): Set<string> {
  const out = new Set<string>();
  for (const c of [widestCorner(zone, state, true), widestCorner(zone, state, false), middleSafety(zone, state)]) if (c) out.add(c.id);
  return out;
}

/** Quarters' deep players: the widest corner on each side and both safeties. */
function quartersOf(zone: Stone[], state: PlayState): Set<string> {
  const out = new Set(zone.filter((d) => d.role === 'S').map((d) => d.id));
  for (const c of [widestCorner(zone, state, true), widestCorner(zone, state, false)]) if (c) out.add(c.id);
  return out;
}

/** The defenders in coverage: everyone who isn't rushing the passer. */
export function coverageDefenders(state: PlayState, config: ResolvedConfig): Stone[] {
  const rush = new Set(rushersOf(state, config));
  return state.disks.filter((d) => isActiveDefender(d) && !rush.has(d.id));
}

/** The eligible receivers in an observation (the passer and the line are never covered). */
function eligibleOf(state: PlayState, seen: Observation): Observation {
  const offense: Observation['offense'] = [];
  for (const o of seen.offense) {
    const role = diskOf(state.disks, o.id)?.role;
    if (role !== undefined && isReceiverRole(role)) offense.push(o);
  }
  return { ...seen, offense };
}

/**
 * Man matches (outside receivers first, each to the free eligible defender
 * with the lowest cost: lateral distance plus `man.rolePenalty`) and zone
 * landmarks for the rest. Rushers get no assignment.
 */
export function assignCoverage(
  state: PlayState,
  seen: Observation,
  config: ResolvedConfig,
  cov: CoverageType = config.defense.coverage,
): Record<string, Assignment> {
  const everyone = coverageDefenders(state, config);
  // The coach's jobs (`defense.duties`): a man with one is out of the shell, a guarded receiver is his alone, the rest fill around them.
  const duties = dutiesOf(state.disks, everyone, config);
  const guarded = new Set<string>();
  for (const d of duties.values()) if (d.kind === 'guard') guarded.add(d.targetId);
  const receivers = duties.size === 0 ? eligibleOf(state, seen).offense : eligibleOf(state, seen).offense.filter((r) => !guarded.has(r.id));
  const defenders = duties.size === 0 ? everyone : everyone.filter((d) => !duties.has(d.id));
  const penalty = (d: Stone, receiverId: string): number => {
    const role = diskOf(state.disks, receiverId)?.role;
    return role && isReceiverRole(role) ? config.defense.man.rolePenalty[d.role as keyof typeof config.defense.man.rolePenalty]?.[role] ?? 0 : 0;
  };
  const out: Record<string, Assignment> = {};
  const kk = depthScale(state.losY, config);
  for (const [id, duty] of duties) {
    if (duty.kind === 'guard') out[id] = { type: 'man', targetId: duty.targetId };
    else if (duty.kind === 'watch') out[id] = { type: 'man', targetId: watchTargetOf(duty, state.disks) ?? '' };
    else {
      const a = config.defense.areas[duty.area];
      if (a) out[id] = { type: 'zone', landmark: { x: clamp(state.spotX + a.x, 0, config.sport.field.widthYds), y: state.losY + kk * a.y }, deep: a.deep };
    }
  }

  const t = techniquesOf(config, cov);
  const shell = t.shell;
  // Cover 1: man everywhere but the free safety, who plays the deep middle.
  const free = shell === 'cover1' ? middleSafety(defenders, state)?.id : undefined;
  const eligible = defenders.filter((d) => shell === 'man' || (shell === 'cover1' && d.id !== free) || (shell === 'hybrid' && !isDeep(d, state.losY, config)));
  const cx = state.spotX;
  const byOutside = [...receivers].sort((a, b) => Math.abs(b.pos.x - cx) - Math.abs(a.pos.x - cx) || compareIds(a.id, b.id));
  const open = new Set(eligible.map((d) => d.id));
  for (const r of byOutside) {
    let pick: Stone | null = null;
    for (const d of eligible) {
      if (!open.has(d.id)) continue;
      if (!pick || Math.abs(d.pos.x - r.pos.x) + penalty(d, r.id) < Math.abs(pick.pos.x - r.pos.x) + penalty(pick, r.id)) pick = d;
    }
    if (!pick) break;
    open.delete(pick.id);
    out[pick.id] = { type: 'man', targetId: r.id };
  }

  const shift = zoneShift(receivers, state, config);
  const k = depthScale(state.losY, config);
  const zone = defenders.filter((d) => !out[d.id]);
  const deepSet =
    shell === 'cover3' ? thirdsOf(zone, state)
    : shell === 'quarters' ? quartersOf(zone, state)
    : shell === 'cover1' ? new Set(free && zone.some((d) => d.id === free) ? [free] : [])
    : new Set(zone.filter((d) => isDeep(d, state.losY, config)).map((d) => d.id));
  // Tampa (`defense.tampa`): the linebacker nearest the ball runs the deep middle between the two deep halves.
  const mike = t.tampa ? zone.filter((d) => !deepSet.has(d.id) && d.role === 'LB').sort((a, b) => Math.abs(a.home.x - cx) - Math.abs(b.home.x - cx) || compareIds(a.id, b.id))[0] : undefined;
  if (mike) out[mike.id] = { type: 'zone', landmark: { x: clamp(cx + shift, 0, config.sport.field.widthYds), y: state.losY + k * config.defense.tampa.depthYds }, deep: true };
  for (const deep of [true, false]) {
    const group = zone.filter((d) => d.id !== mike?.id && deepSet.has(d.id) === deep).sort((a, b) => a.home.x - b.home.x || compareIds(a.id, b.id));
    const depth = k * (deep ? config.defense.zone.deepDepthYds : config.defense.zone.underneathDepthYds);
    group.forEach((d, i) => {
      const x = clamp(spreadX(group.length, i, state.spotX, config, deep) + shift, 0, config.sport.field.widthYds);
      // The poach: the inside deep zones (quarters' safeties) sit at the poach depth.
      const poacher = t.poach && deep && i > 0 && i < group.length - 1;
      // The trap: the widest underneath man on each side squats the flat.
      const trap = t.trap && !deep && group.length >= 2 && (i === 0 || i === group.length - 1);
      out[d.id] = trap ? { type: 'zone', landmark: { x, y: state.losY + k * config.defense.trap.depthYds }, deep, technique: 'trap' } : { type: 'zone', landmark: { x, y: state.losY + (poacher ? k * config.defense.poach.depthYds : depth) }, deep };
    });
  }
  return out;
}

/** Launch point: how far the underneath landmarks slide with the passer's move across the field (`defense.match.launchShift`), as seen `seen`. */
export function launchShiftOf(state: PlayState, seen: Observation, config: ResolvedConfig): number {
  const m = config.defense.match;
  if (!m.enabled || m.launchShift === 0) return 0;
  const qb = state.disks.find((d) => d.side === 'offense' && d.role === 'QB');
  const at = qb ? seen.offense.find((o) => o.id === qb.id) : undefined;
  if (!qb || !at) return 0;
  return clamp((at.pos.x - qb.home.x) * m.launchShift, -m.maxLaunchShiftYds, m.maxLaunchShiftYds);
}

/** An underneath landmark slid to the launch point (kept on the field). */
const slid = (landmark: Vec, shift: number, config: ResolvedConfig): Vec => ({ x: clamp(landmark.x + shift, 0, config.sport.field.widthYds), y: landmark.y });

/**
 * Pattern matching underneath (`defense.match`): share the receivers out among the underneath zone defenders. Each
 * pair costs the receiver's distance to the defender's landmark (depth behind it counting `behindWeight`; past
 * `zone.radiusYds` only as a carry, `handoffYds` dearer, up to `carryYds` more); pairs are taken cheapest first, one
 * receiver per defender. A receiver past the carry depth belongs to the deep zones. Returns defender id → receiver id
 * (`null` = nobody: he plays his landmark).
 */
export function matchUnderneath(state: PlayState, seen: Observation, assignments: Record<string, Assignment>, config: ResolvedConfig): Map<string, string | null> {
  const m = config.defense.match;
  const z = config.defense.zone;
  const shift = launchShiftOf(state, seen, config);
  const under: { id: string; landmark: Vec; carry: number }[] = [];
  for (const d of state.disks) {
    if (!isActiveDefender(d)) continue;
    const a = assignments[d.id];
    if (a && a.type === 'zone' && !a.deep) under.push({ id: d.id, landmark: slid(a.landmark, shift, config), carry: carryOf(a, config) });
  }
  const pairs: { d: string; r: string; cost: number }[] = [];
  for (const u of under) {
    for (const r of seen.offense) {
      // Matched where he's going (`leadS` ahead on his line), so a crosser goes to the defender in front of him.
      const atX = r.pos.x + r.vel.x * m.leadS, atY = r.pos.y + r.vel.y * m.leadS;
      const dy = atY - u.landmark.y;
      if (dy > u.carry || atY < state.losY - m.backfieldYds) continue;
      const d = det.hypot(atX - u.landmark.x, dy > 0 ? dy * m.behindWeight : dy);
      // A drag well under him is left to run (someone rallies on it); the route coming in behind him is walled first.
      const under = dy < -m.shallowYds ? m.shallowPenaltyYds : 0;
      if (d <= z.radiusYds) pairs.push({ d: u.id, r: r.id, cost: d + under });
      else if (d <= z.radiusYds + m.carryYds) pairs.push({ d: u.id, r: r.id, cost: d + m.handoffYds + under });
    }
  }
  pairs.sort((a, b) => a.cost - b.cost || compareIds(a.d, b.d) || compareIds(a.r, b.r));
  const out = new Map<string, string | null>();
  for (const u of under) out.set(u.id, null);
  const taken = new Set<string>();
  for (const p of pairs) {
    if (out.get(p.d) !== null || taken.has(p.r)) continue;
    out.set(p.d, p.r);
    taken.add(p.r);
  }
  return out;
}

/** How far past his landmark an underneath zone carries a vertical (a trap corner hands him to the deep half sooner). */
const carryOf = (a: Assignment, config: ResolvedConfig): number => (a.type === 'zone' && a.technique === 'trap' ? config.defense.trap.carryYds : config.defense.zone.carryYds);

/** How late a trap corner (`defense.trap`) sees the throw and how far he breaks on it (`null` = anyone else: his role's). */
function techniqueBreak(a: Assignment, config: ResolvedConfig): { reactMs: number; rangeYds: number } | null {
  if (a.type !== 'zone' || a.technique !== 'trap') return null;
  return { reactMs: config.defense.trap.reactMs, rangeYds: config.defense.trap.rangeYds };
}

/**
 * After a catch everyone chases the carrier on an intercept angle: aim where
 * he'll be by the time they could get there (refined a few times), scaled by `pursuitLead`.
 */
function pursue(d: Stone, seen: Observation, carrierId: string, speed: number, config: ResolvedConfig): SteerCommand {
  const c = seen.offense.find((o) => o.id === carrierId);
  if (!c) return { type: 'stop' };
  return { type: 'seek', point: pursuitPoint(d.pos, c.pos, c.vel, speed, config, true), speed, arrive: false };
}

/**
 * Where a defender reckons a receiver is now: the last thing he saw (his
 * reaction delay ago) carried forward on the velocity he saw, plus
 * `anticipationWeight` of `man.lookaheadMs` more. A straight stem is tracked
 * exactly; a cut is only seen a reaction delay late.
 */
export function reckon(s: Seen, seen: Observation, state: PlayState, config: ResolvedConfig): Vec {
  const t = (state.timeMs - seen.timeMs) / 1000 + (config.defense.anticipationWeight * config.defense.man.lookaheadMs) / 1000;
  return { x: s.pos.x + s.vel.x * t, y: s.pos.y + s.vel.y * t };
}

/**
 * Cover a moving spot: run with the receiver (his seen velocity) and close
 * the gap to the spot at `trackGainPerS` per yard off it, up to top speed.
 */
function track(d: Stone, spot: Vec, vel: Vec, speed: number, config: ResolvedConfig): SteerCommand {
  const k = config.defense.trackGainPerS;
  const want = { x: vel.x + k * (spot.x - d.pos.x), y: vel.y + k * (spot.y - d.pos.y) };
  const v = length(want);
  if (v < config.sim.restSpeedEpsilon) return { type: 'stop' };
  return { type: 'seek', point: { x: d.pos.x + want.x, y: d.pos.y + want.y }, speed: Math.min(speed, v), arrive: false };
}

/** Inside leverage: this many yards toward the ball from the receiver. */
const inside = (x: number, yds: number, state: PlayState): number => x + (x < state.spotX ? yds : x > state.spotX ? -yds : 0);

/**
 * `match`: pattern matching underneath (`defense.match`): the receiver this underneath defender has been given
 * (`null` = nobody), and how far the landmarks have slid with the launch point. Absent = the old rule.
 */
/** Deep carry: the man this deep zone runs with, and those the others do. */
interface DeepCarry { mine: string | undefined; others: ReadonlySet<string> }

interface UnderneathMatch {
  receiverId: string | null;
  shift: number;
}

/** A deep zone's lane across the field (`zone.deepLane`): his landmark's reach either side, open to the sideline on a side where no deep zone is wider. */
export interface DeepLane {
  lo: number;
  hi: number;
}

/**
 * Each deep zone's lane (`zone.deepLane`): `deepRadiusYds` either side of his landmark across the field, and everything
 * to the sideline on a side where his landmark is the widest deep one (nobody else is over the top out there).
 */
export function deepLanes(state: PlayState, assignments: Record<string, Assignment>, config: ResolvedConfig): Map<string, DeepLane> {
  // The lanes depend only on the assignments (frozen at the snap and carried tick to tick) and who is on defense.
  const hit = laneMemo.get(assignments);
  if (hit && hit.config === config && hit.disks === state.disks.length) return hit.lanes;
  const lanes = lanesOf(state, assignments, config);
  laneMemo.set(assignments, { config, disks: state.disks.length, lanes });
  return lanes;
}
const laneMemo = new WeakMap<Record<string, Assignment>, { config: ResolvedConfig; disks: number; lanes: Map<string, DeepLane> }>();

function lanesOf(state: PlayState, assignments: Record<string, Assignment>, config: ResolvedConfig): Map<string, DeepLane> {
  const out = new Map<string, DeepLane>();
  if (!config.defense.zone.deepLane) return out;
  const deep = state.disks.flatMap((d) => {
    const a = assignments[d.id];
    return isActiveDefender(d) && a?.type === 'zone' && a.deep ? [{ id: d.id, x: a.landmark.x }] : [];
  });
  if (deep.length === 0) return out;
  const r = config.defense.zone.deepRadiusYds;
  const minX = Math.min(...deep.map((d) => d.x));
  const maxX = Math.max(...deep.map((d) => d.x));
  // Deep carry (`zone.deepCarry`): the widest deep zones own their third (or quarter) only, to halfway to the next deep landmark in.
  const z = config.defense.zone;
  const xs = deep.map((d) => d.x).sort((a, b) => a - b);
  const third = z.deepCarry && deep.length >= z.deepCarryMinDeep;
  for (const d of deep) {
    const lo = d.x === minX ? 0 : d.x - r;
    const hi = d.x === maxX ? config.sport.field.widthYds : d.x + r;
    out.set(d.id, third && d.x === minX ? { lo, hi: Math.min(hi, (d.x + xs[1]!) / 2) } : third && d.x === maxX ? { lo: Math.max(lo, (d.x + xs[xs.length - 2]!) / 2), hi } : { lo, hi });
  }
  return out;
}

/**
 * A man running at the deep zones, as `seen` (reckoned to now): he'll be past the underneath zones within `deepBailS`
 * (a threat) and he's heading upfield, not across (`laneVerticalRatio`: a slant, a dig or a crosser is the underneath
 * zones' and the throw's).
 */
function runningDeep(r: Seen, seen: Observation, state: PlayState, config: ResolvedConfig): boolean {
  const z = config.defense.zone;
  return reckon(r, seen, state, config).y + Math.max(0, r.vel.y) * z.deepBailS >= state.losY + z.underneathDepthYds && r.vel.y >= z.laneVerticalRatio * Math.abs(r.vel.x);
}

/**
 * Deep carry (`zone.deepCarry`): with three or more deep zones (Cover 3's and quarters' corners), the widest deep zone
 * on each side carries the outermost man running deep in his lane (#1 on a go, a fade, a wheel up the sideline), over
 * the top of him and on his line, instead of splitting him with a seam 20 yards inside; the deep zones inside him play
 * what's left. Returns deep defender id → the man he carries.
 */
export function carryDeep(state: PlayState, seen: Observation, assignments: Record<string, Assignment>, lanes: ReadonlyMap<string, DeepLane>, config: ResolvedConfig): Map<string, string> {
  const out = new Map<string, string>();
  const z = config.defense.zone;
  if (!z.deepCarry || lanes.size < z.deepCarryMinDeep) return out;
  const deep = state.disks
    .flatMap((d) => {
      const a = assignments[d.id];
      return isActiveDefender(d) && a?.type === 'zone' && a.deep ? [{ id: d.id, x: a.landmark.x }] : [];
    })
    .sort((a, b) => a.x - b.x || compareIds(a.id, b.id));
  const runners = seen.offense.filter((r) => runningDeep(r, seen, state, config));
  for (const [d, left] of [[deep[0], true], [deep[deep.length - 1], false]] as const) {
    const lane = d && lanes.get(d.id);
    if (!d || !lane || out.has(d.id)) continue;
    const mine = runners.filter((r) => r.pos.x >= lane.lo && r.pos.x <= lane.hi && ![...out.values()].includes(r.id));
    if (!mine.length) continue;
    const widest = mine.reduce((m, r) => ((left ? r.pos.x < m.pos.x : r.pos.x > m.pos.x) || (r.pos.x === m.pos.x && compareIds(r.id, m.id) < 0) ? r : m));
    out.set(d.id, widest.id);
  }
  return out;
}

/** How this defender takes a throw: how late he sees it, and which balls he breaks on (one coming down within `rangeYds` of him, or in his deep lane). */
export interface ThrowBreak {
  reactMs: number;
  rangeYds: number;
  inLane(to: Vec): boolean;
}

export const throwBreak = (d: Stone, a: Assignment, lane: DeepLane | undefined, state: Pick<PlayState, 'losY'>, config: ResolvedConfig): ThrowBreak => {
  const br = breakOf(d, a, lane, state, config);
  return { reactMs: br.reactMs, rangeYds: br.rangeYds, inLane: (to) => inDeepLane(to, a, lane, state, config) };
};

/** His clock and range on a throw (`throwBreak`, without building one). */
function breakOf(d: Stone, a: Assignment, lane: DeepLane | undefined, state: Pick<PlayState, 'losY'>, config: ResolvedConfig): { reactMs: number; rangeYds: number } {
  const b = config.defense.ballBreak;
  // A deep zone (whoever plays it) reads the throw like a deep defender.
  // A poaching safety (`defense.poach`) reads the passer: he sees the throw as soon as an underneath zone does.
  return a.type === 'zone' && a.deep ? { reactMs: poacher(a, lane, config) ? config.defense.poach.reactMs : b.deepReactMs, rangeYds: b.deepRangeYds } : (techniqueBreak(a, config) ?? ballBreakFor(d, state, config));
}

/**
 * A deep zone with a lane (`zone.deepLane`) also breaks on any ball coming down in his lane past the underneath zones: it's his.
 * (A ball led past the sideline counts where it crosses it: the widest lane runs to the sideline.)
 */
function inDeepLane(to: Vec, a: Assignment, lane: DeepLane | undefined, state: Pick<PlayState, 'losY'>, config: ResolvedConfig): boolean {
  if (!lane || a.type !== 'zone' || !a.deep) return false;
  const x = clamp(to.x, 0, config.sport.field.widthYds);
  return x >= lane.lo && x <= lane.hi && to.y >= state.losY + config.defense.zone.underneathDepthYds;
}

// Lookups by id of their own, so the loop over the defenders (every tick) builds no closure over the man it is on.
const seenAt = (seen: Observation, id: string): Vec | undefined => seen.offense.find((o) => o.id === id)?.pos;
const passerSpot = (state: PlayState): Vec | undefined => state.disks.find((o) => o.side === 'offense' && o.role === 'QB')?.pos;
/** Plastering: the receiver he took, where he sees him now, over the top of him. */
function plasterTrack(d: Stone, receiverId: string, deep: boolean, seen: Observation, state: PlayState, speed: number, config: ResolvedConfig): SteerCommand {
  const r = seen.offense.find((o) => o.id === receiverId)!, p = reckon(r, seen, state, config);
  return track(d, { x: p.x, y: p.y + plasterCushion(deep, config) }, r.vel, speed, config);
}

/** On a run, still playing his pass job (`run.secondaryReadMs`): the secondary, and anyone in a deep zone. */
export const stillReadingRun = (d: Stone, a: Assignment | undefined, state: PlayState, config: ResolvedConfig): boolean =>
  state.yac?.kind === 'run' && !state.yac.far && state.timeMs - (state.snapTimeMs ?? state.timeMs) < config.run.secondaryReadMs && d.job?.kind !== 'pressure' && (!config.run.front.includes(d.role as never) || (a?.type === 'zone' && !!a.deep));

function liveCommand(d: Stone, a: Assignment, seen: Observation, state: PlayState, speed: number, config: ResolvedConfig, matchOf?: (id: string) => UnderneathMatch | undefined, lane?: DeepLane, carryOfHis?: (id: string) => DeepCarry | undefined, plan?: ZonePlan | null): SteerCommand {
  // A catch is as obvious as a throw: each defender sees it on his ball-reaction clock, not the slower read of routes.
  // A run: the secondary, and anyone playing a deep zone (Tampa's Mike), plays pass until it reads run (`run.secondaryReadMs`).
  const readingRun = stillReadingRun(d, a, state, config);
  const range = config.defense.pursuitRangeYds;
  const carrier = state.yac && range !== null ? state.disks.find((o) => o.id === state.yac?.carrierId) : undefined;
  if (carrier && range !== null && distance(d.pos, carrier.pos) > range) return { type: 'seek', point: { x: carrier.pos.x, y: d.home.y }, speed, arrive: true };
  if (state.yac && !readingRun) return pursue(d, observedAt(state, ballBreakFor(d, state, config).reactMs), state.yac.carrierId, speed, config);
  // Each defender sees the throw on its own clock: underneath ones read the QB, deep ones are later but range further.
  const br = breakOf(d, a, lane, state, config);
  const ball = observedAt(state, a.type === 'man' ? trailReactMs(d, br.reactMs, state, config) : br.reactMs).ball;
  // Next gameplay: a zone man reading the passer breaks on his own clock (`next.cv.eyes`, sim/next/cv_eyes.ts).
  const reads = !!plan && eyesOn(config) && a.type === 'zone' && !(a.deep && poacher(a, lane, config));
  const broke = reads && a.type === 'zone' ? zoneBreak(d, a, throwBreak(d, a, lane, state, config).inLane, state, speed, config) : null;
  if (broke) return broke;
  if (!reads && ball.status === 'inFlight' && (distance(d.pos, ball.to) <= br.rangeYds || inDeepLane(ball.to, a, lane, state, config)) && !ridesHisMan(d, a, ball, state, config)) {
    return { type: 'seek', point: ball.to, speed, arrive: config.defense.ballBreak.arrive };
  }
  if (a.type === 'man') {
    const r = seen.offense.find((o) => o.id === a.targetId);
    if (!r) return { type: 'stop' };
    const p = reckon(r, seen, state, config);
    const m = config.defense.man;
    // Keep the cushion, but don't come downhill to it: hold depth until the receiver eats it up; then run with him.
    const y = Math.min(p.y + Math.max(m.cushionYds, m.maxCushionYds), Math.max(p.y + m.cushionYds, d.pos.y));
    // Next gameplay (`next.mn.press`): press, leverage and trail; null = as below.
    const next = manSpot(d, p, r.vel, y, speed, state, config);
    if (next) return track(d, next.spot, next.vel, speed, config);
    return track(d, { x: inside(p.x, m.leverageYds, state), y }, r.vel, speed, config);
  }
  // Next gameplay, zones that match (`next.cv`, sim/next/cv_match.ts). A poaching safety keeps his own rules.
  const planned = plan && !(a.deep && poacher(a, lane, config)) ? zoneCommand(d, a, plan, seen, state, speed, config) : null;
  if (planned) return planned;
  const z = config.defense.zone;
  const match = a.deep ? undefined : matchOf?.(d.id);
  if (match) {
    // Pattern matching: the receiver he's been given, walled from inside at no shallower than his floor and carried no deeper than the cap.
    const landmark = slid(a.landmark, match.shift, config);
    const mine = match.receiverId === null ? undefined : seen.offense.find((o) => o.id === match.receiverId);
    if (!mine) return { type: 'seek', point: landmark, speed, arrive: true };
    const p = reckon(mine, seen, state, config);
    const cap = landmark.y + carryOf(a, config);
    const floor = landmark.y - config.defense.match.floorYds;
    const want = p.y + z.underneathCushionYds + Math.max(0, mine.vel.y) * config.defense.match.sinkS;
    const y = clamp(want, floor, cap);
    return track(d, { x: inside(p.x, z.leverageYds, state), y }, { x: mine.vel.x, y: y === want ? mine.vel.y : 0 }, speed, config);
  }
  const radius = a.deep ? z.deepRadiusYds : z.radiusYds;
  let pick: Seen | null = null;
  const M = config.defense.match;
  // Deep, with pattern matching: the man running vertical is the threat, not one breaking off under him (`match.deepVerticalS`).
  const vertical = a.deep && M.enabled ? M.deepVerticalS : 0;
  const cost = (r: Seen): number => distance(r.pos, a.landmark) - vertical * Math.max(0, r.vel.y);
  // Over the top: how deep he must be to stay past this man (the cushion grows with his speed downfield: bail early enough to be running when he gets there).
  const overTop = (r: Seen): number => reckon(r, seen, state, config).y + z.deepCushionYds + Math.max(0, r.vel.y) * z.deepBailS;
  // A threat to a deep zone: a man heading past the underneath zones, by his reckoned spot and speed.
  const threat = (r: Seen): boolean => !a.deep || reckon(r, seen, state, config).y + Math.max(0, r.vel.y) * z.deepBailS >= state.losY + z.underneathDepthYds;
  // His area: a circle round the landmark, or with a deep lane (`zone.deepLane`) his strip of the field at every depth.
  const inArea = (r: Seen): boolean => (a.deep && lane ? r.pos.x >= lane.lo && r.pos.x <= lane.hi : distance(r.pos, a.landmark) <= radius);
  for (const r of seen.offense) {
    if (!inArea(r) || !threat(r)) continue;
    // The man nearest the landmark (deep: the most vertical threat, `match.deepVerticalS`).
    const better = !pick || cost(r) < cost(pick);
    if (better) pick = r;
  }
  if (a.deep && lane) {
    const carry = carryOfHis?.(d.id);
    // A deep lane: over the top of the deepest man running vertical in it past his landmark's depth (`laneVerticalRatio`:
    // a slant, a dig or a deep crosser isn't: he's for the underneath zones and the throw), and between the outermost two
    // of them across. Nobody: he sits at his landmark's depth over the man he'd take, or on his landmark.
    // Deep carry (`zone.deepCarry`): his man, over the top and on his line (shaded `deepCarryLeverageYds` inside).
    const carried = carry?.mine ? seen.offense.find((o) => o.id === carry.mine) : undefined;
    if (carried) {
      const p = reckon(carried, seen, state, config);
      return track(d, { x: inside(p.x, z.deepCarryLeverageYds, state), y: Math.max(overTop(carried), a.landmark.y) }, carried.vel, speed, config);
    }
    const over = seen.offense.filter((r) => inArea(r) && threat(r) && overTop(r) > a.landmark.y && r.vel.y >= z.laneVerticalRatio * Math.abs(r.vel.x) && !carry?.others.has(r.id));
    const robbed = poachOf(d, a, lane, over, seen, state, config);
    if (robbed) return robbed;
    if (over.length === 0) return pick ? track(d, { x: reckon(pick, seen, state, config).x, y: a.landmark.y }, { x: pick.vel.x, y: 0 }, speed, config) : { type: 'seek', point: a.landmark, speed, arrive: true };
    const deepest = over.reduce((m, r) => (overTop(r) > overTop(m) ? r : m));
    const xs = over.map((r) => ({ x: reckon(r, seen, state, config).x, vx: r.vel.x }));
    const lo = xs.reduce((m, r) => (r.x < m.x ? r : m));
    const hi = xs.reduce((m, r) => (r.x > m.x ? r : m));
    return track(d, { x: (lo.x + hi.x) / 2, y: overTop(deepest) }, { x: (lo.vx + hi.vx) / 2, y: deepest.vel.y }, speed, config);
  }
  if (!pick) return { type: 'seek', point: a.landmark, speed, arrive: true };
  const p = reckon(pick, seen, state, config);
  if (a.deep) {
    // Stay over the top of him, never shallower than the landmark.
    const y = overTop(pick);
    const over = y > a.landmark.y;
    return track(d, { x: p.x, y: over ? y : a.landmark.y }, { x: pick.vel.x, y: over ? pick.vel.y : 0 }, speed, config);
  }
  // Underneath: wall him off from inside, carrying him no deeper than `carryYds` past the landmark.
  const cap = a.landmark.y + z.carryYds;
  const capped = p.y + z.underneathCushionYds > cap;
  return track(d, { x: inside(p.x, z.leverageYds, state), y: capped ? cap : p.y + z.underneathCushionYds }, { x: pick.vel.x, y: capped ? 0 : pick.vel.y }, speed, config);
}

/** On a poach call (`defense.poach`): an inside deep zone, whose lane stops short of both sidelines (quarters' safeties). */
const poacher = (a: Assignment, lane: DeepLane | undefined, config: ResolvedConfig): boolean =>
  a.type === 'zone' && !!a.deep && !!lane && lane.lo > 0 && lane.hi < config.sport.field.widthYds && techniquesOf(config, config.defense.coverage).poach;

/**
 * The poach (`defense.poach`, a call's `poach` technique): an inside deep zone (his lane stops short of both sidelines)
 * with nothing running vertical at him on his side of the ball drives on the nearest man breaking across under him in
 * his lane (`PoachRules`), aiming `leadS` ahead of him and `cushionYds` on top. Null = he plays his deep zone.
 */
function poachOf(d: Stone, a: Assignment, lane: DeepLane, over: readonly Seen[], seen: Observation, state: PlayState, config: ResolvedConfig): SteerCommand | null {
  if (a.type !== 'zone' || !poacher(a, lane, config)) return null;
  const P = config.defense.poach;
  const left = a.landmark.x < state.spotX;
  const mySide = (x: number): boolean => (x < state.spotX) === left;
  if (over.some((r) => mySide(reckon(r, seen, state, config).x))) return null;
  let pick: { r: Seen; at: Vec; dist: number } | null = null;
  let wide: { r: Seen; p: Vec } | null = null;
  for (const r of seen.offense) {
    const p = reckon(r, seen, state, config), depth = p.y - state.losY;
    if (depth < P.minDepthYds || depth > P.maxDepthYds) continue;
    // The widest man on his side at the window's depth: #1, whose break he sits under.
    if (mySide(p.x) && (!wide || (left ? p.x < wide.p.x : p.x > wide.p.x))) wide = { r, p };
    if (p.x < lane.lo || p.x > lane.hi) continue;
    if (Math.abs(r.vel.x) < config.sim.restSpeedEpsilon || Math.abs(r.vel.x) < P.acrossRatio * Math.max(0, r.vel.y)) continue;
    const at = { x: p.x + r.vel.x * P.leadS, y: p.y + r.vel.y * P.leadS + P.cushionYds };
    const dist = distance(d.pos, at);
    if (!pick || dist < pick.dist || (dist === pick.dist && compareIds(r.id, pick.r.id) < 0)) pick = { r, at, dist };
  }
  const speed = diskParams(config, d).maxSpeed * config.defense.speedMultiplier;
  if (pick) return track(d, pick.at, pick.r.vel, speed, config);
  // Nobody breaking yet: he sits in the window inside #1, on top of him (the verticals on the far side are the other safety's).
  if (wide) return track(d, { x: inside(wide.p.x, P.windowYds, state), y: wide.p.y + P.cushionYds }, { x: wide.r.vel.x, y: 0 }, speed, config);
  return { type: 'seek', point: a.landmark, speed, arrive: true };
}

/** Pre-snap x a defender would take under assignment `a`. */
function alignX(d: Stone, a: Assignment | undefined, view: Observation, config: ResolvedConfig): number {
  if (!a || !config.defense.realign.enabled) return d.home.x;
  if (a.type === 'zone') return a.landmark.x;
  return view.offense.find((o) => o.id === a.targetId)?.pos.x ?? d.home.x;
}

/** In a disguise: the defender with the furthest to rotate, and the x of his real alignment. */
function tellOf(state: PlayState, view: Observation, shown: Record<string, Assignment>, config: ResolvedConfig): { id: string; x: number } | null {
  const real = assignCoverage(state, view, config);
  let best: { id: string; x: number; gap: number } | null = null;
  for (const d of state.disks) {
    if (!isActiveDefender(d)) continue;
    const x = alignX(d, real[d.id], view, config);
    const gap = Math.abs(x - alignX(d, shown[d.id], view, config));
    if (!best || gap > best.gap) best = { id: d.id, x, gap };
  }
  return best && best.gap > 0 ? best : null;
}

/**
 * Play action: a linebacker who hasn't read pass yet (`plays.biteMs`, shortened by awareness) steps up toward the fake.
 * On a run blitz (`defense.runBlitz.biteMs`) the linebackers and the box safety have committed to the run on every pass.
 */
function bitten(d: Stone, state: PlayState, config: ResolvedConfig, boxId: string | undefined): boolean {
  if (state.call.type !== 'pass' || state.ball.status !== 'held' || state.yac) return false;
  const fake = d.role === 'LB' && state.call.fake ? config.plays.biteMs : 0;
  // Given a job at the line (`next.ps`), a run blitz's men do that instead; a fake still fools him.
  const blitz = !d.job && boxId !== undefined && (d.role === 'LB' || d.id === boxId) ? config.defense.runBlitz.biteMs : 0;
  const ms = Math.max(fake, blitz);
  if (ms <= 0) return false;
  const elapsed = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  return elapsed < ms * (reactionDelayOf(d, config) / Math.max(1, config.defense.reactionDelayMs));
}

/** Where the fake says the run is going: its hole, at the line (no fake: a run blitzer attacks the line where he stands). */
function biteSpot(d: Stone, state: PlayState, config: ResolvedConfig): Vec {
  const fake = state.call.type === 'pass' ? state.call.fake : undefined;
  const play = fake ? config.run.plays.find((p) => p.id === fake.runId) : undefined;
  return play && fake ? { x: state.spotX + play.hole.x * fake.dir, y: state.losY + config.sim.losGapYds } : { x: d.home.x, y: state.losY + config.defense.runBlitz.biteDepthYds };
}

/**
 * Zone / man / hybrid coverage that only ever sees the offense as it was
 * `reactionDelayMs` ago. Pre-snap it re-aligns to that view; at the snap it
 * freezes assignments; then it plays them, breaking on a thrown ball.
 */
export const coverageDefense: DefensePolicy = {
  commands(state, config, steered) {
    // Each observation's eligible receivers, worked out once this tick (several reaction delays see the same moment).
    const eligible = new Map<Observation, Observation>();
    const eligibleAt = (delay: number): Observation => {
      const seen = observedAt(state, delay);
      let v = eligible.get(seen);
      if (!v) eligible.set(seen, (v = eligibleOf(state, seen)));
      return v;
    };
    const view = eligibleAt(config.defense.reactionDelayMs);
    // Each defender reads the play on his own clock (awareness).
    const views = new Map<number, Observation>();
    const live = state.phase === 'live';
    const viewOf = (d: Stone): Observation => {
      const delay = readDelay(d, reactionDelayOf(d, config), state, config);
      let v = views.get(delay);
      if (!v) views.set(delay, (v = eligibleAt(delay)));
      return v;
    };
    // Pre-snap they align to the look (a disguise, if any); at the snap they play the real coverage.
    const shown = state.defense.look ?? config.defense.coverage;
    const assignments = live ? (state.defense.assignments ?? assignCoverage(state, view, config)) : assignCoverage(state, view, config, shown);
    const disguise = config.defense.disguise;
    const rotating = live && state.defense.look !== null && state.timeMs - (state.snapTimeMs ?? 0) < disguise.rotationMs;
    const tell = !live && state.defense.look !== null && disguise.tell > 0 ? tellOf(state, view, assignments, config) : null;
    const commands: Record<string, SteerCommand> = {};
    // Pattern matching underneath: the receivers shared out once for the whole unit (as the slowest common read sees them).
    // Worked out for the first man who plays by it (none does once the zones match by a plan, below, or chase the ball).
    let matched: ReturnType<typeof matchUnderneath> | null = null, shift = 0;
    const matchOf = (id: string): UnderneathMatch | undefined => {
      if (!live || !config.defense.match.enabled) return undefined;
      if (!matched) { matched = matchUnderneath(state, view, assignments, config); shift = launchShiftOf(state, view, config); }
      return matched.has(id) ? { receiverId: matched.get(id) ?? null, shift } : undefined;
    };
    const plan = live && !state.yac && state.call.type === 'pass' && config.next.cv.enabled ? planZones(state, view, assignments, observedAt(state, config.defense.reactionDelayMs), config, steered) : null;
    const lanes = live ? deepLanes(state, assignments, config) : null;
    // The same for the deep zones' carries.
    let carried: Map<string, string> | null = null, carriedIds: ReadonlySet<string> = new Set();
    const carryOfHis = (id: string): DeepCarry | undefined => {
      if (!lanes) return undefined;
      if (!carried) { carried = carryDeep(state, view, assignments, lanes, config); carriedIds = new Set(carried.values()); }
      const mine = carried.get(id);
      return { mine, others: mine ? new Set([...carriedIds].filter((x) => x !== mine)) : carriedIds };
    };
    // The scramble drill's answer (`next.mn.adjust.plaster`): zone defenders take the men working back to a loose passer.
    const plaster = live && state.scrambleDrill ? plasterOn(state, config) : null;
    // A run blitz: the box safety (`defense.runBlitz`), who bites with the linebackers on a pass.
    const boxId = live ? boxSafetyOf(state, config)?.id : undefined;
    for (const d of state.disks) {
      if (d.side !== 'defense' || steered?.(d.id)) continue;
      const a = assignments[d.id];
      // Walked up before the snap (`next.ps`): showing blitz, or a blitzer's tell.
      const up = live ? null : preSnapSpot(d, state, () => rushersOf(state, config), config, a?.type === 'zone');
      const speed = diskParams(config, d).maxSpeed * config.defense.speedMultiplier * (rotating ? disguise.rotationSpeed : 1);
      const rally = live && state.scrambleDrill ? plasterBall(d, observedAt(state, ballBreakFor(d, state, config).reactMs).ball, state, config) : null;
      if (up) {
        commands[d.id] = { type: 'seek', point: up, speed, arrive: true };
      } else if (!a && live && d.job?.kind === 'pressure' && state.call.type === 'run' && !state.yac) {
        // Told at the line to come (`next.ps`), and it's a run: he comes from the snap, at the passer's spot, not only once the back has it.
        commands[d.id] = { type: 'seek', point: passerSpot(state) ?? d.pos, speed, arrive: false };
      } else if (!a) {
        // Rushers (the trenches steer them while the passer has the ball): afterwards they play the ball where they are.
        commands[d.id] = live ? liveCommand(d, { type: 'zone', landmark: d.pos }, viewOf(d), state, speed, config) : { type: 'seek', point: d.home, speed, arrive: true };
      } else if (live && bitten(d, state, config, boxId)) {
        commands[d.id] = { type: 'seek', point: biteSpot(d, state, config), speed, arrive: true };
      } else if (live && plaster?.has(d.id)) {
        // Where he sees him now, on his own clock.
        const cmd = plasterTrack(d, plaster.get(d.id)!.id, a.type === 'zone' && !!a.deep, viewOf(d), state, speed, config);
        commands[d.id] = cmd.type === 'seek' && config.defense.plant ? { ...cmd, plant: true } : cmd;
      } else if (rally) {
        commands[d.id] = { type: 'seek', point: rally, speed, arrive: config.defense.ballBreak.arrive, ...(config.defense.plant ? { plant: true } : {}) };
      } else if (live) {
        // He bit on a pump fake (`next.qb`).
        const bit = pumpBite(d, a, state, speed, config);
        if (bit) {
          commands[d.id] = bit.type === 'seek' && config.defense.plant ? { ...bit, plant: true } : bit;
          continue;
        }
        const cmd = liveCommand(d, a, viewOf(d), state, speed, config, matchOf, lanes?.get(d.id), carryOfHis, plan);
        // In coverage (until someone has caught it) a reversal is a plant and drive (`sim.plant`).
        commands[d.id] = cmd.type === 'seek' && !state.yac && config.defense.plant ? { ...cmd, plant: true } : cmd;
      } else {
        const shownX = alignX(d, a, view, config);
        const x = tell?.id === d.id ? shownX + (tell.x - shownX) * disguise.tell : shownX;
        const up = pressOn(config) && a.type === 'man' && tell?.id !== d.id ? manAlign(d, a, seenAt(view, a.targetId), state, config) : null;
        commands[d.id] = { type: 'seek', point: up ?? { x, y: d.home.y }, speed, arrive: true };
      }
    }
    return { commands, memory: { assignments: live ? assignments : null, look: state.defense.look, ...(plan ? { cv: plan.memory } : {}) } };
  },
};
