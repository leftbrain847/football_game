import { describe, expect, it } from 'vitest';
import { overallOf, type Player } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, developPlayer, retireChance } from '../../src/league';
import { testPlayer } from '../franchise/helpers';

const P = (over: Partial<Player> = {}): Player => ({ id: 'p1', ...testPlayer('RB', over) });
const ovr = (p: Player): number => overallOf(p.position, p.ratings);

describe('developPlayer', () => {
  it('grows a young player, never past his potential', () => {
    let p = P({ birthYear: 2006, potential: 80 });
    const start = ovr(p);
    for (let y = 2027; y < 2034; y++) p = developPlayer(p, y, 1);
    expect(ovr(p)).toBeGreaterThan(start);
    expect(ovr(p)).toBeLessThanOrEqual(81); // rounding of single ratings may leave him a point over
  });
  it('declines an old player, legs first', () => {
    let p = P({ birthYear: 1990, potential: 90 });
    const start = p;
    for (let y = 2027; y < 2031; y++) p = developPlayer(p, y, 1);
    expect(ovr(p)).toBeLessThan(ovr(start));
    expect(start.ratings.speed - p.ratings.speed).toBeGreaterThan(start.ratings.awareness - p.ratings.awareness);
  });
  it('adds a year of experience and is the same draw every time', () => {
    const p = P();
    expect(developPlayer(p, 2030, 9).experience).toBe(p.experience + 1);
    expect(developPlayer(p, 2030, 9)).toEqual(developPlayer(p, 2030, 9));
    expect(developPlayer(p, 2030, 9)).not.toEqual(developPlayer(p, 2031, 9));
  });
});

describe('retireChance', () => {
  const R = DEFAULT_LEAGUE_SIM_CONFIG.retirement;
  it('is 0 for the young and 1 past the oldest age or after seasons unsigned', () => {
    expect(retireChance(P({ birthYear: 2005 }), 2027, 0)).toBe(0);
    expect(retireChance(P({ birthYear: 1980 }), 2027, 0)).toBe(1);
    expect(retireChance(P({ birthYear: 2000 }), 2027, R.unsignedSeasons)).toBe(1);
  });
  it('rises with years past his decline age', () => {
    const a = retireChance(P({ birthYear: 1996 }), 2027, 0), b = retireChance(P({ birthYear: 1993 }), 2027, 0);
    expect(b).toBeGreaterThan(a);
  });
});

describe('a league with nothing changed stays the same league', () => {
  it('starters at every position stay within a few points of where the generator put them over 15 offseasons', async () => {
    const { generateFranchise, POSITIONS } = await import('../../src/franchise');
    const { newWorld, newSeason, offseason } = await import('../../src/league');
    let w = newWorld(generateFranchise(2027));
    const starters = () => {
      const f = w.franchise, ids = new Set<string>();
      for (const d of Object.values(f.depthCharts)) for (const s of Object.values(d.slots)) if (s[0]) ids.add(s[0]);
      const by: Record<string, number> = {};
      for (const pos of POSITIONS) { const ps = [...ids].map((id) => f.players[id]!).filter((p) => p.position === pos); by[pos] = ps.reduce((a, p) => a + overallOf(p.position, p.ratings), 0) / ps.length; }
      return by;
    };
    const before = starters();
    for (let y = 0; y < 15; y++) w = offseason(w, { ...newSeason(w.franchise), champion: null }).world;
    const after = starters();
    for (const pos of POSITIONS) expect(Math.abs(after[pos]! - before[pos]!), pos).toBeLessThan(6);
  }, 120_000);
});
