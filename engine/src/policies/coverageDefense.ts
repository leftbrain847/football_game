import type { ResolvedConfig } from '../config/game';
import { clamp, distance, type Vec } from '../math/vec';
import { ballBreakFor, isDeep, reactionDelayOf } from '../sim/defenseRoles';
import { rushersOf } from '../sim/trenches';
import { pursuitPoint } from '../sim/pursuit';
import { isReceiverRole } from '../config/disk';
import { diskParams } from '../sim/diskParams';
import { observedAt } from '../sim/observe';
import type { CoverageType } from '../config/defense';
import { compareIds, isActiveDefender, type Assignment, type Stone, type Observation, type PlayState } from '../sim/state';
import type { SteerCommand } from '../sim/steering';
import type { DefensePolicy } from './defensePolicy';

type Seen = Observation['offense'][number];

/**
 * Lateral pull on the zone: how far the receivers' average has moved from
 * where they lined up (motion and shifts drag the zone with them).
 */
function zoneShift(receivers: Seen[], state: PlayState, config: ResolvedConfig): number {
  const r = config.defense.realign;
  if (!r.enabled || receivers.length === 0) return 0;
  const home = new Map(state.disks.map((d) => [d.id, d.home.x]));
  const moved = receivers.reduce((sum, s) => sum + (s.pos.x - (home.get(s.id) ?? s.pos.x)), 0) / receivers.length;
  return clamp(moved * r.followFraction, -r.maxShiftYds, r.maxShiftYds);
}

function spreadX(count: number, i: number, spotX: number, config: ResolvedConfig, deep: boolean): number {
  const margin = deep ? config.defense.zone.deepSidelineMarginYds : config.defense.zone.sidelineMarginYds;
  if (count === 1) return spotX;
  return margin + ((config.sport.field.widthYds - 2 * margin) * i) / (count - 1);
}

/** The defenders in coverage: everyone who isn't rushing the passer. */
export function coverageDefenders(state: PlayState, config: ResolvedConfig): Stone[] {
  const rush = new Set(rushersOf(state, config));
  return state.disks.filter((d) => isActiveDefender(d) && !rush.has(d.id));
}

/** The eligible receivers in an observation (the passer and the line are never covered). */
function eligibleOf(state: PlayState, seen: Observation): Observation {
  const roles = new Map(state.disks.map((d) => [d.id, d.role]));
  return { ...seen, offense: seen.offense.filter((o) => {
    const role = roles.get(o.id);
    return role !== undefined && isReceiverRole(role);
  }) };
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
  const roles = new Map(state.disks.map((d) => [d.id, d.role]));
  const receivers = eligibleOf(state, seen).offense;
  const defenders = coverageDefenders(state, config);
  const penalty = (d: Stone, receiverId: string): number => {
    const role = roles.get(receiverId);
    return role && isReceiverRole(role) ? config.defense.man.rolePenalty[d.role as keyof typeof config.defense.man.rolePenalty]?.[role] ?? 0 : 0;
  };
  const out: Record<string, Assignment> = {};

  const eligible = defenders.filter((d) => cov === 'man' || (cov === 'hybrid' && !isDeep(d, state.losY, config)));
  const cx = state.spotX;
  const byOutside = [...receivers].sort((a, b) => Math.abs(b.pos.x - cx) - Math.abs(a.pos.x - cx) || compareIds(a.id, b.id));
  const free = new Set(eligible.map((d) => d.id));
  for (const r of byOutside) {
    let pick: Stone | null = null;
    for (const d of eligible) {
      if (!free.has(d.id)) continue;
      if (!pick || Math.abs(d.pos.x - r.pos.x) + penalty(d, r.id) < Math.abs(pick.pos.x - r.pos.x) + penalty(pick, r.id)) pick = d;
    }
    if (!pick) break;
    free.delete(pick.id);
    out[pick.id] = { type: 'man', targetId: r.id };
  }

  const shift = zoneShift(receivers, state, config);
  const zone = defenders.filter((d) => !out[d.id]);
  for (const deep of [true, false]) {
    const group = zone.filter((d) => isDeep(d, state.losY, config) === deep).sort((a, b) => a.home.x - b.home.x || compareIds(a.id, b.id));
    const depth = deep ? config.defense.zone.deepDepthYds : config.defense.zone.underneathDepthYds;
    group.forEach((d, i) => {
      const x = clamp(spreadX(group.length, i, state.spotX, config, deep) + shift, 0, config.sport.field.widthYds);
      out[d.id] = { type: 'zone', landmark: { x, y: state.losY + depth }, deep };
    });
  }
  return out;
}

/**
 * After a catch everyone chases the carrier on an intercept angle: aim where
 * he'll be by the time they could get there (refined a few times), scaled by `pursuitLead`.
 */
function pursue(d: Stone, seen: Observation, carrierId: string, speed: number, config: ResolvedConfig): SteerCommand {
  const c = seen.offense.find((o) => o.id === carrierId);
  if (!c) return { type: 'stop' };
  return { type: 'seek', point: pursuitPoint(d.pos, c.pos, c.vel, speed, config), speed, arrive: false };
}

function liveCommand(d: Stone, a: Assignment, seen: Observation, state: PlayState, speed: number, config: ResolvedConfig): SteerCommand {
  // A catch is as obvious as a throw: each defender sees it on his ball-reaction clock, not the slower read of routes.
  if (state.yac) return pursue(d, observedAt(state, ballBreakFor(d, state, config).reactMs), state.yac.carrierId, speed, config);
  // Each defender sees the throw on its own clock: underneath ones read the QB, deep ones are later but range further.
  const br = ballBreakFor(d, state, config);
  const ball = observedAt(state, br.reactMs).ball;
  if (ball.status === 'inFlight' && distance(d.pos, ball.to) <= br.rangeYds) {
    return { type: 'seek', point: ball.to, speed, arrive: false };
  }
  const lookS = (config.defense.anticipationWeight * config.defense.man.lookaheadMs) / 1000;
  const ahead = (s: Seen): Vec => ({ x: s.pos.x + s.vel.x * lookS, y: s.pos.y + s.vel.y * lookS });
  if (a.type === 'man') {
    const r = seen.offense.find((o) => o.id === a.targetId);
    if (!r) return { type: 'stop' };
    const p = ahead(r);
    const m = config.defense.man;
    // Keep the cushion, but don't come downhill to it: hold depth until the receiver eats it up.
    const y = Math.min(p.y + Math.max(m.cushionYds, m.maxCushionYds), Math.max(p.y + m.cushionYds, d.pos.y));
    return { type: 'seek', point: { x: p.x, y }, speed, arrive: false };
  }
  const z = config.defense.zone;
  const radius = a.deep ? z.deepRadiusYds : z.radiusYds;
  let closest: Seen | null = null;
  for (const r of seen.offense) {
    const dist = distance(r.pos, a.landmark);
    if (dist <= radius && (!closest || dist < distance(closest.pos, a.landmark))) closest = r;
  }
  if (closest) {
    const p = ahead(closest);
    // Deep: stay over the top of him, never shallower than the landmark.
    return { type: 'seek', point: a.deep ? { x: p.x, y: Math.max(a.landmark.y, p.y + z.deepCushionYds) } : p, speed, arrive: false };
  }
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

/** Play action: a linebacker who hasn't read pass yet (`plays.biteMs`, shortened by awareness) steps up toward the fake. */
function bitten(d: Stone, state: PlayState, config: ResolvedConfig): boolean {
  if (d.role !== 'LB' || state.call.type !== 'pass' || !state.call.fake || state.ball.status !== 'held' || state.yac) return false;
  const elapsed = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  return elapsed < config.plays.biteMs * (reactionDelayOf(d, config) / Math.max(1, config.defense.reactionDelayMs));
}

/** Where the fake says the run is going: its hole, at the line. */
function biteSpot(state: PlayState, config: ResolvedConfig): Vec {
  const fake = state.call.type === 'pass' ? state.call.fake : undefined;
  const play = fake ? config.run.plays.find((p) => p.id === fake.runId) : undefined;
  return play && fake ? { x: state.spotX + play.hole.x * fake.dir, y: state.losY + config.sim.losGapYds } : { x: state.spotX, y: state.losY };
}

/**
 * Zone / man / hybrid coverage that only ever sees the offense as it was
 * `reactionDelayMs` ago. Pre-snap it re-aligns to that view; at the snap it
 * freezes assignments; then it plays them, breaking on a thrown ball.
 */
export const coverageDefense: DefensePolicy = {
  commands(state, config) {
    const view = eligibleOf(state, observedAt(state, config.defense.reactionDelayMs));
    // Each defender reads the play on his own clock (awareness).
    const views = new Map<number, Observation>();
    const viewOf = (d: Stone): Observation => {
      const delay = reactionDelayOf(d, config);
      let v = views.get(delay);
      if (!v) views.set(delay, (v = eligibleOf(state, observedAt(state, delay))));
      return v;
    };
    const live = state.phase === 'live';
    // Pre-snap they align to the look (a disguise, if any); at the snap they play the real coverage.
    const shown = state.defense.look ?? config.defense.coverage;
    const assignments = live ? (state.defense.assignments ?? assignCoverage(state, view, config)) : assignCoverage(state, view, config, shown);
    const disguise = config.defense.disguise;
    const rotating = live && state.defense.look !== null && state.timeMs - (state.snapTimeMs ?? 0) < disguise.rotationMs;
    const tell = !live && state.defense.look !== null && disguise.tell > 0 ? tellOf(state, view, assignments, config) : null;
    const commands: Record<string, SteerCommand> = {};
    for (const d of state.disks) {
      if (d.side !== 'defense') continue;
      const a = assignments[d.id];
      const speed = diskParams(config, d).maxSpeed * config.defense.speedMultiplier * (rotating ? disguise.rotationSpeed : 1);
      if (!a) {
        // Rushers (the trenches steer them while the passer has the ball): afterwards they play the ball where they are.
        commands[d.id] = live ? liveCommand(d, { type: 'zone', landmark: d.pos }, viewOf(d), state, speed, config) : { type: 'seek', point: d.home, speed, arrive: true };
      } else if (live && bitten(d, state, config)) {
        commands[d.id] = { type: 'seek', point: biteSpot(state, config), speed, arrive: true };
      } else if (live) {
        commands[d.id] = liveCommand(d, a, viewOf(d), state, speed, config);
      } else {
        const shownX = alignX(d, a, view, config);
        const x = tell?.id === d.id ? shownX + (tell.x - shownX) * disguise.tell : shownX;
        commands[d.id] = { type: 'seek', point: { x, y: d.home.y }, speed, arrive: true };
      }
    }
    return { commands, memory: { assignments: live ? assignments : null, look: state.defense.look } };
  },
};
