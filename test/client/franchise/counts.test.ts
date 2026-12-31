/** Counts read right for one: "1 tackle", "1 try", "1 yd" (src/franchise/words.ts), on a man's career, his moves and his memory. */
import { afterAll, describe, expect, it } from 'vitest';
import { countOf, moveWords, sentenceOf } from '../../../src/franchise';
import { movesSection, statWords } from '../../../src/client/franchise/career';
import { smallFranchise } from '../../league/fixtures';
import { fakePage, type FakeNode } from '../fake_dom';

const dom = fakePage();
afterAll(() => dom.restore());

/** A count of one with a plural noun after it. */
const WRONG = /(^|[^\d.,])-?1 (yds|yards|tackles|tries|moves|sacks|games|seasons|jukes|spins|trucks|hurdles)\b/;

describe('one and many', () => {
  it('the helper', () => {
    expect([0, 1, 2, 1204, -1].map((n) => countOf(n, 'yard'))).toEqual(['0 yards', '1 yard', '2 yards', '1,204 yards', '-1 yard']);
    expect([1, 3].map((n) => countOf(n, 'try', 'tries'))).toEqual(['1 try', '3 tries']);
  });

  it('a career of ones', () => {
    const one = { pa: 1, pc: 1, py: 1, ra: 1, ry: 1, rc: 1, cy: 1, tk: 1, sk: 1, bt: 1, mv: 1, jk: 1, jkw: 1, mb: 1, ms: 1 };
    const text = [...statWords(one), ...moveWords(one), ...movesSection(one)!.map((n) => (n as unknown as FakeNode).textContent)];
    for (const t of text) expect(t).not.toMatch(WRONG);
    expect(text).toContain('1 tackle broken by a move in 1 try.');
    expect(text).toContain('On defense: beaten by 1 move, stopped 1.');
  });

  it('more than one, with the share once there are enough tries', () => {
    const text = (movesSection({ jk: 20, jkw: 5 })![0] as unknown as FakeNode).textContent;
    expect(text).toBe('5 tackles broken by a move in 20 tries (25%).');
  });

  it('a touchdown from the one', () => {
    const s = smallFranchise(), [a, b] = Object.values(s.rosters)[0]!.active, vs = s.league.teams[1]!.id;
    for (const how of ['run', 'throw'] as const) for (const first of [true, false]) for (let g = 0; g < 8; g++)
      expect(sentenceOf(s, a!, { k: 'td', y: 2030, g, how, yd: 1, bt: 1, vs, first, ...(how === 'throw' ? { to: b } : {}) } as never)).not.toMatch(WRONG);
  });
});
