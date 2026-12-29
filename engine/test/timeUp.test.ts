/** A play that runs out of time ends, whatever is going on (`sim/timeUp.ts`): a pass can hang for minutes under some physics. */
import { describe, expect, it } from 'vitest';
import { createPlay, deepMerge, DEFAULT_GAME_CONFIG, NEXT_ALL_ON, resolveConfig, runPlay, step, type PlayState, type ResolvedConfig, type SimEvent } from '../src';
import { playCapMs } from '../src/sim/timeUp';
import { SETUP, fullConfig } from './helpers';

const human = (over: Parameters<typeof fullConfig>[0] = {}) => fullConfig({ qb: { policy: 'player' }, ...over });
/** Snapped, `ms` later thrown at a spot, then left alone until it is over (or `limit` ticks). */
function thrown(cfg: ResolvedConfig, ms: number, speedYdsPerS?: number): { end: PlayState; last: PlayState; events: SimEvent[] } {
  let s = step(createPlay(cfg, { ...SETUP, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg), last = s;
  const events: SimEvent[] = [], limit = playCapMs(cfg) / cfg.sim.tickMs + 50;
  for (let i = 0; i < limit && s.phase !== 'resolved'; i++) {
    last = s;
    s = step(s, s.timeMs - s.snapTimeMs! === ms ? [{ type: 'throwAt', x: s.spotX + 6, y: s.losY + 22, ...(speedYdsPerS ? { speedYdsPerS } : {}) }] : [], cfg);
    events.push(...s.events);
  }
  return { end: s, last, events };
}
/** Throws so slow that a pass hangs for minutes. */
const SLOW = { qb: { policy: 'player', ballSpeed: 0.2, inputSpeed: { minYdsPerS: 0.1 } } } as const;

describe('a play that runs out of time', () => {
  it('a pass still in the air is incomplete, dead where it is', () => {
    const cfg = human(SLOW), { end, last, events } = thrown(cfg, 1000);
    expect(last.ball.status).toBe('inFlight');
    expect(end.phase).toBe('resolved');
    expect(end.result).toMatchObject({ kind: 'noContest', reason: 'timeout', yards: 0, timeMs: playCapMs(cfg) });
    expect(events.filter((e) => e.type === 'incomplete')).toHaveLength(1);
    if (last.ball.status !== 'inFlight' || end.ball.status !== 'dead') throw new Error('no flight');
    expect(end.ball.pos.y).toBeLessThan(last.ball.to.y);
  });
  it('a pass thrown at the last moment still comes down, even where a carry may last only a moment (the lessons)', () => {
    // Thrown 1 s in, with the snap then moved back so that it left his hand on the last tick he could have it.
    const cfg = human({ yac: { maxMs: 700 } });
    let s = step(createPlay(cfg, { ...SETUP, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
    while (s.timeMs - s.snapTimeMs! < 1000) s = step(s, [], cfg);
    s = step(s, [{ type: 'throwAt', x: s.spotX + 6, y: s.losY + 22, speedYdsPerS: 14 }], cfg);
    s = { ...s, snapTimeMs: s.timeMs - cfg.sim.maxPlayDurationMs };
    if (s.ball.status !== 'inFlight') throw new Error('no flight');
    const lands = s.ball.arriveMs;
    expect(lands - s.timeMs).toBeGreaterThan(700);
    while (s.phase === 'live' && s.timeMs < lands) s = step(s, [], cfg);
    expect(s.timeMs).toBe(lands);
    expect(s.result?.reason).not.toBe('timeout');
  });
  /** A run in progress, its snap moved back so the play's time is up next tick. */
  const lateRun = (cfg: ResolvedConfig): PlayState => {
    let s = step(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'insideZone' }, { type: 'snap' }], cfg);
    while (!s.yac) s = step(s, [], cfg);
    return { ...s, snapTimeMs: s.timeMs + cfg.sim.tickMs - playCapMs(cfg) };
  };
  it('a carrier is whistled down where he is', () => {
    const cfg = fullConfig(), s = lateRun(cfg), end = step(s, [], cfg);
    expect(end.result).toMatchObject({ kind: 'run', reason: 'whistle', winnerId: s.yac!.carrierId });
  });
  it('a lateral still in the air is dead where it is', () => {
    const cfg = fullConfig({ yac: { lateral: { speedYdsPerS: 0.01, forwardToleranceYds: 100 } } }), run = lateRun(cfg);
    let tossed: PlayState | null = null;
    for (const d of run.disks.filter((x) => x.side === 'offense' && x.id !== run.yac!.carrierId)) {
      const t = step({ ...run, snapTimeMs: run.snapTimeMs! + cfg.sim.tickMs }, [{ type: 'lateral', receiverId: d.id }], cfg);
      if (t.ball.status === 'inFlight' && t.ball.lateral) { tossed = t; break; }
    }
    expect(tossed, 'nobody to toss it to').not.toBeNull();
    const end = step(tossed!, [], cfg);
    expect(end.result).toMatchObject({ reason: 'lateralDropped', winnerId: null });
  });
  it('whatever the last tick is doing: no tick of a play, had its time been up then, leaves it going', () => {
    // Every feature on, every tackle a fumble: catches, tips, fumbles, moves and handoffs each land on a last tick somewhere.
    const doing = new Set<string>(), left: string[] = [];
    for (const over of [{}, { yac: { fumbles: { chancePerTackle: 1 } } }]) {
      const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, NEXT_ALL_ON, over as never));
      for (let seed = 1; seed <= 60; seed++) for (const playId of ['curlFlat', 'insideZone']) {
        let s = step(createPlay(cfg, { ...SETUP, seed, yardsToGoal: 60 }), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg);
        while (s.phase === 'live') {
          const end = step({ ...s, snapTimeMs: s.timeMs + cfg.sim.tickMs - playCapMs(cfg) }, [], cfg);
          s = step(s, [], cfg);
          for (const e of s.events) doing.add(e.type);
          if (end.phase !== 'resolved' || !end.result) left.push(`${playId} ${seed} at ${s.timeMs}`);
        }
      }
    }
    expect(left).toEqual([]);
    for (const e of ['throw', 'catch', 'looseBall']) expect([...doing]).toContain(e);
  }, 120_000);
  it('a headless play whose catch falls on the last tick ends too', () => {
    // Found by the review: the cap put on a real catch of a slow pass.
    const cfg = fullConfig({ qb: { ballSpeed: 2 }, yac: { maxMs: 9250 } });
    for (const seed of [1698, 2807, 3580]) {
      const r = runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'curlFlat' } }, { tick: 1, input: { type: 'snap' } }], log: false });
      expect(r.state.result, String(seed)).not.toBeNull();
    }
  });
  it('a headless play always ends, at the slowest arms and the least gravity', () => {
    for (const over of [{ qb: { ballSpeed: 0.2 } }, { qb: { ballSpeed: 2 } }, { qb: { ballSpeed: 5 } }, { qb: { flight: { gravityYdsPerS2: 0.01 } } }] as never[]) {
      const cfg = fullConfig(over);
      for (let seed = 1; seed <= 25; seed++) for (const playId of ['curlFlat', 'insideZone']) {
        const r = runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
        expect(r.state.result, JSON.stringify([over, seed, playId])).not.toBeNull();
      }
    }
  });
});
