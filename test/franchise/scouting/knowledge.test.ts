import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCOUTING_CONFIG, PHYSICAL_KEYS, biasFor, facetsFor, featureOf, fold, generateClass, generateSchools, generateScouts, knowledgeOf, nominalSd, observe,
  overallEstimate, rangeOf, schoolById, trueOverall, truthOf, valueEstimate, type Prospect, type Report, type Scout,
} from '../../../src/franchise/scouting';

const SEED = 99, YEAR = 2027;
const schools = generateSchools(SEED);
const cls = generateClass(SEED, YEAR, schools);
const base = generateScouts(SEED, 'test', 1)[0]!;
const flat = (over: Partial<Scout['hidden']> = {}, skill = 3): Scout => ({
  ...base, id: `t${skill}${over.accuracy ?? 1}${over.biases?.map((b) => b.kind).join('') ?? ''}`,
  regionSkill: { east: skill, north: skill, south: skill, west: skill },
  groupSkill: { passers: skill, backs: skill, oline: skill, dline: skill, linebackers: skill, secondary: skill, kickers: skill },
  hidden: { accuracy: 1, biases: [], ...over },
});
const neutral = flat();
const ctx = (week: number) => ({ seed: SEED, year: YEAR, week });
const schoolOf = (p: Prospect) => schoolById(schools, p.schoolId);
const looks = (p: Prospect, scout: Scout, n: number, method: Report['method'] = 'film'): Report[] =>
  Array.from({ length: n }, (_, w) => observe(ctx(w + 1), p, schoolOf(p), scout, method));

describe('fold', () => {
  it('weights by precision and always narrows', () => {
    const e = fold({ mean: 50, sd: 10 }, 70, 10);
    expect(e.mean).toBeCloseTo(60);
    expect(e.sd).toBeCloseTo(10 / Math.sqrt(2));
    expect(fold({ mean: 50, sd: 2 }, 90, 20).mean).toBeLessThan(51);
    expect(fold({ mean: 50, sd: 5 }, 90, 0)).toEqual({ mean: 50, sd: 5 });
  });
});

describe('knowledge', () => {
  const p = cls.find((q) => q.testingInvite && !q.skipsDrills && !q.formerPosition)!;

  it('starts from the public record and narrows with every look', () => {
    const k0 = knowledgeOf(p, [], schoolOf(p));
    for (const f of facetsFor(p.position)) expect(k0.facets[f].sd).toBeGreaterThan(0);
    let prev = overallEstimate(p.position, k0).sd;
    for (let n = 1; n <= 5; n++) {
      const sd = overallEstimate(p.position, knowledgeOf(p, looks(p, neutral, n), schoolOf(p))).sd;
      expect(sd).toBeLessThan(prev);
      prev = sd;
    }
  });

  it('gives every facet a range inside 0–99 that holds the mean', () => {
    const k = knowledgeOf(p, looks(p, neutral, 2), schoolOf(p));
    for (const f of facetsFor(p.position)) {
      const [lo, hi] = rangeOf(k.facets[f]);
      expect(lo).toBeGreaterThanOrEqual(0); expect(hi).toBeLessThanOrEqual(99);
      expect(lo).toBeLessThanOrEqual(Math.round(k.facets[f].mean)); expect(hi).toBeGreaterThanOrEqual(Math.round(k.facets[f].mean));
    }
  });

  it('is honest for unbiased scouts: the 80% band holds the truth about 80% of the time', () => {
    let inside = 0, n = 0;
    for (const q of cls) {
      const o = overallEstimate(q.position, knowledgeOf(q, looks(q, neutral, 2), schoolOf(q)));
      const [lo, hi] = rangeOf(o);
      if (trueOverall(q) >= lo && trueOverall(q) <= hi) inside++;
      n++;
    }
    expect(inside / n).toBeGreaterThan(0.7);
    expect(inside / n).toBeLessThan(0.99);
  });

  it('pins athletic facets and exact numbers at the testing event, unless he skips the drills', () => {
    const k = knowledgeOf(p, [observe(ctx(15), p, schoolOf(p), null, 'testing')], schoolOf(p));
    expect(k.measured).toEqual(p.truth.measurables);
    for (const f of PHYSICAL_KEYS) {
      expect(k.facets[f].sd).toBeLessThan(2);
      expect(Math.abs(k.facets[f].mean - p.truth.ratings[f])).toBeLessThan(8);
    }
    const skipper = cls.find((q) => q.skipsDrills);
    if (skipper) expect(knowledgeOf(skipper, [observe(ctx(15), skipper, schoolOf(skipper), null, 'testing')], schoolOf(skipper)).measured).toBeNull();
  });

  it('never carries the truth', () => {
    const k = knowledgeOf(p, looks(p, neutral, 3), schoolOf(p));
    expect(JSON.stringify(k)).not.toContain('truth');
    expect(Object.keys(k).sort()).toEqual(['facets', 'flagsKnown', 'looks', 'measured', 'rumorsCleared', 'rumorsOpen']);
  });

  it('values a prospect with an uncertainty that shrinks with scouting', () => {
    const a = valueEstimate(p, knowledgeOf(p, [], schoolOf(p))), b = valueEstimate(p, knowledgeOf(p, looks(p, neutral, 4), schoolOf(p)));
    expect(b.sd).toBeLessThan(a.sd);
  });
});

describe('reports', () => {
  const p = cls[5]!;

  it('are deterministic and depend on who looks', () => {
    expect(observe(ctx(3), p, schoolOf(p), neutral, 'film')).toEqual(observe(ctx(3), p, schoolOf(p), neutral, 'film'));
    expect(observe(ctx(3), p, schoolOf(p), neutral, 'film').obs).not.toEqual(observe(ctx(4), p, schoolOf(p), neutral, 'film').obs);
  });

  it('carry trust from listed skill only: hidden accuracy changes the error, not the stated sd', () => {
    const good = flat({ accuracy: 0.7 }), bad = flat({ accuracy: 1.5 });
    const rg = observe(ctx(2), p, schoolOf(p), good, 'film'), rb = observe(ctx(2), p, schoolOf(p), bad, 'film');
    expect(rg.sd).toEqual(rb.sd);
    let eg = 0, eb = 0;
    for (const q of cls.slice(0, 80)) for (let w = 0; w < 3; w++) {
      const og = observe(ctx(w), q, schoolOf(q), good, 'film'), ob = observe(ctx(w), q, schoolOf(q), bad, 'film');
      for (const f of Object.keys(og.obs) as (keyof typeof og.obs)[]) { eg += Math.abs(og.obs[f]! - truthOf(q, f)); eb += Math.abs(ob.obs[f]! - truthOf(q, f)); }
    }
    expect(eb).toBeGreaterThan(eg * 1.5);
  });

  it('are trusted more from better-skilled scouts and less at weak schools and for position switchers', () => {
    expect(nominalSd('film', 'skill', flat({}, 5), p, schoolOf(p))!).toBeLessThan(nominalSd('film', 'skill', flat({}, 1), p, schoolOf(p))!);
    const lower = schools.find((s) => s.tier === 'lower')!, power = schools.find((s) => s.tier === 'power')!;
    expect(nominalSd('film', 'skill', neutral, p, lower)!).toBeGreaterThan(nominalSd('film', 'skill', neutral, p, power)!);
    expect(nominalSd('film', 'skill', neutral, { ...p, formerPosition: 'WR' }, power)!).toBeGreaterThan(nominalSd('film', 'skill', neutral, { ...p, formerPosition: null }, power)!);
    expect(nominalSd('medical', 'skill', neutral, p, power)).toBeUndefined();
  });

  it('see only what their method sees', () => {
    const iv = observe(ctx(16), p, schoolOf(p), neutral, 'interview');
    expect(iv.obs.awareness).toBeDefined();
    expect(iv.obs.workEthic).toBeDefined();
    expect(iv.obs.loyalty).toBeUndefined();
    expect(iv.obs.speed).toBeUndefined();
    const med = observe(ctx(16), p, schoolOf(p), neutral, 'medical');
    expect(Object.keys(med.obs)).toEqual(['injuryRisk']);
    expect(observe(ctx(2), p, schoolOf(p), neutral, 'film').measured).toBeNull();
    expect(observe(ctx(17), p, schoolOf(p), neutral, 'workout').measured).toEqual(p.truth.measurables);
  });

  it('lean the way a scout is biased: a size-lover overrates big players, not small ones', () => {
    const lover = flat({ biases: [{ kind: 'size', strength: 1.5 }] });
    const bySize = [...cls].sort((a, b) => featureOf('size', b, schoolOf(b)) - featureOf('size', a, schoolOf(a)));
    const lean = (list: Prospect[]) => {
      let s = 0, n = 0;
      for (const q of list) for (let w = 0; w < 3; w++) {
        const a = observe(ctx(w), q, schoolOf(q), lover, 'film'), b = observe(ctx(w), q, schoolOf(q), neutral, 'film');
        s += a.obs.potential! - b.obs.potential!; n++;
      }
      return s / n;
    };
    expect(lean(bySize.slice(0, 40))).toBeGreaterThan(3);
    expect(lean(bySize.slice(-40))).toBeLessThan(-3);
    expect(biasFor(lover, 'medical', bySize[0]!, schoolOf(bySize[0]!))).toBe(0);
  });

  it('find true flags and clear false rumours through background checks', () => {
    const all = Array.from({ length: 3 }, (_, i) => generateClass(SEED + i, YEAR, schools)).flat();
    const flagged = all.filter((q) => q.truth.flags.length > 0);
    let found = 0, total = 0;
    for (const q of flagged) { const r = observe(ctx(5), q, schoolOf(q), neutral, 'background'); found += r.flagsFound.length; total += q.truth.flags.length; for (const f of r.flagsFound) expect(q.truth.flags).toContain(f); }
    expect(found / total).toBeGreaterThan(0.7);
    const falsely = all.filter((q) => q.rumors.some((f) => !q.truth.flags.includes(f)));
    for (const q of falsely) for (const f of observe(ctx(5), q, schoolOf(q), neutral, 'background').rumorsCleared) expect(q.truth.flags).not.toContain(f);
    const k = knowledgeOf(flagged[0]!, [observe(ctx(5), flagged[0]!, schoolOf(flagged[0]!), neutral, 'background')], schoolOf(flagged[0]!));
    for (const f of k.flagsKnown) expect(k.rumorsOpen).not.toContain(f);
  });

  it('write a note in plain words', () => {
    for (const m of ['film', 'game', 'interview', 'medical', 'background'] as const) expect(observe(ctx(16), p, schoolOf(p), neutral, m).note.length).toBeGreaterThan(5);
    expect(DEFAULT_SCOUTING_CONFIG.methods.testing.byScout).toBe(false);
  });
});
