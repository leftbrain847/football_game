import { describe, expect, it } from 'vitest';
import { createLog, createPlay, fitDrop, fromJsonl, inputsFromLog, recordTick, runPlay, step, toJsonl, type PlayState, type ResolvedConfig, type SimEvent } from '../../src';
import { SETUP, fullConfig } from '../helpers';

const on = (drop: object = {}) => ({ next: { qb: { enabled: true, drop } } });
const ai = fullConfig(on()), off = fullConfig();
const snapped = (cfg: ResolvedConfig, playId: string, seed = 42): PlayState => step(createPlay(cfg, { ...SETUP, seed, yardsToGoal: 60 }), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg);
/** How deep he gets, with nobody rushing him and no throw. */
const depthOf = (o: object, playId: string, policy = 'pocketExpiry'): number => {
  const cfg = fullConfig({ qb: { policy }, ...o });
  let s: PlayState = { ...snapped(cfg, playId), line: null };
  while (s.timeMs - s.snapTimeMs! < 1200 && s.phase === 'live') s = { ...step(s, [], cfg), line: null };
  return s.losY - s.disks.find((d) => d.role === 'QB')!.pos.y;
};
const pathOf = (cfg: ResolvedConfig, playId: string) => snapped(cfg, playId).disks.find((d) => d.role === 'QB')!.path;

describe('the computer’s drop fits the play (next.qb.drop)', () => {
  it('quick game short, a deep concept long; with it off, one drop for all', () => {
    const mesh = depthOf(on(), 'mesh');
    // He coasts to a stop within a couple of feet of his mark, so near it, not on it.
    const D = ai.next.qb.drop;
    expect(Math.abs(depthOf(on(), 'slants') - (mesh + D.short))).toBeLessThan(0.3);
    expect(Math.abs(depthOf(on(), 'fourVerticals') - (mesh + D.deep))).toBeLessThan(0.3);
    for (const o of [{}, on({ enabled: false })]) for (const id of ['slants', 'mesh', 'fourVerticals']) expect(depthOf(o, id)).toBe(mesh);
  });
  it('a person’s passer keeps the drop he knows, and a boot its own path', () => {
    for (const id of ['slants', 'fourVerticals']) expect(depthOf(on(), id, 'player')).toBe(depthOf({}, id, 'player'));
    expect(pathOf(ai, 'paBoot')).toEqual(pathOf(off, 'paBoot'));
    expect(pathOf(ai, 'slants')).not.toEqual(pathOf(off, 'slants'));
  });
  it('only a pass, and only where he ends up', () => {
    const s = snapped(off, 'slants'), qb = s.disks.find((d) => d.role === 'QB')!, w = { x: qb.pos.x, y: qb.pos.y - 1, speed: 0.6, breakAtMs: null };
    const path = { ...qb.path!, waypoints: [w, { ...w, y: w.y - 1 }] };
    expect(fitDrop(path, s, ai)!.waypoints).toEqual([w, { ...w, y: w.y - 1 - ai.next.qb.drop.short }]);
    expect(fitDrop(path, { ...s, call: { type: 'run', runId: 'insideZone', dir: 1 } }, ai)).toBe(path);
  });
  it('a pass with no depth of its own, or none called, takes the medium drop', () => {
    const plain = (cfg: ResolvedConfig) => step(createPlay(cfg, { ...SETUP, yardsToGoal: 60 }), [{ type: 'snap' }], cfg).disks.find((d) => d.role === 'QB')!.path;
    expect(plain(ai)).toEqual(plain(off));
    expect(plain(fullConfig(on({ medium: 2 })))).not.toEqual(plain(off));
  });

  const plays = ['slants', 'mesh', 'fourVerticals', 'drive'];
  it('sacks come at more than one depth', { timeout: 60_000 }, () => {
    const depths = (cfg: ResolvedConfig): number[] => Array.from({ length: 240 }, (_, i) => {
      const events: SimEvent[] = [];
      const r = runPlay({ config: cfg, setup: { ...SETUP, seed: 500 + i, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: plays[i % 4]! } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
      return [...events, ...r.state.events].flatMap((e) => (e.type === 'sack' ? [-e.yards] : []));
    }).flat();
    const now = depths(ai);
    expect(now.length).toBeGreaterThan(5);
    expect(Math.max(...now) - Math.min(...now)).toBeGreaterThan(1.5);
  });
  it('a logged snap replays bit for bit', () => {
    const setup = { ...SETUP, seed: 77, yardsToGoal: 60 };
    let s = createPlay(ai, setup);
    const log = createLog(setup, ai);
    while (s.phase !== 'resolved' && s.tick < 400) { const ins = s.tick === 0 ? [{ type: 'callPlay' as const, playId: 'fourVerticals' }] : s.tick === 1 ? [{ type: 'snap' as const }] : []; s = step(s, ins, ai); log.ticks.push(recordTick(s, ins)); }
    const inputs = inputsFromLog(fromJsonl(toJsonl(log)));
    let r = createPlay(ai, setup);
    while (r.phase !== 'resolved' && r.tick < 400) r = step(r, inputs.filter((x) => x.tick === r.tick).map((x) => x.input), ai);
    expect(JSON.stringify(r)).toBe(JSON.stringify(s));
  });
});
