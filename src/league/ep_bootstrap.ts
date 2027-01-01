/**
 * The film a league's expected points start from when it has too little of its own under its rules
 * (./adapt/ep_table.ts, docs/decisions/one_expected_points.md): a quick seeded sim of league games under those rules,
 * its snaps counted as the season's are (`Tape.ep`: each snap's next score, in the points the rules put on the
 * scoreboard, a house rule's included). `seasonBoot` runs it once as a season starts and its samples are kept with the
 * season; `seasonEp` is the model the season's games are played with: the league's film of this game plus that kept
 * bootstrap. Pure and seeded.
 */
import { deriveSeed } from '../franchise/seeds';
import type { FranchiseState, TeamId } from '../franchise/types';
import type { AdaptState } from './adapt/learn';
import { refitEp, type EpModel } from './adapt/epa';
import { DEFAULT_ONE_EP, epRulesKey, epSamples, type OneEpConfig } from './adapt/ep_table';
import type { GameSimConfig } from './config';
import { playGame } from './match';

/**
 * `games` seeded games between the league's own teams (in id order, round and round) under `game` (the league's game
 * config with its rules merged in), called by the engine's callers and valued by the engine's own table (the switch
 * is off inside: the sim must not need the model it is for). Returns their EP samples.
 */
export function bootstrapEp(state: FranchiseState, game: GameSimConfig, seed: number, games: number): EpModel {
  const run = bootstrapping(state, game, seed, games);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}

/** How far a bootstrap sim is: `done` of its `games` played. */
/** `traits`: the teams' practice (./trait_practice.ts) under the house rules or the changed physics, or their trial of the game as it now is (./learning/trial.ts), `done` of `games` (100) its share. */
export interface EpLearning { done: number; games: number; traits?: 'rules' | 'physics' | 'trial' }

/** One practice game of a bootstrap sim: who plays whom, and its seed. Plain data (a worker can be sent it). */
export interface BootJob { home: TeamId; away: TeamId; seed: number }

/** A bootstrap sim's games, in the order their samples are folded (`foldBootstrap`). They don't depend on each other. */
export function bootstrapJobs(state: FranchiseState, seed: number, games: number): BootJob[] {
  const teams = state.league.teams.map((t) => t.id);
  if (teams.length < 2) return [];
  return Array.from({ length: games }, (_, i) => ({ home: teams[(2 * i) % teams.length]!, away: teams[(2 * i + 1) % teams.length]!, seed: deriveSeed(seed, 'ep-bootstrap', i) }));
}

/** Play one of them, here or in a worker (./remote.ts): its EP samples. */
export function playBootstrapGame(state: FranchiseState, game: GameSimConfig, job: BootJob): EpModel {
  const plain: GameSimConfig = { ...game, oneEp: { ...DEFAULT_ONE_EP, enabled: false } };
  return playGame(state, job.home, job.away, job.seed, { config: plain }).tape.ep;
}

/** The bootstrap's samples from its games', in job order. */
export const foldBootstrap = (samples: readonly EpModel[]): EpModel => samples.reduce<EpModel>((ep, s) => refitEp(ep, s, 1), {});

/** `bootstrapEp` a game at a time: each `next()` plays one game and yields how far it is (a screen stays alive between). */
export function* bootstrapping(state: FranchiseState, game: GameSimConfig, seed: number, games: number): Generator<EpLearning, EpModel, void> {
  const jobs = bootstrapJobs(state, seed, games), samples: EpModel[] = [];
  for (const job of jobs) {
    samples.push(playBootstrapGame(state, game, job));
    yield { done: samples.length, games };
  }
  return foldBootstrap(samples);
}

/** A season's start for expected points: the game it is about (`epRulesKey`) and the bootstrap's samples (empty: none was needed). */
export interface SeasonBoot { key: string; boot: EpModel }

/** The league's film of the game `key` names: `adapt.ep` while that is the game it was shot in, else none. */
const filmOf = (adapt: Pick<AdaptState, 'ep' | 'epKey'> | null, key: string): EpModel => (adapt && adapt.epKey === key ? adapt.ep : {});

/**
 * Work out a season's start, once: the bootstrap sim under `game` when the league's film of that game holds fewer than
 * `bootstrap.untilSnaps` samples, else nothing. The one place the sim is run. Its result is kept (the world, the
 * season and so its checkpoint: `LeagueWorld.ep`, `LeagueSeason.ep`) and read from there, so a season opened again,
 * resumed, recalled or rewound never runs it again, and nothing that changes after the season starts (a depth chart,
 * a trade, an injury) can change the table its remaining games are played on.
 */
export function seasonBoot(state: FranchiseState, adapt: Pick<AdaptState, 'ep' | 'epKey'> | null, game: GameSimConfig, one: OneEpConfig = game.oneEp ?? DEFAULT_ONE_EP): SeasonBoot {
  const run = seasonBooting(state, adapt, game, one);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}

/** Would `seasonBoot` have to run its sim (the league's film of this game is thin)? Cheap: reads only. */
export function bootDue(adapt: Pick<AdaptState, 'ep' | 'epKey'> | null, game: GameSimConfig, one: OneEpConfig = game.oneEp ?? DEFAULT_ONE_EP): boolean {
  return one.bootstrap.games > 0 && epSamples(filmOf(adapt, epRulesKey(game.engine))) < one.bootstrap.untilSnaps;
}

/** The sim `seasonBooting` would run: its seed and size (`bootstrapJobs`). */
const simOf = (state: FranchiseState, one: OneEpConfig): { seed: number; games: number } => ({ seed: deriveSeed(state.seed, 'ep', state.clock.year), games: one.bootstrap.games });

// The same league (the very same players, rosters and depth charts), game, year and size: the same sim, so its
// result is handed back (a host that asks again before it has saved the world: a game screen opened twice).
const memoId = (state: FranchiseState, game: GameSimConfig, one: OneEpConfig): string => `${state.seed}|${state.clock.year}|${epRulesKey(game.engine)}|${one.bootstrap.games}|${JSON.stringify(game.injury)}|${JSON.stringify(game.rotation)}`;
function remembered(state: FranchiseState, game: GameSimConfig, one: OneEpConfig): EpModel | undefined {
  const had = memo.get(state.players);
  return had && had.id === memoId(state, game, one) && had.rosters === state.rosters && had.depthCharts === state.depthCharts && had.league === state.league && had.extra === state.extra ? had.boot : undefined;
}

/**
 * For a host that plays the practice games itself (the app's workers): the sim `seasonBooting` would run now, or null
 * when it would run none (no sim needed, or its result is already in hand). Hand it the folded result as `played`.
 */
export function bootToPlay(state: FranchiseState, adapt: Pick<AdaptState, 'ep' | 'epKey'> | null, game: GameSimConfig, one: OneEpConfig = game.oneEp ?? DEFAULT_ONE_EP): { seed: number; games: number } | null {
  return bootDue(adapt, game, one) && !remembered(state, game, one) ? simOf(state, one) : null;
}

/**
 * `seasonBoot` a game at a time (`bootstrapping`): yields after each bootstrap game, none when no sim is needed or its
 * result is already in hand (`played`: the sim `bootToPlay` named, run by the caller). The same result as
 * `seasonBoot`, which runs this to its end.
 */
export function* seasonBooting(state: FranchiseState, adapt: Pick<AdaptState, 'ep' | 'epKey'> | null, game: GameSimConfig, one: OneEpConfig = game.oneEp ?? DEFAULT_ONE_EP, played?: EpModel): Generator<EpLearning, SeasonBoot, void> {
  const key = epRulesKey(game.engine);
  if (!bootDue(adapt, game, one)) return { key, boot: {} };
  const had = remembered(state, game, one);
  if (had) return { key, boot: had };
  const sim = simOf(state, one);
  const boot = played ?? (yield* bootstrapping(state, game, sim.seed, sim.games));
  memo.set(state.players, { id: memoId(state, game, one), rosters: state.rosters, depthCharts: state.depthCharts, league: state.league, extra: state.extra, boot });
  return { key, boot };
}

/** `seasonBoot`'s last result per league (by its players object: gone when the league is). Only saves work: the result is the sim's. */
const memo = new WeakMap<object, { id: string; rosters: unknown; depthCharts: unknown; league: unknown; extra: unknown; boot: EpModel }>();

/**
 * The expected points a season's games are played with: the league's film of this game plus the season's kept
 * bootstrap. Reads only; `start` must be for this game (`key`), else it counts for nothing.
 */
export function seasonEp(adapt: Pick<AdaptState, 'ep' | 'epKey'> | null, start: SeasonBoot | undefined, key: string): EpModel {
  const film = filmOf(adapt, key);
  return start && start.key === key && Object.keys(start.boot).length ? refitEp(film, start.boot, 1) : film;
}
