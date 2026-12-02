import { baselineRatings, generateFranchise, type FranchiseState, type Player } from '../../../src/franchise';
import { buildTable, sourceFromFranchise, type ExploreSource, type Table } from '../../../src/franchise/explore';

let league: { state: FranchiseState; table: Table } | null = null;

/** One generated league (~2,200 players), built once per test file. */
export function bigLeague(): { state: FranchiseState; table: Table } {
  if (!league) {
    const state = generateFranchise(2026, { userTeamId: null });
    league = { state, table: buildTable(sourceFromFranchise(state)) };
  }
  return league;
}

/** A hand-made player: league-average at his position unless told otherwise. */
export function player(id: string, over: Partial<Player> = {}): Player {
  const position = over.position ?? 'RB';
  return {
    id, firstName: 'Test', lastName: id, position, jersey: 20, birthYear: 2000, experience: 3, heightIn: 71, weightLb: 215, handedness: 'R',
    origin: 'Test State', ratings: baselineRatings(position), potential: 70, devCurve: 'standard',
    personality: { workEthic: 50, composure: 50, leadership: 50, loyalty: 50, ambition: 50 }, traits: [], draft: null, injury: null, contract: null,
    ...over,
  };
}

/** A small source over hand-made players: all on team T1 unless `teams` says otherwise. */
export function smallSource(players: Player[], o: Partial<ExploreSource> & { teams?: Record<string, string | null> } = {}): ExploreSource {
  const { teams, ...rest } = o;
  return {
    players, year: 2026, userTeamId: 'T1', teamOf: (id) => (teams && id in teams ? teams[id]! : 'T1'), teamLabel: (t) => t, ...rest,
  };
}
