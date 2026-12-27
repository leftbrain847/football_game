import { describe, expect, it } from 'vitest';
import {
  aiReach, canMove, goalLineY, lineInReach, moveFumbleFactor, reachArm, reachReady, reachTick, startStumble, separate, skinnyBody, step,
  type DeepPartial, type GameConfig, type MoveKind, type PlayState, type PlayerInput, type ResolvedConfig, type Stone,
} from '../../src';
import { SETUP, disk, feed, fullConfig, play } from '../helpers';
import { beforeEv } from '../before_ev';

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
    ...s, line: null, losY: o.losY ?? s.losY, situation: { ...s.situation, down: (o.down ?? 3) as PlayState['situation']['down'] },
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

  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('tackled in the air the spot is the ball, and it comes loose far more often', () => beforeEv(() => {
    const cfg = cfgWith({}, true, 'player', { yac: { tackle: { minChance: 1, maxChance: 1 }, tackleStyle: { enabled: false } } } as DeepPartial<GameConfig>);
    const at = { [TACKLER]: { dy: 1.2 } };
    const start = open(cfg, 15, at, { losY: goalLineY(cfg.sport) - 24, down: 3 });
    const s = step(start, press('hurdle'), cfg), plain = step(start, [{ type: 'steer', x: 0, y: 1 }], cfg);
    expect(s.result?.reason).toBe('tackle');
    const ahead = (x: PlayState) => x.losY + x.result!.yards - disk(x, CARRIER).pos.y;
    // The further of the ball and his fall, never both.
    expect(ahead(s)).toBeCloseTo(Math.max(cfg.next.bc.reach.armYds, ahead(s)), 9);
    expect(ahead(s)).toBeGreaterThan(ahead(plain));
    expect(ahead(s)).toBeLessThan(ahead(plain) + cfg.next.bc.reach.armYds);
    const air = step(open(cfg, 2.4), press('hurdle'), cfg);
    expect(air.phase).toBe('live');
    expect(moveFumbleFactor(air, CARRIER, cfg)).toBe(cfg.next.bc.reach.fumbleFactor);
  }));

  it('at the pylon his body can be over the sideline while the ball scores', () => {
    const cfg = cfgWith(), edge = { x: 1.0, vx: -4 };
    const run = step(open(cfg, 1.8, {}, edge), [{ type: 'steer', x: -1, y: 1 }], cfg);
    // His body is over the line in the air: still alive until he lands.
    const wide = step(open(cfg, 2.4, {}, { x: 0.5, vx: -4 }), press('hurdle'), cfg);
    expect(wide.phase).toBe('live');
    expect(step(open(cfg, 2.4, {}, { x: 0.5, vx: -4 }), [{ type: 'steer', x: -1, y: 0.2 }], cfg).result?.reason).toBe('outOfBounds');
    const plain = finish(run, cfg), dove = finish(step(open(cfg, 1.8, {}, edge), press('hurdle'), cfg), cfg);
    expect(plain.result?.reason).toBe('outOfBounds');
    expect(dove.result?.reason).toBe('touchdown');
  });

  it('covering the ball first does not make the dive safe', () => {
    const cfg = cfgWith();
    let s = step(open(cfg, 4), press('protect'), cfg);
    expect(moveFumbleFactor(s, CARRIER, cfg)).toBeLessThan(1);
    for (let i = 0; i < 6; i++) s = step(s, [{ type: 'steer', x: 0, y: 1 }], cfg);
    expect(s.moves?.active?.kind).toBe('protect');
    expect(moveFumbleFactor(step(s, press('hurdle'), cfg), CARRIER, cfg)).toBe(cfg.next.bc.reach.fumbleFactor);
  });

  it('goes the way he dove, whatever the stick says, always for the line, and at least as fast as the lunge', () => {
    const cfg = cfgWith(), R = cfg.next.bc.reach;
    const start = open(cfg, 15, {}, { losY: goalLineY(cfg.sport) - 24.4, vx: 6 });
    const across = { ...start, disks: start.disks.map((d) => (d.id === CARRIER ? { ...d, vel: { x: 3, y: 0 } } : d)) };
    let s = step(across, press('hurdle'), cfg);
    const v = disk(s, CARRIER).vel;
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(R.lungeYps, 6);
    expect(v.y / v.x).toBeCloseTo(R.minUpfield, 6);
    s = step(s, [{ type: 'steer', x: -1, y: 0 }], cfg);
    expect(disk(s, CARRIER).vel).toEqual(v);
  });

  it('a man on him as he lands has the tackle; one stunned, blocked or waiting does not', () => {
    const cfg = cfgWith({}, true, 'player', { yac: { tackle: { minChance: 0, maxChance: 0 } } } as DeepPartial<GameConfig>);
    const air = step(open(cfg, 15, {}, { losY: goalLineY(cfg.sport) - 24 }), press('hurdle'), cfg);
    const landed = (over: Partial<Stone>) => {
      const at = disk(air, CARRIER).pos;
      return reachTick({ ...air, timeMs: air.reach!.untilMs, disks: air.disks.map((d) => (d.id === TACKLER ? { ...d, pos: { x: at.x + 0.8, y: at.y }, stunUntilMs: null, block: null, ...over } : d)) }, cfg).result;
    };
    expect(landed({})).toMatchObject({ reason: 'tackle', tacklerId: TACKLER });
    for (const over of [{ stunUntilMs: 1e9 }, { dormant: true as const }, { block: { withId: 'o1', untilMs: 1e9 } }]) expect(landed(over)).toMatchObject({ reason: 'whistle', tacklerId: null });
  });

  it('the sticks only from third down: before that his moves stay his moves', () => {
    const cfg = cfgWith(), line = (down: number, short = 15) => lineInReach(open(cfg, short, {}, { losY: goalLineY(cfg.sport) - 24, down }), cfg);
    expect([line(1), line(2), line(3), line(4)]).toEqual([null, null, 'sticks', 'sticks']);
    expect(line(1, 2)).toBe('goal');
    const early = step(open(cfg, 15, { [TACKLER]: { dy: 2, vy: -3 } }, { losY: goalLineY(cfg.sport) - 24, down: 1 }), press('hurdle'), cfg);
    expect(early.reach).toBeUndefined();
    expect(early.events.some((e) => e.type === 'move' && e.move === 'hurdle')).toBe(true);
  });

  it('a juke\'s hop ends as he dives, a jog let go in the air is no hesitation, and landing over the sideline is out', () => {
    const cfg = cfgWith({ pace: { chance: 9, maxChance: 9, fullYps: 1e9 } }), at = { losY: goalLineY(cfg.sport) - 24, down: 3 };
    let s = step(open(cfg, 15.3, { [TACKLER]: { dx: 1.5, dy: 3 } }, at), press('juke'), cfg);
    expect(s.moves?.active?.hop).toBeDefined();
    const x = disk(s, CARRIER).pos.x;
    s = finish(step(s, press('hurdle'), cfg), cfg);
    expect(Math.abs(disk(s, CARRIER).pos.x - x)).toBeLessThan(0.3);
    let j = step(open(cfg, 15, { [TACKLER]: { dy: 6 } }, at), [{ type: 'pace', share: 0.6 }], cfg);
    j = step(step(step(step(j, [], cfg), [], cfg), press('hurdle'), cfg), [{ type: 'pace', share: 1 }], cfg);
    expect(j.reach).toBeDefined();
    expect(j.events.some((e) => e.type === 'hesitate')).toBe(false);
    const wide = finish(step(open(cfg, 15, {}, { ...at, x: 0.5, vx: -4 }), press('hurdle'), cfg), cfg);
    expect(wide.result?.reason).toBe('outOfBounds');
  });

  it('a ball tossed on the way ends the dive: the new man is free to run and move', () => {
    const cfg = cfgWith(), air = step(open(cfg, 15, {}, { losY: goalLineY(cfg.sport) - 24 }), press('hurdle'), cfg);
    const tossed = step({ ...air, yac: { ...air.yac!, carrierId: 'o1' }, ball: { status: 'held', carrierId: 'o1' } }, [], cfg);
    expect('reach' in tossed).toBe(false);
    expect(canMove(tossed, cfg, 'juke')).toBe(true);
    expect(disk(step(tossed, [], cfg), CARRIER).vel).not.toEqual(disk(air, CARRIER).vel);
  });

  it('not where there are no downs, not out of a slide, and nothing trips a man in the air', () => {
    const cfg = cfgWith(), lesson = cfgWith({ reach: { sticks: false } }), at = { losY: goalLineY(cfg.sport) - 24 };
    expect(lineInReach(open(lesson, 15, {}, at), lesson)).toBeNull();
    expect(lineInReach(open(lesson, 2), lesson)).toBe('goal');
    expect(lineInReach(step(open(cfg, 15, {}, at), press('slide'), cfg), cfg)).toBeNull();
    const air = step(open(cfg, 15, { [TACKLER]: { dx: 1, dy: 40 } }, at), press('hurdle'), cfg);
    expect(startStumble(air, TACKLER, 1, cfg)).toBe(air);
    // The goal line comes first when both are there.
    expect(lineInReach(open(cfg, 2, {}, { losY: goalLineY(cfg.sport) - 11 }), cfg)).toBe('goal');
    const stumbling = startStumble(open(cfg, 2, { [TACKLER]: { dx: 1, dy: 3 } }), TACKLER, 0.2, cfg);
    expect(step(stumbling, press('hurdle'), cfg).stumble).toBeUndefined();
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
  it('covering the ball he takes less room between bodies', () => {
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
  });
});
