/** The passer's feet on the screen (src/game/next/qb_cue.ts): the ring, the miss note, and the screen's own wiring. */
import { afterEach, describe, expect, it } from 'vitest';
import { hooks, live, stop, wait } from '../tap_screen_harness';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, holder, resolveConfig, step, type PlayState, type SimEvent } from '../../../engine/src';
import { arrivalFacts } from '../../../src/game/coach';
import { DEFAULT_QB_CUE as C, qbBodyCue, qbBodyNote } from '../../../src/game/next/qb_cue';
import { NEXT_STORE } from '../../../src/client/game/next/panel';

const on = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' }, next: { qb: { enabled: true } } }));
const off = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' } }));
const drop = (cfg = on, ticks = 16): PlayState => {
  let s = step(createPlay(cfg, { seed: 42, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
  for (let i = 0; i < ticks; i++) s = step(s, [], cfg);
  return s;
};
/** The same moment with his feet set for `ms` and one free rusher `yds` in front of him. */
const moment = (ms: number | null, yds: number): PlayState => {
  const s = drop(), qb = holder(s)!, r = s.line!.rushers[0]!;
  return {
    ...s, qb: { ...s.qb, setSinceMs: ms === null ? null : s.timeMs - ms }, line: { ...s.line!, rushers: [r], engagements: [] },
    disks: s.disks.map((d) => (d.id === qb.id ? { ...d, vel: { x: 0, y: 0 } } : d.id === r ? { ...d, pos: { x: qb.pos.x, y: qb.pos.y + yds }, vel: { x: 0, y: 0 } } : d)),
  };
};

describe('the ring at the passer’s feet', () => {
  it('comes up as his feet get set, and turns when he is about to be hit', () => {
    const qb = holder(drop())!.id;
    const half = qbBodyCue(moment(on.next.qb.body.setMs / 2, 9), on)!, set = qbBodyCue(moment(5000, 9), on)!, hit = qbBodyCue(moment(5000, 1), on)!;
    expect(half).toMatchObject({ defenderId: qb, color: C.set.color });
    expect(set.share).toBe(1);
    expect(half.share).toBeLessThan(set.share);
    expect(hit).toMatchObject({ defenderId: qb, color: C.hit.color });
    expect(qbBodyCue(moment(null, 9), on)).toBeNull();
  });
  it('is not there with the feature off', () => {
    expect(qbBodyCue(moment(5000, 1), off)).toBeNull();
  });
});

describe('why it missed', () => {
  const thrown = (platform?: string) => ({ type: 'throw', receiverId: 'o1', timeMs: 0, target: { x: 0, y: 0 }, arriveMs: 900, style: 'touch', ...(platform ? { platform } : {}) }) as SimEvent;
  const miss: SimEvent = { type: 'incomplete', targetId: 'o1', timeMs: 900 };
  it('names the body on a miss', () => {
    for (const p of ['run', 'across', 'backFoot', 'hit'] as const) expect(qbBodyNote([thrown(p), miss])?.text).toBe(C.words[p]);
    expect(qbBodyNote([thrown('hit'), miss], 'behind')?.text).toBe(C.words.hit);
  });
  it('a wrong read speaks first', () => {
    for (const k of ['picked', 'lateThrow', 'coverage'] as const) expect(qbBodyNote([thrown('run'), miss], k)).toBeNull();
  });
  it('a drop is on his hands when the ball was on him, and on the feet when it was wide of him', () => {
    const s = drop(), wr = s.disks.find((d) => d.id === 'o1')!, wide = (yds: number) => [arrivalFacts(s, 'o1', { x: wr.pos.x + yds, y: wr.pos.y })!];
    expect(qbBodyNote([thrown('run'), miss], 'dropped', wide(0.5))).toBeNull();
    expect(qbBodyNote([thrown('run'), miss], 'dropped', wide(C.onHimYds + 1))?.text).toBe(C.words.run);
  });
  it('leaves everything else to the coach’s own note', () => {
    expect(qbBodyNote([thrown('set'), miss])).toBeNull();
    expect(qbBodyNote([thrown('moving'), miss])).toBeNull();
    expect(qbBodyNote([thrown(), miss])).toBeNull();
    expect(qbBodyNote([thrown('run'), { type: 'catch', receiverId: 'o1', timeMs: 900, yards: 8 }])).toBeNull();
    expect(qbBodyNote([])).toBeNull();
  });
});

describe('on the game screen', () => {
  afterEach(stop);
  const cueOf = () => (hooks as unknown as { cue: () => { defenderId: string; color: string } | null }).cue();
  const run = async (stored: string | null): Promise<(string | undefined)[]> => {
    if (stored) localStorage.setItem(NEXT_STORE.key, stored);
    Object.assign(window, { localStorage });
    await live(390, 844, 500);
    const seen: (string | undefined)[] = [];
    for (let i = 0; i < 20 && hooks.play().phase === 'live' && hooks.play().ball.status === 'held'; i++) { seen.push(cueOf()?.defenderId); await wait(100); }
    return seen;
  };
  it('shows the ring under your quarterback only when Passing is on', async () => {
    const seen = await run('{"on":true,"off":[]}');
    expect(seen).toContain(hooks.play().disks.find((d) => d.role === 'QB')!.id);
  });
  it('and never with Next gameplay switched off', async () => {
    const seen = await run('{"on":false,"off":[]}');
    expect(seen.length).toBeGreaterThan(3);
    expect(seen.every((x) => x === undefined)).toBe(true);
  });
});
