/** How a result is told: its color is the ball's fate for you, and a gain or a spot never rounds onto a line it didn't reach. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, type PlayResult } from '../../engine/src';
import { ballOn, describePlay, gainShown, newGame, resultTone, wholeSpot } from '../../src/game';
import { spotWords } from '../../src/game/pause_menu';
import { bugDown } from '../../src/game/score_bug';

const run = { kind: 'run', outcome: 'catch', reason: 'tackle', yards: 0, targetId: null, winnerId: null, tacklerId: null } as unknown as PlayResult;

describe('the banner\'s color', () => {
  it('your ball given up is bad however far it went', () => {
    for (const outcome of ['turnoverOnDowns', 'fumbleLost', 'interception', 'safety'] as const) expect(resultTone({ offense: 0, outcome, yards: 12 })).toBe('bad');
    expect(resultTone({ offense: 0, outcome: 'continue', yards: 4 })).toBe('good');
    expect(resultTone({ offense: 0, outcome: 'continue', yards: 3 })).toBe('plain');
    expect(resultTone({ offense: 0, outcome: 'continue', yards: -1 })).toBe('bad');
    expect(resultTone({ offense: 0, outcome: 'firstDown', yards: 0.3 })).toBe('good');
  });
  it('theirs is good for you, and their first down never is', () => {
    for (const outcome of ['turnoverOnDowns', 'fumbleLost', 'interception', 'safety'] as const) expect(resultTone({ offense: 1, outcome, yards: 12 })).toBe('good');
    expect(resultTone({ offense: 1, outcome: 'firstDown', yards: 0 })).toBe('bad');
    expect(resultTone({ offense: 1, outcome: 'continue', yards: 0 })).toBe('good');
    expect(resultTone({ offense: 1, outcome: 'continue', yards: 6 })).toBe('plain');
  });
});

describe('a gain in words', () => {
  it('stopped short of the sticks never reads as reaching them', () => {
    expect(describePlay(run, 'continue', 9.6, { toGo: 10 }).headline).toBe('Gain of 9');
    expect(describePlay(run, 'turnoverOnDowns', 0.7, { toGo: 1 }).detail).toBe('No gain');
    // 2.4 to go reads "3rd & 2", so 1.8 of them is not "Gain of 2".
    expect([gainShown(1.8, 'continue', 2.4), gainShown(8.9, 'continue', 9.4), gainShown(1.2, 'continue', 2.4)]).toEqual([1, 8, 1]);
    expect(gainShown(9.4, 'continue', 10)).toBe(9);
    expect(gainShown(9.6, 'firstDown', 9.5)).toBe(10);
    expect(gainShown(9.6, 'continue')).toBe(10);
    expect(gainShown(-2.6, 'continue', 10)).toBe(-3);
  });
});

describe('a spot in words', () => {
  it('is never on a goal line, and either side of midfield agrees', () => {
    expect([wholeSpot(0.3, 100), wholeSpot(99.8, 100), wholeSpot(49.7, 100)]).toEqual([1, 99, 50]);
    expect([spotWords(0.3, 100), spotWords(99.8, 100), spotWords(49.7, 100)]).toEqual(['opp 1', 'own 1', 'midfield']);
    expect([ballOn(0.3, 'ALB', 'RIC'), ballOn(99.8, 'ALB', 'RIC'), ballOn(50.4, 'ALB', 'RIC')]).toEqual(['RIC 1', 'ALB 1', '50']);
  });
});

describe('the score bug during a try', () => {
  const g = newGame(3, deepMerge(DEFAULT_GAME_CONFIG, {}));
  it('is the scorer\'s ball on no down, before the pick and on the snap', () => {
    // You scored: the drive is already theirs (the kickoff to come).
    const after = { ...g.series, drive: { ...g.series.drive, offense: 1 as const } };
    expect(bugDown({ series: after, try: { team: 0, after, option: null } })).toEqual({ offense: 0, line: 'Try', spot: false });
    expect(bugDown({ series: after, try: null })).toEqual({ offense: 1, line: '1st & 10', spot: true });
  });
});
