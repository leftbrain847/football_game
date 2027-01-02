import { DEFAULT_BODY } from '../config/body';
import type { ResolvedConfig } from '../config/game';
import { MINDS } from '../config/minds';
import type { Vec } from '../math/vec';
import { weightOf } from './body';
import { diskParams } from './diskParams';
import { fieldLength, goalLineY } from './field';
import { skinnyBody } from './next/bc_reach';
import { wallsOff } from './next/mn_press';
import { isReceiver, type Engagement, type PlayState, type Stone } from './state';
import { sizedRadius, sizesOn, type SizeConfig } from './next/bz_size';

/**
 * Bodies in space (`body.collision`, J 2026-12-06): every player is a circle the size of his body, and no two overlap.
 * `separate` runs once a live tick, after everyone has moved and the trenches have placed their blocks: overlapping
 * pairs are pushed apart along the line between them, each by the other's share of their inertia (weight, speed, a
 * block's anchor). Fixed order, fixed passes, + − × ÷ and `Math.sqrt` only: deterministic.
 */

/** His body radius (yd): his role's, moved by his weight against his role's neutral, clamped. */
export function bodyRadius(p: Pick<Stone, 'role' | 'body'>, config: SizeConfig): number {
  const C = config.body.collision;
  const base = C.radiusYds[p.role];
  if (!p.body) return base;
  // Past any real size (`next.bz`, off by default).
  const sized = sizesOn(config) ? sizedRadius(p, config, (b) => bodyRadius({ role: p.role, body: b }, { body: config.body })) : null;
  if (sized !== null) return sized;
  const r = base + C.perLbYds * (p.body.weightLb - config.body.neutral[p.role].weightLb);
  return r < C.minRadiusYds ? C.minRadiusYds : r > C.maxRadiusYds ? C.maxRadiusYds : r;
}

/** Bodies on: the collision model is on. */
export const bodiesOn = (config: Pick<ResolvedConfig, 'body'>): boolean => config.body.collision.enabled;

/** The room he takes up (yd): his body with bodies on, else his disk. */
export const sizeOf = (config: ResolvedConfig, d: Stone): number => (bodiesOn(config) ? bodyRadius(d, config) : diskParams(config, d).radiusYds);

/** Two bodies touching, center to center (yd). */
export const contactYds = (a: Pick<Stone, 'role' | 'body'>, b: Pick<Stone, 'role' | 'body'>, config: SizeConfig): number => bodyRadius(a, config) + bodyRadius(b, config);

/** Whether the pair can bump (`collision.offenseTeammates`, `defenseTeammates`; never the passer with a teammate). */
function bumps(a: Stone, b: Stone, carrying: boolean, config: ResolvedConfig): boolean {
  if (a.side !== b.side) return true;
  const C = config.body.collision;
  if (a.side === 'defense') return C.defenseTeammates;
  return C.offenseTeammates && carrying && a.role !== 'QB' && b.role !== 'QB';
}

/** One body in the step: where he is and how hard he is to move. */
interface Body { x: number; y: number; r: number; w: number; route: boolean }

/**
 * Whether defender `d` gives way to the receiver `r` on his route (`collision.receiverRight`): only the man covering
 * him (man on him, or a zone defender, one not rushing); rushers and blitzers never.
 */
function covers(d: Stone, r: Stone, state: PlayState, config: ResolvedConfig): boolean {
  if (d.side !== 'defense') return false;
  if (state.line?.rushers.includes(d.id)) return false;
  const a = state.defense.assignments?.[d.id];
  if (!a) return false;
  // A presser who won or drew at the line stands in his way (`next.mn.press`).
  if (state.mn && wallsOff(d, r, state, config)) return false;
  return a.type === 'zone' || a.targetId === r.id;
}

/** Inertia's pound: at `body.lbPerUnit`'s standard a pound is a pound; a larger one (weight counts less) evens men out. */
const INERTIA_REF_LB = 220;

/**
 * Push overlapping bodies apart. Engaged blocks move with their men (their contact point follows), so the trenches'
 * next placement starts from where the bodies really are.
 */
export function separate(state: PlayState, config: ResolvedConfig): PlayState {
  const C = config.body.collision;
  if (!C.enabled || state.phase !== 'live') return state;
  const disks = state.disks;
  const n = disks.length;
  const engagements = state.line?.engagements ?? [];
  const engaged = new Set<string>();
  for (const e of engagements) {
    engaged.add(e.rusherId);
    for (const b of e.blockerIds) engaged.add(b);
  }
  // Before a throw or a catch, a receiver on his route has the right of way over a man covering him.
  const coverage = C.receiverRight && !state.yac && state.ball.status === 'held' && state.call.type === 'pass';
  const carrying = !!state.yac;
  const skinnies = config.next.bc.enabled;
  const bodies: Body[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const d = disks[i]!;
    bodies[i] = { x: d.pos.x, y: d.pos.y, r: skinnies ? bodyRadius(d, config) * skinnyBody(state, d.id, config) : bodyRadius(d, config), w: -1, route: coverage && d.side === 'offense' && (d.path?.kind === 'route' || (d.drive !== undefined && isReceiver(d) && d.pos.y > state.losY + MINDS.pressYds)) };
  }
  // Inertia, worked out only for men in an overlap.
  const inertia = (i: number): number => {
    const b = bodies[i]!;
    if (b.w < 0) {
      const d = disks[i]!;
      const speed = Math.sqrt(d.vel.x * d.vel.x + d.vel.y * d.vel.y);
      // His weight as `body.lbPerUnit` counts it (the sandbox's "weight matters" 0× makes every man the same).
      const lb = INERTIA_REF_LB + (weightOf(d, config) - INERTIA_REF_LB) * (DEFAULT_BODY.lbPerUnit / config.body.lbPerUnit);
      b.w = (lb > 1 ? lb : 1) * (1 + C.momentumPerMps * speed) * (engaged.has(d.id) || d.block ? C.engagedFactor : 1);
    }
    return b.w;
  };
  let moved = false;
  for (let it = 0; it < C.iterations; it++) {
    let any = false;
    for (let i = 0; i < n; i++) {
      const a = bodies[i]!;
      for (let j = i + 1; j < n; j++) {
        const b = bodies[j]!;
        const reach = a.r + b.r;
        const dx = b.x - a.x, dy = b.y - a.y;
        if (dx > reach || dx < -reach || dy > reach || dy < -reach) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= reach * reach) continue;
        const da = disks[i]!, db = disks[j]!;
        if (!bumps(da, db, carrying, config)) continue;
        const d = Math.sqrt(d2);
        const over = reach - d;
        if (over <= C.slopYds) continue;
        // On top of each other: apart across the field, the first in order to the left.
        const nx = d > 1e-9 ? dx / d : 1, ny = d > 1e-9 ? dy / d : 0;
        // Shares: a covering man gives way to a receiver on his route; else by inertia.
        let sa: number;
        if (b.route && covers(da, db, state, config)) sa = 1;
        else if (a.route && covers(db, da, state, config)) sa = 0;
        else {
          const wa = inertia(i), wb = inertia(j);
          sa = wb / (wa + wb);
        }
        const sb = 1 - sa;
        a.x -= nx * over * sa;
        a.y -= ny * over * sa;
        b.x += nx * over * sb;
        b.y += ny * over * sb;
        any = moved = true;
      }
    }
    if (!any) break;
  }
  if (!moved) return state;
  // The field's rules hold after a push: nobody is pushed off the field, an offense man past the line isn't pushed back
  // behind it, and the ball carrier is never pushed out of bounds or over the goal line (only his own legs do that).
  const W = config.sport.field.widthYds, L = fieldLength(config.sport), goal = goalLineY(config.sport);
  const carrierId = state.ball.status === 'held' ? state.ball.carrierId : null;
  const oneWay = config.sport.los.oneWayAfterSnap;
  for (let i = 0; i < n; i++) {
    const b = bodies[i]!, d = disks[i]!;
    if (b.x === d.pos.x && b.y === d.pos.y) continue;
    const r = sizeOf(config, d);
    if (d.id === carrierId) {
      if (outOfBounds(b.x, r, W) && !outOfBounds(d.pos.x, r, W)) b.x = d.pos.x;
      if (b.y >= goal && d.pos.y < goal) b.y = d.pos.y;
    }
    b.x = b.x < r ? (d.pos.x < r ? d.pos.x : r) : b.x > W - r ? (d.pos.x > W - r ? d.pos.x : W - r) : b.x;
    b.y = b.y < r ? (d.pos.y < r ? d.pos.y : r) : b.y > L - r ? (d.pos.y > L - r ? d.pos.y : L - r) : b.y;
    if (oneWay && d.side === 'offense' && d.crossedLos && b.y < state.losY && d.pos.y >= state.losY) b.y = state.losY;
  }
  const next = disks.map((d, i): Stone => {
    const b = bodies[i]!;
    return b.x === d.pos.x && b.y === d.pos.y ? d : { ...d, pos: { x: b.x, y: b.y } };
  });
  return { ...state, disks: next, ...(state.line && engagements.length > 0 ? { line: { ...state.line, engagements: followContacts(engagements, disks, next) } } : {}) };
}

/** The sideline rule as the after-the-catch tick reads it (`yac.sidelineEndsPlay`): his center within his size + a hair of it. */
const EDGE_EPS_YDS = 1e-6;
const outOfBounds = (x: number, r: number, W: number): boolean => x <= r + EDGE_EPS_YDS || x >= W - r - EDGE_EPS_YDS;

/** Each block's contact point moves by the mean of its men's pushes. */
function followContacts(engagements: readonly Engagement[], before: readonly Stone[], after: readonly Stone[]): Engagement[] {
  const shift = new Map<string, Vec>();
  for (let i = 0; i < before.length; i++) {
    const a = before[i]!, b = after[i]!;
    if (a !== b) shift.set(a.id, { x: b.pos.x - a.pos.x, y: b.pos.y - a.pos.y });
  }
  return engagements.map((e) => {
    const ids = [e.rusherId, ...e.blockerIds];
    let sx = 0, sy = 0, k = 0;
    for (const id of ids) {
      const s = shift.get(id);
      if (s) {
        sx += s.x;
        sy += s.y;
      }
      k++;
    }
    return sx === 0 && sy === 0 ? e : { ...e, contact: { x: e.contact.x + sx / k, y: e.contact.y + sy / k } };
  });
}

/**
 * Bodies in his way (`body.collision.avoid`): every other body within `lookaheadYds` ahead along his line to the aim,
 * whose center is inside both radii + `clearYds` of that line, pushes the aim aside, to the side it is not on (dead
 * on: toward the side with more room to its sideline, level: his right), more the nearer and the more square it is.
 * The bent aim stays `yac.carrier.sidelineBufferYds` inside the sidelines (or where the aim already was).
 * `inWay` picks the bodies that count: for a carrier (the default) free defenders closing on him are left to the tackle
 * and his moves; a blocker on his way to his man goes round everyone else (`lineCommands`).
 */
export function aroundBodies(c: Stone, aim: Vec, state: PlayState, config: ResolvedConfig, inWay: (d: Stone) => boolean = (d) => carrierObstacle(state, d)): Vec {
  const C = config.body.collision;
  if (!C.enabled || C.avoid.weight <= 0) return aim;
  const A = C.avoid;
  const ax = aim.x - c.pos.x, ay = aim.y - c.pos.y;
  const len = Math.sqrt(ax * ax + ay * ay);
  if (len === 0) return aim;
  const hx = ax / len, hy = ay / len;
  const rc = bodyRadius(c, config);
  // A body dead on: + turns him left (his left is (−hy, hx)), toward the side with more room to its sideline; level: right.
  const W0 = config.sport.field.widthYds;
  const leftRoom = -hy > 0 ? W0 - c.pos.x : -hy < 0 ? c.pos.x : 0, rightRoom = -hy > 0 ? c.pos.x : -hy < 0 ? W0 - c.pos.x : 0;
  const deadOn = leftRoom > rightRoom ? 1 : -1;
  let side = 0;
  for (const d of state.disks) {
    if (d.id === c.id) continue;
    if (!inWay(d)) continue;
    const ox = d.pos.x - c.pos.x, oy = d.pos.y - c.pos.y;
    const along = ox * hx + oy * hy;
    if (along <= 0 || along > A.lookaheadYds) continue;
    const across = ox * -hy + oy * hx; // + : to his left of the line
    const clear = rc + bodyRadius(d, config) + A.clearYds;
    if (across >= clear || across <= -clear) continue;
    const push = (1 - along / A.lookaheadYds) * (1 - (across < 0 ? -across : across) / clear);
    side += across > 0 ? -push : across < 0 ? push : deadOn * push;
  }
  if (side === 0) return aim;
  const s = side * A.weight;
  // Turn the aim across his line by `s` (in units of the aim's length), held inside the sideline buffer.
  const W = config.sport.field.widthYds, buf = config.yac.carrier.sidelineBufferYds;
  const lo = aim.x < buf ? aim.x : buf, hi = aim.x > W - buf ? aim.x : W - buf;
  const x = c.pos.x + (hx + -hy * s) * len;
  return { x: x < lo ? lo : x > hi ? hi : x, y: c.pos.y + (hy + hx * s) * len };
}

/** Whether he's locked in a block in the trenches. */
const engagedIn = (state: PlayState, id: string): boolean => !!state.line?.engagements.some((e) => e.rusherId === id || e.blockerIds.includes(id));

/** For a carrier: every body but a free defender (a tackler, not an obstacle). */
const carrierObstacle = (state: PlayState, d: Stone): boolean =>
  !(d.side === 'defense' && !d.block && !engagedIn(state, d.id) && !(d.stunUntilMs !== null && d.stunUntilMs > state.timeMs));
