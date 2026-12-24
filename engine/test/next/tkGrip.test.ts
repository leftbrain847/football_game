import { describe, expect, it } from 'vitest';
import { canMove, createPlay, fromJsonl, goalLineY, runPlay, speedScale, startMove, step, tackled, toJsonl, type DeepPartial, type GameConfig, type PlayerInput, type PlayState, type Ratings, type ResolvedConfig, type ScheduledInput, type Stone } from '../../src';
import { escapeChance, gripEdge, gripOrDown } from '../../src/sim/next/tk_grip';
import { SETUP, fullConfig, play } from '../helpers';

// Wraps, drags and gang tackles (`next.tk`, sim/next/tk_grip.ts).
const TK = (grip: object = {}): DeepPartial<GameConfig> => ({ next: { tk: { enabled: true, grip } } });
const on = fullConfig(TK()), off = fullConfig();
/** Always wrapped for this long, never loose. */
const held = (ms: number, more: object = {}, rest: DeepPartial<GameConfig> = {}): ResolvedConfig =>
  fullConfig({ yac: { fumbles: { enabled: false } }, ...rest, ...TK({ holdMs: ms, perEdgeMs: 0, spreadMs: 0, escape: 0, perEdgeEscape: 0, ...more }) });

interface Man { x?: number; y?: number; vy?: number; r?: Partial<Ratings>; lb?: number }
/** A back running upfield with one linebacker in front of him (and maybe a second man); everyone else out of the way. */
function scene(cfg: ResolvedConfig, c: Man = {}, t: Man = {}, second?: Man, yardsToGoal = 50): { s: PlayState; c: Stone; t: Stone } {
  const s0 = play(cfg, { ...SETUP, yardsToGoal });
  const at = { x: 26, y: s0.losY + 5 };
  const lbs = s0.disks.filter((d) => d.role === 'LB');
  const put = (d: Stone, m: Man, dy: number, vy: number): Stone => ({
    ...d, pos: { x: at.x + (m.x ?? 0), y: at.y + (m.y ?? dy) }, vel: { x: 0, y: m.vy ?? vy }, ratings: m.r ?? {}, ...(m.lb ? { body: { heightIn: 72, weightLb: m.lb } } : {}),
  });
  const rb = s0.disks.find((d) => d.role === 'RB')!;
  const disks = s0.disks.map((d, i): Stone =>
    d.id === rb.id ? put(d, c, 0, 7) : d.id === lbs[0]!.id ? put(d, t, 1.2, 0) : second && d.id === lbs[1]!.id ? put(d, second, 3, 0)
      : { ...d, pos: { x: 3 + (i % 11) * 0.8, y: 5 + Math.floor(i / 11) }, vel: { x: 0, y: 0 } });
  const by = (id: string): Stone => disks.find((d) => d.id === id)!;
  const s: PlayState = {
    ...s0, disks, phase: 'live', snapTimeMs: s0.timeMs, call: { type: 'run', runId: 'insideZone', dir: 1 }, line: null, events: [],
    ball: { status: 'held', carrierId: rb.id }, yac: { kind: 'run', lane: null, carrierId: rb.id, catchMs: s0.timeMs, catchYards: 0, targetId: rb.id, odds: null, bestY: at.y, bestMs: s0.timeMs },
  };
  return { s, c: by(rb.id), t: by(lbs[0]!.id) };
}
const wrap = (cfg: ResolvedConfig, x: ReturnType<typeof scene>): PlayState => gripOrDown(x.s, x.c, x.t, cfg, 'wrap', true, tackled);
/** Play it out; every state on the way. */
function out(s: PlayState, cfg: ResolvedConfig, n = 60): PlayState[] {
  const all = [s];
  while (all.length < n && all[all.length - 1]!.phase === 'live') all.push(step(all[all.length - 1]!, [], cfg));
  return all;
}
const last = <T>(xs: T[]): T => xs[xs.length - 1]!;

const PLAYS = ['insideZone', 'outsideZone', 'power', 'counter'];
/** A real snap: a run by the engine, or a pass. */
const snap = (cfg: ResolvedConfig, seed: number, more: ScheduledInput[] = []) =>
  runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 60 }, inputs: [...(seed % 2 ? [{ tick: 0, input: { type: 'setRun', runId: PLAYS[seed % 4]!, dir: 1 } as PlayerInput }] : []), { tick: 1, input: { type: 'snap' } }, ...more] });

describe('wraps and drags: off means off', () => {
  it('nothing in the slot is read: the same plays whatever its numbers', () => {
    const odd = fullConfig({ next: { tk: { enabled: false, grip: { holdMs: 5000, slow: 1, escape: 1 } } } });
    for (let seed = 1; seed <= 24; seed++) {
      const a = snap(off, seed), b = snap(odd, seed);
      expect(b.log.ticks).toEqual(a.log.ticks);
      expect(b.state).toEqual(a.state);
      expect(a.log.ticks.some((t) => t.events.some((e) => e.type === 'wrap'))).toBe(false);
      expect(a.state.yac && 'grip' in a.state.yac).toBeFalsy();
    }
  });
});

describe('wraps and drags: on', () => {
  it('wrapped, he is slowed at once and dragged on, the tackler on him, then goes down at his furthest', () => {
    const cfg = held(500), x = scene(cfg);
    const all = out(wrap(cfg, x), cfg);
    const first = all[0]!, end = last(all);
    expect(first.phase).toBe('live');
    expect(last(first.events)).toMatchObject({ type: 'wrap', tacklerId: x.t.id, carrierId: x.c.id, holders: 1 });
    for (const s of all.slice(3, -1)) {
      const c = s.disks.find((d) => d.id === x.c.id)!, t = s.disks.find((d) => d.id === x.t.id)!;
      expect(Math.hypot(c.vel.x, c.vel.y)).toBeLessThan(4);
      expect(Math.hypot(c.pos.x - t.pos.x, c.pos.y - t.pos.y)).toBeLessThan(1.3);
      expect(speedScale(c, s.timeMs, cfg, s.yac)).toBeLessThan(0.5);
    }
    expect(end.result).toMatchObject({ reason: 'tackle', tacklerId: x.t.id });
    expect(end.timeMs - first.timeMs).toBe(500);
    const body = end.disks.find((d) => d.id === x.c.id)!;
    expect(body.pos.y).toBeGreaterThan(x.c.pos.y + 0.3);
    expect(end.losY + end.result!.yards).toBeGreaterThanOrEqual(body.pos.y);
    expect(end.yac?.grip).toBeUndefined();
  });

  it('a stronger, heavier or faster back is held worse; a better tackler holds better', () => {
    const e = (c: Man, t: Man = {}): number => { const x = scene(on, c, t); return gripEdge(x.c, x.t, on); };
    const even = e({});
    expect(e({ r: { strength: 90 } })).toBeGreaterThan(even);
    expect(e({ lb: 250 })).toBeGreaterThan(e({ lb: 190 }));
    expect(e({ vy: 3 })).toBeLessThan(even);
    expect(e({}, { r: { tackling: 95 } })).toBeLessThan(even);
    expect(e({}, { y: -1.2 })).toBeGreaterThan(even);
    const G = on.next.tk.grip;
    expect(escapeChance(1, G)).toBeGreaterThan(escapeChance(0, G));
    expect(escapeChance(-5, G)).toBe(0);
    expect(escapeChance(9, G)).toBe(G.maxEscape);
  });

  it('over many rolls a power back drags further and longer than a small one', () => {
    const cfg = fullConfig({ moves: { enabled: false }, ...TK({ escape: 0, perEdgeEscape: 0 }) });
    const far = (c: Man): number => {
      let y = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const x = scene(cfg, c);
        const end = last(out(wrap(cfg, { ...x, s: { ...x.s, rng: seed * 7919 } }), cfg));
        y += end.result!.yards;
      }
      return y / 60;
    };
    expect(far({ lb: 245, r: { strength: 90 } })).toBeGreaterThan(far({ lb: 185, r: { strength: 30 } }) + 0.5);
  });

  it('help arriving ends it: the second man joins, is named on the tackle, and the hold is cut short', () => {
    const cfg = held(1000), alone = out(wrap(cfg, scene(cfg)), cfg);
    const x = scene(cfg, {}, {}, { x: 0.5, y: 2 });
    const all = out(wrap(cfg, x), cfg), end = last(all);
    const join = all.flatMap((s) => s.events).find((e) => e.type === 'wrap' && e.holders === 2);
    expect(join).toBeDefined();
    expect(end.timeMs).toBeLessThanOrEqual(join!.timeMs + cfg.next.tk.grip.helpMs + cfg.sim.tickMs);
    expect(end.timeMs).toBeLessThan(last(alone).timeMs);
    const t = end.events.find((e) => e.type === 'tackle')!;
    expect(t).toMatchObject({ tacklerId: x.t.id, helperIds: [(join as { tacklerId: string }).tacklerId] });
  });

  it('alone and beaten, the tackler loses him: a broken tackle, and he runs on', () => {
    const cfg = held(300, { escape: 1, maxEscape: 1 }), x = scene(cfg);
    const all = out(wrap(cfg, x), cfg, 12);
    const i = all.findIndex((s) => s.events.some((e) => e.type === 'brokenTackle' && e.defenderId === x.t.id));
    expect(i).toBeGreaterThan(0);
    expect(all[i]!.phase).toBe('live');
    expect(all[i]!.yac!.grip).toBeUndefined();
  });

  it('no ground is lost: driven back while held, he is spotted at the furthest he got', () => {
    const cfg = held(400), x = scene(cfg);
    let s = wrap(cfg, x);
    for (let i = 0; i < 3; i++) s = step(s, [], cfg);
    const best = s.yac!.grip!.bestY;
    s = { ...s, disks: s.disks.map((d) => (d.id === x.c.id ? { ...d, pos: { x: d.pos.x, y: d.pos.y - 2 }, vel: { x: 0, y: 0 } } : d)) };
    const end = last(out(s, cfg));
    expect(end.losY + end.result!.yards).toBeGreaterThanOrEqual(best);
  });

  it('dragged over the goal line is a touchdown', () => {
    const cfg = held(900, { slow: 0.5, minSlow: 0.5, perEdgeSlow: 0 }), x = scene(cfg, {}, {}, undefined, 6);
    expect(goalLineY(cfg.sport) - x.c.pos.y).toBeCloseTo(1, 6);
    expect(last(out(wrap(cfg, x), cfg)).result).toMatchObject({ reason: 'touchdown', outcome: 'touchdown' });
  });

  it('a big hit, a dive and an arm out of a block still bring him down at once', () => {
    const x = scene(on);
    expect(gripOrDown(x.s, x.c, x.t, on, 'hit', true, tackled).phase).toBe('resolved');
    expect(gripOrDown(x.s, x.c, x.t, on, 'dive', true, tackled).phase).toBe('resolved');
    expect(gripOrDown(x.s, x.c, x.t, on, 'wrap', false, tackled).phase).toBe('resolved');
  });

  it('in his arms: no juke, hurdle, burst or slide; a truck can beat him, at a price if it fails', () => {
    const cfg = held(600), s = wrap(cfg, scene(cfg));
    for (const m of ['juke', 'hurdle', 'burst', 'slide'] as const) expect(canMove(s, cfg, m)).toBe(false);
    expect(canMove(s, cfg, 'truck')).toBe(true);
    let beat = 0, lost = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const m = startMove({ ...s, rng: seed * 104729 }, 'truck', undefined, cfg);
      const next = step({ ...m, events: [] }, [], cfg);
      if (m.moves!.active!.outcome === 'beat') { beat++; expect(next.yac!.grip).toBeUndefined(); }
      else { lost++; expect(next.yac!.grip!.downAtMs).toBeLessThanOrEqual(s.timeMs + cfg.next.tk.grip.failMs); }
    }
    expect(beat).toBeGreaterThan(5);
    expect(lost).toBeGreaterThan(beat);
  });

  it('whole snaps: they happen, always end, and a logged one replays bit for bit', () => {
    let wraps = 0, gangs = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const more: ScheduledInput[] = seed % 3 ? [] : [30, 34, 38, 42, 46].map((tick) => ({ tick, input: { type: 'move', move: 'truck' } as PlayerInput }));
      const r = snap(on, seed, more), ev = r.log.ticks.flatMap((t) => t.events);
      expect(r.state.phase).toBe('resolved');
      expect(r.state.disks.every((d) => Number.isFinite(d.pos.x + d.pos.y + d.vel.x + d.vel.y))).toBe(true);
      wraps += ev.filter((e) => e.type === 'wrap' && e.holders === 1).length;
      gangs += ev.filter((e) => e.type === 'tackle' && e.helperIds?.length).length;
      // Replayed from its log alone, through the text it is stored as.
      const log = fromJsonl(toJsonl(r.log)), cfg = log.header.config;
      let s = createPlay(cfg, log.header.setup);
      for (const t of log.ticks) {
        s = step(s, t.inputs, cfg);
        expect(s.events).toEqual(t.events);
      }
      expect(s).toEqual(r.state);
    }
    expect(wraps).toBeGreaterThan(10);
    expect(gangs).toBeGreaterThan(3);
  });
});
