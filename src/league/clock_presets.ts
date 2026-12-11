/**
 * Game-clock presets (J, 2026-12-11; docs/decisions/clock_presets.md): two levers decide how many snaps a game has,
 * the quarter length and the pace (how much game clock each snap uses). A preset sets both so that a short game still
 * plays like a full one in its situations: hurry-up against hurry-up, running out the clock against running out the
 * clock, in about the same share of snaps as a 15-minute game.
 *
 * Two scalings, both from the NFL base (the engine's `DEFAULT_CLOCK`, whose tempos and late-game windows are the NFL's
 * for 15-minute quarters):
 * - the late-game windows (the AI's hurry and timeout windows, the two-minute warning, out-of-bounds stops) scale with
 *   the quarter, by quarterSeconds / 900: at NFL windows a 5-minute game is about half hurry-up;
 * - the pace k multiplies the time each snap uses: the play clocks, the AI's snap tempos (hurrying never below
 *   `minHurrySeconds`), the shortest play and the kicks.
 * Overtime runs a full quarter, never more than the NFL's 10 minutes. Pure: no clock, no I/O.
 */
import { DEFAULT_CLOCK, type ClockConfig, type DeepPartial } from '../../engine/src';

/** The constants the scaling reads. */
export const CLOCK_PRESET_CONFIG = {
  /** The quarter the base windows are set for: the NFL's 15 minutes, in s. */
  nflQuarterSeconds: 900,
  /** Longest overtime period: the NFL's 10 minutes, in s. */
  maxOvertimeSeconds: 600,
  /** The AI's hurry-up never snaps with less than this used, in s (a fast pace would round it to 0). */
  minHurrySeconds: 1,
  /** Play and kick times are kept to this many steps a second (0.01 s). */
  stepsPerSecond: 100,
};

/**
 * The NFL base the presets scale: the engine's standard clock (its play clocks, AI tempos, play and kick times and
 * late-game windows are the NFL's), at the NFL's quarter length.
 */
export const NFL_CLOCK: ClockConfig = { ...DEFAULT_CLOCK, quarterSeconds: CLOCK_PRESET_CONFIG.nflQuarterSeconds };

export interface ClockPresetOptions {
  /** Scale the late-game windows with the quarter (default true). False: the NFL's windows at any length (today's short game). */
  scaleWindows?: boolean;
}

/**
 * The clock for `quarterMinutes`-minute quarters at pace `pace` (1 = the NFL's; 0.5 = each snap uses half the game
 * clock), as overrides on the engine's clock (`GameConfig.clock`). Throws on a quarter or pace that isn't positive.
 */
export function clockPreset(quarterMinutes: number, pace: number, o: ClockPresetOptions = {}): DeepPartial<ClockConfig> {
  if (!(quarterMinutes > 0) || !(pace > 0)) throw new Error(`a clock preset needs a positive quarter and pace (got ${quarterMinutes} min, pace ${pace})`);
  const C = CLOCK_PRESET_CONFIG, B = NFL_CLOCK;
  const q = Math.round(quarterMinutes * 60);
  const w = o.scaleWindows === false ? 1 : q / C.nflQuarterSeconds;
  const win = (s: number): number => Math.round(s * w);
  const tempo = (s: number): number => Math.round(s * pace);
  const secs = (s: number): number => Math.round(s * pace * C.stepsPerSecond) / C.stepsPerSecond;
  return {
    quarterSeconds: q,
    playClockSeconds: tempo(B.playClockSeconds),
    playClockAfterStopSeconds: tempo(B.playClockAfterStopSeconds),
    twoMinuteWarningSeconds: B.twoMinuteWarningSeconds === null ? null : win(B.twoMinuteWarningSeconds),
    outOfBoundsStopsWithin: { firstHalf: win(B.outOfBoundsStopsWithin.firstHalf), secondHalf: win(B.outOfBoundsStopsWithin.secondHalf) },
    minPlaySeconds: secs(B.minPlaySeconds),
    kickSeconds: { punt: secs(B.kickSeconds.punt), fieldGoal: secs(B.kickSeconds.fieldGoal), kickoffReturn: secs(B.kickSeconds.kickoffReturn) },
    ai: {
      normalSeconds: tempo(B.ai.normalSeconds),
      hurrySeconds: Math.max(C.minHurrySeconds, tempo(B.ai.hurrySeconds)),
      milkSeconds: tempo(B.ai.milkSeconds),
      lateSeconds: win(B.ai.lateSeconds),
      timeoutsWithinSeconds: win(B.ai.timeoutsWithinSeconds),
    },
    overtime: { periodSeconds: Math.min(q, C.maxOvertimeSeconds) },
  };
}

export interface ClockPreset {
  /** Stable id (what a league's rulebook choice stores). */
  id: string;
  name: string;
  quarterMinutes: number;
  pace: number;
  scaleWindows: boolean;
  /**
   * Scrimmage snaps a game, both teams, measured 2026-12-11: 30 AI-vs-AI games (seeds 1–30) on the engine's own loop
   * (`engine/tune/stats.ts` simMatch). A label, not a rule: retuning the engine moves it.
   */
  snaps: number;
}

/** The presets J tries (J, 2026-12-11), longest game first. The last is today's short game, for comparison only. */
export const CLOCK_PRESETS: readonly ClockPreset[] = [
  { id: 'q15', name: 'Full (15, NFL)', quarterMinutes: 15, pace: 1, scaleWindows: true, snaps: 129 },
  { id: 'q10-fast', name: '10 min, fast clock', quarterMinutes: 10, pace: 0.67, scaleWindows: true, snaps: 126 },
  { id: 'q10', name: '10 min', quarterMinutes: 10, pace: 1, scaleWindows: true, snaps: 89 },
  { id: 'q7.5-fast', name: '7.5 min, fast clock', quarterMinutes: 7.5, pace: 0.67, scaleWindows: true, snaps: 96 },
  { id: 'q7.5', name: '7.5 min', quarterMinutes: 7.5, pace: 1, scaleWindows: true, snaps: 69 },
  { id: 'q5-fast', name: '5 min, fast clock', quarterMinutes: 5, pace: 0.5, scaleWindows: true, snaps: 82 },
  { id: 'q5-today', name: "Today's 5 min (unscaled)", quarterMinutes: 5, pace: 1, scaleWindows: false, snaps: 62 },
];

/** A preset's clock (overrides on `GameConfig.clock`). */
export const presetClock = (p: ClockPreset): DeepPartial<ClockConfig> => clockPreset(p.quarterMinutes, p.pace, { scaleWindows: p.scaleWindows });

/** A preset in words, with its measured snaps: "7.5 min · ~69 snaps". */
export const clockPresetLabel = (p: ClockPreset): string => `${p.name} · ~${p.snaps} snaps`;
