/** The engine's own passer on his feet (`next.mq`, sim/next/mq_feet.ts): off a free rusher, and out through a lane. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, callDefense, createPlay, defenseLayer, resolveConfig, step, type DeepPartial, type LayeredConfig, type PlayState, type ResolvedConfig, type SimEvent } from '../../src';
import { escapeLane, passerFeet, wayOut } from '../../src/sim/next/mq_feet';

const ON: DeepPartial<LayeredConfig> = { next: { mq: { enabled: true } } };
const POCKET: DeepPartial<LayeredConfig> = { next: { mq: { enabled: true }, ol: { enabled: true } } };
const PASSES = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => p.type === 'pass');

/** Pass `seed` against the coordinator's call, every state seen. */
function pass(seed: number, layer: DeepPartial<LayeredConfig>, see: (s: PlayState, cfg: ResolvedConfig) => void = () => {}): { end: PlayState; events: SimEvent[] } {
  const sit = { down: 1 + (seed % 3), distance: 10, yardsToGoal: 60 };
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG, defenseLayer(callDefense(sit, DEFAULT_GAME_CONFIG, seed)), layer);
  let s = createPlay(cfg, { seed, ...sit });
  const events: SimEvent[] = [];
  for (let t = 0; t < 2000 && s.phase !== 'resolved'; t++) {
    s = step(s, t === 0 ? [{ type: 'callPlay', playId: PASSES[seed % PASSES.length]!.id }] : t === 1 ? [{ type: 'snap' }] : [], cfg);
    events.push(...s.events);
    see(s, cfg);
  }
  return { end: s, events };
}

const passer = (s: PlayState) => s.disks.find((d) => d.role === 'QB')!;

/** A passer on his drop's end with these rushers free (x across from him, y from him), everyone else a long way off. */
function pocket(free: { x: number; y: number; vx?: number; vy?: number }[], layer = ON): { s: PlayState; cfg: ResolvedConfig } {
  let at: PlayState | null = null, cfg!: ResolvedConfig;
  pass(3, layer, (s, c) => { cfg = c; if (!at && s.phase === 'live' && s.ball.status === 'held' && s.timeMs - (s.snapTimeMs ?? 0) >= 1400) at = s; });
  const s0 = at! as PlayState, qb = passer(s0);
  const ids = s0.line!.rushers.slice(0, free.length);
  const disks = s0.disks.map((d) => {
    const i = ids.indexOf(d.id);
    if (i >= 0) return { ...d, pos: { x: qb.pos.x + free[i]!.x, y: qb.pos.y + free[i]!.y }, vel: { x: free[i]!.vx ?? 0, y: free[i]!.vy ?? 0 } };
    return d.side === 'defense' ? { ...d, pos: { x: d.pos.x, y: s0.losY + 25 } } : d;
  });
  const { move: _, ...rest } = s0.qb;
  return { cfg, s: { ...s0, disks, line: { ...s0.line!, rushers: ids, engagements: [] }, qb: { ...rest, windup: null } } };
}

describe('his feet', () => {
  it('off, or a person\'s passer: nothing moves', () => {
    const { s } = pocket([{ x: 3, y: 1 }]);
    expect(passerFeet(s, resolveConfig(DEFAULT_GAME_CONFIG))).toBe(s);
    expect(passerFeet(s, resolveConfig(DEFAULT_GAME_CONFIG, ON, { qb: { policy: 'player' } }))).toBe(s);
  });

  it('go away from the side a free man comes from, and stay put with nobody near', () => {
    for (const side of [1, -1]) {
      const { s, cfg } = pocket([{ x: 2.5 * side, y: 0.5, vx: -6 * side }]);
      expect(wayOut(s, passer(s), cfg).x * side).toBeLessThan(0);
      expect(passerFeet(s, cfg).qb.move).toBeDefined();
    }
    const far = pocket([{ x: 12, y: 12 }], { next: { mq: { enabled: true, escape: { fromMs: 1e9 } } } });
    expect(passerFeet(far.s, far.cfg)).toBe(far.s);
  });

  it('never step into the line', () => {
    const { s, cfg } = pocket([{ x: 0, y: -2, vy: 6 }]);
    const qb = passer(s), near = { ...qb, pos: { ...qb.pos, y: s.losY - cfg.next.mq.feet.lineYds } };
    expect(wayOut({ ...s, disks: s.disks.map((d) => (d.id === qb.id ? near : d)) }, near, cfg).y).toBeLessThanOrEqual(0);
  });

  it('take a lane that is open, and none when every way is shut', () => {
    const { s, cfg } = pocket([{ x: 14, y: 10 }]);
    expect(escapeLane(s, passer(s), cfg)!.y).toBeGreaterThan(0);
    const wall = pocket([{ x: 0, y: 7 }, { x: 4, y: 7 }, { x: -4, y: 7 }]);
    expect(escapeLane(wall.s, passer(wall.s), wall.cfg)).toBeNull();
  });
});

describe('whole plays', () => {
  it('off, its numbers are never read: the same plays tick for tick', () => {
    const odd: DeepPartial<LayeredConfig> = { next: { mq: { enabled: false, feet: { fromMs: 0, feelYds: 99 }, escape: { fromMs: 0 } } } };
    for (let seed = 1; seed <= 24; seed++) {
      const seen: unknown[] = [];
      pass(seed, {}, (s) => seen.push([s.disks, s.ball, s.qb, s.rng]));
      let k = 0;
      pass(seed, odd, (s) => expect([s.disks, s.ball, s.qb, s.rng]).toEqual(seen[k++]));
      expect(k).toBe(seen.length);
    }
  }, 60_000);

  it('alone it holds up, and with scrambles off by rule he never runs for it', () => {
    const noRuns: DeepPartial<LayeredConfig> = { ...POCKET, qb: { scramble: { enabled: false } } };
    for (let seed = 1; seed <= 40; seed++) {
      const a = pass(seed, ON);
      expect(a.end.phase).toBe('resolved');
      if (seed % 5 === 0) expect(pass(seed, ON).end).toEqual(a.end);
      expect(pass(seed, noRuns, (s) => expect(s.qb.escaping ?? false).toBe(false)).events.some((e) => e.type === 'scramble')).toBe(false);
    }
  }, 60_000);

  it('the same snap twice is the same snap, and he both moves and gets away', () => {
    let moved = 0, ran = 0, gained = 0;
    const lost = new Set<number>();
    for (let seed = 1; seed <= 160; seed++) {
      let mv = false;
      const a = pass(seed, POCKET, (s) => { mv ||= !!s.qb.move && (s.qb.move.x !== 0 || s.qb.move.y !== 0); });
      expect(a.end.phase).toBe('resolved');
      if (seed % 8 === 0) expect(pass(seed, POCKET).end).toEqual(a.end);
      if (mv) moved++;
      if (a.events.some((e) => e.type === 'scramble')) { ran++; gained += a.end.result!.yards; }
      if (a.end.result!.reason === 'sack') lost.add(Math.round(-a.end.result!.yards));
    }
    expect(moved).toBeGreaterThan(20);
    expect(ran).toBeGreaterThan(2);
    // A scramble gains ground (today's runs sideways and loses about 5), and sacks come at more than one depth.
    expect(gained / ran).toBeGreaterThan(2);
    expect(lost.size).toBeGreaterThan(1);
  }, 60_000);
});
