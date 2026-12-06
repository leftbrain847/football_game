import { describe, expect, it } from 'vitest';
import { createPlay, diskParams, holder, movingSpeedShare, pocketCommand, runPlay, setQbMove, step, throwTo, type PlayerInput, type PlayState } from '../src';
import { SETUP, fullConfig, idle } from './helpers';

const human = () => fullConfig({ qb: { policy: 'player' } });
const pass = (cfg = human(), seed = SETUP.seed, playId = 'curlFlat') =>
  step(createPlay(cfg, { ...SETUP, seed, yardsToGoal: 60 }), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg);
const qbOf = (s: PlayState) => s.disks.find((d) => d.id === 'o0')!;

describe('pocket movement (qbMove)', () => {
  it('moves the QB the way the stick says, at no more than his pocket speed; 0,0 sets his feet', () => {
    const cfg = human();
    const s0 = idle(pass(cfg), 16, cfg);
    const x0 = qbOf(s0).pos.x;
    const right = idle(step(s0, [{ type: 'qbMove', x: 1, y: 0 }], cfg), 20, cfg);
    expect(right.qb.move).toEqual({ x: 1, y: 0 });
    expect(qbOf(right).pos.x).toBeGreaterThan(x0 + 2);
    expect(holder(right)?.id).toBe('o0');
    const top = qbOf(right);
    const max = diskParams(cfg, top).maxSpeed * cfg.qb.pocket.rolloutSpeedShare;
    expect(Math.hypot(top.vel.x, top.vel.y)).toBeLessThanOrEqual(max + 1e-9);
    const set = idle(step(right, [{ type: 'qbMove', x: 0, y: 0 }], cfg), 20, cfg);
    expect(Math.hypot(qbOf(set).vel.x, qbOf(set).vel.y)).toBeLessThan(cfg.sim.restSpeedEpsilon + 1e-9);
    expect(set.yac).toBeNull();
  });

  it('half a stick inside the box is half his pocket speed; a rollout outside it runs at the rollout share', () => {
    const cfg = human();
    const s = setQbMove(idle(pass(cfg), 16, cfg), 0.5, 0, cfg);
    const cmd = pocketCommand(s, cfg)!.cmd;
    expect(cmd.type === 'seek' && cmd.speed).toBeCloseTo(diskParams(cfg, qbOf(s)).maxSpeed * cfg.qb.pocket.speedShare * 0.5, 9);
    const wide: PlayState = { ...s, disks: s.disks.map((d) => (d.id === 'o0' ? { ...d, pos: { ...d.pos, x: s.spotX + cfg.qb.pocket.boxYds + 1 } } : d)) };
    const out = pocketCommand(wide, cfg)!.cmd;
    expect(out.type === 'seek' && out.speed).toBeCloseTo(diskParams(cfg, qbOf(s)).maxSpeed * cfg.qb.pocket.rolloutSpeedShare * 0.5, 9);
  });

  it('ignored on a run, after a scramble, and with pocket movement off', () => {
    const cfg = human();
    const run = idle(step(createPlay(cfg, SETUP), [{ type: 'setRun', runId: 'power', dir: 1 }, { type: 'snap' }], cfg), 2, cfg);
    expect(setQbMove(run, 1, 0, cfg)).toBe(run);
    const sc = step(idle(pass(cfg), 16, cfg), [{ type: 'scramble' }], cfg);
    expect(setQbMove(sc, 1, 0, cfg)).toBe(sc);
    const off = fullConfig({ qb: { policy: 'player', pocket: { enabled: false } } });
    const s = idle(pass(off), 16, off);
    expect(setQbMove(s, 1, 0, off)).toBe(s);
  });

  it('he can still throw on the move', () => {
    const cfg = human();
    const s = idle(step(idle(pass(cfg), 16, cfg), [{ type: 'qbMove', x: 1, y: 0 }], cfg), 8, cfg);
    const t = step(s, [{ type: 'throw', receiverId: 'o1' }], cfg);
    expect(t.ball.status === 'inFlight' || t.phase === 'resolved').toBe(true);
    expect(t.events.some((e) => e.type === 'throw')).toBe(true);
  });

  it('crossing the line makes him a runner: a scramble, then no throws', () => {
    const cfg = human();
    // Stepping straight up into his own line he passes the engaged rushers inside their reach (`line.sack.engagedReachYds`),
    // so a held man may sack him first: with bodies (2026-12-06) SETUP's seed is sacked at tick 31 (the rushers sit a
    // little deeper, so he's in reach from tick 20, was 23). The first seed whose QB isn't sacked shows the crossing.
    let crossed: PlayState | null = null;
    const sacked: number[] = [];
    for (const seed of [SETUP.seed, 2, 3, 4, 5]) {
      let s = step(idle(pass(cfg, seed), 4, cfg), [{ type: 'qbMove', x: 0, y: 1 }], cfg);
      for (let i = 0; i < 80 && s.phase === 'live'; i++) {
        s = step(s, [], cfg);
        if (s.yac) { crossed = s; break; }
        expect(qbOf(s).pos.y).toBeLessThanOrEqual(s.losY + 1e-9);
      }
      if (crossed) break;
      expect(s.result?.reason, `seed ${seed}`).toBe('sack');
      sacked.push(seed);
    }
    expect(sacked.length).toBeLessThanOrEqual(2);
    if (!crossed) throw new Error('never crossed the line');
    expect(crossed.yac).toMatchObject({ kind: 'run', carrierId: 'o0' });
    expect(crossed.events.some((e) => e.type === 'scramble')).toBe(true);
    expect(qbOf(crossed).pos.y).toBeGreaterThan(crossed.losY);
    expect(step(crossed, [{ type: 'throw', receiverId: 'o1' }], cfg).ball.status).toBe('held');
  });

  it('a throw on the move costs ball speed (more thrown back across him) and accuracy; standing still costs nothing', () => {
    const cfg = human();
    const st = { qb: { ...idle(pass(cfg), 1, cfg).qb, move: { x: 1, y: 0 } } };
    const qb = { pos: { x: 20, y: 0 }, vel: { x: 6, y: 0 } };
    const ahead = movingSpeedShare(st, qb, { x: 20, y: 15 }, cfg);
    const back = movingSpeedShare(st, qb, { x: 5, y: 15 }, cfg);
    expect(ahead).toBeCloseTo(1 - 6 * cfg.qb.pocket.throwSpeed.perYdPerS, 9);
    expect(back).toBeLessThan(ahead);
    expect(back).toBeGreaterThanOrEqual(cfg.qb.pocket.throwSpeed.minShare);
    expect(movingSpeedShare(st, { ...qb, vel: { x: 0, y: 0 } }, { x: 5, y: 15 }, cfg)).toBe(1);
    // An engine-run QB (no `qb.move`) never pays it, rolling out or not.
    expect(movingSpeedShare({ qb: { ...st.qb, move: undefined } }, qb, { x: 5, y: 15 }, cfg)).toBe(1);
    // The same throw from the same spot hangs longer on the move.
    const s = idle(step(idle(pass(cfg), 16, cfg), [{ type: 'qbMove', x: -1, y: 0 }], cfg), 10, cfg);
    const moving = throwTo(s, 'o1', cfg);
    const still = throwTo({ ...s, qb: { ...s.qb, move: undefined } }, 'o1', cfg);
    expect(moving.qb.decision?.type === 'throw' && still.qb.decision?.type === 'throw').toBe(true);
    if (moving.qb.decision?.type === 'throw' && still.qb.decision?.type === 'throw') expect(moving.qb.decision.flightMs).toBeGreaterThan(still.qb.decision.flightMs);
  });

  it('the rush keeps chasing him: sacks still come drifting away or rolling out, and drifting back only trades time for depth', { timeout: 60_000 }, () => {
    const cfg = human();
    const run = (v: [number, number] | null) => {
      let sacks = 0, yards = 0;
      for (let seed = 1; seed <= 80; seed++) {
        let s = pass(cfg, seed);
        for (let t = 0; t < 120 && s.phase !== 'resolved'; t++) {
          const inp: PlayerInput[] = t === 20 && v ? [{ type: 'qbMove', x: v[0], y: v[1] }] : [];
          s = step(s, inp, cfg);
        }
        if (s.result?.kind === 'sack') { sacks++; yards += s.result.yards; }
      }
      return { sacks, yards: yards / Math.max(1, sacks) };
    };
    const stand = run(null), back = run([0, -1]), roll = run([1, 0]);
    expect(stand.sacks).toBeGreaterThan(20);
    // Not a free escape: a third or more of these snaps still end in a sack either way.
    expect(back.sacks).toBeGreaterThan(20);
    expect(roll.sacks).toBeGreaterThan(20);
    // Away from the rush he lasts more often, but the sacks he takes are deeper.
    expect(back.sacks).toBeLessThan(stand.sacks);
    expect(back.yards).toBeLessThan(stand.yards);
  });

  it('the engine QB never moves by the stick: a whole play without qbMove has no qb.move', () => {
    const cfg = fullConfig();
    const r = runPlay({ config: cfg, setup: { ...SETUP, seed: 7 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'curlFlat' } }, { tick: 1, input: { type: 'snap' } }] });
    expect(r.state.qb.move).toBeUndefined();
  });
});
