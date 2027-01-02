/**
 * A receiver and a defender at the ball (docs/decisions/learned_matchups.md, lane R5): the fifth of the six matchups. A
 * short lead-in sets the scene (the receiver runs a route, his man somewhere near him, and the ball goes up for a spot);
 * from the moment it is in the air both men decide for themselves. This file is the scene: who they are, where the ball
 * comes down, how they got there. What each can do and sees is `mind.ts`.
 */
import { DEFAULT_GAME_CONFIG, createPlay, nextFloat, type DeepPartial, type GameConfig, type LayeredConfig, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type StepInput, type Stone } from '../../../../engine/src';
import type { Man, Men, Pair } from '../drill';
import type { Range } from '../matchup';
import { LANE_YDS, type Situation } from '../situation';

type V = { x: number; y: number };

export interface CatchConfig {
  playId: string;
  /** The passer behind the ball, the receiver on the line, the defender over him (yards from the ball; past the line for the defender). */
  qbSpot: V; receiverSpot: V; defenderSpot: V;
  /** The ball comes down this near a sideline at most, and this deep past the line: about where the line to gain is, up to this much either side. */
  insideYds: number; depth: Range; aroundLine: Range;
  /** The ball's own speed out of his hand, yards a second. */
  ballYps: Range;
  /** When the ball goes up the receiver is as far from the spot as he covers in this share of its flight, at this pace (so some are easy, some just out of reach). */
  share: { lo: number; hi: number }; paceYps: number;
  /** …and his man is this far from him, any way round. */
  gap: { lo: number; hi: number };
  /** The ball goes up once the receiver is this near his mark, or at this time whatever happens, ms. */
  nearYds: number; latestMs: number;
  /** A rep runs this long at most. */
  maxRepMs: number; stallMs: number;
  receiverRatings: readonly (keyof Ratings)[]; defenderRatings: readonly (keyof Ratings)[];
  rating: Range;
  receiverBody: { heightIn: Range; weightLb: Range }; defenderBody: { heightIn: Range; weightLb: Range };
}

export const CATCH: CatchConfig = {
  playId: 'learned_at_ball',
  qbSpot: { x: 0, y: 6 }, receiverSpot: { x: 3, y: 0 }, defenderSpot: { x: 3, y: 5 },
  insideYds: 0.6, depth: { lo: 2, hi: 22 }, aroundLine: { lo: -4, hi: 5 },
  ballYps: { lo: 13, hi: 24 },
  share: { lo: 0.25, hi: 1.05 }, paceYps: 7.5,
  gap: { lo: 0.9, hi: 4.5 },
  nearYds: 1, latestMs: 2600,
  maxRepMs: 9000, stallMs: 2500,
  receiverRatings: ['speed', 'acceleration', 'agility', 'strength', 'hands', 'elusiveness', 'ballSecurity', 'awareness'],
  defenderRatings: ['speed', 'acceleration', 'agility', 'strength', 'coverage', 'hands', 'tackling', 'awareness'],
  rating: { lo: 15, hi: 95 },
  receiverBody: { heightIn: { lo: 67, hi: 79 }, weightLb: { lo: 165, hi: 265 } },
  defenderBody: { heightIn: { lo: 67, hi: 77 }, weightLb: { lo: 170, hi: 245 } },
};

/** The throw and how the two men come to it. Yards: x from the left sideline, y past the line. */
export interface Lead { spot: V; ballYps: number; /** Where the receiver is running to when the ball goes up, and his man's mark. */ receiver: V; defender: V }

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const between = (u: number, r: { lo: number; hi: number }): number => r.lo + u * (r.hi - r.lo);
/** Length, with square root only (the same on every device). */
export const len = (x: number, y: number): number => Math.sqrt(x * x + y * y);
const drawer = (seed: number): (() => number) => {
  let rng = seed >>> 0;
  const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
  u();
  return u;
};

/** Two men for a seed: every rating and both body measures drawn on their own. */
export function drawCatchPair(seed: number, c: CatchConfig = CATCH): Pair {
  const u = drawer(seed ^ 0x3c6ef372);
  const man = (keys: readonly (keyof Ratings)[], b: CatchConfig['receiverBody']): Man => {
    const ratings: Partial<Ratings> = {};
    for (const k of keys) ratings[k] = Math.round(between(u(), c.rating));
    return { ratings, body: { heightIn: Math.round(between(u(), b.heightIn)), weightLb: Math.round(between(u(), b.weightLb)) } };
  };
  return { back: man(c.receiverRatings, c.receiverBody), tackler: man(c.defenderRatings, c.defenderBody) };
}

/** The throw, its flight and both men's leverage for a seed, each drawn on its own. */
export function drawLead(seed: number, sit: Situation, widthYds: number, c: CatchConfig = CATCH): Lead {
  const u = drawer(seed ^ 0x1b56c4e9);
  const spot = { x: between(u(), { lo: c.insideYds, hi: widthYds - c.insideYds }), y: clamp(sit.distance + between(u(), c.aroundLine), c.depth.lo, c.depth.hi) };
  const ballYps = between(u(), c.ballYps), flightS = len(spot.x - widthYds / 2, spot.y + c.qbSpot.y) / ballYps, off = between(u(), c.share) * flightS * c.paceYps;
  // Any way round the spot, but on the field and past the line.
  const inField = (p: V): V => ({ x: clamp(p.x, 0.8, widthYds - 0.8), y: Math.max(0.5, p.y) });
  const way = (): V => { const x = u() * 2 - 1, y = u() * 2 - 1, d = len(x, y); return d > 1e-6 ? { x: x / d, y: y / d } : { x: 0, y: 1 }; };
  const a = way(), b = way(), gap = between(u(), c.gap);
  const receiver = inField({ x: spot.x + a.x * off, y: spot.y + a.y * off });
  return { spot, ballYps, receiver, defender: inField({ x: receiver.x + b.x * gap, y: receiver.y + b.y * gap }) };
}
/** The seed of a rep's throw, read off its two men (so a rep's state alone says what is thrown): new men, new throw. */
function leadSeed(s: PlayState, men: Men, c: CatchConfig): number {
  let h = 0x811c9dc5;
  const add = (v: number): void => { h = Math.imul(h ^ (v & 0xffff), 0x01000193) >>> 0; };
  for (const [id, keys] of [[men.back, c.receiverRatings], [men.tackler, c.defenderRatings]] as const) {
    const m = manOf(s, id);
    for (const k of keys) add(m.ratings?.[k] ?? 0);
    add(m.body?.heightIn ?? 0);
    add(m.body?.weightLb ?? 0);
  }
  return h;
}

/** The layer that makes the rep: a passer, one receiver, one corner, nobody else. */
export function catchLayer(base: GameConfig = DEFAULT_GAME_CONFIG, c: CatchConfig = CATCH): DeepPartial<LayeredConfig> {
  return {
    plays: { entries: [...base.plays.entries.filter((p) => p.id !== c.playId), { id: c.playId, label: 'At the ball', type: 'pass', routes: {}, qbSlideId: null, fake: null }] },
    formation: {
      offenseCount: 2, lineCount: 0, receiverRoles: ['WR'], qbSpot: c.qbSpot, receiverSpots: [c.receiverSpot], sidelineMarginYds: 1,
      defensePackageId: 'learned_one', defensePackages: [{ id: 'learned_one', label: 'One corner', counts: { DL: 0, LB: 0, CB: 1, S: 0 } }], defenseSpots: [c.defenderSpot],
    },
    qb: { policy: 'player' },
    defense: { policy: 'stand' },
    yac: { maxMs: c.maxRepMs, stallMs: c.stallMs },
    sim: { maxPlayDurationMs: c.maxRepMs },
  };
}

/** The two men of a lined-up rep: the only receiver and the only defender. */
export function catchMen(s: Pick<PlayState, 'disks'>): Men {
  const r = s.disks.find((d) => d.side === 'offense' && d.role !== 'QB'), d = s.disks.find((x) => x.side === 'defense');
  if (!r || !d) throw new Error('A rep at the ball needs a receiver and a defender');
  return { back: r.id, tackler: d.id };
}
export const manOf = (s: Pick<PlayState, 'disks'>, id: string): Stone => s.disks.find((d) => d.id === id)!;

let spots: Men | null = null;
/** A rep's setup: its seed and the two men on their spots. */
export function catchSetup(config: ResolvedConfig, seed: number, pair: Pair, sit: Situation): PlaySetup {
  const at: PlaySetup = { down: sit.down, distance: sit.distance, yardsToGoal: Math.min(sit.yardsToGoal, LANE_YDS), seed: seed >>> 0 };
  spots ??= catchMen(createPlay(config, at));
  return { ...at, ratings: { [spots.back]: pair.back.ratings, [spots.tackler]: pair.tackler.ratings }, bodies: { [spots.back]: pair.back.body, [spots.tackler]: pair.tackler.body } };
}

/** Is the ball up (thrown, tipped or already caught)? From here the minds decide. */
export const ballIsUp = (s: PlayState): boolean => s.phase === 'live' && (s.ball.status === 'inFlight' || s.yac !== null);

/** The lead-in's orders this tick: both men run to their marks, then the ball goes up. Nothing once it has. */
export function leadInputs(s: PlayState, sit: Situation, widthYds: number, men: Men, c: CatchConfig = CATCH): StepInput[] {
  if (s.phase !== 'live' || ballIsUp(s)) return [];
  const lead = drawLead(leadSeed(s, men, c), sit, widthYds, c), out: StepInput[] = [];
  const at = (p: V): V => ({ x: p.x, y: s.losY + p.y });
  const go = (id: string, to: V, easeYds: number): number => {
    const p = manOf(s, id).pos, x = to.x - p.x, y = to.y - p.y, d = len(x, y), share = Math.min(1, d / easeYds);
    out.push({ type: 'mind', id, go: d > 0.05 ? { x: (x / d) * share, y: (y / d) * share } : { x: 0, y: 0 } });
    return d;
  };
  const left = go(men.back, at(lead.receiver), 0.1);
  go(men.tackler, at(lead.defender), 1.5);
  if (left <= c.nearYds || s.timeMs - (s.snapTimeMs ?? 0) >= c.latestMs) {
    const to = at(lead.spot);
    // The ball is away: until they look up, both keep to the way they were going.
    out.push({ type: 'throwAt', x: to.x, y: to.y, speedYdsPerS: lead.ballYps });
  }
  return out;
}
