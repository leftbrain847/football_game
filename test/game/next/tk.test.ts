import { describe, expect, it } from 'vitest';
import type { PlayState, SimEvent } from '../../../engine/src';
import { TK_WORDS, tkCallout, type TkTold } from '../../../src/game/next/tk';

type Now = Pick<PlayState, 'yac' | 'grasp' | 'phase' | 'events'>;
const none: TkTold = { held: 0, grabbed: 0 };
const free: Now = { yac: { carrierId: 'o5' } as PlayState['yac'], phase: 'live', events: [] };
const held: Now = { ...free, yac: { carrierId: 'o5', grip: { holders: [] } } as unknown as PlayState['yac'] };
const grabbed: Now = { yac: null, grasp: { qbId: 'o0' } as PlayState['grasp'], phase: 'live', events: [] };
const with_ = (n: Now, ...events: SimEvent[]): Now => ({ ...n, events });
const YOU = { yours: true, defending: false }, THEM = { yours: false, defending: true }, WATCH = { yours: false, defending: false };
const tackle = (hit?: number): SimEvent => ({ type: 'tackle', tacklerId: 'd3', carrierId: 'o5', timeMs: 1, yards: 3, ...(hit === undefined ? {} : { hit }) });
const broke: SimEvent = { type: 'brokenTackle', defenderId: 'd3', timeMs: 1 };

describe('what the screen says about a tackle', () => {
  it('a wrap or a grab says how to get out of it, twice a game, on your ball only', () => {
    expect(tkCallout(free, held, YOU, none)).toEqual({ text: TK_WORDS.held, tone: 'bad', hint: 'held' });
    expect(tkCallout({ yac: null }, grabbed, YOU, none)).toEqual({ text: TK_WORDS.grabbed, tone: 'bad', hint: 'grabbed' });
    expect(tkCallout(free, held, YOU, { held: TK_WORDS.hints, grabbed: 0 })).toBeNull();
    for (const w of [THEM, WATCH]) expect(tkCallout(free, held, w, none)).toBeNull();
    expect(tkCallout(held, held, YOU, none)).toBeNull();
    // No move left to do it with: it doesn't tell you to.
    expect(tkCallout(free, held, YOU, none, false)).toBeNull();
    expect(tkCallout({ yac: null }, grabbed, YOU, none, false)?.text).toBe(TK_WORDS.grabbed);
  });
  it('breaking free is good news for whoever has the ball; losing him any other way says nothing', () => {
    expect(tkCallout(held, with_(free, broke), YOU, none)).toEqual({ text: TK_WORDS.free, tone: 'good' });
    expect(tkCallout(held, with_(free, broke), THEM, none)).toEqual({ text: TK_WORDS.free, tone: 'bad' });
    expect(tkCallout(held, free, YOU, none)).toBeNull();
    expect(tkCallout(free, with_(free, broke), YOU, none)).toBeNull();
  });
  it('a big hit and a ball knocked loose on a sack, by whose side you are on; a soft one says nothing', () => {
    expect(tkCallout(free, with_(free, tackle(0.9)), YOU, none)).toEqual({ text: TK_WORDS.hit, tone: 'bad' });
    expect(tkCallout(free, with_(free, tackle(0.9)), THEM, none)).toEqual({ text: TK_WORDS.hit, tone: 'good' });
    expect(tkCallout(free, with_(free, tackle(0.5)), YOU, none)).toBeNull();
    expect(tkCallout(free, with_(free, tackle()), YOU, none)).toBeNull();
    const strip: SimEvent[] = [{ type: 'fumble', carrierId: 'o0', recoveredById: 'd3', timeMs: 1 }, { type: 'sack', rusherId: 'd3', qbId: 'o0', timeMs: 1, yards: -6 }];
    expect(tkCallout(grabbed, with_({ ...grabbed, grasp: undefined, phase: 'resolved' } as Now, ...strip), THEM, none)).toEqual({ text: TK_WORDS.strip, tone: 'good' });
    const kept = strip.map((e) => (e.type === 'fumble' ? { ...e, recoveredById: 'o0' } : e));
    expect(tkCallout(grabbed, with_({ ...grabbed, grasp: undefined, phase: 'resolved' } as Now, ...kept), THEM, none)?.tone).toBe('bad');
    expect(tkCallout(grabbed, with_({ ...grabbed, grasp: undefined, phase: 'resolved' } as Now, ...kept), YOU, none)?.tone).toBe('good');
  });
});
