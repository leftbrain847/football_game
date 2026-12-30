/** A direct snap to a man lined up wide is thrown to him (`next.pb.farSnap`): off, he has it at the snap from any distance; on, it takes the time it takes, and a back's direct snap is as it was. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, diskOf, runPlay, step, type PlayState, type ReceiverSlot, type ResolvedConfig, type SimEvent } from '../src';
import { EXTRA_RUN_PLAYS } from '../src/config/run';
import { slotsOf } from '../src/sim/playbook';
import { lineActive } from '../src/sim/trenches';
import { speedScale } from '../src/sim/yac';
import { SETUP, feed, fullConfig, play } from './helpers';

const direct = EXTRA_RUN_PLAYS.find((r) => r.directSnap)!;
const cfg = (farSnap?: boolean, qbSpot?: { x: number; y: number }): ResolvedConfig => fullConfig({ ...(qbSpot ? { formation: { qbDepthYds: qbSpot.y, qbSpot } } : {}), run: { carrierRoles: ['RB', 'WR', 'TE', 'QB'], plays: [...DEFAULT_GAME_CONFIG.run.plays, direct] }, next: { rf: { enabled: true }, pb: { enabled: true, ...(farSnap === undefined ? {} : { farSnap }) } } });
const plain = cfg(), on = cfg(true);

/** The play tick by tick, handed to the man in `slot` (null: the back). */
function snapped(c: ResolvedConfig, slot: ReceiverSlot | null, seed = 4): { states: PlayState[]; events: SimEvent[]; id: string | undefined } {
  let s = play(c, { ...SETUP, seed, yardsToGoal: 70 });
  const slots = slotsOf(s), id = Object.keys(slots).find((k) => slots[k] === slot);
  s = feed(s, [{ type: 'setRun', runId: direct.id, dir: 1, ...(id ? { carrierId: id } : {}) }, { type: 'snap' }], c);
  const states = [s], events = [...s.events];
  for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) { states.push((s = step(s, [], c))); events.push(...s.events); }
  return { states, events, id };
}
const has = (r: ReturnType<typeof snapped>): PlayState => r.states.find((s) => s.yac)!;

describe('a direct snap to a man lined up wide', () => {
  it('off changes nothing', () => {
    for (const slot of [null, 'X', 'H'] as const) expect(JSON.stringify(snapped(cfg(false), slot).states.at(-1))).toBe(JSON.stringify(snapped(plain, slot).states.at(-1)));
  });

  it('to the back, on or off, it is the same play', () => {
    for (const seed of [3, 8, 11]) {
      const a = snapped(plain, null, seed), b = snapped(on, null, seed);
      expect(b.states.map((s) => s.disks)).toEqual(a.states.map((s) => s.disks));
      expect(b.states.at(-1)!.result).toEqual(a.states.at(-1)!.result);
    }
  });

  it('where the passer is lined up does not matter: split out wide he costs the back nothing, and deep he saves nobody the wait', () => {
    const split = { x: 16, y: 1 }, deep = { x: 0.6, y: 14 };
    expect(snapped(cfg(true, split), null).states.at(-1)!.result).toEqual(snapped(cfg(false, split), null).states.at(-1)!.result);
    const wait = (c: ResolvedConfig): number => { const r = snapped(c, 'X'); return has(r).timeMs - r.states.find((s) => s.phase === 'live')!.timeMs; };
    expect(wait(cfg(true, deep))).toBe(wait(on));
  });

  it('to a split receiver it is in the air for the distance, then his; he is credited with the run', () => {
    const wide = snapped(on, 'X'), slot = snapped(on, 'H'), now = snapped(plain, 'X');
    const air = (r: typeof wide): number => has(r).timeMs - r.states.find((s) => s.phase === 'live')!.timeMs;
    expect(air(now)).toBeLessThanOrEqual(on.sim.tickMs);
    expect(air(slot)).toBeGreaterThan(air(now));
    expect(air(wide)).toBeGreaterThan(air(slot));
    const flying = wide.states.find((s) => s.ball.status === 'inFlight')!, ball = flying.ball;
    expect(ball.status === 'inFlight' && ball.targetId).toBe(wide.id);
    expect(has(wide).yac!.carrierId).toBe(wide.id);
    expect(wide.events.filter((e) => e.type === 'directSnap')).toEqual([expect.objectContaining({ toId: wide.id })]);
    expect(wide.events.some((e) => e.type === 'catch' || e.type === 'lateral')).toBe(false);
  });

  it('there it is played as a catch out there: no gaps to fit, no line, and he runs at a receiver\'s speed with it', () => {
    const wide = has(snapped(on, 'X')), back = has(snapped(on, null));
    expect(wide.yac!.kind).toBe('run');
    expect(wide.line!.rf).toBeUndefined();
    expect(lineActive(wide)).toBe(false);
    expect(back.line!.rf).toBeDefined();
    expect(lineActive(back)).toBe(true);
    const share = (s: PlayState): number => speedScale(diskOf(s.disks, s.yac!.carrierId)!, s.timeMs, on, s.yac);
    expect(share(wide)).toBeCloseTo(on.yac.carrier.speedFactor, 6);
    expect(share(back)).toBeCloseTo(on.yac.carrier.runSpeedFactor, 6);
  });

  it('every one of them ends, and the same seed gives the same play', () => {
    for (let seed = 1; seed <= 25; seed++) expect(snapped(on, seed % 2 ? 'X' : 'Z', seed).states.at(-1)!.result).not.toBeNull();
    const inputs = [{ tick: 0, input: { type: 'setRun' as const, runId: direct.id, dir: 1 as const, carrierId: snapped(on, 'X').id! } }, { tick: 1, input: { type: 'snap' as const } }];
    const once = () => runPlay({ config: on, setup: { ...SETUP, seed: 9, yardsToGoal: 70 }, inputs }).log;
    expect(once()).toEqual(once());
  });
});
