/**
 * The user's defense designs in the franchise (Q9 part 3a-iii PR 5): the franchise-level calls over the league's defense
 * book (./adapt/defense_book.ts), as `designs.ts` does for plays. The book lives in the saved league's adapt state, so a
 * save without one loads as empty. Pure.
 */
import type { FranchiseState, TeamId } from '../franchise/types';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig, type AdaptState } from './adapt/learn';
import { DEFAULT_DEFENSE_BOOK, defenseBookOf, defenseEntriesOf, giveDefense, newDefenseId, setDefenseUse, takeBackDefense, teamsWithDefense, type DefenseBookConfig, type DefenseBookEntry, type DefenseUse } from './adapt/defense_book';
import type { DefenseDesign } from './adapt/defense_design';
import { leagueRulesOf } from './designs';
import { adaptNow, inBothMemories, leagueFor, leagueOf, withLeague } from './saved';

export type GiveDefenseResult = { ok: true; state: FranchiseState; teams: TeamId[] } | { ok: false; reasons: string[] };

/** A fresh design id (`def.<n>`), and the franchise with the counter moved on (the league's save made if it has none yet). */
export function newDefenseDesignId(state: FranchiseState, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, cfg: DefenseBookConfig = DEFAULT_DEFENSE_BOOK): { id: string; state: FranchiseState } | { reasons: string[] } {
  const league = leagueFor(state, acfg);
  if (!league.adapt) return { reasons: [cfg.text.noLeague] };
  const n = newDefenseId(league.adapt);
  return { id: n.id, state: withLeague(state, inBothMemories(league, (a) => newDefenseId(a).adapt)) };
}

/** Give a defense design to these teams (only a legal one goes in; the league's rules judge it). `use`: when their staffs play it. */
export function giveDefenseDesign(state: FranchiseState, design: DefenseDesign, teams: readonly TeamId[], acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, cfg: DefenseBookConfig = DEFAULT_DEFENSE_BOOK, use?: DefenseUse): GiveDefenseResult {
  const league = leagueFor(state, acfg);
  if (!league.adapt) return { ok: false, reasons: [cfg.text.noLeague] };
  const r = giveDefense(league.adapt, design, teams, state.clock.year, leagueRulesOf(state), state.userTeamId ?? null, cfg, use);
  if (!r.ok) return r;
  const given = (a: AdaptState): AdaptState => { const x = giveDefense(a, design, teams, state.clock.year, leagueRulesOf(state), state.userTeamId ?? null, cfg, use); return x.ok ? x.adapt : a; };
  return { ok: true, state: withLeague(state, inBothMemories(league, given)), teams: r.teams };
}

/** Say when and how often your staff plays a design in your book. */
export function useDefenseDesign(state: FranchiseState, id: string, use: DefenseUse): FranchiseState {
  const league = leagueOf(state), team = state.userTeamId;
  return league?.adapt && team ? withLeague(state, inBothMemories(league, (a) => setDefenseUse(a, id, team, use))) : state;
}

/** Take the user's gift of this design back out of these teams' books (out of your own, one your staff copied too). */
export function takeBackDefenseDesign(state: FranchiseState, id: string, teams: readonly TeamId[]): FranchiseState {
  const league = leagueOf(state);
  if (!league?.adapt) return state;
  return withLeague(state, inBothMemories(league, (a) => takeBackDefense(a, id, teams, state.userTeamId ?? null)));
}

/** A team's defense book, in order (empty when the team or the league has none). */
export const defenseBookEntries = (state: FranchiseState, team: TeamId): readonly DefenseBookEntry[] => {
  const st = adaptNow(state)?.staffs[team];
  return st ? defenseEntriesOf(st) : [];
};

/** The designs the league knows (every one given or copied since), by id. */
export const defenseDesignsOf = (state: FranchiseState): DefenseDesign[] => {
  const a = adaptNow(state);
  return a ? Object.values(defenseBookOf(a).lore).map((l) => l.design).sort((x, y) => (x.id < y.id ? -1 : 1)) : [];
};

/** The teams whose books hold this design. */
export const teamsWithDefenseDesign = (state: FranchiseState, id: string): TeamId[] => {
  const a = adaptNow(state);
  return a ? teamsWithDefense(a, id) : [];
};
