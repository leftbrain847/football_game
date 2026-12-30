/**
 * Conditions in every league game (docs/decisions/next_gameplay.md, `GameSimConfig.conditions`): with the league's switch
 * on, the game loop itself gives each game one sky from its seed, puts the weather's layer on every snap and keeps both
 * teams' stamina, so a game nobody watches has the weather a played one has. On by default since 2026-12-27; off is the league before.
 */
import { describe, expect, it, vi } from 'vitest';
import { createPlay, deepMerge, DEFAULT_GAME_CONFIG, fieldGoalDistance, kickChance, resolveConfig, step, type DeepPartial, type GameConfig, type PlayerInput } from '../../engine/src';
import { gameSky } from '../../engine/src/sim/next/wx_weather';
import { isRefused, LeagueGame, TakenInputs } from '../../src/game/league_game';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, isKickRow, kickCheck, PLAY_KINDS, playGame, recomputeKick, replayPlay, snapOf, startGame, stateCheck, type GameSimConfig, type Warehouse } from '../../src/league';
import { DEFAULT_LATE_CONFIG } from '../../src/league/adapt/late';
import { DEFAULT_CONDITIONS_CONFIG } from '../../src/league/config';
import { smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 240_000 });

const f = smallFranchise(11), [A, B] = f.league.teams.map((t) => t.id) as [string, string];
const only = (sky: string): DeepPartial<GameConfig> => ({ next: { wx: { weather: { odds: { clear: 0, rain: 0, snow: 0, wind: 0, heat: 0, [sky]: 1 } } } } });
/** The league's own game (every Next gameplay feature), shortened; `on`: the league's Conditions switch; `more`: engine overrides. */
const game = (on: boolean | null, more: DeepPartial<GameConfig> = {}, quarterSeconds = 240): GameSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG.game,
  engine: deepMerge(deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, { clock: { quarterSeconds } }), more) as DeepPartial<GameConfig>,
  ...(on === null ? {} : { conditions: { enabled: on } }),
  // Kicks run back stated off (on by default since 2026-12-29): a returned punt's row has a layer of its own, sky or none.
  kicking: { enabled: false },
});
const layersOf = (wh: Warehouse, i: number): DeepPartial<GameConfig>[] => { const k = wh.plays[i]![COL.layer]!; return k >= 0 ? JSON.parse(wh.layers[k]!) as DeepPartial<GameConfig>[] : []; };
const snaps = (wh: Warehouse): number[] => wh.plays.map((_, i) => i).filter((i) => !isKickRow(wh.plays[i]!));

/** A logged game of A at B, played once per seed and config: tests that read the same game share it, and only read it. */
const loggedOnce = new Map<string, ReturnType<typeof playGame>>();
const logged = (config: GameSimConfig, seed = 7): ReturnType<typeof playGame> => {
  const key = JSON.stringify([seed, config]);
  return loggedOnce.get(key) ?? loggedOnce.set(key, playGame(f, A, B, seed, { config, log: true })).get(key)!;
};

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

  it('on (as shipped): the game with no switch at all is the one with it on; off: no sky', () => {
    expect(DEFAULT_CONDITIONS_CONFIG.enabled).toBe(true);
    const none = playGame(f, A, B, 7, { config: game(null), log: true }), on = playGame(f, A, B, 7, { config: game(true), log: true }), off = logged(game(false));
    expect(JSON.stringify(on)).toBe(JSON.stringify(none));
    expect(none.sky).toEqual(startGame(f, A, B, 7, { config: game(true) }).view().sky);
    expect(startGame(f, A, B, 7, { config: game(false) }).view().sky).toBeNull();
    expect(off.sky).toBeUndefined();
    expect(off.tape.skies).toBeUndefined();
    expect(JSON.stringify(off)).not.toBe(JSON.stringify(none));
    expect(JSON.stringify(off.log!.layers)).not.toContain('"wx"');
  });

  it('the weather is on every snap (tries too), on the game\'s log and tape, and every row plays again bit for bit', () => {
    // A downpour (full strength), so the rain's mark is on more than a snap or two.
    const pour = deepMerge(only('rain'), { next: { wx: { weather: { minStrength: 1 } } } }) as DeepPartial<GameConfig>;
    const r = logged(game(true, pour)), wh = r.log!;
    expect(r.sky!.sky).toBe('rain');
    expect(wh.games[0]!.sky).toEqual(r.sky);
    expect(snaps(wh).length).toBeGreaterThan(40);
    const marks: string[] = [];
    for (const i of snaps(wh)) {
      const c = snapOf(wh, i).config;
      expect(c.next.wx.weather.sky, `row ${i}`).toBe('rain');
      expect(c.next.wx.weather.strength).toBe(r.sky!.strength);
      // The wind turns round with the ball: one sky, two frames.
      expect(c.qb.wind!.towardDeg).toBe((r.sky!.towardDeg + (wh.plays[i]![COL.offense] === 1 ? 180 : 0)) % 360);
      const again = replayPlay(wh, i).state;
      expect(stateCheck(again), `row ${i}`).toBe(wh.plays[i]![COL.check]);
      if (again.result?.weather) marks.push(again.result.weather.sky);
    }
    // The weather's mark (`PlayResult.weather`): some snaps of a rainy league game were decided by the rain, and say so.
    expect(marks.length).toBeGreaterThan(0);
    expect(new Set(marks)).toEqual(new Set(['rain']));
    for (let i = 0; i < wh.plays.length; i++) if (isKickRow(wh.plays[i]!)) { const k = recomputeKick(wh, i); expect(kickCheck(k.kick, k.after)).toBe(wh.plays[i]![COL.check]); }
    // The film by sky: every scrimmage snap, as a run or a pass.
    const filmed = Object.entries(r.tape.skies!);
    expect(filmed.map(([k]) => k).sort()).toEqual(['rain|pass', 'rain|run']);
    // Every snap but the kneels and the spikes: nobody plays those, so they are on no film (docs/decisions/kneel_and_spike.md).
    const own = r.log!.plays.filter((x) => { const p = r.log!.programs[x[COL.program]!]; return p?.kind === 'engine' && (p.id === 'kneel' || p.id === 'spike'); }).length;
    expect(filmed.reduce((n, [, l]) => n + l[0], 0)).toBe(r.plays - own);
    // A clear day is a different game.
    expect(JSON.stringify(playGame(f, A, B, 7, { config: game(true, only('clear')) }).box)).not.toBe(JSON.stringify(r.box));
  });
});

describe('kicks are kicked under the sky', () => {
  // A gale every game, at full strength.
  const gale = deepMerge(only('wind'), { next: { wx: { weather: { minStrength: 1 } } } }) as DeepPartial<GameConfig>;
  const kickRows = (wh: Warehouse, kind: string): number[] => wh.plays.map((_, i) => i).filter((i) => PLAY_KINDS[wh.plays[i]![COL.kind]!] === kind);

  it('every field goal, extra point and punt carries the wind in its kicker\'s frame, a field goal is as likely as that wind makes it, and each plays again', () => {
    let fg = 0, xp = 0, moved = 0;
    for (const seed of [7, 8, 9]) {
      const r = logged(game(true, gale), seed), wh = r.log!;
      const still = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, game(true, gale).engine) as GameConfig);
      for (const kind of ['fieldGoal', 'extraPoint', 'punt']) for (const i of kickRows(wh, kind)) {
        const row = wh.plays[i]!, ls = layersOf(wh, i), under = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, game(true, gale).engine) as GameConfig, ...ls);
        // An extra point's row is the drive of the team about to receive: the other team kicks it.
        const kicker = kind === 'extraPoint' ? 1 - row[COL.offense]! : row[COL.offense]!;
        expect(under.qb.wind!.speedYdsPerS, `${kind} row ${i}`).toBe(under.next.wx.weather.effects.wind.windYdsPerS);
        expect(under.qb.wind!.towardDeg).toBe((r.sky!.towardDeg + (kicker === 1 ? 180 : 0)) % 360);
        // The weather's own numbers for a kick in the wind, not the sandbox's.
        expect(under.qb.wind!.kick).toEqual(under.next.wx.weather.wind.kick);
        const k = recomputeKick(wh, i);
        expect(kickCheck(k.kick, k.after)).toBe(row[COL.check]);
        if (kind === 'punt') continue;
        if (kind === 'fieldGoal') fg++; else xp++;
        const yds = kind === 'fieldGoal' ? fieldGoalDistance(row[COL.yardsToGoal]!, under) : row[COL.kickYds]! / 100;
        if (kind === 'fieldGoal' && Math.abs(kickChance(yds, under) - kickChance(yds, still)) > 1e-6) moved++;
      }
    }
    expect(fg).toBeGreaterThan(0);
    expect(xp).toBeGreaterThan(0);
    // Every field goal's chance is the wind's (a dead crosswind on a chip shot moves it least, never nothing).
    expect(moved).toBe(fg);
  });

  it('a clear sky, and the switch off, leave kicks as they were: no layer on any kick row', () => {
    for (const c of [game(true, only('clear')), game(false)]) {
      const wh = logged(c).log!;
      for (let i = 0; i < wh.plays.length; i++) if (isKickRow(wh.plays[i]!)) expect(wh.plays[i]![COL.layer]).toBe(-1);
    }
  });

  it('a kick you strike yourself is under the sky too: the wind\'s layer, then your press; the field goal your staff called for was decided on the chance it is kicked on; every row plays again and the game replays', () => {
    const cfg = game(true, gale), top = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, cfg.engine) as GameConfig);
    const press: DeepPartial<GameConfig> = { next: { ki: { enabled: true, press: { power: 0.6, aim: 0.4 } } } };
    /** The whole game from `seat`, your fourth-down kicks struck under `press`, every other step your staff's. */
    const play = (seed: number, seat: 0 | 1) => {
      const lg = new LeagueGame(startGame(f, A, B, seed, { config: cfg, log: true }), ['YOU', 'THM'], seat), rows: number[] = [];
      for (let n = 0; n < 3000 && !lg.done; n++) {
        const p = lg.lineUp({});
        if (p && !isRefused(p) && !('ov' in p) && p.kind === 'kick' && lg.side(p.team) === 0) {
          const k = lg.kickYours([press])!;
          expect(k.call).toBe(p.call);
          rows.push(k.row);
        } else lg.step();
      }
      return { result: lg.finish(), rows };
    };
    let fg = 0, punts = 0;
    for (const seed of [7, 8, 9]) for (const seat of [0, 1] as const) {
      const { result, rows } = play(seed, seat), wh = result.log!;
      for (const i of rows) {
        const row = wh.plays[i]!, ls = layersOf(wh, i), kind = PLAY_KINDS[row[COL.kind]!]!;
        expect(row[COL.offense]).toBe(seat);
        // The sky's layer first (as on every kick of this game), your press after it.
        expect(ls.length).toBeGreaterThan(1);
        expect(ls[ls.length - 1]).toEqual(press);
        const sky = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, cfg.engine) as GameConfig, ...ls.slice(0, -1)), under = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, cfg.engine) as GameConfig, ...ls);
        expect(JSON.stringify(ls.slice(0, -1))).not.toContain('"ki"');
        expect(under.qb.wind!.speedYdsPerS, `${kind} row ${i}`).toBe(under.next.wx.weather.effects.wind.windYdsPerS);
        expect(under.qb.wind!.towardDeg).toBe((result.sky!.towardDeg + (seat === 1 ? 180 : 0)) % 360);
        expect(under.qb.wind).toEqual(sky.qb.wind);
        const k = recomputeKick(wh, i);
        expect(kickCheck(k.kick, k.after)).toBe(row[COL.check]);
        if (kind === 'punt') { punts++; continue; }
        fg++;
        // Your staff's call was made on the sky's chance (`kickCfg`), and that is the chance of the kick as struck: the wind's, not the still air's.
        const kicker = { ratings: wh.players[row[COL.kicker]!]!.ratings }, yds = fieldGoalDistance(row[COL.yardsToGoal]!, under);
        expect(fieldGoalDistance(row[COL.yardsToGoal]!, sky)).toBe(yds);
        expect(kickChance(yds, under, kicker)).toBe(kickChance(yds, sky, kicker));
        expect(Math.abs(kickChance(yds, under, kicker) - kickChance(yds, top, kicker))).toBeGreaterThan(1e-6);
      }
      // Every other kick row of the game plays again too, and the game played the same way again is the same game.
      for (let i = 0; i < wh.plays.length; i++) if (isKickRow(wh.plays[i]!)) { const k = recomputeKick(wh, i); expect(kickCheck(k.kick, k.after)).toBe(wh.plays[i]![COL.check]); }
      if (seed === 7) expect(JSON.stringify(play(seed, seat).result)).toBe(JSON.stringify(result));
    }
    expect(fg).toBeGreaterThan(0);
    expect(punts).toBeGreaterThan(0);
  });

  it('a field goal the clock asks for (the end of a half, any down) is decided on the chance it is kicked on: the wind\'s', () => {
    const late: GameSimConfig = { ...game(true, gale, 120), late: { ...DEFAULT_LATE_CONFIG, enabled: true } };
    const top = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, late.engine) as GameConfig), E = top.next.ao.endOfHalf;
    let clock = 0, differs = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const wh = playGame(f, A, B, seed, { config: late, log: true }).log!;
      for (const i of kickRows(wh, 'fieldGoal')) {
        const row = wh.plays[i]!;
        if (row[COL.down]! >= top.sport.series.downsPerSeries) continue;
        clock++;
        const under = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, late.engine) as GameConfig, ...layersOf(wh, i)), kicker = { ratings: wh.players[row[COL.kicker]!]!.ratings };
        const yds = fieldGoalDistance(row[COL.yardsToGoal]!, under), chance = kickChance(yds, under, kicker);
        // The rule kicked on the chance under this sky (never on the still air's).
        expect(chance, `seed ${seed} row ${i}`).toBeGreaterThanOrEqual(E.minChance);
        if (Math.abs(chance - kickChance(yds, top, kicker)) > 1e-6) differs++;
        const k = recomputeKick(wh, i);
        expect(kickCheck(k.kick, k.after)).toBe(row[COL.check]);
      }
    }
    expect(clock).toBeGreaterThan(0);
    expect(differs).toBe(clock);
  });

  it('a rain snap and a kick play again as they were played after the weather\'s numbers are tuned: the row carries its own', () => {
    const pour = deepMerge(only('rain'), { next: { wx: { weather: { minStrength: 1 } } } }) as DeepPartial<GameConfig>;
    const wh = logged(game(true, pour)).log!;
    // The same log read by a later build: every number of rain is different by default (and the wind on a kick).
    const tuned: DeepPartial<GameConfig> = { next: { wx: { weather: { effects: { rain: { accel: 0.4, turn: 0.4, speed: 0.2, hands: 0.5, fumble: 5, spiral: 0.5, windYdsPerS: 9 } }, wind: { pushShare: 0.4, gustShare: 0.1, kick: { carryPerYdS: 2, missPerYdS: 0.3 } } } } } };
    const later: Warehouse = { ...wh, games: wh.games.map((g) => ({ ...g, engine: [...g.engine, tuned] })) };
    for (let i = 0; i < wh.plays.length; i++) {
      const row = wh.plays[i]!;
      if (isKickRow(row)) { if (row[COL.layer]! >= 0) { const k = recomputeKick(later, i); expect(kickCheck(k.kick, k.after), `kick ${i}`).toBe(row[COL.check]); } }
      else expect(stateCheck(replayPlay(later, i).state), `row ${i}`).toBe(row[COL.check]);
    }
    // And the numbers do matter: with the row's own taken off it, the later build plays some snaps another way.
    const bare: Warehouse = { ...later, layers: later.layers.map((l) => JSON.stringify((JSON.parse(l) as { next?: { wx?: { weather?: { effects?: unknown } } } }[]).map((x) => (x.next?.wx?.weather?.effects ? { ...x, next: { ...x.next, wx: { ...x.next.wx, weather: { ...x.next.wx.weather, effects: undefined } } } } : x)))) };
    let moved = 0;
    for (const i of snaps(wh)) if (stateCheck(replayPlay(bare, i).state) !== wh.plays[i]![COL.check]) moved++;
    expect(moved).toBeGreaterThan(0);
  });

  it('a kickoff has no wind in the engine yet: its row carries no layer', () => {
    const wh = logged(game(true, gale)).log!;
    for (const i of kickRows(wh, 'kickoff')) expect(wh.plays[i]![COL.layer]).toBe(-1);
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
