/** The real catch point (`next.ct.meet`): where the ball meets him, in the event and at the end of the drawn arc. */
import { describe, expect, it } from 'vitest';
import { createPlay, meetHeightYds, renderView, step, type CatchCall, type PlayState } from '../../src';
import { fullConfig } from '../helpers';

const ON = fullConfig({ next: { ct: { enabled: true } } });
const OFF = fullConfig();
const M = ON.next.ct.meet;

function up(o: { heightIn?: number; off?: number; leftMs?: number } = {}): PlayState {
  const s = createPlay(ON, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 });
  const to = { x: 25, y: s.losY + 15 }, wr = s.disks.find((d) => d.role === 'WR')!.id;
  return {
    ...s, phase: 'live', snapTimeMs: s.timeMs, qb: { ...s.qb },
    disks: s.disks.map((d) => ({ ...d, vel: { x: 0, y: 0 }, ...(d.id === wr ? { pos: { x: to.x - (o.off ?? 0), y: to.y }, body: { heightIn: o.heightIn ?? 72, weightLb: 200 } } : { pos: { x: 2, y: s.losY - 20 } }) })),
    ball: { status: 'inFlight', from: { x: 25, y: s.losY - 7 }, to, targetId: wr, style: ON.qb.defaultThrowStyle, lateral: null, launchMs: s.timeMs - 900, arriveMs: s.timeMs + (o.leftMs ?? 600) },
  };
}
const say = (s: PlayState, call: CatchCall) => step(s, [{ type: 'catchCall', call }], ON);

describe('where the ball meets him', () => {
  it('by how he goes for it and by his own height', () => {
    expect(meetHeightYds(up(), ON)).toBeCloseTo(2 * M.byCall.run);
    expect(meetHeightYds(up({ heightIn: 144 }), ON)).toBeCloseTo(4 * M.byCall.run);
    expect(meetHeightYds(up(), OFF)).toBe(0);
  });
  it('low for one he only just gets to, unless he went up', () => {
    expect(meetHeightYds(up({ off: 2, leftMs: 0 }), ON)).toBeCloseTo(2 * M.low);
    const high = say(up({ off: 9, leftMs: 400 }), 'high');
    expect(meetHeightYds({ ...high, timeMs: high.timeMs + M.easeMs }, ON)).toBeCloseTo(2 * M.byCall.high);
  });
  it('a new call bends the arc to it, never a jump', () => {
    let s = up({ leftMs: 700 }), last = renderView(s, ON).ball.height;
    s = say(s, 'high');
    let most = 0;
    while (s.ball.status === 'inFlight') {
      const h = renderView(s, ON).ball.height;
      most = Math.max(most, Math.abs(h - last));
      last = h;
      s = step(s, [], ON);
    }
    expect(last).toBeGreaterThan(2.3);
    // One tick of a flight falls a good deal less than this on its own; a jump would be over a yard.
    expect(most).toBeLessThan(0.6);
  });
  it('the event says where and how high; the arc ends there; off, the arc is as it was', () => {
    let s = say(up({ leftMs: 500 }), 'high'), before = s;
    while (s.ball.status === 'inFlight' && !s.ball.tip && s.phase === 'live') { before = s; s = step(s, [], ON); }
    const e = s.events.find((x) => x.type === 'catchCall');
    expect(e).toMatchObject({ at: { x: 25, y: s.losY + 15 } });
    expect(e?.type === 'catchCall' && e.heightYds).toBeCloseTo(2 * M.byCall.high, 1);
    const end = { ...before, timeMs: (before.ball as { arriveMs: number }).arriveMs };
    expect(renderView(end, ON).ball.height).toBeCloseTo(2 * M.byCall.high, 1);
    expect(renderView({ ...end, catchCall: undefined }, OFF).ball.height).toBeCloseTo(OFF.view.ball.catchYds);
  });
});
