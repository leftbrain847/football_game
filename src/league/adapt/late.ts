/**
 * The end of a half in a league game (docs/decisions/league_checks.md): an AI offense plays the clock. Before this a
 * league game's only clock sense was its tempo and timeouts (engine `clock.ai`) and the fourth-down chart's late rows;
 * a staff called the last snap of a half like the first.
 *
 * Told, not found, and said so: these are the engine's own Smarter offense rules (`next.ao`: `twoMinute`, `milk`,
 * `endOfHalf`; engine/src/sim/next/ao_caller.ts), reused as they are, because a staff's film has no clock or score in
 * it (situations are early or late downs × distance) and the league's win-probability model has no way to value "one
 * more snap with nine seconds left". What a staff's film does say still decides the play: the clock only multiplies
 * the weights its own chooser gave (`aoClockFactor`).
 *
 * - The mode (`lateMode`): the engine's `lastPlay`, `twoMinute` or `milk`, else none.
 * - The play: the caller's own weights × the engine's factor for the mode (fewer runs and more of the field in a
 *   two-minute drill, deep only on the last play, runs with a lead to protect).
 * - The kick: a field goal on any down with seconds left (`aoKickNow`), and no punt when behind with the game about to
 *   end (`aoNoPunt`). With a timeout and the seconds for it, one more play before that kick (`LateConfig.playFirst`).
 * - The tempo: the hurry-up and its timeouts whenever it is in a two-minute drill (the engine's clock rule never
 *   stops the clock for a team that is ahead before halftime), the slow snap with a lead, and the usual tempo when it is
 *   backed up with the half ending (the clock rule hurries there; the caller says never). A team about to punt is not in
 *   a drill: the clock rule's tempo and timeouts only.
 * - A play the clock picked is kept off the play film staffs learn from (match.ts), as its kicks are off the fourth-down film.
 *
 * Not here, because the engine has neither play: the kneel and the spike. Pure: the same game, the same answer.
 */
import {
  aoClockFactor, aoKickNow, aoMode, aoNoPunt, aiSnapSeconds, fieldGoalDistance, kickChance, secondsLeftInGame, secondsLeftInHalf,
  type AoPlay, type AoView, type GameClock, type Kicker, type ResolvedConfig, type SeriesState,
} from '../../../engine/src';
import type { NextAoConfig } from '../../../engine/src/config/next/ao';
import type { PlayProgram } from './program';

export interface LateConfig {
  /**
   * The league's switch, on top of the engine's (`next.ao.enabled`, whose numbers these are). Off (as shipped): the
   * league before, bit for bit. On, every league's games change (a standard league's too: its engine caller plays the
   * clock the same way), so it is a golden re-pin and its own PR (docs/decisions/goldens.md).
   */
  enabled: boolean;
  /**
   * One more play before the field goal: the engine's rule (`aoKickNow`) kicks as soon as the seconds are short, timeouts
   * or not. With a timeout left, before its last down, and at least the engine's seconds for a play
   * (`next.ao.twoMinute.playSeconds`) plus `kickSeconds` for the kick on the clock, a league offense runs a play first
   * and stops the clock after it (the drill's timeout); the kick comes on the next step.
   */
  playFirst: { kickSeconds: number };
}
/** Defaults: off; one more play when a timeout and 6 + 2 seconds are left (so at 8 or 9 seconds; under that it kicks). */
export const DEFAULT_LATE_CONFIG: LateConfig = { enabled: false, playFirst: { kickSeconds: 2 } };

export type LateMode = 'lastPlay' | 'twoMinute' | 'milk';

/** The game before a snap as the engine's caller reads the clock and the score (no history: only its clock rules are used). */
export function lateView(series: Readonly<SeriesState>, clock: Readonly<GameClock>, cfg: ResolvedConfig): AoView {
  const d = series.drive, out = series.last?.outcome;
  return {
    seed: 0, gameSeed: 0, down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal,
    lead: series.score[d.offense] - series.score[d.offense === 0 ? 1 : 0],
    clock: { half: secondsLeftInHalf(clock as GameClock, cfg), game: secondsLeftInGame(clock as GameClock, cfg), secondHalf: clock.quarter > Math.ceil(cfg.clock.quarters / 2), timeouts: clock.timeouts[d.offense] },
    kicks: true, drivePlays: d.plays,
    suddenChange: d.plays === 0 && (out === 'interception' || out === 'fumbleLost' || out === 'turnoverOnDowns'),
    men: [], history: [],
  };
}

/** What the clock needs to know of a book program: its kind, and a pass's depth (medium when it says none). */
export const clockShape = (p: PlayProgram): Pick<AoPlay, 'kind' | 'depth'> => (p.kind === 'run' ? { kind: 'run' } : { kind: 'pass', depth: p.pass?.depth ?? 'medium' });

/** The engine's clock mode for the snap, or null when the clock decides nothing (its shot and script are not the league's). */
export function lateMode(v: AoView, c: NextAoConfig): LateMode | null {
  const m = aoMode({ ...v, again: true }, c);
  return m === 'lastPlay' || m === 'twoMinute' || m === 'milk' ? m : null;
}

/** What the mode multiplies each play's weight by (the engine's `aoClockFactor`). */
export const lateFactors = (plays: readonly Pick<AoPlay, 'kind' | 'depth'>[], v: AoView, mode: LateMode, c: NextAoConfig): number[] => plays.map((p) => aoClockFactor(p, v, mode, c));

/** `w` × the mode's factors; `w` itself when the mode leaves nothing to call (a last play with no deep pass in the book). */
export function lateWeights(w: readonly number[], factors: readonly number[]): readonly number[] {
  const out = w.map((x, i) => x * factors[i]!);
  return out.some((x) => x > 0) ? out : w;
}

/** A field goal now, on any down: the half is running out and it is likely enough (`aoKickNow`, the kicker's own chance). */
export const lateKick = (v: AoView, cfg: ResolvedConfig, kicker: Kicker, c: NextAoConfig): boolean =>
  aoKickNow(v, kickChance(fieldGoalDistance(v.yardsToGoal, cfg), cfg, kicker), c);

/** One more play before the kick (`LateConfig.playFirst`): a timeout left, not its last down, and the seconds for a play and the kick. */
export const latePlaysFirst = (v: AoView, lastDown: boolean, late: Pick<LateConfig, 'playFirst'>, c: NextAoConfig): boolean =>
  !!v.clock && !lastDown && v.clock.timeouts > 0 && v.clock.half >= c.twoMinute.playSeconds + late.playFirst.kickSeconds;

/** Behind with the game about to end: a punt gives it away (`aoNoPunt`). */
export const lateNoPunt = (v: AoView, c: NextAoConfig): boolean => aoNoPunt(v, c);

/** Whether the mode forces the play (a last play's deep shot, a lead's run to burn the clock): such a snap is kept off the play film. */
export const clockForces = (mode: LateMode | null): boolean => mode === 'lastPlay' || mode === 'milk';

/** Whether the mode hurries: the drill and the last play. */
export const lateHurries = (mode: LateMode | null): boolean => mode === 'twoMinute' || mode === 'lastPlay';

/**
 * The play clock an offense uses before its snap: the hurry-up in a drill, the slow snap with a lead to protect, the
 * usual tempo before halftime when it is not in a drill (backed up: nothing to hurry for), else the clock rule's.
 */
export function lateSnapSeconds(series: Readonly<SeriesState>, clock: Readonly<GameClock>, mode: LateMode | null, secondHalf: boolean, cfg: ResolvedConfig): number {
  const A = cfg.clock.ai, most = Math.max(0, clock.playClock - 1);
  if (lateHurries(mode)) return Math.min(A.hurrySeconds, most);
  if (mode === 'milk') return Math.min(A.milkSeconds, most);
  return secondHalf ? aiSnapSeconds(series as SeriesState, clock as GameClock, cfg) : Math.min(A.normalSeconds, most);
}
