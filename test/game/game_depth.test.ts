/**
 * The pause menu's depth chart for this game only (src/game/game_depth.ts; docs/decisions/in_game_depth_chart.md):
 * strings per unit (1st, 2nd, 3rd, Development), a man started by hand, what saving would change, and the team's
 * chart written from it (src/franchise/chart/order.ts `withSlotOrders`, `mergeOrder`).
 */
import { describe, expect, it } from 'vitest';
import { ageOf, CHART_SLOTS, CHART_SLOT_IDS, matchLineups, mergeOrder, PACKAGES, teamChart, withSlotOrders, type ChartSlot, type PackageId, type TeamLineup } from '../../src/franchise';
import { depthChanges, depthLineup, GAME_CHART, isGameChart, savedOrders, unitSlots, withStart, withString, type Youth } from '../../src/game/game_depth';
import { smallFranchise } from '../league/fixtures';

const f = smallFranchise(11);
const team = f.league.teams[0]!.id;
const opening: TeamLineup = matchLineups(f, team, f.league.teams[1]!.id)![0];
const youth = (id: string): Youth | undefined => { const p = f.players[id]; return p ? { age: ageOf(p, f.clock.year), seasons: p.experience, potential: p.potential } : undefined; };
const ids = (l: TeamLineup, s: ChartSlot): string[] => l.slots[s].map((p) => p.id);
const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && [...a].sort().join() === [...b].sort().join();

describe('strings per unit', () => {
  it('1st string is the game\'s own lineup', () => {
    expect(depthLineup(opening, GAME_CHART)).toBe(opening);
    expect(isGameChart(withString(GAME_CHART, ['offense'], 'first'))).toBe(true);
  });

  it('2nd string: every starter of the unit sits (to the end of his lists), package by package; the other unit and special teams are untouched', () => {
    const d = depthLineup(opening, withString(GAME_CHART, ['offense'], 'second'));
    for (const [pkg, sub] of Object.entries(d.packages!) as [PackageId, TeamLineup][]) {
      const was = opening.packages![pkg]!;
      if (PACKAGES[pkg].side !== 'offense') { expect(sub.slots, pkg).toEqual(was.slots); continue; }
      const own = PACKAGES[pkg].slots, starters = new Set(own.map((s) => was.slots[s][0]?.id).filter(Boolean));
      for (const s of own) {
        const a = ids(was, s), b = ids(sub, s), benchers = a.filter((id) => !starters.has(id));
        expect(sameSet(a, b), `${pkg} ${s}`).toBe(true);
        expect(b.slice(0, benchers.length), `${pkg} ${s}`).toEqual(benchers);
      }
      // Its starters list is its slots' new heads.
      expect(sub.starters!.map((p) => p.id)).toEqual(own.map((s) => sub.slots[s][0]?.id).filter(Boolean));
    }
    // The whole chart's lists are its mirror packages' (the base offense's QB, the base defense's corners…).
    expect(ids(d, 'QB')).toEqual(ids(d.packages!.off_base!, 'QB'));
    for (const s of [...unitSlots('defense'), ...CHART_SLOT_IDS.filter((x) => CHART_SLOTS[x].side === 'special')]) expect(ids(d, s), s).toEqual(ids(opening, s));
    expect(d.slots.QB[0]!.id).not.toBe(opening.slots.QB[0]!.id);
  });

  it('3rd string sits the first two of each list; the whole team switches both units', () => {
    const d = depthLineup(opening, withString(GAME_CHART, ['offense', 'defense'], 'third'));
    for (const pkg of ['off_base', 'def_base'] as const) {
      const was = opening.packages![pkg]!, sub = d.packages![pkg]!, top2 = new Set(PACKAGES[pkg].slots.flatMap((s) => ids(was, s).slice(0, 2)));
      for (const s of PACKAGES[pkg].slots) {
        const rest = ids(was, s).filter((id) => !top2.has(id));
        expect(ids(sub, s).slice(0, rest.length), `${pkg} ${s}`).toEqual(rest);
      }
    }
  });

  it('Development: young men first, highest potential first; nothing changes without youth', () => {
    const dev = withString(GAME_CHART, ['offense', 'defense'], 'development');
    expect(depthLineup(opening, dev, null).slots).toEqual(opening.slots);
    const d = depthLineup(opening, dev, youth);
    let moved = 0;
    for (const s of [...unitSlots('offense'), ...unitSlots('defense')]) {
      const b = ids(d, s), young = b.filter((id) => { const y = youth(id)!; return y.age <= 24 || y.seasons <= 2; });
      expect(sameSet(b, ids(opening, s))).toBe(true);
      expect(b.slice(0, young.length), s).toEqual(young);
      const pots = young.map((id) => youth(id)!.potential);
      expect(pots, s).toEqual([...pots].sort((x, y) => y - x));
      if (b[0] !== ids(opening, s)[0]) moved++;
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
});

describe('Save to team: what changes, and the chart written', () => {
  it('lists each slot changed, in words', () => {
    const backup = opening.slots.QB[1]!, d = depthLineup(opening, withStart(GAME_CHART, 'QB', backup.id));
    const c = depthChanges(opening, d);
    expect(c).toHaveLength(1);
    expect(c[0]!.label).toBe('Quarterback');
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
