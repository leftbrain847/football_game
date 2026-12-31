/**
 * Reps from games: every game a team plays credits snaps at the positions its depth chart plays people, so a moved
 * player's familiarity grows over a season (`recordSnaps`, read by the fit model). Starters get their share of a
 * game's snaps; everyone listed at a slot also gets a few practice snaps there, so backups learn too, slowly.
 * Special teams don't count (returning kicks doesn't teach a position). Pure and deterministic.
 */
import { homePosition, learnOutlook, type FitPlayer, type LearnOutlook, type PositionReps } from '../fit';
import type { Position } from '../positions';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { recordSnaps, teamChart } from './chart';
import { CHART_SLOTS, DEFAULT_CHART_CONFIG, PACKAGE_IDS, PACKAGES, type ChartConfig, type ChartSlot, type PackageId } from './config';
import { snapShares } from './rules';

export interface RepsConfig {
  /** Snaps a side plays in a game (65). */
  snapsPerGame: number;
  /** Share of its side's snaps each package plays (offense and defense each sum to 1; missing packages: 0). */
  packageShare: Partial<Record<PackageId, number>>;
  /** Practice snaps per game week for every player listed at a slot, once per position (8). */
  practiceSnaps: number;
}

export const DEFAULT_REPS_CONFIG: RepsConfig = {
  snapsPerGame: 65,
  packageShare: {
    off_base: 0.75, off_2min: 0.1, off_short: 0.1, off_goal: 0.05,
    def_base: 0.45, def_nickel: 0.4, def_dime: 0.1, def_goal: 0.05,
  },
  practiceSnaps: 8,
};

export interface SnapLine { id: PlayerId; position: Position; snaps: number }

const keyOf = (id: PlayerId, pos: Position): string => `${id}|${pos}`;

/** The snaps one game gives a team's players, per player and position (rounded; zero lines left out). */
export function gameSnaps(state: FranchiseState, teamId: TeamId, cfg: RepsConfig = DEFAULT_REPS_CONFIG, chartCfg: ChartConfig = DEFAULT_CHART_CONFIG): SnapLine[] {
  if (!state.rosters[teamId]) return [];
  const chart = teamChart(state, teamId, chartCfg), out = new Map<string, SnapLine>();
  const add = (id: PlayerId, position: Position, snaps: number): void => {
    const k = keyOf(id, position), cur = out.get(k);
    if (cur) cur.snaps += snaps; else out.set(k, { id, position, snaps });
  };
  for (const pkg of PACKAGE_IDS) {
    if (PACKAGES[pkg].side === 'special') continue;
    const share = cfg.packageShare[pkg] ?? 0;
    for (const slot of PACKAGES[pkg].slots) {
      const position = CHART_SLOTS[slot].position;
      for (const id of chart.packages[pkg][slot] ?? []) if (!out.has(keyOf(id, position))) add(id, position, cfg.practiceSnaps);
      if (share > 0) for (const s of snapShares(state, chart, pkg, slot, chartCfg)) add(s.id, position, s.share * share * cfg.snapsPerGame);
    }
  }
  return [...out.values()].map((l) => ({ ...l, snaps: Math.round(l.snaps) })).filter((l) => l.snaps > 0);
}

/** The franchise after a game between these teams: each team with a roster gets its game's snaps. */
export function playedGame(state: FranchiseState, teamIds: readonly TeamId[], cfg: RepsConfig = DEFAULT_REPS_CONFIG): FranchiseState {
  return teamIds.reduce((s, id) => recordSnaps(s, gameSnaps(s, id, cfg)), state);
}

/** Snaps a game gives the player at `index` of a slot's list (default shares), practice included. */
export function snapsPerGameAt(slot: ChartSlot, index = 0, cfg: RepsConfig = DEFAULT_REPS_CONFIG, chartCfg: ChartConfig = DEFAULT_CHART_CONFIG): number {
  if (CHART_SLOTS[slot].side === 'special') return 0;
  const shares = chartCfg.rotation.shares[slot] ?? [1];
  const game = PACKAGE_IDS.reduce((s, pkg) => s + ((PACKAGES[pkg].slots as readonly ChartSlot[]).includes(slot) ? (cfg.packageShare[pkg] ?? 0) * (shares[index] ?? 0) : 0), 0);
  return game * cfg.snapsPerGame + cfg.practiceSnaps;
}

/** Games until `repsLeft` snaps are played at `perGame` a game (0 when nothing is left; null when he'd never get there). */
export function gamesToLearn(repsLeft: number, perGame: number): number | null {
  if (repsLeft <= 0) return 0;
  return perGame > 0 ? Math.ceil(repsLeft / perGame) : null;
}

/** The first depth chart slot (in package order) for a position, special teams roles left out. */
export const slotForPosition = (pos: Position): ChartSlot | null =>
  PACKAGE_IDS.flatMap((p) => PACKAGES[p].slots as readonly ChartSlot[]).find((s) => CHART_SLOTS[s].position === pos && !CHART_SLOTS[s].weights) ?? null;

/** A position change as a bet: now → learned, the technique to learn, and about how many games as the starter. */
export interface MoveOutlook extends LearnOutlook {
  position: Position;
  /** Games as the starter until learned (null: no slot plays the position). */
  games: number | null;
}

/** The outlook of playing `p` at `pos` (null at his own position). */
export function moveOutlook(p: FitPlayer, pos: Position, reps: PositionReps = {}, cfg: RepsConfig = DEFAULT_REPS_CONFIG): MoveOutlook | null {
  if (homePosition(p) === pos) return null;
  const o = learnOutlook(p, pos, { reps }), slot = slotForPosition(pos);
  return { ...o, position: pos, games: gamesToLearn(o.repsLeft, slot ? snapsPerGameAt(slot, 0, cfg) : 0) };
}

/** "now 63 → learned 75 (about 12 games)". */
export function outlookLine(o: MoveOutlook): string {
  if (o.repsLeft <= 0) return `${o.now} at ${o.position}, learned`;
  // Snaps there would teach him nothing his rating shows.
  if (o.learned <= o.now) return `${o.now} already`;
  const when = o.games === null ? '' : ` (about ${o.games} game${o.games === 1 ? '' : 's'} as the starter)`;
  return `now ${o.now} → learned ${o.learned}${when}`;
}

/** "to learn: elusiveness 50→80, ball security 54→80" (empty when nothing lags). */
export const gapsLine = (o: MoveOutlook): string => (o.gaps.length ? `to learn: ${o.gaps.map((g) => `${g.label} ${g.now}→${g.learned}`).join(', ')}` : '');
