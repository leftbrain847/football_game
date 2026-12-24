import { describe, expect, it } from 'vitest';
import { DEFAULT_MOVES, type SimEvent } from '../../../engine/src';
import { DEFAULT_NEXT_BC } from '../../../engine/src/config/next/bc';
import { contactsOf, cueOf, DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionInput } from '../../../src/game/motion_pick';
import { coachNote, DEFAULT_COACH } from '../../../src/game/coach';
import { BC_GAUGE, BC_WORDS, chainWord, freezeCallout, gaugeColor, gaugeSpan, stumbleCallout } from '../../../src/game/next/bc';

const ev = (phase: 'start' | 'recover' | 'fall', side: -1 | 1 = 1): SimEvent => ({ type: 'stumble', phase, carrierId: 'o5', defenderId: 'd8', side, timeMs: 1000 });
const tackle: SimEvent = { type: 'tackle', tacklerId: 'd8', carrierId: 'o5', timeMs: 1000, yards: 4 };
const input = (id: string, events: SimEvent[], tick = 1, timeMs = 1000): MotionInput => ({ id, role: 'RB', side: id === 'o5' ? 'offense' : 'defense', action: 'carry', playType: 'run', timeMs, tick, speedMps: 5, backward: false, carrying: id === 'o5', events });

describe('the stumble on the screen (BC)', () => {
  it('staggers to the side he was thrown, and runs on once he has his feet', () => {
    expect(cueOf(input('o5', [ev('start', 1)]), DEFAULT_MOTION_PICK)?.action).toBe('stumble');
    expect(cueOf(input('o5', [ev('start', -1)]), DEFAULT_MOTION_PICK)?.action).toBe('stumble_l');
    const a = pickMotion(newPickState(), input('o5', [ev('start')]));
    expect(pickMotion(a.state, input('o5', [], 2, 1050)).pick.action).toBe('stumble');
    expect(pickMotion(a.state, input('o5', [ev('recover')], 2, 1050)).pick.action).toBe('carry');
  });
  it('trips onto his front: the tackler credited is not pulled onto him', () => {
    const events = [ev('fall'), tackle];
    expect(cueOf(input('o5', events), DEFAULT_MOTION_PICK)?.action).toBe('fall_forward');
    expect(cueOf(input('d8', events), DEFAULT_MOTION_PICK)).toBeNull();
    const body = (id: string, x: number) => ({ id, side: id === 'o5' ? 'offense' as const : 'defense' as const, pos: { x, y: 20 }, vel: { x: 0, y: 5 }, facing: Math.PI / 2 });
    const view = { timeMs: 1000, players: [body('o5', 20), body('d8', 24)], ball: { carrierId: 'o5' } };
    expect(contactsOf({ ...view, events }, {}).contacts).toEqual([]);
    expect(contactsOf({ ...view, events: [tackle] }, {}).contacts).toHaveLength(1);
  });
  it('over the goal line on his face: no celebration, no man drawn onto him, and he stays down', () => {
    const td: SimEvent = { type: 'touchdown', scorerId: 'o5', timeMs: 1000 };
    const a = pickMotion(newPickState(), input('o5', [ev('fall'), td]));
    expect(a.pick.action).toBe('fall_forward');
    expect(pickMotion(a.state, { ...input('o5', [], 2, 9000), dead: true, speedMps: 0 }).pick.action).toBe('down');
    const down: SimEvent = { type: 'ball_down', timeMs: 1000, result: { reason: 'touchdown', winnerId: 'o5' } as Extract<SimEvent, { type: 'ball_down' }>['result'] };
    const body = (id: string, y: number) => ({ id, side: id === 'o5' ? 'offense' as const : 'defense' as const, pos: { x: 20, y }, vel: { x: 0, y: 5 }, facing: Math.PI / 2 });
    const view = { timeMs: 1000, players: [body('o5', 20), body('d8', 21)], ball: { carrierId: null, status: 'dead', pos: { x: 20, y: 20.8 } } };
    expect(contactsOf({ ...view, events: [ev('fall'), td, down] }, {}).contacts).toEqual([]);
    expect(contactsOf({ ...view, events: [td, down] }, {}).contacts).toHaveLength(1);
  });
  it('says so for your carrier only', () => {
    expect(stumbleCallout([ev('start')], 'o5')).toEqual({ text: BC_WORDS.start, tone: 'bad' });
    expect(stumbleCallout([ev('start'), ev('recover')], 'o5')?.tone).toBe('good');
    expect(stumbleCallout([ev('start')], 'o1')).toBeNull();
    expect(stumbleCallout([tackle], 'o5')).toBeNull();
  });
});

describe('the balance gauge (BC)', () => {
  it('fills from nothing to all the way round, and turns from low to high', () => {
    expect(gaugeSpan(0)).toBe(0);
    expect(gaugeSpan(1)).toBeCloseTo(Math.PI);
    expect(gaugeSpan(3)).toBe(gaugeSpan(1));
    expect([0.1, 0.5, 0.9].map((b) => gaugeColor(b))).toEqual([BC_GAUGE.low, BC_GAUGE.mid, BC_GAUGE.high]);
  });
});

describe('the words for chained moves and a freeze (BC)', () => {
  const spin = (over: object): SimEvent => ({ type: 'move', carrierId: 'o5', move: 'spin', dir: 0, outcome: 'beat', defenderId: 'd8', timing: 1, timeMs: 1000, ...over } as SimEvent);
  const said = { text: 'Spun free!', tone: 'good' } as const;
  it('counts a chain you win, and leaves the rest alone', () => {
    expect(chainWord([spin({ chain: 1 })], 'o5', said)?.text).toBe('Spun free! ×2');
    expect(chainWord([spin({})], 'o5', said)).toEqual(said);
    expect(chainWord([spin({ chain: 1 })], 'o1', said)).toEqual(said);
    expect(chainWord([spin({ chain: 1, outcome: 'held' })], 'o5', { text: 'Wrapped up', tone: 'bad' })?.text).toBe('Wrapped up');
    expect(chainWord([spin({ chain: 1 })], 'o5', null)).toBeNull();
  });
  it('says so only when he froze', () => {
    const h = (froze: boolean): SimEvent => ({ type: 'hesitate', carrierId: 'o5', defenderId: 'd8', froze, timeMs: 1000 });
    expect(freezeCallout([h(true)], 'o5')?.text).toBe(BC_WORDS.froze);
    expect(freezeCallout([h(false)], 'o5')).toBeNull();
    expect(freezeCallout([h(true)], 'o1')).toBeNull();
    // The man plants; one who didn't bite, and the runner, just run.
    expect(cueOf(input('d8', [h(true)]), DEFAULT_MOTION_PICK)?.action).toBe('cut');
    expect(cueOf(input('d8', [h(false)]), DEFAULT_MOTION_PICK)).toBeNull();
    expect(cueOf(input('o5', [h(true)]), DEFAULT_MOTION_PICK)).toBeNull();
  });
});

describe('the coaching note on a chained move (BC)', () => {
  it('a move that waited its turn was played, so it was not too late', () => {
    const ev = (move: 'juke' | 'spin', timeMs: number, over: object): SimEvent => ({ type: 'move', carrierId: 'o5', move, dir: 1, outcome: 'beat', defenderId: 'd8', timing: 1, timeMs, ...over } as SimEvent);
    const note = (chain: number | undefined) => coachNote(
      [ev('juke', 1000, {}), ev('spin', 1300, { outcome: 'whiff', defenderId: null, ...(chain ? { chain } : {}) }), { ...tackle, timeMs: 1350 }],
      [{ kind: 'press', move: 'juke', timeMs: 1000, ready: true }, { kind: 'press', move: 'spin', timeMs: 1100, ready: true }], { moves: DEFAULT_MOVES.moves });
    expect(note(1)?.key).toBe('beat');
    expect(note(undefined)?.key).toBe('late');
    expect(DEFAULT_COACH.press.heldMs).toBeGreaterThanOrEqual(DEFAULT_NEXT_BC.chain.bufferMs + 50);
  });
});

describe('the reach on the screen (BC)', () => {
  it('a press that became a dive was not too late', () => {
    const input = [{ kind: 'press' as const, move: 'truck' as const, timeMs: 1000, ready: true }], hit = { ...tackle, timeMs: 1200 };
    expect(coachNote([{ type: 'reach', carrierId: 'o5', line: 'sticks', timeMs: 1150 }, hit], input, { moves: DEFAULT_MOVES.moves })).toBeNull();
    expect(coachNote([hit], input, { moves: DEFAULT_MOVES.moves })?.key).toBe('late');
    // Nor does a move before it, or a press during it, get the blame.
    const juke: SimEvent = { type: 'move', carrierId: 'o5', move: 'juke', dir: 1, outcome: 'held', defenderId: 'd8', timing: 0.2, timeMs: 600 }, dive: SimEvent = { type: 'reach', carrierId: 'o5', line: 'goal', timeMs: 1000 };
    expect(coachNote([juke, dive, hit], [...input, { kind: 'press', move: 'juke', timeMs: 1100, ready: false }], { moves: DEFAULT_MOVES.moves })).toBeNull();
  });
  it('lays out, and stays down after it, scored or not', () => {
    const reach: SimEvent = { type: 'reach', carrierId: 'o5', line: 'goal', timeMs: 1000 };
    const a = pickMotion(newPickState(), input('o5', [reach]));
    expect(a.pick.action).toBe('tackle_dive');
    const td = pickMotion(a.state, input('o5', [{ type: 'touchdown', scorerId: 'o5', timeMs: 1100 }], 2, 1100));
    expect(td.pick.action).toBe('tackle_dive');
    expect(pickMotion(td.state, { ...input('o5', [], 3, 9000), dead: true, speedMps: 0 }).pick.action).toBe('down');
    expect(cueOf(input('d8', [reach]), DEFAULT_MOTION_PICK)).toBeNull();
  });
});
