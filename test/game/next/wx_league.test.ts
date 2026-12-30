/** Conditions in a league game: the snaps you play go through the stepper with the weather's layer, and their rows replay. */
import { describe, expect, it } from 'vitest';
import { createPlay, step, type PlayerInput, type PlayState } from '../../../engine/src';
import { isRefused, LeagueGame, TakenInputs, type LayersFor } from '../../../src/game/league_game';
import { CLEAR_SKY, skyLayers, type GameSky } from '../../../src/game/next/wx_weather';
import { COL, replayPlay, startJob, stateCheck } from '../../../src/league';
import { standardGames } from '../../league/stepper_fixtures';

const g = standardGames().find((x) => x.name === 'standard 2')!;
const SNOW: GameSky = { sky: 'snow', strength: 1, towardDeg: 60 };

/** Your first `n` snaps (both sides of the ball) under `sky`: each one's result and whether its row was the snap played. */
function play(sky: GameSky, n: number): { ends: PlayState[]; matched: boolean[]; lg: LeagueGame; rows: number[] } {
  const lg = new LeagueGame(startJob(g.ctx, g.job)), base = lg.view().base;
  const on = { next: { wx: { enabled: true } } };
  // As the screen has it: its own layers on the line-up, the weather on the game's conditions.
  const layers: LayersFor = () => [on];
  lg.conditions = (side) => skyLayers(sky, side === 'offense' ? 0 : 1, base);
  const ends: PlayState[] = [], matched: boolean[] = [], rows: number[] = [];
  while (ends.length < n && !lg.done) {
    const l = lg.lineUp({}, layers);
    if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
    const taken = new TakenInputs(), cfg = l.snap.config;
    let s = createPlay(cfg, l.snap.setup);
    while (s.phase !== 'resolved') {
      const inputs: PlayerInput[] = s.tick === 0 ? [{ type: 'callPlay', playId: l.snap.playId }] : s.tick === 5 ? [{ type: 'snap' }] : s.tick === 60 && s.call.type === 'pass' ? [{ type: 'throwAt', x: 20, y: s.losY + 9 }] : [];
      taken.add(s.tick, inputs);
      s = step(s, inputs, cfg);
    }
    const r = lg.playYours(l, taken.all, s);
    if (isRefused(r)) throw new Error(r.refused);
    ends.push(s);
    matched.push(r.matched);
    rows.push(r.row!);
  }
  return { ends, matched, lg, rows };
}

describe('weather in a league game', () => {
  it('your snaps in the snow are the rows the step logs, replay from them, and differ from a clear day', () => {
    const snow = play(SNOW, 8), clear = play(CLEAR_SKY, 8);
    expect(snow.matched).toEqual(Array(8).fill(true));
    expect(clear.matched).toEqual(Array(8).fill(true));
    const wh = snow.lg.view().log!;
    for (const row of snow.rows) expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
    // The weather's mark on a result (what the play-by-play words read) comes back from the row as it was played.
    snow.rows.forEach((row, i) => expect(replayPlay(wh, row).state.result?.weather).toEqual(snow.ends[i]!.result?.weather));
    expect(snow.ends[0]!.disks).not.toEqual(clear.ends[0]!.disks);
  });
});
