import { describe, expect, it } from 'vitest';
import {
  aiReach, canMove, goalLineY, lineInReach, moveFumbleFactor, reachArm, reachReady, separate, skinnyBody, step, trafficFactor,
  type DeepPartial, type GameConfig, type MoveKind, type PlayState, type PlayerInput, type ResolvedConfig, type Stone,
} from '../../src';
import { SETUP, disk, feed, fullConfig, play } from '../helpers';

const CARRIER = 'o5', TACKLER = 'd8';
const quiet = { glance: 0, glanceBehind: 0, minChance: 0, maxChance: 0, afterMove: { truck: 0, stiffArm: 0 } };
const cfgWith = (over: DeepPartial<GameConfig['next']['bc']> = {}, enabled = true, control: 'player' | 'auto' = 'player', rest: DeepPartial<GameConfig> = {}): ResolvedConfig =>
  fullConfig({ next: { bc: { enabled, stumble: quiet, ...over } }, yac: { carrier: { control }, ...(rest.yac ?? {}) }, moves: rest.moves ?? {} } as DeepPartial<GameConfig>);

/** The back `short` yards from the goal line (or `y`), running upfield; tacklers where `at` puts them from him, the rest out of it. */
function open(cfg: ResolvedConfig, short: number, at: Record<string, { dx?: number; dy: number; vy?: number }> = {}, o: { x?: number; losY?: number; down?: number; body?: Stone['body']; vx?: number } = {}): PlayState {
  let s = feed(play(cfg, { ...SETUP, seed: 3, yardsToGoal: 20, distance: 10 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const y = goalLineY(cfg.sport) - short, x = o.x ?? 26;
  return {
    ...s, line: null, losY: o.losY ?? s.losY, situation: { ...s.situation, down: (o.down ?? 1) as PlayState['situation']['down'] },
    disks: s.disks.map((d): Stone => {
      const p = at[d.id];
      if (d.id === CARRIER) return { ...d, pos: { x, y }, vel: { x: o.vx ?? 0, y: 5 }, facing: Math.PI / 2, block: null, ...(o.body ? { body: o.body } : {}) };
      if (p) return { ...d, pos: { x: x + (p.dx ?? 0), y: y + p.dy }, vel: { x: 0, y: p.vy ?? 0 }, block: null, stunUntilMs: null };
      return { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: y - 25 }, vel: { x: 0, y: 0 }, path: null, block: null, stunUntilMs: d.side === 'defense' ? s.timeMs + 60000 : null };
    }),
  };
}
const press = (move: MoveKind): PlayerInput[] => [{ type: 'steer', x: 0, y: 1 }, { type: 'move', move }];
const finish = (s: PlayState, cfg: ResolvedConfig): PlayState => {
  for (let i = 0; i < 40 && s.phase === 'live'; i++) s = step(s, [], cfg);
  return s;
};

describe('reaching for the line (next gameplay, BC)', () => {
  it('only close to a line, only with the feature on; a truck press runs over a man square in front', () => {
    const cfg = cfgWith(), R = cfg.next.bc.reach;
    expect(lineInReach(open(cfg, R.rangeYds - 0.1), cfg)).toBe('goal');
    expect(lineInReach(open(cfg, R.rangeYds + 0.5), cfg)).toBeNull();
    const off = cfgWith({}, false);
    expect(lineInReach(open(off, 1), off)).toBeNull();
    // The line to gain, 1 yd ahead of him.
    const sticks = open(cfg, 15, {}, { losY: goalLineY(cfg.sport) - 24 });
    expect(lineInReach(sticks, cfg)).toBe('sticks');
    const square = open(cfg, 2, { [TACKLER]: { dy: 2, vy: -3 } });
    expect(reachReady(square, 'hurdle', cfg)).toBe(true);
    expect(reachReady(square, 'truck', cfg)).toBe(false);
    expect(reachReady(open(cfg, 2), 'truck', cfg)).toBe(true);
    expect(reachReady(open(cfg, 2), 'juke', cfg)).toBe(false);
  });

  it('the ball scores before his body gets there, spotted on the line', () => {
    const cfg = cfgWith();
    let s = step(open(cfg, 1.6), press('hurdle'), cfg);
    expect(s.events.find((e) => e.type === 'reach')).toMatchObject({ carrierId: CARRIER, line: 'goal' });
    expect(canMove(s, cfg, 'juke')).toBe(false);
    expect(canMove(s, cfg)).toBe(false);
    s = finish(s, cfg);
    expect(s.result).toMatchObject({ reason: 'touchdown', outcome: 'touchdown' });
    expect(disk(s, CARRIER).pos.y).toBeLessThan(goalLineY(cfg.sport));
    expect(s.losY + s.result!.yards).toBeCloseTo(goalLineY(cfg.sport), 9);
  });

  it('short of it with nobody there he is down where the ball came down, and the play is over', () => {
    const cfg = cfgWith({ reach: { lungeYps: 0 } });
    const start = open(cfg, 15, {}, { losY: goalLineY(cfg.sport) - 24 });
    const slow = { ...start, disks: start.disks.map((d) => (d.id === CARRIER ? { ...d, pos: { ...d.pos, y: goalLineY(cfg.sport) - 16.4 }, vel: { x: 0, y: 0.5 } } : d)) };
    const s = finish(step(slow, press('hurdle'), cfg), cfg);
    expect(s.result).toMatchObject({ reason: 'whistle', tacklerId: null });
    expect(s.losY + s.result!.yards - disk(s, CARRIER).pos.y).toBeCloseTo(cfg.next.bc.reach.armYds, 9);
    expect(s.timeMs - slow.timeMs).toBeLessThanOrEqual(cfg.next.bc.reach.diveMs + 2 * cfg.sim.tickMs);
  });

  it('tackled in the air the spot is the ball, and it comes loose far more often', () => {
    const cfg = cfgWith({}, true, 'player', { yac: { tackle: { minChance: 1, maxChance: 1 }, tackleStyle: { enabled: false } } } as DeepPartial<GameConfig>);
    const at = { [TACKLER]: { dy: 1.2 } };
    const start = open(cfg, 15, at, { losY: goalLineY(cfg.sport) - 24 });
    const s = step(start, press('hurdle'), cfg), plain = step(start, [{ type: 'steer', x: 0, y: 1 }], cfg);
    expect(s.result?.reason).toBe('tackle');
    const ahead = (x: PlayState) => x.losY + x.result!.yards - disk(x, CARRIER).pos.y;
    expect(ahead(s) - ahead(plain)).toBeGreaterThan(cfg.next.bc.reach.armYds * 0.9);
    const air = step(open(cfg, 2.4), press('hurdle'), cfg);
    expect(air.phase).toBe('live');
    expect(moveFumbleFactor(air, CARRIER, cfg)).toBe(cfg.next.bc.reach.fumbleFactor);
  });

  it('at the pylon his body can be over the sideline while the ball scores', () => {
    const cfg = cfgWith(), edge = { x: 1.0, vx: -4 };
    const run = step(open(cfg, 1.8, {}, edge), [{ type: 'steer', x: -1, y: 1 }], cfg);
    const plain = finish(run, cfg), dove = finish(step(open(cfg, 1.8, {}, edge), press('hurdle'), cfg), cfg);
    expect(plain.result?.reason).toBe('outOfBounds');
    expect(dove.result?.reason).toBe('touchdown');
  });

  it('a taller man reaches further', () => {
    const cfg = cfgWith(), dive = (heightIn: number) => reachArm(step(open(cfg, 2.4, {}, { body: { heightIn, weightLb: 215 } }), press('hurdle'), cfg), CARRIER, cfg);
    expect(dive(78)).toBeGreaterThan(dive(68));
    expect(reachArm(open(cfg, 2.4), CARRIER, cfg)).toBe(0);
  });

  it('an engine-run back dives for the goal with a man about to hit him, and for the sticks only late in the downs', () => {
    const cfg = cfgWith({ reach: { aiChance: 1 } }, true, 'auto'), man = { [TACKLER]: { dy: 2.5, vy: -3 } };
    expect(aiReach(open(cfg, 1.5, man), cfg)).toBe(true);
    expect(aiReach(open(cfg, 1.5), cfg)).toBe(false);
    const sticks = (down: number) => aiReach(open(cfg, 15, man, { losY: goalLineY(cfg.sport) - 24, down }), cfg);
    expect([sticks(1), sticks(3)]).toEqual([false, true]);
    expect(aiReach(open(cfg, 1.5, man), cfgWith({ reach: { aiChance: 1 } }))).toBe(false);
    expect(step(open(cfg, 1.9, man), [], cfg).events.some((e) => e.type === 'reach')).toBe(true);
    // At the shipped chance some do and some don't.
    const real = cfgWith({}, true, 'auto'), dives = Array.from({ length: 80 }, (_, i) => aiReach({ ...open(real, 1.5, man), rng: 7919 * i + 1 }, real)).filter(Boolean).length;
    expect(dives).toBeGreaterThan(8);
    expect(dives).toBeLessThan(45);
  });
});

describe('getting skinny (next gameplay, BC)', () => {
  it('covering the ball he takes less room between bodies and the traffic slows him less', () => {
    const cfg = cfgWith(), off = cfgWith({}, false);
    const tight = (c: ResolvedConfig, moves: PlayerInput[]) => {
      const s = open(c, 15, { [TACKLER]: { dy: 40 } });
      return step(s, moves, c);
    };
    const covered = tight(cfg, press('protect')), plain = tight(cfg, []);
    expect(skinnyBody(covered, CARRIER, cfg)).toBe(cfg.next.bc.skinny.bodyShare);
    expect([skinnyBody(plain, CARRIER, cfg), skinnyBody(covered, TACKLER, cfg), skinnyBody(tight(off, press('protect')), CARRIER, off)]).toEqual([1, 1, 1]);
    // Two men 1.1 yd either side of him: squeezed apart by a full body, less by a skinny one.
    const between = (s: PlayState, c: ResolvedConfig) => {
      const at = disk(s, CARRIER).pos;
      const set = { ...s, disks: s.disks.map((d) => (d.id === 'd7' ? { ...d, pos: { x: at.x - 0.6, y: at.y } } : d.id === 'd6' ? { ...d, pos: { x: at.x + 0.6, y: at.y } } : d)) };
      const after = separate(set, c);
      return disk(after, 'd6').pos.x - disk(after, 'd7').pos.x;
    };
    expect(between(covered, cfg)).toBeLessThan(between(plain, cfg));
    const T = cfg.run.traffic, crowd = (s: PlayState): PlayState => ({ ...s, line: { engagements: [{ contact: disk(s, CARRIER).pos }] } as unknown as PlayState['line'] });
    expect(trafficFactor(crowd(plain), disk(plain, CARRIER), cfg)).toBe(T.speedFactor);
    expect(trafficFactor(crowd(covered), disk(covered, CARRIER), cfg)).toBeCloseTo(1 - (1 - T.speedFactor) * cfg.next.bc.skinny.trafficShare, 9);
  });
});
