import { describe, expect, it } from 'vitest';
import { hooks, key, places, press, rec, start, stop, wait } from '../tap_screen_harness';
import { controlsHelp, DEFAULT_DU_PAD, duArms, duCallout, duChoices, duHelp, duInput, duSwipe, duWords, type DuChoices } from '../../../src/game';
import { PAD_WAYS } from '../../../src/game/pad_swipe';
import { NEXT_FEATURES } from '../../../src/game/next';
import { rushAction } from '../../../src/game/motion_pick';
import { duRing, DU_LOOK } from '../../../src/client/game/next/du_draw';
import { INPUT_TYPES, inputOf, LogWriter } from '../../../src/league/playlog';
import { ballHolder, canGetOff, duRushCue, nearestDefenderToBall, type PlayerInput } from '../../../engine/src';
import { config } from '../tap_screen_harness';

/** Every other feature off, whatever has landed by now. */
const ONLY_DU = NEXT_FEATURES.map((f) => f.id).filter((id) => id !== 'du');

const RUSH: DuChoices = DEFAULT_DU_PAD.rush;
describe('the d-pad on defense, the rules', () => {
  it('a swipe goes once far enough, on the pad sooner than off it; every drawn way is a move and says its word', () => {
    const o = { x: 100, y: 100 };
    expect(duSwipe(o, { x: 110, y: 100 }, true)).toBeNull();
    expect(duSwipe(o, { x: 100 + DEFAULT_DU_PAD.swipePx, y: 100 }, true)).toBe('right');
    expect(duSwipe(o, { x: 100 + DEFAULT_DU_PAD.swipePx, y: 100 }, false)).toBeNull();
    expect(duSwipe(o, { x: 60, y: 140 }, false)).toBe('downLeft');
    for (const a of duArms(RUSH)) {
      expect(duInput(a.arm, RUSH, 0)).toMatchObject({ type: 'defMove' });
      expect(duWords(RUSH)[PAD_WAYS.indexOf(a.arm as never)]).toBe(a.label);
    }
    expect(duInput('down', RUSH, 0)).toBeNull();
  });
  it('the side is the screen’s, whichever side of the ball the camera is on', () => {
    expect(duInput('left', RUSH, 0)).toEqual({ type: 'defMove', move: 'swim', dir: -1 });
    expect(duInput('left', RUSH, 180)).toEqual({ type: 'defMove', move: 'swim', dir: 1 });
    expect(duInput('up', RUSH, 180)).toEqual({ type: 'defMove', move: 'bull' });
  });
  it('the words: won, clean, stopped, mistimed; nobody else’s move, and not the old one-button move', () => {
    const e = (made: boolean, quality: number, id = 'd1') => [{ type: 'rushMove' as const, defenderId: id, timeMs: 0, made, move: 'swim' as const, dir: 1 as const, quality }];
    const W = DEFAULT_DU_PAD.words;
    expect([duCallout(e(true, 0.5), 'd1'), duCallout(e(true, 0.9), 'd1'), duCallout(e(false, 0.5), 'd1'), duCallout(e(false, 0), 'd1')]).toEqual([W.won.swim, W.clean, W.stopped, W.late]);
    expect(duCallout([{ ...e(false, 0)[0]!, early: true }], 'd1')).toBe(W.early);
    expect(duCallout(e(true, 1, 'd2'), 'd1')).toBeNull();
    expect(duCallout([{ type: 'dive', defenderId: 'd1', carrierId: 'o1', timeMs: 0, made: true, how: 'bigHit' }, { type: 'fumble', carrierId: 'o1', recoveredById: 'd1', timeMs: 0 }, { type: 'sack', rusherId: 'd1', qbId: 'o1', timeMs: 0, yards: -7 }], 'd1')).toBe(W.strip);
    expect(W.getOff.map((g) => duCallout([{ type: 'getOff', defenderId: 'd1', timeMs: 0, quality: g.min }], 'd1'))).toEqual(W.getOff.map((g) => g.text));
    expect(duCallout([{ type: 'rushMove', defenderId: 'd1', timeMs: 0, made: true }], 'd1')).toBeNull();
  });
  it('the ring closes onto his hands and turns gold at the moment', () => {
    expect(duRing({ bestInMs: DU_LOOK.leadMs + 1, timing: 0 })).toBeNull();
    expect(duRing({ bestInMs: DU_LOOK.leadMs, timing: 0 })).toEqual({ r: DU_LOOK.farPx, now: false });
    expect(duRing({ bestInMs: 0, timing: 1 })).toEqual({ r: DU_LOOK.nearPx, now: true });
  });
  it('the Controls sheet says what the pad and the keys really do', () => {
    for (const touch of [true, false]) {
      const base = controlsHelp(touch ? 'touch' : 'keys'), sheet = duHelp(base, touch);
      const rows = sheet.find((s) => s.title === 'On defense, move by move')!.rows;
      if (touch) expect(JSON.stringify(sheet)).not.toContain('The big button');
      else for (const k of Object.keys(DEFAULT_DU_PAD.keys)) expect(rows.some((r) => new RegExp(`\\b${k.toUpperCase()}\\b`).test(r.how)), k).toBe(true);
      // Everything else stands as it was.
      expect(sheet.filter((s) => !s.title.startsWith('On defense'))).toEqual(base.filter((s) => !s.title.startsWith('On defense')));
    }
  });
  it('each move has its clip', () => {
    expect([rushAction('swim', 1), rushAction('rip', 1), rushAction('rip', -1), rushAction('bull')]).toEqual(['rush_swim', 'rush_rip', 'rush_rip_l', 'block_engage']);
  });
  it('the play log keeps a move and its side', () => {
    const w = new LogWriter();
    const said: PlayerInput[] = [{ type: 'defMove', move: 'spin', dir: 1 }, { type: 'defMove', move: 'swim', dir: -1 }, { type: 'defMove', move: 'bull' }];
    said.forEach((i, k) => w.input(0, k, i));
    expect(w.wh.inputs.map((r) => inputOf(w.wh, r))).toEqual(said.map((input, tick) => ({ tick, input })));
    w.wh.inputs.length = 0;
    w.input(0, 3, { type: 'defMove', move: 'rip', dir: -1 });
    const row = w.wh.inputs[0]!;
    expect(INPUT_TYPES[row[2]!]).toBe('defMove');
    expect([w.wh.strings[row[5]!], row[7]]).toEqual(['rip', -1]);
  });
});

type Game = { theirBall: () => void; holdSnap: () => void; snap: () => void; human: () => string; take: (id: string) => void };
const game = () => hooks as unknown as Game;
const sent = (type: PlayerInput['type']) => (rec.sent as PlayerInput[]).filter((i) => i.type === type);

/** Their snap, you on a lineman, blocked, Next gameplay `on`. */
async function rushing(w: number, h: number, on: boolean): Promise<void> {
  localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on, off: ONLY_DU }));
  Object.assign(window, { localStorage });
  await start({}, w, h);
  game().theirBall();
  await wait(1500);
  key('1');
  game().holdSnap();
  await wait(2500);
  game().take(hooks.play().disks.filter((d) => d.role === 'DL').sort((a, b) => a.pos.x - b.pos.x)[1]!.id);
  game().snap();
  for (let i = 0; i < 40 && !hooks.play().line?.engagements.some((e) => e.rusherId === game().human()); i++) await wait(50);
  // Past the first moments, when a tap is off the ball (its own test).
  for (let i = 0; i < 20 && canGetOff(hooks.play(), config()); i++) await wait(50);
  expect(hooks.play().line!.engagements.some((e) => e.rusherId === game().human())).toBe(true);
  rec.sent.length = 0;
}

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('the d-pad on defense, on the game screen, %s', (_n, w, h) => {
  it('on: a swipe is a move before the finger lifts, once; a tap on the pad is the action; a tap on the field switches', async () => {
    await rushing(w, h, true);
    expect(duRushCue(hooks.play(), config())).not.toBeNull();
    const pad = places().moves;
    const f = press(pad);
    f.move(pad.x + 40, pad.y);
    await wait(60);
    expect(sent('defMove')).toEqual([{ type: 'defMove', move: 'swim', dir: 1 }]);
    f.move(pad.x - 40, pad.y);
    f.up();
    await wait(60);
    expect(sent('defMove')).toHaveLength(1);
    expect(sent('defAction')).toHaveLength(0);
    stop();
    await rushing(w, h, true);
    press(pad).up();
    await wait(60);
    expect(sent('defAction')).toHaveLength(1);
  });
  it('a tap on the field takes the man nearest the ball, and leaves the action alone', async () => {
    await rushing(w, h, true);
    // From a man well away from it.
    game().take(hooks.play().disks.find((d) => d.role === 'S')!.id);
    const near = nearestDefenderToBall(hooks.play())!;
    expect(game().human()).not.toBe(near);
    const off = { x: w / 2, y: h * 0.45 }, P = places();
    expect(Math.min(...[P.moves, P.run, P.camera].map((c) => Math.hypot(c.x - off.x, c.y - off.y)))).toBeGreaterThan(60);
    press(off).up();
    await wait(60);
    expect(hooks.play().disks.find((d) => d.id === game().human())!.role).toBe('DL');
    expect(sent('defAction')).toHaveLength(0);
  });
  it('not blocked, the pad acts as the finger lands, once, however long it stays', async () => {
    await rushing(w, h, true);
    game().take(hooks.play().disks.find((d) => d.role === 'S')!.id);
    await wait(60);
    rec.sent.length = 0;
    const f = press(places().moves);
    await wait(60);
    expect(sent('defAction')).toHaveLength(1);
    await wait(500);
    f.up();
    await wait(60);
    expect(sent('defAction')).toHaveLength(1);
  });
  it('a thumb waiting on the pad when he comes free does nothing on the lift; one that landed early can still swipe', async () => {
    await rushing(w, h, true);
    const pad = places().moves;
    const wait1 = press(pad);
    game().take(hooks.play().disks.find((d) => d.role === 'S')!.id);
    await wait(60);
    wait1.up();
    await wait(60);
    expect(sent('defAction')).toHaveLength(0);
    stop();
    await rushing(w, h, true);
    const man = game().human();
    game().take(hooks.play().disks.find((d) => d.role === 'S')!.id);
    await wait(60);
    const early = press(pad);
    await wait(60);
    game().take(man);
    await wait(60);
    for (let i = 0; i < 12 && !duRushCue(hooks.play(), config()); i++) await wait(50);
    expect(duRushCue(hooks.play(), config())?.ready).toBe(true);
    early.move(pad.x - 40, pad.y);
    await wait(60);
    early.up();
    await wait(60);
    expect(sent('defAction')).toHaveLength(1);
    expect(sent('defMove')).toEqual([{ type: 'defMove', move: 'swim', dir: -1 }]);
  });
  it('a thumb that lands before the next move is ready, and lifts once it is, makes it', async () => {
    await rushing(w, h, true);
    const pad = places().moves;
    // A bull never frees him: the block goes on.
    key('w');
    await wait(60);
    expect(duRushCue(hooks.play(), config())?.ready).toBe(false);
    rec.sent.length = 0;
    const f = press(pad);
    for (let i = 0; i < 24 && duRushCue(hooks.play(), config())?.ready === false; i++) await wait(50);
    expect(duRushCue(hooks.play(), config())?.ready).toBe(true);
    f.up();
    await wait(60);
    expect(sent('defAction')).toHaveLength(1);
  });
  it('every key makes its move; a finger the system takes back makes none', async () => {
    for (const [k, way] of Object.entries(DEFAULT_DU_PAD.keys)) {
      stop();
      await rushing(w, h, true);
      // (Down is hands up, on offer only near the passer: no word, no move.)
      const move = duInput(way, duChoices(hooks.play(), config()), 0);
      if (way !== 'down') expect(move).toEqual(duInput(way, RUSH, 0));
      key(k);
      await wait(60);
      expect(sent('defMove'), k).toEqual(move ? [move] : []);
    }
    stop();
    await rushing(w, h, true);
    const f = press(places().moves);
    f.cancel();
    await wait(60);
    expect(sent('defMove').length + sent('defAction').length).toBe(0);
  }, 60_000);
  it('by the man with the ball, a thumb may wait on the pad: a swipe up is the hit, never a dive first', async () => {
    await rushing(w, h, true);
    game().take(hooks.play().disks.find((d) => d.role === 'S')!.id);
    await wait(60);
    const s = hooks.play(), ball = ballHolder(s)!;
    Object.assign(s.disks.find((d) => d.id === game().human())!, { pos: { x: ball.pos.x, y: ball.pos.y + 2.4 }, vel: { x: 0, y: 0 } });
    expect(duChoices(s, config()).up?.move).toBe('hit');
    rec.sent.length = 0;
    const pad = places().moves, f = press(pad);
    await wait(20);
    f.move(pad.x, pad.y - 30);
    await wait(60);
    f.up();
    await wait(60);
    expect(sent('defAction')).toHaveLength(0);
    expect(sent('defMove')).toEqual([{ type: 'defMove', move: 'hit' }]);
  });
  /** Lined up on defense, you on a lineman, their snap held. */
  const atTheLine = async (): Promise<void> => {
    localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on: true, off: ONLY_DU }));
    Object.assign(window, { localStorage });
    await start({}, w, h);
    game().theirBall();
    await wait(1500);
    key('1');
    game().holdSnap();
    await wait(1500);
    game().take(hooks.play().disks.filter((d) => d.role === 'DL')[1]!.id);
  };
  const moves = () => (rec.sent as PlayerInput[]).filter((i) => i.type === 'defMove' || i.type === 'defAction');
  it.each(['pad', 'Space'])('at the snap a press (%s) is off the ball at once, and only once', async (how) => {
    await atTheLine();
    game().snap();
    await wait(100);
    rec.sent.length = 0;
    expect(canGetOff(hooks.play(), config())).toBe(true);
    if (how === 'pad') press(places().moves).up();
    else key(' ');
    await wait(60);
    expect(moves()).toEqual([{ type: 'defMove', move: 'getOff' }]);
    expect(canGetOff(hooks.play(), config())).toBe(false);
  });
  it.each(['pad', 'Space'])('mashing (%s) through the snap spends the get-off, and says so', async (how) => {
    await atTheLine();
    const hit = () => (how === 'pad' ? press(places().moves).up() : key(' '));
    hit();
    await wait(100);
    game().snap();
    await wait(100);
    expect(rec.hints).toContain(DEFAULT_DU_PAD.words.guessed);
    rec.sent.length = 0;
    hit();
    await wait(60);
    expect(sent('defMove')).toEqual([]);
  });
  it('their snap comes sooner or later than the usual with the feature on, within its bounds', async () => {
    const took = async (on: boolean) => {
      localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on, off: ONLY_DU }));
      Object.assign(window, { localStorage });
      await start({}, w, h);
      game().theirBall();
      await wait(1500);
      key('1');
      let ms = 0;
      while (hooks.play().phase === 'presnap' && ms < 6000) { await wait(50); ms += 50; }
      stop();
      return ms;
    };
    const usual = await took(false), now = await took(true);
    expect(Math.abs(now - usual)).toBeGreaterThan(100);
    expect(Math.abs(now - usual)).toBeLessThanOrEqual(DEFAULT_DU_PAD.snapVaryMs + 100);
  });
  it('a fast swipe after the tap still goes', async () => {
    await atTheLine();
    game().snap();
    await wait(100);
    // Nobody has met him yet: up is the hit on the man with the ball.
    expect([canGetOff(hooks.play(), config()), duChoices(hooks.play(), config()).up?.move]).toEqual([true, 'hit']);
    rec.sent.length = 0;
    const pad = places().moves, f = press(pad);
    f.move(pad.x, pad.y - 40);
    f.up();
    await wait(60);
    expect(moves()).toEqual([{ type: 'defMove', move: 'getOff' }, { type: 'defMove', move: 'hit' }]);
  });
  it('the stick’s inner ring strafes, past it he runs; off, both are a full steer', async () => {
    for (const on of [true, false]) {
      await rushing(w, h, on);
      game().take(hooks.play().disks.find((d) => d.role === 'S')!.id);
      const c = places().run, f = press(c);
      const steer = () => { const s = sent('defSteer').at(-1) as { x: number; y: number }; return Math.hypot(s.x, s.y); };
      f.move(c.x, c.y - 20);
      await wait(60);
      expect(steer()).toBeCloseTo(on ? DEFAULT_DU_PAD.strafeShare : 1, 6);
      f.move(c.x, c.y - 44);
      await wait(60);
      expect(steer()).toBeCloseTo(1, 6);
      f.up();
      stop();
    }
  });
  it('off: the pad is only field, as before', async () => {
    await rushing(w, h, false);
    const pad = places().moves, f = press(pad);
    f.move(pad.x + 40, pad.y);
    f.up();
    await wait(60);
    expect(sent('defMove')).toHaveLength(0);
    expect(duRushCue(hooks.play(), config())).toBeNull();
  });
});
