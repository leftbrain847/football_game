import { describe, expect, it } from 'vitest';
import {
  burnerGear, closerBurst, closerHurry, closerPower, closerShed, contestOdds, contestantsAt, diskParams, hammered, hawkChance, missStun, pickStars, runsThrough, launch, resolveContest, shiftyCooldown, starContest, startMove, startStumble, step, tackled, trajectory,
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
    expect(run(startStumble(s, 'd8', 0.5, ON))).toBe(false);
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
    const long = { cooldownMs: 1000, durationMs: 300 };
    expect(shiftyCooldown(s, disk(s, BACK), 'd8', long, ON)).toBe(1000 * ON.next.st.shifty.cooldownFactor);
    expect(shiftyCooldown(s, disk(s, BACK), 'd8', { cooldownMs: 700, durationMs: 350 }, ON)).toBe(350);
    expect(shiftyCooldown(s, disk(s, BACK), null, long, ON)).toBe(1000);
    const two = carry(ON, { d8: at(26, 52), d9: at(28, 51) }, { star: 'shifty' });
    expect(shiftyCooldown(two, disk(two, BACK), 'd8', { cooldownMs: 1000, durationMs: 300 }, ON)).toBe(1000);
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
    expect(hammered({ ...d, vel: { x: 0, y: 6 } }, back, ON)).toBe(false); // backing off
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

  // Each rule through the play itself: these fail if its hook comes loose.
  describe('played out', () => {
    it('burner: outruns his plain self, and is where he was going to be', () => {
      const go = (star: boolean) => {
        let s = step(play(ON, { ...stars, bodies: {}, ratings: { o1: { speed: 80 } } }), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'snap' }], ON);
        if (!star) s = { ...s, disks: s.disks.map((d) => ({ ...d, star: undefined })) };
        const path = trajectory(disk(s, 'o1'), ON, s.losY, s.timeMs);
        let n = 0, exact = true;
        for (; n < 40 && s.phase === 'live' && s.ball.status === 'held' && !s.yac; n++) {
          const want = path.at(n).pos, got = disk(s, 'o1').pos;
          if (want.x !== got.x || want.y !== got.y) exact = false;
          s = step(s, [], ON);
        }
        return { y: path.at(40).pos.y, exact, n };
      };
      const fast = go(true), plain = go(false);
      expect(fast.exact).toBe(true);
      expect(fast.n).toBeGreaterThan(20);
      expect(fast.y).toBeGreaterThan(plain.y + 0.5);
    });

    it('burner: with the ball in his hands too', () => {
      const ran = (star?: Stone['star']) => { let s = carry(ON, {}, { star }); const y0 = disk(s, BACK).pos.y; for (let i = 0; i < 40; i++) s = step(s, [], ON); return disk(s, BACK).pos.y - y0; };
      expect(ran('burner')).toBeGreaterThan(ran() * 1.04);
    });

    it('shifty: a move that beats his man leaves him ready sooner', () => {
      const sure = cfgWith({}, { moves: { moves: { juke: { minChance: 1, maxChance: 1, window: { fromMs: 0, toMs: 9e6, slackMs: 0 } } } } } as DeepPartial<GameConfig>);
      const wait = (star?: Stone['star']) => {
        // Far enough off for the hop to be done when they meet.
        const s = startMove(carry(sure, { d8: at(26, 54) }, { star }), 'juke', 1, sure);
        expect(s.moves!.active!.outcome).toBe('beat');
        return s.moves!.cooldownUntilMs - s.timeMs;
      };
      expect(wait('shifty')).toBeLessThan(wait());
    });

    it('hammer: beaten by a move, a missed tackle or a missed dive, he is out of it longer', () => {
      const beat = cfgWith({}, { moves: { moves: { juke: { minChance: 1, maxChance: 1, window: { fromMs: 0, toMs: 9e6, slackMs: 0 } } } } } as DeepPartial<GameConfig>);
      const miss = cfgWith({}, { yac: { tackle: { chancePerTick: 0, minChance: 0, maxChance: 0 } }, defender: { dive: { minChance: 0, maxChance: 0 } } } as DeepPartial<GameConfig>);
      const out = (s: PlayState) => disk(s, 'd8').stunUntilMs! - s.timeMs;
      const jukes = (star?: Stone['star']) => out(startMove(carry(beat, { d8: at(26, 52, { star }) }), 'juke', 1, beat));
      const misses = (star?: Stone['star']) => out(step(carry(miss, { d8: at(26, 51, { star }) }), [], miss));
      const dives = (star?: Stone['star']) => out(step(step(carry(miss, { d8: at(26, 51.5, { star }) }), [{ type: 'controlDefender', defenderId: 'd8' }, { type: 'defAction' }], miss), [], miss));
      for (const f of [jukes, misses, dives]) expect(f('hammer')).toBeGreaterThan(f() * 1.3);
    });

    it('the ball in the air: sure hands and a hawk change who comes down with it', () => {
      const from = { x: 26, y: 15 }, target = { x: 26, y: 45 };
      const count = (men: Record<string, Partial<Stone>>, want: string): number => {
        let n = 0;
        for (let i = 0; i < 400; i++) {
          const s: PlayState = { ...carry(ON, men, at(2, 90)), rng: i * 7919 + 13, ball: { status: 'inFlight', from, to: target, targetId: 'o1', style: ON.qb.defaultThrowStyle, lateral: null, launchMs: 0, arriveMs: 1500 } };
          if (resolveContest(s, target, ON, null, { from, style: ON.qb.defaultThrowStyle }).kind === want) n++;
        }
        return n;
      };
      const wr = (star?: Stone['star']) => at(26, 45, { star }), db = (star?: Stone['star']) => at(26.3, 45.6, { star });
      expect(count({ o1: wr('possession'), d8: db() }, 'receiverWins')).toBeGreaterThan(count({ o1: wr(), d8: db() }, 'receiverWins') + 20);
      expect(count({ o1: wr(), d8: db('ballHawk') }, 'defenderWins')).toBeGreaterThan(count({ o1: wr(), d8: db() }, 'defenderWins') * 1.5);
      // A lateral is a toss: nobody's style changes it.
      const toss: PlayState = { ...carry(ON, { o1: wr('possession'), d8: db('ballHawk') }, at(2, 90)), ball: { status: 'inFlight', from, to: target, targetId: 'o1', style: ON.qb.defaultThrowStyle, lateral: { kind: 'catch', lane: null, catchMs: 0, catchYards: 0, targetId: 'o1', odds: null, fromId: 'o2' }, launchMs: 0, arriveMs: 1500 } };
      const both = contestantsAt(toss, target, ON, null);
      expect(starContest(both, toss, from, target, ON)).toEqual(both);
      // His hands alone, with no read: every ball he wins is a pick.
      const sure = cfgWith({ ballHawk: { bonus: 0, interceptChance: 1 } });
      const picks = (star?: Stone['star']) => {
        let n = 0;
        for (let i = 0; i < 400; i++) {
          const s: PlayState = { ...carry(sure, { o1: wr(), d8: db(star) }, at(2, 90)), rng: i * 7919 + 13, ball: { status: 'inFlight', from, to: target, targetId: 'o1', style: sure.qb.defaultThrowStyle, lateral: null, launchMs: 0, arriveMs: 1500 } };
          if (resolveContest(s, target, sure, null, { from, style: sure.qb.defaultThrowStyle }).kind === 'defenderWins') n++;
        }
        return n;
      };
      expect(picks('ballHawk')).toBeGreaterThan(picks() * 2);
      // His read alone, with the pick chance level.
      const flat = cfgWith({ ballHawk: { interceptChance: 0 } });
      const men = (star?: Stone['star']) => { const s: PlayState = { ...carry(flat, { o1: wr(), d8: db(star) }, at(2, 90)), ball: { status: 'inFlight', from, to: target, targetId: 'o1', style: flat.qb.defaultThrowStyle, lateral: null, launchMs: 0, arriveMs: 1500 } }; return starContest(contestantsAt(s, target, flat, null), s, from, target, flat).find((m) => m.id === 'd8')!.bonus!; };
      expect(men('ballHawk') - men()).toBeCloseTo(flat.next.st.ballHawk.bonus, 9);
    });

    /** A snap held in the pocket (nobody throws), the closer at d0 with one blocker or as he comes. */
    const rush = (cfg: ResolvedConfig, seed: number, star: boolean, run = false) => {
      let s = step(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), run ? [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }] : [{ type: 'snap' }], cfg);
      s = { ...s, disks: s.disks.map((d) => (star && d.id === 'd0' ? { ...d, star: 'closer' as const } : d)) };
      // `driven`: how fast he is moved the way the block drives him, on average, over the ticks he is in a block.
      let sheds = 0, fastest = 0, held = 0, along = 0;
      for (let i = 0; i < 90 && s.phase === 'live'; i++) {
        s = step(s, [], cfg);
        const drive = s.line?.engagements.find((e) => e.rusherId === 'd0')?.drive, v0 = disk(s, 'd0').vel;
        if (drive) { held++; along += v0.x * drive.x + v0.y * drive.y; }
        if (s.events.some((e) => e.type === 'shed' && e.rusherId === 'd0')) { sheds++; const v = disk(s, 'd0').vel; fastest = Math.max(fastest, Math.hypot(v.x, v.y)); }
      }
      return { sheds, fastest, driven: held ? along / held : 0 };
    };
    // His own numbers here, strong enough to see in 40 snaps: this checks the rule, not its tuning.
    const HOLD = cfgWith({ closer: { shedFactor: 3, burst: 1.5, hurryError: 2 } }, { qb: { policy: 'player' }, line: { sack: { chancePerTick: 0 } } } as DeepPartial<GameConfig>);
    it('closer: off his block more often and faster on a pass, driven further on a run', () => {
      const sum = (f: (seed: number) => number) => Array.from({ length: 40 }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0);
      expect(sum((i) => rush(HOLD, i, true).sheds)).toBeGreaterThan(sum((i) => rush(HOLD, i, false).sheds) * 1.3);
      const quick = (star: boolean) => Math.max(...Array.from({ length: 40 }, (_, i) => rush(HOLD, i + 1, star).fastest));
      expect(quick(true)).toBeGreaterThan(quick(false) + 1);
      expect(sum((i) => rush(ON, i, true, true).driven)).toBeGreaterThan(sum((i) => rush(ON, i, false, true).driven));
    });

    it('closer: a pass with him free and close misses wider', () => {
      const base = step(play(HOLD, { ...SETUP, yardsToGoal: 70 }), [{ type: 'snap' }], HOLD), qb = base.disks.find((d) => d.role === 'QB')!;
      const aim = { x: qb.pos.x, y: qb.pos.y + 20 };
      const off = (star?: Stone['star']) => {
        const s = { ...base, line: null, disks: base.disks.map((d) => (d.id === 'd0' ? { ...d, pos: { x: qb.pos.x + 4, y: qb.pos.y }, star } : d)) };
        const b = launch(s, 'o1', aim, 1000, HOLD).ball;
        if (b.status !== 'inFlight') throw new Error('not thrown');
        return Math.hypot(b.to.x - aim.x, b.to.y - aim.y);
      };
      expect(off('closer')).toBeCloseTo(off() * HOLD.next.st.closer.hurryError, 6);
    });
  });
});
