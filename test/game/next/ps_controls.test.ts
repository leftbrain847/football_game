/**
 * Calls at the line by touch (src/game/next/ps_controls.ts): what each flick and tap means, then the game screen run
 * headless with the feature on, and off.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, defenseLayer, resolveConfig, step, type PlayState, type PlayerInput } from '../../../engine/src';
import { DEFAULT_LINE_CONTROLS as LC, caughtJumping, countMove, defensePad, defensePadWords, flickKeeps, hotRoute, jobMove, jobOf, keepMove, lineHelp, lineKey, mikeMove, protectionMarks, showMove, slideMove, snapAfterCall, type LineMove } from '../../../src/game/next/ps_controls';
import { PAD_WAYS } from '../../../src/game/pad_swipe';
import { dom, hooks, key, lineUp, places, press, rec, screenAt, wait } from '../tap_screen_harness';

const cfg = resolveConfig(DEFAULT_GAME_CONFIG, defenseLayer({ packageId: 'nickel', coverage: 'cover3', blitzers: 1 }), { next: { ps: { enabled: true } } });
const lined = (playId = 'drive', c = cfg): PlayState => step(createPlay(c, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId }], c);
const after = (s: PlayState, m: LineMove | null): PlayState => step(s, m ? [m.input] : [], cfg);
const man = (s: PlayState, id: string) => s.disks.find((d) => d.id === id)!;

describe('what a flick or a tap asks for', () => {
  const s = lined();
  const wide = s.disks.filter((d) => d.role === 'WR').sort((a, b) => a.pos.x - b.pos.x), left = wide[0]!, right = wide.at(-1)!;
  it('a hot route goes the way of the flick: in and out by his side of the ball', () => {
    const go = (d: typeof left, x: number, y: number) => hotRoute(d, { x, y }, s.spotX, cfg);
    expect([go(left, 0, 40), go(right, 0, 40)]).toEqual(['go', 'go']);
    expect([go(left, 40, 0), go(right, -40, 0)]).toEqual(['slant', 'slant']);
    expect([go(left, -40, 0), go(right, 40, 0)]).toEqual(['out', 'out']);
    expect([go(left, 30, 30), go(right, 30, 30)]).toEqual(['post', 'corner']);
    expect([go(left, 0, -40), go(right, 0, -40)]).toEqual(['hitch', 'hitch']);
  });
  it('over the ball in a flipped play, his outside is the other way, as the engine runs it', () => {
    const flipped = resolveConfig(cfg, { formation: { mirror: true } }), over = { ...right, pos: { ...right.pos, x: s.spotX } };
    expect(hotRoute(over, { x: -40, y: 0 }, s.spotX, flipped)).toBe('out');
    expect(hotRoute(over, { x: 40, y: 0 }, s.spotX, cfg)).toBe('out');
  });
  it('only a route in his tree, else the next that fits, else nothing', () => {
    expect(hotRoute({ ...left, routeTree: ['drag'] }, { x: 40, y: 0 }, s.spotX, cfg)).toBe('drag');
    expect(hotRoute({ ...left, routeTree: ['drag'] }, { x: 0, y: 40 }, s.spotX, cfg)).toBeNull();
  });
  it('straight back keeps a back or a tight end in, never a wide receiver', () => {
    const rb = s.disks.find((d) => d.role === 'RB')!;
    expect(flickKeeps(rb, { x: 0, y: -40 })).toBe(true);
    expect(flickKeeps(rb, { x: 0, y: 40 })).toBe(false);
    expect(flickKeeps(left, { x: 0, y: -40 })).toBe(false);
  });
  it('each call again takes it back', () => {
    const rb = s.disks.find((d) => d.role === 'RB')!.id, lb = s.disks.find((d) => d.role === 'LB')!.id;
    for (const f of [(x: PlayState) => keepMove(x, rb, cfg), (x: PlayState) => mikeMove(x, lb, cfg), (x: PlayState) => slideMove(x, 1, cfg), (x: PlayState) => showMove(x, cfg)]) {
      const once = after(s, f(s)), twice = after(once, f(once));
      expect(once.atLine).not.toEqual(twice.atLine);
      expect(twice.atLine).toMatchObject({ slide: 0, mike: null, keepIn: [], show: [] });
    }
  });
  it('on defense the pad moves men the way the screen shows, whichever end the camera is', () => {
    const off = defensePad(s, 'up', false, cfg)!, offTurned = defensePad(s, 'down', true, cfg)!;
    expect(off.input).toEqual(offTurned.input);
    expect(off.input.dir).toBe(1);
    expect(defensePad(s, 'right', false, cfg)!.input.dir).toBe(1);
    expect(defensePad(s, 'right', true, cfg)!.input.dir).toBe(-1);
    // Said as the screen shows it.
    expect(defensePad(s, 'right', true, cfg)!.word).toBe(LC.words.shift(1));
    const shifted = after(s, defensePad(s, 'right', false, cfg));
    expect(defensePad(shifted, 'left', false, cfg)!.word).toBe(LC.words.shiftOff);
    expect(defensePad(s, 'upLeft', false, cfg)).toBeNull();
    expect(defensePadWords(false)[PAD_WAYS.indexOf('down')]).toBe('Press');
    expect(defensePadWords(true)[PAD_WAYS.indexOf('up')]).toBe('Press');
  });
  it('the hard count counts up to its limit, on a run too, and says when a man is over the line', () => {
    const jumpy = resolveConfig(cfg, { next: { ps: { count: { jump: 1 } } } });
    for (const id of ['drive', 'insideZone']) {
      const s0 = lined(id, jumpy), one = step(s0, [countMove(s0, jumpy)!.input], jumpy);
      expect(caughtJumping(s0)).toBe(false);
      expect(caughtJumping(one)).toBe(true);
      // Not again while he is over there.
      expect(countMove(one, jumpy)).toBeNull();
      let set = one;
      for (let k = 0; k < 60; k++) set = step(set, [], jumpy);
      const two = step(set, [countMove(set, jumpy)!.input], jumpy);
      expect(two.atLine!.counts).toBe(2);
      expect(countMove(two, jumpy)).toBeNull();
    }
  });
  it('a flick on a defender: at the line he comes, away he drops, across he has the flat, twice is the call again', () => {
    expect([jobOf({ role: 'LB' }, { x: 3, y: -40 }), jobOf({ role: 'LB' }, { x: 0, y: 40 }), jobOf({ role: 'DL' }, { x: 0, y: 40 }), jobOf({ role: 'CB' }, { x: -40, y: 5 })]).toEqual(['blitz', 'deep', 'hook', 'flatLeft']);
    const lb = s.disks.find((d) => d.role === 'LB')!.id, once = after(s, jobMove(s, lb, 'blitz', cfg));
    expect(man(once, lb).job).toEqual({ kind: 'pressure' });
    expect(jobMove(once, lb, 'blitz', cfg)!.word).toBe(LC.words.jobOff);
    expect(man(after(once, jobMove(once, lb, 'blitz', cfg)), lb).job).toBeUndefined();
    expect(man(after(once, jobMove(once, lb, 'deep', cfg)), lb).job?.kind).toBe('cover');
  });
  it('nothing on a run but the defense, and nothing with the feature off', () => {
    const run = lined('insideZone'), plain = resolveConfig(cfg, { next: { ps: { enabled: false } } });
    expect(slideMove(run, 1, cfg)).toBeNull();
    expect(defensePad(run, 'left', false, cfg)).not.toBeNull();
    for (const m of [slideMove(s, 1, plain), showMove(s, plain), defensePad(s, 'left', false, plain)]) expect(m).toBeNull();
  });
  it('their snap waits to be seen, up to a limit', () => {
    expect(snapAfterCall(5000, 5000, 1000)).toBe(5000);
    expect(snapAfterCall(5000, 5000, 4900)).toBe(4900 + LC.settleMs);
    expect(snapAfterCall(7900, 5000, 7800)).toBe(5000 + LC.maxExtraMs);
  });
  it('marks: an arrow a lineman, a bar for a kept-in man, a ring for the Mike; none without a call', () => {
    expect(protectionMarks(s)).toEqual([]);
    const rb = s.disks.find((d) => d.role === 'RB')!.id, lb = s.disks.find((d) => d.role === 'LB')!.id;
    const all = [slideMove(s, 1, cfg), keepMove(s, rb, cfg), mikeMove(s, lb, cfg)].reduce(after, s);
    expect(protectionMarks(all).map((m) => m.id.split(':')[0]).sort()).toEqual(['keep', 'mike', 'slide', 'slide', 'slide', 'slide', 'slide']);
  });
  it('keys do the same', () => {
    expect(lineKey(s, '[', false, true, false, cfg)?.input).toMatchObject({ call: 'slide', dir: -1 });
    expect(lineKey(s, 'b', false, true, false, cfg)?.input).toMatchObject({ call: 'keepIn', dir: 1 });
    expect(lineKey(s, 'arrowdown', true, false, false, cfg)?.input).toMatchObject({ call: 'corners', dir: -1 });
    expect(lineKey(s, 'x', false, true, false, cfg)).toBeNull();
    expect(lineHelp(true).rows.length).toBe(lineHelp(false).rows.length);
  });
});

type Hooks = { play: () => PlayState; theirBall: () => void; stage: () => { kind: string; step?: string } };
const game = () => hooks as unknown as Hooks;
const sent = (type: string) => (rec.sent as PlayerInput[]).filter((i) => i.type === type);
const store = (on: boolean) => ((window as unknown as { localStorage: Storage }).localStorage = localStorage).setItem('football-game.next-gameplay.v1', JSON.stringify({ on, off: [] }));
const on = () => store(true);
/** A finger on a man, moved, lifted. */
async function flick(id: string, dx = 0, dy = 0): Promise<void> {
  const at = screenAt(man(game().play(), id).pos);
  const f = press(at);
  await wait(30);
  if (dx || dy) f.move(at.x + dx, at.y + dy);
  f.up();
  await wait(150);
}
/** Where a man stands on the screen on their ball (`screenAt` is your ball's way round). */
const theirScreen = (_: { x: number; y: number }): { x: number; y: number } => (hooks as unknown as { at: (id: string) => { x: number; y: number } }).at(first('LB', 'defense')[0]!);
const first = (role: string, side = 'offense') => game().play().disks.filter((d) => d.role === role && d.side === side).map((d) => d.id);

for (const [w, h] of [[390, 844], [844, 390]] as const) {
  describe(`in the game (${w} x ${h})`, () => {
    it('flicks and taps on the men make the calls, the d-pad still hikes, and the snap carries them', async () => {
      on();
      await lineUp(w, h, 'pass');
      rec.sent.length = 0;
      await flick(first('OL')[2]!, -40, 0);
      expect(game().play().atLine?.slide).toBe(-1);
      await flick(first('RB')[0]!, 0, 45);
      expect(game().play().atLine?.keepIn).toEqual([first('RB')[0]]);
      expect(sent('snap')).toEqual([]);
      await flick(first('QB')[0]!);
      expect(game().play().atLine?.counts).toBe(1);
      expect(sent('snap')).toEqual([]);
      const p = places().moves;
      press(p).up();
      await wait(300);
      expect(sent('snap')).toHaveLength(1);
      expect(sent('lineCall').map((i) => (i as { call: string }).call)).toEqual(['slide', 'keepIn', 'hardCount']);
      expect(man(game().play(), first('RB')[0]!).path).toBeNull();
    });

    it('their ball: the d-pad shifts, presses and shows blitz, and their snap waits for it', async () => {
      on();
      await lineUp(w, h, 'pass');
      rec.sent.length = 0;
      game().theirBall();
      await wait(3000);
      key('1');
      await wait(200);
      expect(game().stage()).toEqual({ kind: 'theirs', step: 'presnap' });
      const p = places().moves, swipe = async (dx: number, dy: number) => { const f = press(p); await wait(30); if (dx || dy) f.move(p.x + dx, p.y + dy); f.up(); await wait(150); };
      await swipe(40, 0);
      await swipe(0, 40);
      await swipe(0, 0);
      expect(game().play().atLine).toMatchObject({ shift: 1, corners: -1 });
      expect(game().play().atLine!.show.length).toBeGreaterThan(0);
      await swipe(0, 0);
      expect(game().play().atLine!.show).toEqual([]);
      // A flick down the screen on a linebacker sends him; the press alone takes him, as ever.
      const lb = first('LB', 'defense')[0]!, at = theirScreen(man(game().play(), lb).pos), f = press(at);
      await wait(30);
      f.move(at.x, at.y + 40);
      f.up();
      await wait(150);
      expect(game().play().human?.id).toBe(lb);
      expect(man(game().play(), lb).job).toEqual({ kind: 'pressure' });
      expect(game().play().phase).toBe('presnap');
      expect(sent('snap')).toEqual([]);
      await wait(6000);
      expect(sent('snap').length).toBeGreaterThan(0);
    });

    it('a receiver off the screen takes his hot route at his edge arrow', async () => {
      on();
      await lineUp(w, h, 'pass');
      const m = (hooks as unknown as { markers: () => { id: string; x: number; y: number }[] }).markers()[0];
      expect(m).toBeDefined();
      const f = press(m!), out = man(game().play(), m!.id).pos.x < game().play().spotX ? -1 : 1;
      await wait(30);
      f.move(m!.x - out * 40, m!.y);
      f.up();
      await wait(150);
      expect(man(game().play(), m!.id).routeId).toBe('slant');
    });

    it('a flick up or down the line, a canceled finger, a turned phone and a finger held through the snap call nothing', async () => {
      on();
      await lineUp(w, h, 'pass');
      rec.sent.length = 0;
      const ol = first('OL')[2]!, rb = first('RB')[0]!;
      await flick(ol, 1, -40);
      await flick(ol, 0, 40);
      const at = screenAt(man(game().play(), ol).pos), c = press(at);
      c.move(at.x + 40, at.y);
      c.cancel();
      const turned = press(at);
      turned.move(at.x + 40, at.y);
      [dom.size.w, dom.size.h] = [h, w];
      turned.up();
      await wait(100);
      [dom.size.w, dom.size.h] = [w, h];
      await wait(400);
      expect(game().play().atLine).toBeUndefined();
      const back = screenAt(man(game().play(), rb).pos), held = press(back);
      key(' ');
      await wait(300);
      held.move(back.x, back.y + 45);
      held.up();
      await wait(100);
      expect(sent('snap')).toHaveLength(1);
      expect(sent('lineCall')).toEqual([]);
      expect(sent('throwAt')).toEqual([]);
    });

    it('off: a flick on the line or a back changes nothing', async () => {
      store(false);
      await lineUp(w, h, 'pass');
      rec.sent.length = 0;
      await flick(first('OL')[2]!, -40, 0);
      key('[');
      await wait(100);
      expect(sent('lineCall')).toEqual([]);
      expect(game().play().atLine).toBeUndefined();
    });
  });
}
