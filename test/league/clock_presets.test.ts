import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CLOCK, DEFAULT_GAME_CONFIG, afterPlay, aiSnapSeconds, aiWantsTimeout, applyPlay, beforeSnap, callContext, callDefense, callOffense, callTimeout,
  clockEventOfKick, clockEventOfPlay, deepMerge, defenseLayer, extraPoint, fieldGoal, fourthDownCall, kickoff, playSetupOf, punt, resolveConfig, runPlay,
  secondsLeftInGame, secondsLeftInHalf, startClock, startSeries, type DeepPartial, type GameClock, type GameConfig,
} from '../../engine/src';
import { CLOCK_PRESETS, NFL_CLOCK, clockPreset, clockPresetLabel, presetClock } from '../../src/league/clock_presets';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league/config';
import { leagueLayerOf } from '../../src/league/designs';
import { CLOCK_STANDARD, CUSTOM_PRESET, RULEBOOK, ruleChanges, ruleValue, ruleWords, standardOf, withRule } from '../../src/league/rulebook';
import { leagueFor, withLeague } from '../../src/league/saved';
import { ruleEdits } from '../../src/league/insight/model';
import { smallFranchise } from './fixtures';

const clockRule = RULEBOOK.find((r) => r.id === 'clock')!;

describe('clock presets', () => {
  it('scale from the NFL base: the engine standard clock at 15-minute quarters', () => {
    expect(NFL_CLOCK).toEqual({ ...DEFAULT_CLOCK, quarterSeconds: 900 });
    // The base values the scaling multiplies (a retune of the engine's clock moves every preset: re-measure the snaps).
    expect([NFL_CLOCK.playClockSeconds, NFL_CLOCK.playClockAfterStopSeconds, NFL_CLOCK.minPlaySeconds]).toEqual([40, 25, 4.5]);
    expect(NFL_CLOCK.ai).toEqual({ normalSeconds: 38, hurrySeconds: 8, milkSeconds: 38, lateSeconds: 240, timeoutsWithinSeconds: 120 });
    expect([NFL_CLOCK.twoMinuteWarningSeconds, NFL_CLOCK.outOfBoundsStopsWithin]).toEqual([120, { firstHalf: 120, secondHalf: 300 }]);
    // 15 minutes at the NFL's pace is the NFL clock, with a 10-minute overtime.
    const full = deepMerge(DEFAULT_CLOCK, clockPreset(15, 1) as typeof DEFAULT_CLOCK);
    expect(full).toEqual({ ...NFL_CLOCK, overtime: { ...NFL_CLOCK.overtime, periodSeconds: 600 } });
  });

  it('windows scale with the quarter; pace scales the time each snap uses', () => {
    expect(clockPreset(7.5, 0.67)).toEqual({
      quarterSeconds: 450, playClockSeconds: 27, playClockAfterStopSeconds: 17,
      twoMinuteWarningSeconds: 60, outOfBoundsStopsWithin: { firstHalf: 60, secondHalf: 150 },
      minPlaySeconds: 3.02, kickSeconds: { punt: 5.36, fieldGoal: 2.68, kickoffReturn: 4.02 },
      ai: { normalSeconds: 25, hurrySeconds: 5, milkSeconds: 25, lateSeconds: 120, timeoutsWithinSeconds: 60 },
      overtime: { periodSeconds: 450 },
    });
    const ten = clockPreset(10, 1);
    expect([ten.quarterSeconds, ten.ai?.lateSeconds, ten.ai?.timeoutsWithinSeconds, ten.twoMinuteWarningSeconds, ten.outOfBoundsStopsWithin]).toEqual([600, 160, 80, 80, { firstHalf: 80, secondHalf: 200 }]);
    expect([ten.playClockSeconds, ten.ai?.normalSeconds, ten.minPlaySeconds, ten.overtime?.periodSeconds]).toEqual([40, 38, 4.5, 600]);
    // Today's short game: the NFL windows at 5 minutes, nothing else changed.
    const today = clockPreset(5, 1, { scaleWindows: false });
    expect(deepMerge(DEFAULT_CLOCK, today as typeof DEFAULT_CLOCK)).toEqual(DEFAULT_CLOCK);
    // The hurry-up never snaps instantly; overtime never runs past 10 minutes.
    expect(clockPreset(5, 0.05).ai?.hurrySeconds).toBe(1);
    expect(clockPreset(20, 1).overtime?.periodSeconds).toBe(600);
    expect(() => clockPreset(0, 1)).toThrow();
    expect(() => clockPreset(5, 0)).toThrow();
  });

  it('the list J tries, each with its measured snaps in its label', () => {
    expect(CLOCK_PRESETS.map((p) => [p.name, p.quarterMinutes, p.pace, p.scaleWindows])).toEqual([
      ['Full (15, NFL)', 15, 1, true], ['10 min, fast clock', 10, 0.67, true], ['10 min', 10, 1, true], ['7.5 min, fast clock', 7.5, 0.67, true],
      ['7.5 min', 7.5, 1, true], ['5 min, fast clock', 5, 0.5, true], ["Today's 5 min (unscaled)", 5, 1, false],
    ]);
    expect(new Set(CLOCK_PRESETS.map((p) => p.id)).size).toBe(CLOCK_PRESETS.length);
    expect(clockPresetLabel(CLOCK_PRESETS.find((p) => p.id === 'q7.5')!)).toBe('7.5 min · ~69 snaps');
  });
});

describe('the game-clock rule', () => {
  it('is standard when unset (the rulebook writes no clock) and round-trips every preset', () => {
    expect(standardOf(clockRule)).toBe(CLOCK_STANDARD);
    expect(withRule({}, clockRule, CLOCK_STANDARD)).toEqual({});
    for (const p of CLOCK_PRESETS) {
      const rules = withRule({ sport: { series: { downsPerSeries: 3 } } }, clockRule, p.id);
      expect(rules.clock).toEqual(presetClock(p));
      expect(rules.sport?.series?.downsPerSeries).toBe(3);
      expect(ruleValue(rules, clockRule)).toBe(p.id);
      // As saved and loaded (keys in any order), still the same preset.
      const stored = JSON.parse(JSON.stringify(rules, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v))) as DeepPartial<GameConfig>;
      expect(ruleValue(stored, clockRule)).toBe(p.id);
      expect(withRule(rules, clockRule, CLOCK_STANDARD)).toEqual({ sport: { series: { downsPerSeries: 3 } } });
    }
    // A clock no preset writes reads as custom, and a custom pick leaves the rules alone.
    const odd: DeepPartial<GameConfig> = { clock: { quarterSeconds: 123 } };
    expect(ruleValue(odd, clockRule)).toBe(CUSTOM_PRESET);
    expect(ruleWords(clockRule, CUSTOM_PRESET)).toBe('Custom');
    expect(withRule(odd, clockRule, CUSTOM_PRESET)).toBe(odd);
  });

  it('a change reads as one line, in the rulebook and in the insight model', () => {
    const rules = withRule({}, clockRule, 'q7.5');
    expect(ruleChanges({}, rules).map((c) => c.text)).toEqual(['Game clock: Standard (sim 15 min, screen 5 min) → 7.5 min · ~69 snaps']);
    expect(ruleEdits({}, rules)).toEqual([{ label: 'Game clock', before: 'Standard (sim 15 min, screen 5 min)', after: '7.5 min · ~69 snaps' }]);
  });

  it('the simmed league and the screen play one clock: the league rulebook', () => {
    const state0 = smallFranchise();
    const withClock = (v: string) => withLeague(state0, { ...leagueFor(state0), rules: withRule({}, clockRule, v) });
    // The sim: the league's rules over the sim's engine (runner.ts startYear, match.ts); the screen: the same rules over the engine's defaults (hub/season.ts).
    const sim = (rules: DeepPartial<GameConfig>) => deepMerge(deepMerge(DEFAULT_GAME_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG.game.engine), rules).clock;
    const screen = (s: ReturnType<typeof withClock>) => deepMerge(DEFAULT_GAME_CONFIG, leagueLayerOf(s)).clock;
    for (const p of CLOCK_PRESETS) {
      const s = withClock(p.id);
      expect(screen(s)).toEqual(sim(leagueFor(s).rules));
      expect(screen(s).quarterSeconds).toBe(p.quarterMinutes * 60);
    }
    // The standard is unchanged for now (J picks after testing): the sim at 15 minutes, the screen at 5.
    const std = withClock(CLOCK_STANDARD);
    expect(sim(leagueFor(std).rules).quarterSeconds).toBe(900);
    expect(screen(std).quarterSeconds).toBe(300);
  });
});

/** The share of snaps the AI offense snaps on its hurry-up tempo, over AI-vs-AI games on the engine's own loop. */
function hurryShare(clock: DeepPartial<GameConfig['clock']>, seeds: readonly number[]): { snaps: number; hurry: number } {
  let snaps = 0, hurry = 0;
  for (const seed of seeds) {
    const base = deepMerge(DEFAULT_GAME_CONFIG, { clock } as DeepPartial<GameConfig>);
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
    const seeds = [1, 2, 3, 4];
    const full = hurryShare(clockPreset(15, 1), seeds);
    const short = hurryShare(clockPreset(7.5, 1), seeds);
    const unscaled = hurryShare(clockPreset(5, 1, { scaleWindows: false }), seeds);
    // Seeds 1–4 (2026-12-11): 15 min 21% hurry-up, 7.5 min scaled 20%, 5 min at NFL windows 49% (30 seeds: 20%, 23%, 49%).
    expect(Math.abs(short.hurry - full.hurry)).toBeLessThan(0.05);
    expect(unscaled.hurry - full.hurry).toBeGreaterThan(0.15);
    expect(short.snaps).toBeLessThan(full.snaps * 0.65);
  }, 60_000);
});
