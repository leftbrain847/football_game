/** Kicks on the screen (lane KI), the pure side: the meter, the flight, the picture and what is on offer. */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, extraPoint, fieldGoal, newDrive, punt, renderView, resolveConfig, startSeries, type KickPress, type SeriesState } from '../../../engine/src';
import { newGame, type GameState } from '../../../src/game';
import { DEFAULT_FLIGHT, kickFlight, type KickDone } from '../../../src/game/next/ki_flight';
import { DEFAULT_METER, meterDown, meterMove, meterNudge, meterUp, newMeter, powerAt, strikeWord, swayAt } from '../../../src/game/next/ki_meter';
import { ENGINE_FOURTH, kickOffers } from '../../../src/game/next/ki_offer';
import { DEFAULT_SCENE, kickLineUp, kickShot, kickView, sceneSeconds, type KickCall } from '../../../src/game/next/ki_scene';

const plain = resolveConfig(DEFAULT_GAME_CONFIG), F = plain.sport.field;
const under = (press: KickPress | null) => resolveConfig(DEFAULT_GAME_CONFIG, { next: { ki: { enabled: true, press } } });
const at = (yardsToGoal: number, spotX = 26.65, down = 4): SeriesState => ({ ...startSeries(plain), drive: { ...newDrive(0, yardsToGoal, plain), down, distance: 6, spotX } });
const view = renderView(createPlay(plain, { seed: 3, down: 4, distance: 6, yardsToGoal: 40 }), plain);
const ids = { offense: view.players.filter((p) => p.side === 'offense'), defense: view.players.filter((p) => p.side === 'defense') };
const presses: (KickPress | null)[] = [null, { power: 1, aim: 0 }, { power: 0.8, aim: 0.1 }, { power: 1.2, aim: -0.3 }, { power: 1, aim: 0.9 }, { power: 0.5, aim: -1 }];
const kicks: { call: KickCall; done: KickDone; press: KickPress | null }[] = presses.flatMap((press) => Array.from({ length: 60 }, (_, i) => {
  const seed = 500 + i * 31, call = (['fieldGoal', 'punt', 'extraPoint'] as const)[i % 3]!, from = at(call === 'punt' ? 35 + (i % 50) : 5 + (i % 40), 20 + (i % 12));
  const p = call === 'punt' ? punt(from, under(press), seed) : null, k = p ?? (call === 'fieldGoal' ? fieldGoal : extraPoint)(from, under(press), seed);
  return { call, press, done: { kick: k.kick, seed, from, ...(p?.struck ? { struck: p.struck } : {}) } };
}));
const flightOf = ({ call, done, press }: (typeof kicks)[number]) => {
  const l = kickLineUp(call, done.from, under(press), ids);
  return { l, f: kickFlight(done, under(press), { x: l.strike.x, backYds: DEFAULT_SCENE.strikeBackYds[l.kind] }) };
};

describe('the meter', () => {
  const swing = (ms: number, slide = 0, acc = 0) => meterUp(meterMove(meterDown(newMeter('place'), 1000, 200), 200 + slide, plain), 1000 + ms, acc, plain);
  it('fills as you hold, and letting go in the band is clean', () => {
    const m = meterDown(newMeter('place'), 0, 0);
    expect(powerAt(m, DEFAULT_METER.fillMs / 2)).toBeCloseTo(0.5);
    expect(powerAt(m, 1e6)).toBe(DEFAULT_METER.maxPower);
    expect(swing(DEFAULT_METER.fillMs).press!.power).toBeCloseTo(1);
    expect(strikeWord({ power: 1, aim: 0 }, plain)).toBe('Pure strike');
    expect(strikeWord({ power: 0.7, aim: 0 }, plain)).toBe('Held back');
    expect(strikeWord({ power: 1.2, aim: 0 }, plain)).toBe('Overkicked');
  });
  it('a tap is not a kick; a kick is given once', () => {
    expect(swing(DEFAULT_METER.minHoldMs - 1)).toMatchObject({ press: null, down: null });
    const done = swing(900);
    expect(meterUp(done, 5000, 0, plain)).toBe(done);
    expect(meterDown(done, 5000, 0)).toBe(done);
    expect(meterMove(done, 900, plain)).toBe(done);
  });
  it('the slide aims, both ways, and stops at the end of its reach', () => {
    const ms = DEFAULT_METER.swayMs / 2;  // the sway is through the middle here
    expect(swing(ms, 32).press!.aim).toBeCloseTo(32 / DEFAULT_METER.pxPerYd.place / plain.next.ki.meter.place.aimYds);
    expect(swing(ms, -32).press!.aim).toBeCloseTo(-swing(ms, 32).press!.aim);
    expect(swing(ms, 5000).press!.aim).toBeCloseTo(1);
    expect(meterNudge(newMeter('punt'), 999, plain).aimYds).toBe(plain.next.ki.meter.punt.aimYds);
  });
  it('a surer kicker sways less; a punt does not sway', () => {
    const m = meterDown(newMeter('place'), 0, 0), t = DEFAULT_METER.swayMs / 4;
    expect(swayAt(m, t, 1)).toBeLessThan(swayAt(m, t, 0));
    expect(swayAt(m, t, 0)).toBeLessThan(swayAt(m, t, -1));
    expect(swayAt(meterDown(newMeter('punt'), 0, 0), t, 0)).toBe(0);
  });
});

describe('the flight says what the engine said', () => {
  const half = DEFAULT_FLIGHT.postsYds / 2, bar = DEFAULT_FLIGHT.barYds, end = F.lengthYds + 2 * F.endZoneYds;
  it('a good kick goes between the posts and over the bar; one that is no good never does', () => {
    let good = 0, bad = 0;
    for (const k of kicks.filter((x) => x.call !== 'punt' && !x.done.kick.blocked)) {
      const { f } = flightOf(k), b = f.at(f.atPosts!), off = Math.abs(b.x - F.widthYds / 2);
      expect(b.y).toBeCloseTo(end, 6);
      const through = off < half && b.height > bar;
      expect(through, JSON.stringify([k.press, k.done.kick, b])).toBe(k.done.kick.good);
      if (k.done.kick.good) good++; else bad++;
    }
    expect(good).toBeGreaterThan(40);
    expect(bad).toBeGreaterThan(40);
  });
  it('a punt comes down where the engine put it, and out of bounds on the sideline', () => {
    let out = 0;
    for (const k of kicks.filter((x) => x.call === 'punt' && !x.done.kick.blocked)) {
      const { l, f } = flightOf(k), b = f.at(f.seconds);
      expect(b.height).toBeCloseTo(0, 6);
      expect(b.y - l.losY).toBeCloseTo(k.done.kick.distanceYds + (k.done.kick.touchback ? 4 : 0), 6);
      if (k.done.struck?.outOfBounds) { out++; expect([0, F.widthYds]).toContain(b.x); }
    }
    expect(out).toBeGreaterThan(5);
  });
  it('is never under the ground, and the same every time', () => {
    for (const k of kicks) {
      const { f } = flightOf(k);
      for (let i = 0; i <= 20; i++) {
        const b = f.at((f.seconds * i) / 20);
        expect(b.height).toBeGreaterThanOrEqual(-1e-9);
        expect(b).toEqual(flightOf(k).f.at((f.seconds * i) / 20));
      }
    }
  });
});

describe('the picture', () => {
  it('twenty-two men, eleven a side, each in one place, all on the field while the ball is up', () => {
    for (const k of kicks.filter((_, i) => i % 7 === 0)) {
      const { l, f } = flightOf(k), S = sceneSeconds(l, f);
      expect(new Set(l.men.map((m) => m.id)).size).toBe(22);
      expect(l.men.filter((m) => m.side === 'offense')).toHaveLength(11);
      for (const m of l.men) for (const n of l.men) if (m.id < n.id) expect(Math.hypot(m.home.x - n.home.x, m.home.y - n.home.y)).toBeGreaterThan(0.6);
      for (let i = 0; i <= 12; i++) {
        const v = kickView(l, view, { held: 1 + (S * i) / 12, struck: (S * i) / 12 }, f);
        for (const p of v.players) {
          expect(Number.isFinite(p.pos.x + p.pos.y + p.vel.x + p.vel.y + p.facing)).toBe(true);
          expect(p.pos.x).toBeGreaterThan(-3);
          expect(p.pos.x).toBeLessThan(F.widthYds + 3);
          expect(Math.hypot(p.vel.x, p.vel.y)).toBeLessThan(16);
        }
      }
    }
  });
  it('the camera starts behind the kicker, looking at the posts, and never goes past the ball', () => {
    for (const k of kicks.filter((_, i) => i % 5 === 0)) {
      const { l, f } = flightOf(k);
      const s0 = kickShot(l, { held: null, struck: null }, null, plain, 0.46);
      expect(s0.pos.y).toBeLessThan(l.strike.y);
      for (let i = 0; i <= 10; i++) {
        const t = DEFAULT_SCENE.strideS[l.kind] + (f.seconds * i) / 10, s = kickShot(l, { held: 2, struck: t }, f, plain, 0.46);
        expect(s.pos.up).toBeGreaterThan(1);
        if (!k.done.kick.blocked) expect(s.pos.y).toBeLessThan(f.at((f.seconds * i) / 10).y + 0.01);
      }
    }
  });
});

describe('what is on offer', () => {
  const g = (ytg: number, down: number, extra: Partial<GameState> = {}): GameState => ({ ...newGame(5, DEFAULT_GAME_CONFIG, true), series: at(ytg, 26.65, down), ...extra });
  const calls = (x: GameState) => kickOffers(x, plain).map((o) => o.call);
  it('on fourth down: the field goal in range, the punt from far enough out', () => {
    expect(calls(g(20, 4))).toEqual(['fieldGoal']);
    expect(calls(g(45, 4))).toEqual(['fieldGoal', 'punt']);
    expect(calls(g(80, 4))).toEqual(['punt']);
    expect(calls(g(20, 3))).toEqual([]);
  });
  it('late in a half on any down: the field goal', () => {
    const c = newGame(5, DEFAULT_GAME_CONFIG, true).clock!;
    expect(calls(g(20, 1, { clock: { ...c, quarter: 2, secondsLeft: 20 } }))).toEqual(['fieldGoal']);
    expect(calls(g(20, 1, { clock: { ...c, quarter: 1, secondsLeft: 20 } }))).toEqual([]);
  });
  it('a team with no staff goes by the engine\'s chart', () => {
    expect(ENGINE_FOURTH.fourth(g(80, 4), plain)).toBe('punt');
    expect(ENGINE_FOURTH.fourth(g(15, 4), plain)).toBe('fieldGoal');
  });
});
