/** Your kicks in a game (lane KI, `next.ki`): on your own call, under your press, and played again from the log. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { generateFranchise, matchLineups } from '../../../src/franchise';
import { DEFAULT_SCREEN, LiveLog, aiKick, kickDown, kickTry, newGame, type GameState, type Lineups } from '../../../src/game';
import { COL, kickCheck, PLAY_KINDS } from '../../../src/league/playlog';
import { recomputeKick as again } from '../../../src/league';

const base = DEFAULT_GAME_CONFIG, flow = { ...DEFAULT_SCREEN.flow, drivesPerTeam: 50 };
const f = generateFranchise(11);
const [you, them] = f.league.teams.map((t) => t.id) as [string, string];
const lineups: Lineups = matchLineups(f, you, them);
const press = (power: number, aim: number): DeepPartial<LayeredConfig>[] => [{ next: { ki: { enabled: true, press: { power, aim } } } }];
const yours = (g: GameState, ytg: number, down = 4): GameState => ({ ...g, series: { ...g.series, drive: { offense: 0, down, distance: 8, yardsToGoal: ytg, spotX: 26.65, plays: 3 } } });

describe('your kick', () => {
  it('is yours on any down, and the game goes on from it', () => {
    const g = yours(newGame(7, base, true), 70, 3);
    const k = kickDown(g, base, flow, 'punt', lineups, undefined, press(1, 0));
    expect(k.game.series.drive.offense).toBe(1);
    expect(k.game.clock!.secondsLeft).toBeLessThan(g.clock!.secondsLeft);
    expect(k.record).toMatchObject({ offense: 0, playId: 'punt' });
    expect(k.from).toBe(g.series);
  });

  it('with no layers is the same kick an AI staff gets', () => {
    const g = yours(newGame(9, base, true), 70);
    expect(aiKick(g, base, flow, { fourth: () => 'punt' }, lineups)).toEqual(kickDown(g, base, flow, 'punt', lineups));
    expect(aiKick(g, base, flow, { fourth: () => 'go' }, lineups)).toBeNull();
    expect(aiKick(yours(g, 70, 2), base, flow, { fourth: () => 'punt' }, lineups)).toBeNull();
  });

  it('goes on the line of the man who kicked it: a quarterback put at kicker, the punter, the extra point too', () => {
    const [h, a] = lineups!, qb = h.slots.QB[0]!, mine: Lineups = [{ ...h, slots: { ...h.slots, K: [qb] } }, a];
    const g = yours(newGame(8, base, true, true), 27), fg = kickDown(g, base, flow, 'fieldGoal', mine);
    expect(fg.game.box.lines[qb.id]).toMatchObject({ fga: 1, f4a: 1, ...(fg.kick.good ? { fgm: 1, fgl: 44 } : {}) });
    const t: GameState = { ...g, box: fg.game.box, try: { team: 0, after: { ...g.series, drive: { ...g.series.drive, offense: 1 } }, option: { points: 1, yardsToGoal: 33, kick: true } } };
    expect(kickTry(t, base, flow, mine)!.game.box.lines[qb.id]).toMatchObject({ fga: 1, xpa: 1 });
    const p = kickDown(yours(newGame(7, base, true), 70), base, flow, 'punt', mine);
    expect(p.game.box.lines[h.slots.P[0]!.id]).toEqual({ pn: 1, pny: Math.round(p.kick.distanceYds), pnl: Math.round(p.kick.distanceYds) });
    // Quick play has nobody to name.
    expect(kickDown(g, base, flow, 'fieldGoal').game.box).toEqual(g.box);
  });

  it('every kick row plays again from the log, press and all', () => {
    let differs = 0, kickoffs = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const log = new LiveLog({ seed, home: you, away: them, engine: [{}] });
      const g = yours(newGame(seed, base, true, true), seed % 2 ? 72 : 30);
      const layers = press(0.6 + (seed % 9) / 10, ((seed % 7) - 3) / 6);
      const k = kickDown(g, base, flow, seed % 2 ? 'punt' : 'fieldGoal', lineups, log, layers);
      if (JSON.stringify(k.kick) !== JSON.stringify(kickDown(g, base, flow, seed % 2 ? 'punt' : 'fieldGoal', lineups).kick)) differs++;
      const t: GameState = { ...g, try: { team: 0, after: { ...g.series, drive: { ...g.series.drive, offense: 1 } }, option: { points: 1, yardsToGoal: 33, kick: true } } };
      kickTry(t, base, flow, lineups, log, layers);
      kickoffs += log.wh.plays.filter((r) => PLAY_KINDS[r[COL.kind]!] === 'kickoff').length;
      log.wh.plays.forEach((r, i) => {
        const a = again(log.wh, i);
        expect(kickCheck(a.kick, a.after), `${seed} ${PLAY_KINDS[r[COL.kind]!]}`).toBe(r[COL.check]);
      });
    }
    // The press is doing something, so the rows above did need it.
    expect(differs).toBeGreaterThan(15);
    expect(kickoffs).toBeGreaterThan(2);
  });
});
