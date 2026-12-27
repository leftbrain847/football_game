// The whole file states its config (docs/decisions/switch_on_3.md): the engine before carriers chose by expected points and the move and tackle physics that came with it; its configs are built as the file loads. It holds the tuned values of that engine.
import './ev_off';
import { describe, expect, it } from 'vitest';
import {
  isReceiver,
  assignCoverage,
  reckon,
  contestOdds,
  defenderReach,
  diskParams,
  fallForward,
  inReadWindow,
  observedAt,
  resolveContest,
  rereadLane,
  step,
  tackleChance,
  throwOptions,
  trajectory,
  type Contestant,
  type PlayState,
  type ResolvedConfig,
} from '../src';
import { disk, feed, fullConfig, gameConfig, idle, play } from './helpers';

const c = (id: string, side: 'offense' | 'defense', dist: number, attr = 0.6): Contestant => ({ id, side, dist, closingSpeed: 0, contestAttribute: attr, catchRadiusYds: 4 });

/** The man defender's distance from `receiverId` after `ticks` live ticks of a route. */
function manGap(routeId: string, ticks: number, cfg: ResolvedConfig): number {
  let s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId }, { type: 'snap' }], cfg);
  s = idle(s, ticks, cfg);
  const man = Object.entries(s.defense.assignments ?? {}).find(([, a]) => a.type === 'man' && a.targetId === 'o1')?.[0];
  if (!man) throw new Error('nobody on o1');
  const r = disk(s, 'o1');
  const d = disk(s, man);
  return Math.hypot(r.pos.x - d.pos.x, r.pos.y - d.pos.y);
}

describe('coverage: reckoning and reaction', () => {
  const man = (delay: number) => fullConfig({ defense: { coverage: 'man', reactionDelayMs: delay }, qb: { policy: 'pocketExpiry' }, sim: { pocketTimerMs: 9000 } });

  it('a man defender runs with a receiver on a straight stem (he reckons him forward over his reaction delay)', () => {
    // Two seconds into a go route he is still on him.
    expect(manGap('go', 40, man(400))).toBeLessThan(4);
  });

  it('a cut is seen a reaction delay late: he reckons the receiver on along the line he last saw', () => {
    const cfg = fullConfig({ defense: { anticipationWeight: 0 } });
    const s = { ...play(cfg), timeMs: 1000 };
    const seen = { timeMs: 600, offense: [], ball: s.ball };
    // Seen 400 ms ago heading straight upfield at 10 yd/s: reckoned 4 yards on, whatever he has done since.
    expect(reckon({ id: 'o1', pos: { x: 10, y: 30 }, vel: { x: 0, y: 10 } }, seen, s, cfg)).toEqual({ x: 10, y: 34 });
  });

  it('a deep defender bails with a vertical: deeper over the top with a bigger bail', () => {
    const deep = (bail: number) => {
      const cfg = gameConfig({ defense: { coverage: 'zone', zone: { deepBailS: bail, deepRadiusYds: 30 } }, qb: { policy: 'pocketExpiry' }, sim: { pocketTimerMs: 9000 } });
      const s = idle(feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], cfg), 30, cfg);
      return Math.max(...s.disks.filter((d) => d.side === 'defense').map((d) => d.pos.y));
    };
    expect(deep(1)).toBeGreaterThan(deep(0));
  });

  it('cover 3: both outside corners and the middle safety play deep thirds', () => {
    const cfg = fullConfig({ defense: { coverage: 'cover3' } });
    const s = play(cfg);
    const a = assignCoverage(s, observedAt(s, 0), cfg, 'cover3');
    const deep = s.disks.filter((d) => a[d.id]?.type === 'zone' && (a[d.id] as { deep?: boolean }).deep);
    expect(deep.map((d) => d.role).sort()).toEqual(['CB', 'CB', 'S']);
    const xs = deep.map((d) => (a[d.id] as { landmark: { x: number } }).landmark.x).sort((p, q) => p - q);
    expect(xs[0]).toBeCloseTo(cfg.defense.zone.thirdsSidelineMarginYds);
  });

  it('cover 1: man everywhere but one free safety in the deep middle', () => {
    const cfg = fullConfig({ defense: { coverage: 'cover1' } });
    const s = play(cfg);
    const a = assignCoverage(s, observedAt(s, 0), cfg, 'cover1');
    const deep = s.disks.filter((d) => a[d.id]?.type === 'zone' && (a[d.id] as { deep?: boolean }).deep);
    expect(deep.map((d) => d.role)).toEqual(['S']);
    expect((a[deep[0]!.id] as { landmark: { x: number } }).landmark.x).toBeCloseTo(s.spotX);
    const men = s.disks.filter((d) => a[d.id]?.type === 'man');
    expect(men.length).toBe(s.disks.filter(isReceiver).length);
  });

  it('quarters: both outside corners and both safeties play deep quarters', () => {
    const cfg = fullConfig({ defense: { coverage: 'quarters' } });
    const s = play(cfg);
    const a = assignCoverage(s, observedAt(s, 0), cfg, 'quarters');
    const deep = s.disks.filter((d) => a[d.id]?.type === 'zone' && (a[d.id] as { deep?: boolean }).deep);
    expect(deep.map((d) => d.role).sort()).toEqual(['CB', 'CB', 'S', 'S']);
    expect(s.disks.some((d) => a[d.id]?.type === 'man')).toBe(false);
  });

  it('breaking on a ball takes time to get going: reach counts the acceleration', () => {
    const cfg = fullConfig();
    const s = play(cfg);
    const cb = s.disks.find((d) => d.role === 'CB')!;
    const p = diskParams(cfg, cb);
    const lag = p.maxSpeed / (2 * p.accel);
    const react = cfg.defense.ballBreak.underneathReactMs / 1000;
    expect(defenderReach(cb, react + lag, cfg, s.losY)).toBeCloseTo(0);
    expect(defenderReach(cb, react + lag + 0.5, cfg, s.losY)).toBeCloseTo(Math.min(cfg.defense.ballBreak.underneathRangeYds, p.maxSpeed * 0.5));
  });
});

describe('the catch: drops and breakups', () => {
  it('the ground plays: a lone receiver at the spot usually holds on, one at the edge of his reach often does not', () => {
    const cfg = fullConfig();
    const near = contestOdds([c('r', 'offense', 0, 0.7)], cfg);
    const far = contestOdds([c('r', 'offense', 4, 0.7)], cfg);
    expect(near.ground).toBeGreaterThan(0);
    expect(near.ground).toBeLessThan(0.2);
    expect(far.ground).toBeGreaterThan(0.5);
    // Without the ground, someone in reach always holds on.
    expect(contestOdds([c('r', 'offense', 3.5, 0.7)], fullConfig({ resolution: { groundScore: null } })).ground).toBe(0);
  });

  it('a defender who wins the ball mostly knocks it away; only `interceptChance` of his wins are picks', () => {
    const cfg = gameConfig({ resolution: { winner: 'contest', groundScore: 0, interceptChance: 0.25, temperature: 0.01, tipMargin: 0 } });
    let s = feed(play(cfg), [{ type: 'snap' }], cfg);
    const d = s.disks.find((x) => x.side === 'defense')!;
    s = { ...s, disks: s.disks.filter((x) => x.side === 'defense' ? x.id === d.id : x.role === 'QB') };
    const kinds: Record<string, number> = {};
    for (let rng = 1; rng <= 400; rng++) {
      const k = resolveContest({ ...s, rng }, d.pos, cfg, null).kind;
      kinds[k] = (kinds[k] ?? 0) + 1;
    }
    expect(kinds['defenderWins']).toBeGreaterThan(60);
    expect(kinds['defenderWins']).toBeLessThan(140);
    expect(kinds['tipped']).toBeGreaterThan(kinds['defenderWins']!);
  });
});

describe('the QB: reads, risk, release', () => {
  it('a route is a read from just before its first break until the receiver is `windowYds` past it', () => {
    const cfg = gameConfig({ qb: { policy: 'pocketExpiry', reads: { enabled: true, anticipationMs: 300, windowYds: 4 } }, sim: { pocketTimerMs: 9000 } });
    let s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'slant' }, { type: 'snap' }], cfg);
    const read = (st: PlayState) => inReadWindow(disk(st, 'o1'), trajectory(disk(st, 'o1'), cfg, st.losY, st.timeMs), cfg);
    expect(read(s)).toBe(false);
    let opened = false;
    let closed = false;
    for (let i = 0; i < 60; i++) {
      s = step(s, [], cfg);
      if (read(s)) opened = true;
      else if (opened) closed = true;
    }
    expect(opened).toBe(true);
    expect(closed).toBe(true);
  });

  it('risk aversion takes value off a boom-or-bust throw', () => {
    const s = idle(feed(play(gameConfig()), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], gameConfig()), 20, gameConfig({ qb: { policy: 'pocketExpiry' } }));
    const v = (risk: number) => throwOptions(s, gameConfig({ qb: { riskAversion: risk } })).find((o) => o.receiverId === 'o1')!.value;
    expect(v(1)).toBeLessThan(v(0));
  });

  it('the auto QB winds up: the ball leaves `releaseMs` after he decides, and he can be sacked before it does', () => {
    const cfg = gameConfig({ qb: { releaseMs: 300, throwThreshold: -99, patience: 0, reads: { enabled: false } } });
    let s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], cfg);
    while (!s.qb.windup && s.phase === 'live') s = step(s, [], cfg);
    const w = s.qb.windup!;
    // Decided on the tick that just ran (the clock has moved on one tick since).
    expect(w.releaseAtMs - (s.timeMs - cfg.sim.tickMs)).toBe(300);
    expect(s.ball.status).toBe('held');
    while (s.ball.status === 'held' && s.phase === 'live') s = step(s, [], cfg);
    expect(s.timeMs - cfg.sim.tickMs).toBe(w.releaseAtMs);
    expect(s.ball.status === 'inFlight' && s.ball.arriveMs === w.arriveMs).toBe(true);
  });
});

describe('after the catch and in the run game', () => {
  const cfg = fullConfig();
  const s = play(cfg);
  const tackler = disk(s, 'd4');
  const back = disk(s, 'o5');

  it('a carrier going upfield falls forward with his momentum', () => {
    const still = fallForward(tackler, back, cfg);
    expect(fallForward(tackler, { ...back, vel: { x: 0, y: 8 } }, cfg)).toBeCloseTo(still + 8 * cfg.yac.tackle.momentumS);
    expect(fallForward(tackler, { ...back, vel: { x: 0, y: -8 } }, cfg)).toBeCloseTo(still);
  });

  it('a defender caught in a block still gets a weaker try at a carrier going by', () => {
    expect(cfg.yac.tackle.blockedFactor).toBeGreaterThan(0);
    expect(cfg.yac.tackle.blockedFactor).toBeLessThan(1);
    expect(tackleChance(tackler, back, cfg) * cfg.yac.tackle.blockedFactor).toBeLessThan(tackleChance(tackler, back, cfg));
  });

  it('zone blocking: the line takes the line, and blockers left over climb to the linebackers, nearest first', () => {
    const run = fullConfig();
    const st = step(feed(play(run), [{ type: 'callPlay', playId: 'insideZone' }, { type: 'snap' }], run), [], run);
    const taken = Object.values(st.line!.assignments);
    for (const d of st.disks.filter((x) => x.side === 'defense' && (x.role === 'DL' || x.role === 'LB'))) expect(taken).toContain(d.id);
  });

  it('a draw: once the back has it the line run-blocks', () => {
    const run = fullConfig();
    let st = feed(play(run), [{ type: 'callPlay', playId: 'draw' }, { type: 'snap' }], run);
    expect(step(st, [], run).line?.mode).toBe('pass');
    while (!st.yac && st.phase === 'live') st = step(st, [], run);
    if (st.phase === 'live') expect(st.line?.mode).toBe('run');
  });

  it('before he is through the line the back cuts to a clearly better lane', () => {
    const run = fullConfig();
    let st = feed(play(run), [{ type: 'callPlay', playId: 'insideZone' }, { type: 'snap' }], run);
    while (!st.yac && st.phase === 'live') st = step(st, [], run);
    // Blocks start when the bodies meet (`body.collision`): read once the line has met (still behind it).
    while (st.phase === 'live' && (st.line?.engagements.length ?? 0) < 2 && st.disks.find((d) => d.id === st.yac!.carrierId)!.pos.y < st.losY - 2) st = step(st, [], run);
    const lane = st.yac!.lane!;
    // Drop a free defender right on his lane: he looks for another.
    const blocker = st.disks.find((d) => d.side === 'defense' && d.role === 'S')!;
    const crowded: PlayState = { ...st, disks: st.disks.map((d) => (d.id === blocker.id ? { ...d, pos: { x: lane.x, y: st.losY + 1 } } : d)) };
    expect(rereadLane(crowded, run).yac!.lane!.x).not.toBe(lane.x);
    // With a huge margin he stays put.
    expect(rereadLane(crowded, fullConfig({ run: { recutMarginYds: 999 } })).yac!.lane!.x).toBe(lane.x);
  });
});
