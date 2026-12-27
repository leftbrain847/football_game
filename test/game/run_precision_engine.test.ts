/**
 * Run precision, the sim's half (J, 2026-12-06: "the interactions between players are too imprecise... Players score TDs
 * yet don't pass the 2 yard line"): a tackle is made from an arm and a step (`yac.tackle.reachYds`), not from the disks'
 * 2.2–2.4 yd, and the ball is spotted at the carrier's body plus what his momentum carries on, never more than
 * `maxFallYds`. Measured on logged league games replayed from the play log (`run_precision_measure.ts`; `REPORT=1` prints).
 */
// The whole file states its config (docs/decisions/switch_on_3.md): the engine before carriers chose by expected points and the move and tackle physics that came with it; its configs are built as the file loads. The fall forward and the spot were measured on that engine.
import '../../engine/test/ev_off';
import { describe, expect, it } from 'vitest';
import { aiMoveSide, contactYds, DEFAULT_GAME_CONFIG, deepMerge, fallForward, resolveConfig, tackleReach, type Stone } from '../../engine/src';
import { dist, loggedGames, measureSim } from './run_precision_measure';

const CFG = resolveConfig(DEFAULT_GAME_CONFIG);
const T = CFG.yac.tackle;
const man = (id: string, role: Stone['role'], vy = 0): Stone => ({ id, role, side: id.startsWith('d') ? 'defense' : 'offense', pos: { x: 20, y: 50 }, vel: { x: 0, y: vy } }) as Stone;

describe('run precision: the engine', () => {
  it("a tackle's reach: both bodies plus an arm (`body.collision`); without bodies the config's reach, and null the disks' old one", () => {
    const c = man('o5', 'RB'), d = man('d5', 'LB');
    expect(tackleReach(CFG, c, d)).toBeCloseTo(contactYds(c, d, CFG) + CFG.body.collision.armYds, 9);
    const disks = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { body: { collision: { enabled: false } } }));
    expect(tackleReach(disks, c, d)).toBe(T.reachYds);
    const old = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { body: { collision: { enabled: false } }, yac: { tackle: { reachYds: null } } }));
    expect(tackleReach(old, c, d)).toBeCloseTo(old.disks.roles.RB.radiusYds + old.disks.roles.LB.radiusYds + T.marginYds, 9);
  });

  it('forward progress: his momentum carries him on, never past maxFallYds; a standing man is stood up', () => {
    const lb = man('d5', 'LB');
    expect(fallForward(lb, man('o5', 'RB', 7), CFG)).toBeCloseTo(T.fallForwardYds + T.momentumS * 7, 6);
    expect(fallForward(lb, man('o5', 'RB', 0), CFG)).toBeLessThan(0);
    expect(fallForward(lb, man('o5', 'RB', 40), CFG)).toBe(T.maxFallYds);
  });

  it("an AI carrier's move side comes from where the tackler comes from, not only where he stands (`moves.ai.side.fromS`)", () => {
    // Right of the middle, running upfield; the man square in front of him (0.2 yd across) but running across from his left.
    const c = { pos: { x: 30, y: 40 }, vel: { x: 0, y: 7 }, facing: Math.PI / 2 } as unknown as Stone;
    const t = { pos: { x: 30.2, y: 41.5 }, vel: { x: 5, y: -3 }, facing: 0 } as unknown as Stone;
    // From his left: the juke and the spin go right (+1), the stiff-arm's arm is the left (−1).
    expect((['juke', 'spin', 'stiffArm'] as const).map((m) => aiMoveSide(m, c, t, CFG))).toEqual([1, 1, -1]);
    // Where he stands only: square, so the open field's side (to his left, −1).
    const now = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { moves: { ai: { side: { fromS: 0 } } } }));
    expect(aiMoveSide('juke', c, t, now)).toBe(-1);
  });

  it('logged league games: tackles from arm and a step, the spot near the body, touchdowns with the body near the plane', () => {
    const m = measureSim(loggedGames(2));
    const gap = dist(m.tackleGap), fall = dist(m.fall), td = dist(m.tdShort);
    if (process.env.REPORT) console.log(JSON.stringify({ gap, miss: dist(m.missGap), fall, td, runBlock: dist(m.runBlockGap), overlap: m.overlapTicks / m.ticks }));
    // Measured on the state before the tick that made it: the two close up to a tick's running (≈ 0.75 yd) inside it.
    expect(gap.p50).toBeLessThan(contactYds(man('o5', 'RB'), man('d5', 'LB'), CFG) + CFG.body.collision.armYds + 0.4);
    expect(gap.p50).toBeLessThan(2.1); // was 2.36
    expect(fall.max).toBeLessThanOrEqual(T.maxFallYds + 1e-9);
    expect(fall.p50).toBeLessThan(1); // was 1.67
    expect(td.max).toBeLessThanOrEqual(T.maxFallYds + 1e-9);
    // Bodies (`body.collision`): two opponents not blocking each other are never inside 0.6 yd (was about 19% of live ticks).
    expect(m.overlapTicks / m.ticks).toBeLessThan(0.002);
    // Run blocks start with hands on, not from 2.5 yd.
    expect(dist(m.runBlockGap).p90).toBeLessThan(1.8);
  }, 120_000);
});
