import type { ResolvedConfig } from '../config/game';
import { clamp, distance, type Vec } from '../math/vec';
import { ballBreakFor, isDeep } from '../sim/defenseRoles';
import { diskParams } from '../sim/diskParams';
import { ballX } from '../sim/field';
import { observedAt } from '../sim/observe';
import type { CoverageType } from '../config/defense';
import { compareIds, isActiveDefender, passerOf, type Assignment, type Stone, type Observation, type PlayState } from '../sim/state';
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

function spreadX(count: number, i: number, config: ResolvedConfig): number {
  const margin = config.defense.zone.sidelineMarginYds;
  if (count === 1) return ballX(config.sport);
  return margin + ((config.sport.field.widthYds - 2 * margin) * i) / (count - 1);
}

/** Man matches (outside receivers first, nearest eligible defender) and zone landmarks for the rest. */
export function assignCoverage(
  state: PlayState,
  seen: Observation,
  config: ResolvedConfig,
  cov: CoverageType = config.defense.coverage,
): Record<string, Assignment> {
  const roles = new Map(state.disks.map((d) => [d.id, d.role]));
  const receivers = seen.offense.filter((o) => roles.get(o.id) !== 'QB');
  const defenders = state.disks.filter(isActiveDefender);
  const out: Record<string, Assignment> = {};

  const eligible = defenders.filter((d) => cov === 'man' || (cov === 'hybrid' && !isDeep(d, state.losY, config)));
  const cx = ballX(config.sport);
  const byOutside = [...receivers].sort((a, b) => Math.abs(b.pos.x - cx) - Math.abs(a.pos.x - cx) || compareIds(a.id, b.id));
  const free = new Set(eligible.map((d) => d.id));
  for (const r of byOutside) {
    let pick: Stone | null = null;
    for (const d of eligible) {
      if (free.has(d.id) && (!pick || Math.abs(d.pos.x - r.pos.x) < Math.abs(pick.pos.x - r.pos.x))) pick = d;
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
      const x = clamp(spreadX(group.length, i, config) + shift, 0, config.sport.field.widthYds);
      out[d.id] = { type: 'zone', landmark: { x, y: state.losY + depth } };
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
  const lead = config.defense.pursuitLead;
  let point = c.pos;
  const p = config.defense.pursuit;
  for (let i = 0; i < p.iterations; i++) {
    const t = (distance(d.pos, point) / Math.max(speed, p.minSpeed)) * lead;
    point = { x: c.pos.x + c.vel.x * t, y: c.pos.y + c.vel.y * t };
  }
  return { type: 'seek', point, speed, arrive: false };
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
    return { type: 'seek', point: { x: p.x, y: p.y + config.defense.man.cushionYds }, speed, arrive: false };
  }
  let closest: Seen | null = null;
  for (const r of seen.offense) {
    const dist = distance(r.pos, a.landmark);
    if (dist <= config.defense.zone.radiusYds && (!closest || dist < distance(closest.pos, a.landmark))) closest = r;
  }
  if (closest) {
    return { type: 'seek', point: ahead(closest), speed, arrive: false };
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

/**
 * Zone / man / hybrid coverage that only ever sees the offense as it was
 * `reactionDelayMs` ago. Pre-snap it re-aligns to that view; at the snap it
 * freezes assignments; then it plays them, breaking on a thrown ball.
 */
export const coverageDefense: DefensePolicy = {
  commands(state, config) {
    const seen = observedAt(state, config.defense.reactionDelayMs);
    const qbId = passerOf(state)?.id;
    const view: Observation = { ...seen, offense: seen.offense.filter((o) => o.id !== qbId) };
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
        commands[d.id] = live && state.yac ? liveCommand(d, { type: 'zone', landmark: d.home }, view, state, speed, config) : { type: 'stop' };
      } else if (live) {
        commands[d.id] = liveCommand(d, a, view, state, speed, config);
      } else {
        const shownX = alignX(d, a, view, config);
        const x = tell?.id === d.id ? shownX + (tell.x - shownX) * disguise.tell : shownX;
        commands[d.id] = { type: 'seek', point: { x, y: d.home.y }, speed, arrive: true };
      }
    }
    return { commands, memory: { assignments: live ? assignments : null, look: state.defense.look } };
  },
};
