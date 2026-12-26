/**
 * Conditions in every league game (docs/decisions/next_gameplay.md, `GameSimConfig.conditions`): with the league's switch
 * on, the game loop itself gives each game one sky from its seed, puts the weather's layer on every snap and keeps both
 * teams' stamina, so a game nobody watches has the weather a played one has. Off (as shipped) is the league before.
 */
import { describe, expect, it, vi } from 'vitest';
import { createPlay, deepMerge, DEFAULT_GAME_CONFIG, step, type DeepPartial, type GameConfig, type PlayerInput } from '../../engine/src';
import { gameSky } from '../../engine/src/sim/next/wx_weather';
import { isRefused, LeagueGame, TakenInputs } from '../../src/game/league_game';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, isKickRow, kickCheck, playGame, recomputeKick, replayPlay, snapOf, startGame, stateCheck, type GameSimConfig, type Warehouse } from '../../src/league';
import { smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 240_000 });

const f = smallFranchise(11), [A, B] = f.league.teams.map((t) => t.id) as [string, string];
const only = (sky: string): DeepPartial<GameConfig> => ({ next: { wx: { weather: { odds: { clear: 0, rain: 0, snow: 0, wind: 0, heat: 0, [sky]: 1 } } } } });
/** The league's own game (every Next gameplay feature), shortened; `on`: the league's Conditions switch; `more`: engine overrides. */
const game = (on: boolean | null, more: DeepPartial<GameConfig> = {}, quarterSeconds = 240): GameSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG.game,
  engine: deepMerge(deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, { clock: { quarterSeconds } }), more) as DeepPartial<GameConfig>,
  ...(on === null ? {} : { conditions: { enabled: on } }),
});
const layersOf = (wh: Warehouse, i: number): DeepPartial<GameConfig>[] => { const k = wh.plays[i]![COL.layer]!; return k >= 0 ? JSON.parse(wh.layers[k]!) as DeepPartial<GameConfig>[] : []; };
const snaps = (wh: Warehouse): number[] => wh.plays.map((_, i) => i).filter((i) => !isKickRow(wh.plays[i]!));

describe('a league game has a sky', () => {
  it('one a game, from its seed: the same every time, the one the game screen draws, and not the same every game', () => {
    const cfg = game(true), W = deepMerge(DEFAULT_GAME_CONFIG, cfg.engine).next.wx.weather, seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const sky = startGame(f, A, B, seed, { config: cfg }).view().sky;
      expect(sky).toEqual(startGame(f, A, B, seed, { config: cfg }).view().sky);
      expect(sky).toEqual(gameSky(seed, W));
      seen.add(sky!.sky);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
    expect(seen.has('clear')).toBe(true);
  });

  it('off (as shipped): no sky, and the game is the one with no switch at all', () => {
    const none = playGame(f, A, B, 7, { config: game(null), log: true }), off = playGame(f, A, B, 7, { config: game(false), log: true });
    expect(startGame(f, A, B, 7, { config: game(null) }).view().sky).toBeNull();
    expect(none.sky).toBeUndefined();
    expect(none.tape.skies).toBeUndefined();
    expect(JSON.stringify(off)).toBe(JSON.stringify(none));
    expect(JSON.stringify(none.log!.layers)).not.toContain('"wx"');
  });

  it('the weather is on every snap (tries too), on the game\'s log and tape, and every row plays again bit for bit', () => {
    const r = playGame(f, A, B, 7, { config: game(true, only('rain')), log: true }), wh = r.log!;
    expect(r.sky!.sky).toBe('rain');
    expect(wh.games[0]!.sky).toEqual(r.sky);
    expect(snaps(wh).length).toBeGreaterThan(40);
    for (const i of snaps(wh)) {
      const c = snapOf(wh, i).config;
      expect(c.next.wx.weather.sky, `row ${i}`).toBe('rain');
      expect(c.next.wx.weather.strength).toBe(r.sky!.strength);
      // The wind turns round with the ball: one sky, two frames.
      expect(c.qb.wind!.towardDeg).toBe((r.sky!.towardDeg + (wh.plays[i]![COL.offense] === 1 ? 180 : 0)) % 360);
      expect(stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
    }
    for (let i = 0; i < wh.plays.length; i++) if (isKickRow(wh.plays[i]!)) { const k = recomputeKick(wh, i); expect(kickCheck(k.kick, k.after)).toBe(wh.plays[i]![COL.check]); }
    // The film by sky: every scrimmage snap, as a run or a pass.
    const filmed = Object.entries(r.tape.skies!);
    expect(filmed.map(([k]) => k).sort()).toEqual(['rain|pass', 'rain|run']);
    expect(filmed.reduce((n, [, l]) => n + l[0], 0)).toBe(r.plays);
    // A clear day is a different game.
    expect(JSON.stringify(playGame(f, A, B, 7, { config: game(true, only('clear')) }).box)).not.toBe(JSON.stringify(r.box));
  });
});

describe('both teams tire in a league game', () => {
  it('work adds up across a drive, the tired men are a layer on the snap, and halftime gives it all back', () => {
    const cfg = game(true, only('clear'), 600), run = startGame(f, A, B, 3, { config: cfg, log: true });
    const S = deepMerge(DEFAULT_GAME_CONFIG, cfg.engine).next.wx.stamina;
    let low = 1, drops = 0, lastMin = 1;
    while (!run.step().done) {
      const e = [...run.view().energy!.values()], min = Math.min(1, ...e);
      if (min < lastMin) drops++;
      lastMin = min;
      low = Math.min(low, min);
    }
    const wh = run.finish().log!;
    // Men got tired, more than once, and past where it costs them.
    expect(drops).toBeGreaterThan(20);
    expect(1 - low).toBeGreaterThan(S.effects.from);
    const tiredAt = (i: number): Record<string, number> => Object.assign({}, ...layersOf(wh, i).map((l) => l.next?.wx?.stamina?.tired ?? {})) as Record<string, number>;
    const tiredRows = snaps(wh).filter((i) => Object.keys(tiredAt(i)).length > 0);
    expect(tiredRows.length).toBeGreaterThan(10);
    // Both teams' men, on both sides of the ball.
    const who = new Set(tiredRows.flatMap((i) => Object.keys(tiredAt(i)).map((slot) => `${wh.plays[i]![COL.offense]}${slot[0]}`)));
    expect(new Set([...who].map((w) => w[0]))).toEqual(new Set(['0', '1']));
    expect(new Set([...who].map((w) => w[1]))).toEqual(new Set(['o', 'd']));
    // The engine reads it: the row's config carries it, and the row replays.
    for (const i of tiredRows.slice(0, 12)) {
      expect(snapOf(wh, i).config.next.wx.stamina.tired).toEqual(tiredAt(i));
      expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
    }
    // Halftime (`rest.half`): nobody starts the third quarter tired.
    const third = snaps(wh).find((i) => wh.plays[i]![COL.quarter] === 3)!;
    expect(third).toBeGreaterThan(0);
    expect(tiredAt(third)).toEqual({});
    // A clear day with stamina is not the clear day without it.
    const noStamina = playGame(f, A, B, 3, { config: game(true, deepMerge(only('clear'), { next: { wx: { stamina: { on: false } } } }) as DeepPartial<GameConfig>, 600), log: true });
    expect(JSON.stringify(noStamina.log!.layers)).not.toContain('tired');
    expect(JSON.stringify(noStamina.box)).not.toBe(JSON.stringify(run.finish().box));
  });
});

describe('one game loop, with the conditions in it', () => {
  it('played straight, stepped, and peeked before every step are the same game', () => {
    const cfg = game(true, only('snow')), straight = playGame(f, A, B, 5, { config: cfg, log: true });
    const run = startGame(f, A, B, 5, { config: cfg, log: true });
    for (;;) {
      const p = run.peek(), g = run.live();
      let r = g.next();
      if (p && p.kind === 'snap' && !r.done) expect(JSON.stringify(r.value)).toBe(JSON.stringify(p.snap));
      while (!r.done) r = g.next(undefined);
      if (r.value.done) break;
    }
    expect(JSON.stringify(run.finish())).toBe(JSON.stringify(straight));
    const stepped = startGame(f, A, B, 5, { config: cfg, log: true });
    while (!stepped.step().done);
    expect(JSON.stringify(stepped.finish())).toBe(JSON.stringify(straight));
  });

  it('a snap a person plays gets the run\'s conditions once: the screen\'s own are never asked for', () => {
    for (const on of [true, false]) {
      const lg = new LeagueGame(startGame(f, A, B, 5, { config: game(on, only('snow')), log: true }));
      let asked = 0;
      lg.conditions = () => { asked++; return [{ next: { wx: { weather: { sky: 'heat', strength: 1 } } } }]; };
      expect(lg.ownConditions).toBe(on);
      let played = 0;
      while (played < 6 && !lg.done) {
        const l = lg.lineUp({}, () => []);
        if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
        const taken = new TakenInputs(), c = l.snap.config;
        let s = createPlay(c, l.snap.setup);
        while (s.phase !== 'resolved') {
          const inputs: PlayerInput[] = s.tick === 0 ? [{ type: 'callPlay', playId: l.snap.playId }] : s.tick === 5 ? [{ type: 'snap' }] : [];
          taken.add(s.tick, inputs);
          s = step(s, inputs, c);
        }
        const r = lg.playYours(l, taken.all, s);
        if (isRefused(r)) throw new Error(r.refused);
        expect(r.matched).toBe(true);
        const wh = lg.view().log!, text = JSON.stringify(layersOf(wh, r.row!));
        // On: the run's snow, once, and no layer of the screen's. Off: the screen's own (here, heat), as before.
        expect(text.split('"weather"').length - 1).toBe(1);
        expect(snapOf(wh, r.row!).config.next.wx.weather.sky).toBe(on ? 'snow' : 'heat');
        expect(stateCheck(replayPlay(wh, r.row!).state)).toBe(wh.plays[r.row!]![COL.check]);
        played++;
      }
      expect(played).toBe(6);
      expect(asked > 0).toBe(!on);
      // The screen draws the run's sky when the run plays it.
      expect(lg.sky?.sky).toBe(on ? 'snow' : undefined);
    }
  });
});
