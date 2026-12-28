import { describe, expect, it } from 'vitest';
import { callDefense, defenseLayer, deepMerge, DEFAULT_GAME_CONFIG, engagedTackleFactor, fitPoint, resolveConfig, runPlay, trafficFactor, type DeepPartial, type GameConfig, type PlayState, type PlayerInput } from '../src';
import { SETUP, feed, fullConfig, idle, play } from './helpers';

const snapRun = (over: DeepPartial<GameConfig> = {}, runId = 'insideZone') => {
  const cfg = fullConfig(over);
  return { cfg, s: feed(play(cfg), [{ type: 'setRun', runId, dir: 1 }, { type: 'snap' }], cfg) };
};

/** Runs over a seed set, with the coordinator's defense, and a bot (or none) steering the carrier. */
function runs(over: DeepPartial<GameConfig>, n: number, bot?: (s: PlayState) => PlayerInput[]) {
  const ys: number[] = [];
  const tacklers: string[] = [];
  for (let seed = 1; seed <= n; seed++) {
    const call = callDefense({ down: 1, distance: 10, yardsToGoal: 70 } as never, DEFAULT_GAME_CONFIG, seed);
    const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, over), defenseLayer(call));
    const id = ['insideZone', 'outsideZone', 'power', 'counter'][seed % 4]!;
    const r = runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'setRun', runId: id, dir: seed % 2 ? 1 : -1 } }, { tick: 1, input: { type: 'snap' } }], inputsAt: bot, log: false });
    ys.push(r.state.result!.yards);
    tacklers.push(r.state.disks.find((d) => d.id === r.state.result!.tacklerId)?.role ?? '');
  }
  return { ypc: ys.reduce((a, b) => a + b, 0) / n, tacklers };
}

describe('run fits', () => {
  it('every box defender takes a gap at the snap, linemen first, one each until every gap is taken', () => {
    const { s } = snapRun();
    const fits = s.line!.fits!;
    const box = s.disks.filter((d) => d.side === 'defense' && (d.role === 'DL' || d.role === 'LB'));
    expect(Object.keys(fits).sort()).toEqual(box.map((d) => d.id).sort());
    const xs = Object.values(fits);
    expect(new Set(xs).size).toBe(xs.length);
  });

  it('off: no fits (the box goes straight for the ball)', () => {
    expect(snapRun({ run: { fit: { enabled: false } } }).s.line!.fits).toBeUndefined();
  });

  it('a lineman plays his gap before the ball declares and pursues once it does', () => {
    const { cfg, s } = snapRun();
    const dl = s.disks.find((d) => d.role === 'DL')!;
    const qb = s.disks.find((d) => d.role === 'QB')!;
    const p = fitPoint(dl, qb, s, cfg)!;
    expect(p.y).toBeLessThan(s.losY);
    expect(Math.abs(p.x - s.line!.fits![dl.id]!)).toBeLessThanOrEqual(cfg.run.fit.maxFlowYds);
    // The carrier past the line: the ball has declared.
    const past = { ...qb, pos: { x: qb.pos.x, y: s.losY + 3 } };
    const carried: PlayState = { ...s, yac: { kind: 'run', lane: null, carrierId: qb.id, catchMs: 0, catchYards: 0, targetId: qb.id, odds: null, bestY: 0, bestMs: 0 } };
    expect(fitPoint(dl, past, carried, cfg)).toBeNull();
  });

  it('the front slides with the ball, linebackers more than linemen; the widest man on the side it leaves stays home', () => {
    const { cfg, s } = snapRun();
    const qb = s.disks.find((d) => d.role === 'QB')!;
    const moved = { ...qb, pos: { x: s.spotX + 4, y: qb.pos.y } };
    const fits = s.line!.fits!;
    const slide = (id: string) => fitPoint(s.disks.find((d) => d.id === id)!, moved, s, cfg)!.x - fits[id]!;
    const dl = s.disks.filter((d) => d.role === 'DL').sort((a, b) => fits[a.id]! - fits[b.id]!);
    const lb = s.disks.find((d) => d.role === 'LB')!;
    expect(slide(lb.id)).toBeGreaterThan(slide(dl[1]!.id));
    const widestLeft = Object.entries(fits).sort((a, b) => a[1] - b[1])[0]![0];
    expect(slide(widestLeft)).toBe(0);
  });
});

describe('blocked defenders and traffic', () => {
  it('a defender held in a run block gets a smaller tackle try, larger when he wins the block; 0 turns it off', () => {
    // An even matchup: each man average for his place, or (`run.bodies`, their real weights) two men of one weight.
    const real = snapRun().cfg.run.bodies.enabled;
    const { cfg, s: snap } = snapRun();
    const s = real ? { ...snap, disks: snap.disks.map((d) => ({ ...d, body: { heightIn: 75, weightLb: 300 } })) } : snap;
    const dl = s.disks.find((d) => d.role === 'DL')!;
    const ol = s.disks.find((d) => d.role === 'OL')!;
    const e = { rusherId: dl.id, blockerIds: [ol.id], contact: dl.pos, sinceMs: 0, drive: { x: 0, y: 1 } };
    const even = engagedTackleFactor(dl, e, s.disks, cfg);
    expect(even).toBeCloseTo(cfg.run.engagedTackle.factor);
    const strong = { ...dl, ratings: { blockShedding: 95, strength: 95 } };
    expect(engagedTackleFactor(strong, e, s.disks.map((d) => (d.id === dl.id ? strong : d)), cfg)).toBeGreaterThan(even);
    expect(engagedTackleFactor(dl, e, s.disks, fullConfig({ run: { engagedTackle: { factor: 0 } } }))).toBe(0);
  });

  it('the carrier slows near a block (bodies in the way), nowhere else', () => {
    const { cfg, s } = snapRun();
    const back = s.disks.find((d) => d.role === 'RB')!;
    const yac = { kind: 'run' as const, lane: null, carrierId: back.id, catchMs: 0, catchYards: 0, targetId: back.id, odds: null, bestY: 0, bestMs: 0 };
    const near: PlayState = { ...s, yac, line: { ...s.line!, engagements: [{ rusherId: 'd0', blockerIds: ['o6'], contact: back.pos, sinceMs: 0, drive: null }] } };
    expect(trafficFactor(near, back, cfg)).toBe(cfg.run.traffic.speedFactor);
    const far: PlayState = { ...near, line: { ...near.line!, engagements: [{ rusherId: 'd0', blockerIds: ['o6'], contact: { x: back.pos.x + 10, y: back.pos.y }, sinceMs: 0, drive: null }] } };
    expect(trafficFactor(far, back, cfg)).toBe(1);
  });

  it('running straight through the pile is no longer free: a back who holds the dial upfield gains less than without blocked tackles', { timeout: 60_000 }, () => {
    const straight = (s: PlayState): PlayerInput[] => (s.yac ? [{ type: 'steer', x: 0, y: 1 }] : []);
    const player: DeepPartial<GameConfig> = { yac: { carrier: { control: 'player' } } };
    const now = runs(player, 120, straight);
    const free = runs(deepMerge(player, { run: { engagedTackle: { factor: 0 }, traffic: { speedFactor: 1 } } } as DeepPartial<GameConfig>), 120, straight);
    expect(now.ypc).toBeLessThan(free.ypc - 0.5);
  });

  it('deterministic: same seed, same run', () => {
    const cfg = fullConfig();
    const go = () => runPlay({ config: cfg, setup: { ...SETUP, seed: 7 }, inputs: [{ tick: 0, input: { type: 'setRun', runId: 'power', dir: 1 } }, { tick: 1, input: { type: 'snap' } }] }).log;
    expect(go()).toEqual(go());
    expect(idle).toBeDefined();
  });
});
