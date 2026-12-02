import type { ResolvedConfig } from '../config/game';
import { nextFloat } from '../math/rng';
import { distance, type Vec } from '../math/vec';
import { diskParams } from './diskParams';
import { endPlay } from './endPlay';
import { ratingDelta } from './ratings';
import { compareIds, holder, type Engagement, type LineState, type PlayState, type Stone } from './state';
import type { SteerCommand } from './steering';
import * as det from '../math/det';

const unit = (from: Vec, to: Vec, fallback: Vec): Vec => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = det.hypot(dx, dy);
  return len === 0 ? fallback : { x: dx / len, y: dy / len };
};

/** Toward the offense's own end line: where a rusher goes when there's no passer to aim at. */
const BACKFIELD: Vec = { x: 0, y: -1 };

/**
 * The defenders who rush this play: every player in a rushing role, plus
 * `blitzers` linebackers, nearest the ball first.
 */
export function rushersOf(state: Pick<PlayState, 'disks' | 'spotX'>, config: ResolvedConfig): string[] {
  const r = config.defense.rush;
  const front = state.disks.filter((d) => d.side === 'defense' && (r.roles as readonly string[]).includes(d.role)).map((d) => d.id);
  const lbs = state.disks
    .filter((d) => d.side === 'defense' && d.role === 'LB' && !front.includes(d.id))
    .sort((a, b) => Math.abs(a.home.x - state.spotX) - Math.abs(b.home.x - state.spotX) || compareIds(a.id, b.id))
    .slice(0, Math.max(0, r.blitzers))
    .map((d) => d.id);
  return [...front, ...lbs];
}

/**
 * At the snap: who rushes and who blocks whom. Rushers are taken inside out;
 * each gets the nearest unassigned protector across the field. Protectors
 * left over are spare (they help, or pick up whoever comes free). `null` when
 * nobody rushes or nobody protects.
 */
export function startLine(state: PlayState, config: ResolvedConfig): LineState | null {
  const rushers = rushersOf(state, config);
  const protectors = state.disks.filter((d) => d.side === 'offense' && (config.line.protectors as readonly string[]).includes(d.role));
  if (rushers.length === 0 || protectors.length === 0) return null;
  const byId = new Map(state.disks.map((d) => [d.id, d]));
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
  return { rushers, assignments, engagements: [], freeUntil: {} };
}

/** The engagement a player is in, if any. */
export const engagementOf = (line: LineState | null, id: string): Engagement | undefined =>
  line?.engagements.find((e) => e.rusherId === id || e.blockerIds.includes(id));

/** A rusher (engaged or free) is within `qb.pressure.radiusYds` of the passer while he holds the ball. */
export function pressureOn(state: PlayState, config: ResolvedConfig): boolean {
  const qb = holder(state);
  if (!qb || !state.line) return false;
  const r = config.qb.pressure.radiusYds;
  return state.disks.some((d) => state.line?.rushers.includes(d.id) && distance(d.pos, qb.pos) <= r);
}

/** Power score of one player (rushing or blocking), −1…1-ish. */
function power(p: Stone, rushing: boolean, config: ResolvedConfig): number {
  const w = config.line.power;
  const r = config.ratings;
  return rushing
    ? w.passRush * ratingDelta(p, 'passRush', r) + w.strength * ratingDelta(p, 'strength', r)
    : w.passBlock * ratingDelta(p, 'passBlock', r) + w.strength * ratingDelta(p, 'strength', r);
}

/** Rusher power minus the block's (extra blockers add `doubleTeamWeight` of theirs). */
export function engagementDiff(rusher: Stone, blockers: Stone[], config: ResolvedConfig): number {
  const block = blockers.reduce((sum, b, i) => sum + power(b, false, config) * (i === 0 ? 1 : config.line.doubleTeamWeight), 0);
  return power(rusher, true, config) - block;
}

/**
 * Steering for the trenches while the passer holds the ball: free rushers go
 * at him; unengaged protectors step in front of their man (or of whoever is
 * coming free, or toward a teammate's block to double it). Engaged players are
 * placed by `trenchTick`, so they just brake here.
 */
export function lineCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> {
  const line = state.line;
  const qb = holder(state);
  const out: Record<string, SteerCommand> = {};
  if (!line || !qb || state.phase !== 'live') return out;
  const byId = new Map(state.disks.map((d) => [d.id, d]));
  for (const id of line.rushers) {
    const r = byId.get(id);
    if (!r) continue;
    if (engagementOf(line, id)) out[id] = { type: 'stop' };
    else out[id] = { type: 'seek', point: qb.pos, speed: diskParams(config, r).maxSpeed * config.defense.speedMultiplier, arrive: false };
  }
  for (const [id, assigned] of Object.entries(line.assignments)) {
    const b = byId.get(id);
    if (!b) continue;
    if (engagementOf(line, id)) {
      out[id] = { type: 'stop' };
      continue;
    }
    const target = blockTarget(b, assigned, state, config);
    const speed = diskParams(config, b).maxSpeed;
    if (!target) {
      out[id] = { type: 'stop' };
      continue;
    }
    // Get between him and the passer.
    const u = unit(target.pos, qb.pos, BACKFIELD);
    const reach = diskParams(config, target).radiusYds + diskParams(config, b).radiusYds;
    out[id] = { type: 'seek', point: { x: target.pos.x + u.x * reach, y: target.pos.y + u.y * reach }, speed, arrive: false };
  }
  return out;
}

/** Who a protector goes for: his man if he's blockable, else the nearest free rusher, else the nearest block he can double. */
function blockTarget(b: Stone, assigned: string | null, state: PlayState, config: ResolvedConfig): Stone | null {
  const line = state.line;
  if (!line) return null;
  const now = state.timeMs;
  const blockable = (r: Stone) => !engagementOf(line, r.id) && (line.freeUntil[r.id] ?? -Infinity) <= now;
  const rushers = state.disks.filter((d) => line.rushers.includes(d.id));
  const mine = rushers.find((r) => r.id === assigned);
  if (mine && blockable(mine)) return mine;
  let best: Stone | null = null;
  for (const r of rushers) if (blockable(r) && (!best || distance(b.pos, r.pos) < distance(b.pos, best.pos))) best = r;
  if (best) return best;
  for (const e of line.engagements) {
    const r = rushers.find((x) => x.id === e.rusherId);
    if (r && e.blockerIds.length < config.line.maxBlockersPerRusher && (!best || distance(b.pos, r.pos) < distance(b.pos, best.pos))) best = r;
  }
  return best;
}

/**
 * One tick of the trenches, after everyone has moved: blocks start, engaged
 * pairs are driven toward (or away from) the passer, rushers roll to shed
 * their block, and a free rusher who reaches the passer rolls for the sack.
 * When the passer no longer holds the ball every block breaks up.
 */
export function trenchTick(state: PlayState, config: ResolvedConfig): PlayState {
  const line = state.line;
  if (!line || state.phase !== 'live') return state;
  const qb = holder(state);
  if (!qb) return line.engagements.length === 0 ? state : { ...state, line: { ...line, engagements: [] } };
  const L = config.line;
  const now = state.timeMs;
  const dt = config.sim.tickMs / 1000;
  const playS = (now - (state.snapTimeMs ?? now)) / 1000;
  const disks = [...state.disks];
  const index = new Map(disks.map((d, i) => [d.id, i]));
  const get = (id: string): Stone | undefined => {
    const i = index.get(id);
    return i === undefined ? undefined : disks[i];
  };
  const put = (d: Stone) => {
    const i = index.get(d.id);
    if (i !== undefined) disks[i] = d;
  };
  const events = [...state.events];
  let engagements = line.engagements.map((e) => ({ ...e, blockerIds: [...e.blockerIds] }));
  const freeUntil = { ...line.freeUntil };
  const engaged = (id: string) => engagements.some((e) => e.rusherId === id || e.blockerIds.includes(id));

  // New blocks: each free protector takes on his target once they meet.
  for (const [bid, assigned] of Object.entries(line.assignments)) {
    const b = get(bid);
    if (!b || engaged(bid)) continue;
    const target = blockTarget(b, assigned, { ...state, disks, line: { ...line, engagements, freeUntil } }, config);
    if (!target) continue;
    const reach = diskParams(config, b).radiusYds + diskParams(config, target).radiusYds + L.engageMarginYds;
    if (distance(b.pos, target.pos) > reach) continue;
    const existing = engagements.find((e) => e.rusherId === target.id);
    if (existing) {
      if (existing.blockerIds.length >= L.maxBlockersPerRusher) continue;
      existing.blockerIds.push(bid);
    } else {
      engagements.push({ rusherId: target.id, blockerIds: [bid], contact: { x: (b.pos.x + target.pos.x) / 2, y: (b.pos.y + target.pos.y) / 2 }, sinceMs: now });
    }
    events.push({ type: 'engage', blockerId: bid, rusherId: target.id, timeMs: now });
  }

  // Engaged pairs: push, place, and roll for the shed.
  let rng = state.rng;
  const kept: Engagement[] = [];
  for (const e of engagements) {
    const r = get(e.rusherId);
    const blockers = e.blockerIds.map(get).filter((b): b is Stone => !!b);
    if (!r || blockers.length === 0) continue;
    const diff = engagementDiff(r, blockers, config);
    const rr = diskParams(config, r).radiusYds;
    const u = unit(e.contact, qb.pos, BACKFIELD);
    const room = distance(e.contact, qb.pos) - diskParams(config, qb).radiusYds - rr - L.push.stopShortYds;
    let v = L.push.baseYdsPerS + L.push.perPowerYdsPerS * diff + L.push.collapseYdsPerS2 * playS;
    v = Math.max(L.push.minYdsPerS, Math.min(L.push.maxYdsPerS, v));
    const move = Math.min(v * dt, Math.max(0, room));
    const contact = { x: e.contact.x + u.x * move, y: e.contact.y + u.y * move };
    const vel = { x: (u.x * move) / dt, y: (u.y * move) / dt };
    put({ ...r, pos: { x: contact.x - u.x * rr, y: contact.y - u.y * rr }, vel });
    blockers.forEach((b, i) => {
      const rb = diskParams(config, b).radiusYds;
      // The second man fits in beside the first, on the side he came from.
      const side = b.pos.x < contact.x ? -1 : 1;
      const off = i === 0 ? 0 : 2 * rb * side;
      put({ ...b, pos: { x: contact.x + u.x * rb - u.y * off, y: contact.y + u.y * rb + u.x * off }, vel });
    });

    const shed = L.shed;
    const factor = Math.max(shed.minFactor, 1 + shed.perPower * diff) * (blockers.length > 1 ? shed.doubleTeamFactor : 1);
    const perS = (shed.basePerS + shed.growthPerS2 * playS) * factor;
    const roll = nextFloat(rng);
    rng = roll.state;
    if (roll.value < perS * dt) {
      freeUntil[e.rusherId] = now + shed.freeMs;
      events.push({ type: 'shed', rusherId: e.rusherId, timeMs: now });
      continue;
    }
    kept.push({ ...e, contact });
  }
  engagements = kept;

  // A free rusher on the passer: the sack.
  const qbNow = get(qb.id) ?? qb;
  const qr = diskParams(config, qbNow).radiusYds;
  for (const id of line.rushers) {
    const r = get(id);
    if (!r || engaged(id) || (r.stunUntilMs !== null && r.stunUntilMs > now)) continue;
    if (distance(r.pos, qbNow.pos) > qr + diskParams(config, r).radiusYds + L.sack.marginYds) continue;
    const s = L.sack;
    const chance = s.chancePerTick + s.perTackling * ratingDelta(r, 'tackling', config.ratings) - s.perElusiveness * ratingDelta(qbNow, 'elusiveness', config.ratings);
    const roll = nextFloat(rng);
    rng = roll.state;
    const next: PlayState = { ...state, disks, rng, events, line: { ...line, engagements, freeUntil } };
    if (roll.value < chance) return sack(next, qbNow, r, config);
    put({ ...r, stunUntilMs: now + s.missStunMs });
  }
  return { ...state, disks, rng, events, line: { ...line, engagements, freeUntil } };
}

/** The passer goes down with the ball behind the line. */
function sack(state: PlayState, qb: Stone, rusher: Stone, config: ResolvedConfig): PlayState {
  const yards = qb.pos.y - state.losY;
  const withEvent = { ...state, events: [...state.events, { type: 'sack' as const, rusherId: rusher.id, qbId: qb.id, timeMs: state.timeMs, yards }] };
  return endPlay(withEvent, 'sack', 'sack', config, { yards, winnerId: rusher.id, ballPos: qb.pos });
}
