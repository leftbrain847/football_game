/** A man has a say when his deal ends (src/league/mind/stay.ts): his facts, his price, what you can know of it before and read after. */
import { describe, expect, it } from 'vitest';
import { generateFranchise, overall, withCareer } from '../../../src/franchise';
import { DEFAULT_CONTRACT_CONFIG as C, apyOf, capHit, lastYearOf, marketOf, payroll } from '../../../src/franchise/contracts';
import { DEFAULT_LEAGUE_SIM_CONFIG, newSeason, freeAgency, newWorld, offseason } from '../../../src/league';
import { DEFAULT_STAY_CONFIG, STAY_REASONS, answersOf, stayAsk, stayBookOf, stayFacts, stayPoints, stayRange, yearsHere, type StayFacts } from '../../../src/league/mind/stay';
import { configOfSnapshot, snapshotOf } from '../../../src/league/store/season_log';
import { transactionsOf } from '../../../src/league/transactions';
import { SMALL, smallFranchise } from '../fixtures';

const ON = { ...DEFAULT_STAY_CONFIG, enabled: true };
const even: StayFacts = { years: DEFAULT_STAY_CONFIG.usualYears, atLeast: false, won: 8, lost: 8, tied: 1, starts: true, wouldStart: true, age: 26, pct: 0.6 };
const usual = { loyalty: 55, ambition: DEFAULT_STAY_CONFIG.middle };

describe('what he weighs', () => {
  it('nothing to weigh: he takes the market price', () => {
    const a = stayAsk(even, usual);
    expect(a.total).toBeCloseTo(0, 9);
    expect(a.leaves).toBe(false);
  });

  it('each fact moves only its own reason, the way its name says', () => {
    const diff = (f: Partial<StayFacts>, mind = usual) => { const a = stayPoints(even, mind), b = stayPoints({ ...even, ...f }, mind); return Object.fromEntries(STAY_REASONS.filter((r) => Math.abs(a[r] - b[r]) > 1e-9).map((r) => [r, Math.sign(b[r] - a[r])])); };
    expect(diff({ years: 7 })).toEqual({ years: -1 });
    expect(diff({ years: 1 })).toEqual({ years: 1 });
    // The league's memory ran out: he is taken for a man with the usual ties, not a newcomer.
    expect(diff({ years: 1, atLeast: true })).toEqual({});
    expect(diff({ won: 13, lost: 4, tied: 0 })).toEqual({ record: -1 });
    expect(diff({ won: 4, lost: 13, tied: 0 })).toEqual({ record: 1 });
    expect(diff({ won: 4, lost: 13, tied: 0, age: 33 })).toEqual({ record: 1, late: 1 });
    expect(diff({ starts: false })).toEqual({ job: 1 });
    expect(diff({ wouldStart: false })).toEqual({ job: -1 });
    expect(diff({ pct: 1 })).toEqual({ star: 1 });
  });

  it('loyalty scales his years here and nothing else; ambition scales the rest', () => {
    const f = { ...even, years: 7, won: 3, lost: 14, tied: 0, starts: false };
    const lo = stayPoints(f, { loyalty: 20, ambition: 60 }), hi = stayPoints(f, { loyalty: 90, ambition: 60 });
    expect(STAY_REASONS.filter((r) => lo[r] !== hi[r])).toEqual(['years']);
    expect(hi.years).toBeLessThan(lo.years);
    const calm = stayPoints(f, { loyalty: 20, ambition: 10 });
    expect(STAY_REASONS.filter((r) => lo[r] !== calm[r])).toEqual(['record', 'job', 'money']);
  });

  it('the shares add up to the ask, held to the most he takes off, and past the most a team pays he leaves', () => {
    const cheap = stayAsk({ ...even, years: 9, won: 17, lost: 0, tied: 0, age: 34 }, { loyalty: 100, ambition: 100 });
    expect(cheap.total).toBe(-DEFAULT_STAY_CONFIG.mostOff);
    const gone = stayAsk({ ...even, won: 2, lost: 15, tied: 0, starts: false }, { loyalty: 40, ambition: 90 });
    expect(gone.leaves).toBe(true);
    expect(gone.total).toBeCloseTo(STAY_REASONS.reduce((a, r) => a + gone.points[r], 0), 9);
  });
});

describe('what you can know before', () => {
  const f = { ...even, years: 3, won: 4, lost: 13, tied: 0, starts: false };
  it('knowing nothing of him gives a range that holds every man; knowing him exactly gives his ask', () => {
    const wide = stayRange(f);
    for (const loyalty of [0, 30, 77, 100]) for (const ambition of [0, 45, 100]) {
      const a = stayAsk(f, { loyalty, ambition });
      expect(a.total).toBeGreaterThanOrEqual(wide.total.lo - 1e-9);
      // One who would need more than any team pays leaves: no price to quote.
      if (!a.leaves) expect(a.total).toBeLessThanOrEqual(wide.total.hi + 1e-9);
      const exact = stayRange(f, { loyalty: { lo: loyalty, hi: loyalty }, ambition: { lo: ambition, hi: ambition } });
      expect(exact.total).toEqual({ lo: a.total, hi: a.total });
      expect(exact.leaves).toBe(a.leaves ? 'yes' : 'no');
    }
    expect(wide.leaves).toBe('maybe');
  });
});

describe('how long he has been here', () => {
  const chart = (t: string, ids: string[]) => ({ [t]: { QB: ids } });
  const row = (kind: number, id: string, team: string, from = ''): [number, number, string, string, string, number, number, number, number] => [0, kind, id, team, from, 0, 0, 0, 0];
  const career = (seasons: number, teams: string[], last = 2032) => ({ gp: 1, seasons, first: 0, last, line: {}, teams });
  const DRAFT = 0, SIGN = 1, EXPIRE = 4, TRADE = 5;
  const ledger = {
    tx: [
      { year: 2030, rows: [row(TRADE, 'traded', 'a', 'b'), row(DRAFT, 'rookie', 'a')] },
      { year: 2031, rows: [row(EXPIRE, 'back', '', 'a'), row(SIGN, 'back', 'a')] },
      { year: 2032, rows: [row(SIGN, 'new', 'a')] },
    ],
    depth: [{ year: 2030, charts: { ...chart('b', ['swap']) }, out: [] }, { year: 2031, charts: { ...chart('b', ['swap']) }, out: [] }, { year: 2032, charts: { ...chart('a', ['swap', 'old', 'lifer']) }, out: [] }],
  };
  const y = yearsHere({ ledger, season: 2032, careers: { lifer: career(9, ['a']), playing: career(9, ['a'], 2031), old: career(9, ['b', 'a']) } });
  it('from the year he joined, by whatever way', () => {
    expect(y('traded', 'a')).toEqual({ years: 3, atLeast: false });
    expect(y('rookie', 'a')).toEqual({ years: 3, atLeast: false });
    expect(y('new', 'a')).toEqual({ years: 1, atLeast: false });
  });
  it('a trade the person made is read off the depth charts, and coming back the same summer is not leaving', () => {
    expect(y('swap', 'a')).toEqual({ years: 1, atLeast: false });
    expect(y('back', 'a')).toEqual({ years: 3, atLeast: true });
  });
  it('a trade the person made is in his career, so it counts even for a man no chart lists', () => {
    const franchise = withCareer(smallFranchise(), { games: [], follow: [], players: { mine: { l: [], sn: {}, m: [{ k: 'traded', y: 2031, from: 'b', to: 'a', for: [] }] } } });
    expect(yearsHere({ ledger, season: 2032, franchise })('mine', 'a')).toEqual({ years: 2, atLeast: false });
  });
  it('past what the league keeps: his whole career if it was all here, else at least that long', () => {
    expect(y('lifer', 'a')).toEqual({ years: 9, atLeast: false });
    // His career has not taken in the season being played yet: it counts as well.
    expect(y('playing', 'a')).toEqual({ years: 10, atLeast: false });
    expect(y('old', 'a')).toEqual({ years: 3, atLeast: true });
  });
});

describe('a summer with it on', () => {
  const w = newWorld(generateFranchise(2031)), cfg = { ...DEFAULT_LEAGUE_SIM_CONFIG, stay: ON };
  const season = newSeason(w.franchise, cfg);
  // Records to weigh: half the league lost most of its games, half won most of them.
  w.franchise.league.teams.forEach((t, i) => { const r = season.records[t.id]!; r.w = i % 2 ? 13 : 4; r.l = 17 - r.w; });
  const year = season.year + 1, o = offseason(w, season, cfg), f = o.world.franchise, tx = transactionsOf(o.world.ledger!, year);
  const all = f.league.teams.flatMap((t) => answersOf(f, t.id));

  it('off when stated, the save holds nothing of it; saying nothing means on', () => {
    const off = offseason(w, season, { ...DEFAULT_LEAGUE_SIM_CONFIG, stay: { ...ON, enabled: false } });
    expect(stayBookOf(off.world.franchise)).toBeNull();
    expect(off.world.franchise.extra?.['stay']).toBeUndefined();
    // On as shipped: a league that says nothing of it is one where men have a say.
    expect(JSON.stringify(offseason(w, season).world)).toBe(JSON.stringify(o.world));
  });

  it('every man who stayed signed for what he asked, and the reasons on record are his own', () => {
    expect(stayBookOf(f)!.year).toBe(year);
    const signed = all.filter((a) => a.outcome === 'signed'), re = tx.filter((t) => t.kind === 'resign');
    expect(new Set(signed.map((a) => a.player))).toEqual(new Set(re.map((t) => t.player)));
    expect(signed.length).toBeGreaterThan(50);
    for (const a of signed) {
      const t = re.find((x) => x.player === a.player)!;
      // A deal is paid in steps of five thousand and never under the minimum, so its average is the ask within a few percent.
      expect(Math.abs(t.apy! / a.asked - 1), a.player).toBeLessThan(0.04);
    }
    const facts = stayFacts({ franchise: w.franchise, careers: w.careers, ledger: w.ledger, season: season.year, records: season.records, starters: cfg.trades.starters }, year);
    const one = signed[0]!, m = facts(w.franchise.players[one.player]!, one.team, marketOf(w.franchise));
    // A new league: nobody's years before it are known, so nobody is called a newcomer.
    expect([m.years, m.atLeast]).toEqual([1, true]);
  });

  it('a man who chose to leave is not back with that team this summer', () => {
    const left = all.filter((a) => a.outcome === 'left');
    expect(left.length).toBeGreaterThan(0);
    for (const a of left) {
      expect(STAY_REASONS.reduce((s, r) => s + a.points[r], 0)).toBeGreaterThan(ON.leaveAt - 0.4);
      expect(tx.some((t) => (t.kind === 'sign' || t.kind === 'resign') && t.player === a.player && t.team === a.team), a.player).toBe(false);
    }
  });

  it('reads who starts off the chart the season ended with, your staff’s changes included', () => {
    const facts = stayFacts({ franchise: w.franchise, season: season.year, records: season.records, starters: cfg.trades.starters }, year), m = marketOf(w.franchise);
    const a = all.find((x) => { const g = facts(w.franchise.players[x.player]!, x.team, m); return x.points.job === 0 && g.starts && g.wouldStart && w.franchise.players[x.player]!.position === 'QB'; })!;
    const chart = w.franchise.depthCharts[a.team]!, benched = { ...chart, slots: { ...chart.slots, QB: [...chart.slots.QB.filter((id) => id !== a.player), a.player] } };
    const after = offseason(w, { ...season, charts: { [a.team]: benched } }, cfg).world.franchise;
    expect(answersOf(after, a.team).find((x) => x.player === a.player)!.points.job).toBeGreaterThan(0);
  });

  it('rosters are as full as without it: a team has a turn to fill the place of each man who left', () => {
    const off = offseason(w, season, { ...cfg, stay: { ...ON, enabled: false } }).world.franchise, size = (x: typeof f): number => Object.values(x.rosters).reduce((a, r) => a + r.active.length, 0);
    const left = all.filter((a) => a.outcome === 'left').length;
    expect(left).toBeGreaterThan(5);
    expect(size(f)).toBeGreaterThan(size(off) - left / 2);
    for (const r of Object.values(f.rosters)) expect(r.active.length).toBeLessThanOrEqual(53);
  });

  it('the extra turn is that team’s alone, and only fills a place', () => {
    // Every roster one man short, plenty of men free, no turns but the extra ones: [a] lost two men, [b] none, [c] one but is full.
    const s0 = smallFranchise(), [a, b, c] = s0.league.teams.map((t) => t.id) as [string, string, string], none = { ...SMALL, freeAgency: { ...SMALL.freeAgency, rounds: 0, practiceFill: 0 } };
    const cut = (t: string, n: number): string[] => s0.rosters[t]!.active.slice(-n), gone = [...cut(a, 3), ...cut(b, 3)];
    const s = { ...s0, rosters: Object.fromEntries(Object.entries(s0.rosters).map(([t, r]) => [t, { ...r, active: r.active.filter((id) => !gone.includes(id)) }])) };
    const left = new Map([[cut(a, 3)[0]!, a], [cut(a, 3)[1]!, a], [cut(b, 3)[0]!, c]]);
    const after = freeAgency(s, [a, b, c], none, undefined, undefined, undefined, undefined, left), n = (x: typeof s, t: string): number => x.rosters[t]!.active.length;
    expect([n(after, a) - n(s, a), n(after, b) - n(s, b)]).toEqual([2, 0]);
    expect(after.rosters[a]!.active).not.toContain(cut(a, 3)[0]);
    expect(n(s, c)).toBe(53);
    expect(after.rosters[c]).toEqual(s.rosters[c]);
    expect(freeAgency(s, [a, b, c], none).rosters[a]!.active).toEqual(s.rosters[a]!.active);
  });

  it('every team is still under the cap with every man under contract', () => {
    for (const t of f.league.teams) expect(payroll(f, t.id, year), t.id).toBeLessThanOrEqual(C.cap);
    for (const r of Object.values(f.rosters)) for (const id of [...r.active, ...r.practice, ...r.reserve]) {
      const c = f.players[id]!.contract!;
      expect(lastYearOf(c)).toBeGreaterThanOrEqual(year);
      expect(capHit(c, year)).toBeGreaterThan(0);
      expect(apyOf(c)).toBeGreaterThan(0);
    }
  });
});

describe('would he start on most teams', () => {
  const f = smallFranchise(), src = { franchise: f, season: f.clock.year, records: {}, starters: DEFAULT_LEAGUE_SIM_CONFIG.trades.starters }, facts = stayFacts(src, f.clock.year + 1), m = marketOf(f);
  const qbs = Object.entries(f.rosters).map(([t, r]) => ({ t, best: r.active.map((id) => f.players[id]!).filter((p) => p.position === 'QB').sort((a, b) => overall(b) - overall(a))[0]! })).sort((a, b) => overall(b.best) - overall(a.best));
  it('only a man as good as the starter on more than half of them, his own included', () => {
    expect(qbs.map((q) => facts(q.best, q.t, m).wouldStart)).toEqual(qbs.map((q) => qbs.filter((o) => overall(q.best) >= overall(o.best)).length > qbs.length / 2));
    expect(facts(qbs.at(-1)!.best, qbs.at(-1)!.t, m)).toMatchObject({ starts: true, wouldStart: false });
  });
  it('a part-time starter’s job counts neither way', () => {
    const t = qbs[0]!.t, id = f.depthCharts[t]!.slots.NB[0]!, x = facts(f.players[id]!, t, m);
    expect([x.starts, x.wouldStart]).toEqual([true, true]);
  });
});

describe('the same again', () => {
  it('the same summer twice is the same summer, and a snapshot says the switch is on', () => {
    const w = newWorld(smallFranchise()), cfg = { ...SMALL, stay: ON }, a = offseason(w, newSeason(w.franchise, cfg), cfg).world;
    expect(JSON.stringify(offseason(w, newSeason(w.franchise, cfg), cfg).world)).toBe(JSON.stringify(a));
    expect(stayBookOf(a.franchise)!.year).toBe(a.franchise.clock.year);
    expect(configOfSnapshot(snapshotOf(a, cfg)).stay).toEqual(ON);
    // A season played with it off is played again with it off, whatever the default is now.
    const snap = snapshotOf(a, SMALL), { stay, ...before } = snap.config;
    expect(stay!.enabled).toBe(true);
    expect(configOfSnapshot({ ...snap, config: before }).stay!.enabled).toBe(false);
  });
});
