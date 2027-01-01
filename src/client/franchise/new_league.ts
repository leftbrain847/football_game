/** A league as the new-franchise screen makes it: its rosters, what his staff decides, and what it learns by. Pure. */
import { startFranchise, type FranchiseState, type StartMode } from '../../franchise';
import { withNewDecides } from '../../league/decide';
import { withNewLearning } from '../../league/learning/made_on';
import type { LeagueSpec } from '../../teams';

export const newLeague = (seed: number, mode: StartMode, league: LeagueSpec, team: string): FranchiseState =>
  withNewLearning(withNewDecides(startFranchise(seed, mode, { leagueSpec: league, userTeamId: team, pastDrafts: mode === 'pre_draft' ? 'to_come' : 'held' })));
