/**
 * The automatic burst and patience (J, 2026-12-05): burst is no longer an input on the screen; a carrier a person
 * drives bursts by himself once he's past the line in the open (`moves.autoBurst`), and a held thumb holds him back
 * (`patience` input, `moves.patience`). Neither changes any move's odds; engine-run carriers never get either.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, step, type PlayState, type ResolvedConfig, type Stone } from '../src';

const human = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } }));
const auto = resolveConfig(DEFAULT_GAME_CONFIG);

/** A handed-off run; the carrier `pastLos` yards past the line at 7 yd/s, one tackler `gap` yards ahead closing at 5 yd/s, the rest far behind. */
function carry(cfg: ResolvedConfig, pastLos: number, gap: number): PlayState {
  let s = step(createPlay(cfg, { seed: 5, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: s.losY + pastLos };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 } }
      : d.id === 'd8'
        ? { ...d, pos: { x: at.x, y: at.y + gap }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return { ...s, disks, line: null };
}

const bursts = (s: PlayState) => s.events.filter((e) => e.type === 'move' && e.move === 'burst');
const carrierOf = (s: PlayState) => s.disks.find((d) => d.id === s.yac?.carrierId)!;

describe('the automatic burst', () => {
  it('fires once for a person’s carrier past the line in the open, and runs faster', () => {
    let s = step(carry(human, 3, 30), [], human);
    expect(bursts(s)).toHaveLength(1);
    expect(s.moves?.burstUsed).toBe(true);
    expect(s.moves?.burstUntilMs).toBe(s.timeMs - human.sim.tickMs + human.moves.moves.burst.durationMs);
    // No stamina, no cooldown.
    expect(s.moves?.stamina).toBe(human.moves.stamina.max);
    expect(s.moves?.cooldownUntilMs).toBe(0);
    let n = 1;
    for (let k = 0; k < 40 && s.phase === 'live'; k++) {
      s = step(s, [], human);
      n += bursts(s).length;
    }
    expect(n).toBe(1);
    // Faster than the same carry with the burst off.
    const off = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } }, moves: { autoBurst: { enabled: false } } }));
    let a = carry(human, 3, 30), b = carry(off, 3, 30);
    for (let k = 0; k < 12; k++) {
      a = step(a, [], human);
      b = step(b, [], off);
    }
    expect(carrierOf(a).pos.y).toBeGreaterThan(carrierOf(b).pos.y + 0.3);
  });

  it('waits behind the line, with a tackler closing, and while he is held back', () => {
    expect(bursts(step(carry(human, -2, 30), [], human))).toHaveLength(0);
    expect(bursts(step(carry(human, 3, 4), [], human))).toHaveLength(0);
    const held = step(carry(human, 3, 30), [{ type: 'patience', hold: true }], human);
    expect(bursts(held)).toHaveLength(0);
    // Let go: he bursts.
    expect(bursts(step(held, [{ type: 'patience', hold: false }], human))).toHaveLength(1);
  });

  it('never fires for an engine-run carrier', () => {
    let s = carry(auto, 3, 30);
    for (let k = 0; k < 60 && s.phase === 'live'; k++) {
      s = step(s, [], auto);
      expect(bursts(s)).toHaveLength(0);
    }
    expect(s.moves?.burstUsed).toBeUndefined();
  });

  it('a move sent straight out of the burst plays exactly as one without it: same roll, odds, stamina, cooldown', () => {
    // The tackler 6.5 yd off: out of threat range on the first tick (he bursts), in the truck's window on the next.
    const burst = step(carry(human, 3, 6.5), [], human);
    expect(bursts(burst)).toHaveLength(1);
    const { moves: _b, ...plain } = burst;
    void _b;
    for (const move of ['truck', 'juke', 'stiffArm', 'spin'] as const) {
      const a = step(burst, [{ type: 'move', move, dir: 1 }], human);
      const b = step(plain as PlayState, [{ type: 'move', move, dir: 1 }], human);
      const ea = a.events.find((e) => e.type === 'move'), eb = b.events.find((e) => e.type === 'move');
      expect(ea, move).toBeDefined();
      expect(ea!.type === 'move' && ea!.defenderId, move).toBeTruthy();
      expect(ea, move).toEqual(eb);
      expect(a.rng, move).toEqual(b.rng);
      expect(a.moves?.stamina, move).toBe(b.moves?.stamina);
      expect(a.moves?.cooldownUntilMs, move).toBe(b.moves?.cooldownUntilMs);
      expect(a.moves?.active?.outcome, move).toBe(b.moves?.active?.outcome);
      // The burst keeps running alongside the move.
      expect(a.moves?.burstUntilMs, move).toBe(burst.moves?.burstUntilMs);
    }
  });
});

describe('patience', () => {
  it('holding slows a person’s carrier; letting go lets him run', () => {
    const run = (hold: boolean) => {
      let s = step(carry(human, -1, 30), hold ? [{ type: 'patience', hold: true }] : [], human);
      for (let k = 0; k < 20; k++) s = step(s, [], human);
      return s;
    };
    const free = run(false), held = run(true);
    expect(held.patience).toBe(true);
    const gained = (s: PlayState) => carrierOf(s).pos.y - (s.losY - 1);
    expect(gained(held)).toBeLessThan(gained(free) * 0.8);
    expect(step(held, [{ type: 'patience', hold: false }], human).patience).toBeUndefined();
  });

  it('a move made while holding has the same odds as one made without', () => {
    const s = carry(human, -1, 3.2);
    for (const move of ['truck', 'juke', 'stiffArm', 'spin', 'hurdle'] as const) {
      const a = step({ ...s, patience: true }, [{ type: 'move', move, dir: -1 }], human);
      const b = step(s, [{ type: 'move', move, dir: -1 }], human);
      expect(a.events.find((e) => e.type === 'move'), move).toEqual(b.events.find((e) => e.type === 'move'));
      expect(a.rng, move).toEqual(b.rng);
      // While the move runs he isn't held back: the same speed as without the hold.
      expect(carrierOf(a).vel, move).toEqual(carrierOf(b).vel);
    }
  });

  it('does nothing to an engine-run carrier', () => {
    let a = carry(auto, -1, 30), b: PlayState = { ...carry(auto, -1, 30), patience: true };
    for (let k = 0; k < 10; k++) {
      a = step(a, [], auto);
      b = step(b, [], auto);
    }
    expect(carrierOf(b).pos).toEqual(carrierOf(a).pos);
  });
});
