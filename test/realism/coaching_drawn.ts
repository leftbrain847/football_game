/**
 * Whole leagues without playing a game, for the coaching measures (coaching_league.tune.ts, coaching_played.tune.ts):
 * a season's scores drawn from the teams' strength, then the real offseason with no new plays practiced; and how far
 * apart the staffs are.
 */
import { overall } from '../../src/franchise';
import { hashNormal } from '../../src/franchise/trade/noise';
import { afterSeason, newSeason, ruledOf, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig } from '../../src/league/adapt/learn';
import type { Style } from '../../src/league/adapt/staff';
import { habitsOf } from '../../src/league/mind/coaching';

const ACFG: AdaptConfig = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 0 } };
export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
export const sd = (xs: number[]): number => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const DEF = new Set(['DE', 'DT', 'LB', 'CB', 'S']);
export const best = (w: LeagueWorld, t: string, def: boolean): number => mean(w.franchise.rosters[t]!.active.map((id) => w.franchise.players[id]!).filter((p) => DEF.has(p.position) === def && p.position !== 'K' && p.position !== 'P').map(overall).sort((a, b) => b - a).slice(0, 12));

/** A year whose scores are drawn: a point and a half for each point of overall between the two units, and a game's luck. */
export function drawnYear(w: LeagueWorld, cfg: LeagueSimConfig, seed: number, team?: string): LeagueWorld {
  const s = newSeason(w.franchise, cfg), str = Object.fromEntries(w.franchise.league.teams.map((t) => [t.id, [best(w, t.id, false), best(w, t.id, true)] as const]));
  for (const g of s.schedule.games) {
    const pts = (o: string, d: string, k: string): number => Math.max(0, Math.round(23 + 1.5 * (str[o]![0] - str[d]![1]) + 9.5 * hashNormal(seed, 'pts', s.year, g.week, g.home, k)));
    const h = pts(g.home, g.away, 'h'), a = pts(g.away, g.home, 'a'), H = s.records[g.home]!, A = s.records[g.away]!;
    H.pf += h; H.pa += a; A.pf += a; A.pa += h;
    if (h === a) { H.t++; A.t++; } else { (h > a ? H : A).w++; (h > a ? A : H).l++; }
  }
  for (const [t, r] of Object.entries(w.franchise.rosters)) for (const id of r.active) s.players[id] = { team: t, gp: 17, line: {} };
  s.week = cfg.calendar.regularSeasonWeeks;
  s.champion = Object.entries(s.records).sort((a, b) => b[1].w - a[1].w || b[1].pf - b[1].pa - a[1].pf + a[1].pa)[0]![0];
  return afterSeason(w, s, ruledOf(w, cfg), cfg, undefined, ACFG, team ? { team } : {});
}

/** How far apart the staffs are: each leaning's spread between teams. */
export function spreads(styles: Style[]): Record<string, number> {
  const mix = styles.map((s) => habitsOf(s, 'defense').slice(4));
  return { 'spread of runs in 100 calls': 100 * sd(styles.map((s) => s.runLean)), 'spread of trust in film': sd(styles.map((s) => s.trust)), 'spread of new plays': sd(styles.map((s) => s.curiosity)), 'spread of copying': sd(styles.map((s) => s.copycat)), 'spread of defensive calls': mean(mix[0]!.map((_, i) => sd(mix.map((m) => m[i]!)))), 'defenses in the league': new Set(styles.map((s) => s.scheme)).size };
}
