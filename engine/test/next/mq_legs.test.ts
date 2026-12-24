import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, runPlay, step, type DeepPartial, type GameConfig, type PlayState } from '../../src';
import { escapeLane, fights, legsChance, legsTick, slideSafe } from '../../src/sim/next/mq_legs';

const PLAYS = ['fourVerticals', 'curlFlat', 'mesh', 'smash', 'drive', 'slants', 'stick', 'paBoot'];
const SHELLS = ['zone', 'cover3', 'man', 'cover1', 'quarters'] as const;
const cfgOf = (on: boolean, i = 0, over: DeepPartial<GameConfig> = {}) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { mq: { enabled: on } } }, over), defenseLayer({ packageId: 'nickel', coverage: SHELLS[i % 5]!, blitzers: i % 3 ? 0 : 1 }));
const PERSON: DeepPartial<GameConfig> = { qb: { policy: 'player' }, yac: { carrier: { control: 'player' } }, sim: { pocketTimerMs: 10000, maxPlayDurationMs: 10000 } };
const FAST = { speed: 90, elusiveness: 90 };
/** A pass, just snapped, with the passer's legs as given. */
function snapOf(cfg: ReturnType<typeof cfgOf>, seed: number, legs: Partial<typeof FAST> = {}, down = 1, distance = 10): PlayState {
  let s = createPlay(cfg, { seed, down, distance, yardsToGoal: 60 });
  s = { ...s, disks: s.disks.map((d) => (d.role === 'QB' ? { ...d, ratings: { ...d.ratings, ...legs } } : d)) };
  return step(s, [{ type: 'callPlay', playId: PLAYS[seed % 8]! }, { type: 'snap' }], cfg);
}
const qbOf = (s: PlayState) => s.disks.find((d) => d.role === 'QB')!;

describe("the quarterback's legs (next.mq)", () => {
  it('off means off: its numbers are never read', () => {
    const wild: DeepPartial<GameConfig> = { next: { mq: { enabled: false, escape: { afterMs: 0, takeMs: 0, takeReads: 0, speedShare: 3 }, runner: { safeAfterMs: 0, slideMs: 9000 } } } };
    for (let seed = 1; seed <= 25; seed++) {
      const go = (config: ReturnType<typeof cfgOf>) => runPlay({ config, setup: { seed, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: PLAYS[seed % 8]! } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
      const off = go(cfgOf(false, seed));
      expect(go(cfgOf(false, seed, wild))).toEqual(off);
      expect(off.mq).toBeUndefined();
    }
  });

  it('replays bit for bit while it is on', () => {
    const go = (seed: number) => { const cfg = cfgOf(true, seed); let s = snapOf(cfg, seed, FAST); while (s.phase === 'live') s = step(s, [], cfg); return JSON.stringify(s); };
    for (let seed = 1; seed <= 12; seed++) expect(go(seed)).toBe(go(seed));
  });

  it('a fast passer runs for yards; today his runs lose them', () => {
    const run = (on: boolean, legs: Partial<typeof FAST>) => {
      let runs = 0, yards = 0, escapes = 0;
      for (let seed = 1; seed <= 500; seed++) {
        const cfg = cfgOf(on, seed, { next: { ol: { enabled: true } } });
        let s = snapOf(cfg, seed, legs), ran = false;
        while (s.phase === 'live') { s = step(s, [], cfg); ran ||= s.events.some((e) => e.type === 'scramble'); }
        if (s.mq && s.mq.lane !== null) escapes++;
        if (ran) { runs++; yards += s.result && 'yards' in s.result ? (s.result.yards ?? 0) : 0; }
      }
      return { escapes, each: yards / Math.max(1, runs) };
    };
    const fast = run(true, FAST), slow = run(true, { speed: 20, elusiveness: 20 });
    const today = run(false, FAST);
    expect(today.each).toBeLessThan(0);
    expect(fast.each).toBeGreaterThan(0);
    expect(fast.each).toBeGreaterThan(today.each + 2);
    expect(fast.escapes).toBeGreaterThan(slow.escapes * 3);
  });

  it('he keeps his eyes up: some escapes end in a throw', () => {
    let thrown = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const cfg = cfgOf(true, seed);
      let s = snapOf(cfg, seed, FAST);
      while (s.phase === 'live' && s.ball.status === 'held' && !s.yac) s = step(s, [], cfg);
      if (s.mq && s.mq.lane !== null && s.ball.status === 'inFlight') { thrown++; expect(qbOf(s).pos.y).toBeLessThanOrEqual(s.losY); }
    }
    expect(thrown).toBeGreaterThan(5);
  });

  it('he slides before the hit, but not short of the sticks on fourth down or at the goal line', () => {
    let slides = 0;
    for (let seed = 1; seed <= 400; seed++) {
      for (const down of [1, 4]) {
        const cfg = cfgOf(true, seed, { next: { ol: { enabled: true } } });
        let s = snapOf(cfg, seed, FAST, down, 15);
        while (s.phase === 'live') {
          const before = s;
          s = step(s, [], cfg);
          if (!s.events.some((e) => e.type === 'move' && e.move === 'slide')) continue;
          slides++;
          expect(fights(before, qbOf(before), cfg)).toBe(false);
          if (down === 4) expect(qbOf(before).pos.y).toBeGreaterThan(before.losY + 14);
        }
      }
    }
    expect(slides).toBeGreaterThan(4);
    const cfg = cfgOf(true), s = snapOf(cfg, 1), at = (y: number) => ({ ...qbOf(s), pos: { x: s.spotX, y: s.losY + y } });
    expect(fights(s, at(3), cfg)).toBe(false);
    expect(fights(s, at(8), cfg)).toBe(true);
    expect(fights(s, at(12), cfg)).toBe(false);
    expect(fights(s, at(57), cfg)).toBe(true);
  });

  it('a person who slides in time is safe once he is down; a late one is not', () => {
    const cfg = cfgOf(true, 1, PERSON);
    const drop = (on: boolean) => {
      const c = cfgOf(on, 1, PERSON);
      let s = snapOf(c, 3);
      while (s.timeMs < 1500) s = step(s, [], c);
      s = step(s, [{ type: 'scramble' }], c);
      const qb = qbOf(s);
      // A free man right in front of him, and he slides.
      s = { ...s, disks: s.disks.map((d) => (d.id === 'd5' ? { ...d, pos: { x: qb.pos.x, y: qb.pos.y + 3.4 }, vel: { x: 0, y: -4 } } : d)) };
      s = step(s, [{ type: 'move', move: 'slide' }], c);
      let safe = false;
      while (s.phase === 'live') { if (on) safe ||= slideSafe(s, c); s = step(s, [], c); if (safe) expect(s.events.some((e) => e.type === 'tackle' || e.type === 'brokenTackle')).toBe(false); }
      return safe;
    };
    expect(drop(true)).toBe(true);
    let s = snapOf(cfg, 3);
    while (s.timeMs < 1500) s = step(s, [], cfg);
    s = step(step(s, [{ type: 'scramble' }], cfg), [{ type: 'move', move: 'slide' }], cfg);
    expect(slideSafe(s, cfg)).toBe(false);
  });

  it("a person's own dive misses a passer who is down in his slide, and he can't pitch out of it", () => {
    const cfg = cfgOf(true, 1, { defender: { dive: { minChance: 1, maxChance: 1 } } });
    const slid = (ms: number): PlayState => {
      let s = snapOf(cfg, 3);
      while (s.timeMs < 1500) s = step(s, [], cfg);
      const qb = qbOf(s);
      const far = (d: PlayState['disks'][number]) => (d.side === 'defense' ? { ...d, pos: { x: d.pos.x, y: qb.pos.y + 40 } } : d);
      s = { ...s, line: null, disks: s.disks.map(far), ball: { status: 'held', carrierId: qb.id }, yac: { kind: 'run', lane: null, carrierId: qb.id, catchMs: s.timeMs, catchYards: 0, targetId: qb.id, odds: null, bestY: qb.pos.y, bestMs: s.timeMs } };
      s = step(s, [{ type: 'move', move: 'slide' }], cfg);
      while (s.timeMs - s.moves!.active!.startMs < ms) s = step(s, [], cfg);
      const at = qbOf(s).pos;
      return { ...s, disks: s.disks.map((d) => (d.id === 'd5' ? { ...d, pos: { x: at.x, y: at.y + 1.2 }, stunUntilMs: null, block: null } : d.id === 'o1' ? { ...d, pos: { x: at.x + 3, y: at.y - 2 } } : d)), human: { id: 'd5', steer: { x: 0, y: 0 }, jump: null, moveReadyMs: 0 } };
    };
    const dive = (s: PlayState) => step(s, [{ type: 'defAction' }], cfg).events.find((e) => e.type === 'dive');
    expect(dive(slid(50))).toMatchObject({ made: true });
    expect(dive(slid(150))).toMatchObject({ made: false });
    const pitched = step({ ...slid(150), human: null }, [{ type: 'lateral', receiverId: 'o1' }], cfg);
    expect(pitched.events.some((e) => e.type === 'lateral')).toBe(false);
  });

  it('a lane that shuts with nobody on his heels makes him a passer again', () => {
    const cfg = cfgOf(true);
    let s = snapOf(cfg, 2, FAST);
    while (s.timeMs < 1500) s = step(s, [], cfg);
    const qb = qbOf(s), wall = (y: number) => s.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: 3 + 5 * Number(d.id.slice(1)), y: s.losY + y }, vel: { x: 0, y: 0 } } : d));
    const run: PlayState = { ...s, line: null, disks: wall(1), qb: { ...s.qb, windup: null, move: { x: 0, y: 1 } }, mq: { runs: true, lane: s.spotX, holdMs: null } };
    expect(escapeLane(run, qb, cfg)).toBeNull();
    const shut = legsTick(run, cfg);
    expect(shut.mq!.lane).toBeNull();
    expect(shut.qb.move).toEqual({ x: 0, y: 0 });
    // The same with a free man on his heels: he runs on.
    const chased = legsTick({ ...run, disks: run.disks.map((d) => (d.id === 'd0' ? { ...d, pos: { x: qb.pos.x + 1.5, y: qb.pos.y - 1 } } : d)) }, cfg);
    expect(chased.mq!.lane).toBe(s.spotX);
  });

  it('he sets his feet to throw', () => {
    let windups = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const cfg = cfgOf(true, seed);
      let s = snapOf(cfg, seed, FAST);
      while (s.phase === 'live' && s.ball.status === 'held' && !s.yac) {
        const before = s;
        s = step(s, [], cfg);
        if (before.qb.windup && s.qb.windup && s.mq && s.mq.lane !== null) { windups++; expect(s.qb.move).toEqual({ x: 0, y: 0 }); }
      }
    }
    expect(windups).toBeGreaterThan(0);
  });

  it("a person's passer never moves by himself, and steps up faster than he does today", () => {
    const depth = (on: boolean, push: boolean) => {
      const cfg = cfgOf(on, 1, PERSON);
      let s = snapOf(cfg, 5, FAST);
      while (s.timeMs < 1500) s = step(s, [], cfg);
      const from = qbOf(s).pos;
      if (push) s = step(s, [{ type: 'qbMove', x: 0, y: 1 }], cfg);
      while (s.timeMs < 2700) s = step(s, [], cfg);
      expect(s.mq).toBeUndefined();
      return qbOf(s).pos.y - from.y;
    };
    expect(depth(true, false)).toBe(depth(false, false));
    expect(depth(true, true)).toBeGreaterThan(depth(false, true) + 0.4);
  });

  it('a lane is shut by a blocked man standing in it', () => {
    const cfg = cfgOf(true);
    const s = snapOf(cfg, 1, FAST), qb = qbOf(s);
    const only = (men: PlayState['disks']): PlayState => ({ ...s, disks: [qb, ...men] });
    expect(escapeLane(only([]), qb, cfg)).toBe(s.spotX);
    const wall = s.disks.filter((d) => d.role === 'DL').slice(0, 1).map((d) => ({ ...d, pos: { x: s.spotX, y: qb.pos.y + 3 } }));
    const held: PlayState = { ...only(wall), line: { ...s.line!, engagements: [{ rusherId: wall[0]!.id, blockerIds: ['o8'], contact: wall[0]!.pos, sinceMs: 0 } as never] } };
    expect(escapeLane(held, qb, cfg)).not.toBe(s.spotX);
  });

  it('stays finite for the smallest and biggest bodies', () => {
    for (const body of [{ heightIn: 12, weightLb: 100 }, { heightIn: 156, weightLb: 1500 }]) {
      for (let seed = 1; seed <= 20; seed++) {
        const cfg = cfgOf(true, seed);
        let s = snapOf(cfg, seed, FAST);
        s = { ...s, disks: s.disks.map((d) => (d.role === 'QB' ? { ...d, body: { ...d.body, ...body } } : d)) } as PlayState;
        while (s.phase === 'live') s = step(s, [], cfg);
        expect(Number.isFinite(qbOf(s).pos.x) && Number.isFinite(qbOf(s).pos.y)).toBe(true);
      }
    }
    expect(legsChance({ ...qbOf(snapOf(cfgOf(true), 1)), ratings: { speed: 0, elusiveness: 0 } } as never, cfgOf(true))).toBeGreaterThan(0);
  });
});
