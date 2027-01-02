import type { ResolvedConfig } from '../../config/game';
import type { RunPlayDef, RunScheme } from '../../config/run';
import { distance, type Vec } from '../../math/vec';
import * as det from '../../math/det';
import { fightOf, type Fight } from './ru_lanes';
import { aroundBodies } from '../collide';
import { diskParams } from '../diskParams';
import { ratingDelta } from '../ratings';
import { driven, compareIds, diskOf, isFieldBlocker, type Engagement, type LineState, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';

/**
 * Run blocking past the line (`next.ru`, lane RU): double teams that climb, blocks that cut a linebacker off, and
 * receivers who block downfield. Pure, and no roll is spent here. Nothing here runs with `next.ru.enabled` false.
 */

/** A combination block: two blockers on one down lineman, one of whom climbs. */
export interface Combo {
  /** The man who helps, then climbs. */
  climberId: string;
  /** The man who stays on the down lineman. */
  postId: string;
  downId: string;
  /** When the helper got his hands on the down lineman (absolute ms), and when he first saw his cue to go. */
  joinedMs: number | null;
  cueMs: number | null;
  /** Gone to the second level. */
  climbed: boolean;
}

/** What run blocking remembers during a play (`LineState.ru`). */
export interface RuLine {
  combos: Combo[];
  /** Receiver id → the defender he blocks downfield. */
  stalks: Record<string, string>;
  /** A wide run blocked pin and pull: the pullers go round deeper (`next.ru.wide`) and lead to the hole (its x). */
  wide?: number;
  /** How each down lineman plays this snap (`next.ru.lanes`), drawn once at the snap. */
  fights: Record<string, Fight>;
}

const deep = (d: Stone, losY: number, config: ResolvedConfig): boolean => d.pos.y - losY > config.run.secondLevelYds;

/**
 * Who has whom, read across the line (`next.ru.match`): the down linemen to the blockers left to right with nobody
 * crossing a teammate, at the least total distance (each blocker looks `reachYds` to the side the scheme steps to), so
 * the men left over are next to a man they can help on. With two or more men leading a gap run, the last lineman on the
 * play side, if nobody lines up outside him, is left for the first of them to kick out. The linebackers, nearest the hole first, go to the nearest
 * helper, then to the men who lead.
 */
function matchUp(state: PlayState, line: LineState, scheme: RunScheme, holeX: number, wide: boolean, dir: 1 | -1, config: ResolvedConfig): LineState {
  const M = config.next.ru.match;
  const byX = (a: Stone, b: Stone): number => a.pos.x - b.pos.x || compareIds(a.id, b.id);
  const men = Object.keys(line.assignments).map((id) => diskOf(state.disks, id)).filter((d): d is Stone => !!d);
  const leads = men.filter((b) => b.role === 'RB' || line.pullers?.includes(b.id));
  const row = men.filter((b) => !leads.includes(b)).sort(byX);
  const front = line.rushers.map((id) => diskOf(state.disks, id)).filter((d): d is Stone => !!d);
  const onBall = front.filter((d) => !deep(d, state.losY, config)).sort(byX);
  const end = dir > 0 ? onBall[onBall.length - 1] : onBall[0];
  const kicked = M.kickOut && scheme === 'gap' && leads.length > 1 && end && (end.pos.x - holeX) * dir > 0 && row.every((b) => (b.pos.x - end.pos.x) * dir < 0) ? end : undefined;
  const down = onBall.filter((d) => d !== kicked);
  const backers = front.filter((d) => deep(d, state.losY, config)).sort((a, b) => Math.abs(a.pos.x - holeX) - Math.abs(b.pos.x - holeX) || compareIds(a.id, b.id));
  // A wide run (`next.ru.wide`) blocks down on the line and sends the men left over round the edge.
  const step = (scheme === 'gap' || wide ? -M.reachYds : M.reachYds) * dir;
  const cost = (b: Stone, d: Stone): number => Math.abs(d.pos.x - (b.pos.x + step));
  // best[i][j]: the least cost of the first i blockers against the first j linemen, a lineman nobody takes costing `freeYds`.
  const best: number[][] = [];
  for (let i = 0; i <= row.length; i++) {
    best.push([]);
    for (let j = 0; j <= down.length; j++) {
      if (j === 0) best[i]!.push(0);
      else if (i === 0) best[i]!.push(best[i]![j - 1]! + M.freeYds);
      else best[i]!.push(Math.min(best[i - 1]![j]!, best[i]![j - 1]! + M.freeYds, best[i - 1]![j - 1]! + cost(row[i - 1]!, down[j - 1]!)));
    }
  }
  const out: Record<string, string | null> = Object.fromEntries(Object.keys(line.assignments).map((id) => [id, null]));
  const open: Stone[] = [];
  for (let i = row.length, j = down.length; i > 0 || j > 0; ) {
    if (i > 0 && j > 0 && best[i]![j] === best[i - 1]![j - 1]! + cost(row[i - 1]!, down[j - 1]!)) out[row[--i]!.id] = down[--j]!.id;
    else if (i > 0 && best[i]![j] === best[i - 1]![j]) i--;
    else open.push(down[--j]!);
  }
  let free = row.filter((b) => out[b.id] === null);
  let pullers = line.pullers;
  if (wide) {
    const W = config.next.ru.wide;
    const round = free.filter((b) => (b.pos.x - state.spotX) * dir >= -W.insideYds).sort((a, b) => (b.pos.x - a.pos.x) * dir || compareIds(a.id, b.id)).slice(0, W.maxPullers);
    leads.push(...round);
    free = free.filter((b) => !round.includes(b));
    if (round.length) pullers = [...(line.pullers ?? []), ...round.map((b) => b.id)];
  }
  const give = (pool: Stone[], d: Stone): boolean => {
    const left = pool.filter((b) => out[b.id] === null);
    if (left.length === 0) return false;
    out[left.reduce((m, b) => (distance(b.pos, d.pos) < distance(m.pos, d.pos) ? b : m)).id] = d.id;
    return true;
  };
  if (kicked) give(leads, kicked);
  for (const d of open) if (!give(leads, d)) give(free, d);
  for (const d of backers) if (!(M.leadFirst && give(leads, d)) && !give(free, d)) give(leads, d);
  return { ...line, assignments: out, ...(pullers ? { pullers } : {}) };
}

/** At the snap of a run: which linemen start on a double team, and which man each receiver takes. */
export function ruStart(state: PlayState, base: LineState, play: Pick<RunPlayDef, 'scheme' | 'hole'>, dir: 1 | -1, carrierId: string | undefined, config: ResolvedConfig): LineState {
  const N = config.next.ru;
  const matched = (wide: boolean): LineState => matchUp(state, base, play.scheme, state.spotX + play.hole.x * dir, wide, dir, config);
  // Pin and pull needs a man to spare on that side (the tight end's, as a rule); without one the run is blocked as any zone run.
  const pinned = N.match.enabled && N.wide.enabled && play.scheme === 'zone' && play.hole.x >= N.wide.holeYds ? matched(true) : null;
  const wide = (pinned?.pullers?.length ?? 0) > (base.pullers?.length ?? 0);
  const line = wide ? pinned! : N.match.enabled ? matched(false) : base;
  const at = (id: string | null | undefined): Stone | undefined => (id ? diskOf(state.disks, id) : undefined);
  const combos: Combo[] = [];
  if (N.combo.enabled) {
    const onDown = Object.entries(line.assignments).filter(([b, r]) => {
      const d = at(r), man = at(b);
      return !!d && !!man && !deep(d, state.losY, config) && !line.pullers?.includes(b) && man.role !== 'RB';
    }) as [string, string][];
    const helpers = Object.entries(line.assignments)
      .filter(([b, r]) => {
        const man = at(b), d = at(r);
        return !!man && man.role !== 'RB' && !line.pullers?.includes(b) && (!d || deep(d, state.losY, config));
      })
      .map(([b]) => b)
      .sort(compareIds);
    const used = new Set<string>();
    for (const id of helpers) {
      const b = at(id)!;
      let pick: [string, string] | null = null, best = N.combo.reachYds;
      for (const [post, down] of onDown) {
        if (used.has(down)) continue;
        // A gap scheme's help is on the man to his back side (the down block), so the hole opens.
        const across = at(down)!.pos.x - b.pos.x;
        if (play.scheme === 'gap' && across * dir > 0) continue;
        const gap = Math.abs(across);
        if (gap < best) (best = gap), (pick = [post, down]);
      }
      if (!pick) continue;
      used.add(pick[1]);
      combos.push({ climberId: id, postId: pick[0], downId: pick[1], joinedMs: null, cueMs: null, climbed: false });
    }
  }
  const stalks: Record<string, string> = {};
  if (N.stalk.enabled) {
    const men = state.disks.filter((d) => isFieldBlocker(d) && d.id !== carrierId && line.assignments[d.id] === undefined);
    const backs = state.disks.filter((d) => d.side === 'defense' && !line.rushers.includes(d.id));
    const pairs = men.flatMap((m) => backs.map((d) => ({ m: m.id, d: d.id, gap: distance(m.pos, d.pos) })));
    pairs.sort((a, b) => a.gap - b.gap || compareIds(a.m, b.m) || compareIds(a.d, b.d));
    const taken = new Set<string>();
    for (const p of pairs) {
      if (stalks[p.m] !== undefined || taken.has(p.d)) continue;
      stalks[p.m] = p.d;
      taken.add(p.d);
    }
  }
  const fights: Record<string, Fight> = {};
  if (N.lanes.enabled) for (const id of line.rushers) {
    const d = at(id);
    // A person's own lineman is his to play.
    if (d?.role === 'DL' && !driven(state, id)) fights[id] = fightOf(d, state.rng, play.scheme, config, wide);
  }
  return { ...line, ru: { combos, stalks, fights, ...(wide ? { wide: Math.max(1, Math.min(config.sport.field.widthYds - 1, state.spotX + play.hole.x * dir)) } : {}) } };
}

/** The down lineman both men of a combination go to before one climbs: while there is room on him and he isn't loose from a shed. */
export function helpTarget(line: LineState, b: Stone, engagements: readonly Engagement[], freeUntil: Readonly<Record<string, number>>, now: number, rushers: readonly Stone[], config: ResolvedConfig): Stone | undefined {
  const c = line.ru?.combos.find((x) => !x.climbed && (x.climberId === b.id || x.postId === b.id));
  if (!c || (freeUntil[c.downId] ?? -Infinity) > now) return undefined;
  const e = engagements.find((x) => x.rusherId === c.downId);
  if (e && e.blockerIds.length >= config.line.maxBlockersPerRusher) return undefined;
  return rushers.find((r) => r.id === c.downId);
}

/** Whether another blocker has this man and is nearer to him. */
function rowHas(line: LineState, b: Stone, r: Stone, state: PlayState): boolean {
  for (const id in line.assignments) {
    if (id === b.id || line.assignments[id] !== r.id) continue;
    const o = diskOf(state.disks, id);
    if (o && distance(o.pos, r.pos) < distance(b.pos, r.pos)) return true;
  }
  return false;
}

/**
 * A puller or a lead back (`next.ru.lead`): the free man nearest the spot he leads through (`aheadYds` past the hole, or
 * past the ball once it is carried), not the one he was drawn against if that man has run out of the play. `null`: nobody
 * within `rangeYds` of it, so he leads on through; `undefined`: he isn't one of those men.
 */
export function leadTarget(state: PlayState, line: LineState, b: Stone, spot: Vec, engagements: readonly Engagement[], freeUntil: Readonly<Record<string, number>>, now: number, rushers: readonly Stone[], config: ResolvedConfig): Stone | null | undefined {
  const L = config.next.ru.lead;
  if (!L.enabled || !(b.role === 'RB' || line.pullers?.includes(b.id))) return undefined;
  // A lineman he was drawn to kick out stays his while he is there to be blocked.
  const drawn = rushers.find((r) => r.id === line.assignments[b.id]);
  if (drawn?.role === 'DL' && (freeUntil[drawn.id] ?? -Infinity) <= now && !engagements.some((e) => e.rusherId === drawn.id)) return drawn;
  let pick: Stone | null = null, best = L.rangeYds;
  for (const r of rushers) {
    if ((freeUntil[r.id] ?? -Infinity) > now || engagements.some((e) => e.rusherId === r.id)) continue;
    // A teammate who has him and is nearer keeps him.
    if (rowHas(line, b, r, state)) continue;
    const gap = distance(r.pos, { x: spot.x, y: spot.y + L.aheadYds });
    if (gap < best) (best = gap), (pick = r);
  }
  return pick;
}

/** Where the men who lead are going: the ball, or on a wide run the edge he is making for until he is up to the line. */
export const leadSpot = (line: LineState, aim: Vec, losY: number): Vec => (line.ru?.wide !== undefined && aim.y < losY ? { x: line.ru.wide, y: losY } : aim);

/** Nobody to block: along the line to the hole, then up through it ahead of the ball. */
export function leadThrough(b: Stone, spot: Vec, state: PlayState, config: ResolvedConfig): Vec {
  const across = Math.abs(spot.x - b.pos.x) > config.body.collision.pull.lateralYds && b.pos.y < state.losY;
  return across ? { x: spot.x, y: Math.min(b.pos.y, state.losY - (state.line?.ru?.wide !== undefined ? config.next.ru.wide.depthYds : config.body.collision.pull.depthYds)) } : aroundBodies(b, { x: spot.x, y: spot.y + config.yac.block.escortAheadYds }, state, config, () => true);
}

/** Toward a spot, at most `most` yards: a man joining a double team steps into his place, he doesn't appear there. */
export function stepTo(from: Vec, to: Vec, most: number): Vec {
  const gap = distance(from, to);
  return gap <= most ? to : { x: from.x + ((to.x - from.x) * most) / gap, y: from.y + ((to.y - from.y) * most) / gap };
}

/** Whether a double team is a combination (its second man stays on the side he came from: he is about to leave). */
export const isCombo = (line: LineState, e: Engagement): boolean => !!line.ru?.combos.some((c) => c.downId === e.rusherId && !c.climbed);

/** The pull: a lead step along the line on the first tick, toward the hole. */
export function pullStep(state: PlayState, holeX: number, config: ResolvedConfig): PlayState {
  const { lead, wide } = config.next.ru, line = state.line;
  const round = line?.ru?.wide !== undefined;
  const out = round ? wide.outYdsPerS : lead.stepYdsPerS, back = round ? wide.backYdsPerS : 0;
  if (!lead.enabled || !line?.pullers || out <= 0 || state.timeMs - (state.snapTimeMs ?? state.timeMs) !== config.sim.tickMs) return state;
  return { ...state, disks: state.disks.map((d) => (line.pullers!.includes(d.id) && !state.minds?.[d.id] ? { ...d, vel: { x: Math.sign(holeX - d.pos.x) * out, y: 0 - back } } : d)) };
}

/** One tick of the combinations: the helper's cue, his reaction to it, and the man who leaves the double for the linebacker. */
export function comboTick(state: PlayState, config: ResolvedConfig): PlayState {
  const line = state.line;
  if (!line?.ru || !line.ru.combos.some((c) => !c.climbed)) return state;
  const C = config.next.ru.combo;
  const now = state.timeMs;
  let engagements = line.engagements, assignments = line.assignments, disks = state.disks;
  const combos = line.ru.combos.map((c): Combo => {
    if (c.climbed) return c;
    const e = engagements.find((x) => x.rusherId === c.downId);
    const on = !!e && e.blockerIds.includes(c.climberId);
    const joinedMs = c.joinedMs ?? (on && e!.blockerIds.length > 1 ? now : null);
    const b = diskOf(state.disks, c.climberId);
    const backer = diskOf(state.disks, assignments[c.climberId] ?? '');
    if (!b || state.minds?.[c.climberId] || state.minds?.[c.postId]) return { ...c, climbed: true };
    // The down lineman beat the block: nothing left to help on.
    const beaten = (line.freeUntil[c.downId] ?? -Infinity) > now;
    const cue = beaten || now - (state.snapTimeMs ?? now) >= C.latestMs || (joinedMs !== null && now - joinedMs >= C.holdMs) || (!!backer && distance(b.pos, backer.pos) <= C.cueYds);
    const cueMs = c.cueMs ?? (cue ? now : null);
    const next = { ...c, joinedMs, cueMs };
    if (cueMs === null || now - cueMs < C.reactMs * Math.max(0, 1 - C.perAwareness * ratingDelta(b, 'awareness', config.ratings))) return next;
    // The second man in is the one who can leave; a helper left alone on him keeps him and his teammate climbs.
    const leaves = e && on ? (e.blockerIds.length > 1 ? e.blockerIds[1]! : c.postId) : c.climberId;
    const stays = leaves === c.climberId ? c.postId : c.climberId;
    if (e && e.blockerIds.includes(leaves)) {
      const { side: _s, lean: _l, ...rest } = e;
      engagements = engagements.map((x) => (x === e ? { ...rest, blockerIds: e.blockerIds.filter((id) => id !== leaves) } : x));
    }
    if (leaves !== c.climberId) assignments = { ...assignments, [leaves]: assignments[c.climberId] ?? null, [stays]: c.downId };
    if (C.burstYdsPerS > 0) disks = disks.map((d) => (d.id === leaves ? { ...d, vel: { x: 0, y: Math.max(d.vel.y, C.burstYdsPerS) } } : d));
    return { ...next, climberId: leaves, postId: stays, climbed: true };
  });
  return { ...state, disks, line: { ...line, engagements, assignments, ru: { ...line.ru, combos } } };
}

/** Where a blocker meets a man past the line: ahead of where he is running, on the ball's side of him, round the bodies between. */
export function climbPoint(b: Stone, target: Stone, fit: Vec, reach: number, state: PlayState, config: ResolvedConfig): Vec {
  const K = config.next.ru.climb;
  const t = distance(b.pos, target.pos) / Math.max(diskParams(config, b).maxSpeed, 1);
  let lx = target.vel.x * t * K.lead, ly = target.vel.y * t * K.lead;
  const len = Math.sqrt(lx * lx + ly * ly);
  if (len > K.maxLeadYds) (lx *= K.maxLeadYds / len), (ly *= K.maxLeadYds / len);
  const at = { x: target.pos.x + lx, y: target.pos.y + ly };
  const dx = fit.x - at.x, dy = fit.y - at.y, d = Math.sqrt(dx * dx + dy * dy);
  const point = d === 0 ? at : { x: at.x + (dx / d) * reach, y: at.y + (dy / d) * reach };
  // Close enough to touch: straight at him.
  return distance(b.pos, target.pos) <= reach * 1.5 ? point : aroundBodies(b, point, state, config, (o) => o.id !== target.id);
}

/** Whether a blocker's man is a second-level one (`climb`): deeper than the line, or a climber's man. */
export const climbing = (b: Stone, target: Stone, line: LineState, losY: number, config: ResolvedConfig): boolean =>
  config.next.ru.climb.enabled && (deep(target, losY, config) || !!line.ru?.combos.some((c) => c.climberId === b.id && c.climbed));

/** Receivers on a run, from the snap: each gets between his man and the ball (`aim`: the carrier, or the hole before the handoff). */
export function stalkCommands(state: PlayState, aim: Vec, config: ResolvedConfig): Record<string, SteerCommand> {
  const out: Record<string, SteerCommand> = {};
  const S = config.next.ru.stalk;
  const stalks = state.line?.ru?.stalks;
  if (!stalks || state.phase !== 'live') return out;
  for (const id in stalks) {
    const b = diskOf(state.disks, id), d = diskOf(state.disks, stalks[id]!);
    // His man is out of the play or somebody else has him, he is blocking another man, or a lateral is on its way to
    // him: the after-catch policy's order stands.
    if (!b || !d || b.id === state.yac?.carrierId || (state.ball.status === 'inFlight' && state.ball.targetId === id) || (b.block && b.block.withId !== d.id) || d.pos.y < aim.y - S.behindYds || (d.block && d.block.withId !== id)) continue;
    const gap = distance(b.pos, d.pos);
    const dx = aim.x - d.pos.x, dy = aim.y - d.pos.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    const lead = Math.min(config.yac.block.leadYds, len);
    const top = diskParams(config, b).maxSpeed;
    out[id] = { type: 'seek', point: { x: d.pos.x + (dx / len) * lead, y: d.pos.y + (dy / len) * lead }, speed: gap < S.closeYds && !b.block ? top * S.closeShare : top, arrive: false };
  }
  return out;
}

/**
 * How far a blocker is on the carrier's side of a defender: 1 right between them, 0 beside him, -1 at his back. Below
 * `next.ru.stalk.minLeverage` a block would be one in the back.
 */
export function leverageOn(b: Stone, d: Stone, carrier: Stone): number {
  const cx = carrier.pos.x - d.pos.x, cy = carrier.pos.y - d.pos.y, bx = b.pos.x - d.pos.x, by = b.pos.y - d.pos.y;
  const len = det.hypot(cx, cy) * det.hypot(bx, by);
  return len === 0 ? 1 : (cx * bx + cy * by) / len;
}

/** A block downfield on a run: how long it holds and how much it slows him; `null` = no block (he'd be hit in the back). */
export function downfieldBlock(b: Stone, d: Stone, carrier: Stone, config: ResolvedConfig): { ms: number; slow: number } | null {
  const S = config.next.ru.stalk;
  const leverage = leverageOn(b, d, carrier);
  if (leverage < S.minLeverage) return null;
  const share = Math.max(0, leverage);
  const power = ratingDelta(b, 'runBlock', config.ratings) - ratingDelta(d, 'blockShedding', config.ratings);
  return { ms: Math.max(S.minMs, S.baseMs + S.perLeverageMs * share + S.perPowerMs * power), slow: S.slowLoose + (S.slowSquare - S.slowLoose) * share };
}
