/**
 * The one adaptive chooser (src/league/adapt/choose.ts) and the situational decisions that go through it
 * (src/league/adapt/decisions.ts): no film gives today's rule, film moves it, the exploration floor keeps every option
 * the rule would call, personality only scales trust and exploration.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, fourthDownCall, resolveConfig, startSeries, conversionCall, type SeriesState } from '../../engine/src';
import { chooseWeights, decide, decisionKey, decisionValues, DEFAULT_ADAPTIVE_CONFIG, rulePriors } from '../../src/league/adapt/choose';
import { callFourth, callLateral, callTry, FOURTH_DECISION, fourthSituation, LATERAL_DECISION, TRY_DECISION } from '../../src/league/adapt/decisions';
import { emptyTape, mergeTape } from '../../src/league/match';
import { DEFAULT_ADAPT_CONFIG, studyFilm, withSeasonFilm } from '../../src/league/adapt/learn';
import { callCounter, type TeamStaff } from '../../src/league/adapt/staff';

const A = DEFAULT_ADAPTIVE_CONFIG;
const staff = (decisions?: TeamStaff['decisions'], style: Partial<TeamStaff['style']> = {}): TeamStaff => ({ teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0, ...style }, book: [], beliefs: {}, defense: {}, ...(decisions ? { decisions } : {}) });
const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
/** A series on fourth down: `distance` to go, `ytg` from the goal, the offense ahead by `lead`. */
function fourth(distance: number, ytg: number, lead = 0): SeriesState {
  const s = startSeries(cfg);
  return { ...s, score: [Math.max(0, lead), Math.max(0, -lead)], drive: { ...s.drive, offense: 0, down: 4, distance, yardsToGoal: ytg } };
}
const share = (f: (r: number) => string, of: string, n = 2000): number => { let k = 0; for (let i = 0; i < n; i++) if (f((i + 0.5) / n) === of) k++; return k / n; };

describe('the chooser', () => {
  it('no film, or equal film: the prior exactly', () => {
    const w = chooseWeights([3, 1, 0, 6], [0, 0, 0, 0], { trust: 1.7 });
    expect(w.map((x) => +x.toFixed(12))).toEqual([0.3, 0.1, 0, 0.6]);
    expect(chooseWeights([3, 1], [0.4, 0.4], { trust: 2 })).toEqual(chooseWeights([3, 1], [0, 0], { trust: 2 }));
  });
  it('film moves it by trust × perEpa a point, never under the floor of the prior', () => {
    const lo = chooseWeights([1, 1], [0, -0.1], { trust: 0.5 })[1]!, hi = chooseWeights([1, 1], [0, -0.1], { trust: 2 })[1]!;
    expect(hi).toBeLessThan(lo);
    const dead = chooseWeights([1, 1], [0, -5], { trust: 2 })[1]!;
    expect(dead).toBeGreaterThanOrEqual(A.explore * 0.5 - 1e-12);
    // More exploration: closer to the prior.
    expect(chooseWeights([1, 1], [0, -5], { trust: 2, explore: 3 })[1]!).toBeGreaterThan(dead);
    // An option the prior never calls stays uncalled.
    expect(chooseWeights([1, 0], [0, 9], { trust: 2 })[1]).toBe(0);
  });
  it('rule priors: the rule\'s pick, a novel share for the rest, nothing for what isn\'t allowed', () => {
    expect(rulePriors(['go', 'punt', 'fieldGoal'], 'punt', A, (o) => o !== 'fieldGoal')).toEqual([A.novel, 1 - A.novel, 0]);
  });
  it('decision values: an option with no film is worth the situation\'s mean', () => {
    const film = { [decisionKey('d', 's', 'a')]: [100, 50] as [number, number] };
    const [a, b] = decisionValues(film, 'd', 's', ['a', 'b']);
    expect(a).toBeGreaterThan(b!);
    expect(b).toBeCloseTo(50 / 160, 12);
  });
});

describe('fourth down through the chooser', () => {
  it('no film: the engine\'s chart (plus a novel share for the other calls)', () => {
    for (const [dist, ytg] of [[1, 50], [10, 75], [6, 20], [2, 3], [12, 40]] as const) {
      const s = fourth(dist, ytg), rule = fourthDownCall(s, cfg);
      const got = share((r) => callFourth(staff(), s, cfg, { secondsLeft: 1800 }, Math.floor(r * 2 ** 31)).call, rule);
      expect(got, `${dist} & ${ytg}: ${rule}`).toBeGreaterThan(1 - A.novel - 0.03);
    }
  });
  it('film that says going for it on 4th and 4 at midfield pays turns punts into go', () => {
    const s = fourth(4, 50), sit = fourthSituation(s, cfg, { secondsLeft: 1800 });
    expect(fourthDownCall(s, cfg)).toBe('punt');
    const film = { [decisionKey(FOURTH_DECISION, sit, 'go')]: [80, 80 * 0.6] as [number, number], [decisionKey(FOURTH_DECISION, sit, 'punt')]: [400, 400 * -0.3] as [number, number] };
    const go = (st: TeamStaff) => { let n = 0; for (let i = 0; i < 1000; i++) if (callFourth(st, s, cfg, { secondsLeft: 1800 }, i * 7919 + 3).call === 'go') n++; return n / 1000; };
    expect(go(staff())).toBeLessThan(0.08);
    expect(go(staff(film))).toBeGreaterThan(0.5);
    // A punt from the 5 is never on the menu.
    for (let i = 0; i < 200; i++) expect(callFourth(staff(film), fourth(9, 5), cfg, { secondsLeft: 1800 }, i).call).not.toBe('punt');
  });
  it('the film is studied and faded like plays', () => {
    const t = emptyTape();
    t.decisions = { [decisionKey(FOURTH_DECISION, 'f2-d2', 'go')]: [10, 0, 6, 0, 0, 250] };
    const st = studyFilm(1, 2030, staff(), mergeTape(t, t), DEFAULT_ADAPT_CONFIG.keep);
    expect(st.decisions?.[decisionKey(FOURTH_DECISION, 'f2-d2', 'go')]).toEqual([20, 5]);
    const again = studyFilm(1, 2031, st, emptyTape(), DEFAULT_ADAPT_CONFIG.keep);
    expect(again.decisions?.[decisionKey(FOURTH_DECISION, 'f2-d2', 'go')]).toEqual([10, 2.5]);
    expect(withSeasonFilm(staff(), t).decisions?.[decisionKey(FOURTH_DECISION, 'f2-d2', 'go')]).toEqual([10, 2.5]);
  });
});

describe('the try through the chooser', () => {
  it('no film: the trailing-by list; film that says two scores more moves it', () => {
    const s = { ...fourth(10, 75), score: [6, 0] as [number, number] };
    expect(conversionCall(s, cfg, { secondsLeft: 1800 })).toBe('kick');
    const pick = (st: TeamStaff) => share((r) => callTry(st, s, cfg, { secondsLeft: 1800 }, Math.floor(r * 2 ** 31)).option, 'two');
    expect(pick(staff())).toBeLessThan(A.novel + 0.03);
    const sit = callTry(staff(), s, cfg, { secondsLeft: 1800 }, 1).sit;
    const film = { [decisionKey(TRY_DECISION, sit, 'two')]: [300, 300 * 1.3] as [number, number], [decisionKey(TRY_DECISION, sit, 'kick')]: [600, 600 * 0.94] as [number, number] };
    expect(pick(staff(film))).toBeGreaterThan(0.5);
  });
});

describe('the defense through the chooser', () => {
  it('two blitzers and packages off the map are on the menu, and film moves to them', () => {
    const sit = { down: 1, distance: 10, yardsToGoal: 60 };
    const calls = (st: TeamStaff) => Array.from({ length: 1000 }, (_, i) => callCounter(st, sit, DEFAULT_GAME_CONFIG, {}, {}, i * 7919 + 1));
    const plain = calls(staff());
    expect(plain.filter((c) => c.blitzers === 2).length).toBeGreaterThan(0);
    expect(plain.filter((c) => c.blitzers === 2).length).toBeLessThan(80);
    // Film: two blitzers win, one never does.
    const st = staff(undefined);
    for (const c of ['zone', 'cover3', 'man', 'hybrid', 'cover1', 'quarters', 'sink', 'trap', 'runBlitz', 'tampa', 'poach']) { st.defense[`${c}+2@early-long`] = [300, -90]; st.defense[`${c}+0@early-long`] = [300, 60]; st.defense[`${c}+1@early-long`] = [300, 60]; }
    expect(calls(st).filter((c) => c.blitzers === 2).length).toBeGreaterThan(500);
  });
  it('package: the personnel map is the prior; film against it moves it', () => {
    const sit = { down: 1, distance: 10, yardsToGoal: 60 };
    const pk = (st: TeamStaff) => { const n: Record<string, number> = {}; for (let i = 0; i < 1000; i++) { const c = callCounter(st, sit, DEFAULT_GAME_CONFIG, {}, {}, i * 7919 + 1); n[c.packageId] = (n[c.packageId] ?? 0) + 1; } return n; };
    const plain = pk(staff());
    const top = Object.entries(plain).sort((a, b) => b[1] - a[1])[0]![0];
    expect(plain[top]!).toBeGreaterThan(900);
    const note: { packageSituation?: string } = {};
    callCounter(staff(), sit, DEFAULT_GAME_CONFIG, {}, {}, 1, undefined, undefined, undefined, note);
    const other = Object.keys(plain).find((k) => k !== top) ?? 'dime';
    const film = { [decisionKey('pkg', note.packageSituation!, top)]: [500, 500 * 0.3] as [number, number], [decisionKey('pkg', note.packageSituation!, other)]: [200, 200 * -0.3] as [number, number] };
    expect(pk(staff(film))[other] ?? 0).toBeGreaterThan(500);
  });
});

describe('decide', () => {
  it('a defensive decision prefers less of the other side\'s EPA', () => {
    const film = { [decisionKey('d', 's', 'a')]: [500, 200] as [number, number], [decisionKey('d', 's', 'b')]: [500, -200] as [number, number] };
    expect(share((r) => decide(film, 'd', 's', ['a', 'b'], [1, 1], { trust: 1 }, r, A, true), 'b')).toBeGreaterThan(0.9);
    expect(share((r) => decide(film, 'd', 's', ['a', 'b'], [1, 1], { trust: 1 }, r, A), 'a')).toBeGreaterThan(0.9);
  });
});

describe('how often to lateral, through the chooser', () => {
  const s = fourth(10, 75);
  const often = (st: TeamStaff, c = cfg, sr = s) => share((r) => callLateral(st, sr, c, { secondsLeft: 1800 }, Math.floor(r * 2 ** 31))!.option, 'often');
  it('no film: the league dial (off) with novel tries; film that says laterals pay moves it', () => {
    const no = callLateral(staff(), s, cfg, { secondsLeft: 1800 }, 1)!;
    expect(no.sit).toBe('normal');
    expect(often(staff())).toBeLessThan(A.novel);
    expect(often(staff())).toBeGreaterThan(0);
    const film = { [decisionKey(LATERAL_DECISION, 'normal', 'often')]: [300, 300 * 1.3] as [number, number], [decisionKey(LATERAL_DECISION, 'normal', 'off')]: [3000, 3000 * 0.2] as [number, number] };
    expect(often(staff(film))).toBeGreaterThan(0.5);
  });
  it('the off option plays at the dial; a set dial is the prior at its own value', () => {
    for (let i = 0; i < 50; i++) { const c = callLateral(staff(), s, cfg, { secondsLeft: 1800 }, i)!; if (c.option === 'off') expect(c.rate).toBe(0); }
    const dialed = resolveConfig(DEFAULT_GAME_CONFIG, { yac: { lateral: { aiChancePerTick: 0.012 } } });
    const picks = Array.from({ length: 200 }, (_, i) => callLateral(staff(), s, dialed, { secondsLeft: 1800 }, i)!);
    expect(picks.filter((p) => p.option === 'often').length).toBeGreaterThan(150);
    for (const p of picks) if (p.option === 'often') expect(p.rate).toBe(0.012);
  });
  it('late and behind is its own situation; laterals off in the engine: no call', () => {
    const behind = { ...s, score: [0, 7] as [number, number] };
    expect(callLateral(staff(), behind, cfg, { secondsLeft: 60 }, 1)!.sit).toBe('lateBehind');
    expect(callLateral(staff(), behind, cfg, { secondsLeft: 600 }, 1)!.sit).toBe('normal');
    expect(callLateral(staff(), s, resolveConfig(DEFAULT_GAME_CONFIG, { yac: { lateral: { enabled: false } } }), { secondsLeft: 60 }, 1)).toBeNull();
  });
});
