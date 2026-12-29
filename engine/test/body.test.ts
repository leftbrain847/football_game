import { describe, expect, it } from 'vitest';
import { callDefense, createPlay, DEFAULT_GAME_CONFIG, defenseLayer, engagementDiff, fallForward, massUnits, momentumUnits, moveChance, resolveConfig, runPlay, tackleChance, tackleHolds, type Body, type DiskRole, type Stone } from '../src';
import { SETUP, fullConfig, play } from './helpers';
import { NEXT_ALL_ON, deepMerge } from '../src';

const cfg = fullConfig();
const withBody = (d: Stone, weightLb: number, vel = d.vel): Stone => ({ ...d, body: { heightIn: 74, weightLb }, vel });
const of = (role: string) => play(cfg).disks.find((d) => d.role === role)!;

describe('body: size and weight in contact', () => {
  it('mass is weight against the role\'s neutral body, in units, clamped; no body = 0', () => {
    const rb = of('RB');
    expect(massUnits(rb, cfg)).toBe(0);
    expect(massUnits(withBody(rb, cfg.body.neutral.RB.weightLb), cfg)).toBe(0);
    expect(massUnits(withBody(rb, cfg.body.neutral.RB.weightLb + cfg.body.lbPerUnit), cfg)).toBeCloseTo(1);
    expect(massUnits(withBody(rb, 999), cfg)).toBe(cfg.body.maxUnits);
    // Momentum: mass times the share of top speed he's carrying.
    const heavy = withBody(rb, cfg.body.neutral.RB.weightLb + 40);
    expect(momentumUnits({ ...heavy, vel: { x: 0, y: 0 } }, cfg)).toBe(0);
    expect(momentumUnits({ ...heavy, vel: { x: 0, y: 100 } }, cfg)).toBeCloseTo(1);
  });

  it('neutral bodies play exactly like no bodies (same log)', () => {
    const setup = { ...SETUP, seed: 5, yardsToGoal: 70 };
    const bodies: Record<string, Body> = {};
    for (const d of createPlay(cfg, setup).disks) bodies[d.id] = cfg.body.neutral[d.role as DiskRole];
    const go = (b?: Record<string, Body>) => runPlay({ config: cfg, setup: { ...setup, ...(b ? { bodies: b } : {}) }, inputs: [{ tick: 0, input: { type: 'setRun', runId: 'power', dir: 1 } }, { tick: 1, input: { type: 'snap' } }] }).state.result;
    expect(go(bodies)).toEqual(go());
  });

  it('a heavier blocker wins more of the block; a heavier defender sheds more', () => {
    const ol = of('OL'), dl = of('DL');
    const even = engagementDiff(dl, [ol], cfg, 'run');
    expect(engagementDiff(dl, [withBody(ol, 350)], cfg, 'run')).toBeLessThan(even);
    expect(engagementDiff(withBody(dl, 330), [ol], cfg, 'pass')).toBeGreaterThan(engagementDiff(dl, [ol], cfg, 'pass'));
  });

  it('tackles: a heavy tackler holds more; a heavy carrier at speed breaks more and falls forward further', () => {
    const lb = of('LB'), rb = of('RB');
    const base = tackleChance(lb, rb, cfg);
    expect(tackleChance(withBody(lb, 270), rb, cfg)).toBeGreaterThan(base);
    expect(tackleChance(lb, withBody(rb, 260, { x: 0, y: 9 }), cfg)).toBeLessThan(tackleChance(lb, withBody(rb, 260, { x: 0, y: 0 }), cfg));
    expect(fallForward(lb, withBody(rb, 260), cfg)).toBeGreaterThan(fallForward(lb, rb, cfg));
  });

  it('the truck works better for the bigger man; a juke gets nothing from his size but the tackle he is harder to make', () => {
    const lb = of('LB'), rb = of('RB');
    const t = { headOn: 0, closingYdsPerS: 0 };
    const truck = cfg.moves.moves.truck, juke = cfg.moves.moves.juke;
    expect(moveChance(truck, withBody(rb, 260), lb, t, cfg, 'truck')).toBeGreaterThan(moveChance(truck, rb, lb, t, cfg, 'truck'));
    // The old odds never read the tackle, so a juke's were the same for any size.
    const plain = fullConfig({ moves: { contact: { enabled: false } } }), contact = fullConfig({ moves: { contact: { enabled: true } } });
    expect(moveChance(juke, withBody(rb, 260), lb, t, plain, 'juke')).toBe(moveChance(juke, rb, lb, t, plain, 'juke'));
    // At contact every move starts from how often this man's tackle fails; what the juke adds to that has no size in it.
    const big = { ...withBody(rb, 260), vel: { x: 0, y: 7 } }, usual = { ...rb, vel: { x: 0, y: 7 } };
    const odds = (p: number) => Math.log(p / (1 - p));
    const adds = (d: Stone, kind: 'juke' | 'truck') => odds(moveChance(contact.moves.moves[kind], d, lb, t, contact, kind)) - odds(1 - tackleHolds(lb, d, contact));
    expect(adds(big, 'juke')).toBeCloseTo(adds(usual, 'juke'), 9);
    expect(adds(big, 'truck')).toBeGreaterThan(adds(usual, 'truck'));
  });

  it('over many runs a 260 lb back gains more than a 185 lb one at the same ratings', { timeout: 60_000 }, () => {
    // The engine as games are played, every feature on (J, 2026-12-28).
    const real = deepMerge(DEFAULT_GAME_CONFIG, NEXT_ALL_ON);
    const ypc = (weightLb: number) => {
      let y = 0;
      const n = 240;
      for (let seed = 1; seed <= n; seed++) {
        const c = resolveConfig(real, defenseLayer(callDefense({ down: 1, distance: 10, yardsToGoal: 70 } as never, real, seed)));
        const setup = { ...SETUP, seed, yardsToGoal: 70 };
        const rb = createPlay(c, setup).disks.find((d) => d.role === 'RB')!;
        const r = runPlay({ config: c, setup: { ...setup, bodies: { [rb.id]: { heightIn: 72, weightLb } } }, inputs: [{ tick: 0, input: { type: 'setRun', runId: ['insideZone', 'power'][seed % 2]!, dir: 1 } }, { tick: 1, input: { type: 'snap' } }], log: false });
        y += r.state.result!.yards;
      }
      return y / n;
    };
    expect(ypc(260)).toBeGreaterThan(ypc(185) + 0.3);
  });
});
