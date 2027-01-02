/**
 * Learned Oklahoma (J, 2027-01-02; docs/decisions/learned_matchups.md): one back, one tackler, a narrow lane, on the real
 * engine. This file is the matchup itself: the field, the line-up, the two men and their bodies. How each man decides is
 * `brain.ts`; how he learns is `learn.ts`. Nothing outside this mode reads any of it.
 */
import {
  DEFAULT_GAME_CONFIG,
  EXTRA_RUN_PLAYS,
  applyPresnapInputs,
  createPlay,
  nextFloat,
  resolveConfig,
  type Body,
  type DeepPartial,
  type GameConfig,
  type LayeredConfig,
  type PlaySetup,
  type PlayState,
  type Ratings,
  type ResolvedConfig,
} from '../../../engine/src';

/** Who you are this rep. */
export type LearnedSeat = 'carry' | 'tackle' | 'watch';

export interface Range { lo: number; hi: number }

export interface MatchupConfig {
  playId: string;
  runId: string;
  /** The lane (yards): goal line to goal line, sideline to sideline, end zone. Stepping out ends the rep where he is. */
  lane: { lengthYds: number; widthYds: number; endZoneYds: number };
  /** The rep snaps this far from the goal line; crossing it is the back's best result. */
  yardsToGoal: number;
  /** Where they line up: the back behind the ball; the passer the engine needs stands aside and does nothing. */
  backSpot: { x: number; y: number };
  qbSpot: { x: number; y: number };
  /** The tackler stands this far past the line. */
  tacklerDepthYds: number;
  /** A rep runs this long at most, and this long without gaining ground, ms. */
  maxRepMs: number;
  stallMs: number;
  /** Every rating that is drawn for each man, each on its own, and the range it is drawn from. */
  backRatings: readonly (keyof Ratings)[];
  tacklerRatings: readonly (keyof Ratings)[];
  rating: Range;
  backBody: { heightIn: Range; weightLb: Range };
  tacklerBody: { heightIn: Range; weightLb: Range };
}

export const MATCHUP: MatchupConfig = {
  playId: 'learned_oklahoma',
  runId: 'directPower',
  lane: { lengthYds: 40, widthYds: 16, endZoneYds: 10 },
  yardsToGoal: 15,
  backSpot: { x: 0, y: 5 },
  qbSpot: { x: -5, y: 7 },
  tacklerDepthYds: 5,
  maxRepMs: 8000,
  stallMs: 2500,
  backRatings: ['speed', 'acceleration', 'agility', 'strength', 'elusiveness', 'ballSecurity', 'awareness', 'jumping'],
  tacklerRatings: ['speed', 'acceleration', 'agility', 'strength', 'tackling', 'awareness'],
  rating: { lo: 15, hi: 95 },
  backBody: { heightIn: { lo: 66, hi: 77 }, weightLb: { lo: 170, hi: 270 } },
  tacklerBody: { heightIn: { lo: 68, hi: 78 }, weightLb: { lo: 175, hi: 320 } },
};

export interface Man { ratings: Partial<Ratings>; body: Body }
export interface Pair { back: Man; tackler: Man }

const spread = (u: number, r: Range): number => Math.round(r.lo + u * (r.hi - r.lo));

/** Two men for a seed: every rating and both body measures drawn on their own across the whole range (no types, no groups). */
export function drawPair(seed: number, c: MatchupConfig = MATCHUP): Pair {
  let rng = seed >>> 0;
  const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
  u();
  const man = (keys: readonly (keyof Ratings)[], b: MatchupConfig['backBody']): Man => {
    const ratings: Partial<Ratings> = {};
    for (const k of keys) ratings[k] = spread(u(), c.rating);
    return { ratings, body: { heightIn: spread(u(), b.heightIn), weightLb: spread(u(), b.weightLb) } };
  };
  return { back: man(c.backRatings, c.backBody), tackler: man(c.tacklerRatings, c.tacklerBody) };
}

/** The base config with the lane as its field. */
export const laneBase = (base: GameConfig = DEFAULT_GAME_CONFIG, c: MatchupConfig = MATCHUP): GameConfig => ({ ...base, sport: { ...base.sport, field: { ...base.sport.field, ...c.lane } } });

/** The layer that makes the rep: a direct snap to a lone back, one man over the ball, both driven by inputs. */
export function matchupLayer(base: GameConfig = DEFAULT_GAME_CONFIG, c: MatchupConfig = MATCHUP): DeepPartial<LayeredConfig> {
  const runs = base.run.plays.some((p) => p.id === c.runId) ? base.run.plays : [...base.run.plays, ...EXTRA_RUN_PLAYS.filter((p) => p.id === c.runId)];
  return {
    run: { plays: runs },
    plays: { entries: [...base.plays.entries.filter((p) => p.id !== c.playId), { id: c.playId, label: 'Oklahoma', type: 'run', runId: c.runId, side: 'strong' }] },
    formation: { offenseCount: 2, defenseCount: 1, lineCount: 0, defensePackageId: null, receiverRoles: ['RB'], qbSpot: c.qbSpot, backSpots: [c.backSpot], defenseBands: [{ depthYds: c.tacklerDepthYds, weight: 1 }] },
    // Both men answer to inputs, whoever gives them (you or a brain): the engine decides nothing for either.
    qb: { policy: 'player' },
    yac: { maxMs: c.maxRepMs, stallMs: c.stallMs, carrier: { control: 'player' } },
    sim: { maxPlayDurationMs: c.maxRepMs },
    next: { bc: { reach: { sticks: false } } },
  };
}

/** The rep's config, the same for everyone (your own feature switches don't change what the brains were trained on). */
export const matchupConfig = (extra: readonly DeepPartial<LayeredConfig>[] = [], c: MatchupConfig = MATCHUP): ResolvedConfig => resolveConfig(laneBase(DEFAULT_GAME_CONFIG, c), ...extra, matchupLayer(DEFAULT_GAME_CONFIG, c));

/** The two men's ids in a lined-up rep. */
export function idsOf(s: Pick<PlayState, 'disks'>): { back: string; tackler: string } {
  const back = s.disks.find((d) => d.side === 'offense' && d.role !== 'QB'), tackler = s.disks.find((d) => d.side === 'defense');
  if (!back || !tackler) throw new Error('A learned rep needs a back and a tackler');
  return { back: back.id, tackler: tackler.id };
}

let spots: { back: string; tackler: string } | null = null;

/** A rep's setup: its seed and the two men on their spots. */
export function matchupSetup(config: ResolvedConfig, seed: number, pair: Pair, c: MatchupConfig = MATCHUP): PlaySetup {
  const at: PlaySetup = { down: 1, distance: c.yardsToGoal, yardsToGoal: c.yardsToGoal, seed: seed >>> 0 };
  spots ??= idsOf(createPlay(config, at));
  return { ...at, ratings: { [spots.back]: pair.back.ratings, [spots.tackler]: pair.tackler.ratings }, bodies: { [spots.back]: pair.back.body, [spots.tackler]: pair.tackler.body } };
}

/** Lined up with the play called, ready to snap. */
export const lineUpRep = (config: ResolvedConfig, setup: PlaySetup, c: MatchupConfig = MATCHUP): PlayState => applyPresnapInputs(createPlay(config, setup), [{ type: 'callPlay', playId: c.playId }], config).state;
