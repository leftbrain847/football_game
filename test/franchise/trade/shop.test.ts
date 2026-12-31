/** Shopping your men, calls, and the rules that keep both from being a money machine (src/franchise/trade/{terms,shop,calls}.ts). */
import { describe, expect, it } from 'vitest';
import {
  answerCall, assetKey, DEFAULT_CALL_CONFIG, DEFAULT_DEAL_RULES, DEFAULT_SHOP_CONFIG, DEFAULT_TRADE_CONFIG as C, evaluateTrade, executeTrade, ledgerOf, offerFrom, overall, paidFor, pickAsset, picksOwnedBy, pinPlayer, playerAsset, playerValueTo,
  rememberPaid, shopHim, theirRead, tradeContext, WANTS, weekCall, type Asset, type DealTerms, type FranchiseState, type TradeContext, type TradeSides,
} from '../../../src/franchise';
import { DEFAULT_CONTRACT_CONFIG, payroll, withContracts } from '../../../src/franchise/contracts';
import { readWords } from '../../../src/client/franchise/trade';
import { tradeLeague } from './league';

const S = withContracts(tradeLeague(11)), me = S.league.teams[3]!.id, others = S.league.teams.map((t) => t.id).filter((t) => t !== me);
const terms = (over: Partial<DealTerms> = {}): DealTerms => ({ user: me, rules: DEFAULT_DEAL_RULES, seasonLeft: 1, hurt: {}, games: () => 0, signed: new Set(), drafted: new Map(), draftOpen: false, ...over });
const ctxOf = (s: FranchiseState, over: Partial<DealTerms> = {}): TradeContext => tradeContext(s, C, undefined, { terms: terms(over) });
const ctx = ctxOf(S), plain = tradeContext(S, C);
/** Your men, most wanted first. */
const mine = [...S.rosters[me]!.active].sort((a, b) => playerValueTo(ctx, me, b).value - playerValueTo(ctx, me, a).value);
const deal = (s: FranchiseState, c: TradeContext, t: TradeSides): FranchiseState => rememberPaid(executeTrade(s, t, C), c.terms!, evaluateTrade(c, t));

describe('shopping one of your men', () => {
  it('every offer is a trade that team accepts, of the kind you asked for', () => {
    let seen = 0;
    for (const id of [mine[1]!, mine[6]!, mine[14]!]) for (const want of WANTS) {
      const answers = shopHim(ctx, me, id, want);
      expect(answers.length).toBe(others.length);
      for (const a of answers) {
        if (!a.offer) continue;
        seen++;
        expect(evaluateTrade(ctx, { teamId: a.teamId, otherTeamId: me, gives: a.offer.gives, gets: [playerAsset(id)] }).accept).toBe(true);
        const men = a.offer.gives.filter((x) => x.kind === 'player').length, picks = a.offer.gives.length - men;
        if (want === 'picks') expect(men).toBe(0);
        if (want === 'player') expect([men, picks]).toEqual([1, 0]);
        if (want === 'two') expect([men, picks]).toEqual([2, 0]);
      }
    }
    expect(seen).toBeGreaterThan(60);
  });

  it('a team that passes says why; closed trading says so', () => {
    const buried = mine.at(-1)!;
    for (const a of shopHim(ctx, me, buried)) if (!a.offer) expect(a.why.length).toBeGreaterThan(0);
    const late = { ...S, clock: { ...S.clock, phase: 'regular_season' as const, week: C.window.deadlineWeek + 1 } };
    for (const a of shopHim(ctxOf(late), me, mine[2]!)) { expect(a.offer).toBeNull(); expect(a.why[0]!.code).toBe('window_closed'); }
  });

  it('nobody offers a man his own team would be left short without, or what its cap can’t carry', () => {
    const cap = DEFAULT_CONTRACT_CONFIG.cap;
    for (const id of mine.slice(0, 12)) for (const a of shopHim(ctx, me, id)) if (a.offer) {
      const n = executeTrade(S, { teamId: a.teamId, otherTeamId: me, gives: a.offer.gives, gets: [playerAsset(id)] }, C);
      expect(payroll(n, a.teamId, S.clock.year)).toBeLessThanOrEqual(Math.max(cap, payroll(S, a.teamId, S.clock.year)));
    }
    const them = others[4]!, kickers = S.rosters[them]!.active.filter((id) => S.players[id]!.position === 'K');
    const v = evaluateTrade(ctx, { teamId: them, otherTeamId: me, gives: kickers.map(playerAsset), gets: [playerAsset(mine[0]!)] });
    expect(v.blockers.map((b) => b.code)).toContain('too_thin');
  });
});

describe('what the league knows about a deal', () => {
  const id = mine[1]!, them = others.find((t) => playerValueTo(ctx, t, id).role === 'starter')!;
  const worth = (over: Partial<DealTerms>, s = S): number => evaluateTrade(ctxOf(s, over), { teamId: them, otherTeamId: me, gives: [], gets: [playerAsset(id)] }).incoming[0]!.value;
  const until = (year: number): FranchiseState => ({ ...S, players: { ...S.players, [id]: { ...S.players[id]!, contract: { startYear: S.clock.year, salaries: Array.from({ length: year - S.clock.year + 1 }, () => 5000), signingBonus: 0 } as never } } });

  it('a hurt man is worth less, more so the longer he is out', () => {
    const well = worth({}), short = worth({ hurt: { [id]: 3 } }), long = worth({ hurt: { [id]: 17 } });
    expect(short).toBeLessThan(well);
    expect(long).toBeLessThan(short);
  });

  it('so is one whose deal ends this season, most of all once the season is over', () => {
    const signed = worth({}, until(S.clock.year + 3)), ending = worth({}, until(S.clock.year)), over = worth({ seasonLeft: 0 }, until(S.clock.year));
    expect(ending).toBeLessThan(signed);
    expect(over).toBeLessThan(ending);
    expect(over / signed).toBeCloseTo(DEFAULT_DEAL_RULES.resignShare, 1);
  });

  it('a free agent you just signed is worth little: they could have had him', () => {
    expect(worth({ signed: new Set([id]) })).toBe(DEFAULT_DEAL_RULES.signedMost);
  });

  it('a man you drafted goes for about his pick until he has played', () => {
    const v = (pick: number): number => worth({ drafted: new Map([[id, pick]]) });
    expect(v(120)).toBeLessThan(v(40));
    expect(v(120)).toBeCloseTo(ctx.models.pickValue.slotValue(120, C), 0);
    expect(v(1)).toBe(Math.min(worth({}), v(1)));
  });

  it('a team whose cap can’t take him alone still offers when it sends money back; a pass names the real cause', () => {
    let swapped = 0;
    for (const m of mine.slice(0, 14)) for (const a of shopHim(ctx, me, m, 'player')) {
      const alone = evaluateTrade(ctx, { teamId: a.teamId, otherTeamId: me, gives: [], gets: [playerAsset(m)] }), tight = alone.blockers.some((b) => b.code === 'their_cap');
      if (a.offer && tight) swapped++;
      if (a.offer || alone.valueIn <= 30) continue;
      expect(['no_fit', 'their_cap', 'too_thin', 'star_for_pile']).toContain(a.why[0]!.code);
      // A pass is true: no man it would part with, at a price near his, makes a deal its own verdict takes.
      const D = DEFAULT_SHOP_CONFIG, most = (alone.valueIn - C.antiExploit.minGain) / (1 + C.antiExploit.acceptMargin);
      for (const id of S.rosters[a.teamId]!.active) {
        const price = playerValueTo(ctx, a.teamId, id).value, toMe = playerValueTo(ctx, me, id, { without: [m] }).value;
        if (price > most || price < most * D.minSpend || toMe < price * D.useful || toMe > price * D.volunteer) continue;
        expect(evaluateTrade(ctx, { teamId: a.teamId, otherTeamId: me, gives: [playerAsset(id)], gets: [playerAsset(m)] }).accept, `${a.teamId} ${m} ${id}`).toBe(false);
      }
    }
    expect(swapped).toBeGreaterThan(0);
  });

  it('this year’s picks can’t be traded once its draft has started; next year’s can', () => {
    const c = ctxOf(S, { draftOpen: true });
    for (const a of shopHim(c, me, id, 'picks')) for (const g of a.offer?.gives ?? []) expect(g.kind === 'pick' && g.year).not.toBe(S.clock.year);
    const t = (year: number): string[] => evaluateTrade(c, { teamId: them, otherTeamId: me, gives: [], gets: [pickAsset(year, 1, me)] }).blockers.map((b) => b.code);
    expect(t(S.clock.year)).toContain('draft_open');
    expect(t(S.clock.year + 1)).not.toContain('draft_open');
  });

  it('asking for a starter and the man behind him costs more than each alone: the second would be their starter', () => {
    const team = others[7]!, qbs = S.rosters[team]!.active.filter((x) => S.players[x]!.position === 'QB').sort((a, b) => playerValueTo(ctx, team, b).value - playerValueTo(ctx, team, a).value).slice(0, 2);
    const out = (ids: string[]): number => evaluateTrade(plain, { teamId: team, otherTeamId: me, gives: ids.map(playerAsset), gets: [] }).valueOut;
    expect(out(qbs)).toBeGreaterThan(out([qbs[0]!]) + out([qbs[1]!]) + 1);
  });
});

describe('no money machine', () => {
  /** What the best offer in the league for a man of yours counts him as. */
  const best = (s: FranchiseState, c: TradeContext, id: string): number => Math.max(0, ...WANTS.flatMap((w) => shopHim(c, me, id, w).map((a) => a.offer?.price ?? 0)));
  /** The men a flip gains most on: buried where they sit (so one piece buys them), dear elsewhere. */
  const flips = others.flatMap((team) => S.rosters[team]!.active.filter((id) => playerValueTo(plain, team, id).role !== 'starter').map((id) => ({ id, team, gain: Math.max(...others.filter((o) => o !== team).map((o) => playerValueTo(plain, o, id).value)) - playerValueTo(plain, team, id).value })))
    .sort((a, b) => b.gain - a.gain).slice(0, 25);
  /** The cheapest single piece of yours they'd take for him. */
  const pay = (c: TradeContext, s: FranchiseState, team: string, id: string): TradeSides | null => {
    let out: TradeSides | null = null, cost = Infinity;
    for (const a of [...picksOwnedBy(s, me, C).map((p): Asset => ({ kind: 'pick', ...p })), ...s.rosters[me]!.active.map(playerAsset)]) {
      const t: TradeSides = { teamId: team, otherTeamId: me, gives: [playerAsset(id)], gets: [a] }, v = evaluateTrade(c, t);
      if (v.accept && v.valueIn < cost) { cost = v.valueIn; out = t; }
    }
    return out;
  };

  it('buying the league’s buried men and selling them on never pays: nobody goes above what you gave', () => {
    let tried = 0, wouldHave = 0;
    for (const f of flips) {
      const t = pay(ctx, S, f.team, f.id);
      if (!t) continue;
      tried++;
      const gave = evaluateTrade(ctx, t), n = deal(S, ctx, t), after = ctxOf(n);
      expect(best(n, after, f.id), f.id).toBeLessThan(gave.incoming[0]!.value);
      // Without the league's memory the same flip is a profit: the test would catch the rule going missing.
      if (Math.max(0, ...shopHim(tradeContext(n, C), me, f.id).map((a) => a.offer?.price ?? 0)) > gave.incoming[0]!.value * 1.2) wouldHave++;
    }
    expect(tried).toBeGreaterThan(10);
    expect(wouldHave).toBeGreaterThan(5);
  });

  it('a chain of swaps only shrinks: what you were paid in is remembered too, picks included', () => {
    let s = S, c = ctx, id = mine[3]!, last = Infinity;
    for (let step = 0; step < 6; step++) {
      const a = shopHim(c, me, id, 'player').find((x) => x.offer);
      if (!a) break;
      const t: TradeSides = { teamId: a.teamId, otherTeamId: me, gives: a.offer!.gives, gets: [playerAsset(id)] };
      if (step > 0) expect(a.offer!.price).toBeLessThan(last);
      last = evaluateTrade(c, t).incoming[0]!.value;
      s = deal(s, c, t); c = ctxOf(s);
      id = (a.offer!.gives[0] as { playerId: string }).playerId;
      expect(paidFor(s, c.terms!, playerAsset(id))).toBeLessThanOrEqual(last + 0.1);
    }
    const p = shopHim(ctx, me, mine[2]!, 'picks').find((x) => x.offer)!, t: TradeSides = { teamId: p.teamId, otherTeamId: me, gives: p.offer!.gives, gets: [playerAsset(mine[2]!)] };
    const n = deal(S, ctx, t), nc = ctxOf(n), got = evaluateTrade(ctx, t).incoming[0]!.value;
    for (const o of others) expect(evaluateTrade(nc, { teamId: o, otherTeamId: me, gives: [], gets: o === p.teamId ? [] : p.offer!.gives }).incoming.reduce((x, y) => x + y.value, 0)).toBeLessThanOrEqual(got + 0.5);
  });

  it('the memory goes once he has played for you, and when he or the pick is gone', () => {
    const f = flips.find((x) => pay(ctx, S, x.team, x.id))!, n = deal(S, ctx, pay(ctx, S, f.team, f.id)!), a = playerAsset(f.id);
    expect(paidFor(n, terms(), a)).not.toBeNull();
    expect(paidFor(n, terms({ games: () => DEFAULT_DEAL_RULES.provenGames }), a)).toBeNull();
    const c = ctxOf(n), sold = shopHim(c, me, mine[5]!).find((x) => x.offer)!;
    const back: TradeSides = { teamId: sold.teamId, otherTeamId: me, gives: sold.offer!.gives, gets: [playerAsset(mine[5]!)] };
    expect(ledgerOf(deal(n, c, back)).paid![assetKey(a)]).toBeDefined();
    const gone = { ...n, rosters: { ...n.rosters, [me]: { ...n.rosters[me]!, active: n.rosters[me]!.active.filter((x) => x !== f.id) } } };
    expect(ledgerOf(rememberPaid(gone, terms(), evaluateTrade(c, back))).paid![assetKey(a)]).toBeUndefined();
  });

  it('trades between computer teams read none of this: no terms, the same prices', () => {
    const t: TradeSides = { teamId: others[0]!, otherTeamId: others[1]!, gives: [playerAsset(S.rosters[others[0]!]!.active[20]!)], gets: [playerAsset(S.rosters[others[1]!]!.active[20]!)] };
    const remembered = { ...S, extra: { ...S.extra, trade: { pickOwners: {}, paid: { [assetKey(t.gets[0]!)]: { value: 0, games: 0 } } } } };
    expect(evaluateTrade(tradeContext(remembered, C), t)).toEqual(evaluateTrade(plain, t));
  });
});

describe('the phone', () => {
  const calls = Array.from({ length: 400 }, (_, w) => weekCall(ctx, me, w)).filter((c) => c !== null).slice(0, 40);

  it('rings now and then, with a deal both sides would take', () => {
    expect(calls.length).toBeGreaterThan(10);
    const share = Array.from({ length: 120 }, (_, w) => weekCall(ctx, me, w)).filter(Boolean).length / 120;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThanOrEqual(DEFAULT_CALL_CONFIG.weekly + 0.1);
    for (const c of calls) {
      expect(evaluateTrade(ctx, { teamId: c.offer.teamId, otherTeamId: me, gives: c.offer.gives, gets: [playerAsset(c.playerId)] }).accept).toBe(true);
      expect(evaluateTrade(ctx, { teamId: me, otherTeamId: c.offer.teamId, gives: [playerAsset(c.playerId)], gets: c.offer.gives }).accept).toBe(true);
      // Nothing shopping him wouldn't have got you.
      expect(offerFrom(ctx, me, c.offer.teamId, [playerAsset(c.playerId)]).offer).toEqual(c.offer);
    }
  });

  it('is the same call however often you look, and quiet once answered', () => {
    const week = Number(calls[0]!.key.split('.')[1]);
    expect(weekCall(ctxOf(S), me, week)).toEqual(calls[0]);
    expect(weekCall(ctxOf(answerCall(S, calls[0]!.key)), me, week)).toBeNull();
  });

  it('never asks for a pinned man', () => {
    const c = calls[0]!, week = Number(c.key.split('.')[1]), pos = S.players[c.playerId]!.position;
    const slot = { QB: 'QB', RB: 'RB', WR: 'X', TE: 'TE', OT: 'LT', OG: 'LG', C: 'C', DE: 'LDE', DT: 'NT', LB: 'MIKE', CB: 'CB1', S: 'FS', K: 'K', P: 'P' }[pos];
    const s = pinPlayer(S, me, c.playerId, slot as never, 0);
    expect(weekCall(ctxOf(s), me, week)?.playerId).not.toBe(c.playerId);
  });
});

describe('their rating next to yours', () => {
  it('is his overall plus that team’s misread, the one its price is built on', () => {
    let off = 0;
    for (const team of others.slice(0, 8)) for (const id of mine.slice(0, 20)) {
      const r = theirRead(ctx, team, id);
      expect(r.trueNow).toBe(Math.round(overall(S.players[id]!)));
      expect(Math.abs(r.now - r.trueNow)).toBeLessThanOrEqual(8);
      if (r.now !== r.trueNow) off++;
    }
    expect(off).toBeGreaterThan(20);
  });

  it('says it in one line, and brings up the ceiling only when they have it well wrong', () => {
    expect(readWords({ now: 71, ceiling: 80, trueNow: 76, trueCeiling: 81 })).toBe('They rate him 71. You know he’s 76.');
    expect(readWords({ now: 76, ceiling: 80, trueNow: 76, trueCeiling: 80 }, 'J. Roe')).toBe('They rate J. Roe 76, and that’s what he is.');
    expect(readWords({ now: 70, ceiling: 75, trueNow: 71, trueCeiling: 88 })).toContain('You know it’s 88.');
    expect(readWords({ now: 70, ceiling: 85, trueNow: 71, trueCeiling: 71 })).not.toContain('reach');
  });
});
