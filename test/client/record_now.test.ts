/** The record tiles count the game you have just played, before the rest of its week is simmed. */
import { expect, it } from 'vitest';
import { emptyBox } from '../../src/franchise';
import { playedGameOf, recordNow } from '../../src/client/franchise/season';
import { seasonView, withPlayed } from '../../src/league/myseason';
import { smallFranchise } from '../league/fixtures';

const s0 = smallFranchise(31);
/** A team with a game in week 1, at home and away. */
const sides = [true, false].map((home) => s0.league.teams.map((t) => t.id).find((t) => { const m = seasonView(s0, t).mine; return m && (m.home === t) === home; })!);

it.each([['at home', 0], ['away', 1]] as const)('%s: a loss, a win and a tie', (_n, i) => {
  const me = sides[i]!, job = seasonView(s0, me).mine!;
  const after = (us: number, them: number) => { const v = seasonView(withPlayed(s0, playedGameOf(s0, job, me, [us, them], emptyBox(), 0)), me); return recordNow(v, me); };
  expect(recordNow(seasonView(s0, me), me)).toMatchObject({ w: 0, l: 0, t: 0, pf: 0, pa: 0 });
  expect(after(0, 45)).toEqual({ w: 0, l: 1, t: 0, pf: 0, pa: 45 });
  expect(after(24, 17)).toEqual({ w: 1, l: 0, t: 0, pf: 24, pa: 17 });
  expect(after(20, 20)).toEqual({ w: 0, l: 0, t: 1, pf: 20, pa: 20 });
});

it('a playoff game is in no record', () => {
  const me = sides[0]!, job = seasonView(s0, me).mine!, v = seasonView(withPlayed(s0, playedGameOf(s0, job, me, [30, 3], emptyBox(), 0)), me);
  expect(recordNow({ ...v, stage: 'playoffs' }, me)).toBe(v.season.records[me]);
});
