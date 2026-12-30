/**
 * AI draft boards. Each team values every player in the pool its own way, from the trade value model
 * (src/franchise/trade: its scouts' read through the fit model, position weight, scheme, age), plus seeded board noise
 * so no two teams line players up the same. At its pick, a team takes the best player on its board after pricing his
 * role on its roster (starter, backup, depth, from the trade model's counts) and its positional need (fewer than the
 * roster minimum, fewer than its target, or a surplus).
 *
 * In a full draft a team that can only just fill its roster minimums with the picks it has left must take a position
 * it still needs, so every team ends with a legal, complete roster.
 *
 * Boards are not saved: they are a pure function of the franchise, rebuilt (and kept in memory) when needed.
 */
import { exp } from '../../../engine/src/math/det';
import { DEFAULT_ROSTER_CONFIG, type RosterConfig } from '../config';
import { DEFAULT_FIT_MODEL, DEFAULT_TRADE_CONFIG, DEFAULT_TRADE_MODELS, hashNormal, perceive, talentValue, tradeContext, type FitModel, type TradeConfig, type TradeContext } from '../trade';
import { POSITIONS, type Position } from '../positions';
import type { FranchiseState, Player, PlayerId, TeamId } from '../types';
import { DEFAULT_DRAFT_CONFIG, type DraftConfig } from './config';
import type { DraftState } from './types';

/** One team's board: per position, pool players best first (talent × board noise), with that value. */
interface TeamBoard {
  byPos: Record<Position, { id: PlayerId; value: number }[]>;
}

export interface Boards {
  ctx: TradeContext;
  teams: Record<TeamId, TeamBoard>;
}

/** The fit model's answer doesn't depend on the team: work it out once per player and position for all 32 boards. */
function memoFit(base: FitModel): FitModel {
  const memo = new Map<string, number>();
  return {
    ...base,
    fitAt(state, teamId, p, pos, cfg, learned) {
      const k = `${p.id}|${pos}|${learned ? 1 : 0}`;
      let v = memo.get(k);
      if (v === undefined) memo.set(k, (v = base.fitAt(state, teamId, p, pos, cfg, learned)));
      return v;
    },
  };
}

/** Board noise: a team's own lean on a player, fixed per draft, team and player. */
const noiseOf = (seed: number, d: DraftState, teamId: TeamId, id: PlayerId, cfg: DraftConfig): number =>
  Math.max(0.1, 1 + hashNormal(seed, 'draft-board', d.year, teamId, id) * cfg.boardNoise);

/** A prospect's own value of an attribute a rating preference names: a rating, else a number of his own (his height, his weight). */
const attributeOf = (p: Player, k: string): number => {
  const r = (p.ratings as unknown as Record<string, number>)[k];
  if (r !== undefined) return r;
  const own = (p as unknown as Record<string, unknown>)[k];
  return typeof own === 'number' ? own : 0;
};

/** A body as preferences key it: position and weight bin. */
export const bodyKey = (p: Pick<Player, 'position' | 'weightLb'>, binLb: number): string => `${p.position}:${Math.floor(p.weightLb / binLb) * binLb}`;
/** A height as preferences key it: position and height bin. */
export const heightKey = (p: Pick<Player, 'position' | 'heightIn'>, binIn: number): string => `${p.position}:${Math.floor(p.heightIn / binIn) * binIn}`;

const LN2 = 0.6931471805599453;
/** Overall points a team's film gives a man past his overall (`DraftState.usagePoints`; 0 with none). */
const pointsOf = (d: DraftState, teamId: TeamId, id: PlayerId): number => d.usagePoints?.[teamId]?.[id] ?? 0;

function buildBoards(state: FranchiseState, d: DraftState, cfg: DraftConfig, tcfg: TradeConfig): Boards {
  const schemes = d.schemes, fit = memoFit(DEFAULT_FIT_MODEL);
  const ctx = tradeContext(state, tcfg, { ...DEFAULT_TRADE_MODELS, fit: schemes ? { ...fit, schemeOf: (_s, t) => schemes[t] ?? 'balanced' } : fit });
  const teams: Record<TeamId, TeamBoard> = {};
  for (const t of state.league.teams) {
    const byPos = {} as TeamBoard['byPos'];
    for (const pos of POSITIONS) byPos[pos] = [];
    for (const id of d.pool) {
      const p = state.players[id]!, tv = talentValue(ctx, t.id, p, p.position);
      const pref = d.prefs?.[t.id]?.[bodyKey(p, d.prefBinLb ?? 10)] ?? 0, posPref = d.posPrefs?.[t.id]?.[p.position] ?? 0;
      const rp = d.ratingPrefs?.[t.id]?.[p.position];
      const hp = d.heightPrefs && d.heightBinIn ? d.heightPrefs[t.id]?.[heightKey(p, d.heightBinIn)] : undefined;
      // The film's points for him are overall points: the talent value doubles every `doublingPoints` of them (held to `usagePointsMax`).
      const max = d.usagePointsMax ?? Infinity, pts = Math.max(-max, Math.min(max, pointsOf(d, t.id, id))), film = pts ? exp((pts * LN2) / tcfg.player.doublingPoints) : 1;
      let lean = 0;
      if (rp) { lean = rp.base; for (const [k, w] of Object.entries(rp.w)) lean += (w ?? 0) * attributeOf(p, k); lean = Math.max(-rp.max, Math.min(rp.max, lean)); }
      byPos[p.position].push({ id, value: tv.base * tv.longevity * noiseOf(state.seed, d, t.id, id, cfg) * (1 + pref) * Math.max(0, 1 + posPref) * (rp ? 1 + lean : 1) * (hp ? Math.max(0, 1 + hp) : 1) * film });
    }
    for (const pos of POSITIONS) byPos[pos].sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1));
    teams[t.id] = { byPos };
  }
  return { ctx, teams };
}

// One set of boards in memory: the draft being run. The key names everything the boards depend on.
let cached: { key: string; boards: Boards; state: FranchiseState; points: DraftState['usagePoints']; max: number | undefined } | null = null;

/** The AI boards for a draft (built once per draft and kept; the rosters and players they read don't change mid-draft). */
export function boardsFor(state: FranchiseState, d: DraftState, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, tcfg: TradeConfig = DEFAULT_TRADE_CONFIG): Boards {
  const key = `${state.id}|${state.seed}|${d.kind}|${d.year}|${d.pool.length}|${d.pool[0] ?? ''}|${d.pool[d.pool.length - 1] ?? ''}|${d.prefs ? JSON.stringify(d.prefs) : ''}|${d.posPrefs ? JSON.stringify(d.posPrefs) : ''}|${d.ratingPrefs ? JSON.stringify(d.ratingPrefs) : ''}|${d.heightPrefs ? JSON.stringify(d.heightPrefs) : ''}${d.schemes ? `|${JSON.stringify(d.schemes)}` : ''}`;
  const sameInputs = cached && cached.key === key && cached.state.players === state.players && cached.state.rosters === state.rosters && cached.points === d.usagePoints && cached.max === d.usagePointsMax;
  if (sameInputs && cfg === DEFAULT_DRAFT_CONFIG && tcfg === DEFAULT_TRADE_CONFIG) return cached!.boards;
  const boards = buildBoards(state, d, cfg, tcfg);
  if (cfg === DEFAULT_DRAFT_CONFIG && tcfg === DEFAULT_TRADE_CONFIG) cached = { key, boards, state, points: d.usagePoints, max: d.usagePointsMax };
  return boards;
}

/** A team's players so far: its roster's active list plus this draft's picks. */
export function teamGroup(state: FranchiseState, d: DraftState, teamId: TeamId): PlayerId[] {
  return [...(state.rosters[teamId]?.active ?? []), ...d.picks.filter((p) => p.teamId === teamId).map((p) => p.playerId)];
}

/** Positions a team has fewer than the roster minimum of, with how many it is short. */
export function shortfalls(state: FranchiseState, ids: readonly PlayerId[], roster: RosterConfig = DEFAULT_ROSTER_CONFIG): Partial<Record<Position, number>> {
  const have = countBy(state, ids), out: Partial<Record<Position, number>> = {};
  for (const pos of POSITIONS) { const short = (roster.positionMins[pos] ?? 0) - have[pos]; if (short > 0) out[pos] = short; }
  return out;
}

function countBy(state: FranchiseState, ids: readonly PlayerId[]): Record<Position, number> {
  const have = {} as Record<Position, number>;
  for (const pos of POSITIONS) have[pos] = 0;
  for (const id of ids) have[state.players[id]!.position]++;
  return have;
}

/** decay^n by repeated multiplication: no `**` in franchise logic (the same result in every JavaScript engine). */
function surplus(decay: number, n: number): number {
  let v = 1;
  for (let i = 0; i < n; i++) v *= decay;
  return v;
}

export interface BoardChoice {
  playerId: PlayerId;
  value: number;
  /** He fills a position the team was forced to take (its last picks covering its roster minimums). */
  forced: boolean;
}

/**
 * The player a team takes at its pick: per position, the best available on its board, priced by his role on its
 * roster and its need there; the best of those. `null` when nobody is left.
 */
export function chooseFor(state: FranchiseState, d: DraftState, teamId: TeamId, taken: ReadonlySet<PlayerId>, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, tcfg: TradeConfig = DEFAULT_TRADE_CONFIG, roster: RosterConfig = DEFAULT_ROSTER_CONFIG): BoardChoice | null {
  // A forced pick with nobody left at the needed positions (other teams took them all) falls back to the best player.
  return choose(state, d, teamId, taken, cfg, tcfg, roster, true) ?? choose(state, d, teamId, taken, cfg, tcfg, roster, false);
}

function choose(state: FranchiseState, d: DraftState, teamId: TeamId, taken: ReadonlySet<PlayerId>, cfg: DraftConfig, tcfg: TradeConfig, roster: RosterConfig, mayForce: boolean): BoardChoice | null {
  const boards = boardsFor(state, d, cfg, tcfg), board = boards.teams[teamId];
  if (!board) return null;
  const { ctx } = boards, pc = tcfg.player, mw = tcfg.modes.weights[ctx.modes[teamId] ?? 'middle'];
  const group = teamGroup(state, d, teamId), have = countBy(state, group);
  // Picks this team still has, this one included: if they only just cover its missing minimums, it must take one.
  const left = d.order.slice(d.picks.length).filter((t) => t === teamId).length;
  const short = shortfalls(state, group, roster);
  const shortTotal = Object.values(short).reduce((a, b) => a + (b ?? 0), 0);
  const forced = mayForce && d.kind === 'full' && shortTotal > 0 && left <= shortTotal;
  // His role is read on the same overall the board priced: the scouts' read plus the film's points for him. The
  // points are for his own position, and that is the only one read here (a board lists a man at his position, and
  // the group is filtered to it).
  const current = (id: PlayerId, pos: Position): number => perceive(ctx, teamId, id, pos).current + pointsOf(d, teamId, id);
  let best: BoardChoice | null = null;
  for (const pos of POSITIONS) {
    if (forced && !short[pos]) continue;
    const top = board.byPos[pos].find((e) => !taken.has(e.id));
    if (!top) continue;
    const mine = current(top.id, pos), better = group.filter((id) => state.players[id]!.position === pos && current(id, pos) > mine).length;
    const role = better < pc.starters[pos] ? mw.starterPremium : better < pc.starters[pos] + pc.backups[pos] ? pc.backupFactor : pc.depthFactor;
    const min = roster.positionMins[pos] ?? 0, target = cfg.need.targets[pos];
    const need = have[pos] < min ? cfg.need.belowMin : have[pos] < target ? cfg.need.belowTarget : surplus(cfg.need.surplusDecay, have[pos] - target + 1);
    const value = top.value * role * need;
    if (!best || value > best.value || (value === best.value && top.id < best.playerId)) best = { playerId: top.id, value, forced };
  }
  return best;
}
