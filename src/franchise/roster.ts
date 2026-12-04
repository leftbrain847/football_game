/**
 * Rosters and depth charts: pure moves that return a new state (the input is never changed), and checks.
 * A player is in at most one list of one roster; leaving a roster takes him off that team's depth chart.
 */
import { DEFAULT_ROSTER_CONFIG, type RosterConfig } from './config';
import { canPlaySlot, DEPTH_SLOTS, emptySlots, type DepthSlot } from './depth';
import { dropPins } from './pins';
import { POSITIONS } from './positions';
import type { DepthChart, FranchiseState, PlayerId, Roster, TeamId } from './types';

export type RosterList = 'active' | 'practice' | 'reserve';
export const ROSTER_LISTS: readonly RosterList[] = ['active', 'practice', 'reserve'];

export interface Issue {
  level: 'error' | 'warning';
  path: string;
  message: string;
}

export const emptyRoster = (teamId: TeamId): Roster => ({ teamId, active: [], practice: [], reserve: [] });
export const emptyDepthChart = (teamId: TeamId): DepthChart => ({ teamId, slots: emptySlots() });

/** The team and list a player is on, or null for a free agent. */
export function whereIs(state: FranchiseState, id: PlayerId): { teamId: TeamId; list: RosterList } | null {
  for (const r of Object.values(state.rosters)) for (const list of ROSTER_LISTS) if (r[list].includes(id)) return { teamId: r.teamId, list };
  return null;
}

function without(state0: FranchiseState, id: PlayerId): FranchiseState {
  const at = whereIs(state0, id);
  if (!at) return state0;
  // Off the team's active roster, his pin (pins.ts) goes too.
  const state = dropPins(state0, new Set([id]));
  const r = state.rosters[at.teamId]!, chart = state.depthCharts[at.teamId];
  const rosters = { ...state.rosters, [at.teamId]: { ...r, [at.list]: r[at.list].filter((p) => p !== id) } };
  if (!chart) return { ...state, rosters };
  const slots = { ...chart.slots };
  for (const s of DEPTH_SLOTS) slots[s] = slots[s].filter((p) => p !== id);
  return { ...state, rosters, depthCharts: { ...state.depthCharts, [at.teamId]: { ...chart, slots } } };
}

/** Put a player on a team's list (from free agency or another team or list). Unknown players or teams throw. */
export function assignPlayer(state: FranchiseState, id: PlayerId, teamId: TeamId, list: RosterList = 'active'): FranchiseState {
  if (!state.players[id]) throw new Error(`no player ${id}`);
  if (!state.rosters[teamId]) throw new Error(`no team ${teamId}`);
  const at = whereIs(state, id);
  // Moving between lists of the same team keeps his depth chart places only when he stays active.
  if (at && at.teamId === teamId && at.list === list) return state;
  const s = at && at.teamId === teamId && at.list === 'active' && list === 'active' ? state : without(state, id);
  const r = s.rosters[teamId]!;
  return { ...s, rosters: { ...s.rosters, [teamId]: { ...r, [list]: [...r[list], id] } } };
}

/** Release a player: he becomes a free agent. */
export const releasePlayer = (state: FranchiseState, id: PlayerId): FranchiseState => without(state, id);

/**
 * Set one depth chart slot. Throws if a player isn't on the team's active roster. Any position may take any slot:
 * playing out of position is a choice the fit model prices (src/franchise/fit), flagged as a warning.
 */
export function setDepthSlot(state: FranchiseState, teamId: TeamId, slot: DepthSlot, ids: PlayerId[]): FranchiseState {
  const r = state.rosters[teamId], chart = state.depthCharts[teamId] ?? emptyDepthChart(teamId);
  if (!r) throw new Error(`no team ${teamId}`);
  for (const id of ids) {
    if (!r.active.includes(id)) throw new Error(`${id} is not on ${teamId}'s active roster`);
  }
  if (new Set(ids).size !== ids.length) throw new Error(`a player is listed twice at ${slot}`);
  return { ...state, depthCharts: { ...state.depthCharts, [teamId]: { ...chart, slots: { ...chart.slots, [slot]: [...ids] } } } };
}

/** Problems with one team's roster and depth chart: errors break the rules, warnings are thin spots. */
export function rosterIssues(state: FranchiseState, teamId: TeamId, cfg: RosterConfig = DEFAULT_ROSTER_CONFIG): Issue[] {
  const out: Issue[] = [], r = state.rosters[teamId], at = `rosters.${teamId}`;
  if (!r) return [{ level: 'error', path: at, message: `No roster for ${teamId}.` }];
  if (r.active.length > cfg.activeMax) out.push({ level: 'error', path: `${at}.active`, message: `${r.active.length} active players; the most is ${cfg.activeMax}.` });
  if (r.practice.length > cfg.practiceMax) out.push({ level: 'error', path: `${at}.practice`, message: `${r.practice.length} on the practice squad; the most is ${cfg.practiceMax}.` });
  for (const list of ROSTER_LISTS) for (const id of r[list]) if (!state.players[id]) out.push({ level: 'error', path: `${at}.${list}`, message: `${id} isn't a player in this franchise.` });
  for (const pos of POSITIONS) {
    const n = r.active.filter((id) => state.players[id]?.position === pos).length, min = cfg.positionMins[pos] ?? 0;
    if (n < min) out.push({ level: 'warning', path: `${at}.active`, message: `${n} ${pos} on the active roster; at least ${min} is usual.` });
  }
  const chart = state.depthCharts[teamId];
  if (chart) for (const s of DEPTH_SLOTS) {
    const ids = chart.slots[s] ?? [];
    for (const id of ids) {
      if (!r.active.includes(id)) out.push({ level: 'error', path: `depthCharts.${teamId}.${s}`, message: `${id} is on the depth chart at ${s} but not on the active roster.` });
      else if (!canPlaySlot(s, state.players[id]!.position)) out.push({ level: 'warning', path: `depthCharts.${teamId}.${s}`, message: `${id} (${state.players[id]!.position}) plays ${s} out of position.` });
    }
    if (ids.length === 0 && r.active.length > 0) out.push({ level: 'warning', path: `depthCharts.${teamId}.${s}`, message: `Nobody at ${s}.` });
  }
  return out;
}
