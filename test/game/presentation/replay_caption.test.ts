/** A replay's words are counted from the snap (src/game/presentation/replay_caption.ts). */
import { describe, expect, it } from 'vitest';
import type { PlayState, SimEvent } from '../../../engine/src';
import { DEFAULT_REPLAY_CAPTION as C, replayCaption, topMph, type ReplayCaptionFacts } from '../../../src/game/presentation/replay_caption';

/** He runs `ydsPerS` for `n` ticks of 50 ms, with one tick jumping `jump` yards. */
const run = (ydsPerS: number, n = 40, jump = 0): PlayState[] => Array.from({ length: n }, (_, i) => ({ timeMs: i * 50, phase: 'live', disks: [{ id: 'o7', pos: { x: 0, y: i * 0.05 * ydsPerS + (i > 20 ? jump : 0) } }] }) as unknown as PlayState);
const caught = (yards: number): SimEvent => ({ type: 'catch', receiverId: 'o7', timeMs: 100, yards });
const facts = (f: Partial<ReplayCaptionFacts> = {}): ReplayCaptionFacts => ({ id: 'o7', name: '#7 R. Vale', headline: 'Gain of 30', outcome: 'firstDown', yards: 30, events: [], states: [], ...f });

describe('a replay’s caption', () => {
  it('his top speed, held: 9 yards a second is 18.4 mph', () => {
    expect(topMph(run(9), 'o7', C.speedMs)).toBeCloseTo(18.41, 1);
    expect(topMph(run(9, 4), 'o7', C.speedMs)).toBe(0);
    expect(topMph(run(9), 'd1', C.speedMs)).toBe(0);
  });
  it('yards after the catch, or in the air when the throw did it', () => {
    expect(replayCaption(facts({ events: [caught(8)] })).facts).toEqual(['22 yards after the catch']);
    expect(replayCaption(facts({ events: [caught(28)] })).facts).toEqual(['28 yards in the air']);
    expect(replayCaption(facts({ events: [caught(8)], yards: 12 })).facts).toEqual([]);
  });
  it('a house rule that scores a catch from anywhere adds no yards he didn’t run', () => {
    const states = [{ timeMs: 900, phase: 'resolved', disks: [], result: { yards: 6 } } as unknown as PlayState];
    expect(replayCaption(facts({ outcome: 'touchdown', yards: 75, events: [caught(4)], states })).facts).toEqual([]);
    expect(replayCaption(facts({ yards: 6, events: [caught(4)], states: [{ ...states[0]!, result: { yards: 20 } } as unknown as PlayState] })).facts).toEqual(['16 yards after the catch']);
  });
  it('men beaten, one and more, and never more facts than fit', () => {
    const broke = (defenderId: string): SimEvent => ({ type: 'brokenTackle', defenderId, timeMs: 300 });
    expect(replayCaption(facts({ events: [broke('d1')] })).facts).toEqual(['beat 1 man']);
    const all = replayCaption(facts({ events: [caught(4), broke('d1'), broke('d2')], states: run(10) }));
    expect(all.facts).toEqual(['beat 2 men', '26 yards after the catch']);
    expect(all).toMatchObject({ name: '#7 R. Vale', headline: 'Gain of 30' });
  });
  it('a turnover, a sack and a broken-up pass are their headline', () => {
    const sack: SimEvent = { type: 'sack', rusherId: 'd0', qbId: 'o0', timeMs: 900, yards: -6 };
    for (const f of [facts({ outcome: 'interception', states: run(10) }), facts({ events: [sack], states: run(10) }), facts({ events: [{ type: 'incomplete', targetId: 'o7', timeMs: 900 }], states: run(10) })]) expect(replayCaption(f).facts).toEqual([]);
  });
  it('pitched on: no count that was another man’s', () => {
    const e: SimEvent[] = [caught(8), { type: 'brokenTackle', defenderId: 'd1', timeMs: 200 }, { type: 'lateral', fromId: 'o7', toId: 'o6', timeMs: 300, arriveMs: 500 }];
    expect(replayCaption(facts({ id: 'o6', events: e })).facts).toEqual([]);
  });
});
