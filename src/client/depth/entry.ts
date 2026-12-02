/**
 * The franchise entry: the one seam between the title menu and franchise screens. Today it opens the depth chart
 * for a league team, on the league's generated rosters (the same ones games use, so changes show on the field).
 * When a franchise hub lands (season-ui), it takes this seam and links the depth chart from there.
 */
import { leagueRosters, setLeagueRosters } from '../game/pick';
import { openDepthChart } from './screen';

export function openFranchise(onExit: () => void): void {
  const state = leagueRosters();
  openDepthChart({ state, teamId: state.userTeamId ?? state.league.teams[0]!.id, onChange: setLeagueRosters, onExit });
}
