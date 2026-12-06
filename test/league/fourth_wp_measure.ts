/**
 * Fourth down by win probability, measured (`LONG=1`, test/league/fourth_wp.test.ts): a small adaptive league (8 teams,
 * 2-minute quarters), 5 seasons, each season's points a game, fourth-down go rate (of the staffs' fourth-down calls)
 * and the fitted model. `wpOff` turns the WP model off (EPA, as before) for the before numbers.
 */
import { newWorld, simYear, type LeagueWorld } from '../../src/league';
import { FOURTH_DECISION } from '../../src/league/adapt/decisions';
import { wpReady } from '../../src/league/adapt/wp';
import { SMALL, smallFranchise } from './fixtures';

export const FOURTH_CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 } } } };

export interface FourthSeason { ppg: number; go: number; calls: number; ready: boolean; sigma: number | null; epWeight: number | null }

export function fourthReport(seasons = 5, seed = 11, wpOff = false): FourthSeason[] {
  const out: FourthSeason[] = [];
  let w: LeagueWorld = newWorld(smallFranchise(seed), { adaptive: true });
  for (let i = 0; i < seasons; i++) {
    const m = w.adapt?.wp;
    const x = simYear(w, FOURTH_CFG);
    const h = x.history[x.history.length - 1]!, d = h.tape.decisions ?? {};
    let go = 0, calls = 0;
    for (const [k, l] of Object.entries(d)) if (k.startsWith(`${FOURTH_DECISION}@`)) { calls += l[0]; if (k.endsWith('|go')) go += l[0]; }
    out.push({ ppg: h.averages.points, go: +((100 * go) / Math.max(1, calls)).toFixed(1), calls, ready: wpReady(m), sigma: m?.sigma ?? null, epWeight: m?.epWeight ?? null });
    w = wpOff && x.adapt ? { ...x, adapt: { ...x.adapt, wp: undefined } } : x;
  }
  return out;
}
