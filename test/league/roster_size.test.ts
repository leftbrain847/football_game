/**
 * Rosters hold their size season after season. An 8-team league used to drift from 53 to about 44 active men a team
 * in 5 seasons: the rookie scale priced picks by overall number as if every league had 32 teams, so a small league's
 * whole class cost like the top 56 picks (~3.4× the rookie money a team), payrolls sat at the cap, free agency
 * couldn't sign the walk-aways back (+1–2 a team where the draft, retirements and expiring deals took ~5 more) and cap
 * cuts took 1–3 more each offseason. The scale now counts picks as in a league of `rookieScaleTeams` (contracts/config).
 * With rosters full again, a full team short at a position (a retired punter, the draft filling the roster) signs
 * there in free agency by cutting its weakest man where it has one to spare (offseason.ts `freeAgency`).
 * `LONG=1` adds the 32-team league (unchanged by the fix: its picks are the scale's own).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_ROSTER_CONFIG, POSITIONS, generateFranchise, type FranchiseState } from '../../src/franchise';
import { DEFAULT_CONTRACT_CONFIG, capHit, rookieContract } from '../../src/franchise/contracts';
import type { Player } from '../../src/franchise/types';
import { newWorld, simYears } from '../../src/league';
import { SMALL, smallFranchise } from './fixtures';

const LONG = !!process.env.LONG;
const R = DEFAULT_ROSTER_CONFIG;
/** The fewest active men a team may open a season with: every position's minimum, and on average within 2 of the limit. */
const floor = Object.values(R.positionMins).reduce((a, b) => a + (b ?? 0), 0);

function sizes(f: FranchiseState): { active: number[]; practice: number[]; short: string[] } {
  const rs = Object.entries(f.rosters), short: string[] = [];
  for (const [t, r] of rs) for (const pos of POSITIONS) if (r.active.filter((id) => f.players[id]!.position === pos).length < (R.positionMins[pos] ?? 0)) short.push(`${t} ${pos}`);
  return { active: rs.map(([, r]) => r.active.length), practice: rs.map(([, r]) => r.practice.length), short };
}
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

function holds(f0: FranchiseState, years: number, adaptive: boolean): void {
  const seen: ReturnType<typeof sizes>[] = [];
  simYears(newWorld(f0, { adaptive }), years, SMALL, (w) => seen.push(sizes(w.franchise)));
  expect(seen).toHaveLength(years);
  for (const s of seen) {
    expect(Math.max(...s.active)).toBeLessThanOrEqual(R.activeMax);
    expect(Math.min(...s.active)).toBeGreaterThanOrEqual(floor);
    expect(mean(s.active)).toBeGreaterThanOrEqual(R.activeMax - 2);
    expect(Math.max(...s.practice)).toBeLessThanOrEqual(R.practiceMax);
    expect(s.short).toEqual([]);
  }
}

describe('the rookie scale by league size', () => {
  const rookie = (pick: number, round: number): Pick<Player, 'draft' | 'experience'> => ({ draft: { year: 2027, round, pick, teamId: 't' }, experience: 0 });
  const hit = (pick: number, round: number, teams: number): number => capHit(rookieContract(rookie(pick, round) as Player, 2028, DEFAULT_CONTRACT_CONFIG, teams), 2028);
  const classCost = (teams: number): number => {
    let sum = 0;
    for (let n = 1; n <= 7 * teams; n++) sum += hit(n, Math.ceil(n / teams), teams);
    return sum / teams;
  };
  it('a team\'s class costs about the same share of the cap in an 8-team league as in a 32-team one', () => {
    expect(classCost(8) / classCost(32)).toBeGreaterThan(0.9);
    expect(classCost(8) / classCost(32)).toBeLessThan(1.15);
  });
  it('pick k of n teams is priced as pick 1 + (k − 1) × 32 / n', () => {
    // Pick 1 is pick 1 in any league; the 8-team league's pick 2 is priced as the 32-team league's pick 5.
    expect(hit(1, 1, 8)).toBe(hit(1, 1, 32));
    expect(hit(2, 1, 8)).toBe(hit(5, 1, 32));
    expect(hit(9, 2, 8)).toBe(hit(33, 2, 32));
  });
});

describe('rosters hold their size over seasons', () => {
  it('8 teams, adaptive, 3 seasons', () => holds(smallFranchise(11), 3, true), 600_000);
  it.skipIf(!LONG)('32 teams, 3 seasons', () => holds(generateFranchise(11), 3, false), 1_800_000);
});
