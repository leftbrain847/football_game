/**
 * The league's transactions and weekly depth charts (pure), kept for the newest seasons on the world
 * (`LeagueWorld.ledger`). Transactions are read off the rosters around each offseason step (cap.ts `settle`) plus
 * the season's injuries (hurt, back) and the staffs' in-season depth chart changes (promote, bench, move); weekly
 * depth charts are the depth chart the season opened with, those changes, and who was out each week (the ledger `weekState` used for that week's games), so a week's chart is exact without storing 22
 * copies. Stored as tuples (`TX_FIELDS`) to keep the save small.
 */
import { isDepthSlot, type DepthSlot } from '../franchise/depth';
import type { FranchiseState, PlayerId, TeamId } from '../franchise/types';
import { isOut, type SeasonInjury } from './injury';

/** Stored by index: new kinds go on the end. `promote`, `bench`, `move`: in-season depth chart changes (src/league/usage/inseason.ts). */
export const TX_KINDS = ['draft', 'sign', 'resign', 'release', 'expire', 'trade', 'retire', 'hurt', 'back', 'promote', 'bench', 'move'] as const;
export type TxKind = (typeof TX_KINDS)[number];

/**
 * One move. `year` is the season it belongs to (offseason moves belong to the season they prepare for), `week` 0 the
 * offseason, else the regular-season week. `team` the team he joined (null: none), `from` the one he left. Money in
 * thousands: `apy` and `years` of the deal he signed, `dead` the dead money a release charged. `weeks` out (hurt).
 * `slot`: the depth chart slot of an in-season change (promoted to, benched at, moved to).
 */
export interface Transaction {
  year: number;
  week: number;
  kind: TxKind;
  player: PlayerId;
  team: TeamId | null;
  from?: TeamId | null;
  apy?: number;
  years?: number;
  dead?: number;
  weeks?: number;
  slot?: DepthSlot;
}

/** The order of a stored transaction's fields. */
export const TX_FIELDS = ['week', 'kind', 'player', 'team', 'from', 'apy', 'years', 'dead', 'weeks', 'slot'] as const;
/** A stored transaction; the slot is on the end only when there is one (rows from before it have nine fields). */
export type TxRow = [number, number, string, string, string, number, number, number, number, string?];

export const packTx = (t: Transaction): TxRow => {
  const r: TxRow = [t.week, TX_KINDS.indexOf(t.kind), t.player, t.team ?? '', t.from ?? '', t.apy ?? 0, t.years ?? 0, t.dead ?? 0, t.weeks ?? 0];
  if (t.slot) r.push(t.slot);
  return r;
};

export function unpackTx(year: number, r: TxRow): Transaction {
  const t: Transaction = { year, week: r[0], kind: TX_KINDS[r[1]] ?? 'sign', player: r[2], team: r[3] || null, from: r[4] || null };
  if (r[5]) t.apy = r[5];
  if (r[6]) t.years = r[6];
  if (r[7]) t.dead = r[7];
  if (r[8]) t.weeks = r[8];
  if (r[9] && isDepthSlot(r[9])) t.slot = r[9];
  return t;
}

/** A season's depth: the charts it opened with (slot → ids, best first) and, per regular-season week, who was out. */
export interface DepthSeason {
  year: number;
  charts: Record<TeamId, Partial<Record<DepthSlot, PlayerId[]>>>;
  /** `out[w - 1]` = players out for week w's games. */
  out: PlayerId[][];
  /** In-season changes in order: from `week` on, the team's listed slots are these (src/league/usage/inseason.ts). */
  changes?: { week: number; team: TeamId; lists: Partial<Record<DepthSlot, PlayerId[]>> }[];
}

export interface TxSeason { year: number; rows: TxRow[] }

/** What the world keeps: the newest seasons' transactions and depth. */
export interface Ledger { tx: TxSeason[]; depth: DepthSeason[] }

export const emptyLedger = (): Ledger => ({ tx: [], depth: [] });

/** Players out right now, by the ledger (the newest entry per player decides). */
export function outOf(injuries: readonly SeasonInjury[]): PlayerId[] {
  const latest = new Map<PlayerId, SeasonInjury>();
  for (const i of injuries) latest.set(i.id, i);
  return [...latest.values()].filter(isOut).map((i) => i.id).sort();
}

/**
 * The season's injuries as moves: hurt in the week of the game, back in the first later week he isn't out (by the
 * weekly out lists, so byes count right; none if he never was back in the regular season).
 */
export function injuryMoves(injuries: readonly SeasonInjury[], year: number, out: readonly (readonly PlayerId[])[]): Transaction[] {
  const res: Transaction[] = [], sets = out.map((w) => new Set(w));
  for (const i of injuries) {
    if (i.carried || i.y !== year) continue;
    res.push({ year, week: i.wk, kind: 'hurt', player: i.id, team: i.team, weeks: i.weeks });
    for (let w = i.wk + 2; w <= sets.length; w++) if (!sets[w - 1]!.has(i.id)) { res.push({ year, week: w, kind: 'back', player: i.id, team: i.team }); break; }
  }
  return res.sort((a, b) => a.week - b.week || (a.player < b.player ? -1 : a.player > b.player ? 1 : 0));
}

/** Depth charts as the season opens (the stored charts; a team without one has none recorded). */
export function openingCharts(state: FranchiseState): DepthSeason['charts'] {
  const out: DepthSeason['charts'] = {};
  for (const [t, c] of Object.entries(state.depthCharts)) {
    const slots: Partial<Record<DepthSlot, PlayerId[]>> = {};
    for (const [k, ids] of Object.entries(c.slots) as [DepthSlot, PlayerId[]][]) if (ids.length) slots[k] = [...ids];
    out[t] = slots;
  }
  return out;
}

/** A team's depth chart in week `w` (1-based): the opening chart with the staff's changes so far, without the players out that week. */
export function chartInWeek(d: DepthSeason, team: TeamId, w: number): Partial<Record<DepthSlot, PlayerId[]>> {
  const out = new Set(d.out[w - 1] ?? []), res: Partial<Record<DepthSlot, PlayerId[]>> = {};
  let chart = d.charts[team] ?? {};
  for (const c of d.changes ?? []) if (c.team === team && c.week <= w) chart = { ...chart, ...c.lists };
  for (const [k, ids] of Object.entries(chart) as [DepthSlot, PlayerId[]][]) res[k] = ids.filter((id) => !out.has(id));
  return res;
}

/** Add a season to the ledger, keeping the newest `keep`. */
export function addToLedger(l: Ledger, tx: TxSeason | null, depth: DepthSeason | null, keep: number): Ledger {
  const merge = <T extends { year: number }>(xs: T[], x: T | null): T[] => (x ? [...xs.filter((y) => y.year !== x.year), x] : xs).sort((a, b) => a.year - b.year).slice(-keep);
  return { tx: merge(l.tx, tx), depth: merge(l.depth, depth) };
}

/** Append moves to a season's rows (creating it). */
export function withMoves(l: Ledger, year: number, moves: readonly Transaction[], keep: number): Ledger {
  const cur = l.tx.find((t) => t.year === year);
  return addToLedger(l, { year, rows: [...(cur?.rows ?? []), ...moves.map(packTx)] }, null, keep);
}

/** Every transaction of a season, in order. */
export const transactionsOf = (l: Ledger, year: number): Transaction[] => (l.tx.find((t) => t.year === year)?.rows ?? []).map((r) => unpackTx(year, r));
