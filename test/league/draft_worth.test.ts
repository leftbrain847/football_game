/**
 * One worth for a man (`UsageConfig.oneWorth`, docs/decisions/every_attribute_evaluated.md "Drafted for"): what the
 * film says a man's height, weight and attributes are worth at his position is added to his overall in the draft and
 * free agency, the number a depth chart adds, instead of a few percent on his value. Ships off (its re-pin turns it on).
 */
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON } from '../../engine/src';
import { generateFranchise, overall, type FranchiseState, type Player, type PlayerId, type TeamId } from '../../src/franchise';
import { boardsFor, draftOf, finishDraft, simRest, startDraft, withUsagePoints } from '../../src/franchise/draft';
import { slotScore } from '../../src/franchise/generate';
import { DEFAULT_CONTRACT_CONFIG, capHit, minimumContract } from '../../src/franchise/contracts';
import type { Position } from '../../src/franchise/positions';
import { DEFAULT_TRADE_CONFIG, DEFAULT_TRADE_MODELS, perceive, tradeContext } from '../../src/franchise/trade';
import { capCuts, expireContracts } from '../../src/league/cap';
import { newWorld, simYear, type LeagueSimConfig } from '../../src/league';
import { aiTrades, freeAgency, runDraft, tradeModelsOf, type UsageAdvice } from '../../src/league/offseason';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { usageScore } from '../../src/league/usage/depth';
import { usageModel } from '../../src/league/usage/model';
import { draftPoints, usageModelOf } from '../../src/league/world';
import { SMALL, smallFranchise } from './fixtures';
import { GIVEN_EPA, givenFilmYear, tallWinsFilm } from './height_measure';
import { beforeSwitchOn3 } from './before_one_ep';

// The config as it ships but for one worth (every attribute on, the three noise bars at 2.5): one worth goes on with the
// bars or not at all, so it is tested with them. One worth itself is stated either way here (`HEIGHTS_ON`: off, the
// multipliers; `ONE`: on, as shipped since 2026-12-27). `ships on, and the bars it needs are on` holds the defaults.
const HEIGHTS_ON: UsageConfig = { ...structuredClone(DEFAULT_USAGE_CONFIG), oneWorth: { ...DEFAULT_USAGE_CONFIG.oneWorth, enabled: false } };
const ONE: UsageConfig = { ...HEIGHTS_ON, oneWorth: { ...DEFAULT_USAGE_CONFIG.oneWorth, enabled: true } };
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
describe('one worth', () => {
  const f0 = smallFranchise(31), team = f0.league.teams[0]!.id;

  it('ships on, and the bars it needs are on', () => {
    expect(DEFAULT_USAGE_CONFIG.oneWorth).toEqual({ enabled: true, maxDraftPoints: 7 });
    const C = DEFAULT_USAGE_CONFIG;
    expect([C.heights.enabled, C.ratings.measures.enabled, C.bodies.byPlayers.enabled]).toEqual([true, true, true]);
    expect([C.heights.minZ, C.ratings.minZ, C.bodies.byPlayers.minZ]).toEqual([2.5, 2.5, 2.5]);
  });

  it('the points are the ones a depth chart adds: weight bin, height bin and attributes, on his rating', () => {
    const model = usageModel(tallWinsFilm(74, undefined, GIVEN_EPA), {}, HEIGHTS_ON);
    const wr = { ...Object.values(f0.players).find((p) => p.position === 'WR')!, id: 'nobody', heightIn: 78 };
    const pts = model.attrPoints(team, 'WR', wr);
    expect(pts).toBe(model.bodyPoints(team, 'WR', wr.weightLb) + model.heightPoints(team, 'WR', wr.heightIn) + model.ratingPoints(team, 'WR', wr));
    expect(pts).toBeGreaterThan(5);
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
      const one = runDraft(at, order, undefined, 10, undefined, {}, undefined, undefined, { of: (s, pool) => draftPoints(model, s, pool), max: DEFAULT_USAGE_CONFIG.oneWorth.maxDraftPoints });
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
    // Measured (2026-12-27, the film as one row a man): short receivers go 4.6 picks later than tall ones with no film,
    // 5.8 with the multiplier (+1.3) and 29.9 with points (+25.3; the film gives about 6 points either way); the first
    // three receivers taken are 73.75, 73.75 and 74.75 in; all drafted receivers 73.41, 73.50 and 73.76 in.
    expect(gapMult - gapPlain).toBeLessThan(3);
    expect(gapOne - gapPlain).toBeGreaterThan(15);
    expect(gapOne - gapPlain).toBeGreaterThan(5 * Math.max(1, gapMult - gapPlain));
    expect(firstOne).toBeGreaterThan(firstMult + 0.75);
    expect(firstMult - firstPlain).toBeLessThan(0.25);
    expect(inOne).toBeGreaterThan(inMult);
  });

  it('worth: the market reads his size too, at the league\'s trust; a team\'s own worth at its own; off, as before', () => {
    const film = tallWinsFilm(74, undefined, GIVEN_EPA);
    const off = usageModel(film, { trust: { [team]: 0.5 } }, HEIGHTS_ON), on = usageModel(film, { trust: { [team]: 0.5 } }, ONE);
    const wr = { ...Object.values(f0.players).find((p) => p.position === 'WR')!, id: 'nobody' };
    const tall = { ...wr, heightIn: 78 }, short = { ...wr, heightIn: 70 };
    // Off: height is not in a man's worth, and a team's worth is the market's.
    expect(off.worth(tall)).toBe(off.worth(short));
    expect(off.worthTo(team, tall)).toBe(off.worth(tall));
    // On: his overall plus the points for him, the league's (trust 1) for a market and the team's for the team.
    expect(on.worth(tall)).toBe(slotScore('X', tall) + on.attrPoints(null, 'WR', tall));
    expect(on.worthTo(team, tall)).toBe(slotScore('X', tall) + on.attrPoints(team, 'WR', tall));
    expect(on.worth(tall) - on.worth(short)).toBeGreaterThan(10);
    expect(on.attrPoints(team, 'WR', tall)).toBeCloseTo(on.attrPoints(null, 'WR', tall) / 2, 2);
  });

  it('one number: the depth chart, the draft and its cut, re-signing, free agency and the trade model read the same points for a man', () => {
    const model = usageModel(tallWinsFilm(74, undefined, GIVEN_EPA), { trust: { [team]: 0.8 } }, ONE);
    const id = f0.rosters[team]!.active.find((x) => f0.players[x]!.position === 'WR')!;
    const f = { ...f0, players: { ...f0.players, [id]: { ...f0.players[id]!, heightIn: 78 } } }, p = f.players[id]!;
    const pts = model.attrPoints(team, 'WR', p);
    expect(pts).toBeGreaterThan(4);
    // Depth chart.
    expect(usageScore(model, team, p, 'X')).toBe(slotScore('X', p) + model.prodPoints(id, 'X', p) + pts);
    // The draft (the board's role read) and the cut after it.
    expect(draftPoints(model, f, [])[team]![id]).toBe(pts);
    // Re-signing and free agency (`worthTo`), with his production.
    expect(model.worthTo(team, p)).toBe(slotScore('X', p) + pts);
    // The trade model's read of him.
    const advice = { worth: model.worth, worthTo: (t: TeamId, q: Player) => model.worthTo(t, q), points: (t: TeamId, q: Player, pos: Position) => model.attrPoints(t, pos, q) };
    const plain = perceive(tradeContext(f), team, id).current, read = perceive(tradeContext(f, DEFAULT_TRADE_CONFIG, tradeModelsOf(advice)), team, id).current;
    expect(read - plain).toBeCloseTo(pts, 9);
    expect(tradeModelsOf({ worth: model.worth })).toBe(DEFAULT_TRADE_MODELS);
    // Worked out once: asked again, the same parts are looked up (the model keeps them for its life).
    expect(model.attrPoints(team, 'WR', p)).toBe(pts);
  });

  it('re-signing: a team keeps the man its film backs, by its own worth for him, at the market\'s price', () => {
    // Film at the height bins' cap (10 points either way).
    const year = f0.clock.year + 1, model = usageModel(tallWinsFilm(74, undefined, 0.6), {}, ONE);
    const wrs = f0.rosters[team]!.active.filter((x) => f0.players[x]!.position === 'WR');
    // Every deal over; every receiver short but one tall one at a time.
    const world = (tallId: PlayerId): FranchiseState => ({ ...f0, players: Object.fromEntries(Object.entries(f0.players).map(([x, q]) => [x, { ...q, contract: null, ...(q.position === 'WR' ? { heightIn: x === tallId ? 78 : 73 } : {}) }])) as FranchiseState['players'] });
    const kept = (f: FranchiseState, to?: (t: TeamId, q: Player) => number): Set<PlayerId> => new Set(expireContracts(f, year, DEFAULT_CONTRACT_CONFIG, usageModel(undefined).worth, to).moves.filter((m) => m.kind === 'resign' && m.team === team).map((m) => m.player));
    // Some receiver the team lets walk on his ratings is kept when its film backs his height.
    const saved = wrs.filter((x) => !kept(world(x)).has(x) && kept(world(x), (t, q) => model.worthTo(t, q)).has(x));
    expect(saved.length).toBeGreaterThan(0);
    // Without `worthTo` nothing reads the film: the same men are kept whoever is tall.
    expect(kept(world(wrs[0]!))).toEqual(kept(world(wrs[1]!)));
  });

  it('free agency: a team signs the man its own film backs (`worthTo`), and fills its practice squad by it', () => {
    const wrs = f0.rosters[team]!.active.filter((id) => f0.players[id]!.position === 'WR').sort();
    const [a, b] = wrs as [PlayerId, PlayerId];
    // Two free receivers the same but for height; one team a receiver short.
    const twin: Player = { ...f0.players[a]!, id: 'twin', heightIn: 78 }, short: Player = { ...f0.players[a]!, heightIn: 70 };
    const r = f0.rosters[team]!;
    const f: FranchiseState = { ...f0, players: { ...f0.players, [a]: short, twin }, rosters: { ...f0.rosters, [team]: { ...r, active: r.active.filter((id) => id !== a && id !== b) } } };
    const cfg = { ...SMALL, contracts: undefined } as typeof SMALL;
    const signedFirst = (s: FranchiseState): PlayerId => s.rosters[team]!.active.filter((id) => !f.rosters[team]!.active.includes(id))[0]!;
    // The market's worth is blind to the film here; only the team's own worth reads it.
    const plain = usageModel(undefined).worth;
    const advice = (epa: number) => { const m = usageModel(tallWinsFilm(74, undefined, epa), {}, ONE); return { worth: plain, worthTo: (t: TeamId, q: Player) => m.worthTo(t, q) }; };
    expect(signedFirst(freeAgency(f, [team], cfg, undefined, undefined, 30, advice(GIVEN_EPA)))).toBe('twin');
    // Film that says the tall lose.
    expect(signedFirst(freeAgency(f, [team], cfg, undefined, undefined, 30, advice(-GIVEN_EPA)))).toBe(a);
    // The practice squad: the best young man left by room to grow on the team's own worth. One the film marks down
    // 30 points is passed over; with no `worthTo` he is the first taken.
    // (Its practice squad is let go first, so there are young men to choose from and room for them.)
    const open: FranchiseState = { ...f, rosters: { ...f.rosters, [team]: { ...f.rosters[team]!, practice: [] } } };
    const first = (to?: (t: TeamId, q: Player) => number): PlayerId => freeAgency(open, [team], cfg, undefined, undefined, 30, { worth: plain, ...(to ? { worthTo: to } : {}) }).rosters[team]!.practice[0]!;
    const top = first();
    expect(top).toBeDefined();
    expect(first((_t, q) => plain(q) - (q.id === top ? 30 : 0))).not.toBe(top);
    expect(first((_t, q) => plain(q))).toBe(top);
  });

  it('cap cuts: who starts is the team\'s own worth, so a man who starts on his film is not cut ahead of the man he beat', () => {
    const year = f0.clock.year, wr = f0.rosters[team]!.active.filter((id) => f0.players[id]!.position === 'WR').sort((x, y) => overall(f0.players[y]!) - overall(f0.players[x]!) || (x < y ? -1 : 1));
    // Three receivers start. Only the third and the fifth are paid (the same deal, nothing owed if cut); the team is one deal over the cap.
    const third = wr[2]!, fifth = wr[4]!;
    const deal = (id: PlayerId) => minimumContract(f0.players[id]!, year, DEFAULT_CONTRACT_CONFIG);
    const f: FranchiseState = { ...f0, players: Object.fromEntries(Object.entries(f0.players).map(([id, q]) => [id, { ...q, contract: id === third || id === fifth ? deal(id) : null }])) as FranchiseState['players'] };
    const C = { ...DEFAULT_CONTRACT_CONFIG, cap: capHit(deal(third), year) + capHit(deal(fifth), year) - 1 };
    const cut = (to?: (t: TeamId, q: Player) => number): PlayerId[] => { const out = capCuts(f, year, SMALL.trades.starters, C, undefined, to); return [third, fifth].filter((id) => !out.rosters[team]!.active.includes(id)); };
    // On ratings the fifth is a backup: he goes.
    expect(cut()).toEqual([fifth]);
    // The team's film has the fifth starting over the third: the third is now the backup, and he goes.
    const lift = overall(f0.players[wr[0]!]!) - overall(f0.players[fifth]!) + 1;
    expect(cut((_t, q) => overall(q) + (q.id === fifth ? lift : q.id === third ? -lift : 0))).toEqual([third]);
    expect(cut((_t, q) => overall(q))).toEqual([fifth]);
  });

  it('trades: the search reads the team\'s own worth for the man it is after, and the trade model that accepts reads its points for him', () => {
    const order = f0.league.teams.map((t) => t.id), plain = (q: Player): number => overall(q);
    const run = (u: Partial<UsageAdvice>) => aiTrades(f0, order, SMALL, undefined, undefined, { worth: plain as UsageAdvice['worth'], ...u }).trades;
    const base = run({});
    expect(base.length).toBeGreaterThan(0);
    const deal = base[0]!, buyer = deal.teamId, got = (deal.gets[0] as { playerId: PlayerId }).playerId;
    const gets = (ts: typeof base): boolean => ts.some((x) => x.teamId === buyer && x.gets.some((g) => (g as { playerId?: PlayerId }).playerId === got));
    // The same worth and no points: the same trades.
    expect(run({ worthTo: (_t, q) => plain(q), points: () => 0 })).toEqual(base);
    // The buyer's own worth marks the man down 40: it is not after him any more.
    expect(gets(run({ worthTo: (t, q) => plain(q) - (t === buyer && q.id === got ? 40 : 0) }))).toBe(false);
    // Its search still wants him, but the trade model reads its film's points for him (40 against): it refuses.
    expect(gets(run({ worthTo: (_t, q) => plain(q), points: (t, q) => (t === buyer && q.id === got ? -40 : 0) }))).toBe(false);
    // Another team's opinion of him changes nothing for the buyer.
    const other = order.find((t) => t !== buyer && t !== deal.otherTeamId)!;
    expect(gets(run({ worthTo: (t, q) => plain(q) - (t === other && q.id === got ? 40 : 0), points: (t, q) => (t === other && q.id === got ? -40 : 0) }))).toBe(true);
  });

  it('worked out once: a team\'s points for a man are computed the first time and looked up after, copies of him included', () => {
    const model = usageModel(tallWinsFilm(74, undefined, GIVEN_EPA), {}, ONE);
    const p = Object.values(f0.players).find((q) => q.position === 'WR')!, other = f0.league.teams[1]!.id;
    expect(model.partsWorked()).toBe(0);
    const pts = model.attrPoints(team, 'WR', p);
    expect(model.partsWorked()).toBe(1);
    // Every later read of the same team, position and man is a lookup: the depth chart, the team's worth, a copy of him
    // (a market reads `{ ...p, position }`), the draft's points.
    usageScore(model, team, p, 'X'); model.worthTo(team, p); model.attrPoints(team, 'WR', { ...p }); model.attrPoints(team, 'WR', { ...p, position: 'TE' } as Player); draftPoints(model, { ...f0, league: { ...f0.league, teams: [f0.league.teams[0]!] }, rosters: { [team]: { ...f0.rosters[team]!, active: [p.id], practice: [], reserve: [] } } }, []);
    expect(model.partsWorked()).toBe(1);
    expect(model.attrPoints(team, 'WR', { ...p })).toBe(pts);
    // Another team, another position, the league's read, a changed body or changed ratings: each its own sum.
    model.attrPoints(other, 'WR', p); model.attrPoints(team, 'TE', p); model.worth(p);
    expect(model.partsWorked()).toBe(4);
    expect(model.attrPoints(team, 'WR', { ...p, heightIn: p.heightIn + 6 })).not.toBe(pts);
    model.attrPoints(team, 'WR', { ...p, ratings: { ...p.ratings } });
    expect(model.partsWorked()).toBe(6);
  });

  it('the draft carries each team\'s points for the class and its own men; a board\'s price moves by at most maxDraftPoints (twice or half)', () => {
    const open = startDraft(f0, 'rookie'), pool = draftOf(open)!.pool;
    // Film far past the caps: 10 points of height either way.
    const model = usageModel(tallWinsFilm(74, undefined, 0.6), {}, ONE), pts = draftPoints(model, open, pool);
    const wrs = pool.filter((id) => open.players[id]!.position === 'WR');
    const tall = wrs.find((id) => open.players[id]!.heightIn >= 76)!, short = wrs.find((id) => open.players[id]!.heightIn < 72)!;
    expect(pts[team]![tall]).toBe(model.attrPoints(team, 'WR', open.players[tall]!));
    expect(pts[team]![tall]).toBeGreaterThan(7);
    expect(pts[team]![short]).toBeLessThan(-7);
    // Its own receivers too (the role a board reads, the cut), and nobody else's.
    const mine = f0.rosters[team]!.active.filter((id) => f0.players[id]!.position === 'WR');
    expect(mine.every((id) => pts[team]![id] !== undefined)).toBe(true);
    expect(f0.rosters[f0.league.teams[1]!.id]!.active.some((id) => pts[team]![id] !== undefined)).toBe(false);
    // On the board the price is held to twice and half.
    const value = (s: FranchiseState, id: PlayerId): number => boardsFor(s, draftOf(s)!).teams[team]!.byPos.WR.find((x) => x.id === id)!.value;
    const capped = withUsagePoints(open, pts, DEFAULT_USAGE_CONFIG.oneWorth.maxDraftPoints), free = withUsagePoints(open, pts);
    expect(draftOf(capped)!.usagePointsMax).toBe(7);
    expect(value(capped, tall)).toBeCloseTo(value(open, tall) * 2, 6);
    expect(value(capped, short)).toBeCloseTo(value(open, short) / 2, 6);
    expect(value(free, tall)).toBeGreaterThan(value(open, tall) * 2.2);
  });

  it('the cut after the draft keeps by the same worth: a film-backed man is not drafted for and then cut', () => {
    // Full rosters: the picks put each team over the limit, so `finishDraft` cuts down.
    const done = simRest(startDraft(f0, 'rookie')), d = draftOf(done)!, plain = finishDraft(done);
    const had = [...f0.rosters[team]!.active, ...d.picks.filter((p) => p.teamId === team).map((p) => p.playerId)];
    const cutOf = (s: FranchiseState): PlayerId[] => had.filter((id) => !s.rosters[team]!.active.includes(id));
    const victim = cutOf(plain)[0]!;
    expect(victim).toBeDefined();
    // The same picks; the team's film gives the man it would cut first 40 points.
    const backed = finishDraft(withUsagePoints(done, { [team]: { [victim]: 40 } }));
    expect(backed.rosters[team]!.active).toContain(victim);
    expect(cutOf(backed).length).toBe(cutOf(plain).length);
    // Another team's points are not this team's, and no points is the plain cut.
    const other = f0.league.teams[1]!.id;
    expect(finishDraft(withUsagePoints(done, { [other]: { [victim]: 40 } })).rosters[team]).toEqual(plain.rosters[team]);
    expect(finishDraft(withUsagePoints(done, {})).rosters).toEqual(plain.rosters);
  });
});

describe('a league drafts for what its film says wins', () => {
  // The film is given (receivers of 74 inches and over win); the rest is a real season and offseason of an 8-team
  // league of ordinary bodies, three ways: the height bins off, the league as shipped (multipliers), and as shipped with one worth.
  // States its config (docs/decisions/switch_on_3.md): written against the league before the one expected-points table and the engine before carriers chose by expected points.
  it('given film that tall receivers win, they are drafted far earlier and short ones far later than under the multipliers', { timeout: 400_000 }, () => beforeSwitchOn3(() => {
    // The first two leagues with one worth stated off (the multipliers), the third with it on (as shipped).
    const shipped = DEFAULT_USAGE_CONFIG.oneWorth.enabled;
    expect(shipped).toBe(true);
    let off: ReturnType<typeof givenFilmYear>, mult: ReturnType<typeof givenFilmYear>, one: ReturnType<typeof givenFilmYear>;
    try {
      DEFAULT_USAGE_CONFIG.oneWorth.enabled = false;
      off = givenFilmYear(false); mult = givenFilmYear(true);
      DEFAULT_USAGE_CONFIG.oneWorth.enabled = true;
      one = givenFilmYear(true);
    } finally { DEFAULT_USAGE_CONFIG.oneWorth.enabled = shipped; }
    // The class is the same either way.
    expect(one.classIn).toBe(mult.classIn);
    // Mean overall pick, measured at the shipped config (2026-12-27): tall 41.5 / 39.5 / 16, short 31.2 / 21.3 / 35
    // (off / multipliers / one worth); receivers taken in rounds 1-3: 72, 72, 73.75 in. Seeds 12-14 are in the decision file.
    expect(one.tallPick).toBeLessThan(mult.tallPick - 10);
    expect(one.shortPick).toBeGreaterThan(mult.shortPick + 10);
    // How much later the short go than the tall: measured -18.2 under the multipliers, +19.0 with one worth.
    const lead = (y: typeof off): number => y.shortPick - y.tallPick;
    expect(lead(one)).toBeGreaterThan(lead(mult) + 20);
    expect(lead(one)).toBeGreaterThan(0);
    expect(one.earlyIn).toBeGreaterThan(mult.earlyIn + 1);
    expect(one.startersIn).toBeGreaterThan(off.startersIn);
  }));
});

/**
 * The measurement behind the board's cap (`LONG=1` only; nothing asserted beyond film existing: the numbers are the
 * report, in docs/decisions/every_attribute_evaluated.md). An adaptive league of ordinary bodies with every switch and
 * the noise bars on (`MINZ`, default 2.5, as shipped; `BARS=0`: no bars, the film folded as it was before them) plays `YEARS` seasons (default 4; `TEAMS` 8, 16 or 32; `SEED`; 2-minute
 * quarters); after each, what every staff's film gives every prospect of a fresh draft class (`attrPoints`): the
 * spread, the share at a cap, and the value multipliers a board would make of it.
 */
describe.skipIf(!process.env.LONG)('measured: the points a draft class gets from a league\'s own film', () => {
  it('prints a line a season', { timeout: 3_600_000 }, () => {
    const n = Number(process.env.TEAMS ?? 8), years = Number(process.env.YEARS ?? 4), seed = Number(process.env.SEED ?? 11), z = Number(process.env.MINZ ?? 2.5);
    const C = DEFAULT_USAGE_CONFIG, shipped = structuredClone(C);
    // `BARS=0`: the film folded as it was before 2026-12-27 (no height bins, weight bins by snaps, no bar on the regression).
    if (process.env.BARS === '0') Object.assign(C, structuredClone({ ...shipped, oneWorth: { ...shipped.oneWorth, enabled: true }, heights: { ...shipped.heights, enabled: false }, ratings: { ...shipped.ratings, minZ: 0, measures: { ...shipped.ratings.measures, enabled: false } }, bodies: { ...shipped.bodies, byPlayers: { ...shipped.bodies.byPlayers, enabled: false } } }));
    else Object.assign(C, structuredClone({ ...shipped, oneWorth: { ...shipped.oneWorth, enabled: true }, heights: { ...shipped.heights, enabled: true, minZ: z }, ratings: { ...shipped.ratings, minZ: z, measures: { ...shipped.ratings.measures, enabled: true } }, bodies: { ...shipped.bodies, byPlayers: { ...shipped.bodies.byPlayers, enabled: true, minZ: z } } }));
    try {
      const cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: { ...NEXT_ALL_ON, clock: { quarterSeconds: 120 } } } };
      const D = DEFAULT_TRADE_CONFIG.player.doublingPoints, r2 = (x: number): number => Math.round(x * 100) / 100, mult = (x: number): number => r2(2 ** (x / D));
      let w = newWorld(generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: n / 2 } }), { adaptive: true });
      for (let y = 1; y <= years; y++) {
        w = simYear(w, cfg);
        const model = usageModelOf(w), open = startDraft(w.franchise, 'rookie'), pool = draftOf(open)!.pool.map((id) => open.players[id]!);
        const all: number[] = [], per: Record<string, number> = {};
        let capped = 0, nonzero = 0;
        for (const t of w.franchise.league.teams) for (const p of pool) {
          const b = model.bodyPoints(t.id, p.position, p.weightLb), h = model.heightPoints(t.id, p.position, p.heightIn), r = model.ratingPoints(t.id, p.position, p), v = b + h + r;
          all.push(v);
          if (v) { nonzero++; per[p.position] = Math.max(per[p.position] ?? 0, Math.abs(v)); }
          if (Math.abs(b) >= C.bodies.maxPoints || Math.abs(h) >= C.heights.maxPoints || Math.abs(r) >= C.ratings.maxPoints) capped++;
        }
        all.sort((a, b) => a - b);
        const q = (f: number): number => all[Math.min(all.length - 1, Math.floor(f * all.length))]!;
        expect(model.seasons).toBeGreaterThan(0);
        console.log(`POINTS teams=${n} seed=${seed} ${process.env.BARS === '0' ? 'no bars' : `minZ=${z}`} season=${y} ${JSON.stringify({ prospects: pool.length, pairs: all.length, nonzero: r2(nonzero / all.length), atCap: r2(capped / all.length), min: r2(all[0]!), p1: r2(q(0.01)), p5: r2(q(0.05)), p50: r2(q(0.5)), p95: r2(q(0.95)), p99: r2(q(0.99)), max: r2(all[all.length - 1]!), over7: r2(all.filter((v) => Math.abs(v) > D).length / all.length), multP5: mult(q(0.05)), multP95: mult(q(0.95)), multMin: mult(all[0]!), multMax: mult(all[all.length - 1]!), byPos: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, r2(v)])) })}`);
      }
    } finally {
      Object.assign(C, shipped);
    }
  });
});
