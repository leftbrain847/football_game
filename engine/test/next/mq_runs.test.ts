import { describe, expect, it } from 'vitest';
import { pilePush } from '../../src/sim/next/mq_runs';
import { DEFAULT_GAME_CONFIG, applyPresnapInputs, createPlay, deepMerge, defenseLayer, designedCarrierOf, playDefOf, qbPlays, resolveConfig, step, type DeepPartial, type GameConfig, type PlayState } from '../../src';

const SHELLS = ['zone', 'cover3', 'man', 'cover1', 'quarters'] as const;
const cfgOf = (on: boolean, i = 0, short = false, over: DeepPartial<GameConfig> = {}) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { mq: { enabled: on } } }, over), defenseLayer({ packageId: short ? 'base43' : 'nickel', coverage: SHELLS[i % 5]!, blitzers: i % 4 ? 0 : 1 }));
const lineUp = (cfg: ReturnType<typeof cfgOf>, seed: number, ...plays: string[]): PlayState =>
  applyPresnapInputs(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 50 }), plays.map((playId) => ({ type: 'callPlay' as const, playId })), cfg).state;
const qbOf = (s: PlayState) => s.disks.find((d) => d.role === 'QB')!;
/** Yards on `n` snaps of a play. */
function yards(playId: string, n: number, short: boolean): number[] {
  return Array.from({ length: n }, (_, i) => {
    const cfg = cfgOf(true, i, short);
    let s = step(createPlay(cfg, { seed: i + 1, down: short ? 4 : 2, distance: short ? 1 : 10, yardsToGoal: 50 }), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg);
    while (s.phase === 'live') s = step(s, [], cfg);
    return s.result && 'yards' in s.result ? (s.result.yards ?? 0) : 0;
  });
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("the quarterback's own runs (next.mq.designed)", () => {
  it('off: they are not offered and calling one does nothing', () => {
    const cfg = cfgOf(false);
    expect(qbPlays(cfg)).toEqual([]);
    expect(playDefOf(cfg, 'qbDraw')).toBeUndefined();
    const s = createPlay(cfg, { seed: 1, down: 1, distance: 10, yardsToGoal: 50 });
    expect(applyPresnapInputs(s, [{ type: 'callPlay', playId: 'qbSneak' }], cfg).state).toEqual(s);
  });

  it('on: the book is unchanged, and he carries his own', () => {
    const cfg = cfgOf(true);
    expect(cfg.plays.entries).toEqual(DEFAULT_GAME_CONFIG.plays.entries);
    expect(qbPlays(cfg).map((p) => p.id)).toEqual(['qbDraw', 'qbSneak']);
    for (const id of ['qbDraw', 'qbSneak']) {
      let s = lineUp(cfg, 3, id);
      expect(designedCarrierOf(s, cfg)?.role).toBe('QB');
      s = step(s, [{ type: 'snap' }], cfg);
      while (s.phase === 'live' && !s.yac) s = step(s, [], cfg);
      expect(s.yac?.carrierId).toBe(qbOf(s).id);
      expect(s.events.some((e) => e.type === 'handoff')).toBe(false);
    }
    expect(designedCarrierOf(lineUp(cfg, 3, 'draw'), cfg)?.role).toBe('RB');
  });

  it('a sneak brings him under center, and the next call puts him back', () => {
    const cfg = cfgOf(true), home = qbOf(lineUp(cfg, 2, 'draw')).pos;
    const s = lineUp(cfg, 2, 'qbSneak');
    expect(s.losY - qbOf(s).pos.y).toBeCloseTo(2);
    expect(qbOf(lineUp(cfg, 2, 'qbSneak', 'qbSneak')).pos).toEqual(qbOf(s).pos);
    const back = lineUp(cfg, 2, 'qbSneak', 'draw');
    expect(qbOf(back).pos).toEqual(home);
    expect(back).toEqual(lineUp(cfg, 2, 'draw'));
  });

  it('the sneak is for a yard, the draw for a few', () => {
    const sneak = yards('qbSneak', 300, true), draw = yards('qbDraw', 300, false);
    const made = sneak.filter((y) => y >= 1).length / sneak.length;
    expect(made).toBeGreaterThan(0.55);
    expect(made).toBeLessThan(0.9);
    expect(mean(draw)).toBeGreaterThan(2);
    expect(mean(draw)).toBeLessThan(mean(yards('draw', 300, false)) + 1);
  });

  it('the pile moves only in the middle at the line: it never saves him from a loss', () => {
    const cfg = cfgOf(true), s = step(lineUp(cfg, 2, 'qbSneak'), [{ type: 'snap' }], cfg);
    const at = (y: number, x = 0) => pilePush(s, { ...qbOf(s), pos: { x: s.spotX + x, y: s.losY + y } }, cfg);
    expect([at(-1.5), at(-0.6), at(3), at(0, 4)]).toEqual([0, 0, 0, 0]);
    expect(at(0)).toBeGreaterThan(0);
    const draw = step(lineUp(cfg, 2, 'draw'), [{ type: 'snap' }], cfg);
    expect(pilePush(draw, { ...qbOf(draw), pos: { x: draw.spotX, y: draw.losY } }, cfg)).toBe(0);
  });

  it('lines up right however the run is set', () => {
    const cfg = cfgOf(true), fresh = createPlay(cfg, { seed: 2, down: 1, distance: 10, yardsToGoal: 50 });
    const under = applyPresnapInputs(fresh, [{ type: 'setRun', runId: 'qbSneak' }], cfg).state;
    expect(under.losY - qbOf(under).pos.y).toBeCloseTo(2);
    expect(qbOf(applyPresnapInputs(under, [{ type: 'setRun', runId: 'power' }], cfg).state).pos).toEqual(qbOf(fresh).pos);
  });

  it('a person steers him once he goes', () => {
    const cfg = cfgOf(true, 0, false, { yac: { carrier: { control: 'player' } }, qb: { policy: 'player' } });
    const x = (dir: number) => {
      let s = step(lineUp(cfg, 4, 'qbDraw'), [{ type: 'snap' }], cfg);
      while (s.phase === 'live' && !s.yac) s = step(s, [], cfg);
      for (let i = 0; i < 16 && s.phase === 'live'; i++) s = step(s, [{ type: 'steer', x: dir, y: 0.3 }], cfg);
      return qbOf(s).pos.x;
    };
    expect(x(1)).toBeGreaterThan(x(-1) + 2);
  });

  it('replays bit for bit, flipped too', () => {
    for (const mirror of [false, true]) for (const id of ['qbDraw', 'qbSneak']) {
      const go = () => { const cfg = cfgOf(true, 1, false, { formation: { mirror } }); let s = step(lineUp(cfg, 6, id), [{ type: 'snap' }], cfg); while (s.phase === 'live') s = step(s, [], cfg); return JSON.stringify(s); };
      expect(go()).toBe(go());
    }
  });
});
