/** Signing and cutting by hand (src/league/my_moves.ts): the prices, limits and dead money every team has. */
import { freeAgency } from '../../src/league/offseason';
import { standing, vowsOf, withVows, type Vow } from '../../src/league/mind/word';
import { describe, expect, it } from 'vitest';
import { capSpace, DEFAULT_CONTRACT_CONFIG, deadIfCut, deadMoney, lastYearOf, makeContract, marketOf, marketValue, minSalary, payroll, veteranContract } from '../../src/franchise/contracts';
import { changePosition, depthDataOf, PACKAGES, starterOf, teamChart, pinsOf, DEFAULT_ROSTER_CONFIG, overall, playerCareer, releasePlayer, rosterIssues, validateFranchise, whereIs, type FranchiseState, type PlayerId, type Position } from '../../src/franchise';
import { franchiseOf, freeAgents, newSeason, newWorld, leagueOf } from '../../src/league';
import { withStayBook } from '../../src/league/mind/stay';
import { askingOf, checkMove, cutsThatFit, moveYear } from '../../src/league/my_moves';
import { draftOf } from '../../src/franchise/draft';
import { draftRoomOf, withSeasonDraft } from '../../src/league/myseason';
import { CHECKPOINT_KEY } from '../../src/league/store/rewind';
import { transactionsOf } from '../../src/league/transactions';
import { smallFranchise } from './fixtures';

const world = newWorld(smallFranchise()), team = world.franchise.league.teams[0]!.id, other = world.franchise.league.teams[1]!.id;
const base = franchiseOf(world, team), year = base.clock.year, C = DEFAULT_CONTRACT_CONFIG, R = DEFAULT_ROSTER_CONFIG;
const at = (s: FranchiseState, pos: Position, t = team): PlayerId[] => s.rosters[t]!.active.filter((id) => s.players[id]!.position === pos).sort((a, b) => overall(s.players[b]!) - overall(s.players[a]!));
/** A man with a deal through at least the season after this one, at a position with one to spare. */
const spare = (s: FranchiseState): PlayerId => s.rosters[team]!.active.find((id) => { const p = s.players[id]!; return at(s, p.position).length > (R.positionMins[p.position] ?? 0) && lastYearOf(p.contract!) > year && deadIfCut(p.contract, year) > 0; })!;
/** The other team lets its best man at a position go: a free agent worth having. */
const freed = (s: FranchiseState, pos: Position): [FranchiseState, PlayerId] => { const id = at(s, pos, other)[0]!; const x = releasePlayer(s, id); return [{ ...x, players: { ...x.players, [id]: { ...x.players[id]!, contract: null } } }, id]; };
const errors = (s: FranchiseState): string[] => rosterIssues(s, team).filter((i) => i.level === 'error').map((i) => i.message);
const over = (s: FranchiseState): FranchiseState => ({ ...s, extra: { ...s.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year, week: 5, season: { ...newSeason(s), week: 5, champion: other }, check: 0 } } });

describe('cutting a man', () => {
  it('leaves what he is owed on this season’s cap, frees the rest, and is on record', () => {
    const id = spare(base), c = base.players[id]!.contract!, x = checkMove(base, team, { kind: 'cut', player: id }), s = x.next!;
    expect(x.ok).toBe(true);
    expect(x.room.before).toBe(capSpace(base, team, year));
    expect(x.room.after).toBe(capSpace(s, team, year));
    expect(deadMoney(s, team, year)).toBe(deadIfCut(c, year));
    expect(whereIs(s, id)).toBeNull();
    expect(s.players[id]!.contract).toBeNull();
    expect(capSpace(s, team, year + 1)).toBeGreaterThan(capSpace(base, team, year + 1));
    expect(transactionsOf(leagueOf(s)!.ledger!, year)).toContainEqual(expect.objectContaining({ kind: 'release', player: id, from: team, dead: deadIfCut(c, year) }));
    expect(playerCareer(s, id).m.at(-1)).toEqual({ k: 'released', y: year, from: team });
    expect(errors(s)).toEqual([]);
    expect(validateFranchise(s).errors).toEqual([]);
  });

  it('never takes a team under what it must have at a position, as no team’s staff does', () => {
    const [k] = at(base, 'K'), x = checkMove(base, team, { kind: 'cut', player: k! });
    expect(x).toMatchObject({ ok: false, why: 'needHim', at: { position: 'K', min: 1 }, next: null });
  });

  it('is refused when it would cost room the team doesn’t have, and for a man who isn’t yours', () => {
    const id = spare(base), p = base.players[id]!;
    const dear = { ...base, players: { ...base.players, [id]: { ...p, contract: { ...makeContract(1000, 4, year, { min: 795, bonusShare: 0, guaranteed: 0 }), signingBonus: 400_000, guaranteed: 400_000 } } } };
    expect(checkMove(dear, team, { kind: 'cut', player: id })).toMatchObject({ ok: false, why: 'costsRoom' });
    expect(checkMove(base, team, { kind: 'cut', player: at(base, 'WR', other)[0]! }).why).toBe('notYours');
  });

  it('waits while the yearly draft is on: the deals before it are settled', () => {
    const s = over(base), on = withSeasonDraft(s, { year, picks: [{ no: 1, round: 1, teamId: team, playerId: 'x', by: 'user' }], done: false });
    expect(checkMove(on, team, { kind: 'cut', player: spare(base) })).toMatchObject({ ok: false, why: 'draft' });
  });

  it('once the season is over counts against the next one, and a deal that is up can’t be cut', () => {
    const s = over(base), id = spare(base), x = checkMove(s, team, { kind: 'cut', player: id });
    expect(moveYear(s)).toBe(year + 1);
    expect(deadMoney(x.next!, team, year)).toBe(0);
    expect(deadMoney(x.next!, team, year + 1)).toBe(deadIfCut(base.players[id]!.contract, year + 1));
    const up = base.rosters[team]!.active.find((i) => lastYearOf(base.players[i]!.contract!) === year)!;
    expect(checkMove(s, team, { kind: 'cut', player: up }).why).toBe('dealUp');
  });
});

describe('signing a free agent', () => {
  it('costs what the league’s own free agency pays: the market’s price and length', () => {
    const [s0, id] = freed(base, 'WR'), cut = cutsThatFit(s0, team, id).at(0)!, x = checkMove(s0, team, { kind: 'sign', player: id, cut }), s = x.next!;
    const market = marketOf(s0), deal = veteranContract(s0.players[id]!, year, market, s0.seed);
    expect(x.ok).toBe(true);
    expect(x.deal!.apy).toBe(askingOf(s0, team).get(id)!.apy);
    expect(Math.abs(x.deal!.apy - marketValue(s0.players[id]!, year, market))).toBeLessThan(20);
    expect(s.players[id]!.contract).toEqual(deal);
    expect(whereIs(s, id)).toEqual({ teamId: team, list: 'active' });
    expect(whereIs(s, cut)).toBeNull();
    expect(x.room.after).toBe(C.cap - payroll(s, team, year));
    expect(x.room.after).toBeGreaterThanOrEqual(0);
    expect(transactionsOf(leagueOf(s)!.ledger!, year)).toContainEqual(expect.objectContaining({ kind: 'sign', player: id, team, apy: x.deal!.apy }));
    expect(errors(s)).toEqual([]);
  });

  it('a full roster needs a cut; one that doesn’t fit is refused; neither leaves anything changed', () => {
    const [s0, id] = freed(base, 'QB');
    expect(s0.rosters[team]!.active.length).toBe(R.activeMax);
    expect(checkMove(s0, team, { kind: 'sign', player: id })).toMatchObject({ ok: false, why: 'rosterFull', next: null });
    const broke = { ...s0, extra: { ...s0.extra, cap: { dead: { [team]: { [String(year)]: capSpace(s0, team, year) } } } } }, weak = [...s0.rosters[team]!.active].filter((i) => checkMove(broke, team, { kind: 'cut', player: i }).ok).sort((a, b) => overall(s0.players[a]!) - overall(s0.players[b]!))[0]!;
    const x = checkMove(broke, team, { kind: 'sign', player: id, cut: weak });
    expect(x.why).toBe('noRoom');
    expect(x.room.after).toBeLessThan(0);
    expect(cutsThatFit(broke, team, id)).not.toContain(weak);
    for (const c of cutsThatFit(broke, team, id)) expect(checkMove(broke, team, { kind: 'sign', player: id, cut: c }).ok).toBe(true);
  });

  it('over the cap, short at a position by whatever road, only a man worth about the minimum signs, for the minimum', () => {
    const [s0, star] = freed(base, 'QB'), C1 = DEFAULT_CONTRACT_CONFIG;
    // Room for the cuts below and nothing else.
    const broke = { ...s0, extra: { ...s0.extra, cap: { dead: { [team]: { [String(year)]: capSpace(s0, team, year) + 60_000 } } } } }, qbs = at(broke, 'QB');
    expect(checkMove(broke, team, { kind: 'sign', player: star, cut: qbs.at(-1)! }).why).toBe('noRoom');
    // Cover the cuts with a receiver listed at QB, cut two, list him back.
    const wr = at(broke, 'WR').at(-1)!, thin = qbs.slice(2).reduce<FranchiseState>((s, q) => releasePlayer(s, q), broke);
    let s = changePosition(thin, wr, 'QB');
    s = changePosition(checkMove(s, team, { kind: 'cut', player: qbs[1]! }).next!, wr, 'WR');
    expect(at(s, 'QB')).toHaveLength(1);
    // The others there gone too, or not: never the star.
    const others = freeAgents(s).filter((id) => id !== star && s.players[id]!.position === 'QB'), alone = { ...s, players: Object.fromEntries(Object.entries(s.players).filter(([id]) => !others.includes(id))) };
    for (const x of [s, alone]) expect(checkMove(x, team, { kind: 'sign', player: star }).why).toBe('noRoom');
    // One the market has at about the minimum: he signs, over the cap.
    const plain = { ...s, players: { ...s.players, [star]: { ...s.players[star]!, ratings: Object.fromEntries(Object.entries(s.players[star]!.ratings).map(([k, v]) => [k, v * 0.6])) as unknown as typeof s.players[string]['ratings'] } } };
    const x = checkMove(plain, team, { kind: 'sign', player: star });
    expect(x).toMatchObject({ ok: true, deal: { minimum: true, years: 1 } });
    // Nor is it a way to cut a man it would cost room to cut.
    const lb = at(plain, 'LB').at(-1)!, owed = { ...plain, players: { ...plain.players, [lb]: { ...plain.players[lb]!, contract: { ...makeContract(1000, 4, year, { min: 795, bonusShare: 0, guaranteed: 0 }), signingBonus: 20_000, guaranteed: 20_000 } } } };
    expect(checkMove(owed, team, { kind: 'cut', player: lb }).why).toBe('costsRoom');
    expect(checkMove(owed, team, { kind: 'sign', player: star, cut: lb }).why).toBe('costsRoom');
    expect(cutsThatFit(owed, team, star)).not.toContain(lb);
    expect(askingOf(plain, team).get(star)!.hit).toBeLessThanOrEqual(1.25 * minSalary(plain.players[star]!, C1));
  });

  it('not a man you cut since last summer: he can’t be signed round his say', () => {
    const id = spare(base), s = checkMove(base, team, { kind: 'cut', player: id }).next!;
    expect(checkMove(s, team, { kind: 'sign', player: id }).why).toBe('youCut');
    expect(askingOf(s, team).get(id)!.refuses).toBe('youCut');
    expect(checkMove({ ...s, clock: { ...s.clock, year: year + 1 } }, team, { kind: 'sign', player: id }).why).not.toBe('youCut');
  });

  it('a pinned man is the last one offered to go', () => {
    const [s0, id] = freed(base, 'WR'), weak = cutsThatFit(s0, team, id)[0]!, slot = 'RB' as const;
    const pinned = { ...s0, extra: { ...s0.extra, depth: { ...depthDataOf(s0), pins: { [team]: [{ id: weak, slot, index: 0 }] } } } } as FranchiseState;
    expect(pinsOf(pinned, team).map((p) => p.id)).toEqual([weak]);
    expect(cutsThatFit(pinned, team, id).at(-1)).toBe(weak);
  });

  it('told to start, he starts, wherever that is', () => {
    let n = 0;
    for (const pos of ['WR', 'CB', 'OG', 'LB', 'S'] as const) {
      const [s0, id] = freed(base, pos), cut = cutsThatFit(s0, team, id).find((c) => s0.players[c]!.position !== pos)!, x = checkMove(s0, team, { kind: 'sign', player: id, cut, start: true });
      if (!x.ok || !x.starts) continue;
      n++;
      const pkg = (['off_base', 'def_base'] as const).find((p) => (PACKAGES[p].slots as readonly string[]).includes(x.spot!.slot))!;
      expect(starterOf(x.next!, teamChart(x.next!, team), pkg, x.spot!.slot)).toBe(id);
    }
    expect(n).toBeGreaterThan(2);
  });

  it('starts when he is better there, unless you say not to', () => {
    const [s0, id] = freed(base, 'QB'), mine = at(s0, 'QB')[0]!;
    const poor = { ...s0, players: { ...s0.players, [mine]: { ...s0.players[mine]!, ratings: Object.fromEntries(Object.entries(s0.players[mine]!.ratings).map(([k, v]) => [k, v - 25])) as unknown as typeof s0.players[string]['ratings'] } } };
    const cut = cutsThatFit(poor, team, id).find((c) => poor.players[c]!.position !== 'QB')!;
    const x = checkMove(poor, team, { kind: 'sign', player: id, cut }), y = checkMove(poor, team, { kind: 'sign', player: id, cut, start: false });
    expect(x.starts).toBe(true);
    expect(x.impact!.after.passing).toBeGreaterThan(x.impact!.before.passing);
    expect(x.impact!.spots).toContainEqual(expect.objectContaining({ from: mine, to: id }));
    expect(y.starts).toBe(false);
    expect(y.impact!.spots.some((p) => p.to === id)).toBe(false);
  });

  it('not a man with a team, one who chose to leave this summer, or anyone before the draft', () => {
    const [s0, id] = freed(base, 'WR'), cut = cutsThatFit(s0, team, id)[0]!;
    expect(checkMove(s0, team, { kind: 'sign', player: at(s0, 'WR', other)[0]!, cut }).why).toBe('notFree');
    const said = (outcome: 'left' | 'noRoom'): FranchiseState => withStayBook(s0, year, [{ player: id, team, outcome, market: 1, asked: 1, years: 1, points: { years: 0, record: 0, late: 0, job: 0, money: 0, star: 0 } }]);
    expect(checkMove(said('left'), team, { kind: 'sign', player: id, cut }).why).toBe('left');
    expect(checkMove(said('noRoom'), team, { kind: 'sign', player: id, cut }).ok).toBe(true);
    expect(checkMove(over(s0), team, { kind: 'sign', player: id, cut }).why).toBe('seasonOver');
    expect(freeAgents(s0)).toContain(id);
  });
});

describe('your word, when you run the roster yourself (docs/decisions/your_word.md)', () => {
  const vow = (id: string, more: Partial<Vow> = {}): Vow => ({ player: id, team, kind: 'safe', season: year, state: 'open', ...more });
  it('a man you broke a promise to won’t sign with you, and says why; another team’s broken word is not yours', () => {
    const [s0, id] = freed(base, 'WR'), broke = withVows(s0, [vow(id, { state: 'broken', gone: 'cut' })]);
    expect(checkMove(broke, team, { kind: 'sign', player: id })).toMatchObject({ ok: false, why: 'broke' });
    expect(askingOf(broke, team).get(id)!.refuses).toBe('broke');
    expect(askingOf(withVows(s0, [vow(id, { team: other, state: 'broken', gone: 'cut' })]), team).get(id)!.refuses).toBeNull();
  });

  it('what a team is known for moves the price of a man signed by hand, as it does in the summer’s own free agency', () => {
    const [s0, id] = freed(base, 'WR'), them = base.rosters[team]!.active.filter((x) => x !== id).slice(0, 3);
    const known = withVows(s0, them.map((x) => vow(x, { state: 'broken' }))), was = askingOf(s0, team).get(id)!.apy, now = askingOf(known, team).get(id)!.apy;
    // Three broken: 6% more, the most a name adds.
    expect(now / was).toBeGreaterThan(1.05);
    expect(now / was).toBeLessThan(1.07);
    expect(askingOf(known, other).get(id)!.apy).toBe(askingOf(s0, other).get(id)!.apy);
  });

  it('the draft room knows whom you promised before its first pick, as the cut after it does', () => {
    const id = base.rosters[team]!.active.find((x) => lastYearOf(base.players[x]!.contract!) > year)!, s = over(withVows(base, [vow(id, { season: year + 1 })]));
    expect(draftOf(draftRoomOf(s))!.hold).toContain(id);
  });

  it('who goes to make room: a man you promised is put forward last', () => {
    const [s0, id] = freed(base, 'WR'), first = cutsThatFit(s0, team, id)[0]!;
    expect(cutsThatFit(withVows(s0, [vow(first)]), team, id).at(-1)).toBe(first);
  });

  it('cut in the summer all the same, he isn’t signed back by the team that promised him, whoever decides; others may', () => {
    // Short at receiver, with its own receivers free: the one it signs back, unless it had promised him.
    const wrs = at(base, 'WR'), s = { ...base, rosters: { ...base.rosters, [team]: { ...base.rosters[team]!, active: base.rosters[team]!.active.filter((x) => !wrs.includes(x)) } } };
    const back = (f: FranchiseState): string[] => freeAgency(f, [team], undefined, undefined, undefined, undefined, undefined, undefined, undefined, { points: () => 0, refuses: () => false }).rosters[team]!.active, id = back(s).find((x) => wrs.includes(x))!;
    expect(id).toBeDefined();
    expect(back(withVows(s, [vow(id)]))).not.toContain(id);
    expect(back(withVows(s, [vow(id, { team: other })]))).toContain(id);
  });

  it('cutting a man you promised breaks it', () => {
    const id = spare(base), s = checkMove(withVows(base, [vow(id)]), team, { kind: 'cut', player: id }).next!;
    expect(standing(s, vowsOf(s)[0]!)).toMatchObject({ state: 'broken', gone: 'cut' });
  });
});
