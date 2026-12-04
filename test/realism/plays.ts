/**
 * Play harness (tests and tuning only, never shipped): one pass concept run many times, in a fixed spread of
 * situations, with franchise lineups, against the defensive coordinator's own calls and against each fixed counter-call.
 * Tallies yards a play, completions, sacks, throwaways and EPA a play (the engine's expected-points table).
 *
 * The two concepts the adaptive league copied league-wide are here as data (written the way `PlayProgram` stores
 * them: waypoints per slot, the QB's action, the reads), so the harness doesn't need the league code.
 */
import {
  COVERAGE_TYPES,
  DEFAULT_EPA_TABLE,
  DEFAULT_GAME_CONFIG,
  DEFAULT_ROUTES,
  applyPlay,
  callDefense,
  deepMerge,
  defenseLayer,
  expectedPoints,
  resolveConfig,
  runPlay,
  startSeries,
  type CoverageType,
  type DeepPartial,
  type DefenseCall,
  type GameConfig,
  type LayeredConfig,
  type PassPlayDef,
  type PathDef,
  type PathEnd,
  type PlaySetup,
  type PlayState,
  type ReceiverRole,
  type ReceiverSlot,
  type Waypoint,
} from '../../engine/src';
import { lineupFor, matchLineups } from '../../src/franchise';
import { withPersonnel } from '../../src/franchise/bridge';
import { leagueOf } from './harness';

/** A pass concept as the adaptive league stores one (see `src/league/adapt/program.ts` on the adaptive branch). */
export interface Concept {
  id: string;
  receivers: ReceiverRole[];
  routes: Partial<Record<ReceiverSlot, { waypoints: Waypoint[]; end: PathEnd }>>;
  qbSlideId: string;
  reads: ReceiverSlot[];
  /** Play action: the run the back fakes (absent = none). */
  fakeRunId?: string;
}

const DIG = { waypoints: [{ dx: 0, dy: 10 }, { dx: -10, dy: 10 }], end: 'continue' as const };
const DRAG = { waypoints: [{ dx: 0, dy: 2 }, { dx: -14, dy: 3 }], end: 'continue' as const };

/** `minneapolis_kodiaks.2030.2` ("Trident Fork"): a drop with a draw fake, two digs, a drag, a seam and the back to the flat. 11.2 y/play, +0.62 EPA. */
export const KODIAKS: Concept = {
  id: 'kodiaks',
  receivers: ['WR', 'WR', 'TE', 'WR', 'RB'],
  routes: {
    X: DIG,
    Z: DIG,
    H: DRAG,
    Y: { waypoints: [{ dx: -1, dy: 10 }, { dx: -2, dy: 30 }], end: 'continue' },
    RB: { waypoints: [{ dx: 5.2, dy: -2 }, { dx: 10, dy: 2 }], end: 'continue' },
  },
  qbSlideId: 'drop',
  fakeRunId: 'draw',
  reads: ['Z', 'H', 'Y', 'X', 'RB'],
};

/** `indianapolis_foresters.2028.2` ("Lantern Fork"): a drop, a dig, a corner, a drag, a 12-yard in and the back's wheel. 10.8 y/play, +0.50 EPA. */
export const FORESTERS: Concept = {
  id: 'foresters',
  receivers: ['WR', 'WR', 'TE', 'WR', 'RB'],
  routes: {
    X: DIG,
    Z: { waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }], end: 'continue' },
    H: DRAG,
    Y: { waypoints: [{ dx: 0, dy: 12 }, { dx: 9, dy: 12 }], end: 'continue' },
    RB: { waypoints: [{ dx: 4, dy: 1 }, { dx: 6, dy: 4 }, { dx: 6, dy: 25 }], end: 'continue' },
  },
  qbSlideId: 'drop',
  reads: ['Z', 'H', 'Y', 'X', 'RB'],
};

/** `toledo_ironworkers.2028.3` ("Hornet Split"): a drop with an inside-zone fake, a go, a dig, a drag, a seam and the flat. 13.2 y/play, +0.70 EPA. */
export const HORNET: Concept = {
  id: 'hornet',
  receivers: ['WR', 'WR', 'TE', 'WR', 'TE'],
  routes: {
    X: { waypoints: [{ dx: 1.9, dy: 31.9 }], end: 'continue' },
    Z: DIG,
    H: DRAG,
    Y: { waypoints: [{ dx: -1, dy: 10 }, { dx: -2, dy: 30 }], end: 'continue' },
    RB: { waypoints: [{ dx: 5, dy: 1 }, { dx: 10, dy: 2 }], end: 'continue' },
  },
  qbSlideId: 'drop',
  fakeRunId: 'insideZone',
  reads: ['H', 'Z', 'RB', 'Y', 'X'],
};


/** `grand_rapids_herons.2030.1` ("Mustang Hinge"): boot weak, two shallow crossers under an out-in and a corner. 10.4 y/play, +0.60 EPA in the league. */
export const HERONS: Concept = {
  id: 'herons',
  receivers: ['WR', 'WR', 'TE', 'WR', 'TE'],
  routes: {
    X: { waypoints: [{ dx: 0.2, dy: 10.3 }, { dx: -10, dy: 10 }], end: 'continue' },
    Z: { waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }], end: 'continue' },
    H: { waypoints: [{ dx: 0, dy: 2 }, { dx: -14, dy: 3 }], end: 'continue' },
    Y: { waypoints: [{ dx: 0, dy: 4 }, { dx: -14, dy: 5 }], end: 'continue' },
  },
  qbSlideId: 'bootWeak',
  reads: ['H', 'Y', 'X', 'Z', 'RB'],
};

/** `toledo_ironworkers.2029.0` ("Arrow Hinge"): boot strong, a go, two angled crossers, a sit and the back to the flat. 11.1 y/play, +0.53 EPA. */
export const TOLEDO: Concept = {
  id: 'toledo',
  receivers: ['WR', 'WR', 'TE', 'WR', 'WR'],
  routes: {
    X: { waypoints: [{ dx: 0, dy: 30 }], end: 'continue' },
    Z: { waypoints: [{ dx: 0, dy: 2 }, { dx: -6, dy: 8 }], end: 'continue' },
    H: { waypoints: [{ dx: 0, dy: 2 }, { dx: -6, dy: 8 }], end: 'continue' },
    Y: { waypoints: [{ dx: 0, dy: 10 }, { dx: -1, dy: 8, speed: 0.4 }], end: 'stop' },
    RB: { waypoints: [{ dx: 5, dy: 1 }, { dx: 10, dy: 2 }], end: 'continue' },
  },
  qbSlideId: 'bootStrong',
  reads: ['Z', 'H', 'X', 'Y', 'RB'],
};

/**
 * A staff-invented mesh with the Y on a seam and the back on a flat-to-wheel (the 32-team adaptive league, #88): three
 * verticals (the corner, the seam, the wheel) against two deep zones. Before the fix it gained 44 yards a snap against `zone`.
 */
export const WHEEL: Concept = {
  id: 'wheel',
  receivers: ['WR', 'WR', 'TE', 'WR', 'RB'],
  routes: {
    X: { waypoints: [{ dx: -2.6, dy: 8.2 }, { dx: -10, dy: 10 }], end: 'continue' },
    Z: { waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }], end: 'continue' },
    H: DRAG,
    Y: { waypoints: [{ dx: -1, dy: 10 }, { dx: -2, dy: 30 }], end: 'continue' },
    RB: { waypoints: [{ dx: 4, dy: 1 }, { dx: 6, dy: 4 }, { dx: 7, dy: 28.5 }], end: 'continue' },
  },
  qbSlideId: 'drop',
  reads: ['H', 'Y', 'Z', 'X', 'RB'],
};

/** The same league's other leader: a comeback, a post, a 12-yard out and a drag, the QB holding in the pocket. Before the fix, 22 yards a snap. */
export const POST_OUT: Concept = {
  id: 'postOut',
  receivers: ['WR', 'WR', 'TE', 'WR', 'RB'],
  routes: {
    X: { waypoints: [{ dx: 0, dy: 14 }, { dx: 3, dy: 11, speed: 0.6 }], end: 'stop' },
    Z: { waypoints: [{ dx: 0, dy: 10 }, { dx: -7, dy: 24 }], end: 'continue' },
    H: { waypoints: [{ dx: 0, dy: 12 }, { dx: 9, dy: 12 }], end: 'continue' },
    Y: DRAG,
  },
  qbSlideId: 'hold',
  reads: ['H', 'Y', 'X', 'Z', 'RB'],
};

const GO_WIDE = { waypoints: [{ dx: 4, dy: 1 }, { dx: 6, dy: 4 }, { dx: 6, dy: 25 }], end: 'continue' as const };
const CORNER = { waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }], end: 'continue' as const };
const CROSS = { waypoints: [{ dx: 0, dy: 4 }, { dx: -14, dy: 5 }], end: 'continue' as const };
const SLANT = { waypoints: [{ dx: 0, dy: 2 }, { dx: -6, dy: 8 }], end: 'continue' as const };

/**
 * `burlington_kudus.2032.1` (#94's 32-team run, the league's most-run play from season 7 on): the X releases to the
 * sideline and goes, under two shallow crossers, a slant and the back to the flat. Thrown at about 1.3 s; against two
 * deep the half is 16 yards inside him, against Cover 3 the corner split him with a seam (before `zone.deepCarry`).
 */
export const GO_CROSS: Concept = {
  id: 'goCross',
  receivers: ['WR', 'WR', 'TE', 'WR', 'RB'],
  routes: { X: GO_WIDE, Z: CROSS, H: SLANT, Y: CROSS, RB: { waypoints: [{ dx: 6, dy: 1.1 }, { dx: 10, dy: 2 }], end: 'continue' } },
  qbSlideId: 'drop',
  reads: ['Z', 'H', 'X', 'Y', 'RB'],
};

/** `seattle_muskoxen.2030.0`: the sideline go and two corner routes, a slant and a cross, two tight ends. */
export const GO_CORNERS: Concept = {
  id: 'goCorners',
  receivers: ['WR', 'WR', 'TE', 'TE', 'RB'],
  routes: { X: GO_WIDE, Z: CORNER, H: SLANT, Y: CROSS, RB: CORNER },
  qbSlideId: 'drop',
  reads: ['Z', 'H', 'X', 'Y', 'RB'],
};

/** `las_vegas_wardens.2030.1` (dagger and a wheel): a dig under the Y's seam, a corner, a drag and the back's wheel up the sideline. */
export const DAGGER: Concept = {
  id: 'dagger',
  receivers: ['WR', 'WR', 'TE', 'WR', 'RB'],
  routes: { X: DIG, Z: CORNER, H: DRAG, Y: { waypoints: [{ dx: -1, dy: 10 }, { dx: -2, dy: 30 }], end: 'continue' }, RB: GO_WIDE },
  qbSlideId: 'drop',
  reads: ['Z', 'H', 'Y', 'X', 'RB'],
};

/** Every adaptive-league concept in the harness: the boots (#82's run), the drop-back crossers that took over after it, and the sideline-go and dagger concepts after those (#94's run). */
export const LEAGUE_CONCEPTS: Concept[] = [HERONS, TOLEDO, KODIAKS, FORESTERS, HORNET, WHEEL, POST_OUT, GO_CROSS, GO_CORNERS, DAGGER];

const BASE_RECEIVERS: ReceiverRole[] = ['WR', 'WR', 'TE', 'WR', 'RB'];

/** The config layer that makes `c` the book's only play (id `c.id`). */
export function conceptLayer(c: Concept): DeepPartial<LayeredConfig> {
  const routes: PathDef[] = [];
  const ids: PassPlayDef['routes'] = {};
  for (const [slot, r] of Object.entries(c.routes) as [ReceiverSlot, { waypoints: Waypoint[]; end: PathEnd }][]) {
    const id = `${c.id}#${slot}`;
    ids[slot] = id;
    routes.push({ id, label: id, mirror: true, end: r.end, waypoints: r.waypoints.map((w) => ({ ...w })) });
  }
  const def: PassPlayDef = { id: c.id, label: c.id, type: 'pass', routes: ids, qbSlideId: c.qbSlideId, fake: c.fakeRunId ? { runId: c.fakeRunId } : null, depth: 'deep', reads: c.reads };
  return {
    formation: { receiverRoles: [...c.receivers, ...BASE_RECEIVERS], qbDepthYds: 5 },
    routes: { entries: [...DEFAULT_ROUTES.entries, ...routes] },
    plays: { entries: [def] },
  } as DeepPartial<LayeredConfig>;
}

/** What a play is called against: the coordinator's call (`default`), or one coverage with or without a blitz. */
export type CallKind = 'default' | `${CoverageType}${'' | '+blitz'}`;
export const COUNTER_CALLS: CallKind[] = [...COVERAGE_TYPES.flatMap((c) => [c, `${c}+blitz`] as CallKind[])];

export interface PlayTally {
  n: number;
  yds: number;
  attempts: number;
  completions: number;
  sacks: number;
  throwaways: number;
  interceptions: number;
  scrambles: number;
  epa: number;
}

export const emptyTally = (): PlayTally => ({ n: 0, yds: 0, attempts: 0, completions: 0, sacks: 0, throwaways: 0, interceptions: 0, scrambles: 0, epa: 0 });

const TOUCHDOWN_POINTS = 6.95;

/**
 * `snaps` snaps of `playId` (a play in `layer`'s book, or the default book's) against `call`. Situations cycle through
 * downs 1–3, 10/7/4/2 to go, and the field between the 20 and the 80; lineups cycle through the league's teams.
 */
export function runConcept(playId: string, layer: DeepPartial<LayeredConfig>, call: CallKind, snaps: number, seed = 1, overrides: DeepPartial<GameConfig> = {}, onSnap?: (end: PlayState) => void, onTick?: (s: PlayState, i: number) => void): PlayTally {
  const base = deepMerge(DEFAULT_GAME_CONFIG, overrides);
  const withPlay = resolveConfig(base, layer);
  const state = leagueOf(1);
  const teams = state.league.teams.map((t) => t.id);
  const t = emptyTally();
  for (let i = 0; i < snaps; i++) {
    const s = (Math.imul(seed, 7919) + Math.imul(i + 1, 2654435761)) >>> 0;
    const down = 1 + (i % 3), ytg = 20 + ((i * 17) % 61), distance = Math.min([10, 7, 4, 2][i % 4]!, ytg);
    const series0 = startSeries(withPlay);
    const series = { ...series0, drive: { ...series0.drive, down, distance, yardsToGoal: ytg } };
    const setup: PlaySetup = { seed: s, down, distance, yardsToGoal: ytg, spotX: series.drive.spotX };
    const coordinator = callDefense(setup, withPlay, s * 7);
    const [cov, blitz] = call.split('+') as [string, string | undefined];
    const dc: DefenseCall = call === 'default' ? coordinator : { packageId: coordinator.packageId, coverage: cov as CoverageType, blitzers: blitz ? 1 : 0 };
    const pc = resolveConfig(base, layer, defenseLayer(dc));
    const home = teams[i % teams.length]!, away = teams[(i * 7 + 3) % teams.length]!;
    const lineups = matchLineups(state, home, home === away ? teams[(i + 1) % teams.length]! : away)!;
    const pkg = pc.formation.defensePackageId;
    const p = withPersonnel(pc, setup, lineupFor(lineups[0], 'offense', setup, pkg), lineupFor(lineups[1], 'defense', setup, pkg));
    const r = runPlay({ config: pc, setup: p.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], ...(onTick ? { inputsAt: (st: PlayState) => (onTick(st, i), []) } : {}), log: false });
    const res = r.state.result!;
    onSnap?.(r.state);
    t.n++;
    t.yds += res.yards;
    if (res.reason === 'sack') t.sacks++;
    else if (res.reason === 'throwaway') {
      t.throwaways++;
      t.attempts++;
    } else if (res.kind === 'run') t.scrambles++;
    else {
      t.attempts++;
      if (res.kind === 'receiverWins') t.completions++;
      if (res.kind === 'defenderWins') t.interceptions++;
    }
    const after = applyPlay(series, r.state, pc);
    const out = after.last?.outcome;
    const ep0 = expectedPoints(DEFAULT_EPA_TABLE, down, distance, ytg);
    const nd = after.drive;
    const ep1 = expectedPoints(DEFAULT_EPA_TABLE, nd.down, nd.distance, nd.yardsToGoal);
    t.epa += out === 'touchdown' ? TOUCHDOWN_POINTS - ep0 : out === 'safety' ? -2 - ep0 : (nd.offense === series.drive.offense ? ep1 : -ep1) - ep0;
  }
  return t;
}

export interface TallyRates { n: number; ypp: number; cmp: number; sack: number; away: number; int: number; epa: number }

export const ratesOfTally = (t: PlayTally): TallyRates => ({
  n: t.n,
  ypp: t.yds / Math.max(1, t.n),
  cmp: (100 * t.completions) / Math.max(1, t.attempts),
  sack: (100 * t.sacks) / Math.max(1, t.n),
  away: (100 * t.throwaways) / Math.max(1, t.n),
  int: (100 * t.interceptions) / Math.max(1, t.n),
  epa: t.epa / Math.max(1, t.n),
});

export const addTally = (a: PlayTally, b: PlayTally): PlayTally => {
  const o = emptyTally();
  for (const k of Object.keys(o) as (keyof PlayTally)[]) o[k] = a[k] + b[k];
  return o;
};
