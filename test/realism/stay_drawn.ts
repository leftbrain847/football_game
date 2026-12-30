/** Seasons whose results are drawn, not played, for measuring what only the summer decides (stay_league.tune.ts, stay_ahead.tune.ts). */
import { overall } from '../../src/franchise';
import { hashUnit } from '../../src/franchise/trade/noise';
import { afterSeason, newSeason, ruledOf, type LeagueSeason, type LeagueSimConfig, type LeagueWorld } from '../../src/league';

/** A team's strength: its best 24 active men's overall. */
export function best(w: LeagueWorld, t: string): number {
  const v = w.franchise.rosters[t]!.active.map((id) => overall(w.franchise.players[id]!)).sort((a, b) => b - a).slice(0, 24);
  return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
}

/** The season up to `week` (absent: all of it): everyone active played, the better team won more often (a logistic of the gap in `best`, `slope` a point). */
export function drawnSeason(w: LeagueWorld, cfg: LeagueSimConfig, seed: number, slope: number, week = cfg.calendar.regularSeasonWeeks): LeagueSeason {
  const s = newSeason(w.franchise, cfg), str = Object.fromEntries(w.franchise.league.teams.map((t) => [t.id, best(w, t.id)]));
  for (const g of s.schedule.games) {
    if (g.week > week) continue;
    const home = hashUnit(seed, 'drawn', s.year, g.week, g.home) < 1 / (1 + Math.exp(-slope * (str[g.home]! - str[g.away]!)));
    s.records[home ? g.home : g.away]!.w++; s.records[home ? g.away : g.home]!.l++;
  }
  s.week = week;
  if (week < cfg.calendar.regularSeasonWeeks) return s;
  for (const [t, r] of Object.entries(w.franchise.rosters)) for (const id of r.active) s.players[id] = { team: t, gp: 17, line: {} };
  s.champion = Object.entries(s.records).sort((a, b) => b[1].w - a[1].w || str[b[0]]! - str[a[0]]!)[0]![0];
  return s;
}

export const drawnYear = (w: LeagueWorld, cfg: LeagueSimConfig, seed: number, slope: number): LeagueWorld => afterSeason(w, drawnSeason(w, cfg, seed, slope), ruledOf(w, cfg), cfg);
