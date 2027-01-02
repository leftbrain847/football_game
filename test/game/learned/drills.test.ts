/** What every learned drill keeps to (docs/decisions/learned_drills.md), whichever lane built it, and the two dials. */
import { describe, expect, it } from 'vitest';
import { ASSIGNMENTS, SIDES, inputsOf, paid, sceneFor, seeAll, withStrength, type Assignments, type Drill } from '../../../src/game/learned/drill';
import { DRILLS, drillOf } from '../../../src/game/learned/drills';
import { OKLAHOMA } from '../../../src/game/learned/drills/oklahoma';
import { LEARNED } from '../../../src/game/learned/lab';
import { packNet } from '../../../src/game/learned/net';
import { brainDriver, playRep } from '../../../src/game/learned/rep';
import { Coach, COACH, freshNets, LearnedSession, readLearned, readStages, type Nets } from '../../../src/game/learned/session';

const NONE: Assignments = { back: 'none', tackler: 'none' }, FULL: Assignments = { back: 'line', tackler: 'line' };
const minds = (n: Nets, seed: number) => (c: Parameters<typeof brainDriver>[1]) => ({ back: brainDriver(n.back, c, seed), tackler: brainDriver(n.tackler, c, seed) });
const lab = withStrength(OKLAHOMA);
const taught = (d: Drill, reps: number, asks = FULL): Coach => { const c = new Coach(1, null, COACH, d); c.goal = d.goal(d.goals[0]!); c.ask(asks); c.left = reps; c.run(() => false); return c; };

describe.each(DRILLS.map((d) => [d.id, d] as const))('%s', (_id, d) => {
  it('says what each man can do, every option on one line of the panel, the first of them nothing', () => {
    for (const side of SIDES) {
      expect(d.rows[side].flatMap((r) => r.of).sort((a, b) => a - b)).toEqual(d.options[side].map((_, i) => i));
      expect(d.options[side].length).toBeLessThanOrEqual(30);
    }
    expect(d.strength).toBe(true);
    // The lab names them all one way: one man v the other.
    expect(d.words.tile).toMatch(/^[A-Z][a-z]+( [a-z]+)* v [a-z]+/);
  });

  it('with empty minds both only ever do nothing, whatever the reps', () => {
    const n = freshNets(1, COACH.hidden, d);
    for (let i = 0; i < 4; i++) {
      const x = playRep(i, d.draw(i, null), minds(n, i), NONE, d);
      expect(x.state.phase).toBe('resolved');
      for (const side of SIDES) {
        const t = x.driver.traces[side];
        expect(t.n).toBeGreaterThan(0);
        expect([...t.did.subarray(0, t.n)].every((o) => o === 0)).toBe(true);
        expect([...t.seen].every((v) => Number.isFinite(v))).toBe(true);
      }
    }
  });

  it('learns from practice, and a rep replays exactly', () => {
    const c = taught(d, 40), n = freshNets(1, COACH.hidden, d);
    for (const side of SIDES) expect(c.nets[side].w).not.toEqual(n[side].w);
    const play = () => playRep(7, d.draw(7, c.goal), minds(c.nets, 7), FULL, d);
    const a = play(), b = play();
    expect(b.state).toEqual(a.state);
    // The job is a goal one of them reaches: never more than all of it, for either.
    for (const side of SIDES) { const v = paid(d, a.state, c.goal!, side, 'line'); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  }, 60_000);
});

describe('how strongly he follows his assignment', () => {
  const sit = lab.goal(4), x = playRep(3, lab.draw(3, sit), () => ({ back: () => 3, tackler: () => 0 }), FULL, lab);
  it('is the share of his pay that is for the job, the rest EPA; off pays nothing', () => {
    const at = (a: (typeof ASSIGNMENTS)[number]) => paid(lab, x.state, sit, 'back', a), job = at('line'), epa = at('epa');
    expect(job).toBe(1);
    expect(at('none')).toBe(0);
    expect(at('q25')).toBeCloseTo(0.25 * job + 0.75 * epa, 9);
    expect(at('q50')).toBeCloseTo(0.5 * job + 0.5 * epa, 9);
    expect(at('q75')).toBeCloseTo(0.75 * job + 0.25 * epa, 9);
  });
  it('is the last thing he sees, his own and not the other man’s', () => {
    const s = x.state, men = lab.men(s), eye = (asks: Assignments, side: 'back' | 'tackler') => { const out = new Float32Array(inputsOf(lab)); seeAll(s, sceneFor(lab, sit, asks), side, men, out); return out; };
    const a = eye({ back: 'q25', tackler: 'line' }, 'back'), b = eye({ back: 'line', tackler: 'line' }, 'back');
    expect([a.at(-1), b.at(-1), eye({ back: 'q25', tackler: 'line' }, 'tackler').at(-1)]).toEqual([-0.5, 1, 1]);
    expect(a.subarray(0, -1)).toEqual(b.subarray(0, -1));
  });
  it('off, a man stands however much he has learned', () => {
    const c = taught(lab, 40), asks: Assignments = { back: 'none', tackler: 'line' }, r = playRep(5, lab.draw(5, sit), minds(c.nets, 5), asks, lab), t = r.driver.traces;
    expect([...t.back.did.subarray(0, t.back.n)].every((o) => o === 0)).toBe(true);
    expect([...t.tackler.did.subarray(0, t.tackler.n)].some((o) => o !== 0)).toBe(true);
  });
  it('can be drawn fresh every practice rep, so one mind covers every setting', () => {
    const c = new Coach(1, null, COACH, lab), seen = new Set<string>();
    c.plan = (draw) => { const asks = { back: ASSIGNMENTS[1 + Math.floor(draw() * 5)]!, tackler: 'line' as const }; seen.add(asks.back); return { sit, asks }; };
    c.left = 40; c.run(() => false);
    expect(seen.size).toBe(5);
    expect(c.reps).toBe(40);
  });
});

describe('a trained level', () => {
  it('becomes that man’s mind, he learns on from it, and his own comes back', () => {
    const old = taught(lab, 30), level = { reps: 5000, mind: packNet(old.nets.back) };
    const c = new Coach(2, null, COACH, lab);
    c.ask(FULL);
    c.left = 20; c.run(() => false);
    const own = packNet(c.nets.back), other = c.nets.tackler.w.slice();
    c.load('back', level);
    expect([c.had('back'), c.had('tackler')]).toEqual([5000, 20]);
    expect(c.nets.tackler.w).toEqual(other);
    expect(packNet(c.nets.back)).toEqual(level.mind);
    c.left = 10; c.run(() => false);
    expect(c.had('back')).toBe(5010);
    expect(packNet(c.nets.back)).not.toEqual(level.mind);
    // Kept and read back between visits, then his own again.
    const again = new Coach(2, JSON.parse(JSON.stringify(c.save())), COACH, lab);
    expect([again.level.back, again.had('back')]).toEqual([5000, 5010]);
    again.load('back', null);
    expect(packNet(again.nets.back)).toEqual(own);
    expect([again.level.back, again.had('back')]).toEqual([undefined, 20]);
  });
  it('is only read when it is this drill’s', () => {
    const s = taught(lab, 5).stage();
    expect(readStages({ stages: [s, { ...s, reps: 2 }, null, { reps: 1 }] }, lab).map((x) => x.reps)).toEqual([2, 5]);
    expect(readStages([s], OKLAHOMA)).toEqual([]);
  });
});

describe('the live game', () => {
  it('has only Learned Oklahoma, as it was, until the lab is on', () => {
    expect(LEARNED.lab).toBe(false);
    expect(drillOf('learned_oklahoma', false)).toBe(OKLAHOMA);
    expect(OKLAHOMA.strength).toBe(false);
    expect(readLearned({ asks: { back: 'q50', tackler: 'line' } }).asks).toEqual({ back: 'none', tackler: 'line' });
    expect(readLearned({ asks: { back: 'q50', tackler: 'line' } }, lab).asks).toEqual({ back: 'q50', tackler: 'line' });
  });
  it('a session plays any drill', () => {
    const S = new LearnedSession({ ...readLearned(null, lab), asks: FULL }, 5, freshNets(1, COACH.hidden, lab), lab);
    S.begin();
    expect(S.scene.drill).toBe(lab);
    expect(S.toSend(1)).toBeNull();
  });
});
