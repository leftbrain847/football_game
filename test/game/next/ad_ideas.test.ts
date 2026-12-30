/** Their defense draws up answers between your drives (src/game/next/ad_ideas.ts), through the screen's own memory. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, NEXT_ALL_ON, createPlay, deepMerge, landingOf, runPlay, step, type Landing, type DeepPartial, type DefenseCall, type GameConfig, type LayeredConfig, type PlayerInput, type SimEvent } from '../../../engine/src';
import { DEFAULT_AD_IDEAS, asRun, type AdIdeasConfig } from '../../../src/game/next/ad_ideas';
import { DEFAULT_DEFENSE_IDEAS } from '../../../src/league/adapt/defense_ideas';
import type { Rep } from '../../../src/league/adapt/practice_rep';
import { AD_WORDS, AdMemory } from '../../../src/game/next/ad_plan';
import { newGame, nextPlay, type NextPlay } from '../../../src/game/session';

/** No disguise and nobody sent with a man: moved men are what they drew up. */
const base = DEFAULT_GAME_CONFIG, ON = deepMerge(NEXT_ALL_ON as DeepPartial<GameConfig>, { next: { ad: { look: { enabled: false }, men: { enabled: false } } } } as DeepPartial<GameConfig>) as DeepPartial<LayeredConfig>;
/** Short practice and no bar to clear: the plumbing, not what is found (that is `npm run tune -- test/realism/ad_ideas`). */
const QUICK: AdIdeasConfig = { ...DEFAULT_AD_IDEAS, enabled: true, practice: { ...DEFAULT_AD_IDEAS.practice, practice: { screen: 4, finalists: 1, snaps: 8, minZ: 0 } } };
const lined = (seed: number, m: AdMemory): NextPlay => {
  const g = newGame(seed, base), up = (defense?: DefenseCall, last: readonly DeepPartial<LayeredConfig>[] = []) => nextPlay(g, base, null, null, [ON, ...last], false, defense ? { defense } : {});
  return m.lineUp(up(), (n) => n, base, up);
};
/** Your snap: four verticals, up the sideline to the wide man at 1.4 s. */
const throwIt = (m: AdMemory, seed: number): void => {
  const np = lined(seed, m), events: SimEvent[] = [];
  let s = createPlay(np.config, np.setup);
  const go = (x: PlayerInput[]): void => { s = step(s, x, np.config); events.push(...s.events); };
  go([{ type: 'callPlay', playId: 'fourVerticals' }]);
  go([{ type: 'snap' }]);
  for (let k = 0, sent = false; k < 1500 && s.phase === 'live'; k++) { const now: boolean = !sent && s.timeMs >= 1400; go(now ? [{ type: 'throw', receiverId: 'o2', style: 'touch' }] : []); sent ||= now; }
  m.saw(s, events, np, 'fourVerticals');
};
const drive = (m: AdMemory, from: number, n = 8): AdMemory => { for (let i = 0; i < n; i++) throwIt(m, from + i); return m; };
const practiced = (m: AdMemory, seed = 5): number => { let n = 0; for (const it = m.practice(seed)!; !it.next().done;) n++; return n; };

describe('your snap, run back', () => {
  const run = (rep: Rep) => { const events: SimEvent[] = [], r = runPlay({ config: rep.config, setup: rep.setup, inputs: rep.inputs, inputsAt: (s) => (events.push(...s.events), []), log: false }); events.push(...r.state.events); return landingOf(r.state, events); };
  /** A snap played by hand: `line` at the line (tick, input), the snap at once or 20 ticks after it, `after` it. No wait is cut, so the run back is the same snap. */
  const hand = (m: AdMemory, seed: number, line: [number, PlayerInput][], after: [number, PlayerInput][]): Landing | null => {
    const np = lined(seed, m), hike = line.length ? 20 : 0, events: SimEvent[] = [], pressed: { tick: number; input: PlayerInput }[] = [], due: [number, PlayerInput][] = [[0, { type: 'callPlay', playId: 'slants' }], ...line, [hike, { type: 'snap' }], ...after.map(([t, i]): [number, PlayerInput] => [t + hike, i])];
    let s = createPlay(np.config, np.setup);
    for (let k = 0; k < 1500 && s.phase !== 'resolved'; k++) { const now = due.filter(([t]) => t === s.tick).map(([, i]) => i); for (const input of now) pressed.push({ tick: s.tick, input }); s = step(s, now, np.config); events.push(...s.events); }
    m.saw(s, events, np, 'slants', pressed);
    return landingOf(s, events);
  };
  it.each<[string, [number, PlayerInput][], [number, PlayerInput][]]>([
    ['as called', [], [[24, { type: 'throw', receiverId: 'o2', style: 'touch' }]]],
    ['a hot route at the line', [[0, { type: 'setRoute', diskId: 'o2', routeId: 'go' }]], [[28, { type: 'throw', receiverId: 'o2', style: 'touch' }]]],
    ['to a spot, off a drift', [], [[4, { type: 'qbMove', x: 1, y: 0 }], [12, { type: 'qbMove', x: 0, y: 0 }], [24, { type: 'throwAt', x: 44, y: 60, style: 'touch' }]]],
  ])('comes down where it did: %s', (_, line, after) => {
    const m = new AdMemory(QUICK);
    let thrown = 0;
    for (let i = 0; i < 6; i++) {
      const live = hand(m, 40 + i, line, after), back = run(m.scouted.at(-1)!);
      if (!live) continue;
      thrown++;
      expect(back).toEqual(live);
    }
    expect(thrown).toBeGreaterThan(3);
  });
  it('the wait at the line is cut, and nothing after the throw is kept', () => {
    const p = [{ tick: 0, input: { type: 'callPlay' as const, playId: 'slants' } }, { tick: 90, input: { type: 'setRoute' as const, diskId: 'o2', routeId: 'go' } }, { tick: 100, input: { type: 'snap' as const } }, { tick: 120, input: { type: 'throw' as const, receiverId: 'o2' } }, { tick: 150, input: { type: 'steer' as const, x: 1, y: 0 } }];
    expect(asRun(p, 120)!.map((x) => [x.tick, x.input.type])).toEqual([[0, 'callPlay'], [0, 'setRoute'], [10, 'snap'], [30, 'throw']]);
    // Ninety ticks of thinking after a hot route is held to what it is given.
    const slow = p.map((x) => (x.tick >= 100 ? { ...x, tick: x.tick + 80 } : x));
    expect(asRun(slow, 200, 30)!.map((x) => x.tick)).toEqual([0, 0, 30, 50]);
    expect(asRun(p, null)!.map((x) => x.input.type)).toEqual(['callPlay', 'setRoute', 'snap']);
    expect(asRun([], null)).toBeNull();
  });
});

describe('answers drawn up between drives', () => {
  it('on as shipped; switched off nobody practices, and the league staffs\' own stay off', () => {
    expect(DEFAULT_AD_IDEAS.enabled).toBe(true);
    expect(new AdMemory().practice(1)).not.toBeNull();
    expect(new AdMemory({ ...DEFAULT_AD_IDEAS, enabled: false }).practice(1)).toBeNull();
    expect(DEFAULT_DEFENSE_IDEAS.enabled).toBe(false);
  });

  it('too few throws and they draw nothing up; with a habit on film they do, and it goes on your next snaps', () => {
    const m = drive(new AdMemory(QUICK), 100, 2);
    expect(practiced(m)).toBe(0);
    expect(m.answers).toEqual([]);
    // A drive whose throws cost them nothing gives them nothing to aim at, so it may take more than one.
    let kept = 0, snaps = 0;
    for (let g = 0; g < 4 && !kept; g++) { drive(m, 200 + 10 * g); snaps += practiced(m, g); kept = m.answers.length; }
    expect(snaps).toBeGreaterThan(20);
    expect(kept).toBeGreaterThan(0);
    const same = new AdMemory({ ...QUICK, enabled: false });
    let on = 0;
    for (let i = 0; i < 30; i++) {
      const np = lined(500 + i, m), plain = lined(500 + i, same), said = m.words() === AD_WORDS.drawn, moved = np.config.formation.defenseSpots !== null || Object.keys(np.config.defense.duties).length > 0;
      expect(plain.config.formation.defenseSpots).toBeNull();
      // The same snap again is the same answer.
      expect(lined(500 + i, m)).toEqual(np);
      if (said) { on++; expect(moved).toBe(true); }
    }
    expect(on).toBeGreaterThan(0);
    // A new game starts blank.
    m.clear();
    expect(m.answers).toEqual([]);
    expect(practiced(m)).toBe(0);
  }, 60_000);

  it('the same film and seed draw up the same answers', () => {
    const card = (): string => { const m = drive(new AdMemory(QUICK), 300); practiced(m, 9); return JSON.stringify(m.answers); };
    expect(card()).toBe(card());
  }, 60_000);

  it('cut off part-way, what they had stands', () => {
    const m = drive(new AdMemory(QUICK), 300), it2 = m.practice(9)!;
    for (let i = 0; i < 10; i++) it2.next();
    expect(m.answers).toEqual([]);
    expect(() => lined(700, m)).not.toThrow();
  });
});
