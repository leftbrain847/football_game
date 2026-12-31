/**
 * One read of the league for trade questions: every team's strength, what it is playing for (contender, middle,
 * rebuilding), where it projects to pick, and the trade window. Build it once per question (`tradeContext`) and pass
 * it to the valuation functions; it memoises each team's read of each player.
 */
import { overall } from '../player';
import { POSITIONS } from '../positions';
import type { FranchiseState, TeamId } from '../types';
import { DEFAULT_TRADE_CONFIG, type TeamMode, type TradeConfig } from './config';
import { DEFAULT_TRADE_MODELS, type TradeModels } from './models';
import type { DealTerms } from './terms';

export interface TradeContext {
  state: FranchiseState;
  cfg: TradeConfig;
  models: TradeModels;
  /** Weighted mean overall of each team's starters (true ratings: a team knows its own level from results). */
  strength: Record<TeamId, number>;
  modes: Record<TeamId, TeamMode>;
  /** Projected slot in each round of the next draft: 1 = the weakest team, picking first. */
  draftSlot: Record<TeamId, number>;
  /** Memo of per-team reads (keyed by team, player and position). */
  memo: Map<string, unknown>;
  /** What the league knows about a deal with the person (./terms.ts). Absent for trades between computer teams. */
  terms?: DealTerms;
}

/** Overall a missing starter counts as when a team has nobody at a position. */
const EMPTY_STARTER = 0;

/** A team's strength: the position-weighted mean overall of its starters at every position. */
export function teamStrength(state: FranchiseState, teamId: TeamId, cfg: TradeConfig = DEFAULT_TRADE_CONFIG): number {
  const roster = state.rosters[teamId];
  if (!roster) return 0;
  let sum = 0, w = 0;
  for (const pos of POSITIONS) {
    const n = cfg.player.starters[pos], wt = cfg.player.positionWeight[pos] * n;
    if (n <= 0 || wt <= 0) continue;
    const best = roster.active.map((id) => state.players[id]!).filter((p) => p.position === pos).map(overall).sort((a, b) => b - a);
    let s = 0;
    for (let i = 0; i < n; i++) s += best[i] ?? EMPTY_STARTER;
    sum += (s / n) * wt; w += wt;
  }
  return w > 0 ? sum / w : 0;
}

/** Build the context. `modes` overrides what a team plays for (tests, or a later owner-goals feature); `terms`: a deal with the person. */
export function tradeContext(
  state: FranchiseState,
  cfg: TradeConfig = DEFAULT_TRADE_CONFIG,
  models: TradeModels = DEFAULT_TRADE_MODELS,
  over: { modes?: Partial<Record<TeamId, TeamMode>>; terms?: DealTerms } = {},
): TradeContext {
  const ids = state.league.teams.map((t) => t.id);
  const strength: Record<TeamId, number> = {};
  for (const id of ids) strength[id] = teamStrength(state, id, cfg);
  // Weakest first; ties by id so the order never depends on anything else.
  const byWeak = [...ids].sort((a, b) => strength[a]! - strength[b]! || (a < b ? -1 : a > b ? 1 : 0));
  const n = ids.length, nContend = Math.round(n * cfg.modes.contenderShare), nRebuild = Math.round(n * cfg.modes.rebuildingShare);
  const modes: Record<TeamId, TeamMode> = {}, draftSlot: Record<TeamId, number> = {};
  byWeak.forEach((id, i) => {
    draftSlot[id] = i + 1;
    modes[id] = over.modes?.[id] ?? (i < nRebuild ? 'rebuilding' : i >= n - nContend ? 'contender' : 'middle');
  });
  return { state, cfg, models, strength, modes, draftSlot: { ...draftSlot, ...over.terms?.draftSlot }, memo: new Map(), ...(over.terms ? { terms: over.terms } : {}) };
}

/** Is trading allowed right now? With the reason in plain words when it isn't. */
export function tradeWindow(state: FranchiseState, cfg: TradeConfig = DEFAULT_TRADE_CONFIG): { open: boolean; reason: string } {
  const { phase, week } = state.clock;
  if (!cfg.window.openPhases.includes(phase)) return { open: false, reason: `Trades are closed during the ${phase === 'postseason' ? 'playoffs' : phase.replace('_', ' ')}. They reopen after the season.` };
  if (phase === 'regular_season' && week > cfg.window.deadlineWeek) return { open: false, reason: `The trade deadline was week ${cfg.window.deadlineWeek}; trades reopen after the season.` };
  return { open: true, reason: phase === 'regular_season' ? `Trades are open until the deadline after week ${cfg.window.deadlineWeek}.` : 'Trades are open.' };
}
