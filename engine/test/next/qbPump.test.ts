import { describe, expect, it } from 'vitest';
import {
  canPump, createLog, createPlay, distance, fieldLength, fromJsonl, holder, inputsFromLog, launch, recordTick, step, toJsonl,
  type PlayerInput, type PlayState, type ResolvedConfig, type SimEvent,
} from '../../src';
import { pumpBiteChance, pumping } from '../../src/sim/next/qb_pump';
import { pumpBite } from '../../src/sim/next/qb_pump_bite';
import { deepLanes, throwBreak } from '../../src/policies/coverageDefense';
import { SETUP, fullConfig, idle } from '../helpers';

const make = (pump: object = {}, coverage = 'cover3'): ResolvedConfig => fullConfig({ qb: { policy: 'player' }, defense: { coverage }, next: { qb: { enabled: true, pump } } } as never);
const cfg = make({ chance: 1 }), never = make({ chance: 0 });
const drop = (c: ResolvedConfig, ticks = 20, seed = 42): PlayState => idle(step(createPlay(c, { ...SETUP, seed, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], c), ticks, c);
const zones = (s: PlayState) => s.disks.filter((d) => d.side === 'defense' && s.defense.assignments?.[d.id]?.type === 'zone');
/** A spot a few yards in front of an underneath zone man. */
const near = (s: PlayState) => { const d = zones(s).sort((a, b) => a.pos.y - b.pos.y)[0]!; return { id: d.id, at: { x: d.pos.x + 4, y: d.pos.y + 2 } }; };
const pump = (s: PlayState, c: ResolvedConfig, at = near(s).at): PlayState => step(s, [{ type: 'pumpFake', ...at }], c);
const event = (s: PlayState) => s.events.find((e): e is Extract<SimEvent, { type: 'pumpFake' }> => e.type === 'pumpFake');

describe('the pump fake (next.qb.pump)', () => {
  const s0 = drop(cfg);

  it('he keeps the ball, and a zone man in range bites', () => {
    const { id, at } = near(s0), s = pump(s0, cfg, at);
    expect(holder(s)?.role).toBe('QB');
    expect(s.ball.status).toBe('held');
    expect(event(s)).toMatchObject({ target: at });
    expect(event(s)!.bit).toContain(id);
  });

  it('the bite moves him toward the spot, late, and wears off', () => {
    const { id, at } = near(s0);
    const from = (s: PlayState) => distance(s.disks.find((d) => d.id === id)!.pos, at);
    const b = pump(s0, cfg, at).qb.pump!.bites[id]!;
    expect(b.fromMs).toBeGreaterThan(s0.timeMs);
    const ticks = Math.ceil((b.untilMs - s0.timeMs) / cfg.sim.tickMs);
    const bit = idle(pump(s0, cfg, at), ticks, cfg), cold = idle(pump(drop(never), never, at), ticks, never);
    expect(from(bit)).toBeLessThan(from(cold) - 0.7);
    expect(bit.timeMs).toBeGreaterThanOrEqual(b.untilMs);
  });

  it('only zone men bite: a man in man coverage watches his man', () => {
    const man = make({ chance: 1 }, 'man'), s = drop(man);
    const covered = Object.values(s.defense.assignments ?? {}).filter((a) => a.type === 'man').length;
    expect(covered).toBeGreaterThan(2);
    const bit = s.disks.filter((d) => d.side === 'defense').flatMap((d) => event(pump(s, man, d.pos))?.bit ?? []);
    for (const id of bit) expect(s.defense.assignments?.[id]?.type).toBe('zone');
  });

  it('smart men bite less, and each more pump of the down works less', () => {
    const d = zones(s0)[0]!, c = make();
    const chance = (awareness: number, n = 1) => pumpBiteChance({ ...d, ratings: { awareness } }, n, c);
    expect(chance(95)).toBeLessThan(chance(50));
    expect(chance(50)).toBeLessThan(chance(5));
    expect(chance(50, 2)).toBeCloseTo(chance(50) * c.next.qb.pump.repeat);
    expect(chance(50, 3)).toBeLessThan(chance(50, 2));
  });

  it('no more men bite than the rule allows, nearest first', () => {
    const wide = make({ chance: 1, men: 11 }), at = { x: s0.spotX, y: s0.losY + 9 };
    const all = event(pump(drop(wide), wide, at))!.bit, few = event(pump(s0, cfg, at))!.bit;
    expect(all.length).toBeGreaterThan(cfg.next.qb.pump.men);
    expect(few).toEqual(all.slice(0, cfg.next.qb.pump.men));
  });

  it('its rolls are spent: a fake moves the play’s seed on', () => {
    expect(pump(s0, cfg).rng).not.toBe(step(s0, [], cfg).rng);
    expect(pump(s0, cfg)).toEqual(pump(s0, cfg));
  });

  it('one at a time, and never without the ball, before the snap or with the feature off', () => {
    const once = pump(s0, cfg);
    expect(canPump(once, cfg)).toBe(false);
    expect(event(step(once, [{ type: 'pumpFake', x: 20, y: 40 }], cfg))).toBeUndefined();
    expect(canPump(idle(once, Math.ceil(cfg.next.qb.pump.againMs / cfg.sim.tickMs), cfg), cfg)).toBe(true);
    expect(canPump(createPlay(cfg, SETUP), cfg)).toBe(false);
    expect(canPump(launch(s0, 'o1', near(s0).at, 900, cfg), cfg)).toBe(false);
    const off = fullConfig({ qb: { policy: 'player' } }), t = drop(off);
    expect(JSON.stringify(pump(t, off))).toBe(JSON.stringify(step(t, [], off)));
    expect(JSON.stringify(step(s0, [{ type: 'pumpFake', x: Number.NaN, y: 1 }], cfg))).toBe(JSON.stringify(step(s0, [], cfg)));
  });

  it('a throw with the arm still going is wild', () => {
    const at = { x: s0.spotX, y: s0.losY + 15 };
    const mid = pump(s0, never, at), after = idle(mid, Math.ceil(never.next.qb.pump.armMs / never.sim.tickMs), never);
    expect(pumping(mid, never)).toBe(true);
    expect(pumping(after, never)).toBe(false);
    // The same moment with and without the arm going.
    const land = (s: PlayState) => { const t = launch(s, 'o1', at, 1200, never); if (t.ball.status !== 'inFlight') throw new Error('no ball'); return distance(t.ball.to, at); };
    expect(land(mid)).toBeGreaterThan(land({ ...mid, qb: { ...mid.qb, pump: undefined } }) * 1.3);
  });

  it('a deep zone man is fooled on the clock he sees a real throw by', () => {
    const wide = make({ chance: 1, men: 11 }), s = drop(wide), lanes = deepLanes(s, s.defense.assignments!, wide);
    let deep = 0;
    for (const d of zones(s)) {
      const a = s.defense.assignments![d.id]!, br = throwBreak(d, a, lanes.get(d.id), s, wide);
      const at = { x: d.pos.x, y: d.pos.y + 1 }, b = pump(s, wide, at).qb.pump!.bites[d.id];
      expect(b?.fromMs).toBe(s.timeMs + br.reactMs);
      if (a.type === 'zone' && a.deep) deep++;
      // A spot he would leave alone on a real throw fools nobody.
      const far = { x: d.pos.x > 26 ? 1 : 52, y: s.losY - 5 };
      if (distance(d.pos, far) > br.rangeYds && !br.inLane(far)) expect(event(pump(s, wide, far))!.bit).not.toContain(d.id);
    }
    expect(deep).toBeGreaterThan(1);
  });

  it('the second fake counts two; the man you control is never fooled; a slow reader loses longer', () => {
    const again = idle(pump(s0, cfg), Math.ceil(cfg.next.qb.pump.againMs / cfg.sim.tickMs), cfg);
    expect(pump(again, cfg).qb.pump!.count).toBe(2);
    const { id, at } = near(s0);
    const mine = { ...s0, human: { id, steer: { x: 0, y: 0 }, jump: null, moveReadyMs: 0 } };
    expect(event(pump(mine, cfg, at))!.bit).not.toContain(id);
    const last = (awareness: number) => {
      const s = { ...s0, disks: s0.disks.map((d) => (d.id === id ? { ...d, ratings: { ...d.ratings, awareness } } : d)) }, b = pump(s, cfg, at).qb.pump!.bites[id]!;
      return b.untilMs - b.fromMs;
    };
    expect(last(5)).toBeGreaterThan(last(95) * 1.5);
  });

  it('he is still going the wrong way as the real ball goes up, and not once somebody has it', () => {
    const { id, at } = near(s0), s = pump(s0, cfg, at), b = s.qb.pump!.bites[id]!;
    const d = s.disks.find((x) => x.id === id)!, a = s.defense.assignments![id];
    const during = { ...s, timeMs: b.fromMs };
    expect(pumpBite(d, a, during, 8, cfg)).toMatchObject({ type: 'seek', point: at });
    expect(pumpBite(d, a, launch(during, 'o1', { x: 5, y: 40 }, 900, cfg), 8, cfg)).toMatchObject({ point: at });
    expect(pumpBite(d, a, { ...during, yac: { carrierId: 'o1' } } as unknown as PlayState, 8, cfg)).toBeNull();
    expect(pumpBite(d, a, { ...during, timeMs: b.untilMs }, 8, cfg)).toBeNull();
  });

  it('the spot is held on the field, end zones and all: at the goal line a fake still goes over it', () => {
    expect(pump(s0, cfg, { x: -9, y: 999 }).qb.pump!.aim).toEqual({ x: 0, y: fieldLength(cfg.sport) });
    let s = step(createPlay(cfg, { ...SETUP, yardsToGoal: 5 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
    s = idle(s, 12, cfg);
    const at = { x: s.spotX, y: s.losY + 10 };
    expect(pump(s, cfg, at).qb.pump!.aim).toEqual(at);
  });

  it('a logged snap replays bit for bit', () => {
    const script = (s: PlayState): PlayerInput[] => (s.tick === 20 ? [{ type: 'pumpFake', ...near(s).at }] : s.tick === 40 ? [{ type: 'throw', receiverId: 'o1' }] : []);
    let s = drop(cfg, 0);
    const log = createLog({ ...SETUP, yardsToGoal: 60 }, cfg);
    let bites = 0;
    while (s.phase !== 'resolved' && s.tick < 400) { const ins = script(s); s = step(s, ins, cfg); bites += event(s)?.bit.length ?? 0; log.ticks.push(recordTick(s, ins)); }
    expect(bites).toBeGreaterThan(0);
    const inputs = inputsFromLog(fromJsonl(toJsonl(log)));
    let r = drop(cfg, 0);
    while (r.phase !== 'resolved' && r.tick < 400) r = step(r, inputs.filter((x) => x.tick === r.tick).map((x) => x.input), cfg);
    expect(JSON.stringify(r)).toBe(JSON.stringify(s));
  });
});
