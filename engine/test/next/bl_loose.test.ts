import { describe, expect, it } from 'vitest';
import { createPlay, renderView, step, type PlayState, type ResolvedConfig, type SimEvent } from '../../src';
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
        expect(b.loose).toBe(true);
        expect(b.height).toBeGreaterThanOrEqual(0);
        if (was) {
          expect(Math.hypot(b.pos.x - was.x, b.pos.y - was.y)).toBeLessThan(0.8);
          expect(Math.abs(b.height - was.h)).toBeLessThan(0.6);
        }
        was = { ...b.pos, h: b.height };
      }
    }
  });

  it('a ball out of bounds stays with the offense', () => {
    const wild = fullConfig({ ...always, next: { bl: { enabled: true, pop: { squirtYps: 60, minUpYps: 8, maxUpYps: 9 }, bounce: { keep: 1 } } } });
    const out = SEEDS.map((seed) => run(seed, wild).end).filter((s) => s.loose?.recovery?.how === 'outOfBounds');
    expect(out.length).toBeGreaterThan(3);
    for (const s of out) expect(s.result!.kind).not.toBe('fumbleLost');
  });
});
