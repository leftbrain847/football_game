import { describe, expect, it } from 'vitest';
import { generateFranchise, migrateFranchise, validateFranchise, type FranchiseState, type Player } from '../../src/franchise';
import {
  DEFAULT_CONTRACT_CONFIG as C, capHit, cutSavings, deadIfCut, makeContract, marketOf, marketValue, payroll, rookieContract, teamIds, yearIndex,
} from '../../src/franchise/contracts';

const f = generateFranchise(2031);
const year = f.clock.year;

describe('contracts and the cap', () => {
  it('every rostered player is under contract for this season, and every team starts under the cap', () => {
    for (const t of f.league.teams) {
      for (const id of teamIds(f, t.id)) expect(yearIndex(f.players[id]!.contract!, year), id).toBeGreaterThanOrEqual(0);
      const p = payroll(f, t.id, year);
      expect(p).toBeLessThanOrEqual(C.cap * (1 - C.startRoom) + 1000);
      expect(p).toBeGreaterThan(C.cap * 0.55);
    }
  });

  it('a cap hit is the salary plus the prorated bonus; a cut charges the unpaid bonus and guarantee', () => {
    const c = makeContract(20_000, 4, 2030, { min: 1000, bonusShare: 0.3, guaranteed: 40_000 }, C);
    expect(c.signingBonus).toBe(24_000);
    expect(capHit(c, 2030)).toBe(Math.round(c.salaries[0]! + 6000));
    expect(capHit(c, 2034)).toBe(0);
    // Before year 2: two years of bonus left, and the salary guarantee (40k − 24k = 16k) less what was paid.
    const paid = c.salaries[0]! + c.salaries[1]!;
    expect(deadIfCut(c, 2032)).toBe(Math.round(12_000 + Math.max(0, 16_000 - paid)));
    expect(cutSavings(c, 2032)).toBe(capHit(c, 2032) - deadIfCut(c, 2032));
    expect(deadIfCut(c, 2034)).toBe(0);
  });

  it('the rookie scale falls with the pick; first-rounders are fully guaranteed', () => {
    const p = Object.values(f.players)[0]!;
    const at = (pick: number): ReturnType<typeof rookieContract> => rookieContract({ ...p, experience: 0, draft: { year, round: Math.ceil(pick / 32), pick, teamId: 'x' } }, year + 1, C);
    const [a, b, c] = [at(1), at(32), at(150)];
    expect(capHit(a, year + 1)).toBeGreaterThan(capHit(b, year + 1));
    expect(capHit(b, year + 1)).toBeGreaterThan(capHit(c, year + 1));
    expect(a.salaries.length).toBe(C.rookieYears);
    expect(a.guaranteed).toBe(a.salaries.reduce((x, y) => x + y, 0) + a.signingBonus);
    expect(c.guaranteed).toBe(c.signingBonus);
  });

  it('the market pays the better player more, and the older one less', () => {
    const m = marketOf(f);
    const qbs = Object.values(f.players).filter((p) => p.position === 'QB');
    const better = (a: Player, b: Player): number => marketValue(a, year, m) - marketValue(b, year, m);
    const young = { ...qbs[0]!, birthYear: year - 26 };
    const strong = { ...young, ratings: Object.fromEntries(Object.entries(young.ratings).map(([k, v]) => [k, Math.min(99, v + 15)])) as unknown as Player['ratings'] };
    expect(better(strong, young)).toBeGreaterThan(0);
    expect(marketValue({ ...strong, birthYear: year - 34 }, year, m)).toBeLessThan(marketValue(strong, year, m));
  });

  it('a save from before contracts gets them in the migration', () => {
    const v6 = JSON.parse(JSON.stringify({ ...f, version: 6, players: Object.fromEntries(Object.entries(f.players).map(([id, p]) => [id, { ...p, contract: null }])) })) as FranchiseState;
    const m = migrateFranchise(v6) as FranchiseState;
    expect(m.version).toBe(7);
    expect(validateFranchise(m).ok).toBe(true);
    expect(Object.values(m.players).filter((p) => p.contract).length).toBe(Object.values(f.players).filter((p) => p.contract).length);
    expect(m).toEqual(migrateFranchise(JSON.parse(JSON.stringify(v6))));
  });
});
