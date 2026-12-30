/**
 * Fourth down by win probability (src/league/adapt/wp.ts, src/league/adapt/decisions.ts): the league's own WP model
 * (monotone, fitted from integer samples), each option's expected ΔWP next to its EPA, the toss-up flag, the chooser
 * unchanged (no film and no model: the prior exactly), and a league game that films its fourth downs in ΔWP.
 * `LONG=1` adds the 5-season small adaptive league with and without the model (test/league/fourth_wp_measure.ts).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, fourthDownCall, resolveConfig, startSeries, type SeriesState } from '../../engine/src';
import { DEFAULT_ADAPTIVE_CONFIG, decisionKey } from '../../src/league/adapt/choose';
import { callFourth, callTry, conversionsOf, convertChance, DEFAULT_DECISIONS_CONFIG, FOURTH_DECISION, FOURTH_WP_DECISION, fourthDownView, fourthSituation } from '../../src/league/adapt/decisions';
import { centerOf, DEFAULT_WP_CONFIG, fitWp, heuristicWp, mergeWpSamples, refitWp, wpKey, wpOf, wpReady, wpSamples, type WpBin, type WpModel, type WpSpot } from '../../src/league/adapt/wp';
import { staffsOf } from '../../src/league/season';
import { emptyTape, playGame } from '../../src/league/match';
import { coachingOf, newWorld } from '../../src/league';
import type { TeamStaff } from '../../src/league/adapt/staff';
import { FOURTH_CFG, fourthReport } from './fourth_wp_measure';
import { smallFranchise, SMALL } from './fixtures';

const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
const H = heuristicWp();
const at = (s: Partial<WpSpot>): number => wpOf(H, { margin: 0, leftShare: 0.5, ep: 0, ...s });
const staff = (decisions?: TeamStaff['decisions']): TeamStaff => ({ teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, book: [], beliefs: {}, defense: {}, ...(decisions ? { decisions } : {}) });
function fourth(distance: number, ytg: number, lead = 0): SeriesState {
  const s = startSeries(cfg);
  return { ...s, score: [Math.max(0, lead), Math.max(0, -lead)], drive: { ...s.drive, offense: 0, down: 4, distance, yardsToGoal: ytg } };
}
/** A model with enough film to be used (the heuristic page's numbers). */
const ready = (m: WpModel = H): WpModel => ({ ...m, samples: { '0|6|0': [DEFAULT_WP_CONFIG.minSamples, DEFAULT_WP_CONFIG.minSamples] } });
const W = (model: WpModel = ready()) => ({ model, ep: {} });

it('behind in overtime a staff never punts, nor kicks for three when it needs more, once the switch is on, with a win-probability model or without', () => {
  const on = resolveConfig(DEFAULT_GAME_CONFIG, { specialTeams: { fourthDown: { overtimeLastBall: true } } }), ot = { secondsLeft: 500, overtime: true as const };
  const calls = (c: typeof cfg, ytg: number, lead: number, w?: ReturnType<typeof W>): Set<string> => new Set(Array.from({ length: 200 }, (_, i) => callFourth(staff(), fourth(15, ytg, lead), c, ot, i * 7919 + 3, undefined, undefined, w).call));
  for (const w of [undefined, W()]) {
    expect([...calls(on, 70, -7, w)]).toEqual(['go']);
    expect([...calls(on, 20, -7, w)]).toEqual(['go']);
    expect(calls(on, 20, -3, w).has('fieldGoal')).toBe(true);
    expect(calls(on, 70, 0, w).has('punt')).toBe(true);
  }
  expect(calls(resolveConfig(DEFAULT_GAME_CONFIG, { specialTeams: { fourthDown: { overtimeLastBall: false } } }), 70, -7).has('punt')).toBe(true);
});

it('two behind after an overtime touchdown a staff always goes for two; one behind, or with time to come, it may kick', () => {
  const xfl = resolveConfig(DEFAULT_GAME_CONFIG, { specialTeams: { tries: { mode: 'xfl' } } }), ot = { secondsLeft: 300, overtime: true as const };
  // The scorer is team 0: the ball is already team 1's to receive.
  const picks = (c: typeof cfg, behind: number, ctx: { secondsLeft: number; overtime?: true }): Set<string> => {
    const s0 = startSeries(c), s: SeriesState = { ...s0, score: [16, 16 + behind], drive: { ...s0.drive, offense: 1 } };
    return new Set(Array.from({ length: 1000 }, (_, i) => callTry(staff(), s, c, ctx, i * 7919 + 3).option));
  };
  expect([...picks(cfg, 2, ot)]).toEqual(['two']);
  expect(picks(cfg, 1, ot).has('kick')).toBe(true);
  expect(picks(cfg, 2, { secondsLeft: 300 }).has('kick')).toBe(true);
  expect([...picks(xfl, 3, ot)]).toEqual(['3']);
  expect(picks(xfl, 2, ot).has('1')).toBe(false);
});

describe('the win-probability model', () => {
  it('is monotone: more lead, more expected points, and (ahead) less time all help', () => {
    for (const m of [-14, -7, -3, 0, 3, 7]) expect(at({ margin: m + 1 })).toBeGreaterThan(at({ margin: m }));
    for (const ep of [-2, 0, 2, 4]) expect(at({ ep: ep + 1 })).toBeGreaterThan(at({ ep }));
    for (const t of [0.05, 0.25, 0.5]) {
      expect(at({ margin: 4, leftShare: t })).toBeGreaterThan(at({ margin: 4, leftShare: t + 0.1 }));
      expect(at({ margin: -4, leftShare: t })).toBeLessThan(at({ margin: -4, leftShare: t + 0.1 }));
    }
    expect(at({ margin: 0, ep: 0 })).toBeCloseTo(0.5, 6);
    // The trailing side's timeouts are time: they pull toward a coin flip.
    expect(at({ margin: -7, leftShare: 0.02, timeouts: [3, 0] })).toBeGreaterThan(at({ margin: -7, leftShare: 0.02, timeouts: [0, 3] }));
    expect(at({ margin: 7, leftShare: 0.02, timeouts: [3, 0] })).toBeGreaterThan(at({ margin: 7, leftShare: 0.02, timeouts: [0, 3] }));
  });

  it('is fitted from integer samples: it finds the spread they came from, in any order', () => {
    const truth = { sigma: 8, epWeight: 0.5 };
    const samples: Record<string, WpBin> = {};
    for (let m = -5; m <= 5; m++) for (let t = 1; t < DEFAULT_WP_CONFIG.timeBins; t++) for (const e of [-1, 0, 1, 2]) {
      const key = `${m}|${t}|${e}`, n = 200; // time bin 0 is under the floor on the time left
      expect(wpKey(centerOf(key, DEFAULT_WP_CONFIG))).toBe(key);
      samples[key] = [n, Math.round(2 * n * wpOf(truth, centerOf(key, DEFAULT_WP_CONFIG)))];
    }
    expect(fitWp(samples)).toEqual(truth);
    const a = Object.fromEntries(Object.entries(samples).slice(0, 50)), b = Object.fromEntries(Object.entries(samples).slice(50));
    expect(mergeWpSamples(a, b)).toEqual(mergeWpSamples(b, a));
    // Fading never pulls a bin toward a tie; a model is ready only with enough film.
    const r = refitWp(undefined, samples, {}, 0.5);
    expect(wpReady(r)).toBe(true);
    const faded = refitWp(r, {}, {}, 0.5);
    for (const [k, v] of Object.entries(faded.samples)) expect(v[1] / v[0]).toBeCloseTo(r.samples[k]![1] / r.samples[k]![0], 2);
    expect(wpSamples(faded)).toBeLessThan(wpSamples(r));
    expect(wpReady(heuristicWp())).toBe(false);
  });

  it(`its film stays under ${DEFAULT_WP_CONFIG.maxBytes} bytes in a save, every bin filled`, () => {
    // The bins bound the film's size, whatever the league: every key the bins allow, each holding a long faded count
    // (32-team adaptive league, measured: 17 KB of film after 3 seasons with these bins; 126 KB with the old ones).
    const c = DEFAULT_WP_CONFIG, all = new Set<string>();
    for (let m = -c.marginCap - 1; m <= c.marginCap + 1; m += 0.5) for (let r = 0; r <= 1; r += 1 / (4 * c.timeBins)) for (let ep = c.epMin - 2; ep <= c.epMax + 2; ep += 0.25)
      all.add(wpKey({ margin: m, leftShare: r * r, ep }));
    const f = 10 ** c.fadeDigits, big = 99_999 + (f - 1) / f;
    const samples = Object.fromEntries([...all].map((k): [string, WpBin] => [k, [-big, -big]]));
    expect(JSON.stringify(samples).length).toBeLessThan(c.maxBytes);
  });

  it('conversions come from the fourth-down film by distance band, shrunk toward the prior', () => {
    const conv = conversionsOf({ [decisionKey(FOURTH_DECISION, 'f2-d0', 'go')]: [40, 0, 36, 0, 0, 0], [decisionKey(FOURTH_DECISION, 'f2-d0-late', 'go')]: [10, 0, 9, 0, 0, 0], [decisionKey(FOURTH_DECISION, 'f2-d0', 'punt')]: [99, 0, 0, 0, 0, 0] });
    expect(conv).toEqual({ d0: [50, 45] });
    const m = { ...H, convert: conv };
    expect(convertChance(m, 1)).toBeGreaterThan(convertChance(undefined, 1));
    expect(convertChance(undefined, 1)).toBeGreaterThan(convertChance(undefined, 8));
  });
});

describe('fourth down in win probability', () => {
  it('late and behind, going for it beats punting in ΔWP where the EPA view says punt', () => {
    // 4th and 6 at his own 35, down 8, three minutes left.
    const v = fourthDownView(fourth(6, 65, -8), cfg, 180, W());
    const go = v.options.find((o) => o.option === 'go')!, punt = v.options.find((o) => o.option === 'punt')!;
    expect(punt.epa).toBeGreaterThan(go.epa);
    expect(go.dwp).toBeGreaterThan(punt.dwp);
    expect(v.best).toBe('go');
    // Early and level, the same spot: punting is the call both ways.
    const early = fourthDownView(fourth(6, 65), cfg, 3000, W());
    expect(early.best).toBe('punt');
  });

  it('flags a toss-up when the best two allowed options are within the margin', () => {
    const v = fourthDownView(fourth(2, 50), cfg, 1800, W());
    const ranked = v.options.filter((o) => o.allowed).sort((a, b) => b.wp - a.wp);
    expect(v.tossUp).toBe(ranked[0]!.wp - ranked[1]!.wp <= DEFAULT_DECISIONS_CONFIG.wp.tossUpWp);
    const wide = { ...DEFAULT_DECISIONS_CONFIG, wp: { ...DEFAULT_DECISIONS_CONFIG.wp, tossUpWp: 1 } }, none = { ...DEFAULT_DECISIONS_CONFIG, wp: { ...DEFAULT_DECISIONS_CONFIG.wp, tossUpWp: -1 } };
    expect(fourthDownView(fourth(2, 50), cfg, 1800, W(), wide).tossUp).toBe(true);
    expect(fourthDownView(fourth(2, 50), cfg, 1800, W(), none).tossUp).toBe(false);
  });

  it('no film and no ready model: the chooser\'s prior exactly, call for call', () => {
    for (const [dist, ytg, lead, left] of [[1, 50, 0, 1800], [6, 65, -8, 180], [10, 75, 3, 600], [2, 3, 0, 60]] as const) {
      const s = fourth(dist, ytg, lead), ctx = { secondsLeft: left };
      for (let i = 0; i < 300; i++) {
        const seed = i * 7919 + 3, plain = callFourth(staff(), s, cfg, ctx, seed);
        const unready = callFourth(staff(), s, cfg, ctx, seed, undefined, undefined, W(heuristicWp()));
        expect(unready.call).toBe(plain.call);
        expect(unready.view).toBeUndefined();
      }
      // And the prior is the chart: no film, the rule's pick (but the novel share).
      let rule = 0;
      for (let i = 0; i < 1000; i++) if (callFourth(staff(), s, cfg, ctx, i * 7919 + 3).call === fourthDownCall(s, cfg, ctx)) rule++;
      expect(rule / 1000).toBeGreaterThan(1 - DEFAULT_ADAPTIVE_CONFIG.novel - 0.03);
    }
  });

  it('with the model ready, the chart is still the prior but ΔWP moves it; ΔWP film moves it again', () => {
    const s = fourth(6, 65, -8), ctx = { secondsLeft: 180 }, sit = fourthSituation(s, cfg, ctx);
    const share = (st: TeamStaff, of: string) => { let n = 0; for (let i = 0; i < 1000; i++) if (callFourth(st, s, cfg, ctx, i * 7919 + 3, undefined, undefined, W()).call === of) n++; return n / 1000; };
    expect(fourthDownCall(s, cfg, ctx)).toBe('go');
    expect(share(staff(), 'go')).toBeGreaterThan(0.95);
    // Early in a level game, 4th and 4 at the other side's 45: the chart says punt, the model says go (a punt from
    // there is a touchback, 25 yards for a 4-yard try).
    const mid = fourth(4, 45), mctx = { secondsLeft: 3000 }, msit = fourthSituation(mid, cfg, mctx);
    expect(fourthDownCall(mid, cfg, mctx)).toBe('punt');
    const v = fourthDownView(mid, cfg, 3000, W());
    expect(v.best).toBe('go');
    expect(v.tossUp).toBe(false);
    const goShare = (st: TeamStaff) => { let n = 0; for (let i = 0; i < 1000; i++) if (callFourth(st, mid, cfg, mctx, i * 7919 + 3, undefined, undefined, W()).call === 'go') n++; return n / 1000; };
    // No film: the model's ΔWP (1.65 WP points, × pointsPerWp × perEpa against a 0.04 novel prior) pulls about a third
    // of the chart's punts to go; with no model the chart stands.
    const base = goShare(staff());
    expect(base).toBeGreaterThan(0.25);
    let plain = 0;
    for (let i = 0; i < 1000; i++) if (callFourth(staff(), mid, cfg, mctx, i * 7919 + 3).call === 'go') plain++;
    expect(plain / 1000).toBeLessThan(DEFAULT_ADAPTIVE_CONFIG.novel + 0.03);
    // ΔWP film that says going for it there has cost a lot (and punting hasn't) takes it back toward the punt.
    const film = { [decisionKey(FOURTH_WP_DECISION, msit, 'go')]: [400, 400 * -0.6] as [number, number], [decisionKey(FOURTH_WP_DECISION, msit, 'punt')]: [400, 400 * 0.1] as [number, number] };
    expect(goShare(staff(film))).toBeLessThan(base);
    expect(sit).toContain('late');
  });
});

describe('a league game films fourth down in ΔWP', () => {
  it('records a WP sample per scrimmage snap and, with a ready model, a ΔWP line per fourth-down call', () => {
    const w = newWorld(smallFranchise(), { adaptive: true });
    const [a, b] = w.franchise.league.teams;
    const c = coachingOf(w)!;
    const g = playGame(w.franchise, a!.id, b!.id, 5, { config: FOURTH_CFG.game, staffs: staffsOf(c, a!.id, b!.id, emptyTape()), ep: c.ep, wp: ready() });
    const snaps = Object.values(g.tape.plays).reduce((x, l) => x + l[0], 0);
    expect(wpSamples({ samples: g.tape.wp ?? {} })).toBe(snaps);
    const d = g.tape.decisions ?? {}, count = (p: string) => Object.entries(d).filter(([k]) => k.startsWith(`${p}@`)).reduce((x, [, l]) => x + l[0], 0);
    expect(count(FOURTH_DECISION)).toBeGreaterThan(0);
    expect(count(FOURTH_WP_DECISION)).toBe(count(FOURTH_DECISION));
    // No model: no ΔWP film.
    const plain = playGame(w.franchise, a!.id, b!.id, 5, { config: FOURTH_CFG.game, staffs: staffsOf(c, a!.id, b!.id, emptyTape()), ep: c.ep });
    expect(Object.keys(plain.tape.decisions ?? {}).some((k) => k.startsWith(`${FOURTH_WP_DECISION}@`))).toBe(false);
    // A standard league's games tape no samples.
    expect(playGame(w.franchise, a!.id, b!.id, 5, { config: SMALL.game }).tape.wp).toBeUndefined();
  }, 120_000);

  it.skipIf(!process.env.LONG)('small adaptive league, 5 seasons, with and without the model', { timeout: 3_000_000 }, () => {
    const on = fourthReport(5, 11), off = fourthReport(5, 11, true);
    console.log(JSON.stringify({ on, off }));
    expect(on.some((s) => s.ready)).toBe(true);
    for (const s of on) expect(s.ppg).toBeGreaterThan(0);
  });
});
