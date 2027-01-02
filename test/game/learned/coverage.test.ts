/** Receiver v coverage (src/game/learned/drills/coverage*.ts; docs/decisions/learned_matchups.md). */
import { describe, expect, it } from 'vitest';
import { step, type PlayState } from '../../../engine/src';
import { inputsOf, lineUp, sceneFor, seeAll, withStrength, type Assignments, type Scene, type Side } from '../../../src/game/learned/drill';
import { COVERAGE } from '../../../src/game/learned/drills/coverage';
import { COVER_OPTIONS, RECEIVER_OPTIONS } from '../../../src/game/learned/drills/coverage_mind';
import { COVERAGE_MEN, ROUTE_GOALS, type CoverageSit } from '../../../src/game/learned/drills/coverage_rep';
import { RepDriver, brainDriver, playRep, type Chooser } from '../../../src/game/learned/rep';
import { freshNets } from '../../../src/game/learned/session';

const D = withStrength(COVERAGE!), FULL: Assignments = { back: 'line', tackler: 'line' };
const at = (ids: readonly { id: string }[], id: string): number => ids.findIndex((o) => o.id === id);
const SPOT = at(RECEIVER_OPTIONS, 'spot'), BALL = at(COVER_OPTIONS, 'ball'), AHEAD = at(COVER_OPTIONS, 'ahead');
const always = (o: number): Chooser => () => o;
/** Runs with him, then goes to the ball: a plain cover man to measure against. */
const shadow: Chooser = (s) => (s.ball.status === 'inFlight' ? BALL : AHEAD);
const rep = (seed: number, goal: number | null, back: Chooser, tackler: Chooser, asks = FULL) => {
  const spec = D.draw(seed, goal === null ? null : D.goal(goal));
  return { ...playRep(seed, spec, () => ({ back, tackler }), asks, D), sit: spec.sit as CoverageSit };
};
/** A rep played to `ms` after the snap, and its scene. */
function until(seed: number, sit: CoverageSit, ms: number, back = always(SPOT), tackler = shadow): { s: PlayState; scene: Scene } {
  const scene = sceneFor(D, sit, FULL), spec = D.draw(seed, sit);
  let s = lineUp(D, scene.config, D.setup(scene.config, seed, spec));
  const d = new RepDriver(scene, { back, tackler }, FULL);
  s = step(s, [...(D.snap?.(s, D.men(s)) ?? []), { type: 'snap' }], scene.config);
  while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < ms) s = step(s, d.inputs(s), scene.config);
  return { s, scene };
}
const sees = (s: PlayState, scene: Scene, side: Side): number[] => { const out = new Float32Array(inputsOf(D)).fill(99); seeAll(s, scene, side, COVERAGE_MEN, out); return [...out]; };

describe('the coverage rep', () => {
  it('gets the ball to the spot exactly on time, whatever the men do, and ends there', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const x = rep(seed, seed % 2 ? ROUTE_GOALS[seed % ROUTE_GOALS.length]!.up : null, always(seed % RECEIVER_OPTIONS.length), always(seed % COVER_OPTIONS.length));
      expect(x.state.result?.reason, `seed ${seed}`).toBe('arrival');
      expect(x.state.timeMs - x.state.snapTimeMs!, `seed ${seed}`).toBe(x.sit.spot.ms);
    }
  });
  it('is reachable: a man nobody covers, running straight there, is open at every goal', () => {
    for (const g of ROUTE_GOALS) {
      let caught = 0;
      for (let i = 0; i < 20; i++) caught += D.job(rep(i, g.up, always(SPOT), always(0)).state, rep(i, g.up, always(SPOT), always(0)).sit, 'back', COVERAGE_MEN);
      expect(caught / 20, g.label).toBeGreaterThan(0.55);
    }
  });
  it('plays the same rep again from the same seed', () => {
    const a = rep(7, 10, always(SPOT), shadow), b = rep(7, 10, always(SPOT), shadow);
    expect(a.state).toEqual(b.state);
  });
  it('draws every spot, side and depth, and a goal fixes only the spot', () => {
    const any = Array.from({ length: 200 }, (_, i) => D.draw(i, null).sit as CoverageSit), curl = Array.from({ length: 50 }, (_, i) => D.draw(i, D.goal(10)).sit as CoverageSit);
    expect(new Set(any.map((x) => x.down)).size).toBe(4);
    expect(new Set(any.map((x) => x.cushionYds)).size).toBe(13);
    expect(Math.max(...any.map((x) => x.spot.up)) - Math.min(...any.map((x) => x.spot.up))).toBeGreaterThan(20);
    expect(new Set(curl.map((x) => `${x.spot.across}|${x.spot.up}|${x.spot.ms}`)).size).toBe(1);
    expect(new Set(curl.map((x) => x.side)).size).toBe(2);
    // Never out of bounds.
    for (const x of [...any, ...curl]) expect(x.splitYds - x.spot.across).toBeLessThan(25);
  });
});

describe('what each man sees', () => {
  const sit = D.draw(3, D.goal(10)).sit as CoverageSit, other: CoverageSit = { ...sit, spot: { across: -4, up: 9, ms: 3000 } };
  it('never tells the cover man the spot or the time', () => {
    // The same moment with another spot and time in mind: the ball is still in the passer's hand.
    const { s, scene } = until(3, sit, 900);
    expect(s.ball.status).toBe('held');
    expect(sees(s, { ...scene, sit: other }, 'tackler')).toEqual(sees(s, scene, 'tackler'));
    expect(sees(s, { ...scene, sit: other }, 'back')).not.toEqual(sees(s, scene, 'back'));
  });
  it('shows him the ball once it is thrown, and only then lets him go to it', () => {
    const before = until(3, sit, 900), after = until(3, sit, sit.spot.ms - 150);
    expect(after.s.ball.status).toBe('inFlight');
    expect(D.open(before.s, before.scene, 'tackler', COVERAGE_MEN) & (1 << BALL)).toBe(0);
    expect(D.open(after.s, after.scene, 'tackler', COVERAGE_MEN) & (1 << BALL)).not.toBe(0);
  });
  it('fills every place with a number near −1 to 1', () => {
    const { s, scene } = until(3, sit, sit.spot.ms - 150);
    for (const side of ['back', 'tackler'] as const) for (const v of sees(s, scene, side)) expect(Math.abs(v)).toBeLessThanOrEqual(2);
  });
});

describe('an area to guard', () => {
  const { guard: _g, second: _s, ...sit } = D.draw(3, D.goal(10)).sit as CoverageSit, here: CoverageSit = { ...sit, guard: { across: sit.spot.across + 2, up: sit.spot.up } }, away: CoverageSit = { ...sit, guard: { across: sit.spot.across, up: sit.spot.up + 11 } };
  const AREA = at(COVER_OPTIONS, 'area'), play = (x: CoverageSit, t: Chooser) => playRep(3, { ...D.draw(3, x), sit: x }, () => ({ back: always(SPOT), tackler: t }), FULL, D).state;
  it('is the cover man’s on half the reps, half of them with the spot in it, and the receiver isn’t told', () => {
    const all = Array.from({ length: 400 }, (_, i) => D.draw(i, D.goal(10)).sit as CoverageSit), guards = all.filter((x) => x.guard);
    const inIt = guards.filter((x) => Math.hypot(x.guard!.across - x.spot.across, x.guard!.up - x.spot.up) <= 8);
    expect(guards.length).toBeGreaterThan(160); expect(guards.length).toBeLessThan(240);
    expect(inIt.length / guards.length).toBeGreaterThan(0.4); expect(inIt.length / guards.length).toBeLessThan(0.65);
    const { s, scene } = until(3, sit, 900);
    expect(sees(s, { ...scene, sit: here }, 'back')).toEqual(sees(s, scene, 'back'));
    expect(sees(s, { ...scene, sit: here }, 'tackler')).not.toEqual(sees(s, scene, 'tackler'));
    expect(D.marks!(s, { ...scene, sit: here }, 'back', COVERAGE_MEN)).toHaveLength(1);
  });
  it('pays him for no catch there, and nothing that happens outside it costs him his job', () => {
    const a = play(here, shadow), b = play(away, always(0)), c = play(sit, always(0));
    expect(D.job(a, here, 'tackler', COVERAGE_MEN)).toBeCloseTo(1 - D.job(a, here, 'back', COVERAGE_MEN), 9);
    expect(D.job(b, away, 'tackler', COVERAGE_MEN)).toBe(1);
    expect(D.job(c, sit, 'tackler', COVERAGE_MEN)).toBeLessThan(0.5);
  });
  it('brings a second receiver to it when his man goes elsewhere: staying home pays, following him does not', () => {
    const reps = Array.from({ length: 400 }, (_, i) => [i, D.draw(i, D.goal(10))] as const).filter(([, x]) => (x.sit as CoverageSit).second !== undefined).slice(0, 25);
    expect(reps).toHaveLength(25);
    const mean = (t: Chooser): number => reps.reduce((v, [i, x]) => { const s = playRep(i, x, () => ({ back: always(SPOT), tackler: t }), FULL, D).state; expect(s.timeMs - s.snapTimeMs!).toBe((x.sit as CoverageSit).spot.ms); return v + D.job(s, x.sit, 'tackler', COVERAGE_MEN) / 25; }, 0);
    expect(mean(always(AREA))).toBeGreaterThan(mean(always(AHEAD)) + 0.15);
  });
  it('is somewhere he can go, only when he has one', () => {
    const { s, scene } = until(3, sit, 300);
    expect(D.open(s, scene, 'tackler', COVERAGE_MEN) & (1 << AREA)).toBe(0);
    expect(D.open(s, { ...scene, sit: here }, 'tackler', COVERAGE_MEN) & (1 << AREA)).not.toBe(0);
    const end = play(away, always(AREA)), me = end.disks.find((m) => m.id === COVERAGE_MEN.tackler)!, r = end.disks.find((m) => m.id === COVERAGE_MEN.back)!;
    expect(Math.hypot(me.pos.x - (r.home.x - sit.side * away.guard!.across), me.pos.y - end.losY - away.guard!.up)).toBeLessThan(1.5);
  });
});

describe('what it pays', () => {
  it('pays nothing before the ball is there, then the chance of the catch to one and the rest to the other', () => {
    const sit = D.draw(5, D.goal(6)).sit as CoverageSit, { s } = until(5, sit, 800), x = rep(5, 6, always(SPOT), shadow);
    expect([D.job(s, sit, 'back', COVERAGE_MEN), D.job(s, sit, 'tackler', COVERAGE_MEN), D.epa(s, sit, COVERAGE_MEN)]).toEqual([0, 0, 0]);
    const a = D.job(x.state, x.sit, 'back', COVERAGE_MEN), b = D.job(x.state, x.sit, 'tackler', COVERAGE_MEN);
    expect(a + b).toBeCloseTo(1, 9);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(1);
  });
  it('is worth less the closer the cover man is, and nothing if the receiver never goes', () => {
    const mean = (b: Chooser, t: Chooser): number => { let v = 0; for (let i = 0; i < 40; i++) { const x = rep(i, 10, b, t); v += D.job(x.state, x.sit, 'back', COVERAGE_MEN) / 40; } return v; };
    const free = mean(always(SPOT), always(0)), covered = mean(always(SPOT), shadow);
    expect(free).toBeGreaterThan(covered + 0.15);
    expect(mean(always(0), always(0))).toBe(0);
  });
  it('leaves both empty minds standing', () => {
    const nets = freshNets(1, undefined, D), x = playRep(2, D.draw(2, D.goal(10)), (c) => ({ back: brainDriver(nets.back, c, 2), tackler: brainDriver(nets.tackler, c, 2) }), FULL, D);
    for (const side of ['back', 'tackler'] as const) { const t = x.driver.traces[side]; expect([...t.did.slice(0, t.n)].every((o) => o === 0)).toBe(true); }
    for (const id of Object.values(COVERAGE_MEN)) { const d = x.state.disks.find((m) => m.id === id)!; expect(Math.hypot(d.pos.x - d.home.x, d.pos.y - d.home.y)).toBeLessThan(0.05); }
  });
});

describe('a person in his place', () => {
  it('runs the way the stick points, and is read as the option closest to it', () => {
    const sit = D.draw(3, D.goal(18)).sit as CoverageSit, { s, scene } = until(3, sit, 300, always(0), always(0));
    expect(D.read(s, scene, 'back', [{ type: 'steer', x: 0, y: 1 }], COVERAGE_MEN)).toBe(SPOT);
    expect(D.mine!(s, scene, 'back', [{ type: 'steer', x: 0, y: 1 }], COVERAGE_MEN)).toEqual([{ type: 'mind', id: COVERAGE_MEN.back, go: { x: 0, y: 1 } }]);
    expect(D.read(s, scene, 'tackler', [], COVERAGE_MEN)).toBe(0);
  });
});
