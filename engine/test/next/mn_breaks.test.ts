import { describe, expect, it } from 'vitest';
import {
  advanceDisk, createPlay, fromJsonl, inputsFromLog, resolvePath, runPlay, step, toJsonl, trajectory,
  type DeepPartial, type GameConfig, type PlaySetup, type PlayState, type ScheduledInput, type Stone,
} from '../../src';
import { DEFAULT_NEXT_MN_BREAKS } from '../../src/config/next/mn_breaks';
import { leanOf, soldPoint } from '../../src/sim/next/mn_breaks';
import { disk, fullConfig } from '../helpers';

// This part alone: the lane's other parts have their own tests, and mn_together.test.ts plays them at once.
const ALONE = { press: { enabled: false }, adjust: { enabled: false }, rubs: { enabled: false }, recover: { enabled: false } };
const ON: DeepPartial<GameConfig> = { next: { mn: { enabled: true, ...ALONE } } };
const RECEIVERS = ['o1', 'o2', 'o3', 'o4', 'o5'];
const setup = (seed: number, routeRunning?: number, extra: Partial<PlaySetup> = {}): PlaySetup => ({
  seed, down: 1, distance: 10, yardsToGoal: 60,
  ...(routeRunning === undefined ? {} : { ratings: Object.fromEntries(RECEIVERS.map((id) => [id, { routeRunning }])) }),
  ...extra,
});
const call = (playId: string): ScheduledInput[] => [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 0, input: { type: 'snap' } }];
/** Nobody throws or covers: the routes alone. */
const routesOnly = (over: DeepPartial<GameConfig> = {}) => fullConfig({ ...ON, qb: { policy: 'player' }, defense: { policy: 'hold' }, body: { collision: { enabled: false } }, routes: { release: { enabled: false } }, ...over });

/** One receiver's route from the snap: the state each tick. */
function run(routeId: string, id: string, rating: number, over: DeepPartial<GameConfig> = {}, spotX?: number): PlayState[] {
  const cfg = routesOnly(over);
  let s = step(createPlay(cfg, setup(3, rating, spotX === undefined ? {} : { spotX })), [{ type: 'setRoute', diskId: id, routeId }, { type: 'snap' }], cfg);
  const out = [s];
  for (let i = 0; i < 60; i++) out.push((s = step(s, [], cfg)));
  return out;
}

describe('next gameplay: sharper routes', () => {
  const spread = [
    ['slants', 'man'], ['mesh', 'cover1'], ['smash', 'cover3'], ['paBoot', 'quarters'], ['fourVerticals', 'hybrid'],
    ['curlFlat', 'zone'], ['drive', 'man'], ['stick', 'poach'], ['insideZone', 'man'], ['counter', 'runBlitz'],
  ] as const;

  it('off, every play is the play without it, whatever its numbers say', () => {
    for (const [i, [playId, coverage]] of spread.entries()) {
      for (const seed of [i, 100 + i]) {
        const rest = { setup: setup(seed, 80), inputs: call(playId) };
        const base = runPlay({ config: fullConfig({ defense: { coverage } }), ...rest });
        const wild = { ...DEFAULT_NEXT_MN_BREAKS, cut: { ...DEFAULT_NEXT_MN_BREAKS.cut, turn: { at: 3, perRating: 0, min: 3, max: 3 } } };
        const masterOff = runPlay({ config: fullConfig({ defense: { coverage }, next: { mn: { enabled: false, breaks: wild } } }), ...rest });
        const partOff = runPlay({ config: fullConfig({ defense: { coverage }, next: { mn: { enabled: true, ...ALONE, breaks: { enabled: false } } } }), ...rest });
        expect(masterOff.log.ticks).toEqual(base.log.ticks);
        expect(masterOff.state).toEqual(base.state);
        expect(partOff.state.disks.some((d) => d.path && 'sellYds' in d.path)).toBe(false);
        expect(base.state.disks.some((d) => d.path && 'sellYds' in d.path)).toBe(false);
      }
    }
  });

  it('on, a better route runner comes out of his break sharper and faster', () => {
    const after = [10, 50, 90].map((rating) => {
      const states = run('dig', 'o1', rating);
      const cut = states.findIndex((s) => disk(s, 'o1').path!.index === 1);
      expect(cut).toBeGreaterThan(0);
      const from = disk(states[cut]!, 'o1');
      const later = disk(states[cut + 8]!, 'o1');
      const drift = Math.max(...states.slice(cut, cut + 20).map((s) => disk(s, 'o1').pos.y)) - from.path!.waypoints[0]!.y;
      return { across: Math.abs(later.pos.x - from.pos.x), drift };
    });
    expect(after[1]!.across).toBeGreaterThan(after[0]!.across + 0.2);
    expect(after[2]!.across).toBeGreaterThan(after[1]!.across + 0.2);
    // A poor one rounds it off: he drifts further past the break.
    expect(after[0]!.drift).toBeGreaterThan(after[1]!.drift + 0.2);
    expect(after[1]!.drift).toBeGreaterThan(after[2]!.drift + 0.1);
  });

  it('on, the stem leans away from the break, further for a better route runner, and he still breaks at its depth', () => {
    // (The corner from the slot: the widest man's is squeezed to a bend by the sideline, and sells nothing.)
    for (const [routeId, id] of [['dig', 'o1'], ['dig', 'o2'], ['post', 'o1'], ['post', 'o2'], ['deepOut', 'o1'], ['corner', 'o4']] as const) for (const mirror of [false, true]) {
      const leans = [10, 50, 90].map((rating) => {
        const states = run(routeId, id, rating, { formation: { mirror } });
        const path = disk(states[0]!, id).path!;
        const breakTo = Math.sign(path.waypoints[1]!.x - path.waypoints[0]!.x);
        // The last tick of the stem: on the next he has turned.
        const at = states[states.findIndex((s) => disk(s, id).path!.index === 1) - 1]!;
        expect(Math.abs(disk(at, id).pos.y - path.waypoints[0]!.y)).toBeLessThan(1.1);
        return (disk(at, id).pos.x - path.waypoints[0]!.x) * -breakTo;
      });
      expect(leans[0]!).toBeGreaterThanOrEqual(-1e-9);
      expect(leans[1]!).toBeGreaterThan(leans[0]!);
      expect(leans[2]!).toBeGreaterThan(leans[1]!);
    }
  });

  it('on, a route with no break to sell keeps a straight stem', () => {
    for (const routeId of ['go', 'seam', 'fade', 'hitch', 'curl', 'comeback', 'slant', 'flat', 'drag', 'wheel', 'out']) {
      expect(disk(run(routeId, 'o1', 90)[0]!, 'o1').path!.sellYds).toBe(0);
    }
  });

  it('a tight end stems straight: only a man split from the line has room to sell', () => {
    expect(disk(run('corner', 'o3', 90)[0]!, 'o3').path!.sellYds).toBe(0);
    expect(disk(run('corner', 'o4', 90)[0]!, 'o4').path!.sellYds).not.toBe(0);
  });

  it('never leans off the field', () => {
    const cfg = routesOnly();
    const p = { ratings: { routeRunning: 100 } };
    const from = { x: 1.3, y: 40 };
    const def = { id: 'dig', label: '', mirror: false, end: 'continue' as const, waypoints: [{ dx: 0, dy: 10 }, { dx: 10, dy: 10 }] };
    const path = resolvePath(def, 'route', from, 0, 26, { minX: 0, maxX: 53, minY: 0, maxY: 100 });
    expect(leanOf(p, path, from, 26, cfg)).toBeCloseTo(-0.3, 9);
    const edge = { x: 0.8, y: 40 };
    expect(leanOf(p, resolvePath(def, 'route', edge, 0, 26, { minX: 0, maxX: 53, minY: 0, maxY: 100 }), edge, 26, cfg)).toBe(0);
    // Out of range of the break he runs at the point itself.
    expect(soldPoint({ ...path, sellYds: -1 }, 0, path.waypoints[0]!, from, 4)).toBe(path.waypoints[0]);
  });

  it('on, the projected route is the route he runs, tick by tick', () => {
    const cfg = routesOnly();
    for (const rating of [20, 95]) for (const playId of ['mesh', 'smash', 'paBoot', 'curlFlat', 'drive']) {
      let s = step(createPlay(cfg, setup(5, rating)), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg);
      const fresh = (d: Stone, n: number): Stone => {
        let x = d;
        for (let i = 0; i < n; i++) x = advanceDisk(x, cfg, 'live', s0.losY, s0.timeMs + i * cfg.sim.tickMs);
        return x;
      };
      const s0 = s;
      const men = s0.disks.filter((d) => d.path?.kind === 'route');
      expect(men.length).toBeGreaterThan(2);
      const futures = men.map((d) => trajectory(d, cfg, s0.losY, s0.timeMs));
      for (let n = 1; n <= 45; n++) {
        s = step(s, [], cfg);
        men.forEach((d, i) => {
          const real = disk(s, d.id);
          expect(futures[i]!.at(n).pos).toEqual(real.pos);
          expect(futures[i]!.at(n).path).toEqual(real.path);
        });
      }
      for (const [i, d] of men.entries()) expect(fresh(d, 45)).toEqual(futures[i]!.at(45));
    }
  });

  it('on, a logged snap replays bit for bit, and it changes the play', () => {
    let changed = 0;
    for (const [i, [playId, coverage]] of spread.entries()) {
      const config = fullConfig({ ...ON, defense: { coverage } });
      const first = runPlay({ config, setup: setup(i, 85), inputs: call(playId) });
      const log = fromJsonl(toJsonl(first.log));
      const again = runPlay({ config: log.header.config, setup: log.header.setup, inputs: inputsFromLog(log) });
      expect(toJsonl(again.log)).toBe(toJsonl(first.log));
      const off = runPlay({ config: fullConfig({ defense: { coverage } }), setup: setup(i, 85), inputs: call(playId) });
      const same = JSON.stringify(off.log.ticks) === JSON.stringify(first.log.ticks);
      if (!same) changed++;
      // A designed run has no routes to sharpen.
      if (first.state.call.type === 'run') expect(same).toBe(true);
    }
    expect(changed).toBeGreaterThanOrEqual(7);
  });
});
