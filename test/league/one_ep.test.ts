/**
 * One expected-points source per league (src/league/adapt/ep_table.ts, src/league/ep_bootstrap.ts;
 * docs/decisions/one_expected_points.md): the engine's table is the league's fitted model read under the league's
 * rules, a rule that changes what a score is worth changes the value a decider weighs at once, and off is the game
 * as it was. `LONG=1` adds the measurement: on against off under standard rules and two changed rule sets.
 */
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EPA_TABLE, DEFAULT_GAME_CONFIG, createPlay, deepMerge, expectedPoints, resolveConfig, step, throwOptions, type CustomRule, type DeepPartial, type GameConfig, type ResolvedConfig, type SeriesState } from '../../engine/src';
import { COL, coachingOf, isKickRow, newWorld, playGame, replayPlay, resumeYear, ruledOf, setRules, simYears, startGame, startYear, stateCheck, stepYear, withEpStart, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_EPA_CONFIG, epAt, epKey, type EpModel } from '../../src/league/adapt/epa';
import { DEFAULT_ONE_EP, epRulesKey, epSamples, epTable, leagueEpaConfig, passerCutoffs, tableReader, tableScale, type OneEpConfig } from '../../src/league/adapt/ep_table';
import { bootstrapEp, seasonBoot, seasonEp } from '../../src/league/ep_bootstrap';
import { callFourth, fourthEpValues } from '../../src/league/adapt/decisions';
import { SMALL, smallFranchise } from './fixtures';

const ON: OneEpConfig = { ...DEFAULT_ONE_EP, enabled: true, bootstrap: { games: 4, untilSnaps: 500 } };
// The switch stated off (on by default since 2026-12-27, docs/decisions/switch_on_3.md): the game as it was.
const OFF: OneEpConfig = { ...DEFAULT_ONE_EP, enabled: false };
const PLAIN = { ...SMALL.game, oneEp: OFF };

const resolved = (rules: DeepPartial<GameConfig> = {}): ResolvedConfig => resolveConfig(deepMerge(deepMerge(DEFAULT_GAME_CONFIG, SMALL.game.engine), rules));
const TD9: DeepPartial<GameConfig> = { sport: { scoring: { touchdown: 9 } } };
const FG1: DeepPartial<GameConfig> = { specialTeams: { fieldGoal: { points: 1 } } };
/** A fitted model with film in every situation: a field that is worth more than the prior near the goal, less far from it. */
function film(): EpModel {
  const m: EpModel = {};
  for (let down = 1; down <= 4; down++) for (const distance of [2, 5, 10]) for (let ytg = 5; ytg < 100; ytg += 10) { const n = 20 * (60 + down + ytg); m[epKey({ down, distance, yardsToGoal: ytg })] = [n, n * (4.5 - ytg / 12 - 0.3 * down)]; }
  return m;
}
const fourthAt = (yardsToGoal: number, distance: number): SeriesState => ({ score: [0, 0], drive: { offense: 0, down: 4, distance, yardsToGoal, spotX: 26, plays: 3 }, plays: 3, last: null });

describe('one expected-points source', () => {
  it('the table the league hands the engine is its film, fitted: it recovers what the film says a situation is worth', () => {
    const model = film(), cfg = resolved(), t = epTable(model, cfg);
    // The film was shot in a league where a situation is worth 4.5 − yards to goal / 12 − 0.3 a down (`film`).
    for (let down = 1; down <= 4; down++) for (const distance of [2, 5, 10]) for (const ytg of [5.5, 25.5, 45.5, 65.5, 95.5]) {
      expect(Math.abs(expectedPoints(t, down, distance, ytg) - (4.5 - (ytg - 0.5) / 12 - 0.3 * down))).toBeLessThan(0.12);
    }
    // Not the engine's placeholder: the two disagree by points where there is film.
    expect(Math.abs(expectedPoints(t, 1, 10, 95) - expectedPoints(DEFAULT_EPA_TABLE, 1, 10, 95))).toBeGreaterThan(1);
    // One table for both sides of a game: the league's reader of it reads exactly what the engine does, anywhere.
    const reader = tableReader(DEFAULT_EPA_CONFIG, t);
    for (let down = 1; down <= 4; down++) for (const distance of [1, 3, 5, 7, 8, 15]) for (const ytg of [1, 4, 12, 33, 35, 36, 61, 99]) {
      expect(epAt({}, { down, distance, yardsToGoal: ytg }, reader)).toBe(expectedPoints(t, down, distance, ytg));
    }
    // No film, standard scoring: the engine's own table itself; one snap of film: its shape, all but unmoved.
    const bare = epTable({}, cfg);
    expect(bare).toBe(DEFAULT_EPA_TABLE);
    epTable({ [epKey({ down: 1, distance: 10, yardsToGoal: 75 })]: [1, 1] }, cfg).values.forEach((d, a) => d.forEach((row, b) => row.forEach((v, k) => expect(Math.abs(v - DEFAULT_EPA_TABLE.values[a]![b]![k]!)).toBeLessThan(0.03))));
    // A little film moves it a little, a lot of film a lot (blended by sample size).
    const cell = epKey({ down: 1, distance: 10, yardsToGoal: 75 });
    const moved = (n: number): number => Math.abs(expectedPoints(epTable({ [cell]: [n, -3 * n] }, cfg), 1, 10, 75) - expectedPoints(bare, 1, 10, 75));
    expect(moved(5)).toBeLessThan(0.2);
    expect(moved(50)).toBeGreaterThan(moved(5) * 2);
    expect(moved(5000)).toBeGreaterThan(moved(50) * 2);
    // Five downs, a longer field: a row per down the sport has, a point past the old field's end.
    const odd = resolved({ sport: { series: { downsPerSeries: 5 }, field: { lengthYds: 120 } } });
    expect(epTable(model, odd).values).toHaveLength(5);
    expect(epTable(model, odd).yardsToGoalPoints.at(-1)).toBe(115);
    // The same film, the same table (key order does not matter).
    expect(epTable(Object.fromEntries(Object.entries(model).reverse()), cfg)).toEqual(t);
  });

  it('a game played with it on is played on that table; off, on the engine\'s own', () => {
    const f = smallFranchise(), [a, b] = f.league.teams.map((t) => t.id) as [string, string], model = film();
    const on = startGame(f, a, b, 7, { config: { ...SMALL.game, oneEp: ON }, ep: model });
    expect(on.view().base.qb.epa).toEqual(epTable(model, resolved(), DEFAULT_EPA_CONFIG, ON));
    expect(startGame(f, a, b, 7, { config: PLAIN, ep: model }).view().base.qb.epa).toBe(DEFAULT_EPA_TABLE);
    // On as shipped: a config that does not say is played on the league's table, as the default written out is.
    expect(DEFAULT_ONE_EP.enabled).toBe(true);
    const absent = startGame(f, a, b, 7, { config: SMALL.game, ep: model }).view().base.qb.epa;
    expect(absent).toEqual(epTable(model, resolved(), DEFAULT_EPA_CONFIG, DEFAULT_ONE_EP));
    expect(absent).not.toEqual(DEFAULT_EPA_TABLE);
    expect(startGame(f, a, b, 7, { config: { ...SMALL.game, oneEp: DEFAULT_ONE_EP }, ep: model }).view().base.qb.epa).toEqual(absent);
  });

  it('scoring values reach the reader by exact reasoning: a 9-point touchdown is worth 9 and the try, and the prior scales', () => {
    expect(leagueEpaConfig(resolved())).toBe(DEFAULT_EPA_CONFIG);
    const e = leagueEpaConfig(resolved(TD9));
    expect(e.touchdown).toBeCloseTo(9.95);
    expect(e.counted.touchdown).toBe(9);
    expect(epAt({}, { down: 1, distance: 10, yardsToGoal: 25 }, e)).toBeCloseTo(epAt({}, { down: 1, distance: 10, yardsToGoal: 25 }) * (9.95 / 6.95));
    expect(leagueEpaConfig(resolved({ sport: { series: { safetyPoints: 4 } } })).safety).toBe(4);
  });

  it('the passer\'s point cut-offs go with the table: the same table leaves them as they are, a table worth k times as much scales them by k', () => {
    const cfg = resolved(), q = cfg.qb;
    expect(passerCutoffs(DEFAULT_EPA_TABLE, DEFAULT_EPA_TABLE, cfg)).toEqual({ qb: { throwThreshold: q.throwThreshold, throwMargin: q.throwMargin, patience: q.patience, opennessValue: q.opennessValue, turnoverPenalty: q.turnoverPenalty, reads: { progression: { minValue: q.reads.progression.minValue, shotValue: q.reads.progression.shotValue } } } });
    const twice = { ...DEFAULT_EPA_TABLE, values: DEFAULT_EPA_TABLE.values.map((d) => d.map((r) => r.map((v) => 2 * v))) };
    const c = passerCutoffs(twice, DEFAULT_EPA_TABLE, cfg).qb!;
    expect(c.throwThreshold).toBeCloseTo(2 * q.throwThreshold);
    expect(c.turnoverPenalty).toBeCloseTo(2 * q.turnoverPenalty);
    expect(c.reads!.progression!.shotValue).toBeCloseTo(2 * q.reads.progression.shotValue);
    // A table that only charges more for a lost down moves only the cut-offs that are about a lost down.
    const s0 = tableScale(DEFAULT_EPA_TABLE, cfg), steep = { ...DEFAULT_EPA_TABLE, values: DEFAULT_EPA_TABLE.values.map((d, i) => d.map((r) => r.map((v) => v - 0.2 * i))) };
    const s1 = tableScale(steep, cfg);
    expect(s1.lostDown).toBeCloseTo(s0.lostDown + 0.2);
    expect(s1.yard).toBeCloseTo(s0.yard);
    expect(s1.turnover).toBeCloseTo(s0.turnover);
    // A game hands them over with the table (one logged layer); with `cutoffs` off, the table alone.
    const f = smallFranchise(), [a, b] = f.league.teams.map((t) => t.id) as [string, string], model = film();
    const base = (one: OneEpConfig) => startGame(f, a, b, 7, { config: { ...SMALL.game, oneEp: one }, ep: model }).view().base.qb;
    const t = epTable(model, cfg, DEFAULT_EPA_CONFIG, ON);
    expect(base(ON).turnoverPenalty).toBe(passerCutoffs(t, DEFAULT_EPA_TABLE, cfg).qb!.turnoverPenalty);
    expect(base(ON).turnoverPenalty).not.toBe(q.turnoverPenalty);
    expect(base({ ...ON, cutoffs: false }).turnoverPenalty).toBe(q.turnoverPenalty);
    // No film, standard scoring: the prior is the reference, so nothing moves at all.
    expect(startGame(f, a, b, 7, { config: { ...SMALL.game, oneEp: ON } }).view().base.qb).toEqual(q);
  });

  it('the passer weighs the league\'s numbers on the snap: the same look, a different value for the same throw', () => {
    const model = film(), plain = resolved(), mine = resolveConfig(deepMerge(deepMerge(deepMerge(DEFAULT_GAME_CONFIG, SMALL.game.engine), {}), { qb: { epa: epTable(model, plain) } }));
    let s = createPlay(plain, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 });
    s = step(s, [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], plain);
    for (let i = 0; i < 12; i++) s = step(s, [], gameConfigFrozen(plain));
    const a = throwOptions(s, plain), b = throwOptions(s, mine);
    expect(a.length).toBeGreaterThan(2);
    for (const o of b) {
      const gain = o.target.y - s.losY, was = a.find((x) => x.receiverId === o.receiverId)!;
      // Same geometry, same odds: only what the catch is worth moved, and it is the league's model's worth of it.
      expect(o.pCatch).toBe(was.pCatch);
      expect(o.target).toEqual(was.target);
      if (Math.abs(gain) > 3) expect(o.epa).not.toBeCloseTo(was.epa, 3);
    }
    // The valuation is the table's: on a table worth twice as much, every catch short of the goal line is worth twice as much.
    const twice = resolveConfig(deepMerge(deepMerge(DEFAULT_GAME_CONFIG, SMALL.game.engine), { qb: { epa: { ...DEFAULT_EPA_TABLE, values: DEFAULT_EPA_TABLE.values.map((d) => d.map((r) => r.map((v) => 2 * v))) } } }));
    for (const o of throwOptions(s, twice)) expect(o.epa).toBeCloseTo(2 * a.find((x) => x.receiverId === o.receiverId)!.epa, 9);
    expect(b.some((o) => Math.abs(o.epa - a.find((x) => x.receiverId === o.receiverId)!.epa) > 0.05)).toBe(true);
  });

  it('a field goal worth 1 point changes fourth down at once: its value falls by two points a make, and the staff kicks less', () => {
    const f = smallFranchise(), w = newWorld(f, { adaptive: true }), staff = Object.values(w.adapt!.staffs)[0]!;
    const spot = fourthAt(18, 4), three = resolved(), one = resolved(FG1);
    const v3 = fourthEpValues(spot, three, {}, leagueEpaConfig(three)), v1 = fourthEpValues(spot, one, {}, leagueEpaConfig(one));
    // go, punt, fieldGoal: only the kick's value moved.
    expect(v1[0]).toBe(v3[0]);
    expect(v1[1]).toBe(v3[1]);
    expect(v3[2]! - v1[2]!).toBeGreaterThan(1.5);
    const kicks = (cfg: ResolvedConfig, on: boolean): number => {
      let n = 0;
      for (let seed = 1; seed <= 400; seed++) if (callFourth(staff, spot, cfg, { secondsLeft: 1500 }, seed, undefined, undefined, undefined, on ? { ep: {}, ecfg: leagueEpaConfig(cfg) } : undefined).call === 'fieldGoal') n++;
      return n;
    };
    // Off: a staff with no film kicks as often whatever the kick pays (the chart is all it has).
    expect(kicks(one, false)).toBe(kicks(three, false));
    // On: with no film at all it kicks far less when the kick pays one.
    expect(kicks(one, true)).toBeLessThan(kicks(three, true) * 0.6);
  });

  it('a house rule\'s points are in it: the bootstrap film under a rule that pays for designed runs is worth more', { timeout: 300_000 }, () => {
    const f = smallFranchise();
    const PAYS: CustomRule = { name: 'Runs pay', when: [{ id: 'run' }], then: { id: 'offensePoints', n: 3 } };
    const game = (rules: DeepPartial<GameConfig>) => ({ ...SMALL.game, engine: deepMerge(SMALL.game.engine as GameConfig, rules) as DeepPartial<GameConfig>, oneEp: ON });
    const plain = bootstrapEp(f, game({}), 5, 4), paid = bootstrapEp(f, game({ customRules: { list: [PAYS] } }), 5, 4);
    const mean = (m: EpModel): number => Object.values(m).reduce((s, v) => s + v[1], 0) / epSamples(m);
    expect(epSamples(plain)).toBeGreaterThan(100);
    expect(mean(paid)).toBeGreaterThan(mean(plain) + 0.5);
    // Seeded: the same league, rules and seed give the same film.
    expect(bootstrapEp(f, game({}), 5, 4)).toEqual(plain);
    // And the table a game under the rule is played on carries it.
    const [a, b] = f.league.teams.map((t) => t.id) as [string, string];
    const at = (ep: EpModel, rules: DeepPartial<GameConfig>): number => expectedPoints(startGame(f, a, b, 1, { config: game(rules), ep }).view().base.qb.epa, 1, 10, 75);
    expect(at(paid, { customRules: { list: [PAYS] } })).toBeGreaterThan(at(plain, {}) + 0.2);
  });

  it('the season\'s start is worked out once and then read: film of another game does not count, thin film gets the bootstrap, a season of film none', { timeout: 300_000 }, () => {
    const f = smallFranchise(), game = { ...SMALL.game, oneEp: ON }, key = epRulesKey(game.engine), model = film();
    // Enough film of this game: no sim, and the season's model is the film itself.
    const full = seasonBoot(f, { ep: model, epKey: key }, game);
    expect(full).toEqual({ key, boot: {} });
    expect(seasonEp({ ep: model, epKey: key }, full, key)).toBe(model);
    // Film of another game (other rules, another clock, another engine version): the bootstrap alone.
    const other = seasonBoot(f, { ep: model, epKey: 'other' }, game);
    expect(epSamples(other.boot)).toBeGreaterThan(100);
    expect(seasonEp({ ep: model, epKey: 'other' }, other, key)).toEqual(other.boot);
    expect(seasonEp({ ep: model }, other, key)).toEqual(other.boot);
    // Thin film of this game: both.
    const few: EpModel = { [epKey({ down: 1, distance: 10, yardsToGoal: 75 })]: [50, 100] };
    expect(epSamples(seasonEp({ ep: few, epKey: key }, seasonBoot(f, { ep: few, epKey: key }, game), key))).toBe(50 + epSamples(other.boot));
    // A start for another game counts for nothing.
    expect(seasonEp({ ep: few, epKey: key }, { key: 'other', boot: other.boot }, key)).toBe(few);
    // The key: order of keys does not matter; the clock, a rule and the engine's version do.
    expect(epRulesKey({ a: 1, b: { c: 2, d: 3 } })).toBe(epRulesKey({ b: { d: 3, c: 2 }, a: 1 }));
    expect(epRulesKey({ clock: { quarterSeconds: 60 } })).not.toBe(epRulesKey({ clock: { quarterSeconds: 900 } }));
    expect(epRulesKey(game.engine, 'x')).not.toBe(key);
    // How overtime ends says nothing of what a spot is worth: the film stays its own.
    const ends = { clock: { overtime: { tryDecides: false } } };
    expect(epRulesKey(ends)).toBe(epRulesKey({}));
    expect(epRulesKey({ clock: { quarterSeconds: 60, overtime: { tryDecides: false } } })).toBe(epRulesKey({ clock: { quarterSeconds: 60 } }));
    expect(epRulesKey({ clock: { overtime: { tryDecides: false, timeouts: 1 } } })).toBe(epRulesKey({ clock: { overtime: { timeouts: 1 } } }));
    // The world: reading never runs the sim; `withEpStart` runs it once and keeps it; a second call is the same world.
    const w = newWorld(f, { adaptive: true });
    expect(coachingOf(w)!.ep).toBe(w.adapt!.ep);
    expect(coachingOf(w, PLAIN)!.ep).toBe(w.adapt!.ep);
    expect(coachingOf(w, game)!.ep).toEqual({});
    const kept = withEpStart(w, game);
    expect(kept.ep).toEqual({ ...other, year: f.clock.year });
    expect(withEpStart(kept, game)).toBe(kept);
    expect(coachingOf(kept, game)!.ep).toEqual(other.boot);
    expect(withEpStart(w, PLAIN)).toBe(w);
    // What it adds to a save: the bootstrap's sums by situation.
    expect(JSON.stringify(kept.ep).length).toBeLessThan(6000);
  });

  it('the fit keeps the orderings the game guarantees, and leaves film that already has them alone', () => {
    const cfg = resolved(), at = (down: number, distance: number, yardsToGoal: number) => epKey({ down, distance, yardsToGoal });
    // Thin, lopsided film: a few third downs that all scored, second downs that did not, long to go better than short, a field that gets worse toward the goal.
    const odd: EpModel = {};
    for (let y = 5; y < 100; y += 10) { odd[at(3, 10, y)] = [40, 40 * 6]; odd[at(2, 10, y)] = [40, 40 * -2]; odd[at(1, 2, y)] = [30, 30 * -1]; odd[at(1, 10, y)] = [30, 30 * (y / 10)]; }
    const ordered = (t: ReturnType<typeof epTable>): boolean => {
      for (const y of t.yardsToGoalPoints) for (const dist of [2, 5, 10]) for (let d = 1; d < 4; d++) if (expectedPoints(t, d + 1, dist, y) > expectedPoints(t, d, dist, y) + 1e-9) return false;
      for (const y of t.yardsToGoalPoints) for (let d = 1; d <= 4; d++) if (expectedPoints(t, d, 5, y) > expectedPoints(t, d, 2, y) + 1e-9 || expectedPoints(t, d, 10, y) > expectedPoints(t, d, 5, y) + 1e-9) return false;
      for (let k = 1; k < t.yardsToGoalPoints.length; k++) for (let d = 1; d <= 4; d++) if (expectedPoints(t, d, 10, t.yardsToGoalPoints[k]!) > expectedPoints(t, d, 10, t.yardsToGoalPoints[k - 1]!) + 1e-9) return false;
      return true;
    };
    const plain: OneEpConfig = { ...ON, fit: { ...ON.fit, ordered: false } };
    expect(ordered(epTable(odd, cfg, DEFAULT_EPA_CONFIG, plain))).toBe(false);
    expect(ordered(epTable(odd, cfg, DEFAULT_EPA_CONFIG, ON))).toBe(true);
    // Each wrong ordering alone, too.
    for (const part of [3, 2, 1]) {
      const one: EpModel = Object.fromEntries(Object.entries(odd).filter(([k]) => (part === 1 ? k.startsWith('1|') : k.startsWith(`${part}|`) || k.startsWith('1|2'))));
      expect(ordered(epTable(one, cfg, DEFAULT_EPA_CONFIG, ON))).toBe(true);
    }
    // Film that is already in order: the constraint is not active, the table is the plain fit's to the last bit.
    expect(epTable(film(), cfg, DEFAULT_EPA_CONFIG, ON)).toEqual(epTable(film(), cfg, DEFAULT_EPA_CONFIG, plain));
    expect(ordered(epTable(film(), cfg))).toBe(true);
  });

  it('a small league\'s seasons with it on: stepped, resumed and straight through are one world; a depth chart changed mid-season does not move the table; a rule change drops the old film', { timeout: 1_200_000 }, () => {
    const cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, oneEp: ON } };
    const w0 = newWorld(smallFranchise(), { adaptive: true }), keyA = epRulesKey(ruledOf(w0, cfg).game.engine);
    const straight = simYears(w0, 1, cfg);
    // The runner, stepped: the same world; its season carried the start from before its first game.
    let j = startYear(w0, cfg);
    const table0 = j.context.coaching!.ep;
    expect(j.season.ep!.key).toBe(keyA);
    expect(epSamples(j.season.ep!.boot)).toBeGreaterThan(100);
    expect(table0).toEqual(j.season.ep!.boot);
    while (j.stage === 'season' && j.season.week < 3) j = stepYear(j);
    const cp = structuredClone(j.season);
    while (j.stage !== 'done') j = stepYear(j);
    expect(JSON.stringify(j.world)).toBe(JSON.stringify(straight));
    // Resumed from the week-3 season on the world as first saved (no start kept on it): read from the season, the same world.
    let r = resumeYear(w0, cfg, structuredClone(cp));
    expect(r.context.coaching!.ep).toEqual(table0);
    while (r.stage !== 'done') r = stepYear(r);
    expect(JSON.stringify(r.world)).toBe(JSON.stringify(straight));
    // Mid-season, every team's depth chart is turned over: a start worked out now would be another one, the resumed season's is not.
    const f = w0.franchise, turned = { ...w0, franchise: { ...f, depthCharts: Object.fromEntries(Object.entries(f.depthCharts).map(([t, c]) => [t, { ...c, slots: Object.fromEntries(Object.entries(c.slots).map(([slot, ids]) => [slot, [...ids].reverse()])) as typeof c.slots }])) } };
    expect(startYear(turned, cfg).season.ep!.boot).not.toEqual(cp.ep!.boot);
    expect(resumeYear(turned, cfg, structuredClone(cp)).context.coaching!.ep).toEqual(table0);
    // After the season: a season of this game's film (more than the bootstrap's bar), so next season's start holds no sim.
    const a1 = straight.adapt!, n1 = epSamples(a1.ep);
    expect(a1.epKey).toBe(keyA);
    expect(n1).toBeGreaterThan(ON.bootstrap.untilSnaps);
    expect(straight.ep).toEqual({ key: keyA, year: w0.franchise.clock.year + 1, boot: {} });
    expect(straight.history.at(-1)!.tape.epBy).toBeUndefined();
    // The rulebook changes: next season starts from a bootstrap under the new rules alone, and its offseason keeps only its own film.
    const ruled = setRules(straight, FG1), keyB = epRulesKey(ruledOf(ruled, cfg).game.engine);
    expect(keyB).not.toBe(keyA);
    const j2 = startYear(ruled, cfg);
    expect(j2.season.ep!.key).toBe(keyB);
    expect(j2.context.coaching!.ep).toEqual(j2.season.ep!.boot);
    expect(epSamples(j2.season.ep!.boot)).toBeGreaterThanOrEqual(100);
    const y2 = simYears(ruled, 1, cfg), a2 = y2.adapt!;
    expect(a2.epKey).toBe(keyB);
    expect(epSamples(a2.ep)).toBe(epSamples(y2.history.at(-1)!.tape.ep));
    // A rulebook changed after week 3 of a season: the offseason keeps the film of the games played under the new rules only.
    let m = resumeYear(setRules(w0, FG1), cfg, structuredClone(cp));
    expect(m.season.ep!.key).toBe(keyB);
    while (m.stage !== 'done') m = stepYear(m);
    const kept = epSamples(m.world!.adapt!.ep), whole = epSamples(m.world!.history.at(-1)!.tape.ep);
    expect(m.world!.adapt!.epKey).toBe(keyB);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(whole);
  });

  it('a game played on the league\'s table replays bit for bit from its log alone, and twice is the same game', { timeout: 300_000 }, () => {
    const f = smallFranchise(), [a, b] = f.league.teams.map((t) => t.id) as [string, string], model = film();
    const o = { config: { ...SMALL.game, oneEp: ON }, ep: model, log: true };
    const g = playGame(f, a, b, 99, o), wh = g.log!;
    expect(wh.games[0]!.engine).toHaveLength(3);
    let snaps = 0;
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      expect(stateCheck(replayPlay(wh, i).state), `play ${i}`).toBe(wh.plays[i]![COL.check]);
      snaps++;
    }
    expect(snaps).toBeGreaterThan(20);
    expect(JSON.stringify(playGame(f, a, b, 99, o).log)).toBe(JSON.stringify(wh));
    // Off: the same game as ever, and its log names no table. A config that does not say is the default written out (on as shipped).
    const off = playGame(f, a, b, 99, { config: PLAIN, ep: model, log: true });
    expect(JSON.stringify(playGame(f, a, b, 99, { config: { ...SMALL.game, oneEp: DEFAULT_ONE_EP }, ep: model, log: true }))).toBe(JSON.stringify(playGame(f, a, b, 99, { config: SMALL.game, ep: model, log: true })));
    expect(off.log!.games[0]!.engine).toHaveLength(2);
    expect(JSON.stringify(off.log!.plays)).not.toBe(JSON.stringify(wh.plays));
  });
});

/** The same config with a passer who holds the ball (so a look can be taken a moment after the snap). */
function gameConfigFrozen(cfg: ResolvedConfig): ResolvedConfig {
  return { ...cfg, qb: { ...cfg.qb, policy: 'pocketExpiry' }, sim: { ...cfg.sim, pocketTimerMs: 99999 } };
}

const LONG = !!process.env.LONG;
describe.skipIf(!LONG)('one expected-points source, measured (LONG)', () => {
  it('the same games, only the table differs: the engine\'s placeholder against the league\'s fitted film', { timeout: 7_200_000 }, () => {
    const f = smallFranchise(), teams = f.league.teams.map((t) => t.id), n = Number(process.env.GAMES ?? 40);
    const sets: Record<string, DeepPartial<GameConfig>> = { standard: {}, td9: TD9, fg1: FG1 };
    for (const [name, rules] of Object.entries(sets)) {
      const game = { ...SMALL.game, engine: deepMerge({ clock: { quarterSeconds: 300 } } as GameConfig, rules) as DeepPartial<GameConfig> };
      const model = bootstrapEp(f, game, 5, DEFAULT_ONE_EP.bootstrap.games);
      // The orderings the game guarantees: what fitting under them changes on real bootstrap film (two seeds a rule set).
      for (const [seed, m] of [[5, model], [6, bootstrapEp(f, game, 6, DEFAULT_ONE_EP.bootstrap.games)]] as const) {
        const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, game.engine)), e = leagueEpaConfig(cfg);
        const t = epTable(m, cfg, e), plain = epTable(m, cfg, e, { ...DEFAULT_ONE_EP, fit: { ...DEFAULT_ONE_EP.fit, ordered: false } });
        let gap = 0;
        t.values.forEach((d, i) => d.forEach((r, k) => r.forEach((v, y) => { gap = Math.max(gap, Math.abs(v - plain.values[i]![k]![y]!)); })));
        const line = `[one_ep ordered] ${name} seed ${seed}: ${epSamples(m)} snaps, ${Object.keys(m).length} situations, ${JSON.stringify(m).length} bytes kept; largest change from fitting under the orderings ${gap.toFixed(4)} points`;
        if (process.env.OUT) appendFileSync(process.env.OUT, `${line}\n`);
        expect(gap).toBeLessThan(0.1);
      }
      for (const arm of ['off', 'table', 'on'] as const) {
        const on = arm !== 'off';
        const sum: Record<string, number> = {};
        let pts = 0, run = 0, pass = 0;
        for (let i = 0; i < n; i++) {
          const g = playGame(f, teams[i % teams.length]!, teams[(i + 1 + (i % (teams.length - 1))) % teams.length]!, 1000 + i, { config: { ...game, oneEp: { ...DEFAULT_ONE_EP, enabled: on, cutoffs: arm === 'on' } }, ep: model });
          pts += g.score[0] + g.score[1]; run += g.calls[0].run + g.calls[1].run; pass += g.calls[0].pass + g.calls[1].pass;
          for (const l of Object.values(g.box.lines)) for (const [k, v] of Object.entries(l)) sum[k] = (sum[k] ?? 0) + (v ?? 0);
        }
        const per = (k: string): string => ((sum[k] ?? 0) / (2 * n)).toFixed(1);
        const line = `[one_ep same games] ${name} ${arm} (${n} games, film ${epSamples(model)} snaps): pts ${(pts / (2 * n)).toFixed(1)} passCalls ${(pass / (run + pass)).toFixed(3)} att ${per('pa')} cmp% ${(100 * (sum.pc ?? 0) / Math.max(1, sum.pa ?? 0)).toFixed(1)} ypa ${((sum.py ?? 0) / Math.max(1, sum.pa ?? 0)).toFixed(2)} int ${per('pi')} sacks ${per('sk')} rushAtt ${per('ra')}`;
        console.log(line);
        if (process.env.OUT) appendFileSync(process.env.OUT, `${line}\n`);
      }
    }
    expect(true).toBe(true);
  });

  it('on against off: standard rules, a 9-point touchdown, +3 for a receiver\'s designed run', { timeout: 7_200_000 }, () => {
    const WR_RUN: CustomRule = { name: 'Receiver runs pay', when: [{ id: 'run' }, { id: 'carrierIs', role: 'WR' }], then: { id: 'offensePoints', n: 3 } };
    const sets: Record<string, DeepPartial<GameConfig>> = { standard: {}, td9: TD9, fg1: FG1, wrRun: { customRules: { list: [WR_RUN] } } };
    const years = Number(process.env.YEARS ?? 2);
    const only = process.env.SETS?.split(',');
    for (const [name, rules] of Object.entries(sets)) {
      if (only && !only.includes(name)) continue;
      for (const on of [false, true]) {
        const cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 300 } }, oneEp: { ...DEFAULT_ONE_EP, enabled: on } } };
        let w: LeagueWorld = setRules(newWorld(smallFranchise(), { adaptive: true }), rules);
        const rows: string[] = [];
        for (let y = 0; y < years; y++) {
          w = simYears(w, 1, cfg);
          const s = w.history[w.history.length - 1]!, tape = s.tape!;
          let run = 0, pass = 0, go = 0, fg = 0, punt = 0, wr = 0, carries = 0;
          for (const [k, l] of Object.entries(tape.decisions ?? {})) if (k.startsWith('fourth@')) { if (k.endsWith('|go')) go += l[0]!; else if (k.endsWith('|fieldGoal')) fg += l[0]!; else punt += l[0]!; }
          const recs = Object.values(s.records);
          run = recs.reduce((t, r) => t + r[5], 0) / (100 * recs.length); pass = 1 - run;
          for (const [k, l] of Object.entries(tape.carriers)) { carries += l[0]!; if (k.startsWith('WR')) wr += l[0]!; }
          const pts = recs.reduce((t, r) => t + r[3], 0) / recs.reduce((t, r) => t + r[0] + r[1] + r[2], 0);
          rows.push(`y${y + 1} pts ${pts.toFixed(1)} pass ${(pass / (run + pass)).toFixed(3)} go ${(go / Math.max(1, go + fg + punt)).toFixed(3)} fg ${(fg / Math.max(1, go + fg + punt)).toFixed(3)} (4th ${go + fg + punt}) wrBall ${(wr / Math.max(1, carries)).toFixed(3)}`);
        }
        const line = `[one_ep] ${name} ${on ? 'on ' : 'off'}: ${rows.join(' | ')}`;
        console.log(line);
        if (process.env.OUT) appendFileSync(process.env.OUT, `${line}\n`);
      }
    }
    expect(true).toBe(true);
  });
});
