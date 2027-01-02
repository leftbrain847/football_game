/**
 * Blitz pickup (`config.next.ol.pickup`): the line counts its rushers at the snap, so a defender who comes later (one a person
 * steers at the passer, above all) used to run in untouched. Here a spare lineman, else a back in the backfield, sees
 * him coming and takes him. No rolls. Off, none of it runs. Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import type { Vec } from '../../math/vec';
import * as det from '../../math/det';
import { contactYds } from '../collide';
import { diskParams } from '../diskParams';
import { ratingDelta } from '../ratings';
import { compareIds, diskOf, type LineState, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { nobodyHas, pocketOn } from './ol_pocket';

export const pickupOn = (state: PlayState, config: ResolvedConfig): boolean => config.next.ol.pickup.enabled && state.call.type === 'pass' && pocketOn(state, config);

/** How fast he is closing on the passer (yd/s; less than 0: going away). */
function closingOn(d: Stone, passer: Stone): number {
  const dx = passer.pos.x - d.pos.x, dy = passer.pos.y - d.pos.y, len = det.hypot(dx, dy);
  return len > 0 ? (d.vel.x * dx + d.vel.y * dy) / len : 0;
}

/** A defender off the line's count who is coming at the passer now. */
function isComing(d: Stone, passer: Stone, state: PlayState, config: ResolvedConfig): boolean {
  const C = config.next.ol.pickup;
  if (d.side !== 'defense') return false;
  const closing = closingOn(d, passer);
  // Heading at him, not only nearer him (a corner breaking on a short route comes back too).
  return closing >= C.closingYdsPerS && closing >= C.straightCos * det.hypot(d.vel.x, d.vel.y) && d.pos.y - state.losY <= closing * C.watchS;
}

/** How far `p` is from the way from `a` to `b` (yd). */
function offWay(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return det.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Who can take him: a spare lineman (free, or the second man of a double team), else a back who may; the nearest to his way in. */
function takerOf(d: Stone, passer: Stone, line: LineState, state: PlayState, config: ResolvedConfig): Stone | null {
  const C = config.next.ol.pickup;
  const busy = new Set<string>();
  // The second man of a double team comes off it; a man alone on his block stays.
  for (const e of line.engagements) if (e.blockerIds[0]) busy.add(e.blockerIds[0]);
  for (const c of Object.values(line.coming ?? {})) if (c.by) busy.add(c.by);
  // A man a mind drives blocks whom he decides to.
  if (state.minds) for (const id of Object.keys(state.minds)) busy.add(id);
  const best = (men: Stone[]): Stone | null => men.reduce<Stone | null>((b, m) => {
    const x = offWay(m.pos, d.pos, passer.pos);
    const y = b ? offWay(b.pos, d.pos, passer.pos) : Number.POSITIVE_INFINITY;
    return x < y || (x === y && b && compareIds(m.id, b.id) < 0) ? m : b;
  }, null);
  const near = (m: Stone): boolean => offWay(m.pos, d.pos, passer.pos) <= C.reachYds;
  const line5 = Object.entries(line.assignments).filter(([id, r]) => r === null && !busy.has(id)).map(([id]) => diskOf(state.disks, id)).filter((m): m is Stone => !!m && near(m));
  const spare = best(line5);
  if (spare) return spare;
  return best(state.disks.filter((m) => m.side === 'offense' && (C.backRoles as string[]).includes(m.role) && line.assignments[m.id] === undefined && !busy.has(m.id) && !line.chips?.[m.id] && m.pos.y < state.losY && near(m) && cutOff(m, d, passer.pos, config, true).inTime));
}

/** One tick: who is coming, and who has seen him by now. */
export function pickupTick(state: PlayState, passer: Stone, config: ResolvedConfig): PlayState {
  const line = state.line;
  if (!line || !pickupOn(state, config)) return state;
  const C = config.next.ol.pickup;
  let coming = line.coming, engagements = line.engagements, rushers = line.rushers;
  const set = (id: string, v: NonNullable<LineState['coming']>[string] | null): void => {
    const next = { ...coming };
    if (v) next[id] = v;
    else delete next[id];
    coming = next;
  };
  let disks = state.disks;
  // The first look after the snap counts who nobody has.
  const first = state.timeMs - (state.snapTimeMs ?? state.timeMs) <= config.sim.tickMs;
  // Several to choose from: the one nearest the passer first.
  const men = state.disks.filter((d) => d.side === 'defense');
  if (line.rushers.length > Object.keys(line.assignments).length + 1) men.sort((a, b) => det.hypot(a.pos.x - passer.pos.x, a.pos.y - passer.pos.y) - det.hypot(b.pos.x - passer.pos.x, b.pos.y - passer.pos.y) || compareIds(a.id, b.id));
  for (const d of men) {
    const now = coming?.[d.id];
    // In the count at the snap and someone has him: the line's job. (`joinRush` adds a man later: he stays on this list.)
    const counted = !now && line.rushers.includes(d.id);
    // A blitz that comes late (`next.ol.rush`) isn't counted: the line has to see him first, by that plan's own rule.
    if (counted && line.plan?.late[d.id]) continue;
    if (counted && (!nobodyHas(d, line) || !first)) continue;
    const blocked = line.engagements.some((e) => e.rusherId === d.id);
    if (!blocked && !counted && !(now?.counted ? closingOn(d, passer) >= 0 : isComing(d, passer, state, config))) {
      // He has pulled out: nobody chases him (a moment's wobble, or a man past the line, doesn't count).
      if (!now || (now.by && (d.pos.y < state.losY || state.timeMs - now.lastMs < C.graceMs))) continue;
      const back = now.by !== null && line.assignments[now.by] === undefined ? now.by : null;
      if (back) disks = disks.map((m) => (m.id === back && m.path ? { ...m, path: { ...m.path, startMs: m.path.startMs + state.timeMs - (now.byMs ?? state.timeMs) } } : m));
      set(d.id, null);
      // Off the count: a block had put him on it, or he was called to come and has turned back.
      if (rushers.includes(d.id)) rushers = rushers.filter((id) => id !== d.id);
      continue;
    }
    if (!now) {
      set(d.id, { sinceMs: state.timeMs, lastMs: state.timeMs, by: null, ...(counted ? { counted: true as const } : {}) });
      continue;
    }
    if (now.by) {
      set(d.id, { ...now, lastMs: state.timeMs });
      continue;
    }
    const taker = takerOf(d, passer, { ...line, ...(coming ? { coming } : {}) }, state, config);
    if (taker && !state.minds?.[taker.id] && state.timeMs - now.sinceMs >= (now.counted ? 0 : C.seeMs) - C.perAwarenessMs * ratingDelta(taker, 'awareness', config.ratings)) {
      set(d.id, { ...now, lastMs: state.timeMs, by: taker.id, byMs: state.timeMs });
      engagements = engagements.map((e) => {
        if (!e.blockerIds.includes(taker.id)) return e;
        const { side: _s, lean: _l, ...alone } = e;
        return { ...alone, blockerIds: e.blockerIds.filter((id) => id !== taker.id) };
      });
    }
  }
  if (coming === line.coming) return state;
  const { coming: _, ...rest } = line;
  return { ...state, disks, line: { ...rest, rushers, engagements, ...(coming && Object.keys(coming).length ? { coming } : {}) } };
}

/** The man this blocker has picked up, while he can still be blocked. */
export function pickedUpBy(blockerId: string, line: LineState, disks: readonly Stone[], now: number): Stone | null {
  if (!line.coming) return null;
  for (const [id, c] of Object.entries(line.coming)) {
    if (c.by === blockerId && (line.freeUntil[id] ?? Number.NEGATIVE_INFINITY) <= now) return diskOf(disks, id) ?? null;
  }
  return null;
}

/** Where he can cut the man off: the first spot on the man's way to the passer he gets to in time, no nearer the passer than `guardYds`. */
function cutOff(b: Stone, r: Stone, at: Vec, config: ResolvedConfig, sure = false): { point: Vec; inTime: boolean } {
  const C = config.next.ol.pickup;
  const dx = at.x - r.pos.x, dy = at.y - r.pos.y, d = det.hypot(dx, dy) || 1;
  const pace = Math.max(det.hypot(r.vel.x, r.vel.y), C.closingYdsPerS);
  // `sure`: against the man still getting up to his top speed, not the speed he has now.
  const his = diskParams(config, r), top = Math.max(pace, his.maxSpeed * config.defense.speedMultiplier);
  const v0 = Math.max(0, (r.vel.x * dx + r.vel.y * dy) / d), up = (top * top - v0 * v0) / (2 * his.accel);
  const arrives = (yds: number): number => {
    if (!sure) return yds / pace;
    return yds <= up ? (Math.sqrt(v0 * v0 + 2 * his.accel * yds) - v0) / his.accel : (top - v0) / his.accel + (yds - up) / top;
  };
  const last = Math.max(0, d - C.guardYds);
  // From a standing start: up to his speed, then at it.
  const { maxSpeed, accel } = diskParams(config, b);
  const run = (maxSpeed * maxSpeed) / (2 * accel);
  const reach = contactYds(b, r, config) * C.armShare;
  const time = (yds: number): number => (yds <= run ? Math.sqrt((2 * Math.max(0, yds)) / accel) : maxSpeed / accel + (yds - run) / maxSpeed);
  for (let go = Math.min(C.stepYds, last); go < last; go += C.stepYds) {
    const x = r.pos.x + (dx / d) * go, y = r.pos.y + (dy / d) * go;
    const bx = x - b.pos.x, by = y - b.pos.y, far = det.hypot(bx, by);
    // Running the other way, he stops first and has that ground to make up.
    const away = far > 0 ? Math.max(0, -(b.vel.x * bx + b.vel.y * by) / far) : 0;
    if (away / accel + time(far + (away * away) / (2 * accel) - reach) <= arrives(go)) return { point: { x, y }, inTime: true };
  }
  return { point: { x: r.pos.x + (dx / d) * last, y: r.pos.y + (dy / d) * last }, inTime: false };
}

/** Each pickup blocker still on his way: to where he can cut his man off. */
export function pickupCommands(state: PlayState, passer: Stone, config: ResolvedConfig): Record<string, SteerCommand> {
  const out: Record<string, SteerCommand> = {};
  const line = state.line;
  if (!line?.coming) return out;
  for (const c of Object.values(line.coming)) {
    if (!c.by || line.engagements.some((e) => e.blockerIds.includes(c.by!))) continue;
    const b = diskOf(state.disks, c.by), r = pickedUpBy(c.by, line, state.disks, state.timeMs);
    if (!b || !r) continue;
    const speed = diskParams(config, b).maxSpeed;
    out[b.id] = { type: 'seek', point: cutOff(b, r, passer.pos, config).point, speed, arrive: true, plant: true };
  }
  return out;
}
