import { describe, expect, it } from 'vitest';
import { applyHumanInputs, applyPlay, createPlay, fromJsonl, playFacts, playSetupOf, renderView, runPlay, sack, startSeries, step, toJsonl, type DeepPartial, type GameConfig, type PlayerInput, type PlayState, type ResolvedConfig, type ScheduledInput, type Stone } from '../../src';
import { graspOrSack, graspThrow, graspTick, sackNow, stripChance } from '../../src/sim/next/tk_sack';
import { SETUP, fullConfig, play } from '../helpers';

// In the grasp (`next.tk.sack`, sim/next/tk_sack.ts).
const TK = (sackCfg: object = {}, more: DeepPartial<GameConfig> = {}): DeepPartial<GameConfig> => ({ ...more, next: { tk: { enabled: true, sack: sackCfg } } });
const on = fullConfig(TK());
/** Always held this long, never loose, the ball never out. */
const held = (ms: number, sackCfg: object = {}): ResolvedConfig => fullConfig(TK({ holdMs: ms, perEdgeMs: 0, spreadMs: 0, escape: 0, perEdgeEscape: 0, stripFactor: 0, ...sackCfg }, { qb: { policy: 'player' } }));

/** The passer with the ball six yards deep, an end arriving slowly from the front, everyone else far away. */
function pocket(cfg: ResolvedConfig, rusher: { x?: number; y?: number; vy?: number } = {}, yardsToGoal = 50): { s: PlayState; qb: Stone; r: Stone; ids: string[] } {
  const s0 = play(cfg, { ...SETUP, yardsToGoal });
  const at = { x: 26, y: s0.losY - 6 };
  const dl = s0.disks.filter((d) => d.role === 'DL').map((d) => d.id), q = s0.disks.find((d) => d.role === 'QB')!;
  const disks = s0.disks.map((d, i): Stone =>
    d.id === q.id ? { ...d, pos: at, vel: { x: 0, y: 0 } }
      : d.id === dl[0] ? { ...d, pos: { x: at.x + (rusher.x ?? 0), y: at.y + (rusher.y ?? 1.2) }, vel: { x: 0, y: rusher.vy ?? 0 } }
        : { ...d, pos: { x: 3 + (i % 11) * 1.2, y: s0.losY + 20 + 2 * Math.floor(i / 11) }, vel: { x: 0, y: 0 }, path: null });
  const s: PlayState = { ...s0, disks, phase: 'live', snapTimeMs: s0.timeMs, events: [], line: { mode: 'pass', rushers: dl, assignments: {}, engagements: [], freeUntil: {} } };
  return { s, qb: disks.find((d) => d.id === q.id)!, r: disks.find((d) => d.id === dl[0])!, ids: dl };
}
const grab = (cfg: ResolvedConfig, p: ReturnType<typeof pocket>): PlayState => graspOrSack(p.s, p.qb, p.r, cfg, sack);
const seeds = (n: number): number[] => Array.from({ length: n }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0);
const snap = (cfg: ResolvedConfig, seed: number, inputs: ScheduledInput[] = []) => runPlay({ config: cfg, setup: { ...SETUP, seed, down: 3, yardsToGoal: 70 }, inputs: [{ tick: 1, input: { type: 'snap' } }, ...inputs] });

describe('in the grasp', () => {
  it('even a passer on the run is stopped: his speed goes in his arms', () => {
    const cfg = held(500), p = pocket(cfg), far = (hold: boolean): number => {
      let s: PlayState = { ...(hold ? grab(cfg, p) : { ...p.s, line: null }), qb: { ...p.s.qb, move: { x: 1, y: 0 } } };
      for (let i = 0; i < 8; i++) s = step(s, [], cfg);
      return s.disks.find((d) => d.id === p.qb.id)!.pos.x - p.qb.pos.x;
    };
    expect(far(true)).toBeLessThan(0.6 * far(false));
    // Eased, not stopped dead: a passer grabbed on the run is slower every tick, still moving on the first.
    const run = { ...p.qb, vel: { x: 4.5, y: 0 } };
    let s = graspOrSack({ ...p.s, disks: p.s.disks.map((d) => (d.id === run.id ? run : d)), qb: { ...p.s.qb, move: { x: 1, y: 0 } } }, run, p.r, cfg, sack);
    const v: number[] = [];
    for (let i = 0; i < 4; i++) { s = step(s, [], cfg); v.push(s.disks.find((d) => d.id === run.id)!.vel.x); }
    expect(v[0]!).toBeGreaterThan(1);
    expect(v[0]!).toBeLessThan(4.5);
    expect(v[3]!).toBeLessThan(1);
  });

  it('held: still up, dragged slowly, the rusher on him, then sacked by the man who had him', () => {
    const cfg = held(400), p = pocket(cfg);
    let s = grab(cfg, p);
    expect(s.phase).toBe('live');
    expect(s.events.at(-1)).toMatchObject({ type: 'wrap', tacklerId: p.r.id, carrierId: p.qb.id });
    const t0 = s.timeMs;
    s = { ...s, qb: { ...s.qb, move: { x: 1, y: 0 } } };
    while (s.phase === 'live' && s.timeMs < t0 + 2000) {
      s = step(s, [], cfg);
      const q = s.disks.find((d) => d.id === p.qb.id)!, r = s.disks.find((d) => d.id === p.r.id)!;
      expect(Math.hypot(q.vel.x, q.vel.y)).toBeLessThan(2.6);
      if (s.phase === 'live') expect(renderView(s, cfg).players.find((d) => d.id === p.r.id)!.action).toBe('engaged');
      expect(Math.hypot(q.pos.x - r.pos.x, q.pos.y - r.pos.y)).toBeLessThan(1.25);
    }
    expect(s.timeMs - t0).toBe(400);
    expect(s.result).toMatchObject({ kind: 'sack', tacklerId: p.r.id });
    expect(s.grasp).toBeUndefined();
  });

  it('a hard hit or a second man puts him down at once', () => {
    const cfg = held(700), fast = pocket(cfg, { y: 1.5, vy: -12 });
    expect(graspOrSack(fast.s, fast.qb, fast.r, cfg, sack).result!.kind).toBe('sack');
    const p = pocket(cfg), s = grab(cfg, p), second = s.disks.find((d) => d.id === p.ids[1])!;
    const end = graspOrSack(s, p.qb, second, cfg, sack);
    expect(end.result).toMatchObject({ kind: 'sack', tacklerId: p.r.id });
    // The harder second man's hit is what may knock it out.
    const loose = fullConfig(TK({ stripFactor: 6, maxStrip: 1 })), runner = { ...second, pos: { x: p.qb.pos.x, y: p.qb.pos.y + 1.2 }, vel: { x: 0, y: -14 } };
    const outs = (r2: Stone): number => seeds(600).filter((rng) => graspOrSack({ ...s, rng }, p.qb, r2, loose, sack).events.some((e) => e.type === 'fumble')).length;
    expect(outs(runner)).toBeGreaterThan(1.5 * outs({ ...runner, vel: { x: 0, y: 0 } }));
  });

  it('a throw still gets out, unless his arm is hit; he can no longer run', () => {
    const cfg = held(600, { armHit: 0.45 }), p = pocket(cfg), s = grab(cfg, p);
    const to = s.disks.find((d) => d.role === 'WR')!.id;
    let away = 0;
    for (const rng of seeds(400)) {
      const n = step({ ...s, rng }, [{ type: 'throw', receiverId: to }], cfg);
      if (n.phase === 'live') { away++; expect(n.ball.status).toBe('inFlight'); expect(step(n, [], cfg).grasp).toBeUndefined(); }
      else expect(n.result!.kind).toBe('sack');
    }
    expect(away / 400).toBeCloseTo(0.55, 1);
    const ran = step(s, [{ type: 'scramble' }], cfg);
    expect(ran.yac).toBeNull();
    expect(ran.grasp).toBeDefined();
    // Not in anyone's arms, a throw never asks.
    const thrown = step({ ...p.s, line: null }, [{ type: 'throw', receiverId: to }], cfg);
    expect(graspThrow(p.s, thrown, cfg, sack)).toBe(thrown);
  });

  it('one throw, one risk: two in a tick are never both a throw and a sack, and a throw to nobody costs nothing', () => {
    const p = pocket(held(600, { armHit: 0.5 })), cfg = held(600, { armHit: 0.5 }), s = grab(cfg, p);
    const [a, b] = s.disks.filter((d) => d.role === 'WR').map((d) => d.id), ol = s.disks.find((d) => d.role === 'OL')!.id;
    let sacks = 0;
    for (const rng of seeds(300)) {
      const n = step({ ...s, rng }, [{ type: 'throw', receiverId: a! }, { type: 'throw', receiverId: b! }], cfg);
      const threw = n.events.some((e) => e.type === 'throw'), down = n.events.some((e) => e.type === 'sack');
      expect(threw).not.toBe(down);
      expect(n.grasp).toBeUndefined();
      if (down) sacks++;
      const nobody = step({ ...s, rng }, [{ type: 'throw', receiverId: ol }], cfg);
      expect(nobody.phase).toBe('live');
      expect(nobody.grasp).toBeDefined();
    }
    expect(sacks / 300).toBeCloseTo(0.5, 1);
  });

  it('his arm hit, the ball comes out more often than when he just goes down; thrown away, the hold is over', () => {
    const cfg = held(600, { armHit: 1, armStrip: 3, stripFactor: 8, maxStrip: 1 }), p = pocket(cfg), s = grab(cfg, p), to = s.disks.find((d) => d.role === 'WR')!.id;
    const fum = (f: (x: PlayState) => PlayState): number => seeds(500).filter((rng) => f({ ...s, rng }).events.some((e) => e.type === 'fumble')).length;
    expect(fum((x) => step(x, [{ type: 'throw', receiverId: to }], cfg))).toBeGreaterThan(2 * fum((x) => sackNow(x, p.qb, p.r, 0, cfg, sack)));
    const safe = held(600, { armHit: 0 }), away = step(grab(safe, p), [{ type: 'throwAway' }], safe);
    expect(away.result!.reason).toBe('throwaway');
    expect(away.grasp).toBeUndefined();
  });

  it('grabbed as he winds up, that throw is off, so shaken free he never fires a stale one', () => {
    const cfg = held(400), p = pocket(cfg), to = p.s.disks.find((d) => d.role === 'WR')!;
    const s = grab(cfg, { ...p, s: { ...p.s, qb: { ...p.s.qb, windup: { targetId: to.id, aim: { ...to.pos }, arriveMs: p.s.timeMs + 900, releaseAtMs: p.s.timeMs + 100 } } } });
    expect(s.qb.windup).toBeNull();
  });

  it('dragged up to the line he is down there, never a runner in a man\u2019s arms', () => {
    const cfg = held(700), p = pocket(cfg), q = { ...p.qb, pos: { x: 26, y: p.s.losY - 0.1 } }, r1 = { ...p.r, pos: { x: 26, y: p.s.losY + 1 } };
    let s = graspOrSack({ ...p.s, disks: p.s.disks.map((d) => (d.id === q.id ? q : d.id === r1.id ? r1 : d)), qb: { ...p.s.qb, move: { x: 0, y: 1 } } }, q, r1, cfg, sack);
    for (let i = 0; i < 6 && s.phase === 'live'; i++) s = step(s, [], cfg);
    expect(s.yac).toBeNull();
    expect(s.result!.reason).toBe('sack');
    expect(s.result!.yards).toBe(0);
  });

  it('shaken off: the rusher is out of it for a moment and the play goes on', () => {
    const cfg = held(200, { escape: 1, maxEscape: 1 }), p = pocket(cfg);
    let s = grab(cfg, p);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) { s = step(s, [], cfg); seen.push(...s.events.map((e) => e.type)); }
    expect(s.phase).toBe('live');
    expect(s.grasp).toBeUndefined();
    expect(s.disks.find((d) => d.id === p.r.id)!.stunUntilMs).toBeGreaterThan(s.timeMs);
    // Nobody broke a tackle: that is a runner's.
    expect(seen).toContain('shakeOff');
    expect(seen).not.toContain('brokenTackle');
  });

  it('nobody blocks the man who has him, and a stunned or beaten rusher lets go', () => {
    const cfg = held(600), p = pocket(cfg);
    const line = { ...p.s.line!, engagements: [{ rusherId: p.r.id, blockerIds: ['o6'], contact: { x: 26, y: 40 }, sinceMs: 0, drive: null }] };
    const s = grab(cfg, { ...p, s: { ...p.s, line } });
    expect(s.line!.engagements).toHaveLength(0);
    expect(s.line!.freeUntil[p.r.id]).toBeGreaterThan(s.timeMs + 600);
    const beaten = { ...s, disks: s.disks.map((d) => (d.id === p.r.id ? { ...d, stunUntilMs: s.timeMs + 500 } : d)) };
    expect(graspTick(beaten, cfg, sack).grasp).toBeUndefined();
  });
});

describe('the ball comes out', () => {
  it('likelier the harder he is hit and from behind; a secure passer less; never past the cap', () => {
    const p = pocket(on), behind = { ...p.r, pos: { x: p.r.pos.x, y: p.qb.pos.y - 1 } };
    const base = stripChance(p.qb, p.r, 0, on);
    expect(base).toBeGreaterThan(0.03);
    expect(stripChance(p.qb, p.r, 1, on)).toBeGreaterThan(1.5 * base);
    expect(stripChance(p.qb, behind, 0, on)).toBeCloseTo(base * on.next.tk.sack.blindFactor, 9);
    expect(stripChance({ ...p.qb, ratings: { ballSecurity: 95 } }, p.r, 0, on)).toBeLessThan(base);
    expect(stripChance(p.qb, behind, 1, fullConfig(TK({ stripFactor: 100 })))).toBe(on.next.tk.sack.maxStrip);
    expect(stripChance(p.qb, p.r, 1, fullConfig({ ...TK(), yac: { fumbles: { enabled: false } } }))).toBe(0);
  });

  it('as often as it says; lost, it is their ball where he went down; kept, it is a sack', () => {
    const cfg = fullConfig(TK({ stripFactor: 20, maxStrip: 1 })), p = pocket(cfg), want = stripChance(p.qb, p.r, 0, cfg);
    let out = 0, lost = 0;
    for (const rng of seeds(1000)) {
      const s = sackNow({ ...p.s, rng }, p.qb, p.r, 0, cfg, sack);
      const f = s.events.find((e) => e.type === 'fumble');
      expect(s.events.filter((e) => e.type === 'sack')).toHaveLength(1);
      expect(s.result!.yards).toBeCloseTo(-6, 9);
      if (!f) { expect(s.result!.kind).toBe('sack'); continue; }
      out++;
      if (s.result!.kind === 'fumbleLost') { lost++; expect(s.result).toMatchObject({ reason: 'sack', tacklerId: p.r.id, winnerId: p.r.id, targetId: p.qb.id }); expect(playFacts(s, cfg)).toMatchObject({ sack: true, fumbleLost: true }); expect(f).toMatchObject({ carrierId: p.qb.id, recoveredById: p.r.id }); } else expect(s.result!.kind).toBe('sack');
    }
    expect(Math.abs(out / 1000 - want)).toBeLessThan(0.05);
    expect(lost / out).toBeGreaterThan(0.4);
    expect(lost / out).toBeLessThan(0.6);
  });

  it('through the series: the other team takes over at the spot; in his own end zone it stays a safety', () => {
    const cfg = fullConfig(TK({ stripFactor: 1000, maxStrip: 1 }, { yac: { fumbles: { offenseRecoveryChance: 0 } } }));
    const series = startSeries(cfg), drive = series.drive, p = pocket(cfg, {}, drive.yardsToGoal);
    expect(playSetupOf(series, 1).yardsToGoal).toBe(drive.yardsToGoal);
    const after = applyPlay(series, sackNow(p.s, p.qb, p.r, 0, cfg, sack), cfg);
    expect(after.last!.outcome).toBe('fumbleLost');
    expect(after.drive.offense).not.toBe(drive.offense);
    expect(after.drive.yardsToGoal).toBeCloseTo(cfg.sport.field.lengthYds - drive.yardsToGoal - 6, 6);
    const own = pocket(cfg, {}, 97), end = sackNow(own.s, own.qb, own.r, 0, cfg, sack);
    expect(end.result!.kind).toBe('sack');
    expect(end.events.some((e) => e.type === 'fumble')).toBe(false);
  });
});

describe('your own defender', () => {
  it('a dive that lands can strip it too; holding him already, there is nothing to dive at', () => {
    const cfg = fullConfig(TK({ stripFactor: 1000, maxStrip: 1 }, { defender: { dive: { minChance: 1, maxChance: 1 } } })), p = pocket(cfg);
    const me = (s: PlayState, id: string): PlayState => ({ ...s, human: { id, steer: { x: 0, y: 0 }, jump: null, moveReadyMs: 0 } });
    expect(applyHumanInputs(me(p.s, p.r.id), [{ type: 'defAction' }], cfg).events.some((e) => e.type === 'fumble')).toBe(true);
    const g = me(grab(held(600), p), p.r.id);
    expect(applyHumanInputs(g, [{ type: 'defAction' }], cfg)).toBe(g);
  });
});

describe('whole snaps', () => {
  it('off, none of its numbers matter', () => {
    const off = fullConfig(), odd = fullConfig({ next: { tk: { enabled: false, sack: { holdMs: 5000, stripFactor: 99 } } } });
    for (let seed = 1; seed <= 24; seed++) expect(snap(odd, seed).log.ticks).toEqual(snap(off, seed).log.ticks);
  });
  it('on: some are held, all end, sacks stay about as common, every snap replays bit for bit', () => {
    let wraps = 0, now = 0, before = 0;
    for (let seed = 1; seed <= 250; seed++) {
      const r = snap(on, seed);
      expect(r.state.phase).toBe('resolved');
      expect(r.state.grasp).toBeUndefined();
      if (r.log.ticks.some((t) => t.events.some((e) => e.type === 'wrap' && e.carrierId === 'o0'))) wraps++;
      if (r.state.result!.reason === 'sack') now++;
      if (snap(fullConfig(), seed).state.result!.reason === 'sack') before++;
      if (seed % 4) continue;
      const log = fromJsonl(toJsonl(r.log));
      let s = createPlay(log.header.config, log.header.setup);
      for (const t of log.ticks) s = step(s, t.inputs as PlayerInput[], log.header.config);
      expect(s).toEqual(r.state);
    }
    expect(wraps).toBeGreaterThan(3);
    expect(before).toBeGreaterThan(8);
    expect(Math.abs(now - before)).toBeLessThanOrEqual(0.35 * before);
  }, 60_000);
});
