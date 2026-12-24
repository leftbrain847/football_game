import { describe, expect, it } from 'vitest';
import {
  burnerGear, closerBurst, closerHurry, closerPower, closerShed, contestOdds, contestantsAt, diskParams, hammered, hawkChance, missStun, pickStars, runsThrough, shiftyCooldown, starContest, step, tackled,
  type Body, type DeepPartial, type GameConfig, type PlaySetup, type PlayState, type PlayerInput, type Ratings, type ResolvedConfig, type Stone,
} from '../../src';
import { SETUP, disk, fullConfig, play } from '../helpers';

type St = DeepPartial<GameConfig['next']['st']>;
const cfgWith = (st: St = {}, more: DeepPartial<GameConfig> = {}): ResolvedConfig => fullConfig({ ...more, next: { st: { enabled: true, ...st } } } as DeepPartial<GameConfig>);
const ON = cfgWith(), OFF = fullConfig();

const BACK = 'o5';
/** One great man per style, on spots that play it. */
const ratings: Record<string, Partial<Ratings>> = { o5: { strength: 80 }, o1: { speed: 80 }, d8: { coverage: 80, awareness: 80 }, d0: { passRush: 80 } };
const bodies: Record<string, Body> = { o5: { heightIn: 71, weightLb: 230 } };
const stars: PlaySetup = { ...SETUP, yardsToGoal: 70, ratings, bodies };

/** Every state of a snap as text, and its last one. */
function whole(cfg: ResolvedConfig, setup: PlaySetup, playId: string): { log: string[]; last: PlayState; events: PlayState['events'] } {
  let s = step(play(cfg, setup), [{ type: 'callPlay', playId }, { type: 'snap' }] as PlayerInput[], cfg);
  const log = [JSON.stringify(s)], events = [...s.events];
  for (let i = 0; i < 700 && s.phase !== 'resolved'; i++) { s = step(s, [], cfg); log.push(JSON.stringify(s)); events.push(...s.events); }
  return { log, last: s, events };
}
const CALLS = ['insideZone', 'power', 'toss', 'slants', 'fourVerticals', 'smash'];

/** A live carry with the back at (26, 50) going upfield at his top speed, and everyone else out of the way but the men named. */
function carry(cfg: ResolvedConfig, men: Record<string, Partial<Stone>> = {}, back: Partial<Stone> = {}): PlayState {
  let s = step(play(cfg, { ...SETUP, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const top = diskParams(cfg, disk(s, BACK)).maxSpeed;
  return {
    ...s, line: null, events: [],
    disks: s.disks.map((d, i): Stone => {
      const base = { ...d, block: null, stunUntilMs: null, path: null, vel: { x: 0, y: 0 } };
      if (d.id === BACK) return { ...base, pos: { x: 26, y: 50 }, vel: { x: 0, y: top }, facing: Math.PI / 2, ...back };
      return { ...base, pos: { x: 2 + i * 2, y: 5 }, ...men[d.id] };
    }),
  };
}
const at = (x: number, y: number, more: Partial<Stone> = {}): Partial<Stone> => ({ pos: { x, y }, ...more });

describe('star players (next gameplay, ST)', () => {
  it('off, nobody is a star and its numbers are not read', () => {
    const wild = fullConfig({ next: { st: { enabled: false, maxPerSide: 11, burner: { gear: 3 }, closer: { shedFactor: 99 } } } } as DeepPartial<GameConfig>);
    CALLS.forEach((id, i) => {
      const a = whole(OFF, { ...stars, seed: i + 1 }, id);
      expect(whole(wild, { ...stars, seed: i + 1 }, id).log).toEqual(a.log);
      expect(a.last.disks.some((d) => 'star' in d) || 'starRan' in a.last).toBe(false);
    });
  });

  it('on with only average men, a snap plays exactly as with it off', () => {
    CALLS.forEach((id, i) => expect(whole(ON, { ...SETUP, seed: i + 1 }, id).log).toEqual(whole(OFF, { ...SETUP, seed: i + 1 }, id).log));
  });

  it('on with stars, the same seed replays bit for bit, and plays do change', () => {
    let changed = 0;
    CALLS.forEach((id, i) => {
      const a = whole(ON, { ...stars, seed: i + 1 }, id);
      expect(whole(ON, { ...stars, seed: i + 1 }, id).log).toEqual(a.log);
      if (a.last.result!.yards !== whole(OFF, { ...stars, seed: i + 1 }, id).last.result!.yards) changed++;
    });
    expect(changed).toBeGreaterThan(0);
  });

  it('names each by his ratings and body, a few a side, one of each style', () => {
    const s = play(ON, stars);
    expect(pickStars(s.disks, ON)).toEqual({ o5: 'power', o1: 'burner', d8: disk(s, 'd8').star, d0: 'closer' });
    expect(disk(s, 'o5').star).toBe('power');
    const all = play(ON, { ...stars, ratings: Object.fromEntries(s.disks.map((d) => [d.id, { strength: 90, speed: 90, hands: 90, coverage: 90, tackling: 90, passRush: 90, elusiveness: 90 }])) });
    for (const side of ['offense', 'defense']) {
      const styles = all.disks.filter((d) => d.side === side && d.star).map((d) => d.star);
      expect(styles).toHaveLength(2);
      expect(new Set(styles).size).toBe(2);
    }
  });

  it('power: runs through one man, once; two men, a dive, a slow start or a hammer bring him down', () => {
    const s = carry(ON, { d8: at(26, 51) }, { star: 'power' });
    const back = disk(s, BACK), d = disk(s, 'd8');
    const run = (st: PlayState, b = disk(st, BACK), t = disk(st, 'd8'), low = false) => runsThrough(st, st.disks, b, t, low, ON);
    expect(run(s)).toBe(true);
    expect(run({ ...s, starRan: true })).toBe(false);
    expect(run(s, back, d, true)).toBe(false);
    expect(run(s, { ...back, vel: { x: 0, y: 1 } })).toBe(false);
    expect(run(s, back, { ...d, star: 'hammer' })).toBe(false);
    expect(run(carry(ON, { d8: at(26, 51), d9: at(27.5, 51) }, { star: 'power' }))).toBe(false);
    expect(run(s, { ...back, star: undefined })).toBe(false);
  });

  it('power, played out: the first hit costs him speed, not the play, and says so once', () => {
    const sure = cfgWith({}, { yac: { tackle: { chancePerTick: 5, minChance: 1, maxChance: 1 }, tackleStyle: { enabled: false } } } as DeepPartial<GameConfig>);
    const s = carry(sure, { d8: at(26, 51) }, { star: 'power' });
    const hit = step(s, [], sure);
    expect(hit.phase).toBe('live');
    expect(hit.events.filter((e) => e.type === 'star')).toEqual([{ type: 'star', style: 'power', playerId: BACK, otherId: 'd8', timeMs: hit.timeMs }]);
    expect(hit.starRan).toBe(true);
    expect(disk(hit, BACK).vel.y).toBeLessThan(disk(s, BACK).vel.y * 0.6);
    const plain = step(carry(sure, { d8: at(26, 51) }), [], sure);
    expect(plain.phase).toBe('resolved');
  });

  it('burner: a gear at full speed upfield, gone on a cut or before he is rolling', () => {
    const s = carry(ON, {}, { star: 'burner' }), b = disk(s, BACK), top = diskParams(ON, b).maxSpeed;
    expect(burnerGear(b, top, ON)).toBe(ON.next.st.burner.gear);
    expect(burnerGear({ ...b, vel: { x: top * 0.7, y: top * 0.7 } }, top, ON)).toBe(1);
    expect(burnerGear({ ...b, vel: { x: 0, y: top * 0.5 } }, top, ON)).toBe(1);
    expect(burnerGear({ ...b, star: undefined }, top, ON)).toBe(1);
  });

  it('shifty: the next move comes sooner unless a second man is on him', () => {
    const s = carry(ON, { d8: at(26, 52) }, { star: 'shifty' });
    expect(shiftyCooldown(s, disk(s, BACK), 'd8', ON)).toBe(ON.next.st.shifty.cooldownFactor);
    expect(shiftyCooldown(s, disk(s, BACK), null, ON)).toBe(1);
    const two = carry(ON, { d8: at(26, 52), d9: at(28, 51) }, { star: 'shifty' });
    expect(shiftyCooldown(two, disk(two, BACK), 'd8', ON)).toBe(1);
  });

  it('possession: wins more with a man on his back, no more with one under him', () => {
    const from = { x: 26, y: 20 }, target = { x: 26, y: 40 };
    const flight = { from, style: ON.qb.defaultThrowStyle };
    const odds = (y: number, star?: Stone['star']) => {
      const s = carry(ON, { o1: at(26, 40, star ? { star } : {}), d8: at(26, y) }, at(2, 90) as Partial<Stone>);
      const men = starContest(contestantsAt(s, target, ON, null, flight), s, from, target, ON);
      return contestOdds(men, ON).probabilities[men.findIndex((m) => m.id === 'o1')]!;
    };
    expect(odds(41, 'possession')).toBeGreaterThan(odds(41) + 0.05);
    expect(odds(39, 'possession')).toBe(odds(39));
  });

  it('ball hawk: holds on to a long one more often, not a quick one', () => {
    const s = carry(ON, { d8: { star: 'ballHawk' } });
    const up = (ms: number): PlayState => ({ ...s, ball: { status: 'inFlight', from: { x: 0, y: 0 }, to: { x: 0, y: 30 }, targetId: 'o1', style: ON.qb.defaultThrowStyle, lateral: null, launchMs: 1000, arriveMs: 1000 + ms } });
    expect(hawkChance(up(ON.next.st.ballHawk.airMs), 'd8', 0.2, ON)).toBe(ON.next.st.ballHawk.interceptChance);
    expect(hawkChance(up(ON.next.st.ballHawk.airMs - 100), 'd8', 0.2, ON)).toBe(0.2);
    expect(hawkChance(up(2000), 'd9', 0.2, ON)).toBe(0.2);
  });

  it('hammer: square and at speed he gives up no ground; a miss leaves him out of it longer', () => {
    const s = carry(ON, { d8: at(26, 51, { vel: { x: 0, y: -6 }, star: 'hammer' }) });
    const back = disk(s, BACK), d = disk(s, 'd8');
    expect(hammered(d, back, ON)).toBe(true);
    expect(hammered({ ...d, pos: { x: 26, y: 49 } }, back, ON)).toBe(false);
    expect(hammered({ ...d, vel: { x: 0, y: -1 } }, back, ON)).toBe(false);
    const end = (t: Stone) => tackled(s, back, t, fullConfig({ ...{ next: { st: { enabled: true } } }, yac: { fumbles: { enabled: false } } } as DeepPartial<GameConfig>)).result!.yards;
    expect(end(d)).toBeLessThan(end({ ...d, star: undefined }));
    expect(end(d)).toBeCloseTo(50 - s.losY, 6);
    expect(missStun(d, ON)).toBeGreaterThan(1);
    expect(missStun({ ...d, star: undefined }, ON)).toBe(1);
  });

  it('closer: beats one man after a beat, not two and not early; a run at him moves him; a free one near the passer spoils the throw', () => {
    const C = ON.next.st.closer, r = { ...disk(play(ON, stars), 'd0'), star: 'closer' as const };
    expect(closerShed(r, 1, 'pass', C.afterS, ON)).toBe(C.shedFactor);
    expect(closerShed(r, 2, 'pass', C.afterS, ON)).toBe(1);
    expect(closerShed(r, 1, 'pass', C.afterS - 0.1, ON)).toBe(1);
    expect(closerShed(r, 1, 'run', 9, ON)).toBe(1);
    expect(closerPower(r, 'run', ON)).toBeLessThan(0);
    expect(closerPower(r, 'pass', ON)).toBe(0);
    expect(closerBurst({ ...r, star: undefined }, ON)).toBe(1);
    const s = carry(ON, { d0: at(28, 50, { star: 'closer' }) }), qb = { ...disk(s, BACK) };
    expect(closerHurry(s, qb, ON)).toBe(C.hurryError);
    expect(closerHurry(carry(ON, { d0: at(28, 60, { star: 'closer' }) }), qb, ON)).toBe(1);
  });
});
