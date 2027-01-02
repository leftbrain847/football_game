/** Pass blocker v rusher (src/game/learned/pass_block/, docs/decisions/learned_matchups.md). */
import { describe, expect, it } from 'vitest';
import { step, type PlayState } from '../../../engine/src';
import { lineUp, paid, sceneFor, withStrength, type Assignments, type Side } from '../../../src/game/learned/drill';
import { PASS_BLOCK } from '../../../src/game/learned/drills/pass_block';
import { HOLD_GOALS, holdGoal, holdS } from '../../../src/game/learned/pass_block/lineup';
import { BLOCKER_OPTIONS, holdOptions, RUSHER_OPTIONS } from '../../../src/game/learned/pass_block/options';
import { nearYds, reached, throwEpa, THROW_EPA } from '../../../src/game/learned/pass_block/pay';
import { playRep } from '../../../src/game/learned/rep';

const D = withStrength(PASS_BLOCK), JOB: Assignments = { back: 'line', tackler: 'line' };
const at = (side: Side, id: string): number => holdOptions(side).findIndex((o) => o.id === id);
/** A man who does the first of these that is open, every look. */
const only = (side: Side, ...ids: string[]) => (s: PlayState): number => { const open = D.open(s, sceneFor(D, holdGoal(4)), side, D.men(s)); return ids.map((i) => at(side, i)).find((i) => open & (1 << i)) ?? 0; };
const rep = (seed: number, b: string[], r: string[], seconds = 3) => playRep(seed, D.draw(seed, holdGoal(seconds)), () => ({ back: only('back', ...b), tackler: only('tackler', ...r) }), JOB, D);
const many = (n: number, b: string[], r: string[], seconds = 3): number => { let k = 0; for (let i = 0; i < n; i++) k += reached(rep(i, b, r, seconds).state) ? 1 : 0; return k / n; };

describe('pass blocker v rusher', () => {
  it('two men who do nothing stay where they are, and nobody in the engine decides for them', () => {
    for (let i = 0; i < 8; i++) {
      const x = rep(i, ['stand'], ['stand']), start = lineUp(D, D.config(D.draw(i, holdGoal(3)).sit), D.setup(D.config(D.draw(i, holdGoal(3)).sit), i, D.draw(i, holdGoal(3)))), men = D.men(start);
      for (const id of [men.back, men.tackler]) { const a = start.disks.find((d) => d.id === id)!.pos, b = x.state.disks.find((d) => d.id === id)!.pos; expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.75); }
      expect(reached(x.state)).toBe(false);
    }
  });

  it('a rusher with nobody in his way gets there; a blocker who goes to him starts a block', () => {
    expect(many(20, ['stand'], ['straight'], 4)).toBeGreaterThan(0.85);
    let blocks = 0;
    for (let i = 0; i < 20; i++) {
      const spec = D.draw(i, holdGoal(3)), config = D.config(spec.sit);
      let s = lineUp(D, config, D.setup(config, i, spec));
      const men = D.men(s), scene = sceneFor(D, spec.sit);
      s = step(s, [...D.snap!(s, men), { type: 'snap' }], config);
      for (let k = 0; k < 40 && s.phase === 'live'; k++) { s = step(s, [...D.inputs(s, scene, 'back', only('back', 'attack', 'drive')(s), men), ...D.inputs(s, scene, 'tackler', only('tackler', 'through', 'push')(s), men)], config); if (s.line?.engagements.length) { blocks++; break; } }
    }
    expect(blocks).toBeGreaterThan(17);
  });

  it('ends when the time is up, and pays for the goal and nothing else', () => {
    for (const g of HOLD_GOALS) {
      const x = rep(3, ['between', 'front'], ['stand'], g), sit = holdGoal(g);
      expect((x.state.timeMs - x.state.snapTimeMs!) / 1000).toBeCloseTo(g, 1);
      expect([paid(D, x.state, sit, 'back', 'line'), paid(D, x.state, sit, 'tackler', 'line')]).toEqual([1, 0]);
      expect(paid(D, x.state, sit, 'back', 'epa')).toBeCloseTo(throwEpa(nearYds(x.state, D.men(x.state))));
      expect(paid(D, x.state, sit, 'back', 'none')).toBe(0);
    }
    const got = Array.from({ length: 10 }, (_, i) => rep(i, ['stand'], ['straight'], 4)).find((x) => x.state.result?.reason === 'sack')!;
    expect([paid(D, got.state, holdGoal(4), 'back', 'line'), paid(D, got.state, holdGoal(4), 'tackler', 'line')]).toEqual([0, 1]);
    expect(paid(D, got.state, holdGoal(4), 'back', 'epa')).toBeLessThan(-1);
  });

  it('in a play, only the rusher who got there is paid, and only his blocker failed', () => {
    const x = Array.from({ length: 20 }, (_, i) => rep(i, ['stand'], ['straight'], 4)).find((r) => r.state.result?.reason === 'sack')!, sit = holdGoal(4), men = D.men(x.state);
    const pay = (who: typeof men): number[] => [paid(D, x.state, sit, 'back', 'line', who), paid(D, x.state, sit, 'tackler', 'line', who)];
    expect(pay(men)).toEqual([0, 1]);
    expect(pay({ back: 'o9', tackler: 'd3' })).toEqual([1, 0]);
  });

  it('a throw with a rusher nearer is never worth more', () => {
    for (let i = 1; i < THROW_EPA.length; i++) expect(THROW_EPA[i]![1]).toBeGreaterThan(THROW_EPA[i - 1]![1]);
    expect(throwEpa(0)).toBe(THROW_EPA[0]![1]);
    expect(throwEpa(20)).toBe(THROW_EPA[THROW_EPA.length - 1]![1]);
  });

  it('sees the same thing on both sides of the line: a left side rep is a right side rep in a mirror', () => {
    const spec = D.draw(5, holdGoal(3)), config = D.config(spec.sit), scene = sceneFor(D, spec.sit);
    const s = lineUp(D, config, D.setup(config, 5, spec)), men = D.men(s), flip = (x: number): number => 2 * s.spotX - x;
    const t: PlayState = { ...s, disks: s.disks.map((d) => ({ ...d, pos: { x: flip(d.pos.x), y: d.pos.y }, home: { x: flip(d.home.x), y: d.home.y } })) };
    const a = new Float32Array(D.seen), b = new Float32Array(D.seen);
    D.see(s, scene, 'back', men, a, 0); D.see(t, scene, 'back', men, b, 0);
    a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 4));
  });

  it('draws men, spots and times each on their own, and every option is on one line of the panel', () => {
    const asks = new Set<number>();
    for (let i = 0; i < 300; i++) { const r = D.draw(i, null); asks.add(holdS(r.sit)); expect(holdS(r.sit)).toBeGreaterThanOrEqual(2); expect(holdS(r.sit)).toBeLessThanOrEqual(4); }
    expect(asks.size).toBe(9);
    for (const [side, O] of [['back', BLOCKER_OPTIONS], ['tackler', RUSHER_OPTIONS]] as const) {
      expect(O[0]!.stand).toBe(true);
      expect(D.rows[side].flatMap((r) => r.of).sort((p, q) => p - q)).toEqual(O.map((_, i) => i));
    }
  });
});
