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
 * - The kneel and the spike (`LateConfig.clockPlays`, on as shipped; absent: off; docs/decisions/kneel_and_spike.md): a team ahead kneels once
 *   kneeling alone runs the game out, and one out of timeouts with time for a kick and nothing else spikes the ball for it.
 *
 * Pure: the same game, the same answer.
 */
import {
  afterPlay, aoClockFactor, aoKickNow, aoMode, aoNoPunt, aiSnapSeconds, beforeSnap, callTimeout, fieldGoalDistance, kickChance, secondsLeftInGame, secondsLeftInHalf,
  type AoPlay, type AoView, type GameClock, type Kicker, type ResolvedConfig, type SeriesState,
} from '../../../engine/src';
import type { NextAoConfig } from '../../../engine/src/config/next/ao';
import type { PlayProgram } from './program';

export interface LateConfig {
  /**
   * The league's switch, on top of the engine's (`next.ao.enabled`, whose numbers these are). On as shipped since
   * 2026-12-27 (docs/decisions/switch_on_2.md): every league's games play the clock (a standard league's too: its
   * engine caller plays it the same way). Off: the league before, bit for bit.
   */
  enabled: boolean;
  /**
   * One more play before the field goal: the engine's rule (`aoKickNow`) kicks as soon as the seconds are short, timeouts
   * or not. With a timeout left, before its last down, and at least the engine's seconds for a play
   * (`next.ao.twoMinute.playSeconds`) plus `kickSeconds` for the kick on the clock, a league offense runs a play first
   * and stops the clock after it (the drill's timeout); the kick comes on the next step.
   */
  playFirst: { kickSeconds: number };
  /** The kneel and the spike for an AI offense. Absent (a game logged before them): neither. */
  clockPlays?: LateClockPlays;
}
export interface LateClockPlays {
  enabled: boolean;
  /** Before halftime (backed up, not in a drill): it kneels only when this many kneels end the half. In the second half, with a lead, as many as it has downs. */
  halfKneels: number;
  /** A spike needs this many seconds on the clock, or there is none left for the kick: under it the kick goes at once. */
  spikeSeconds: number;
}
/** On as shipped (docs/decisions/kneel_and_spike.md). A game logged or a season saved before it says neither, and plays without. */
export const DEFAULT_LATE_CLOCK_PLAYS: LateClockPlays = { enabled: true, halfKneels: 1, spikeSeconds: 3 };
/** Defaults: on; one more play when a timeout and 6 + 2 seconds are left (so at 8 or 9 seconds; under that it kicks). */
export const DEFAULT_LATE_CONFIG: LateConfig = { enabled: true, playFirst: { kickSeconds: 2 }, clockPlays: DEFAULT_LATE_CLOCK_PLAYS };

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

/**
 * How many kneels from this snap end the half (the game, in the second), or null if they can't before the downs run out,
 * would back up into the end zone, or a stop leaves time. Played out on the engine's own clock against the worst the
 * defense can do: at every stop it may call a timeout it has or keep it (kept past a two-minute warning, one is worth more).
 * `by.waitSeconds`: what the offense lets run off between them (absent: a computer team's own tempo). `by.staffKicks`: a
 * later kneel can't be on the last down, because his staff may kick then (a person's league game).
 */
export function kneelsToEnd(series: Readonly<SeriesState>, clock: Readonly<GameClock>, cfg: ResolvedConfig, by: { waitSeconds?: number; staffKicks?: boolean } = {}): number | null {
  const half = Math.ceil(cfg.clock.quarters / 2), over = (c: GameClock): boolean => c.phase === 'final' || (clock.quarter <= half && c.quarter > half) || (clock.quarter <= cfg.clock.quarters && c.quarter > cfg.clock.quarters);
  const back = cfg.clockPlays.depthYds, offense = series.drive.offense, defense = offense === 0 ? 1 : 0, downs = cfg.sport.series.downsPerSeries;
  const wait = by.waitSeconds ?? (clock.quarter > half ? cfg.clock.ai.milkSeconds : cfg.clock.ai.normalSeconds);
  const from = (s: SeriesState, c0: GameClock, n: number): number | null => {
    const d = s.drive, last = d.down >= downs;
    if (d.yardsToGoal + back >= cfg.sport.field.lengthYds || (last && n > 1 && by.staffKicks)) return null;
    const after: SeriesState = { ...s, plays: s.plays + 1, drive: { ...d, offense: last ? defense : offense, down: d.down + 1, distance: d.distance + back, yardsToGoal: d.yardsToGoal + back } };
    const c = afterPlay(s, after, c0, { playSeconds: cfg.clockPlays.seconds.kneel, stop: last ? 'possession' : null }, cfg);
    if (over(c)) return n;
    // On the last down only a clock already at nothing ends it.
    if (last && c.secondsLeft > 0) return null;
    let worst: number | null = 0;
    for (const at of c.running && c.secondsLeft > 0 && c.timeouts[defense] > 0 ? [callTimeout(c, defense, cfg), c] : [c]) {
      const g = beforeSnap(after, at, Math.min(wait, Math.max(0, at.playClock - 1)), cfg);
      const r = over(g.clock) ? n : last ? null : from(g.series, g.clock, n + 1);
      worst = worst === null || r === null ? null : Math.max(worst, r);
    }
    return worst;
  };
  return from(series as SeriesState, clock as GameClock, 1);
}

/** The offense takes a knee: ahead in the second half with kneeling enough to win it, or backed up with the first half's last seconds to use. */
export function lateKneel(series: Readonly<SeriesState>, clock: Readonly<GameClock>, v: AoView, mode: LateMode | null, late: LateConfig, cfg: ResolvedConfig): boolean {
  const L = late.clockPlays;
  if (!L?.enabled || !v.clock || lateHurries(mode)) return false;
  // A game of one quarter has no half to give away: its end is the game's.
  const ending = v.clock.secondHalf || cfg.clock.quarters <= 1;
  if (ending ? v.lead <= 0 : v.clock.half > cfg.next.ao.twoMinute.withinSeconds) return false;
  const n = kneelsToEnd(series, clock, cfg);
  return n !== null && (ending || n <= L.halfKneels);
}

/**
 * Out of timeouts and in range, with no time for another play and a hurried snap after it: the points now. `spike` first
 * when the clock is running (it takes a down and a second, and the kick comes with the clock stopped), else the `kick`.
 * Null: neither. The same kicks as `lateKick` (likely enough, and three points help), seen a play sooner.
 */
export function lateSetUpKick(v: AoView, clock: Readonly<GameClock>, lastDown: boolean, late: LateConfig, cfg: ResolvedConfig, kicker: Kicker): 'spike' | 'kick' | null {
  const L = late.clockPlays, k = v.clock, c = cfg.next.ao;
  if (!L?.enabled || !k || k.timeouts > 0 || k.half <= 0 || k.half > c.twoMinute.playSeconds + cfg.clock.ai.hurrySeconds + late.playFirst.kickSeconds) return null;
  // `aoKickNow` at the last second it looks at: its odds and its scores, whatever the seconds.
  if (!lateKick({ ...v, clock: { ...k, half: Math.min(k.half, c.endOfHalf.goalSeconds) } }, cfg, kicker, c)) return null;
  // At the goal line the engine's rule plays for the touchdown until its own last seconds.
  if (v.yardsToGoal <= c.endOfHalf.goalYds && k.half > c.endOfHalf.goalSeconds) return null;
  return clock.running && !lastDown && k.half >= L.spikeSeconds ? 'spike' : 'kick';
}
