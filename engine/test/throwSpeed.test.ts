import { describe, expect, it } from 'vitest';
import { armOf, armTopSpeed, createLog,  createPlay, fromJsonl, holder, inputBallSpeed, inputsFromLog, recordTick, step, toJsonl, type PlayerInput, type PlayState, type ResolvedConfig } from '../src';
import { SETUP, fullConfig, idle } from './helpers';

const human = () => fullConfig({ qb: { policy: 'player' } });
const pass = (cfg: ResolvedConfig) => step(createPlay(cfg, { ...SETUP, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
/** The ball's time in the air after a throw this tick (release included), in ms. */
const flightMs = (s: PlayState): number => {
  if (s.ball.status !== 'inFlight') throw new Error(`no ball in flight (${s.ball.status})`);
  return s.ball.arriveMs - s.timeMs;
};
const spot = (s: PlayState): Extract<PlayerInput, { type: 'throwAt' }> => ({ type: 'throwAt', x: s.spotX + 6, y: s.losY + 22 });

describe('a person sets the ball speed (throw / throwAt speedYdsPerS, qb.inputSpeed)', () => {
  const cfg = human();
  const s0 = idle(pass(cfg), 16, cfg);
  const qb = holder(s0)!;
  const top = cfg.qb.ballSpeed * armOf(qb, cfg) * cfg.qb.inputSpeed.topFactor;

  it('a faster ball gets there sooner (to a spot and to a receiver)', () => {
    const slow = step(s0, [{ ...spot(s0), speedYdsPerS: 15 }], cfg);
    const fast = step(s0, [{ ...spot(s0), speedYdsPerS: 27 }], cfg);
    expect(flightMs(fast)).toBeLessThan(flightMs(slow));
    const slowR = step(s0, [{ type: 'throw', receiverId: 'o1', speedYdsPerS: 15 }], cfg);
    const fastR = step(s0, [{ type: 'throw', receiverId: 'o1', speedYdsPerS: 27 }], cfg);
    expect(flightMs(fastR)).toBeLessThan(flightMs(slowR));
    // The decision records the same flight the ball flies (thrown at the start of the tick that just ran).
    expect(fastR.qb.decision).toMatchObject({ type: 'throw', flightMs: flightMs(fastR) + cfg.sim.tickMs });
  });

  it('held to his arm: above the top it flies at the top; below the floor at the floor', () => {
    expect(inputBallSpeed(qb, 1000, cfg)).toBe(top);
    expect(inputBallSpeed(qb, 1, cfg)).toBe(cfg.qb.inputSpeed.minYdsPerS);
    expect(inputBallSpeed(qb, 20, cfg)).toBe(20);
    const capped = step(s0, [{ ...spot(s0), speedYdsPerS: 1000 }], cfg);
    const atTop = step(s0, [{ ...spot(s0), speedYdsPerS: top }], cfg);
    expect(JSON.stringify(capped)).toBe(JSON.stringify(atTop));
    const floored = step(s0, [{ ...spot(s0), speedYdsPerS: 0.5 }], cfg);
    const atMin = step(s0, [{ ...spot(s0), speedYdsPerS: cfg.qb.inputSpeed.minYdsPerS }], cfg);
    expect(JSON.stringify(floored)).toBe(JSON.stringify(atMin));
    // A weaker arm tops out lower.
    const weak = { ...qb, ratings: { ...(qb.ratings ?? {}), throwPower: 20 } };
    expect(inputBallSpeed(weak, 1000, cfg)!).toBeLessThan(top);
    expect(armTopSpeed(qb, cfg)).toBe(top);
  });

  it('an arm whose top is under the floor throws at his top, never faster', () => {
    const high = fullConfig({ qb: { policy: 'player', inputSpeed: { minYdsPerS: 40 } } });
    const armTop = armTopSpeed(qb, high);
    expect(armTop).toBeLessThan(40);
    for (const sp of [1, 20, 40, 1000]) expect(inputBallSpeed(qb, sp, high)).toBe(armTop);
  });

  it('range follows the speed: a soft lob comes down short and lands when it gets there; his top still goes deep', () => {
    const deep = { type: 'throwAt' as const, x: s0.spotX, y: s0.losY + 40 };
    const lob = step(s0, [{ ...deep, speedYdsPerS: cfg.qb.inputSpeed.minYdsPerS }], cfg);
    if (lob.ball.status !== 'inFlight') throw new Error('no ball in flight');
    const lobYds = Math.hypot(lob.ball.to.x - qb.pos.x, lob.ball.to.y - qb.pos.y);
    // About 12 yd for an average arm: 75 × (12 / top)².
    expect(lobYds).toBeLessThan(16);
    expect(lobYds).toBeGreaterThan(8);
    // It lands when it gets to where it came down (about a second), not after the 40-yard flight it was aimed for.
    expect(flightMs(lob)).toBeLessThan(1600);
    expect(lob.qb.decision).toMatchObject({ type: 'throw', flightMs: flightMs(lob) + cfg.sim.tickMs });
    const hard = step(s0, [{ ...deep, speedYdsPerS: top }], cfg);
    if (hard.ball.status !== 'inFlight') throw new Error('no ball in flight');
    expect(Math.hypot(hard.ball.to.x - qb.pos.x, hard.ball.to.y - qb.pos.y)).toBeGreaterThan(30);
  });

  it('no speed (absent, 0, NaN, negative) is the engine’s own throw, exactly', () => {
    for (const make of [(sp?: number): PlayerInput => ({ type: 'throw', receiverId: 'o1', ...(sp === undefined ? {} : { speedYdsPerS: sp }) }), (sp?: number): PlayerInput => ({ ...spot(s0), ...(sp === undefined ? {} : { speedYdsPerS: sp }) })]) {
      const own = JSON.stringify(step(s0, [make()], cfg));
      // Infinity too: a JSON log can't hold it, so it's played as it would replay (none).
      for (const sp of [0, Number.NaN, -5, Number.POSITIVE_INFINITY]) expect(JSON.stringify(step(s0, [make(sp)], cfg))).toBe(own);
    }
  });

  it('on the move it still comes out slower (qb.pocket.throwSpeed)', () => {
    const moving = idle(step(s0, [{ type: 'qbMove', x: 1, y: 0 }], cfg), 8, cfg);
    const set = idle(step(s0, [{ type: 'qbMove', x: 0, y: 0 }], cfg), 8, cfg);
    const at = { type: 'throwAt' as const, x: s0.spotX - 8, y: s0.losY + 22, speedYdsPerS: 25 };
    const fromSet = flightMs(step(set, [at], cfg)), onTheMove = flightMs(step(moving, [at], cfg));
    expect(onTheMove).toBeGreaterThan(fromSet);
  });

  it('the wind blows a slower ball further (its time aloft)', () => {
    const windy = fullConfig({ qb: { policy: 'player', wind: { speedYdsPerS: 8, towardDeg: 90, gustShare: 0, pushShare: 0.3 } } });
    const w0 = idle(pass(windy), 16, windy);
    // A short throw, inside both speeds' range (a soft ball's range would shorten the line, push and all).
    const at = { type: 'throwAt' as const, x: w0.spotX, y: w0.losY + 6 };
    const landX = (sp: number): number => { const s = step(w0, [{ ...at, speedYdsPerS: sp }], windy); return s.ball.status === 'inFlight' ? s.ball.to.x : Number.NaN; };
    expect(landX(16)).toBeGreaterThan(landX(28));
  });

  it('the engine’s own log keeps the speed: its inputs replay the play exactly', () => {
    const inputs = (s: PlayState): PlayerInput[] => (s.tick === 16 ? [{ type: 'throw', receiverId: 'o1', style: 'bullet', speedYdsPerS: 23.37 }] : []);
    let s = pass(cfg);
    const log = createLog({ ...SETUP, yardsToGoal: 60 }, cfg);
    while (s.phase !== 'resolved' && s.tick < 400) { const ins = inputs(s); s = step(s, ins, cfg); log.ticks.push(recordTick(s, ins)); }
    const scheduled = inputsFromLog(fromJsonl(toJsonl(log)));
    expect(scheduled.some((x) => x.input.type === 'throw' && x.input.speedYdsPerS === 23.37)).toBe(true);
    let r = pass(cfg);
    while (r.phase !== 'resolved' && r.tick < 400) r = step(r, scheduled.filter((x) => x.tick === r.tick).map((x) => x.input), cfg);
    expect(JSON.stringify(r)).toBe(JSON.stringify(s));
  });
});
