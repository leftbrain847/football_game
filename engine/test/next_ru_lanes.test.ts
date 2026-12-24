/** Lanes that develop (`next.ru.lanes`, lane RU): the block turns its man by how he plays the run, and reading him beats running at the hole. */
import { describe, expect, it } from 'vitest';
import { distance, step, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig, type Stone } from '../src';
import { fightOf, laneBlock, laneDrive, laneRead, lanesOf, turnToward } from '../src/sim/next/ru_lanes';
import { SETUP, feed, fullConfig, play } from './helpers';

const ON: DeepPartial<GameConfig> = { next: { ru: { enabled: true } } };
const on = fullConfig(ON);
/** A person carrying. */
const mine = fullConfig({ ...ON, yac: { carrier: { control: 'player' } } });
const man = (s: PlayState, id: string): Stone => s.disks.find((d) => d.id === id)!;

function snapped(cfg: ResolvedConfig, runId: string, seed: number, dir: 1 | -1): PlayState {
  return feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), [{ type: 'setRun', runId, dir }, { type: 'snap' }], cfg);
}
const holeX = (s: PlayState, cfg: ResolvedConfig): number => {
  const call = s.call as { runId: string; dir: 1 | -1 };
  return s.spotX + cfg.run.plays.find((p) => p.id === call.runId)!.hole.x * call.dir;
};
/** The down lineman lined up nearest the hole. */
const atHole = (s: PlayState, cfg: ResolvedConfig): Stone => s.disks.filter((d) => d.role === 'DL').sort((a, b) => Math.abs(a.pos.x - holeX(s, cfg)) - Math.abs(b.pos.x - holeX(s, cfg)))[0]!;

describe('the block turns its man', () => {
  it('zone: a man who chases ends up toward the play side, a man who holds the other way, both ways', () => {
    for (const dir of [1, -1] as const) {
      const moved = { hold: 0, chase: 0 }, n = { hold: 0, chase: 0 };
      for (let seed = 1; seed <= 40; seed++) {
        let s = snapped(on, 'insideZone', seed, dir);
        const start = s;
        const fights: Record<string, 'hold' | 'chase'> = {};
        for (let k = 0; k < 22 && s.phase === 'live'; k++) {
          s = step(s, [], on);
          for (const e of s.line?.engagements ?? []) if (e.fight) fights[e.rusherId] = e.fight;
        }
        for (const id in fights) {
          moved[fights[id]!] += (man(s, id).pos.x - man(start, id).pos.x) * dir;
          n[fights[id]!]++;
        }
      }
      expect(n.chase).toBeGreaterThan(20);
      expect(n.hold).toBeGreaterThan(n.chase);
      expect(moved.chase / n.chase).toBeGreaterThan(0.4);
      expect(moved.hold / n.hold).toBeLessThan(-0.4);
    }
  });

  it('gap: the man outside the hole is kicked out and the man inside goes to the back side, unless they chase', () => {
    for (const dir of [1, -1] as const) {
      expect(laneDrive(1, 'hold', 'gap', dir, on).x * dir).toBeGreaterThan(0);
      expect(laneDrive(-1, 'hold', 'gap', dir, on).x * dir).toBeLessThan(0);
      expect(laneDrive(1, 'chase', 'gap', dir, on).x * dir).toBeLessThan(0);
      expect(laneDrive(-1, 'chase', 'gap', dir, on).x * dir).toBeGreaterThan(0);
    }
  });

  it('turns a little each tick, through upfield, and stays a unit line', () => {
    const want = { x: 0.85, y: Math.sqrt(1 - 0.85 * 0.85) };
    let u = { x: -0.9, y: Math.sqrt(1 - 0.81) };
    for (let k = 0; k < 40; k++) {
      const next = turnToward(u, want, 0.125);
      expect(distance(u, next)).toBeLessThan(0.2);
      expect(Math.hypot(next.x, next.y)).toBeCloseTo(1, 9);
      expect(next.y).toBeGreaterThan(0);
      u = next;
    }
    expect(u.x).toBeCloseTo(want.x, 9);
  });

  it('a man winning his block is turned and moved less, and one winning it well not at all', () => {
    const s = snapped(on, 'insideZone', 1, 1);
    const e = { rusherId: 'd1', blockerIds: ['o7'], contact: { x: 20, y: 30 }, sinceMs: s.timeMs, drive: { x: 0, y: 1 }, fight: 'chase' as const, holeSide: -1 as const };
    const def = on.run.plays.find((p) => p.id === 'insideZone')!;
    const at = (diff: number) => laneBlock(s, e, def, 1, diff, 0.6, false, 0.05, on);
    expect(at(-0.5)!.speed).toBeGreaterThan(at(0)!.speed);
    expect(at(0)!.speed).toBeGreaterThan(at(0.5)!.speed);
    expect(at(2)).toBeNull();
  });

  it('a less aware defender over-runs it more often', () => {
    const s = play(on), d = atHole(snapped(on, 'insideZone', 1, 1), on);
    const chases = (awareness: number): number => {
      let n = 0;
      for (let rng = 1; rng <= 400; rng++) if (fightOf({ ...man(s, d.id), ratings: { awareness } }, rng * 7919, 'zone', on) === 'chase') n++;
      return n / 400;
    };
    expect(chases(10)).toBeGreaterThan(chases(95) + 0.15);
  });
});

describe('the read', () => {
  it('open grass is better, a free man waiting past the lane worse; the scheme adds lanes to the play\'s own', () => {
    const s = snapped(on, 'insideZone', 1, 1);
    const me: Stone = { ...man(s, 'o5'), pos: { x: 20, y: s.losY - 3 } };
    const wall: Stone = { ...man(s, 'd1'), pos: { x: 20.5, y: s.losY }, vel: { x: 0, y: 0 } }, lb: Stone = { ...man(s, 'd4'), pos: { x: 16, y: s.losY + 3.5 }, vel: { x: 0, y: 0 } };
    const at = (disks: Stone[], x: number) => laneRead({ ...s, disks: [me, ...disks] }, me, x, () => false, on);
    expect(at([wall], 18)).toBeGreaterThan(at([wall], 20));
    expect(at([lb], 18)).toBeLessThan(at([], 18));
    expect(lanesOf({ reads: [0, 1.6], scheme: 'gap' }, on)).toEqual([0, 1.6, -3, 3]);
  });

  it('a person who reads the man at the hole (cut back when he chases) gains more than one who always hits the hole', { timeout: 60_000 }, () => {
    const yards = { hole: 0, read: 0 };
    let n = 0;
    for (const runId of ['insideZone', 'outsideZone', 'power', 'counter']) for (let seed = 1; seed <= 60; seed++) for (const how of ['hole', 'read'] as const) {
      const dir = seed % 2 ? 1 : -1;
      let s = snapped(mine, runId, seed, dir);
      const key = atHole(s, mine).id, hole = holeX(s, mine), from = man(s, key).pos.x;
      let x = hole;
      for (let k = 0; k < 400 && s.phase === 'live'; k++) {
        const me = s.yac && man(s, s.yac.carrierId);
        if (!me) { s = step(s, [], mine); continue; }
        // What he can see: that man already moving across toward the play side.
        if (how === 'read' && me.pos.y < s.losY - 1.5) x = (man(s, key).pos.x - from) * dir > 0.15 ? hole - 3 * dir : hole;
        const up = Math.max(1.5, s.losY + 1.5 - me.pos.y), dx = me.pos.y < s.losY + 2 ? x - me.pos.x : 0, len = Math.hypot(dx, up);
        s = step(s, [{ type: 'steer', x: dx / len, y: up / len }], mine);
      }
      yards[how] += Math.min(20, s.result?.yards ?? 0);
      if (how === 'read') n++;
    }
    expect(yards.read / n).toBeGreaterThan(yards.hole / n + 0.5);
  });
});
