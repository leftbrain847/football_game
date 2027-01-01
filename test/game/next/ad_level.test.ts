/** How fast and how hard Smarter defense reads you, by difficulty (src/game/next/ad_level.ts, `DEFAULT_DIFFICULTY.reads`). */
import { describe, expect, it } from 'vitest';
import { adRead, DEFAULT_GAME_CONFIG, resolveConfig, type AdSnap, type DefenseCall, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { DEFAULT_DIFFICULTY, DIFFICULTY_AXES, readsOf, type DifficultyId } from '../../../src/game/difficulty';
import { NEXT_AD } from '../../../src/game/next/ad';
import { adAt, AS_BUILT, MOST_OFTEN, readAt, READS_AS_BUILT, sitsAfter, type ReadLevels } from '../../../src/game/next/ad_level';
import { AdMemory } from '../../../src/game/next/ad_plan';
import { drawer } from '../../../engine/src/math/rng';
import { newGame, nextPlay } from '../../../src/game/session';

const base = DEFAULT_GAME_CONFIG, ad = resolveConfig(base, NEXT_AD.layer).next.ad, IDS = DEFAULT_DIFFICULTY.levels.map((l) => l.id), at = { distance: 10 };
const film = (kind: AdSnap['kind'], n: number, to: AdSnap['to'] = null): AdSnap[] => Array.from({ length: n }, () => ({ band: 'long', kind, concept: kind, side: 0, to, yards: 4 }));
const both = (l: DifficultyId): ReadLevels => readsOf({ run: l, pass: l });

describe('how they read you, by level', () => {
  it('All-Pro is the defense as built, to the bit', () => {
    expect(both('allPro')).toEqual(READS_AS_BUILT);
    expect(adAt(ad, AS_BUILT)).toBe(ad);
    for (const f of [[], film('run', 3), film('short', 12), [...film('run', 6), ...film('deep', 6)]]) {
      const raw = adRead(f, at, base, ad.learn);
      expect(readAt(f, at, base, ad, READS_AS_BUILT)).toMatchObject({ read: raw, swap: raw.sure * ad.learn.maxSwap });
    }
  });

  it('each level sits on a habit no later than the one below, and answers harder', () => {
    for (const axis of DIFFICULTY_AXES) {
      const reads = IDS.map((l) => DEFAULT_DIFFICULTY.reads[axis][l]), after = reads.map((l) => sitsAfter(axis, l) ?? Infinity), f = film(axis === 'run' ? 'run' : 'short', 20);
      const got = IDS.map((l) => readAt(f, at, base, ad, both(l)));
      for (let i = 1; i < IDS.length; i++) {
        expect(after[i]).toBeLessThanOrEqual(after[i - 1]!);
        expect(got[i]!.read.keyBy).toBeGreaterThan(got[i - 1]!.read.keyBy);
        expect(got[i]!.swap).toBeGreaterThan(got[i - 1]!.swap);
      }
      expect(after[1]).toBeGreaterThan(after[2]!);
      expect(Math.min(...after)).toBeGreaterThan(1);
      // Barely, on Rookie: never enough for the line to say so.
      expect(after[0]).toBe(Infinity);
      // However hard, a man still needs time to see it: never under half of what All-Pro's hardest key leaves him.
      for (const l of reads) for (const m of Object.values(ad.learn.keys).flat()) if ((m.times ?? 1) < 1) expect(1 + (m.times! - 1) * l.hard, m.at).toBeGreaterThan(m.times! / 2);
      // However hard, never every time.
      for (const l of reads) for (const c of [adAt(ad, l).learn.maxSwap, adAt(ad, l).men.maxChance]) expect(c).toBeLessThanOrEqual(MOST_OFTEN);
    }
  });

  it('your runs are read at the running level and your passes at the passing one', () => {
    const split = readsOf({ run: 'rookie', pass: 'hallOfFame' }), other = readsOf({ run: 'hallOfFame', pass: 'rookie' });
    expect(readAt(film('run', 12), at, base, ad, split)).toEqual(readAt(film('run', 12), at, base, ad, both('rookie')));
    expect(readAt(film('short', 12), at, base, ad, split)).toEqual(readAt(film('short', 12), at, base, ad, both('hallOfFame')));
    expect(readAt(film('run', 12), at, base, ad, other)).toEqual(readAt(film('run', 12), at, base, ad, both('hallOfFame')));
    // Whatever the film and the levels, what is keyed on is never at the other one's level.
    for (const levels of [split, other]) for (let n = 0; n < 200; n++) {
      const f = Array.from({ length: n % 30 }, (_, i): AdSnap => film((['run', 'short', 'medium', 'deep', 'fake'] as const)[Math.imul(n + 1, i * i + 7) % 5]!, 1)[0]!), r = readAt(f, at, base, ad, levels);
      if (r.read.key !== null) expect(r.read.key === 'run').toBe(r.axis === 'run');
    }
  });

  it('raising either level never makes them miss a habit, or key on it less, whatever the mix', () => {
    const KINDS = ['run', 'short', 'medium', 'deep', 'fake'] as const, roll = drawer(77), seen = new Set<string>();
    for (let n = 0; n < 400; n++) {
      // A few plays, leaned on unevenly, some of them the same kind.
      const plays = Array.from({ length: 2 + Math.floor(roll() * 5) }, (_, i) => ({ kind: KINDS[Math.floor(roll() * 5)]!, concept: `p${i}`, w: roll() ** 2 }));
      const all = plays.reduce((a, p) => a + p.w, 0), f = Array.from({ length: Math.floor(roll() * 35) }, (): AdSnap => {
        let x = roll() * all; const p = plays.find((q) => (x -= q.w) <= 0) ?? plays[0]!;
        return { band: 'long', kind: p.kind, concept: p.concept, side: roll() < 0.7 ? 1 : -1, to: null, yards: 4 };
      });
      const built = adRead(f, at, base, ad.learn), by = (run: DifficultyId, pass: DifficultyId) => readAt(f, at, base, ad, readsOf({ run, pass }));
      for (const fixed of IDS) for (let i = 1; i < IDS.length; i++) for (const [lo, hi] of [[by(IDS[i - 1]!, fixed), by(IDS[i]!, fixed)], [by(fixed, IDS[i - 1]!), by(fixed, IDS[i]!)]] as const) {
        expect(hi.read.keyBy).toBeGreaterThanOrEqual(lo.read.keyBy - 1e-12);
        expect(hi.swap).toBeGreaterThanOrEqual(lo.swap - 1e-12);
        expect(Math.abs(hi.read.side)).toBeGreaterThanOrEqual(Math.abs(lo.read.side) - 1e-12);
        for (const r of [lo, hi]) if (r.read.key !== null) expect(r.read.key).toBe(built.key);
      }
      if (built.key) seen.add(built.key);
    }
    expect(seen.size).toBe(5);
  });

  it('never tells them the play: with your levels apart, any play from the same formation meets the same defense', () => {
    const levels = readsOf({ run: 'rookie', pass: 'hallOfFame' }), m = new AdMemory();
    (m as unknown as { film: AdSnap[] }).film = [...film('run', 5), ...film('short', 9, 'H')];
    for (let s = 1; s <= 25; s++) {
      const g = newGame(s, base), each = base.plays.entries.map((p) => {
        const up = (defense?: DefenseCall, last: readonly DeepPartial<LayeredConfig>[] = []) => nextPlay(g, base, null, null, [{ plays: { entries: [{ ...p, id: 'zz' }] } }, NEXT_AD.layer, ...last], false, defense ? { defense } : {});
        return m.lineUp(up(), (n) => n, base, up, undefined, levels);
      });
      for (const n of each) { expect(n.call).toEqual(each[0]!.call); expect(n.layers!.slice(2)).toEqual(each[0]!.layers!.slice(2)); }
    }
  });
});
