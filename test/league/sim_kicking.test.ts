/**
 * Kicking in every league game (docs/decisions/next_gameplay.md, `GameSimConfig.kicking`): with the league's switch on,
 * the game loop plays kickoff and punt returns as snaps (the engine's AI returner, blockers and cover men, for both
 * teams) and a team trailing late kicks onside by the engine's rule. On since 2026-12-29; off is the league before.
 */
import { describe, expect, it, vi } from 'vitest';
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { RETURN_PLAY_ID } from '../../src/game/next/ki_return_game';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, isKickRow, kickCheck, LEAGUE_RETURN_ID, PLAY_KINDS, playGame, recomputeKick, replayPlay, returnIdOf, snapOf, startGame, stateCheck, type GameSimConfig, type Warehouse } from '../../src/league';
import { smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 240_000 });

const f = smallFranchise(11), [A, B, C, D] = f.league.teams.map((t) => t.id) as [string, string, string, string];
const game = (on: boolean | null, more: DeepPartial<GameConfig> = {}, quarterSeconds = 300, conditions = false): GameSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG.game,
  engine: deepMerge(deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, { clock: { quarterSeconds } }), more) as DeepPartial<GameConfig>,
  ...(on === null ? {} : { kicking: { enabled: on } }),
  // The conditions are stated either way (on by default since 2026-12-27; these games were written with them off unless asked).
  conditions: { enabled: conditions },
});
const idOf = (wh: Warehouse, i: number): string => { const p = wh.programs[wh.plays[i]![COL.program]!]; return !p ? '' : p.kind === 'program' ? p.program.id : p.id; };
const returnsOf = (wh: Warehouse): number[] => wh.plays.map((_, i) => i).filter((i) => !isKickRow(wh.plays[i]!) && (Object.values(LEAGUE_RETURN_ID) as string[]).includes(idOf(wh, i)));
const everyRowAgain = (wh: Warehouse): void => {
  for (let i = 0; i < wh.plays.length; i++) {
    if (isKickRow(wh.plays[i]!)) { const k = recomputeKick(wh, i); expect(kickCheck(k.kick, k.after), `kick row ${i}`).toBe(wh.plays[i]![COL.check]); }
    else expect(stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
  }
};
const pairs: [string, string, number][] = [[A, B, 1], [C, D, 2], [B, C, 3], [D, A, 4], [A, C, 5], [B, D, 6]];

describe('returns are played in a league game', () => {
  it('the ids are the ones the game screen\'s own returns go by', () => {
    expect(LEAGUE_RETURN_ID).toEqual(RETURN_PLAY_ID);
  });

  it('kickoffs and punts are run back as snaps by both teams, counted, and every row plays again bit for bit', () => {
    const total: Record<'kickoff' | 'punt', [number, number, number, number]> = { kickoff: [0, 0, 0, 0], punt: [0, 0, 0, 0] }, teams = new Set<number>();
    let fielded = 0;
    for (const [h, a, seed] of pairs) {
      const r = playGame(f, h, a, seed, { config: game(true), log: true }), wh = r.log!;
      everyRowAgain(wh);
      const rows = returnsOf(wh);
      for (const i of rows) {
        const c = snapOf(wh, i).config, kind = idOf(wh, i) === LEAGUE_RETURN_ID.punt ? 'punt' : 'kickoff';
        expect(c.next.ki.returns.play?.kind).toBe(kind);
        expect(c.defense.policy).toBe('ki_return');
        teams.add(wh.plays[i]![COL.offense]!);
        // A punt's return follows its punt's row, stopped where it was fielded: the same step, the other team's ball.
        if (kind === 'punt') {
          const k = wh.plays[i - 1]!;
          expect(PLAY_KINDS[k[COL.kind]!]).toBe('punt');
          expect(k[COL.n]).toBe(wh.plays[i]![COL.n]);
          expect(k[COL.offense]).toBe(1 - wh.plays[i]![COL.offense]!);
          expect(k[COL.returnYds]).toBe(0);
          expect(recomputeKick(wh, i - 1).after.drive.yardsToGoal).toBeCloseTo(wh.plays[i]![COL.yardsToGoal]!, 6);
          fielded++;
        }
      }
      const counted = r.kicking!.reduce((n, t) => n + t.kickoff[0] + t.punt[0], 0);
      expect(counted).toBe(rows.length);
      for (const t of r.kicking!) for (const k of ['kickoff', 'punt'] as const) t[k].forEach((v, j) => { total[k][j as 0 | 1 | 2 | 3] += v; });
      // A return is not a scrimmage snap: the count of plays and the calls stand apart from it.
      expect(r.calls[0].run + r.calls[0].pass + r.calls[1].run + r.calls[1].pass).toBe(r.plays);
      expect(wh.plays.filter((x) => PLAY_KINDS[x[COL.kind]!] === 'scrimmage').length).toBe(r.plays);
      expect(wh.plays.filter((x) => PLAY_KINDS[x[COL.kind]!] === 'return').length).toBe(rows.length);
    }
    expect(total.kickoff[0]).toBeGreaterThan(8);
    expect(total.punt[0]).toBeGreaterThan(3);
    expect(fielded).toBe(total.punt[0]);
    expect(teams).toEqual(new Set([0, 1]));
    // Real returns: a kickoff comes out to about the 25 to 30 from near the goal line, a punt goes a few yards.
    const koAvg = total.kickoff[1] / total.kickoff[0], puntAvg = total.punt[1] / total.punt[0];
    expect(koAvg).toBeGreaterThan(15);
    expect(koAvg).toBeLessThan(40);
    expect(puntAvg).toBeGreaterThan(0);
    expect(puntAvg).toBeLessThan(25);
  });

  it('stepped and peeked, it is the game played straight', () => {
    const cfg = game(true, {}, 300, true), straight = playGame(f, A, B, 6, { config: cfg, log: true });
    const run = startGame(f, A, B, 6, { config: cfg, log: true });
    for (;;) {
      const p = run.peek(), g = run.live();
      let r = g.next();
      if (p && p.kind === 'snap' && !r.done) expect(JSON.stringify(r.value)).toBe(JSON.stringify(p.snap));
      while (!r.done) r = g.next(undefined);
      if (r.value.done) break;
    }
    expect(JSON.stringify(run.finish())).toBe(JSON.stringify(straight));
    expect(returnsOf(straight.log!).length).toBeGreaterThan(2);
    // With the league's Conditions on too, a return is played under the sky like any snap, and still replays.
    everyRowAgain(straight.log!);
    if (straight.sky!.sky !== 'clear') for (const i of returnsOf(straight.log!)) expect(snapOf(straight.log!, i).config.next.wx.weather.sky).toBe(straight.sky!.sky);
  });

  it('on as shipped (since 2026-12-29): the game with no switch stated is the one with it on; off, no return is played', () => {
    const none = playGame(f, A, B, 6, { config: game(null), log: true }), off = playGame(f, A, B, 6, { config: game(false), log: true });
    expect(JSON.stringify(none)).toBe(JSON.stringify(playGame(f, A, B, 6, { config: game(true), log: true })));
    expect(returnsOf(none.log!).length).toBeGreaterThan(0);
    expect(off.kicking).toBeUndefined();
    expect(returnsOf(off.log!)).toEqual([]);
  });
});

describe('the league\'s kickoff rule', () => {
  it('touchback: no kickoff is run back, punts still are; some returned (the standard) and returned: kickoffs are', () => {
    const backs = (mode: 'some' | 'touchback' | 'return'): { kickoff: number; punt: number } => {
      const n = { kickoff: 0, punt: 0 };
      for (const [h, a, seed] of pairs.slice(0, 3)) for (const t of playGame(f, h, a, seed, { config: game(true, { specialTeams: { kickoff: { mode } } }) }).kicking!) { n.kickoff += t.kickoff[0]; n.punt += t.punt[0]; }
      return n;
    };
    const none = backs('touchback');
    expect(none.kickoff).toBe(0);
    expect(none.punt).toBeGreaterThan(0);
    expect(backs('some').kickoff).toBeGreaterThan(0);
    expect(backs('return').kickoff).toBeGreaterThan(0);
  });
});

describe('rest around a return', () => {
  it('fielding a kick begins the drive: its first snap does not give everyone the change of sides again', () => {
    // Only a change of sides rests a man here, by a little, so his energy counts the changes.
    const rest = { huddle: 0, hurry: 0, bench: 0, change: 0.001, timeout: 0, quarter: 0, half: 0 }, cfg = game(true, { next: { wx: { stamina: { rest } } } }, 300, true);
    let seen = 0;
    for (const [h, a, seed] of pairs) {
      const run = startGame(f, h, a, seed, { config: cfg, log: true });
      for (let last: { returned: boolean; energy: ReadonlyMap<string, number>; offense: number } | null = null; !run.view().done;) {
        const step = run.step(), v = run.view(), wh = v.log!;
        const ret = step.rows.some((i) => returnIdOf(wh, wh.plays[i]!) !== null), snap = step.rows.find((i) => PLAY_KINDS[wh.plays[i]![COL.kind]!] === 'scrimmage');
        if (last?.returned && snap !== undefined && !ret && wh.plays[snap]![COL.offense] === last.offense && step.rows.length === 1) {
          const played = new Set([...wh.units[wh.plays[snap]![COL.unitO]!]!, ...wh.units[wh.plays[snap]![COL.unitD]!]!].map((k) => wh.players[k]?.id));
          for (const [key, e] of last.energy) if (e < 0.99 && ![...played].some((id) => id && key.includes(id))) { expect(v.energy!.get(key), key).toBeCloseTo(e, 9); seen++; }
        }
        const row = ret ? wh.plays[wh.plays.length - 1]! : null;
        last = { returned: row !== null && returnIdOf(wh, row) !== null && v.series.drive.offense === row[COL.offense], energy: new Map(v.energy), offense: v.series.drive.offense };
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
});

describe('the onside kick in a league game', () => {
  it('a team trailing late in the last quarter goes onside, by the engine\'s rule, and only then', () => {
    let tried = 0, got = 0, games = 0;
    // The rule's window made the whole last quarter and any deficit, so short test games reach it.
    const wide: DeepPartial<GameConfig> = { next: { ki: { onsideKick: { aiSeconds: 300, aiTrailingBy: 60 } } } };
    for (let seed = 1; seed <= 10; seed++) {
      const r = playGame(f, seed % 2 ? A : C, seed % 2 ? B : D, seed, { config: game(true, wide), log: true }), wh = r.log!;
      games++;
      for (let i = 0; i < wh.plays.length; i++) {
        const row = wh.plays[i]!;
        if (PLAY_KINDS[row[COL.kind]!] !== 'kickoff' || row[COL.layer]! < 0 || !wh.layers[row[COL.layer]!]!.includes('"onside":true')) continue;
        // Kicked by the team behind (the row's offense is the receivers, ahead), in the last quarter.
        expect(row[COL.scoreOff]!).toBeGreaterThan(row[COL.scoreDef]!);
        expect(row[COL.quarter]).toBe(4);
        const k = recomputeKick(wh, i);
        expect(kickCheck(k.kick, k.after)).toBe(row[COL.check]);
        expect(k.kick.distanceYds).toBeLessThan(20);
      }
      for (const t of r.kicking!) { tried += t.onside[0]; got += t.onside[1]; }
    }
    expect(games).toBe(10);
    expect(tried).toBeGreaterThan(0);
    expect(got).toBeLessThanOrEqual(tried);
    // The shipped window (two minutes, two scores): none of these same games' earlier kickoffs is one.
    const plain = playGame(f, A, B, 1, { config: game(true), log: true });
    for (const row of plain.log!.plays) if (PLAY_KINDS[row[COL.kind]!] === 'kickoff' && row[COL.layer]! >= 0) expect(row[COL.quarter]).toBe(4);
  });
});

describe('no time left', () => {
  it('after a score at 0:00 of a half or the game nobody runs the kickoff back', () => {
    // One-minute quarters: the time runs out on a score often. With the rule off it was run back (as it was before 2026-12-30).
    const late = (noKickAfterTime: boolean): [number, number] => {
      let scores = 0, back = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const wh = playGame(f, A, B, seed, { config: game(true, { clock: { noKickAfterTime } }, 60), log: true }).log!, rows = returnsOf(wh);
        wh.plays.forEach((r, i) => {
          if (r[COL.clock] !== 0 || ![2, 4].includes(r[COL.quarter]!)) return;
          if (rows.includes(i) && idOf(wh, i) === LEAGUE_RETURN_ID.kickoff) back++;
          else if (PLAY_KINDS[r[COL.kind]!] === 'kickoff') scores++;
        });
      }
      return [scores, back];
    };
    const [touchbacks, none] = late(true);
    expect(none).toBe(0);
    expect(touchbacks).toBeGreaterThan(0);
    expect(late(false)[1]).toBeGreaterThan(0);
  });
});
