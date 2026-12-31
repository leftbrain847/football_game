/** Your word (src/league/mind/word.ts): what a promise is worth, what settles it, what a team is known for, and that off it is nowhere. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_ROSTER_CONFIG, generateFranchise, overall, type FranchiseState } from '../../../src/franchise';
import { lastYearOf, marketOf, payroll, DEFAULT_CONTRACT_CONFIG as C } from '../../../src/franchise/contracts';
import { autoDepthChart } from '../../../src/franchise/generate';
import { pinOf, pinPlayer } from '../../../src/franchise/pins';
import { DEFAULT_LEAGUE_SIM_CONFIG, newSeason, newWorld, offseason, weekStep, type LeagueSeason, type LeagueWorld } from '../../../src/league';
import { DEFAULT_STAY_CONFIG, answersOf, packAnswer, startersOf, stayAsk, stayFacts, stayPoints, stayRange, unpackAnswer, type StayFacts } from '../../../src/league/mind/stay';
import { DEFAULT_WORD_CONFIG as W, asSettled, belief, countWeek, heldMen, holdSpots, namePoints, promise, settleVows, standing, takeBack, teamNames, vowsAfterSigning, vowsOf, vowsToTell, whyNot, withVows, wordReader, wordTerms, type Vow } from '../../../src/league/mind/word';
import { nameWords, offerOf, offerWords, vowCost, vowWords } from '../../../src/league/mind/word_words';
import { beforeWords } from '../../../src/league/mind/stay_words';
import { stayPreview } from '../../../src/league/mind/stay_before';
import { configOfSnapshot, snapshotOf } from '../../../src/league/store/season_log';
import { startYear, stepYear } from '../../../src/league/runner';
import { capCuts } from '../../../src/league/cap';
import { aiTrades, runDraft } from '../../../src/league/offseason';
import { transactionsOf } from '../../../src/league/transactions';
import { SMALL, smallFranchise } from '../fixtures';

const ON = { ...DEFAULT_LEAGUE_SIM_CONFIG, stay: { ...DEFAULT_STAY_CONFIG, enabled: true }, word: { ...W, enabled: true } };
const f0 = smallFranchise(), team = f0.league.teams[0]!.id, year = f0.clock.year;
const active = f0.rosters[team]!.active, first = startersOf(f0).any;
const sits = active.find((id) => !first.has(id))!, starts = active.find((id) => first.has(id))!;
const vow = (v: Partial<Vow>): Vow => ({ player: starts, team, kind: 'start', season: year, state: 'open', ...v });
const without = (f: FranchiseState, id: string): FranchiseState => ({ ...f, rosters: { ...f.rosters, [team]: { ...f.rosters[team]!, active: f.rosters[team]!.active.filter((x) => x !== id) } } });
/** His deal ends after this season. */
const ending = (f: FranchiseState, ...ids: string[]): FranchiseState => ({ ...f, players: { ...f.players, ...Object.fromEntries(ids.map((id) => [id, { ...f.players[id]!, contract: { startYear: f.clock.year, salaries: [3000], guaranteed: 0, signingBonus: 0 } }])) } });

describe('making a promise', () => {
  const f = ending({ ...f0, extra: { ...f0.extra } }, sits, starts);
  it('only to a man of yours whose deal is ending, once, and only so many a year', () => {
    expect(whyNot(without(f, sits), team, sits, 'start')).toBe('notHere');
    expect(whyNot({ ...f, players: { ...f.players, [sits]: { ...f.players[sits]!, contract: { startYear: year, salaries: [1000, 1000], guaranteed: 0, signingBonus: 0 } } } }, team, sits, 'start')).toBe('dealGoesOn');
    let s = promise(f, team, sits, 'start');
    expect(vowsOf(s)).toEqual([vow({ player: sits, season: year + 1, state: 'given' })]);
    expect(whyNot(s, team, sits, 'start')).toBe('already');
    s = promise(promise(s, team, sits, 'safe'), team, starts, 'safe');
    expect(vowsOf(s)).toHaveLength(W.maxPerYear);
    expect(whyNot(s, team, starts, 'start')).toBe('tooMany');
    expect(promise(s, team, starts, 'start')).toBe(s);
  });
  it('no more jobs than there are spots: one quarterback, and none where you locked another man', () => {
    const qbs = active.filter((id) => f0.players[id]!.position === 'QB'), q = ending(f0, ...qbs), one = promise(q, team, qbs[0]!, 'start');
    expect(qbs.length).toBeGreaterThan(1);
    expect(whyNot(q, team, qbs[1]!, 'start')).toBeNull();
    expect(whyNot(one, team, qbs[1]!, 'start')).toBe('noSpot');
    expect(whyNot(one, team, qbs[1]!, 'safe')).toBeNull();
    expect(whyNot(pinPlayer(q, team, qbs[0]!, 'QB', 0), team, qbs[1]!, 'start')).toBe('noSpot');
    // A spot held for a promise that ends this season is free next year, unless you have locked someone else there since.
    const held = holdSpots(withVows(q, [vow({ player: qbs[0]! })]));
    expect(pinOf(held, team, qbs[0]!)?.slot).toBe('QB');
    expect(whyNot(held, team, qbs[1]!, 'start')).toBeNull();
    expect(whyNot(pinPlayer(pinPlayer(held, team, qbs[0]!, 'QB', 1), team, qbs[1]!, 'QB', 0), team, qbs[0]!, 'start')).toBe('noSpot');
    // A man you locked first keeps his spot, whoever was promised one.
    const mine = holdSpots(withVows(pinPlayer(q, team, qbs[0]!, 'QB', 0), [vow({ player: qbs[1]! })]));
    expect(pinOf(mine, team, qbs[0]!)).toMatchObject({ slot: 'QB', index: 0 });
    expect(pinOf(mine, team, qbs[1]!)).toBeUndefined();
  });
  it('taken back before he signs, the file is as if it was never made; one he signed on stands', () => {
    expect(JSON.stringify(takeBack(promise(f, team, sits, 'start'), team, sits, 'start'))).toBe(JSON.stringify(f));
    const open = withVows(f, [vow({})]);
    expect(vowsOf(takeBack(open, team, starts, 'start'))).toEqual([vow({})]);
  });
});

describe('what settles it', () => {
  const at = (v: Partial<Vow>, weeks?: [number, number], f = f0) => standing(withVows(f, [vow(v)]), vow(v), weeks ? { [v.player ?? starts]: weeks } : {});
  it('a job: his weeks first in a spot, of those he was healthy', () => {
    expect(at({}, [12, 16]).state).toBe('kept');
    expect(at({}, [11, 16]).state).toBe('broken');
    expect(at({}, [0, W.minWeeks - 1]).state).toBe('unsettled');
  });
  it('gone before the season is over, either promise is broken, and it says how', () => {
    const cut = without(f0, starts), other = f0.league.teams[1]!.id;
    const dealt = { ...cut, rosters: { ...cut.rosters, [other]: { ...cut.rosters[other]!, active: [...cut.rosters[other]!.active, starts] } } };
    for (const kind of ['start', 'safe'] as const) {
      expect(at({ kind }, [16, 16], cut)).toMatchObject({ state: 'broken', gone: 'cut' });
      expect(at({ kind }, [16, 16], dealt)).toMatchObject({ state: 'broken', gone: 'traded' });
    }
    expect(at({ kind: 'safe' }).state).toBe('kept');
  });
  it('traded away and brought back is still traded', () => {
    const f = { ...f0, extra: { ...f0.extra, career: { games: [], follow: [], players: { [starts]: { l: [], sn: {}, m: [{ k: 'traded', y: year, from: team, to: 'x', for: [] }] } } } } } as FranchiseState;
    expect(at({ kind: 'safe' }, undefined, f)).toMatchObject({ state: 'broken', gone: 'traded' });
  });
  it('a finished one never changes again, and one to a man long gone is forgotten after its years', () => {
    const f = withVows(f0, [vow({ state: 'kept', season: year - W.memoryYears, player: 'gone' }), vow({ state: 'broken', season: year - 1 })]);
    expect(vowsOf(settleVows(f, { year }))).toEqual([vow({ state: 'broken', season: year - 1 })]);
  });
  it('the man himself remembers until his next deal, everyone else for their three summers', () => {
    const old = vow({ state: 'broken', season: year - W.memoryYears }), signed = (startYear: number) => withVows({ ...f0, players: { ...f0.players, [starts]: { ...f0.players[starts]!, contract: { startYear, salaries: [1000, 1000, 1000, 1000, 1000], guaranteed: 0, signingBonus: 0 } } } }, [old]);
    const f = settleVows(signed(old.season), { year }), read = wordReader({ franchise: f, season: year });
    // His own old promise is not taken out of a name it is no longer part of.
    expect(read(starts, team).stay).toMatchObject({ him: W.himBroken, name: 0 });
    expect(read(sits, team).stay.name).toBe(0);
    // Signed again since: forgotten by the summer, and already in the preview before it.
    expect(wordReader({ franchise: signed(old.season + 1), season: year })(starts, team).stay).toMatchObject({ him: 0, name: 0 });
    expect(vowsOf(settleVows(signed(old.season + 1), { year }))).toEqual([]);
    // Traded on the same deal, he still remembers.
    expect(wordTerms({ franchise: without(signed(old.season), starts), season: year }).refuses(team, starts)).toBe(true);
  });
  it('the spot it held is let go, but not one the person has moved him to since', () => {
    const held = holdSpots(withVows(f0, [vow({ player: sits })])), at = pinOf(held, team, sits)!;
    expect(at.index).toBe(0);
    expect(pinOf(settleVows(held, { year }), team, sits)).toBeUndefined();
    const moved = pinPlayer(held, team, sits, at.slot, 1);
    expect(pinOf(settleVows(moved, { year }), team, sits)).toMatchObject({ index: 1 });
  });
  it('a man who did not sign was promised nothing', () => {
    const f = withVows(f0, [vow({ state: 'given', season: year }), vow({ state: 'given', season: year, player: 'gone' })]);
    expect(vowsOf(vowsAfterSigning(f))).toEqual([vow({})]);
  });
  it('weeks are counted on the chart in force; a week he is hurt or his team is off is no week', () => {
    const f = withVows(f0, [vow({}), vow({ player: sits })]), base = newSeason(f, SMALL), other = f.league.teams[1]!.id;
    const game = { id: 'g', week: 1, home: team, away: other, score: [7, 0] as [number, number], ot: false, plays: 100 };
    const one = countWeek(f, { ...base, week: 1, games: [game], out: [[]] });
    expect(one.word).toEqual({ [starts]: [1, 1], [sits]: [0, 1] });
    expect(countWeek(f, { ...one, week: 2, games: [{ ...game, week: 2 }], out: [[], [starts]] }).word).toEqual({ [starts]: [1, 1], [sits]: [0, 2] });
    expect(countWeek(f, { ...one, week: 2, out: [[], []] }).word).toEqual(one.word);
    // The staff's chart of the week, not the one the season opened with.
    const chart = f.depthCharts[team]!, slots = Object.fromEntries(Object.entries(chart.slots).map(([k, ids]) => [k, ids.filter((x) => x !== starts)])) as typeof chart.slots;
    expect(countWeek(f, { ...base, week: 1, games: [game], out: [[]], charts: { [team]: { ...chart, slots } } }).word![starts]).toEqual([0, 1]);
  });
});

describe('what it is worth', () => {
  const even: StayFacts = { years: 4, atLeast: false, won: 8, lost: 8, tied: 1, starts: false, wouldStart: true, age: 26, pct: 0.6 }, mind = { loyalty: 60, ambition: 80 };
  const w = { start: 0, safe: 0, him: 0, name: 0 };
  it('a job promised is worth what sitting costs, as far as he believes it, and nothing to a man who starts', () => {
    const now = stayPoints(even, mind).job;
    expect(now).toBeGreaterThan(0);
    expect(stayPoints({ ...even, word: { ...w, start: 1 } }, mind).promise).toBeCloseTo(-now, 9);
    expect(stayPoints({ ...even, word: { ...w, start: 0.5 } }, mind).promise).toBeCloseTo(-now / 2, 9);
    expect(stayPoints({ ...even, starts: true, word: { ...w, start: 1 } }, mind).promise).toBeCloseTo(0, 9);
  });
  it('safety is worth more to a loyal man; a promise broken to him can make him leave', () => {
    expect(stayPoints({ ...even, word: { ...w, safe: 6 } }, { loyalty: 100, ambition: 50 }).promise).toBeCloseTo(-6, 9);
    expect(stayPoints({ ...even, word: { ...w, safe: 6 } }, { loyalty: 0, ambition: 50 }).promise).toBeCloseTo(0, 9);
    const calm = { loyalty: 55, ambition: 55 };
    expect(stayAsk(even, calm).leaves).toBe(false);
    expect(stayAsk({ ...even, word: { ...w, him: W.himBroken } }, calm).leaves).toBe(true);
  });
  it('the more he has seen kept, the more he believes', () => {
    expect(belief({ kept: 0, broken: 0 })).toBe(0.75);
    expect(belief({ kept: 2, broken: 0 })).toBeGreaterThan(0.75);
    expect(belief({ kept: 0, broken: 1 })).toBeLessThan(0.75);
  });
  it('his own broken promise is his, everyone else hears of it, and it counts once for each', () => {
    const f = withVows(f0, [vow({ state: 'broken', season: year - 1 })]), read = wordReader({ franchise: f, season: year });
    expect(read(starts, team)).toMatchObject({ him: { kept: 0, broken: 1 }, stay: { him: W.himBroken, name: 0 } });
    expect(read(sits, team)).toMatchObject({ him: { kept: 0, broken: 0 }, stay: { him: 0, name: W.nameBroken } });
    const terms = wordTerms({ franchise: f, season: year }), other = f.league.teams[1]!.id;
    expect([terms.refuses(team, starts), terms.refuses(team, sits), terms.refuses(other, starts)]).toEqual([true, false, false]);
    expect([terms.points(team, starts), terms.points(team, sits), terms.points(other, starts)]).toEqual([W.himBroken, W.nameBroken, 0]);
  });
  it('a row says a team’s word only when there is one, and reads back', () => {
    const a = { player: 'p', team: 't', outcome: 'signed' as const, market: 1000, asked: 900, years: 4, points: { ...stayPoints(even, { loyalty: 50, ambition: 55 }) } };
    expect(packAnswer(a)).toHaveLength(12);
    const b = { ...a, points: { ...a.points, promise: -4.5, word: 0, name: 0 } };
    expect(packAnswer(b)).toHaveLength(13);
    expect(unpackAnswer(packAnswer(b)).points.promise).toBe(-4.5);
  });
});

describe('what a team is known for', () => {
  it('deals broken off, counted against the average team; a man let go for nothing is not one', () => {
    const other = f0.league.teams[1]!.id, row = (kind: number, from: string, dead = 0): [number, number, string, string, string, number, number, number, number] => [0, kind, 'p', '', from, 0, 0, dead, 0];
    const RELEASE = 3, TRADE = 5, ledger = { tx: [{ year: year - W.memoryYears, rows: [row(TRADE, team)] }, { year, rows: [row(TRADE, team), row(RELEASE, team, 500), row(RELEASE, team), row(RELEASE, other, 500)] }], depth: [] };
    const n = teamNames({ franchise: f0, ledger, season: year });
    expect([n[team]!.cut, n[other]!.cut]).toEqual([2, 1]);
    expect(n[team]!.usual).toBeCloseTo(3 / f0.league.teams.length, 9);
    // One team's gain is the others' loss: prices as a whole stay where they are.
    expect(Object.values(n).reduce((a, x) => a + namePoints(x), 0)).toBeCloseTo(0, 9);
    expect(namePoints({ kept: 0, broken: 20, cut: 0, usual: 0 })).toBe(W.nameMost);
  });
});

/** A season whose records are written, not played, every week counted. */
function summer(w: LeagueWorld, cfg: typeof ON | typeof DEFAULT_LEAGUE_SIM_CONFIG, weeks = 17): { world: LeagueWorld; season: LeagueSeason } {
  let s = newSeason(w.franchise, cfg);
  w.franchise.league.teams.forEach((t, i) => { const r = s.records[t.id]!; r.w = i % 2 ? 11 : 6; r.l = 17 - r.w; });
  const step = weekStep(w, { ...cfg, inSeason: { enabled: false } });
  for (let k = 1; k <= weeks; k++) { const before = s; s = { ...s, week: k, games: [...s.games, ...s.schedule.games.filter((g) => g.week === k).map((g) => ({ ...g, score: [1, 0] as [number, number], ot: false, plays: 1 }))], out: [...(s.out ?? []), []] }; if (step) s = step(s, before); }
  return { world: offseason(w, s, cfg).world, season: s };
}

describe('two summers with it on', () => {
  const w0 = newWorld(generateFranchise(2031)), me = w0.franchise.league.teams[0]!.id;
  const facts = stayFacts({ franchise: w0.franchise, season: w0.franchise.clock.year, records: {}, starters: ON.trades.starters }, w0.franchise.clock.year + 1), market = marketOf(w0.franchise);
  const mine = w0.franchise.rosters[me]!.active.map((id) => w0.franchise.players[id]!).filter((p) => lastYearOf(p.contract!) === w0.franchise.clock.year);
  const bench = mine.filter((p) => { const x = facts(p, me, market); return !x.starts && x.pct > 0.45 && x.age < 31; });
  // The best man on the bench whose deal is up.
  const man = bench.sort((a, b) => facts(b, me, market).pct - facts(a, me, market).pct)[0]!;

  it('off, a promise on file changes nothing in the summer', () => {
    const off = { ...ON, word: { ...W, enabled: false } }, plain = summer(w0, off), said = summer({ ...w0, franchise: withVows(w0.franchise, [vow({ player: man.id, team: me, season: w0.franchise.clock.year + 1, state: 'given' })]) }, off);
    expect(said.world.franchise.extra?.['word']).toEqual({ vows: [vow({ player: man.id, team: me, season: w0.franchise.clock.year + 1, state: 'given' })] });
    expect(JSON.stringify({ ...said.world, franchise: withVows(said.world.franchise, []) })).toBe(JSON.stringify(plain.world));
    expect('word' in plain.season).toBe(false);
    expect(plain.world.franchise.extra?.['word']).toBeUndefined();
  });

  it('promised a job he signs for less, has the spot when camp opens, and the season keeps the promise', () => {
    expect(man).toBeDefined();
    const w1 = { ...w0, franchise: promise(w0.franchise, me, man.id, 'start') }, a = summer(w1, ON).world, b = summer(w0, ON).world;
    const ask = (x: LeagueWorld) => answersOf(x.franchise, me).find((y) => y.player === man.id)!;
    expect(ask(a).outcome).toBe('signed');
    expect(ask(a).asked).toBeLessThan(ask(b).asked);
    expect(ask(a).points.promise).toBeLessThan(0);
    expect(vowsOf(a.franchise)).toEqual([{ player: man.id, team: me, kind: 'start', season: a.franchise.clock.year, state: 'open', pin: expect.any(String) }]);
    expect(startersOf(a.franchise).any.has(man.id)).toBe(true);
    expect([...heldMen(a.franchise)]).toEqual([man.id]);
    const c = summer(a, ON);
    const [started, healthy] = c.season.word![man.id]!;
    expect(started).toBe(healthy);
    expect(healthy).toBeGreaterThan(12);
    const v = vowsOf(c.world.franchise)[0]!;
    expect(v).toMatchObject({ state: 'kept', weeks: [started, healthy] });
    expect(v.pin).toBeUndefined();
    expect(pinOf(c.world.franchise, me, man.id)).toBeUndefined();
    for (const t of c.world.franchise.league.teams) expect(payroll(c.world.franchise, t.id, c.world.franchise.clock.year), t.id).toBeLessThanOrEqual(C.cap);
  });

  it('a man a team broke its word to does not sign with it', () => {
    const y = w0.franchise.clock.year, broke = Object.values(w0.franchise.rosters).flatMap((r) => r.active).filter((id) => lastYearOf(w0.franchise.players[id]!.contract!) === y);
    // Every team broke its word to every man whose deal ends: nobody who walks comes back to the team he left.
    const f = withVows(w0.franchise, broke.map((id) => ({ player: id, team: w0.franchise.league.teams.find((t) => w0.franchise.rosters[t.id]!.active.includes(id))!.id, kind: 'safe', season: y, state: 'broken' })));
    const x = summer({ ...w0, franchise: f }, ON).world, tx = transactionsOf(x.ledger!, y + 1), was = new Map(vowsOf(f).map((v) => [v.player, v.team]));
    const back = tx.filter((t) => t.kind === 'sign' && was.get(t.player) === t.team);
    expect(tx.filter((t) => t.kind === 'sign' && was.has(t.player)).length).toBeGreaterThan(20);
    expect(back).toEqual([]);
  });

  it('a man who retires, or is traded, before he signs costs nothing', () => {
    const f = withVows(f0, [vow({ state: 'given', season: year + 1 })]), { [starts]: _gone, ...players } = f.players, read = wordReader({ franchise: { ...without(f, starts), players }, season: year });
    expect(read(sits, team)).toMatchObject({ belief: 0.75, stay: { name: 0, him: 0 } });
    expect(vowsOf(vowsAfterSigning(without(f, starts)))).toEqual([]);
  });

  it('no team trades, cuts or swaps away a man it gave its word to, in the draft, free agency or under the cap', () => {
    // Every team's word to its weakest men with time on their deals: exactly who a summer moves on from.
    const y = w0.franchise.clock.year, weakest = (t: string): string[] => w0.franchise.rosters[t]!.active.map((id) => w0.franchise.players[id]!).filter((p) => lastYearOf(p.contract!) > y && y - p.birthYear < 27).sort((a, b) => overall(a) - overall(b)).slice(0, 4).map((p) => p.id);
    const vows = w0.franchise.league.teams.flatMap((t) => weakest(t.id).map((id): Vow => ({ player: id, team: t.id, kind: 'safe', season: y + 1, state: 'given' })));
    const lost = (w: LeagueWorld): Vow[] => vows.filter((v) => w.franchise.players[v.player] && !w.franchise.rosters[v.team]!.active.includes(v.player));
    const on = summer({ ...w0, franchise: withVows(w0.franchise, vows) }, ON).world;
    expect(lost(summer(w0, ON).world).length).toBeGreaterThan(5);
    expect(lost(on)).toEqual([]);
    for (const r of Object.values(on.franchise.rosters)) expect(r.active.length).toBeLessThanOrEqual(DEFAULT_ROSTER_CONFIG.activeMax);
  });

  it('and each step on its own leaves him alone: the cut after a draft, a trade, a cut to get under the cap', () => {
    const next = f0.clock.year + 1, order = f0.league.teams.map((t) => t.id), here = (f: FranchiseState, t: string, id: string): boolean => f.rosters[t]!.active.includes(id);
    // Full rosters, so a draft class pushes men out.
    const cutBy = (hold: string[]) => runDraft({ ...f0, clock: { ...f0.clock, year: next } }, order, undefined, 10, undefined, { hold });
    const out = active.find((id) => !here(cutBy([]), team, id));
    expect(out).toBeDefined();
    expect(here(cutBy([out!]), team, out!)).toBe(true);
    const f = w0.franchise, teams = f.league.teams.map((t) => t.id), deal = aiTrades(f, teams).trades[0]!, sent = deal.gives[0]!, id = sent.kind === 'player' ? sent.playerId : '';
    expect(id).not.toBe('');
    expect(here(aiTrades(f, teams, undefined, undefined, undefined, undefined, undefined, undefined, new Set([id])).state, deal.teamId, id)).toBe(true);
    const tight = { ...C, cap: Math.round(payroll(f0, team, year) * 0.9) }, first = active.find((x) => !here(capCuts(f0, year, ON.trades.starters, tight), team, x))!;
    expect(first).toBeDefined();
    expect(here(capCuts(f0, year, ON.trades.starters, tight, undefined, undefined, undefined, new Set([first])), team, first)).toBe(true);
  });

  it('once the champion is crowned, the preview counts a promise the way the summer will', () => {
    const y = w0.franchise.clock.year, f = withVows(w0.franchise, [vow({ player: man.id, team: me, season: y })]), none = () => ({});
    for (const [weeks, state] of [[[0, 17], 'broken'], [[17, 17], 'kept']] as const) {
      const over: LeagueSeason = { ...newSeason(w0.franchise, ON), week: 17, champion: me, word: { [man.id]: [...weeks] } };
      const p = stayPreview(f, me, over, none, ON).find((x) => x.player === man.id)!, after = answersOf(offseason({ ...w0, franchise: f }, over, ON).world.franchise, me).find((x) => x.player === man.id)!;
      expect(p.facts.word!.him, state).toBe(state === 'kept' ? -W.himKept : W.himBroken);
      expect(after.points.word ?? 0, state).toBe(p.facts.word!.him);
      // Still being played: not counted yet.
      expect(stayPreview(f, me, { ...over, champion: null }, none, ON).find((x) => x.player === man.id)!.facts.word!.him).toBe(0);
    }
  });
  it('tells only of promises that still count with someone', () => {
    const old = vow({ state: 'broken', season: year - W.memoryYears }), signed = (startYear: number) => withVows({ ...f0, players: { ...f0.players, [starts]: { ...f0.players[starts]!, contract: { startYear, salaries: [1000, 1000, 1000, 1000, 1000], guaranteed: 0, signingBonus: 0 } } } }, [old, vow({ player: sits, state: 'given', season: year + 1 })]);
    expect(vowsToTell(signed(old.season), team, year).map((v) => v.player)).toEqual([starts, sits]);
    expect(vowsToTell(signed(old.season + 1), team, year).map((v) => v.player)).toEqual([sits]);
    expect(vowsToTell(without(signed(old.season), sits), team, year).map((v) => v.player)).toEqual([starts]);
  });
  it('given on the page, a promise is in the summers it runs: he leaves less often', () => {
    const base = newSeason(w0.franchise, ON), season = { ...base, week: 17, champion: me, records: { ...base.records, [me]: { ...base.records[me]!, w: 8, l: 9 } } }, known = () => ({ loyalty: { lo: 50, hi: 60 }, ambition: { lo: 80, hi: 90 } });
    const at = (f: FranchiseState) => stayPreview(f, me, season, known, ON).find((x) => x.player === man.id)!.odds, before = at(w0.franchise), after = at(promise(w0.franchise, me, man.id, 'start'));
    expect(before.leaves).toBeGreaterThan(0.1);
    expect(after.leaves).toBeLessThan(before.leaves);
    expect([after.retires, after.letGo]).toEqual([before.retires, before.letGo]);
  });
  it('traded once the season is over, a promise it kept stays kept', () => {
    const f = withVows(f0, [vow({ kind: 'safe' })]), done = asSettled(f, { year, champion: team });
    expect(vowsOf(settleVows(without(done, starts), { year }))).toMatchObject([{ state: 'kept' }]);
    expect(asSettled(f, { year, champion: null })).toBe(f);
  });

  it('the same summer twice is the same, and a snapshot says both switches', () => {
    const w1 = { ...w0, franchise: promise(w0.franchise, me, man.id, 'safe') };
    expect(JSON.stringify(summer(w1, ON).world)).toBe(JSON.stringify(summer(w1, ON).world));
    expect(configOfSnapshot(snapshotOf(w0, ON)).word).toEqual(ON.word);
    // One from before promises was played without them, whatever ships today.
    const snap = snapshotOf(w0, ON), { word: _w, ...before } = snap.config;
    expect(configOfSnapshot({ ...snap, config: before }).word?.enabled ?? false).toBe(false);
  });
});

describe('a season really played', () => {
  it('counts his weeks as they are played, and the staff leaves him his spot', () => {
    const cfg = { ...SMALL, stay: ON.stay, word: ON.word }, w = newWorld({ ...f0, extra: { ...f0.extra } }, { adaptive: true });
    const held = holdSpots(withVows(w.franchise, [vow({ player: sits })])), weeks = 6;
    let j = startYear({ ...w, franchise: { ...held, depthCharts: { ...held.depthCharts, [team]: autoDepthChart(held, team) } } }, cfg);
    while (j.season.week < weeks) j = stepYear(j);
    const [started, healthy] = j.season.word![sits]!, played = j.season.games.filter((g) => g.home === team || g.away === team).length;
    expect(started).toBe(healthy);
    expect(healthy).toBeGreaterThan(0);
    expect(healthy).toBeLessThanOrEqual(played);
    expect(vowsOf(settleVows(held, j.season))[0]!.state).toBe(healthy < W.minWeeks ? 'unsettled' : 'kept');
  });
});

describe('in words', () => {
  const read = wordReader({ franchise: f0, season: year })(sits, team, ['start']);
  const base: StayFacts = { years: 4, atLeast: false, won: 8, lost: 8, tied: 1, starts: false, wouldStart: true, age: 26, pct: 0.6 }, known = { loyalty: { lo: 50, hi: 60 }, ambition: { lo: 60, hi: 80 } };
  const range = { points: {} as never, total: { lo: 0, hi: 0 }, leaves: 'no' as const };
  it('the size said before is the size he is moved by', () => {
    const p = { facts: base, range }, o = offerOf(p, 'start', read, known);
    expect(o.share.lo).toBeCloseTo(-DEFAULT_STAY_CONFIG.benchPoints * 0.8 * 0.75, 9);
    expect(offerWords(o, p, read).effect).toContain('Takes 6% to 8% off his price.');
    const s = { ...p, facts: { ...base, starts: true } };
    expect(offerWords(offerOf(s, 'start', read, known), s, read).effect).toBe('Changes nothing: he starts for you already.');
  });
  it('a man already asking the least he will is said to be', () => {
    const p = { facts: { ...base, won: 17, lost: 0, tied: 0, years: 9, wouldStart: false }, range: { ...range, total: { lo: -25, hi: -25 } } }, sure = { loyalty: { lo: 100, hi: 100 }, ambition: { lo: 90, hi: 90 } };
    expect(offerWords(offerOf(p, 'safe', wordReader({ franchise: f0, season: year })(sits, team, ['safe']), sure), p, read).effect).toBe('Changes nothing: he already asks the least he will.');
  });
  it('a range held at both ends is not a man asking his least, and the line says what the promise can take', () => {
    // Little known of him: he might ask the least, he might want more than any team pays.
    const f = { ...base, years: 8, won: 17, lost: 0, tied: 0 }, none = stayRange(f, {}), p = { facts: f, range: none };
    const o = offerOf(p, 'start', read, {});
    expect(o.least).toBe(false);
    expect(offerWords(o, p, read).effect).toMatch(/^Takes up to \d+% off his price\./);
  });
  it('promised a job, he is not said to come down again by as much for starting now', () => {
    const p = { player: sits, facts: { ...base, word: { start: 0.75, safe: 0, him: 0, name: 0 } }, range: stayRange({ ...base, word: { start: 0.75, safe: 0, him: 0, name: 0 } }, known), odds: { retires: 0, letGo: 0, leaves: 0.4, noRoom: 0, asked: null, share: null }, staff: 'wants' as const, gamesLeft: 5, open: true, blind: false };
    expect(beforeWords(p).act ?? '').not.toContain('starter');
    expect(beforeWords({ ...p, facts: base, range: stayRange(base, known) }).act).toContain('starter');
  });
  it('a promise says how it stands and how it ended', () => {
    expect(vowWords(vow({ state: 'broken', weeks: [5, 12] }))).toBe('Broken. First in a spot 5 of the 12 weeks he was healthy, and he needed 75%.');
    expect(vowWords(vow({ state: 'broken', weeks: [5, 12] }), 'open')).toBe('First in a spot 5 of the 12 weeks he was healthy. Short of the 75% he needs so far.');
    expect(vowWords(vow({ state: 'broken', gone: 'traded' }), 'open')).toBe('Broken. You traded him.');
    expect(vowCost(vow({ state: 'broken' }), W, false)).toBe('He asks 10% more to stay, or won’t sign with you once he is gone.');
    expect(vowCost(vow({ state: 'kept' }), W, true, false)).toBe('Every other man asks 0.5% less.');
    expect(nameWords({ kept: 1, broken: 1, cut: 5, usual: 3 }).lines).toEqual(['1 promise broken: 2% more', '1 promise kept: 0.5% less', '5 men traded, or cut with money still owed, against 3.0 on an average team: 1% more']);
  });
});
