/**
 * The film a league's expected points start from when it has too little of its own under its rules
 * (./adapt/ep_table.ts, docs/decisions/one_expected_points.md): a quick seeded sim of league games under those rules,
 * its snaps counted as the season's are (`Tape.ep`: each snap's next score, in the points the rules put on the
 * scoreboard, a house rule's included). `seasonEp` is the model a season's games are played with: the league's film
 * while it was shot under the rules in force, plus the bootstrap while that film is thin. Pure and seeded: the same
 * league, rules and year give the same model, so nothing of it is saved (a season's own film replaces it).
 */
import { deriveSeed } from '../franchise/seeds';
import type { FranchiseState } from '../franchise/types';
import type { AdaptState } from './adapt/learn';
import { refitEp, type EpModel } from './adapt/epa';
import { DEFAULT_ONE_EP, epSamples, type OneEpConfig } from './adapt/ep_table';
import type { GameSimConfig } from './config';
import { playGame } from './match';

/**
 * `games` seeded games between the league's own teams (in id order, round and round) under `game` (the league's game
 * config with its rules merged in), called by the engine's callers and valued by the engine's own table (the switch
 * is off inside: the sim must not need the model it is for). Returns their EP samples.
 */
export function bootstrapEp(state: FranchiseState, game: GameSimConfig, seed: number, games: number): EpModel {
  const teams = state.league.teams.map((t) => t.id), plain: GameSimConfig = { ...game, oneEp: { ...DEFAULT_ONE_EP, enabled: false } };
  let ep: EpModel = {};
  if (teams.length < 2) return ep;
  for (let i = 0; i < games; i++) {
    const home = teams[(2 * i) % teams.length]!, away = teams[(2 * i + 1) % teams.length]!;
    ep = refitEp(ep, playGame(state, home, away, deriveSeed(seed, 'ep-bootstrap', i), { config: plain }).tape.ep, 1);
  }
  return ep;
}

/**
 * The expected points a season is played with. `adapt.ep` counts only while `adapt.rulesKey` (the rules its newest
 * film was shot under) is the rules now in force; film shot under other rules says nothing certain about these, so
 * the season starts from the bootstrap alone. Enough film (`bootstrap.untilSnaps`): the film itself.
 */
export function seasonEp(state: FranchiseState, adapt: Pick<AdaptState, 'ep' | 'rulesKey'> | null, rulesKey: string, game: GameSimConfig, one: OneEpConfig = game.oneEp ?? DEFAULT_ONE_EP): EpModel {
  const film = adapt && adapt.rulesKey === rulesKey ? adapt.ep : {};
  if (!one.enabled || one.bootstrap.games <= 0 || epSamples(film) >= one.bootstrap.untilSnaps) return film;
  return refitEp(film, bootstrapEp(state, game, deriveSeed(state.seed, 'ep', state.clock.year), one.bootstrap.games), 1);
}
