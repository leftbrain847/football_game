/**
 * The stamina pool (src/game/next/wx_stamina.ts): work tires a man across a drive, rest brings him back, the next
 * snap's layer carries it. Numbers are measured from plays run on the engine.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, resolveConfig, step, type GameClock, type PlayState, type ResolvedConfig } from '../../../engine/src';
import { newGame, nextPlay, type GameState, type NextPlay } from '../../../src/game/session';
import { addWork, manKey, settle, staminaPool, StaminaTrack, tiredFor, windedWord, type StaminaGame, type StaminaPool, type StaminaSnap, type WorkTally } from '../../../src/game/next/wx_stamina';
import { COL, replayPlay, startJob, stateCheck } from '../../../src/league';
import { snapOf } from '../../../src/league/replay';
import { isRefused, LeagueGame, TakenInputs, type LayersFor } from '../../../src/game/league_game';
import { standardGames, type ParityGame } from '../../league/stepper_fixtures';
import { skyLayers, type GameSky } from '../../../src/game/next/wx_weather';

const ON = { next: { wx: { enabled: true } } } as const;
/** The league fixture, built once: it takes a while cold. */
let fixture: ParityGame;
beforeAll(() => { fixture = standardGames().find((x) => x.name === 'standard 2')!; }, 180_000);
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, ON);
const snap = (offense: 0 | 1 = 0, onField: StaminaSnap['onField'] = {}, config: ResolvedConfig = cfg): StaminaSnap => ({ offense, onField, config });
const clock = (quarter = 1, timeouts: [number, number] = [3, 3]): GameClock => ({ quarter, timeouts } as GameClock);
type Over = Partial<StaminaGame> & { offense?: 0 | 1; plays?: number };
const game = (over: Over = {}): StaminaGame => ({
  seed: over.seed ?? 1, series: { plays: over.plays ?? 20, drive: { offense: over.offense ?? 0 } } as StaminaGame['series'],
  drives: over.drives ?? [1, 0], clock: over.clock ?? clock(), hurry: over.hurry, hurried: over.hurried, gap: over.gap,
});
/** A pool after one snap in which `tally` was done. */
function worked(tally: WorkTally, s: StaminaSnap = snap(), g: StaminaGame = game()): StaminaPool {
  const pool = staminaPool();
  settle(pool, tally, s, g);
  return pool;
}
const HARD: WorkTally = { o1: 26, d1: 26 };
function tiredPool(n = 8): StaminaPool {
  const pool = staminaPool();
  for (let i = 0; i < n; i++) settle(pool, HARD, snap(), game());
  return pool;
}

describe('who a man is across snaps', () => {
  it('his franchise id, else team and slot, by who has the ball', () => {
    expect(manKey('o3', 0, { o3: { id: 'p9' } })).toBe('p9');
    expect(manKey('o3', 0, {})).toBe('0:o3');
    expect(manKey('o3', 1, {})).toBe('1:o3');
    expect(manKey('d3', 0, {})).toBe('1:d3');
    expect(manKey('d3', 1, {})).toBe('0:d3');
  });
  it('the other team in the same slot is fresh, and a franchise player is found in any slot', () => {
    const pool = tiredPool();
    expect(tiredFor(pool, snap(0), game()).o1).toBeGreaterThan(0.25);
    expect(tiredFor(pool, snap(1), game({ offense: 1 }))).toEqual({});
    const named = staminaPool();
    for (let i = 0; i < 8; i++) settle(named, HARD, snap(0, { o1: { id: 'ace' } }), game());
    // The ace is read where he now stands (o2); the slot he left (o1) holds a fresh man; d1 is another man, tired too.
    expect(Object.keys(tiredFor(named, snap(0, { o2: { id: 'ace' } }), game()))).toEqual(['o2', 'd1']);
  });
});

describe('work and rest', () => {
  const after = (g: StaminaGame, s: StaminaSnap = snap()) => tiredFor(tiredPool(), s, g).o1 ?? 0;
  const base = after(game());

  it('reading a snap changes nothing, is two decimals, and leaves out men under the threshold', () => {
    const pool = tiredPool();
    const a = tiredFor(pool, snap(), game());
    expect(tiredFor(pool, snap(), game())).toEqual(a);
    expect(Object.keys(a).sort()).toEqual(['d1', 'o1']);
    for (const v of Object.values(a)) {
      expect(v).toBe(Math.round(v * 100) / 100);
      expect(v).toBeGreaterThan(cfg.next.wx.stamina.effects.from);
    }
    expect(tiredFor(worked({ o1: 5 }), snap(), game())).toEqual({});
  });
  it('one long snap costs no more than the cap, so three can leave nobody tired', () => {
    const pool = staminaPool();
    for (let i = 0; i < 3; i++) settle(pool, { o1: 500 }, snap(), game());
    expect(tiredFor(pool, snap(), game())).toEqual({});
  });
  it('the hurry-up rests less, a timeout, a quarter and the half rest more', () => {
    expect(after(game({ hurry: true }))).toBeGreaterThan(base);
    expect(after(game({ clock: clock(1, [2, 3]) }))).toBeLessThan(base);
    expect(after(game({ clock: clock(2) }))).toBeLessThan(base);
    expect(after(game({ clock: clock(3) }))).toBe(0);
  });
  it('a drive on the bench brings him back, whether it was played or simmed', () => {
    // Simmed: the ball went over and came back, so both sides' drive counts moved.
    expect(after(game({ drives: [2, 1] }))).toBe(0);
    // A man who sits out a snap gets the bench's rest, more than the huddle's.
    const pool = tiredPool(), before = pool.energy.get('0:o1')!;
    settle(pool, {}, snap(1), game({ offense: 1 }));
    expect(pool.energy.get('0:o1')!).toBeGreaterThan(Math.min(0.99, before + 0.5));
  });
  it('heat makes the same work cost more', () => {
    const hot = resolveConfig(DEFAULT_GAME_CONFIG, ON, { next: { wx: { weather: { sky: 'heat', strength: 1 } } } });
    const s = snap(0, {}, hot);
    expect(worked({ o1: 20 }, s).energy.get('0:o1')!).toBeLessThan(worked({ o1: 20 }).energy.get('0:o1')!);
  });
  it('the word is only for a man clearly tired', () => {
    const c = (t: number) => resolveConfig(DEFAULT_GAME_CONFIG, ON, { next: { wx: { stamina: { tired: { o1: t } } } } });
    expect(windedWord(c(0.5), 'o1')).toBe('');
    expect(windedWord(c(0.51), 'o1')).toBe('winded');
    expect(windedWord(cfg, 'o1')).toBe('');
  });
});

/** Run a lined-up snap to its whistle, the track tallying each tick. */
function run(np: NextPlay, playId: string, track: StaminaTrack): PlayState {
  const c = np.config;
  let s = step(step(createPlay(c, np.setup), [{ type: 'callPlay', playId }], c), [{ type: 'snap' }], c);
  track.begin();
  for (let i = 0; s.phase !== 'resolved' && i < 2000; i++) {
    const prev = s;
    s = step(s, [], c);
    track.tick(prev, s, c);
  }
  return s;
}

/** A drive of `snaps` on one set of downs, mixed runs and passes; the most tired man going into the next snap. */
function drive(seed: number, snaps: number, hurry: boolean, on = true): number {
  const g: GameState = { ...newGame(seed, DEFAULT_GAME_CONFIG), hurry };
  const track = new StaminaTrack(() => on);
  const plays = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => p.type === 'run' || p.type === 'pass');
  const line = (n: number) => track.lineUp((more) => nextPlay({ ...g, series: { ...g.series, plays: n } }, DEFAULT_GAME_CONFIG, null, null, [ON, ...more], true), g);
  for (let n = 0; n < snaps; n++) {
    const np = line(n);
    run(np, plays[(seed * 3 + n * 7) % plays.length]!.id, track);
    track.whistle(np, g);
  }
  return Math.max(0, ...Object.values(line(snaps).config.next.wx.stamina.tired));
}
const SEEDS = [1, 2, 3, 4, 5, 6];
const mean = (snaps: number, hurry: boolean): number => SEEDS.reduce((n, s) => n + drive(s, snaps, hurry), 0) / SEEDS.length;

describe('the gap, once', () => {
  const rest = DEFAULT_GAME_CONFIG.next.wx.stamina.rest;
  /** A man spent to the floor, so every gap's rest shows. */
  const spent = (g: StaminaGame = game()): StaminaPool => {
    const pool = staminaPool();
    for (let i = 0; i < 20; i++) settle(pool, HARD, snap(), g);
    return pool;
  };
  const energy = (pool: StaminaPool) => pool.energy.get('0:o1')!;

  it('a drive counted a snap late (the half, overtime) rests the change once', () => {
    const pool = spent();
    // The ball flips in the gap; the count has not moved yet. Then it shows up.
    settle(pool, {}, snap(1), game({ offense: 1, drives: [1, 0] }));
    // Read from low down, so the next gap's rest isn't cut off at fresh.
    pool.energy.set('0:o1', 0.2);
    const after = energy(pool);
    settle(pool, {}, snap(1), game({ offense: 1, drives: [1, 1] }));
    expect(energy(pool) - after).toBeCloseTo(rest.bench, 10);
  });
  it('a watched snap read off the state before it takes its own offense', () => {
    const pool = spent();
    settle(pool, {}, snap(1), game({ offense: 0 }));
    // Read from low down, so the next gap's rest isn't cut off at fresh.
    pool.energy.set('0:o1', 0.2);
    const after = energy(pool);
    settle(pool, {}, snap(1), game({ offense: 1, drives: [1, 1] }));
    expect(energy(pool) - after).toBeCloseTo(rest.bench, 10);
  });
  it('a gap run on the hurry-up and then switched off still rests as hurried', () => {
    const off = (over: Over): number => {
      const pool = spent(), before = energy(pool);
      settle(pool, {}, snap(), game(over));
      return energy(pool) - before;
    };
    const gap = { you: { hurry: true }, hurry: false, clock: { running: true } } as unknown as StaminaGame['gap'];
    expect(off({ hurry: false, gap })).toBeCloseTo(rest.hurry, 10);
    expect(off({ hurried: true })).toBeCloseTo(rest.hurry, 10);
    expect(off({})).toBeCloseTo(rest.huddle, 10);
  });
  it('Play again starts fresh: a new seed, or the same one from the top', () => {
    for (const again of [game({ seed: 2 }), game({ plays: 0 })]) {
      const pool = spent();
      expect(tiredFor(pool, snap(), again)).toEqual({});
      settle(pool, {}, snap(), again);
      expect(energy(pool)).toBe(1);
    }
  });
});

describe('the screen', () => {
  it('settles the snap before the game moves on', () => {
    expect(readFileSync('src/client/game/screen.ts', 'utf8')).toMatch(/stamina\.whistle\(np, game\);\s*const r = finishPlay\(curr\);/);
  });
});

describe('across real drives', () => {
  it('three plays tire nobody past the threshold', () => {
    for (const seed of SEEDS) expect(drive(seed, 3, false)).toBe(0);
  });
  // How tired, as a number, is not held (J, 2026-12-28): that work tires and rest restores is, here and above.
  it('a long drive tires the hardest worker enough to slow him, and the hurry-up more', () => {
    const normal = mean(11, false), hurried = mean(11, true);
    expect(normal).toBeGreaterThan(cfg.next.wx.stamina.effects.from);
    expect(hurried).toBeGreaterThan(normal + 0.1);
    expect(hurried).toBeLessThan(0.9);
  });
  it('switched off, nothing is tallied', () => {
    expect(drive(1, 11, true, false)).toBe(0);
  });
  it('the work of one tick is nothing once the play is over, and jogging is cheaper than sprinting', () => {
    const s = createPlay(cfg, nextPlay(newGame(1, DEFAULT_GAME_CONFIG), DEFAULT_GAME_CONFIG, null, null, [ON]).setup);
    const moved = (yds: number): number => {
      const next = { ...s, disks: s.disks.map((d) => (d.id === 'o1' ? { ...d, pos: { x: d.pos.x, y: d.pos.y + yds } } : d)) };
      return addWork({}, s, next, cfg).o1 ?? 0;
    };
    expect(moved(0.4) / 0.4).toBeGreaterThan((moved(0.1) / 0.1) * 2);
    expect(addWork({}, { ...s, phase: 'resolved' }, s, cfg)).toEqual({});
  });
});

describe('a league snap you play with tired men', () => {
  it('is told who is on the field, logs the layer and replays bit for bit', () => {
    const g = fixture;
    const lg = new LeagueGame(startJob(g.ctx, g.job));
    while (!lg.done) {
      const pre = lg.upcoming();
      if (pre && pre.kind === 'snap' && pre.snap.offense === 0) break;
      lg.step();
    }
    const tired: Record<string, number> = {};
    lg.conditions = (_side, peeked) => {
      if (peeked.kind !== 'snap') throw new Error('no snap');
      expect(Object.keys(peeked.snap.onField).length).toBeGreaterThan(0);
      for (const slot of Object.keys(peeked.snap.onField)) tired[slot] = 0.9;
      return [{ next: { wx: { stamina: { tired } } } }];
    };
    const l = lg.lineUp({}, () => [ON]);
    if (!l || isRefused(l) || !('ov' in l)) throw new Error('no snap lined up');
    const c = l.snap.config, taken = new TakenInputs();
    taken.begin();
    let s = createPlay(c, l.snap.setup);
    for (let i = 0; s.phase !== 'resolved' && i < 2000; i++) {
      const inputs = i === 0 ? [{ type: 'callPlay' as const, playId: l.snap.playId }] : i === 6 ? [{ type: 'snap' as const }] : [];
      taken.add(s.tick, inputs);
      s = step(s, inputs, c);
    }
    const r = lg.playYours(l, taken.all, s);
    if (isRefused(r)) throw new Error(r.refused);
    expect(r.matched).toBe(true);
    const wh = lg.view().log!, again = replayPlay(wh, r.row!);
    expect(snapOf(wh, r.row!).config.next.wx.stamina.tired).toEqual(tired);
    expect(stateCheck(again.state)).toBe(wh.plays[r.row!]![COL.check]);
    expect(stateCheck(again.state)).toBe(stateCheck(s));
  });
});

describe('stamina through a league game in the heat', () => {
  it('tallies your snaps, tires men over them, and every row replays with what it carried', () => {
    const g = fixture;
    const lg = new LeagueGame(startJob(g.ctx, g.job)), base = lg.view().base;
    const HEAT: GameSky = { sky: 'heat', strength: 1, towardDeg: 0 };
    // Work made dear so eight snaps are enough to see it.
    const dear = { next: { wx: { stamina: { work: { costPerYd: 0.02 } } } } };
    const track = new StaminaTrack(() => true);
    // As the screen has it: its own layers on the line-up, then the sky and the tired men on the game's conditions.
    const layersFor: LayersFor = () => [ON, dear];
    lg.conditions = (side, peeked) => [...skyLayers(HEAT, side === 'offense' ? 0 : 1, base),
      ...(peeked.kind === 'snap' ? track.layers({ offense: lg.side(peeked.snap.offense), config: peeked.snap.config, onField: peeked.snap.onField }, lg.state(peeked)) : [])];
    const rows: { row: number; tired: Record<string, number>; check: number }[] = [];
    while (rows.length < 8 && !lg.done) {
      const l = lg.lineUp({}, layersFor);
      if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
      const c = l.snap.config, taken = new TakenInputs();
      expect(c.next.wx.weather.sky).toBe('heat');
      taken.begin();
      track.begin();
      let s = createPlay(c, l.snap.setup);
      for (let i = 0; s.phase !== 'resolved' && i < 2000; i++) {
        const inputs = i === 0 ? [{ type: 'callPlay' as const, playId: l.snap.playId }] : i === 6 ? [{ type: 'snap' as const }] : [];
        taken.add(s.tick, inputs);
        const prev = s;
        s = step(s, inputs, c);
        track.tick(prev, s, c);
      }
      track.whistle(l.next, lg.state(l.peeked));
      const r = lg.playYours(l, taken.all, s);
      if (isRefused(r)) throw new Error(r.refused);
      expect(r.matched).toBe(true);
      rows.push({ row: r.row!, tired: c.next.wx.stamina.tired, check: stateCheck(s) });
    }
    expect(rows.some((x) => Object.keys(x.tired).length > 0)).toBe(true);
    const wh = lg.view().log!;
    for (const x of rows) {
      expect(snapOf(wh, x.row).config.next.wx.stamina.tired).toEqual(x.tired);
      expect(stateCheck(replayPlay(wh, x.row).state)).toBe(x.check);
    }
  }, 60_000);
});
