/** The catch itself (`next.ct`, sim/next/ct_contest.ts): going to the ball, body position, feet, hits and tips. */
import { describe, expect, it } from 'vitest';
import { aimAt, bodyPosition, catchEdge, catchHolds, contestantsAt, createPlay, DEFAULT_GAME_CONFIG, feetChance, insideLines, jarChance, popUp, receiverOf, renderView, resolveConfig, step, tipFlight, trackCommand, type PlayerInput, type PlayState, type Stone } from '../../src';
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
    expect(trackCommand(s, fullConfig({ next: { ct: { enabled: true } }, resolution: { winner: 'nearest' } }))).toBeNull();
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

describe('whose ball it is', () => {
  it('the man whose route meets it, not the one a tap on the field happened to name', () => {
    // Every snap's throw put to a spot: where each receiver will be, tapped on the field.
    let wrong = 0, still = 0, n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let s = createPlay(ON, { seed, down: 1, distance: 10, yardsToGoal: 60 });
      const wrs = s.disks.filter((d) => d.role === 'WR' || d.role === 'TE').map((d) => d.id), id = wrs[seed % wrs.length]!;
      s = step(s, [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], ON);
      while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 1200) s = step(s, [], ON);
      if (s.phase !== 'live' || s.ball.status !== 'held') continue;
      const qb = s.disks.find((d) => d.role === 'QB')!, at2 = aimAt(qb, s.disks.find((d) => d.id === id)!, s, ON).target;
      const named = step(s, [{ type: 'throwAt', x: at2.x, y: at2.y }], OFF);
      s = step(s, [{ type: 'throwAt', x: at2.x, y: at2.y }], ON);
      if (s.ball.status !== 'inFlight' || named.ball.status !== 'inFlight') continue;
      n++;
      if (named.ball.targetId !== id) wrong++;
      // One name everywhere.
      const he = receiverOf(s);
      expect([s.ball.targetId, s.events.find((e) => e.type === 'throw'), s.qb.decision]).toMatchObject([he, { receiverId: he }, { type: 'throw', targetId: he }]);
      if (receiverOf(s) !== id) still++;
      const for1 = s.catchFor;
      s = step(s, [], ON);
      expect(s.catchFor).toBe(for1);
    }
    expect(n).toBeGreaterThan(20);
    // Two men can cross at the spot (the miss of the throw decides then); the rest are put right.
    expect(wrong).toBeGreaterThan(5);
    expect(still).toBeLessThan(wrong / 2);
  });
  it('off, nothing is noted', () => {
    const s = step(up({ to: spot, leftMs: 400 }), [], OFF);
    expect(s.catchFor).toBeUndefined();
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

it('in the contest: the man behind him helps, the man in front hurts', () => {
  const edge = (dy: number) => { const s = up({ to: spot, man: { x: spot.x, y: spot.y + dy } }); return catchEdge(s, { receiverId: s.ball.targetId, call: 'secure', by: 'auto' }, spot, ON).bonus; };
  expect(edge(1.5) - edge(-1.5)).toBeCloseTo(2 * ON.next.ct.position.score, 1);
});

it('a ball he goes up for by himself is worth less than one you called', () => {
  const s = up({ to: spot, man: { x: spot.x + 1, y: spot.y } });
  const bonus = (by: 'person' | 'auto', call: 'high' | 'secure') => catchEdge(s, { receiverId: s.ball.targetId, call, by }, spot, ON).bonus;
  expect(bonus('auto', 'high') - bonus('person', 'high')).toBeCloseTo(ON.next.ct.auto.highEdge);
  expect(ON.next.ct.auto.highEdge).toBeLessThan(0);
  expect(bonus('auto', 'secure')).toBe(bonus('person', 'secure'));
});

describe('feet', () => {
  const chance = (x: number, call: 'high' | 'secure' | 'run' | null = null, vx = 0) => feetChance({ ...at(up({ to: spot }), 'WR'), body: { heightIn: ON.next.ct.feet.heightIn, weightLb: 200 }, vel: { x: vx, y: 0 } }, call, { x, y: LOS + 15 }, ON);
  it('certain inside, harder toward the line, harder running at it, best when he secures it', () => {
    expect(chance(ON.next.ct.feet.freeYds)).toBe(1);
    expect(chance(0.9)).toBeGreaterThan(chance(0.2));
    expect(chance(0.4, null, -6)).toBeLessThan(chance(0.4));
    expect(chance(0.4, null, 6)).toBe(chance(0.4));
    expect(chance(0.4, 'secure')).toBeGreaterThan(chance(0.4, 'high'));
    expect(chance(0.4, 'high')).toBeGreaterThan(chance(0.4, 'run'));
  });
  it('a giant reaches over the line with his feet down; a small man can’t', () => {
    const who = at(up({ to: spot }), 'WR'), tall = (heightIn: number) => feetChance({ ...who, body: { heightIn, weightLb: 200 } }, null, { x: 0.2, y: LOS + 15 }, ON);
    expect(tall(156)).toBe(1);
    expect(tall(73)).toBeGreaterThan(tall(48));
  });
  it('a defender needs his feet in as well', () => {
    let picks = 0, out = 0;
    for (let i = 1; i <= 120; i++) {
      const line = { x: 0.1, y: LOS + 15 };
      const p = { ...up({ to: line, man: { x: 0.9, y: LOS + 15 }, me: { x: 30, y: LOS + 15 }, leftMs: ON.sim.tickMs }), rng: i * 7919 };
      const n = step(p, [], ON), toe = n.events.find((e) => e.type === 'toeTap');
      if (toe?.type === 'toeTap') { expect(toe.side).toBe('defense'); if (!toe.made) out++; }
      if (n.result?.outcome === 'interception') picks++;
    }
    expect(picks).toBeGreaterThan(0);
    expect(out).toBeGreaterThan(0);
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
  it('a man still getting up can’t', () => {
    const p = s(1.2, 9), down = { ...p, disks: p.disks.map((d) => (d.role === 'CB' ? { ...d, stunUntilMs: p.timeMs + 500 } : d)) };
    expect(catchHolds(down, p.ball.targetId, { receiverId: p.ball.targetId, call: 'high', by: 'auto' }, spot, ON).state).toBe(down);
  });
  it('the man who hit him broke it up, and it can pop up', () => {
    const HARD = fullConfig({ next: { ct: { enabled: true, hit: { chance: 0.5 } } } });
    const seen = { up: 0, down: 0 };
    for (let i = 1; i <= 1500; i++) {
      const p = { ...up({ to: spot, man: { x: spot.x + 1.2, y: spot.y }, manVel: { x: -9, y: 0 }, leftMs: ON.sim.tickMs }), rng: i * 7919 };
      const n = step(p, [], HARD);
      const j = n.events.find((e) => e.type === 'jarred');
      if (j?.type !== 'jarred') continue;
      if (n.events.some((e) => e.type === 'tip')) seen.up++;
      else { seen.down++; expect(n.events.find((e) => e.type === 'incomplete')).toMatchObject({ defenderId: j.defenderId }); }
    }
    expect(seen.up).toBeGreaterThan(0);
    expect(seen.down).toBeGreaterThan(seen.up);
    // Even with another defender standing nearer to where it lands (still getting up, so he hit nobody).
    let named = 0;
    for (let i = 1; i <= 1500 && !named; i++) {
      const p = up({ to: spot, man: { x: spot.x + 1.2, y: spot.y }, manVel: { x: -9, y: 0 }, leftMs: ON.sim.tickMs });
      const other = p.disks.find((d) => d.role === 'S')!.id;
      const n = step({ ...p, rng: i * 7919, disks: p.disks.map((d) => (d.id === other ? { ...d, pos: { x: spot.x - 0.3, y: spot.y }, stunUntilMs: p.timeMs + 900 } : d)) }, [], HARD);
      const j = n.events.find((e) => e.type === 'jarred'), end = n.events.find((e) => e.type === 'incomplete');
      if (j?.type !== 'jarred' || end?.type !== 'incomplete') continue;
      named++;
      expect(j.defenderId).toBe(at(p, 'CB').id);
      expect(end.defenderId).toBe(j.defenderId);
    }
    expect(named).toBe(1);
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
  const lands = (role: 'WR' | 'CB', seed: number, cfg = ALWAYS): PlayState => {
    const t = popUp(up({ to: spot }), ALWAYS).state, b = t.ball as Air, id = at(t, role).id;
    let s: PlayState = { ...t, rng: seed * 7919, disks: t.disks.map((d) => ({ ...d, vel: { x: 0, y: 0 }, pos: d.id === id ? { ...b.to } : { x: 2, y: t.losY - 20 } })) };
    while (s.phase === 'live' && s.ball.status === 'inFlight') s = step(s, [], cfg);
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
  it('its receiver goes after it, nobody can call it, and it is worth less than a clean ball', () => {
    const t = popUp(up({ to: spot }), ALWAYS).state as PlayState & { ball: Air };
    // However long it hangs, he goes at once.
    t.ball = { ...t.ball, arriveMs: t.timeMs + ALWAYS.next.ct.track.fromMs + 300 };
    const away = { ...t, disks: t.disks.map((d) => (d.id === t.ball.targetId ? { ...d, pos: { x: t.ball.to.x + 2, y: t.ball.to.y } } : d)) };
    expect(trackCommand(away, ALWAYS)).toMatchObject({ id: t.ball.targetId, cmd: { point: t.ball.to } });
    expect(step(away, [{ type: 'catchCall', call: 'high' }], ALWAYS).catchCall).toBeUndefined();
    const T = ALWAYS.next.ct.tip, f = tipFlight(ALWAYS);
    expect(f).toEqual({ everyReachScale: T.reachScale, everyScore: T.score, interceptChance: T.interceptChance });
    const flight = { from: t.ball.from, style: t.ball.style }, one = (x: typeof flight) => contestantsAt({ ...t, disks: t.disks.map((d) => (d.id === t.ball.targetId ? { ...d, pos: t.ball.to } : d)) }, t.ball.to, ALWAYS, null, x).find((c) => c.id === t.ball.targetId)!;
    expect(one({ ...flight, ...f }).bonus! - one(flight).bonus!).toBeCloseTo(T.score);
    expect(one({ ...flight, ...f }).catchRadiusYds / one(flight).catchRadiusYds).toBeCloseTo(T.reachScale);
  });
  it('a defender under one holds on as often as the tip says', () => {
    const picks = (interceptChance: number) => {
      const c = fullConfig({ next: { ct: { enabled: true, tip: { chance: 1, interceptChance } } } });
      const t = popUp(up({ to: spot }), c).state, b = t.ball as Air, id = at(t, 'CB').id;
      return Array.from({ length: 80 }, (_, i) => {
        let s: PlayState = { ...t, rng: (i + 1) * 7919, disks: t.disks.map((d) => ({ ...d, vel: { x: 0, y: 0 }, pos: d.id === id ? { ...b.to } : { x: 2, y: t.losY - 20 } })) };
        while (s.phase === 'live') s = step(s, [], c);
        return s.result?.outcome === 'interception' ? 1 : 0;
      }).reduce<number>((x, y) => x + y, 0);
    };
    expect(picks(0)).toBe(0);
    expect(picks(1)).toBeGreaterThan(picks(0.4) + 5);
  });
  it('is drawn going up from where it was hit; the passer isn’t throwing again; caught, he runs on', () => {
    const p = up({ to: spot }), t = popUp(p, ALWAYS).state;
    expect(renderView(t, ALWAYS).ball.height).toBeCloseTo(ALWAYS.view.ball.catchYds);
    expect(renderView(t, ALWAYS).players.find((x) => x.role === 'QB')!.action).not.toBe('throw');
    const slow = fullConfig({ next: { ct: { enabled: true, tip: { chance: 1 }, calls: { run: { speedShare: 0.5, gatherMs: 500 } } } } });
    let kept = 0;
    for (let i = 1; i <= 80 && !kept; i++) { const s = lands('WR', i, slow); if (s.yac) { kept++; expect(s.yac.gather).toBeUndefined(); } }
    expect(kept).toBe(1);
  });
  it('each defender says once whether he plays the ball or the man', () => {
    const C = fullConfig({ next: { ct: { enabled: true, tip: { chance: 1 } } } });
    let tipped = 0;
    for (let seed = 1; seed <= 150; seed++) {
      let s = createPlay(C, { seed, down: 1, distance: 10, yardsToGoal: 60 }), was = 0;
      const first: PlayerInput[] = [{ type: 'callPlay', playId: PASSES[seed % PASSES.length]! }, { type: 'snap' }];
      for (let i = 0; i < 1500 && s.phase !== 'resolved'; i++) { s = step(s, i === 0 ? first : [], C); if (s.events.some((e) => e.type === 'tip')) was++; }
      if (!was) continue;
      tipped++;
      const who = (s.decisions ?? []).filter((d) => d[1] === 'catchPoint').map((d) => d[0]);
      expect(new Set(who).size).toBe(who.length);
    }
    expect(tipped).toBeGreaterThan(5);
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
