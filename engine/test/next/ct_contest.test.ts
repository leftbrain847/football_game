/** The catch itself (`next.ct`, sim/next/ct_contest.ts): going to the ball, body position, feet, hits and tips. */
import { describe, expect, it } from 'vitest';
import { bodyPosition, catchHolds, createPlay, DEFAULT_GAME_CONFIG, feetChance, insideLines, jarChance, popUp, resolveConfig, step, trackCommand, type PlayerInput, type PlayState, type Stone } from '../../src';
import { fullConfig } from '../helpers';

const ON = fullConfig({ next: { ct: { enabled: true } } });
const OFF = fullConfig();
const W = ON.sport.field.widthYds;
const PASSES = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => p.type === 'pass').map((p) => p.id);
type Air = Extract<PlayState['ball'], { status: 'inFlight' }>;

/** A pass coming down at `to` in `leftMs`: its receiver at `me`, one corner at `man` (else far off), both moving as given. */
function up(o: { to: { x: number; y: number }; me?: { x: number; y: number }; man?: { x: number; y: number }; meVel?: { x: number; y: number }; manVel?: { x: number; y: number }; leftMs?: number }): PlayState & { ball: Air } {
  const s = createPlay(ON, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 });
  const wr = s.disks.find((d) => d.role === 'WR')!.id, cb = s.disks.find((d) => d.role === 'CB')!.id;
  return {
    ...s, phase: 'live', snapTimeMs: s.timeMs,
    disks: s.disks.map((d) => d.id === wr ? { ...d, pos: o.me ?? o.to, vel: o.meVel ?? { x: 0, y: 0 } }
      : d.id === cb ? { ...d, pos: o.man ?? { x: 1, y: 1 }, vel: o.manVel ?? { x: 0, y: 0 } } : { ...d, pos: { x: 2, y: s.losY - 20 }, vel: { x: 0, y: 0 } }),
    ball: { status: 'inFlight', from: { x: W / 2, y: s.losY - 7 }, to: o.to, targetId: wr, style: ON.qb.defaultThrowStyle, lateral: null, launchMs: s.timeMs - 900, arriveMs: s.timeMs + (o.leftMs ?? 300) },
  };
}
const at = (s: PlayState, role: Stone['role']) => s.disks.find((d) => d.role === role)!;
const LOS = up({ to: { x: 20, y: 60 } }).losY;
const spot = { x: 20, y: LOS + 15 };

describe('going to the ball', () => {
  it('he leaves his route for a ball coming down elsewhere, timed to meet it; not too early, not off, not for a lateral', () => {
    const s = up({ to: spot, me: { x: 23, y: LOS + 15 } });
    const t = trackCommand(s, ON)!;
    expect(t.id).toBe(s.ball.targetId);
    expect(t.cmd).toMatchObject({ type: 'seek', point: spot });
    expect(trackCommand(s, OFF)).toBeNull();
    expect(trackCommand(up({ to: spot, me: { x: 23, y: LOS + 15 }, leftMs: ON.next.ct.track.fromMs + 50 }), ON)).toBeNull();
    expect(trackCommand({ ...s, ball: { ...s.ball, lateral: {} as never } }, ON)).toBeNull();
    expect(trackCommand(up({ to: spot }), ON)).toBeNull();
  });
  it('he gets nearer to it than his route would take him, over many snaps', () => {
    const miss = (cfg: typeof ON) => {
      let sum = 0, n = 0;
      for (let seed = 1; seed <= 40; seed++) {
        let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), before = s;
        const first: PlayerInput[] = [{ type: 'callPlay', playId: PASSES[seed % PASSES.length]! }, { type: 'snap' }];
        for (let i = 0; i < 1500 && s.phase !== 'resolved'; i++) {
          before = s;
          s = step(s, i === 0 ? first : [], cfg);
          const b = before.ball;
          if (b.status === 'inFlight' && !b.lateral && !b.tip && s.timeMs >= b.arriveMs) {
            const d = s.disks.find((x) => x.id === b.targetId)!;
            sum += Math.hypot(d.pos.x - b.to.x, d.pos.y - b.to.y);
            n++;
            break;
          }
        }
      }
      return sum / n;
    };
    expect(miss(ON)).toBeLessThan(miss(OFF) * 0.7);
  });
});

describe('body position', () => {
  it('1 with the man wholly behind him, −1 with the man in front, 0 level or for a ball that went nowhere', () => {
    const from = { x: 0, y: 0 }, to = { x: 0, y: 20 };
    expect(bodyPosition({ x: 0, y: 19 }, { x: 0, y: 22 }, from, to, 1.5)).toBe(1);
    expect(bodyPosition({ x: 0, y: 20 }, { x: 1, y: 17 }, from, to, 1.5)).toBe(-1);
    expect(bodyPosition({ x: 0, y: 20 }, { x: 2, y: 20 }, from, to, 1.5)).toBe(0);
    expect(bodyPosition({ x: 0, y: 1 }, { x: 0, y: 2 }, from, from, 1.5)).toBe(0);
  });
});

describe('feet', () => {
  const chance = (x: number, call: 'high' | 'secure' | 'run' | null = null, vx = 0) => feetChance({ ...at(up({ to: spot }), 'WR'), vel: { x: vx, y: 0 } }, call, { x, y: LOS + 15 }, ON);
  it('certain inside, harder toward the line, harder running at it, best when he secures it', () => {
    expect(chance(ON.next.ct.feet.freeYds)).toBe(1);
    expect(chance(0.9)).toBeGreaterThan(chance(0.2));
    expect(chance(0.4, null, -6)).toBeLessThan(chance(0.4));
    expect(chance(0.4, null, 6)).toBe(chance(0.4));
    expect(chance(0.4, 'secure')).toBeGreaterThan(chance(0.4, 'high'));
    expect(chance(0.4, 'high')).toBeGreaterThan(chance(0.4, 'run'));
  });
  it('the back line counts too, and past it there is no catch', () => {
    const back = ON.sport.field.lengthYds + 2 * ON.sport.field.endZoneYds;
    expect(insideLines({ x: 20, y: back - 0.5 }, ON).yds).toBeCloseTo(0.5);
    expect(feetChance(at(up({ to: spot }), 'WR'), null, { x: 20, y: back + 1 }, ON)).toBe(0);
  });
  it('a ball caught out of the back of the end zone is no touchdown', () => {
    const back = ON.sport.field.lengthYds + 2 * ON.sport.field.endZoneYds;
    const end = (cfg: typeof ON) => { let s: PlayState = up({ to: { x: 20, y: back + 1 }, me: { x: 20, y: back - 0.9 }, leftMs: 50 }); while (s.phase === 'live') s = step(s, [], cfg); return s.result!.outcome; };
    expect(end(ON)).toBe('incomplete');
  });
});

describe('a hit at the catch', () => {
  const s = (gap: number, speed: number) => up({ to: spot, man: { x: spot.x + gap, y: spot.y }, manVel: { x: -speed, y: 0 } });
  const jar = (gap: number, speed: number, call: 'high' | 'secure' | 'run' | null = null) => { const p = s(gap, speed); return jarChance(at(p, 'WR'), at(p, 'CB'), call, ON); };
  it('harder and sooner is worse; one who can’t get there in time is nothing; securing it holds on best', () => {
    expect(jar(1.2, 9)).toBeGreaterThan(jar(1.2, 4));
    expect(jar(1.2, 9)).toBeGreaterThan(jar(3, 9));
    expect(jar(6, 9)).toBe(0);
    expect(jar(3, -5)).toBe(0);
    expect(jar(1.2, 9, 'secure')).toBeLessThan(jar(1.2, 9, 'run'));
    expect(jar(1.2, 9, 'run')).toBeLessThan(jar(1.2, 9, 'high'));
  });
  it('jars it loose about as often as its chance, says who did it, and rolls nothing with nobody near', () => {
    const p = s(1.2, 9), plan = { receiverId: p.ball.targetId, call: 'run', by: 'auto' } as const;
    let lost = 0;
    for (let i = 1; i <= 600; i++) {
      const r = catchHolds({ ...p, rng: i * 7919 }, plan.receiverId, plan, spot, ON);
      if (r.holds) continue;
      lost++;
      expect(r.knocked).toBe(true);
      expect(r.state.events.at(-1)).toMatchObject({ type: 'jarred', receiverId: plan.receiverId, defenderId: at(p, 'CB').id });
    }
    expect(Math.abs(lost / 600 - jar(1.2, 9, 'run'))).toBeLessThan(0.06);
    const alone = up({ to: spot });
    expect(catchHolds(alone, plan.receiverId, plan, spot, ON)).toEqual({ state: alone, holds: true, knocked: false });
  });
});

describe('a tip', () => {
  const ALWAYS = fullConfig({ next: { ct: { enabled: true, tip: { chance: 1 } } } });
  it('goes up once, near where it was hit, lands on a whole tick, and is resolved for good', () => {
    const p = up({ to: spot });
    const r = popUp(p, ALWAYS);
    expect(r.popped).toBe(true);
    const b = r.state.ball as Air;
    const far = Math.hypot(b.to.x - spot.x, b.to.y - spot.y);
    expect(far).toBeGreaterThanOrEqual(ALWAYS.next.ct.tip.minYds - 1e-9);
    expect(far).toBeLessThanOrEqual(ALWAYS.next.ct.tip.maxYds + 1e-9);
    expect((b.arriveMs - r.state.timeMs) % ALWAYS.sim.tickMs).toBe(0);
    expect(popUp(r.state, ALWAYS).popped).toBe(false);
  });
  /** A tip hanging in the air, only one man near where it comes down. */
  const lands = (role: 'WR' | 'CB', seed: number): PlayState => {
    const t = popUp(up({ to: spot }), ALWAYS).state, b = t.ball as Air, id = at(t, role).id;
    let s: PlayState = { ...t, rng: seed * 7919, disks: t.disks.map((d) => ({ ...d, vel: { x: 0, y: 0 }, pos: d.id === id ? { ...b.to } : { x: 2, y: t.losY - 20 } })) };
    while (s.phase === 'live' && s.ball.status === 'inFlight') s = step(s, [], ALWAYS);
    return s;
  };
  it('either side can come down with one, and neither always does', () => {
    const caught = Array.from({ length: 80 }, (_, i) => lands('WR', i + 1)).filter((s) => s.yac).length;
    const picked = Array.from({ length: 80 }, (_, i) => lands('CB', i + 1)).filter((s) => s.result?.outcome === 'interception').length;
    expect(caught).toBeGreaterThan(8);
    expect(caught).toBeLessThan(80);
    expect(picked).toBeGreaterThan(8);
    expect(picked).toBeLessThan(80);
  });
  it('is over with once: never a second tip, always an end', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let s = createPlay(ALWAYS, { seed, down: 1, distance: 10, yardsToGoal: 60 }), tips = 0;
      const first: PlayerInput[] = [{ type: 'callPlay', playId: PASSES[seed % PASSES.length]! }, { type: 'snap' }];
      for (let i = 0; i < 1500 && s.phase !== 'resolved'; i++) { s = step(s, i === 0 ? first : [], ALWAYS); tips += s.events.filter((e) => e.type === 'tip').length; }
      expect(tips).toBeLessThan(2);
      expect(s.phase).toBe('resolved');
    }
  });
});

it('a resolved config keeps every number of the feature', () => {
  expect(resolveConfig(DEFAULT_GAME_CONFIG).next.ct).toEqual(DEFAULT_GAME_CONFIG.next.ct);
});
