/**
 * Receiver v coverage, the rep itself (J, 2027-01-02; docs/decisions/learned_matchups.md): one receiver, one man on him,
 * and a passer whose only job is to put the ball on the spot at its time. The receiver knows where he has to be and when;
 * the cover man is never told. What each man sees and can do is `coverage_mind.ts`; the drill is `coverage.ts`.
 */
import { DEFAULT_GAME_CONFIG, contestOdds, contestantsAt, nextFloat, resolveConfig, throwToSpot, type DeepPartial, type LayeredConfig, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type Stone, type Vec } from '../../../../engine/src';
import * as det from '../../../../engine/src/math/det';
import type { Man, Men, RepSpec } from '../drill';
import { engineLayers } from '../layers';
import type { Range } from '../matchup';
import { epaOf, type Situation } from '../situation';

/** Where the receiver has to be: yards across from where he lines up (+ toward the ball), yards past the line, and ms after the snap. */
export interface Spot { across: number; up: number; ms: number }
export interface RouteGoal extends Spot { label: string }

/** The same few goals, over and over: the spots the six core passes ask a receiver to reach. Each is known by its yards past the line (`up`). */
export const ROUTE_GOALS: readonly RouteGoal[] = [
  { label: 'Shallow', across: 14, up: 3, ms: 2400 },
  { label: 'Stick', across: -2, up: 4, ms: 2000 },
  { label: 'Out', across: -7, up: 5, ms: 1800 },
  { label: 'Slant', across: 5, up: 6, ms: 1500 },
  { label: 'Curl', across: 1, up: 10, ms: 2800 },
  { label: 'Cross', across: 17, up: 16, ms: 3600 },
  { label: 'Go', across: 0, up: 18, ms: 2450 },
];

export interface CoverageConfig {
  playId: string;
  /** Receiver's yards from the ball, and how deep the cover man lines up over him: both drawn, whole yards. */
  splitYds: Range;
  cushionYds: Range;
  /** And how far to a side of him (+ toward the ball). */
  shadeYds: Range;
  /** How often the receiver is a back: this near the ball and this far behind the line. */
  backfield: { share: number; splitYds: Range; backYds: number; /** Only for spots this near the line. */ upYds: number };
  /** How often the cover man guards an area instead of his man, how wide it is round its middle, and how often the receiver's spot is in it (else it is `outYds` off). */
  guard: { share: number; radiusYds: number; inShare: number; outYds: Range; leastUpYds: number; /** The second receiver lines up this far from the first at least; a throw to the area takes `ballMs` plus `ballMsPerYd`. */ apartYds: number; ballMs: number; ballMsPerYd: number };
  /** The passer stands this far inside the receiver, never past the ball: near enough that a phone shows both. */
  passerInsideYds: number;
  /** A spot is never nearer the sideline than this. */
  sidelineYds: number;
  /** Any spot: how far across, how far up, and the time as a share of a steady man's (`paceYdsPerS` after `startMs`). */
  any: { across: Range; up: Range; timeShare: Range; paceYdsPerS: number; startMs: number; /** The soonest a throw can be there. */ leastMs: number };
  /** The receiver is called open when a ball on the spot is caught at least this often. Words and the count only: his pay is the chance itself. */
  openAt: number;
  /** The ring round his spot on the screen: from `hi` yards at the snap to `lo` when the ball is there. */
  markYds: Range;
  rating: Range;
  receiverRatings: readonly (keyof Ratings)[];
  coverRatings: readonly (keyof Ratings)[];
  receiverBody: { heightIn: Range; weightLb: Range };
  coverBody: { heightIn: Range; weightLb: Range };
}
export const COVERAGE_REP: CoverageConfig = {
  playId: 'learned_coverage',
  splitYds: { lo: 4, hi: 20 },
  cushionYds: { lo: 1, hi: 13 },
  shadeYds: { lo: -4, hi: 4 },
  backfield: { share: 0.2, splitYds: { lo: 2, hi: 4 }, backYds: 5, upYds: 6 },
  guard: { share: 0.35, radiusYds: 8, inShare: 0.7, outYds: { lo: 10, hi: 18 }, leastUpYds: 2, apartYds: 4, ballMs: 600, ballMsPerYd: 65 },
  passerInsideYds: 5,
  sidelineYds: 2,
  any: { across: { lo: -9, hi: 19 }, up: { lo: 1, hi: 30 }, timeShare: { lo: 0.6, hi: 1.8 }, paceYdsPerS: 8.5, startMs: 800, leastMs: 1500 },
  openAt: 0.75,
  markYds: { lo: 0.8, hi: 3 },
  rating: { lo: 15, hi: 95 },
  receiverRatings: ['speed', 'acceleration', 'agility', 'routeRunning', 'hands', 'jumping'],
  coverRatings: ['speed', 'acceleration', 'agility', 'coverage', 'jumping'],
  receiverBody: { heightIn: { lo: 68, hi: 78 }, weightLb: { lo: 165, hi: 265 } },
  coverBody: { heightIn: { lo: 68, hi: 78 }, weightLb: { lo: 170, hi: 250 } },
};

/** A rep's situation: down and distance, the spot, and where the two line up (`side` +1: right of the ball). */
export interface CoverageSit extends Situation { spot: Spot; /** The cover man's job is an area, not his man: its middle, measured as the spot is. */ guard?: Omit<Spot, 'ms'>; /** His man is going elsewhere, and a second receiver comes to the area for the ball: where he lines up, whole yards from the ball (+ right). */ second?: number; side: 1 | -1; splitYds: number; cushionYds: number; shadeYds: number; backYds: number; /** A rep's own (`drawCoverage`), not yet only a goal. */ drawn?: boolean }

const within = (u: number, r: Range): number => r.lo + u * (r.hi - r.lo);

/** One of the goals: third down with the spot at the sticks, lined up as `drawCoverage` will say. */
export function coverageGoal(up: number): CoverageSit {
  const { across, ms } = ROUTE_GOALS.find((x) => x.up === up) ?? ROUTE_GOALS[0]!;
  return { down: 3, distance: up, yardsToGoal: 60, ask: up, spot: { across, up, ms }, side: 1, splitYds: 12, cushionYds: 5, shadeYds: 0, backYds: 0, drawn: false };
}

/** A rep for a seed, every number drawn on its own. With a goal the spot is its own; without one it is any spot, down and distance. */
export function drawCoverage(seed: number, sit: Situation | null, c: CoverageConfig = COVERAGE_REP): RepSpec & { sit: CoverageSit } {
  let rng = (seed ^ 0x3c6ef372) >>> 0;
  const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
  u();
  const man = (keys: readonly (keyof Ratings)[], b: CoverageConfig['receiverBody']): Man => {
    const ratings: Partial<Ratings> = {};
    for (const k of keys) ratings[k] = Math.round(within(u(), c.rating));
    return { ratings, body: { heightIn: Math.round(within(u(), b.heightIn)), weightLb: Math.round(within(u(), b.weightLb)) } };
  };
  const pair = { back: man(c.receiverRatings, c.receiverBody), tackler: man(c.coverRatings, c.coverBody) };
  const side: 1 | -1 = u() < 0.5 ? -1 : 1, was = sit as CoverageSit | null, back = u() < c.backfield.share && (!was || was.spot.up <= c.backfield.upYds);
  const at = { side, splitYds: Math.round(within(u(), back ? c.backfield.splitYds : c.splitYds)), cushionYds: Math.round(within(u(), c.cushionYds)), shadeYds: Math.round(within(u(), c.shadeYds)), backYds: back ? c.backfield.backYds : 0, drawn: true };
  // The spot stays on the field (the ball is on the middle of it).
  const inside = at.splitYds - DEFAULT_GAME_CONFIG.sport.field.widthYds / 2 + c.sidelineYds;
  const a = u(), b = u(), t = u(), d = u(), f = u(), g = u();
  if (was?.drawn) return { pair, sit: was };
  const guards = u() < c.guard.share, holds = u() < c.guard.inShare, far = u(), turn = 2 * Math.PI * u();
  const half = DEFAULT_GAME_CONFIG.sport.field.widthYds / 2;
  /** An area for the cover man on some reps: the spot is inside it, or well away from it and a second receiver comes there. */
  const guard = (spot: Spot): Pick<CoverageSit, 'spot' | 'guard' | 'second'> => {
    if (!guards) return { spot };
    const G = c.guard, r = holds ? G.radiusYds * Math.sqrt(far) : within(far, G.outYds);
    const mid = { across: Math.min(at.splitYds + half - c.sidelineYds, Math.max(inside, spot.across + r * det.cos(turn))), up: Math.max(G.leastUpYds, spot.up + r * det.sin(turn)) };
    if ((mid.across - spot.across) ** 2 + (mid.up - spot.up) ** 2 <= G.radiusYds ** 2) return { spot, guard: mid };
    // He starts in front of the area, out of the first man's way.
    const x = side * at.splitYds, to = x - side * mid.across, off = Math.abs(to - x) >= G.apartYds ? to : x - side * G.apartYds, second = Math.round(Math.max(-half + 3, Math.min(half - 3, off)));
    const throwYds = Math.sqrt((to - passerX(at)) ** 2 + (mid.up + DEFAULT_GAME_CONFIG.formation.qbDepthYds) ** 2);
    return { spot: { ...spot, ms: Math.max(spot.ms, Math.ceil((G.ballMs + G.ballMsPerYd * throwYds) / 50) * 50) }, guard: mid, second };
  };
  if (was) { const spot = { ...was.spot, across: Math.max(inside, was.spot.across) }; return { pair, sit: { ...was, ...guard(spot), ...at } }; }
  const yardsToGoal = 5 + Math.floor(g * 90), across = Math.max(inside, within(a, c.any.across)), up = Math.min(within(b, c.any.up), back ? c.backfield.upYds : yardsToGoal + 8);
  // Times are whole engine ticks (50 ms).
  const ms = Math.round(Math.max(c.any.leastMs, c.any.startMs + (1000 * Math.sqrt(across * across + (up + at.backYds) ** 2) * within(t, c.any.timeShare)) / c.any.paceYdsPerS) / 50) * 50;
  const spot = { across, up, ms };
  return { pair, sit: { down: 1 + Math.floor(d * 4), distance: Math.min(yardsToGoal, 1 + Math.floor(f * 15)), yardsToGoal, ...guard(spot), ...at } };
}

type LineUp = Pick<CoverageSit, 'side' | 'splitYds' | 'cushionYds' | 'shadeYds' | 'backYds' | 'second'>;
/** The passer's yards from the ball. */
const passerX = ({ side, splitYds }: Pick<LineUp, 'side' | 'splitYds'>): number => side * Math.max(0, splitYds - COVERAGE_REP.passerInsideYds);
/** The layer that makes the rep: a passer, one receiver, one defender, and a ball that goes where it is meant to. */
export function coverageLayer({ side, splitYds, cushionYds, shadeYds, backYds, second }: LineUp): DeepPartial<LayeredConfig> {
  const x = side * splitYds;
  return {
    formation: { offenseCount: second === undefined ? 2 : 3, defenseCount: 1, lineCount: 0, defensePackageId: null, receiverRoles: ['WR'], qbSpot: { x: passerX({ side, splitYds }), y: DEFAULT_GAME_CONFIG.formation.qbDepthYds }, receiverSpots: [{ x, y: backYds }, ...(second === undefined ? [] : [{ x: second, y: 0 }])], defenseSpots: [{ x: x - side * shadeYds, y: cushionYds }] },
    plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: COVERAGE_REP.playId, label: 'Route', type: 'pass', routes: {}, qbSlideId: null, fake: null }] },
    qb: { policy: 'player', accuracy: { baseErrorYds: 0, errorPerYd: 0 } },
    defense: { policy: 'stand' },
    // The rep ends when the ball gets there. Fighting for it in the air, a tip and the run after are other matchups.
    yac: { enabled: false },
    next: { ct: { enabled: false } },
    sim: { maxPlayDurationMs: 8000 },
  };
}

const made = new Map<string, ResolvedConfig>();
const KEEP = 400;
/** The engine as games play it, set up for this rep (one config a line-up; the last few hundred are kept). */
export function coverageConfig(sit: LineUp): ResolvedConfig {
  const key = `${sit.side * sit.splitYds}|${sit.cushionYds}|${sit.shadeYds}|${sit.backYds}|${sit.second ?? ''}`;
  let config = made.get(key);
  if (!config) {
    if (made.size >= KEEP) made.clear();
    made.set(key, (config = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coverageLayer(sit))));
  }
  return config;
}

/** The drill's two men, by the formation's own ids. */
export const COVERAGE_MEN: Men = { back: 'o1', tackler: 'd0' };
export const coverageSetup = (seed: number, { pair, sit }: RepSpec): PlaySetup => ({ down: sit.down, distance: sit.distance, yardsToGoal: sit.yardsToGoal, seed: seed >>> 0, ratings: { [COVERAGE_MEN.back]: pair.back.ratings, [COVERAGE_MEN.tackler]: pair.tackler.ratings }, bodies: { [COVERAGE_MEN.back]: pair.back.body, [COVERAGE_MEN.tackler]: pair.tackler.body } });

/** What the receiver's job comes to on the field: in the drill from the situation, in a full play from the call. */
export interface Route { at: Vec; /** Play clock when the ball should get there. */ dueMs: number; /** +1: he lined up right of the ball. */ side: 1 | -1; /** The middle of the area the cover man guards; null: his job is his man. */ area: Vec | null; /** Where the ball goes: his spot, or the area when a second receiver comes there. */ ball: Vec }
/** The second receiver, on the reps that have one. */
export const SECOND = 'o2';
export const manOf = (s: Pick<PlayState, 'disks'>, id: string): Stone => s.disks.find((d) => d.id === id)!;
export function routeOf(s: PlayState, sit: CoverageSit, men: Men): Route {
  const on = (p: Omit<Spot, 'ms'>): Vec => ({ x: manOf(s, men.back).home.x - sit.side * p.across, y: s.losY + p.up });
  const at = on(sit.spot), area = sit.guard ? on(sit.guard) : null;
  return { at, area, ball: sit.second !== undefined && area ? area : at, dueMs: (s.snapTimeMs ?? s.timeMs) + sit.spot.ms, side: sit.side };
}

/** Whether the passer lets it go now: a throw to the spot from here gets there no sooner than it is due. */
export function throwsNow(s: PlayState, r: Route, config: ResolvedConfig): boolean {
  if (s.ball.status !== 'held') return false;
  const t = throwToSpot(s, r.ball, config);
  return t.ball.status === 'inFlight' && t.ball.arriveMs >= r.dueMs;
}

export interface Grade { /** Yards from his spot, and between the two. */ off: number; room: number; /** Chances that a ball put on the spot is caught, and picked off. */ caught: number; picked: number }
/** What the moment the ball gets there is worth: the engine's own odds for a ball on the spot, from where the two men are. */
export function gradeOf(s: PlayState, r: Pick<Route, 'at'>, config: ResolvedConfig, men: Men): Grade {
  const o = manOf(s, men.back).pos, d = manOf(s, men.tackler).pos, qb = s.disks.find((x) => x.role === 'QB')!;
  const at = contestantsAt(s, r.at, config, qb.id, { from: qb.pos, style: config.qb.defaultThrowStyle });
  let caught = 0, picked = 0;
  if (at.length) contestOdds(at, config).probabilities.forEach((p, i) => { if (at[i]!.side === 'offense') caught += p; else picked += p * config.resolution.interceptChance; });
  return { off: Math.sqrt((o.x - r.at.x) ** 2 + (o.y - r.at.y) ** 2), room: Math.sqrt((o.x - d.x) ** 2 + (o.y - d.y) ** 2), caught, picked };
}
/** The EPA those odds come to, a catch counting where it is made (what he does with it after is another matchup). */
export const epaOfGrade = (g: Grade, sit: Situation, up: number): number => g.caught * epaOf(sit, up) + g.picked * epaOf(sit, up, true) + (1 - g.caught - g.picked) * epaOf(sit, 0);
/** Is a catch at the receiver's spot the cover man's business? Always with a man to cover; with an area to guard, only when the spot is in it. */
export const isHis = (r: Pick<Route, 'at' | 'area'>, c: CoverageConfig = COVERAGE_REP): boolean => !r.area || (r.at.x - r.area.x) ** 2 + (r.at.y - r.area.y) ** 2 <= c.guard.radiusYds ** 2;
