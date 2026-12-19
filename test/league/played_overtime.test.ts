import { describe, expect, it } from 'vitest';
import { emptyBox } from '../../src/franchise';
import { gameKey, resultOf, type PlayedGame } from '../../src/league/myseason/played';

const job = { season: 2028, week: 2, home: 'h', away: 'a' };
const base = (): PlayedGame => ({ key: gameKey(job), year: 2028, week: 2, home: 'h', away: 'a', score: [10, 7], box: emptyBox(), snaps: {}, plays: 0 });

describe('a played game keeps its overtime flag', () => {
  it('a played result that went to overtime reads as overtime through resultOf', () => {
    expect(resultOf({ ...base(), overtime: true }).overtime).toBe(true);
  });
  it('a played game saved before the field existed reads as not overtime', () => {
    const old = JSON.parse(JSON.stringify(base())) as PlayedGame;
    expect('overtime' in old).toBe(false);
    expect(resultOf(old).overtime).toBe(false);
  });
});
