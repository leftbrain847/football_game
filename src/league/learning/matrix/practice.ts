/**
 * Snaps for the matrix: any play against any defensive call, with everything else held still. The same pairs of teams,
 * downs and distances and luck for every play; each is run as well as the league runs it and known as well as defenses
 * know it (`Polish`), the same on all its snaps. Pure and seeded.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, defenseLayer, resolveConfig, startSeries, type DeepPartial, type GameConfig, type PlaySetup, type ResolvedConfig } from '../../../../engine/src';
import { lineupFor, matchLineups, withPersonnel } from '../../../franchise';
import { deriveSeed } from '../../../franchise/seeds';
import type { FranchiseState, TeamId } from '../../../franchise/types';
import type { GameSimConfig } from '../../config';
import type { EpModel, EpaConfig } from '../../adapt/epa';
import { repEpa, type Rep } from '../../adapt/practice_rep';
import { callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from '../../adapt/program';
import { familiarityLayerOf } from '../../adapt/staff';
import type { MatrixConfig } from './config';
import type { MatrixCall } from './table';

/** How well a play is run, and how well defenses know it (0 to 1). */
export interface Polish { mastery: number; familiarity: number }

export interface MatrixPrep {
  base: GameConfig;
  rc: ResolvedConfig;
  pairs: NonNullable<ReturnType<typeof matchLineups>>[];
  /** Who the pairs are, `offense>defense` each: kept with the results. */
  lineupId: string;
  spotX: number;
}

/** What every snap shares: the rules laid out and the pairs of teams that take the snaps. */
export function matrixPrep(state: FranchiseState, rules: DeepPartial<GameConfig>, game: Pick<GameSimConfig, 'engine'>, cfg: Pick<MatrixConfig, 'lineups'>): MatrixPrep {
  const base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules), rc = resolveConfig(base);
  // Spread over the league by id: nobody is picked for being good, and it is the same every time it's asked.
  const ids = state.league.teams.map((t) => t.id).filter((t) => state.rosters[t] && state.depthCharts[t]).sort();
  const n = Math.min(cfg.lineups, ids.length), names: [TeamId, TeamId][] = [];
  for (let k = 0; k < n; k++) { const i = Math.floor((k * ids.length) / n); names.push([ids[i]!, ids[(i + Math.max(1, ids.length >> 1)) % ids.length]!]); }
  const pairs = names.flatMap(([o, d]) => { const l = matchLineups(state, o, d); return l ? [l] : []; });
  return { base, rc, pairs, lineupId: names.map((p) => p.join('>')).join(','), spotX: startSeries(rc).drive.spotX };
}

/** The men the coordinator's own rule sends out against a play's receivers. */
export function packageAgainst(play: PlayProgram, base: GameConfig): string {
  const c = base.defenseCaller, wides = play.formation.receivers.filter((r) => r === 'WR').length;
  return c.packageByReceivers[Math.min(wides, c.packageByReceivers.length - 1)] ?? c.shortYardagePackage;
}

/** Snap `i`'s down, distance and spot: they cycle, so every play gets the same ones. Coprime steps: no spot always meets one down. */
export function matrixSetup(i: number, seed: number, spotX: number): PlaySetup {
  const ytg = 20 + ((i * 17) % 61);
  return { seed, down: 1 + (i % 3), distance: Math.min([10, 7, 4, 2][Math.floor(i / 3) % 4]!, ytg), yardsToGoal: ytg, spotX };
}

/** Snap `i` of `stage` laid out: `stage` keeps the snaps that score a pattern apart from the ones that found it. */
export function matrixRep(prep: MatrixPrep, play: PlayProgram, call: MatrixCall, seed: number, stage: string, i: number, at: Polish): Rep | null {
  const pair = prep.pairs[i % Math.max(1, prep.pairs.length)];
  if (!pair) return null;
  const s = deriveSeed(seed, 'matrix', stage, i), setup = matrixSetup(i, s, prep.spotX);
  const known = at.familiarity === 0.5 ? {} : familiarityLayerOf(at.familiarity, prep.base);
  const config = resolveConfig(prep.base, compileProgram(play, at.mastery, s ^ 0x2545f491), defenseLayer({ ...call, packageId: packageAgainst(play, prep.base) }), known);
  const pkg = config.formation.defensePackageId;
  const p = withPersonnel(config, setup, lineupFor(pair[0], 'offense', setup, pkg), lineupFor(pair[1], 'defense', setup, pkg));
  return { drive: prep.rc, config, setup: p.setup, inputs: callInputs(play.id, carrierIdOf(play), motionsOf(play)) };
}

/** Plays the snap; what it was worth to the offense. */
export function matrixSnap(prep: MatrixPrep, play: PlayProgram, call: MatrixCall, seed: number, stage: string, i: number, ep: EpModel, at: Polish, epa?: EpaConfig): number {
  const rep = matrixRep(prep, play, call, seed, stage, i, at);
  return rep ? repEpa(rep, ep, epa) : 0;
}
