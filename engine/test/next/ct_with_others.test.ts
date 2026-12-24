/** Catching with the other lanes' balls in the air: a loose ball (`next.bl`) is nobody's pass, and a placed one (`next.qb.placement`) keeps its man and its height. */
import { describe, expect, it } from 'vitest';
import { catchPlan, createPlay, drawCatch, settleReceiver, trackCommand, type PlayState } from '../../src';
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
    const told = drawCatch({ ...s, catchCall: { call: 'secure', launchMs: (s.ball as Air).launchMs } }, ON);
    expect(told.catchDraw!.yds).toBeLessThan(at('high').yds);
  });
});
