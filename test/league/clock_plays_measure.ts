/**
 * The kneel and the spike measured (docs/decisions/kneel_and_spike.md; `LONG=1 npx vitest run test/league/clock_plays.test.ts`):
 * the same league games with the switch on and off, stepped side by side to the first step they differ on. What each
 * side of that fork made of it, to the end of the half, is what the kneel, the spike or the sooner kick was worth.
 */
import { startJob, type GameJob, type GameRun, type GameSimConfig } from '../../src/league';
import { DEFAULT_LATE_CLOCK_PLAYS } from '../../src/league/adapt/late';
import { checksGame } from './checks_measure';
import type { leagueJobs } from './ingame_measure';

export const clockPlaysGame = (on: boolean, quarterSeconds = 300, more: Partial<GameSimConfig> = {}): GameSimConfig => {
  const g = checksGame(false, true, quarterSeconds);
  return { ...g, late: { ...g.late!, clockPlays: { ...DEFAULT_LATE_CLOCK_PLAYS, enabled: on } }, ...more };
};

export type ForkKind = 'kneelGame' | 'kneelHalf' | 'spike' | 'kick';
export interface Fork { kind: ForkKind; half: number; yardsToGoal: number; lead: number; /** The offense's points less the other's from here to the end of the half, and whether it won. */ on: number; off: number; wonOn: number; wonOff: number }

/** Play to the end of the half the run is in: the margin for `team`, then the whole game's result for it (1, 0.5, 0). */
function rest(run: GameRun, team: 0 | 1, half: 1 | 2): { margin: number; won: number } {
  const m = (): number => { const s = run.view().score; return s[team] - s[team === 0 ? 1 : 0]; };
  let margin: number | null = null;
  while (!run.view().done) {
    // The half is over once the next step would be in another.
    const p = run.peek();
    if (margin === null && (!p || p.kind === 'over' || (half === 1 && p.clock.quarter > 2) || p.clock.quarter > 4)) margin = m();
    if (run.step().done) break;
  }
  const end = m();
  return { margin: margin ?? end, won: end > 0 ? 1 : end < 0 ? 0 : 0.5 };
}

/** The first step the two games differ on, if any, and what came of each. */
export function forkOf(ctx: ReturnType<typeof leagueJobs>['ctx'], j: GameJob): Fork | null {
  const on = startJob({ ...ctx, game: clockPlaysGame(true) }, j), off = startJob({ ...ctx, game: clockPlaysGame(false) }, j);
  for (;;) {
    const p = on.peek(), q = off.peek();
    if (!p || p.kind === 'over' || !q || q.kind === 'over') return null;
    const cp = p.kind === 'snap' && (p.snap.playId === 'kneel' || p.snap.playId === 'spike') ? p.snap.playId : null;
    if (cp || p.kind !== q.kind || (p.kind === 'kick' && q.kind === 'kick' && p.call !== q.call)) {
      const d = p.series.drive, team = d.offense, half = p.clock.quarter <= 2 ? 1 : 2, s = p.series.score, lead = s[team] - s[team === 0 ? 1 : 0];
      const kind: ForkKind = cp === 'kneel' ? (half === 2 ? 'kneelGame' : 'kneelHalf') : cp === 'spike' ? 'spike' : 'kick';
      const left = p.clock.secondsLeft, a = rest(on, team, half), b = rest(off, team, half);
      return { kind, half: left, yardsToGoal: d.yardsToGoal, lead, on: a.margin - lead, off: b.margin - lead, wonOn: a.won, wonOff: b.won };
    }
    if (on.step().done) return null;
    off.step();
  }
}
