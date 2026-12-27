/**
 * Height value learned from the film (src/league/usage, `UsageConfig.heights`): a body is height and weight, so next to
 * the weight bins every player-season's residual is kept by `<role position>:<height bin>` too, after his weight bin's
 * own effect is taken out. The weight evidence is untouched; with no height film nothing changes; with it, height
 * points add to the body's in depth charts, moves, the draft and free agency.
 * The measurement on whole leagues (does noise move decisions, does a real height effect get found) is
 * `LONG=1 test/league/attribute_evidence.test.ts`.
 */
import { SHIPPED } from './attributes_on';
import { describe, expect, it } from 'vitest';
import { type FranchiseState, type Player, type PlayerId, type TeamId } from '../../src/franchise';
import { boardsFor, draftOf, startDraft, withHeightPrefs } from '../../src/franchise/draft';
import { freeAgency, freeAgents, runDraft } from '../../src/league/offseason';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { teamMoves, usageDepthCharts, usageScore } from '../../src/league/usage/depth';
import { inSeasonConfig } from '../../src/league/usage/inseason';
import { barAt, binLine, effectivePlayers, heightKeyAt, binMean, learnUsage, newUsageState, sizeLines, type HeightLine, type UsageState } from '../../src/league/usage/learn';
import { usageModel } from '../../src/league/usage/model';
import { emptyUsage, type UsageTape } from '../../src/league/usage/record';
import { SMALL, smallFranchise } from './fixtures';
import { givenFilmYear } from './height_measure';
import { beforeEv } from '../../engine/test/before_ev';

const C = DEFAULT_USAGE_CONFIG, H = C.heights;
const OFF: UsageConfig = { ...C, heights: { ...H, enabled: false } };
/** The bins not centred on their position: the chain's own arithmetic, with two men at a position. */
const UNCENTRED: UsageConfig = { ...C, men: { ...C.men, centre: false } };
const f0 = smallFranchise(31), team = f0.league.teams[0]!.id;
const ofPos = (f: FranchiseState, t: TeamId, pos: string): PlayerId[] => f.rosters[t]!.active.filter((id) => f.players[id]!.position === pos).sort();
const film = (lines: Partial<UsageTape>): UsageTape => ({ ...emptyUsage(), ...lines });
/** The franchise with some players' bodies set. */
const withBodies = (f: FranchiseState, bodies: Record<PlayerId, Partial<Pick<Player, 'heightIn' | 'weightLb'>>>): FranchiseState =>
  ({ ...f, players: { ...f.players, ...Object.fromEntries(Object.entries(bodies).map(([id, b]) => [id, { ...f.players[id]!, ...b }])) } });

describe('the fold', () => {
  const [rb1, rb2] = ofPos(f0, team, 'RB') as [PlayerId, PlayerId];
  // Two backs of one weight, 80 and 70 inches: the tall one's snaps beat the short one's.
  const f = withBodies(f0, { [rb1]: { heightIn: 80, weightLb: 215 }, [rb2]: { heightIn: 70, weightLb: 215 } });
  const tape = film({ p: { [`${team}|${rb1}|RB`]: [300, 6000], [`${team}|${rb2}|RB`]: [300, -3000] }, side: { [`${team}|o`]: [600, 3000] }, t: {} });
  const u = learnUsage(undefined, tape, f, f, UNCENTRED);

  it('the defaults: on as shipped at bar 2.5 (here bar 2, the bar these tests were measured at), 2-inch bins, the regression\'s own trust in film (player-seasons) and its cap', () => {
    expect(SHIPPED.heights.enabled).toBe(true);
    expect(SHIPPED.heights.minZ).toBe(2.5);
    expect({ ...SHIPPED.heights, minZ: 2 }).toEqual(H);
    expect(H.binIn).toBe(2);
    expect([H.priorPlayers, H.minPlayers, H.maxPoints]).toEqual([C.ratings.priorPlayers, C.ratings.minPlayers, C.ratings.maxPoints]);
    expect(H.minZ).toBe(C.value.minScaleZ);
    expect([H.pointsPerEpa, H.prefPoints]).toEqual([C.bodies.pointsPerEpa, C.bodies.prefPoints]);
    expect(heightKeyAt('RB', 71, 2)).toBe('RB:70');
    expect(heightKeyAt('RB', 96.5, 2)).toBe('RB:96');
  });
  it('evidence lands in each man\'s height bin, with the weight of his weight bin\'s', () => {
    // A line for each man's bin and for each bin beside one (which reads half of its film): snaps, men, mean, z, men to spare.
    expect(Object.keys(u.heights!).sort()).toEqual(['RB:68', 'RB:70', 'RB:72', 'RB:78', 'RB:80', 'RB:82']);
    const tall = u.heights!['RB:80']!, short = u.heights!['RB:70']!, both = u.bodies['RB:200']!;
    expect(tall[0] + short[0]).toBeCloseTo(both[0], 1);
    expect(tall[2]).toBeGreaterThan(0);
    expect(short[2]).toBeLessThan(0);
    // One man a bin, however many snaps he played; and one man's word has no error to judge it by (z 0, none to spare).
    expect([tall[1], short[1]]).toEqual([1, 1]);
    expect([tall[3], tall[4]]).toEqual([0, 0]);
    expect(u.heights!['RB:82']).toEqual([tall[0] / 2, 0.5, tall[2], 0, 0]);
  });
  it('evidence is counted by man, not by snap, by slot or by season', () => {
    expect(effectivePlayers([300, 300, 300])).toBeCloseTo(3, 9);
    // One man played nearly all of it: the bin is about one man's word.
    expect(effectivePlayers([900, 5, 5, 5, 5])).toBeLessThan(1.1);
    expect(effectivePlayers([])).toBe(0);
    // Three receivers of one height on a team, one of them at two slots: three men, not four.
    const [a, b, c] = ofPos(f0, team, 'WR') as [PlayerId, PlayerId, PlayerId];
    const g = withBodies(f0, { [a]: { heightIn: 74 }, [b]: { heightIn: 74 }, [c]: { heightIn: 75 } });
    const t = film({ p: { [`${team}|${a}|X`]: [200, 0], [`${team}|${a}|Z`]: [200, 0], [`${team}|${b}|Z`]: [400, 0], [`${team}|${c}|H`]: [400, 0] }, side: { [`${team}|o`]: [1600, 0] }, t: {} });
    const once = learnUsage(undefined, t, g, g, UNCENTRED);
    expect(Object.keys(once.heights!)).toEqual(['WR:72', 'WR:74', 'WR:76']);
    expect(once.heights!['WR:74']![1]).toBeGreaterThan(2.9);
    expect(once.heights!['WR:74']![1]).toBeLessThanOrEqual(3);
    expect(once.heights!['WR:76']![1]).toBeCloseTo(once.heights!['WR:74']![1] / 2, 2);
    // Men of one height who differ: their mean is so many of its own standard errors from zero; men exactly alike, beyond counting.
    const apart = film({ p: { [`${team}|${a}|X`]: [400, 8000], [`${team}|${b}|Z`]: [400, 2000], [`${team}|${c}|H`]: [400, 5000] }, side: { [`${team}|o`]: [2400, 0] }, t: {} });
    const alike = film({ p: { [`${team}|${a}|X`]: [400, 5000], [`${team}|${b}|Z`]: [400, 5000], [`${team}|${c}|H`]: [400, 5000] }, side: { [`${team}|o`]: [2400, 0] }, t: {} });
    const za = learnUsage(undefined, apart, g, g, UNCENTRED).heights!['WR:74']![3], zs = learnUsage(undefined, alike, g, g, UNCENTRED).heights!['WR:74']![3];
    expect(za).toBeGreaterThan(1);
    expect(za).toBeLessThan(10);
    expect(zs).toBeGreaterThan(2 * za);
    // A second season of the same men is more film of the same three men, not three more.
    const twice = learnUsage(once, t, g, g, UNCENTRED);
    expect(twice.heights!['WR:74']![1]).toBeCloseTo(once.heights!['WR:74']![1], 1);
    expect(twice.heights!['WR:74']![0]).toBeCloseTo(once.heights!['WR:74']![0] * (1 + C.men.decay), 0);
    expect(Object.keys(twice.men!).sort()).toEqual([a, b, c].sort());
  });
  it('it is the residual left after his weight bin\'s shrunk mean: weight keeps its share, height gets the rest', () => {
    // One weight bin holds both men, so its shrunk mean comes off each: the two heights sum to the bin's residual less that.
    const [bw, be] = binLine(u.bodies, 'RB', 215, C.bodies.binLb), byWeight = be / (bw + C.bodies.priorSnaps);
    const total = (l: readonly number[]): number => l[2]! * l[0]! * 100;
    const sum = total(u.heights!['RB:80']!) + total(u.heights!['RB:70']!);
    expect(sum).toBeCloseTo(u.bodies['RB:200']![1] - bw * byWeight, 0);
    // A league whose weight bin alone explains everything (every man of the weight the same height and the same residual)
    // leaves height only what the weight's shrinkage has not yet claimed.
    const same = withBodies(f0, { [rb1]: { heightIn: 80, weightLb: 215 }, [rb2]: { heightIn: 80, weightLb: 215 } });
    const flat = learnUsage(undefined, film({ p: { [`${team}|${rb1}|RB`]: [300, 6000], [`${team}|${rb2}|RB`]: [300, 6000] }, side: { [`${team}|o`]: [1200, 3000] }, t: {} }), same, same, UNCENTRED);
    const b = flat.bodies['RB:200']!, h = flat.heights!['RB:80']!;
    expect(h[0]).toBeCloseTo(b[0], 1);
    expect(Math.abs(total(h))).toBeLessThan(Math.abs(b[1]));
    expect(total(h) / b[1]).toBeCloseTo(C.bodies.priorSnaps / (b[0] + C.bodies.priorSnaps), 2);
  });
  it('the weight evidence, and everything else, is exactly what it is with heights off', () => {
    const off = learnUsage(undefined, tape, f, f, OFF);
    expect(off.heights).toBeUndefined();
    expect(off.men).toBeUndefined();
    expect(u.bodies).toEqual(off.bodies);
    // Only the regression differs: with the height bins on it reads what they leave (test/league/attributes.test.ts).
    const { heights: _h, men: _m, ratings: _r, ...rest } = u, { ratings: _o, ...restOff } = off;
    expect(rest).toEqual(restOff);
    // With the regression over the ratings alone (measures off) it reads the residual as before, and nothing else moves.
    const plain: UsageConfig = { ...C, ratings: { ...C.ratings, measures: { ...C.ratings.measures, enabled: false } } };
    const { heights: _p, men: _pm, ...ratingsOnly } = learnUsage(undefined, tape, f, f, plain);
    expect(ratingsOnly).toEqual(learnUsage(undefined, tape, f, f, { ...plain, heights: OFF.heights }));
  });
  it('a season with no film: the men\'s careers decay by the men\'s own memory, and they are still the same men', () => {
    const next = learnUsage(u, undefined, f, f, UNCENTRED), d = C.men.decay;
    for (const k of Object.keys(u.heights!)) {
      expect(next.heights![k]![0]).toBeCloseTo(u.heights![k]![0] * d, 1);
      expect(next.heights![k]![1]).toBe(u.heights![k]![1]);
      expect(next.heights![k]![2]).toBeCloseTo(u.heights![k]![2], 5);
    }
    expect(next.bodies['RB:200']![0]).toBeCloseTo(u.bodies['RB:200']![0] * C.decay, 1);
  });
  it('an older state without heights loads: nothing read until film arrives, then it fills', () => {
    const { heights: _h, men: _m, ...old } = u;
    const older: UsageState = old;
    const m = usageModel(older);
    expect(m.heightFilm).toBe(false);
    expect(m.heightPoints(team, 'RB', 80)).toBe(0);
    expect(m.heightPrefs(team)).toEqual({});
    const idle = learnUsage(older, undefined, f, f);
    expect(idle.heights).toEqual({});
    expect(usageModel(idle).heightFilm).toBe(false);
    expect(Object.keys(learnUsage(older, tape, f, f).heights!)).toEqual(expect.arrayContaining(['RB:70', 'RB:80']));
  });
  it('bins kept before the men had rows (sums of two, three or four numbers) are not read, and start over at the next fold', () => {
    const old = { ...newUsageState(), seasons: 1, heights: { 'RB:80': [50_000, 3_000_000], 'RB:60': [50_000, -3_000_000, 500], 'RB:70': [50_000, 3_000_000, 500, 1e10] } } as unknown as UsageState;
    const m = usageModel(old);
    expect(m.heightFilm).toBe(false);
    expect(m.heightPoints(team, 'RB', 80)).toBe(0);
    expect(learnUsage(old, undefined, f, f).heights).toEqual({});
    expect(learnUsage(old, tape, f, f, UNCENTRED).heights).toEqual(u.heights);
  });
  it('switched off, a state\'s heights are dropped and nothing reads them', () => {
    expect(learnUsage(u, undefined, f, f, OFF).heights).toBeUndefined();
    const m = usageModel(u, {}, OFF);
    expect(m.heightFilm).toBe(false);
    expect(m.heightPoints(team, 'RB', 80)).toBe(0);
    expect(m.heightSnaps('RB', 80)).toBe(0);
  });
  it('the same film gives the same state (pure)', () => {
    expect(learnUsage(undefined, tape, f, f, UNCENTRED)).toEqual(u);
  });
});

/**
 * A height's line as the fold builds it: `players` men who played alike, `snaps` in all, at `epa` a snap past ratings
 * and weight, the men `sd` EPA a snap apart (0: every man the same, as clear as film gets): the mean's standard error is
 * sd / √(players − 1).
 */
const lineOf = (snaps: number, epa: number, players: number, sd = 0): HeightLine => [snaps, players, epa, sd > 0 ? epa / (sd / Math.sqrt(players - 1)) : Math.sign(epa) * 1e6, players - 1];
/** A state with those lines, and beside each (as the fold builds them) a line that reads half of its film. */
function heightState(lines: Record<string, [number, number, number, number?]>): UsageState {
  const s: UsageState = { ...newUsageState(), seasons: 2, heights: {} };
  for (const [k, l] of Object.entries(lines)) s.heights![k] = lineOf(...l);
  for (const [k, l] of Object.entries(lines)) {
    const [pos, h] = k.split(':') as [string, string], [snaps, players, mean, z, left] = lineOf(...l);
    for (const at of [Number(h) - H.binIn, Number(h) + H.binIn]) s.heights![`${pos}:${at}`] ??= [snaps / 2, players / 2, mean, z, left];
  }
  return s;
}

describe('the points', () => {
  it('none with no evidence', () => {
    const m = usageModel(undefined);
    expect(m.heightPoints(team, 'WR', 90)).toBe(0);
    expect(m.heightSnaps('WR', 90)).toBe(0);
    expect(m.heightPrefs(team)).toEqual({});
    expect(usageModel(heightState({ 'WR:88': [2000, 0.2, 40] })).heightPoints(team, 'RB', 88)).toBe(0);
  });
  it('shrunk by how many men there are (not how many snaps), and by the staff\'s trust', () => {
    const few = usageModel(heightState({ 'WR:88': [4000, 0.1, 15] })), many = usageModel(heightState({ 'WR:88': [4000, 0.1, 200] }));
    expect(few.heightPoints(team, 'WR', 88)).toBeGreaterThan(0);
    expect(many.heightPoints(team, 'WR', 88)).toBeGreaterThan(few.heightPoints(team, 'WR', 88));
    // With no slope film a point of EPA a snap is `pointsPerEpa` points: 0.1 a snap, shrunk by players / (players + prior).
    expect(few.heightPoints(team, 'WR', 88)).toBeCloseTo(H.pointsPerEpa * 0.1 * (15 / (15 + H.priorPlayers)), 3);
    expect(binMean(lineOf(4000, 0.1, 15), H)).toBeCloseTo(0.1 * (15 / (15 + H.priorPlayers)), 9);
    // The same men playing ten times the snaps are no more evidence.
    expect(usageModel(heightState({ 'WR:88': [40_000, 0.1, 15] })).heightPoints(team, 'WR', 88)).toBe(few.heightPoints(team, 'WR', 88));
    expect(many.heightPoints(team, 'WR', 89)).toBe(many.heightPoints(team, 'WR', 88));
    const s = heightState({ 'WR:88': [4000, 0.1, 200] });
    const doubter = usageModel(s, { trust: { [team]: 0.5 } }), believer = usageModel(s, { trust: { [team]: 1.5 } });
    expect(doubter.heightPoints(team, 'WR', 88)).toBeCloseTo(many.heightPoints(team, 'WR', 88) / 2, 2);
    expect(believer.heightPoints(team, 'WR', 88)).toBeGreaterThan(many.heightPoints(team, 'WR', 88));
    expect(usageModel(s, { trust: { [team]: 0 } }).heightPoints(team, 'WR', 88)).toBe(0);
  });
  it('one or two men are not a verdict: under minPlayers a height is worth nothing, whatever their snaps say', () => {
    // Two men, 50,000 snaps, a huge edge: the flaw this replaces gave them a 12-point swing.
    const m = usageModel(heightState({ 'WR:88': [50_000, 5, 2], 'WR:60': [50_000, -5, H.minPlayers - 0.5] }));
    expect(m.heightSnaps('WR', 88)).toBe(50_000);
    expect(m.heightPlayers('WR', 88)).toBe(2);
    expect(m.heightPoints(team, 'WR', 88)).toBe(0);
    expect(m.heightPoints(team, 'WR', 60)).toBe(0);
    expect(m.heightPrefs(team)).toEqual({});
    expect(usageModel(heightState({ 'WR:60': [50_000, -5, H.minPlayers] })).heightPoints(team, 'WR', 60)).toBe(-H.maxPoints);
  });
  it('a height must stand clear of its own noise: a mean within minZ standard errors of zero is worth nothing', () => {
    // 40 player-seasons at +0.1 EPA a snap. The men 0.5 apart: the mean's standard error is 0.5 / √40 = 0.079 (39 degrees
    // of freedom: 0.080), so 0.1 is 1.25 errors from zero: chance. The men 0.1 apart: 6.2 errors: believed nearly whole.
    const noisy = usageModel(heightState({ 'WR:88': [4000, 0.1, 40, 0.5] })), clear = usageModel(heightState({ 'WR:88': [4000, 0.1, 40, 0.1] })), exact = usageModel(heightState({ 'WR:88': [4000, 0.1, 40] }));
    expect(noisy.heightPoints(team, 'WR', 88)).toBe(0);
    expect(noisy.heightPrefs(team)).toEqual({});
    // The bar: `minZ` errors, a little more because the spread is judged from 40 men (39 to spare), not known.
    const error = Math.sqrt((0.1 * 0.1 * 40) / 39 / 40), bar = barAt(H.minZ, 39);
    expect(bar).toBeGreaterThan(H.minZ);
    expect(bar).toBeLessThan(H.minZ * 1.05);
    expect(clear.heightPoints(team, 'WR', 88)).toBeCloseTo(exact.heightPoints(team, 'WR', 88) * (1 - ((bar * error) / 0.1) ** 2), 2);
    expect(clear.heightPoints(team, 'WR', 88)).toBeGreaterThan(0.85 * exact.heightPoints(team, 'WR', 88));
    // Right at the bar it is nothing, and it grows from there with no jump: at twice the bar, three quarters.
    const at = (z: number): number => binMean(lineOf(4000, 0.1, 40, Math.sqrt(39) * (0.1 / z)), H);
    expect(at(H.minZ)).toBe(0);
    expect(at(bar)).toBeCloseTo(0, 9);
    expect(at(bar * 1.01)).toBeLessThan(0.005);
    expect(at(bar * 2)).toBeCloseTo(0.75 * 0.1 * (40 / (40 + H.priorPlayers)), 6);
    // A losing height is held to the same bar.
    expect(usageModel(heightState({ 'WR:60': [4000, -0.1, 40, 0.5] })).heightPoints(team, 'WR', 60)).toBe(0);
    expect(usageModel(heightState({ 'WR:60': [4000, -0.1, 40, 0.1] })).heightPoints(team, 'WR', 60)).toBeLessThan(0);
  });
  it('a height that loses costs points; both ways held to maxPoints', () => {
    const m = usageModel(heightState({ 'WR:88': [50_000, 5, 500], 'WR:60': [50_000, -5, 500], 'WR:70': [3000, -0.1, 40] }));
    expect(m.heightPoints(team, 'WR', 88)).toBe(H.maxPoints);
    expect(m.heightPoints(team, 'WR', 60)).toBe(-H.maxPoints);
    expect(m.heightPoints(team, 'WR', 70)).toBeLessThan(0);
    expect(m.heightPoints(team, 'WR', 70)).toBeGreaterThan(-H.maxPoints);
  });
  it('a height a bin off reads half of its neighbour\'s film; two bins off, none', () => {
    // As the fold builds it: forty receivers of 88 inches who played alike, 0.1 a snap past the rest (none here: read uncentred).
    const built = sizeLines(Array.from({ length: 40 }, () => ({ at: 88, w: 50, y: 0.1 })), H.binIn, false);
    expect([...built.keys()]).toEqual([86, 88, 90]);
    expect(built.get(88)).toEqual([2000, 40, 0.1, 1e6, 39]);
    expect(built.get(90)).toEqual([1000, 20, 0.1, 1e6, 39]);
    const m = usageModel({ ...newUsageState(), seasons: 2, heights: Object.fromEntries([...built].map(([at, l]) => [`WR:${at}`, l])) });
    expect(m.heightSnaps('WR', 88)).toBe(2000);
    expect(m.heightSnaps('WR', 90)).toBe(1000);
    expect(m.heightSnaps('WR', 86)).toBe(1000);
    expect(m.heightSnaps('WR', 92)).toBe(0);
    expect([m.heightPlayers('WR', 88), m.heightPlayers('WR', 90), m.heightPlayers('WR', 92)]).toEqual([40, 20, 0]);
    expect(m.heightPoints(team, 'WR', 90)).toBeGreaterThan(0);
    expect(m.heightPoints(team, 'WR', 90)).toBeLessThan(m.heightPoints(team, 'WR', 88));
    expect(m.heightPoints(team, 'WR', 92)).toBe(0);
  });
  it('preferences for the draft: the points over prefPoints, the bins with film and their neighbours, held to maxPref', () => {
    const m = usageModel(heightState({ 'WR:88': [2000, 0.1, 40], 'CB:70': [50_000, -5, 500] }));
    const p = m.heightPrefs(team);
    expect(Object.keys(p).sort()).toEqual(['CB:68', 'CB:70', 'CB:72', 'WR:86', 'WR:88', 'WR:90']);
    expect(p['WR:88']).toBeCloseTo(m.heightPoints(team, 'WR', 88) / H.prefPoints, 3);
    expect(p['WR:90']!).toBeLessThan(p['WR:88']!);
    // The most a height is worth (`maxPoints`) over `prefPoints`, inside ±maxPref.
    expect(p['CB:70']).toBe(-H.maxPoints / H.prefPoints);
    expect(Math.abs(p['CB:70']!)).toBeLessThanOrEqual(H.maxPref);
  });
});

describe('depth charts and moves', () => {
  const wrs = ofPos(f0, team, 'WR');
  it('a man\'s score at a slot adds his height\'s points to his body\'s', () => {
    const p = { ...f0.players[wrs[0]!]!, heightIn: 88 };
    const s = heightState({ 'WR:88': [4000, 0.1, 100] });
    const on = usageModel(s), off = usageModel(s, {}, OFF);
    expect(usageScore(on, team, p, 'X') - usageScore(off, team, p, 'X')).toBeCloseTo(on.heightPoints(team, 'WR', 88), 6);
    expect(usageScore(on, team, { ...p, heightIn: 72 }, 'X')).toBe(usageScore(off, team, { ...p, heightIn: 72 }, 'X'));
  });
  it('the tall receiver the film backs starts over better-rated short ones; with heights off the chart is as before', () => {
    const before = usageDepthCharts(f0, usageModel({ ...newUsageState(), seasons: 2 }), 2027).state.depthCharts[team]!.slots;
    // The last receiver on the chart is made 88 inches; everyone else stays as he is.
    const last = wrs.filter((id) => ![before.X[0], before.Z[0], before.H[0]].includes(id))[0]!;
    const f = withBodies(f0, { [last]: { heightIn: 88 } });
    const s = heightState({ 'WR:88': [20_000, 0.6, 200] });
    const quiet = { ...C, explore: { ...C.explore, chance: 0 } };
    const on = usageDepthCharts(f, usageModel(s, {}, quiet), 2027).state.depthCharts[team]!.slots;
    expect([on.X[0], on.Z[0], on.H[0]]).toContain(last);
    const off = usageDepthCharts(f, usageModel(s, {}, { ...quiet, heights: { ...H, enabled: false } }), 2027).state.depthCharts[team]!.slots;
    expect(off).toEqual(before);
  });
  it('a body is tried at a position when its weight has the film and, where there is height film, its height too', () => {
    const s: UsageState = { ...newUsageState(), seasons: 2, bodies: { 'RB:300': [2000, 0] } };
    const big = { heightIn: 76, weightLb: 305 };
    expect(usageModel(s).bodyTried('RB', big)).toBe(true);
    expect(usageModel(s).bodyTried('RB', { heightIn: 76, weightLb: 200 })).toBe(false);
    const withHeights: UsageState = { ...s, heights: { 'RB:70': lineOf(2000, 0, H.minPlayers) } };
    expect(usageModel(withHeights).bodyTried('RB', big)).toBe(false);
    expect(usageModel(withHeights).bodyTried('RB', { heightIn: 70, weightLb: 305 })).toBe(true);
    expect(usageModel(withHeights, {}, OFF).bodyTried('RB', big)).toBe(true);
    // Many snaps of too few men of that height are not a trial of it.
    expect(usageModel({ ...s, heights: { 'RB:70': lineOf(20_000, 0, H.minPlayers - 1) } }).bodyTried('RB', { heightIn: 70, weightLb: 305 })).toBe(false);
    // In season the weight's bar is the in-season one; a height's is its player-seasons, in season as out.
    const I = inSeasonConfig(C);
    expect(I.bodies.minSnaps).toBe(C.inSeason.bodyMinSnaps);
    expect(I.heights).toEqual(C.heights);
  });
  it('a man moves across positions for his height: a tall backup receiver to running back when tall backs win', () => {
    const ch = f0.depthCharts[team]!.slots;
    const wr = wrs.filter((id) => ![ch.X[0], ch.Z[0], ch.H[0]].includes(id))[0]!;
    const f = withBodies(f0, { [wr]: { heightIn: 88 } });
    // Every back's weight has film that says nothing; the film on 88-inch backs says they win.
    const s: UsageState = { ...newUsageState(), seasons: 2, bodies: {}, heights: { 'RB:88': lineOf(20_000, 0.6, 200) } };
    for (let lb = 160; lb <= 260; lb += 20) s.bodies[`RB:${lb}`] = [2000, 0];
    const quiet = { ...C, explore: { ...C.explore, chance: 0 } };
    // As shipped a height is worth at most `maxPoints` (10), less than a man gives up off his position (`moves.farPenalty`,
    // 12): height alone does not carry a receiver to running back.
    expect(H.maxPoints).toBeLessThan(C.moves.farPenalty);
    expect(teamMoves(f, team, usageModel(s, { trust: { [team]: 1.5 } }, quiet), 2027)).toEqual([]);
    // A league set to let a height be worth more than that: he moves, on the height film.
    const worthMore = { ...quiet, heights: { ...H, maxPoints: 40 } };
    const moves = teamMoves(f, team, usageModel(s, { trust: { [team]: 1.5 } }, worthMore), 2027);
    expect(moves.map((m) => [m.id, m.from, m.trial])).toEqual([[wr, 'WR', false]]);
    expect(moves[0]!.to).toMatch(/^RB2?$/);
    expect(teamMoves(f, team, usageModel(s, { trust: { [team]: 1.5 } }, { ...worthMore, heights: { ...worthMore.heights, enabled: false } }), 2027)).toEqual([]);
    // The same film with the man an ordinary height: nobody moves.
    expect(teamMoves(f0, team, usageModel(s, { trust: { [team]: 1.5 } }, worthMore), 2027)).toEqual([]);
  });
});

describe('the draft and free agency', () => {
  const order = f0.league.teams.map((t) => t.id);
  const at = { ...f0, clock: { ...f0.clock, year: f0.clock.year + 1 } };
  const drafted = (f: FranchiseState, pos: string): Player[] => Object.values(f.players).filter((p) => p.position === pos && p.draft?.year === f0.clock.year && !f0.players[p.id]);
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  it('boards: a height a staff likes is worth more to it, one it dislikes less; no preferences, the same boards', () => {
    const open = startDraft(f0, 'rookie');
    const d0 = draftOf(open)!, b0 = boardsFor(open, d0).teams[team]!.byPos.WR;
    const wr = open.players[b0[0]!.id]!, key = `WR:${Math.floor(wr.heightIn / H.binIn) * H.binIn}`;
    const liked = withHeightPrefs(open, { [team]: { [key]: 0.2 } }, H.binIn), b1 = boardsFor(liked, draftOf(liked)!).teams[team]!.byPos.WR;
    expect(b1.find((x) => x.id === wr.id)!.value).toBeCloseTo(b0[0]!.value * 1.2, 6);
    const other = b0.find((x) => `WR:${Math.floor(open.players[x.id]!.heightIn / H.binIn) * H.binIn}` !== key)!;
    expect(b1.find((x) => x.id === other.id)!.value).toBe(other.value);
    const none = withHeightPrefs(liked, {}, H.binIn);
    expect(draftOf(none)!.heightPrefs).toBeUndefined();
    expect(boardsFor(none, draftOf(none)!).teams[team]!.byPos.WR).toEqual(b0);
  });
  it('the draft: staffs whose film says tall receivers win draft taller receivers earlier; without it the draft is the same', { timeout: 120_000 }, () => {
    const plain = runDraft(at, order);
    expect(runDraft(at, order, undefined, 10, undefined, {}, undefined, undefined)).toEqual(plain);
    const cls = Object.values(plain.players).filter((p) => p.position === 'WR' && !f0.players[p.id]);
    const cut = [...cls].map((p) => p.heightIn).sort((a, b) => a - b)[Math.floor(cls.length / 2)]!;
    // Every staff likes receivers over the class's median height and dislikes the rest.
    const prefs: Record<string, number> = {};
    for (let h = 40; h <= 120; h += H.binIn) prefs[`WR:${h}`] = h >= cut ? H.maxPref : -H.maxPref;
    const tall = runDraft(at, order, undefined, 10, undefined, {}, undefined, { prefs: Object.fromEntries(order.map((t) => [t, prefs])), binIn: H.binIn });
    const early = (f: FranchiseState): number => mean(drafted(f, 'WR').filter((p) => (p.draft?.round ?? 9) <= 3).map((p) => p.heightIn));
    expect(early(tall)).toBeGreaterThan(early(plain));
  });
  it('free agency: a team signs the height its film likes', () => {
    const base = { ...f0, rosters: { ...f0.rosters } };
    // Two free receivers the same but for height; one team a receiver short.
    const [a, b] = ofPos(f0, team, 'WR') as [PlayerId, PlayerId];
    const twin: Player = { ...f0.players[a]!, id: 'twin', heightIn: 90 };
    const short: Player = { ...f0.players[a]!, heightIn: 70 };
    const r = base.rosters[team]!;
    const f: FranchiseState = { ...base, players: { ...base.players, [a]: short, twin }, rosters: { ...base.rosters, [team]: { ...r, active: r.active.filter((id) => id !== a && id !== b) } } };
    expect(freeAgents(f)).toEqual(expect.arrayContaining([a, 'twin']));
    const cfg = { ...SMALL, contracts: undefined } as typeof SMALL;
    const advice = (lean: number) => ({ worth: (p: Pick<Player, 'position' | 'ratings' | 'heightIn' | 'weightLb'>) => usageModel(undefined).worth(p), heightPref: (_t: TeamId, p: Pick<Player, 'heightIn'>) => (p.heightIn >= 88 ? lean : 0) });
    const likesTall = freeAgency(f, [team], cfg, undefined, undefined, 30, advice(0.2));
    expect(likesTall.rosters[team]!.active).toContain('twin');
    const likesShort = freeAgency(f, [team], cfg, undefined, undefined, 30, advice(-0.2));
    expect(likesShort.rosters[team]!.active.indexOf(a)).toBeGreaterThan(-1);
    const signedFirst = (s: FranchiseState): PlayerId => s.rosters[team]!.active.filter((id) => !f.rosters[team]!.active.includes(id))[0]!;
    expect(signedFirst(likesTall)).toBe('twin');
    expect(signedFirst(likesShort)).toBe(a);
  });
});

describe('a league acts on its height film', () => {
  // The film is given (receivers of 74 inches and over win), the rest is a real season and offseason of an 8-team league:
  // in-season charts, the fold, the draft, free agency, the new depth charts. The same league with heights off is the control.
  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('given film that tall receivers win, they start and are drafted earlier than with heights off', { timeout: 180_000 }, () => beforeEv(() => {
    const on = givenFilmYear(true), off = givenFilmYear(false);
    // The class and who it holds are the same either way; what the staffs make of it is not.
    expect(on.classIn).toBe(off.classIn);
    // A height is one of several things a staff weighs (at most `maxPoints`, as much as all a man's ratings past his
    // overall), so the starters get a little taller, not a lot (seeds 11-14: +0.25, +0.21, +0.54, +1.54 in).
    expect(on.startersIn).toBeGreaterThan(off.startersIn);
    // The draft: short receivers go later, and the tall ones' lead over them grows (overall pick numbers).
    expect(on.shortPick).toBeGreaterThan(off.shortPick);
    expect(on.tallPick - on.shortPick).toBeLessThan(off.tallPick - off.shortPick);
  }));
});
