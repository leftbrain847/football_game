/** Moves to try at the line (src/game/next/tips.ts): one you have never used, until you use it. */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayerInput, type PlayState, type SimEvent } from '../../../engine/src';
import { controlsHelp } from '../../../src/game';
import { NEXT_FEATURES } from '../../../src/game/next';
import { lookedOff, NO_TIPS_YET, parseTips, tipFor, Tips, TIPS, tipsUsed, type TipMemory, type TipSpot } from '../../../src/game/next/tips';

const ON = resolveConfig(DEFAULT_GAME_CONFIG, ...NEXT_FEATURES.filter((f) => f.ready).map((f) => f.layer), { qb: { policy: 'player' } }), OFF = resolveConfig(DEFAULT_GAME_CONFIG);
const spot = (o: Partial<TipSpot> = {}): TipSpot => ({ config: ON, touch: true, side: 'stickLeft', twoSpeed: true, down: 1, distance: 10, yardsToGoal: 60, ...o });
const store = (start: Record<string, string> = {}) => ({ m: new Map(Object.entries(start)), getItem(k: string) { return this.m.get(k) ?? null; }, setItem(k: string, v: string) { this.m.set(k, v); } });
const state = (o: object): PlayState => ({ ...createPlay(ON, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 }), events: [], ...o }) as PlayState;

describe('which move', () => {
  it('stays for a few snaps, then the next takes its turn, and it comes round again until it is used', () => {
    const t = new Tips(store()), said: string[] = [];
    for (let snap = 0; snap < TIPS.list.length * TIPS.turn; snap++) said.push(t.line(String(snap), 'pass', spot()));
    const first = said[0]!, passTips = new Set(said);
    expect(said.slice(0, TIPS.turn)).toEqual(Array(TIPS.turn).fill(first));
    expect(said[TIPS.turn]).not.toBe(first);
    expect(said.lastIndexOf(first)).toBeGreaterThan(passTips.size * TIPS.turn - 1);
  });

  it('asked twice about one snap, it says the same and counts it once', () => {
    const s = store(), t = new Tips(s);
    expect(t.line('0', 'run', spot())).toBe(t.line('0', 'run', spot()));
    expect(Object.values(parseTips(s.getItem(TIPS.key)).seen)).toEqual([1]);
  });

  it('used once, it is gone at once and in every later game', () => {
    const s = store(), t = new Tips(s), first = tipFor('pass', NO_TIPS_YET, spot())!;
    expect(t.line('0', 'pass', spot())).toBe(first.text);
    t.used([first.id]);
    expect(t.line('0', 'pass', spot())).toBe('');
    const later = new Tips(s);
    for (let i = 0; i < 200; i++) expect(later.line(String(i), 'pass', spot())).not.toBe(first.text);
  });

  it('all used: nothing', () => {
    const all: TipMemory = { used: TIPS.list.map((t) => t.id), seen: {} };
    for (const w of ['pass', 'run', 'defense'] as const) expect(tipFor(w, all, spot())).toBeNull();
  });

  it('never one that cannot be done here: a feature off, no way on a keyboard, the line too far', () => {
    const offered = (w: 'pass' | 'run' | 'defense', o: Partial<TipSpot>) => {
      const ids: string[] = [];
      for (let m: TipMemory = NO_TIPS_YET, t = tipFor(w, m, spot(o)); t; m = { ...m, used: [...m.used, t.id] }, t = tipFor(w, m, spot(o))) ids.push(t.id);
      return ids;
    };
    expect(offered('pass', { config: OFF })).toEqual(['bullet', 'away', 'route']);
    expect(offered('defense', { config: OFF })).toEqual([]);
    expect(offered('pass', { touch: false })).not.toContain('look');
    expect(offered('run', {})).not.toContain('dive');
    expect(offered('run', { down: 3, distance: 2 })).toContain('dive');
    expect(offered('run', { yardsToGoal: 2 })[0]).toBe('dive');
    expect(offered('run', { twoSpeed: false })).not.toContain('freeze');
  });

  it('with the stick on the right, only the words for a side change', () => {
    for (const t of TIPS.list) if (t.id !== 'slide') for (const words of [t.touch, t.keys]) expect(words ?? '', t.id).not.toMatch(/\b(left|right)\b/i);
  });

  it('a run called and taken back at the line costs a tip no turn', () => {
    const s = store(), t = new Tips(s), first = t.line('0', 'pass', spot());
    t.line('0', 'run', spot());
    expect(t.line('0', 'pass', spot())).toBe(first);
    expect(Object.values(parseTips(s.getItem(TIPS.key)).seen)).toEqual([1, 1]);
  });

  it('fits the line: every tip is short, and touch never names a key', () => {
    for (const t of TIPS.list) {
      expect(t.touch.length, t.id).toBeLessThanOrEqual(90);
      expect(t.touch, t.id).not.toMatch(/key|click|Shift|\b[A-Z]\b(?! )/);
    }
    expect(controlsHelp('touch').length).toBeGreaterThan(0);
  });
});

describe('what counts as used', () => {
  const ev = (...events: Partial<SimEvent>[]) => state({ phase: 'live', events });
  const used = (inputs: PlayerInput[], curr: PlayState, side: 'offense' | 'defense' = 'offense', prev = state({ phase: 'live' })) => tipsUsed(inputs, prev, curr, ON, side);
  it('what the engine did, not a press it ignored', () => {
    expect(used([{ type: 'move', move: 'juke' }], ev())).toEqual([]);
    expect(used([{ type: 'move', move: 'juke' }], ev({ type: 'move', move: 'juke', chain: 1 }))).toEqual(['move', 'juke', 'chain']);
    expect(used([{ type: 'throwAway' }], ev())).toEqual([]);
    expect(used([], ev({ type: 'throw', style: 'bullet' }))).toEqual(['throw', 'bullet']);
    expect(used([], ev({ type: 'throw', style: 'touch' }))).toEqual(['throw']);
  });
  it('a real throwaway, played', () => {
    let s = createPlay(ON, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 }), before = s;
    const go = (i: PlayerInput[] = []) => { before = s; s = step(s, i, ON); };
    go([{ type: 'callPlay', playId: 'slants' }]);
    go([{ type: 'snap' }]);
    for (let i = 0; i < 30; i++) go();
    go([{ type: 'throwAway' }]);
    expect(tipsUsed([{ type: 'throwAway' }], before, s, ON, 'offense')).toEqual(['away']);
  });
  it('on defense only your own man\'s', () => {
    const human = { id: 'd1' };
    const curr = { ...ev({ type: 'rushMove', defenderId: 'd2' }), human } as unknown as PlayState;
    expect(used([], curr, 'defense')).toEqual([]);
    expect(used([], { ...curr, events: [{ type: 'rushMove', defenderId: 'd1' }] } as unknown as PlayState, 'defense')).toEqual(['rush']);
  });
  it('looking them off counts when a zone defender near the ball was fooled by it', () => {
    const f = ON.next.cv.eyes.fooledFactor, base = state({}), him = base.disks.find((d) => d.side === 'defense')!;
    const thrown = (by: Record<string, number>, off = 0, long = 5) => state({ defense: { ...base.defense, cv: { late: { launchMs: 900, by } } }, ball: { status: 'inFlight', from: { x: him.pos.x + off, y: him.pos.y - long }, to: { x: him.pos.x + off, y: him.pos.y } } });
    expect(lookedOff(base, thrown({ [him.id]: f }), ON)).toBe(true);
    expect(lookedOff(base, thrown({ [him.id]: f }, TIPS.fooledYds + 1), ON)).toBe(false);
    expect(lookedOff(base, thrown({ [him.id]: ON.next.cv.eyes.jumpFactor }), ON)).toBe(false);
    // A long throw gives him further to run, so further off still counts.
    expect(lookedOff(base, thrown({ [him.id]: f }, TIPS.fooledYds + 1, 40), ON)).toBe(true);
    // Once a throw, not on every tick of it.
    expect(lookedOff(thrown({ [him.id]: f }), thrown({ [him.id]: f }), ON)).toBe(false);
  });
});

describe('what the device kept', () => {
  it('bad or unknown parts are dropped', () => {
    for (const raw of [null, 'x', '[]', '3', '{"used":5,"seen":7}']) expect(parseTips(raw)).toEqual(NO_TIPS_YET);
    expect(parseTips('{"used":["juke","nope","juke"],"seen":{"juke":2,"nope":1,"spin":-1}}')).toEqual({ used: ['juke'], seen: { juke: 2 } });
  });
  it('the basics count from the next game, so help on the first plays never cuts out halfway', () => {
    const s = store(), t = new Tips(s);
    t.used(['throw']);
    expect(t.knew('throw')).toBe(false);
    expect(new Tips(s).knew('throw')).toBe(true);
  });
});
