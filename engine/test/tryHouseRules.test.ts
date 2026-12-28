/**
 * House rules rule on a two-point try's snap as on any other (`applyTwoPoint`'s `ruled`): a rule that takes the play
 * away makes the try no good, `touchdown` makes it good, points outcomes add on top; no rule, the try as played.
 */
import { describe, expect, it } from 'vitest';
import { applyTwoPoint, deepMerge, DEFAULT_GAME_CONFIG, houseRuling, NEXT_ALL_ON, resolveConfig, runPlay, startSeries, twoPointSetup, type CustomRule, type DriveState, type GameConfig } from '../src';

// With every feature on, as games are played (the bare engine scores on about one try in twenty).
const PLAYED = deepMerge(DEFAULT_GAME_CONFIG, NEXT_ALL_ON);
const withRule = (rule: CustomRule) => resolveConfig(deepMerge(PLAYED, { customRules: { list: [rule] } } as Partial<GameConfig> as GameConfig));
const plain = resolveConfig(PLAYED);
// After a touchdown by team 0: team 1 receives; the try is team 0's snap from the 2.
const after = { ...startSeries(plain), score: [6, 0] as [number, number], drive: { ...startSeries(plain).drive, offense: 1 as const } };

function tries(cfg = plain): { play: ReturnType<typeof runPlay>['state']; drive: DriveState }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const s = twoPointSetup(after, cfg, 100 + i);
    const r = runPlay({ config: cfg, setup: s, inputs: [{ tick: 0, input: { type: 'callPlay', playId: i % 2 ? 'insideZone' : 'slant' } }, { tick: 1, input: { type: 'snap' } }], log: false });
    return { play: r.state, drive: { offense: 0, down: s.down!, distance: s.distance!, yardsToGoal: s.yardsToGoal!, spotX: s.spotX ?? 26.65, plays: 0 } };
  });
}

describe('house rules on the try', () => {
  const plays = tries();
  const asPlayed = plays.map((t) => applyTwoPoint(after, t.play, plain).kick.good);

  it('no rule: the try as played (some good, some not)', () => {
    expect(asPlayed.some(Boolean)).toBe(true);
  });

  it('a rule that takes the play away makes every try it fires on no good, and says so', () => {
    const cfg = withRule({ name: 'No goal-to-go', when: [{ id: 'goalToGo' }], then: { id: 'incomplete' } });
    for (const t of plays) {
      const r = applyTwoPoint(after, t.play, cfg, 2, { drive: t.drive });
      expect(r.kick.good).toBe(false);
      expect(r.series.score).toEqual([6, 0]);
      expect(r.kick.houseRule).toBe(0);
      expect(houseRuling(r.kick, cfg)).toBe('incomplete');
    }
  });

  it('a touchdown ruling makes it good; points outcomes add on top of the try as played', () => {
    const td = withRule({ name: 'Free try', when: [{ id: 'goalToGo' }], then: { id: 'touchdown' } });
    expect(plays.every((t) => applyTwoPoint(after, t.play, td, 2, { drive: t.drive }).series.score[0] === 8)).toBe(true);
    const dp = withRule({ name: 'Two for the defense', when: [{ id: 'goalToGo' }], then: { id: 'defensePoints', n: 2 } });
    plays.forEach((t, i) => {
      const r = applyTwoPoint(after, t.play, dp, 2, { drive: t.drive });
      expect(r.kick.good).toBe(asPlayed[i]);
      expect(r.series.score).toEqual([asPlayed[i] ? 8 : 6, 2]);
    });
  });

  it('the rule reads the try\'s own drive: a condition it doesn\'t meet leaves the try alone', () => {
    const far = withRule({ name: 'Own half', when: [{ id: 'ownHalf' }], then: { id: 'incomplete' } });
    plays.forEach((t, i) => expect(applyTwoPoint(after, t.play, far, 2, { drive: t.drive }).kick.good).toBe(asPlayed[i]));
  });
});
