/**
 * Height value learned from the film (src/league/usage, `UsageConfig.heights`): a body is height and weight, so next to
 * the weight bins every player-season's residual is kept by `<role position>:<height bin>` too, after his weight bin's
 * own effect is taken out. The weight evidence is untouched; with no height film nothing changes; with it, height
 * points add to the body's in depth charts, moves, the draft and free agency.
 * `LONG=1` adds the league measurement: receivers made any height, heights on against off (`YEARS` seasons, default 4).
 */
import './attributes_on';
import { describe, expect, it } from 'vitest';
import { type FranchiseState, type Player, type PlayerId, type TeamId } from '../../src/franchise';
import { boardsFor, draftOf, startDraft, withHeightPrefs } from '../../src/franchise/draft';
import { freeAgency, freeAgents, runDraft } from '../../src/league/offseason';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { teamMoves, usageDepthCharts, usageScore } from '../../src/league/usage/depth';
import { inSeasonConfig } from '../../src/league/usage/inseason';
import { binLine, heightKeyAt, learnUsage, newUsageState, type UsageState } from '../../src/league/usage/learn';
import { usageModel } from '../../src/league/usage/model';
import { emptyUsage, type UsageTape } from '../../src/league/usage/record';
import { SMALL, smallFranchise } from './fixtures';
import { givenFilmYear, heightReport, printHeights } from './height_measure';

const LONG = !!process.env.LONG;
const C = DEFAULT_USAGE_CONFIG, H = C.heights;
const OFF: UsageConfig = { ...C, heights: { ...H, enabled: false } };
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
  const u = learnUsage(undefined, tape, f, f);

  it('the defaults: on, 2-inch bins, the bodies\' own shrinkage', () => {
    expect(H.enabled).toBe(true);
    expect(H.binIn).toBe(2);
    expect([H.priorSnaps, H.pointsPerEpa, H.maxPoints, H.minSnaps, H.prefPoints]).toEqual([C.bodies.priorSnaps, C.bodies.pointsPerEpa, C.bodies.maxPoints, C.bodies.minSnaps, C.bodies.prefPoints]);
    expect(heightKeyAt('RB', 71, 2)).toBe('RB:70');
    expect(heightKeyAt('RB', 96.5, 2)).toBe('RB:96');
  });
  it('evidence lands in each man\'s height bin, with the weight of his weight bin\'s', () => {
    expect(Object.keys(u.heights!).sort()).toEqual(['RB:70', 'RB:80']);
    const tall = u.heights!['RB:80']!, short = u.heights!['RB:70']!, both = u.bodies['RB:200']!;
    expect(tall[0] + short[0]).toBeCloseTo(both[0], 1);
    expect(tall[1]).toBeGreaterThan(0);
    expect(short[1]).toBeLessThan(0);
  });
  it('it is the residual left after his weight bin\'s shrunk mean: weight keeps its share, height gets the rest', () => {
    // One weight bin holds both men, so its shrunk mean comes off each: the two heights sum to the bin's residual less that.
    const [bw, be] = binLine(u.bodies, 'RB', 215, C.bodies.binLb), byWeight = be / (bw + C.bodies.priorSnaps);
    const sum = u.heights!['RB:80']![1] + u.heights!['RB:70']![1];
    expect(sum).toBeCloseTo(u.bodies['RB:200']![1] - bw * byWeight, 0);
    // A league whose weight bin alone explains everything (every man of the weight the same height and the same residual)
    // leaves height only what the weight's shrinkage has not yet claimed.
    const same = withBodies(f0, { [rb1]: { heightIn: 80, weightLb: 215 }, [rb2]: { heightIn: 80, weightLb: 215 } });
    const flat = learnUsage(undefined, film({ p: { [`${team}|${rb1}|RB`]: [300, 6000], [`${team}|${rb2}|RB`]: [300, 6000] }, side: { [`${team}|o`]: [1200, 3000] }, t: {} }), same, same);
    const b = flat.bodies['RB:200']!, h = flat.heights!['RB:80']!;
    expect(h[0]).toBeCloseTo(b[0], 1);
    expect(Math.abs(h[1])).toBeLessThan(Math.abs(b[1]));
    expect(h[1] / b[1]).toBeCloseTo(C.bodies.priorSnaps / (b[0] + C.bodies.priorSnaps), 2);
  });
  it('the weight evidence, and everything else, is exactly what it is with heights off', () => {
    const off = learnUsage(undefined, tape, f, f, OFF);
    expect(off.heights).toBeUndefined();
    expect(u.bodies).toEqual(off.bodies);
    // Only the regression differs: with the height bins on it reads what they leave (test/league/attributes.test.ts).
    const { heights: _h, ratings: _r, ...rest } = u, { ratings: _o, ...restOff } = off;
    expect(rest).toEqual(restOff);
    // With the regression over the ratings alone (measures off) it reads the residual as before, and nothing else moves.
    const plain: UsageConfig = { ...C, ratings: { ...C.ratings, measures: { ...C.ratings.measures, enabled: false } } };
    const { heights: _p, ...ratingsOnly } = learnUsage(undefined, tape, f, f, plain);
    expect(ratingsOnly).toEqual(learnUsage(undefined, tape, f, f, { ...plain, heights: OFF.heights }));
  });
  it('decays a season like the bodies', () => {
    const next = learnUsage(u, undefined, f, f);
    for (const k of Object.keys(u.heights!)) {
      expect(next.heights![k]![0]).toBeCloseTo(u.heights![k]![0] * C.decay, 1);
      expect(next.heights![k]![1]).toBeCloseTo(u.heights![k]![1] * C.decay, 1);
    }
    expect(next.bodies['RB:200']![0]).toBeCloseTo(u.bodies['RB:200']![0] * C.decay, 1);
  });
  it('an older state without heights loads: nothing read until film arrives, then it fills', () => {
    const { heights: _h, ...old } = u;
    const older: UsageState = old;
    const m = usageModel(older);
    expect(m.heightFilm).toBe(false);
    expect(m.heightPoints(team, 'RB', 80)).toBe(0);
    expect(m.heightPrefs(team)).toEqual({});
    const idle = learnUsage(older, undefined, f, f);
    expect(idle.heights).toEqual({});
    expect(usageModel(idle).heightFilm).toBe(false);
    expect(Object.keys(learnUsage(older, tape, f, f).heights!).sort()).toEqual(['RB:70', 'RB:80']);
  });
  it('switched off, a state\'s heights are dropped and nothing reads them', () => {
    expect(learnUsage(u, undefined, f, f, OFF).heights).toBeUndefined();
    const m = usageModel(u, {}, OFF);
    expect(m.heightFilm).toBe(false);
    expect(m.heightPoints(team, 'RB', 80)).toBe(0);
    expect(m.heightSnaps('RB', 80)).toBe(0);
  });
  it('the same film gives the same state (pure)', () => {
    expect(learnUsage(undefined, tape, f, f)).toEqual(u);
  });
});

/** A state whose film says a height wins (or loses) at a position: `snaps` a bin at `epa` a snap past ratings and weight. */
function heightState(lines: Record<string, [number, number]>): UsageState {
  const s: UsageState = { ...newUsageState(), seasons: 2, heights: {} };
  for (const [k, [snaps, epa]] of Object.entries(lines)) s.heights![k] = [snaps, snaps * epa * 100];
  return s;
}

describe('the points', () => {
  it('none with no evidence', () => {
    const m = usageModel(undefined);
    expect(m.heightPoints(team, 'WR', 90)).toBe(0);
    expect(m.heightSnaps('WR', 90)).toBe(0);
    expect(m.heightPrefs(team)).toEqual({});
    expect(usageModel(heightState({ 'WR:88': [2000, 0.2] })).heightPoints(team, 'RB', 88)).toBe(0);
  });
  it('shrunk by how much film there is, and by the staff\'s trust', () => {
    const few = usageModel(heightState({ 'WR:88': [200, 0.1] })), many = usageModel(heightState({ 'WR:88': [4000, 0.1] }));
    expect(few.heightPoints(team, 'WR', 88)).toBeGreaterThan(0);
    expect(many.heightPoints(team, 'WR', 88)).toBeGreaterThan(few.heightPoints(team, 'WR', 88));
    // With no slope film a point of EPA a snap is `pointsPerEpa` points: 0.1 a snap, shrunk by snaps / (snaps + prior).
    expect(few.heightPoints(team, 'WR', 88)).toBeCloseTo(H.pointsPerEpa * 0.1 * (200 / (200 + H.priorSnaps)), 3);
    expect(many.heightPoints(team, 'WR', 89)).toBe(many.heightPoints(team, 'WR', 88));
    const s = heightState({ 'WR:88': [4000, 0.1] });
    const doubter = usageModel(s, { trust: { [team]: 0.5 } }), believer = usageModel(s, { trust: { [team]: 1.5 } });
    expect(doubter.heightPoints(team, 'WR', 88)).toBeCloseTo(many.heightPoints(team, 'WR', 88) / 2, 2);
    expect(believer.heightPoints(team, 'WR', 88)).toBeGreaterThan(many.heightPoints(team, 'WR', 88));
    expect(usageModel(s, { trust: { [team]: 0 } }).heightPoints(team, 'WR', 88)).toBe(0);
  });
  it('a height that loses costs points; both ways held to maxPoints', () => {
    const m = usageModel(heightState({ 'WR:88': [50_000, 5], 'WR:60': [50_000, -5], 'WR:70': [3000, -0.1] }));
    expect(m.heightPoints(team, 'WR', 88)).toBe(H.maxPoints);
    expect(m.heightPoints(team, 'WR', 60)).toBe(-H.maxPoints);
    expect(m.heightPoints(team, 'WR', 70)).toBeLessThan(0);
    expect(m.heightPoints(team, 'WR', 70)).toBeGreaterThan(-H.maxPoints);
  });
  it('a height a bin off reads half of its neighbour\'s film; two bins off, none', () => {
    const m = usageModel(heightState({ 'WR:88': [2000, 0.1] }));
    expect(m.heightSnaps('WR', 88)).toBe(2000);
    expect(m.heightSnaps('WR', 90)).toBe(1000);
    expect(m.heightSnaps('WR', 86)).toBe(1000);
    expect(m.heightSnaps('WR', 92)).toBe(0);
    expect(m.heightPoints(team, 'WR', 90)).toBeGreaterThan(0);
    expect(m.heightPoints(team, 'WR', 90)).toBeLessThan(m.heightPoints(team, 'WR', 88));
    expect(m.heightPoints(team, 'WR', 92)).toBe(0);
  });
  it('preferences for the draft: the points over prefPoints, the bins with film and their neighbours, held to maxPref', () => {
    const m = usageModel(heightState({ 'WR:88': [2000, 0.1], 'CB:70': [50_000, -5] }));
    const p = m.heightPrefs(team);
    expect(Object.keys(p).sort()).toEqual(['CB:68', 'CB:70', 'CB:72', 'WR:86', 'WR:88', 'WR:90']);
    expect(p['WR:88']).toBeCloseTo(m.heightPoints(team, 'WR', 88) / H.prefPoints, 3);
    expect(p['WR:90']!).toBeLessThan(p['WR:88']!);
    expect(p['CB:70']).toBe(-H.maxPref);
  });
});

describe('depth charts and moves', () => {
  const wrs = ofPos(f0, team, 'WR');
  it('a man\'s score at a slot adds his height\'s points to his body\'s', () => {
    const p = { ...f0.players[wrs[0]!]!, heightIn: 88 };
    const s = heightState({ 'WR:88': [4000, 0.1] });
    const on = usageModel(s), off = usageModel(s, {}, OFF);
    expect(usageScore(on, team, p, 'X') - usageScore(off, team, p, 'X')).toBeCloseTo(on.heightPoints(team, 'WR', 88), 6);
    expect(usageScore(on, team, { ...p, heightIn: 72 }, 'X')).toBe(usageScore(off, team, { ...p, heightIn: 72 }, 'X'));
  });
  it('the tall receiver the film backs starts over better-rated short ones; with heights off the chart is as before', () => {
    const before = usageDepthCharts(f0, usageModel({ ...newUsageState(), seasons: 2 }), 2027).state.depthCharts[team]!.slots;
    // The last receiver on the chart is made 88 inches; everyone else stays as he is.
    const last = wrs.filter((id) => ![before.X[0], before.Z[0], before.H[0]].includes(id))[0]!;
    const f = withBodies(f0, { [last]: { heightIn: 88 } });
    const s = heightState({ 'WR:88': [20_000, 0.6] });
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
    const withHeights: UsageState = { ...s, heights: { 'RB:70': [2000, 0] } };
    expect(usageModel(withHeights).bodyTried('RB', big)).toBe(false);
    expect(usageModel(withHeights).bodyTried('RB', { heightIn: 70, weightLb: 305 })).toBe(true);
    expect(usageModel(withHeights, {}, OFF).bodyTried('RB', big)).toBe(true);
    // In season the bar is the in-season one, for height as for weight.
    const I = inSeasonConfig(C);
    expect(I.heights.minSnaps).toBe(C.inSeason.bodyMinSnaps);
    expect(I.bodies.minSnaps).toBe(C.inSeason.bodyMinSnaps);
  });
  it('a man moves across positions for his height: a tall backup receiver to running back when tall backs win', () => {
    const ch = f0.depthCharts[team]!.slots;
    const wr = wrs.filter((id) => ![ch.X[0], ch.Z[0], ch.H[0]].includes(id))[0]!;
    const f = withBodies(f0, { [wr]: { heightIn: 88 } });
    // Every back's weight has film that says nothing; the film on 88-inch backs says they win.
    const s: UsageState = { ...newUsageState(), seasons: 2, bodies: {}, heights: { 'RB:88': [20_000, 20_000 * 60] } };
    for (let lb = 160; lb <= 260; lb += 20) s.bodies[`RB:${lb}`] = [2000, 0];
    const quiet = { ...C, explore: { ...C.explore, chance: 0 } };
    const moves = teamMoves(f, team, usageModel(s, { trust: { [team]: 1.5 } }, quiet), 2027);
    expect(moves.map((m) => [m.id, m.from, m.trial])).toEqual([[wr, 'WR', false]]);
    expect(moves[0]!.to).toMatch(/^RB2?$/);
    expect(teamMoves(f, team, usageModel(s, { trust: { [team]: 1.5 } }, { ...quiet, heights: { ...H, enabled: false } }), 2027)).toEqual([]);
    // The same film with the man an ordinary height: nobody moves.
    expect(teamMoves(f0, team, usageModel(s, { trust: { [team]: 1.5 } }, quiet), 2027)).toEqual([]);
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
  it('given film that tall receivers win, they start and are drafted earlier than with heights off', { timeout: 180_000 }, () => {
    const on = givenFilmYear(true), off = givenFilmYear(false);
    // The class and who it holds are the same either way; what the staffs make of it is not.
    expect(on.classIn).toBe(off.classIn);
    expect(on.startersIn).toBeGreaterThan(off.startersIn + 1);
    // The draft: short receivers go later, and the tall ones' lead over them grows (overall pick numbers).
    expect(on.shortPick).toBeGreaterThan(off.shortPick);
    expect(on.tallPick - on.shortPick).toBeLessThan(off.tallPick - off.shortPick);
  });
});

describe('a league whose receivers are any height', () => {
  it.runIf(LONG)('report: heights on against off, the receivers drafted and started', { timeout: 7_200_000 }, () => {
    const years = Number(process.env.YEARS ?? 4);
    const on = heightReport(true, years), off = heightReport(false, years);
    // eslint-disable-next-line no-console
    console.log(`${printHeights('heights on', on)}\n${printHeights('heights off', off)}`);
    expect(on.filmBins).toBeGreaterThan(0);
    expect(off.filmBins).toBe(0);
  });
});
