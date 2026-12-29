/**
 * The run game by the men's real bodies (`run.bodies`, docs/decisions/run_blocking.md) and the arm that does not go
 * through a blocker (`moves.contact`, `screened` in sim/yac.ts). Mechanisms only, no counts. Off, nothing changes.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, diskParams, engagementDiff, resolveConfig, returnSetup, screened, step, tackleReach, type Body, type DeepPartial, type GameConfig, type PlayState, type Ratings, type ResolvedConfig, type Stone } from '../src';

/** The three switches off, whatever ships: each test turns on what it is about. */
const OFF = deepMerge(DEFAULT_GAME_CONFIG, { run: { bodies: { enabled: false } }, moves: { contact: { enabled: false }, ai: { ev: { enabled: false } } } } as DeepPartial<GameConfig>);
const configOf = (layer: DeepPartial<GameConfig> = {}): ResolvedConfig => resolveConfig(deepMerge(OFF, layer));
const BODIES: DeepPartial<GameConfig> = { run: { bodies: { enabled: true } } };
const CONTACT: DeepPartial<GameConfig> = { moves: { contact: { enabled: true } } };
const man = (id: string, role: Stone['role'], body?: Body, ratings: Partial<Ratings> = {}): Stone =>
  ({ id, side: id.startsWith('d') ? 'defense' : 'offense', role, pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, ratings, ...(body ? { body } : {}) }) as Stone;

describe('the run game by real bodies (run.bodies)', () => {
  it('ships on (2026-12-28)', () => {
    expect(DEFAULT_GAME_CONFIG.run.bodies.enabled).toBe(true);
  });

  it('a back has a skill player\'s legs: his top speed is read from the corner\'s, by his own speed rating; nobody else moves', () => {
    const off = configOf(), on = configOf(BODIES);
    for (const speed of [undefined, 30, 50, 90]) {
      const ratings = speed === undefined ? {} : { speed };
      const back = man('o5', 'RB', undefined, ratings), corner = man('d7', 'CB', undefined, ratings);
      expect(diskParams(off, back).maxSpeed).toBeLessThan(diskParams(off, corner).maxSpeed);
      expect(diskParams(on, back).maxSpeed).toBe(diskParams(on, corner).maxSpeed);
      // Everything but his top speed is his own.
      expect({ ...diskParams(on, back), maxSpeed: 0 }).toEqual({ ...diskParams(off, back), maxSpeed: 0 });
    }
    for (const role of ['QB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S'] as const) {
      const d = man(role === 'DL' || role === 'LB' || role === 'CB' || role === 'S' ? 'd1' : 'o1', role, undefined, { speed: 70 });
      expect(diskParams(on, d)).toEqual(diskParams(off, d));
    }
    // A faster back is still faster, a slower one slower.
    expect(diskParams(on, man('o5', 'RB', undefined, { speed: 90 })).maxSpeed).toBeGreaterThan(diskParams(on, man('o5', 'RB', undefined, { speed: 50 })).maxSpeed);
  });

  it('a speed set for one man by id still wins', () => {
    const on = configOf(deepMerge(BODIES, { disks: { overrides: { o5: { maxSpeed: 7 } } } }));
    expect(diskParams(on, man('o5', 'RB')).maxSpeed).toBe(7);
  });

  it('a run block is the two bodies against each other: an average guard outweighs an average linebacker', () => {
    const off = configOf(), on = configOf(BODIES);
    const B = on.body;
    const guard = man('o7', 'OL', B.neutral.OL), backer = man('d5', 'LB', B.neutral.LB), end = man('d1', 'DL', B.neutral.DL);
    // Off, each man is weighed against his own position: an even fight whoever they are.
    expect(engagementDiff(backer, [guard], off, 'run')).toBeCloseTo(0, 12);
    expect(engagementDiff(end, [guard], off, 'run')).toBeCloseTo(0, 12);
    // On, the pounds between them count at the engine's one weight for mass in a run block.
    expect(engagementDiff(backer, [guard], on, 'run')).toBeCloseTo((-B.block.run * (B.neutral.OL.weightLb - B.neutral.LB.weightLb)) / B.lbPerUnit, 12);
    expect(engagementDiff(end, [guard], on, 'run')).toBeCloseTo((-B.block.run * (B.neutral.OL.weightLb - B.neutral.DL.weightLb)) / B.lbPerUnit, 12);
    // A tight end on that end is the lighter man.
    expect(engagementDiff(end, [man('o3', 'TE', B.neutral.TE)], on, 'run')).toBeGreaterThan(0);
    // Men with no body weigh their position's average.
    expect(engagementDiff(man('d5', 'LB'), [man('o7', 'OL')], on, 'run')).toBeCloseTo(engagementDiff(backer, [guard], on, 'run'), 12);
  });

  it('a 340 lb guard on a 280 lb end shows, and more than it did', () => {
    const off = configOf(), on = configOf(BODIES);
    const big = man('o7', 'OL', { heightIn: 77, weightLb: 340 }), guard = man('o7', 'OL', { heightIn: 77, weightLb: 314 });
    const light = man('d1', 'DL', { heightIn: 76, weightLb: 280 }), heavy = man('d1', 'DL', { heightIn: 76, weightLb: 320 });
    expect(engagementDiff(light, [big], on, 'run')).toBeLessThan(engagementDiff(light, [guard], on, 'run'));
    expect(engagementDiff(light, [guard], on, 'run')).toBeLessThan(engagementDiff(heavy, [guard], on, 'run'));
    expect(engagementDiff(light, [big], on, 'run')).toBeLessThan(engagementDiff(light, [big], off, 'run'));
    // Ratings count as before, on top.
    const taught = man('o7', 'OL', { heightIn: 77, weightLb: 340 }, { runBlock: 90 });
    expect(engagementDiff(light, [taught], on, 'run') - engagementDiff(light, [big], on, 'run')).toBeCloseTo(engagementDiff(light, [taught], off, 'run') - engagementDiff(light, [big], off, 'run'), 12);
  });

  it('pass blocks are as they were', () => {
    const off = configOf(), on = configOf(BODIES);
    const guard = man('o7', 'OL', { heightIn: 77, weightLb: 340 }, { passBlock: 70 }), end = man('d1', 'DL', { heightIn: 76, weightLb: 270 }, { passRush: 80 });
    expect(engagementDiff(end, [guard], on, 'pass')).toBe(engagementDiff(end, [guard], off, 'pass'));
    expect(engagementDiff(end, [guard, man('o8', 'OL')], on)).toBe(engagementDiff(end, [guard, man('o8', 'OL')], off));
  });
});

describe('arms do not go through a body (moves.contact)', () => {
  const cfg = configOf(CONTACT);
  const at = (d: Stone, x: number, y: number): Stone => ({ ...d, pos: { x, y } });
  const carrier = at(man('o5', 'RB'), 0, 0), tackler = at(man('d4', 'LB'), 0, 1.4);

  it('a blocker standing between the two is in the way; one beside the line, behind the tackler or past the carrier is not', () => {
    const guard = man('o7', 'OL');
    expect(screened([carrier, tackler, at(guard, 0, 0.7)], tackler, carrier, cfg)).toBe(true);
    expect(screened([carrier, tackler, at(guard, 0.2, 0.7)], tackler, carrier, cfg)).toBe(true);
    expect(screened([carrier, tackler, at(guard, 0.6, 0.7)], tackler, carrier, cfg)).toBe(false);
    expect(screened([carrier, tackler, at(guard, 0, 1.9)], tackler, carrier, cfg)).toBe(false);
    expect(screened([carrier, tackler, at(guard, 0, -0.5)], tackler, carrier, cfg)).toBe(false);
    // A wider man covers more.
    const wide = man('o7', 'OL', { heightIn: 77, weightLb: 380 });
    expect(screened([carrier, tackler, at(guard, 0.4, 0.7)], tackler, carrier, cfg)).toBe(false);
    expect(screened([carrier, tackler, at(wide, 0.4, 0.7)], tackler, carrier, cfg)).toBe(true);
    // A defender in the way is no screen, and neither is the carrier himself.
    expect(screened([carrier, tackler, at(man('d2', 'DL'), 0, 0.7)], tackler, carrier, cfg)).toBe(false);
    expect(screened([carrier, tackler], tackler, carrier, cfg)).toBe(false);
  });

  /** A handed-off run with one sure tackler inside his reach, everyone else far away but one lineman placed at `guardAt`. */
  function contact(c: ResolvedConfig, seed: number, guardAt: { x: number; y: number } | null): PlayState {
    let s = step(createPlay(c, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], c);
    for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], c);
    const ball = s.disks.find((d) => d.id === s.yac?.carrierId)!;
    const spot = { x: 26, y: ball.pos.y };
    const guard = s.disks.find((d) => d.role === 'OL')!;
    const disks = s.disks.map((d): Stone =>
      d.id === ball.id
        ? { ...d, pos: spot, vel: { x: 0, y: 0 } }
        : d.id === 'd8'
          ? { ...d, role: 'LB', pos: { x: spot.x, y: spot.y + 1.3 }, vel: { x: 0, y: 0 }, block: null, stunUntilMs: null, ratings: { ...d.ratings, tackling: 99 } as Ratings }
          : d.id === guard.id && guardAt
            ? { ...d, pos: { x: spot.x + guardAt.x, y: spot.y + guardAt.y }, vel: { x: 0, y: 0 }, path: null, block: null }
            : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: spot.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
    );
    return { ...s, disks, line: null, moves: undefined, aiMove: undefined };
  }
  const tries = (c: ResolvedConfig, guardAt: { x: number; y: number } | null): number => {
    let n = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s0 = contact(c, seed, guardAt);
      const ball = s0.disks.find((d) => d.id === s0.yac!.carrierId)!, him = s0.disks.find((d) => d.id === 'd8')!;
      expect(Math.hypot(ball.pos.x - him.pos.x, ball.pos.y - him.pos.y)).toBeLessThan(tackleReach(c, ball, him));
      const s = step(s0, [], c);
      if (s.events.some((e) => (e.type === 'tackle' && e.tacklerId === 'd8') || (e.type === 'wrap' && e.tacklerId === 'd8') || (e.type === 'brokenTackle' && e.defenderId === 'd8') || (e.type === 'dive' && e.defenderId === 'd8'))) n++;
    }
    return n;
  };

  it('in the play: with a blocker between them the man in reach gets no try; with the blocker beside them, or the switch off, he does', () => {
    const off = configOf();
    expect(tries(cfg, { x: 0, y: 0.65 })).toBe(0);
    expect(tries(cfg, { x: 2.5, y: 0.65 })).toBeGreaterThan(20);
    expect(tries(cfg, null)).toBeGreaterThan(20);
    expect(tries(off, { x: 0, y: 0.65 })).toBeGreaterThan(20);
  });
});

describe('one rule for a person and the engine\'s men: nobody tackles through a blocker (moves.contact)', () => {
  it('a person\'s dive with a blocker between them never lands; beside them, or with the switch off, it does', () => {
    const lands = (on: boolean, guardAt: { x: number; y: number }): number => {
      const c = configOf({ moves: { contact: { enabled: on } } });
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        let s = step(createPlay(c, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], c);
        for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], c);
        const ball = s.disks.find((d) => d.id === s.yac?.carrierId)!, guard = s.disks.find((d) => d.role === 'OL')!, spot = { x: 26, y: ball.pos.y };
        const disks = s.disks.map((d): Stone => d.id === ball.id ? { ...d, pos: spot, vel: { x: 0, y: 0 } }
          : d.id === 'd8' ? { ...d, role: 'LB', pos: { x: spot.x, y: spot.y + 1.3 }, vel: { x: 0, y: 0 }, block: null, stunUntilMs: null, ratings: { ...d.ratings, tackling: 99 } as Ratings }
          : d.id === guard.id ? { ...d, pos: { x: spot.x + guardAt.x, y: spot.y + guardAt.y }, vel: { x: 0, y: 0 }, path: null, block: null }
          : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: spot.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null });
        const put: PlayState = { ...s, disks, line: null, moves: undefined, aiMove: undefined };
        const r = step(put, [{ type: 'controlDefender', defenderId: 'd8' }, { type: 'defAction' }], c);
        if (r.events.some((e) => e.type === 'dive' && e.defenderId === 'd8' && e.made)) n++;
      }
      return n;
    };
    expect(lands(true, { x: 0, y: 0.65 })).toBe(0);
    expect(lands(true, { x: 2.5, y: 0.65 })).toBeGreaterThan(20);
    expect(lands(false, { x: 0, y: 0.65 })).toBeGreaterThan(20);
  });
});

describe('kick returns run on everyone\'s own legs', () => {
  const KI = { next: { ki: { enabled: true } } } as DeepPartial<GameConfig>;
  const spec = (kind: 'punt' | 'kickoff', seed: number) => ({ seed, kind, catchYardsToGoal: kind === 'punt' ? 75 : 98, catchX: 26, grossYds: kind === 'punt' ? 46 : 63 });
  const resolved = (kind: 'punt' | 'kickoff', on: boolean, seed = 3) => {
    const base = deepMerge(OFF, on ? deepMerge(KI, BODIES) : KI);
    const set = returnSetup(spec(kind, seed), resolveConfig(base))!;
    return { set, cfg: resolveConfig(base, set.layer) };
  };

  it('the returner has a back\'s legs, and nobody coming down is held below his own', () => {
    for (const kind of ['punt', 'kickoff'] as const) {
      const { cfg } = resolved(kind, true);
      expect(diskParams(cfg, man('o5', 'RB')).maxSpeed).toBe(diskParams(configOf(BODIES), man('o5', 'RB')).maxSpeed);
      expect(diskParams(cfg, man('o5', 'RB')).maxSpeed).toBeGreaterThan(diskParams(configOf(), man('o5', 'RB')).maxSpeed);
      expect(cfg.next.ki.returns[kind].pursuit.speedShare).toBe(1);
      expect(cfg.next.ki.returns.cover.deepSpeedShare).toBe(1);
    }
  });

  it('off, the return\'s layer carries nothing about it', () => {
    const { set, cfg } = resolved('punt', false);
    expect(set.layer.next!.ki!.returns).toEqual({ play: cfg.next.ki.returns.play });
    expect(cfg.next.ki.returns.punt.pursuit).toEqual(DEFAULT_GAME_CONFIG.next.ki.returns.punt.pursuit);
  });

  it('punts still come back about as far as the engine\'s own', () => {
    let yards = 0;
    const n = 600;
    for (let i = 1; i <= n; i++) {
      const { set, cfg } = resolved('punt', true, i * 7919);
      let s = createPlay(cfg, set.setup);
      while (s.phase === 'live') s = step(s, [], cfg);
      yards += s.result!.yards;
    }
    expect(Math.abs(yards / n - DEFAULT_GAME_CONFIG.specialTeams.punt.returnYds)).toBeLessThan(2.5);
  }, 30_000);
});
