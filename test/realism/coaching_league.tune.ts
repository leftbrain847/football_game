/**
 * What a league's staffs become when former players go on to coach (src/league/mind/coaching.ts), against the same
 * league with only teaching on: how many run a side or a team after 10, 20 and 30 years, how long they last, how alike
 * the staffs are and how even the teams. Same seeds, whole 32-team leagues, scores drawn from the teams' strength (no
 * games played, no new plays practiced). `npm run tune -- test/realism/coaching_league.tune.ts`; SEEDS (count), YEARS,
 * FROM (first seed). The table is in docs/decisions/a_coaching_life.md; games really played are measured by
 * `coaching_played.tune.ts`.
 */
import { it } from 'vitest';
import { generateFranchise, overall } from '../../src/franchise';
import { hashNormal } from '../../src/franchise/trade/noise';
import { DEFAULT_LEAGUE_SIM_CONFIG, afterSeason, newSeason, newWorld, ruledOf, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig } from '../../src/league/adapt/learn';
import type { Style } from '../../src/league/adapt/staff';
import { DEFAULT_COACHING_CONFIG, habitsOf, jobNow, markOf, sideOf, type CoachingConfig } from '../../src/league/mind/coaching';
import { DEFAULT_MENTOR_CONFIG } from '../../src/league/mind/mentor';

const num = (k: string, d: number): number => Number(process.env[k] ?? d);
const SEEDS = num('SEEDS', 2), YEARS = num('YEARS', 30), FROM = num('FROM', 500);
/** Coaching settings to try in place of the shipped ones, as JSON (`TRY='{"bar":{"side":0.6,"head":0.6}}'`), and `ONLY=on` to leave the league without it out. */
const TRY = JSON.parse(process.env['TRY'] ?? '{}') as Partial<CoachingConfig>, KINDS = process.env['ONLY'] === 'on' ? ['on'] as const : ['off', 'on'] as const;
const ACFG: AdaptConfig = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 0 } };
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sd = (xs: number[]): number => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const DEF = new Set(['DE', 'DT', 'LB', 'CB', 'S']);
const best = (w: LeagueWorld, t: string, def: boolean): number => mean(w.franchise.rosters[t]!.active.map((id) => w.franchise.players[id]!).filter((p) => DEF.has(p.position) === def && p.position !== 'K' && p.position !== 'P').map(overall).sort((a, b) => b - a).slice(0, 12));

/** A year whose scores are drawn: a point and a half for each point of overall between the two units, and a game's luck. */
function drawnYear(w: LeagueWorld, cfg: LeagueSimConfig, seed: number): LeagueWorld {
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
  return afterSeason(w, s, ruledOf(w, cfg), cfg, undefined, ACFG);
}

/** How far apart the staffs are: each leaning's spread between teams. */
function spreads(styles: Style[]): Record<string, number> {
  const mix = styles.map((s) => habitsOf(s, 'defense').slice(4));
  return { 'spread of runs in 100 calls': 100 * sd(styles.map((s) => s.runLean)), 'spread of trust in film': sd(styles.map((s) => s.trust)), 'spread of new plays': sd(styles.map((s) => s.curiosity)), 'spread of copying': sd(styles.map((s) => s.copycat)), 'spread of defensive calls': mean(mix[0]!.map((_, i) => sd(mix.map((m) => m[i]!)))), 'defenses in the league': new Set(styles.map((s) => s.scheme)).size };
}

function run(seed: number, on: boolean, add: (k: string, v: number) => void): void {
  const cfg: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...DEFAULT_MENTOR_CONFIG, enabled: true }, coaching: { ...DEFAULT_COACHING_CONFIG, ...TRY, enabled: on } };
  let w = newWorld(generateFranchise(seed), { adaptive: true });
  for (let y = 1; y <= YEARS; y++) {
    w = drawnYear(w, cfg, seed);
    const life = w.coaching, now = w.franchise.clock.year, teams = w.franchise.league.teams.map((t) => t.id);
    if (y > 5) { add('spread between teams (overall)', sd(teams.map((t) => (best(w, t, false) + best(w, t, true)) / 2))); add('position coaches', Object.values(w.coaches ?? {}).flat().length); }
    if (y % 10 === 0) {
      for (const [k, v] of Object.entries(spreads(Object.values(w.adapt!.staffs).map((s) => s.style)))) add(`${k}, year ${y}`, v);
      if (life) for (const j of ['head', 'offense', 'defense'] as const) add(`${j}: former players, year ${y}`, Object.values(life.staff).filter((s) => s[j]).length);
    }
    if (!life) continue;
    for (const m of Object.values(life.men)) {
      const j = jobNow(m), last = m.jobs.at(-1)!;
      if (j && j.job === 'position' && j.n >= 3 && sideOf(m.pos)) { add('mark of a position coach after three seasons', markOf(j, cfg.coaching)); add('points taught a season, as coach', j.gave / 10 / j.n); }
      if (j?.from === now) { add(`hired a year: ${j.job}`, 1 / (YEARS * SEEDS)); if (j.brought?.runs) add('runs in 100 a hire changed', Math.abs(j.brought.runs)); }
      for (const x of m.jobs) if (x.to === now - 1 && x.job !== 'position') { add(`years as ${x.job}, when it ended`, x.n); add(`ended (${x.job}): ${x.end}`, 1 / (YEARS * SEEDS)); }
      if (last.job === 'head' && last.to === now - 1) add('win share of a former player as head coach', (last.wlt[0] + last.wlt[2] / 2) / Math.max(1, last.wlt[0] + last.wlt[1] + last.wlt[2]));
    }
    if (y === YEARS) add('size in the save (KB)', JSON.stringify(life).length / 1024);
  }
}

it('the league with former players coaching, and without', () => {
  const all = { off: {} as Record<string, number[]>, on: {} as Record<string, number[]> };
  for (let s = 0; s < SEEDS; s++) for (const k of KINDS) run(FROM + s, k === 'on', (key, v) => { (all[k][key] ??= []).push(v); });
  const show = (key: string, xs?: number[]): string => (!xs?.length ? '' : key.startsWith('hired') || key.startsWith('ended') ? xs.reduce((a, b) => a + b, 0).toFixed(2) : `${mean(xs).toFixed(3)} ± ${(sd(xs) / Math.sqrt(xs.length)).toFixed(3)}`);
  console.log([`${SEEDS} leagues, ${YEARS} years`, 'measure | off | on', ...[...new Set([...Object.keys(all.on), ...Object.keys(all.off)])].map((k) => `${k} | ${show(k, all.off[k])} | ${show(k, all.on[k])}`)].join('\n'));
}, 1e8);
