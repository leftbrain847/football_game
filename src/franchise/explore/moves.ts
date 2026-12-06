/**
 * The explorer's Moves columns: each player's carrier moves over his career (games from the hub plus his simmed
 * league seasons, which the caller passes: the league keeps those totals), as a sortable set. Tries, tackles broken
 * by a move, the win rate (from `MOVE_LINE_CONFIG.minTries`), wins by each move, and on defense the moves that beat
 * him and the ones he stopped. Counted from the box (career/moves.ts); pure.
 */
import { careerTotals, inLeagueCareers, playerCareer } from '../career/record';
import { addLines, type StatLine } from '../career/stats';
import { MOVE_LINE_CONFIG, MOVE_STATS, movesOf, type MoveLineConfig } from '../career/moves';
import type { FranchiseState, PlayerId } from '../types';
import type { StatColumn, StatsProvider } from './source';

const col = (id: string, label: string, short: string, decimals = 0, better: 'high' | 'low' = 'high'): StatColumn => ({ id, label, short, group: 'moves', better, decimals });

export const MOVE_STAT_COLUMNS: readonly StatColumn[] = [
  col('mvTries', 'Move tries (career)', 'MvT'),
  col('mvBroken', 'Tackles broken by a move (career)', 'MvBT'),
  col('mvPct', 'Move win %', 'Mv%', 1),
  ...MOVE_STATS.map((m) => col(`${m.move}Won`, `${m.label} wins`, `${m.label.slice(0, 3)}W`)),
  ...MOVE_STATS.map((m) => col(`${m.move}Pct`, `${m.label} win %`, `${m.label.slice(0, 3)}%`, 1)),
  col('mvBeaten', 'Beaten by a move (defender)', 'MvBy', 0, 'low'),
  col('mvStopped', 'Moves stopped (defender)', 'MvSt'),
  col('mvStopPct', 'Move stop %', 'St%', 1),
];

/**
 * The Moves set for every player with a move (career lines; `league`: the league's career totals by player, through
 * season `through`: league games you played in those seasons are in them, so the hub's copies are left out).
 */
export function moveStatsProvider(state: FranchiseState, league: Readonly<Record<PlayerId, { line: StatLine }>> = {}, cfg: MoveLineConfig = MOVE_LINE_CONFIG, through: number | null = null): StatsProvider {
  const out = new Map<PlayerId, Record<string, number>>(), skip = inLeagueCareers(state, through);
  for (const id of Object.keys(state.players)) {
    const line = addLines(careerTotals(playerCareer(state, id), skip).line, league[id]?.line ?? {}), s = movesOf(line, cfg);
    if (!s.tries && !s.beaten && !s.stopped) continue;
    const r: Record<string, number> = { mvTries: s.tries, mvBroken: s.won, mvBeaten: s.beaten, mvStopped: s.stopped };
    if (s.rate !== null) r['mvPct'] = s.rate * 100;
    if (s.stopRate !== null) r['mvStopPct'] = s.stopRate * 100;
    for (const k of s.kinds) { r[`${k.move}Won`] = k.won; if (k.rate !== null) r[`${k.move}Pct`] = k.rate * 100; }
    out.set(id, r);
  }
  return { columns: MOVE_STAT_COLUMNS, get: (id) => out.get(id) };
}
