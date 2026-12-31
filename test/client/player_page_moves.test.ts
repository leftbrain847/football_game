/** A player's moves in words: one is one, and no share is shown before there are tries enough for it. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { movesSection } from '../../src/client/franchise/career';
import { MOVE_LINE_CONFIG, MOVE_STATS, type StatLine } from '../../src/franchise';
import { fakePage } from './fake_dom';

let page: ReturnType<typeof fakePage>;
beforeAll(() => { page = fakePage(); });
afterAll(() => page.restore());

const said = (tried: number, won: number): string => movesSection({ [MOVE_STATS[0]!.tried]: tried, [MOVE_STATS[0]!.won]: won } as StatLine)![0]!.textContent!;

it('one and many', () => {
  const many = MOVE_LINE_CONFIG.minTries * 2;
  expect(said(1, 1)).toBe('1 tackle broken by a move in 1 try.');
  expect(said(2, 0)).toBe('0 tackles broken by a move in 2 tries.');
  expect(said(many, many / 2)).toBe(`${many / 2} tackles broken by a move in ${many} tries (50%).`);
});
