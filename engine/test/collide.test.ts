/**
 * Bodies in space (`body.collision`, `sim/collide.ts`; J, 2026-12-06: "the interactions between players are too
 * imprecise"): every player is a circle the size of his body and no two overlap; blocks start when the bodies meet,
 * a tackle reaches both bodies plus an arm, and an engine-run carrier steers round the bodies in his way.
 */
import { describe, expect, it } from 'vitest';
import {
  aroundBodies,
  bodyRadius,
  contactYds,
  createPlay,
  DEFAULT_GAME_CONFIG,
  deepMerge,
  resolveConfig,
  separate,
  step,
  tackleReach,
  type PlayerInput,
  type PlayState,
  type ResolvedConfig,
  type Stone,
} from '../src';

const CFG = resolveConfig(DEFAULT_GAME_CONFIG);
const C = CFG.body.collision;
const OFF = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { body: { collision: { enabled: false } } }));

/** Every snap of a run and a pass on a few seeds, state by state. */
function snaps(cfg: ResolvedConfig, seeds = 12): PlayState[][] {
  const out: PlayState[][] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    for (const call of [{ type: 'setRun', runId: seed % 2 ? 'insideZone' : 'power', dir: seed % 3 ? 1 : -1 }, { type: 'callPlay', playId: seed % 2 ? 'slants' : 'mesh' }] as PlayerInput[]) {
      let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [call, { type: 'snap' }], cfg);
      const states = [s];
      for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) states.push((s = step(s, [], cfg)));
      out.push(states);
    }
  }
  return out;
}

const gap = (a: Stone, b: Stone) => Math.sqrt((a.pos.x - b.pos.x) ** 2 + (a.pos.y - b.pos.y) ** 2);
const man = (id: string, role: Stone['role'], x: number, y: number, extra: Partial<Stone> = {}): Stone =>
  ({ id, role, side: id.startsWith('d') ? 'defense' : 'offense', pos: { x, y }, vel: { x: 0, y: 0 }, facing: 0, ratings: {}, path: null, block: null, stunUntilMs: null, shedUntilMs: null, ...extra }) as Stone;

describe('bodies', () => {
  it('a body is his role size moved by his weight, held to the limits', () => {
    expect(bodyRadius({ role: 'OL' }, CFG)).toBe(C.radiusYds.OL);
    const heavy = bodyRadius({ role: 'RB', body: { heightIn: 70, weightLb: 264 } }, CFG);
    expect(heavy).toBeCloseTo(C.radiusYds.RB + 50 * C.perLbYds, 9);
    expect(bodyRadius({ role: 'RB', body: { heightIn: 70, weightLb: 1100 } }, CFG)).toBe(C.maxRadiusYds);
    expect(bodyRadius({ role: 'CB', body: { heightIn: 60, weightLb: 20 } }, CFG)).toBe(C.minRadiusYds);
  });

  it("a tackle reaches both bodies plus an arm; off, the old reach", () => {
    const c = man('o5', 'RB', 20, 50), d = man('d5', 'LB', 20, 51);
    expect(tackleReach(CFG, c, d)).toBeCloseTo(contactYds(c, d, CFG) + C.armYds, 9);
    expect(tackleReach(OFF, c, d)).toBe(OFF.yac.tackle.reachYds);
  });

  it('separation: an overlap is pushed out to contact, the lighter, slower man moves more; a receiver on his route has the right of way', () => {
    const s0 = step(createPlay(CFG, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], CFG);
    const far = (d: Stone, i: number) => ({ ...d, pos: { x: 2 + i * 2, y: 5 }, vel: { x: 0, y: 0 }, path: null });
    const base = { ...s0, line: null, yac: null, disks: s0.disks.map(far) };
    const big = { ...base.disks[1]!, pos: { x: 30, y: 30 }, body: { heightIn: 77, weightLb: 320 } };
    const small = { ...base.disks.find((d) => d.side === 'defense')!, pos: { x: 30.3, y: 30 }, body: { heightIn: 70, weightLb: 190 } };
    const s = separate({ ...base, disks: base.disks.map((d) => (d.id === big.id ? big : d.id === small.id ? small : d)) }, CFG);
    const A = s.disks.find((d) => d.id === big.id)!, B = s.disks.find((d) => d.id === small.id)!;
    expect(gap(A, B)).toBeCloseTo(contactYds(A, B, CFG), 6);
    expect(Math.abs(B.pos.x - 30.3)).toBeGreaterThan(Math.abs(A.pos.x - 30));
    // Deterministic: the same state, the same push.
    expect(separate({ ...base, disks: base.disks.map((d) => (d.id === big.id ? big : d.id === small.id ? small : d)) }, CFG)).toEqual(s);
    // A pass before the throw: the covering man gives way to the receiver on his route.
    const pass = step(createPlay(CFG, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], CFG);
    const wr = pass.disks.find((d) => d.role === 'WR' && d.path?.kind === 'route')!;
    const cb = pass.disks.find((d) => d.role === 'CB')!;
    const placed = { ...pass, line: null, disks: pass.disks.map((d, i) => (d.id === wr.id ? { ...d, pos: { x: 40, y: 50 } } : d.id === cb.id ? { ...d, pos: { x: 40.2, y: 50 } } : far(d, i))) };
    const after = separate(placed, CFG);
    expect(after.disks.find((d) => d.id === wr.id)!.pos).toEqual({ x: 40, y: 50 });
    expect(after.disks.find((d) => d.id === cb.id)!.pos.x).toBeGreaterThan(40.2);
  });

  it('across many snaps no two bodies overlap past the tolerance, and no two opponents not blocking each other are within 0.6 yd', { timeout: 120_000 }, () => {
    let ticks = 0, close = 0, worst = 0;
    for (const states of snaps(CFG)) {
      for (const s of states) {
        if (s.phase !== 'live') continue;
        ticks++;
        const blocked = new Set<string>();
        for (const e of s.line?.engagements ?? []) for (const b of e.blockerIds) blocked.add(`${b}|${e.rusherId}`);
        let any = false;
        for (const a of s.disks)
          for (const b of s.disks) {
            if (a.id >= b.id || a.side === b.side) continue;
            const d = gap(a, b);
            worst = Math.max(worst, contactYds(a, b, CFG) - d);
            if (d < 0.6 && !blocked.has(`${a.id}|${b.id}`) && !blocked.has(`${b.id}|${a.id}`) && a.block?.withId !== b.id) any = true;
          }
        if (any) close++;
      }
    }
    expect(ticks).toBeGreaterThan(1000);
    expect(worst).toBeLessThan(0.1);
    expect(close / ticks).toBeLessThan(0.005);
    // Without bodies the disks pass through each other (about a fifth of live ticks in league games).
    let offClose = 0, offTicks = 0;
    for (const states of snaps(OFF, 4)) for (const s of states) {
      if (s.phase !== 'live') continue;
      offTicks++;
      if (s.disks.some((a) => s.disks.some((b) => a.side === 'offense' && b.side === 'defense' && gap(a, b) < 0.6 && !s.line?.engagements.some((e) => e.rusherId === b.id && e.blockerIds.includes(a.id))))) offClose++;
    }
    expect(offClose / offTicks).toBeGreaterThan(0.02);
  });

  it('blocks start only when the bodies meet: an engaged pair stands at contact, and every new block was made from in reach', { timeout: 120_000 }, () => {
    let blocks = 0, pairs = 0, apart = 0;
    for (const states of snaps(CFG)) {
      for (let k = 1; k < states.length; k++) {
        const prev = states[k - 1]!, s = states[k]!;
        for (const e of s.events) {
          if (e.type !== 'engage') continue;
          const b = prev.disks.find((d) => d.id === e.blockerId)!, r = prev.disks.find((d) => d.id === e.rusherId)!;
          // The state before the tick; within the tick each man moves at most a tick's running (≤ 0.5 yd).
          expect(gap(b, r)).toBeLessThan(contactYds(b, r, CFG) + C.contactMarginYds + 1);
          blocks++;
        }
        for (const e of s.line?.engagements ?? []) {
          if (e.blockerIds.length !== 1) continue;
          const b = s.disks.find((d) => d.id === e.blockerIds[0])!, r = s.disks.find((d) => d.id === e.rusherId)!;
          expect(gap(b, r)).toBeGreaterThan(contactYds(b, r, CFG) - 0.1);
          // A third body squeezing into the pair's contact point (a pile) can part them for a tick or two.
          expect(gap(b, r)).toBeLessThan(contactYds(b, r, CFG) + 0.75);
          pairs++;
          if (gap(b, r) > contactYds(b, r, CFG) + 0.25) apart++;
        }
      }
    }
    expect(blocks).toBeGreaterThan(50);
    expect(apart / pairs).toBeLessThan(0.02);
  });

  it('is deterministic: the same snap twice is the same play', () => {
    const a = snaps(CFG, 2), b = snaps(CFG, 2);
    expect(a.map((x) => x[x.length - 1])).toEqual(b.map((x) => x[x.length - 1]));
  });

  it("an engine-run carrier's aim bends round a body dead ahead and leaves an open lane alone", () => {
    const s0 = step(createPlay(CFG, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], CFG);
    const c = man('o9', 'RB', 26, 40);
    const wall = man('o1', 'OL', 26.1, 41.5);
    const state = { ...s0, line: null, disks: [c, wall] } as PlayState;
    const aim = aroundBodies(c, { x: 26, y: 46 }, state, CFG);
    // The lineman stands a little to his right: he goes left of him.
    expect(aim.x).toBeLessThan(26);
    const open = { ...state, disks: [c, man('o1', 'OL', 29, 41.5)] } as PlayState;
    expect(aroundBodies(c, { x: 26, y: 46 }, open, CFG)).toEqual({ x: 26, y: 46 });
  });
});
