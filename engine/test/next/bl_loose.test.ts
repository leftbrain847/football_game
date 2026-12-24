import { describe, expect, it } from 'vitest';
import { createPlay, renderView, step, type PlayerInput, type PlayState, type ResolvedConfig, type SimEvent } from '../../src';
import { fullConfig } from '../helpers';

/** Every tackle jars it loose, so each snap that ends in one shows the ball live. */
const always = { yac: { fumbles: { chancePerTackle: 1, perBallSecurity: 0, perTacklerStrength: 0 } } };
const on = { next: { bl: { enabled: true } } };
const CFG = fullConfig({ ...always, ...on });

function run(seed: number, cfg: ResolvedConfig): { end: PlayState; events: SimEvent[]; states: PlayState[] } {
  let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  const events: SimEvent[] = [], states: PlayState[] = [s];
  s = step(s, seed % 2 ? [{ type: 'setRun', runId: cfg.run.plays[0]!.id, dir: 1 }, { type: 'snap' }] : [{ type: 'snap' }], cfg);
  for (let i = 0; i < 2000 && s.phase !== 'resolved'; i++) {
    events.push(...s.events);
    states.push(s);
    s = step(s, [], cfg);
  }
  events.push(...s.events);
  states.push(s);
  return { end: s, events, states };
}
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
const PLAYS = SEEDS.map((seed) => run(seed, CFG)).filter((p) => p.end.loose);

describe('a live loose ball (next.bl)', () => {
  it('off: nothing is loose, and its other numbers are never read', () => {
    const bent = fullConfig({ ...always, next: { bl: { maxMs: 1, pop: { heightYds: 9 }, recover: { fall: 0 } } } });
    for (const seed of SEEDS.slice(0, 20)) {
      const a = run(seed, fullConfig(always)), b = run(seed, bent);
      expect(b.end).toEqual(a.end);
      expect(b.events).toEqual(a.events);
      expect('loose' in a.end).toBe(false);
      expect(a.events.some((e) => e.type === 'looseBall')).toBe(false);
    }
  });

  it('on: the play is the same up to the fumble, which is as likely as before', () => {
    const base = fullConfig({ yac: { fumbles: { chancePerTackle: 0.3 } } }), live = fullConfig({ yac: { fumbles: { chancePerTackle: 0.3 } }, ...on });
    let fumbles = 0;
    for (const seed of SEEDS) {
      const a = run(seed, base), b = run(seed, live);
      const fa = a.events.filter((e) => e.type === 'fumble'), lb = b.events.filter((e) => e.type === 'looseBall');
      expect(lb.length).toBe(fa.length);
      if (fa[0] && lb[0]) {
        expect(lb[0].timeMs).toBe(fa[0].timeMs);
        fumbles++;
      } else expect(b.end).toEqual(a.end);
    }
    expect(fumbles).toBeGreaterThan(5);
  });

  it('the same snap replays bit for bit', () => {
    for (const seed of SEEDS.slice(0, 15)) expect(run(seed, CFG).end).toEqual(run(seed, CFG).end);
  });

  it('spots the ball where the old rule did, whoever recovers, and names him once', () => {
    expect(PLAYS.length).toBeGreaterThan(20);
    for (const seed of SEEDS) {
      const a = run(seed, fullConfig(always)), b = run(seed, CFG);
      if (!b.end.loose) continue;
      expect(b.end.ball).toEqual(a.end.ball);
      expect(b.end.result!.yards).toBe(a.end.result!.yards);
      const f = b.events.filter((e) => e.type === 'fumble');
      expect(f).toHaveLength(1);
      const by = f[0]!.type === 'fumble' ? f[0]!.recoveredById : '';
      expect(b.end.result!.kind === 'fumbleLost').toBe(b.end.disks.find((d) => d.id === by)!.side === 'defense');
      expect(b.end.loose!.recovery).not.toBeNull();
    }
  });

  it('gives the offense its usual share, on runs and on catches', () => {
    for (const odd of [0, 1]) {
      const ends = Array.from({ length: 300 }, (_, i) => run(2 * i + odd, CFG).end).filter((s) => s.loose);
      expect(ends.length).toBeGreaterThan(200);
      expect(ends.every((s) => s.call.type === (odd ? 'run' : 'pass'))).toBe(true);
      const share = ends.filter((s) => s.result!.kind !== 'fumbleLost').length / ends.length;
      expect(Math.abs(share - CFG.yac.fumbles.offenseRecoveryChance)).toBeLessThan(0.1);
    }
  });

  it('a side that always gets it always gets it', () => {
    for (const p of [0, 1]) {
      const cfg = fullConfig({ yac: { fumbles: { ...always.yac.fumbles, offenseRecoveryChance: p } }, ...on });
      const ends = SEEDS.map((seed) => run(seed, cfg).end).filter((s) => s.loose && s.loose.recovery!.how !== 'outOfBounds');
      expect(ends.length).toBeGreaterThan(20);
      expect(ends.every((s) => (s.result!.kind === 'fumbleLost') === (p === 0))).toBe(true);
    }
  });

  it('the offense getting it back reads exactly as the old rule had it, but for the time', () => {
    const old = fullConfig({ yac: { fumbles: { ...always.yac.fumbles, offenseRecoveryChance: 1 } } });
    let n = 0;
    for (const seed of SEEDS) {
      const a = run(seed, old).end.result!, s = run(seed, CFG).end;
      if (!s.loose || s.result!.kind === 'fumbleLost') continue;
      expect({ ...s.result!, timeMs: 0 }).toEqual({ ...a, timeMs: 0 });
      n++;
    }
    expect(n).toBeGreaterThan(10);
  });

  it('the two men in the hit stay down, and a press sends your man for it with no jump', () => {
    for (const p of PLAYS) expect([p.end.loose!.carrierId, p.end.loose!.tacklerId]).not.toContain(p.end.loose!.recovery!.playerId);
    let pressed = 0;
    for (const seed of SEEDS) {
      let s = createPlay(CFG, { seed, down: 1, distance: 10, yardsToGoal: 60 });
      s = step(s, [{ type: 'controlDefender', defenderId: s.disks.find((d) => d.role === 'LB')!.id }, { type: 'snap' }], CFG);
      while (s.phase !== 'resolved') {
        const loose = !!s.loose;
        s = step(s, loose ? [{ type: 'defAction' }] : [], CFG);
        if (loose) expect(s.events.some((e) => e.type === 'jump')).toBe(false);
        if (loose && s.human?.jump) pressed++;
      }
    }
    expect(pressed).toBeGreaterThan(0);
  });

  it('either side can win it, by falling, diving or scooping, inside the time', () => {
    const kinds = new Set(PLAYS.map((p) => p.end.result!.kind === 'fumbleLost'));
    expect(kinds.size).toBe(2);
    expect(new Set(PLAYS.map((p) => p.end.loose!.recovery!.how)).size).toBeGreaterThan(1);
    for (const p of PLAYS) {
      const [l] = p.events.filter((e) => e.type === 'looseBall'), [f] = p.events.filter((e) => e.type === 'fumble');
      const ms = f!.timeMs - l!.timeMs;
      expect(ms).toBeGreaterThanOrEqual(CFG.next.bl.recover.afterMs);
      expect(ms).toBeLessThanOrEqual(CFG.next.bl.maxMs + CFG.sim.tickMs);
    }
  });

  it('moves as a ball: it comes up off the ground, comes down, and never jumps', () => {
    for (const p of PLAYS) {
      const live = p.states.filter((s) => s.loose && s.phase === 'live');
      let was: { x: number; y: number; h: number } | null = null;
      for (const s of live) {
        const b = renderView(s, CFG).ball;
        expect(b.loose).toEqual({ carrierId: s.loose!.carrierId, tacklerId: s.loose!.tacklerId });
        expect(b.height).toBeGreaterThanOrEqual(0);
        if (was) {
          expect(Math.hypot(b.pos.x - was.x, b.pos.y - was.y)).toBeLessThan(0.8);
          expect(Math.abs(b.height - was.h)).toBeLessThan(0.6);
        }
        was = { ...b.pos, h: b.height };
      }
    }
  });

  it('on offense a press sends your nearest man, for a better share', () => {
    const gapOf = (s: PlayState): number => {
      const at = renderView(s, CFG).ball.pos, l = s.loose!;
      return Math.min(...s.disks.filter((d) => d.side === 'offense' && d.id !== l.carrierId).map((d) => Math.hypot(d.pos.x - at.x, d.pos.y - at.y)));
    };
    /** `within`: he presses once his nearest man is this near the ball (Infinity: mashing from the start). */
    const share = (within: number | null): number => {
      let n = 0, mine = 0;
      for (let seed = 1; seed <= 400; seed++) {
        let s = step(createPlay(CFG, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'snap' }], CFG);
        while (s.phase !== 'resolved') s = step(s, within !== null && s.loose && gapOf(s) <= within ? [{ type: 'move', move: 'truck' }] : [], CFG);
        if (!s.loose) continue;
        if (within === null) expect(s.loose.pressMs).toBeUndefined();
        n++;
        if (s.result!.kind !== 'fumbleLost') mine++;
      }
      expect(n).toBeGreaterThan(200);
      return mine / n;
    };
    const none = share(null), mash = share(Infinity), timed = share(2.4);
    expect(timed).toBeGreaterThan(none + 0.04);
    expect(Math.max(timed, mash)).toBeLessThan(none + 0.25);
  });

  it('a press on defense is worth less than one on offense, however often he presses', () => {
    let n = 0, kept = 0, usual = 0;
    for (let seed = 1; seed <= 300; seed++) for (const mash of [true, false]) {
      let s = step(createPlay(CFG, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'snap' }], CFG), took = false;
      while (s.phase !== 'resolved') {
        const inputs: PlayerInput[] = [];
        if (mash && s.loose) {
          const at = renderView(s, CFG).ball.pos, l = s.loose;
          if (!took) inputs.push({ type: 'controlDefender', defenderId: s.disks.filter((d) => d.side === 'defense' && d.id !== l.tacklerId).sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.y - at.y) - Math.hypot(b.pos.x - at.x, b.pos.y - at.y))[0]!.id });
          else inputs.push({ type: 'defAction' });
          took = true;
        }
        s = step(s, inputs, CFG);
      }
      if (!s.loose) continue;
      if (mash) { n++; if (s.result!.kind !== 'fumbleLost') kept++; } else if (s.result!.kind !== 'fumbleLost') usual++;
    }
    expect(n).toBeGreaterThan(150);
    expect(kept / n).toBeLessThan(usual / n);
    expect(kept / n).toBeGreaterThan(usual / n - 0.25);
  });

  it('drill rows keep the old instant rule: nobody there to win it', () => {
    const drill = { drill: { enabled: true } };
    let n = 0;
    for (const seed of SEEDS.slice(0, 20)) {
      const a = run(seed, fullConfig({ ...always, ...drill })), b = run(seed, fullConfig({ ...always, ...drill, ...on }));
      expect(b.end).toEqual(a.end);
      if (b.events.some((e) => e.type === 'fumble')) n++;
    }
    expect(n).toBeGreaterThan(3);
  });

  it('a ball out of bounds stays with the offense', () => {
    const wild = fullConfig({ ...always, next: { bl: { enabled: true, pop: { squirtYps: 60, minUpYps: 8, maxUpYps: 9 }, bounce: { keep: 1 } } } });
    const out = SEEDS.map((seed) => run(seed, wild).end).filter((s) => s.loose?.recovery?.how === 'outOfBounds');
    expect(out.length).toBeGreaterThan(3);
    for (const s of out) expect(s.result!.kind).not.toBe('fumbleLost');
  });
});
