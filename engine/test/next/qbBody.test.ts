import { describe, expect, it } from 'vitest';
import {
  createLog, createPlay, distance, fromJsonl, holder, inputsFromLog, launch, pressureOn, recordTick, runPlay, scatter, step, throwErrorRadius, throwOptions, toJsonl, touchOf,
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
    qb: { ...s0.qb, move: { x: 0, y: vel.y < 0 ? -1 : 0 }, setSinceMs: o.setForMs === undefined ? null : s0.timeMs - o.setForMs },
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
const hitOf = (s: PlayState): number => qbHitShare(s, holder(s)!, 0, person);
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

  it('off the back foot it sails; his own drop is footwork', () => {
    const s = at({ x: 0, y: -4 }), back = body(s);
    expect(back.platform).toBe('backFoot');
    expect(back.lean.y).toBeGreaterThan(0);
    // In the drop, or its last steps after a touch of the stick: as wide, but no sail and no name.
    for (const move of [undefined, { x: 0, y: 0 }]) expect(body({ ...s, qb: { ...s.qb, move } })).toMatchObject({ platform: 'moving', factor: back.factor, lean: { x: 0, y: 0 } });
  });

  it('an untouched drop throws no truer than it does today', () => {
    const today = fullConfig({ qb: { policy: 'player' } });
    const miss = (cfg: ResolvedConfig, ticks: number): number => {
      let sum = 0;
      for (let i = 0; i < 60; i++) {
        const s = idle(snapped(cfg, i * 31 + 5), ticks, cfg), aim = { x: s.spotX + 6, y: s.losY + 10 };
        const t = step(s, [{ type: 'throwAt', x: aim.x, y: aim.y }], cfg);
        if (t.ball.status === 'inFlight') sum += Math.hypot(t.ball.to.x - aim.x, t.ball.to.y - aim.y);
      }
      return sum;
    };
    for (const ticks of [8, 12, 16]) expect(miss(person, ticks) / miss(today, ticks)).toBeGreaterThan(0.94);
  });

  it('a step up is free; charging the line costs him like any run', () => {
    expect(body(at({ x: 0, y: person.next.qb.body.run.stepUpYdsPerS }))).toMatchObject({ platform: 'moving', factor: 1 });
    const charge = body(at({ x: 0, y: 6 }));
    expect(charge.platform).toBe('run');
    expect(charge.factor).toBeGreaterThan(1.15);
  });

  it('a throw lands where his body sends it: the real throw, not only its label', () => {
    // Same rolls with a plain body: the real landing is that miss scaled by the factor, around a leaned middle.
    const cases: [string, PlayState, Vec][] = [
      ['set', at({ x: 0, y: 0 }, { setForMs: 1000 }), downfield], ['run', at({ x: 5, y: 0 }), right], ['across', at({ x: 5, y: 0 }), left],
      ['backFoot', at({ x: 0, y: -4 }), downfield], ['hit', at({ x: 0, y: 0 }, { rusherAt: { x: 0.8, y: 0.6 } }), downfield],
    ];
    for (const [platform, s, aim] of cases) {
      const qb = holder(s)!, b = body(s, aim);
      expect(b.platform).toBe(platform);
      const thrown = launch(s, 'o1', aim, 1200, person);
      if (thrown.ball.status !== 'inFlight') throw new Error('no ball in flight');
      const plain = scatter(qb, aim, s.rng, person, 'touch', pressureOn(s, person), undefined, { platform: 'moving', factor: 1, lean: { x: 0, y: 0 } }).to;
      const radius = throwErrorRadius(distance(qb.pos, aim), person.qb.accuracy, touchOf(qb, person)) * b.factor * (pressureOn(s, person) ? person.qb.pressure.errorFactor : 1);
      expect(thrown.ball.to.x).toBeCloseTo(aim.x + b.lean.x * radius + (plain.x - aim.x) * b.factor, 6);
      expect(thrown.ball.to.y).toBeCloseTo(aim.y + b.lean.y * radius + (plain.y - aim.y) * b.factor, 6);
      expect(thrown.events.find((e) => e.type === 'throw')).toMatchObject({ platform });
    }
  });

  it('a person’s release takes time: a man closing on him now hits him as he throws', () => {
    const s = at({ x: 0, y: 0 }, { setForMs: 1000, rusherAt: { x: 0, y: 3 } }), id = s.line!.rushers[0]!;
    const coming = { ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, vel: { x: 0, y: -7 } } : d)) };
    const platformOf = (releaseMs?: number) => launch(coming, 'o1', downfield, 1200, person, 'touch', releaseMs).events.find((e) => e.type === 'throw');
    expect(platformOf()).toMatchObject({ platform: 'hit' });
    expect(platformOf(0)).toMatchObject({ platform: 'set' });
  });

  it('a man still in his block, or who just missed the sack, counts for a share', () => {
    const s = at({ x: 0, y: 0 }, { rusherAt: { x: 0, y: 1 } }), id = s.line!.rushers[0]!;
    const held = { ...s, line: { ...s.line!, engagements: [{ rusherId: id, blockerIds: ['x'], contact: downfield, sinceMs: 0, drive: null }] } };
    const down = { ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, stunUntilMs: s.timeMs + 500 } : d)) };
    expect(hitOf(s)).toBe(1);
    expect(hitOf(held)).toBeCloseTo(person.next.qb.body.hit.engagedShare);
    expect(hitOf(down)).toBeCloseTo(person.next.qb.body.hit.engagedShare);
  });

  it('the engine’s quarterback expects the wider miss when he weighs a throw', () => {
    const cfg = fullConfig(ON), harsh = fullConfig({ next: { qb: { enabled: true, body: { run: { perYdPerS: 0.5 } } } } });
    const s = at({ x: 5, y: 0 });
    const odds = (c: ResolvedConfig): number => throwOptions(s, c).reduce((sum, o) => sum + o.pOnTarget, 0);
    expect(odds(cfg)).toBeGreaterThan(1);
    expect(odds(harsh)).toBeLessThan(odds(cfg));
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
    const s = at({ x: 7, y: -7 });
    const b = body(s, left);
    const tight = fullConfig({ qb: { policy: 'player' }, next: { qb: { enabled: true, body: { maxLean: 0.2 } } } });
    const held = throwBody(s, holder(s)!, downfield, 250, tight).lean;
    expect(Math.hypot(held.x, held.y)).toBeCloseTo(0.2);
    expect(Math.hypot(body(s).lean.x, body(s).lean.y)).toBeGreaterThan(0.2);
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
