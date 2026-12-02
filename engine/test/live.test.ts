import { afterEach, describe, expect, it } from 'vitest';
import { QB_POLICIES, step, type QbContext } from '../src';
import { config, feed, idle, play } from './helpers';

const hiked = (c: ReturnType<typeof config>) => feed(play(c), [{ type: 'snap' }], c);

describe('live phase', () => {
  afterEach(() => {
    delete QB_POLICIES['spy'];
    delete QB_POLICIES['stubborn'];
  });

  it('the pocket timer forces the ball out (placeholder QB throws it away)', () => {
    const c = config();
    let s = hiked(c);
    while (s.phase === 'live') s = step(s, [], c);
    expect(s.phase).toBe('resolved');
    expect(s.result).toMatchObject({ kind: 'noContest', outcome: 'incomplete', reason: 'throwaway', points: 0 });
    expect(s.result?.timeMs).toBe(c.sim.pocketTimerMs);
    expect(s.ball.status).toBe('dead');
  });

  it('a QB policy that holds past the pocket timer is overruled', () => {
    QB_POLICIES['stubborn'] = { evaluate: () => ({ decision: { type: 'hold' }, scores: {} }) };
    const c = config({ qb: { policy: 'stubborn' } });
    let s = hiked(c);
    while (s.phase === 'live') s = step(s, [], c);
    expect(s.result).toMatchObject({ reason: 'pocketExpired', timeMs: c.sim.pocketTimerMs });
  });

  it('ends the play at maxPlayDurationMs', () => {
    const c = config({ sim: { pocketTimerMs: 10_000, maxPlayDurationMs: 2000 } });
    let s = hiked(c);
    while (s.phase === 'live') s = step(s, [], c);
    expect(s.result).toMatchObject({ reason: 'timeout', outcome: 'incomplete', timeMs: 2000 });
  });

  it('the QB is consulted every decisionCadenceMs', () => {
    const calls: QbContext[] = [];
    QB_POLICIES['spy'] = {
      evaluate: (_s, _c, ctx) => {
        calls.push(ctx);
        return { decision: { type: 'hold' }, scores: { o1: ctx.elapsedMs } };
      },
    };
    const c = config({ qb: { policy: 'spy', decisionCadenceMs: 200 } });
    const s = idle(hiked(c), 20, c);
    expect(calls.map((x) => x.elapsedMs)).toEqual([0, 200, 400, 600, 800]);
    expect(calls.every((x) => !x.forced)).toBe(true);
    expect(s.qb.scores).toEqual({ o1: 800 });
  });

  it('outcome ids come from the sport mapping', () => {
    const c = config({ sport: { outcomeMapping: { byKind: { noContest: 'miss' } } } });
    let s = hiked(c);
    while (s.phase === 'live') s = step(s, [], c);
    expect(s.result?.outcome).toBe('miss');
  });

  it('resolved is terminal', () => {
    const c = config();
    let s = hiked(c);
    while (s.phase === 'live') s = step(s, [], c);
    // The first call after resolution clears its events; after that it is a no-op.
    const settled = step(s, [{ type: 'snap' }], c);
    expect(settled).toEqual({ ...s, events: [] });
    expect(step(settled, [{ type: 'snap' }], c)).toBe(settled);
  });

  it('step never mutates its input', () => {
    const c = config();
    const deepFreeze = <T>(o: T): T => {
      if (o && typeof o === 'object') {
        Object.values(o).forEach(deepFreeze);
        Object.freeze(o);
      }
      return o;
    };
    let s = play(c);
    const inputs = [{ type: 'setMotion' as const, diskId: 'o1', motionId: 'jet' }];
    for (let i = 0; i < 120; i++) {
      const frozen = deepFreeze(JSON.parse(JSON.stringify(s)) as typeof s);
      s = step(frozen, i === 0 ? inputs : i === 10 ? [{ type: 'snap' }] : [], c);
    }
    expect(s.phase).toBe('resolved');
  });
});
