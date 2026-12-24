/** Movement's moments (src/game/next/mo_acts.ts): when a man plants, brakes, which throw and which catch, and what he plays. */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../../engine/src';
import { catchFor, DEFAULT_ACTS as C, inHands, inThrowHand, lookOf, newActs, stepActs, swayRate, THROW_HAND, throwFor, throwWatch, workAction, type ActInput, type ActState } from '../../../src/game/next/mo_acts';
import { FOOTBALL_WORK } from '3d_engine/kits/football/motion/work.js';
import { FOOTBALL_ACTIONS } from '3d_engine/kits/football/motions.js';

const DOWN = Math.PI / 2;
const man = (o: Partial<ActInput> = {}): ActInput => ({ id: 'a', action: 'run', vel: { x: 0, y: 0 }, facing: DOWN, pos: { x: 26, y: 40 }, widthYds: 53.3, tick: 0, timeMs: 0, events: [], ball: null, free: true, way: 'forward', ...o });
/** Run a path of velocities (m/s, by seconds in) for `s` seconds; the acts that began. */
const path = (vel: (t: number) => { x: number; y: number }, s: number, o: Partial<ActInput> = {}) => {
  let st = newActs();
  const began: string[] = [];
  for (let t = 0; t < s; t += 1 / 60) {
    st = stepActs(st, man({ vel: vel(t), tick: Math.floor(t * 20), timeMs: t * 1000, ...o }), 1 / 60);
    if (st.fresh) began.push(st.act!.name);
  }
  return { began, st };
};
const cut = (side: 1 | -1, speed = 4) => (t: number) => {
  const a = DOWN + side * Math.min(1.6, Math.max(0, t - 0.3) * 5);
  return { x: speed * Math.cos(a), y: speed * Math.sin(a) };
};

describe('planting and braking', () => {
  it('a hard cut to his left plants once, and mirrored to his right', () => {
    expect(path(cut(1), 1).began).toEqual(['plant_l']);
    expect(path(cut(-1), 1).began).toEqual(['plant_r']);
  });
  it('ends when its time is up, rests before the next, and lets go at once when someone gets hold of him', () => {
    const { st } = path(cut(1), 0.45);
    expect(st.act?.name).toBe('plant_l');
    let after = st;
    for (let t = 0; t < C.plant.lastS; t += 1 / 60) after = stepActs(after, man({ vel: { x: -4, y: 0 }, tick: 9 }), 1 / 60);
    expect(after.act).toBeNull();
    expect(stepActs(st, man({ vel: { x: -4, y: 0 }, tick: 9, free: false }), 1 / 60).act).toBeNull();
    // Round and round without a break: never two plants inside the rest.
    const spin = path((t) => ({ x: 4 * Math.cos(t * 5), y: 4 * Math.sin(t * 5) }), 3);
    expect(spin.began.length).toBeGreaterThan(1);
    expect(spin.began.length).toBeLessThanOrEqual(Math.ceil(3 / C.restS));
  });
  it('a gentle bend, a sprint through a turn, and a man in someone\'s hands plant nothing', () => {
    expect(path((t) => ({ x: 4 * Math.sin(t), y: 4 * Math.cos(t) }), 1).began).toEqual([]);
    expect(path(cut(1, 8), 1).began).toEqual([]);
    expect(path(cut(1), 1, { free: false }).began).toEqual([]);
  });
  it('pulling up from a run brakes; easing down does not', () => {
    expect(path((t) => ({ x: 0, y: Math.max(0, 6 - Math.max(0, t - 0.3) * 9) }), 1.5).began).toEqual(['brake']);
    expect(path((t) => ({ x: 0, y: Math.max(0, 6 - t * 2) }), 3).began).toEqual([]);
  });
  it('standing, he turns on the spot with small steps, held steady though the sim turns him in jerks', () => {
    let st = newActs(), flips = 0, stepped = 0;
    for (let k = 0; k < 120; k++) {
      // A turn of 2 rad/s for a second, all of each tick's in one frame; then he stands still.
      const was = st.pivoting;
      st = stepActs(st, man({ way: 'still', facing: DOWN + Math.min(60, Math.floor(k / 3) * 3) * (2 / 60) }), 1 / 60);
      if (st.pivoting !== was) flips++;
      if (st.pivoting) stepped++;
    }
    expect(flips).toBe(2);
    expect(stepped).toBeGreaterThan(50);
    expect(st.pivoting).toBe(false);
    expect(workAction('idle', { act: null, fresh: false, driving: false, chopping: false, pivoting: true, passer: false, waiting: false, settled: true }, 'still', { loop: true, speedMps: 0 })).toBe('chop_feet');
  });
  it('a drive, once on, lasts a moment, and ends at once when he turns to back up', () => {
    const drive = (after: Partial<ActInput>): number => {
      let st = newActs(), on = 0;
      for (let k = 0; k < 40; k++) { st = stepActs(st, man(k < 6 ? { vel: { x: 0, y: 1 + k * 0.1 } } : { vel: { x: 0, y: 1.5 }, ...after }), 1 / 60); if (st.driving) on++; }
      return on / 60;
    };
    expect(drive({})).toBeGreaterThan(C.drive.holdS - 0.02);
    expect(drive({ way: 'back' })).toBeLessThan(0.1);
  });
  it('a man who only stands for a tick does not settle into a ready base', () => {
    const s = { act: null, fresh: false, driving: false, chopping: false, pivoting: false, passer: false, waiting: false };
    expect(workAction('run', { ...s, settled: false }, 'still', { loop: true, speedMps: 0 })).toBe('run');
    expect(workAction('run', { ...s, settled: true }, 'still', { loop: true, speedMps: 0 })).toBe('ready');
  });
  it('one jerk of the sim is no drive, and squaring up at the snap is no pivot', () => {
    let st = newActs(), drove = 0, chopped = 0;
    // Shuffling steadily, one tick sideways into a run and back.
    for (let k = 0; k < 40; k++) { st = stepActs(st, man({ way: k >= 20 && k < 23 ? 'forward' : 'left', vel: { x: 0, y: k >= 20 ? 3 : 2 } }), 1 / 60); if (st.driving) drove++; }
    st = newActs();
    for (let k = 0; k < 6; k++) { st = stepActs(st, man({ way: 'still', facing: DOWN + k * 0.1 }), 1 / 60); if (st.pivoting) chopped++; }
    expect([drove, chopped]).toEqual([0, 0]);
  });
  it('a cut he runs out of at speed ends there', () => {
    const { st } = path(cut(1), 0.45);
    expect(stepActs(st, man({ vel: { x: -7, y: 0 }, tick: 9 }), 1 / 60).act).toBeNull();
  });
  it('a start drives out until he is up to speed', () => {
    const at = (s: number) => path((t) => ({ x: 0, y: Math.min(8, t * 6) }), s).st.driving;
    expect([at(0.5), at(1.3)]).toEqual([true, false]);
  });
});

describe('throws and catches', () => {
  const thrown = (id: string) => ({ type: 'throw', receiverId: id, timeMs: 0, target: { x: 26, y: 60 }, arriveMs: 1000, style: 'touch' }) as unknown as SimEvent;
  it('throws from the platform he is on', () => {
    expect(throwFor(0.5, 170)).toBe('throw_set');
    expect(throwFor(3, 170)).toBe('throw_back');
    expect(throwFor(2.5, 70)).toBe('throw_set'); // sliding, he sets to throw
    expect(throwFor(4, 10)).toBe('throw_run');
    expect([throwFor(4, 170), throwFor(4, -170)]).toEqual(['throw_open', 'throw_across']); // too fast to plant, whatever is behind him
    expect([throwFor(4, 80), throwFor(4, -80)]).toEqual(['throw_open', 'throw_across']);
  });
  it('the passer\'s throw starts it, once, and he stays square to it only when planted', () => {
    const e = { type: 'throw', receiverId: 'w', timeMs: 0, target: { x: 26, y: 60 }, arriveMs: 900, style: 'touch' } as unknown as SimEvent;
    const passes = (vel: { x: number; y: number }): ActState => {
      let st = stepActs(newActs(), man({ id: 'q', action: 'carry', vel }), 1 / 60);
      for (let k = 0; k < 3; k++) st = stepActs(st, man({ id: 'q', action: 'throw', vel, tick: 1, events: [e] }), 1 / 60);
      return st;
    };
    const set = passes({ x: 0, y: 0 }), run = passes({ x: 5, y: 0 });
    expect(set.act).toMatchObject({ name: 'throw_set', over: true });
    expect(set.act!.t).toBeGreaterThan(0);
    expect(set.act!.t).toBeLessThan(0.06); // started once, not on every frame of the tick
    expect(throwWatch(set)).toEqual({ at: { x: 26, y: 60 }, when: 'square' });
    expect(run.act!.name).toBe('throw_open'); // running to the field's right, downfield is on his left
    expect(throwWatch(run)!.when).toBe('glance');
    expect(throwWatch(newActs())).toBeUndefined();
    // Another man on the field does nothing on the same event.
    expect(stepActs(newActs(), man({ events: [e], tick: 1 }), 1 / 60).act).toBeNull();
  });
  it('the man it is thrown to reaches before it gets there, runs on through the catch, and does nothing for a ball to another', () => {
    const caught = { type: 'catch', receiverId: 'a', timeMs: 1000, yards: 5 } as unknown as SimEvent;
    const fly = (to: string, speed: number, ends: SimEvent | null, o: Partial<ActInput> = {}) => {
      let st = newActs(), lastS = 0;
      const began: [string, number][] = [];
      for (let k = 0; k < 90; k++) {
        const t = k / 60, tick = Math.floor(t * 20);
        st = stepActs(st, man({ pos: { x: 26, y: 58 }, vel: { x: 0, y: speed }, tick, timeMs: t * 1000, events: tick === 0 ? [thrown(to)] : tick === 20 && ends ? [ends] : [], ...o }), 1 / 60);
        if (st.fresh) began.push([st.act!.name, Math.round(t * 100) / 100]);
        if (st.act) lastS = t;
      }
      return { began, lastS };
    };
    expect(fly('a', 6, caught).began).toEqual([['catch_over', 0.8]]);
    expect(fly('a', 2, caught).began).toEqual([['catch', 0.8]]);
    expect(fly('a', 2, caught, { pos: { x: 26, y: 61 }, vel: { x: 0, y: 0 } }).began).toEqual([['catch_over', 0.8]]); // slow, but it comes down behind him
    expect(fly('b', 6, null).began).toEqual([]);
    expect(fly('a', 6, null, { pos: { x: 26, y: 50 } }).began).toEqual([]); // it comes down ten yards from him
    // Broken up, or his next move on: he stops acting out the catch.
    expect(fly('a', 2, { type: 'incomplete', targetId: 'a', timeMs: 1000 } as unknown as SimEvent).lastS).toBeLessThan(1.01);
    expect(fly('a', 2, { type: 'move', carrierId: 'a', defenderId: null, move: 'juke', outcome: 'beat', timeMs: 1000 } as unknown as SimEvent).lastS).toBeLessThan(1.01);
  });
  it('a finish ends once he runs off with it', () => {
    let st = stepActs(newActs(), man({ facing: -DOWN, tick: 1, events: [{ type: 'catch', receiverId: 'a', timeMs: 0, yards: 5 } as unknown as SimEvent] }), 1 / 60);
    expect(st.act?.name).toMatch(/^catch_turn/);
    st = stepActs(st, man({ vel: { x: 0, y: C.catching.endMps + 1 }, tick: 2 }), 1 / 60);
    expect(st.act).toBeNull();
  });
  it('winds up while the ball is still with him, then whips: a person\'s throw leaves a quarter second after he asks', () => {
    const e = thrown('w');
    const releasedAt = (awayAtS: number) => {
      let st = newActs();
      for (let k = 0; k < 60; k++) {
        st = stepActs(st, man({ id: 'q', action: 'throw', tick: Math.floor(k / 3) + 1, events: k < 3 ? [e] : [], ball: { x: 26, y: 40 + Math.max(0, k / 60 - awayAtS) * 20 } }), 1 / 60);
        if (st.act!.t >= THROW_HAND.releaseS) return k / 60;
      }
      return Infinity;
    };
    expect(Math.abs(releasedAt(0.25) - 0.25)).toBeLessThan(0.05);
    expect(releasedAt(0)).toBeLessThan(0.14);
  });
  it('the ball stays in the hand until the release, then goes to its flight without a jump', () => {
    expect([inThrowHand(0), inThrowHand(0.1), inThrowHand(0.3)]).toEqual([1, 1, 0]);
    let was = 1;
    for (let t = 0; t < 0.3; t += 1 / 60) { const w = inThrowHand(t); expect(was - w).toBeLessThan(0.25); expect(w).toBeLessThanOrEqual(was); was = w; }
  });
  it('by a sideline he taps his toes on the side the line is; facing back to the passer he turns upfield', () => {
    expect(catchFor({ pos: { x: 1, y: 40 }, facing: DOWN, widthYds: 53.3 }, 3)).toBe('toe_tap_l');
    expect(catchFor({ pos: { x: 52.5, y: 40 }, facing: DOWN, widthYds: 53.3 }, 3)).toBe('toe_tap_r');
    expect(catchFor({ pos: { x: 1, y: 40 }, facing: -DOWN, widthYds: 53.3 }, 1)).toBe('toe_tap_r');
    expect(catchFor({ pos: { x: 1, y: 40 }, facing: Math.PI, widthYds: 53.3 }, 3.5)).toBeNull(); // running at the line
    expect(catchFor({ pos: { x: 1, y: 40 }, facing: DOWN, widthYds: 53.3 }, 7)).toBeNull(); // at a sprint he runs through it
    expect(catchFor({ pos: { x: 26, y: 40 }, facing: -DOWN + 0.3, widthYds: 53.3 }, 1)).toBe('catch_turn_l');
    expect(catchFor({ pos: { x: 26, y: 40 }, facing: DOWN, widthYds: 53.3 }, 6)).toBeNull();
  });
});

describe('what he plays', () => {
  const none = { act: null, fresh: false, driving: false, chopping: false, pivoting: false, passer: false, waiting: false, settled: true }, run = { loop: true, speedMps: 3 };
  const act = (name: string, over = false) => ({ ...none, act: { name, t: 0, leftS: 1, rate: 1, from: 0, over } });
  it('a plant goes over a run or a carry, never over a one-shot or a block; a throw goes over anything', () => {
    expect(workAction('run', act('plant_l'), 'forward', run)).toBe('plant_l');
    expect(workAction('carry', act('plant_l'), 'forward', run)).toBe('plant_l_carry');
    expect(workAction('juke', act('plant_l'), 'forward', { ...run, loop: false })).toBe('juke');
    expect(workAction('block_drive', act('plant_l'), 'forward', run)).toBe('block_drive');
    expect(workAction('fall', act('throw_set', true), 'forward', { ...run, loop: false })).toBe('throw_set');
  });
  it('a catch\'s finish goes over the catch, never over the move he makes next', () => {
    const one = { ...run, loop: false };
    expect(workAction('catch', act('toe_tap_l', true), 'forward', one)).toBe('toe_tap_l');
    expect(workAction('carry', act('catch_turn_l', true), 'forward', run)).toBe('catch_turn_l');
    for (const pick of ['juke', 'spin', 'stiff_arm', 'fall', 'celebrate']) expect(workAction(pick, act('catch_turn_l', true), 'forward', one)).toBe(pick);
  });
  it('a passer drops, slides, steps up and rolls out with the ball in his hands; a runner carries it', () => {
    const q = { ...none, passer: true };
    expect((['still', 'back', 'left', 'right', 'forward'] as const).map((w) => workAction('carry', q, w, { loop: true, speedMps: 2 }))).toEqual(['qb_set', 'qb_drop', 'qb_slide_left', 'qb_slide_right', 'qb_step_up']);
    expect(workAction('carry', q, 'forward', { loop: true, speedMps: 5 })).toBe('qb_roll');
    expect(workAction('carry', none, 'forward', { loop: true, speedMps: 5 })).toBe('carry');
  });
  it('standing he holds a ready base; a passer\'s ball is in his hands, a carried one isn\'t', () => {
    expect(workAction('run', none, 'still', run)).toBe('ready');
    expect(inHands('qb_set', null)).toBe(true);
    expect(inHands('carry', null)).toBe(false);
    expect(inHands('toe_tap_l', { name: 'toe_tap_l', t: 0.5, leftS: 0.1, rate: 1, from: 0, over: true })).toBe(true); // both arms still out
    expect(inHands('toe_tap_l', { name: 'toe_tap_l', t: 0.72, leftS: 0.1, rate: 1, from: 0, over: true })).toBe(false);
  });
  it('a linebacker or a back waits for the snap in a live base, each at his own pace; a receiver keeps his stance', () => {
    expect(workAction('stance2', { ...none, waiting: true, settled: true }, 'still', run)).toBe('ready');
    expect(workAction('stance2', none, 'still', run)).toBe('stance2');
    const paces = ['d4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10'].map(swayRate);
    expect(new Set(paces).size).toBe(paces.length);
    for (const r of paces) { expect(r).toBeGreaterThanOrEqual(0.8); expect(r).toBeLessThan(1.2); }
  });
  it('names only actions 3d_engine has', () => {
    const names = new Set<string>();
    for (const pick of ['run', 'carry', 'idle', 'qb_drop', 'pass_set']) for (const way of ['still', 'forward', 'back', 'left', 'right'] as const)
      for (const s of [none, { ...none, driving: true }, { ...none, chopping: true }, { ...none, passer: true }, ...['plant_l', 'plant_r', 'brake'].map((n) => act(n)), ...['throw_set', 'throw_back', 'throw_run', 'throw_open', 'throw_across', 'toe_tap_l', 'toe_tap_r', 'catch_turn_l', 'catch_turn_r'].map((n) => act(n, true))])
        names.add(workAction(pick, s, way, { ...run, speedMps: way === 'still' ? 0 : 2 }));
    for (const n of names) expect(FOOTBALL_WORK.actions[n] ?? FOOTBALL_ACTIONS[n], n).toBeTruthy();
  });
});

describe('where he looks', () => {
  const p = (id: string, side: 'offense' | 'defense', role: 'QB' | 'WR' | 'CB' | 'OL', y: number, vy = 0) => ({ id, side, role, action: 'run' as const, pos: { x: 20, y }, vel: { x: 0, y: vy } });
  const qb = { ...p('q', 'offense', 'QB', 30), action: 'carry' as const }, cb = p('c', 'defense', 'CB', 45), wr = p('w', 'offense', 'WR', 40, 6), ol = p('l', 'offense', 'OL', 33);
  const v = { phase: 'live', playType: 'pass' as const, carry: false, ball: { status: 'held', carrierId: 'q', pos: { x: 20, y: 30 } }, players: [qb, cb, wr, ol] };
  it('a defender at the ball, a receiver on his route where he runs, everyone but the line at the ball in the air', () => {
    expect(lookOf(cb, v)).toEqual(qb.pos);
    expect(lookOf(wr, v)).toBeNull();
    expect(lookOf(qb, v)).toBeNull();
    expect(lookOf({ ...qb, vel: { x: 5, y: 0 } }, v)!.valueOf()).toMatchObject({ x: 20 }); // rolling out, downfield
    const air = { ...v, ball: { status: 'inFlight', carrierId: null, pos: { x: 20, y: 38 } } };
    expect([lookOf(cb, air), lookOf(wr, air), lookOf(ol, air)]).toEqual(['ball', 'ball', null]);
    expect(lookOf(cb, { ...v, phase: 'resolved' })).toBeNull();
    expect([lookOf(cb, { ...v, phase: 'presnap' }), lookOf(qb, { ...v, phase: 'presnap' })]).toEqual([v.ball.pos, null]);
  });
});
