import { describe, expect, it } from 'vitest';
import { DEFAULT_GAUNTLET, GAUNTLET_SPECS, PICK_ORDER, dailyGauntlet, draftProblems, poolOverall } from '../../src/league/gauntlet';
import { aiPick, boardFives, draftBoard, fitBonus, fiveOf, options, otherFives, seatAt, yourSeat } from '../../src/league/gauntlet/draft';
import { planOf, seasonStageGame, simSeasonStage } from '../../src/league/gauntlet/season';
import { baselineRatings, POSITION_SPECS } from '../../src/franchise';
import { generateFranchise } from '../../src/franchise/generate';
import { playGame } from '../../src/league/match';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league/config';
import { draftBy } from './gauntlet_measure';
import { beforeEv } from '../../engine/test/before_ev';

const g = dailyGauntlet('2026-12-08');
const seats = DEFAULT_GAUNTLET.draft.teams;

/** Your picks by a seeded rule: the k-th option (by id order) each turn. */
function draftWith(x = g, k = 0): string[] {
  const mine: string[] = [];
  for (;;) {
    const b = draftBoard(x, mine);
    if (!b.next) return mine;
    const o = options(x.pool, b.picks, b.next.seat, b.next.round).sort((a, c) => a.id.localeCompare(c.id));
    mine.push(o[(k + mine.length * 3) % o.length]!.id);
  }
}

describe('gauntlet snake draft (J, 2026-12-07)', () => {
  it('snakes: round 1 seat 0 first, round 2 seat 0 last', () => {
    expect([0, 1, seats - 1, seats, seats + 1, 2 * seats].map((t) => seatAt(t, seats))).toEqual([
      { seat: 0, round: 0 }, { seat: 1, round: 0 }, { seat: seats - 1, round: 0 }, { seat: seats - 1, round: 1 }, { seat: seats - 2, round: 1 }, { seat: 0, round: 2 },
    ]);
    expect(yourSeat(g)).toBe(yourSeat(dailyGauntlet('2026-12-08')));
    const seen = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-09'].map((d) => yourSeat(dailyGauntlet(d))));
    expect(seen.size).toBeGreaterThan(2);
  });

  it('the board waits for you, every seat ends with a legal five, nobody twice, and it re-sims from your picks', () => {
    const first = draftBoard(g, []);
    expect(first.next).toEqual({ seat: first.you, round: 0 });
    expect(first.picks).toHaveLength(first.you);
    for (const k of [0, 1, 2, 5]) {
      const mine = draftWith(g, k), b = draftBoard(g, mine);
      expect(b.next).toBeNull();
      expect(b.problem).toBeNull();
      expect(b.picks).toHaveLength(seats * PICK_ORDER.length);
      expect(new Set(b.picks.map((p) => p.id)).size).toBe(b.picks.length);
      for (const five of boardFives(g, b)) expect(draftProblems(g.pool, five)).toEqual([]);
      expect(draftBoard(g, mine)).toEqual(b);
    }
  });

  it('a pick that isn’t there is refused; your first pick changes what the AI takes', () => {
    const b = draftBoard(g, []);
    const notOut = g.pool.find((p) => p.round > 0)!.id;
    expect(draftBoard(g, [notOut]).problem).not.toBeNull();
    const o = options(g.pool, b.picks, b.you, 0);
    const qb = o.filter((p) => p.pos === 'QB').sort((a, c) => poolOverall(c) - poolOverall(a))[0]!;
    const rb = o.filter((p) => p.pos === 'RB').sort((a, c) => poolOverall(c) - poolOverall(a))[0]!;
    const after = (id: string) => draftBoard(g, [id]).picks.map((p) => p.id).join();
    expect(after(qb.id)).not.toBe(after(rb.id));
  });

  it('the AI picks by fit to the day’s bends plus noise, seeded', () => {
    const b = draftBoard(g, []);
    expect(aiPick(g, b.picks, (b.you + 1) % seats, 0)).toBe(aiPick(dailyGauntlet('2026-12-08'), b.picks, (b.you + 1) % seats, 0));
    // A heavy bend values a heavy man more.
    const heavy = { stages: [{ index: 0, kind: 'season' as const, bends: DEFAULT_GAUNTLET.bends.filter((x) => x.id === 'heavy') }] };
    const rbs = g.pool.filter((p) => p.pos === 'RB').sort((a, c) => a.weightLb - c.weightLb);
    expect(fitBonus(heavy, rbs[rbs.length - 1]!)).toBeGreaterThan(fitBonus(heavy, rbs[0]!));
    const noPass = { stages: [{ index: 0, kind: 'season' as const, bends: DEFAULT_GAUNTLET.bends.filter((x) => x.id === 'noPass') }] };
    expect(fitBonus(noPass, g.pool.find((p) => p.pos === 'QB')!)).toBeLessThan(0);
  });

  it('every round brings very good and very bad men, with wild bodies', () => {
    for (const d of ['2026-12-07', '2026-12-08', '2026-12-09']) {
      const x = dailyGauntlet(d);
      for (let r = 0; r < PICK_ORDER.length; r++) {
        const men = x.pool.filter((p) => p.round === r), ovr = men.map(poolOverall), w = men.map((p) => p.weightLb);
        expect(men.length).toBe(Object.values(DEFAULT_GAUNTLET.pool).reduce((a, n) => a + n, 0) / PICK_ORDER.length);
        expect(Math.max(...ovr) - Math.min(...ovr)).toBeGreaterThan(40);
        expect(Math.max(...w) - Math.min(...w)).toBeGreaterThan(100);
        for (const pos of ['QB', 'WR', 'TE', 'RB'] as const) expect(men.some((p) => p.pos === pos)).toBe(true);
      }
    }
  });
});

describe('season stages read the draft and the game plan', () => {
  const s = dailyGauntlet('2026-12-08', GAUNTLET_SPECS.season), stage = s.stages[0]!;
  it('every other position on every team is average; each AI team starts its drafted five', () => {
    const d = draftBy(s, 'best');
    const sg = seasonStageGame(s, stage, d.five, [], 1, { others: d.others });
    const others = sg.state.league.teams.filter((t) => t.id !== sg.team);
    others.forEach((t, k) => {
      const chart = sg.state.depthCharts[t.id]!;
      expect(sg.state.players[chart.slots.QB[0]!]!.lastName).toBe(s.pool.find((p) => p.id === d.others[k]![0])!.lastName);
      const cb = sg.state.players[chart.slots.CB1[0]!]!;
      expect(cb.ratings).toEqual(baselineRatings(cb.position));
      expect(cb.weightLb).toBe(Math.round(POSITION_SPECS[cb.position].weightLb.mean));
    });
    expect(otherFives(s, draftBoard(s, d.mine))).toEqual(d.others);
    expect(fiveOf(s.pool, d.mine)).toEqual(d.five);
  });

  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('a game plan moves the team’s calls (run heavy vs pass heavy), and only that team’s', () => beforeEv(() => {
    const st = generateFranchise(5, { league: { conferences: 1, divisionsPerConference: 1, teamsPerDivision: 2 } });
    const [h, a] = st.league.teams.map((t) => t.id) as [string, string];
    const D = DEFAULT_LEAGUE_SIM_CONFIG.game, quick = { ...D, engine: { ...D.engine, clock: { quarterSeconds: 180 } } };
    const share = (plan: string) => {
      let run = 0, all = 0, them = 0, themAll = 0;
      for (const seed of [1, 2]) {
        const p = planOf(plan), r = playGame(st, h, a, seed, { config: { ...quick, plans: { [h]: { runShift: p.runShift, risk: p.risk } } } });
        run += r.calls[0].run; all += r.calls[0].run + r.calls[0].pass; them += r.calls[1].run; themAll += r.calls[1].run + r.calls[1].pass;
      }
      return { mine: run / all, them: them / themAll };
    };
    const runHeavy = share('run'), passHeavy = share('pass'), bal = share('balanced');
    expect(runHeavy.mine - passHeavy.mine).toBeGreaterThan(0.3);
    expect(Math.abs(bal.them - runHeavy.them)).toBeLessThan(0.15);
    expect(planOf('nope').id).toBe('balanced');
  }), 60000);

  it('a strong drafted five out-wins a weak one, and a try re-sims exactly from its record (picks, seed, plan)', () => {
    // Short games keep the test quick; the measured clear rates at the shipped length are in docs/decisions/pinpoint_and_the_builds_that_still_win_nowhere.md.
    const quick = { ...DEFAULT_GAUNTLET, season: { ...DEFAULT_GAUNTLET.season, quarterSeconds: 60, games: 6, weeks: 7, byeWindow: { first: 2, last: 6 } } };
    const strong = draftBy(s, 'best'), weak = draftBy(s, 'worst');
    const sim = (d: typeof strong, plan?: string) => simSeasonStage(seasonStageGame(s, stage, d.five, [], 11, { others: d.others, ...(plan ? { plan } : {}) }, quick)).standing;
    const a = sim(strong), b = sim(weak);
    expect(a.w).toBeGreaterThan(b.w);
    expect(sim(strong)).toEqual(a);
    expect(sim(strong, 'balanced')).toEqual(a);
  }, 120000);
});
