/**
 * One rule everywhere (docs/decisions/every_attribute_evaluated.md): evidence is believed by men and only when clear of
 * its own noise. The height bins hold it in height_value.test.ts; here the two places it was added to behind their own
 * switches (the regression's slopes, `ratings.minZ`; the weight bins, `bodies.byPlayers`), both shipped on since
 * 2026-12-27 at bar 2.5 (`C` here is the league before, set in full by ./attributes_off.ts; the bar tested is 2, the
 * bar these numbers were measured at), and off is exactly what it was; and what all three stand on: one row per man (`UsageState.men`), so a man's seasons are one
 * man's word whether his luck stays with him or is drawn afresh.
 */
import { SHIPPED } from './attributes_off';
import { describe, expect, it } from 'vitest';
import { RATING_KEYS, type RatingKey } from '../../engine/src';
import type { FranchiseState, Player, PlayerId } from '../../src/franchise';
import { hashUnit } from '../../src/franchise/trade';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { barAt, binMean, clearOf, keepsMen, learnUsage, manRowLength, newUsageState, pruneUsage, ratingFit, ratingStatsLength, sizeLine, sizeLines, slopeZ, type BinMan, type HeightLine, type UsageState } from '../../src/league/usage/learn';
import { usageModel } from '../../src/league/usage/model';
import { emptyUsage, type UsageTape } from '../../src/league/usage/record';
import { smallFranchise } from './fixtures';

const C = DEFAULT_USAGE_CONFIG;
const BAR: UsageConfig = { ...C, ratings: { ...C.ratings, minZ: 2 } };
const BY_PLAYERS: UsageConfig = { ...C, bodies: { ...C.bodies, byPlayers: { ...C.bodies.byPlayers, enabled: true } } };
/** Everything the switch-on sets: the height bins, body measures in the regression, its bar, the weight bins by players. */
const ALL: UsageConfig = { ...BY_PLAYERS, heights: { ...C.heights, enabled: true }, ratings: { ...C.ratings, minZ: 2, measures: { ...C.ratings.measures, enabled: true } } };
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
  it('off (minZ 0; it ships at 2.5): the sums and the fit are what they were', () => {
    expect(SHIPPED.ratings.minZ).toBe(2.5);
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
    // Its worth is the plain fit's, less what the bar's fade takes, and shrunk by the men behind it (the same backs all
    // four seasons) where the plain fit counts each of their seasons.
    expect(worth(held).speed!).toBeGreaterThan(0.6 * worth(plain).speed!);
    expect(worth(held).speed!).toBeLessThanOrEqual(worth(plain).speed!);
    // Every slope the bar lets through is past it, and is the plain slope times how far past (`clearOf`).
    RATING_KEYS.forEach((k, i) => { if (Math.abs(fit.z![i]!) <= 2) expect(Math.abs(fit.slope[i]!), k).toBe(0); });
  });
  it('film that is only luck: nothing is found, where the plain fit moves men by points', () => {
    const pts = (m: ReturnType<typeof usageModel>): number => Math.max(...backs(f0).map((id) => Math.abs(m.ratingPoints(null, 'RB', f0.players[id]!))));
    const found = [1, 2, 3, 4, 5, 6, 7, 8].map((salt) => [pts(usageModel(seasons(C, 0, 1, 4, salt), {}, C)), pts(usageModel(seasons(BAR, 0, 1, 4, salt), {}, BAR))]);
    // Over eight draws of luck the plain fit always moves someone. The bar lets about one slope in twenty through (and
    // then only just), twenty slopes a draw: a draw may still find one, and all of them together move far less.
    const sum = (i: 0 | 1): number => found.reduce((a, x) => a + x[i]!, 0);
    for (const [plain] of found) expect(plain).toBeGreaterThan(0.3);
    expect(sum(1)).toBeLessThan(sum(0) / 4);
    const past = [1, 2, 3, 4, 5, 6, 7, 8].map((salt) => ratingFit(seasons(BAR, 0, 1, 4, salt).ratings!.RB, BAR.ratings)!).reduce((a, fit) => a + fit.z!.filter((z) => Math.abs(z) > fit.bar!).length, 0);
    expect(past).toBeLessThanOrEqual(0.1 * 8 * RATING_KEYS.length);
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
  /** A weight's line as the fold builds it: `players` men who played alike, at `epa` a snap, `sd` apart (standard error sd / √(players − 1)). */
  const line = (snaps: number, epa: number, players: number, sd = 0): HeightLine => [snaps, players, epa, sd > 0 ? epa / (sd / Math.sqrt(players - 1)) : Math.sign(epa) * 1e6, players - 1];
  /** Two backs are the whole position here, so the bins are read uncentred (centred, two men of one bin say nothing by construction). */
  const BY_PLAYERS_RAW: UsageConfig = { ...BY_PLAYERS, men: { ...C.men, centre: false } };
  const state = (bodies: UsageState['bodies']): UsageState => ({ ...newUsageState(), seasons: 2, bodies });

  it('off (it ships on): the bins are shrunk by snaps and their lines are two numbers, as they were', () => {
    expect(SHIPPED.bodies.byPlayers.enabled).toBe(true);
    expect(C.bodies.byPlayers.enabled).toBe(false);
    const u = learnUsage(undefined, tape, f, f, C);
    expect(u.bodies['RB:200']!.length).toBe(2);
    const m = usageModel(state({ 'RB:200': [2000, 2000 * 0.1 * 100] }), {}, C);
    expect(m.bodyPoints(team, 'RB', 210)).toBeCloseTo(C.bodies.pointsPerEpa * 0.1 * (2000 / (2000 + C.bodies.priorSnaps)), 3);
    // A line built from men (the switch was on, then off) is not a snap line: it is not read by snaps, and starts over.
    const men = state({ 'RB:200': line(2000, 0.1, 40) });
    expect(usageModel(men, {}, C).bodyPoints(team, 'RB', 210)).toBe(0);
    expect(usageModel(men, {}, C).bodySnaps('RB', 210)).toBe(0);
    expect(learnUsage(men, undefined, f, f, C).bodies).toEqual({});
  });
  it('on, a bin keeps its men: snaps, residual, the men, their spread; the first two are what the snap line held', () => {
    const on = learnUsage(undefined, tape, f, f, BY_PLAYERS_RAW), off = learnUsage(undefined, tape, f, f, C);
    const [w, n, mean, z, left] = on.bodies['RB:200'] as HeightLine;
    expect(w).toBeCloseTo(off.bodies['RB:200']![0], 1);
    expect(mean * w * 100).toBeCloseTo(off.bodies['RB:200']![1], 0);
    expect([n, left]).toEqual([2, 1]);
    expect(Math.abs(z)).toBeLessThan(2);
    // Everything else in the state is the same either way.
    const { bodies: _a, ratings: _ra, men, ...rest } = on, { bodies: _b, ratings: _rb, ...restOff } = off;
    expect(rest).toEqual(restOff);
    expect(Object.keys(men!).sort()).toEqual([rb1, rb2].sort());
    expect(off.men).toBeUndefined();
  });
  it('on, two-number lines (kept by snaps) are not read and start over; the same film gives the same state', () => {
    const old = learnUsage(undefined, tape, f, f, C);
    expect(usageModel(old, {}, BY_PLAYERS).bodyPoints(team, 'RB', 215)).toBe(0);
    expect(learnUsage(old, undefined, f, f, BY_PLAYERS).bodies).toEqual({});
    expect(learnUsage({ ...newUsageState(), bodies: old.bodies }, tape, f, f, BY_PLAYERS).bodies).toEqual(learnUsage(undefined, tape, f, f, BY_PLAYERS).bodies);
  });
  it('one or two men are not a verdict, whatever their snaps; many men who agree are, held to the cap', () => {
    const R = C.bodies.byPlayers;
    const few = usageModel(state({ 'RB:200': line(50_000, 5, 2) }), {}, BY_PLAYERS), snaps = usageModel(state({ 'RB:200': [50_000, 50_000 * 5 * 100] }), {}, C);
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

describe('one row per man', () => {
  const ids = backs(f0);
  /** A season of the backs' touches: each earns `of(id)` EPA a touch. */
  const filmOf = (of: (id: PlayerId) => number): UsageTape => {
    const tape: UsageTape = { ...emptyUsage() };
    for (const id of ids) {
      const t = teamOf(f0, id), k = `${t}|${id}|RB`;
      tape.p[k] = [300, 0];
      (tape.t ??= {})[k] = [150, Math.round(150 * of(id) * 100)];
      const s = tape.side[`${t}|o`] ?? [0, 0];
      tape.side[`${t}|o`] = [s[0] + 600, s[1]];
    }
    return tape;
  };
  const luck = (salt: number, id: PlayerId): number => (hashUnit(salt, 'luck', id) - 0.5) * 2;
  /** The backs given heights that cannot matter: one of three bins (70, 72, 74 in) by a draw of his own. */
  const anyHeight = (salt: number): FranchiseState => ({ ...f0, players: { ...f0.players, ...Object.fromEntries(ids.map((id) => [id, { ...f0.players[id]!, heightIn: 70 + 2 * Math.floor(hashUnit(salt, 'height', id) * 3) }])) } });
  /** `n` seasons folded: `same` luck for a man every season, or drawn afresh each one; `pay`: what he truly earns besides. */
  const career = (f: FranchiseState, salt: number, n: number, same: boolean, pay: (id: PlayerId) => number = () => 0, cfg = ALL): UsageState => {
    let u: UsageState | undefined;
    for (let i = 0; i < n; i++) u = learnUsage(u, filmOf((id) => pay(id) + luck(same ? salt : salt * 100 + i, id)), f, f, cfg);
    return u!;
  };
  const lineAt = (u: UsageState, h: number): HeightLine => sizeLine(u.heights, 'RB', h, C.heights.binIn)!;
  const heightZ = (u: UsageState): number[] => [70, 72, 74].map((h) => lineAt(u, h)[3]);
  const rms = (z: number[]): number => Math.sqrt(z.reduce((a, x) => a + x * x, 0) / z.length);

  it('kept only with a switch that counts men on; off, the state is as it was', () => {
    expect(keepsMen(C)).toBe(false);
    expect(keepsMen(SHIPPED)).toBe(true);
    expect(career(f0, 1, 2, true, undefined, C).men).toBeUndefined();
    for (const cfg of [BAR, BY_PLAYERS, { ...C, heights: { ...C.heights, enabled: true } }, ALL]) expect(keepsMen(cfg)).toBe(true);
    const u = career(f0, 1, 2, true);
    expect(Object.keys(u.men!).sort()).toEqual(ids);
    expect(u.men![ids[0]!]!.RB!.length).toBe(manRowLength(ALL));
    // A row: his weight, his residual, then his height, weight and (with the bar) every rating as career means by that weight.
    const [w, , wh, wlb, wSpeed] = u.men![ids[0]!]!.RB! as [number, number, number, number, number], p = f0.players[ids[0]!]!;
    expect([wh / w, wlb / w, wSpeed / w].map((x) => +x.toFixed(2))).toEqual([p.heightIn, p.weightLb, p.ratings.speed]);
  });
  it('the blind spot closed: the same luck for a man every season is one man\'s luck, however many seasons he plays', () => {
    const f = anyHeight(3), one = career(f, 3, 1, true), six = career(f, 3, 6, true);
    // Six seasons of the same men: the same men behind each bin, the same distance from zero. (Counted by player-season
    // they were 2.4 times the men, and the same luck stood 1.5 times further from zero than it does.)
    for (const h of [70, 72, 74]) expect(lineAt(six, h)[1]).toBeCloseTo(lineAt(one, h)[1], 1);
    heightZ(six).forEach((z, i) => expect(z).toBeCloseTo(heightZ(one)[i]!, 1));
    const z1 = ratingFit(one.ratings!.RB, ALL.ratings)!, z6 = ratingFit(six.ratings!.RB, ALL.ratings)!;
    expect(z6.n).toBeCloseTo(z1.n, 1);
    z6.z!.forEach((z, i) => expect(z).toBeCloseTo(z1.z![i]!, 1));
    // Fresh luck each season does add up: the men's means close in on nothing, at the same rate as their spread.
    expect(lineAt(career(f, 3, 6, false), 72)[1]).toBeCloseTo(lineAt(one, 72)[1], 1);
  });
  it('luck alone does not clear the bar, kept for a career or drawn afresh: about one test in twenty passes, as the bar says', { timeout: 120_000 }, () => {
    for (const same of [true, false]) {
      const slopes: number[] = [], bins: number[] = [], DRAWS = 40;
      let slopesPast = 0, binsPast = 0, moved = 0;
      for (let salt = 1; salt <= DRAWS; salt++) {
        const f = anyHeight(salt), u = career(f, salt, 6, same), fit = ratingFit(u.ratings!.RB, ALL.ratings)!;
        fit.z!.forEach((z, i) => { if (fit.unit[i]! > 0) { slopes.push(z); if (Math.abs(z) > fit.bar!) slopesPast++; } });
        for (const h of [70, 72, 74]) { const l = lineAt(u, h); bins.push(l[3]); if (binMean(l, ALL.heights) !== 0) binsPast++; }
        const m = usageModel(u, {}, ALL);
        moved += ids.filter((id) => Math.abs(m.heightPoints(team, 'RB', f.players[id]!.heightIn)) >= 1).length;
      }
      // Distances from zero in standard errors: a spread near 1 (not the 1.5 of men counted once a season), few past the bar.
      expect(rms(slopes), `slopes, same luck ${same}`).toBeGreaterThan(0.8);
      expect(rms(slopes), `slopes, same luck ${same}`).toBeLessThan(1.2);
      expect(slopesPast / slopes.length, `slopes past, same luck ${same}`).toBeLessThan(0.09);
      expect(rms(bins), `bins, same luck ${same}`).toBeLessThan(1.3);
      expect(binsPast / bins.length, `bins past, same luck ${same}`).toBeLessThan(0.1);
      expect(moved / (DRAWS * ids.length), `men moved a point, same luck ${same}`).toBeLessThan(0.05);
    }
  });
  it('what truly pays is found through the same luck: a height the bins clear, a rating the regression does', () => {
    // Backs of 74 inches earn 0.6 EPA a touch more than those of 70, on top of luck as large (half kept, half fresh).
    const f = anyHeight(5), tall = (id: PlayerId): number => 0.3 * (f.players[id]!.heightIn - 72);
    let u: UsageState | undefined;
    for (let i = 0; i < 6; i++) u = learnUsage(u, filmOf((id) => tall(id) + 0.5 * luck(5, id) + 0.5 * luck(500 + i, id)), f, f, ALL);
    const m = usageModel(u, {}, ALL);
    expect(m.heightPoints(team, 'RB', 74)).toBeGreaterThan(0.5);
    expect(m.heightPoints(team, 'RB', 70)).toBeLessThan(-0.5);
    expect(Math.abs(heightZ(u!)[2]!)).toBeGreaterThan(barAt(2, lineAt(u!, 74)[4]));
    // Speed pays, with luck that stays with each man: the regression's speed slope clears its bar and tops the list.
    const sp = (id: PlayerId): number => 0.03 * (f0.players[id]!.ratings.speed - 70);
    const v = career(f0, 7, 6, true, sp), fit = ratingFit(v.ratings!.RB, ALL.ratings)!;
    expect(fit.z![RATING_KEYS.indexOf('speed')]!).toBeGreaterThan(fit.bar!);
    expect(Object.fromEntries(usageModel(v, {}, ALL).ratingValues('RB')).speed!).toBeGreaterThan(0);
  });
  it('a man who has left is kept while his film counts, then dropped: the state stays bounded', () => {
    const u = career(f0, 1, 1, true), gone = ids[0]!;
    const { [gone]: _g, ...players } = f0.players, after: FranchiseState = { ...f0, players };
    // He retires: his own evidence goes (nobody will play him), his row stays (he is still film about his kind of man).
    const next = pruneUsage(learnUsage(u, filmOf(() => 0), f0, after, ALL), after.players);
    expect(next.players[gone]).toBeUndefined();
    expect(next.men![gone]!.RB![0]).toBeGreaterThan(u.men![gone]!.RB![0]!);
    // No more film of anyone: every row decays under the floor and is dropped, and the bins and sums built on them go too.
    let idle = u, seasons = 0;
    const w0 = Math.max(...ids.map((id) => u.men![id]!.RB![0]!)), last = Math.ceil(Math.log(C.men.minWeight / w0) / Math.log(C.men.decay));
    while (Object.keys(idle.men!).length && seasons < 100) { idle = learnUsage(idle, undefined, f0, f0, ALL); seasons++; }
    expect(seasons).toBe(last);
    expect([idle.heights, idle.bodies, idle.ratings]).toEqual([{}, {}, {}]);
    // A league that turns its backs over every season holds only the last few classes' rows.
    let churn: UsageState | undefined;
    const sizes: number[] = [];
    for (let i = 0; i < 3 * last; i++) {
      const cls: FranchiseState = { ...f0, players: Object.fromEntries(Object.entries(f0.players).map(([id, p]) => [`${id}#${i}`, { ...p, id: `${id}#${i}` }])), rosters: Object.fromEntries(Object.entries(f0.rosters).map(([t, r]) => [t, { ...r, active: r.active.map((id) => `${id}#${i}`) }])) };
      const tape = filmOf(() => 0), renamed: UsageTape = { ...tape, p: Object.fromEntries(Object.entries(tape.p).map(([k, l]) => { const [t, id, slot] = k.split('|'); return [`${t}|${id}#${i}|${slot}`, l]; })), t: Object.fromEntries(Object.entries(tape.t!).map(([k, l]) => { const [t, id, slot] = k.split('|'); return [`${t}|${id}#${i}|${slot}`, l]; })) };
      churn = learnUsage(churn, renamed, cls, cls, ALL);
      sizes.push(Object.keys(churn.men!).length);
    }
    expect(Math.max(...sizes)).toBe(sizes[sizes.length - 1]);
    expect(sizes[sizes.length - 1]).toBeLessThanOrEqual((last + 1) * ids.length);
    expect(sizes[sizes.length - 1]).toBe(sizes[last + 2]);
  });
  it('states of an older shape start over cleanly: lines without rows are not read, rows of another length are dropped', () => {
    // Bins kept before the men had rows (four numbers, counted by player-season) and no rows.
    const old = { ...newUsageState(), seasons: 3, heights: { 'RB:72': [9000, 90_000, 40, 1e7] }, bodies: { 'RB:200': [9000, 90_000, 40, 1e7] }, ratings: { RB: new Array(ratingStatsLength(RATING_KEYS.length + 2, ALL.ratings)).fill(1) }, ownUnits: true } as unknown as UsageState;
    const m = usageModel(old, {}, ALL);
    expect([m.heightFilm, m.heightPoints(team, 'RB', 72), m.bodyPoints(team, 'RB', 205)]).toEqual([false, 0, 0]);
    const tape = filmOf((id) => luck(2, id));
    const fresh = learnUsage(undefined, tape, f0, f0, ALL), next = learnUsage(old, tape, f0, f0, ALL);
    expect([next.heights, next.bodies, next.ratings, next.men]).toEqual([fresh.heights, fresh.bodies, fresh.ratings, fresh.men]);
    // Rows kept with the bar off hold no ratings: with it on they are another length and start over.
    const noBar: UsageConfig = { ...ALL, ratings: { ...ALL.ratings, minZ: 0 } };
    const short = learnUsage(undefined, tape, f0, f0, noBar);
    expect(short.men![ids[0]!]!.RB!.length).toBe(manRowLength(noBar));
    expect(manRowLength(noBar)).toBeLessThan(manRowLength(ALL));
    expect(learnUsage(short, tape, f0, f0, ALL).men).toEqual(fresh.men);
  });
  it('a bin is read against its position: when every man at a position sits off zero, its bins do not clear together', () => {
    // Thirty backs of three heights, every one 0.1 EPA a snap past his overall give or take his own luck: no height is
    // better than another. (A starter's side does better with him on than off, so a position's residuals do sit off zero.)
    const men: UsageState['men'] = {};
    for (let i = 0; i < 30; i++) { const r = new Array<number>(manRowLength(ALL)).fill(200 * 60); r[0] = 200; r[1] = 200 * (0.1 + 0.1 * luck(4, `m${i}`)) * 100; r[2] = 200 * (70 + 2 * (i % 3)); r[3] = 200 * 210; men[`m${i}`] = { RB: r }; }
    const state: UsageState = { ...newUsageState(), seasons: 1, men }, raw: UsageConfig = { ...ALL, men: { ...C.men, centre: false } };
    const centred = learnUsage(state, undefined, f0, f0, ALL), uncentred = learnUsage(state, undefined, f0, f0, raw);
    for (const z of heightZ(centred)) expect(Math.abs(z)).toBeLessThan(2);
    for (const z of heightZ(uncentred)) expect(z).toBeGreaterThan(3);
    for (const h of [70, 72, 74]) expect(usageModel(centred, {}, ALL).heightPoints(team, 'RB', h)).toBe(0);
    // Uncentred, the weight bin (every man is 210 lb) takes the common 0.1 first; with the weight bins by snaps the heights would.
    expect(usageModel(uncentred, {}, raw).bodyPoints(team, 'RB', 210)).toBeGreaterThan(1);
    expect(usageModel(centred, {}, ALL).bodyPoints(team, 'RB', 210)).toBe(0);
  });
});

describe('the standard errors, by hand', () => {
  const MEN: [number, number, number][] = [[70, 400, 0.2], [70, 300, -0.1], [70, 50, 0.6], [70, 900, 0.05], [70, 10, -1], [74, 500, 0.3], [74, 200, 0.5], [74, 700, 0.1], [74, 60, -0.4]];
  const men = (l: [number, number, number][]): BinMan[] => l.map(([at, w, y]) => ({ at, w, y }));
  const sums = (l: [number, number, number][]) => { const W = l.reduce((a, [, w]) => a + w, 0), mean = l.reduce((a, [, w, y]) => a + w * y, 0) / W; return { W, mean, n: W ** 2 / l.reduce((a, [, w]) => a + w * w, 0), v: l.reduce((a, [, w, y]) => a + (w / W) ** 2 * (y - mean) ** 2, 0) }; };
  it('a size read on its own: the weighted mean over its own error, one term a man, whatever the men\'s snaps', () => {
    const short = MEN.filter(([at]) => at === 70), { W, mean, n, v } = sums(short);
    const [snaps, count, m, z, left] = sizeLines(men(short), 2, false).get(70)!;
    expect([snaps, count]).toEqual([W, +n.toFixed(2)]);
    expect(m).toBeCloseTo(mean, 6);
    expect(z).toBeCloseTo(mean / Math.sqrt((v * n) / (n - 1)), 3);
    expect(left).toBeCloseTo(n - 1, 2);
  });
  it('a size read against its position: the difference between its men and the rest, over both sides\' errors', () => {
    // Two sizes two bins apart (neither reads the other): each is its men's mean less the position's, and its distance
    // from zero is the difference of the two means over √(each side's own squared error, added).
    const short = sums(MEN.filter(([at]) => at === 70)), tall = sums(MEN.filter(([at]) => at === 74)), all = sums(MEN);
    const lines = sizeLines(men(MEN), 2, true), spare = Math.min(short.n, tall.n) - 1;
    const z = (tall.mean - short.mean) / Math.sqrt(((tall.v + short.v) * (spare + 1)) / spare);
    expect(lines.get(74)![2]).toBeCloseTo(tall.mean - all.mean, 6);
    expect(lines.get(70)![2]).toBeCloseTo(short.mean - all.mean, 6);
    expect(lines.get(74)![3]).toBeCloseTo(z, 3);
    expect(lines.get(70)![3]).toBeCloseTo(-z, 3);
    expect(lines.get(74)![4]).toBeCloseTo(spare, 2);
    // A position of one size has nothing to be read against: nothing is clear, nothing is believed.
    const alone = sizeLines(men(MEN.filter(([at]) => at === 70)), 2, true).get(70)!;
    expect([alone[2], alone[3]]).toEqual([0, 0]);
    expect(binMean(alone, { ...C.heights, minPlayers: 1 })).toBe(0);
  });
  it('where the short formula ran out (men of unlike snaps), the error is still an error, and the mean is not believed whole', () => {
    // Fifteen men of 1000 snaps a hair over zero and fifteen of 10 snaps far over it: every man's residual × snaps is the
    // same. The line once kept Q − E² / n for the spread, which is then below zero, was held to zero, and the mean was
    // believed whole. One term a man has no such corner.
    const l: [number, number, number][] = [...Array.from({ length: 15 }, (): [number, number, number] => [70, 1000, 0.001]), ...Array.from({ length: 15 }, (): [number, number, number] => [70, 10, 0.1])];
    const E = l.reduce((a, [, w, y]) => a + w * y, 0), Q = l.reduce((a, [, w, y]) => a + (w * y) ** 2, 0), { n, mean } = sums(l);
    expect(n).toBeGreaterThan(C.heights.minPlayers);
    expect(Q - (E * E) / n).toBeLessThan(0);
    const line = sizeLines(men(l), 2, false).get(70)!, whole = mean * (line[1] / (line[1] + C.heights.priorPlayers));
    expect(line[3]).toBeGreaterThan(0);
    expect(line[3]).toBeLessThan(100);
    expect(line[2]).toBeCloseTo(mean, 6);
    expect(binMean(line, C.heights)).toBeCloseTo(whole * clearOf(line[3], barAt(C.heights.minZ, line[4])), 6);
    expect(binMean(line, C.heights)).toBeLessThan(0.95 * whole);
    // The same heavy men with light men who differ as much the other way: nothing is clear, and nothing is believed.
    const mixed = sizeLines(men([...l.slice(0, 15), ...Array.from({ length: 15 }, (_, i): [number, number, number] => [70, 10, i % 2 ? 1.5 : -1.3])]), 2, false).get(70)!;
    expect(binMean(mixed, { ...C.heights, minPlayers: 2 })).toBe(0);
    // No error can be told from one man; none is needed where every man did exactly the same (a z beyond counting, kept finite).
    expect(sizeLines(men([[70, 500, 0.1]]), 2, false).get(70)).toEqual([500, 1, 0.1, 0, 0]);
    const same = sizeLines(Array.from({ length: 20 }, () => ({ at: 70, w: 100, y: 0.1 })), 2, false).get(70)!;
    expect(same[3]).toBe(1e6);
    expect(binMean(same, C.heights)).toBeCloseTo(0.1 * (20 / 50), 9);
  });
  it('the bar\'s odds hold: sizes that cannot matter clear it about one time in twenty, whatever the men\'s snaps and however many sizes', () => {
    const normal = (s: string, i: number): number => Math.sqrt(-2 * Math.log(Math.max(1e-12, hashUnit(1, s, `${i}a`)))) * Math.cos(2 * Math.PI * hashUnit(1, s, `${i}b`));
    for (const [nBins, nMen] of [[3, 32], [6, 80], [20, 160]] as const) for (const centre of [true, false]) {
      const zs: number[] = [];
      let past = 0;
      for (let d = 0; d < 300; d++) {
        // Men of unlike snaps (30 to 630), each with luck of his own that is larger the less he played, in sizes drawn by lot.
        const l: BinMan[] = Array.from({ length: nMen }, (_, i) => { const w = 30 + 600 * hashUnit(d, `w${nBins}`, `${i}`) ** 2; return { at: 70 + 2 * Math.floor(hashUnit(d, `h${nBins}`, `${i}`) * nBins), w, y: normal(`${nBins}|${d}`, i) * Math.sqrt(0.5 + 150 / w) }; });
        for (const line of sizeLines(l, 2, centre).values()) if (line[1] >= C.heights.minPlayers && line[4] > 0) { zs.push(line[3]); if (Math.abs(line[3]) > barAt(2, line[4])) past++; }
      }
      const spread = Math.sqrt(zs.reduce((a, z) => a + z * z, 0) / zs.length), what = `${nBins} sizes, ${nMen} men, centred ${centre}`;
      expect(zs.length, what).toBeGreaterThan(300);
      expect(spread, what).toBeGreaterThan(0.95);
      expect(spread, what).toBeLessThan(1.2);
      expect(past / zs.length, what).toBeGreaterThan(0.02);
      expect(past / zs.length, what).toBeLessThan(0.07);
    }
  });
  it('a slope: one attribute, no ridge, is the plain least-squares slope over its plain standard error', () => {
    const x = [61, 64, 70, 71, 75, 78, 82, 88, 90, 93], y = [0.02, -0.05, 0.01, 0.08, -0.02, 0.11, 0.06, 0.15, 0.09, 0.2], N = x.length;
    const mx = x.reduce((a, b) => a + b, 0) / N, my = y.reduce((a, b) => a + b, 0) / N;
    const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0), sxy = x.reduce((a, v, i) => a + (v - mx) * (y[i]! - my), 0), syy = y.reduce((a, v) => a + (v - my) ** 2, 0);
    const beta = sxy / sxx, rss = syy - beta * sxy, se = Math.sqrt(rss / (N - 2) / sxx);
    const { z, left } = slopeZ([[sxx / N]], [sxy / N], [beta], 0, syy / N, N);
    expect(left).toBeCloseTo(N - 2, 9);
    expect(z[0]).toBeCloseTo(beta / se, 9);
    // The same through the fold and the fit: ten men who played alike, one attribute's worth of sums.
    expect(slopeZ([[sxx / N]], [sxy / N], [beta], 0, syy / N, 2).z).toEqual([0]);
  });
  it('the bar rises when the error is judged from few men (Student\'s t for the same odds)', () => {
    expect(barAt(2, 1e6)).toBeCloseTo(2, 4);
    expect(barAt(2, 60)).toBeCloseTo(2.043, 2);
    expect(barAt(2, 11)).toBeCloseTo(2.255, 2);
    expect(barAt(2, 3)).toBeGreaterThan(3.2);
    expect(barAt(2, 3)).toBeLessThan(3.4);
    expect(barAt(2, 0)).toBe(Infinity);
    expect(barAt(0, 5)).toBe(0);
  });
});
