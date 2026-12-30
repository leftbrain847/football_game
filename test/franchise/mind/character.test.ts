import { describe, expect, it } from 'vitest';
import { PERSONALITY_KEYS } from '../../../src/franchise';
import { basisOf, CHARACTER_WORDS, characterOf, DEFAULT_CHARACTER_CONFIG as C, levelOf, seasonsIn, surenessOf, wordsOf, type Looks } from '../../../src/franchise/mind/character';
import { hashNormal } from '../../../src/franchise/trade/noise';

/** Men drawn as the league draws them (mean and spread of the prior), looked at in `looks`. */
const N = 4000;
const men = Array.from({ length: N }, (_, i) => ({
  id: `m${i}`,
  personality: Object.fromEntries(PERSONALITY_KEYS.map((k) => [k, Math.round(Math.min(99, Math.max(0, C.prior.mean + C.prior.sd * hashNormal(5, 'truth', i, k))))])) as Record<(typeof PERSONALITY_KEYS)[number], number>,
}));
const own = (n: number): Looks => ({ seasons: Array.from({ length: n }, (_, i) => 2030 + i), own: Array.from({ length: n }, (_, i) => 2030 + i) });
const away = (n: number): Looks => ({ ...own(n), own: [] });
/** Average miss of the read, and its stated sd. */
const miss = (l: Looks): { real: number; said: number } => {
  let s = 0, sd = 0;
  for (const m of men) { const c = characterOf(77, m, l); s += (c.workEthic.mean - m.personality.workEthic) ** 2; sd = c.workEthic.sd; }
  return { real: Math.sqrt(s / N), said: sd };
};

describe('what you know of a man', () => {
  it('is as good as it says it is: before the draft, from outside and on your team', () => {
    for (const l of [own(0), own(1), own(3), away(1), away(5)]) {
      const m = miss(l);
      expect(Math.abs(m.real / m.said - 1)).toBeLessThan(0.05);
    }
  });
  it('starts with a good chunk of it before the draft, then gets surer every season, faster on your team', () => {
    const first = miss(own(0)).real;
    expect(1 - (first / C.prior.sd) ** 2).toBeGreaterThan(0.6);
    for (let n = 1; n <= 6; n++) {
      expect(miss(own(n)).said).toBeLessThan(miss(own(n - 1)).said);
      expect(miss(away(n)).said).toBeLessThan(miss(away(n - 1)).said);
      expect(miss(own(n)).said).toBeLessThan(miss(away(n)).said);
    }
  });
  it('is near certain after three seasons on your team: the words are his own level or the next one to it, almost always', () => {
    let near = 0, exact = 0;
    for (const m of men) {
      const e = characterOf(77, m, own(3)).composure, d = Math.abs(levelOf(e.mean) - levelOf(m.personality.composure));
      expect(surenessOf(e)).toBe('sure');
      near += Number(d <= 1); exact += Number(d === 0);
    }
    expect(near / N).toBeGreaterThan(0.99);
    expect(exact / N).toBeGreaterThan(0.75);
    expect(surenessOf(characterOf(77, men[0]!, own(2)).composure)).toBe('likely');
    expect(surenessOf(characterOf(77, men[0]!, own(0)).composure)).toBe('guess');
  });
  it('can be wrong at first, and is the same every time it is asked', () => {
    const wrong = men.filter((m) => levelOf(characterOf(77, m, own(0)).workEthic.mean) !== levelOf(m.personality.workEthic)).length / N;
    expect(wrong).toBeGreaterThan(0.2);
    expect(wrong).toBeLessThan(0.6);
    expect(characterOf(77, men[3]!, own(2))).toEqual(characterOf(77, men[3]!, own(2)));
    expect(characterOf(78, men[3]!, own(2))).not.toEqual(characterOf(77, men[3]!, own(2)));
  });
});

describe('the words', () => {
  it('say how sure you are, and never a number', () => {
    expect(wordsOf('workEthic', { mean: 70, sd: 9 })).toBe('Might be a hard worker');
    expect(wordsOf('workEthic', { mean: 70, sd: 6 })).toBe('Looks to be a hard worker');
    expect(wordsOf('workEthic', { mean: 70, sd: 4 })).toBe('A hard worker');
    expect(wordsOf('workEthic', { mean: 53, sd: 9 })).toBe('Nothing stands out yet');
    for (const k of PERSONALITY_KEYS) for (const mean of [10, 35, 50, 70, 90]) for (const sd of [9, 6, 4]) expect(wordsOf(k, { mean, sd })).not.toMatch(/\d/);
    for (const k of PERSONALITY_KEYS) expect(new Set(CHARACTER_WORDS[k]).size).toBe(5);
  });
  it('name what the read stands on', () => {
    expect(basisOf(own(0))).toBe('Only a first look, from before the draft');
    expect(basisOf(own(1))).toBe('A first look before the draft and 1 season in the league, on your team');
    expect(basisOf({ seasons: [1, 2, 3], own: [3] })).toBe('A first look before the draft and 3 seasons in the league, 1 of them on your team');
    expect(basisOf(away(4))).toBe('A first look before the draft and 4 seasons in the league');
    expect(seasonsIn({ experience: 3 }, 2030)).toEqual([2027, 2028, 2029]);
  });
});
