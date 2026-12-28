import { describe, expect, it } from 'vitest';
import { createPlay, fromJsonl, runPlay, step, tackled, toJsonl, yacTick, type DeepPartial, type GameConfig, type PlayerInput, type PlayState, type Ratings, type ResolvedConfig, type Stone } from '../../src';
import { bigHit, finishHeld, gripOrDown } from '../../src/sim/next/tk_grip';
import { hitAim, hitChanceFactor, hitLeanedOdds, hitPower, jarFactor, styleAtContact } from '../../src/sim/next/tk_hit';
import { SETUP, fullConfig, play } from '../helpers';

// Wrap or big hit (`next.tk.hit`, sim/next/tk_hit.ts).
const TK = (tk: object = {}): DeepPartial<GameConfig> => ({ next: { tk: { enabled: true, ...tk } } });
const on = fullConfig(TK());
const H = on.next.tk.hit;

interface Man { x?: number; y?: number; vx?: number; vy?: number; r?: Partial<Ratings>; lb?: number }
/** A back running upfield at 8 yd/s and a linebacker a yard and a half in front, coming at him at 6. */
function pair(c: Man = {}, t: Man = {}): { s: PlayState; c: Stone; t: Stone } {
  const s0 = play(on, { ...SETUP, yardsToGoal: 50 });
  const put = (d: Stone, m: Man, dy: number, vy: number): Stone => ({
    ...d, pos: { x: 26 + (m.x ?? 0), y: 60 + (m.y ?? dy) }, vel: { x: m.vx ?? 0, y: m.vy ?? vy }, ratings: m.r ?? {}, ...(m.lb ? { body: { heightIn: 72, weightLb: m.lb } } : {}),
  });
  const cs = put(s0.disks.find((d) => d.role === 'RB')!, c, 0, 8), ts = put(s0.disks.find((d) => d.role === 'LB')!, t, 1.5, -6);
  const disks = s0.disks.map((d) => (d.id === cs.id ? cs : d.id === ts.id ? ts : d));
  const s: PlayState = { ...s0, disks, phase: 'live', snapTimeMs: s0.timeMs, events: [], ball: { status: 'held', carrierId: cs.id }, yac: { kind: 'run', lane: null, carrierId: cs.id, catchMs: 0, catchYards: 0, targetId: cs.id, odds: null, bestY: 60, bestMs: 0 } };
  return { s, c: cs, t: ts };
}
const power = (c?: Man, t?: Man): number => { const p = pair(c, t); return hitPower(p.t, p.c, on); };

describe('how hard', () => {
  it('two men running at each other: full; a chase from behind or a man standing still: none', () => {
    expect(power()).toBeGreaterThan(0.9);
    expect(power({}, { y: -1.5, vy: 8.5 })).toBe(0);
    expect(power({}, { vy: 0 })).toBe(0);
    expect(power({ vy: 0 })).toBeLessThan(power({ vy: 5 }));
  });
  it('weight and strength decide between equal runs', () => {
    const c = { vy: 4 }, t = { vy: -5 };
    expect(power({ ...c, lb: 250 }, { ...t, lb: 190 })).toBeLessThan(power({ ...c, lb: 190 }, { ...t, lb: 250 }));
    expect(power(c, { ...t, r: { strength: 95 } })).toBeGreaterThan(power(c, { ...t, r: { strength: 20 } }));
  });
});

describe('whether he goes for it, and whether it lands', () => {
  const odds = [0.9, 0.05, 0.05];
  it('the harder it would be, the more often he calls it; the odds still add up; even power changes nothing', () => {
    const hard = hitLeanedOdds(odds, 1, on), soft = hitLeanedOdds(odds, 0, on);
    expect(hard[1]!).toBeGreaterThan(3 * odds[1]!);
    expect(soft[1]!).toBeLessThan(odds[1]! / 3);
    for (const o of [hard, soft]) expect(o.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    hitLeanedOdds(odds, H.evenPower, on).forEach((o, i) => expect(o).toBeCloseTo(odds[i]!, 12));
  });
  it('a called hit with nothing behind it is a wrap; other styles stand', () => {
    expect(styleAtContact('hit', H.minPower - 0.01, on)).toBe('wrap');
    expect(styleAtContact('hit', H.minPower, on)).toBe('hit');
    expect(styleAtContact('dive', 0, on)).toBe('dive');
  });
  it('straight at him it holds nearly as often as a wrap, off line far less', () => {
    const straight = pair(), across = pair({}, { vx: 6, vy: -3 });
    expect(hitAim(straight.t, straight.c)).toBeCloseTo(1, 9);
    expect(hitChanceFactor(straight.t, straight.c, on)).toBeCloseTo(H.chance, 9);
    expect(hitChanceFactor(across.t, across.c, on)).toBeLessThan(0.7 * H.chance);
    expect(hitChanceFactor(across.t, across.c, on)).toBeGreaterThanOrEqual(H.minChance);
  });
  it('a small man bounces off a big back; a big man gains nothing for it', () => {
    const f = (c: number, t: number): number => { const p = pair({ lb: c }, { lb: t }); return hitChanceFactor(p.t, p.c, on); };
    expect(f(250, 185)).toBeLessThan(f(210, 185));
    expect(f(200, 250)).toBeCloseTo(H.chance, 9);
  });
  it('wired into the tackle: how often a called hit holds and how long a whiff costs come from here, only while on', () => {
    // Everyone calls a hit; a free man square in front, met once.
    const met = (tk: object, enabled = true): { whiffs: number; stun: number } => {
      const cfg = fullConfig({ next: { tk: { enabled, hit: { minPower: 0, ...tk } } }, yac: { tackleStyle: { modelWeight: -50, otherPrior: 0 }, fumbles: { enabled: false } } });
      let whiffs = 0, stun = 0;
      for (let i = 1; i <= 300; i++) {
        const { s, c, t } = pair();
        const lone = { ...s, rng: Math.imul(i, 2654435761) >>> 0, disks: s.disks.map((d, k): Stone => (d.id === c.id || d.id === t.id ? d : { ...d, pos: { x: 3 + (k % 11), y: 5 + Math.floor(k / 11) } })) };
        const n = yacTick(lone, cfg), d = n.disks.find((x) => x.id === t.id)!;
        if (n.events.some((e) => e.type === 'brokenTackle' && (!enabled || e.whiff !== undefined))) { whiffs++; stun = Math.max(stun, d.stunUntilMs! - n.timeMs); }
      }
      return { whiffs, stun };
    };
    const poor = met({ chance: 0.35, whiffStunFactor: 3 }), sure = met({ chance: 1 });
    expect(poor.whiffs).toBeGreaterThan(sure.whiffs + 60);
    expect(poor.stun).toBeCloseTo(3 * on.yac.tackle.missStunMs, 6);
    const off1 = met({ chance: 0.35, whiffStunFactor: 3 }, false), off2 = met({ chance: 1 }, false);
    expect(off1).toEqual(off2);
  });
});

describe('what it does', () => {
  /** Share of fumbles over many rolls. */
  const out = (f: (s: PlayState) => PlayState, n = 1500): number => {
    const { s } = pair();
    let k = 0;
    for (let i = 1; i <= n; i++) if (f({ ...s, rng: Math.imul(i, 2654435761) >>> 0 }).events.some((e) => e.type === 'fumble')) k++;
    return k / n;
  };
  it('he is down where he was met, no ground lost, and the tackle says how hard', () => {
    const { s, c, t } = pair();
    const end = bigHit(s, c, t, fullConfig({ yac: { fumbles: { enabled: false } }, ...TK() }), 0.9, tackled);
    expect(end.phase).toBe('resolved');
    expect(end.events.find((e) => e.type === 'tackle')).toMatchObject({ tacklerId: t.id, hit: 0.9 });
    const spot = s.losY + end.result!.yards;
    expect(spot).toBeGreaterThanOrEqual(c.pos.y);
    const wrapped = tackled(s, c, t, on, 'wrap');
    expect(spot).toBeLessThanOrEqual(s.losY + wrapped.result!.yards);
  });
  it('the ball comes out more the harder he is hit, and less in a wrap than today', () => {
    // A tenfold base chance, so the shares can be told apart.
    const loud = fullConfig({ yac: { fumbles: { chancePerTackle: 0.12 } }, ...TK({ grip: { holdMs: 0, perEdgeMs: 0, spreadMs: 0 } }) });
    const { c, t } = pair();
    const today = out((s) => tackled(s, c, t, loud, 'wrap')), wrap = out((s) => gripOrDown(s, c, t, loud, 'wrap', true, tackled));
    const hard = out((s) => bigHit(s, c, t, loud, 1, tackled)), soft = out((s) => bigHit(s, c, t, loud, 0.3, tackled));
    expect(wrap).toBeLessThan(today);
    expect(soft).toBeGreaterThan(today);
    expect(hard).toBeGreaterThan(1.3 * soft);
    expect(jarFactor(1, on)).toBe(1 + H.jar);
    // The numbers mean what they say: a full hit is 1 + jar times today's chance.
    expect(hard / today).toBeGreaterThan(0.75 * (1 + H.jar));
    expect(hard / today).toBeLessThan(1.25 * (1 + H.jar));
    // A hit that costs the ball says so too.
    const lost = fullConfig({ yac: { fumbles: { chancePerTackle: 1, offenseRecoveryChance: 0 } }, ...TK() }), p = pair();
    expect(bigHit(p.s, p.c, p.t, lost, 0.7, tackled).events.find((e) => e.type === 'fumble')).toMatchObject({ hit: 0.7, recoveredById: p.t.id });
  });
  it('a second man who hits hard jars the ball; one who just falls on does not', () => {
    const loud = fullConfig({ yac: { fumbles: { chancePerTackle: 0.12 } }, ...TK({ grip: { holdMs: 1000, perEdgeMs: 0, spreadMs: 0 } }) });
    const { s, c, t } = pair(), held = gripOrDown(s, c, t, loud, 'wrap', true, tackled), second = s.disks.filter((d) => d.role === 'LB')[1]!;
    const hard = out((x) => finishHeld({ ...held, rng: x.rng }, second, loud, tackled, 1)), soft = out((x) => finishHeld({ ...held, rng: x.rng }, second, loud, tackled));
    expect(hard).toBeGreaterThan(2 * soft);
  });
  it('a hard second man ends a wrap on the spot, and the tackle is his', () => {
    const cfg: ResolvedConfig = fullConfig({ yac: { fumbles: { enabled: false } }, ...TK({ grip: { holdMs: 1000, perEdgeMs: 0, spreadMs: 0, helpMs: 400 } }) });
    const run = (vy: number): PlayState => {
      const { s, c, t } = pair({}, { vy: 0 });
      const lb2 = s.disks.filter((d) => d.role === 'LB')[1]!;
      const far = { ...s, disks: s.disks.map((d, i): Stone => (d.id === c.id || d.id === t.id ? d : d.id === lb2.id ? { ...d, pos: { x: 26.2, y: 61.6 }, vel: { x: 0, y: vy } } : { ...d, pos: { x: 3 + (i % 11), y: 5 + Math.floor(i / 11) } })) };
      return step(gripOrDown(far, c, t, cfg, 'wrap', true, tackled), [], cfg);
    };
    const hard = run(-9), soft = run(0);
    expect(hard.phase).toBe('resolved');
    const lbs = hard.disks.filter((d) => d.role === 'LB').map((d) => d.id);
    expect(hard.events.find((e) => e.type === 'tackle')).toMatchObject({ tacklerId: lbs[1], hit: expect.any(Number) as number, helperIds: [lbs[0]] });
    expect(soft.phase).toBe('live');
  });
});

const snap = (cfg: ResolvedConfig, seed: number) =>
    runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [...(seed % 3 ? [{ tick: 0, input: { type: 'setRun', runId: seed % 2 ? 'insideZone' : 'power', dir: 1 } as PlayerInput }] : []), { tick: 1, input: { type: 'snap' } }] });

describe('the whole game', () => {
  it('fumbles stay about as common as today (at ten times the chance, so they can be counted)', () => {
    const rate = (enabled: boolean): number => {
      const cfg = fullConfig({ yac: { fumbles: { chancePerTackle: 0.15 } }, next: { tk: { enabled } } });
      let downs = 0, out = 0;
      for (let seed = 1; seed <= 1200; seed++) {
        const r = runPlay({ config: cfg, setup: { ...SETUP, seed: seed * 7919, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'setRun', runId: seed % 2 ? 'insideZone' : 'power', dir: 1 } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
        const f = r.events.some((e) => e.type === 'fumble');
        if (f || r.events.some((e) => e.type === 'tackle')) downs++;
        if (f) out++;
      }
      return out / downs;
    };
    const today = rate(false), now = rate(true);
    expect(now / today).toBeGreaterThan(0.75);
    expect(now / today).toBeLessThan(1.25);
  }, 60_000);
  it('a called style is kept for the play and written to his record, once a man', () => {
    let styles = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = snap(on, seed).state;
      // (J, 2026-12-25: every mode plays the feature, so what he called is what he learns from.)
      const called = (r.decisions ?? []).filter((d) => d[1] === 'tackle');
      expect(called.map((d) => d[0]).sort()).toEqual(Object.keys(r.tkStyles ?? {}).sort());
      for (const d of called) expect(r.tkStyles![d[0]]).toBe(d[2]);
      styles += Object.keys(r.tkStyles ?? {}).length;
    }
    expect(styles).toBeGreaterThan(10);
    expect(snap(fullConfig(), 1).state.tkStyles).toBeUndefined();
  });
});

describe('whole snaps', () => {
  it('off, none of its numbers matter', () => {
    const off = fullConfig(), odd = fullConfig({ next: { tk: { enabled: false, hit: { lean: 50, jar: 90, wrapJar: 9 } } } });
    for (let seed = 1; seed <= 16; seed++) expect(snap(odd, seed).log.ticks).toEqual(snap(off, seed).log.ticks);
  });
  it('on, hits land, some whiff, and every logged snap replays bit for bit', () => {
    let landed = 0, whiffs = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const r = snap(on, seed);
      expect(r.state.phase).toBe('resolved');
      for (const e of r.log.ticks.flatMap((t) => t.events)) {
        if (e.type === 'tackle' && e.hit !== undefined) { landed++; expect(e.hit).toBeGreaterThanOrEqual(H.minPower); expect(e.hit).toBeLessThanOrEqual(1); }
        if (e.type === 'brokenTackle' && e.whiff !== undefined) whiffs++;
      }
      const log = fromJsonl(toJsonl(r.log));
      let s = createPlay(log.header.config, log.header.setup);
      for (const t of log.ticks) s = step(s, t.inputs, log.header.config);
      expect(s).toEqual(r.state);
    }
    // A whiff is rare: look on until there is one.
    for (let seed = 121; seed <= 600 && !whiffs; seed++) whiffs += snap(on, seed).log.ticks.flatMap((t) => t.events).filter((e) => e.type === 'brokenTackle' && e.whiff !== undefined).length;
    expect(landed).toBeGreaterThan(4);
    expect(whiffs).toBeGreaterThan(0);
    expect(landed).toBeLessThan(40);
  });
});
