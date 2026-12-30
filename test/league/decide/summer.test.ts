import { beforeAll, describe, expect, it } from 'vitest';
import { afterSeason, startYear, stepYear, summerAsk, type LeagueSimConfig, type LeagueWorld, type YearJob } from '../../../src/league';
import { newWorld } from '../../../src/league/world';
import { STAFF_DECIDES, type Area, type SummerMove, type SummerStep, type Who } from '../../../src/league/decide';
import type { SummerCalls } from '../../../src/league/cap';
import { transactionsOf } from '../../../src/league/transactions';
import { payroll } from '../../../src/franchise/contracts';
import { SMALL, smallFranchise } from '../fixtures';

/** One season played (a league whose summer has trades in it); its summers start from here. Deals run longer than a new league's, so rosters are full and there is someone to cut. */
let j: YearJob, long: LeagueWorld;
beforeAll(() => {
  j = startYear(newWorld(smallFranchise(6), { adaptive: false }), SMALL);
  while (j.stage !== 'offseason') j = stepYear(j);
  const f = j.start.franchise, players = Object.fromEntries(Object.entries(f.players).map(([id, p]) => {
    const c = p.contract;
    return [id, c ? { ...p, contract: { ...c, salaries: [...c.salaries, c.salaries.at(-1)!, c.salaries.at(-1)!], guaranteed: c.signingBonus } } : p];
  }));
  long = { ...j.start, franchise: { ...f, players } };
}, 120_000);

const teams = (): string[] => j.start.franchise.league.teams.map((t) => t.id);
const calls = (team: string, who: Partial<Record<Area, Who>>): SummerCalls => ({ year: j.season.year, team, deals: {}, who: { ...STAFF_DECIDES, ...who }, said: {} });
const after = (w: LeagueWorld, cfg: LeagueSimConfig, summer?: SummerCalls) => afterSeason(w, j.season, cfg, cfg, undefined, undefined, summer ? { summer } : {});
/** Answer every step with `say`, as the Ask me step does. */
function through(w: LeagueWorld, cfg: LeagueSimConfig, c: SummerCalls, say: (ideas: SummerMove[], step: SummerStep) => SummerMove[]): { c: SummerCalls; asked: Partial<Record<SummerStep, SummerMove[]>> } {
  const asked: Partial<Record<SummerStep, SummerMove[]>> = {};
  for (let guard = 0; guard < 9; guard++) {
    const q = summerAsk(w, j.season, cfg, c, undefined, cfg);
    if (!q) return { c, asked };
    asked[q.step] = q.ideas;
    c = { ...c, said: { ...c.said, [q.step]: { moves: say(q.ideas, q.step) } } };
  }
  throw new Error('still asking');
}

/** A league with a cap `k` times as big, that looks for more trades. */
const capped = (k: number): LeagueSimConfig => ({ ...SMALL, contracts: { ...SMALL.contracts!, cap: SMALL.contracts!.cap * k }, trades: { ...SMALL.trades, attemptsPerTeam: 6 } });
const ASK = { sign: 'ask', cut: 'ask', trade: 'ask' } as const;
const movesIn = (w: LeagueWorld) => transactionsOf(w.ledger!, j.season.year + 1);
const men = (w: LeagueWorld, t: string): string[] => { const r = w.franchise.rosters[t]!; return [...r.active, ...r.practice, ...r.reserve]; };

describe('who decides: the summer', () => {
  it('yes to everything is the summer his staff would have had, bit for bit, at every step', () => {
    const seen = new Set<string>();
    for (const [w, k] of [[j.start, 1], [long, 1], [j.start, 0.6]] as const) {
      const cfg = capped(k), plain = JSON.stringify(after(w, cfg));
      for (const t of teams()) {
        const r = through(w, cfg, calls(t, ASK), (ideas) => ideas);
        for (const [s, m] of Object.entries(r.asked)) if (m!.length) seen.add(s);
        expect(JSON.stringify(after(w, cfg, r.c)) === plain, `${t} at ${k}`).toBe(true);
      }
    }
    expect([...seen].sort()).toEqual(['cap', 'roster', 'sign', 'trade']);
  }, 120_000);

  it('no settings, or Staff for everything, never asks and changes nothing', () => {
    const t = teams()[0]!, plain = JSON.stringify(after(long, SMALL));
    for (const c of [calls(t, {}), { year: j.season.year, team: t, deals: {} }]) {
      expect(summerAsk(long, j.season, SMALL, c, undefined, SMALL)).toBeNull();
      expect(JSON.stringify(after(long, SMALL, c)) === plain).toBe(true);
    }
  });

  it('no means no: nobody signed, cut for a signing or traded, and the league goes on around him', () => {
    for (const [w, k] of [[j.start, 1], [long, 1]] as const) for (const t of teams()) {
      const cfg = capped(k), { c } = through(w, cfg, calls(t, ASK), (ideas, step) => (step === 'roster' || step === 'cap' ? ideas : []));
      const a = after(w, cfg, c), mine = movesIn(a).filter((m) => (m.team === t || m.from === t));
      expect(mine.filter((m) => m.kind === 'sign' || m.kind === 'trade')).toEqual([]);
      for (const o of teams()) if (o !== t) expect(a.franchise.rosters[o]!.active.length).toBeGreaterThan(45);
      expect(Object.values(a.franchise.rosters).flatMap((r) => [...r.active, ...r.practice]).every((id) => a.franchise.players[id]!.contract)).toBe(true);
    }
  }, 120_000);

  it('Me: his staff has no ideas; the step waits only where there is something to do', () => {
    const t = teams().find((x) => through(long, SMALL, calls(x, ASK), (i) => i).asked.roster?.length)!, me = { sign: 'me', cut: 'me', trade: 'me' } as const;
    const q = summerAsk(long, j.season, SMALL, calls(t, me), undefined, SMALL)!;
    expect(q.step).toBe('roster');
    expect(q.ideas).toEqual([]);
    expect(q.state.rosters[t]!.active.length).toBeGreaterThan(53);
    const { asked } = through(long, SMALL, calls(t, me), () => []);
    expect(Object.keys(asked)).toEqual(['roster', 'sign']);
  });

  it('his own cuts stand in for his staff’s, and a man he keeps is kept', () => {
    const t = teams().find((x) => (through(long, SMALL, calls(x, ASK), (i) => i).asked.roster?.length ?? 0) > 1)!;
    const q = summerAsk(long, j.season, SMALL, calls(t, { cut: 'ask' }), undefined, SMALL)!, theirs = q.ideas.map((m) => (m as { player: string }).player);
    const other = q.state.rosters[t]!.active.filter((id) => !theirs.includes(id)).slice(0, theirs.length);
    const a = after(long, SMALL, { ...calls(t, { cut: 'ask', sign: 'me' }), said: { roster: { moves: other.map((player) => ({ kind: 'cut', player })) } } });
    for (const id of theirs) expect(men(a, t)).toContain(id);
    for (const id of other) expect(men(a, t)).not.toContain(id);
    expect(a.franchise.rosters[t]!.active.length).toBeLessThanOrEqual(53);
  });

  it('a free agent he picks himself signs in turn: his if nobody ahead of him wanted the man, never over the cap', () => {
    for (const t of teams()) {
      const c = calls(t, { sign: 'me', trade: 'me', cut: 'me' }), q = summerAsk(j.start, j.season, SMALL, c, undefined, SMALL)!;
      expect(q.step).toBe('sign');
      const on = new Set(Object.values(q.state.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]));
      const free = Object.keys(q.state.players).filter((id) => !on.has(id)).slice(0, 6);
      const a = after(j.start, SMALL, { ...c, said: { sign: { moves: free.map((player) => ({ kind: 'sign', player, list: 'active' })) } } });
      const got = free.filter((id) => men(a, t).includes(id)), elsewhere = free.filter((id) => teams().some((o) => o !== t && men(a, o).includes(id)));
      // A full roster signs nobody until he says who goes.
      expect(got.length > 0, t).toBe(q.state.rosters[t]!.active.length < 53);
      expect(movesIn(a).filter((m) => m.kind === 'sign' && m.team === t).map((m) => m.player).sort()).toEqual([...got].sort());
      expect(got.length + elsewhere.length).toBeLessThanOrEqual(free.length);
      expect(payroll(a.franchise, t, j.season.year + 1)).toBeLessThanOrEqual(SMALL.contracts!.cap);
    }
  });

  it('a no to one trade leaves the ones he said yes to, and a team told no isn’t traded with', () => {
    const cfg = capped(1.5);
    let tried = 0;
    for (const t of teams()) {
      const ask = calls(t, { trade: 'ask' }), all = through(j.start, cfg, ask, (i) => i).asked.trade ?? [];
      const men = (m: SummerMove): string[] => (m.kind === 'trade' ? [...m.sides.gives, ...m.sides.gets].flatMap((x) => (x.kind === 'player' ? [x.playerId] : [])) : []);
      const traded = (say: SummerMove[]): string[] => movesIn(after(j.start, cfg, { ...ask, said: { trade: { moves: say } } })).filter((m) => m.kind === 'trade' && (m.team === t || m.from === t)).map((m) => m.player).sort();
      expect(traded([]), t).toEqual([]);
      for (const one of all) { tried++; expect(traded([one]), t).toEqual(men(one).sort()); }
      expect(movesIn(after(j.start, cfg, calls(t, { trade: 'me' }))).filter((m) => m.kind === 'trade' && (m.team === t || m.from === t))).toEqual([]);
    }
    expect(tried).toBeGreaterThan(2);
  }, 60_000);
});
