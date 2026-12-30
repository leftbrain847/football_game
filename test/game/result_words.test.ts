/** How a result is told: its color is the ball's fate for you, and a gain or a spot never rounds onto a line it didn't reach. */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, step, type PlayerInput, type PlayResult, type SimEvent } from '../../engine/src';
import { ballOn, DEFAULT_SCREEN, describePlay, finishPlay, gainShown, LiveLog, newGame, nextPlay, resultTone, wholeSpot } from '../../src/game';
import { COL, replayPlay, type Warehouse } from '../../src/league';
import { playByPlay, spotWords } from '../../src/game/pause_menu';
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

describe('the play-by-play', () => {
  it('tells a dropped-back play as it ended, not as "No gain"', () => {
    const wh = passGame();
    const lines = playByPlay(wh, ['HOM', 'AWY'], () => false, { listMax: Infinity });
    let sacks = 0, falls = 0;
    for (const l of lines) {
      const r = wh.plays[l.row]!, end = replayPlay(wh, l.row).state.result!;
      expect(l.text.startsWith('Four verticals · ')).toBe(true);
      if (end.reason === 'sack') { sacks++; expect(l.text).toContain(`Sacked, loss of ${Math.round(-r[COL.yards]! / 100)}`); }
      else if (r[COL.carrier]! < 0 && r[COL.target]! >= 0 && end.outcome === 'incomplete') { falls++; expect(l.text).toContain('Incomplete'); }
      expect(l.text).not.toContain('No gain · 1st down');
    }
    // The card's own name, not one made from its id ("Pa boot").
    const boot = { ...wh, programs: wh.programs.map(() => ({ kind: 'engine' as const, id: 'paBoot' })) };
    expect(playByPlay(boot, ['HOM', 'AWY'], () => false, { listMax: 1 })[0]!.text).toContain('Play-action boot · ');
    // The new plays too (they are not in the engine's own list), and a sack on one is told as a sack.
    const screens = { ...wh, programs: wh.programs.map(() => ({ kind: 'engine' as const, id: 'rbScreen' })) };
    const told = playByPlay(screens, ['HOM', 'AWY'], () => false, { listMax: Infinity });
    expect(told.every((l) => l.text.startsWith('Back screen · '))).toBe(true);
    expect(told.filter((l) => l.text.includes('Sacked')).length).toBe(sacks);
    // A run the passer keeps logs no carrier: its yards, never a sack or a throw.
    const kept = { ...wh, programs: wh.programs.map(() => ({ kind: 'engine' as const, id: 'insideZone' })), plays: wh.plays.map((r) => r.map((v, k) => (k === COL.carrier || k === COL.target || k === COL.tt ? -1 : v))) };
    for (const l of playByPlay(kept, ['HOM', 'AWY'], () => false, { listMax: Infinity })) expect(l.text).not.toMatch(/Sacked|No throw|Incomplete/);
    expect(sacks).toBeGreaterThan(0);
    expect(falls).toBeGreaterThan(0);
  }, 60_000);
});

/** A hundred and twenty of the engine passer's four verticals, logged as the game screen logs them. */
function passGame(): Warehouse {
  const base = deepMerge(DEFAULT_GAME_CONFIG, {}), log = new LiveLog({ seed: 1, home: 'HOM', away: 'AWY', engine: [{}] });
  for (let seed = 1; seed <= 120; seed++) {
    const g = newGame(seed, base), np = nextPlay(g, base, null, null, [], true);
    log.begin();
    let s = createPlay(np.config, np.setup);
    const events: SimEvent[] = [];
    for (let t = 0; t < 3000 && s.phase !== 'resolved'; t++) {
      const inputs: PlayerInput[] = t === 0 ? [{ type: 'callPlay', playId: 'fourVerticals' }] : t === 1 ? [{ type: 'snap' }] : [];
      log.inputs(s.tick, inputs);
      s = step(s, inputs, np.config);
      events.push(...s.events);
    }
    log.snap(g, np, 'fourVerticals', s, events, finishPlay(g, s, 'fourVerticals', np.config, DEFAULT_SCREEN.flow, { events, onField: np.onField }).game);
  }
  return log.wh;
}
