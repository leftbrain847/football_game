import { describe, expect, it } from 'vitest';
import { RATING_KEYS } from '../../../engine/src';
import { ORIGINS, POSITIONS } from '../../../src/franchise';
import {
  DEFAULT_SCOUTING_CONFIG, SCHOOL_TIERS, classPositions, generateClass, generateSchools, prospectName, schoolById, seeded,
  statLine, trueOverall, trueValue, type Prospect,
} from '../../../src/franchise/scouting';
import { FAMOUS_ATHLETES } from '../famous_athletes';

const SEED = 4242, YEAR = 2027;
const schools = generateSchools(SEED);
const cls = generateClass(SEED, YEAR, schools);

describe('schools', () => {
  it('are the franchise origins, each with a tier and a region, the same for the same seed', () => {
    expect(schools.map((s) => s.name).sort()).toEqual([...ORIGINS].sort());
    expect(generateSchools(SEED)).toEqual(schools);
    expect(generateSchools(SEED + 1)).not.toEqual(schools);
    for (const t of SCHOOL_TIERS) expect(schools.filter((s) => s.tier === t).length).toBeGreaterThan(4);
    expect(new Set(schools.map((s) => s.id)).size).toBe(schools.length);
  });
});

describe('draft class', () => {
  it('is deterministic per seed and year', () => {
    expect(generateClass(SEED, YEAR, schools)).toEqual(cls);
    expect(generateClass(SEED, YEAR + 1, schools)[0]).not.toEqual(cls[0]);
  });

  it('has the configured size, unique ids and exactly the configured position mix', () => {
    expect(cls).toHaveLength(DEFAULT_SCOUTING_CONFIG.class.size);
    expect(new Set(cls.map((p) => p.id)).size).toBe(cls.length);
    const mix = DEFAULT_SCOUTING_CONFIG.class.positionMix, total = POSITIONS.reduce((a, p) => a + mix[p], 0);
    for (const pos of POSITIONS) {
      const n = cls.filter((p) => p.position === pos).length;
      expect(Math.abs(n - (mix[pos] / total) * cls.length)).toBeLessThanOrEqual(1);
    }
    expect(classPositions(seeded(1), 10, mix)).toHaveLength(10);
  });

  it('keeps every rating, potential and personality in range, with potential at or above overall', () => {
    for (const p of cls) {
      for (const k of RATING_KEYS) expect(p.truth.ratings[k]).toBeGreaterThanOrEqual(1), expect(p.truth.ratings[k]).toBeLessThanOrEqual(99);
      expect(p.truth.potential).toBeGreaterThanOrEqual(trueOverall(p));
      expect(p.truth.potential).toBeLessThanOrEqual(99);
      expect(p.truth.injuryRisk).toBeGreaterThanOrEqual(1);
      for (const v of Object.values(p.truth.personality)) expect(v).toBeGreaterThanOrEqual(1);
    }
  });

  it('is a talent pyramid: a few first-round talents, many depth players', () => {
    const v = cls.map((p) => trueValue(p)).sort((a, b) => b - a);
    expect(v[0]! - v[31]!).toBeGreaterThan(5);
    expect(v[31]! - v[223]!).toBeGreaterThan(8);
    const ov = cls.map(trueOverall).sort((a, b) => b - a);
    expect(ov[0]).toBeGreaterThan(80);
    expect(ov[Math.floor(cls.length / 2)]).toBeLessThan(72);
  });

  it('separates potential from current ability, so raw high-ceiling players exist', () => {
    const raw = cls.filter((p) => p.truth.potential - trueOverall(p) >= 15);
    const ready = cls.filter((p) => p.truth.potential - trueOverall(p) <= 3);
    expect(raw.length).toBeGreaterThan(5);
    expect(ready.length).toBeGreaterThan(5);
  });

  it('measures faster players faster, stronger players stronger', () => {
    const by = (f: (p: Prospect) => number) => [...cls].sort((a, b) => f(a) - f(b));
    const slow = by((p) => p.truth.ratings.speed).slice(0, 30), fast = by((p) => p.truth.ratings.speed).slice(-30);
    const mean = (l: Prospect[], f: (p: Prospect) => number) => l.reduce((a, p) => a + f(p), 0) / l.length;
    expect(mean(fast, (p) => p.truth.measurables.forty)).toBeLessThan(mean(slow, (p) => p.truth.measurables.forty) - 0.4);
    const weak = by((p) => p.truth.ratings.strength).slice(0, 30), strong = by((p) => p.truth.ratings.strength).slice(-30);
    expect(mean(strong, (p) => p.truth.measurables.bench)).toBeGreaterThan(mean(weak, (p) => p.truth.measurables.bench) + 10);
  });

  it('lists programs exaggerating height, never under it', () => {
    for (const p of cls) expect(p.listed.heightIn).toBeGreaterThanOrEqual(p.truth.measurables.heightIn);
    expect(cls.filter((p) => p.listed.heightIn > p.truth.measurables.heightIn).length).toBeGreaterThan(cls.length / 3);
  });

  it('invites the top of the class to testing and seniors only to the all-star game', () => {
    const C = DEFAULT_SCOUTING_CONFIG.class;
    expect(cls.filter((p) => p.testingInvite)).toHaveLength(C.testingInvites);
    expect(cls.filter((p) => p.allstarInvite).length).toBeLessThanOrEqual(C.allstarInvites);
    for (const p of cls) {
      if (p.allstarInvite) expect(p.seasons).toBeGreaterThanOrEqual(4);
      if (p.skipsDrills) expect(p.testingInvite).toBe(true);
    }
    const invited = cls.filter((p) => p.testingInvite), left = cls.filter((p) => !p.testingInvite);
    const mean = (l: Prospect[]) => l.reduce((a, p) => a + trueValue(p), 0) / l.length;
    expect(mean(invited)).toBeGreaterThan(mean(left) + 4);
  });

  it('gives prospects stories: position switchers record where they came from', () => {
    const withStory = cls.filter((p) => p.story.length > 0);
    expect(withStory.length).toBeGreaterThan(cls.length / 3);
    for (const p of cls) for (const s of p.story) expect(s.text.length).toBeGreaterThan(10);
    const switched = cls.filter((p) => p.story.some((s) => s.kind === 'position_change'));
    expect(switched.length).toBeGreaterThan(0);
    for (const p of switched) expect(p.formerPosition).not.toBeNull();
    for (const p of cls.filter((q) => q.story.some((s) => s.kind === 'captain'))) expect(p.truth.personality.leadership).toBeGreaterThan(30);
  });

  it('flatters players at weak schools in their public signal', () => {
    const gap = (tier: string) => {
      const l = cls.filter((p) => schoolById(schools, p.schoolId).tier === tier);
      let s = 0, n = 0;
      for (const p of l) for (const [k, v] of Object.entries(p.publicSignal)) { s += v - p.truth.ratings[k as keyof typeof p.truth.ratings]; n++; }
      return s / n;
    };
    expect(gap('lower')).toBeGreaterThan(gap('power') + 4);
  });

  it('writes stat lines that rise with production and scale with games', () => {
    const lo = statLine('WR', -10, 12, 12), hi = statLine('WR', 10, 12, 12), half = statLine('WR', 10, 6, 12);
    expect(hi['recYds']!).toBeGreaterThan(lo['recYds']!);
    expect(half['recYds']!).toBeLessThan(hi['recYds']!);
    expect(hi['games']).toBe(12);
  });

  it('has flags with public rumours, some of them false', () => {
    expect(cls.filter((p) => p.truth.flags.length > 0).length).toBeGreaterThan(10);
    const all = Array.from({ length: 4 }, (_, i) => generateClass(SEED + i, YEAR, schools)).flat();
    expect(all.some((p) => p.rumors.some((f) => !p.truth.flags.includes(f)))).toBe(true);
    expect(all.some((p) => p.rumors.some((f) => p.truth.flags.includes(f)))).toBe(true);
  });

  it('never names a prospect after a famous real athlete', () => {
    const famous = new Set(FAMOUS_ATHLETES.map((n) => n.toLowerCase()));
    for (let s = 0; s < 20; s++) for (const p of generateClass(s, YEAR, schools)) expect(famous.has(prospectName(p).toLowerCase())).toBe(false);
  });
});
