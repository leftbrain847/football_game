import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_CONFIG, createPlay, deepMerge, resolveConfig, runPlay, step, trajectory,
  type CoverageType, type DeepPartial, type GameConfig, type PlaySetup, type PlayState, type ResolvedConfig,
} from '../../src';
import { fightOdds, leverageSide, pressChance, type PressOutcome } from '../../src/sim/next/mn_press';

const SETUP: PlaySetup = { seed: 1, down: 1, distance: 10, yardsToGoal: 60 };
// This part alone: the lane's other parts have their own tests, and mn_together.test.ts plays them at once.
const ALONE = { breaks: { enabled: false }, adjust: { enabled: false }, rubs: { enabled: false }, recover: { enabled: false } };
const cfg = (coverage: CoverageType, press: Record<string, unknown> | null, extra: DeepPartial<GameConfig> = {}): ResolvedConfig =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, extra, { defense: { coverage }, ...(press ? { next: { mn: { enabled: true, ...ALONE, press } } } : {}) } as DeepPartial<GameConfig>));
const call = (playId: string) => [{ tick: 0, input: { type: 'callPlay' as const, playId } }, { tick: 0, input: { type: 'snap' as const } }];
const by = (s: PlayState, id: string) => s.disks.find((d) => d.id === id)!;
/** Snap `play` on `config` and step until the fight between o1 and his man is settled. */
function fight(config: ResolvedConfig, seed: number, play = 'fourVerticals', ratings: PlaySetup['ratings'] = {}): { state: PlayState; outcome: PressOutcome | null } {
  let s = step(createPlay(config, { ...SETUP, seed, ratings }), [{ type: 'callPlay', playId: play }, { type: 'snap' }], config);
  for (let i = 0; i < 40; i++) {
    s = step(s, [], config);
    const e = s.events.find((x) => x.type === 'press' && x.receiverId === 'o1');
    if (e?.type === 'press') return { state: s, outcome: e.outcome };
  }
  return { state: s, outcome: null };
}
const find = (config: ResolvedConfig, want: PressOutcome): PlayState => {
  for (let seed = 1; seed < 200; seed++) {
    const f = fight(config, seed);
    if (f.outcome === want) return f.state;
  }
  throw new Error(`no ${want}`);
};

describe('press and trail, off', () => {
  it('is off by default, and its numbers are then never read', () => {
    expect(DEFAULT_GAME_CONFIG.next.mn.enabled).toBe(false);
    for (const cov of ['man', 'cover1', 'hybrid', 'zone', 'cover3'] as const) {
      const plain = cfg(cov, null);
      const loud = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { defense: { coverage: cov }, next: { mn: { enabled: false, press: { call: 'press', depthYds: 0.5, contactYds: 9 } } } } as DeepPartial<GameConfig>));
      for (const playId of ['slants', 'mesh', 'paBoot', 'power']) {
        for (let seed = 1; seed <= 4; seed++) {
          const a = runPlay({ config: plain, setup: { ...SETUP, seed }, inputs: call(playId) }), b = runPlay({ config: loud, setup: { ...SETUP, seed }, inputs: call(playId) });
          expect(b.log.ticks).toEqual(a.log.ticks);
          expect('mn' in b.state).toBe(false);
        }
      }
    }
  });
  it('leaves zone calls as they were when on', () => {
    for (const cov of ['zone', 'cover3', 'quarters'] as const) {
      const a = runPlay({ config: cfg(cov, null), setup: SETUP, inputs: call('slants') }), b = runPlay({ config: cfg(cov, {}), setup: SETUP, inputs: call('slants') });
      expect(b.log.ticks).toEqual(a.log.ticks);
    }
  });
});

describe('press at the line', () => {
  const press = cfg('man', { call: 'press' });
  it('stands the corners up on the line, head up, before the snap', () => {
    const s = createPlay(press, SETUP), off = createPlay(cfg('man', { call: 'off' }), SETUP);
    const P = press.next.mn.press;
    expect(by(s, 'd6').pos.y).toBeCloseTo(s.losY + P.depthYds);
    expect(by(s, 'd6').pos.x).toBeCloseTo(by(s, 'o1').pos.x);
    expect(by(s, 'd7').pos.x).toBeCloseTo(by(s, 'o2').pos.x);
    expect(by(off, 'd6').pos.y - off.losY).toBeGreaterThan(4);
    // They hold it while the offense waits.
    let w = s;
    for (let i = 0; i < 20; i++) w = step(w, [], press);
    expect(Math.abs(by(w, 'd6').pos.y - by(s, 'd6').pos.y)).toBeLessThan(0.51);
  });
  it('leaves a man a coach placed where he was put', () => {
    const spots = Array.from({ length: 11 }, (_, i) => (i === 6 ? { x: -20, y: 9 } : null));
    const s = createPlay(cfg('man', { call: 'press' }, { formation: { defenseSpots: spots } } as DeepPartial<GameConfig>), SETUP);
    expect(by(s, 'd6').pos.y).toBeCloseTo(s.losY + 9);
    // The jam is physical: he is nine yards off, so there is none.
    const f = fight(cfg('man', { call: 'press' }, { formation: { defenseSpots: spots } } as DeepPartial<GameConfig>), 3);
    expect(f.outcome).toBeNull();
  });
  it('a jam holds him up, a slip leaves the defender stumbling behind', () => {
    const after = (s: PlayState, ms: number): PlayState => {
      let x = s;
      for (let t = 0; t < ms; t += press.sim.tickMs) x = step(x, [], press);
      return x;
    };
    const jam = find(press, 'jammed'), beat = find(press, 'beaten'), draw = find(press, 'draw');
    expect(by(jam, 'o1').path!.holdUntilMs).toBe(jam.timeMs + press.next.mn.press.jammed.holdMs);
    expect(by(beat, 'd6').stunUntilMs).toBe(beat.timeMs + press.next.mn.press.beaten.stumbleMs);
    const depth = (s: PlayState) => by(after(s, 700), 'o1').pos.y - s.losY;
    expect(depth(jam)).toBeLessThan(depth(draw));
    expect(depth(draw)).toBeLessThan(depth(beat));
    const b = after(beat, 700), j = after(jam, 700);
    // Beaten: his man is past him by a real window. Jammed: he is still on him.
    expect(by(b, 'o1').pos.y - by(b, 'd6').pos.y).toBeGreaterThan(1.5);
    expect(Math.hypot(by(j, 'o1').pos.x - by(j, 'd6').pos.x, by(j, 'o1').pos.y - by(j, 'd6').pos.y)).toBeLessThan(2);
    // The hold is over and nobody bit on it as if it were a stutter.
    expect(by(j, 'o1').path!.holdUntilMs).toBeUndefined();
    expect(by(j, 'd6').stunUntilMs).toBeNull();
  });
  it('the held receiver runs exactly the route the passer projects', () => {
    let s = find(press, 'jammed');
    const future = trajectory(by(s, 'o1'), press, s.losY, s.timeMs);
    const seen = [1, 4, 10, 16].map((n) => ({ n, pos: future.at(n).pos }));
    let k = 0;
    for (const { n, pos } of seen) {
      while (k < n) (s = step(s, [], press)), k++;
      expect(by(s, 'o1').pos).toEqual(pos);
    }
  });
  it('lets a held receiver go when the passer has already tucked it, and nobody bites on it', () => {
    let s = find(press, 'jammed');
    s = step(s, [{ type: 'scramble' }], press);
    expect(s.yac).not.toBeNull();
    for (let t = 0; t < press.next.mn.press.jammed.holdMs + 100 && s.phase === 'live'; t += press.sim.tickMs) {
      s = step(s, [], press);
      expect(by(s, 'd6').stunUntilMs).toBeNull();
    }
    expect(by(s, 'o1').path?.holdUntilMs).toBeUndefined();
  });
  it('changes no run when nobody presses, and only the pressers\' spots when they do', () => {
    for (const cov of ['man', 'cover1'] as const) for (const playId of ['power', 'sweep']) for (let seed = 1; seed <= 8; seed++) {
      const go = (c: ResolvedConfig) => runPlay({ config: c, setup: { ...SETUP, seed }, inputs: call(playId) });
      expect(go(cfg(cov, { call: 'off' })).log.ticks).toEqual(go(cfg(cov, null)).log.ticks);
      expect(go(cfg(cov, { call: 'press' })).state.mn).toBeUndefined();
    }
  });
  it('leaves a defender a person is steering to the person', () => {
    let fights = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const inputs = [{ tick: 0, input: { type: 'controlDefender' as const, defenderId: 'd6' } }, { tick: 0, input: { type: 'defSteer' as const, x: 0.1, y: 0 } }, ...call('slants')];
      const { log } = runPlay({ config: press, setup: { ...SETUP, seed }, inputs });
      for (const t of log.ticks) for (const e of t.events) if (e.type === 'press') { expect(e.defenderId).not.toBe('d6'); fights++; }
    }
    expect(fights).toBeGreaterThan(0);
  });
  it('keeps the call\'s own spot as home, so a zone hidden behind a man look starts from it', () => {
    const s = createPlay(press, SETUP);
    expect(by(s, 'd6').home.y - s.losY).toBeGreaterThan(4);
  });
  it('fights once per pair, never after the throw', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { log } = runPlay({ config: press, setup: { ...SETUP, seed }, inputs: call('slants') });
      const thrown = log.ticks.find((t) => t.events.some((e) => e.type === 'throw'))?.timeMs ?? Infinity;
      const fights = log.ticks.flatMap((t) => t.events.filter((e) => e.type === 'press').map((e) => ({ e, at: t.timeMs })));
      expect(new Set(fights.map((f) => (f.e.type === 'press' ? f.e.defenderId : ''))).size).toBe(fights.length);
      for (const f of fights) expect(f.at).toBeLessThanOrEqual(thrown);
    }
  });
  it('reads who they are: coverage and strength jam, route running and agility slip it', () => {
    const s = createPlay(press, SETUP);
    const d = by(s, 'd6'), r = by(s, 'o1'), even = fightOdds(d, r, press);
    const star = fightOdds({ ...d, ratings: { coverage: 95, strength: 80 } }, r, press), slip = fightOdds(d, { ...r, ratings: { routeRunning: 95, agility: 90 } }, press);
    expect(star.jam).toBeGreaterThan(even.jam + 0.2);
    expect(star.beat).toBeLessThan(even.beat);
    expect(slip.beat).toBeGreaterThan(even.beat + 0.2);
    // Size: a heavy corner jams more, a heavy receiver runs through him, and an ordinary pair is as with no bodies at all.
    const n = press.body.neutral, sized = (c: number, w: number) => fightOdds({ ...d, body: { ...n.CB, weightLb: n.CB.weightLb + c } }, { ...r, body: { ...n.WR, weightLb: n.WR.weightLb + w } }, press);
    expect(sized(0, 0)).toEqual(even);
    expect(sized(60, 0).jam).toBeGreaterThan(even.jam + 0.1);
    expect(sized(0, 60).beat).toBeGreaterThan(even.beat + 0.1);
    expect(sized(1300, 0).jam).toBeLessThanOrEqual(even.jam + press.next.mn.press.fight.maxSize + 1e-9);
    for (const o of [even, star, slip, sized(1300, -90), sized(-90, 1300)]) expect(o.jam + o.beat).toBeLessThanOrEqual(1);
    // He backs off a man he can't run with, and comes up on short yardage.
    const c = pressChance(d, r, s, press);
    expect(pressChance(d, { ...r, ratings: { speed: 95 } }, s, press)).toBeLessThan(c);
    expect(pressChance(d, r, { ...s, situation: { ...s.situation, distance: 2 } }, press)).toBeGreaterThan(c);
    expect(pressChance(d, r, { ...s, situation: { ...s.situation, distance: 15 } }, press)).toBeLessThan(c);
  });
  it('mixes press and off on auto, the same way every time for a seed', () => {
    const auto = cfg('man', {});
    const up = (seed: number) => ['d6', 'd7', 'd8'].map((id) => { const s = createPlay(auto, { ...SETUP, seed }); return by(s, id).pos.y - s.losY < 3; });
    const all = Array.from({ length: 200 }, (_, i) => up(i + 1));
    const share = all.flat().filter(Boolean).length / 600;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.55);
    expect(Array.from({ length: 200 }, (_, i) => up(i + 1))).toEqual(all);
  });
});

describe('leverage and replay', () => {
  it('inside, but outside a slot with a free safety to funnel to', () => {
    const c1 = cfg('cover1', {}), man = cfg('man', {});
    const s = createPlay(c1, SETUP);
    const wide = by(s, 'o1'), slot = by(s, 'o4');
    const toBall = (x: number) => (x < s.spotX ? 1 : -1);
    expect(leverageSide('o1', wide.pos.x, s, c1)).toBe(toBall(wide.pos.x));
    expect(leverageSide('o4', slot.pos.x, s, man)).toBe(toBall(slot.pos.x));
    const inner = [wide, by(s, 'o2'), slot].find((r) => s.disks.some((o) => o.role === 'WR' && o.id !== r.id && (o.pos.x < s.spotX) === (r.pos.x < s.spotX) && Math.abs(o.pos.x - s.spotX) > Math.abs(r.pos.x - s.spotX)))!;
    expect(leverageSide(inner.id, inner.pos.x, s, c1)).toBe(-toBall(inner.pos.x));
  });
  it('replays bit for bit, flipped too, and stays on the field', () => {
    for (const mirror of [false, true]) {
      for (const spotX of [22, 31]) {
        const c = cfg('cover1', { call: 'press' }, { formation: { mirror } });
        for (let seed = 1; seed <= 6; seed++) {
          const go = () => runPlay({ config: c, setup: { ...SETUP, seed, spotX, yardsToGoal: seed * 9 }, inputs: call('mesh') });
          const a = go();
          expect(go()).toEqual(a);
          for (const t of a.log.ticks) for (const d of t.disks) { expect(d.x).toBeGreaterThan(0); expect(d.x).toBeLessThan(c.sport.field.widthYds); }
        }
      }
    }
  });
});
