/**
 * Depth charts an adaptive staff builds from its film (pure). Each offseason every team's chart is rebuilt as before
 * (`autoDepthChart`: ratings, natural positions first, the user's pins always win), with two things the film adds:
 * - each man's score at each slot gets his own production there and his build's at the slot's position
 *   (`UsageModel.prodPoints`, `bodyPoints`), so a backup whose snaps beat the starter's can pass him;
 * - moves: a man of any position may start at a slot when his position-weighted score there (ratings off his position
 *   less the penalty, plus his evidence and his body's) beats the incumbent's by `moves.margin` more than his leaving
 *   his own spot costs, and his own snaps there or his body's at that position are enough film (`minOwnSnaps`,
 *   `bodies.minSnaps`); now and then (`explore.chance`) a staff tries a backup's body somewhere new as a trial, the
 *   kind the film says works or nobody has tried. Next season's film keeps him there or sends him back.
 * With no film nothing moves and every score is its rating: the charts are today's. In season the same scores and
 * moves change a week's chart, held stricter (./inseason.ts).
 */
import { isDepthSlot, DEPTH_SLOT_SPECS, type DepthSlot } from '../../franchise/depth';
import { autoDepthChart, slotScore, type ChartAdvice } from '../../franchise/generate';
import { DEFAULT_GEN } from '../../franchise/genconfig';
import { pinsOf } from '../../franchise/pins';
import type { Position } from '../../franchise/positions';
import { overallOf } from '../../franchise/ratings';
import { hashUnit } from '../../franchise/trade';
import type { DepthChart, FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { CHART_SLOTS } from '../../franchise/chart/config';
import type { UsageMove } from './learn';
import type { UsageModel } from './model';

const SCRIMMAGE = (s: DepthSlot): boolean => DEPTH_SLOT_SPECS[s].side !== 'special';
/** Never moved by a staff, never moved into (passers and kickers are their own trades). */
const STAY: readonly Position[] = ['QB', 'K', 'P'];

/** A man's score at a slot as the staff sees it: his rating there (off his position: the penalty), his production, his body's. */
export function usageScore(model: UsageModel, team: TeamId, p: Player, slot: DepthSlot): number {
  const pos = CHART_SLOTS[slot].position, rated = slotScore(slot, p);
  const base = rated > -Infinity ? rated : overallOf(pos, p.ratings) - model.cfg.moves.farPenalty;
  return base + model.prodPoints(p.id, slot, p) + model.bodyPoints(team, pos, p.weightLb) + model.heightPoints(team, pos, p.heightIn) + model.ratingPoints(team, pos, p);
}

/** The adjustment `autoDepthChart` adds to a rated man's score (production and body). */
const adviceOf = (state: FranchiseState, model: UsageModel, team: TeamId): ChartAdvice['adjust'] => (slot, id) => {
  if (!SCRIMMAGE(slot) || model.seasons === 0) return 0;
  const p = state.players[id]!;
  return model.prodPoints(id, slot, p) + model.bodyPoints(team, CHART_SLOTS[slot].position, p.weightLb) + model.heightPoints(team, CHART_SLOTS[slot].position, p.heightIn) + model.ratingPoints(team, CHART_SLOTS[slot].position, p);
};

/**
 * Where `teamMoves` reads who starts and how it seeds its trial: the chart as it stands (in season: the week's chart;
 * absent, the offseason's: the chart the film would build) and the labels after the year (in season: the week).
 */
export interface MoveOptions { chart?: DepthChart; key?: readonly (string | number)[] }

/** One team's moves for the coming season (or, with `o.chart`, the coming week). */
export function teamMoves(state: FranchiseState, team: TeamId, model: UsageModel, year: number, o: MoveOptions = {}): UsageMove[] {
  if (model.seasons === 0) return [];
  const C = model.cfg, roster = state.rosters[team];
  if (!roster) return [];
  const key = [year, ...(o.key ?? [])];
  const chart = o.chart ?? autoDepthChart(state, team, DEFAULT_GEN, { adjust: adviceOf(state, model, team) });
  const pins = pinsOf(state, team), pinned = new Set(pins.map((p) => p.id)), pinnedSlots = new Set(pins.filter((p) => p.index === 0).map((p) => p.slot));
  const w = model.weights(team);
  const healthy = (id: PlayerId): boolean => (state.players[id]?.injury?.weeksOut ?? 0) === 0;
  const startsAt = new Map<PlayerId, DepthSlot>();
  for (const s of DEFAULT_GEN.fillOrder) if (SCRIMMAGE(s)) { const h = chart.slots[s][0]; if (h && !startsAt.has(h)) startsAt.set(h, s); }
  const score = (p: Player, s: DepthSlot): number => usageScore(model, team, p, s);
  const out: UsageMove[] = [], used = new Set<PlayerId>();
  const enough = (p: Player, s: DepthSlot): boolean => model.ownSnaps(p.id, s) >= C.moves.minOwnSnaps || model.bodyTried(CHART_SLOTS[s].position, p);
  const candidates = (s: DepthSlot): Player[] => roster.active.map((id) => state.players[id]!).filter((p) => p && healthy(p.id) && !pinned.has(p.id) && !used.has(p.id) && !STAY.includes(p.position) && p.position !== CHART_SLOTS[s].position);
  // Moves on the evidence: every man who'd gain the team enough at a slot.
  const offers: UsageMove[] = [];
  for (const cs of C.moves.slots) {
    if (!isDepthSlot(cs) || !SCRIMMAGE(cs) || pinnedSlots.has(cs)) continue;
    const s = cs, inc = chart.slots[s][0], incP = inc ? state.players[inc] : undefined;
    if (incP && pinned.has(incP.id)) continue;
    const incScore = incP ? score(incP, s) : -Infinity, ws = w[CHART_SLOTS[s].position];
    for (const c of candidates(s)) {
      // On a chart as it stands (in season), a man already starting there is no move.
      if (!enough(c, s) || (o.chart && c.id === inc)) continue;
      const from = startsAt.get(c.id);
      let loss = 0;
      if (from) {
        const next = chart.slots[from].find((id) => id !== c.id && startsAt.get(id) === undefined);
        const nextP = next ? state.players[next] : undefined;
        loss = w[CHART_SLOTS[from].position] * (score(c, from) - (nextP ? score(nextP, from) : score(c, from) - 2 * C.moves.farPenalty));
      }
      const gain = ws * (score(c, s) - incScore) - loss;
      if (gain > C.moves.margin * ws) offers.push({ year, team, id: c.id, from: c.position, to: s, trial: false, weightLb: c.weightLb, gain: Math.round(gain * 10) / 10 });
    }
  }
  // The biggest gains first, one move per man and per slot.
  offers.sort((a, b) => b.gain - a.gain || (a.id < b.id ? -1 : a.id > b.id ? 1 : a.to < b.to ? -1 : 1));
  for (const m of offers) {
    if (out.length >= C.moves.maxPerTeam || used.has(m.id) || out.some((x) => x.to === m.to)) continue;
    out.push(m); used.add(m.id);
  }
  // A trial now and then: a backup's body at a slot the film says works, or nobody has tried yet.
  if (out.length < C.moves.maxPerTeam && hashUnit(state.seed, 'usage-explore', ...key, team) < C.explore.chance) {
    const slots = C.explore.slots.filter((s): s is DepthSlot => isDepthSlot(s) && !pinnedSlots.has(s) && !out.some((m) => m.to === s));
    const order = slots.map((s) => [s, hashUnit(state.seed, 'usage-explore-slot', ...key, team, s)] as const).sort((a, b) => a[1] - b[1]).map(([s]) => s);
    for (const s of order) {
      const inc = chart.slots[s][0], incP = inc ? state.players[inc] : undefined;
      if (incP && pinned.has(incP.id)) continue;
      const incScore = incP ? score(incP, s) : -Infinity, pos = CHART_SLOTS[s].position;
      let best: [Player, number] | null = null;
      for (const c of candidates(s)) {
        if (startsAt.has(c.id)) continue;
        const untried = !model.bodyTried(pos, c);
        const v = score(c, s) + (untried ? C.explore.curiosity : 0) + hashUnit(state.seed, 'usage-explore-man', ...key, team, c.id);
        if (v >= incScore - C.explore.maxGap && (!best || v > best[1])) best = [c, v];
      }
      if (best) { out.push({ year, team, id: best[0].id, from: best[0].position, to: s, trial: true, weightLb: best[0].weightLb, gain: Math.round((best[1] - incScore) * 10) / 10 }); break; }
    }
  }
  return out;
}

/** Every team's depth chart for the coming season, from the film; the moves made. */
export function usageDepthCharts(state: FranchiseState, model: UsageModel, year: number): { state: FranchiseState; moves: UsageMove[] } {
  const depthCharts = { ...state.depthCharts }, moves: UsageMove[] = [];
  for (const t of state.league.teams) {
    const m = teamMoves(state, t.id, model, year);
    moves.push(...m);
    depthCharts[t.id] = autoDepthChart(state, t.id, DEFAULT_GEN, model.seasons ? { adjust: adviceOf(state, model, t.id), placements: m.map((x) => ({ id: x.id, slot: x.to as DepthSlot })) } : {});
  }
  const extra = state.extra?.['depth'] ? { ...state.extra, depth: { ...(state.extra['depth'] as object), teams: {} } } : state.extra;
  return { state: { ...state, depthCharts, ...(extra ? { extra } : {}) }, moves };
}
