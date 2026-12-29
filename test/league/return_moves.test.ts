/**
 * The box score and the explorer agree on a game with kicks run back as snaps (`GameSimConfig.kicking`): a return is no
 * snap from scrimmage in either, so its moves, yards and touchdowns are in neither's counts. They stay in the play log.
 */
import { describe, expect, it, vi } from 'vitest';
import { MOVE_KINDS } from '../../engine/src/config/moves';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, MCOL, mergeWarehouses, PLAY_KINDS, playGame, returnIdOf, type GameResult, type GameSimConfig, type Warehouse } from '../../src/league';
import { familyKind, familyLabel } from '../../src/league/insight/labels';
import { answer, buildSeasonIndex, emptyDictionary, playerWeeksOf, rollupOf } from '../../src/league/warehouse';
import { smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 60_000 });

const f = smallFranchise(11), [A, B, C, D] = f.league.teams.map((t) => t.id) as [string, string, string, string];
const config: GameSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, kicking: { enabled: true } };
const games: GameResult[] = [[A, B, 1], [C, D, 2], [B, C, 3], [D, A, 4]].map(([h, a, s]) => playGame(f, h as string, a as string, s as number, { config, log: true }));
const wh: Warehouse = mergeWarehouses(games.map((g) => g.log!));
const dict = emptyDictionary(), idx = buildSeasonIndex(wh, dict), roll = rollupOf(idx, dict);
const returns = wh.plays.map((_, i) => i).filter((i) => returnIdOf(wh, wh.plays[i]!) !== null);
/** The box score's keys for each move: tried, won. */
const BOX: Record<string, [string, string]> = { juke: ['jk', 'jkw'], spin: ['sn', 'snw'], stiffArm: ['sa', 'saw'], truck: ['tr', 'trw'], hurdle: ['hd', 'hdw'] };
const boxSum = (k: string): number => games.reduce((n, g) => n + Object.values(g.box.lines).reduce((m, l) => m + ((l as Record<string, number | undefined>)[k] ?? 0), 0), 0);

describe('a game with kicks run back: the box score and the explorer', () => {
  it('the returns are there, and carriers made moves on them', () => {
    expect(returns.length).toBeGreaterThan(8);
    const on = new Set(returns);
    expect(wh.moves.filter((m) => on.has(m[MCOL.play]!) && m[MCOL.defender]! >= 0).length).toBeGreaterThan(0);
  });

  it('count the same moves of each kind, tried and won, by scan and from the rollup', () => {
    const q = { table: 'moves' as const, groupBy: ['move' as const], measures: ['snaps' as const, 'successes' as const] };
    for (const src of [{ indexes: [idx], dict }, { rollups: [roll], dict }]) {
      const got = new Map(answer(q, src).rows.map((r) => [MOVE_KINDS[r.key[0]! - 1]!, r.values]));
      for (const [move, [tried, won]] of Object.entries(BOX)) expect(got.get(move as (typeof MOVE_KINDS)[number]) ?? [0, 0], move).toEqual([boxSum(tried), boxSum(won)]);
    }
  });

  it('count the same snaps, and no return among them, its records or its yards', () => {
    expect(roll.total[0]).toBe(games.reduce((n, g) => n + g.plays, 0));
    expect(Object.keys(roll.cubes.family).filter((k) => /Return/.test(k))).toEqual([]);
    expect(returns).not.toContain(roll.records.longest!.row);
  });

  it('the player lines count scrimmage snaps only: eleven a side for each play from scrimmage and each try', () => {
    for (const g of games) {
      const weeks = playerWeeksOf({ season: 1, week: 1, home: g.home, away: g.away, box: g.box }, g.log!, {});
      const tries = g.log!.plays.filter((r) => PLAY_KINDS[r[COL.kind]!] === 'twoPoint').length;
      expect(weeks.reduce((n, w) => n + w.offense_snaps, 0)).toBe(11 * (g.plays + tries));
      expect(weeks.reduce((n, w) => n + w.defense_snaps, 0)).toBe(11 * (g.plays + tries));
    }
  });

  it('a return is a kick in the explorer, said by which kick it was', () => {
    const kinds = new Set(returns.map((i) => dict.families[idx.cols.family[i]!]!));
    expect(kinds).toEqual(new Set(['kick:kickReturn', 'kick:puntReturn']));
    for (const k of kinds) expect(familyKind(k)).toBe('kick');
    expect([...kinds].map(familyLabel).sort()).toEqual(['Kick return', 'Punt return']);
  });
});
