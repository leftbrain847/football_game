import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROSTER_CONFIG, DEFAULT_SCOUT_MODEL, DEFAULT_TRADE_CONFIG, releasePlayer, DEFAULT_TRADE_MODELS, evaluateTrade, fitAt, hashNormal, perceive, pickAsset, pickOwner,
  pickValueTo, picksOwnedBy, playerAsset, playerValueAt, playerValueTo, tradeContext, tradeWindow, type FranchiseState, type TradeConfig,
  type TradeModels,
} from '../../../src/franchise';
import { atPosition, signTo, tradeLeague, YEAR } from './league';

const base = tradeLeague();
const teams = base.league.teams.map((t) => t.id);
const NOISELESS: TradeModels = { ...DEFAULT_TRADE_MODELS, scout: { ...DEFAULT_SCOUT_MODEL, read: () => ({ current: 0, potential: 0 }) } };
const withCfg = (over: (c: TradeConfig) => TradeConfig): TradeConfig => over(structuredClone(DEFAULT_TRADE_CONFIG));
const starterAt = (s: FranchiseState, team: string, pos: Parameters<typeof atPosition>[2]): string => {
  const ctx = tradeContext(s);
  return atPosition(s, team, pos).find((id) => playerValueTo(ctx, team, id).role === 'starter')!;
};
const buriedAt = (s: FranchiseState, team: string, pos: Parameters<typeof atPosition>[2]): string => {
  const ctx = tradeContext(s);
  return atPosition(s, team, pos).find((id) => playerValueTo(ctx, team, id).role === 'depth')!;
};

describe('context: strength, modes, window', () => {
  it('splits the league into contenders, middle and rebuilders by strength; the weakest picks first', () => {
    const ctx = tradeContext(base);
    const counts = { contender: 0, middle: 0, rebuilding: 0 };
    for (const t of teams) counts[ctx.modes[t]!]++;
    expect(counts.contender).toBe(Math.round(teams.length * 0.3));
    expect(counts.rebuilding).toBe(Math.round(teams.length * 0.3));
    const weakest = teams.find((t) => ctx.draftSlot[t] === 1)!;
    expect(ctx.modes[weakest]).toBe('rebuilding');
    for (const t of teams) expect(ctx.strength[weakest]!).toBeLessThanOrEqual(ctx.strength[t]!);
  });

  it('trades are open in the preseason, closed after the deadline and in the postseason', () => {
    expect(tradeWindow(base).open).toBe(true);
    const at = (phase: FranchiseState['clock']['phase'], week: number): boolean => tradeWindow({ ...base, clock: { year: YEAR, phase, week } }).open;
    expect(at('regular_season', DEFAULT_TRADE_CONFIG.window.deadlineWeek)).toBe(true);
    expect(at('regular_season', DEFAULT_TRADE_CONFIG.window.deadlineWeek + 1)).toBe(false);
    expect(at('postseason', 1)).toBe(false);
    expect(at('offseason', 0)).toBe(true);
  });
});

describe('player value to a team', () => {
  it('is deterministic: the same state gives the same numbers and reasons', () => {
    const id = base.rosters[teams[3]!]!.active[0]!;
    expect(playerValueTo(tradeContext(base), teams[5]!, id)).toEqual(playerValueTo(tradeContext(structuredClone(base)), teams[5]!, id));
  });

  it('every valuation explains itself in plain words', () => {
    const ctx = tradeContext(base);
    for (const id of base.rosters[teams[0]!]!.active) {
      const v = playerValueTo(ctx, teams[1]!, id);
      expect(v.reasons.length).toBeGreaterThan(0);
      for (const r of v.reasons) expect(r.text).toMatch(/^[A-Z].*\.$/);
    }
  });

  it('a starter is worth far more than a backup, a backup more than a buried player', () => {
    const ctx = tradeContext(base), t = teams[10]!;
    const vals = atPosition(base, t, 'CB').map((id) => playerValueTo(ctx, t, id));
    const by = (r: string): number => Math.min(...vals.filter((v) => v.role === r).map((v) => v.value));
    const max = (r: string): number => Math.max(...vals.filter((v) => v.role === r).map((v) => v.value));
    const mean = (r: string): number => { const xs = vals.filter((v) => v.role === r).map((v) => v.value); return xs.reduce((a, b) => a + b, 0) / xs.length; };
    expect(by('starter')).toBeGreaterThan(max('backup'));
    expect(by('backup')).toBeGreaterThan(max('depth'));
    expect(mean('starter')).toBeGreaterThan(mean('backup') * 2.5);
  });

  it('positions matter: a QB is worth more than a punter of the same standing', () => {
    const ctx = tradeContext(base, DEFAULT_TRADE_CONFIG, NOISELESS), t = teams[10]!;
    expect(playerValueTo(ctx, t, starterAt(base, t, 'QB')).value).toBeGreaterThan(playerValueTo(ctx, t, starterAt(base, t, 'P')).value * 3);
  });

  it('a team values a player by where he would sit on ITS depth chart (scarcity)', () => {
    // Give one team three extra elite corners: a good corner from elsewhere is a backup there, a starter on a thin team.
    let s = base;
    for (let i = 0; i < 3; i++) s = signTo(s, teams[2]!, 'CB', { ratings: { coverage: 99, speed: 99, acceleration: 99, agility: 99, awareness: 95 } }).state;
    const thin = teams[20]!;
    s = { ...s, rosters: { ...s.rosters, [thin]: { ...s.rosters[thin]!, active: s.rosters[thin]!.active.filter((id) => s.players[id]!.position !== 'CB') } } };
    const target = starterAt(s, teams[9]!, 'CB'), ctx = tradeContext(s, DEFAULT_TRADE_CONFIG, NOISELESS);
    const deep = playerValueTo(ctx, teams[2]!, target), needy = playerValueTo(ctx, thin, target);
    expect(deep.role).not.toBe('starter');
    expect(needy.role).toBe('starter');
    expect(needy.reasons.some((r) => r.code === 'need')).toBe(true);
    expect(needy.value).toBeGreaterThan(deep.value * 3);
  });

  it('contenders pay for old starters now; rebuilders discount them', () => {
    let s = base;
    const res = signTo(s, teams[0]!, 'WR', { birthYear: YEAR - 33, ratings: { speed: 95, hands: 95, routeRunning: 95 } });
    s = res.state;
    const contend = tradeContext(s, DEFAULT_TRADE_CONFIG, NOISELESS, { modes: { [teams[12]!]: 'contender', [teams[13]!]: 'rebuilding' } });
    const c = playerValueTo(contend, teams[12]!, res.id), r = playerValueTo(contend, teams[13]!, res.id);
    expect(c.value).toBeGreaterThan(r.value * 1.5);
    expect(r.reasons.some((x) => x.code === 'age')).toBe(true);
  });

  it('rebuilders count a young player\'s growth more', () => {
    const res = signTo(base, teams[0]!, 'LB', { birthYear: YEAR - 21, potential: 95 });
    const ctx = tradeContext(res.state, DEFAULT_TRADE_CONFIG, NOISELESS, { modes: { [teams[12]!]: 'contender', [teams[13]!]: 'rebuilding' } });
    expect(perceive(ctx, teams[13]!, res.id).effective).toBeGreaterThan(perceive(ctx, teams[12]!, res.id).effective);
  });

  it('scheme fit: a power-run team values a back more than a spread team', () => {
    const cfg = withCfg((c) => c);
    const fixed = (scheme: Record<string, string>): TradeModels => ({ ...NOISELESS, fit: { ...NOISELESS.fit, schemeOf: (_s, t) => scheme[t] ?? 'balanced' } });
    // Two teams where he'd start, so only the scheme differs (which teams those are depends on the generated league).
    const id = starterAt(base, teams[0]!, 'RB'), ctx0 = tradeContext(base, cfg, NOISELESS);
    const [a, b] = teams.slice(1).filter((t) => playerValueTo(ctx0, t, id).role === 'starter') as [string, string];
    const ctx = tradeContext(base, cfg, fixed({ [a]: 'power', [b]: 'spread' }), { modes: { [a]: 'middle', [b]: 'middle' } });
    const va = playerValueTo(ctx, a, id), vb = playerValueTo(ctx, b, id);
    expect(va.value).toBeGreaterThan(vb.value);
    expect(va.reasons.some((r) => r.code === 'scheme_fit')).toBe(true);
    expect(vb.reasons.some((r) => r.code === 'scheme_misfit')).toBe(true);
  });

  it('contract stub: a contract model can scale value and say why', () => {
    const models: TradeModels = { ...NOISELESS, contract: { factor: () => ({ factor: 0.5, reason: 'His deal is expensive.' }) } };
    const id = starterAt(base, teams[0]!, 'WR');
    const a = playerValueTo(tradeContext(base, DEFAULT_TRADE_CONFIG, NOISELESS), teams[4]!, id), b = playerValueTo(tradeContext(base, DEFAULT_TRADE_CONFIG, models), teams[4]!, id);
    expect(b.value).toBeCloseTo(a.value / 2, 0);
    expect(b.reasons.some((r) => r.code === 'contract')).toBe(true);
  });
});

describe('scouting noise: where undervalued players come from', () => {
  it('noise is team-specific, fixed per player, roughly normal and bounded', () => {
    const xs = Array.from({ length: 2000 }, (_, i) => hashNormal(7, 'x', i));
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length, sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
    expect(Math.abs(mean)).toBeLessThan(0.08);
    expect(sd).toBeGreaterThan(0.9); expect(sd).toBeLessThan(1.1);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(3.47);
    const p = base.players[base.rosters[teams[0]!]!.active[0]!]!;
    const r1 = DEFAULT_SCOUT_MODEL.read(base, teams[1]!, p, false, DEFAULT_TRADE_CONFIG), r2 = DEFAULT_SCOUT_MODEL.read(base, teams[2]!, p, false, DEFAULT_TRADE_CONFIG);
    expect(r1).toEqual(DEFAULT_SCOUT_MODEL.read(base, teams[1]!, p, false, DEFAULT_TRADE_CONFIG));
    expect(r1).not.toEqual(r2);
  });

  it('teams know their own players better than outsiders do', () => {
    let own = 0, out = 0;
    for (const id of base.rosters[teams[0]!]!.active) {
      const p = base.players[id]!;
      own += Math.abs(DEFAULT_SCOUT_MODEL.read(base, teams[0]!, p, true, DEFAULT_TRADE_CONFIG).potential);
      out += Math.abs(DEFAULT_SCOUT_MODEL.read(base, teams[0]!, p, false, DEFAULT_TRADE_CONFIG).potential);
    }
    expect(own).toBeLessThan(out * 0.6);
  });

  it('owners misjudge some of their own young players: some are worth clearly more than their team thinks', () => {
    const ctx = tradeContext(base), truth = tradeContext(base, DEFAULT_TRADE_CONFIG, NOISELESS);
    let under = 0;
    for (const t of teams) for (const id of base.rosters[t]!.active) {
      const mine = playerValueTo(ctx, t, id).value, real = playerValueTo(truth, t, id).value;
      if (real > 20 && mine < real * 0.85) under++;
    }
    expect(under).toBeGreaterThan(10);
  });

  it('buyer\'s caution: an outside team believes only part of the ceiling its scouts see', () => {
    const res = signTo(base, teams[0]!, 'S', { birthYear: YEAR - 21, potential: 97 });
    const trusting = withCfg((c) => ({ ...c, scout: { ...c.scout, outsidePotentialTrust: 1 } }));
    const a = perceive(tradeContext(res.state, DEFAULT_TRADE_CONFIG, NOISELESS), teams[4]!, res.id), b = perceive(tradeContext(res.state, trusting, NOISELESS), teams[4]!, res.id);
    expect(a.potential).toBeLessThan(b.potential);
  });
});

describe('pick value', () => {
  const ctx = tradeContext(base), t = teams[15]!;
  it('falls by round and by slot; the weakest team\'s pick is worth the most', () => {
    const weak = teams.find((x) => ctx.draftSlot[x] === 1)!, strong = teams.find((x) => ctx.draftSlot[x] === teams.length)!;
    for (let r = 1; r < 7; r++) expect(pickValueTo(ctx, t, { year: YEAR, round: r, originalTeamId: weak }).value).toBeGreaterThan(pickValueTo(ctx, t, { year: YEAR, round: r + 1, originalTeamId: weak }).value);
    expect(pickValueTo(ctx, t, { year: YEAR, round: 1, originalTeamId: weak }).value).toBeGreaterThan(pickValueTo(ctx, t, { year: YEAR, round: 1, originalTeamId: strong }).value * 2);
    expect(pickValueTo(ctx, t, { year: YEAR, round: 7, originalTeamId: strong }).value).toBeGreaterThan(0);
  });

  it('future picks are discounted, and lean to the middle of the round', () => {
    const weak = teams.find((x) => ctx.draftSlot[x] === 1)!;
    const now = pickValueTo(ctx, t, { year: YEAR, round: 1, originalTeamId: weak }), next = pickValueTo(ctx, t, { year: YEAR + 1, round: 1, originalTeamId: weak });
    expect(next.value).toBeLessThan(now.value);
    expect(next.projectedOverall).toBeGreaterThan(now.projectedOverall);
    expect(next.reasons.some((r) => r.code === 'pick_future')).toBe(true);
  });

  it('rebuilders prize picks more than contenders', () => {
    const c = tradeContext(base, DEFAULT_TRADE_CONFIG, DEFAULT_TRADE_MODELS, { modes: { [teams[3]!]: 'contender', [teams[4]!]: 'rebuilding' } });
    const p = { year: YEAR, round: 2, originalTeamId: teams[9]! };
    expect(pickValueTo(c, teams[4]!, p).value).toBeGreaterThan(pickValueTo(c, teams[3]!, p).value * 1.3);
  });

  it('a team owns its own picks for this draft and the next ones; ownership follows the ledger', () => {
    const own = picksOwnedBy(base, teams[0]!, DEFAULT_TRADE_CONFIG);
    expect(own).toHaveLength(DEFAULT_TRADE_CONFIG.picks.rounds * (DEFAULT_TRADE_CONFIG.picks.futureYears + 1));
    const moved = { ...base, extra: { trade: { pickOwners: { [`${YEAR}-r1-${teams[0]}`]: teams[1]! } } } };
    expect(pickOwner(moved, { year: YEAR, round: 1, originalTeamId: teams[0]! })).toBe(teams[1]);
    expect(picksOwnedBy(moved, teams[1]!, DEFAULT_TRADE_CONFIG)).toHaveLength(own.length + 1);
    const later = { ...base, clock: { year: YEAR, phase: 'free_agency' as const, week: 0 } };
    expect(picksOwnedBy(later, teams[0]!, DEFAULT_TRADE_CONFIG)[0]!.year).toBe(YEAR + 1);
  });
});

describe('verdicts: fair trades go through', () => {
  it('a clear overpay is accepted; the verdict explains itself', () => {
    const ai = teams[20]!, user = teams[0]!, target = buriedAt(base, ai, 'LB');
    const v = evaluateTrade(tradeContext(base), { teamId: ai, otherTeamId: user, gives: [playerAsset(target)], gets: [pickAsset(YEAR, 2, user)] });
    expect(v.decision).toBe('accept');
    expect(v.interest).toBe(1);
    expect(v.gap).toBe(0);
    expect(v.reasons.some((r) => r.code === 'accept')).toBe(true);
  });

  it('a short offer is a counter, with a hint in pick terms', () => {
    const ai = teams[20]!, user = teams[0]!, target = starterAt(base, ai, 'S');
    const v = evaluateTrade(tradeContext(base), { teamId: ai, otherTeamId: user, gives: [playerAsset(target)], gets: [pickAsset(YEAR, 2, user), pickAsset(YEAR, 3, user)] });
    expect(v.accept).toBe(false);
    expect(v.gap).toBeGreaterThan(0);
    expect(v.interest).toBeGreaterThan(0); expect(v.interest).toBeLessThan(1);
    expect(v.reasons.at(-1)!.text).toMatch(/pick|bigger/);
  });

  it('J\'s fantasy: a fast, strong end buried on their depth chart costs a 4th-round pick, and is a starting back once he learns it', () => {
    // The team deepest at end, so a sixth end is buried there.
    const ai = teams.filter((t) => t !== teams[0]).sort((a, b) => atPosition(base, b, 'DE').length - atPosition(base, a, 'DE').length)[0]!, user = teams[0]!;
    const truck = signTo(base, ai, 'DE', {
      heightIn: 73, weightLb: 238, birthYear: YEAR - 26, potential: 50,
      ratings: { speed: 93, acceleration: 92, agility: 88, strength: 92, elusiveness: 90, ballSecurity: 86, hands: 66, passRush: 35, blockShedding: 30, tackling: 40, awareness: 45 },
    });
    const s = truck.state, ctx = tradeContext(s);
    const p = s.players[truck.id]!;
    expect(fitAt(p, 'RB', { reps: { RB: 600 } }).overall).toBeGreaterThan(fitAt(p, 'DE').overall + 10);
    const theirs = playerValueTo(ctx, ai, truck.id);
    expect(theirs.position).toBe('DE');
    expect(theirs.role).not.toBe('starter');
    const mine = playerValueAt(ctx, user, truck.id, 'RB', {}, true);
    expect(mine.reasons[0]!.text).toMatch(/moved to running back/);
    expect(mine.value).toBeGreaterThan(theirs.value * 10);
    const v = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [playerAsset(truck.id)], gets: [pickAsset(YEAR, 4, user)] });
    expect(v.decision).toBe('accept');
  });
});

describe('exploit attempts the AI refuses', () => {
  const ai = teams[20]!, user = teams[0]!;
  const star = [...base.rosters[ai]!.active].sort((a, b) => playerValueTo(tradeContext(base), ai, b).value - playerValueTo(tradeContext(base), ai, a).value)[0]!;
  // Junk: buried on their chart and worth less to them than the roster spot he'd take.
  const junk = (n: number): string[] => base.rosters[user]!.active.filter((id) => {
    const v = playerValueTo(tradeContext(base), ai, id);
    return v.role === 'depth' && v.value < DEFAULT_TRADE_CONFIG.antiExploit.rosterSpotCost;
  }).slice(0, n);

  it('junk alone has negative value: a buried player for nothing is refused (he costs a roster spot)', () => {
    const v = evaluateTrade(tradeContext(base), { teamId: ai, otherTeamId: user, gives: [], gets: [playerAsset(junk(1)[0]!)] });
    expect(v.valueIn).toBeLessThan(0);
    expect(v.accept).toBe(false);
    expect(v.reasons.some((r) => r.code === 'roster_spots')).toBe(true);
  });

  it('10-for-1: too many pieces is refused outright', () => {
    const v = evaluateTrade(tradeContext(base), { teamId: ai, otherTeamId: user, gives: [playerAsset(star)], gets: junk(10).map(playerAsset) });
    expect(junk(10)).toHaveLength(10);
    expect(v.decision).toBe('decline');
    expect(v.blockers.some((b) => b.code === 'too_many')).toBe(true);
  });

  it('5-for-1 of backups for a star: diminishing returns and the star rule say no', () => {
    const ctx = tradeContext(base);
    const backups = base.rosters[user]!.active.filter((id) => playerValueTo(ctx, user, id).role === 'backup').slice(0, 5);
    const v = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [playerAsset(star)], gets: backups.map(playerAsset) });
    expect(v.decision).toBe('decline');
    expect(v.blockers.some((b) => b.code === 'star_for_pile')).toBe(true);
    expect(v.incoming.map((a) => a.counted)).toEqual([0, 1, 2, 3, 4].map((i) => DEFAULT_TRADE_CONFIG.antiExploit.quantityDecay ** i));
  });

  it('diminishing returns: five equal pieces count for little more than two', () => {
    const w = [0, 1, 2, 3, 4].reduce((s, i) => s + DEFAULT_TRADE_CONFIG.antiExploit.quantityDecay ** i, 0);
    expect(w).toBeLessThan(2.3);
    const ctx = tradeContext(base), picks = [pickAsset(YEAR, 3, user), pickAsset(YEAR, 4, user), pickAsset(YEAR + 1, 3, user), pickAsset(YEAR + 1, 4, user), pickAsset(YEAR + 2, 3, user)];
    const v = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [], gets: picks });
    const raw = v.incoming.reduce((s, a) => s + a.value, 0);
    expect(v.valueIn).toBeLessThan(raw * 0.75);
    expect(v.reasons.some((r) => r.code === 'quantity')).toBe(true);
  });

  it('a pile of mid-round picks never buys a star', () => {
    const ctx = tradeContext(base);
    const picks = [pickAsset(YEAR, 2, user), pickAsset(YEAR, 3, user), pickAsset(YEAR + 1, 2, user), pickAsset(YEAR + 1, 3, user), pickAsset(YEAR + 2, 2, user)];
    const v = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [playerAsset(star)], gets: picks });
    expect(v.accept).toBe(false);
  });

  it('sweetening with junk never helps: adding buried players to an offer never raises what they count', () => {
    const ctx = tradeContext(base), target = starterAt(base, ai, 'S');
    const offer = [pickAsset(YEAR, 2, user)];
    let prev = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [playerAsset(target)], gets: offer }).valueIn;
    for (const j of junk(4)) {
      offer.push(playerAsset(j));
      const now = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [playerAsset(target)], gets: offer }).valueIn;
      expect(now).toBeLessThanOrEqual(prev);
      prev = now;
    }
  });

  it('a full roster makes extra bodies costlier (they must cut a real player)', () => {
    let s = base;
    for (const id of base.rosters[ai]!.active.filter((x) => playerValueTo(tradeContext(base), ai, x).role === 'depth').slice(0, 3)) s = releasePlayer(s, id);
    expect(base.rosters[ai]!.active).toHaveLength(DEFAULT_ROSTER_CONFIG.activeMax);
    const j = junk(2).map(playerAsset);
    const roomy = evaluateTrade(tradeContext(s), { teamId: ai, otherTeamId: user, gives: [], gets: j });
    const full = evaluateTrade(tradeContext(base), { teamId: ai, otherTeamId: user, gives: [], gets: j });
    expect(full.valueIn).toBeLessThan(roomy.valueIn - 2 * DEFAULT_TRADE_CONFIG.antiExploit.overLimitCost + 1);
  });

  it('after the deadline nothing goes through, however good the offer', () => {
    const late = { ...base, clock: { year: YEAR, phase: 'regular_season' as const, week: DEFAULT_TRADE_CONFIG.window.deadlineWeek + 1 } };
    const v = evaluateTrade(tradeContext(late), { teamId: ai, otherTeamId: user, gives: [playerAsset(buriedAt(base, ai, 'LB'))], gets: [pickAsset(YEAR, 1, user)] });
    expect(v.decision).toBe('decline');
    expect(v.blockers[0]!.code).toBe('window_closed');
  });

  it('you can only trade what you own: their player, your pick, no duplicates', () => {
    const ctx = tradeContext(base), other = teams[7]!;
    const v1 = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [playerAsset(starterAt(base, other, 'RB'))], gets: [pickAsset(YEAR, 1, user)] });
    expect(v1.blockers.some((b) => b.code === 'not_owned')).toBe(true);
    const v2 = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [], gets: [pickAsset(YEAR, 1, other)] });
    expect(v2.blockers.some((b) => b.code === 'not_owned')).toBe(true);
    const v3 = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [], gets: [pickAsset(YEAR, 1, user), pickAsset(YEAR, 1, user)] });
    expect(v3.blockers.some((b) => b.code === 'duplicate')).toBe(true);
    const v4 = evaluateTrade(ctx, { teamId: ai, otherTeamId: user, gives: [], gets: [pickAsset(YEAR + 9, 1, user)] });
    expect(v4.blockers.some((b) => b.code === 'not_owned')).toBe(true);
  });

  it('noise can\'t be farmed: the most any team will pay for your scrub stays near what he is', () => {
    const ctx = tradeContext(base), truth = tradeContext(base, DEFAULT_TRADE_CONFIG, NOISELESS);
    for (const id of junk(5)) {
      const best = Math.max(...teams.filter((t) => t !== user).map((t) => playerValueTo(ctx, t, id).value));
      const real = Math.max(...teams.filter((t) => t !== user).map((t) => playerValueTo(truth, t, id).value));
      expect(best).toBeLessThan(Math.max(real * 2.5, DEFAULT_TRADE_CONFIG.antiExploit.rosterSpotCost * 2));
    }
  });
});
