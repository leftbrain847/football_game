/**
 * What a league becomes when older men teach the young ones (src/league/mind/mentor.ts), against the same league with it
 * off: how good players get, how even the teams are, how much is taught and who coaches. Same seeds, whole 32-team
 * leagues, results drawn from the teams' strength (no games played). `npm run tune -- test/realism/mentor_league.tune.ts`;
 * SEEDS (count), YEARS, FROM (first seed). The table is in docs/decisions/passing_it_down.md.
 */
import { it } from 'vitest';
import { ageOf, generateFranchise, overall } from '../../src/franchise';
import { hashUnit } from '../../src/franchise/trade/noise';
import { DEFAULT_LEAGUE_SIM_CONFIG, afterSeason, newSeason, newWorld, ruledOf, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_MENTOR_CONFIG, lessonsOf, type MentorConfig } from '../../src/league/mind/mentor';

const num = (k: string, d: number): number => Number(process.env[k] ?? d);
const SEEDS = num('SEEDS', 2), YEARS = num('YEARS', 20), FROM = num('FROM', 500), SLOPE = num('SLOPE', 0.35);
/** Teaching settings to try in place of the shipped ones, as JSON (`TRY='{"also":{"workEthic":0.25,"years":0.25,"fullYears":12}}'`), and `ONLY=on` to leave the league without teaching out. */
const TRY = JSON.parse(process.env['TRY'] ?? '{}') as Partial<MentorConfig>, KINDS = process.env['ONLY'] === 'on' ? ['on'] as const : ['off', 'on'] as const;
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sd = (xs: number[]): number => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const men = (w: LeagueWorld, t: string) => w.franchise.rosters[t]!.active.map((id) => w.franchise.players[id]!);
const best = (w: LeagueWorld, t: string): number => mean(men(w, t).map(overall).sort((a, b) => b - a).slice(0, 24));

/** A year whose results are drawn, not played: the better team won more often. */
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
  const cfg: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...DEFAULT_MENTOR_CONFIG, ...TRY, enabled: on } };
  let w = newWorld(generateFranchise(seed));
  const m: Record<string, number[]> = {}, add = (k: string, v: number): void => { (m[k] ??= []).push(v); };
  for (let y = 0; y < YEARS; y++) {
    const had = w.taught ?? {}, start = w.franchise, coachesBefore = w.coaches;
    const lessons = on ? lessonsOf(w.franchise, w.franchise.clock.year + 1, w.coaches, cfg.mentor) : null;
    w = drawnYear(w, cfg, seed);
    // The league settles for a few years first (a new league's men are generated, not grown).
    if (y < YEARS / 4) continue;
    const teams = w.franchise.league.teams.map((t) => t.id), top = teams.map((t) => best(w, t)), all = teams.flatMap((t) => men(w, t)), year = w.franchise.clock.year;
    add('best 24 men, overall', mean(top)); add('spread between teams', sd(top)); add('all active men, overall', mean(all.map(overall)));
    add('men 24 and under, overall', mean(all.filter((p) => ageOf(p, year) <= 24).map(overall))); add('men 85 and over', all.filter((p) => overall(p) >= 85).length);
    add('average age', mean(all.map((p) => ageOf(p, year)))); add('men with the Mentor label', all.filter((p) => p.traits.includes('mentor')).length);
    if (!lessons) continue;
    const before = (t: string, id: string): number => had[t]?.find((r) => r[0] === id)?.[3] ?? 0;
    const gave = Object.entries(w.taught!).flatMap(([t, rows]) => rows.filter((r) => r[4] === year).map((r) => (r[3] - before(t, r[0])) / 10));
    // How much the best teacher on a team gives next to the usual one, and how many of the lessons go to another teacher than leadership alone would pick.
    const plain = lessonsOf(start, start.clock.year + 1, coachesBefore, { ...cfg.mentor!, also: { workEthic: 0, years: 0, fullYears: 12 } }), shares = [...lessons.values()].map((l) => l.share);
    add('what a lesson adds (share of growth)', mean(shares)); add('spread of what lessons add', sd(shares)); add('lessons from another man than leadership alone picks (%)', 100 * mean([...lessons].map(([id, l]) => (plain.get(id)?.teacher === l.teacher ? 0 : 1))));
    add('lessons a team', lessons.size / teams.length); add('of them from a coach', [...lessons.values()].filter((l) => l.coach).length / teams.length);
    add('lessons that showed, a team', gave.length / teams.length); add('points from one that showed', mean(gave)); add('the most from one', Math.max(0, ...gave));
    add('coaches in the league', Object.values(w.coaches!).flat().length); add('size of the book (KB)', JSON.stringify(w.taught).length / 1024);
  }
  return m;
}

it('the league with teaching, and without', () => {
  const all = { off: {} as Record<string, number[]>, on: {} as Record<string, number[]> };
  for (let s = 0; s < SEEDS; s++) for (const k of KINDS) for (const [key, v] of Object.entries(run(FROM + s, k === 'on'))) (all[k][key] ??= []).push(...v);
  const show = (xs?: number[]): string => (xs?.length ? `${mean(xs).toFixed(3)} ± ${(sd(xs) / Math.sqrt(xs.length)).toFixed(3)}` : '');
  console.log([`${SEEDS} leagues, ${YEARS} years, the first quarter not counted`, 'measure | off | on', ...Object.keys(all.on).map((k) => `${k} | ${show(all.off[k])} | ${show(all.on[k])}`)].join('\n'));
}, 1e8);
