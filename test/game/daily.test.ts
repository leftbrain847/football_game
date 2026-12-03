import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, runPlay, type PlayState } from '../../engine/src';
import {
  DEFAULT_DAILY,
  DEFAULT_SCREEN,
  dailyChallenge,
  dailyStats,
  dayNumber,
  emptyDailyHistory,
  finishPlay,
  hashText,
  newGame,
  nextPlay,
  readDailyHistory,
  recordDaily,
  scoreDaily,
  shareText,
  squareOf,
} from '../../src/game';

describe('the Daily Drive', () => {
  it('counts days like the calendar', () => {
    expect(dayNumber('1970-01-01')).toBe(0);
    expect(dayNumber('2000-03-01')).toBe(11017);
    expect(dayNumber('2026-12-03')! - dayNumber('2026-11-30')!).toBe(3);
    expect(dayNumber('2028-03-01')! - dayNumber('2028-02-28')!).toBe(2); // leap year
    expect(dayNumber('2027-01-01')! - dayNumber('2026-12-31')!).toBe(1);
    expect(dayNumber('Dec 3')).toBeNull();
    expect(dayNumber('2026-13-01')).toBeNull();
  });

  it('the same date gives everyone the same drive; other dates differ', () => {
    const a = dailyChallenge('2026-12-03', 32), b = dailyChallenge('2026-12-03', 32);
    expect(a).toEqual(b);
    const seen = new Set(Array.from({ length: 30 }, (_, i) => dailyChallenge(`2026-12-${String(i + 1).padStart(2, '0')}`, 32).seed));
    expect(seen.size).toBe(30);
    expect(hashText('abc')).toBe(hashText('abc'));
  });

  it('every day is a fair drive: within its kind, two different teams, every kind shows up', () => {
    const kinds = new Set<string>();
    for (let d = 1; d <= 120; d++) {
      const date = `2027-${String(Math.ceil(d / 28)).padStart(2, '0')}-${String(((d - 1) % 28) + 1).padStart(2, '0')}`;
      const c = dailyChallenge(date, 32);
      kinds.add(c.kind.id);
      expect(c.yardsToGoal).toBeGreaterThanOrEqual(c.kind.yardsToGoal[0]);
      expect(c.yardsToGoal).toBeLessThanOrEqual(c.kind.yardsToGoal[1]);
      expect(c.snaps).toBeGreaterThanOrEqual(c.kind.snaps[0]);
      expect(c.snaps).toBeLessThanOrEqual(c.kind.snaps[1]);
      expect(c.offense).not.toBe(c.defense);
      expect(c.offense).toBeGreaterThanOrEqual(0);
      expect(c.defense).toBeLessThan(32);
      expect(c.blurb).not.toMatch(/\{/);
    }
    expect(kinds.size).toBe(DEFAULT_DAILY.kinds.length);
    expect(() => dailyChallenge('soon', 32)).toThrow();
  });

  it('scores a touchdown by snaps to spare, a miss by yards gained, and shows a square per snap', () => {
    const c = { ...dailyChallenge('2026-12-03', 32), yardsToGoal: 30, snaps: 6 };
    const td = scoreDaily(c, [
      { offense: 0, outcome: 'firstDown', yards: 12 },
      { offense: 0, outcome: 'continue', yards: 0 },
      { offense: 0, outcome: 'touchdown', yards: 18 },
    ]);
    expect(td).toMatchObject({ touchdown: true, snapsUsed: 3, yards: 30, points: 700 + 3 * 50, line: 'Touchdown in 3 of 6 snaps', squares: '🟩⬜🏈' });
    const miss = scoreDaily(c, [
      { offense: 0, outcome: 'continue', yards: 6 },
      { offense: 0, outcome: 'continue', yards: -3 },
      { offense: 0, outcome: 'interception', yards: 0 },
      { offense: 1, outcome: 'touchdown', yards: 70 },
    ]);
    expect(miss).toMatchObject({ touchdown: false, snapsUsed: 3, yards: 3, points: 15, line: 'Stopped 27 yards short', squares: '🟨🟥❌' });
    expect(squareOf({ outcome: 'turnoverOnDowns', yards: 2 })).toBe('❌');
    // A best-ever miss still scores below any touchdown.
    expect(scoreDaily({ ...c, yardsToGoal: 95 }, [{ offense: 0, outcome: 'continue', yards: 200 }]).points).toBeLessThan(DEFAULT_DAILY.points.touchdown);
  });

  it('shares plain text: the day, the result, the squares, the streak; no names or links', () => {
    const c = dailyChallenge('2026-12-03', 32);
    const r = scoreDaily(c, [{ offense: 0, outcome: 'touchdown', yards: c.yardsToGoal }]);
    const t = shareText(c, r, 4);
    expect(t.split('\n')).toEqual([`Daily Drive · Dec 3 · ${c.kind.title}`, `Touchdown in 1 of ${c.snaps} snaps · ${r.points} pts`, '🏈', '4-day streak']);
    expect(t).not.toMatch(/http|www/);
  });

  it('only the first try of a day counts; streaks run over consecutive days', () => {
    let h = emptyDailyHistory();
    const play = (date: string, td: boolean) => {
      const c = dailyChallenge(date, 32);
      const r = scoreDaily(c, [{ offense: 0, outcome: td ? 'touchdown' : 'continue', yards: td ? c.yardsToGoal : 4 }]);
      const out = recordDaily(h, c, r);
      h = out.history;
      return out.counted;
    };
    expect(play('2026-12-01', true)).toBe(true);
    expect(play('2026-12-01', false)).toBe(false);
    expect(h.days['2026-12-01']!.touchdown).toBe(true);
    play('2026-12-02', false);
    play('2026-12-03', true);
    expect(dailyStats(h, '2026-12-03')).toMatchObject({ played: 3, touchdowns: 2, streak: 3, best: 3 });
    // Not played yet today: yesterday's streak still stands; miss a day and it's gone.
    expect(dailyStats(h, '2026-12-04').streak).toBe(3);
    expect(dailyStats(h, '2026-12-05').streak).toBe(0);
    play('2026-12-06', true);
    expect(dailyStats(h, '2026-12-06')).toMatchObject({ streak: 1, best: 3 });
  });

  it('reads back a saved history and drops anything malformed', () => {
    const h = readDailyHistory(JSON.stringify({ days: { '2026-12-01': { points: 850, touchdown: true, snaps: 4, squares: '🟩🟩🟨🏈' }, nope: { points: 1 }, '2026-12-02': { points: 'x' } } }));
    expect(Object.keys(h.days)).toEqual(['2026-12-01']);
    expect(readDailyHistory('{broken')).toEqual(emptyDailyHistory());
    expect(readDailyHistory(null)).toEqual(emptyDailyHistory());
  });
});

describe('a one-drive game (the Daily Drive on the game screen)', () => {
  const base = deepMerge(DEFAULT_GAME_CONFIG, { sport: { series: { startYardsToGoal: 40 } } });
  /** Your snap with the AI as QB (no thumbs in a test). */
  const snap = (g: ReturnType<typeof newGame>): { state: PlayState; config: ReturnType<typeof nextPlay>['config'] } => {
    const n = nextPlay(g, base);
    const auto = { ...n.config, qb: { ...n.config.qb, policy: 'heuristic' } } as typeof n.config;
    return { state: runPlay({ config: auto, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'insideZone' } }, { tick: 1, input: { type: 'snap' } }], log: false }).state, config: n.config };
  };

  it('starts where the challenge says and ends on the snap budget or when the drive ends, never with their ball', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const flow = { ...DEFAULT_SCREEN.flow, drivesPerTeam: 1, theirDrives: 0, snapLimit: 3 };
      let g = newGame(seed, base);
      expect(g.series.drive.yardsToGoal).toBe(40);
      let n = 0;
      while (!g.over && n < 10) {
        const s = snap(g);
        g = finishPlay(g, s.state, 'insideZone', s.config, flow).game;
        n++;
      }
      expect(g.over).toBe(true);
      expect(n).toBeLessThanOrEqual(3);
      expect(g.log.every((p) => p.offense === 0)).toBe(true);
      const ended = g.log[g.log.length - 1]!.outcome;
      if (n < 3) expect(['touchdown', 'interception', 'fumbleLost', 'turnoverOnDowns', 'safety']).toContain(ended);
    }
  });

  it('a normal game is unchanged: four drives each, no snap budget', () => {
    const flow = DEFAULT_SCREEN.flow;
    expect(flow.theirDrives).toBeUndefined();
    expect(flow.snapLimit).toBeUndefined();
  });
});
