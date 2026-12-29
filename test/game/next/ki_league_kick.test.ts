/** Your kicks in a league game (lane KI): your staff still makes the call; your press is on the step and its row. */
import { describe, expect, it } from 'vitest';
import { runPlay, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { COL, isKickRow, kickCheck, PLAY_KINDS } from '../../../src/league/playlog';
import { playJob, recomputeKick, startJob, type GameResult } from '../../../src/league';
import { isRefused, LeagueGame, type LeagueKick } from '../../../src/game/league_game';
import { DEFAULT_LATE_CONFIG } from '../../../src/league/adapt/late';
import { parityGames, type ParityGame } from '../../league/stepper_fixtures';

// Kicks run back are stated off (on by default since 2026-12-29): a punt that is run back carries a layer of its own that
// says where it was fielded, struck by you or not (test/league/sim_kicking.test.ts plays those rows again).
// The end of a half and the conditions are stated off (both on by default since 2026-12-27; of these fixtures only
// `standard full length`, on the league's default config, reads them). With the end of a half on, a game played from a
// seat is by design not the simmed game (the league never plays the clock for a person: docs/decisions/league_checks.md,
// test/game/league_game_late.test.ts); with a sky every kick row carries its layer, not only the ones you struck.
const games: ParityGame[] = parityGames().filter((g) => ['standard full length', 'adaptive 0', 'adaptive 1', 'adaptive 2'].includes(g.name))
  .map((g) => ({ ...g, ctx: { ...g.ctx, game: { ...g.ctx.game, late: { ...DEFAULT_LATE_CONFIG, enabled: false }, conditions: { enabled: false }, kicking: { enabled: false } } } }));
const press = (power: number, aim: number): DeepPartial<LayeredConfig>[] => [{ next: { ki: { enabled: true, press: { power, aim } } } }];
const NONE: DeepPartial<LayeredConfig>[] = [{ next: { ki: { enabled: true } } }];

/** The whole game, your fourth-down kicks struck under `layers` (null: the sim's), the rest simmed. */
function play(i: number, seat: 0 | 1, layers: DeepPartial<LayeredConfig>[] | null): { lg: LeagueGame; result: GameResult; kicks: LeagueKick[]; theirs: LeagueKick[] } {
  const g = games[i]!, lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'THM'], seat), kicks: LeagueKick[] = [], theirs: LeagueKick[] = [];
  for (let n = 0; n < 3000 && !lg.done; n++) {
    const p = lg.lineUp({});
    if (layers && p && !isRefused(p) && !('ov' in p) && p.kind === 'kick' && lg.side(p.team) === 0) {
      const before = lg.view().log!.plays.length, k = lg.kickYours(layers)!;
      expect(k.call).toBe(p.call);
      expect(k.from.drive).toMatchObject({ offense: 0, down: p.series.drive.down, yardsToGoal: p.series.drive.yardsToGoal });
      expect(lg.view().log!.plays.length).toBeGreaterThan(before);
      kicks.push(k);
      continue;
    }
    const d = lg.next(null, true);
    if (d.kind === 'banner' && d.kick) theirs.push(d.kick);
    if (d.kind === 'snap') lg.whistle();
  }
  return { lg, result: lg.finish(), kicks, theirs };
}

describe('a league kick you strike', () => {
  it('kicked with no press, the game is the simmed game, row for row but for the layer', () => {
    const g = games[0]!, sim = playJob(g.ctx, g.job).log!, mine = play(0, 0, NONE);
    expect(mine.kicks.length).toBeGreaterThan(0);
    const strip = (rows: readonly (readonly number[])[]) => rows.map((r) => r.filter((_, c) => c !== COL.layer));
    expect(strip(mine.result.log!.plays)).toEqual(strip(sim.plays));
  });
  it('your press is on your kicks\' rows only, and every kick row plays again, from either seat', () => {
    let struck = 0, moved = 0;
    for (const i of games.keys()) for (const seat of [0, 1] as const) {
      const { result, kicks, theirs } = play(i, seat, press(0.6, 0.4)), wh = result.log!;
      const layered = wh.plays.filter((r) => isKickRow(r) && r[COL.layer]! >= 0);
      expect(layered).toHaveLength(kicks.length);
      for (const r of layered) expect(r[COL.offense]).toBe(seat);
      wh.plays.forEach((r, k) => {
        if (!isKickRow(r)) return;
        const a = recomputeKick(wh, k);
        expect(kickCheck(a.kick, a.after), PLAY_KINDS[r[COL.kind]!]).toBe(r[COL.check]);
      });
      struck += kicks.length;
      moved += kicks.filter((k) => k.call === 'punt' && k.struck && k.struck.landX !== k.from.drive.spotX).length;
      for (const k of kicks) expect(k.kick.team).toBe(0);
      for (const k of theirs) { expect(k.from.drive.offense).toBe(k.kick.team); expect(k.banner.headline).toContain(k.kick.team === 0 ? 'YOU' : 'THM'); }
    }
    expect(struck).toBeGreaterThan(8);
    expect(moved).toBeGreaterThan(3);
  });
  it('a kick layer that is not plain engine layers is refused before the step, and the game goes on', () => {
    const g = games[0]!, run = startJob(g.ctx, g.job);
    expect(() => run.step({ team: 0, kick: [null as never] })).toThrow(/kick/);
    expect(() => run.step({ team: 0, kick: [{ next: { ki: { press: { power: NaN, aim: 0 } } } }] })).toThrow(/kick/);
    expect(run.step({ team: 0, kick: press(1, 0) }).n).toBe(1);
  });
});

describe('an extra point you watch in a league game', () => {
  it('comes with the whistle when asked for, and its banner names the team that kicked it', () => {
    const seen = [0, 0];
    for (const seat of [0, 1] as const) {
      const g = games[0]!, lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'THM'], seat);
      for (let n = 0; n < 3000 && !lg.done; n++) {
        const d = lg.next(null, true);
        if (d.kind !== 'snap') continue;
        const before = lg.state().series.score, pat = lg.whistle().pat();
        if (!pat) continue;
        const { kick, from, banner } = pat, team = d.snap.offense;
        seen[team]!++;
        expect(kick.team).toBe(team);
        expect(before[team] - from.score[team]).toBe(kick.points);
        expect(banner).toMatchObject({ headline: `${team === 0 ? 'YOU' : 'THM'}: ${kick.good ? 'Extra point good' : 'Extra point no good'}`, tone: kick.good ? (team === 0 ? 'good' : 'bad') : 'plain' });
      }
    }
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen[1]).toBeGreaterThan(0);
  });
});

describe('your extra point in a league game', () => {
  it('your press is on the try of the snap you scored on, and its row plays again', () => {
    let pats = 0, good = 0;
    // Kicking alone over the plain engine (every other feature switched off, as the gear sheet can): these snaps are the
    // sim's inputs handed in as yours, and with every feature on that hand scores too rarely to count tries (2 in 12 games).
    const plain = (g: ParityGame): ParityGame => { const { next: _next, ...engine } = g.ctx.game.engine as { next?: unknown }; return { ...g, ctx: { ...g.ctx, game: { ...g.ctx.game, engine } } }; };
    // The fixture games, then the full-length one on more seeds until there are enough tries to look at.
    const standard = parityGames().filter((x) => x.name.startsWith('standard') && !x.name.includes('xfl')), full = standard.find((x) => x.name === 'standard full length')!;
    const more = Array.from({ length: 30 }, (_, i): ParityGame => ({ ...full, job: { ...full.job, seed: 100 + i } }));
    for (const [k, g] of [...standard, ...more].map(plain).entries()) for (const seat of [0, 1] as const) {
      if (k >= standard.length && pats > 3 && good > 0) break;
      const lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'THM'], seat), wide = seat === 1;
      for (let n = 0; n < 3000 && !lg.done; n++) {
        const l = lg.lineUp({});
        if (!l || isRefused(l) || !('ov' in l) || l.snap.offense !== 0) { lg.step(); continue; }
        // Your snap as the sim would run it, but handed in as yours.
        const inputs = l.snap.inputs, r = runPlay({ config: l.snap.config, setup: l.snap.setup, inputs: inputs.map((x) => ({ tick: x.tick, input: x.input })), log: false });
        const td = lg.yourTouchdown(l, r.state);
        const p = lg.playYours(lg.withKick(l, press(1, wide ? 1 : 0)), inputs, r.state, td ? lg.tryOf(0) : undefined);
        if (isRefused(p)) throw new Error(p.refused);
        if (!p.pat) continue;
        pats++;
        expect(p.pat).toMatchObject({ call: 'extraPoint', kick: { team: 0 } });
        if (p.pat.kick.good) good++;
        if (wide) expect(p.pat.kick.good).toBe(false);
      }
      const wh = lg.finish().log!;
      wh.plays.forEach((r, k) => {
        if (!isKickRow(r)) return;
        const a = recomputeKick(wh, k);
        expect(kickCheck(a.kick, a.after)).toBe(r[COL.check]);
      });
    }
    expect(pats).toBeGreaterThan(3);
    expect(good).toBeGreaterThan(0);
  });
});
