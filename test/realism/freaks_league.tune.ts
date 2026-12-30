/**
 * Do rare bodies last? The same league with every draft class rolling for them (src/franchise/outliers.ts,
 * `LeagueSimConfig.freaks`) and without: how many the league holds each summer. `npm run tune -- test/realism/freaks_league.tune.ts`;
 * SEEDS (count), YEARS, FROM (first seed). Whole 32-team leagues; results are drawn, not played (a team's chance is a
 * logistic of the gap in its best 24 men's overall), since only the records reach the summer.
 * The table is in docs/decisions/rare_bodies.md.
 */
import { it } from 'vitest';
import { DEFAULT_FREAK_CLASS_CONFIG, generateFranchise, overall, rareBodyOf, type FranchiseState, type Player } from '../../src/franchise';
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
const rare = (f: FranchiseState): number => rostered(f).filter((p) => rareBodyOf(p)).length;

it('rare bodies on rosters, year by year', () => {
  const rows: Record<string, number[][]> = { off: [], on: [] };
  for (let i = 0; i < SEEDS; i++) for (const on of [false, true]) {
    const cfg: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, freaks: { ...DEFAULT_FREAK_CLASS_CONFIG, enabled: on } };
    let w = newWorld(generateFranchise(FROM + i));
    const line = [rare(w.franchise)];
    for (let y = 0; y < YEARS; y++) { w = drawnYear(w, cfg, FROM + i); line.push(rare(w.franchise)); }
    rows[on ? 'on' : 'off']!.push(line);
    const o = rostered(w.franchise).map(overall);
    console.log(FROM + i, on ? 'on ' : 'off', line.join(' '), '| mean overall', mean(o).toFixed(2));
  }
  for (const k of ['off', 'on']) console.log(k, 'mean of the last ten summers', mean(rows[k]!.flatMap((l) => l.slice(-10))).toFixed(1));
});
