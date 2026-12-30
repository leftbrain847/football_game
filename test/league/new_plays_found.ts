import { expect } from 'vitest';
import { NEXT_ALL_ON, type CustomRule } from '../../engine/src';
import { newWorld, setRules, simYears, type LeagueWorld } from '../../src/league';
import { familyOf } from '../../src/league/adapt/family';
import { SMALL, smallFranchise } from './fixtures';

/**
 * The proof (J, 2026-12-26: "if x truly drives y and y truly drives a meaningful change to epa then x should be found
 * … have plays designed around it"). A house rule pays 3 points when a designed run ends in a wide receiver's hands;
 * nobody is told anything and every book is the standard one. J's test (2026-12-28): two small leagues, looked at after
 * 5, 7 and 10 seasons; a meaningful change in what they call by any of those is a pass, so it stops at the first look
 * that shows one. Measured (8 teams, 2-minute quarters): receiver carries 0% of snaps in season 1 → 80% and 84% in
 * season 5. A league without the rule stays under that
 * same change (J, 2026-12-29): it tries a reverse now and then (4 of 875 calls in one league's third season).
 * Its leagues are a test file each (./new_plays_found_*.test.ts), so they run beside each other on the checks' runners.
 */
/** What the test looks for. `change`: how much more of the calls, beside the league's own first season. */
export const FOUND = { leagues: [11, 12], looks: [5, 7, 10], change: 0.1, standardSeasons: 2 };
const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } };
const PAYS: CustomRule = { name: 'Receiver carries pay', when: [{ id: 'run' }, { id: 'carrierIs', role: 'WR' }], then: { id: 'offensePoints', n: 3 } };
const CARRIES = new Set(['run:jet_sweep', 'run:end_around', 'run:reverse']);
/** The share of the last season's snaps that were receiver carries (from the film; the programs from the lore). */
function carryShare(w: LeagueWorld): number {
  let all = 0, mine = 0;
  for (const [pid, l] of Object.entries(w.history[w.history.length - 1]!.tape.plays)) {
    all += l[0];
    const p = w.adapt!.lore[pid]?.program;
    if (p?.concept && CARRIES.has(familyOf(p))) mine += l[0];
  }
  return +(mine / (all || 1)).toFixed(3);
}
const leagueOf = (seed: number, rules: object): LeagueWorld => setRules(newWorld(smallFranchise(seed), { adaptive: true }), rules);

/** The league calls receiver carries once a rule pays for them. */
export function findsThem(seed: number): void {
  const curve: number[] = [];
  let w = leagueOf(seed, { customRules: { list: [PAYS] } }), found = false;
  for (const look of FOUND.looks) {
    w = simYears(w, look - curve.length, CFG, (x) => curve.push(carryShare(x)));
    found = curve.at(-1)! - curve[0]! >= FOUND.change;
    if (found) break;
  }
  console.log(`league ${seed}: receiver carries by season ${curve.join(', ')}`);
  // Season 1 is the standard book: nobody holds one until an offseason's ideas.
  expect(curve[0]).toBe(0);
  expect(found, `receiver carries by season: ${curve.join(', ')}`).toBe(true);
}

/** The same league with no such rule never takes them up: its calls stay under the change that counts as found. */
export function standardStaysUnder(): void {
  const curve: number[] = [];
  simYears(leagueOf(FOUND.leagues[0]!, {}), FOUND.standardSeasons, CFG, (x) => curve.push(carryShare(x)));
  console.log(`no rule: receiver carries by season ${curve.join(', ')}`);
  expect(Math.max(...curve)).toBeLessThan(FOUND.change);
}
