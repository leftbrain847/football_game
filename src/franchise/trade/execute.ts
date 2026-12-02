/**
 * Carry out an agreed trade: players change rosters, picks change owners. Pure; throws if either side doesn't hold
 * what it gives (the verdict from `evaluateTrade` is the caller's to check first).
 */
import { autoFillChart, depthDataOf, PACKAGE_IDS, PACKAGES, writeChart, type TeamChart } from '../chart';
import { assignPlayer } from '../roster';
import type { FranchiseState, TeamId } from '../types';
import { holderOf, ledgerOf, pickId, type Asset } from './assets';
import { DEFAULT_TRADE_CONFIG, type TradeConfig } from './config';
import type { TradeSides } from './evaluate';

/** Drop players who left from a team's stored chart and refill the holes (a team without a stored chart derives one). */
function scrubChart(state: FranchiseState, teamId: TeamId): FranchiseState {
  const stored = depthDataOf(state).teams[teamId], active = new Set(state.rosters[teamId]?.active ?? []);
  if (!stored) return state;
  const packages = { ...stored.packages };
  for (const pkg of PACKAGE_IDS) {
    const pc = { ...packages[pkg] };
    for (const slot of PACKAGES[pkg].slots) if (pc[slot]) pc[slot] = pc[slot]!.filter((id) => active.has(id));
    packages[pkg] = pc;
  }
  const chart: TeamChart = autoFillChart(state, teamId, { ...stored, packages }, PACKAGE_IDS, { onlyEmpty: true });
  return writeChart(state, teamId, chart);
}

/** The franchise after the trade: `t.teamId` sends `t.gives` to `t.otherTeamId` and gets `t.gets` back. */
export function executeTrade(state: FranchiseState, t: TradeSides, cfg: TradeConfig = DEFAULT_TRADE_CONFIG): FranchiseState {
  const sides: [Asset[], TeamId, TeamId][] = [[t.gives, t.teamId, t.otherTeamId], [t.gets, t.otherTeamId, t.teamId]];
  for (const [assets, from] of sides) for (const a of assets) if (holderOf(state, a, cfg) !== from) throw new Error(`${from} doesn't hold ${a.kind === 'player' ? a.playerId : pickId(a)}`);
  let s = state;
  const owners = { ...ledgerOf(state).pickOwners };
  for (const [assets, , to] of sides) for (const a of assets) {
    if (a.kind === 'player') s = assignPlayer(s, a.playerId, to);
    else if (a.originalTeamId === to) delete owners[pickId(a)];
    else owners[pickId(a)] = to;
  }
  s = { ...s, extra: { ...s.extra, trade: { ...ledgerOf(s), pickOwners: owners } } };
  return scrubChart(scrubChart(s, t.teamId), t.otherTeamId);
}
