import { describe, expect, it } from 'vitest';
import { DEFAULT_RATINGS, RATING_KEYS } from '../../engine/src';
import {
  addReps, baselineOf, baselineRatings, bestPositions, bodyAdjustments, COMPOSITES, DEFAULT_FIT_CONFIG, familiarityAt, fitAt, learnOutlook,
  POSITION_SPECS, POSITIONS, rankAt, skillGrowth, toEngineRatings, type FitConfig, type FitPlayer, type Position,
} from '../../src/franchise';

/** A player with an ideal body for `pos` and its average-starter ratings, plus overrides. */
const mk = (position: Position, over: Partial<FitPlayer['ratings']> = {}, body: Partial<Pick<FitPlayer, 'heightIn' | 'weightLb'>> = {}): FitPlayer => ({
  position,
  heightIn: Math.round(POSITION_SPECS[position].heightIn.mean),
  weightLb: Math.round(POSITION_SPECS[position].weightLb.mean),
  ratings: { ...baselineRatings(position), ...over },
  ...body,
});
const PHYSICAL = ['speed', 'acceleration', 'agility', 'strength'];

describe('fit config', () => {
  it('every position has a body rule, weights and technique; weights name ratings or composites', () => {
    for (const p of POSITIONS) {
      expect(DEFAULT_FIT_CONFIG.body.perPosition[p].heightIn.ideal).toBe(POSITION_SPECS[p].heightIn.mean);
      const keys = Object.keys(DEFAULT_FIT_CONFIG.weights[p]);
      expect(keys.length).toBeGreaterThan(0);
      for (const k of keys) expect([...RATING_KEYS, ...Object.keys(COMPOSITES)]).toContain(k);
      for (const k of DEFAULT_FIT_CONFIG.learnable[p]) expect(PHYSICAL).not.toContain(k);
    }
  });
});

describe('average starters', () => {
  it('an average starter with an average body is a 75 at home, with no adjustments, and plays engine-neutral', () => {
    for (const p of POSITIONS) {
      const f = fitAt(mk(p), p);
      expect(f.overall).toBe(DEFAULT_FIT_CONFIG.overall.average);
      expect(f.natural).toBe(true);
      expect(f.familiarity).toBe(1);
      expect(f.adjustments).toEqual([]);
      for (const k of RATING_KEYS) expect(f.engine[k]).toBe(DEFAULT_RATINGS.neutral);
      expect(f.why).toBe(`75 ${p}: no standout strengths`);
    }
  });

  it('his best position is his own', () => {
    for (const p of POSITIONS.filter((x) => x !== 'K' && x !== 'P')) expect(bestPositions(mk(p))[0]!.position).toBe(p);
  });
});

describe('archetypes', () => {
  const rb = mk('RB', { speed: 92, acceleration: 93, elusiveness: 90, ballSecurity: 85 });
  const bigWr = mk('WR', { speed: 90, strength: 80 }, { heightIn: 79, weightLb: 250 });
  const smallWr = mk('WR', { speed: 90, strength: 80 }, { heightIn: 71, weightLb: 205 });

  it('an elite back is an elite RB and beats any receiver there', () => {
    expect(fitAt(rb, 'RB').overall).toBeGreaterThanOrEqual(80);
    expect(fitAt(rb, 'RB').overall).toBeGreaterThan(fitAt(bigWr, 'RB').overall);
  });

  it("a 6'7\" 250 lb receiver at RB trucks people but loses agility", () => {
    const big = fitAt(bigWr, 'RB'), small = fitAt(smallWr, 'RB');
    expect(big.ratings.strength).toBeGreaterThan(small.ratings.strength);
    expect(big.ratings.agility).toBeLessThan(small.ratings.agility - 10);
    const truck = (f: typeof big): number => f.components.find((c) => c.key === 'trucking')!.value;
    expect(truck(big)).toBeGreaterThan(truck(small));
    expect(big.notes.join(' ')).toMatch(/6'7" is tall for a running back: .*agility -\d+/);
    expect(big.notes.join(' ')).toMatch(/250 lb is heavy for a running back: .*strength \+\d+/);
    expect(big.why).toMatch(/^\d+ RB: .*trucking \d+.*, but .+/);
  });

  it('a light guard gets pushed; a short corner loses coverage; a tall receiver wins at the catch point', () => {
    expect(fitAt(mk('OG', {}, { weightLb: 270 }), 'OG').ratings.runBlock).toBeLessThan(baselineOf('OG', 'runBlock') - 5);
    expect(fitAt(mk('CB', {}, { heightIn: 67 }), 'CB').ratings.coverage).toBeLessThan(baselineOf('CB', 'coverage'));
    expect(fitAt(mk('WR', {}, { heightIn: 78 }), 'WR').ratings.hands).toBeGreaterThan(baselineOf('WR', 'hands'));
  });

  it('a guard can play center far better than a quarterback can play tackle', () => {
    expect(fitAt(mk('OG'), 'C').overall).toBeGreaterThan(65);
    expect(fitAt(mk('QB'), 'OT').overall).toBeLessThan(fitAt(mk('OG'), 'C').overall - 25);
  });

  it('kickers kick: a big leg wins at K regardless of body', () => {
    expect(fitAt(mk('K', { kickPower: 95, kickAccuracy: 92 }, { heightIn: 68, weightLb: 170 }), 'K').overall).toBeGreaterThan(85);
  });

  it('body adjustments are capped', () => {
    for (const a of bodyAdjustments({ heightIn: 84, weightLb: 380 }, 'CB')) expect(Math.abs(a.points)).toBeLessThanOrEqual(DEFAULT_FIT_CONFIG.body.maxAdjust);
  });
});

describe('familiarity and growth', () => {
  it('starts from the related-position table and grows with reps, fastest early, to 1', () => {
    expect(familiarityAt('OT', 'OT')).toBe(1);
    expect(familiarityAt('OT', 'OG')).toBeCloseTo(0.8);
    expect(familiarityAt('QB', 'DT')).toBe(0);
    const f = (r: number): number => familiarityAt('WR', 'RB', r);
    expect(f(150)).toBeGreaterThan(f(0));
    expect(f(150) - f(0)).toBeGreaterThan(f(600) - f(450));
    expect(f(DEFAULT_FIT_CONFIG.familiarity.repsToLearn)).toBe(1);
    expect(f(10_000)).toBe(1);
  });

  it('a newcomer loses technique, not athleticism, and wins it back with reps', () => {
    const wr = mk('WR', {}, { heightIn: 71, weightLb: 205 });
    const fresh = fitAt(wr, 'RB'), learned = fitAt(wr, 'RB', { reps: addReps({}, 'RB', 600) });
    expect(fresh.ratings.elusiveness).toBeLessThan(learned.ratings.elusiveness);
    expect(fresh.ratings.speed).toBe(learned.ratings.speed);
    expect(learned.overall).toBeGreaterThan(fresh.overall);
    expect(fresh.notes.join(' ')).toMatch(/New at RB \(30% familiar\)/);
    expect(learned.familiarity).toBe(1);
  });

  it('skill growth: only learnable ratings below the position average, capped, faster with work ethic', () => {
    const wr = { ...mk('WR'), personality: { workEthic: 50 } };
    const g = skillGrowth(wr, 'RB', 500);
    expect(Object.keys(g).sort()).toEqual(['ballSecurity', 'elusiveness', 'passBlock'].sort());
    expect(g.elusiveness).toBeCloseTo(3);
    expect(skillGrowth({ ...wr, personality: { workEthic: 100 } }, 'RB', 500).elusiveness!).toBeGreaterThan(g.elusiveness!);
    expect(skillGrowth(wr, 'RB', 100_000).elusiveness).toBe(baselineOf('RB', 'elusiveness') - baselineOf('WR', 'elusiveness'));
    expect(skillGrowth(mk('RB'), 'RB', 500)).toEqual({});
  });
});

describe('position changes: tools carry over, technique lags', () => {
  // A buried, fast, strong 6'5" 262 lb end: the "move him to RB" bet.
  const eliteDe = mk('DE', { speed: 90, acceleration: 92, agility: 82, strength: 90, passRush: 88, blockShedding: 84 }, { heightIn: 77, weightLb: 262 });
  const te = mk('TE', { speed: 82, acceleration: 82 });
  const cases: [string, FitPlayer, Position, { now: [number, number]; learned: [number, number] }][] = [
    ['elite-athlete DE → RB', eliteDe, 'RB', { now: [58, 68], learned: [72, 80] }],
    ['TE → RB (a fullback type)', te, 'RB', { now: [60, 70], learned: [65, 73] }],
    ['WR → CB', mk('WR'), 'CB', { now: [60, 70], learned: [70, 78] }],
    ['OT → DT', mk('OT'), 'DT', { now: [55, 66], learned: [68, 76] }],
  ];
  for (const [name, p, pos, want] of cases) {
    it(`${name}: playable now, clearly better once learned, never past his own position`, () => {
      const o = learnOutlook(p, pos);
      expect(o.now).toBeGreaterThanOrEqual(want.now[0]);
      expect(o.now).toBeLessThanOrEqual(want.now[1]);
      expect(o.learned).toBeGreaterThanOrEqual(want.learned[0]);
      expect(o.learned).toBeLessThanOrEqual(want.learned[1]);
      expect(o.learned).toBeGreaterThan(o.now);
      expect(o.learned).toBeLessThanOrEqual(fitAt(p, p.position).overall);
      expect(bestPositions(p)[0]!.position).toBe(p.position);
      for (const g of o.gaps) expect(DEFAULT_FIT_CONFIG.learnable[pos]).toContain(g.key);
    });
  }

  it('the elite athlete starts 10–20 under his ceiling; a nearby position (TE → RB) costs less than a far one', () => {
    const de = learnOutlook(eliteDe, 'RB'), t = learnOutlook(te, 'RB');
    expect(de.learned - de.now).toBeGreaterThanOrEqual(10);
    expect(de.learned - de.now).toBeLessThanOrEqual(20);
    expect(t.learned - t.now).toBeLessThan(de.learned - de.now);
    expect(de.gaps.map((g) => g.key)).toEqual(expect.arrayContaining(['elusiveness', 'ballSecurity']));
    expect(de.repsLeft).toBe(DEFAULT_FIT_CONFIG.familiarity.repsToLearn);
  });

  it('physical tools carry over unchanged; technique never drops below his own rating', () => {
    const f = fitAt(eliteDe, 'RB'), noBody = { ...eliteDe, heightIn: 70, weightLb: 214 };
    expect(fitAt(noBody, 'RB').ratings.speed).toBe(eliteDe.ratings.speed);
    const wr = mk('WR');
    expect(fitAt(wr, 'RB').ratings.elusiveness).toBeGreaterThanOrEqual(wr.ratings.elusiveness);
    expect(f.notes.join(' ')).toMatch(/New at RB \(0% familiar\): elusiveness -30, ball security -30/);
  });

  it('a polished player carries some of his technique edge; reps close the gap; learned at home is a no-op', () => {
    const raw = mk('DE', { passRush: 60, blockShedding: 55, tackling: 55 }), polished = mk('DE', { passRush: 95, blockShedding: 90, tackling: 88 });
    expect(learnOutlook(polished, 'LB').learned).toBeGreaterThan(learnOutlook(raw, 'LB').learned);
    const half = learnOutlook(eliteDe, 'RB', { reps: { RB: 300 } });
    expect(half.now).toBeGreaterThan(learnOutlook(eliteDe, 'RB').now);
    expect(half.repsLeft).toBe(300);
    expect(learnOutlook(eliteDe, 'DE')).toMatchObject({ repsLeft: 0, gaps: [] });
    // Throwing is talent: an end never learns to throw like a quarterback.
    expect(learnOutlook(eliteDe, 'QB').gaps.map((g) => g.key)).not.toContain('throwAccuracy');
    expect(fitAt(eliteDe, 'QB', { reps: { QB: 10_000 } }).ratings.throwAccuracy).toBe(eliteDe.ratings.throwAccuracy);
  });
});

describe('explanations, ranking, determinism', () => {
  it('component impacts add up to the overall above an average starter', () => {
    const f = fitAt(mk('CB', { coverage: 90, speed: 95 }), 'CB');
    const sum = f.components.reduce((s, c) => s + c.impact, 0);
    expect(Math.abs(DEFAULT_FIT_CONFIG.overall.average + sum - f.overall)).toBeLessThanOrEqual(1);
    expect(f.why).toMatch(/^\d+ CB: coverage 90, speed 95/);
  });

  it('engine ratings are the effective ratings mapped through the position baseline', () => {
    const f = fitAt(mk('WR', {}, { heightIn: 79, weightLb: 250 }), 'RB');
    expect(f.engine).toEqual(toEngineRatings('RB', f.ratings));
  });

  it('ranks by overall, natural first on ties, then id; same input same output; input untouched', () => {
    const players = [
      { id: 'b', ...mk('WR') }, { id: 'a', ...mk('RB') }, { id: 'c', ...mk('RB', { speed: 95, acceleration: 95 }) }, { id: 'd', ...mk('RB') },
    ];
    const before = JSON.stringify(players);
    const order = rankAt('RB', players).map((r) => r.player.id);
    expect(order).toEqual(['c', 'a', 'd', 'b']);
    expect(rankAt('RB', players)).toEqual(rankAt('RB', players));
    expect(JSON.stringify(players)).toBe(before);
    expect(JSON.parse(JSON.stringify(fitAt(players[0]!, 'RB')))).toEqual(fitAt(players[0]!, 'RB'));
  });

  it('is driven by config: weights and penalties change the answer', () => {
    const speedOnly: FitConfig = { ...DEFAULT_FIT_CONFIG, weights: { ...DEFAULT_FIT_CONFIG.weights, RB: { speed: 1 } } };
    expect(fitAt(mk('RB', { speed: 96 }), 'RB', { config: speedOnly }).overall).toBe(85);
    const noPenalty: FitConfig = { ...DEFAULT_FIT_CONFIG, familiarity: { ...DEFAULT_FIT_CONFIG.familiarity, penalty: 0, penaltyBy: {} } };
    expect(fitAt(mk('WR'), 'RB', { config: noPenalty }).overall).toBeGreaterThan(fitAt(mk('WR'), 'RB').overall);
  });
});
