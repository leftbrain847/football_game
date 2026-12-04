import { describe, expect, it } from 'vitest';
import { applyOutlier, DEFAULT_OUTLIER_CONFIG, generateFranchise, rollOutlier, speedCapOf, type OutlierConfig, type Player } from '../../src/franchise';

const SEED = 11;
const A = generateFranchise(SEED);
const NONE: OutlierConfig = { ...DEFAULT_OUTLIER_CONFIG, archetypes: {} };
const PLAIN = generateFranchise(SEED, { outliers: NONE });
const all = Object.values(A.players);
const outliers = all.filter((p) => rollOutlier(SEED, p) !== null);
const noDeal = (p: Player): Omit<Player, 'contract'> => { const { contract: _c, ...rest } = p; return rest; };
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('rare outlier bodies', () => {
  it('are deterministic for a seed', () => {
    expect(generateFranchise(SEED)).toEqual(A);
    // Contracts are priced against the whole league's market, so they're left out of the body comparison.
    const p = outliers[0]!, plain = PLAIN.players[p.id]!;
    expect(noDeal(applyOutlier(SEED, plain, rollOutlier(SEED, p)!))).toEqual(noDeal(p));
  });

  it('a league gets a rare handful (about 1 in 150)', () => {
    const teams = A.league.teams.length, expected = all.length / 150;
    expect(teams).toBeGreaterThanOrEqual(30);
    expect(outliers.length).toBeGreaterThanOrEqual(Math.floor(expected * 0.4));
    expect(outliers.length).toBeLessThanOrEqual(Math.ceil(expected * 2));
    for (const s of [1, 2, 3]) {
      const n = Object.values(generateFranchise(s).players).filter((p) => rollOutlier(s, p) !== null).length;
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(Math.ceil(expected * 2));
    }
  });

  it('every outlier stays within human limits and changed from his ordinary self', () => {
    const L = DEFAULT_OUTLIER_CONFIG.limits;
    expect(outliers.length).toBeGreaterThan(0);
    for (const p of outliers) {
      expect(p.heightIn).toBeGreaterThanOrEqual(L.heightIn.min);
      expect(p.heightIn).toBeLessThanOrEqual(L.heightIn.max);
      expect(p.weightLb).toBeGreaterThanOrEqual(L.weightLb.min);
      expect(p.weightLb).toBeLessThanOrEqual(L.weightLb.max);
      expect(p.ratings.speed).toBeLessThanOrEqual(speedCapOf(p.weightLb));
      for (const v of Object.values(p.ratings)) expect(v).toBeLessThanOrEqual(L.ratingCap);
      expect(p).not.toEqual(PLAIN.players[p.id]);
    }
  });

  it('caps speed by weight', () => {
    expect(speedCapOf(200)).toBe(99);
    expect(speedCapOf(265)).toBe(90);
    expect(speedCapOf(320)).toBe(80);
  });

  it('leaves ordinary players and distributions unchanged', () => {
    const ordinary = all.filter((p) => rollOutlier(SEED, p) === null);
    for (const p of ordinary) expect(noDeal(p)).toEqual(noDeal(PLAIN.players[p.id]!));
    const plain = Object.values(PLAIN.players);
    for (const k of ['heightIn', 'weightLb'] as const) expect(Math.abs(mean(all.map((p) => p[k])) - mean(plain.map((p) => p[k])))).toBeLessThan(1);
    const speed = (ps: Player[]): number => mean(ps.map((p) => p.ratings.speed));
    expect(Math.abs(speed(all) - speed(plain))).toBeLessThan(1);
  });
});
