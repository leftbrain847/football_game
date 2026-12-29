/** Return rates over many simmed games, off by default: `LONG=1 GAMES=200 npx vitest run --silent=false test/league/return_rates_measure.test.ts`. */
import { writeFileSync } from 'node:fs';
import { describe, it, vi } from 'vitest';
import { replayPlay, COL, DEFAULT_LEAGUE_SIM_CONFIG, playGame, returnIdOf, type GameSimConfig } from '../../src/league';
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { smallFranchise } from './fixtures';

const N = Number(process.env.GAMES ?? 100), FROM = Number(process.env.FROM ?? 0);
vi.setConfig({ testTimeout: 3_600_000 });
describe.skipIf(!process.env.LONG)('return rates', () => {
  it('measures', () => {
    const more = JSON.parse(process.env.MORE ?? '{}') as DeepPartial<GameConfig>;
    const config: GameSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, kicking: { enabled: process.env.OFF !== '1' }, engine: deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, more) as DeepPartial<GameConfig> };
    const out: unknown[] = [];
    let pts = 0, plays = 0;
    for (let k = FROM; k < FROM + N; k++) {
      const f = smallFranchise(11 + (k % 8)), t = f.league.teams.map((x) => x.id), h = k % t.length, a = (h + 1 + (Math.floor(k / t.length) % (t.length - 1))) % t.length;
      const g = playGame(f, t[h]!, t[a]!, 1000 + k, { config, log: true }), wh = g.log!;
      pts += g.score[0] + g.score[1]; plays += g.plays;
      wh.plays.forEach((r, i) => {
        const id = returnIdOf(wh, r);
        if (!id) return;
        const st = replayPlay(wh, i).state, m = wh.moves.filter((x) => x[0] === i);
        out.push({ k, id, yds: r[COL.yards]! / 100, outcome: r[COL.outcome], from: r[COL.yardsToGoal], ticks: r[COL.ticks], result: st.result?.outcome, moves: m.map((x) => [x[3], x[5]]), gross: id === 'puntReturn' ? wh.plays[i - 1]![COL.kickYds]! / 100 : null });
      });
    }
    writeFileSync(`${process.env.OUT ?? '/tmp/returns'}_${FROM}.json`, JSON.stringify({ n: N, pts, plays, out }));
  });
});
