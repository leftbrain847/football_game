/**
 * The writer's facts (src/league/writer/facts.ts) against the league they were read from: a small league plays three
 * seasons, every game's own result is kept aside, and each fact is worked out again from those.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { STAT_KEYS, type StatLine } from '../../../src/franchise/career/stats';
import { teamIds } from '../../../src/franchise/contracts';
import { fullName } from '../../../src/franchise/player';
import { newWorld, pendingJobs, playJob, PLAYOFF_WEEK, startYear, finishYear, withResults, type GameResult, type LeagueSeason, type LeagueWorld } from '../../../src/league';
import { chartInWeek, openingCharts, transactionsOf } from '../../../src/league/transactions';
import { DEFAULT_FACTS_CONFIG, type FactsConfig } from '../../../src/league/writer/facts_config';
import { inOrder, offseasonFacts, rootOf, weekFacts, yearFacts, type PlayedYearFacts } from '../../../src/league/writer/facts';
import type { Fact } from '../../../src/league/writer/types';
import { SMALL, smallFranchise } from '../fixtures';

// One-minute quarters: the bars for a big game come down with them.
const CFG: FactsConfig = { ...DEFAULT_FACTS_CONFIG, placeFrom: 2, streakFrom: 2, bigGame: { py: { min: 60 }, ry: { min: 20 }, cy: { min: 30 }, tk: { min: 4 } }, poorGame: { pi: 1 }, usage: { ...DEFAULT_FACTS_CONFIG.usage, games: 2, least: 2, times: 1.5, floor: { ra: 1, rc: 1 } }, split: { least: 2, gap: 0.5 }, passedLeast: { py: 40, ry: 20, cy: 20, tk: 3 } };
interface Year extends PlayedYearFacts { season: LeagueSeason; results: { week: number; r: GameResult }[] }
const years: Year[] = [];
const facts = new Map<string, Fact[]>();
let teams: string[] = [];

function playYear(w: LeagueWorld): Year & { end: LeagueWorld } {
  let j = startYear(w, SMALL);
  const start = j.start, weeks = [j.season], results: Year['results'] = [];
  while (j.stage !== 'done') {
    const job = pendingJobs(j)[0];
    if (!job) { weeks.push(j.season); j = finishYear(j); continue; }
    const r = playJob(j.context, job), wk = j.season.week;
    results.push({ week: job.week!, r });
    j = withResults(j, [r]);
    if (j.season.week !== wk) weeks.push(j.season);
  }
  return { start, league: SMALL, weeks, results, season: j.season, end: j.world!, playoffs: results.filter((x) => x.week >= PLAYOFF_WEEK).map(({ week, r }) => ({ round: week - PLAYOFF_WEEK, home: r.home, away: r.away, box: r.box })) };
}

beforeAll(() => {
  let w: LeagueWorld = newWorld(smallFranchise());
  teams = w.franchise.league.teams.map((t) => t.id);
  for (let n = 0; n < 3; n++) { const y = playYear(w); years.push(y); w = y.end; }
  for (const t of teams) { const past: Fact[] = []; for (const y of years) past.push(...yearFacts(y, t, past, CFG)); facts.set(t, past); }
}, 120_000);

const every = (kind: string): Fact[] => [...facts.values()].flat().filter((f) => f.kind === kind);
const yearOf = (f: Fact): Year => years.find((y) => y.season.year === f.when.year)!;
/** The team's game a fact is about, from the game's own result. */
const gameOf = (f: Fact): GameResult => yearOf(f).results.find((x) => x.week === f.when.week && (x.r.home === f.team || x.r.away === f.team))!.r;
/** His line in every game he played before (`f`'s game left out), oldest first, any team. */
const linesBefore = (f: Fact, id: string): StatLine[] => years.flatMap((y) => y.results.filter((x) => y.season.year < f.when.year || (y.season.year === f.when.year && x.week < f.when.week)).map((x) => x.r.box.lines[id] ?? {}));

describe('the writer’s facts', () => {
  it('are plain data, each with its own id, in order, weighed 0 to 1', () => {
    for (const fs of facts.values()) {
      expect(new Set(fs.map((f) => f.id)).size).toBe(fs.length);
      expect(JSON.parse(JSON.stringify(fs))).toEqual(fs);
      expect(inOrder(fs)).toEqual(fs);
      for (const f of fs) { expect(f.weight).toBeGreaterThan(0); expect(f.weight).toBeLessThanOrEqual(1); expect(Object.keys(CFG.base)).toContain(f.kind); }
    }
  });

  it('are the same when they are worked out again', () => {
    const t = teams[2]!, past: Fact[] = [];
    for (const y of years) past.push(...yearFacts(y, t, past, CFG));
    expect(past).toEqual(facts.get(t));
  });

  it('name the man they are about, on the team they say', () => {
    for (const f of [...facts.values()].flat()) {
      // A title belongs to every starter; the rest are about one man.
      if (!f.players.length || f.kind === 'champion') continue;
      const y = f.when.week === 0 ? years.find((x) => x.season.year === f.when.year - 1)! : yearOf(f);
      if (f.kind === 'elsewhere') { expect(teamIds(y.start.franchise, f.team)).not.toContain(f.players[0]); continue; }
      const w = f.when.week === 0 && f.kind !== 'retired' && f.kind !== 'left' ? y.end : y.start, p = w.franchise.players[f.players[0]!]!;
      expect(f.data['name']).toBe(fullName(p));
      expect(teamIds(w.franchise, f.team)).toContain(p.id);
    }
  });

  it('tell each game as it finished', () => {
    expect(every('game').length).toBe(years.reduce((a, y) => a + y.results.length * 2, 0));
    for (const f of every('game')) {
      const r = gameOf(f), me = r.home === f.team ? 0 : 1;
      expect([f.data['us'], f.data['them']]).toEqual([r.score[me], r.score[1 - me]]);
      expect(f.data['vs']).toBe(me ? r.home : r.away);
    }
  });

  it('count a man’s game as the game’s own box does, and claim a best only when it is one', () => {
    const big = [...every('big_game'), ...every('poor_game')];
    expect(big.length).toBeGreaterThan(20);
    for (const f of big) {
      const st = f.data['st'] as (typeof STAT_KEYS)[number], id = f.players[0]!;
      expect(gameOf(f).box.lines[id]?.[st]).toBe(f.data['n']);
      if (f.data['best'] !== undefined) expect(f.data['best']).toBe(linesBefore(f, id).every((l) => (l[st] ?? 0) < Number(f.data['n'])));
      if (f.data['rank'] !== undefined) {
        const week = yearOf(f).results.filter((x) => (f.when.week < PLAYOFF_WEEK ? x.week === f.when.week : x.r === gameOf(f))).flatMap((x) => Object.values(x.r.box.lines));
        expect(f.data['next']).toBe(Math.max(0, ...yearOf(f).results.filter((x) => (f.when.week < PLAYOFF_WEEK ? x.week === f.when.week : x.r === gameOf(f))).flatMap((x) => Object.entries(x.r.box.lines)).filter(([x]) => x !== id).map(([, l]) => l[st] ?? 0)));
        expect(f.data['rank']).toBe(1 + week.filter((l) => (l[st] ?? 0) > Number(f.data['n'])).length);
      }
    }
    expect(big.some((f) => f.data['best'] === true)).toBe(true);
  });

  it('call a first touchdown first only when it was', () => {
    const first = every('first_touchdown');
    expect(first.length).toBeGreaterThan(0);
    for (const f of first) {
      const id = f.players[0]!, tds = (l: StatLine | undefined): number => (l?.rt ?? 0) + (l?.ct ?? 0);
      expect(tds(gameOf(f).box.lines[id])).toBeGreaterThan(0);
      // Regular season games, as the league's careers count them.
      expect(years.flatMap((y) => y.results.filter((x) => x.week < PLAYOFF_WEEK && (y.season.year < f.when.year || (y.season.year === f.when.year && x.week < f.when.week)))).every((x) => tds(x.r.box.lines[id]) === 0)).toBe(true);
      const p = yearOf(f).start.franchise.players[id]!;
      expect(f.when.year - p.experience).toBeGreaterThanOrEqual(years[0]!.season.year);
    }
  });

  it('call a start first once a man, never for one whose past nobody has', () => {
    const first = every('first_start');
    expect(first.length).toBeGreaterThan(0);
    expect(new Set(first.map((f) => f.players[0])).size).toBe(first.length);
    for (const f of first) {
      const y = yearOf(f), p = y.start.franchise.players[f.players[0]!]!;
      expect(f.when.year - p.experience).toBeGreaterThanOrEqual(years[0]!.season.year);
      expect(gameOf(f).snaps[p.id]).toBeGreaterThan(0);
    }
  });

  it('say who was kept, signed and drafted as the league’s own moves do', () => {
    const kinds = { kept: 'resign', signed: 'sign', drafted: 'draft' } as const;
    for (const [kind, tx] of Object.entries(kinds)) {
      const list = every(kind);
      expect(list.length).toBeGreaterThan(0);
      for (const f of list) {
        const end = years.find((y) => y.season.year === f.when.year - 1)!.end;
        const m = transactionsOf(end.ledger!, f.when.year).filter((x) => x.player === f.players[0] && x.team === f.team && x.week === 0).pop()!;
        expect(m.kind).toBe(tx);
        if (f.data['apy'] !== undefined) expect(f.data['apy']).toBe(m.apy);
      }
    }
    for (const f of every('drafted')) expect(f.data['joined']).toBe(f.when.year);
  });

  it('know how a man came after the league has forgotten', () => {
    const last = years[2]!.end, t = teams[0]!, bare = { ...last, ledger: { tx: [], depth: [] }, careers: {} };
    const came = facts.get(t)!.filter((f) => f.kind === 'signed' && f.when.year <= years[1]!.season.year && last.franchise.players[f.players[0]!] && teamIds(last.franchise, t).includes(f.players[0]!));
    for (const f of came) expect(rootOf(bare, t, last.franchise.players[f.players[0]!]!, facts.get(t)!.filter((x) => x.when.year <= f.when.year))).toEqual({ how: 'signed', joined: f.when.year });
    // With nobody's notes and a career elsewhere, it says it doesn't know.
    const p = last.franchise.players[teamIds(last.franchise, t)[0]!]!;
    expect(rootOf({ ...bare, careers: { [p.id]: { gp: 5, seasons: 1, first: last.franchise.clock.year - 1, last: last.franchise.clock.year - 1, line: {}, teams: ['somewhere', t] } } }, t, p)).toEqual({ how: 'here' });
  });

  it('bring a man back only after he was out, with the games he missed', () => {
    const hurt = every('injury'), back = every('return');
    expect(hurt.length).toBeGreaterThan(0);
    for (const f of hurt) expect(gameOf(f).injuries.some((x) => x.id === f.players[0] && x.kind === f.data['what'])).toBe(true);
    for (const f of back) {
      // Not on the field that week (his team may have been off).
      expect(yearOf(f).results.find((x) => x.week === f.when.week && (x.r.home === f.team || x.r.away === f.team))?.r.snaps[f.players[0]!] ?? 0).toBe(0);
      expect(yearOf(f).season.out![f.when.week - 1]).toContain(f.players[0]);
      expect(yearOf(f).season.out![f.when.week]).not.toContain(f.players[0]);
    }
  });

  it('give each team one season, one place in the playoffs or none, and the champion his title', () => {
    for (const y of years) {
      const of = (k: string): Fact[] => every(k).filter((f) => f.when.year === y.season.year);
      expect(of('season').length).toBe(teams.length);
      expect(of('champion').map((f) => f.team)).toEqual([y.season.champion]);
      expect(of('playoffs').filter((f) => f.data['made']).map((f) => f.team).sort()).toEqual([...(y.season.seeds ?? []).flat()].sort());
    }
  });

  it('say a man won a job only if he had none, and lost one only if he has none', () => {
    for (const f of [...every('won_job'), ...every('lost_job')]) {
      const y = f.data['summer'] ? years.find((x) => x.season.year === f.when.year - 1)! : yearOf(f), d = { year: y.season.year, charts: openingCharts(y.start.franchise), out: [], changes: (y.season.depth ?? []).map((c) => ({ week: c.week, team: c.team, lists: c.lists })) };
      const first = (w: number): boolean => CFG.starts.some((s) => chartInWeek(d, f.team, w)[s]?.[0] === f.players[0]);
      if (f.data['summer']) {
        const now = CFG.starts.some((s) => y.end.franchise.depthCharts[f.team]!.slots[s][0] === f.players[0]);
        expect(now).toBe(f.kind === 'won_job');
        if (now) expect(first(y.season.schedule.weeks + 1)).toBe(false);
        continue;
      }
      expect([first(f.when.week), first(f.when.week + 1)]).toEqual(f.kind === 'won_job' ? [false, true] : [true, false]);
      if (f.kind === 'won_job') {
        const weeks = Array.from({ length: f.when.week }, (_, i) => i + 1).filter((w) => !y.season.schedule.byes[f.team]!.includes(w));
        expect(f.data['again']).toBe(weeks.some(first));
        if (f.data['startsBefore'] !== undefined) expect(f.data['startsBefore']).toBeLessThanOrEqual(y.results.filter((x) => x.week <= f.when.week && x.r.snaps[f.players[0]!] !== undefined).length);
      }
    }
  });

  it('count what a man is getting, and what he has passed, from the games themselves', () => {
    const touches = [...every('usage'), ...every('passed_last')];
    for (const k of ['usage', 'passed_last']) expect(every(k).length).toBeGreaterThan(0);
    const sum = (f: Fact, year: number, from: number, to: number, st: string): number => years.find((y) => y.season.year === year)!.results.filter((x) => x.week > from && x.week <= to).reduce((a, x) => a + (x.r.box.lines[f.players[0]!]?.[st as 'ra'] ?? 0), 0);
    for (const f of touches) {
      const st = String(f.data['st']), wk = f.when.week, back = wk - CFG.usage.games;
      if (f.kind === 'usage') expect([sum(f, f.when.year, back, wk, st), sum(f, f.when.year, 0, back, st)]).toEqual([f.data['n'], f.data['nBefore']]);
      else expect([sum(f, f.when.year, 0, wk, st), sum(f, f.when.year - 1, 0, PLAYOFF_WEEK - 1, st)]).toEqual([f.data['n'], f.data['last']]);
    }
    for (const f of every('split')) expect(['w1', 'l1', 't1', 'w2', 'l2', 't2'].reduce((a, k) => a + Number(f.data[k]), 0)).toBe(SMALL.schedule.gamesPerSeason);
  });

  it('know how long the team has waited', () => {
    for (const f of [...every('season'), ...every('playoffs')]) {
      const past = years.filter((y) => y.season.year < f.when.year);
      expect(f.data['before']).toBe(past.length);
      expect(f.data['lastPlayoffs']).toBe(past.filter((y) => (y.season.seeds ?? []).flat().includes(f.team)).pop()?.season.year);
      expect(f.data['lastTitle']).toBe(past.filter((y) => y.season.champion === f.team).pop()?.season.year);
    }
  });

  it('tell a trade or a signing made between two weeks', () => {
    const y = years[1]!, [a, b] = [teams[0]!, teams[1]!], f = y.start.franchise;
    const mine = f.depthCharts[a]!.slots.QB[0]!, his = f.rosters[b]!.active.find((id) => f.players[id]!.position === 'WR')!;
    const swap = (ids: string[], out: string, into: string): string[] => ids.map((x) => (x === out ? into : x));
    const after = { ...f, rosters: { ...f.rosters, [a]: { ...f.rosters[a]!, active: swap(f.rosters[a]!.active, mine, his) }, [b]: { ...f.rosters[b]!, active: swap(f.rosters[b]!.active, his, mine) } } };
    const got = weekFacts({ world: { ...y.start, franchise: after }, team: a, before: y.weeks[1]!, after: y.weeks[2]!, was: f }, CFG);
    expect(got.find((x) => x.kind === 'traded_for')).toMatchObject({ players: [his], data: { from: b, how: 'traded', joined: y.season.year } });
    expect(got.find((x) => x.kind === 'left')).toMatchObject({ players: [mine], data: { way: 'traded', to: b } });
  });

  it('tell a man’s day once, and the rarer it is the more it weighs', () => {
    const big = every('big_game');
    expect(new Set(big.map((f) => `${f.when.year}.${f.when.week}.${f.players[0]}`)).size).toBe(big.length);
    // The same back, the same week, his usual 20 a game: only his yards change.
    const y = years[0]!, id = y.start.franchise.depthCharts[teams[0]!]!.slots.RB[0]!, w = [5, 6, 7].find((x) => y.results.some((g) => g.week === x && (g.r.home === teams[0] || g.r.away === teams[0])))!, b = y.weeks[w - 1]!, a = y.weeks[w]!;
    const top = Math.max(...y.results.filter((x) => x.week === w).flatMap((x) => Object.entries(x.r.box.lines)).filter(([x]) => x !== id).map(([, l]) => l.ry ?? 0));
    const set = (s: LeagueSeason, gp: number, ry: number): LeagueSeason => ({ ...s, players: { ...s.players, [id]: { team: teams[0]!, gp, line: { ry } } } });
    const at = (n: number): Fact | undefined => weekFacts({ world: y.start, team: teams[0]!, before: set(b, 4, 80), after: set(a, 5, 80 + n) }, CFG).find((f) => f.kind === 'big_game' && f.players[0] === id);
    expect(at(19)).toBeUndefined();
    expect(at(21)!.data).toMatchObject({ usual: 20, n: 21, next: top });
    const [usual, more, most] = [21, 35, Math.max(60, 2 * top)].map((n) => at(n)!.weight) as [number, number, number];
    expect(usual).toBeLessThan(more);
    expect(more).toBeLessThan(most);
    expect(most).toBe(1);
  });

  it('keep a line on a man the writer was following after he goes', () => {
    const t = teams[4]!, y = years[1]!, gone = teamIds(y.start.franchise, t).filter((id) => y.end.franchise.players[id] && !teamIds(y.end.franchise, t).includes(id));
    const got = yearFacts(y, t, [], CFG, gone);
    expect(got.filter((f) => f.kind === 'left').map((f) => f.players[0]).sort()).toEqual([...gone].sort());
    const next = years[2]!, after = yearFacts(next, t, got, CFG, gone).filter((f) => f.kind === 'elsewhere');
    expect(after.length).toBeGreaterThan(0);
    for (const f of after) expect(f.data['games'] ?? 0).toBe(next.season.players[f.players[0]!]?.gp ?? 0);
  });

  it('weigh a starter who was kept above a man let go', () => {
    const y = years[2]!, t = teams[3]!, got = offseasonFacts({ before: y.start, season: y.season, after: y.end, team: t }, CFG);
    const kept = got.filter((f) => f.kind === 'kept' && f.data['starts']).map((f) => f.weight), left = got.filter((f) => f.kind === 'left').map((f) => f.weight);
    for (const k of kept) for (const l of left) expect(k).toBeGreaterThan(l);
  });
});
