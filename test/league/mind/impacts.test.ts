import { describe, expect, it } from 'vitest';
import { careerAges, overall, type Player } from '../../../src/franchise';
import type { Character } from '../../../src/franchise/mind/character';
import { DEFAULT_LEAGUE_SIM_CONFIG as L, developPlayer } from '../../../src/league';
import { injuryChance } from '../../../src/league/injury';
import { growthEdge, idleLabels, idleScores, impactsOf, type Impact } from '../../../src/league/mind/impacts';
import { testPlayer } from '../../franchise/helpers';

const YEAR = 2030;
const young = (over: Partial<Player> = {}): Player => ({ id: 'p1', ...testPlayer('WR', { birthYear: YEAR - 22, potential: 99, devCurve: 'standard', traits: [], ...over }) });
const char = (workEthic: number, sd = 0.001): Character => Object.fromEntries(['workEthic', 'composure', 'leadership', 'loyalty', 'ambition'].map((k) => [k, { mean: k === 'workEthic' ? workEthic : 53, sd }])) as Character;
// What loyalty and ambition change (a man's say when his deal ends, your word to him) and leadership (teaching) has its own tests: stay_impacts.test.ts, word_impacts.test.ts, passing.test.ts.
const say = (p: Player, c: Character, known: Parameters<typeof impactsOf>[0]['known'] = null): string[] => impactsOf({ player: p, year: YEAR, character: c, known }).filter((x) => x.impact !== 'stay' && x.impact !== 'word' && x.from !== 'leadership').map((x) => x.text);

describe('work ethic', () => {
  it.each(['WR', 'QB', 'OT'] as const)('has the size the offseason really gives it (%s)', (position) => {
    const man = (): Player => ({ id: 'p1', ...testPlayer(position, { birthYear: YEAR - 22, potential: 99, devCurve: 'standard', traits: [] }) });
    // The same man with the same luck, a year on, over many years' draws: hard worker against average.
    const grown = (workEthic: number): number => {
      let s = 0;
      for (let seed = 0; seed < 600; seed++) { const p = man(); s += overall(developPlayer({ ...p, personality: { ...p.personality, workEthic } }, YEAR + 1, seed)) - overall(p); }
      return s / 600;
    };
    const real = grown(93) - grown(53), said = growthEdge({ player: man(), year: YEAR, character: char(93), known: null, cfg: L });
    expect(said.lo).toBeCloseTo(said.hi, 3);
    expect(Math.abs(real - said.lo)).toBeLessThan(0.1);
  });
  it('is said in points, as a range when you are not sure', () => {
    expect(say(young(), char(93))).toEqual([`Grows 0.6 overall points a year faster than an average worker until he is ${careerAges(young()).peakAge}, never past his ceiling.`]);
    expect(say(young(), char(80, 9))[0]).toMatch(/^Grows 0\.\d to 0\.\d overall points a year faster/);
    expect(say(young(), char(20))[0]).toMatch(/^Grows 0\.\d overall points a year slower/);
    expect(say(young(), char(53, 9))[0]).toMatch(/^Could grow anywhere from/);
    expect(say(young(), char(62, 9))[0]).toMatch(/^Grows up to 0\.\d overall points a year faster/);
    expect(say(young(), char(44, 9))[0]).toMatch(/^Grows up to 0\.\d overall points a year slower/);
    expect(say(young(), char(53))[0]).toMatch(/^Grows about as fast/);
  });
  it('says when it no longer matters', () => {
    expect(say(young({ birthYear: YEAR - 31 }), char(93))).toEqual(['Work ethic only speeds up growth, and he is done growing.']);
    const p = young();
    expect(say({ ...p, potential: overall(p) }, char(93))).toEqual(['Work ethic only speeds up growth, and he has reached his ceiling.']);
  });
  it('gives away nothing hidden about a prospect: not his curve, ceiling, labels or true scores', () => {
    const base = young(), c = char(80, 9), text = say(base, c, {});
    for (const p of [young({ devCurve: 'late' }), young({ potential: 40 }), young({ traits: ['brittle'] }), { ...base, personality: { ...base.personality, workEthic: 3 } }]) expect(say(p, c, {})).toEqual(text);
    expect(text[0]).toContain('while he is still growing');
  });
});

describe('labels', () => {
  it('say what the injury roll really does with them', () => {
    const c = { kind: 'tackled' as const, closing: 4 }, body = (traits: string[]) => ({ weightLb: 200, age: 24, traits });
    const I = L.game.injury, plain = injuryChance(I, c, body([]), 210);
    for (const t of ['iron_man', 'brittle'] as const) {
      const m = injuryChance(I, c, body([t]), 210) / plain;
      expect(say(young({ traits: [t] }), char(53))[1]).toBe(`${Math.round(Math.abs(m - 1) * 100)}% ${m > 1 ? 'more' : 'less'} likely than another man to be hurt by the same hit.`);
    }
  });
  it('that do nothing say nothing', () => {
    expect(say(young({ traits: ['film_room', 'showman'] }), char(53))).toHaveLength(1);
  });
});

describe('the list', () => {
  it('names what does nothing yet', () => {
    expect(idleScores()).toEqual(['composure']);
    expect(idleLabels()).toEqual(['film_room', 'big_stage', 'streaky', 'showman', 'quiet_pro']);
  });
  it('leaves out an impact whose switch is off', () => {
    let on = false;
    const list: Impact[] = [{ id: 'x', scores: ['loyalty'], on: () => on, say: () => 'Stays.' }];
    const c = { player: young(), year: YEAR, character: char(53), known: null };
    expect(impactsOf(c, list)).toEqual([]);
    expect(idleScores(list)).toContain('loyalty');
    on = true;
    expect(impactsOf(c, list)).toEqual([{ impact: 'x', from: 'loyalty', text: 'Stays.' }]);
    expect(idleScores(list)).not.toContain('loyalty');
  });
});
