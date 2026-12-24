import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, coverageDefense, defenseLayer, fromJsonl, inputsFromLog, resolveConfig, runPlay, toJsonl, type Assignment, type CoverageType, type DeepPartial, type LayeredConfig, type PlayState, type ResolvedConfig, type Vec } from '../src';
import { planZones, shareOut, zoneCommand, type ZonePlan } from '../src/sim/next/cv_match';
import { feed, fullConfig, idle, play } from './helpers';

/** Zones that match (`next.cv`, sim/next/cv_match.ts). */
const ON: DeepPartial<LayeredConfig> = { next: { cv: { enabled: true } } };
const on = fullConfig(ON);
type R = { id: string; pos: Vec; vel: Vec };
const zone = (x: number, y: number, deep = false): Assignment => ({ type: 'zone', landmark: { x, y }, deep });

/** A live pass with these zone defenders on their landmarks, seeing these receivers now (everybody else is out of it). */
function frozen(cfg: ResolvedConfig, assignments: Record<string, Assignment>, men: R[], cv?: PlayState['defense']['cv']): PlayState {
  const s = idle(feed(play(cfg), [{ type: 'snap' }], cfg), 2, cfg);
  const at = new Map(men.map((r) => [r.id, r]));
  return {
    ...s,
    observed: [],
    defense: { assignments, look: null, ...(cv ? { cv } : {}) },
    disks: s.disks.map((d) => {
      const r = at.get(d.id), a = assignments[d.id];
      if (r) return { ...d, pos: r.pos, vel: r.vel };
      if (a?.type === 'zone') return { ...d, pos: a.landmark, vel: { x: 0, y: 0 } };
      return d.side === 'offense' && d.role !== 'QB' ? { ...d, pos: { x: 1, y: s.losY - 8 }, vel: { x: 0, y: 0 } } : d;
    }),
  };
}
const planOf = (s: PlayState, men: R[], cfg = on): ZonePlan => planZones(s, { timeMs: s.timeMs, offense: men, ball: s.ball }, s.defense.assignments!, { timeMs: s.timeMs, offense: men, ball: s.ball }, cfg)!;
/** Where he is steered: the point, seen from where he stands. */
const steer = (s: PlayState, id: string, cfg = on): Vec => {
  const c = coverageDefense.commands(s, cfg).commands[id]!;
  if (c.type !== 'seek') return { x: 0, y: 0 };
  const d = s.disks.find((x) => x.id === id)!;
  return { x: c.point.x - d.pos.x, y: c.point.y - d.pos.y };
};
const los = play(on).losY;

describe('sharing receivers out', () => {
  it('takes the cheapest way for the unit, not the cheapest pair first', () => {
    // The nearest pair (0, 0) would leave defender 1 with nobody he can reach.
    expect(shareOut([[1, 2], [2, 9]], 2, [20, 20], 5)).toEqual([1, 0]);
  });
  it('leaves a receiver out of reach, or one cheaper to leave than to take', () => {
    expect(shareOut([[6]], 1, [20], 5)).toEqual([null]);
    expect(shareOut([[4]], 1, [3], 5)).toEqual([null]);
    expect(shareOut([[4]], 1, [5], 5)).toEqual([0]);
    expect(shareOut([], 1, [5], 5)).toEqual([]);
  });
});

describe('underneath zones', () => {
  const two = { d4: zone(18, los + 6), d5: zone(34, los + 6) };
  const crosser = (x: number): R => ({ id: 'o1', pos: { x, y: los + 7 }, vel: { x: 7, y: 0 } });

  it('passes a crosser off to the next zone, and does not trade him back and forth in between', () => {
    const owner = (x: number, had?: string) => {
      const men = [crosser(x)];
      const p = planOf(frozen(on, two, men, had ? { has: { [had]: 'o1' }, carry: [], looks: [], jump: {}, lean: {} } : undefined), men);
      return p.has.get('d4') ? 'd4' : p.has.get('d5') ? 'd5' : null;
    };
    expect(owner(12, 'd4')).toBe('d4');
    expect(owner(32, 'd4')).toBe('d5');
    // Midway, whoever has him keeps him.
    expect(owner(26 - 7 * on.next.cv.match.leadS, 'd4')).toBe('d4');
    expect(owner(26 - 7 * on.next.cv.match.leadS, 'd5')).toBe('d5');
  });

  it('nobody guards grass: with no man he leaves his spot toward the nearest threat, but only so far', () => {
    const far: R[] = [{ id: 'o1', pos: { x: 47, y: los + 8 }, vel: { x: 0, y: 0 } }];
    const s = frozen(on, { d4: zone(22, los + 6) }, far);
    expect(planOf(s, far).has.get('d4')).toBeNull();
    const go = steer(s, 'd4');
    expect(go.x).toBeGreaterThan(1);
    expect(Math.hypot(go.x, go.y)).toBeLessThanOrEqual(on.next.cv.match.squeezeYds + 1e-9);
    // Off, he stands on his landmark.
    const off = fullConfig();
    expect(steer(frozen(off, { d4: zone(22, los + 6) }, far), 'd4', off)).toEqual({ x: 0, y: 0 });
  });

  it('runs with the vertical the deep zones have nobody for, past the depth he would pass him at', () => {
    const men: R[] = [
      { id: 'o1', pos: { x: 6, y: los + 11 }, vel: { x: 0, y: 8 } },
      { id: 'o2', pos: { x: 47, y: los + 11 }, vel: { x: 0, y: 8 } },
      { id: 'o3', pos: { x: 27, y: los + 13 }, vel: { x: 0, y: 8 } },
    ];
    const cover2 = { d4: zone(26, los + 6), d9: zone(14, los + 15, true), d10: zone(39, los + 15, true) };
    const s = frozen(on, cover2, men), p = planOf(s, men);
    expect([p.has.get('d9'), p.has.get('d10')]).toEqual(['o1', 'o2']);
    expect([...p.carry]).toEqual(['o3']);
    expect(p.has.get('d4')).toBe('o3');
    expect(steer(s, 'd4').y).toBeGreaterThan(on.defense.zone.carryYds);
    // With nobody deep at all he still goes with the one in his area.
    const alone = frozen(on, { d4: zone(26, los + 6) }, men);
    expect(planOf(alone, men).has.get('d4')).toBe('o3');
    // A man a person steers gets nobody, so his teammates cover for him.
    const steered = planZones(s, { timeMs: s.timeMs, offense: men, ball: s.ball }, s.defense.assignments!, { timeMs: s.timeMs, offense: men, ball: s.ball }, on, (id) => id === 'd9')!;
    expect(steered.has.has('d9')).toBe(false);
    expect([...steered.has.values()]).not.toContain(undefined);
    // With a third deep zone in the middle there is nothing to carry.
    expect(planOf(frozen(on, { ...cover2, d8: zone(27, los + 15, true) }, men), men).carry.size).toBe(0);
  });

  it('lets a vertical go once he is well past everybody underneath, but not with the throw up, nor with nobody deep', () => {
    const end = los + on.defense.zone.underneathDepthYds + on.defense.zone.carryYds + on.next.cv.match.carryToYds;
    const wide: R[] = [{ id: 'o1', pos: { x: 6, y: los + 14 }, vel: { x: 0, y: 8 } }, { id: 'o2', pos: { x: 47, y: los + 14 }, vel: { x: 0, y: 8 } }];
    const has = (y: number, two = true, up = false): string | null | undefined => {
      const men: R[] = [...wide, { id: 'o3', pos: { x: 27, y }, vel: { x: 0, y: 8 } }];
      const at: Record<string, Assignment> = { d4: zone(26, los + 6), ...(two ? { d9: zone(14, los + 15, true), d10: zone(39, los + 15, true) } : {}) };
      const s0 = frozen(on, at, men, { has: { d4: 'o3', d9: 'o1', d10: 'o2' }, carry: ['o3'], looks: [], jump: {}, lean: {} });
      const s: PlayState = up ? { ...s0, ball: { status: 'inFlight', from: { x: 27, y: los - 6 }, to: { x: 27, y: y + 10 }, targetId: 'o3', style: 'touch', lateral: null, launchMs: s0.timeMs - 200, arriveMs: s0.timeMs + 900 } } : s0;
      return planOf(s, men).has.get('d4');
    };
    expect(has(end - 1)).toBe('o3');
    expect(has(end + 1)).toBeNull();
    expect(has(end + 1, true, true)).toBe('o3');
    expect(has(end + 1, false)).toBe('o3');
  });

  it('comes down on a man in the flat only with no route coming in behind him', () => {
    const flat: R = { id: 'o1', pos: { x: 44, y: los + 1 }, vel: { x: 6, y: 0 } };
    const dig: R = { id: 'o2', pos: { x: 41, y: los + 10 }, vel: { x: 1, y: 0 } };
    const at = { d4: zone(45, los + 6) };
    expect(steer(frozen(on, at, [flat]), 'd4').y).toBeLessThan(0);
    const both = frozen(on, at, [flat, dig]);
    const plan = { ...planOf(both, [flat, dig]), has: new Map([['d4', 'o1']]) };
    const d = both.disks.find((x) => x.id === 'd4')!;
    const c = zoneCommand(d, at.d4 as Extract<Assignment, { type: 'zone' }>, plan, { timeMs: both.timeMs, offense: [flat, dig], ball: both.ball }, both, 8, on)!;
    expect(c.type === 'seek' && c.point.y).toBeGreaterThanOrEqual(d.pos.y);
  });
});

describe('deep zones', () => {
  it('do not back up past the end line', () => {
    const end = on.sport.field.lengthYds + 2 * on.sport.field.endZoneYds;
    const men: R[] = [{ id: 'o1', pos: { x: 30, y: end - 12 }, vel: { x: 0, y: 9 } }];
    const s = frozen(on, { d9: zone(33, end - 14, true) }, men);
    // Where his steering settles: his spot plus the pull toward it, the receiver's own run left out of it.
    const d = s.disks.find((x) => x.id === 'd9')!;
    expect(d.pos.y + steer(s, 'd9').y / on.defense.trackGainPerS).toBeLessThanOrEqual(end - on.next.cv.match.endLineYds + 1e-6);
  });

  it('stay on top of a deep crosser, who used to run past a safety standing on his landmark', () => {
    const crosser: R[] = [{ id: 'o1', pos: { x: 30, y: los + 14 }, vel: { x: 6, y: 6 } }];
    const at = { d9: zone(37, los + 15, true) };
    expect(steer(frozen(on, at, crosser), 'd9').y).toBeGreaterThan(3);
    const off = fullConfig();
    expect(steer(frozen(off, at, crosser), 'd9', off).y).toBeLessThanOrEqual(0.5);
  });

  it('a free one goes over the top of a vertical an underneath man is already running with', () => {
    const men: R[] = [
      { id: 'o1', pos: { x: 6, y: los + 12 }, vel: { x: 0, y: -1 } },
      { id: 'o2', pos: { x: 47, y: los + 12 }, vel: { x: 0, y: -1 } },
      { id: 'o3', pos: { x: 27, y: los + 18 }, vel: { x: 0, y: 8 } },
    ];
    const at = { d4: zone(26, los + 6), d9: zone(14, los + 15, true), d10: zone(39, los + 15, true) };
    const s = frozen(on, at, men, { has: { d4: 'o3' }, carry: ['o3'], looks: [], jump: {}, lean: {} });
    const p = planOf(s, men);
    // The linebacker keeps running with him...
    expect(p.has.get('d4')).toBe('o3');
    // ...and a safety gets on top of him instead of standing on his landmark.
    const over = ['d9', 'd10'].filter((id) => p.has.get(id) === 'o3');
    expect(over).toHaveLength(1);
    expect(steer(s, over[0]!).y).toBeGreaterThan(5);
  });

  it('a lone one shades toward the others without being pulled past them, however many there are', () => {
    const men: R[] = [8, 38, 42, 46, 50].map((x, i) => ({ id: `o${i + 1}`, pos: { x, y: los + 12 }, vel: { x: 0, y: 8 } }));
    const at = { d9: zone(12, los + 15, true) };
    const s = frozen(on, at, men), k = on.defense.trackGainPerS;
    expect(planOf(s, men).has.get('d9')).toBe('o1');
    const x = 12 + steer(s, 'd9').x / k;
    expect(x).toBeGreaterThan(8);
    expect(x).toBeLessThan(38);
  });
});

/** Every pass in the book against `coverages`, `seeds` times each. */
function batch(layer: DeepPartial<LayeredConfig>, coverages: CoverageType[], seeds: number, type: 'pass' | 'run' = 'pass') {
  const out: { events: string; yards: number }[] = [];
  for (const p of DEFAULT_GAME_CONFIG.plays.entries) {
    if (p.type !== type) continue;
    for (const coverage of coverages) for (let i = 1; i <= seeds; i++) {
      const config = resolveConfig(DEFAULT_GAME_CONFIG, layer, defenseLayer({ packageId: 'nickel', coverage, blitzers: 0 }));
      const inputs = [{ tick: 0, input: { type: 'callPlay' as const, playId: p.id } }, { tick: 1, input: { type: 'snap' as const } }];
      const r = runPlay({ config, setup: { seed: Math.imul(i, 2654435761) >>> 0, down: 1, distance: 10, yardsToGoal: 60 }, inputs, log: false });
      out.push({ events: JSON.stringify(r.state), yards: r.state.result!.yards });
    }
  }
  return out;
}

describe('in play', () => {
  it('off: nothing it is set to is read, and nothing is carried in the state', { timeout: 60_000 }, () => {
    const plain = batch({}, ['zone', 'cover3'], 2);
    const off = batch({ next: { cv: { enabled: false, match: { leadS: 5, squeezeYds: 30, reachYds: 99 } } } }, ['zone', 'cover3'], 2);
    expect(off.every((x, i) => x.events === plain[i]!.events)).toBe(true);
    expect(plain.some((p) => p.events.includes('"cv"'))).toBe(false);
  });
  it('leaves run plays exactly as they were', { timeout: 60_000 }, () => {
    const runs = (layer: DeepPartial<LayeredConfig>) => batch(layer, ['zone', 'cover3'], 1, 'run');
    const a = runs(ON), b = runs({});
    expect(a.every((x, i) => x.events === b[i]!.events)).toBe(true);
  });
  it('a logged snap replays bit for bit with it on', () => {
    const config = resolveConfig(DEFAULT_GAME_CONFIG, ON, defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 }));
    const first = runPlay({ config, setup: { seed: 5, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'mesh' } }, { tick: 1, input: { type: 'snap' } }] });
    const back = fromJsonl(toJsonl(first.log));
    const again = runPlay({ config: back.header.config, setup: back.header.setup, inputs: inputsFromLog(back) });
    expect(again.state).toEqual(first.state);
    expect(again.log.ticks).toEqual(first.log.ticks);
  });
  it('on: the same snap plays out the same every time, and differs from off', { timeout: 60_000 }, () => {
    const a = batch(ON, ['zone', 'quarters'], 2);
    expect(batch(ON, ['zone', 'quarters'], 2)).toEqual(a);
    expect(a).not.toEqual(batch({}, ['zone', 'quarters'], 2));
  });
  it('gives up less through the air in two deep', { timeout: 120_000 }, () => {
    const mean = (r: { yards: number }[]) => r.reduce((t, x) => t + x.yards, 0) / r.length;
    expect(mean(batch(ON, ['zone'], 25))).toBeLessThan(mean(batch({}, ['zone'], 25)) - 1);
  });
});
