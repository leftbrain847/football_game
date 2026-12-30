/**
 * Your kneel (docs/decisions/kneel_and_spike.md): when your picker's runs offer it, and what it says it will do, worked
 * out on the game's own clock and rules. After your kneel the clock runs (the slow snap, no timeout of your coach's,
 * the hurry-up off: `finishPlay`, `LeagueGame.playYours`), so what the card says is what happens if you kneel on. Pure.
 */
import { applyPlay, clockPlaySnap, playSetupOf, resolveConfig, runPlay, secondsLeftInGame, secondsLeftInHalf, type ResolvedConfig, type SeriesState, type SimEvent } from '../../engine/src';
import { kneelsToEnd } from '../league/adapt/late';
import type { GameState } from './session';

export interface KneelConfig {
  /** Offered with a lead this late in the game, and to anyone this late in the first half, s. */
  aheadWithinSeconds: number;
  halfWithinSeconds: number;
  words: {
    label: string;
    /** `n` kneels end the game (you win) or the half, whatever the other team does with its timeouts. */
    wins: (n: number) => string;
    half: (n: number) => string;
    /** It doesn't end anything by itself. */
    costs: string;
    lastDown: string;
    /** A house rule fires on one of them. */
    ruled: string;
    hike: string;
  };
}

export const DEFAULT_KNEEL: KneelConfig = {
  aheadWithinSeconds: 240,
  halfWithinSeconds: 120,
  words: {
    label: 'Kneel',
    wins: (n) => (n === 1 ? 'Wins it now' : `Wins it in ${n}`),
    half: (n) => (n === 1 ? 'Ends the half' : `Half ends in ${n}`),
    costs: 'Clock runs',
    lastDown: 'Their ball next',
    ruled: 'House rule hits',
    hike: 'Kneel · tap HIKE',
  },
};

/** Whether a house rule fires on any of `n` kneels in a row from here: each played on the engine and ruled on. */
function ruledOn(series: SeriesState, n: number, cfg: ResolvedConfig): boolean {
  if (!cfg.customRules.list.length) return false;
  const kc = resolveConfig(cfg, clockPlaySnap('kneel', cfg).layer), back = cfg.clockPlays.depthYds, d = series.drive;
  for (let i = 0; i < n; i++) {
    const at: SeriesState = { ...series, drive: { ...d, down: d.down + i, distance: d.distance + i * back, yardsToGoal: d.yardsToGoal + i * back } }, events: SimEvent[] = [];
    const { state } = runPlay({ config: kc, setup: playSetupOf(at, 1), inputs: [{ tick: 0, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
    if (applyPlay(at, state, kc, [...events, ...state.events]).last?.houseRule !== undefined) return true;
  }
  return false;
}

/**
 * The kneel on your picker now, with its line of what it does; null: not offered. `staffKicks`: a league game, where fourth
 * down is your staff's call, so no count leans on a kneel there.
 */
export function kneelOffer(g: GameState, cfg: ResolvedConfig, staffKicks = false, c: KneelConfig = DEFAULT_KNEEL): { note: string } | null {
  const { clock, series } = g, d = series.drive;
  if (!clock || clock.phase === 'final' || g.try || d.offense !== 0) return null;
  // A game of one quarter has no half to end: its end is the game's.
  const second = cfg.clock.quarters <= 1 || clock.quarter > Math.ceil(cfg.clock.quarters / 2), ahead = series.score[0] > series.score[1];
  if (second ? !ahead || secondsLeftInGame(clock, cfg) > c.aheadWithinSeconds : secondsLeftInHalf(clock, cfg) > c.halfWithinSeconds) return null;
  // On his own goal line it would be two points to them.
  if (d.yardsToGoal + cfg.clockPlays.depthYds >= cfg.sport.field.lengthYds) return null;
  const n = kneelsToEnd(series, clock, cfg, { waitSeconds: cfg.clock.ai.milkSeconds, staffKicks }), W = c.words;
  if (ruledOn(series, n ?? 1, cfg)) return { note: W.ruled };
  return { note: n !== null ? (second ? W.wins(n) : W.half(n)) : d.down >= cfg.sport.series.downsPerSeries ? W.lastDown : W.costs };
}
