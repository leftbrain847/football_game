/**
 * The weather's mark on a play (`PlayResult.weather`, lane WX): set only when the weather's share decided the roll,
 * counted against the same roll without it, never on a clear day, and never read by the simulation.
 */
import { describe, expect, it } from 'vitest';
import { callDefense, createPlay, DEFAULT_GAME_CONFIG, defenseLayer, diskParams, resolveConfig, resolveContest, runPlay, scatter, tackled, type DeepPartial, type LayeredConfig, type PlaySetup, type PlayState, type ResolvedConfig } from '../src';
import { CLEAR_SKY, handsLost, weatherDid, weatherLayer, type GameSky } from '../src/sim/next/wx_weather';

type Layer = DeepPartial<LayeredConfig>;
const D = DEFAULT_GAME_CONFIG;
const ON: Layer = { next: { wx: { enabled: true } } };
const RAIN: GameSky = { sky: 'rain', strength: 1, towardDeg: 90 };
const GALE: GameSky = { sky: 'wind', strength: 1, towardDeg: 90 };
const SETUP: PlaySetup = { seed: 7100, down: 1, distance: 10, yardsToGoal: 40 };
const under = (g: GameSky, ...more: Layer[]): ResolvedConfig => resolveConfig(D, ON, weatherLayer(g, 0, D), ...more);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('a dropped ball', () => {
  // One receiver alone at the ball, the same roll under each sky: only the weather's share of his hands differs.
  const wet = under(RAIN), dry = under(CLEAR_SKY);
  const at = (c: ResolvedConfig, rng: number) => {
    const s = createPlay(c, SETUP), wr = s.disks.find((d) => d.id === 'o1')!;
    return resolveContest({ ...s, rng, disks: [wr] }, wr.pos, c, null);
  };
  it('is marked when the same roll is a catch with dry hands, and not when it falls dry too', () => {
    let marked = 0, droppedDryToo = 0, caught = 0;
    for (let rng = 1; rng <= 3000; rng++) {
      const w = at(wet, rng), d = at(dry, rng);
      // The mark never moves the roll: the same draw is spent either way.
      expect(w.rng).toBe(d.rng);
      const drop = w.kind === 'noContest';
      expect(!!w.dryCatch, `rng ${rng}`).toBe(drop && d.kind === 'receiverWins');
      if (w.dryCatch) marked++;
      else if (drop) droppedDryToo++;
      else caught++;
    }
    expect(handsLost(wet)).toBeGreaterThan(0);
    expect(marked).toBeGreaterThan(0);
    expect(droppedDryToo).toBeGreaterThan(0);
    expect(caught).toBeGreaterThan(marked);
  });
  it('is never marked on a clear day, or with the slot off', () => {
    const off = resolveConfig(D, weatherLayer(RAIN, 0, D));
    expect(handsLost(dry)).toBe(0);
    expect(handsLost(off)).toBe(0);
    for (let rng = 1; rng <= 600; rng++) {
      expect(at(dry, rng).dryCatch).toBeUndefined();
      expect(at(off, rng).dryCatch).toBeUndefined();
    }
    for (const cause of ['hands', 'grip', 'wind'] as const) {
      expect(weatherDid(dry, cause)).toBeUndefined();
      expect(weatherDid(off, cause)).toBeUndefined();
    }
    expect(weatherDid(wet, 'hands')).toEqual({ cause: 'hands', sky: 'rain' });
  });
});

describe('a fumble', () => {
  const more: Layer = { yac: { fumbles: { chancePerTackle: 0.3 } } };
  const hit = (c: ResolvedConfig, rng: number): PlayState => {
    const s = createPlay(c, SETUP), carrier = s.disks.find((d) => d.id === 'o1')!, by = s.disks.find((d) => d.side === 'defense')!;
    return tackled({ ...s, rng }, carrier, by, c);
  };
  const out = (s: PlayState): boolean => s.events.some((e) => e.type === 'fumble');
  it('is marked when the same roll holds on to a dry ball, and only then', () => {
    const wet = under(RAIN, more), dry = under(CLEAR_SKY, more);
    let marked = 0, dryToo = 0;
    for (let rng = 1; rng <= 1500; rng++) {
      const w = hit(wet, rng), d = hit(dry, rng);
      expect(!!w.wx?.grip, `rng ${rng}`).toBe(out(w) && !out(d));
      expect(d.wx).toBeUndefined();
      // Lost to the defense: the result says so. Held on to dry: it never does.
      if (w.result?.outcome === 'fumbleLost') expect(w.result.weather).toEqual(w.wx?.grip ? { cause: 'grip', sky: 'rain' } : undefined);
      if (w.wx?.grip) marked++;
      else if (out(w)) dryToo++;
    }
    expect(marked).toBeGreaterThan(0);
    expect(dryToo).toBeGreaterThan(0);
  });
});

describe('a throw in the wind', () => {
  const PLAYS = ['slants', 'fourVerticals', 'mesh', 'smash'];
  const play = (g: GameSky, i: number) => {
    const setup: PlaySetup = { seed: 9100 + i * 17, down: 1, distance: 10, yardsToGoal: 45 };
    const c = resolveConfig(D, defenseLayer(callDefense(setup, D, setup.seed)), ON, weatherLayer(g, 0, D));
    const r = runPlay({ config: c, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: PLAYS[i % PLAYS.length]! } }, { tick: 1, input: { type: 'snap' } }], log: false });
    return { state: r.state, config: c };
  };
  it('the still-air landing is the same throw with no wind', () => {
    const windy = under(GALE), still = under(CLEAR_SKY);
    const s = createPlay(windy, SETUP), qb = s.disks.find((d) => d.role === 'QB')!, aim = { x: qb.pos.x + 6, y: qb.pos.y + 22 };
    for (let rng = 1; rng <= 50; rng++) {
      const w = scatter(qb, aim, rng, windy), d = scatter(qb, aim, rng, still);
      expect(d.still).toBeUndefined();
      expect(w.still).toEqual(d.to);
      expect(dist(w.to, d.to)).toBeGreaterThan(0.5);
    }
  });
  it('is marked only on a ball that fell out of its man\'s reach and lands in it in still air; never on a clear day', () => {
    let marked = 0, missed = 0;
    for (let i = 0; i < 90; i++) {
      const { state, config } = play(GALE, i), r = state.result!;
      if (i < 20) expect(play(CLEAR_SKY, i).state.result!.weather).toBeUndefined();
      if (r.outcome === 'incomplete' && (r.missYds ?? 0) > 0) missed++;
      if (!r.weather) continue;
      marked++;
      expect(r.weather).toEqual({ cause: 'wind', sky: 'wind', windYdsPerS: config.qb.wind!.speedYdsPerS });
      expect(r.outcome).toBe('incomplete');
      expect(r.kind).toBe('noContest');
      expect(r.missYds).toBeGreaterThan(0);
      const target = state.disks.find((d) => d.id === r.targetId)!, reach = diskParams(config, target).catchRadiusYds;
      expect(dist(target.pos, state.wx!.still!.at)).toBeLessThanOrEqual(reach);
    }
    expect(marked).toBeGreaterThan(0);
    // Not every miss in a gale is the wind's: some land out of reach in still air too.
    expect(missed).toBeGreaterThan(marked);
  });
});
