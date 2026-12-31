/**
 * Carry out an agreed trade: players change rosters, picks change owners, and a team pushed past the active roster
 * limit releases players to get back under it (the verdict already charged the AI for that cut). Pure; throws if
 * either side doesn't hold what it gives (the verdict from `evaluateTrade` is the caller's to check first).
 */
import { autoFillChart, depthDataOf, PACKAGE_IDS, PACKAGES, writeChart, type TeamChart } from '../chart';
import { DEFAULT_ROSTER_CONFIG, type RosterConfig } from '../config';
import { overall } from '../player';
import { pinsOf } from '../pins';
import { assignPlayer, releasePlayer } from '../roster';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { holderOf, ledgerOf, pickId, type Asset } from './assets';
import { DEFAULT_TRADE_CONFIG, type TradeConfig } from './config';
import type { TradeSides } from './evaluate';

/** Drop players who left from a team's stored chart and refill the holes (a team without a stored chart derives one). */
export function scrubChart(state: FranchiseState, teamId: TeamId): FranchiseState {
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

/**
 * Who a team releases to get back to the roster limit after taking in `incoming`: its own choice in `prefer` first,
 * then its lowest-rated players (never a player it just received).
 */
export function cutsFor(state: FranchiseState, teamId: TeamId, incoming: readonly PlayerId[], prefer: readonly PlayerId[] = [], roster: RosterConfig = DEFAULT_ROSTER_CONFIG): PlayerId[] {
  const active = state.rosters[teamId]?.active ?? [], over = active.length - roster.activeMax;
  if (over <= 0) return [];
  const own = active.filter((id) => !incoming.includes(id));
  // A pinned player (📌) is cut only when nobody else is left to cut.
  const pinned = new Set(pinsOf(state, teamId).map((p) => p.id));
  const rest = own.filter((id) => !prefer.includes(id)).sort((a, b) => Number(pinned.has(a)) - Number(pinned.has(b)) || overall(state.players[a]!) - overall(state.players[b]!) || (a < b ? -1 : 1));
  return [...prefer.filter((id) => own.includes(id)), ...rest].slice(0, over);
}

/**
 * The franchise after the trade: `t.teamId` sends `t.gives` to `t.otherTeamId` and gets `t.gets` back. `release`
 * names who a team cuts if it ends up over the limit (default: its lowest-rated players).
 */
export function executeTrade(state: FranchiseState, t: TradeSides, cfg: TradeConfig = DEFAULT_TRADE_CONFIG, release: Record<TeamId, PlayerId[]> = {}, roster: RosterConfig = DEFAULT_ROSTER_CONFIG): FranchiseState {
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
  for (const [assets, , to] of sides) {
    const incoming = assets.flatMap((a) => (a.kind === 'player' ? [a.playerId] : []));
    for (const id of cutsFor(s, to, incoming, release[to] ?? [], roster)) s = releasePlayer(s, id);
  }
  return scrubChart(scrubChart(s, t.teamId), t.otherTeamId);
}
