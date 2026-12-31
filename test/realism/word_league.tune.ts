/**
 * What teams' names do to a league (src/league/mind/word.ts), against the same league with only a man's say on; and what
 * promises are worth to a team that makes them every year. `npm run tune -- test/realism/word_league.tune.ts`; SEEDS,
 * YEARS, FROM. Results are drawn from each team's strength, as in stay_league.tune.ts. The table is in
 * docs/decisions/your_word.md.
 */
import { it } from 'vitest';
import { generateFranchise, overall, type TeamId } from '../../src/franchise';
import { ageOf } from '../../src/franchise/player';
import { hashUnit } from '../../src/franchise/trade/noise';
import { DEFAULT_CONTRACT_CONFIG as C, lastYearOf, marketOf, marketValue, payroll, percentileOf } from '../../src/franchise/contracts';
import { DEFAULT_LEAGUE_SIM_CONFIG, afterSeason, newSeason, newWorld, ruledOf, weekStep, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { ALL_REASONS, DEFAULT_STAY_CONFIG, stayBookOf, stayFacts, stayPoints, unpackAnswer, type StayAnswer } from '../../src/league/mind/stay';
import { DEFAULT_WORD_CONFIG, namePoints, promise, teamNames, vowsOf, type PromiseKind } from '../../src/league/mind/word';
import { transactionsOf } from '../../src/league/transactions';

const num = (k: string, d: number): number => Number(process.env[k] ?? d);
const SEEDS = num('SEEDS', 2), YEARS = num('YEARS', 8), FROM = num('FROM', 700), SLOPE = 0.35;
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sd = (xs: number[]): number => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const best = (w: LeagueWorld, t: TeamId): number => mean(w.franchise.rosters[t]!.active.map((id) => overall(w.franchise.players[id]!)).sort((a, b) => b - a).slice(0, 24));
type Mode = 'say only' | 'names' | 'names and promises';

function run(seed: number, mode: Mode, add: (k: string, v: number) => void): void {
  const cfg: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, stay: { ...DEFAULT_STAY_CONFIG, enabled: true }, word: { ...DEFAULT_WORD_CONFIG, enabled: mode !== 'say only' } };
  let w: LeagueWorld = newWorld(generateFranchise(seed));
  // Every eighth team promises all it can, every year, where it helps most.
  const makers = w.franchise.league.teams.filter((_, i) => i % 8 === 0).map((t) => t.id);
  for (let y = 0; y < YEARS; y++) {
    let s = newSeason(w.franchise, cfg);
    const str = Object.fromEntries(w.franchise.league.teams.map((t) => [t.id, best(w, t.id)]));
    for (const g of s.schedule.games) {
      const home = hashUnit(seed, 'drawn', s.year, g.week, g.home) < 1 / (1 + Math.exp(-SLOPE * (str[g.home]! - str[g.away]!)));
      s.records[home ? g.home : g.away]!.w++; s.records[home ? g.away : g.home]!.l++;
    }
    for (const [t, r] of Object.entries(w.franchise.rosters)) for (const id of r.active) s.players[id] = { team: t, gp: 17, line: {} };
    const step = weekStep(w, { ...cfg, inSeason: { enabled: false } });
    for (let k = 1; k <= cfg.calendar.regularSeasonWeeks; k++) { const before = s; s = { ...s, week: k, games: [...s.games, ...s.schedule.games.filter((g) => g.week === k).map((g) => ({ ...g, score: [1, 0] as [number, number], ot: false, plays: 1 }))], out: [...(s.out ?? []), []] }; if (step) s = step(s, before); }
    s.champion = Object.entries(s.records).sort((a, b) => b[1].w - a[1].w || str[b[0]]! - str[a[0]]!)[0]![0];
    if (mode === 'names and promises') for (const t of makers) {
      const fr = w.franchise, market = marketOf(fr), facts = stayFacts({ franchise: fr, careers: w.careers, ledger: w.ledger, season: s.year, records: s.records, starters: cfg.trades.starters }, s.year + 1);
      const wanted = fr.rosters[t]!.active.map((id) => fr.players[id]!).filter((p) => lastYearOf(p.contract!) === s.year && percentileOf(market, p) >= C.resignPct && ageOf(p, s.year + 1) <= C.resignMaxAge);
      const worth = wanted.flatMap((p) => (['start', 'safe'] as PromiseKind[]).map((kind) => {
        const word = { start: kind === 'start' ? 0.75 : 0, safe: kind === 'safe' ? 4.5 : 0, him: 0, name: 0 };
        return { id: p.id, kind, k: -stayPoints({ ...facts(p, t, market), word }, { loyalty: 55, ambition: 55 }).promise! * marketValue(p, s.year + 1, market, C) };
      })).filter((x) => x.k > 0).sort((a, b) => b.k - a.k);
      for (const x of worth) w = { ...w, franchise: promise(w.franchise, t, x.id, x.kind) };
    }
    const src = { franchise: w.franchise, ledger: w.ledger, season: s.year }, names = Object.values(teamNames(src)).map((n) => namePoints(n));
    w = afterSeason(w, s, ruledOf(w, cfg), cfg);
    const f = w.franchise, year = f.clock.year, teams = f.league.teams.map((t) => t.id), tx = transactionsOf(w.ledger!, year);
    if (y >= 3) { add('a name, spread (% of price)', sd(names)); add('a name, the most either way', Math.max(...names.map(Math.abs))); }
    add('payroll, share of the cap', mean(teams.map((t) => payroll(f, t, year) / C.cap)));
    add('price of a re-signing ($M)', mean(tx.filter((t) => t.kind === 'resign').map((t) => t.apy! / 1000)));
    add('signed from free agency', tx.filter((t) => t.kind === 'sign').length); add('cut', tx.filter((t) => t.kind === 'release').length);
    const said = (stayBookOf(f)?.rows ?? []).map(unpackAnswer), left = said.filter((a) => a.outcome === 'left').length;
    add('left', left); add('spread between teams', sd(teams.map((t) => best(w, t))));
    const saved = (a: StayAnswer): number => (-(a.points.promise ?? 0) / 100) * a.market;
    const by = makers.map((t) => said.filter((a) => a.team === t && a.outcome === 'signed').reduce((x, a) => x + saved(a), 0) / 1000);
    if (mode === 'names and promises') { add('promises, saved a team a year ($M)', mean(by)); const due = vowsOf(f).filter((v) => v.season === year - 1); if (due.length) add('promises kept, share', mean(due.map((v) => Number(v.state === 'kept')))); }
    add('best 24 men, teams that promise', mean(makers.map((t) => best(w, t)))); add('best 24 men, the rest', mean(teams.filter((t) => !makers.includes(t)).map((t) => best(w, t))));
    add('ask over the market (%)', mean(said.map((a) => ALL_REASONS.reduce((x, r) => x + (a.points[r] ?? 0), 0))));
  }
}

it('the league with names and promises, and without', () => {
  const modes: Mode[] = ['say only', 'names', 'names and promises'], all = modes.map(() => ({}) as Record<string, number[]>);
  for (let s = 0; s < SEEDS; s++) modes.forEach((m, i) => run(FROM + s, m, (k, v) => { (all[i]![k] ??= []).push(v); }));
  const keys = [...new Set(all.flatMap((a) => Object.keys(a)))], show = (xs?: number[]): string => (xs?.length ? `${mean(xs).toFixed(3)} ± ${(sd(xs) / Math.sqrt(xs.length)).toFixed(3)}` : '');
  console.log([`${SEEDS} leagues, ${YEARS} years`, `measure | ${modes.join(' | ')}`, ...keys.map((k) => `${k} | ${all.map((a) => show(a[k])).join(' | ')}`)].join('\n'));
}, 1e8);
