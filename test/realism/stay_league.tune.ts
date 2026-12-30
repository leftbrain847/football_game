/**
 * What a league becomes when a man has a say as his deal ends (src/league/mind/stay.ts), against the same league with it
 * off: money, turnover, parity. Same seeds, whole 32-team leagues. `npm run tune -- test/realism/stay_league.tune.ts`;
 * SEEDS (count), YEARS, FROM (first seed), LEAVE (`leaveAt`). Playing every game takes minutes a season, and only the records reach the
 * summer, so by default the results are drawn: a team's chance is a logistic of the gap in its best 24 men's overall,
 * `SLOPE` a point. PLAYED=1 plays the games (QUARTER seconds a quarter) and prints the slope they show, to check it by.
 * The table is in docs/decisions/he_has_a_say.md.
 */
import { it } from 'vitest';
import { generateFranchise, overall } from '../../src/franchise';
import { hashUnit } from '../../src/franchise/trade/noise';
import { DEFAULT_CONTRACT_CONFIG as C, lastYearOf, payroll } from '../../src/franchise/contracts';
import { DEFAULT_LEAGUE_SIM_CONFIG, afterSeason, newSeason, newWorld, ruledOf, simYear, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_STAY_CONFIG, STAY_REASONS, stayBookOf, unpackAnswer } from '../../src/league/mind/stay';
import { transactionsOf } from '../../src/league/transactions';

const num = (k: string, d: number): number => Number(process.env[k] ?? d);
const SEEDS = num('SEEDS', 2), YEARS = num('YEARS', 8), FROM = num('FROM', 500), QUARTER = num('QUARTER', 900), PLAYED = num('PLAYED', 0) === 1, SLOPE = num('SLOPE', 0.35), LEAVE = num('LEAVE', DEFAULT_STAY_CONFIG.leaveAt);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sd = (xs: number[]): number => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const corr = (a: number[], b: number[]): number => { const ma = mean(a), mb = mean(b); return mean(a.map((x, i) => (x - ma) * (b[i]! - mb))) / (sd(a) * sd(b) || 1); };

const best = (w: LeagueWorld, t: string): number => mean(w.franchise.rosters[t]!.active.map((id) => overall(w.franchise.players[id]!)).sort((a, b) => b - a).slice(0, 24));

/** A year whose results are drawn, not played: everyone active played, the better team won more often. */
function drawnYear(w: LeagueWorld, cfg: LeagueSimConfig, seed: number): LeagueWorld {
  const s = newSeason(w.franchise, cfg), str = Object.fromEntries(w.franchise.league.teams.map((t) => [t.id, best(w, t.id)]));
  for (const g of s.schedule.games) {
    const home = hashUnit(seed, 'drawn', s.year, g.week, g.home) < 1 / (1 + Math.exp(-SLOPE * (str[g.home]! - str[g.away]!)));
    s.records[home ? g.home : g.away]!.w++; s.records[home ? g.away : g.home]!.l++;
  }
  for (const [t, r] of Object.entries(w.franchise.rosters)) for (const id of r.active) s.players[id] = { team: t, gp: 17, line: {} };
  s.week = cfg.calendar.regularSeasonWeeks;
  s.champion = Object.entries(s.records).sort((a, b) => b[1].w - a[1].w || str[b[0]]! - str[a[0]]!)[0]![0];
  return afterSeason(w, s, ruledOf(w, cfg), cfg);
}

function run(seed: number, on: boolean): Record<string, number[]> {
  const cfg: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, clock: { quarterSeconds: QUARTER } } }, stay: { ...DEFAULT_STAY_CONFIG, enabled: on, leaveAt: LEAVE } };
  let w: LeagueWorld = newWorld(generateFranchise(seed)), last: Record<string, number> | null = null;
  const m: Record<string, number[]> = {}, add = (k: string, v: number): void => { (m[k] ??= []).push(v); };
  const champs = new Set<string>();
  for (let y = 0; y < YEARS; y++) {
    const before = w.franchise, ending = new Set(Object.values(before.rosters).flatMap((r) => r.active).filter((id) => lastYearOf(before.players[id]!.contract!) === before.clock.year));
    const str = Object.fromEntries(before.league.teams.map((t) => [t.id, best(w, t.id)]));
    w = PLAYED ? simYear(w, cfg) : drawnYear(w, cfg, seed);
    const f = w.franchise, year = f.clock.year, teams = f.league.teams.map((t) => t.id), rec = w.history[w.history.length - 1]!.records;
    const pct = Object.fromEntries(teams.map((t) => { const [a, b, c] = rec[t]!; return [t, (a + c / 2) / Math.max(1, a + b + c)]; }));
    add('spread of win share', sd(Object.values(pct)));
    // Win share a point of overall over the league, four times which is the logistic's slope near even.
    const xs = teams.map((t) => str[t]!), ys = teams.map((t) => pct[t]!);
    add('slope the records show', (4 * corr(xs, ys) * sd(ys)) / sd(xs));
    if (last) add('win share carried to the next year (correlation)', corr(teams.map((t) => last![t]!), teams.map((t) => pct[t]!)));
    last = pct;
    champs.add(w.history[w.history.length - 1]!.champion ?? '');
    const pay = teams.map((t) => payroll(f, t, year) / C.cap);
    add('payroll, share of the cap', mean(pay)); add('spread of payroll', sd(pay));
    const top = teams.map((t) => best(w, t));
    add('best 24 men, overall', mean(top)); add('spread between teams', sd(top));
    const tx = transactionsOf(w.ledger!, year), re = tx.filter((t) => t.kind === 'resign');
    add('deals ending', ending.size); add('re-signed', re.length); add('price of a re-signing ($M)', mean(re.map((t) => t.apy! / 1000)));
    add('let go or left', tx.filter((t) => t.kind === 'expire').length); add('cut', tx.filter((t) => t.kind === 'release').length); add('signed from free agency', tx.filter((t) => t.kind === 'sign').length);
    const said = (stayBookOf(f)?.rows ?? []).map(unpackAnswer);
    if (said.length) {
      add('asked to stay', said.length); add('left', said.filter((a) => a.outcome === 'left').length); add('no room for his price', said.filter((a) => a.outcome === 'noRoom').length);
      const over = said.map((a) => STAY_REASONS.reduce((s, r) => s + a.points[r], 0));
      add('ask over the market (%)', mean(over)); add('spread of asks', sd(over));
      for (const r of STAY_REASONS) { add(`  ${r}: mean`, mean(said.map((a) => a.points[r]))); add(`  ${r}: spread`, sd(said.map((a) => a.points[r]))); }
      const gone = said.filter((a) => a.outcome === 'left');
      add('left: overall', mean(gone.map((a) => overall(before.players[a.player]!)))); add('asked: overall', mean(said.map((a) => overall(before.players[a.player]!))));
      const win = said.map((a) => pct[a.team]!), out = said.map((a) => (a.outcome === 'left' ? 1 : 0));
      add('left, winning half (%)', 100 * mean(out.filter((_, i) => win[i]! > 0.5))); add('left, losing half (%)', 100 * mean(out.filter((_, i) => win[i]! < 0.5)));
    }
  }
  add('different champions', champs.size);
  return m;
}

it('the league with a say, and without', () => {
  const all = { off: {} as Record<string, number[]>, on: {} as Record<string, number[]> };
  for (let s = 0; s < SEEDS; s++) for (const k of ['off', 'on'] as const) {
    const t0 = Date.now(), m = run(FROM + s, k === 'on');
    for (const [key, v] of Object.entries(m)) (all[k][key] ??= []).push(...v);
    console.log(`seed ${FROM + s} ${k}: ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  const keys = [...new Set([...Object.keys(all.off), ...Object.keys(all.on)])];
  const show = (xs?: number[]): string => (xs?.length ? `${mean(xs).toFixed(3)} ± ${(sd(xs) / Math.sqrt(xs.length)).toFixed(3)}` : '');
  console.log([`${SEEDS} leagues, ${YEARS} years, ${PLAYED ? `played, ${QUARTER} s quarters` : `results drawn, slope ${SLOPE}`}`, 'measure | off | on', ...keys.map((k) => `${k} | ${show(all.off[k])} | ${show(all.on[k])}`)].join('\n'));
}, 1e8);
