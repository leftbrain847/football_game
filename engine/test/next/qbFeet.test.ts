import { describe, expect, it } from 'vitest';
import {
  createLog, createPlay, fromJsonl, holder, inputsFromLog, pocketFeet, recordTick, runPlay, step, toJsonl,
  type PlayState, type ResolvedConfig, type SimEvent, type Vec,
} from '../../src';
import { SETUP, fullConfig, idle } from '../helpers';

const ON = { next: { qb: { enabled: true } } } as const;
const ai = fullConfig(ON), off = fullConfig(), person = fullConfig({ qb: { policy: 'player' }, ...ON });
const snapped = (cfg: ResolvedConfig, playId = 'mesh', seed = 42): PlayState => step(createPlay(cfg, { ...SETUP, seed, yardsToGoal: 60 }), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg);
const depth = (s: PlayState): number => s.losY - s.disks.find((d) => d.role === 'QB')!.pos.y;
/** How deep he gets by `ms`, with nobody rushing him. */
const dropOf = (cfg: ResolvedConfig, playId: string): number => {
  let s = snapped(cfg, playId);
  s = { ...s, line: null };
  while (s.timeMs - s.snapTimeMs! < 1100 && s.phase === 'live') s = { ...step(s, [], cfg), line: null };
  return depth(s);
};

describe('the drop fits the play (next.qb.feet.drop)', () => {
  const quiet = (o: object) => fullConfig({ qb: { policy: 'pocketExpiry' }, ...o });
  it('quick game short, a deep concept long, and one drop for all with it off', () => {
    const on = quiet(ON), was = quiet({});
    expect(dropOf(on, 'slants')).toBeLessThan(dropOf(on, 'mesh') - 0.6);
    expect(dropOf(on, 'fourVerticals')).toBeGreaterThan(dropOf(on, 'mesh') + 0.5);
    expect(dropOf(on, 'mesh')).toBeCloseTo(dropOf(was, 'mesh'), 6);
    expect(dropOf(was, 'slants')).toBeCloseTo(dropOf(was, 'fourVerticals'), 6);
  });
  it('a person’s passer keeps the drop he knows', () => {
    for (const id of ['slants', 'fourVerticals']) expect(dropOf(person, id)).toBe(dropOf(fullConfig({ qb: { policy: 'player' } }), id));
  });
  it('a boot keeps its own path', () => {
    expect(snapped(ai, 'paBoot').disks.find((d) => d.role === 'QB')!.path).toEqual(snapped(off, 'paBoot').disks.find((d) => d.role === 'QB')!.path);
  });
});

describe('he moves off the rush (next.qb.feet)', () => {
  /** He is set in the pocket at a moment he reads the rush, with one man at `at` from him moving at `vel`. */
  const facing = (at: Vec, vel: Vec, o: { cfg?: ResolvedConfig; blocked?: boolean; x?: number; move?: Vec } = {}): Vec => {
    const cfg = o.cfg ?? ai, s = idle(snapped(cfg), 5, cfg), qb = holder(s)!, id = s.line!.rushers[0]!;
    const pos = { x: s.spotX + (o.x ?? 0), y: s.losY - 7 };
    const t: PlayState = {
      ...s, timeMs: s.snapTimeMs! + 1200, qb: { ...s.qb, windup: null, ...(o.move ? { move: o.move } : {}) },
      line: { ...s.line!, rushers: [id], engagements: o.blocked ? [{ rusherId: id, blockerIds: ['o5'], contact: pos, sinceMs: 0, drive: null }] : [] },
      disks: s.disks.map((d) => (d.id === qb.id ? { ...d, pos, vel: { x: 0, y: 0 } } : d.id === id ? { ...d, pos: { x: pos.x + at.x, y: pos.y + at.y }, vel } : d)),
    };
    return pocketFeet(t, holder(t)!, cfg).qb.move ?? { x: 0, y: 0 };
  };
  it('away from the side he comes from, and nowhere when nobody is near', () => {
    expect(facing({ x: 3, y: 0.5 }, { x: -3, y: 0 }).x).toBeLessThan(0);
    expect(facing({ x: -3, y: 0.5 }, { x: 3, y: 0 }).x).toBeGreaterThan(0);
    expect(facing({ x: 9, y: 6 }, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });
  it('sets his feet again once the man is gone', () => {
    expect(facing({ x: 9, y: 6 }, { x: 0, y: 0 }, { move: { x: 1, y: 0 } })).toEqual({ x: 0, y: 0 });
  });
  it('a blocked man counts only when he is nearly on him', () => {
    expect(facing({ x: 4.2, y: 1 }, { x: -2, y: 0 }, { blocked: true })).toEqual({ x: 0, y: 0 });
    expect(facing({ x: 2, y: 0.5 }, { x: -1, y: 0 }, { blocked: true })).not.toEqual({ x: 0, y: 0 });
  });
  it('never out of the pocket, and never up into a shaped one (that step is next.ol’s)', () => {
    const edge = ai.next.qb.feet.boxYds;
    expect(facing({ x: -3, y: 0.5 }, { x: 3, y: 0 }, { x: edge }).x).toBeLessThanOrEqual(0);
    const both = fullConfig({ next: { qb: { enabled: true }, ol: { enabled: true } } });
    for (const x of [-3, 0, 3]) for (const y of [-3, 0, 3]) if (x || y) expect(facing({ x, y }, { x: -x, y: -y }, { cfg: both }).y).toBeLessThanOrEqual(0);
    expect(facing({ x: 3, y: 0 }, { x: -3, y: 0 }, { cfg: both, move: { x: 0, y: 0.7 } })).toEqual({ x: 0, y: 0.7 });
  });
  it('a person’s passer stands where he is put', () => {
    expect(facing({ x: 3, y: 0.5 }, { x: -3, y: 0 }, { cfg: person })).toEqual({ x: 0, y: 0 });
  });

  const play = (cfg: ResolvedConfig, i: number): { end: PlayState; events: SimEvent[]; moved: boolean } => {
    const events: SimEvent[] = [];
    let moved = false;
    const plays = ['slants', 'mesh', 'fourVerticals', 'drive'];
    const r = runPlay({ config: cfg, setup: { ...SETUP, seed: 500 + i, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: plays[i % 4]! } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); moved ||= !!s.qb.move && (s.qb.move.x !== 0 || s.qb.move.y !== 0); return []; }, log: false });
    return { end: r.state, events: [...events, ...r.state.events], moved };
  };
  it('in real plays he moves often, throws from it, and is sacked at more than one depth', { timeout: 60_000 }, () => {
    const on = Array.from({ length: 240 }, (_, i) => play(ai, i));
    const share = on.filter((p) => p.moved).length / on.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.7);
    expect(on.some((p) => p.moved && p.events.some((e) => e.type === 'throw'))).toBe(true);
    const depths = on.flatMap((p) => p.events.flatMap((e) => (e.type === 'sack' ? [-e.yards] : [])));
    expect(depths.length).toBeGreaterThan(5);
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(1.5);
  });
  it('with it off nothing moves him', () => {
    for (let i = 0; i < 24; i++) expect(play(off, i).end.qb.move).toBeUndefined();
  });
  it('a logged snap replays bit for bit', () => {
    const i = Array.from({ length: 40 }, (_, k) => k).find((k) => play(ai, k).moved)!;
    const setup = { ...SETUP, seed: 500 + i, yardsToGoal: 60 }, id = ['slants', 'mesh', 'fourVerticals', 'drive'][i % 4]!;
    const start = () => createPlay(ai, setup);
    let s = start();
    const log = createLog(setup, ai);
    while (s.phase !== 'resolved' && s.tick < 400) { const ins = s.tick === 0 ? [{ type: 'callPlay' as const, playId: id }] : s.tick === 1 ? [{ type: 'snap' as const }] : []; s = step(s, ins, ai); log.ticks.push(recordTick(s, ins)); }
    const inputs = inputsFromLog(fromJsonl(toJsonl(log)));
    let r = start();
    while (r.phase !== 'resolved' && r.tick < 400) r = step(r, inputs.filter((x) => x.tick === r.tick).map((x) => x.input), ai);
    expect(JSON.stringify(r)).toBe(JSON.stringify(s));
  });
});
