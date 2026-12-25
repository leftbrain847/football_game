/** The real catch point (`next.ct.meet`): where the ball meets him, in the event and at the end of the drawn arc. */
import { describe, expect, it } from 'vitest';
import { ballPosition, createPlay, DEFAULT_GAME_CONFIG, drawnMeetYds, popUp, renderView, step, type CatchCall, type PlayerInput, type PlayState, type SimEvent } from '../../src';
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
  it('is drawn coming to his hands when it is in his reach; out of it, off, or early, it flies true', () => {
    const last = (off: number) => fly(up({ off, leftMs: 700 }), { 600: 'secure' }).states.filter((x) => x.ball.status === 'inFlight' && !x.ball.tip) as (PlayState & { ball: Air })[];
    const offLine = (s: PlayState & { ball: Air }, cfg = ON) => { const v = renderView(s, cfg).ball.pos, p = ballPosition(s)!; return { x: v.x - p.x, y: v.y - p.y }; };
    // Hands still (he stands there): at the end it is all but in them.
    const states = last(1.2), end = states.at(-1)!, me = end.disks.find((d) => d.id === end.ball.targetId)!.pos;
    expect(Math.hypot(me.x - end.ball.to.x, me.y - end.ball.to.y)).toBeGreaterThan(0.3);
    expect(offLine(end).x / (me.x - end.ball.to.x)).toBeGreaterThan(0.85);
    for (const s of states) if (s.ball.arriveMs - s.timeMs >= M.handsMs) expect(offLine(s)).toEqual({ x: 0, y: 0 });
    for (const s of last(12)) expect(offLine(s)).toEqual({ x: 0, y: 0 });
  });
  it('never hops: tick by tick the drawing leaves the true flight only as fast as it may, through a drop and a tip too', () => {
    const most = (M.handsYps * ON.sim.tickMs) / 1000 + 1e-9;
    const TIPS = fullConfig({ next: { ct: { enabled: true, tip: { chance: 0.7 } } } });
    const passes = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => p.type === 'pass').map((p) => p.id);
    const seen = { bent: 0, drops: 0, bentDrops: 0, tips: 0, bentTips: 0, picks: 0, caught: 0 }; let fastest = 0;
    for (const cfg of [ON, TIPS]) for (let seed = 1; seed <= 90; seed++) {
      let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), was: { x: number; y: number } | null = null, wasTip = false;
      for (let i = 0; i < 1500 && s.phase !== 'resolved' && !s.yac; i++) {
        const air = s.ball.status === 'inFlight' ? s.ball : null;
        s = step(s, i === 0 ? [{ type: 'callPlay', playId: passes[seed % passes.length]! }, { type: 'snap' }] : air && air.arriveMs - s.timeMs === 150 ? say((['high', 'secure', 'run'] as const)[seed % 3]!) : [], cfg);
        if (s.yac) { seen.caught++; expect(s.catchDraw).toBeUndefined(); }
        if (s.ball.status === 'held') { was = null; continue; }
        const v = renderView(s, cfg).ball.pos, p = ballPosition(s)!, off = { x: v.x - p.x, y: v.y - p.y };
        if (was) {
          const by = Math.hypot(off.x - was.x, off.y - was.y), bent = Math.hypot(was.x, was.y) > 0.3;
          if (s.result?.kind !== 'defenderWins') expect(by).toBeLessThanOrEqual(most);
          fastest = Math.max(fastest, by);
          if (bent) seen.bent++;
          // It lands, or is knocked up, exactly where that flight was drawn coming down.
          if (s.ball.status === 'dead' && s.result?.kind === 'defenderWins') {
            // Picked off: it is in the hands of the man who took it.
            seen.picks++; expect(v).toEqual(s.disks.find((d) => d.id === s.result!.winnerId)!.pos);
          } else if (s.ball.status === 'dead') { seen.drops++; if (bent) seen.bentDrops++; expect(by).toBeLessThan(1e-9); }
          else if (s.ball.tip && !wasTip) { seen.tips++; if (bent) seen.bentTips++; expect(by).toBeLessThan(1e-9); }
        }
        was = off; wasTip = s.ball.status === 'inFlight' && !!s.ball.tip;
      }
    }
    expect(seen.bent).toBeGreaterThan(50);
    expect(seen.bentDrops).toBeGreaterThan(5);
    expect(seen.bentTips).toBeGreaterThan(3);
    expect(seen.picks).toBeGreaterThan(0);
    expect(seen.caught).toBeGreaterThan(20);
    expect(fastest).toBeGreaterThan(0.1);
  });
  it('a tip lets go of the bend and flies true again', () => {
    const s = up({ off: 1.2, leftMs: 0 }), bend = { x: -1.1, y: 0 };
    let t: PlayState = popUp({ ...s, catchDraw: { launchMs: s.ball.launchMs, yds: 2, bend, reach: 'high' } }, fullConfig({ next: { ct: { enabled: true, tip: { chance: 1 } } } })).state;
    expect(t.catchDraw!.bend).toEqual(bend);
    for (let i = 0; i < 4; i++) t = go(t);
    expect(t.catchDraw!.bend.x).toBeCloseTo(0);
  });
  it('no share of a yard or a moment is a hole in the maths', () => {
    const none = fullConfig({ next: { ct: { enabled: true, meet: { handsMs: 0, handsYds: 0 } } } });
    let s: PlayState = up({ off: 1.2, leftMs: 300 });
    while (s.ball.status === 'inFlight') { const v = renderView(s, none).ball.pos; expect(Number.isFinite(v.x + v.y)).toBe(true); s = step(s, [], none); }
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
