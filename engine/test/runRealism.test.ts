import { describe, expect, it } from 'vitest';
import { runPlay, type ScheduledInput, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig, type Stone } from '../src';
import { pursuitPoint } from '../src/sim/pursuit';
import { breakdownCommand, countRun, fatigueFactor } from '../src/sim/realism';
import { armTackleSlow, speedScale } from '../src/sim/yac';
import { SETUP, fullConfig, play } from './helpers';

// Run realism (J, 2026-12-06): five UAT knobs, all off by default. Each off is the engine as before; each on does
// what it says.
const base = fullConfig();
const RUN_ON: DeepPartial<GameConfig> = {
  defense: { breakdown: { strength: 1 }, pursuit: { leverage: { strength: 1 } } },
  yac: { armTackle: { strength: 1 } },
  sim: { turnCost: { enabled: true }, fatigue: { strength: 1 } },
};

/** A person-steered run, played to the whistle (inputs: run call, snap, then upfield). */
function runOf(cfg: ResolvedConfig, seed = 9): PlayState {
  const inputs: ScheduledInput[] = [{ tick: 0, input: { type: 'setRun', runId: 'outsideZone', dir: 1 } }, { tick: 1, input: { type: 'snap' } }];
  return runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs }).state;
}

/** A carried ball: carrier at (20, 30) running +y at 8 yd/s, a defender at `d`. */
function carried(dPos: { x: number; y: number }): { state: PlayState; c: Stone; d: Stone } {
  const s = play(base);
  const off = s.disks.find((x) => x.side === 'offense')!, def = s.disks.find((x) => x.side === 'defense')!;
  const c: Stone = { ...off, pos: { x: 20, y: 30 }, vel: { x: 0, y: 8 } };
  const d: Stone = { ...def, pos: dPos, vel: { x: 0, y: -6 } };
  const state: PlayState = { ...s, disks: [c, d], yac: { kind: 'run', lane: null, carrierId: c.id, catchMs: 0, catchYards: 0, targetId: c.id, odds: null, bestY: 30, bestMs: 0 } };
  return { state, c, d };
}

describe('run realism: all off by default', () => {
  it('the defaults are off', () => {
    expect(base.defense.breakdown.strength).toBe(0);
    expect(base.defense.pursuit.leverage.strength).toBe(0);
    expect(base.yac.armTackle.strength).toBe(0);
    expect(base.sim.turnCost.enabled).toBe(false);
    expect(base.sim.fatigue.strength).toBe(0);
  });

  it('each knob at 0 plays every tick exactly as the defaults; on, the run plays differently; deterministic', () => {
    const plain = JSON.stringify(runOf(base));
    const zero = fullConfig({ defense: { breakdown: { strength: 0 }, pursuit: { leverage: { strength: 0 } } }, yac: { armTackle: { strength: 0 } }, sim: { fatigue: { strength: 0 } } });
    expect(JSON.stringify(runOf(zero))).toBe(plain);
    const on = fullConfig(RUN_ON);
    const a = JSON.stringify(runOf(on)), b = JSON.stringify(runOf(on));
    expect(a).toBe(b);
    // Over a few seeds the knobs change the football.
    expect([3, 9, 21].some((seed) => JSON.stringify(runOf(on, seed)) !== JSON.stringify(runOf(base, seed)))).toBe(true);
  });
});

describe('break down (defense.breakdown)', () => {
  const on = fullConfig({ defense: { breakdown: { strength: 1 } } });
  const cmd = { type: 'seek' as const, point: { x: 22, y: 31 }, speed: 7, arrive: false };
  it('a defender closing in front slows and slides onto the carrier\'s line', () => {
    const { state, d } = carried({ x: 21, y: 32 });
    const got = breakdownCommand(state, d, cmd, on);
    expect(got?.type).toBe('seek');
    if (got?.type !== 'seek') return;
    expect(got.speed).toBeLessThan(7);
    expect(Math.abs(got.point.x - 20)).toBeLessThan(Math.abs(cmd.point.x - 20));
  });
  it('off, out of range or chasing from behind: the command as it was', () => {
    const near = carried({ x: 21, y: 32 });
    expect(breakdownCommand(near.state, near.d, cmd, base)).toBe(cmd);
    const far = carried({ x: 21, y: 40 });
    expect(breakdownCommand(far.state, far.d, cmd, on)).toBe(cmd);
    const behind = carried({ x: 20.5, y: 28 });
    expect(breakdownCommand(behind.state, behind.d, cmd, on)).toBe(cmd);
  });
});

describe('leverage pursuit (defense.pursuit.leverage)', () => {
  const on = fullConfig({ defense: { pursuit: { leverage: { strength: 1 } } } });
  const from = { x: 30, y: 40 }, pos = { x: 20, y: 30 }, vel = { x: 4, y: 6 };
  it('off, or the ball not carried: the intercept point exactly', () => {
    expect(pursuitPoint(from, pos, vel, 7, on, false)).toEqual(pursuitPoint(from, pos, vel, 7, base, true));
  });
  it('on: less lead across the field, a deeper aim', () => {
    const full = pursuitPoint(from, pos, vel, 7, base, true), lev = pursuitPoint(from, pos, vel, 7, on, true);
    expect(Math.abs(lev.x - pos.x)).toBeLessThan(Math.abs(full.x - pos.x));
    expect(lev.y).toBeGreaterThan(full.y);
  });
});

describe('arm tackles slow him (yac.armTackle)', () => {
  const on = fullConfig({ yac: { armTackle: { strength: 1 } } });
  it('a miss from behind costs the most, from the side half, square in front nothing', () => {
    const behind = carried({ x: 20, y: 29 }), side = carried({ x: 21, y: 30 }), front = carried({ x: 20, y: 31 });
    const A = on.yac.armTackle;
    expect(armTackleSlow(behind.c, behind.d, 0, on, undefined)?.factor).toBeCloseTo(1 - A.slowShare, 9);
    expect(armTackleSlow(side.c, side.d, 0, on, undefined)?.factor).toBeCloseTo(1 - A.slowShare / 2, 9);
    expect(armTackleSlow(front.c, front.d, 0, on, undefined)).toBeUndefined();
  });
  it('his top speed is cut until it runs out', () => {
    const { state, c } = carried({ x: 20, y: 29 });
    const yac = { ...state.yac!, armSlow: { untilMs: 500, factor: 0.7 } };
    const plain = speedScale(c, 100, on, state.yac);
    expect(speedScale(c, 100, on, yac)).toBeCloseTo(plain * 0.7, 9);
    expect(speedScale(c, 600, on, yac)).toBe(plain);
  });
});

describe('fatigue (sim.fatigue)', () => {
  const on = fullConfig({ sim: { fatigue: { strength: 1 } } });
  it('counts only full-speed yards, and slows him only past freeYds once the ball is carried', () => {
    const { state, c } = carried({ x: 0, y: 0 });
    const ran = countRun(c, { ...c, pos: { x: 20, y: 31 } }, on);
    expect(ran.fullRunYds).toBeCloseTo(1, 9);
    expect(countRun(c, { ...c, pos: { x: 20, y: 31 }, vel: { x: 0, y: 1 } }, on).fullRunYds).toBeUndefined();
    expect(countRun(c, { ...c, pos: { x: 20, y: 31 } }, base)).not.toHaveProperty('fullRunYds');
    const F = on.sim.fatigue;
    expect(fatigueFactor(state, { ...c, fullRunYds: F.freeYds }, on)).toBe(1);
    expect(fatigueFactor(state, { ...c, fullRunYds: F.freeYds + 10 }, on)).toBeCloseTo(1 - F.perYd * 10, 9);
    expect(fatigueFactor(state, { ...c, fullRunYds: 1000 }, on)).toBeCloseTo(1 - F.maxLoss, 9);
    expect(fatigueFactor({ ...state, yac: null }, { ...c, fullRunYds: 1000 }, on)).toBe(1);
    expect(fatigueFactor(state, { ...c, fullRunYds: 1000 }, base)).toBe(1);
  });
});
