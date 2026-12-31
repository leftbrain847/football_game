/**
 * Each staff's share of the starting book (src/league/adapt/defense_start.ts): enough for every situation, its own,
 * the same every time, leaning to its scheme and its men; given once, whatever the league's age.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { overall } from '../../src/franchise/player';
import type { FranchiseState } from '../../src/franchise/types';
import { BASE_DEFENSES, DEFENSE_MOMENTS, playableDefenses } from '../../src/league/adapt/defense_base';
import { readDefenseBook } from '../../src/league/adapt/defense_book';
import { DEFAULT_DEFENSE_START, giveStartingBooks, packageFits, firstBook } from '../../src/league/adapt/defense_start';
import { newAdaptState } from '../../src/league/adapt/learn';
import { DEFAULT_LEAGUE_SIM_CONFIG, newWorld, type LeagueSimConfig } from '../../src/league';
import { DEFAULT_DEFENSE_EVO } from '../../src/league/adapt/defense_evo_config';
import { withStartingBooks } from '../../src/league/world';
import { SMALL, smallFranchise } from './fixtures';

const base = DEFAULT_GAME_CONFIG, state = smallFranchise(11), C = DEFAULT_DEFENSE_START, all = playableDefenses(base);
const given = giveStartingBooks(newAdaptState(state), state, 2030, base), books = Object.values(given.staffs).map((s) => s.defenseBook!.map((e) => e.design.id));
/** How many of `n` staffs start with each defense, for a staff whose men or scheme are like this. */
const often = (style: { scheme?: string }, fits: (packageId: string) => number): Record<string, number> => {
  const out: Record<string, number> = Object.fromEntries(all.map((b) => [b.design.id, 0]));
  for (let s = 0; s < 200; s++) for (const b of firstBook('t', style, fits, all, s)) out[b.design.id]!++;
  return out;
};
const total = (n: Record<string, number>, of: (b: (typeof all)[number]) => boolean): number => all.filter(of).reduce((a, b) => a + n[b.design.id]!, 0);

describe('a staff\'s first defenses', () => {
  it('cover every situation and package, and differ from staff to staff', () => {
    for (const ids of books) {
      const mine = BASE_DEFENSES.filter((b) => ids.includes(b.design.id));
      expect(mine).toHaveLength(C.size);
      for (const m of DEFENSE_MOMENTS) expect(mine.some((b) => b.answers.when.includes(m)), m).toBe(true);
      for (const p of base.formation.defensePackages) expect(mine.filter((b) => b.design.packageId === p.id).length).toBeGreaterThanOrEqual(C.perPackage);
    }
    expect(new Set(books.map((b) => b.join())).size).toBe(books.length);
  });

  it('are the same every time they are given', () => {
    expect(giveStartingBooks(newAdaptState(state), state, 2030, base)).toEqual(given);
    const turned = <T,>(o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).reverse()), fresh = newAdaptState(state);
    expect(giveStartingBooks({ ...fresh, staffs: turned(fresh.staffs) }, { ...state, players: turned(state.players), rosters: turned(state.rosters) }, 2030, base)).toEqual(given);
  });

  it('lean to its scheme and to the men it has', () => {
    const plain = often({}, () => 0), man = often({ scheme: 'man' }, () => 0), corners = often({}, (p) => (p === 'dime' ? 1.5 : p === 'base43' ? -1.5 : 0));
    const isMan = (b: (typeof all)[number]): boolean => ['man', 'cover1', 'hybrid'].includes(b.design.call!.coverage), isDime = (b: (typeof all)[number]): boolean => b.design.packageId === 'dime';
    expect(total(man, isMan)).toBeGreaterThan(total(plain, isMan) * 1.2);
    expect(total(corners, isDime)).toBeGreaterThan(total(plain, isDime) * 1.2);
  });

  it('go by the men each package adds: more corners in depth fit the dime, better linebackers the 4-3', () => {
    const team = state.league.teams[0]!.id, teams = state.league.teams.map((t) => t.id), was = packageFits(state, teams, base);
    const better = (position: string, from: number): FranchiseState => {
      const ids = state.rosters[team]!.active.filter((id) => state.players[id]!.position === position).sort((a, b) => overall(state.players[b]!) - overall(state.players[a]!)).slice(from);
      return { ...state, players: { ...state.players, ...Object.fromEntries(ids.map((id) => { const p = state.players[id]!; return [id, { ...p, ratings: Object.fromEntries(Object.entries(p.ratings).map(([k, v]) => [k, v + 15])) as unknown as typeof p.ratings }]; })) } };
    };
    const corners = packageFits(better('CB', 2), teams, base), backers = packageFits(better('LB', 1), teams, base);
    expect(corners(team, 'dime')).toBeGreaterThan(was(team, 'dime') + 0.5);
    expect(corners(team, 'base43')).toBe(was(team, 'base43'));
    expect(backers(team, 'base43')).toBeGreaterThan(was(team, 'base43') + 0.5);
    expect(backers(team, 'dime')).toBe(was(team, 'dime'));
  });
});

describe('giving them out', () => {
  it('happens once: the same league comes back after', () => {
    expect(given.defenses!.started).toBe(2030);
    expect(giveStartingBooks(given, state, 2031, base)).toBe(given);
  });

  it('works for a league part-way, keeps what its staffs hold, and lives through a save', () => {
    const fresh = newAdaptState(state), t = state.league.teams[0]!.id, mine = { design: { ...BASE_DEFENSES[0]!.design, id: 'def.1', name: 'Mine' }, since: 2029, origin: 'user' as const };
    const old = { ...fresh, defenses: { v: 1 as const, next: 2, lore: {} }, staffs: { ...fresh.staffs, [t]: { ...fresh.staffs[t]!, defenseBook: [mine] } } }, now = giveStartingBooks(old, state, 2036, base);
    expect(now.staffs[t]!.defenseBook![0]).toBe(mine);
    expect(now.staffs[t]!.defenseBook).toHaveLength(C.size + 1);
    expect(now.staffs[t]!.defenseBook!.slice(1).every((e) => e.origin === 'base' && e.since === 2036 && e.turns)).toBe(true);
    expect(now.defenses!.next).toBe(2);
    expect(readDefenseBook(JSON.parse(JSON.stringify(now.defenses)))).toEqual(now.defenses);
  });

  it('waits while the rules have none of the packages it was drawn for', () => {
    const none = { ...base, formation: { ...base.formation, defensePackages: [] } }, fresh = newAdaptState(state);
    expect(giveStartingBooks(fresh, state, 2030, none)).toBe(fresh);
  });

  it('adds to the record of one the league already has, and counts everyone who holds it', () => {
    const fresh = newAdaptState(state), t = state.league.teams[0]!.id, d = BASE_DEFENSES[0]!.design, copied = { design: d, since: 2028, origin: 'copied' as const };
    const old = { ...fresh, defenses: { v: 1 as const, next: 1, lore: { [d.id]: { design: d, by: null, born: 2027, died: null, teams: 1, peakTeams: 9, snaps: 500 } } }, staffs: { ...fresh.staffs, [t]: { ...fresh.staffs[t]!, defenseBook: [copied] } } }, now = giveStartingBooks(old, state, 2031, base);
    expect(now.defenses!.lore[d.id]).toMatchObject({ born: 2027, snaps: 500, peakTeams: 9, teams: Object.values(now.staffs).filter((s) => s.defenseBook!.some((e) => e.design.id === d.id)).length });
    expect(now.staffs[t]!.defenseBook!.filter((e) => e.design.id === d.id)).toEqual([copied]);
  });

  it('keeps a true count of who holds each one', () => {
    for (const [id, l] of Object.entries(given.defenses!.lore)) expect(l.teams, id).toBe(books.filter((b) => b.includes(id)).length);
  });
});

describe('with defenses that evolve on', () => {
  const on: LeagueSimConfig = { ...SMALL, game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, defenseEvo: { ...DEFAULT_DEFENSE_EVO, enabled: true } } };
  it('a season starts with every staff holding its own, new league or old, and off nothing is given', () => {
    const w = newWorld(state, { adaptive: true }), now = withStartingBooks(w, on);
    expect(Object.values(now.adapt!.staffs).every((s) => s.defenseBook!.length === C.size)).toBe(true);
    expect(withStartingBooks(now, on)).toBe(now);
    const later = { ...w, franchise: { ...w.franchise, clock: { ...w.franchise.clock, year: 2044 } } };
    expect(withStartingBooks(later, on).adapt!.defenses!.started).toBe(2044);
    expect(withStartingBooks(w, SMALL)).toBe(w);
  });
});
