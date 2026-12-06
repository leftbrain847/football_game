import { describe, expect, it } from 'vitest';
import {
  COVERAGE_TYPES,
  approachFactor,
  breakMargin,
  callOffense,
  heuristicQb,
  inReadWindow,
  isOpenRead,
  playDefOf,
  pressureOn,
  progressionLook,
  slotsOf,
  speedScale,
  step,
  trajectory,
  trenchTick,
  windowPad,
  type PlayState,
  type ResolvedConfig,
  type ThrowOption,
} from '../src';
import { disk, feed, fullConfig, gameConfig, idle, play } from './helpers';

/** A snapped 11-on-11 play, `ticks` into the live phase. */
function live(cfg: ResolvedConfig, playId: string, ticks = 1): PlayState {
  return idle(feed(play(cfg), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg), ticks, cfg);
}

const option = (receiverId: string, inRead: boolean, over: Partial<ThrowOption> = {}): ThrowOption => ({
  receiverId,
  target: { x: 0, y: 0 },
  flightMs: 500,
  openness: 0,
  epa: 0,
  pIntercept: 0,
  pOnTarget: 1,
  pCatch: 0.8,
  inRead,
  value: 0.3,
  ...over,
});

describe('the QB’s progression', () => {
  const cfg = fullConfig({ qb: { policy: 'pocketExpiry' } });

  it('reads the called play in its order (by where receivers line up), every other route after, backs last', () => {
    const s = live(cfg, 'smash');
    const slots = slotsOf(feed(play(cfg), [{ type: 'callPlay', playId: 'smash' }], cfg));
    const def = playDefOf(cfg, 'smash');
    expect(def?.type === 'pass' && def.reads).toBeTruthy();
    expect(s.qb.progression.map((id) => slots[id])).toEqual(def?.type === 'pass' ? def.reads : []);
    // Routes set by hand, no play: in the order they open, the back last.
    let hand = feed(play(cfg), [{ type: 'setRoute', diskId: 'o5', routeId: 'flat' }, { type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'setRoute', diskId: 'o2', routeId: 'slant' }, { type: 'snap' }], cfg);
    hand = step(hand, [], cfg);
    expect(hand.qb.progression).toEqual(['o2', 'o1', 'o5']);
    // Off: no progression.
    expect(live(fullConfig({ qb: { reads: { progression: { enabled: false } } } }), 'smash').qb.progression).toEqual([]);
  });

  it('stays on a read while it is open for `dwellMs`, waits up to `maxWaitMs` for one to open, then moves on; past the last, anyone', () => {
    const P = cfg.qb.reads.progression;
    const s: PlayState = { ...live(cfg, 'smash'), qb: { ...live(cfg, 'smash').qb, progression: ['a', 'b'], read: 0, readSinceMs: null } };
    const open = [option('a', true), option('b', true)];
    expect(progressionLook(s, open, 1000, cfg)).toMatchObject({ option: { receiverId: 'a' }, all: false, pos: { read: 0, readSinceMs: 1000 } });
    const onA = { ...s, qb: { ...s.qb, readSinceMs: 1000 } };
    expect(progressionLook(onA, open, 1000 + P.dwellMs - 50, cfg).option?.receiverId).toBe('a');
    expect(progressionLook(onA, open, 1000 + P.dwellMs, cfg)).toMatchObject({ option: { receiverId: 'b' }, pos: { read: 1 } });
    // A read that hasn't opened: he waits for it, then gives up on it.
    const shut = [option('a', false), option('b', true)];
    expect(progressionLook(onA, shut, 1000 + P.maxWaitMs - 50, cfg).option).toBeNull();
    expect(progressionLook(onA, shut, 1000 + P.maxWaitMs, cfg).option?.receiverId).toBe('b');
    const done = { ...s, qb: { ...s.qb, read: 2 } };
    expect(progressionLook(done, open, 3000, cfg).all).toBe(true);
  });

  it('throws on rhythm only to an open read (likely caught, not likely picked) or a shot worth taking', () => {
    const P = cfg.qb.reads.progression;
    expect(isOpenRead(option('a', true, { pCatch: P.minCatch, value: P.minValue }), cfg)).toBe(true);
    expect(isOpenRead(option('a', true, { pCatch: P.minCatch - 0.01, value: P.minValue }), cfg)).toBe(false);
    expect(isOpenRead(option('a', true, { pCatch: P.shotMinCatch, value: P.shotValue }), cfg)).toBe(true);
    expect(isOpenRead(option('a', true, { pIntercept: P.maxIntercept + 0.01 }), cfg)).toBe(false);
  });

  it('the auto QB only ever throws to the read he is on (unless pressured or forced)', () => {
    let checked = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const auto = fullConfig({ defense: { coverage: COVERAGE_TYPES[seed % COVERAGE_TYPES.length] } });
      let s = feed(play(auto, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: seed % 2 ? 'mesh' : 'slants' }, { type: 'snap' }], auto);
      while (s.phase === 'live' && s.ball.status === 'held') {
        const before = s;
        s = step(s, [], auto);
        const d = s.qb.decision;
        const calm = s.qb.pressuredSinceMs === null && s.timeMs - (s.snapTimeMs ?? 0) < auto.sim.pocketTimerMs;
        if (d?.type === 'throw' && calm && s.qb.read < s.qb.progression.length) {
          expect(d.targetId).toBe(s.qb.progression[s.qb.read]);
          expect(before.qb.read).toBeLessThanOrEqual(s.qb.read);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('a straight vertical is a read from `verticalOpenYds` past the LOS for `windowYds`', () => {
    const q = cfg.qb.reads;
    let s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], cfg);
    const seen: [number, boolean][] = [];
    for (let i = 0; i < 70 && s.phase === 'live'; i++) {
      s = step(s, [], cfg);
      const r = disk(s, 'o1');
      seen.push([r.pos.y - s.losY, inReadWindow(r, trajectory(r, cfg, s.losY, s.timeMs), cfg, s.losY)]);
    }
    for (const [depth, read] of seen) expect(read).toBe(depth >= q.verticalOpenYds && depth <= q.verticalOpenYds + q.windowYds);
    expect(seen.some(([, r]) => r)).toBe(true);
  });
});

describe('the QB’s eye for a window', () => {
  const cfg = fullConfig();
  const s = play(cfg);
  const cb = s.disks.find((d) => d.role === 'CB')!;
  const spot = { x: cb.pos.x, y: cb.pos.y + 10 };

  it('a defender already running at the spot gets there sooner than one standing (he carries his speed into the break)', () => {
    const still = breakMargin(cb, spot, 1.2, cfg, s.losY);
    const running = breakMargin({ ...cb, vel: { x: 0, y: 6 } }, spot, 1.2, cfg, s.losY);
    expect(running).toBeLessThan(still);
    // Running away, he's further off than standing.
    expect(breakMargin({ ...cb, vel: { x: 0, y: -6 } }, spot, 1.2, cfg, s.losY)).toBeGreaterThan(still);
  });

  it('wants more room the longer the ball hangs', () => {
    expect(windowPad(0, cfg)).toBe(cfg.qb.window.padYds);
    expect(windowPad(2, cfg)).toBeCloseTo(cfg.qb.window.padYds + 2 * cfg.qb.window.padYdsPerS);
  });
});

describe('pressure', () => {
  const cfg = fullConfig({ qb: { policy: 'pocketExpiry' } });
  const s = live(cfg, 'fourVerticals');
  const qb = disk(s, 'o0');
  const rusher = s.line!.rushers[0]!;
  const at = (st: PlayState, dist: number): PlayState => ({ ...st, disks: st.disks.map((d) => (d.id === rusher ? { ...d, pos: { x: qb.pos.x, y: qb.pos.y + dist } } : d)) });

  it('a free rusher within `radiusYds` is pressure; one still blocked only once he is within `engagedRadiusYds`', () => {
    const p = cfg.qb.pressure;
    const free: PlayState = { ...s, line: { ...s.line!, engagements: [] } };
    expect(pressureOn(at(free, p.radiusYds - 0.1), cfg)).toBe(true);
    expect(pressureOn(at(free, p.radiusYds + 0.5), cfg)).toBe(false);
    const blocked: PlayState = { ...free, line: { ...free.line!, engagements: [{ rusherId: rusher, blockerIds: ['o6'], contact: qb.pos, sinceMs: 0, drive: null }] } };
    expect(pressureOn(at(blocked, p.radiusYds - 0.1), cfg)).toBe(false);
    expect(pressureOn(at(blocked, p.engagedRadiusYds - 0.1), cfg)).toBe(true);
  });

  it('with nobody worth a throw he hangs on in the pocket for `holdMs`, then throws it away; out of the pocket, at once', () => {
    const none = fullConfig({ qb: { pressure: { minCatch: 2 } } });
    const ctx = (pressuredMs: number) => ({ elapsedMs: 1500, forced: false, pressured: true, pressuredMs });
    expect(heuristicQb.evaluate(s, none, ctx(0)).decision.type).toBe('hold');
    expect(heuristicQb.evaluate(s, none, ctx(none.qb.pressure.holdMs)).decision.type).toBe('throwaway');
    const outside = fullConfig({ qb: { pressure: { minCatch: 2, tackleBoxYds: 0.01 } } });
    const wide: PlayState = { ...s, disks: s.disks.map((d) => (d.id === 'o0' ? { ...d, pos: { x: s.spotX + 5, y: d.pos.y } } : d)) };
    expect(heuristicQb.evaluate(wide, outside, ctx(0)).decision.type).toBe('throwaway');
  });

  it('throwing it away takes his throwing motion: he can be sacked before it is gone', () => {
    const away = fullConfig({ qb: { pressure: { minCatch: 2, holdMs: 0, tackleBoxYds: null, feelPerTick: 1 } }, line: { sack: { chancePerTick: 0 } } });
    const st = at({ ...live(away, 'fourVerticals'), line: { ...s.line!, engagements: [] } }, away.qb.pressure.radiusYds - 0.5);
    const next = step(st, [], away);
    expect(next.qb.windup?.away).toBe(true);
    expect(next.phase).toBe('live');
    let end = next;
    while (end.phase === 'live') end = step(end, [], away);
    expect(end.result?.reason).toBe('throwaway');
  });
});

describe('the pass rush', () => {
  it('a rusher who sheds comes off the block already running at the passer', () => {
    const cfg = fullConfig({ qb: { policy: 'pocketExpiry' }, line: { shed: { basePerS: 1e6, burstYdsPerS: 5 } } });
    let s = live(cfg, 'fourVerticals');
    while (s.phase === 'live' && !s.events.some((e) => e.type === 'shed')) s = step(s, [], cfg);
    const shed = s.events.find((e) => e.type === 'shed');
    expect(shed).toBeDefined();
    const r = disk(s, (shed as { rusherId: string }).rusherId);
    const qb = disk(s, 'o0');
    expect(Math.hypot(r.vel.x, r.vel.y)).toBeGreaterThan(3);
    expect(r.vel.x * (qb.pos.x - r.pos.x) + r.vel.y * (qb.pos.y - r.pos.y)).toBeGreaterThan(0);
  });

  it('a rusher still blocked can sack the passer once the pocket has caved in on him, only if `engagedFactor` allows', () => {
    const base = { qb: { policy: 'pocketExpiry' }, line: { sack: { chancePerTick: 1, perTackling: 0, perElusiveness: 0 } } } as const;
    const s = live(fullConfig(base), 'fourVerticals');
    const qb = disk(s, 'o0');
    const rusher = s.line!.rushers[0]!;
    const caved: PlayState = {
      ...s,
      disks: s.disks.map((d) => (d.id === rusher ? { ...d, pos: { x: qb.pos.x, y: qb.pos.y + 2.5 } } : d)),
      line: { ...s.line!, engagements: [{ rusherId: rusher, blockerIds: ['o6'], contact: { x: qb.pos.x, y: qb.pos.y + 1.7 }, sinceMs: 0, drive: null }], assignments: {} },
    };
    expect(trenchTick(caved, fullConfig({ ...base, line: { ...base.line, sack: { ...base.line.sack, engagedFactor: 0 } } })).phase).toBe('live');
    expect(trenchTick(caved, fullConfig({ ...base, line: { ...base.line, sack: { ...base.line.sack, engagedFactor: 1, engagedReachYds: 1.6 } } })).result?.reason).toBe('sack');
  });
});

describe('the run game', () => {
  it('a run block can be beaten at the snap (penetration): the defender is free at once', () => {
    const always = fullConfig({ run: { penetration: { chance: 1, perPower: 0, minFactor: 1 } } });
    let s = feed(play(always), [{ type: 'callPlay', playId: 'insideZone' }, { type: 'snap' }], always);
    // Blocks start when the bodies meet (`body.collision`, about 0.35 s after the snap), so look half a second on.
    for (let i = 0; i < 10; i++) s = step(s, [], always);
    expect(s.line!.engagements).toHaveLength(0);
    expect(Object.keys(s.line!.freeUntil).length).toBeGreaterThan(0);
    const never = fullConfig({ run: { penetration: { chance: 0 } } });
    expect(idle(feed(play(never), [{ type: 'callPlay', playId: 'insideZone' }, { type: 'snap' }], never), 10, never).line!.engagements.length).toBeGreaterThan(0);
  });

  it('zone: each lineman goes to the blocker whose play-side gap he is in, and the play-side linebacker gets a climber', () => {
    const cfg = fullConfig();
    const s = live(cfg, 'outsideZone');
    const dir = s.call.type === 'run' ? s.call.dir : 1;
    const a = s.line!.assignments;
    const byId = new Map(s.disks.map((d) => [d.id, d]));
    for (const [b, d] of Object.entries(a)) {
      const def = d ? byId.get(d) : undefined;
      if (!def || def.role !== 'DL') continue;
      expect(Math.abs(def.pos.x - (byId.get(b)!.pos.x + cfg.run.zoneReachYds * dir))).toBeLessThan(4);
    }
    const lbs = s.disks.filter((d) => d.role === 'LB').sort((p, q) => (q.pos.x - p.pos.x) * dir);
    expect(Object.values(a)).toContain(lbs[0]!.id);
  });

  it('the secondary plays pass until `secondaryReadMs`, then comes up on the run', () => {
    const at = (ms: number) => {
      const cfg = fullConfig({ run: { secondaryReadMs: ms } });
      let s = feed(play(cfg), [{ type: 'callPlay', playId: 'insideZone' }, { type: 'snap' }], cfg);
      while (s.phase === 'live' && s.timeMs - (s.snapTimeMs ?? 0) < 900) s = step(s, [], cfg);
      return s.disks.filter((d) => d.role === 'S').reduce((sum, d) => sum + d.vel.y, 0);
    };
    // Reading run at once, the safeties are coming downhill by then; reading late, they're still dropping or holding.
    expect(at(0)).toBeLessThan(at(5000));
  });

  it('a tackler chasing from behind gets only an arm on him; head on or from the side, a full try', () => {
    const cfg = fullConfig();
    const s = play(cfg);
    const back = { ...disk(s, 'o5'), pos: { x: 20, y: 50 }, vel: { x: 0, y: 8 } };
    const d = disk(s, 'd4');
    expect(approachFactor({ ...d, pos: { x: 20, y: 51 } }, back, cfg)).toBe(1);
    expect(approachFactor({ ...d, pos: { x: 21, y: 50 } }, back, cfg)).toBeCloseTo(1);
    expect(approachFactor({ ...d, pos: { x: 20, y: 49 } }, back, cfg)).toBeCloseTo(cfg.yac.tackle.fromBehindFactor);
  });

  it('a back on a designed run carries it at `runSpeedFactor`; a receiver after the catch at `speedFactor`', () => {
    const cfg = fullConfig();
    const back = disk(play(cfg), 'o5');
    const carry = { kind: 'run' as const, lane: null, carrierId: back.id, catchMs: 0, catchYards: 0, targetId: back.id, odds: null, bestY: 0, bestMs: 0 };
    expect(speedScale(back, 0, cfg, carry)).toBe(cfg.yac.carrier.runSpeedFactor);
    expect(speedScale(back, 0, cfg, { ...carry, kind: 'catch' })).toBe(cfg.yac.carrier.speedFactor);
  });
});

describe('the offensive coordinator', () => {
  it('leans on deep shots in long yardage and the quick game in short yardage (`depthWeights`)', () => {
    const only = (band: 'short' | 'long', depth: 'short' | 'deep') =>
      fullConfig({ offenseCaller: { runChance: { short: 0, medium: 0, long: 0 }, depthWeights: { [band]: { short: depth === 'short' ? 1 : 0, medium: 0, deep: depth === 'deep' ? 1 : 0 } } } });
    for (let seed = 1; seed <= 20; seed++) {
      const deep = only('long', 'deep');
      const id = callOffense({ down: 3, distance: 15, yardsToGoal: 60 }, deep, seed);
      expect(deep.plays.entries.find((p) => p.id === id)).toMatchObject({ type: 'pass', depth: 'deep' });
      const quick = only('short', 'short');
      const q = callOffense({ down: 3, distance: 1, yardsToGoal: 60 }, quick, seed);
      expect(quick.plays.entries.find((p) => p.id === q)).toMatchObject({ type: 'pass', depth: 'short' });
    }
  });
});
