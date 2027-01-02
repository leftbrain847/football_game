/**
 * Passer v distance and pressure (J, 2027-01-02; docs/decisions/learned_matchups.md): one passer, one rusher, one man to
 * throw to. This file is the matchup itself: the men, the route, the spots and the clock. What each man sees and can do is
 * `mind.ts`. The receiver runs his route and the man on him follows him: neither is learning here (that is the receiver
 * v coverage drill). Nothing outside the learned mode reads any of it.
 */
import { DEFAULT_GAME_CONFIG, createPlay, nextFloat, resolveConfig, step, type Body, type DeepPartial, type LayeredConfig, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type StepInput, type Stone, type Vec } from '../../../../engine/src';
import { DEFAULT_NEXT_SETTINGS, nextLayers } from '../../next';
import type { Man, Range } from '../matchup';
import { drawSituation, type Situation } from '../situation';

export type Route = 'hitch' | 'out' | 'in' | 'go' | 'post';
export const ROUTES: readonly Route[] = ['hitch', 'out', 'in', 'go', 'post'];

export interface PressureConfig {
  /** The passer stands this deep, yards behind the line. */
  passerDepth: number;
  /** The rusher starts this far to either side of the ball, this far past the line. */
  rusherSide: Range; rusherDepth: number;
  /** A block holds the rusher this long before he is free, ms: up to `base` plus `perYd` a yard of the throw asked for. */
  held: { base: number; perYd: number };
  /** With no rusher, the clock on the passer instead, ms: from `least`, up to `base` plus `perYd` a yard. */
  clock: { least: number; base: number; perYd: number; /** Whole steps of this. */ step: number };
  /** One practice rep in this many has the clock and no rusher (how he plays 7 on 7). */
  clockEvery: number;
  /** The rep is over after this long with the ball still in his hand, ms. */
  maxHoldMs: number;
  /** The receiver's split from the ball, and the man on him: how deep, and how far inside or outside. */
  split: Range; cushion: Range; shade: Range;
  /** His route breaks this far past the line to gain, and never shorter than `leastBreak`. */
  breakPast: number; leastBreak: number;
  /** A straight or deep route is only drawn for a line at least this far off. */
  deepFrom: number;
  /** The man on the receiver goes where he will be this much later, s; he knows it this late. */
  coverLeadS: number;
  passerRatings: readonly (keyof Ratings)[]; rusherRatings: readonly (keyof Ratings)[]; receiverRatings: readonly (keyof Ratings)[]; coverRatings: readonly (keyof Ratings)[];
  rating: Range;
  passerBody: { heightIn: Range; weightLb: Range }; rusherBody: { heightIn: Range; weightLb: Range };
}
export const PRESSURE: PressureConfig = {
  passerDepth: 5, rusherSide: { lo: 0, hi: 6 }, rusherDepth: 1,
  held: { base: 1200, perYd: 90 }, clock: { least: 1000, base: 2200, perYd: 120, step: 250 }, clockEvery: 4, maxHoldMs: 6000,
  split: { lo: 6, hi: 20 }, cushion: { lo: 1, hi: 8 }, shade: { lo: -1.5, hi: 1.5 },
  breakPast: 2, leastBreak: 4, deepFrom: 10, coverLeadS: 0.1,
  passerRatings: ['throwPower', 'throwAccuracy', 'awareness', 'speed', 'acceleration', 'elusiveness'],
  rusherRatings: ['speed', 'acceleration', 'agility', 'strength', 'tackling'],
  receiverRatings: ['speed', 'acceleration', 'routeRunning', 'hands'],
  coverRatings: ['speed', 'acceleration', 'agility', 'coverage'],
  rating: { lo: 15, hi: 95 },
  passerBody: { heightIn: { lo: 69, hi: 79 }, weightLb: { lo: 185, hi: 255 } },
  rusherBody: { heightIn: { lo: 70, hi: 80 }, weightLb: { lo: 215, hi: 340 } },
};

/** The ids in a lined-up rep: the passer, the man he throws to, the rusher, the man on the receiver. */
export const IDS = { passer: 'o0', target: 'o1', rusher: 'd0', cover: 'd1' } as const;

export interface PressureRep {
  sit: Situation;
  passer: Man; rusher: Man; receiver: Man; cover: Man;
  route: Route;
  /** +1 the receiver is to the right of the ball, −1 to the left. */
  side: 1 | -1; splitYds: number; cushionYds: number; shadeYds: number;
  rusherX: number;
  /** The rusher is blocked until this long after the snap, ms; `null`: no rusher, the clock instead. */
  heldMs: number | null;
  /** The passer's clock, ms after the snap; `null`: none but `maxHoldMs`. */
  clockMs: number | null;
}
const lerp = (u: number, r: Range): number => r.lo + u * (r.hi - r.lo);

/** A rep for a seed: every man's ratings and body, the route, the spots and the pressure, each drawn on its own. `rush`: `true` always a rusher, `false` always the clock. */
export function drawPressure(seed: number, sit: Situation | null = null, rush: boolean | null = null, c: PressureConfig = PRESSURE): PressureRep {
  let rng = (seed ^ 0x3c6ef372) >>> 0;
  const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
  u();
  const at = sit ?? drawSituation(seed), far = at.distance;
  const man = (keys: readonly (keyof Ratings)[], b?: PressureConfig['passerBody']): Man => {
    const ratings: Partial<Ratings> = {};
    for (const k of keys) ratings[k] = Math.round(lerp(u(), c.rating));
    const h = u(), w = u(), body: Body = b ? { heightIn: Math.round(lerp(h, b.heightIn)), weightLb: Math.round(lerp(w, b.weightLb)) } : { heightIn: 73, weightLb: 200 };
    return { ratings, body };
  };
  const passer = man(c.passerRatings, c.passerBody), rusher = man(c.rusherRatings, c.rusherBody), receiver = man(c.receiverRatings), cover = man(c.coverRatings);
  const routes = far >= c.deepFrom ? ROUTES : ROUTES.filter((r) => r !== 'go' && r !== 'post');
  const route = routes[Math.min(routes.length - 1, Math.floor(u() * routes.length))]!;
  const side = u() < 0.5 ? -1 : 1, splitYds = lerp(u(), c.split), cushionYds = lerp(u(), c.cushion), shadeYds = lerp(u(), c.shade), rusherX = lerp(u(), c.rusherSide) * (u() < 0.5 ? -1 : 1);
  const p = u(), clocked = u() * c.clockEvery < 1, timed = rush === null ? clocked : !rush;
  const top = c.clock.base + c.clock.perYd * far;
  return {
    sit: at, passer, rusher, receiver, cover, route, side, splitYds, cushionYds, shadeYds, rusherX,
    heldMs: timed ? null : Math.round((p * (c.held.base + c.held.perYd * far)) / 50) * 50,
    clockMs: timed ? Math.round((c.clock.least + p * (top - c.clock.least)) / c.clock.step) * c.clock.step : null,
  };
}

/** The engine as games play it, with two men a side, no runs after the catch (that is the carrier's matchup), everyone driven from here. */
function layer(holdMs: number): DeepPartial<LayeredConfig> {
  return {
    formation: { offenseCount: 2, defenseCount: 2, lineCount: 0, defensePackageId: null, receiverRoles: ['WR'], defenseBands: [{ depthYds: 2, weight: 1 }] },
    qb: { policy: 'player' },
    defense: { policy: 'stand' },
    yac: { enabled: false },
    sim: { pocketTimerMs: holdMs, maxPlayDurationMs: holdMs + 2000 },
  };
}
const made = new Map<number, ResolvedConfig>();
export function pressureConfig(holdMs: number): ResolvedConfig {
  let c = made.get(holdMs);
  if (!c) made.set(holdMs, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...nextLayers(DEFAULT_NEXT_SETTINGS), layer(holdMs))));
  return c;
}
export const configOf = (r: PressureRep, c: PressureConfig = PRESSURE): ResolvedConfig => pressureConfig(r.clockMs ?? c.maxHoldMs);

/** His route, in field yards from where he stands. */
function routeOf(r: PressureRep, from: Vec, losY: number, width: number, c: PressureConfig): { way: Vec[]; end: 'stop' | 'continue' } {
  const deep = losY + Math.max(c.leastBreak, r.sit.distance + c.breakPast), s = r.side, inX = (x: number): number => Math.min(width - 2, Math.max(2, x));
  switch (r.route) {
    case 'hitch': return { way: [{ x: from.x, y: deep + 1 }, { x: from.x - s, y: deep }], end: 'stop' };
    case 'out': return { way: [{ x: from.x, y: deep }, { x: inX(from.x + 14 * s), y: deep + 0.5 }], end: 'stop' };
    case 'in': return { way: [{ x: from.x, y: deep }, { x: inX(from.x - 26 * s), y: deep + 1 }], end: 'stop' };
    case 'post': return { way: [{ x: from.x, y: deep - 6 }, { x: from.x - 10 * s, y: deep + 14 }], end: 'continue' };
    case 'go': return { way: [{ x: from.x, y: deep + 25 }], end: 'continue' };
  }
}

/** Everyone on his spot. */
export function lineUpPressure(r: PressureRep, seed: number, c: PressureConfig = PRESSURE): PlayState {
  const config = configOf(r, c), W = config.sport.field.widthYds;
  const ratings = { [IDS.passer]: r.passer.ratings, [IDS.target]: r.receiver.ratings, [IDS.rusher]: r.rusher.ratings, [IDS.cover]: r.cover.ratings };
  const bodies = { [IDS.passer]: r.passer.body, [IDS.target]: r.receiver.body, [IDS.rusher]: r.rusher.body, [IDS.cover]: r.cover.body };
  const setup: PlaySetup = { ...r.sit, seed: seed >>> 0, ratings, bodies };
  const s = createPlay(config, setup), x = s.spotX, rx = Math.min(W - 3, Math.max(3, x + r.side * r.splitYds));
  const spot: Record<string, Vec> = {
    [IDS.passer]: { x, y: s.losY - c.passerDepth }, [IDS.target]: { x: rx, y: s.losY - 1 },
    // With a clock there is no rusher: he stands far off, out of everyone's way.
    [IDS.rusher]: r.heldMs === null ? { x: r.side > 0 ? 2 : W - 2, y: s.losY + 1 } : { x: x + r.rusherX, y: s.losY + c.rusherDepth },
    [IDS.cover]: { x: rx + r.shadeYds, y: s.losY + r.cushionYds },
  };
  const disks = s.disks.map((d): Stone => ({ ...d, role: d.id === IDS.rusher ? 'DL' : d.id === IDS.cover ? 'CB' : d.role, pos: { ...spot[d.id]! }, home: { ...spot[d.id]! } }));
  return { ...s, disks };
}

/** The snap: the receiver's route is on, the rusher counts as one (so he can be felt and can bring the passer down), and all but the receiver answer to orders. */
export function snapPressure(s: PlayState, r: PressureRep, c: PressureConfig = PRESSURE): PlayState {
  const config = configOf(r, c), take: StepInput[] = [IDS.passer, IDS.rusher, IDS.cover].map((id) => ({ type: 'mind', id }));
  const n = step(step(s, take, config), [{ type: 'snap' }], config), W = config.sport.field.widthYds;
  return {
    ...n,
    disks: n.disks.map((d): Stone => {
      if (d.id !== IDS.target) return d;
      const { way, end } = routeOf(r, d.pos, n.losY, W, c);
      return { ...d, routeId: null, path: { kind: 'route', defId: `learned_${r.route}`, waypoints: way.map((w) => ({ ...w, speed: 1, breakAtMs: null })), index: 0, startMs: n.timeMs, end, afterCatch: 'block' } };
    }),
    line: r.heldMs === null ? null : { mode: 'pass', rushers: [IDS.rusher], assignments: {}, engagements: [], freeUntil: {} },
  };
}

const unit = (x: number, y: number): Vec => { const l = Math.sqrt(x * x + y * y); return l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: 0 }; };

/** The man on the receiver (not learning): he stays with him from the side he lined up on, and goes for the ball once it is thrown. */
export function coverOrders(s: PlayState, r: PressureRep, c: PressureConfig = PRESSURE): StepInput[] {
  const d = s.disks.find((x) => x.id === IDS.cover)!, t = s.disks.find((x) => x.id === IDS.target)!;
  if (s.ball.status === 'inFlight') {
    const dx = s.ball.to.x - d.pos.x, dy = s.ball.to.y - d.pos.y, l = Math.sqrt(dx * dx + dy * dy);
    return [{ type: 'mind', id: d.id, go: l < 0.5 ? { x: 0, y: 0 } : unit(dx, dy) }];
  }
  // His cushion goes as the receiver closes on it: he turns and runs rather than be passed.
  const over = Math.max(0.5, Math.min(r.cushionYds, d.pos.y - t.pos.y));
  const x = t.pos.x + t.vel.x * c.coverLeadS + r.shadeYds * 0.5 - d.pos.x, y = t.pos.y + t.vel.y * c.coverLeadS + over - d.pos.y, l = Math.sqrt(x * x + y * y);
  const way = unit(x, y), pace = Math.min(1, l / 1.5);
  return [{ type: 'mind', id: d.id, go: { x: way.x * pace, y: way.y * pace } }];
}
