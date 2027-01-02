/** Passer v distance and pressure (src/game/learned/drills/passer.ts, docs/decisions/learned_passer.md). */
import { describe, expect, it } from 'vitest';
import { step, type PlayState } from '../../../engine/src';
import { lineUp, seeAll, sceneFor, withStrength, type Assignments, type RepSpec, type Scene, type Side } from '../../../src/game/learned/drill';
import { PASSER, passEnd } from '../../../src/game/learned/drills/passer';
import { PASSER_OPTIONS, PASS_SEEN, lookAround } from '../../../src/game/learned/drills/passer_mind';
import { brainDriver, playRep, RepDriver, type Chooser } from '../../../src/game/learned/rep';
import { Coach, COACH, freshNets, type Nets } from '../../../src/game/learned/session';
import { decide } from '../../../src/game/learned/brain';

const D = withStrength(PASSER!), JOB: Assignments = { back: 'line', tackler: 'line' };
const minds = (n: Nets, seed: number) => (c: Scene) => ({ back: brainDriver(n.back, c, seed), tackler: brainDriver(n.tackler, c, seed) });
const ten = (seed: number): RepSpec => D.draw(seed, D.goal(10));
const snapped = (seed: number, spec = ten(seed)): PlayState => { const config = D.config(spec.sit), s = lineUp(D, config, D.setup(config, seed, spec)); return step(s, [{ type: 'snap' }, ...D.snap!(s, D.men(s))], config); };
/** Throws with touch `at` ms after the snap; the rusher goes whenever he can. */
const thrower = (at: number) => (c: Scene): Record<Side, Chooser> => ({
  back: (s) => (s.timeMs - s.snapTimeMs! >= at ? 6 : 0),
  tackler: (s) => (D.open(s, c, 'tackler', D.men(s)) & 2 ? 1 : 0),
});
const ends = (at: number, n = 60): string[] => Array.from({ length: n }, (_, i) => { const x = playRep(i, ten(i), thrower(at), JOB, D); return passEnd(x.state, D.men(x.state).back).how; });

/** One rep: the stick pushed once at the snap, never again. True when he was held up first and still got to the passer. */
function leaned(seed: number): boolean {
  const spec = ten(seed), scene = sceneFor(D, spec.sit, JOB), d = new RepDriver(scene, { back: () => 0, tackler: null }, JOB);
  let s = snapped(seed, spec), heldAt = 0;
  const q = s.disks.find((x) => x.id === 'o0')!.pos, r = s.disks.find((x) => x.id === 'd0')!.pos, l = Math.hypot(q.x - r.x, q.y - r.y);
  for (let i = 0; i < 200 && s.phase !== 'resolved'; i++) {
    if (D.open(s, scene, 'tackler', D.men(s)) === 1) heldAt++;
    s = step(s, d.inputs(s, i === 0 ? [{ type: 'defSteer', x: (q.x - r.x) / l, y: (q.y - r.y) / l }] : []), scene.config);
  }
  return heldAt > 5 && passEnd(s, 'o0').how === 'sack';
}

describe('passer v pressure', () => {
  it('two empty minds stand until the clock runs out', () => {
    for (let i = 0; i < 8; i++) {
      const n = freshNets(i, 48, D), spec = ten(i), at = snapped(i, spec), x = playRep(i, spec, minds(n, i), JOB, D), men = D.men(at);
      expect(passEnd(x.state, men.back).how).toBe('time');
      for (const side of ['back', 'tackler'] as const) {
        const a = at.disks.find((d) => d.id === men[side])!.pos, b = x.state.disks.find((d) => d.id === men[side])!.pos;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.75);
      }
    }
  });
  it('the same seed is the same rep, from a kept situation too', () => {
    const spec = ten(7), kept = D.draw(7, JSON.parse(JSON.stringify(spec.sit)) as RepSpec['sit']);
    expect(kept).toEqual(spec);
    expect(playRep(7, kept, thrower(1500), JOB, D).state).toEqual(playRep(7, spec, thrower(1500), JOB, D).state);
  });
  it('waiting has a price: a 10-yard throw at 1.6 s is completed more than one at 3 s, and the rusher gets there more', () => {
    const soon = ends(1600), late = ends(3000), n = (a: string[], k: string): number => a.filter((x) => x === k).length;
    expect(n(soon, 'caught')).toBeGreaterThan(n(late, 'caught'));
    expect(n(late, 'sack')).toBeGreaterThan(n(soon, 'sack'));
  });
  it('the rusher sees nothing of the receiver, the man on him or the clock', () => {
    const spec = ten(3), s = snapped(3, spec), scene = sceneFor(D, spec.sit, JOB), a = new Float32Array(PASS_SEEN + 1), b = a.slice();
    const moved: PlayState = { ...s, disks: s.disks.map((d) => (d.id === 'o1' || d.id === 'd1' ? { ...d, pos: { x: d.pos.x + 3, y: d.pos.y + 6 }, ratings: {} } : d)) };
    seeAll(s, scene, 'tackler', D.men(s), a);
    seeAll(moved, { ...scene, config: { ...scene.config, sim: { ...scene.config.sim, pocketTimerMs: 900 } } }, 'tackler', D.men(s), b);
    expect([...b]).toEqual([...a]);
    seeAll(moved, scene, 'back', D.men(s), b);
    expect([...b]).not.toEqual([...a]);
  });
  it('a person throws, and it is read as what he did', () => {
    const spec = ten(4), scene = sceneFor(D, spec.sit, JOB), s = snapped(4, spec), men = D.men(s), yours = [{ type: 'throw' as const, receiverId: 'o1', style: 'bullet' as const }];
    expect(PASSER_OPTIONS[D.read(s, scene, 'back', yours, men)]!.id).toBe('hard');
    expect(step(s, D.mine!(s, scene, 'back', yours, men), scene.config).ball.status).toBe('inFlight');
  });
  it('a person who holds the stick while his rusher is blocked goes when he is free', () => {
    expect(Array.from({ length: 30 }, (_, i) => leaned(i)).filter(Boolean).length).toBeGreaterThan(5);
  });
  it('with one man to throw to, looking around is the drill', () => {
    const c = new Coach(1, null, COACH, D);
    c.asks = JOB; c.goal = D.goal(10); c.left = 60; c.run(() => false);
    const spec = ten(5), scene = sceneFor(D, spec.sit, JOB), s = snapped(5, spec), men = D.men(s);
    const one = decide(c.nets.back, s, scene, 'back', 0, null), all = lookAround(c.nets.back, s, scene.config, spec.sit, men.back, ['o1'], null, 1);
    expect(all.worth[0]!.length).toBe(one.worth.length);
    const drill = lookAround(c.nets.back, s, scene.config, spec.sit, men.back, ['o1'], men.tackler, 1);
    expect(drill.target).toBe('o1');
    expect(drill.worth[0]!.every((v) => Number.isFinite(v))).toBe(true);
  });
});
