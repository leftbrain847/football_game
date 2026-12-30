import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CLOCK, DEFAULT_GAME_CONFIG, DEFAULT_SPECIAL_TEAMS, afterPlay, aiSnapSeconds, aiWantsTimeout, applyPlay, beforeSnap, callContext, callDefense, callOffense, callTimeout,
  clockEventOfKick, clockEventOfPlay, deepMerge, defenseLayer, extraPoint, fieldGoal, fourthDownCall, kickoff, playSetupOf, punt, resolveConfig, runPlay,
  secondsLeftInGame, secondsLeftInHalf, startClock, startSeries, type ClockConfig, type DeepPartial, type GameClock, type GameConfig,
} from '../../engine/src';
import { CLOCK_PRESETS, NFL_CLOCK, clockPreset, clockPresetLabel, presetLayer } from '../../src/league/clock_presets';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league/config';
import { leagueLayerOf } from '../../src/league/designs';
import { CLOCK_STANDARD, CUSTOM_PRESET, RULEBOOK, ruleChanges, ruleValue, ruleWords, standardOf, withRule, withRules } from '../../src/league/rulebook';
import { leagueFor, leagueOf, withLeague, worldOf } from '../../src/league/saved';
import { ruleEdits } from '../../src/league/insight/model';
import { SANDBOX_PRESETS, applySandbox, rulebookPart, withPreset } from '../../src/league/sandbox';
import { applySetup } from '../../src/league/lab/setup';
import { pendingJobs, startYear } from '../../src/league/runner';
import { startJob } from '../../src/league/season';
import { INFLUENCES, whatChanged } from '../../src/league/warehouse/influences';
import type { SeasonRollup } from '../../src/league/warehouse';
import type { EpModel } from '../../src/league/adapt/epa';
import { epStarting, ruledOf, type LeagueWorld } from '../../src/league/world';
import { smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';

const clockRule = RULEBOOK.find((r) => r.id === 'clock')!;
const clockOf = (l: DeepPartial<GameConfig>): DeepPartial<ClockConfig> => l.clock!;

describe('clock presets', () => {
  it('scale from the NFL base: the engine standard clock at 15-minute quarters', () => {
    expect(NFL_CLOCK).toEqual({ ...DEFAULT_CLOCK, quarterSeconds: 900 });
    // The base values the scaling multiplies (a retune of the engine's clock moves every preset: re-measure the snaps).
    expect([NFL_CLOCK.playClockSeconds, NFL_CLOCK.playClockAfterStopSeconds, NFL_CLOCK.minPlaySeconds]).toEqual([40, 25, 4.5]);
    expect(NFL_CLOCK.ai).toEqual({ normalSeconds: 38, hurrySeconds: 8, milkSeconds: 38, lateSeconds: 240, timeoutsWithinSeconds: 120 });
    expect([NFL_CLOCK.twoMinuteWarningSeconds, NFL_CLOCK.outOfBoundsStopsWithin]).toEqual([120, { firstHalf: 120, secondHalf: 300 }]);
    expect([DEFAULT_SPECIAL_TEAMS.fourthDown.desperation.secondsLeft, DEFAULT_SPECIAL_TEAMS.twoPoint.lateSeconds]).toEqual([240, 900]);
    // 15 minutes at the NFL's pace is the NFL game, with a 10-minute overtime.
    const full = deepMerge(DEFAULT_GAME_CONFIG, clockPreset(15, 1));
    expect(full.clock).toEqual({ ...NFL_CLOCK, overtime: { ...NFL_CLOCK.overtime, periodSeconds: 600 } });
    expect(full.specialTeams).toEqual(DEFAULT_SPECIAL_TEAMS);
  });

  it('windows scale with the quarter (the special teams\' too); pace scales the time each snap uses', () => {
    expect(clockPreset(7.5, 0.67)).toEqual({
      clock: {
        quarterSeconds: 450, playClockSeconds: 27, playClockAfterStopSeconds: 17,
        twoMinuteWarningSeconds: 60, outOfBoundsStopsWithin: { firstHalf: 60, secondHalf: 150 },
        minPlaySeconds: 3.02, kickSeconds: { punt: 5.36, fieldGoal: 2.68, kickoffReturn: 4.02 },
        ai: { normalSeconds: 25, hurrySeconds: 5, milkSeconds: 25, lateSeconds: 120, timeoutsWithinSeconds: 60 },
        overtime: { periodSeconds: 450 },
      },
      specialTeams: { fourthDown: { desperation: { secondsLeft: 120 } }, twoPoint: { lateSeconds: 450 } },
    });
    const ten = clockOf(clockPreset(10, 1));
    expect([ten.quarterSeconds, ten.ai?.lateSeconds, ten.ai?.timeoutsWithinSeconds, ten.twoMinuteWarningSeconds, ten.outOfBoundsStopsWithin]).toEqual([600, 160, 80, 80, { firstHalf: 80, secondHalf: 200 }]);
    expect([ten.playClockSeconds, ten.ai?.normalSeconds, ten.minPlaySeconds, ten.overtime?.periodSeconds]).toEqual([40, 38, 4.5, 600]);
    // Today's short game: the NFL windows at 5 minutes, nothing else changed (the special teams' windows left to the engine).
    const today = clockPreset(5, 1, { scaleWindows: false });
    expect(deepMerge(DEFAULT_GAME_CONFIG, today)).toEqual(DEFAULT_GAME_CONFIG);
    expect(clockPreset(20, 1).clock?.overtime?.periodSeconds).toBe(600);
    expect(() => clockPreset(0, 1)).toThrow();
    expect(() => clockPreset(5, 0)).toThrow();
  });

  it('floors: every clock and tempo value at least 1 s, no window longer than the quarter (scaled or not)', () => {
    for (const [q, pace, scaleWindows] of [[5, 0.01, true], [0.5, 0.01, false], [1, 1, false], [2, 0.05, true], [15, 0.001, false]] as const) {
      const l = clockPreset(q, pace, { scaleWindows }), c = clockOf(l), Q = c.quarterSeconds!;
      for (const v of [c.playClockSeconds, c.playClockAfterStopSeconds, c.minPlaySeconds, c.kickSeconds?.punt, c.kickSeconds?.fieldGoal, c.kickSeconds?.kickoffReturn, c.ai?.normalSeconds, c.ai?.hurrySeconds, c.ai?.milkSeconds]) expect(v, `${q}/${pace}`).toBeGreaterThanOrEqual(1);
      const windows = [c.twoMinuteWarningSeconds!, c.outOfBoundsStopsWithin?.firstHalf, c.outOfBoundsStopsWithin?.secondHalf, c.ai?.lateSeconds, c.ai?.timeoutsWithinSeconds, c.overtime?.periodSeconds, l.specialTeams?.fourthDown?.desperation?.secondsLeft, l.specialTeams?.twoPoint?.lateSeconds];
      for (const v of windows.filter((x) => x !== undefined)) expect(v, `${q}/${pace}`).toBeLessThanOrEqual(Q);
    }
    expect(clockOf(clockPreset(1, 1, { scaleWindows: false })).outOfBoundsStopsWithin).toEqual({ firstHalf: 60, secondHalf: 60 });
  });

  it('the list J tries, each with its measured snaps in its label', () => {
    expect(CLOCK_PRESETS.map((p) => [p.name, p.quarterMinutes, p.pace, p.scaleWindows])).toEqual([
      ['Full (15, pro)', 15, 1, true], ['10 min, fast clock', 10, 0.67, true], ['10 min', 10, 1, true], ['7.5 min, fast clock', 7.5, 0.67, true],
      ['7.5 min', 7.5, 1, true], ['5 min, fast clock', 5, 0.5, true], ["Today's 5 min (unscaled)", 5, 1, false],
    ]);
    expect(new Set(CLOCK_PRESETS.map((p) => p.id)).size).toBe(CLOCK_PRESETS.length);
    expect(clockPresetLabel(CLOCK_PRESETS.find((p) => p.id === 'q7.5')!)).toMatch(/^7\.5 min · ~\d+ snaps$/);
  });
});

describe('the game-clock rule', () => {
  it('is standard when unset (the rulebook writes no clock) and round-trips every preset', () => {
    expect(standardOf(clockRule)).toBe(CLOCK_STANDARD);
    expect(withRule({}, clockRule, CLOCK_STANDARD)).toEqual({});
    const downs3 = { sport: { series: { downsPerSeries: 3 } } };
    for (const p of CLOCK_PRESETS) {
      const rules = withRule(downs3, clockRule, p.id);
      expect(rules).toEqual(deepMerge(downs3 as GameConfig, presetLayer(p) as GameConfig));
      expect(ruleValue(rules, clockRule)).toBe(p.id);
      // As saved and loaded (keys in any order), still the same preset.
      const stored = JSON.parse(JSON.stringify(rules, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v))) as DeepPartial<GameConfig>;
      expect(ruleValue(stored, clockRule)).toBe(p.id);
      expect(withRule(rules, clockRule, CLOCK_STANDARD)).toEqual(downs3);
    }
    // From one preset to another: nothing of the first is left (the unscaled one writes no special-teams windows).
    expect(withRule(withRule({}, clockRule, 'q7.5'), clockRule, 'q5-today')).toEqual(presetLayer(CLOCK_PRESETS.find((p) => p.id === 'q5-today')!));
    // A clock no preset writes reads as custom, and a custom pick leaves the rules alone.
    const odd: DeepPartial<GameConfig> = { clock: { quarterSeconds: 123 } };
    expect(ruleValue(odd, clockRule)).toBe(CUSTOM_PRESET);
    expect(ruleWords(clockRule, CUSTOM_PRESET)).toBe('Custom');
    expect(withRule(odd, clockRule, CUSTOM_PRESET)).toBe(odd);
    expect(withRules(odd, { clock: CUSTOM_PRESET })).toEqual(odd);
  });

  it('a custom clock (a preset from before a retune) survives every rebuild of the rulebook', () => {
    // A 7.5-minute preset as stored before some retune: one value off what the preset writes today.
    const old = deepMerge(withRule({ sport: { series: { downsPerSeries: 3 } } }, clockRule, 'q7.5') as GameConfig, { clock: { ai: { normalSeconds: 33 } } } as GameConfig) as DeepPartial<GameConfig>;
    expect(ruleValue(old, clockRule)).toBe(CUSTOM_PRESET);
    expect(rulebookPart(old)).toEqual(old);
    expect(withPreset({ rules: old, sandbox: {} }, SANDBOX_PRESETS[0]!).rules.clock).toEqual(old.clock);
    const state = smallFranchise(), w = { ...worldOf(state), rules: old };
    expect(applySandbox(w, {}).rules.clock).toEqual(old.clock);
    expect(applySandbox(w, {}).rules.specialTeams).toEqual(old.specialTeams);
    const set = applySetup(withLeague(state, { ...leagueFor(state), rules: old }), {}, { clock: CUSTOM_PRESET, downs: 4 });
    expect(leagueOf(set)!.rules.clock).toEqual(old.clock);
    expect(leagueOf(set)!.rules.sport).toBeUndefined();
  });

  it('a change reads as one line: the rulebook, the insight model, and the what-changed facts', () => {
    const rules = withRule({}, clockRule, 'q7.5'), after = ruleWords(clockRule, 'q7.5'), before = 'Standard (sim 15 min, screen 5 min)';
    expect(ruleChanges({}, rules).map((c) => c.text)).toEqual([`Game clock: ${before} → ${after}`]);
    expect(ruleEdits({}, rules)).toEqual([{ label: 'Game clock', before, after }]);
    const roll = (season: number, r: DeepPartial<GameConfig>) => ({ season, rules: r }) as unknown as SeasonRollup;
    const facts = whatChanged([roll(2030, {}), roll(2031, withRule({ sport: { series: { downsPerSeries: 3 } } }, clockRule, 'q7.5')), roll(2032, {})], { from: 2030, to: 2032 }, { influences: INFLUENCES.filter((i) => i.id === 'rules') });
    expect(facts.map((f) => [f.season, f.subject, f.evidence.before, f.evidence.after])).toEqual([
      [2031, 'clock', before, after], [2031, 'sport.series.downsPerSeries', 'standard', '3'],
      [2032, 'clock', after, before], [2032, 'sport.series.downsPerSeries', '3', 'standard'],
    ]);
    expect(facts[0]!.text).toBe(`Season 2031 changed the game clock from ${before} to ${after}.`);
  });

  it('the simmed league and the screen play one clock: the league rulebook, regular season and playoffs', () => {
    const state0 = smallFranchise(), cfg = quickLearn(DEFAULT_LEAGUE_SIM_CONFIG);
    // The practice film a new league learns its expected points from, played once and handed to every league here: this
    // reads each year's clock and kicking rules, which the film never touches.
    let film: EpModel | undefined;
    const learned = (w: LeagueWorld): LeagueWorld => {
      const run = epStarting(w, ruledOf(w, cfg).game, film);
      for (;;) { const r = run.next(); if (r.done) { film ??= r.value.ep!.boot; return r.value; } }
    };
    for (const v of [...CLOCK_PRESETS.map((p) => p.id), CLOCK_STANDARD]) {
      const state = withLeague(state0, { ...leagueFor(state0), rules: withRule({}, clockRule, v) });
      // The sim: the year as the runner starts it (startYear merges the league's rules), a game as the stepper starts it.
      // States its config (./quick_learn.ts): a small bootstrap, the one expected-points table still on. It reads each year's clock.
      const year = startYear(learned(worldOf(state)), cfg);
      const job = pendingJobs(year)[0]!;
      // A playoff game: the same job with the overtime the playoffs add (season.ts playoffJob).
      const playoff = { ...job, engine: { clock: { overtime: { rule: 'bothPossess' as const, maxPeriods: DEFAULT_LEAGUE_SIM_CONFIG.playoffs.overtimePeriods } } } };
      for (const j of [job, playoff]) {
        const sim = startJob(year.context, j).view().base;
        // The screen: the league's rules (leagueLayerOf) with the game's own overrides, on the engine's defaults (client franchise/season.ts).
        const screen = deepMerge(DEFAULT_GAME_CONFIG, deepMerge(leagueLayerOf(state) as GameConfig, (j.engine ?? {}) as GameConfig));
        if (v === CLOCK_STANDARD) {
          // The standard is unchanged for now (J picks after testing): the sim at 15 minutes, the screen at 5.
          expect([sim.clock.quarterSeconds, screen.clock.quarterSeconds]).toEqual([900, 300]);
          continue;
        }
        expect(screen.clock, v).toEqual(sim.clock);
        expect(screen.specialTeams, v).toEqual(sim.specialTeams);
        const p = CLOCK_PRESETS.find((x) => x.id === v)!;
        expect(sim.clock.quarterSeconds).toBe(p.quarterMinutes * 60);
        expect(sim.clock.overtime.periodSeconds).toBe(presetLayer(p).clock!.overtime!.periodSeconds);
        if (j === playoff) expect([sim.clock.overtime.rule, sim.clock.overtime.maxPeriods]).toEqual(['bothPossess', DEFAULT_LEAGUE_SIM_CONFIG.playoffs.overtimePeriods]);
      }
    }
  });
});

/** The share of snaps the AI offense snaps on its hurry-up tempo, over AI-vs-AI games on the engine's own loop. */
function hurryShare(layer: DeepPartial<GameConfig>, seeds: readonly number[]): { snaps: number; hurry: number } {
  let snaps = 0, hurry = 0;
  for (const seed of seeds) {
    const base = deepMerge(DEFAULT_GAME_CONFIG, layer);
    const cfg = resolveConfig(base);
    let series = startSeries(cfg), clk: GameClock = startClock(series, cfg);
    const step = (after: typeof series, ev: ReturnType<typeof clockEventOfKick>): void => { clk = afterPlay(series, after, clk, ev, cfg); series = after; };
    for (let n = 1; n <= 1000 && clk.phase !== 'final'; n++) {
      const s = (Math.imul(seed, 7919) + n) >>> 0;
      for (const team of [series.drive.offense === 0 ? 1 : 0, series.drive.offense] as const) if (aiWantsTimeout(series, clk, team, cfg)) clk = callTimeout(clk, team, cfg);
      // The tempo the AI picks (aiSnapSeconds): hurrying = trailing or level late, or the first half ending.
      const A = cfg.clock.ai, off = series.drive.offense, lead = series.score[off] - series.score[off === 0 ? 1 : 0];
      const late = secondsLeftInGame(clk, cfg) <= A.lateSeconds, halfEnding = clk.quarter <= cfg.clock.quarters / 2 && secondsLeftInHalf(clk, cfg) <= A.timeoutsWithinSeconds;
      const hurrying = late ? lead <= 0 : halfEnding;
      ({ series, clock: clk } = beforeSnap(series, clk, aiSnapSeconds(series, clk, cfg), cfg));
      if (clk.phase === 'final') break;
      if (series.drive.down >= cfg.sport.series.downsPerSeries) {
        const call = fourthDownCall(series, cfg, callContext(clk, cfg));
        if (call !== 'go') {
          const k = call === 'punt' ? punt(series, cfg, s * 17) : fieldGoal(series, cfg, s * 17);
          step(k.series, clockEventOfKick(k.kick, cfg));
          if (k.kick.good && call === 'fieldGoal') { const ko = kickoff(series, cfg, s * 31); step(ko.series, clockEventOfKick(ko.kick, cfg)); }
          continue;
        }
      }
      const setup = playSetupOf(series, s);
      const pc = resolveConfig(base, defenseLayer(callDefense(setup, base, s * 7)));
      const { state } = runPlay({ config: pc, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: callOffense(setup, base, s * 13) } }, { tick: 1, input: { type: 'snap' } }], log: false });
      snaps++;
      if (hurrying) hurry++;
      const after = applyPlay(series, state, pc);
      step(after, clockEventOfPlay(series, after, state, pc));
      const out = series.last?.outcome, over = (): boolean => (clk as GameClock).phase === 'final';
      if (out === 'touchdown' && !over()) { const x = extraPoint(series, cfg, s * 19); step(x.series, clockEventOfKick(x.kick, cfg)); }
      if ((out === 'touchdown' || out === 'safety') && !over()) { const ko = kickoff(series, cfg, s * 31); step(ko.series, clockEventOfKick(ko.kick, cfg)); }
    }
  }
  return { snaps: snaps / seeds.length, hurry: hurry / snaps };
}

describe('clock presets, measured (few seeds: the full grid is 30 games a preset)', () => {
  it('a 7.5-minute game with scaled windows hurries about as often as a full one; at NFL windows the 5-minute game of today is far more hurry-up', () => {
    // Twelve seeds (was four; the limits are the same): with real tackling the gap over four is 7 points of luck.
    const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
    const full = hurryShare(clockPreset(15, 1), seeds);
    const short = hurryShare(clockPreset(7.5, 1), seeds);
    const unscaled = hurryShare(clockPreset(5, 1, { scaleWindows: false }), seeds);
    // Seeds 1–4 (2026-12-11): 15 min 21% hurry-up, 7.5 min scaled 20%, 5 min at NFL windows 49% (30 seeds: 20%, 23%, 49%).
    expect(Math.abs(short.hurry - full.hurry)).toBeLessThan(0.05);
    expect(unscaled.hurry - full.hurry).toBeGreaterThan(0.15);
    expect(short.snaps).toBeLessThan(full.snaps * 0.65);
  }, 60_000);
});
