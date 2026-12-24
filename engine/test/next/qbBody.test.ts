import { describe, expect, it } from 'vitest';
import {
  createLog, createPlay, fromJsonl, holder, inputsFromLog, launch, recordTick, runPlay, scatter, step, toJsonl,
  type PlayerInput, type PlayState, type ResolvedConfig, type SimEvent, type Vec,
} from '../../src';
import { qbFooting, qbHitShare, throwBody, type ThrowBody } from '../../src/sim/next/qb_body';
import { SETUP, fullConfig, idle } from '../helpers';

const ON = { next: { qb: { enabled: true } } } as const;
const person = fullConfig({ qb: { policy: 'player' }, ...ON });
const snapped = (cfg: ResolvedConfig, seed = 42): PlayState => step(createPlay(cfg, { ...SETUP, seed, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
const s0 = idle(snapped(person), 16, person);

/** The same moment with the passer moving as asked, his feet set since `setSince` (null = not), and the rush gone unless kept. */
function at(vel: Vec, o: { setForMs?: number; rush?: boolean; rusherAt?: Vec; awareness?: number } = {}): PlayState {
  const qb = holder(s0)!;
  const rid = s0.line!.rushers[0]!;
  return {
    ...s0,
    qb: { ...s0.qb, setSinceMs: o.setForMs === undefined ? null : s0.timeMs - o.setForMs },
    line: o.rusherAt ? { ...s0.line!, rushers: [rid], engagements: [] } : o.rush ? s0.line : null,
    disks: s0.disks.map((d) => {
      if (d.id === qb.id) return { ...d, vel, ratings: { ...d.ratings, ...(o.awareness === undefined ? {} : { awareness: o.awareness }) } };
      return o.rusherAt && d.id === rid ? { ...d, pos: { x: qb.pos.x + o.rusherAt.x, y: qb.pos.y + o.rusherAt.y }, vel: { x: 0, y: 0 } } : d;
    }),
  };
}
const from = holder(s0)!.pos;
const downfield = { x: from.x, y: from.y + 20 };
const right = { x: from.x + 14, y: from.y + 14 };
const left = { x: from.x - 14, y: from.y + 14 };
const body = (s: PlayState, aim: Vec = downfield): ThrowBody => throwBody(s, holder(s)!, aim, person.qb.releaseMs, person);

describe('accuracy from the passer’s body (next.qb)', () => {
  it('feet set: the truest throw, and it takes time to get there', () => {
    const set = body(at({ x: 0, y: 0 }, { setForMs: 1000 }));
    const half = body(at({ x: 0, y: 0 }, { setForMs: person.next.qb.body.setMs / 2 }));
    const just = body(at({ x: 0, y: 0 }));
    expect(set.platform).toBe('set');
    expect(set.factor).toBeLessThan(half.factor);
    expect(half.factor).toBeLessThan(just.factor);
    expect(just).toMatchObject({ platform: 'moving', factor: 1 });
    expect(set.lean).toEqual({ x: 0, y: 0 });
  });

  it('on the run it drifts the way he runs, and worse away from his throwing arm', () => {
    const r = body(at({ x: 5, y: 0 })), l = body(at({ x: -5, y: 0 }));
    expect([r.platform, l.platform]).toEqual(['run', 'run']);
    expect(r.lean.x).toBeGreaterThan(0);
    expect(l.lean.x).toBeCloseTo(-r.lean.x);
    expect(l.factor).toBeGreaterThan(r.factor);
  });

  it('across his body is worse than with his run, and dies short', () => {
    const across = body(at({ x: 5, y: 0 }), left), along = body(at({ x: 5, y: 0 }), right);
    expect(across.platform).toBe('across');
    expect(across.factor).toBeGreaterThan(along.factor);
    expect(across.lean.y).toBeLessThan(0);
  });

  it('off the back foot it sails; stepping up into it does not cost him', () => {
    const back = body(at({ x: 0, y: -4 })), up = body(at({ x: 0, y: 4 }));
    expect(back.platform).toBe('backFoot');
    expect(back.lean.y).toBeGreaterThan(0);
    expect(up).toMatchObject({ platform: 'moving', factor: 1 });
  });

  it('hit as he throws: widest of all and short; a man out of reach does nothing', () => {
    const hit = body(at({ x: 0, y: 0 }, { setForMs: 1000, rusherAt: { x: 0.8, y: 0.6 } }));
    expect(hit.platform).toBe('hit');
    expect(hit.lean.y).toBeLessThan(0);
    expect(hit.factor).toBeGreaterThan(1.3);
    expect(body(at({ x: 0, y: 0 }, { setForMs: 1000, rusherAt: { x: 4, y: 4 } })).platform).toBe('set');
  });

  it('a rusher who gets there before the ball is gone counts from where he will be', () => {
    const s = at({ x: 0, y: 0 }, { rusherAt: { x: 0, y: 3 } });
    const id = s.line!.rushers[0]!;
    const coming = { ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, vel: { x: 0, y: -7 } } : d)) };
    expect(qbHitShare(s, holder(s)!, 250, person)).toBe(0);
    expect(qbHitShare(coming, holder(coming)!, 250, person)).toBeGreaterThan(0.5);
  });

  it('a calm passer loses less than a jumpy one', () => {
    const f = (awareness: number) => body(at({ x: 5, y: 0 }, { awareness })).factor;
    expect(f(95)).toBeLessThan(f(50));
    expect(f(50)).toBeLessThan(f(10));
  });

  it('the miss leans but never past its share, and takes the same two rolls', () => {
    const s = at({ x: 5, y: -5 });
    const b = body(s, left);
    expect(Math.hypot(b.lean.x, b.lean.y)).toBeLessThanOrEqual(person.next.qb.body.maxLean + 1e-9);
    const qb = holder(s)!;
    expect(scatter(qb, left, 7, person, 'touch', false, undefined, b).rng).toBe(scatter(qb, left, 7, person).rng);
    // Many throws off the back foot come down long on average; set, on the spot.
    const mean = (st: PlayState): number => {
      let y = 0;
      for (let i = 0; i < 400; i++) y += scatter(holder(st)!, downfield, i * 7919 + 1, person, 'touch', false, undefined, body(st)).to.y - downfield.y;
      return y / 400;
    };
    expect(mean(at({ x: 0, y: -5 }))).toBeGreaterThan(0.4);
    expect(Math.abs(mean(at({ x: 0, y: 0 }, { setForMs: 1000 })))).toBeLessThan(0.15);
  });

  it('his feet get set by standing still in the pocket and unset by moving', () => {
    const calm = fullConfig({ qb: { policy: 'player' }, line: { sack: { chancePerTick: 0, perTackling: 0, perElusiveness: 0 } }, ...ON });
    const still = idle(step(s0, [{ type: 'qbMove', x: 0, y: 0 }], calm), 40, calm);
    expect(still.phase).toBe('live');
    expect(qbFooting(still, holder(still)!, calm)).toBe(1);
    const rolling = idle(step(s0, [{ type: 'qbMove', x: 1, y: 0 }], person), 12, person);
    expect(qbFooting(rolling, holder(rolling)!, person)).toBe(0);
    const thrown = step(rolling, [{ type: 'throwAt', x: rolling.spotX - 10, y: rolling.losY + 12 }], person);
    expect(thrown.events.find((e) => e.type === 'throw')).toMatchObject({ platform: 'across' });
  });

  const plays = (cfg: ResolvedConfig): { end: string; events: SimEvent[] }[] => Array.from({ length: 24 }, (_, i) => {
    const events: SimEvent[] = [];
    const inputs = [{ tick: 0, input: { type: 'callPlay', playId: i % 2 ? 'curlFlat' : 'fourVerts' } }, { tick: 1, input: { type: 'snap' } }] as { tick: number; input: PlayerInput }[];
    const r = runPlay({ config: cfg, setup: { ...SETUP, seed: 100 + i, yardsToGoal: 60 }, inputs, inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
    return { end: JSON.stringify(r.state), events };
  });

  it('off is off: the numbers are never read and nothing new is written', () => {
    const off = plays(fullConfig());
    const loud = plays(fullConfig({ next: { qb: { enabled: false, body: { setBonus: 0.9, hit: { error: 9 }, run: { perYdPerS: 9 } } } } }));
    expect(loud).toEqual(off);
    expect(JSON.stringify(off)).not.toMatch(/setSinceMs|platform/);
  });

  it('on, the engine’s own quarterback throws by the same rules', () => {
    const on = plays(fullConfig(ON));
    const throws = on.flatMap((p) => p.events).filter((e) => e.type === 'throw');
    expect(throws.length).toBeGreaterThan(10);
    for (const t of throws) expect(t).toHaveProperty('platform');
    expect(on).toEqual(plays(fullConfig(ON)));
    expect(on.map((p) => p.end)).not.toEqual(plays(fullConfig()).map((p) => p.end));
  });

  it('launch without the feature names no platform', () => {
    const cfg = fullConfig({ qb: { policy: 'player' } });
    const s = idle(snapped(cfg), 16, cfg);
    const e = launch(s, 'o1', downfield, 1000, cfg).events.find((x) => x.type === 'throw');
    expect(e).toBeDefined();
    expect(e).not.toHaveProperty('platform');
  });

  it('a logged snap replays bit for bit from its own log', () => {
    const setup = { ...SETUP, yardsToGoal: 60 };
    const start = (): PlayState => snapped(person);
    const script = (s: PlayState): PlayerInput[] =>
      s.tick === 10 ? [{ type: 'qbMove', x: 1, y: -0.2 }] : s.tick === 24 ? [{ type: 'throwAt', x: s.spotX - 8, y: s.losY + 14 }] : [];
    let s = start();
    const events: SimEvent[] = [];
    const log = createLog(setup, person);
    while (s.phase !== 'resolved' && s.tick < 400) { const ins = script(s); s = step(s, ins, person); events.push(...s.events); log.ticks.push(recordTick(s, ins)); }
    expect(events.find((e) => e.type === 'throw')).toHaveProperty('platform', 'across');
    const inputs = inputsFromLog(fromJsonl(toJsonl(log)));
    let r = start();
    while (r.phase !== 'resolved' && r.tick < 400) r = step(r, inputs.filter((x) => x.tick === r.tick).map((x) => x.input), person);
    expect(JSON.stringify(r)).toBe(JSON.stringify(s));
  });
});
