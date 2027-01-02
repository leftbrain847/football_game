/** Receiver v defender at the ball (src/game/learned/at_ball/, docs/decisions/learned_matchups.md, lane R5). */
import { describe, expect, it } from 'vitest';
import { step, type PlayState } from '../../../engine/src';
import { ballIsUp, CATCH, drawCatchPair, drawLead } from '../../../src/game/learned/at_ball/matchup';
import { CATCH_SEEN, DEFENDER_OPTIONS, RECEIVER_OPTIONS, catchInputs, catchOpen, catchRead, catchSee, catchMine } from '../../../src/game/learned/at_ball/mind';
import { catchEnd, catchEpa, catchJob } from '../../../src/game/learned/at_ball/pay';
import { lineUp, sceneFor, withStrength, type Assignments, type Side } from '../../../src/game/learned/drill';
import { AT_THE_BALL } from '../../../src/game/learned/drills/at_the_ball';
import { playRep, type Chooser } from '../../../src/game/learned/rep';
import { epaOf, goalSituation } from '../../../src/game/learned/situation';

const D = withStrength(AT_THE_BALL!), FULL: Assignments = { back: 'line', tackler: 'line' }, four = goalSituation(4), scene = sceneFor(D, four, FULL);
const optionsOf = { back: RECEIVER_OPTIONS, tackler: DEFENDER_OPTIONS };
/** A man who always does the first of these that is open. */
const always = (...ids: string[]): Chooser => (s, side) => { const m = catchOpen(s, scene.config, side, D.men(s)); return Math.max(0, ids.map((id) => optionsOf[side].findIndex((o) => o.id === id)).find((i) => i >= 0 && m & (1 << i)) ?? 0); };
const rep = (seed: number, back: Chooser, tackler: Chooser, sit = four) => playRep(seed, D.draw(seed, sit), () => ({ back, tackler }), FULL, D);
/** A rep stopped the tick the ball goes up. */
function up(seed: number): PlayState {
  let s = lineUp(D, scene.config, D.setup(scene.config, seed, D.draw(seed, four)));
  s = step(s, [...D.snap!(s, D.men(s)), { type: 'snap' }], scene.config);
  for (let i = 0; i < 100 && !ballIsUp(s); i++) s = step(s, D.extra!(s, scene, D.men(s)), scene.config);
  return s;
}
const count = (n: number, f: (i: number) => boolean): number => { let k = 0; for (let i = 0; i < n; i++) if (f(i)) k++; return k; };

describe('the rep', () => {
  it('always gets the ball in the air, near the line to gain, and is over by itself', () => {
    for (let i = 0; i < 60; i++) {
      const s = up(i);
      expect(s.ball.status).toBe('inFlight');
      expect(s.disks).toHaveLength(3);
      const x = rep(i, always('ball'), always('ball'));
      expect(x.state.phase).toBe('resolved');
      expect(x.driver.traces.back.n).toBeGreaterThan(3);
    }
    for (const line of [1, 4, 10, 15, 20]) for (let i = 0; i < 40; i++) {
      const at = drawLead(i, goalSituation(line), 16).spot;
      expect(at.y).toBeGreaterThanOrEqual(Math.max(CATCH.depth.lo, line - 4));
      expect(at.y).toBeLessThanOrEqual(Math.min(CATCH.depth.hi, line + 5) + 1e-9);
      expect(at.x).toBeGreaterThan(0);
      expect(at.x).toBeLessThan(16);
    }
  });
  it('draws every rating and both bodies on their own, and the same rep for the same seed', () => {
    expect(drawCatchPair(5)).toEqual(drawCatchPair(5));
    expect(drawCatchPair(5)).not.toEqual(drawCatchPair(6));
    const p = Array.from({ length: 200 }, (_, i) => drawCatchPair(i)), hands = p.map((x) => x.back.ratings.hands!), cover = p.map((x) => x.tackler.ratings.coverage!);
    expect(Math.min(...hands)).toBeLessThan(25);
    expect(Math.max(...hands)).toBeGreaterThan(85);
    const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length, mh = mean(hands), mc = mean(cover);
    const r = mean(hands.map((h, i) => (h - mh) * (cover[i]! - mc))) / Math.sqrt(mean(hands.map((h) => (h - mh) ** 2)) * mean(cover.map((c) => (c - mc) ** 2)));
    expect(Math.abs(r)).toBeLessThan(0.2);
  });
});

describe('what each man does changes what happens', () => {
  it('a receiver who goes to it catches more than one who stands, and a defender who goes takes some away', () => {
    const n = 150, got = (b: Chooser, t: Chooser): number => count(n, (i) => rep(i, b, t).made);
    const stood = got(always(), always()), ran = got(always('ball'), always()), met = got(always('ball'), always('ball'));
    expect(stood).toBeLessThan(0.25 * n);
    expect(ran).toBeGreaterThan(stood + 0.3 * n);
    expect(met).toBeLessThan(ran - 0.1 * n);
  });
  it('an act is open only when the engine would do it: a catch call, and a jump near where it comes down', () => {
    let near = 0, far = 0;
    for (let i = 0; i < 40; i++) {
      const s = up(i), men = D.men(s), names = (side: Side): string[] => optionsOf[side].filter((_, o) => catchOpen(s, scene.config, side, men) & (1 << o)).map((o) => o.id);
      expect(names('back')).toEqual(RECEIVER_OPTIONS.map((o) => o.id));
      const at = s.disks.find((d) => d.id === men.tackler)!.pos, to = (s.ball as { to: { x: number; y: number } }).to, close = Math.hypot(at.x - to.x, at.y - to.y) <= scene.config.defender.playBall.rangeYds;
      expect(names('tackler').includes('pick')).toBe(close);
      expect(names('tackler').includes('swat')).toBe(close);
      if (close) near++; else far++;
    }
    expect(Math.min(near, far)).toBeGreaterThan(0);
  });
  it('a catch ends it there', () => {
    for (let i = 0; i < 40; i++) {
      const x = rep(i, always('timed'), always());
      if (!x.made) continue;
      expect(x.state.result?.reason === 'arrival' || x.state.result?.reason === 'touchdown').toBe(true);
      expect(x.yards).toBeCloseTo((x.state.ball as { pos: { y: number } }).pos.y - x.state.losY, 6);
    }
  });
});

describe('what he sees', () => {
  it('is as many numbers as it says, and the same picture mirrored left for right', () => {
    const s = up(4), men = D.men(s), W = scene.config.sport.field.widthYds, out = new Float32Array(CATCH_SEEN + 2).fill(9);
    catchSee(s, scene.config, four, men, out);
    expect(out[CATCH_SEEN - 1]).not.toBe(9);
    expect([...out.subarray(CATCH_SEEN)]).toEqual([9, 9]);
    const flip = (v: { x: number; y: number }) => ({ x: W - v.x, y: v.y }), turn = (v: { x: number; y: number }) => ({ x: -v.x, y: v.y });
    const b = s.ball as Extract<PlayState['ball'], { status: 'inFlight' }>, t: PlayState = { ...s, ball: { ...b, from: flip(b.from), to: flip(b.to) }, disks: s.disks.map((d) => ({ ...d, pos: flip(d.pos), vel: turn(d.vel) })) };
    const other = new Float32Array(CATCH_SEEN);
    catchSee(t, scene.config, four, men, other);
    other.forEach((v, i) => expect(v).toBeCloseTo(out[i]!, 4));
  });
});

describe('the pay', () => {
  it('is for the catch, or for no catch, and nothing while it is up', () => {
    const s = up(2), men = D.men(s);
    expect([catchJob(s, 'back', men), catchJob(s, 'tackler', men), catchEpa(s, four, men)]).toEqual([0, 0, 0]);
    const ends = new Set<string>();
    for (let i = 0; i < 250; i++) {
      const x = rep(i, always('ball'), always('ball')).state, e = catchEnd(x, men);
      ends.add(e.by ?? 'nobody');
      expect(catchJob(x, 'back', men) + catchJob(x, 'tackler', men)).toBe(1);
      expect(catchJob(x, 'back', men)).toBe(e.by === 'back' ? 1 : 0);
      if (e.by === null) expect(catchEpa(x, four, men)).toBeCloseTo(epaOf(four, 0), 9);
      if (e.by === 'tackler') expect(catchEpa(x, four, men)).toBeLessThan(epaOf(four, 0));
    }
    expect(ends).toEqual(new Set(['back', 'tackler', 'nobody']));
  });
});

describe('in a play with more men', () => {
  it('a ball another receiver caught is no catch for this one, and a stop for the man on him', () => {
    for (let i = 0, seen = 0; seen < 5; i++) {
      const x = rep(i, always('timed'), always()), men = D.men(x.state);
      if (!x.made) continue;
      seen++;
      const other = { ...x.state, disks: [...x.state.disks, { ...x.state.disks.find((d) => d.id === men.back)!, id: 'o9' }] }, his = { back: 'o9', tackler: men.tackler };
      expect([catchJob(other, 'back', men), catchJob(other, 'back', his), catchJob(other, 'tackler', his)]).toEqual([1, 0, 1]);
    }
  });
});

describe('a person in his place', () => {
  it('his stick and buttons are that man’s orders, and read as the nearest option', () => {
    const s = up(6), men = D.men(s), to = catchInputs(s, scene.config, 'back', 1, men)[0] as { go: { x: number; y: number } };
    expect(catchMine(s, 'back', [{ type: 'steer', ...to.go }], men)).toEqual([{ type: 'mind', id: men.back, go: to.go }]);
    expect(catchMine(s, 'tackler', [{ type: 'defAction' }], men)).toEqual([{ type: 'mind', id: men.tackler, act: { do: 'swat' } }]);
    expect(catchRead(s, scene.config, 'back', [{ type: 'steer', x: 0, y: 0 }], men)).toBe(0);
    expect(RECEIVER_OPTIONS[catchRead(s, scene.config, 'back', [{ type: 'catchCall', call: 'high' }], men)]!.id).toBe('high');
    expect(DEFENDER_OPTIONS[catchRead(s, scene.config, 'tackler', [{ type: 'defAction' }], men)]!.id).toBe('swat');
    expect(['ball', 'under', 'over', 'man']).toContain(RECEIVER_OPTIONS[catchRead(s, scene.config, 'back', [{ type: 'steer', ...to.go }], men)]!.id);
  });
});
