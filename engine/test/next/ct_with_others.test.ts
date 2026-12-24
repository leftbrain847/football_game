/** Catching with the other lanes' balls in the air: a loose ball (`next.bl`) is nobody's pass, and a placed one (`next.qb.placement`) keeps its man and its height. */
import { describe, expect, it } from 'vitest';
import { callCatch, catchPlan, createPlay, drawCatch, renderView, settleReceiver, step, trackCommand, type PlayState } from '../../src';
import { fullConfig } from '../helpers';

const ON = fullConfig({ next: { ct: { enabled: true } } });
type Air = Extract<PlayState['ball'], { status: 'inFlight' }>;
function up(): PlayState & { ball: Air } {
  const s = createPlay(ON, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 });
  const to = { x: 25, y: s.losY + 12 }, wr = s.disks.find((d) => d.role === 'WR')!.id;
  return { ...s, phase: 'live', snapTimeMs: s.timeMs, disks: s.disks.map((d) => ({ ...d, vel: { x: 0, y: 0 }, pos: d.id === wr ? { x: to.x + 2, y: to.y } : { x: 2, y: s.losY - 20 } })),
    ball: { status: 'inFlight', from: { x: 25, y: s.losY - 7 }, to, targetId: wr, style: ON.qb.defaultThrowStyle, lateral: null, launchMs: s.timeMs - 900, arriveMs: s.timeMs + 300 } };
}

describe('a fumble hopping about', () => {
  it('has no receiver, no catch and nobody running a route to it', () => {
    const s = up(), loose = { ...s, loose: {} as NonNullable<PlayState['loose']> };
    expect([catchPlan(s, ON), trackCommand(s, ON)].every(Boolean)).toBe(true);
    expect([catchPlan(loose, ON), trackCommand(loose, ON)]).toEqual([null, null]);
    expect(settleReceiver(loose, ON)).toBe(loose);
    expect(callCatch(s, 'high', ON)).not.toBe(s);
    expect(callCatch(loose, 'high', ON)).toBe(loose);
  });
});

describe('a placed pass', () => {
  const placed = (height: 'high' | 'low' | 'chest'): PlayState => { const s = up(); return { ...s, ball: { ...s.ball, place: { receiverId: s.ball.targetId, kind: 'toHim', height } as unknown as NonNullable<Air['place']> } }; };
  it('stays his, and is met where it was put unless he was told how', () => {
    const at = (h: 'high' | 'low' | 'chest') => drawCatch(settleReceiver(placed(h), ON), ON).catchDraw!;
    expect(at('high').yds).toBeGreaterThan(at('chest').yds + 0.5);
    expect(at('low').yds).toBeLessThan(at('chest').yds - 0.5);
    const s = settleReceiver(placed('high'), ON);
    expect(s.catchFor!.id).toBe((s.ball as Air).targetId);
    // Another man's route meets the ball better: a placed pass still belongs to the one it was put for.
    const p = placed('chest') as PlayState & { ball: Air }, other = p.disks.find((d) => d.role === 'WR' && d.id !== p.ball.targetId)!.id;
    const crowd = { ...p, disks: p.disks.map((d) => (d.id === other ? { ...d, pos: { ...p.ball.to } } : d.id === p.ball.targetId ? { ...d, pos: { x: p.ball.to.x + 6, y: p.ball.to.y } } : d)) };
    expect(settleReceiver({ ...crowd, ball: { ...crowd.ball, place: undefined } } as PlayState, ON).catchFor!.id).toBe(other);
    expect(settleReceiver(crowd, ON).catchFor!.id).toBe(p.ball.targetId);
    const told = drawCatch({ ...s, catchCall: { call: 'secure', launchMs: (s.ball as Air).launchMs } }, ON);
    expect(told.catchDraw!.yds).toBeLessThan(at('high').yds);
  });
});

describe('a placed pass knocked up in the air', () => {
  const BOTH = fullConfig({ next: { ct: { enabled: true }, qb: { enabled: true } } });
  type Place = NonNullable<Air['place']>;
  /** A tip about to land by two men, carrying the placement it was thrown with, or none. */
  function tip(seed: number, height: 'high' | 'low' | null): PlayState {
    const s = up(), to = s.ball.to, db = s.disks.find((d) => d.role === 'CB')!.id;
    const place = { receiverId: s.ball.targetId, kind: 'back', height, spot: to, along: { x: 0, y: 1 } } as unknown as Place;
    return { ...s, rng: createPlay(BOTH, { seed, down: 1, distance: 10, yardsToGoal: 60 }).rng,
      disks: s.disks.map((d) => (d.id === s.ball.targetId ? { ...d, pos: { x: to.x + 0.2, y: to.y }, vel: { x: 0, y: 5 } } : d.id === db ? { ...d, pos: { x: to.x - 0.6, y: to.y } } : d)),
      ball: { ...s.ball, tip: true, arriveMs: s.timeMs + BOTH.sim.tickMs, ...(height ? { place } : {}) } };
  }
  it('is anyone’s: how it was placed no longer counts, for who gets it or how he runs on', () => {
    const ends = (h: 'high' | 'low' | null) => Array.from({ length: 80 }, (_, i) => {
      const s = step(tip(i + 1, h), [], BOTH);
      return { result: s.result, odds: s.yac?.odds ?? null, carrier: s.yac?.carrierId ?? null, vel: s.disks.map((d) => d.vel) };
    });
    const plain = ends(null);
    expect(ends('high')).toEqual(plain);
    expect(ends('low')).toEqual(plain);
    expect(plain.some((e) => e.carrier)).toBe(true);
    expect(plain.some((e) => !e.carrier)).toBe(true);
  });
  it('is drawn like any tip', () => {
    const yds = (h: 'high' | 'low' | null) => drawCatch(tip(1, h), BOTH).catchDraw!.yds;
    expect([yds('high'), yds('low')]).toEqual([yds(null), yds(null)]);
    const height = (h: 'high' | 'low' | null) => { const s = tip(1, h) as PlayState & { ball: Air }; return renderView({ ...s, timeMs: s.ball.arriveMs }, BOTH).ball.height; };
    expect([height('high'), height('low')]).toEqual([height(null), height(null)]);
  });
});
