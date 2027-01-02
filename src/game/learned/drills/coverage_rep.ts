/**
 * Receiver v coverage, the rep itself (J, 2027-01-02; docs/decisions/learned_matchups.md): one receiver, one man on him,
 * and a passer whose only job is to put the ball on the spot at its time. The receiver knows where he has to be and when;
 * the cover man is never told. What each man sees and can do is `coverage_mind.ts`; the drill is `coverage.ts`.
 */
import { DEFAULT_GAME_CONFIG, applyPresnapInputs, contestOdds, contestantsAt, createPlay, nextFloat, resolveConfig, throwToSpot, type DeepPartial, type LayeredConfig, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type Stone, type Vec } from '../../../../engine/src';
import type { Man, Men, RepSpec } from '../drill';
import { engineLayers } from '../layers';
import type { Range } from '../matchup';
import { epaOf, type Situation } from '../situation';

/** Where the receiver has to be: yards across from where he lines up (+ toward the ball), yards past the line, and ms after the snap. */
export interface Spot { across: number; up: number; ms: number }
export interface RouteGoal extends Spot { label: string }

/** The same few goals, over and over: the spots the six core passes ask a receiver to reach. Each is known by its yards past the line (`up`). */
export const ROUTE_GOALS: readonly RouteGoal[] = [
  { label: 'Shallow cross', across: 12, up: 4, ms: 2400 },
  { label: 'Slant', across: 5, up: 5, ms: 1650 },
  { label: 'Stick', across: 0, up: 6, ms: 1700 },
  { label: 'Curl', across: 1, up: 12, ms: 2500 },
  { label: 'Deep cross', across: 14, up: 16, ms: 3300 },
  { label: 'Vertical', across: 0, up: 28, ms: 3900 },
];

export interface CoverageConfig {
  playId: string;
  /** Receiver's yards from the ball, and how deep the cover man lines up over him: both drawn, whole yards. */
  splitYds: Range;
  cushionYds: Range;
  /** Any spot: how far across, how far up, and the time as a share of a steady man's (`paceYdsPerS` after `startMs`). */
  any: { across: Range; up: Range; timeShare: Range; paceYdsPerS: number; startMs: number };
  /** The receiver is called open when a ball on the spot is caught at least this often. Words and the count only: his pay is the chance itself. */
  openAt: number;
  rating: Range;
  receiverRatings: readonly (keyof Ratings)[];
  coverRatings: readonly (keyof Ratings)[];
  receiverBody: { heightIn: Range; weightLb: Range };
  coverBody: { heightIn: Range; weightLb: Range };
}
export const COVERAGE_REP: CoverageConfig = {
  playId: 'learned_coverage',
  splitYds: { lo: 8, hi: 18 },
  cushionYds: { lo: 1, hi: 8 },
  any: { across: { lo: -6, hi: 15 }, up: { lo: 2, hi: 30 }, timeShare: { lo: 0.95, hi: 1.35 }, paceYdsPerS: 8.5, startMs: 800 },
  openAt: 0.75,
  rating: { lo: 15, hi: 95 },
  receiverRatings: ['speed', 'acceleration', 'agility', 'routeRunning', 'hands', 'jumping'],
  coverRatings: ['speed', 'acceleration', 'agility', 'coverage', 'awareness', 'jumping'],
  receiverBody: { heightIn: { lo: 68, hi: 78 }, weightLb: { lo: 165, hi: 265 } },
  coverBody: { heightIn: { lo: 68, hi: 78 }, weightLb: { lo: 170, hi: 250 } },
};

/** A rep's situation: down and distance, the spot, and where the two line up (`side` +1: right of the ball). */
export interface CoverageSit extends Situation { spot: Spot; side: 1 | -1; splitYds: number; cushionYds: number }

const within = (u: number, r: Range): number => r.lo + u * (r.hi - r.lo);

/** One of the goals: third down with the spot at the sticks. `ask` is the goal's yards; `drawCoverage` adds the rest. */
export const coverageGoal = (up: number): Situation => ({ down: 3, distance: up, yardsToGoal: 60, ask: up });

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
  const side: 1 | -1 = u() < 0.5 ? -1 : 1, splitYds = Math.round(within(u(), c.splitYds)), cushionYds = Math.round(within(u(), c.cushionYds));
  const a = u(), b = u(), t = u(), d = u(), f = u(), g = u();
  if (sit && 'spot' in sit) return { pair, sit: sit as CoverageSit };
  if (sit) {
    const goal = ROUTE_GOALS.find((x) => x.up === sit.ask) ?? ROUTE_GOALS[0]!;
    return { pair, sit: { ...sit, spot: { across: goal.across, up: goal.up, ms: goal.ms }, side, splitYds, cushionYds } };
  }
  const yardsToGoal = 5 + Math.floor(g * 90), across = within(a, c.any.across), up = Math.min(within(b, c.any.up), yardsToGoal + 8);
  // Times are whole engine ticks (50 ms).
  const ms = Math.round((c.any.startMs + (1000 * Math.sqrt(across * across + up * up) * within(t, c.any.timeShare)) / c.any.paceYdsPerS) / 50) * 50;
  return { pair, sit: { down: 1 + Math.floor(d * 4), distance: Math.min(yardsToGoal, 1 + Math.floor(f * 15)), yardsToGoal, spot: { across, up, ms }, side, splitYds, cushionYds } };
}

type LineUp = Pick<CoverageSit, 'side' | 'splitYds' | 'cushionYds'>;
/** The layer that makes the rep: a passer, one receiver, one defender, and a ball that goes where it is meant to. */
export function coverageLayer({ side, splitYds, cushionYds }: LineUp): DeepPartial<LayeredConfig> {
  const x = side * splitYds;
  return {
    formation: { offenseCount: 2, defenseCount: 1, lineCount: 0, defensePackageId: null, receiverRoles: ['WR'], receiverSpots: [{ x, y: 0 }], defenseSpots: [{ x, y: cushionYds }] },
    qb: { policy: 'player', accuracy: { baseErrorYds: 0, errorPerYd: 0 } },
    defense: { policy: 'stand' },
    // The rep ends when the ball gets there. Fighting for it in the air, a tip and the run after are other matchups.
    yac: { enabled: false },
    next: { ct: { enabled: false } },
    sim: { maxPlayDurationMs: 8000 },
  };
}

const made = new Map<string, ResolvedConfig>();
/** The engine as games play it, set up for this rep (one config a line-up, kept). */
export function coverageConfig(sit: LineUp): ResolvedConfig {
  const key = `${sit.side * sit.splitYds}|${sit.cushionYds}`;
  let config = made.get(key);
  if (!config) made.set(key, (config = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coverageLayer(sit))));
  return config;
}

/** The drill's two men, by the formation's own ids. */
export const COVERAGE_MEN: Men = { back: 'o1', tackler: 'd0' };
export const coverageSetup = (seed: number, { pair, sit }: RepSpec): PlaySetup => ({ down: sit.down, distance: sit.distance, yardsToGoal: sit.yardsToGoal, seed: seed >>> 0, ratings: { [COVERAGE_MEN.back]: pair.back.ratings, [COVERAGE_MEN.tackler]: pair.tackler.ratings }, bodies: { [COVERAGE_MEN.back]: pair.back.body, [COVERAGE_MEN.tackler]: pair.tackler.body } });
export const lineUpCoverage = (config: ResolvedConfig, setup: PlaySetup): PlayState => applyPresnapInputs(createPlay(config, setup), [], config).state;

/** What the receiver's job comes to on the field: in the drill from the situation, in a full play from the call. */
export interface Route { at: Vec; /** Play clock when the ball should get there. */ dueMs: number; /** +1: he lined up right of the ball. */ side: 1 | -1 }
export const manOf = (s: Pick<PlayState, 'disks'>, id: string): Stone => s.disks.find((d) => d.id === id)!;
export function routeOf(s: PlayState, sit: CoverageSit, men: Men): Route {
  return { at: { x: manOf(s, men.back).home.x - sit.side * sit.spot.across, y: s.losY + sit.spot.up }, dueMs: (s.snapTimeMs ?? s.timeMs) + sit.spot.ms, side: sit.side };
}

/** Whether the passer lets it go now: a throw to the spot from here gets there no sooner than it is due. */
export function throwsNow(s: PlayState, r: Route, config: ResolvedConfig): boolean {
  if (s.ball.status !== 'held') return false;
  const t = throwToSpot(s, r.at, config);
  return t.ball.status === 'inFlight' && t.ball.arriveMs >= r.dueMs;
}

export interface Grade { /** Yards from his spot, and between the two. */ off: number; room: number; /** Chances that a ball put on the spot is caught, and picked off. */ caught: number; picked: number }
/** What the moment the ball gets there is worth: the engine's own odds for a ball on the spot, from where the two men are. */
export function gradeOf(s: PlayState, r: Route, config: ResolvedConfig, men: Men): Grade {
  const o = manOf(s, men.back).pos, d = manOf(s, men.tackler).pos, qb = s.disks.find((x) => x.role === 'QB')!;
  const at = contestantsAt(s, r.at, config, qb.id, { from: qb.pos, style: config.qb.defaultThrowStyle });
  let caught = 0, picked = 0;
  if (at.length) contestOdds(at, config).probabilities.forEach((p, i) => { if (at[i]!.side === 'offense') caught += p; else picked += p * config.resolution.interceptChance; });
  return { off: Math.sqrt((o.x - r.at.x) ** 2 + (o.y - r.at.y) ** 2), room: Math.sqrt((o.x - d.x) ** 2 + (o.y - d.y) ** 2), caught, picked };
}
/** The EPA those odds come to, a catch counting where it is made (what he does with it after is another matchup). */
export const epaOfGrade = (g: Grade, sit: CoverageSit): number => g.caught * epaOf(sit, sit.spot.up) + g.picked * epaOf(sit, sit.spot.up, true) + (1 - g.caught - g.picked) * epaOf(sit, 0);
