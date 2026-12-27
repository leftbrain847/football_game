/**
 * Team makeup and usage learned from the film (src/league/usage): with no film everything is today's rule (ratings,
 * fixed rotation shares, the trade model's position weights, the plan's roster counts); with film, production, bodies,
 * on/off EPA and each position's swing move them, shrunk, bounded, times trust. Pins always win.
 * `LONG=1` adds the report: a 5-season 8-team adaptive league, standard rules against "no forward passes".
 */
import { describe, expect, it } from 'vitest';
import { autoDepthChart, overall, pinPlayer, type FranchiseState, type PlayerId, type TeamId } from '../../src/franchise';
import { DEFAULT_GEN } from '../../src/franchise/genconfig';
import { POSITIONS } from '../../src/franchise/positions';
import { DEFAULT_TRADE_CONFIG } from '../../src/franchise/trade';
import { matchLineups } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, DEFAULT_ROTATION, newWorld, playGame, simYears } from '../../src/league';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { teamMoves, usageDepthCharts } from '../../src/league/usage/depth';
import { learnUsage, newUsageState, type UsageState } from '../../src/league/usage/learn';
import { learnedRotation, usageModel } from '../../src/league/usage/model';
import { emptyUsage, type UsageTape } from '../../src/league/usage/record';
import { printReport, usageReport } from './usage_measure';
import { SMALL, smallFranchise } from './fixtures';

const LONG = !!process.env.LONG;
const f0 = smallFranchise(31), team = f0.league.teams[0]!.id;
const ofPos = (f: FranchiseState, t: TeamId, pos: string): PlayerId[] => f.rosters[t]!.active.filter((id) => f.players[id]!.position === pos).sort();

describe('no film: today\'s rules exactly', () => {
  const m = usageModel(undefined);
  it('weights, rotation, targets, worth, production and preferences', () => {
    expect(m.leagueWeights()).toEqual(DEFAULT_TRADE_CONFIG.player.positionWeight);
    expect(m.weights(team)).toEqual(DEFAULT_TRADE_CONFIG.player.positionWeight);
    expect(m.rotation(team, DEFAULT_ROTATION)).toEqual(DEFAULT_ROTATION);
    expect(learnedRotation(undefined, DEFAULT_ROTATION)).toBe(DEFAULT_ROTATION);
    for (const p of POSITIONS) expect(m.targets()[p]).toBe(DEFAULT_GEN.plan[p].count);
    expect(m.posPrefs(team)).toEqual({});
    expect(m.bodyPrefs(team, 10)).toEqual({});
    for (const id of f0.rosters[team]!.active.slice(0, 10)) expect(m.worth({ ...f0.players[id]!, id })).toBe(overall(f0.players[id]!));
  });
  it('depth charts: no advice and no film give today\'s chart', () => {
    for (const t of f0.league.teams) expect(autoDepthChart(f0, t.id, DEFAULT_GEN, {})).toEqual(autoDepthChart(f0, t.id));
    const d = usageDepthCharts(f0, m, 2027);
    expect(d.moves).toEqual([]);
    for (const t of f0.league.teams) expect(d.state.depthCharts[t.id]).toEqual(autoDepthChart(f0, t.id));
  });
});

describe('the film of who played where', () => {
  const [home, away] = [f0.league.teams[0]!.id, f0.league.teams[1]!.id];
  const lineups = matchLineups(f0, home, away)!;
  const off = playGame(f0, home, away, 77, { lineups, config: DEFAULT_LEAGUE_SIM_CONFIG.game });
  const on = playGame(f0, home, away, 77, { lineups, config: DEFAULT_LEAGUE_SIM_CONFIG.game, usage: true, rotation: [DEFAULT_ROTATION, DEFAULT_ROTATION] });
  it('filming changes nothing in the game', () => {
    const { tape: a, ...ra } = off, { tape: b, ...rb } = on;
    expect(rb).toEqual(ra);
    const { usage, ...bt } = b;
    expect(bt).toEqual(a);
    expect(usage).toBeDefined();
  });
  it('eleven men a snap on each side, each at one slot; touches never more than snaps', () => {
    const u = on.tape.usage!;
    for (const t of [home, away]) for (const s of ['o', 'd'] as const) {
      const side = u.side[`${t}|${s}`]!;
      const mine = Object.entries(u.p).filter(([k]) => k.startsWith(`${t}|`) && (s === 'o') === isOffense(k.split('|')[2]!));
      expect(mine.reduce((a, [, l]) => a + l[0], 0)).toBe(11 * side[0]);
    }
    for (const [k, l] of Object.entries(u.t)) expect(l[0]).toBeLessThanOrEqual(u.p[k]![0]);
    // Every rotating slot's snaps add up to its side's (on or resting).
    const rb = u.rot[`${home}|RB`]!;
    expect(rb[0] + rb[2]).toBeGreaterThan(0);
    expect(rb[2]).toBeGreaterThan(0);
  });
});
const OFFENSE = new Set(['QB', 'RB', 'RB2', 'X', 'Z', 'H', 'Y', 'Y2', 'LT', 'LG', 'C', 'RG', 'RT']);
const isOffense = (slot: string): boolean => OFFENSE.has(slot);

/** A season's film made up: one team, one slot, chosen lines. */
function film(lines: Partial<UsageTape>): UsageTape { return { ...emptyUsage(), ...lines }; }

describe('learning from the film', () => {
  const [rb1, rb2] = ofPos(f0, team, 'RB');
  it('a backup whose snaps beat the starter\'s gains production; decay and leaving the league', () => {
    // 600 snaps: the starter on 400 at −0.05 a snap, the backup on 200 at +0.25.
    const u = learnUsage(undefined, film({ p: { [`${team}|${rb1}|RB`]: [400, -2000], [`${team}|${rb2}|RB`]: [200, 5000] }, side: { [`${team}|o`]: [600, 3000] }, t: {} }), f0, f0);
    const m = usageModel(u);
    expect(m.prodPoints(rb2!, 'RB', f0.players[rb2!]!)).toBeGreaterThan(0);
    expect(m.prodPoints(rb1!, 'RB', f0.players[rb1!]!)).toBeLessThan(0);
    expect(Math.abs(m.prodPoints(rb2!, 'RB', f0.players[rb2!]!))).toBeLessThanOrEqual(DEFAULT_USAGE_CONFIG.production.maxPoints);
    const again = learnUsage(u, undefined, f0, f0);
    expect(again.players[rb2!]!.RB![4]).toBeCloseTo(200 * DEFAULT_USAGE_CONFIG.decay, 5);
    const gone = learnUsage(u, undefined, f0, { ...f0, players: Object.fromEntries(Object.entries(f0.players).filter(([id]) => id !== rb2)) });
    expect(gone.players[rb2!]).toBeUndefined();
  });
  it('rotation: a starter far better than his sub plays more, one far worse less; bounded', () => {
    const better = learnedRotation({ RB: [2000, 40000, 1000, -20000] }, DEFAULT_ROTATION);
    const worse = learnedRotation({ RB: [2000, -40000, 1000, 20000] }, DEFAULT_ROTATION);
    expect(better.RB!).toBeGreaterThan(DEFAULT_ROTATION.RB!);
    expect(better.RB!).toBeLessThanOrEqual(DEFAULT_USAGE_CONFIG.rotation.ceiling);
    expect(worse.RB!).toBeLessThan(DEFAULT_ROTATION.RB!);
    expect(worse.RB!).toBeGreaterThanOrEqual(DEFAULT_USAGE_CONFIG.rotation.floor);
    expect(better.LE).toBe(DEFAULT_ROTATION.LE);
  });
  it('position value: a position whose better men swing more EPA is worth more, within the bounds; unmeasured ones keep the prior', () => {
    // Every position measured with the same clear slope, receivers with a much bigger one.
    const s = statsOf((p) => (p === 'WR' ? 0.02 : 0.004), 0.01);
    const m = usageModel(s), w = m.leagueWeights(), prior = DEFAULT_TRADE_CONFIG.player.positionWeight;
    expect(w.WR / prior.WR).toBeGreaterThan(1.3);
    expect(w.QB / prior.QB).toBeLessThan(1);
    for (const p of POSITIONS) expect(w[p] / prior[p]).toBeLessThanOrEqual(DEFAULT_USAGE_CONFIG.value.maxRatio + 1e-9);
    expect(w.K).toBe(prior.K);
    expect(m.posPrefs(team).WR).toBeGreaterThan(0);
    // Roster targets follow: more receivers, the total the plan's.
    const tg = m.targets(), plan = DEFAULT_GEN.plan;
    expect(tg.WR).toBeGreaterThan(plan.WR.count);
    expect(Math.abs(POSITIONS.reduce((a, p) => a + tg[p], 0) - POSITIONS.reduce((a, p) => a + plan[p].count, 0))).toBeLessThanOrEqual(3);
  });
  it('position value: noise moves nothing (no floor for a position whose slope came out flat or negative)', () => {
    // Before, a slope at or under zero read as no swing at all: in a small league's noisy film receivers sank to ~0.59.
    for (const flat of [0, -0.003]) {
      const s = statsOf((p) => (p === 'WR' ? flat : 0), 0.03);
      const w = usageModel(s).leagueWeights(), prior = DEFAULT_TRADE_CONFIG.player.positionWeight;
      for (const p of POSITIONS) expect(w[p]).toBeCloseTo(prior[p], 6);
    }
    // A clear league-wide swing, receivers' line flat but too noisy to say so: shrunk toward their share, near the prior.
    const prior = DEFAULT_TRADE_CONFIG.player.positionWeight;
    const s = statsOf((p) => (p === 'WR' ? 0 : 0.004 * prior[p as keyof typeof prior]), (p) => (p === 'WR' ? 0.5 : 0.005));
    const w = usageModel(s).leagueWeights();
    expect(Math.abs(w.WR / prior.WR - 1)).toBeLessThan(0.1);
    // The same flat line measured cleanly is evidence: receivers fall.
    const clear = usageModel(statsOf((p) => (p === 'WR' ? 0 : 0.004 * prior[p as keyof typeof prior]), 0.005)).leagueWeights();
    expect(clear.WR).toBeLessThan(prior.WR * 0.6);
  });
  it('position value: the ball going elsewhere takes a position\'s value with it (touches a snap against the standard game)', () => {
    const std = DEFAULT_USAGE_CONFIG.value.touchRate, prior = DEFAULT_TRADE_CONFIG.player.positionWeight;
    const at = (wr: number, rb: number): Record<string, number> => {
      const s: UsageState = { ...newUsageState(), seasons: 3, touch: { WR: [wr * 40_000, 0, 40_000], RB: [rb * 15_000, 0, 15_000], TE: [std.TE! * 12_000, 0, 12_000] } };
      return usageModel(s).leagueWeights();
    };
    const standard = at(std.WR!, std.RB!);
    expect(standard.WR).toBeCloseTo(prior.WR, 6);
    expect(standard.RB).toBeCloseTo(prior.RB, 6);
    const noPass = at(0.017, 0.9);
    expect(noPass.WR).toBeLessThan(prior.WR * 0.6);
    expect(noPass.RB).toBeGreaterThan(prior.RB * 1.2);
    expect(noPass.TE).toBeCloseTo(prior.TE, 6);
  });
});

/** A usage state whose position lines are 60 player-seasons each, EPA a snap = slope × (overall − 80) + noise. */
function statsOf(slopeOf: (p: string) => number, noise: number | ((p: string) => number)): UsageState {
  const s: UsageState = { ...newUsageState(), seasons: 3 };
  for (const [pi, p] of POSITIONS.entries()) {
    if (p === 'K' || p === 'P') continue;
    const st: [number, number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60; i++) {
      const x = 70 + (i % 21), e = (typeof noise === 'number' ? noise : noise(p)) * Math.sin(i * 12.9898 + pi * 78.233) * Math.SQRT2, y = slopeOf(p) * (x - 80) + e, w = 500;
      st[0] += w; st[1] += w * x; st[2] += w * y; st[3] += w * x * x; st[4] += w * x * y; st[5] += 1; st[6] += w * y * y; st[7] += w * w;
    }
    s.pos[p] = st as never;
  }
  return s;
}

describe('moves across positions', () => {
  // The film says big bodies at back win: 2,000 snaps a bin of 280–360 lb backs, each +0.6 a snap past his ratings.
  const dts = ofPos(f0, team, 'DT');
  const big = dts.sort((a, b) => f0.players[b]!.weightLb - f0.players[a]!.weightLb)[0]!, wt = f0.players[big]!.weightLb;
  const s: UsageState = { ...newUsageState(), seasons: 2 };
  for (let lb = 280; lb <= 360; lb += 20) s.bodies[`RB:${lb}`] = [2000, 2000 * 60];
  // The lines above are snap lines (two numbers), read with the weight bins kept by snaps: `bodies.byPlayers` off, set
  // here (it ships on, where a bin is its men: one_rule.test.ts).
  const m = usageModel(s, { trust: { [team]: 1.5 } }, { ...DEFAULT_USAGE_CONFIG, bodies: { ...DEFAULT_USAGE_CONFIG.bodies, byPlayers: { ...DEFAULT_USAGE_CONFIG.bodies.byPlayers, enabled: false } }, explore: { ...DEFAULT_USAGE_CONFIG.explore, chance: 0 } });
  it('a big defensive tackle moves to running back when the bodies there win', () => {
    expect(wt).toBeGreaterThan(280);
    const moves = teamMoves(f0, team, m, 2027);
    const toRb = moves.find((x) => x.to === 'RB');
    expect(toRb?.from).toMatch(/DT|DE|OT|OG|C|TE|LB/);
    const d = usageDepthCharts(f0, m, 2027);
    expect(d.state.depthCharts[team]!.slots.RB[0]).toBe(toRb!.id);
    // He starts there and nowhere else.
    const chart = d.state.depthCharts[team]!.slots;
    for (const [slot, ids] of Object.entries(chart)) if (slot !== 'RB' && slot !== 'KR' && slot !== 'PR') expect(ids[0]).not.toBe(toRb!.id);
  });
  it('a pinned back stays: the staff moves nobody into a pinned slot, and never moves a pinned man', () => {
    const rb = ofPos(f0, team, 'RB')[0]!;
    const pinned = pinPlayer(f0, team, rb, 'RB', 0);
    expect(teamMoves(pinned, team, m, 2027).some((x) => x.to === 'RB')).toBe(false);
    expect(usageDepthCharts(pinned, m, 2027).state.depthCharts[team]!.slots.RB[0]).toBe(rb);
    const de = ofPos(f0, team, 'DE')[0]!;
    const pinnedDe = pinPlayer(f0, team, de, 'LE', 0);
    expect(teamMoves(pinnedDe, team, m, 2027).some((x) => x.id === de)).toBe(false);
  });
  it('the placement is a starter the staff chose: a user pin on the slot wins over it', () => {
    const rb = ofPos(f0, team, 'RB')[0]!;
    const chart = autoDepthChart(pinPlayer(f0, team, rb, 'RB', 0), team, DEFAULT_GEN, { placements: [{ id: big, slot: 'RB' }] });
    expect(chart.slots.RB[0]).toBe(rb);
    const free = autoDepthChart(f0, team, DEFAULT_GEN, { placements: [{ id: big, slot: 'RB' }] });
    expect(free.slots.RB[0]).toBe(big);
    expect(free.slots.LDT[0]).not.toBe(big);
    expect(free.slots.RDT[0]).not.toBe(big);
  });
});

describe('an adaptive league learns its usage', () => {
  it('two seasons: film kept, a report line a season, pins kept, every chart full', { timeout: 300_000 }, () => {
    const t = f0.league.teams[2]!.id, te = ofPos(f0, t, 'TE')[0]!;
    const w0 = newWorld(pinPlayer(f0, t, te, 'RB', 0), { adaptive: true });
    const w = simYears(w0, 2, SMALL);
    expect(w.usage?.seasons).toBe(2);
    expect(w.usage?.log.length).toBe(2);
    if (w.franchise.rosters[t]!.active.includes(te)) expect(w.franchise.depthCharts[t]!.slots.RB[0]).toBe(te);
    for (const m of w.usage!.log.flatMap((l) => l.moves)) expect(m.id).not.toBe(te);
    for (const tm of w.franchise.league.teams) for (const slot of ['QB', 'RB', 'X', 'LT', 'LE', 'MLB', 'CB1', 'FS'] as const) expect(w.franchise.depthCharts[tm.id]!.slots[slot].length).toBeGreaterThan(0);
    // The history keeps the film without who played where.
    for (const h of w.history) expect(h.tape.usage).toBeUndefined();
  });
  it.runIf(LONG)('report: five seasons, standard against no forward passes', { timeout: 3_600_000 }, () => {
    const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 } } } };
    const NO_PASS = { name: 'No forward passes', when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } };
    const std = usageReport({}, 5, CFG), none = usageReport({ customRules: { list: [NO_PASS] } }, 5, CFG);
    // eslint-disable-next-line no-console
    console.log(`${printReport('standard', std)}\n${printReport('no forward passes', none)}`);
    const last = (r: typeof std) => r.lines[r.lines.length - 1]!.weights;
    expect(last(none).WR!).toBeLessThan(last(std).WR!);
    expect(last(none).WR!).toBeLessThan(DEFAULT_TRADE_CONFIG.player.positionWeight.WR);
    // A standard league's receivers stay near their prior every season (before: 1.09 → 0.59 on noise).
    for (const l of std.lines) expect(Math.abs(l.weights.WR! / DEFAULT_TRADE_CONFIG.player.positionWeight.WR - 1)).toBeLessThan(0.25);
  });
});
