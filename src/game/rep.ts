/**
 * Play rep: one play snapped again and again from the same spot, tutorial style (no clock, no drive, no score), from
 * either side of the ball. On offense you run it (you throw and steer, as on your snaps in a game) against a defense
 * the league's record says it faced; on defense the AI runs it at you and you play one defender, in the call you pick.
 *
 * Every man is a perfect average for his position (the franchise's league-average starter: his ratings map to the
 * engine's neutral 50 through `toEngineRatings`, and his body is the position's mean), unless the test setup
 * (src/game/test_setup.ts) brings in a whole team for a side or puts someone at a spot. Nothing here touches a
 * league or a franchise: a rep is played, counted on screen and forgotten. Pure and seeded: same rep, same snap.
 */
import {
  applyPlay,
  applyPresnapInputs,
  callDefense,
  createPlay,
  defenseLayer,
  newDrive,
  resolveConfig,
  type DeepPartial,
  type DefenseCall,
  type GameConfig,
  type LayeredConfig,
  type PlaySetup,
  type PlayState,
  type ResolvedConfig,
  type SeriesOutcome,
  type Team,
} from '../../engine/src';
import {
  CHART_SLOT_IDS,
  CHART_SLOTS,
  POSITION_SPECS,
  RATING_FLOOR,
  personnelFor,
  toEngineRatings,
  overallOf,
  type ChartSlot,
  type LineupPlayer,
  type Position,
  type TeamLineup,
} from '../franchise';
import { RATING_KEYS, type Ratings } from '../../engine/src';
import { compileProgram, type PlayProgram } from '../league/adapt/program';
import { describePlay, gainShown, YOU_PLAY, type NextPlay } from './session';
import { slotSpots, withTestSetup, TEST_SLOTS, type TestSetup, type TestSlot } from './test_setup';

export type RepSide = 'offense' | 'defense';

export const REP_CONFIG = {
  /** Where every rep is snapped: first and ten, the ball between the hashes at the offense's 35 (the play page's spot). */
  situation: { down: 1, distance: 10, yardsToGoal: 65 },
  /** Rep n's seed: from this start, so rep 3 is always the same snap of the same setup. */
  seed: 0x5eed,
  /** The average team's id (it has no franchise roster). */
  averageTeam: 'average',
  /** Players per chart slot on the average team: extra receivers or backs on the field still find an average man. */
  depth: 2,
  /** Results shown in the rep strip (newest last). */
  strip: 12,
  words: {
    heading: 'Play rep',
    offense: 'Offense',
    defense: 'Defense',
    average: 'Average',
    youRun: 'You run it',
    youStop: 'You stop it',
  },
};

/** A franchise position's league-average starter: the baseline on every rating (the floor where the position never uses one). */
export function averageRatings(pos: Position): Ratings {
  const out = {} as Ratings;
  for (const k of RATING_KEYS) out[k] = POSITION_SPECS[pos].baseline[k] ?? RATING_FLOOR;
  return out;
}

/** The average man for a chart slot: the position's baseline (the engine's neutral 50 on every key) and its mean body. */
export function averagePlayer(slot: ChartSlot, n = 0): LineupPlayer {
  const pos = CHART_SLOTS[slot].position, spec = POSITION_SPECS[pos];
  const [lo, hi] = spec.numbers[0] ?? [0, 99];
  // Numbers in the position's first range: each slot sharing that range its own pair, so nobody shares a number.
  const range = (s: ChartSlot): string => String(POSITION_SPECS[CHART_SLOTS[s].position].numbers[0]);
  const before = CHART_SLOT_IDS.slice(0, CHART_SLOT_IDS.indexOf(slot)).filter((s) => CHART_SLOTS[s].side !== 'special' && range(s) === range(slot)).length;
  const ratings = toEngineRatings(pos, averageRatings(pos));
  return {
    id: `avg-${slot}-${n}`,
    firstName: REP_CONFIG.words.average,
    lastName: pos,
    jersey: Math.min(hi, lo + before * REP_CONFIG.depth + n),
    position: pos,
    ratings,
    overall: overallOf(pos, ratings),
    body: { heightIn: Math.round(spec.heightIn.mean), weightLb: Math.round(spec.weightLb.mean) },
  };
}

/** A team of average men: every chart slot (offense and defense) filled `REP_CONFIG.depth` deep. */
export function averageLineup(teamId: string = REP_CONFIG.averageTeam): TeamLineup {
  const slots = {} as TeamLineup['slots'];
  const pool: LineupPlayer[] = [];
  for (const s of CHART_SLOT_IDS) {
    const side = CHART_SLOTS[s].side;
    slots[s] = side === 'special' ? [] : Array.from({ length: REP_CONFIG.depth }, (_, n) => averagePlayer(s, n));
    pool.push(...slots[s]);
  }
  return { teamId, slots, pool };
}

/** The snap lined up in the called play's formation. */
const lined = (config: ResolvedConfig, setup: PlaySetup, playId: string): PlayState => applyPresnapInputs(createPlay(config, setup), [{ type: 'callPlay', playId }], config).state;

/** Rep n's seed (n from 1). */
export const repSeed = (n: number): number => (Math.imul(REP_CONFIG.seed ^ 0x9e3779b9, 31) + Math.imul(Math.max(1, n), 2654435761)) >>> 0;

/** What a rep is: the play, your side, the defense's call, and who plays. */
export interface RepSpec {
  play: PlayProgram | string;
  side: RepSide;
  /** The defense the play is run against (on offense: the call picked from the league's record; on defense: yours).
   *  Absent: the engine's coordinator calls it for the rep's situation, as the play page's film does with no record. */
  call?: DefenseCall | null;
  /** Whole teams brought in for a side (their players by depth chart); absent: the average team. */
  teams?: Partial<Record<RepSide, TeamLineup>>;
  /** Players at single spots, on top of the teams (the tutorial's test setup, every spot). */
  test?: TestSetup;
}

/** The play's id as the engine calls it. */
export const repPlayId = (play: PlayProgram | string): string => (typeof play === 'string' ? play : play.id);

/** The play's kind (run or pass), for the difficulty setting and the hints. */
export function repPlayType(play: PlayProgram | string, base: GameConfig): 'run' | 'pass' | undefined {
  if (typeof play !== 'string') return play.kind === 'run' ? 'run' : 'pass';
  return base.plays.entries.find((x) => x.id === play)?.type;
}

/**
 * Rep n of a play, ready for the game screen: its setup with every man on his spot, its config (the play compiled
 * clean, the defense's call, you as the passer on offense, then `extra`: the screen's difficulty layer), and who's
 * on the field. Your side is team 0 (always attacking +z); on defense the play's offense is team 1, as on their ball.
 */
export function repSnap(base: GameConfig, rep: RepSpec, n: number, extra: readonly DeepPartial<LayeredConfig>[] = []): NextPlay {
  const offense: Team = rep.side === 'offense' ? 0 : 1;
  const program = typeof rep.play === 'string' ? [] : [compileProgram(rep.play, 1, 0) as DeepPartial<LayeredConfig>];
  const after = [...(rep.side === 'offense' ? [YOU_PLAY] : []), ...extra];
  const setup = { ...REP_CONFIG.situation, seed: repSeed(n) };
  const call = rep.call ?? callDefense(setup, base, setup.seed);
  const config = resolveConfig(base, ...program, defenseLayer(call), ...after);
  // The play as it lines up (called), so the personnel fill the formation the play really uses.
  const fresh = lined(config, setup, repPlayId(rep.play));
  const off = rep.teams?.offense ?? averageLineup(), def = rep.teams?.defense ?? averageLineup();
  const onField = personnelFor(fresh, off, def);
  const ratings: Record<string, Ratings> = {}, bodies: Record<string, { heightIn: number; weightLb: number }> = {};
  for (const [spot, p] of Object.entries(onField)) {
    ratings[spot] = p.ratings;
    if (p.body) bodies[spot] = p.body;
  }
  const t = withTestSetup(fresh, { ...setup, ratings, bodies }, rep.test ?? { slots: {} });
  return { offense, setup: t.setup, config, onField: { ...onField, ...t.onField }, call, layers: after.filter((l) => Object.keys(l).length > 0) };
}

/** One rep's result: the series outcome it would have been, its yards and its words. */
export interface RepLine {
  n: number;
  side: RepSide;
  outcome: SeriesOutcome;
  yards: number;
  headline: string;
  detail: string;
  /** For the offense: a first down, a touchdown or a gain of at least `successYds`. */
  success: boolean;
}

/** A gain this long counts as a win for the offense on first and ten (a standard success rate's 40%). */
export const REP_SUCCESS_SHARE = 0.4;

/** What a finished rep did: read through the engine's own series rules (nothing is kept). `you`: the defender you played. */
export function repLine(np: Pick<NextPlay, 'offense' | 'setup' | 'config' | 'onField'>, state: PlayState, n: number, side: RepSide, you: string | null = null): RepLine {
  const result = state.result;
  if (!result) throw new Error('repLine needs a finished play');
  const sit = REP_CONFIG.situation;
  const drive = { ...newDrive(np.offense, sit.yardsToGoal, np.config), down: np.setup.down, distance: np.setup.distance };
  const series = applyPlay({ score: [0, 0], drive, plays: 0, last: null }, state, np.config);
  const last = series.last ?? { outcome: 'continue' as const, yards: 0 };
  const words = describePlay(result, last.outcome, last.yards, { onField: np.onField, you, toGo: np.setup.distance });
  const success = last.outcome === 'touchdown' || last.outcome === 'firstDown' || (last.outcome === 'continue' && last.yards >= REP_SUCCESS_SHARE * np.setup.distance);
  return { n, side, outcome: last.outcome, yards: Math.round(last.yards * 10) / 10, ...words, success };
}

/** The reps so far, on one side: how many, the offense's average gain and its success rate. */
export interface RepTally { reps: RepLine[] }

export const addRep = (t: RepTally, line: RepLine): RepTally => ({ reps: [...t.reps, line] });

export function repSummary(t: RepTally): { reps: number; avgYards: number; successRate: number; touchdowns: number; turnovers: number } {
  const n = t.reps.length;
  if (!n) return { reps: 0, avgYards: 0, successRate: 0, touchdowns: 0, turnovers: 0 };
  const yards = t.reps.reduce((a, r) => a + r.yards, 0);
  return {
    reps: n,
    avgYards: Math.round((yards / n) * 10) / 10,
    successRate: t.reps.filter((r) => r.success).length / n,
    touchdowns: t.reps.filter((r) => r.outcome === 'touchdown').length,
    turnovers: t.reps.filter((r) => r.outcome === 'interception' || r.outcome === 'fumbleLost').length,
  };
}

/** A rep's result in a few characters for the strip: "+7", "−2", "TD", "INT", "FUM". */
export function repMark(r: RepLine): string {
  if (r.outcome === 'touchdown') return 'TD';
  if (r.outcome === 'interception') return 'INT';
  if (r.outcome === 'fumbleLost') return 'FUM';
  const y = gainShown(r.yards, r.outcome, REP_CONFIG.situation.distance);
  return y > 0 ? `+${y}` : y < 0 ? `−${-y}` : '0';
}

/** Was the rep a win for you (the offense's success on offense, a stop on defense)? */
export const repWon = (r: RepLine): boolean => (r.side === 'offense' ? r.success : !r.success);

/**
 * Every spot of the play the test setup can fill, with what the sheet calls it: each spot's chart slot on the play
 * (from the average team: "Left tackle", "Split end (X)", "Free safety") and the position a made-up man is listed at.
 */
export function repSlots(np: Pick<NextPlay, 'setup' | 'config'>, playId: string): { slot: TestSlot; label: string; position: Position }[] {
  const fresh = lined(np.config, np.setup, playId);
  const spots = slotSpots(fresh);
  const avg = personnelFor(fresh, averageLineup(), averageLineup());
  const out: { slot: TestSlot; label: string; position: Position }[] = [];
  for (const slot of TEST_SLOTS) {
    const spot = spots[slot];
    if (!spot) continue;
    const p = avg[spot];
    const chart = p ? (p.id.split('-')[1] as ChartSlot) : null;
    const side = slot === 'QB' || slot.startsWith('O') ? 'Offense' : 'Defense';
    out.push({ slot, label: chart && CHART_SLOTS[chart] ? `${side} · ${CHART_SLOTS[chart].label}` : `${side} · ${spot}`, position: p?.position ?? (side === 'Offense' ? 'WR' : 'LB') });
  }
  return out;
}
