/** The real catch point (`next.ct.meet`): where the ball meets him, in the event and at the end of the drawn arc. */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, drawnMeetYds, popUp, renderView, step, type CatchCall, type PlayerInput, type PlayState, type SimEvent } from '../../src';
import { fullConfig } from '../helpers';

const ON = fullConfig({ next: { ct: { enabled: true } } });
const OFF = fullConfig();
const M = ON.next.ct.meet;
type Air = Extract<PlayState['ball'], { status: 'inFlight' }>;

function up(o: { heightIn?: number; off?: number; leftMs?: number } = {}): PlayState & { ball: Air } {
  const s = createPlay(ON, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 });
  const to = { x: 25, y: s.losY + 15 }, wr = s.disks.find((d) => d.role === 'WR')!.id;
  return {
    ...s, phase: 'live', snapTimeMs: s.timeMs,
    disks: s.disks.map((d) => ({ ...d, vel: { x: 0, y: 0 }, ...(d.id === wr ? { pos: { x: to.x - (o.off ?? 0), y: to.y }, body: { heightIn: o.heightIn ?? 72, weightLb: 200 } } : { pos: { x: 2, y: s.losY - 20 } }) })),
    ball: { status: 'inFlight', from: { x: 25, y: s.losY - 7 }, to, targetId: wr, style: ON.qb.defaultThrowStyle, lateral: null, launchMs: s.timeMs - 900, arriveMs: s.timeMs + (o.leftMs ?? 600) },
  };
}
const go = (s: PlayState, inputs: PlayerInput[] = []) => step(s, inputs, ON);
const say = (call: CatchCall): PlayerInput[] => [{ type: 'catchCall', call }];
/** The rest of the flight; `calls`: ms before it lands → what is said then. Every state, and every `reach`. */
function fly(s: PlayState, calls: Record<number, CatchCall> = {}): { states: PlayState[]; reaches: Extract<SimEvent, { type: 'handsOut' }>[] } {
  const states = [s], reaches: Extract<SimEvent, { type: 'handsOut' }>[] = [];
  while (s.phase === 'live' && s.ball.status === 'inFlight' && !s.ball.tip) {
    const call = calls[s.ball.arriveMs - s.timeMs];
    s = go(s, call ? say(call) : []);
    states.push(s);
    for (const e of s.events) if (e.type === 'handsOut') reaches.push(e);
  }
  return { states, reaches };
}
const caughtAt = (s: PlayState) => s.events.find((e): e is Extract<SimEvent, { type: 'catchCall' }> => e.type === 'catchCall')!;

describe('where the ball meets him', () => {
  it('by how he goes for it and by his own height', () => {
    expect(drawnMeetYds(go(up()))).toBeCloseTo(2 * M.byCall.run);
    expect(drawnMeetYds(go(up({ heightIn: 144 })))).toBeCloseTo(4 * M.byCall.run);
    expect(drawnMeetYds(step(up(), [], OFF))).toBeNull();
    expect(caughtAt(fly(up({ leftMs: 700 }), { 600: 'high' }).states.at(-1)!)).toMatchObject({ at: up().ball.to, heightYds: 2 * M.byCall.high });
  });
  it('low for one he only just gets to, unless he went up', () => {
    const far = fly(up({ off: 9, leftMs: 600 }));
    expect(far.reaches.map((r) => r.how)).toEqual(['low']);
    expect(fly(up({ off: 9, leftMs: 600 }), { 500: 'high' }).reaches.map((r) => r.how)).toEqual(['high']);
  });
  it('whatever changes, and whenever, the end of the arc never moves faster than it may', () => {
    const most = (M.bendYps * (78 / 36) * ON.sim.tickMs) / 1000 + 1e-9; // nobody in these is taller than 6'6"
    const passes = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => p.type === 'pass').map((p) => p.id);
    let moved = 0, flown = 0;
    const check = (states: PlayState[]) => {
      for (let i = 1; i < states.length; i++) {
        const [a, b] = [drawnMeetYds(states[i - 1]!), drawnMeetYds(states[i]!)];
        if (a === null || b === null || (states[i]!.ball as Air).launchMs !== (states[i - 1]!.ball as Air).launchMs) continue;
        flown++;
        if (a !== b) moved++;
        expect(Math.abs(a - b)).toBeLessThanOrEqual(most);
      }
    };
    check(fly(up({ leftMs: 700 }), { 600: 'high', 400: 'secure', 200: 'high' }).states);
    for (let seed = 1; seed <= 60; seed++) {
      let s = createPlay(ON, { seed, down: 1, distance: 10, yardsToGoal: 60 });
      const states = [s];
      for (let i = 0; i < 1500 && s.phase !== 'resolved' && !s.yac; i++) { s = go(s, i === 0 ? [{ type: 'callPlay', playId: passes[seed % passes.length]! }, { type: 'snap' }] : []); states.push(s); }
      check(states);
    }
    expect(moved).toBeGreaterThan(20);
    expect(flown).toBeGreaterThan(moved);
  });
  it('is drawn coming to his hands when it is in his reach, by a smooth bend; out of it, off, or early, it flies true', () => {
    const at = (off: number, leftMs: number, cfg = ON) => { const s = up({ off, leftMs }); return { drawn: renderView(s, cfg).ball.pos, me: s.disks.find((d) => d.id === s.ball.targetId)!.pos, to: s.ball.to }; };
    const near = at(1.2, 0);
    expect(near.drawn).toEqual(near.me);
    expect(at(1.2, 0, OFF).drawn).toEqual(near.to);
    expect(at(6, 0).drawn).toEqual(near.to);
    expect(at(1.2, M.handsMs).drawn).toEqual(at(1.2, M.handsMs, OFF).drawn);
    // Out at the edge of his reach it bends less and less: nothing snaps as he comes into it.
    let last = at(1, 0).drawn.x - near.to.x;
    for (let off = 1; off < 4; off += 0.05) { const x = at(off, 0).drawn.x - near.to.x; expect(Math.abs(x - last)).toBeLessThan(0.4); last = x; }
    expect(last).toBeCloseTo(0);
  });
  it('a giant’s hands go further, and the arc keeps up with them', () => {
    const at = (heightIn: number) => caughtAt(fly(up({ heightIn, leftMs: 700 }), { 200: 'high' }).states.at(-1)!).heightYds / (heightIn / 36);
    expect(at(156)).toBeCloseTo(at(72));
  });
  it('the arc ends there, and a tip goes up from there; off, both are as they were', () => {
    const s = fly(up({ leftMs: 700 }), { 600: 'high' }).states.filter((x) => x.ball.status === 'inFlight' && !x.ball.tip).at(-1)! as PlayState & { ball: Air };
    const end = { ...s, timeMs: s.ball.arriveMs };
    expect(renderView(end, ON).ball.height).toBeCloseTo(2 * M.byCall.high);
    const tip = popUp(end, fullConfig({ next: { ct: { enabled: true, tip: { chance: 1 } } } })).state;
    expect(renderView(tip, ON).ball.height).toBeCloseTo(renderView(end, ON).ball.height);
    expect(renderView({ ...go(tip), timeMs: tip.timeMs }, ON).ball.height).toBeCloseTo(renderView(end, ON).ball.height);
    const off = up({ leftMs: 0 });
    expect(renderView(off, OFF).ball.height).toBeCloseTo(OFF.view.ball.catchYds);
  });
});

describe('hands out', () => {
  const me = up().ball.targetId;
  it('once, in time for the clip; alone on the run he takes it in stride', () => {
    const r = fly(up({ leftMs: 900 }), { 700: 'high' }).reaches;
    expect(r.map((x) => [x.playerId, x.how, x.leftMs])).toEqual([[me, 'high', M.reachMs.high]]);
    expect(fly(up({ leftMs: 900 })).reaches).toEqual([]);
  });
  it('again only when he goes for it another way, and not in the last moment', () => {
    expect(fly(up({ leftMs: 900 }), { 700: 'high', 300: 'secure' }).reaches.map((x) => x.how)).toEqual(['high', 'level']);
    expect(fly(up({ leftMs: 900 }), { 700: 'secure', 200: 'high' }).reaches.map((x) => [x.how, x.leftMs])).toEqual([['level', 200], ['high', 150]]);
    expect(fly(up({ leftMs: 900 }), { 700: 'high', 100: 'secure' }).reaches.map((x) => x.how)).toEqual(['high']);
    // Told to run with it after all, his hands come back in.
    expect(fly(up({ leftMs: 900 }), { 700: 'high', 300: 'run' }).reaches.map((x) => x.how)).toEqual(['high', 'level']);
    // Called late, he still gets his hands up.
    expect(fly(up({ leftMs: 900 }), { 300: 'high' }).reaches.map((x) => [x.how, x.leftMs])).toEqual([['high', 250]]);
  });
  it('a man there to contest it goes up with him; nobody reaches for a tip', () => {
    const s = up({ leftMs: 900 }), cb = s.disks.find((d) => d.role === 'CB')!.id;
    const near = { ...s, disks: s.disks.map((d) => (d.id === cb ? { ...d, pos: { x: s.ball.to.x + 1.5, y: s.ball.to.y } } : d)) };
    expect(fly(near, { 700: 'high' }).reaches.map((x) => x.playerId)).toEqual([me, cb]);
    let t: PlayState = { ...near, ball: { ...near.ball, tip: true, arriveMs: near.timeMs + 600 } }, n = 0;
    while (t.phase === 'live' && t.ball.status === 'inFlight') { t = go(t); n += t.events.filter((e) => e.type === 'handsOut').length; }
    expect(n).toBe(0);
  });
});
