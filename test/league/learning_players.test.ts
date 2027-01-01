import { describe, expect, it } from 'vitest';
import { DECISIONS, shrunkEpaEdges, type Tendencies } from '../../engine/src';
import { ownWins } from '../../engine/src/sim/aiMoves';
import { newWorld, pendingJobs, playJob, startYear } from '../../src/league';
import { fullLearning } from '../../src/league/learning/config';
import { learningNow } from '../../src/league/learning/state';
import { playersFilm } from '../../src/league/learning/players';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { withFilm } from '../../src/league/season';
import { DEFAULT_SHARED_FILM, withLeagueFilm } from '../../src/league/shared_film';
import { SMALL, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';

/** The Players slider (src/league/learning/players.ts, docs/decisions/new_learning.md): the league's lesson, times the setting; a man's own tries always whole. */

const QUICK = quickLearn(SMALL);
const HURDLE = DECISIONS.move.indexOf('hurdle'), TRUCK = DECISIONS.moveWon.indexOf('truck');
const at = (players: number) => playersFilm({ config: fullLearning({ system: 'new', players }) }, { ...DEFAULT_SHARED_FILM, oddsTries: 250 });
const move = (plain: number, n: number, e: number): Tendencies => { const r = new Array<number>(2 * DECISIONS.move.length).fill(0); r[0] = plain; r[2 * HURDLE] = n; r[2 * HURDLE + 1] = e; return { move: r }; };
const wins = (n: number, over: number): Tendencies => { const r = new Array<number>(2 * DECISIONS.moveWon.length).fill(0); r[2 * TRUCK] = n; r[2 * TRUCK + 1] = Math.round(100 * n * over); return { moveWon: r }; };
/** What a back who never tried it thinks a hurdle is worth, and his edge on a truck, in a league where others found both pay. */
const rookie = (players: number): { hurdle: number; truck: number } => {
  const shared = withLeagueFilm({ vet: { ...move(400, 40, 8000), ...wins(1000, 0.1) } }, { vet: 'RB', rookie: 'RB' }, at(players));
  return { hurdle: shrunkEpaEdges(shared['rookie'], 'move', { enabled: true, priorTries: 12 })[HURDLE]!, truck: ownWins(shared['rookie'], 'truck', 250) };
};

describe('the Players slider', () => {
  it('at 1 is classic\'s own setting, not a copy of it', () => {
    expect(playersFilm({ config: fullLearning({ system: 'new' }) }, DEFAULT_SHARED_FILM)).toBe(DEFAULT_SHARED_FILM);
  });

  it('at 0 every man has his own tries and nothing else', () => {
    const own = { vet: move(400, 40, 8000), other: wins(10, 0.5) };
    expect(withLeagueFilm(own, { vet: 'RB', other: 'RB', rookie: 'RB' }, at(0))).toBe(own);
    expect(rookie(0)).toEqual({ hurdle: 0, truck: 0 });
  });

  it('the higher it is, the more a man who never tried it goes by what the league found', () => {
    const s = [0, 0.5, 1, 1.5, 2].map(rookie);
    for (let i = 1; i < s.length; i++) expect(s[i]!.hurdle).toBeGreaterThan(s[i - 1]!.hurdle);
    // His odds on a move start part of the way to the league's average, reach it at 1, and never pass it: past 1 he is surer, not bolder.
    expect(s[1]!.truck).toBeCloseTo(s[2]!.truck / 2, 3);
    expect(s[3]!.truck).toBeCloseTo(s[2]!.truck, 3);
    expect(s[4]!.truck).toBeCloseTo(s[2]!.truck, 3);
  });

  it('past 1 it takes more of his own tries to change his mind', () => {
    const his = wins(250, -0.1), league = { vet: wins(100_000, 0.1), him: his };
    const odds = (c: number): number => ownWins(withLeagueFilm(league, { vet: 'RB', him: 'RB' }, at(c))['him'], 'truck', 250);
    expect(odds(0)).toBeCloseTo(-0.05, 3);
    expect(odds(1)).toBeCloseTo(0, 2);
    expect(odds(2)).toBeGreaterThan(odds(1) + 0.02);
  });

  it('reaches a league\'s games: at 1 they are classic\'s, at 0 a man plays on his own record', () => {
    const fresh = newWorld(smallFranchise(11), { adaptive: true }), { context, ...j } = startYear(fresh, QUICK);
    // One game's decisions are film enough. That the setting travels with the coaching is learning_switch.test.ts's.
    const season = { ...j.season, learned: playJob(context, pendingJobs({ ...j, context })[0]!).learned! };
    const records = (players?: number) => {
      const learning = players === undefined ? undefined : learningNow(applySandbox(fresh, { ...sandboxOf(fresh.franchise), learning: { system: 'new', players } }))!;
      return withFilm({ ...context, coaching: { ...context.coaching!, ...(learning ? { learning } : {}) } }, season).tendencies!;
    };
    expect(records(1)).toEqual(records());
    expect(records(0)).toEqual(season.learned);
    const tries = (r: ReturnType<typeof records>): number => Object.values(r).reduce((a, t) => a + (t.move ?? []).reduce((b, x, i) => b + (i % 2 ? 0 : x), 0), 0);
    expect(tries(records(2))).toBeGreaterThan(tries(records(1)));
  });
});
