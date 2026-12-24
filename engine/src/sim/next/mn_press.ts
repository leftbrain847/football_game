/**
 * Press and trail (lane MN; config/next/mn_press.ts). Pure; every roll is a side draw. Nothing here runs unless
 * `next.mn` and its `press` part are on.
 */
import type { ResolvedConfig } from '../../config/game';
import { techniquesOf } from '../../config/defense';
import type { MnPressConfig } from '../../config/next/mn_press';
import { distance, length, type Vec } from '../../math/vec';
import { massUnits } from '../body';
import { contactYds } from '../collide';
import { sideDraw } from '../learning';
import { observedAt } from '../observe';
import { pursuitPoint } from '../pursuit';
import { ratingDelta } from '../ratings';
import { diskOf, isActiveDefender, isReceiver, type Assignment, type PlayState, type Stone } from '../state';

/** One man-coverage pairing, fixed on the first live tick. */
export interface MnPairing {
  targetId: string;
  /** Which side of his man he plays: +1 toward the right sideline, −1 toward the left. */
  side: 1 | -1;
  /** Lined up in his face at the snap: the fight is still to come (`ready`), or how it went. Absent: he played off. */
  press?: 'ready' | PressOutcome;
  /** The receiver is held until this time, ms (cleared once he goes). */
  heldUntilMs?: number;
}
/** How the fight at the line went: the defender's clean jam, a draw, or the receiver slipped it. */
export type PressOutcome = 'jammed' | 'draw' | 'beaten' | 'none';

/** What the lane keeps on the state while it is on. */
export interface MnState {
  /** By defender id. */
  man: Record<string, MnPairing>;
}

export const pressOn = (config: ResolvedConfig): boolean => config.next.mn.enabled && config.next.mn.press.enabled;

const hold = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/**
 * The side a man defender takes on a receiver standing at `x`: inside, except with a free safety in the middle (Cover 1)
 * on a slot, whom he plays from outside and funnels to the help. (The widest man on a side has the sideline for help.)
 */
export function leverageSide(id: string, x: number, state: Pick<PlayState, 'spotX' | 'disks'>, config: ResolvedConfig, coverage = config.defense.coverage): 1 | -1 {
  const left = x < state.spotX, inside = left ? 1 : -1;
  if (techniquesOf(config, coverage).shell !== 'cover1') return inside;
  const slot = state.disks.some((o) => o.id !== id && isReceiver(o) && o.role !== 'RB' && (left ? o.pos.x < x : o.pos.x > x));
  return slot ? (inside === 1 ? -1 : 1) : inside;
}

/** Whether this receiver is one to press: split from the ball and on (or just off) the line. */
function pressable(r: Stone, at: Vec, state: PlayState, P: MnPressConfig): boolean {
  return isReceiver(r) && r.role !== 'RB' && Math.abs(at.x - state.spotX) >= P.split.minYds && state.losY - at.y <= P.split.offLineYds;
}

/** The chance this defender presses this receiver on `auto`. */
export function pressChance(d: Stone, r: Stone, state: PlayState, config: ResolvedConfig, at: Vec = r.pos): number {
  const O = config.next.mn.press.odds, toGo = Math.min(state.situation.distance, state.situation.yardsToGoal);
  const faster = Math.max(0, ratingDelta(r, 'speed', config.ratings) - ratingDelta(d, 'speed', config.ratings));
  const c = O.base + (toGo <= O.shortYds ? O.short : 0) - (toGo >= O.longYds ? O.long : 0) + O.perCoverage * ratingDelta(d, 'coverage', config.ratings) - O.perSpeed * faster - (state.losY - at.y > O.offLineYds ? O.offLine : 0);
  return hold(c, O.min, O.max);
}

/** Does he press (before the snap)? The same answer every tick: the draw is mixed from the play's seed and his id. */
export function presses(d: Stone, r: Stone, at: Vec, state: PlayState, config: ResolvedConfig): boolean {
  const P = config.next.mn.press;
  if (P.call === 'off' || (d.role !== 'CB' && d.role !== 'S') || !pressable(r, at, state, P)) return false;
  return P.call === 'press' || sideDraw(state.rng, `${d.id}|press`, 'release') < pressChance(d, r, state, config, at);
}

/**
 * Where a presser stands before the snap on the coverage shown: head up on his man, on the line; null = the usual spot
 * (he plays off, his man isn't split, or a coach gave him a spot: `formation.defenseSpots`). Head up, not shaded: a
 * corner standing inside his man before the snap opened the edge to every run. He takes his leverage at the snap of a pass.
 */
export function manAlign(d: Stone, a: Assignment | undefined, at: Vec | undefined, state: PlayState, config: ResolvedConfig): Vec | null {
  if (!a || a.type !== 'man' || !at || !config.defense.realign.enabled || config.formation.defenseSpots?.[Number(d.id.slice(1))]) return null;
  const r = diskOf(state.disks, a.targetId);
  return r && presses(d, r, at, state, config) ? { x: at.x, y: Math.min(d.home.y, state.losY + config.next.mn.press.depthYds) } : null;
}

/** The defense as it lines up on tick 0, so nobody has to walk there: the pressers at `manAlign` on the coverage shown. */
export function lineUpMan(state: PlayState, config: ResolvedConfig, assignments: Record<string, Assignment>): PlayState {
  if (!pressOn(config)) return state;
  return {
    ...state,
    disks: state.disks.map((d): Stone => {
      const a = d.side === 'defense' ? assignments[d.id] : undefined;
      const to = a?.type === 'man' ? manAlign(d, a, diskOf(state.disks, a.targetId)?.pos, state, config) : null;
      // His `home` stays the call's own spot: a zone behind a man look, and a man he no longer presses after motion, start from it.
      return to ? { ...d, pos: to } : d;
    }),
  };
}

/** The pairings on the first live tick the assignments are known: each one's leverage side, and whether he is up in his man's face. */
function pairUp(state: PlayState, assignments: Record<string, Assignment>, config: ResolvedConfig): MnState {
  const P = config.next.mn.press;
  const man: Record<string, MnPairing> = {};
  for (const d of state.disks) {
    const a = assignments[d.id];
    if (!isActiveDefender(d) || a?.type !== 'man') continue;
    const r = diskOf(state.disks, a.targetId);
    if (!r || !isReceiver(r)) continue;
    const ready = r.role !== 'RB' && r.path?.kind === 'route' && Math.abs(r.pos.x - state.spotX) >= P.split.minYds && d.pos.y - state.losY <= P.reach.depthYds && Math.abs(d.pos.x - r.pos.x) <= P.reach.acrossYds;
    man[d.id] = { targetId: r.id, side: leverageSide(r.id, r.pos.x, state, config), ...(ready ? { press: 'ready' as const } : {}) };
  }
  return { man };
}

/** How much further apart than two ordinary men these two meet, by their size (never less than an ordinary pair). */
const reachOver = (d: Stone, r: Stone, config: ResolvedConfig): number => (d.body || r.body ? Math.max(0, contactYds(d, r, config) - contactYds({ role: d.role }, { role: r.role }, config)) : 0);

/** The odds of the fight: a clean jam, and the receiver slipping it (the rest is a draw). */
export function fightOdds(d: Stone, r: Stone, config: ResolvedConfig): { jam: number; beat: number } {
  const F = config.next.mn.press.fight, R = config.ratings;
  const skill =
    F.perCoverage * ratingDelta(d, 'coverage', R) + F.perStrength * (ratingDelta(d, 'strength', R) - ratingDelta(r, 'strength', R)) - F.perRouteRunning * ratingDelta(r, 'routeRunning', R) - F.perAgility * ratingDelta(r, 'agility', R);
  const heavier = F.perSizeUnit * (massUnits(d, config) - massUnits(r, config));
  const edge = skill + hold(heavier, -F.maxSize, F.maxSize);
  const jam = hold(F.jam + edge, 0.03, 0.94);
  return { jam, beat: Math.min(1 - jam, hold(F.beat - edge, 0.03, 0.94)) };
}

/**
 * Each live tick of a pass: pair up on the first one, let a held receiver go when his time is up (whatever has become of
 * the ball), and while the passer has it settle each press the moment they meet (a hold goes into the receiver's own path, so the passer's
 * read of his route stays exact).
 */
export function pressTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (!pressOn(config) || state.call.type !== 'pass') return state;
  if (!state.mn) return state.defense.assignments && !state.yac ? { ...state, mn: pairUp(state, state.defense.assignments, config) } : state;
  const P = config.next.mn.press, now = state.timeMs, sinceSnap = now - (state.snapTimeMs ?? now);
  let { disks, events } = state;
  let man = state.mn.man;
  for (const [id, m] of Object.entries(state.mn.man)) {
    if (m.press === undefined || (m.press !== 'ready' && m.heldUntilMs === undefined)) continue;
    const r = diskOf(disks, m.targetId), d = diskOf(disks, id);
    if (!r || !d) continue;
    if (m.press !== 'ready') {
      if (now < m.heldUntilMs!) continue;
      const { heldUntilMs: _, ...done } = m;
      man = { ...man, [id]: done };
      // The hold ends here, not in the release's own tick: he isn't selling a stutter, so nobody bites on it.
      if (r.path) {
        const { holdUntilMs: __, ...path } = r.path;
        disks = disks.map((x) => (x.id === r.id ? { ...x, path } : x));
      }
      continue;
    }
    // Too late, too deep, the ball is out, or a teammate has already jammed him: no fight.
    if (r.path?.jam || state.yac || state.ball.status !== 'held' || sinceSnap > P.windowMs || r.pos.y - state.losY > P.maxDepthYds) {
      man = { ...man, [id]: { ...m, press: 'none' } };
      continue;
    }
    // Not yet: a person is steering this defender (let go, he fights), or the receiver is still selling a stutter.
    if (id === state.human?.id && (state.human.steer.x !== 0 || state.human.steer.y !== 0)) continue;
    if (!r.path || r.path.holdUntilMs !== undefined || distance(r.pos, d.pos) > P.contactYds + reachOver(d, r, config)) continue;
    const odds = fightOdds(d, r, config);
    const u = sideDraw(state.rng, `${id}>${r.id}|jam`, 'release');
    const press: PressOutcome = u < odds.jam ? 'jammed' : u < odds.jam + odds.beat ? 'beaten' : 'draw';
    events = [...events, { type: 'press', defenderId: id, receiverId: r.id, outcome: press, timeMs: now }];
    if (press === 'beaten') {
      disks = disks.map((x) => (x.id === id ? { ...x, stunUntilMs: now + P.beaten.stumbleMs } : x));
      man = { ...man, [id]: { ...m, press } };
      continue;
    }
    const cost = press === 'jammed' ? P.jammed : P.draw, until = now + cost.holdMs;
    disks = disks.map((x) => (x.id === r.id && x.path ? { ...x, vel: { x: x.vel.x * cost.keep, y: x.vel.y * cost.keep }, path: { ...x.path, startMs: x.path.startMs + cost.holdMs, holdUntilMs: until, jam: { untilMs: until + cost.offMs, accel: cost.offAccel } } } : x));
    man = { ...man, [id]: { ...m, press, heldUntilMs: until } };
  }
  return man === state.mn.man ? state : { ...state, disks, events, mn: { ...state.mn, man } };
}

/** Did he press (his fight to come, or settled)? A man playing off covers as he always has. */
const pressed = (m: MnPairing): boolean => m.press !== undefined && m.press !== 'none';

/** Is he riding his man's hip (level with him or past him) rather than keeping a cushion on top? `p`: where he reckons his man is. */
const trailing = (d: Stone, p: Vec): boolean => p.y >= d.pos.y;

/** How a man defender covers: the spot to keep and the velocity to match (`coverageDefense`'s `track`), or null for the usual rule (he didn't press). `usual` is the usual spot's depth. */
export function manSpot(d: Stone, seenAt: Vec, seenVel: Vec, usual: number, speed: number, state: PlayState, config: ResolvedConfig): { spot: Vec; vel: Vec } | null {
  const m = state.mn?.man[d.id];
  if (!m || !pressed(m) || !pressOn(config)) return null;
  const P = config.next.mn.press, T = P.trail;
  let p = seenAt, vel = seenVel;
  // In phase (he won or drew at the line and is still on him): he feels a break through his hands and hips, sooner than a man playing off sees it.
  if (m.press === 'jammed' || m.press === 'draw') {
    const then = observedAt(state, T.feelMs), r = then.offense.find((o) => o.id === m.targetId), t = (state.timeMs - then.timeMs) / 1000;
    if (r) {
      const at = { x: r.pos.x + r.vel.x * t, y: r.pos.y + r.vel.y * t };
      if (distance(d.pos, at) <= T.feelYds) {
        // He drives with him: matches the speed his man is getting up to, not the one he has.
        const v = length(r.vel), drive = v >= T.driveFrom ? Math.max(v, Math.min(speed, v * T.drive)) / v : 1;
        p = at;
        vel = { x: r.vel.x * drive, y: r.vel.y * drive };
      }
    }
  }
  // Up in his face, before they meet: he gives no ground, square to his man.
  if (m.press === 'ready' && p.y < d.pos.y) return { spot: { x: p.x + m.side * P.leverageYds, y: Math.min(d.pos.y, state.losY + P.depthYds) }, vel: { x: vel.x, y: 0 } };
  if (!trailing(d, p)) return { spot: { x: p.x + m.side * T.hipYds, y: usual }, vel };
  const hip = { x: p.x + m.side * T.hipYds, y: p.y - T.behindYds };
  // Lost him: take the angle to where they meet.
  return { spot: distance(d.pos, hip) > T.lostYds ? pursuitPoint(d.pos, hip, vel, speed, config) : hip, vel };
}

/** Does this presser hold his ground against his man's body (he won or drew at the line, and it is still within the legal depth)? Else a receiver on his route has the right of way. */
export function wallsOff(d: Stone, r: Stone, state: PlayState, config: ResolvedConfig): boolean {
  const m = state.mn?.man[d.id];
  return pressOn(config) && m?.targetId === r.id && (m.press === 'jammed' || m.press === 'draw') && r.pos.y - state.losY <= config.next.mn.press.wallYds;
}

/** How late he sees a throw: a man on a hip has his back to it. */
export function trailReactMs(d: Stone, usual: number, state: PlayState, config: ResolvedConfig): number {
  const m = state.mn?.man[d.id];
  if (!m || !pressed(m) || !pressOn(config)) return usual;
  const r = diskOf(state.disks, m.targetId);
  return r && trailing(d, r.pos) ? Math.max(usual, config.next.mn.press.trail.ballReactMs) : usual;
}
