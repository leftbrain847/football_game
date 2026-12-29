import { describe, expect, it } from 'vitest';
import { createPlay, fieldLength, isReceiver, NEXT_ALL_ON, runPlay, step, trajectory, type DeepPartial, type GameConfig, type PlayState, type PlayerInput, type Stone, type Vec } from '../../src';
import { adjustRoutesTick, plasterBall, plasterOn } from '../../src/sim/next/mn_adjust';
import { disk, fullConfig } from '../helpers';

// This part alone: the lane's other parts have their own tests, and mn_together.test.ts plays them at once.
const ON: DeepPartial<GameConfig> = { next: { mn: { enabled: true, press: { enabled: false }, breaks: { enabled: false }, rubs: { enabled: false }, recover: { enabled: false } } } };
const COVERAGES = ['zone', 'cover3', 'man', 'quarters', 'tampa'] as const;
const PLAYS = ['mesh', 'drive', 'slants', 'paBoot', 'curlFlat', 'fourVerticals', 'counter'];
const setupOf = (i: number) => ({ seed: 900 + i * 7919, down: 1 + (i % 3), distance: 10, yardsToGoal: 12 + (i * 17) % 60, spotX: 20 + (i * 5) % 14 });
const inputsFor = (playId: string) => [{ tick: 0, input: { type: 'callPlay', playId } as PlayerInput }, { tick: 1, input: { type: 'snap' } as PlayerInput }];
/** A person's QB rolls out from `fromMs` after the snap. */
const roll = (dir: number, fromMs = 1300) => (s: PlayState): PlayerInput[] => (s.phase === 'live' && s.timeMs - s.snapTimeMs! >= fromMs ? [{ type: 'qbMove', x: dir, y: 0 }] : []);

/** A live pass with these men where they are put: `o1` on his way after his break, everyone else out of it. */
function scene(o: { pos: Vec; vel: Vec; end?: 'stop' | 'continue'; defenders: { pos: Vec; vel?: Vec }[]; ratings?: Stone['ratings'] }, over: DeepPartial<GameConfig> = {}) {
  const cfg = fullConfig({ ...ON, ...over, qb: { policy: 'player' } });
  let s = createPlay(cfg, { seed: 5, down: 1, distance: 10, yardsToGoal: 50 });
  s = step(s, [{ type: 'callPlay', playId: 'mesh' }], cfg);
  s = step(s, [{ type: 'snap' }], cfg);
  s = { ...s, timeMs: s.timeMs + 1500 };
  let k = 0;
  const end = o.end ?? 'continue';
  const disks = s.disks.map((d): Stone => {
    if (d.id === 'o1') {
      const settled = end === 'stop';
      const waypoints = [{ x: o.pos.x - o.vel.x, y: s.losY + o.pos.y, speed: 1, breakAtMs: null }, { x: settled ? o.pos.x : o.pos.x + 4 * o.vel.x, y: s.losY + o.pos.y, speed: 1, breakAtMs: null }];
      return { ...d, pos: { x: o.pos.x, y: s.losY + o.pos.y }, vel: o.vel, crossedLos: true, ratings: o.ratings ?? {}, path: { ...d.path!, waypoints, index: settled ? 2 : 1, end, adjust: { kind: 'read', atMs: 0 } } };
    }
    if (d.side === 'defense') {
      const at = o.defenders[k++];
      return at ? { ...d, pos: { x: at.pos.x, y: s.losY + at.pos.y }, vel: at.vel ?? { x: 0, y: 0 } } : { ...d, pos: { x: 26, y: s.losY + 45 }, vel: { x: 0, y: 0 } };
    }
    return isReceiver(d) ? { ...d, path: null } : d;
  });
  return { cfg, s: { ...s, disks } };
}
const pathOf = (s: PlayState, id = 'o1') => disk(s, id).path!;
const goalOf = (s: PlayState, id = 'o1') => pathOf(s, id).waypoints[pathOf(s, id).waypoints.length - 1]!;

describe('receivers who adjust: off means off', () => {
  it('seeded plays are the same tick for tick, and its numbers are never read', () => {
    const wild: DeepPartial<GameConfig> = { next: { mn: { enabled: false, adjust: { readMs: 0, man: { yds: 50 }, scramble: { lateMs: 0, reactMs: 0 }, sit: { minHoleYds: 0 } } } } };
    PLAYS.forEach((p, i) => {
      const cov = { defense: { coverage: COVERAGES[i % COVERAGES.length]! } };
      const run = (over: DeepPartial<GameConfig>) => runPlay({ config: fullConfig({ ...cov, ...over }), setup: setupOf(i), inputs: inputsFor(p) });
      const plain = run({});
      expect(run(wild).log.ticks).toEqual(plain.log.ticks);
      // His own sub-switch alone, with the lane's on: he plays as before.
      const none = run({ next: { mn: { enabled: false, adjust: { enabled: false } } } });
      expect(none.log.ticks).toEqual(plain.log.ticks);
      expect('scrambleDrill' in plain.state).toBe(false);
      expect(plain.state.disks.some((d) => d.path && 'adjust' in d.path)).toBe(false);
    });
  });
});

describe('man or zone, after his break', () => {
  it('bends a few degrees away from a man running with him, more with better route running', () => {
    // Crossing left at 9 yd/s with a man above him (upfield, trailing a step).
    const way = (above: number, routeRunning = 50) => {
      const { cfg, s } = scene({ pos: { x: 32, y: 8 }, vel: { x: -9, y: 0 }, ratings: { routeRunning }, defenders: [{ pos: { x: 33, y: 8 + above }, vel: { x: -8.5, y: 0 } }] });
      const t = adjustRoutesTick(s, cfg);
      expect(pathOf(t).adjust?.kind).toBe('away');
      const g = goalOf(t);
      return Math.atan2(g.y - disk(t, 'o1').pos.y, -(g.x - disk(t, 'o1').pos.x)) * (180 / Math.PI);
    };
    expect(way(1.5)).toBeLessThan(-3);
    expect(way(-1.5)).toBeGreaterThan(3);
    expect(way(-1.5)).toBeCloseTo(-way(1.5), 6);
    expect(way(-1.5, 95)).toBeGreaterThan(way(-1.5));
    expect(way(-1.5, 95)).toBeLessThan(15);
  });

  it('sits down in the hole between two zone men, short of the next one', () => {
    let { cfg, s } = scene({ pos: { x: 34, y: 7 }, vel: { x: -9, y: 0 }, defenders: [{ pos: { x: 37, y: 9 } }, { pos: { x: 25, y: 8 } }] });
    // Home side: he lined up right of the ball and crosses in.
    s = { ...s, disks: s.disks.map((d) => (d.id === 'o1' ? { ...d, home: { x: 45, y: d.home.y } } : d)) };
    const t = adjustRoutesTick(s, cfg);
    expect(pathOf(t).adjust?.kind).toBe('sit');
    expect(goalOf(t).x).toBeGreaterThan(27);
    expect(goalOf(t).x).toBeLessThan(33);
    // He stops there.
    const there = trajectory(disk(t, 'o1'), cfg, t.losY, t.timeMs).at(30);
    expect(Math.hypot(there.vel.x, there.vel.y)).toBeLessThan(0.1);
    // One coming with him instead: no sitting.
    const chased = { ...s, disks: s.disks.map((d) => (d.side === 'defense' && Math.abs(d.pos.x - 37) < 0.1 ? { ...d, vel: { x: -7, y: 0 }, pos: { x: 40, y: d.pos.y } } : d)) };
    expect(pathOf(adjustRoutesTick(chased, cfg)).adjust?.kind).toBe('read');
  });

  it('a settled man slides to the middle of the hole, unless someone is on him', () => {
    const at = (left: number) => scene({ pos: { x: 26, y: 8 }, vel: { x: 0, y: 0 }, end: 'stop', defenders: [{ pos: { x: 26 - left, y: 8 } }, { pos: { x: 35, y: 9 } }] });
    const a = at(4);
    const t = adjustRoutesTick(a.s, a.cfg);
    expect(goalOf(t).x).toBeCloseTo(28.5, 5);
    const b = at(1.5);
    expect(adjustRoutesTick(b.s, b.cfg)).toBe(b.s);
  });

  it('does nothing in the throwing motion, with the ball in the air, on a carry or on a run', () => {
    const { cfg, s } = scene({ pos: { x: 32, y: 8 }, vel: { x: -9, y: 0 }, defenders: [{ pos: { x: 33, y: 9.5 }, vel: { x: -8.5, y: 0 } }] });
    expect(adjustRoutesTick(s, cfg)).not.toBe(s);
    const winding: PlayState = { ...s, qb: { ...s.qb, windup: { targetId: 'o1', aim: { x: 20, y: 90 }, arriveMs: 9e3, releaseAtMs: 8e3 } } };
    expect(adjustRoutesTick(winding, cfg)).toBe(winding);
    const thrown = step(s, [{ type: 'throw', receiverId: 'o1' }], cfg);
    expect(thrown.ball.status).toBe('inFlight');
    expect(adjustRoutesTick(thrown, cfg)).toBe(thrown);
    const run: PlayState = { ...s, call: { type: 'run', runId: 'counter', dir: 1 } };
    expect(adjustRoutesTick(run, cfg)).toBe(run);
  });
});

describe('the scramble drill', () => {
  for (const mirror of [false, true]) {
    for (const dir of [1, -1] as const) {
      it(`rolling ${dir > 0 ? 'right' : 'left'}${mirror ? ', flipped' : ''}: they come his way, spread out, in bounds, and each path holds between looks`, () => {
        let drills = 0, toward = 0, looked = 0;
        PLAYS.slice(0, 6).forEach((p, i) => {
          const cfg = fullConfig({ ...ON, qb: { policy: 'player' }, formation: { mirror }, defense: { coverage: COVERAGES[i % COVERAGES.length]! } });
          const S = cfg.next.mn.adjust.scramble;
          let s = createPlay(cfg, { ...setupOf(i), yardsToGoal: i % 2 ? 6 : 45, spotX: i % 3 ? 23.5 : 29.8 });
          for (const { input } of inputsFor(p)) s = step(s, [input], cfg);
          const drive = roll(dir);
          while (s.phase === 'live' && !s.yac && s.timeMs < 4500) {
            const before = s;
            s = step(s, drive(s), cfg);
            if (s.phase !== 'live' || s.yac) break;
            const men = s.disks.filter((d) => d.path?.adjust?.kind === 'scramble');
            if (men.length) drills++;
            for (const d of men) {
              const g = goalOf(s, d.id), was = disk(before, d.id).path!;
              expect(g.x).toBeGreaterThanOrEqual(S.edgeYds);
              expect(g.x).toBeLessThanOrEqual(cfg.sport.field.widthYds - S.edgeYds);
              expect(g.y).toBeLessThanOrEqual(fieldLength(cfg.sport) - S.edgeYds);
              expect(g.y).toBeGreaterThan(s.losY);
              if (was.adjust?.kind !== 'scramble') {
                looked++;
                // Nobody is sent away from the side the passer is going to (a yard back in from the sideline at most).
                if (s.scrambleDrill!.dir * (g.x - d.pos.x) >= -S.edgeYds || Math.abs(g.x - disk(s, 'o0').pos.x) <= 2 * S.leadYds) toward++;
              } else if (was.adjust.atMs === (d.path!.adjust as { atMs: number }).atMs) expect(d.path!.waypoints).toBe(was.waypoints);
            }
          }
          // (Unless he was sacked before he got out.)
          if (s.scrambleDrill) expect(s.scrambleDrill.dir).toBe(dir);
          else expect(s.result?.kind).toBe('sack');
        });
        expect(drills).toBeGreaterThan(30);
        expect(toward).toBe(looked);
      });
    }
  }

  // On the engine as games are played, every feature on, and enough snaps that the share is not one snap's (J, 2026-12-28):
  // 2.3% of 1,982 pairs over 360 of them (240 here).
  it('ends two men in two spots, midfield', { timeout: 120_000 }, () => {
    let pairs = 0, tight = 0;
    for (let i = 0; i < 240; i++) {
      const cfg = fullConfig({ ...NEXT_ALL_ON, qb: { policy: 'player' } });
      let s = createPlay(cfg, { ...setupOf(i), yardsToGoal: 55 });
      for (const { input } of inputsFor(PLAYS[i % 6]!)) s = step(s, [input], cfg);
      while (s.phase === 'live' && !s.yac && !(s.scrambleDrill && s.timeMs >= s.scrambleDrill.sinceMs + 1000)) s = step(s, roll(i % 2 ? 1 : -1)(s), cfg);
      const men = s.disks.filter((d) => d.path?.adjust?.kind === 'scramble').map((d) => goalOf(s, d.id));
      men.forEach((a, j) => men.slice(j + 1).forEach((b) => { pairs++; if (Math.hypot(a.x - b.x, a.y - b.y) < 5) tight++; }));
    }
    expect(pairs).toBeGreaterThan(40);
    expect(tight / pairs).toBeLessThan(0.03);
  });

  it('an aware receiver sees it sooner', () => {
    const cfg = fullConfig({ ...ON, qb: { policy: 'player' } });
    const first = (awareness: number): number => {
      let s = createPlay(cfg, { ...setupOf(2), ratings: { o1: { awareness } } });
      for (const { input } of inputsFor('drive')) s = step(s, [input], cfg);
      while (s.phase === 'live' && disk(s, 'o1').path?.adjust?.kind !== 'scramble') s = step(s, roll(1)(s), cfg);
      return s.timeMs;
    };
    expect(first(95)).toBeLessThan(first(10));
  });
});

describe('on, a logged snap', () => {
  it('replays bit for bit from its setup, config and inputs, and uses no extra rolls', () => {
    PLAYS.slice(0, 6).forEach((p, i) => {
      const config = fullConfig({ ...ON, qb: { policy: 'player' }, defense: { coverage: COVERAGES[i % COVERAGES.length]! } });
      const a = runPlay({ config, setup: setupOf(i), inputs: inputsFor(p), inputsAt: (s) => (s.phase === 'live' && s.timeMs === 3500 ? [{ type: 'throw', receiverId: 'o2' }] : roll(1)(s)) });
      const sent = a.log.ticks.flatMap((t, tick) => t.inputs.map((input) => ({ tick, input })));
      const header = JSON.parse(JSON.stringify(a.log.header));
      const b = runPlay({ config: header.config, setup: header.setup, inputs: sent });
      expect(b.log.ticks).toEqual(a.log.ticks);
      const live = scene({ pos: { x: 32, y: 8 }, vel: { x: -9, y: 0 }, defenders: [{ pos: { x: 33, y: 9.5 }, vel: { x: -8.5, y: 0 } }] });
      expect(adjustRoutesTick(live.s, live.cfg).rng).toBe(live.s.rng);
    });
  });

  describe('the defense answers the drill', () => {
    /** Four verticals against Cover 2, the passer rolling right from 0.7 s, until `ms` after the snap. */
    const rolled = (ms: number, over: DeepPartial<GameConfig> = {}, seed = 3) => {
      const cfg = fullConfig({ ...ON, ...over, defense: { coverage: 'zone' }, qb: { policy: 'player' } });
      let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
      s = step(s, inputsFor('fourVerticals').map((x) => x.input), cfg);
      while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < ms) s = step(s, roll(1, 700)(s), cfg);
      return { s, cfg };
    };
    it('zone defenders each take a free man near them, only once the drill is on', () => {
      const before = rolled(1200);
      expect(before.s.scrambleDrill).toBeUndefined();
      expect(plasterOn(before.s, before.cfg)).toBeNull();
      // A snap where he still has it well after the drill began (on some he is sacked first).
      const { s, cfg } = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => rolled(3000, {}, seed)).find((x) => x.s.phase === 'live' && x.s.scrambleDrill && x.s.timeMs > x.s.scrambleDrill.sinceMs + 700 && x.s.ball.status === 'held')!;
      const plaster = plasterOn(s, cfg)!;
      expect(plaster.size).toBeGreaterThan(2);
      expect(new Set([...plaster.values()].map((r) => r.id)).size).toBe(plaster.size);
      for (const [id, r] of plaster) {
        expect(s.defense.assignments![id]!.type).toBe('zone');
        expect(Math.hypot(disk(s, id).pos.x - r.pos.x, disk(s, id).pos.y - r.pos.y)).toBeLessThanOrEqual(cfg.next.mn.adjust.plaster.rangeYds);
      }
      const off = fullConfig({ next: { mn: { enabled: true, adjust: { plaster: { enabled: false } } } } });
      expect(plasterOn(s, off)).toBeNull();
    });
    it('leaves a defender with a job from the coach, or a person steering him, where he is', () => {
      const { s, cfg } = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => rolled(3000, {}, seed)).find((x) => x.s.phase === 'live' && x.s.ball.status === 'held' && (plasterOn(x.s, x.cfg)?.size ?? 0) > 1)!;
      const id = [...plasterOn(s, cfg)!.keys()][0]!;
      const job = fullConfig({ ...ON, defense: { coverage: 'zone', duties: { [id]: { kind: 'cover', area: 'deepLeft' } } }, qb: { policy: 'player' } });
      expect(plasterOn(s, job)!.has(id)).toBe(false);
      expect(plasterOn({ ...s, human: { id, steer: { x: 1, y: 0 }, jump: null, moveReadyMs: 0 } }, cfg)!.has(id)).toBe(false);
      expect(plasterOn({ ...s, human: { id, steer: { x: 0, y: 0 }, jump: null, moveReadyMs: 0 } }, cfg)!.has(id)).toBe(true);
      // A thumb resting inside the dead zone steers nobody, and a job the rules drop (no such area) is no job.
      expect(plasterOn({ ...s, human: { id, steer: { x: cfg.defender.deadZone / 2, y: 0 }, jump: null, moveReadyMs: 0 } }, cfg)!.has(id)).toBe(true);
      const dropped = fullConfig({ ...ON, defense: { coverage: 'zone', duties: { [id]: { kind: 'cover', area: 'nowhere' } } }, qb: { policy: 'player' } });
      expect(plasterOn(s, dropped)!.has(id)).toBe(true);
    });
    it('goes to a ball thrown in the drill from further than his usual break, never to one thrown before it', () => {
      const { s, cfg } = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => rolled(2700, {}, seed)).find((x) => x.s.phase === 'live' && x.s.scrambleDrill)!;
      const d = s.disks.find((x) => s.defense.assignments![x.id]?.type === 'zone')!;
      const ball = (launchMs: number, dy: number): PlayState['ball'] => ({ status: 'inFlight', from: d.pos, to: { x: d.pos.x, y: d.pos.y + dy }, targetId: 'o3', style: 'normal' as never, lateral: null, launchMs, arriveMs: launchMs + 1500 });
      const since = s.scrambleDrill!.sinceMs;
      expect(plasterBall(d, ball(since + 50, 13), s, cfg)).not.toBeNull();
      expect(plasterBall(d, ball(since + 50, 16), s, cfg)).toBeNull();
      expect(plasterBall(d, ball(since - 50, 13), s, cfg)).toBeNull();
    });
    it('holding the ball and tapping a seam is no money play', () => {
      // Before the defense answered (and a deep man came back toward the passer) this gained 34 yards a snap; off, about 5.
      const mean = (id: string) => {
        let yards = 0;
        for (let seed = 1; seed <= 24; seed++) {
          const { s, cfg } = rolled(2700, {}, seed);
          let p = s.phase === 'live' ? step(s, [{ type: 'throw', receiverId: id }], cfg) : s;
          for (let i = 0; i < 400 && p.phase !== 'resolved'; i++) p = step(p, [], cfg);
          yards += p.result!.yards;
        }
        return yards / 24;
      };
      expect(Math.max(mean('o3'), mean('o4'))).toBeLessThan(17);
    });
  });
});
