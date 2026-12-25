/** Onside kicks and simmed fourth downs (lane KI). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, kickoff, resolveConfig, startSeries, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { DEFAULT_SCREEN, LiveLog, newGame, simTheirDrive, type GameState } from '../../../src/game';
import { kickOnside, kickoffDue, onsideTime } from '../../../src/game/next/ki_return_game';
import { ENGINE_FOURTH } from '../../../src/game/next/ki_offer';
import { pbpLine } from '../../../src/game/pause_menu';
import { recomputeKick } from '../../../src/league';
import { COL, kickCheck } from '../../../src/league/playlog';

const base = DEFAULT_GAME_CONFIG, plain = resolveConfig(base), flow = { ...DEFAULT_SCREEN.flow, drivesPerTeam: 50 };
const on: DeepPartial<LayeredConfig>[] = [{ next: { ki: { enabled: true } } }];
const scored = (seed: number, score: [number, number], quarter = 4, secondsLeft = 60, receiver: 0 | 1 = 1): GameState => {
  const g = newGame(seed, base, true);
  return { ...g, log: [{ offense: receiver === 1 ? 0 : 1, playId: 'extraPoint', outcome: 'continue', yards: 0, headline: 'Extra point good', detail: '' }], series: { ...g.series, score, drive: { ...g.series.drive, offense: receiver } }, clock: { ...g.clock!, quarter, secondsLeft } };
};

describe('an onside kick', () => {
  it('off, or on without the call, every kickoff is today\'s', () => {
    const s = startSeries(plain), half = resolveConfig(base, { next: { ki: { onside: true } } }), deep = resolveConfig(base, ...on);
    for (let i = 0; i < 50; i++) for (const c of [half, deep]) expect(kickoff(s, c, i)).toEqual(kickoff(s, plain, i));
  });
  it('comes back about as often as it says, and leaves a short field either way', () => {
    let back = 0;
    for (let s = 0; s < 1500; s++) {
      const g = scored(s, [10, 14]), k = kickOnside(g, base, flow, undefined, on), d = k.game.series.drive;
      expect(d.offense).toBe(k.kick.good ? 0 : 1);
      expect(d.yardsToGoal).toBeGreaterThan(44);
      expect(d.yardsToGoal).toBeLessThan(56);
      expect(d).toMatchObject({ down: 1, plays: 0 });
      expect(kickoffDue(k.game)).toBe(false);
      expect(k.game.series.score).toEqual([10, 14]);
      if (k.kick.good) back++;
    }
    expect(back / 1500).toBeGreaterThan(0.06);
    expect(back / 1500).toBeLessThan(0.12);
  });
  it('is yours to call when behind in the last quarter; the computer waits for the last two minutes and a score or two', () => {
    expect(onsideTime(scored(1, [10, 14], 4, 600), base, true)).toBe(true);
    expect(onsideTime(scored(1, [14, 14], 4, 600), base, true)).toBe(false);
    expect(onsideTime(scored(1, [10, 14], 3, 60), base, true)).toBe(false);
    expect(onsideTime(scored(1, [14, 10], 4, 600, 0), base, false)).toBe(false);
    expect(onsideTime(scored(1, [14, 10], 4, 100, 0), base, false)).toBe(true);
    expect(onsideTime(scored(1, [34, 10], 4, 100, 0), base, false)).toBe(false);
  });
  it('its row plays again', () => {
    for (let s = 0; s < 40; s++) {
      const log = new LiveLog({ seed: s, home: 'H', away: 'A', engine: [{}] });
      kickOnside(scored(s, [10, 14]), base, flow, log, on);
      const a = recomputeKick(log.wh, 0);
      expect(kickCheck(a.kick, a.after)).toBe(log.wh.plays[0]![COL.check]);
      expect(pbpLine(log.wh, 0, ['H', 'A'], 100).text).toBe(`Onside kick · ${a.kick.good ? 'recovered' : 'the receivers have it'}`);
    }
  });
});

describe('Sim drive', () => {
  const drives = (kicks: Parameters<typeof simTheirDrive>[7]) => Array.from({ length: 12 }, (_, s) => {
    const g = newGame(s, base, true);
    return simTheirDrive({ ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 } } }, base, flow, null, undefined, null, null, kicks).records;
  });
  it('off: the same drive as before, with no kick; on: a team with no staff punts and kicks', () => {
    const before = Array.from({ length: 12 }, (_, s) => {
      const g = newGame(s, base, true);
      return simTheirDrive({ ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 } } }, base, flow).records;
    });
    expect(drives(null)).toEqual(before);
    const off = drives(null).flat(), with1 = drives({ ...ENGINE_FOURTH, layers: on }).flat();
    expect(off.some((r) => r.playId === 'punt' || r.playId === 'fieldGoal')).toBe(false);
    expect(with1.some((r) => r.playId === 'punt' || r.playId === 'fieldGoal')).toBe(true);
  });
});
