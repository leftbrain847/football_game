/**
 * One worth for a man (`UsageConfig.oneWorth`, docs/decisions/every_attribute_evaluated.md "Drafted for"): what the
 * film says a man's height, weight and attributes are worth at his position is added to his overall in the draft and
 * free agency, the number a depth chart adds, instead of a few percent on his value. Ships off (its re-pin turns it on).
 */
import { describe, expect, it } from 'vitest';
import { type FranchiseState, type Player, type PlayerId, type TeamId } from '../../src/franchise';
import { boardsFor, draftOf, startDraft, withUsagePoints } from '../../src/franchise/draft';
import { slotScore } from '../../src/franchise/generate';
import { DEFAULT_TRADE_CONFIG } from '../../src/franchise/trade';
import { freeAgency, runDraft } from '../../src/league/offseason';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { usageScore } from '../../src/league/usage/depth';
import { usageModel, type UsageModel } from '../../src/league/usage/model';
import { SMALL, smallFranchise } from './fixtures';
import { GIVEN_EPA, givenFilmYear, tallWinsFilm } from './height_measure';

const HEIGHTS_ON: UsageConfig = { ...DEFAULT_USAGE_CONFIG, heights: { ...DEFAULT_USAGE_CONFIG.heights, enabled: true } };
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
/** Each team's film points for the pool's prospects and its own men, as the offseason hands them to the draft. */
const pointsFrom = (model: UsageModel) => (s: FranchiseState, pool: readonly PlayerId[]): Record<TeamId, Record<PlayerId, number>> =>
  Object.fromEntries(s.league.teams.map((t) => [t.id, Object.fromEntries([...pool, ...s.rosters[t.id]!.active].map((id): [PlayerId, number] => [id, model.attrPoints(t.id, s.players[id]!.position, s.players[id]!)]).filter(([, v]) => v))]));

describe('one worth', () => {
  const f0 = smallFranchise(31), team = f0.league.teams[0]!.id;

  it('ships off', () => {
    expect(DEFAULT_USAGE_CONFIG.oneWorth.enabled).toBe(false);
  });

  it('the points are the ones a depth chart adds: weight bin, height bin and attributes, on his rating', () => {
    const model = usageModel(tallWinsFilm(74, undefined, GIVEN_EPA), {}, HEIGHTS_ON);
    const wr = { ...Object.values(f0.players).find((p) => p.position === 'WR')!, id: 'nobody', heightIn: 78 };
    const pts = model.attrPoints(team, 'WR', wr);
    expect(pts).toBe(model.bodyPoints(team, 'WR', wr.weightLb) + model.heightPoints(team, 'WR', wr.heightIn) + model.ratingPoints(team, 'WR', wr));
    expect(pts).toBeGreaterThan(5);
    expect(model.sizePoints(team, 'WR', wr)).toBe(model.bodyPoints(team, 'WR', wr.weightLb) + model.heightPoints(team, 'WR', wr.heightIn));
    expect(usageScore(model, team, wr, 'X')).toBe(slotScore('X', wr) + pts);
  });

  it('boards: a team prices a prospect at his overall plus its film points (value doubles every doublingPoints); none, the same boards', () => {
    const open = startDraft(f0, 'rookie');
    const d0 = draftOf(open)!, b0 = boardsFor(open, d0).teams[team]!.byPos.WR, wr = b0[0]!, other = b0[1]!;
    const D = DEFAULT_TRADE_CONFIG.player.doublingPoints;
    const up = withUsagePoints(open, { [team]: { [wr.id]: D, [other.id]: -D } }), b1 = boardsFor(up, draftOf(up)!).teams[team]!.byPos.WR;
    expect(b1.find((x) => x.id === wr.id)!.value).toBeCloseTo(wr.value * 2, 6);
    expect(b1.find((x) => x.id === other.id)!.value).toBeCloseTo(other.value / 2, 6);
    expect(b1.find((x) => x.id === b0[2]!.id)!.value).toBe(b0[2]!.value);
    // Another team's board is its own.
    const elsewhere = f0.league.teams[1]!.id;
    expect(boardsFor(up, draftOf(up)!).teams[elsewhere]!.byPos.WR).toEqual(boardsFor(open, d0).teams[elsewhere]!.byPos.WR);
    const none = withUsagePoints(up, {});
    expect(draftOf(none)!.usagePoints).toBeUndefined();
    expect(boardsFor(none, draftOf(none)!).teams[team]!.byPos.WR).toEqual(b0);
  });

  it('the draft: film that tall receivers win moves them up and short ones down far more as points than as a multiplier', { timeout: 120_000 }, () => {
    // Four leagues' drafts, the same class three ways: no film, the film as a value multiplier (`heightPrefs`), the film
    // as overall points. A receiver's slot is his pick number; undrafted, one past the last pick.
    let gapPlain = 0, gapMult = 0, gapOne = 0, inPlain = 0, inMult = 0, inOne = 0, firstPlain = 0, firstMult = 0, firstOne = 0;
    for (const seed of [31, 32, 33, 34]) {
      const f = smallFranchise(seed), order = f.league.teams.map((t) => t.id), at = { ...f, clock: { ...f.clock, year: f.clock.year + 1 } };
      const cls = (s: FranchiseState): Player[] => Object.values(s.players).filter((p) => p.position === 'WR' && !f.players[p.id]);
      const plain = runDraft(at, order);
      expect(runDraft(at, order, undefined, 10, undefined, {}, undefined, undefined, undefined)).toEqual(plain);
      const cut = cls(plain).map((p) => p.heightIn).sort((a, b) => a - b)[Math.floor(cls(plain).length / 2)]!;
      const model = usageModel(tallWinsFilm(cut, undefined, GIVEN_EPA), {}, HEIGHTS_ON);
      const mult = runDraft(at, order, undefined, 10, undefined, {}, undefined, { prefs: Object.fromEntries(order.map((t) => [t, model.heightPrefs(t)])), binIn: HEIGHTS_ON.heights.binIn });
      const one = runDraft(at, order, undefined, 10, undefined, {}, undefined, undefined, pointsFrom(model));
      const last = Math.max(...Object.values(plain.players).map((p) => (!f.players[p.id] && p.draft?.pick) || 0)) + 1;
      const slot = (p: Player): number => (p.draft && p.draft.round > 0 ? p.draft.pick : last);
      // How much later the short receivers go than the tall ones, and the drafted receivers' mean height.
      const gap = (s: FranchiseState): number => mean(cls(s).filter((p) => p.heightIn < cut).map(slot)) - mean(cls(s).filter((p) => p.heightIn >= cut).map(slot));
      const tall = (s: FranchiseState): number => mean(cls(s).filter((p) => (p.draft?.round ?? 0) > 0).map((p) => p.heightIn));
      // The first three receivers off the board.
      const first = (s: FranchiseState): number => mean(cls(s).sort((a, b) => slot(a) - slot(b) || (a.id < b.id ? -1 : 1)).slice(0, 3).map((p) => p.heightIn));
      firstPlain += first(plain) / 4; firstMult += first(mult) / 4; firstOne += first(one) / 4;
      gapPlain += gap(plain) / 4; gapMult += gap(mult) / 4; gapOne += gap(one) / 4;
      inPlain += tall(plain) / 4; inMult += tall(mult) / 4; inOne += tall(one) / 4;
    }
    // Measured (2026-12-26): short receivers go 4.6 picks later than tall ones with no film, 5.6 with the multiplier
    // (+1.1) and 27.1 with points (+22.5); the first three receivers taken are 73.75, 73.75 and 74.92 in; all drafted
    // receivers 73.41, 73.56 and 73.66 in.
    expect(gapMult - gapPlain).toBeLessThan(3);
    expect(gapOne - gapPlain).toBeGreaterThan(15);
    expect(gapOne - gapPlain).toBeGreaterThan(5 * Math.max(1, gapMult - gapPlain));
    expect(firstOne).toBeGreaterThan(firstMult + 0.75);
    expect(firstMult - firstPlain).toBeLessThan(0.25);
    expect(inOne).toBeGreaterThan(inMult);
  });

  it('free agency: a team signs the size its film backs, by the points in full', () => {
    const wrs = f0.rosters[team]!.active.filter((id) => f0.players[id]!.position === 'WR').sort();
    const [a, b] = wrs as [PlayerId, PlayerId];
    // Two free receivers the same but for height; one team a receiver short.
    const twin: Player = { ...f0.players[a]!, id: 'twin', heightIn: 90 }, short: Player = { ...f0.players[a]!, heightIn: 70 };
    const r = f0.rosters[team]!;
    const f: FranchiseState = { ...f0, players: { ...f0.players, [a]: short, twin }, rosters: { ...f0.rosters, [team]: { ...r, active: r.active.filter((id) => id !== a && id !== b) } } };
    const cfg = { ...SMALL, contracts: undefined } as typeof SMALL;
    const advice = (pts: number) => ({ worth: (p: Pick<Player, 'position' | 'ratings' | 'heightIn' | 'weightLb'>) => usageModel(undefined).worth(p), sizePoints: (_t: TeamId, p: Pick<Player, 'heightIn'>) => (p.heightIn >= 88 ? pts : 0) });
    const signedFirst = (s: FranchiseState): PlayerId => s.rosters[team]!.active.filter((id) => !f.rosters[team]!.active.includes(id))[0]!;
    expect(signedFirst(freeAgency(f, [team], cfg, undefined, undefined, 30, advice(1)))).toBe('twin');
    expect(signedFirst(freeAgency(f, [team], cfg, undefined, undefined, 30, advice(-1)))).toBe(a);
  });
});

describe('a league drafts for what its film says wins', () => {
  // The film is given (receivers of 74 inches and over win); the rest is a real season and offseason of an 8-team
  // league of ordinary bodies, three ways: heights off, heights on as shipped (multipliers), heights on with one worth.
  it('given film that tall receivers win, they are drafted far earlier and short ones far later than under the multipliers', { timeout: 400_000 }, () => {
    const off = givenFilmYear(false), mult = givenFilmYear(true);
    expect(DEFAULT_USAGE_CONFIG.oneWorth.enabled).toBe(false);
    DEFAULT_USAGE_CONFIG.oneWorth.enabled = true;
    let one: ReturnType<typeof givenFilmYear>;
    try { one = givenFilmYear(true); } finally { DEFAULT_USAGE_CONFIG.oneWorth.enabled = false; }
    // The class is the same either way.
    expect(one.classIn).toBe(mult.classIn);
    // Mean overall pick, measured (2026-12-26): tall 41.3 / 39 / 6.8, short 13 / 20.7 / 39 (off / multipliers / one
    // worth); receivers taken in rounds 1-3: 72, 72, 74 in. Seeds 12-14 go the same way, by less (the decision file).
    expect(one.tallPick).toBeLessThan(mult.tallPick - 10);
    expect(one.shortPick).toBeGreaterThan(mult.shortPick + 10);
    const lead = (y: typeof off): number => y.shortPick - y.tallPick;
    expect(lead(one) - lead(off)).toBeGreaterThan(3 * (lead(mult) - lead(off)));
    expect(one.earlyIn).toBeGreaterThan(mult.earlyIn + 1);
    expect(one.startersIn).toBeGreaterThan(off.startersIn);
  });
});
