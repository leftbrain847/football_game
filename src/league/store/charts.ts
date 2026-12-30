/**
 * The depth chart a team plays right now, on the franchise (pure). A staff may change its chart in season
 * (../usage/inseason.ts): the change lives with the season (`LeagueSeason.charts`) and the games play it over the
 * franchise's own chart. So an edit has to start from that chart and take its place, or the season's would go on
 * being played over the edit for the rest of the year. Before any edit to a team's chart, take its chart through here.
 */
import { depthDataOf, teamChart, writeChart } from '../../franchise/chart/chart';
import type { FranchiseState, TeamId } from '../../franchise/types';
import { withCharts } from '../usage/inseason';
import { checkpointIn, withCheckpoint } from './rewind';

/** The team's season chart, if its staff changed one this year and there are games left to play it in. */
export function seasonChartOf(state: FranchiseState, team: TeamId) {
  const cp = checkpointIn(state);
  if (!cp || cp.year !== state.clock.year || cp.season.champion) return null;
  return cp.season.charts?.[team] ?? null;
}

/**
 * The franchise with the chart `team` plays now as its own, and no longer in the season: the same games as before,
 * and whatever is edited on it next is what the team plays. A staff that never changed it: the franchise as it is.
 * Locked spots stay locked.
 */
export function withChartInForce(state: FranchiseState, team: TeamId): FranchiseState {
  const chart = seasonChartOf(state, team), cp = checkpointIn(state);
  if (!chart || !cp) return state;
  const { [team]: _mine, ...charts } = cp.season.charts!, locks = depthDataOf(state).teams[team]?.locks ?? {};
  // The year can't be played again from its start: the season no longer says which chart its staff gave it.
  const { from: _from, ...rest } = cp;
  const out = withCheckpoint(withCharts(state, { [team]: chart }), { ...rest, season: { ...cp.season, charts } });
  return Object.values(locks).some((l) => l?.length) ? writeChart(out, team, { ...teamChart(out, team), locks }) : out;
}
