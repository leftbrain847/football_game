/**
 * The pause menu's depth chart for this game only (src/game/game_depth.ts; docs/decisions/in_game_depth_chart.md):
 * strings per unit (1st, 2nd, 3rd, Development), a man started by hand, what saving would change, and the team's
 * chart written from it (src/franchise/chart/order.ts `withSlotOrders`, `mergeOrder`).
 */
import { describe, expect, it } from 'vitest';
import { ageOf, CHART_SLOTS, CHART_SLOT_IDS, matchLineups, mergeOrder, PACKAGES, teamChart, withSlotOrders, type ChartSlot, type PackageId, type TeamLineup } from '../../src/franchise';
import { depthChanges, depthLineup, GAME_CHART, InGameDepth, isGameChart, savedOrders, unitSlots, withStart, withString, type Youth } from '../../src/game/game_depth';
import { smallFranchise } from '../league/fixtures';

const f = smallFranchise(11);
const team = f.league.teams[0]!.id;
const opening: TeamLineup = matchLineups(f, team, f.league.teams[1]!.id)![0];
const youth = (id: string): Youth | undefined => { const p = f.players[id]; return p ? { age: ageOf(p, f.clock.year), seasons: p.experience, potential: p.potential } : undefined; };
const ids = (l: TeamLineup, s: ChartSlot): string[] => l.slots[s].map((p) => p.id);
const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * A built lineup with depth enough for three strings, so the strings' checks never depend on the generated roster:
 * the base offense and base defense, each slot listing its own three men (one per string, `men[k][i]`) with another
 * slot's man of the same string listed before its own 2nd and 3rd (so a man is listed at two slots and the heads must be
 * chosen, not read off). The 3rd string's men are young with potential rising by slot; the rest are old.
 */
const BUILT_PKGS = ['off_base', 'def_base'] as const;
function built(): { l: TeamLineup; men: Record<'off_base' | 'def_base', string[][]>; youth: (id: string) => Youth | undefined } {
  const pool = opening.pool;
  const empty = (): TeamLineup['slots'] => Object.fromEntries(CHART_SLOT_IDS.map((s) => [s, []])) as unknown as TeamLineup['slots'];
  const top = empty(), packages: TeamLineup['packages'] = {}, men = {} as Record<'off_base' | 'def_base', string[][]>;
  const young = new Map<string, number>();
  for (const pkg of BUILT_PKGS) {
    const slots = PACKAGES[pkg].slots, n = slots.length, at = (k: number, i: number) => pool[k * n + i]!;
    expect(pool.length).toBeGreaterThanOrEqual(3 * n);
    men[pkg] = [0, 1, 2].map((k) => slots.map((_, i) => at(k, i).id));
    const sl = empty();
    slots.forEach((s, i) => {
      const j = (i + 1) % n;
      sl[s] = [at(0, i), at(1, j), at(1, i), at(2, j), at(2, i)];
      young.set(at(2, i).id, 50 + i);
    });
    packages[pkg] = { teamId: opening.teamId, slots: sl, pool: [...pool], starters: slots.map((s) => sl[s][0]!) };
    for (const s of slots) top[s] = sl[s];
  }
  const youth = (id: string): Youth => (young.has(id) ? { age: 22, seasons: 1, potential: young.get(id)! } : { age: 30, seasons: 8, potential: 40 });
  return { l: { teamId: opening.teamId, slots: top, pool: [...pool], packages }, men, youth };
}

describe('strings per unit', () => {
  it('1st string is the game\'s own lineup', () => {
    expect(depthLineup(opening, GAME_CHART)).toBe(opening);
    expect(isGameChart(withString(GAME_CHART, ['offense'], 'first'))).toBe(true);
  });

  for (const [str, k] of [['second', 1], ['third', 2]] as const) {
    it(`${str} string: the slots are headed by that string's men, no man heads two slots, the earlier strings sit at the ends`, () => {
      const { l, men } = built();
      const d = depthLineup(l, withString(GAME_CHART, ['offense', 'defense'], str));
      for (const pkg of BUILT_PKGS) {
        const sub = d.packages![pkg]!, slots = PACKAGES[pkg].slots, earlier = new Set(men[pkg].slice(0, k).flat());
        // The heads are that string's men, each once (every slot lists two of them, so which goes where is chosen).
        const hs = slots.map((s) => sub.slots[s][0]!.id);
        expect(new Set(hs).size, pkg).toBe(hs.length);
        expect(sameSet(hs, men[pkg][k]!), pkg).toBe(true);
        for (const s of slots) {
          const b = ids(sub, s), firstSitter = b.findIndex((id) => earlier.has(id));
          expect(firstSitter, `${pkg} ${s}`).toBeGreaterThan(0);
          expect(b.slice(firstSitter).every((id) => earlier.has(id)), `${pkg} ${s}`).toBe(true);
          expect(sameSet(b, ids(l.packages![pkg]!, s)), `${pkg} ${s}`).toBe(true);
        }
        expect(sub.starters!.map((p) => p.id)).toEqual(hs);
      }
      // The whole chart's lists are the base packages'.
      expect(ids(d, 'QB')).toEqual(ids(d.packages!.off_base!, 'QB'));
    });
  }

  it('Development: every slot is headed by one of its young men, a different one each, highest potential first behind him', () => {
    const { l, men, youth: y } = built();
    const d = depthLineup(l, withString(GAME_CHART, ['offense', 'defense'], 'development'), y);
    for (const pkg of BUILT_PKGS) {
      const sub = d.packages![pkg]!, slots = PACKAGES[pkg].slots, hs = slots.map((s) => sub.slots[s][0]!.id);
      for (const s of slots) {
        const listedYoung = ids(l.packages![pkg]!, s).filter((id) => y(id)!.age <= 24);
        expect(listedYoung.length, `${pkg} ${s}`).toBeGreaterThan(0);
        expect(listedYoung, `${pkg} ${s}`).toContain(sub.slots[s][0]!.id);
      }
      expect(new Set(hs).size, pkg).toBe(hs.length);
      expect(sameSet(hs, men[pkg][2]!)).toBe(true);
    }
    expect(depthLineup(l, withString(GAME_CHART, ['offense', 'defense'], 'development'), null).slots).toEqual(l.slots);
  });

  it('heads are a matching, not first come first served: a later slot can move an earlier one to its other man', () => {
    const p = opening.pool, sl = Object.fromEntries(CHART_SLOT_IDS.map((s) => [s, []])) as unknown as TeamLineup['slots'];
    // QB lists s1, x, y; RB lists s2, x: on 2nd string the QB takes y so the RB can have x.
    sl.QB = [p[0]!, p[2]!, p[3]!];
    sl.RB = [p[1]!, p[2]!];
    const l: TeamLineup = { teamId: opening.teamId, slots: sl, pool: [...p], packages: { off_base: { teamId: opening.teamId, slots: sl, pool: [...p], starters: [p[0]!, p[1]!] } } };
    const d = depthLineup(l, withString(GAME_CHART, ['offense'], 'second')).packages!.off_base!;
    expect(d.slots.QB[0]!.id).toBe(p[3]!.id);
    expect(d.slots.RB[0]!.id).toBe(p[2]!.id);
  });

  it('on the generated roster: every list keeps its men, the other unit and special teams are untouched, 2nd and 3rd start the QB list\'s 2nd and 3rd', () => {
    expect(opening.slots.QB.length).toBeGreaterThanOrEqual(3);
    const d = depthLineup(opening, withString(GAME_CHART, ['offense'], 'second'));
    for (const [pkg, sub] of Object.entries(d.packages!) as [PackageId, TeamLineup][]) {
      if (PACKAGES[pkg].side !== 'offense') { expect(sub.slots, pkg).toEqual(opening.packages![pkg]!.slots); continue; }
      for (const s of PACKAGES[pkg].slots) expect(sameSet(ids(sub, s), ids(opening.packages![pkg]!, s)), `${pkg} ${s}`).toBe(true);
      expect(sub.starters!.map((p) => p.id)).toEqual(PACKAGES[pkg].slots.map((s) => sub.slots[s][0]?.id).filter(Boolean));
    }
    for (const s of CHART_SLOT_IDS.filter((x) => CHART_SLOTS[x].side === 'special')) expect(ids(d, s), s).toEqual(ids(opening, s));
    expect(d.slots.QB[0]!.id).toBe(opening.slots.QB[1]!.id);
    expect(depthLineup(opening, withString(GAME_CHART, ['offense', 'defense'], 'third')).slots.QB[0]!.id).toBe(opening.slots.QB[2]!.id);
  });

  it('a string counts from the healthy: with the starting QB hurt, 2nd string starts the third QB', () => {
    const qb1 = opening.slots.QB[0]!.id, d = depthLineup(opening, withString(GAME_CHART, ['offense'], 'second'), null, undefined, new Set([qb1]));
    expect(d.slots.QB[0]!.id).toBe(opening.slots.QB[2]!.id);
    expect(ids(d, 'QB')).toContain(qb1);
  });
});

describe('a man started by hand', () => {
  it('goes to the head of that slot in the chart and every package with it; a string for his unit clears it', () => {
    const backup = opening.slots.QB[1]!;
    const d0 = withStart(GAME_CHART, 'QB', backup.id), d = depthLineup(opening, d0);
    expect(d.slots.QB[0]!.id).toBe(backup.id);
    const withHim = (Object.entries(d.packages!) as [PackageId, TeamLineup][]).filter(([, sub]) => sub.slots.QB.some((p) => p.id === backup.id));
    expect(withHim.length).toBeGreaterThan(1);
    for (const [pkg, sub] of withHim) expect(sub.slots.QB[0]!.id, pkg).toBe(backup.id);
    expect(withString(d0, ['offense'], 'first').starts).toEqual([]);
    expect(withString(d0, ['defense'], 'second').starts).toEqual(d0.starts);
  });

  it('started where he already heads another slot of the package: that slot goes to the man he put out if it lists him, else to the next man down', () => {
    const p = opening.pool, [a, b, c] = [p[0]!, p[1]!, p[2]!];
    const lineup = (qb: typeof a[], rb: typeof a[]): TeamLineup => {
      const sl = Object.fromEntries(CHART_SLOT_IDS.map((s) => [s, []])) as unknown as TeamLineup['slots'];
      sl.QB = qb;
      sl.RB = rb;
      return { teamId: opening.teamId, slots: sl, pool: [...p], packages: { off_base: { teamId: opening.teamId, slots: sl, pool: [...p], starters: [qb[0]!, rb[0]!] } } };
    };
    // RB lists the man put out (a): the two swap.
    const swap = depthLineup(lineup([a, b], [b, a]), withStart(GAME_CHART, 'QB', b.id)).packages!.off_base!;
    expect([ids(swap, 'QB'), ids(swap, 'RB')]).toEqual([[b.id, a.id], [a.id, b.id]]);
    // RB doesn't list him: its next man down (c) heads it, b second.
    const down = depthLineup(lineup([a, b], [b, c]), withStart(GAME_CHART, 'QB', b.id)).packages!.off_base!;
    expect([ids(down, 'QB'), ids(down, 'RB')]).toEqual([[b.id, a.id], [c.id, b.id]]);
  });
});

describe('InGameDepth: when the chart goes into the game', () => {
  it('after a change, again after someone is hurt, never otherwise', () => {
    const g = new InGameDepth(opening, () => null);
    expect(g.take()).toBeNull();
    g.set(withString(GAME_CHART, ['offense'], 'second'));
    const first = g.take();
    expect(first!.slots.QB[0]!.id).toBe(opening.slots.QB[1]!.id);
    expect(g.take()).toBeNull();
    const hurt = new Set([opening.slots.QB[1]!.id]);
    expect(g.take(hurt)!.slots.QB[0]!.id).toBe(opening.slots.QB[2]!.id);
    expect(g.take(hurt)).toBeNull();
    g.rebase(first!);
    expect(g.depth).toBe(GAME_CHART);
  });
});

describe('Save to team: what changes, and the chart written', () => {
  it('lists each slot changed, in words', () => {
    const backup = opening.slots.QB[1]!, d = depthLineup(opening, withStart(GAME_CHART, 'QB', backup.id));
    const c = depthChanges(opening, d);
    // Every package that lists him at QB changes, each under its own heading.
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((x) => x.label === 'Quarterback')).toBe(true);
    expect(new Set(c.map((x) => x.group)).size).toBe(c.length);
    expect(c.length).toBe(savedOrders(opening, d).length);
    expect(c[0]!.text).toMatch(/starts \(was /);
    expect(depthChanges(opening, opening)).toEqual([]);
  });

  it('writes the game\'s order into the team\'s chart, package by package; unchanged slots stay', () => {
    const now = depthLineup(opening, withString(GAME_CHART, ['defense'], 'second'));
    const orders = savedOrders(opening, now);
    expect(orders.length).toBeGreaterThan(0);
    expect(orders.every((o) => CHART_SLOTS[o.slot].side === 'defense')).toBe(true);
    const next = withSlotOrders(f, team, orders), before = teamChart(f, team), after = teamChart(next, team);
    for (const o of orders) expect(after.packages[o.pkg!][o.slot], `${o.pkg} ${o.slot}`).toEqual(mergeOrder(before.packages[o.pkg!][o.slot] ?? [], o.ids));
    expect(after.packages.off_base).toEqual(before.packages.off_base);
    // The chart read back as a lineup is this game's.
    const again = matchLineups(next, team, f.league.teams[1]!.id)![0];
    for (const s of unitSlots('defense')) expect(ids(again, s), s).toEqual(ids(now, s));
  });

  it('mergeOrder keeps men the game doesn\'t list (the hurt) in their places and drops men the chart doesn\'t list', () => {
    expect(mergeOrder(['a', 'h', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'h', 'a', 'b']);
    expect(mergeOrder(['a', 'b'], ['x', 'b', 'a'])).toEqual(['b', 'a']);
  });
});
