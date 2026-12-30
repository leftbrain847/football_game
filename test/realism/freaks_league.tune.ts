/**
 * Do rare bodies last? The same league with every draft class rolling for them (src/franchise/outliers.ts,
 * `LeagueSimConfig.freaks`) and without: how many the league holds each summer. `npm run tune -- test/realism/freaks_league.tune.ts`;
 * SEEDS (count), YEARS, FROM (first seed). Whole 32-team leagues; results are drawn, not played (a team's chance is a
 * logistic of the gap in its best 24 men's overall), since only the records reach the summer.
 * The table is in docs/decisions/rare_bodies.md.
 */
import { it } from 'vitest';
import { DEFAULT_FREAK_CLASS_CONFIG, generateFranchise, overall, rareBodyOf, rollOutlier, type FranchiseState, type Player } from '../../src/franchise';
import { hashUnit } from '../../src/franchise/trade/noise';
import { DEFAULT_LEAGUE_SIM_CONFIG, afterSeason, newSeason, newWorld, ruledOf, type LeagueSimConfig, type LeagueWorld } from '../../src/league';

const num = (k: string, d: number): number => Number(process.env[k] ?? d);
const SEEDS = num('SEEDS', 3), YEARS = num('YEARS', 20), FROM = num('FROM', 500), SLOPE = 0.35;
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

const best = (w: LeagueWorld, t: string): number => mean(w.franchise.rosters[t]!.active.map((id) => overall(w.franchise.players[id]!)).sort((a, b) => b - a).slice(0, 24));
function drawnYear(w: LeagueWorld, cfg: LeagueSimConfig, seed: number): LeagueWorld {
  const s = newSeason(w.franchise, cfg), str = Object.fromEntries(w.franchise.league.teams.map((t) => [t.id, best(w, t.id)]));
  for (const g of s.schedule.games) {
    const home = hashUnit(seed, 'drawn', s.year, g.week, g.home) < 1 / (1 + Math.exp(-SLOPE * (str[g.home]! - str[g.away]!)));
    s.records[home ? g.home : g.away]!.w++; s.records[home ? g.away : g.home]!.l++;
  }
  s.champion = Object.keys(str).sort((a, b) => str[b]! - str[a]!)[0]!;
  return afterSeason(w, s, ruledOf(w, cfg), cfg);
}

const rostered = (f: FranchiseState): Player[] => Object.values(f.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]).map((id) => f.players[id]!);
/** Men made rare from their own seed, then ordinary men whose body is as rare today. Off, a later class is never rolled, so only the opening players (`first`: the next id then) were made. */
const rare = (f: FranchiseState, on: boolean, first: number): number[] => {
  const made = (p: Player): boolean => (on || Number(p.id.slice(1)) < first) && rollOutlier(f.seed, { id: p.id, position: p.trainedAt ?? p.position }) !== null;
  const ps = rostered(f);
  return [ps.filter(made).length, ps.filter((p) => !made(p) && rareBodyOf(p)).length];
};

it('rare bodies on rosters, year by year', () => {
  const rows: Record<string, number[][][]> = { off: [], on: [] };
  for (let i = 0; i < SEEDS; i++) for (const on of [false, true]) {
    const cfg: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, freaks: { ...DEFAULT_FREAK_CLASS_CONFIG, enabled: on } };
    let w = newWorld(generateFranchise(FROM + i));
    const first = w.franchise.nextPlayerNo, line = [rare(w.franchise, on, first)];
    for (let y = 0; y < YEARS; y++) { w = drawnYear(w, cfg, FROM + i); line.push(rare(w.franchise, on, first)); }
    rows[on ? 'on' : 'off']!.push(line);
    const o = rostered(w.franchise).map(overall);
    console.log(FROM + i, on ? 'on ' : 'off', line.map((x) => x.join('+')).join(' '), '| mean overall', mean(o).toFixed(2));
  }
  for (const k of ['off', 'on']) {
    const at = (from: number, to: number): string => [0, 1].map((j) => mean(rows[k]!.flatMap((l) => l.slice(from, to).map((x) => x[j]!))).toFixed(1)).join(' made + ');
    console.log(k, 'opening', at(0, 1), '| 5', at(5, 6), '| 10', at(10, 11), '| last ten', at(YEARS - 9, YEARS + 1));
  }
});
