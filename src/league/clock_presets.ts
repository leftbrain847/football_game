/**
 * Game-clock presets (J, 2026-12-11; docs/decisions/clock_presets.md): two levers decide how many snaps a game has,
 * the quarter length and the pace (how much game clock each snap uses). A preset sets both so that a short game still
 * plays like a full one in its situations: hurry-up against hurry-up, running out the clock against running out the
 * clock, in about the same share of snaps as a 15-minute game.
 *
 * Two scalings, both from the NFL base (the engine's `DEFAULT_CLOCK` and `DEFAULT_SPECIAL_TEAMS`, whose tempos and
 * late-game windows are the NFL's for 15-minute quarters):
 * - the late-game windows scale with the quarter, by quarterSeconds / 900: the AI's hurry and timeout windows, the
 *   two-minute warning, out-of-bounds stops, and the special teams' "late" (fourth-down desperation, going for two).
 *   At NFL windows a 5-minute game is about half hurry-up;
 * - the pace k multiplies the time each snap uses: the play clocks, the AI's snap tempos, the shortest play and the kicks.
 * Floors: every clock and tempo value is at least `minSeconds`; no window is longer than the quarter. Overtime runs a
 * full quarter, never more than the NFL's 10 minutes. Pure: no clock, no I/O.
 */
import { DEFAULT_CLOCK, DEFAULT_SPECIAL_TEAMS, type ClockConfig, type DeepPartial, type GameConfig } from '../../engine/src';

/** The constants the scaling reads. */
export const CLOCK_PRESET_CONFIG = {
  /** The quarter the base windows are set for: the NFL's 15 minutes, in s. */
  nflQuarterSeconds: 900,
  /** Longest overtime period: the NFL's 10 minutes, in s. */
  maxOvertimeSeconds: 600,
  /** No play clock, AI tempo, play or kick time goes below this, in s (a fast pace would round some to 0). */
  minSeconds: 1,
  /** Play and kick times are kept to this many steps a second (0.01 s). */
  stepsPerSecond: 100,
};

/**
 * The NFL base the presets scale: the engine's standard clock (its play clocks, AI tempos, play and kick times and
 * late-game windows are the NFL's), at the NFL's quarter length.
 */
export const NFL_CLOCK: ClockConfig = { ...DEFAULT_CLOCK, quarterSeconds: CLOCK_PRESET_CONFIG.nflQuarterSeconds };

/** The special teams' late-game windows at the NFL's quarter length (seconds left in the game), in s. */
export const NFL_SPECIAL_TEAMS_WINDOWS = {
  /** Fourth-down desperation: trailing this late, go for it. */
  desperationSeconds: DEFAULT_SPECIAL_TEAMS.fourthDown.desperation.secondsLeft,
  /** Going for two by the trailing-by chart this late. */
  twoPointLateSeconds: DEFAULT_SPECIAL_TEAMS.twoPoint.lateSeconds,
};

export interface ClockPresetOptions {
  /**
   * Scale the late-game windows with the quarter (default true). False: the NFL's clock windows at any length (capped at
   * the quarter), and the special teams' windows left as the engine has them: today's short game.
   */
  scaleWindows?: boolean;
}

/**
 * The game for `quarterMinutes`-minute quarters at pace `pace` (1 = the NFL's; 0.5 = each snap uses half the game
 * clock), as overrides on the engine's game: its `clock`, and with scaled windows the special teams' late-game
 * windows. Throws on a quarter or pace that isn't positive.
 */
export function clockPreset(quarterMinutes: number, pace: number, o: ClockPresetOptions = {}): DeepPartial<GameConfig> {
  if (!(quarterMinutes > 0) || !(pace > 0)) throw new Error(`a clock preset needs a positive quarter and pace (got ${quarterMinutes} min, pace ${pace})`);
  const C = CLOCK_PRESET_CONFIG, B = NFL_CLOCK, S = NFL_SPECIAL_TEAMS_WINDOWS;
  const q = Math.max(C.minSeconds, Math.round(quarterMinutes * 60));
  const scaled = o.scaleWindows !== false;
  const w = scaled ? q / C.nflQuarterSeconds : 1;
  const win = (s: number): number => Math.min(q, Math.round(s * w));
  const tempo = (s: number): number => Math.max(C.minSeconds, Math.round(s * pace));
  const secs = (s: number): number => Math.max(C.minSeconds, Math.round(s * pace * C.stepsPerSecond) / C.stepsPerSecond);
  const clock: DeepPartial<ClockConfig> = {
    quarterSeconds: q,
    playClockSeconds: tempo(B.playClockSeconds),
    playClockAfterStopSeconds: tempo(B.playClockAfterStopSeconds),
    twoMinuteWarningSeconds: B.twoMinuteWarningSeconds === null ? null : win(B.twoMinuteWarningSeconds),
    outOfBoundsStopsWithin: { firstHalf: win(B.outOfBoundsStopsWithin.firstHalf), secondHalf: win(B.outOfBoundsStopsWithin.secondHalf) },
    minPlaySeconds: secs(B.minPlaySeconds),
    kickSeconds: { punt: secs(B.kickSeconds.punt), fieldGoal: secs(B.kickSeconds.fieldGoal), kickoffReturn: secs(B.kickSeconds.kickoffReturn) },
    ai: {
      normalSeconds: tempo(B.ai.normalSeconds),
      hurrySeconds: tempo(B.ai.hurrySeconds),
      milkSeconds: tempo(B.ai.milkSeconds),
      lateSeconds: win(B.ai.lateSeconds),
      timeoutsWithinSeconds: win(B.ai.timeoutsWithinSeconds),
    },
    overtime: { periodSeconds: Math.min(q, C.maxOvertimeSeconds) },
  };
  if (!scaled) return { clock };
  return { clock, specialTeams: { fourthDown: { desperation: { secondsLeft: win(S.desperationSeconds) } }, twoPoint: { lateSeconds: win(S.twoPointLateSeconds) } } };
}

/** The engine paths a clock preset writes (what the rulebook's game-clock rule owns). */
export const CLOCK_PRESET_PATHS: readonly (readonly string[])[] = [['clock'], ['specialTeams', 'fourthDown', 'desperation', 'secondsLeft'], ['specialTeams', 'twoPoint', 'lateSeconds']];

export interface ClockPreset {
  /** Stable id (what a league's rulebook choice stores). */
  id: string;
  name: string;
  quarterMinutes: number;
  pace: number;
  scaleWindows: boolean;
  /**
   * Scrimmage snaps a game, both teams, measured 2026-12-11 (with the special teams' windows scaled): 30 AI-vs-AI games (seeds 1–30) on the engine's own loop
   * (`engine/tune/stats.ts` simMatch, with the presets' whole layer). A label, not a rule: retuning the engine moves it.
   */
  snaps: number;
}

/** The presets J tries (J, 2026-12-11), longest game first. The last is today's short game, for comparison only. */
export const CLOCK_PRESETS: readonly ClockPreset[] = [
  { id: 'q15', name: 'Full (15, pro)', quarterMinutes: 15, pace: 1, scaleWindows: true, snaps: 129 },
  { id: 'q10-fast', name: '10 min, fast clock', quarterMinutes: 10, pace: 0.67, scaleWindows: true, snaps: 125 },
  { id: 'q10', name: '10 min', quarterMinutes: 10, pace: 1, scaleWindows: true, snaps: 89 },
  { id: 'q7.5-fast', name: '7.5 min, fast clock', quarterMinutes: 7.5, pace: 0.67, scaleWindows: true, snaps: 96 },
  { id: 'q7.5', name: '7.5 min', quarterMinutes: 7.5, pace: 1, scaleWindows: true, snaps: 68 },
  { id: 'q5-fast', name: '5 min, fast clock', quarterMinutes: 5, pace: 0.5, scaleWindows: true, snaps: 82 },
  { id: 'q5-today', name: "Today's 5 min (unscaled)", quarterMinutes: 5, pace: 1, scaleWindows: false, snaps: 62 },
];

/** A preset's overrides on the engine's game (its clock and late-game windows). */
export const presetLayer = (p: ClockPreset): DeepPartial<GameConfig> => clockPreset(p.quarterMinutes, p.pace, { scaleWindows: p.scaleWindows });

/** A preset in words, with its measured snaps: "7.5 min · ~68 snaps". */
export const clockPresetLabel = (p: ClockPreset): string => `${p.name} · ~${p.snaps} snaps`;

/** A rulebook without its game clock (every path the clock rule writes, and what that leaves empty). */
export function withoutClock(rules: DeepPartial<GameConfig>): unknown {
  const drop = (o: unknown, [k, ...rest]: readonly string[]): unknown => {
    if (typeof o !== 'object' || o === null || k === undefined || !(k in o)) return o;
    const { [k]: v, ...others } = o as Record<string, unknown>;
    const left = rest.length ? drop(v, rest) : undefined;
    return left === undefined || (typeof left === 'object' && left !== null && !Object.keys(left).length) ? others : { ...o, [k]: left };
  };
  return CLOCK_PRESET_PATHS.reduce<unknown>(drop, rules);
}
