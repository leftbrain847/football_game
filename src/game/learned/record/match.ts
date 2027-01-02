/**
 * Who each man is up against right now, and in which of the six matchups (`types.ts`). Worked out from the play alone:
 * where everyone is, who is blocking whom, who holds the ball, and what the call asked. Pure, no rolls.
 */
import {
  assignCoverage, diskOf, diskParams, distance, engagementOf, isReceiver, namedCarrierOf, passerOf, snapshot, startLine,
  type Assignment, type LineState, type PlayState, type ResolvedConfig, type Stone, type Vec,
} from '../../../../engine/src';
import { RECORD, type RecordConfig } from './config';
import type { ManMatch, MatchupId, Matches, Seat, Stage, Why } from './types';

/** Seconds for him to get to a spot at his top speed, from where he is heading. */
export function reachS(d: Stone, to: Vec, config: ResolvedConfig, c: RecordConfig = RECORD): number {
  const at = { x: d.pos.x + d.vel.x * c.leadS, y: d.pos.y + d.vel.y * c.leadS };
  return distance(at, to) / Math.max(0.1, diskParams(config, d).maxSpeed);
}

export function stageOf(s: PlayState): Stage {
  if (s.phase === 'resolved') return 'over';
  if (s.phase === 'presnap') return 'set';
  if (s.loose) return 'loose';
  if (s.ball.status === 'inFlight') return s.ball.lateral ? 'carry' : 'air';
  if (s.yac) return 'carry';
  return s.call.type === 'run' ? 'mesh' : 'passer';
}

/** Who will carry a called run (or has the ball): the man the call names, else the first back. */
export function carrierOf(s: PlayState, config: ResolvedConfig): Stone | undefined {
  if (s.yac) return diskOf(s.disks, s.ball.status === 'inFlight' ? s.ball.targetId : s.yac.carrierId);
  if (s.ball.status === 'inFlight') return diskOf(s.disks, s.ball.targetId);
  if (s.call.type !== 'run') return undefined;
  return namedCarrierOf(s, config) ?? s.disks.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => (a.id < b.id ? -1 : 1))[0];
}

/** The line's and the coverage's jobs; before the snap, the ones the call would give. */
export const lineOf = (s: PlayState, config: ResolvedConfig): LineState | null => s.line ?? (s.phase === 'presnap' ? startLine(s, config) : null);
export const coverageOf = (s: PlayState, config: ResolvedConfig): Record<string, Assignment> => s.defense.assignments ?? assignCoverage(s, snapshot(s), config);

export function matchesAt(s: PlayState, config: ResolvedConfig, before?: Matches | null, c: RecordConfig = RECORD): Matches {
  const stage = stageOf(s), by: Record<string, ManMatch> = {};
  const offense = s.disks.filter((d) => d.side === 'offense'), defense = s.disks.filter((d) => d.side === 'defense');
  const was = (id: string): string | null => before?.by[id]?.vs ?? null;
  const put = (d: Stone, matchup: MatchupId | null, vs: Stone | null, why: Why, also: readonly string[] = []): void => {
    const seat: Seat = d.side === 'offense' ? 'first' : 'second';
    by[d.id] = { matchup, seat, vs: vs?.id ?? null, also, why, yds: vs ? distance(d.pos, vs.pos) : null };
  };
  const rest = (why: Why): void => { for (const d of s.disks) if (!by[d.id]) put(d, null, null, why); };
  /** The cheapest man, the one he was on counting `stickS` nearer; ties go to the first. */
  const pick = (d: Stone, men: readonly Stone[], cost: (m: Stone) => number): Stone | null => {
    let best: Stone | null = null, low = Infinity;
    for (const m of men) { const k = cost(m) - (was(d.id) === m.id ? c.stickS : 0); if (k < low) { low = k; best = m; } }
    return best;
  };
  if (stage === 'over' || stage === 'loose') { rest(stage); return { tick: s.tick, stage, by }; }

  const line = lineOf(s, config), qb = passerOf(s);
  /** The man he is locked up with, in the trenches or downfield. */
  const heldBy = (d: Stone): { vs: Stone; also: string[] } | null => {
    const e = engagementOf(line, d.id);
    if (e) {
      const ids = d.side === 'defense' ? e.blockerIds : [e.rusherId, ...e.blockerIds.filter((x) => x !== d.id)];
      const vs = diskOf(s.disks, ids[0] ?? '');
      if (vs) return { vs, also: ids.slice(1) };
    }
    const b = d.block && d.block.untilMs > s.timeMs ? diskOf(s.disks, d.block.withId) : undefined;
    return b ? { vs: b, also: [] } : null;
  };
  /** The blocker standing between a free defender and the ball. */
  const inWay = (d: Stone, ball: Stone, blockers: readonly Stone[]): Stone | null => {
    const dx = ball.pos.x - d.pos.x, dy = ball.pos.y - d.pos.y, gap = Math.hypot(dx, dy);
    if (gap === 0) return null;
    let best: Stone | null = null, near = Infinity;
    for (const b of blockers) {
      const k = was(d.id) === b.id ? c.inWay.keep : 1;
      const ox = b.pos.x - d.pos.x, oy = b.pos.y - d.pos.y, along = (ox * dx + oy * dy) / gap, across = Math.abs(ox * dy - oy * dx) / gap;
      if (along <= 0 || along >= gap || along > c.inWay.aheadYds * k || across > c.inWay.acrossYds * k || along >= near) continue;
      near = along; best = b;
    }
    return best;
  };
  const men = (ids: readonly string[]): Stone[] => ids.map((id) => diskOf(s.disks, id)).filter((d): d is Stone => !!d);

  /** Blockers and the men they block: who is engaged, then who the call gave them, then whoever is free and nearest. */
  const block = (kind: 'run_block' | 'pass_block', blockers: readonly Stone[], rushers: readonly Stone[], ball: Stone | undefined): void => {
    const taken = new Set<string>(), left: Stone[] = [];
    for (const b of blockers) {
      const held = heldBy(b);
      if (held && held.vs.side === 'defense') { put(b, kind, held.vs, 'engaged', held.also); taken.add(held.vs.id); continue; }
      const mine = rushers.find((r) => r.id === line?.assignments[b.id]);
      // His man, unless someone else has him or he has gone by.
      const past = mine && ball && distance(mine.pos, ball.pos) < distance(b.pos, ball.pos) - 1;
      if (mine && !heldBy(mine) && !past) { put(b, kind, mine, 'assigned'); taken.add(mine.id); } else left.push(b);
    }
    for (const b of left) {
      const free = pick(b, rushers.filter((r) => !heldBy(r) && !taken.has(r.id)), (r) => reachS(b, r.pos, config, c));
      if (free) { put(b, kind, free, 'nearest'); taken.add(free.id); continue; }
      const help = pick(b, rushers, (r) => reachS(b, r.pos, config, c));
      put(b, help ? kind : null, help, help ? 'help' : 'nobody');
    }
  };
  /** A defender's way to the ball: locked up, a blocker in his way, or free to go. */
  const attack = (d: Stone, kind: 'run_block' | 'pass_block', goal: 'passer' | 'tackle', ball: Stone, blockers: readonly Stone[], free: Why = 'free'): void => {
    const held = heldBy(d);
    if (held && held.vs.side === 'offense') return put(d, kind, held.vs, 'engaged', held.also);
    const his = blockers.find((b) => by[b.id]?.vs === d.id && by[b.id]?.why === 'assigned');
    if (his && distance(his.pos, d.pos) <= c.assignedYds && distance(d.pos, ball.pos) > distance(his.pos, ball.pos)) return put(d, kind, his, 'assigned');
    const way = inWay(d, ball, blockers);
    if (way) return put(d, kind, way, 'in_way');
    put(d, goal, ball, free);
  };
  /** The man most likely to get to the ball first. */
  const threatTo = (ball: Stone, from: readonly Stone[], runs: boolean): Stone | null =>
    pick(ball, from, (d) => {
      const up = ball.vel.y > 0 ? 1 : 0;
      return reachS(d, ball.pos, config, c) + (heldBy(d) ? c.heldS : 0) + (runs && up && d.pos.y < ball.pos.y - 0.5 ? c.behindS : 0) + (d.stunUntilMs !== null && d.stunUntilMs > s.timeMs ? (d.stunUntilMs - s.timeMs) / 1000 : 0);
    });
  /** Receivers and the men covering them. */
  const cover = (receivers: readonly Stone[], backs: readonly Stone[]): void => {
    const jobs = coverageOf(s, config), has = s.defense.cv?.has ?? {};
    for (const d of backs) {
      const a = jobs[d.id], t = a?.type === 'man' ? diskOf(s.disks, a.targetId) : undefined;
      if (t && t.id === qb?.id) { put(d, 'passer', t, 'spy'); continue; }
      if (t && receivers.includes(t)) { put(d, 'coverage', t, 'man'); continue; }
      const his = has[d.id] ? receivers.find((r) => r.id === has[d.id]) : undefined;
      if (his) { put(d, 'coverage', his, 'zone_has'); continue; }
      const mark = a?.type === 'zone' ? a.landmark : null;
      const near = pick(d, receivers, (r) => reachS(d, r.pos, config, c) + (mark ? distance(mark, r.pos) / Math.max(0.1, diskParams(config, d).maxSpeed) : 0));
      put(d, near ? 'coverage' : null, near, near ? (mark ? 'zone_near' : 'nearest') : 'nobody');
    }
    for (const r of receivers) {
      const on = backs.filter((d) => by[d.id]?.vs === r.id && by[d.id]?.matchup === 'coverage');
      const mine = on.filter((d) => by[d.id]!.why === 'man' || by[d.id]!.why === 'zone_has');
      const from = mine.length ? mine : on.length ? on : backs, vs = pick(r, from, (d) => reachS(d, r.pos, config, c));
      put(r, vs ? 'coverage' : null, vs, !vs ? 'nobody' : mine.length ? by[vs.id]!.why : 'nearest', on.filter((d) => d !== vs).map((d) => d.id));
    }
  };

  const running = s.call.type === 'run';
  if (stage === 'passer' || (stage === 'set' && !running)) {
    const rushers = men(line?.rushers ?? []);
    const helpers = Object.values(line?.coming ?? {}).map((x) => x.by).filter((x): x is string => !!x);
    const protectors = men([...new Set([...Object.keys(line?.assignments ?? {}), ...helpers])]);
    // A back or an end with no route stays in to block.
    const staying = offense.filter((d) => isReceiver(d) && !protectors.includes(d) && !d.routeId && d.path?.kind !== 'route');
    block('pass_block', [...protectors, ...staying], rushers, qb);
    if (qb) {
      for (const r of rushers) attack(r, 'pass_block', 'passer', qb, [...protectors, ...staying]);
      const first = threatTo(qb, rushers, false);
      put(qb, 'passer', first, first ? (heldBy(first) ? 'nearest' : 'free') : 'clock', rushers.filter((r) => r !== first).map((r) => r.id));
    }
    cover(offense.filter((d) => isReceiver(d) && !by[d.id]), defense.filter((d) => !by[d.id]));
    rest('nobody');
  } else if (stage === 'air') {
    const ball = s.ball as Extract<PlayState['ball'], { status: 'inFlight' }>, target = diskOf(s.disks, ball.targetId);
    const left = Math.max(0, ball.arriveMs - s.timeMs) / 1000;
    const late = (d: Stone): number => { const p = diskParams(config, d); return Math.max(0, distance({ x: d.pos.x + d.vel.x * c.leadS, y: d.pos.y + d.vel.y * c.leadS }, ball.to) - p.catchRadiusYds) / p.maxSpeed - left; };
    if (target) {
      const there = defense.filter((d) => late(d) <= c.lateS), first = pick(target, there.length ? there : defense, (d) => Math.max(0, late(d)) + 0.5 * reachS(d, target.pos, config, c));
      for (const d of there) put(d, 'at_ball', target, 'free');
      put(target, 'at_ball', first, there.length ? 'free' : 'nearest', there.filter((d) => d !== first).map((d) => d.id));
      for (const d of defense) if (!by[d.id] && !line?.rushers.includes(d.id)) put(d, 'tackle', target, 'rally');
    }
    if (qb) put(qb, null, null, 'threw');
    cover(offense.filter((d) => isReceiver(d) && !by[d.id] && (d.routeId || d.path)), []);
    for (const r of offense) if (isReceiver(r) && r !== target && by[r.id]?.why === 'nobody') {
      const vs = pick(r, defense.filter((d) => !line?.rushers.includes(d.id)), (d) => reachS(d, r.pos, config, c));
      if (vs) put(r, 'coverage', vs, 'nearest');
    }
    rest('ball_gone');
  } else {
    // A run, before or after the handoff, or anyone with the ball in his hands.
    const carrier = carrierOf(s, config);
    if (!carrier) { rest('nobody'); return { tick: s.tick, stage, by }; }
    const box = men(line?.rushers ?? []), linemen = men(Object.keys(line?.assignments ?? {})).filter((d) => d !== carrier);
    if (running && line?.mode === 'run') block('run_block', linemen, box, carrier);
    const others = offense.filter((d) => d !== carrier && d !== qb && !by[d.id]);
    // Everyone else with the offense takes the nearest man nobody has, the one closest to the carrier first.
    const taken = new Set(Object.values(by).map((m) => m.vs));
    const open: Stone[] = [];
    for (const b of others) { const held = heldBy(b); if (held) { put(b, 'run_block', held.vs, 'engaged', held.also); taken.add(held.vs.id); } else open.push(b); }
    for (const b of open) {
      const free = defense.filter((d) => !taken.has(d.id) && !heldBy(d));
      const vs = pick(b, free, (d) => reachS(b, d.pos, config, c) + 0.5 * reachS(d, carrier.pos, config, c)) ?? pick(b, defense, (d) => reachS(b, d.pos, config, c));
      put(b, vs ? 'run_block' : null, vs, vs ? 'nearest' : 'nobody');
      if (vs) taken.add(vs.id);
    }
    const blockers = offense.filter((d) => d !== carrier && d !== qb);
    for (const d of defense) attack(d, 'run_block', 'tackle', carrier, blockers);
    const first = threatTo(carrier, defense, true);
    put(carrier, 'tackle', first, !first ? 'nobody' : heldBy(first) ? 'nearest' : 'free', defense.filter((d) => d !== first && by[d.id]?.matchup === 'tackle').map((d) => d.id));
    if (qb && qb !== carrier) put(qb, null, null, stage === 'carry' ? 'handed_off' : 'handing_off');
    rest('nobody');
  }
  return { tick: s.tick, stage, by };
}
