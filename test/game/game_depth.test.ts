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

/** Each slot of each package of a unit with its head, for the strings' checks. */
const packagesOf = (l: TeamLineup, side: 'offense' | 'defense'): [PackageId, TeamLineup, ChartSlot[]][] =>
  (Object.entries(l.packages!) as [PackageId, TeamLineup][]).filter(([p]) => PACKAGES[p].side === side).map(([p, sub]) => [p, sub, PACKAGES[p].slots.filter((s) => sub.slots[s].length > 0)]);
/** Every man listed in a package's slots of this list. */
const listed = (l: TeamLineup, slots: readonly ChartSlot[]): Set<string> => new Set(slots.flatMap((s) => ids(l, s)));

describe('strings per unit', () => {
  it('1st string is the game\'s own lineup', () => {
    expect(depthLineup(opening, GAME_CHART)).toBe(opening);
    expect(isGameChart(withString(GAME_CHART, ['offense'], 'first'))).toBe(true);
  });

  for (const str of ['second', 'third', 'development'] as const) {
    it(`${str}: no man heads two slots of a package when the package lists enough men`, () => {
      const d = depthLineup(opening, withString(GAME_CHART, ['offense', 'defense'], str), youth);
      for (const side of ['offense', 'defense'] as const) {
        for (const [pkg, sub, slots] of packagesOf(d, side)) {
          const hs = slots.map((s) => sub.slots[s][0]!.id);
          if (listed(sub, slots).size >= slots.length * (str === 'third' ? 3 : str === 'second' ? 2 : 1)) expect(new Set(hs).size, `${pkg}: ${hs.join(' ')}`).toBe(hs.length);
          for (const s of slots) expect(sameSet(ids(sub, s), ids(opening.packages![pkg]!, s)), `${pkg} ${s}`).toBe(true);
        }
      }
    });
  }

  it('2nd string: none of a package\'s starters heads a slot there (they sit at the end of their lists); the other unit and special teams are untouched', () => {
    const d = depthLineup(opening, withString(GAME_CHART, ['offense'], 'second'));
    for (const [pkg, sub, slots] of packagesOf(d, 'offense')) {
      const was = opening.packages![pkg]!, starters = new Set(slots.map((s) => was.slots[s][0]!.id));
      const heads = new Set(slots.map((s) => sub.slots[s][0]!.id));
      for (const s of slots) {
        const b = ids(sub, s);
        // A starter heads a slot only when every backup it lists already heads another one (no backup free).
        if (b.some((id) => !starters.has(id) && !heads.has(id))) expect(starters.has(b[0]!), `${pkg} ${s}`).toBe(false);
        // The men who sit come after everyone else.
        const rest = b.slice(1), firstSitter = rest.findIndex((id) => starters.has(id));
        if (firstSitter >= 0) expect(rest.slice(firstSitter).every((id) => starters.has(id)), `${pkg} ${s}`).toBe(true);
      }
      expect(sub.starters!.map((p) => p.id)).toEqual(PACKAGES[pkg].slots.map((s) => sub.slots[s][0]?.id).filter(Boolean));
    }
    for (const [pkg, sub] of packagesOf(d, 'defense')) expect(sub.slots, pkg).toEqual(opening.packages![pkg]!.slots);
    expect(ids(d, 'QB')).toEqual(ids(d.packages!.off_base!, 'QB'));
    for (const s of CHART_SLOT_IDS.filter((x) => CHART_SLOTS[x].side === 'special')) expect(ids(d, s), s).toEqual(ids(opening, s));
    expect(d.slots.QB[0]!.id).toBe(opening.slots.QB[1]!.id);
  });

  it('3rd string: the 1st and 2nd strings\' men all sit; the whole team switches both units', () => {
    const two = depthLineup(opening, withString(GAME_CHART, ['offense', 'defense'], 'second'));
    const d = depthLineup(opening, withString(GAME_CHART, ['offense', 'defense'], 'third'));
    for (const side of ['offense', 'defense'] as const) {
      for (const [pkg, sub, slots] of packagesOf(d, side)) {
        const sat = new Set([...slots.map((s) => opening.packages![pkg]!.slots[s][0]!.id), ...slots.map((s) => two.packages![pkg]!.slots[s][0]!.id)]);
        const heads = new Set(slots.map((s) => sub.slots[s][0]!.id));
        for (const s of slots) if (ids(sub, s).some((id) => !sat.has(id) && !heads.has(id))) expect(sat.has(ids(sub, s)[0]!), `${pkg} ${s}`).toBe(false);
      }
    }
    expect(d.slots.QB[0]!.id).toBe(opening.slots.QB[2]!.id);
  });

  it('a string counts from the healthy: with the starting QB hurt, 2nd string starts the third QB', () => {
    const qb1 = opening.slots.QB[0]!.id, d = depthLineup(opening, withString(GAME_CHART, ['offense'], 'second'), null, undefined, new Set([qb1]));
    expect(d.slots.QB[0]!.id).toBe(opening.slots.QB[2]!.id);
    expect(ids(d, 'QB')).toContain(qb1);
  });

  it('Development: young men lead their slots (highest potential first where free); nothing changes without youth', () => {
    const dev = withString(GAME_CHART, ['offense', 'defense'], 'development');
    expect(depthLineup(opening, dev, null).slots).toEqual(opening.slots);
    const d = depthLineup(opening, dev, youth);
    const young = (id: string): boolean => { const y = youth(id)!; return y.age <= 24 || y.seasons <= 2; };
    let moved = 0;
    for (const s of [...unitSlots('offense'), ...unitSlots('defense')]) {
      const b = ids(d, s), a = ids(opening, s);
      expect(sameSet(b, a)).toBe(true);
      const ys = b.slice(1).filter(young), pots = ys.map((id) => youth(id)!.potential);
      expect(pots, s).toEqual([...pots].sort((x, y) => y - x));
      if (b[0] !== a[0]) moved++;
    }
    expect(moved).toBeGreaterThan(0);
  });
});

describe('a man started by hand', () => {
  it('goes to the head of that slot in the chart and every package with it; a string for his unit clears it', () => {
    const backup = opening.slots.QB[1]!;
    const d0 = withStart(GAME_CHART, 'QB', backup.id), d = depthLineup(opening, d0);
    expect(d.slots.QB[0]!.id).toBe(backup.id);
    for (const [pkg, sub] of Object.entries(d.packages!) as [PackageId, TeamLineup][]) if (sub.slots.QB.some((p) => p.id === backup.id)) expect(sub.slots.QB[0]!.id, pkg).toBe(backup.id);
    expect(withString(d0, ['offense'], 'first').starts).toEqual([]);
    expect(withString(d0, ['defense'], 'second').starts).toEqual(d0.starts);
  });

  it('started where he already heads another slot of the package: the two swap, nobody heads two slots', () => {
    // A man who starts at one slot of the base offense and is listed behind the starter at another.
    const base = opening.packages!.off_base!, slots = PACKAGES.off_base.slots;
    const pick = slots.flatMap((a) => slots.filter((b) => b !== a).map((b) => ({ a, b, man: base.slots[a][0], put: base.slots[b][0] })))
      .find((x) => x.man && x.put && base.slots[x.b].slice(1).some((p) => p.id === x.man!.id))!;
    expect(pick).toBeTruthy();
    const d = depthLineup(opening, withStart(GAME_CHART, pick.b, pick.man!.id)).packages!.off_base!;
    expect(d.slots[pick.b][0]!.id).toBe(pick.man!.id);
    expect(d.slots[pick.a][0]!.id).not.toBe(pick.man!.id);
    if (base.slots[pick.a].some((p) => p.id === pick.put!.id)) expect(d.slots[pick.a][0]!.id).toBe(pick.put!.id);
    const hs = slots.filter((s) => d.slots[s].length).map((s) => d.slots[s][0]!.id);
    expect(new Set(hs).size).toBe(new Set(slots.filter((s) => base.slots[s].length).map((s) => base.slots[s][0]!.id)).size);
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
