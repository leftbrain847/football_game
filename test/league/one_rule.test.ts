/**
 * One rule everywhere (docs/decisions/every_attribute_evaluated.md): evidence is believed by player-seasons and only
 * when clear of its own noise. The height bins hold it in height_value.test.ts; here the two places it was added to
 * behind their own switches: the regression's slopes (`ratings.minZ`) and the weight bins (`bodies.byPlayers`). Both
 * ship off, and off is exactly what it was.
 */
import { describe, expect, it } from 'vitest';
import { RATING_KEYS, type RatingKey } from '../../engine/src';
import type { FranchiseState, Player, PlayerId } from '../../src/franchise';
import { hashUnit } from '../../src/franchise/trade';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { clearOf, learnUsage, newUsageState, ratingFit, ratingStatsLength, type HeightLine, type UsageState } from '../../src/league/usage/learn';
import { usageModel } from '../../src/league/usage/model';
import { emptyUsage, type UsageTape } from '../../src/league/usage/record';
import { smallFranchise } from './fixtures';

const C = DEFAULT_USAGE_CONFIG;
const BAR: UsageConfig = { ...C, ratings: { ...C.ratings, minZ: 2 } };
const BY_PLAYERS: UsageConfig = { ...C, bodies: { ...C.bodies, byPlayers: { ...C.bodies.byPlayers, enabled: true } } };
const f0 = smallFranchise(31), team = f0.league.teams[0]!.id;
const backs = (f: FranchiseState): PlayerId[] => Object.values(f.rosters).flatMap((r) => r.active).filter((id) => f.players[id]!.position === 'RB').sort();
const teamOf = (f: FranchiseState, id: PlayerId): string => Object.values(f.rosters).find((r) => r.active.includes(id))!.teamId;

/** A season in which every back's touches earned `per` EPA a touch per point of `key` over the backs' average, plus his own luck (`noise` EPA a touch, seeded by `salt`). */
function filmPaying(f: FranchiseState, key: RatingKey, per: number, noise: number, salt: number): UsageTape {
  const ids = backs(f), mean = ids.reduce((a, id) => a + f.players[id]!.ratings[key], 0) / ids.length;
  const tape: UsageTape = { ...emptyUsage() };
  for (const id of ids) {
    const t = teamOf(f, id), k = `${t}|${id}|RB`, luck = (hashUnit(salt, 'luck', id) - 0.5) * 2 * noise;
    tape.p[k] = [300, 0];
    (tape.t ??= {})[k] = [150, Math.round(150 * (per * (f.players[id]!.ratings[key] - mean) + luck) * 100)];
    const s = tape.side[`${t}|o`] ?? [0, 0];
    tape.side[`${t}|o`] = [s[0] + 600, s[1]];
  }
  return tape;
}
/** Four seasons of it, each man's luck drawn afresh each season. */
const seasons = (cfg: UsageConfig, per: number, noise: number, n = 4, salt = 1): UsageState => { let u: UsageState | undefined; for (let i = 0; i < n; i++) u = learnUsage(u, filmPaying(f0, 'speed', per, noise, salt * 100 + i), f0, f0, cfg); return u!; };

describe('the regression: a slope is worth only as far as it stands clear of its own standard error', () => {
  it('ships off (minZ 0): the sums and the fit are what they were', () => {
    expect(C.ratings.minZ).toBe(0);
    const u = seasons(C, 0.004, 0.05);
    expect(u.ratings!.RB!.length).toBe(ratingStatsLength(RATING_KEYS.length));
    expect(ratingFit(u.ratings!.RB, C.ratings)!.z).toBeUndefined();
    expect(clearOf(0.1, 0)).toBe(1);
  });
  it('on, the sums hold two more numbers (the residual\'s spread, the effective number of men); sums without them start over', () => {
    const u = seasons(BAR, 0.004, 0.05);
    expect(u.ratings!.RB!.length).toBe(ratingStatsLength(RATING_KEYS.length) + 2);
    expect(ratingStatsLength(RATING_KEYS.length, BAR.ratings)).toBe(u.ratings!.RB!.length);
    const old = seasons(C, 0.004, 0.05);
    expect(usageModel(old, {}, BAR).ratingValues('RB')).toEqual([]);
    const next = learnUsage(old, filmPaying(f0, 'speed', 0.004, 0.05, 9), f0, f0, BAR);
    expect(next.ratings!.RB![1]).toBe(learnUsage(undefined, filmPaying(f0, 'speed', 0.004, 0.05, 9), f0, f0, BAR).ratings!.RB![1]);
  });
  it('a rating that truly pays stands clear and keeps its worth; the ones that only caught the men\'s luck are worth nothing', () => {
    const plain = usageModel(seasons(C, 0.004, 0.05), {}, C), held = usageModel(seasons(BAR, 0.004, 0.05), {}, BAR);
    const fit = ratingFit(seasons(BAR, 0.004, 0.05).ratings!.RB, BAR.ratings)!, at = (k: RatingKey): number => RATING_KEYS.indexOf(k);
    expect(Math.abs(fit.z![at('speed')]!)).toBeGreaterThan(4);
    const worth = (m: typeof plain): Record<string, number> => Object.fromEntries(m.ratingValues('RB'));
    // Without the bar every rating is given some worth by the men's luck; with it, far fewer are.
    expect(Object.keys(worth(plain)).length).toBeGreaterThan(10);
    expect(Object.keys(worth(held)).length).toBeLessThanOrEqual(Object.keys(worth(plain)).length / 2);
    expect(held.ratingValues('RB')[0]![0]).toBe('speed');
    expect(worth(held).speed!).toBeGreaterThan(0.75 * worth(plain).speed!);
    expect(worth(held).speed!).toBeLessThanOrEqual(worth(plain).speed!);
    // Every slope the bar lets through is past it, and is the plain slope times how far past (`clearOf`).
    RATING_KEYS.forEach((k, i) => { if (Math.abs(fit.z![i]!) <= 2) expect(Math.abs(fit.slope[i]!), k).toBe(0); });
  });
  it('film that is only luck: nothing is found, where the plain fit moves men by points', () => {
    const pts = (m: ReturnType<typeof usageModel>): number => Math.max(...backs(f0).map((id) => Math.abs(m.ratingPoints(null, 'RB', f0.players[id]!))));
    const found = [1, 2, 3, 4, 5].map((salt) => [pts(usageModel(seasons(C, 0, 1, 4, salt), {}, C)), pts(usageModel(seasons(BAR, 0, 1, 4, salt), {}, BAR))]);
    // Over five draws of luck the plain fit always moves someone; the bar lets about one slope in twenty through, so
    // most draws find nothing at all and the rest far less.
    const sum = (i: 0 | 1): number => found.reduce((a, x) => a + x[i]!, 0);
    for (const [plain] of found) expect(plain).toBeGreaterThan(0.3);
    expect(found.filter(([, held]) => held === 0).length).toBeGreaterThanOrEqual(3);
    expect(sum(1)).toBeLessThan(sum(0) / 4);
  });
  it('how far past: nothing at the bar, three quarters at twice it', () => {
    expect(clearOf(2, 2)).toBe(0);
    expect(clearOf(-1.5, 2)).toBe(0);
    expect(clearOf(4, 2)).toBe(0.75);
    expect(clearOf(-4, 2)).toBe(0.75);
    expect(clearOf(Infinity, 2)).toBe(1);
  });
});

describe('the weight bins kept by players', () => {
  const [rb1, rb2] = f0.rosters[team]!.active.filter((id) => f0.players[id]!.position === 'RB').sort() as [PlayerId, PlayerId];
  const set = (f: FranchiseState, b: Record<PlayerId, Partial<Pick<Player, 'weightLb'>>>): FranchiseState => ({ ...f, players: { ...f.players, ...Object.fromEntries(Object.entries(b).map(([id, x]) => [id, { ...f.players[id]!, ...x }])) } });
  const f = set(f0, { [rb1]: { weightLb: 215 }, [rb2]: { weightLb: 216 } });
  const tape: UsageTape = { ...emptyUsage(), p: { [`${team}|${rb1}|RB`]: [300, 6000], [`${team}|${rb2}|RB`]: [300, -3000] }, side: { [`${team}|o`]: [600, 3000] }, t: {} };
  const line = (snaps: number, epa: number, players: number, sd = 0): HeightLine => [snaps, snaps * epa * 100, players, players * (snaps / players) ** 2 * (epa * epa + sd * sd) * 1e4];
  const state = (bodies: UsageState['bodies']): UsageState => ({ ...newUsageState(), seasons: 2, bodies });

  it('ships off: the bins are shrunk by snaps and their lines are two numbers, as they were', () => {
    expect(C.bodies.byPlayers.enabled).toBe(false);
    const u = learnUsage(undefined, tape, f, f, C);
    expect(u.bodies['RB:200']!.length).toBe(2);
    // A four-number line read with the switch off is read by its snaps, as any line was.
    const m = usageModel(state({ 'RB:200': line(2000, 0.1, 2) }), {}, C);
    expect(m.bodyPoints(team, 'RB', 210)).toBeCloseTo(C.bodies.pointsPerEpa * 0.1 * (2000 / (2000 + C.bodies.priorSnaps)), 3);
  });
  it('on, a bin keeps its men: snaps, residual, player-seasons, the spread; the first two are what the snap line held', () => {
    const on = learnUsage(undefined, tape, f, f, BY_PLAYERS), off = learnUsage(undefined, tape, f, f, C);
    const [w, e, n, q] = on.bodies['RB:200'] as HeightLine;
    expect(w).toBeCloseTo(off.bodies['RB:200']![0], 1);
    expect(e).toBeCloseTo(off.bodies['RB:200']![1], 0);
    expect(n).toBe(2);
    expect(q).toBeGreaterThan((e * e) / n);
    // Everything else in the state is the same either way.
    const { bodies: _a, ratings: _ra, ...rest } = on, { bodies: _b, ratings: _rb, ...restOff } = off;
    expect(rest).toEqual(restOff);
  });
  it('on, two-number lines (kept by snaps) are not read and start over; the same film gives the same state', () => {
    const old = learnUsage(undefined, tape, f, f, C);
    expect(usageModel(old, {}, BY_PLAYERS).bodyPoints(team, 'RB', 215)).toBe(0);
    expect(learnUsage(old, undefined, f, f, BY_PLAYERS).bodies).toEqual({});
    expect(learnUsage({ ...newUsageState(), bodies: old.bodies }, tape, f, f, BY_PLAYERS).bodies).toEqual(learnUsage(undefined, tape, f, f, BY_PLAYERS).bodies);
  });
  it('one or two men are not a verdict, whatever their snaps; many men who agree are, held to the cap', () => {
    const R = C.bodies.byPlayers;
    const few = usageModel(state({ 'RB:200': line(50_000, 5, 2) }), {}, BY_PLAYERS), snaps = usageModel(state({ 'RB:200': line(50_000, 5, 2) }), {}, C);
    expect(few.bodyPoints(team, 'RB', 210)).toBe(0);
    expect(few.bodyTried('RB', { heightIn: 70, weightLb: 210 })).toBe(false);
    expect(snaps.bodyPoints(team, 'RB', 210)).toBe(C.bodies.maxPoints);
    const many = usageModel(state({ 'RB:200': line(4000, 0.1, 40) }), {}, BY_PLAYERS);
    expect(many.bodyPoints(team, 'RB', 210)).toBeCloseTo(C.bodies.pointsPerEpa * 0.1 * (40 / (40 + R.priorPlayers)), 3);
    expect(many.bodyTried('RB', { heightIn: 70, weightLb: 210 })).toBe(true);
    expect(many.bodyPrefs(team, 10)['RB:200']).toBeCloseTo(many.bodyPoints(team, 'RB', 205) / C.bodies.prefPoints, 3);
    expect(usageModel(state({ 'RB:200': line(50_000, 5, 500) }), {}, BY_PLAYERS).bodyPoints(team, 'RB', 210)).toBe(C.bodies.maxPoints);
    // Men of one weight who differ too much to tell their mean from zero: nothing.
    expect(usageModel(state({ 'RB:200': line(4000, 0.1, 40, 0.5) }), {}, BY_PLAYERS).bodyPoints(team, 'RB', 210)).toBe(0);
    expect(usageModel(state({ 'RB:200': line(4000, 0.1, 40, 0.1) }), {}, BY_PLAYERS).bodyPoints(team, 'RB', 210)).toBeGreaterThan(0);
  });
});
