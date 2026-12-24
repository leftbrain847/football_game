/** Catch calls on the d-pad while the pass is up (feature `ct`): the words, then the game screen run headless. */
import { describe, expect, it } from 'vitest';
import { hooks, key, lineUp, live, places, press, rec, stop, wait } from '../tap_screen_harness';
import { DEFAULT_CONTROLS, DEFAULT_MOVE_CONTROLS } from '../../../src/game';
import { NEXT_CT } from '../../../src/game/next/ct';
import { DEFAULT_NEXT_CT } from '../../../engine/src';
import { PAD_WAYS } from '../../../src/game/pad_swipe';
import { catchCallout, catchPadWords, catchWay, DEFAULT_CATCH_PAD } from '../../../src/game/next/ct_pad';
import { inputOf, INPUT_TYPES, LogWriter } from '../../../src/league/playlog';
import type { PlayerInput, PlayState } from '../../../engine/src';

const h = () => hooks as unknown as { play: () => PlayState; send: (i: PlayerInput) => void };
const calls = () => (rec.sent as PlayerInput[]).filter((i) => i.type === 'catchCall').map((i) => (i as { call: string }).call);
/** The stored switches, where the screen reads them (the harness's window has no storage of its own). */
const nextGame = (v: unknown) => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
  localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify(v));
};

/** The ball just thrown to the first receiver. */
async function thrown(w = 390, hgt = 844, ms = 900, nth = 0): Promise<void> {
  await live(w, hgt, ms);
  h().send({ type: 'throw', receiverId: h().play().disks.filter((d) => d.role === 'WR' || d.role === 'RB' || d.role === 'TE')[nth]!.id, style: 'touch' });
  await wait(60);
  expect(h().play().ball.status).toBe('inFlight');
}
const arm = (dx: number, dy: number) => press({ x: places().moves.x + dx, y: places().moves.y + dy });

describe('the words', () => {
  it('up goes up, down secures, the sides run; the one in force is marked', () => {
    expect(PAD_WAYS.map(catchWay)).toEqual(['run', 'secure', 'secure', 'secure', 'run', 'high', 'high', 'high']);
    expect(catchPadWords(PAD_WAYS, { call: 'high', by: 'person' })).toEqual(['Run', '', 'Secure', '', 'Run', '', '✓ Go up', '']);
    expect(catchPadWords(PAD_WAYS, { call: 'run', by: 'auto' })[0]).toBe('• Run');
  });
  it('pops a word for the catch: good or bad for you, whichever side you are', () => {
    const toe = (made: boolean, side: 'offense' | 'defense' = 'offense') => ({ type: 'toeTap', playerId: 'o1', side, made, timeMs: 0 }) as const;
    const got = { type: 'catch', receiverId: 'o1', timeMs: 0, yards: 9 } as const;
    const how = (contested: boolean) => ({ type: 'catchCall', receiverId: 'o1', call: 'high', by: 'auto', contested, at: { x: 0, y: 0 }, heightYds: 2, timeMs: 0 }) as const;
    expect(catchCallout([toe(true), got], true)).toEqual({ text: 'Toe tap!', tone: 'good' });
    expect(catchCallout([toe(true), got], false)?.tone).toBe('bad');
    expect(catchCallout([toe(false)], true)).toEqual({ text: 'Out of bounds', tone: 'bad' });
    // A defender who couldn't keep it in saved you a pick.
    expect(catchCallout([toe(false, 'defense')], true)?.tone).toBe('good');
    expect(catchCallout([{ type: 'jarred', receiverId: 'o1', defenderId: 'd1', timeMs: 0 }], false)).toEqual({ text: 'Jarred loose!', tone: 'good' });
    expect(catchCallout([how(true), got], true)?.text).toBe('High point!');
    expect(catchCallout([how(false), got], true)).toBeNull();
    expect(catchCallout([how(true)], true)).toBeNull();
  });
  it('its keys mean nothing else the moment he has it', () => {
    const taken = [...DEFAULT_CONTROLS.receivers, ...Object.keys(DEFAULT_CONTROLS.steer), ...Object.keys(DEFAULT_MOVE_CONTROLS.keys), ...DEFAULT_CONTROLS.throwAway, ...DEFAULT_CONTROLS.back, 'm', 'c'];
    expect(Object.keys(DEFAULT_CATCH_PAD.keys).filter((k) => taken.includes(k))).toEqual([]);
  });
  it('the layer logged with a snap has every number, so tuning them later leaves it be', () => {
    expect(NEXT_CT.layer.next!.ct).toEqual({ ...DEFAULT_NEXT_CT, enabled: true });
  });
  it('a call is logged and read back', () => {
    const w = new LogWriter();
    w.input(0, 31, { type: 'catchCall', call: 'secure' });
    const row = w.wh.inputs[0]!;
    expect(INPUT_TYPES[row[2]!]).toBe('catchCall');
    expect(inputOf(w.wh, row)).toEqual({ tick: 31, input: { type: 'catchCall', call: 'secure' } });
  });
});

for (const [w, hgt] of [[390, 844], [844, 390]] as const) {
  describe(`on the screen (${w} x ${hgt})`, () => {
    it('a press on an arm, a swipe from the middle and a key each call it', async () => {
      nextGame({ on: true, off: [] });
      await thrown(w, hgt);
      const up = arm(0, -42);
      await wait(120);
      expect(calls()).toEqual(['high']);
      expect(h().play().catchCall?.call).toBe('high');
      up.up();
      const mid = arm(0, 0);
      mid.move(places().moves.x, places().moves.y + 40);
      mid.up(places().moves.x, places().moves.y + 40);
      key('l');
      await wait(120);
      expect(calls()).toEqual(['high', 'secure', 'run']);
    });
  });
}

describe('around the catch', () => {
  it('up mashed through an incompletion is not a hurry-up, as with the feature off', async () => {
    let seen = 0;
    for (let seed = 1; seed < 9 && seen < 2; seed++) {
      nextGame({ on: true, off: [] });
      await lineUp(390, 844, 'pass', { clocked: true, seed });
      key(' ');
      await wait(700);
      if (h().play().ball.status === 'held' && h().play().phase === 'live') {
        h().send({ type: 'throw', receiverId: h().play().disks.find((d) => d.role === 'WR')!.id, style: 'bullet' });
        await wait(60);
        const mash = async () => { arm(0, -42).up(); await wait(200); };
        for (let i = 0; i < 40 && h().play().phase === 'live' && !h().play().yac; i++) await mash();
        if (h().play().result?.outcome === 'incomplete') {
          seen++;
          for (let i = 0; i < 4; i++) await mash();
          expect((hooks as unknown as { stage: () => { kind: string } }).stage().kind).toBe('result');
        }
      }
      stop();
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('a swipe made in the air and lifted after the catch called the catch, and is no move', async () => {
    nextGame({ on: true, off: [] });
    let caught = 0;
    for (const [ms, nth] of [[700, 0], [900, 1], [1100, 2], [900, 3]] as const) {
      await thrown(390, 844, ms, nth);
      const left = () => { const b = h().play().ball; return b.status === 'inFlight' ? b.arriveMs - h().play().timeMs : 0; };
      while (left() > 260) await wait(8);
      const f = arm(0, 0);
      f.move(places().moves.x, places().moves.y - 50);
      await wait(60);
      expect(calls()).toEqual(['high']);
      for (let i = 0; i < 60 && !h().play().yac && h().play().phase === 'live'; i++) await wait(4);
      if (h().play().yac && h().play().phase === 'live') {
        caught++;
        f.up(places().moves.x, places().moves.y - 50);
        await wait(200);
        expect((rec.sent as PlayerInput[]).filter((i) => i.type === 'move' || i.type === 'lateral')).toEqual([]);
      }
      stop();
    }
    expect(caught).toBeGreaterThan(0);
  });
  it('a finger the browser took away is forgotten', async () => {
    nextGame({ on: true, off: [] });
    await thrown();
    const f = arm(0, 0);
    f.cancel();
    f.move(places().moves.x, places().moves.y - 50);
    await wait(60);
    expect(calls()).toEqual([]);
  });
});

describe('off, or not now', () => {
  it('with the switch off, or this part off, the d-pad says nothing in the air', async () => {
    for (const v of [{ on: false, off: [] }, { on: true, off: ['ct'] }]) {
      nextGame(v);
      await thrown();
      arm(0, -42).up();
      key('i');
      await wait(120);
      expect(calls()).toEqual([]);
      stop();
    }
  });
  it('a finger still down when it is caught, lifted as a tap, is not a pitch', async () => {
    nextGame({ on: true, off: [] });
    let caught = 0;
    for (const [ms, nth] of [[700, 0], [900, 1], [1100, 2], [900, 3], [1300, 4], [1100, 0]] as const) {
      await thrown(390, 844, ms, nth);
      // Pressed just before it gets there, so the lift after the catch is quick enough to read as a tap.
      const left = () => { const b = h().play().ball; return b.status === 'inFlight' ? b.arriveMs - h().play().timeMs : 0; };
      while (left() > 60) await wait(8);
      const f = arm(0, 42);
      for (let i = 0; i < 40 && !h().play().yac && h().play().phase === 'live'; i++) await wait(4);
      if (h().play().yac && h().play().phase === 'live') {
        caught++;
        f.up();
        await wait(400);
        expect((rec.sent as PlayerInput[]).some((i) => i.type === 'lateral')).toBe(false);
      }
      stop();
    }
    expect(caught).toBeGreaterThan(0);
  });
});
