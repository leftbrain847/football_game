/**
 * The usage report: a small adaptive league simmed `years` seasons under some rules, and what its staffs learned about
 * team makeup and usage each offseason (src/league/usage): moves across positions, rotation shares, learned position
 * weights against the trade model's, roster targets and the men each position carries. Used by `LONG=1
 * test/league/usage.test.ts`.
 */
import { DEFAULT_TRADE_CONFIG } from '../../src/franchise/trade';
import { POSITIONS, type Position } from '../../src/franchise/positions';
import { newWorld, setRules, simYears, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import type { UsageSeasonLog } from '../../src/league/usage/learn';
import { smallFranchise } from './fixtures';

export interface UsageReport { lines: UsageSeasonLog[]; rosters: Partial<Record<Position, number>>[]; world: LeagueWorld }

/** Mean active men per position across the league's teams. */
export function rosterCounts(w: LeagueWorld): Partial<Record<Position, number>> {
  const out: Partial<Record<Position, number>> = {}, teams = Object.values(w.franchise.rosters);
  for (const p of POSITIONS) out[p] = +(teams.reduce((a, r) => a + r.active.filter((id) => w.franchise.players[id]?.position === p).length, 0) / teams.length).toFixed(2);
  return out;
}

export function usageReport(rules: object, years: number, cfg: LeagueSimConfig, seed = 11): UsageReport {
  const rosters: Partial<Record<Position, number>>[] = [];
  const w = simYears(setRules(newWorld(smallFranchise(seed), { adaptive: true }), rules), years, cfg, (x) => rosters.push(rosterCounts(x)));
  return { lines: w.usage?.log ?? [], rosters, world: w };
}

export function printReport(name: string, r: UsageReport): string {
  const prior = DEFAULT_TRADE_CONFIG.player.positionWeight, out: string[] = [`== ${name}`];
  for (const [i, l] of r.lines.entries()) {
    const moves = l.moves.map((m) => `${m.from}(${m.weightLb})→${m.to}${m.trial ? '*' : ''}`).join(' ');
    out.push(`${l.year}: moves ${l.moves.length} [${moves}]`);
    out.push(`  weights ${POSITIONS.filter((p) => p !== 'K' && p !== 'P').map((p) => `${p} ${l.weights[p]}/${prior[p]}`).join(', ')}`);
    out.push(`  rotation ${Object.entries(l.rotation).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    out.push(`  targets ${POSITIONS.map((p) => `${p} ${l.targets[p]}`).join(', ')}`);
    const ro = r.rosters[i];
    if (ro) out.push(`  roster ${POSITIONS.map((p) => `${p} ${ro[p]}`).join(', ')}`);
    const d = draftedEarly(r.world, l.year - 1);
    out.push(`  drafted in rounds 1-3: WR ${d.WR ?? 0}, CB ${d.CB ?? 0}, RB ${d.RB ?? 0}, OL ${(d.OT ?? 0) + (d.OG ?? 0) + (d.C ?? 0)}, DL ${(d.DE ?? 0) + (d.DT ?? 0)}`);
  }
  return out.join('\n');
}

/** Men drafted in rounds 1–3 of a draft year, by position (those still in the league). */
export function draftedEarly(w: LeagueWorld, year: number, rounds = 3): Partial<Record<Position, number>> {
  const out: Partial<Record<Position, number>> = {};
  for (const p of Object.values(w.franchise.players)) if (p.draft?.year === year && p.draft.round <= rounds) out[p.position] = (out[p.position] ?? 0) + 1;
  return out;
}
