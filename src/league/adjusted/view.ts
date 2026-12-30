/**
 * What the commissioner's "What pays" page shows (pure): each position's measured weights that stand clear of noise,
 * and its players with overall, adjusted overall, what their own team's staff scores them (the usage model) and their
 * pick if drafted this year. So one look says whether depth charts and drafts follow what truly pays.
 * docs/decisions/adjusted_overall.md. OVERSEER ONLY (see ./measure.ts).
 */
import { CHART_SLOTS, CHART_SLOT_IDS, type ChartSlot } from '../../franchise/chart/config';
import type { DepthSlot } from '../../franchise/depth';
import { withColumns, type ColumnDef, type Table } from '../../franchise/explore';
import { fullName } from '../../franchise/player';
import { POSITIONS, type Position } from '../../franchise/positions';
import type { FranchiseState, Player, TeamId } from '../../franchise/types';
import type { LeagueSimConfig } from '../config';
import { ATTRIBUTE_KEYS, type AttributeKey } from '../usage/attributes';
import { usageScore } from '../usage/depth';
import type { UsageModel } from '../usage/model';
import { DEFAULT_ADJUSTED_CONFIG, type AdjustedConfig } from './config';
import { rulesKey } from './measure';
import { adjustedOverall, overallWeights, positionMeans, weightsOf, type AdjustedState, type PositionMeans, type Weights } from './model';

/** One measured weight as shown: overall points a point of the attribute is worth, its error, and what overall itself assumes. */
export interface PaysWeight { key: AttributeKey; points: number; error: number; z: number; clear: number; overall: number }
export interface PaysPlayer {
  id: string; name: string; team: TeamId; overall: number; adjusted: number;
  /** His own staff's score for him at the slot he is charted at (the usage model: rating, production, body, rating value); null off every chart. */
  teamScore: number | null;
  /** His place on that slot's list (1 = the starter); null off every chart. */
  depth: number | null;
  /** Round and pick if he was drafted into this season. */
  pick: { round: number; pick: number } | null;
}
export interface PaysPosition {
  pos: Position;
  /** Weights clear of noise, largest first; `hidden` counts the rest (within noise: worth nothing here). */
  weights: PaysWeight[]; hidden: number;
  /** The rest, in the attributes' own order (nothing ranks them): measured, not clear of noise. */
  noise: PaysWeight[];
  /** Its rostered players, best adjusted overall first. */
  players: PaysPlayer[];
  /** How overall and adjusted overall go together over them (Pearson's r); null under three players or no spread. */
  r: number | null;
}
export interface PaysView {
  /** The season the weights are for, the seasons read together and their pairs of replays. */
  year: number; seasons: number; pairs: number;
  /** The rules have changed since they were measured (measure again). */
  stale: boolean;
  positions: PaysPosition[];
}

/** Pearson's r of two lists; null under three values or with no spread. */
export function correlation(a: readonly number[], b: readonly number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  let sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { sa += a[i]!; sb += b[i]!; }
  const ma = sa / n, mb = sb / n;
  let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < n; i++) { const x = a[i]! - ma, y = b[i]! - mb; xy += x * y; xx += x * x; yy += y * y; }
  return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : null;
}

/** The slot a man is charted at on his team (the first that lists him, in chart order) and his place on its list. */
function chartedAt(f: FranchiseState, team: TeamId, p: Player): { slot: ChartSlot; depth: number } | null {
  const chart = f.depthCharts[team];
  if (!chart) return null;
  let best: { slot: ChartSlot; depth: number } | null = null;
  for (const slot of CHART_SLOT_IDS) {
    if (CHART_SLOTS[slot].side === 'special') continue;
    const i = (chart.slots[slot as DepthSlot] ?? []).indexOf(p.id);
    if (i >= 0 && (!best || i < best.depth)) best = { slot, depth: i };
  }
  return best;
}

/** One position's weights as shown. */
export function paysWeights(pos: Position, weights: Weights, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): { weights: PaysWeight[]; hidden: number; noise: PaysWeight[] } {
  const W = weights.by[pos] ?? {}, own = overallWeights(pos), out: PaysWeight[] = [], noise: PaysWeight[] = [];
  for (const key of ATTRIBUTE_KEYS) {
    const m = W[key];
    if (!m) continue;
    (m.clear > 0 ? out : noise).push({ key, points: cfg.pointsPerEpa * m.w, error: cfg.pointsPerEpa * m.se, z: m.z, clear: m.clear, overall: own[key] ?? 0 });
  }
  out.sort((a, b) => Math.abs(b.z) - Math.abs(a.z) || (a.key < b.key ? -1 : 1));
  return { weights: out, hidden: noise.length, noise };
}

/** One season of an attribute's worth: as the page read it that season, in overall points a point. `clear`: it stood clear of noise. */
export interface PayYear { year: number; points: number; error: number; clear: boolean; /**
 * The first reading under other rules than the one before it: it starts over. A season is measured in the offseason
 * before it, so a rule changed after that shows a year later here than in the league's history. */ fresh: boolean }

/**
 * An attribute's worth at a position, season by season, each as `weightsOf` reads it as of that season (that season and
 * up to `pool` − 1 before it under the same rules), so the last one is the number the page shows now.
 */
export function payHistory(state: AdjustedState | null | undefined, pos: Position, key: AttributeKey, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): PayYear[] {
  const out: PayYear[] = [];
  let before: string | null = null;
  for (const s of state?.seasons ?? []) {
    const m = weightsOf(state, s.year, cfg)?.by[pos]?.[key];
    if (!m) continue;
    out.push({ year: s.year, points: cfg.pointsPerEpa * m.w, error: cfg.pointsPerEpa * m.se, clear: m.clear > 0, fresh: before !== null && before !== s.key });
    before = s.key;
  }
  return out;
}

/**
 * The page's data, or null before the league has been measured. `game`: the league's game settings with its rulebook
 * merged in (`ruledOf(world).game`), to tell whether the rules changed since. `model`: the staffs' usage model.
 */
export function paysView(f: FranchiseState, state: AdjustedState | null | undefined, game: LeagueSimConfig['game'], model: UsageModel, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): PaysView | null {
  const weights = weightsOf(state, undefined, cfg);
  if (!weights) return null;
  const means: PositionMeans = positionMeans(f), byPos = new Map<Position, PaysPlayer[]>();
  for (const team of Object.keys(f.rosters).sort()) {
    const r = f.rosters[team]!;
    for (const id of [...r.active, ...r.practice, ...r.reserve]) {
      const p = f.players[id];
      if (!p) continue;
      const a = adjustedOverall(p, weights, means, cfg), at = chartedAt(f, team, p);
      const rookie = p.draft && p.experience === 0 && p.draft.year === f.clock.year - 1 ? { round: p.draft.round, pick: p.draft.pick } : null;
      const row: PaysPlayer = { id, name: fullName(p), team, overall: a.overall, adjusted: a.adjusted, teamScore: at ? Math.round(usageScore(model, team, p, at.slot as DepthSlot) * 10) / 10 : null, depth: at ? at.depth + 1 : null, pick: rookie };
      const list = byPos.get(p.position);
      if (list) list.push(row); else byPos.set(p.position, [row]);
    }
  }
  const positions: PaysPosition[] = [];
  for (const pos of POSITIONS) {
    const players = (byPos.get(pos) ?? []).sort((a, b) => b.adjusted - a.adjusted || b.overall - a.overall || (a.id < b.id ? -1 : 1));
    if (!players.length) continue;
    positions.push({ pos, ...paysWeights(pos, weights, cfg), players, r: correlation(players.map((p) => p.overall), players.map((p) => p.adjusted)) });
  }
  return { year: weights.year, seasons: weights.seasons, pairs: weights.pairs, stale: weights.key !== rulesKey(game, cfg), positions };
}

/** The Roster table's column (`adj`): in the column picker beside the ratings. */
export const ADJUSTED_COLUMN: ColumnDef = {
  id: 'adj', label: 'Adjusted overall', short: 'ADJ', group: 'ratings', kind: 'num', better: 'high', format: 'dec', decimals: 1,
  blurb: 'Overall with each attribute counted at what it was measured to be worth under this league’s rules (Roster, What pays).',
};

/** An explorer table with the Adjusted overall column: every player's in it, blank (no number) until the league is measured. */
export function withAdjustedColumn(base: Table, f: Pick<FranchiseState, 'players' | 'rosters'>, state: AdjustedState | null | undefined, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): Table {
  const weights = weightsOf(state, undefined, cfg), values = new Float64Array(base.n).fill(NaN);
  if (weights) {
    const means = positionMeans(f);
    base.ids.forEach((id, i) => { const p = f.players[id]; if (p) values[i] = adjustedOverall(p, weights, means, cfg).adjusted; });
  }
  return withColumns(base, [{ def: ADJUSTED_COLUMN, values }]);
}
