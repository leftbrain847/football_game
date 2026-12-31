/**
 * The share of the starting book (./defense_base.ts) each staff begins with. A staff knows every situation's best fit
 * and at least a few defenses for each package; the rest of its book leans to its scheme (`Style.scheme`) and to the men
 * it has beside the league's (`packageFits`), with a seeded taste so two alike staffs still differ. So teams are
 * different from year one, and what they make of it is up to film.
 *
 * `giveStartingBooks` hands them out once a league: to a new one, or to a league part-way at its next offseason. A staff
 * keeps whatever it already holds. Pure and seeded; nothing calls it while `DefenseEvoConfig.enabled` is off.
 */
import type { GameConfig } from '../../../engine/src';
import { overall } from '../../franchise/player';
import { hashNormal } from '../../franchise/trade';
import type { FranchiseState, TeamId } from '../../franchise/types';
import { BASE_DEFENSES, DEFENSE_MOMENTS, playableDefenses, type BaseDefense } from './defense_base';
import { defenseBookOf, defenseEntriesOf, type DefenseBookEntry, type DefenseLore } from './defense_book';
import type { AdaptState } from './learn';
import { schemeOf } from './scheme';
import { DEFAULT_CALLER_CONFIG, type CallerConfig, type Style } from './staff';

export interface DefenseStartConfig {
  /** Defenses in a staff's first book. */
  size: number;
  /** At least this many for each package the game has. */
  perPackage: number;
  /** How much its scheme's odds on the coverage count (points per doubling of them). */
  scheme: number;
  /** How much its men count (points for each standard deviation they fit the package better than the league's teams). */
  men: number;
  /** The spread of its taste (points). */
  taste: number;
}

export const DEFAULT_DEFENSE_START: DefenseStartConfig = { size: 12, perPackage: 2, scheme: 1, men: 0.75, taste: 0.75 };

const ROLES = ['DL', 'LB', 'CB', 'S'] as const;

/**
 * How well each team's men fit each package beside the league's teams, in standard deviations: the men a package adds to
 * the ones every package has (the second and third linebackers for the 4-3, the third and fourth corners for the dime),
 * each beside the league's men at the same place in the line. That is what decides which defenses a team's men help
 * (measured: docs/decisions/base_defenses.md); no single speed, weight or skill told two defenses apart.
 */
export function packageFits(state: FranchiseState, teams: readonly TeamId[], base: GameConfig): (team: TeamId, packageId: string) => number {
  const packages = base.formation.defensePackages, out = new Map<string, number>(), standing = new Map<string, number[]>();
  const men = new Map(teams.map((t) => [t, (state.rosters[t]?.active ?? []).map((id) => state.players[id]!)]));
  // Every team's `k`th best man at a position, as standard deviations from the league's.
  const kth = (position: string, k: number): number[] => {
    const key = `${position}${k}`;
    let zs = standing.get(key);
    if (!zs) {
      const xs = teams.map((t) => men.get(t)!.filter((p) => p.position === position).map((p) => overall(p)).sort((x, y) => y - x)[k] ?? 0), mean = xs.reduce((x, y) => x + y, 0) / Math.max(1, xs.length), sd = Math.sqrt(xs.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, xs.length));
      standing.set(key, (zs = xs.map((x) => (sd > 0 ? (x - mean) / sd : 0))));
    }
    return zs;
  };
  for (const p of packages) {
    const added = ROLES.flatMap((r) => Array.from({ length: p.counts[r] - Math.min(...packages.map((x) => x.counts[r])) }, (_, i) => kth(r, Math.min(...packages.map((x) => x.counts[r])) + i)));
    teams.forEach((t, i) => out.set(`${t}|${p.id}`, added.length ? added.reduce((n, zs) => n + zs[i]!, 0) / added.length : 0));
  }
  return (t, id) => out.get(`${t}|${id}`) ?? 0;
}

/** One staff's first book, in the starting book's own order: `fits` is how its men fit a package (`packageFits`). */
export function firstBook(team: TeamId, style: Pick<Style, 'scheme' | 'schemeMix'>, fits: (packageId: string) => number, all: readonly BaseDefense[], seed: number, cfg: DefenseStartConfig = DEFAULT_DEFENSE_START, caller: CallerConfig = DEFAULT_CALLER_CONFIG): BaseDefense[] {
  const scheme = schemeOf(style, caller);
  const score = new Map(all.map((b) => [b, cfg.scheme * Math.log2(Math.max(0.1, scheme[b.design.call!.coverage] ?? 1)) + cfg.men * fits(b.design.packageId!) + cfg.taste * hashNormal(seed, 'startDefense', team, b.design.id)] as const));
  const ranked = [...all].sort((a, b) => score.get(b)! - score.get(a)! || (a.design.id < b.design.id ? -1 : 1)), book = new Set<BaseDefense>();
  // A defense for every situation there is one for, then a few for each package, then what suits it best.
  for (const m of DEFENSE_MOMENTS) { const b = ranked.find((x) => x.answers.when.includes(m)); if (b && !ranked.some((x) => book.has(x) && x.answers.when.includes(m))) book.add(b); }
  for (const pkg of new Set(all.map((b) => b.design.packageId))) for (const b of ranked.filter((x) => x.design.packageId === pkg).slice(0, cfg.perPackage)) book.add(b);
  for (const b of ranked) if (book.size < cfg.size) book.add(b);
  return all.filter((b) => book.has(b));
}

/**
 * Every staff's first defenses, added to whatever it holds, and the league's record of them. Given once
 * (`DefenseBook.started`); after that the same league comes back. `base` is the game the league plays from `year`.
 */
export function giveStartingBooks(a: AdaptState, state: FranchiseState, year: number, base: GameConfig, cfg: DefenseStartConfig = DEFAULT_DEFENSE_START, caller: CallerConfig = DEFAULT_CALLER_CONFIG): AdaptState {
  const b = defenseBookOf(a);
  if (b.started !== undefined) return a;
  const all = playableDefenses(base), teams = Object.keys(a.staffs).sort(), fits = packageFits(state, teams, base), staffs = { ...a.staffs }, held = new Map<string, number>();
  for (const t of teams) {
    const st = a.staffs[t]!, own = defenseEntriesOf(st), first = firstBook(t, st.style, (id) => fits(t, id), all, state.seed, cfg, caller).filter((x) => !own.some((e) => e.design.id === x.design.id));
    for (const x of first) held.set(x.design.id, (held.get(x.design.id) ?? 0) + 1);
    staffs[t] = { ...st, defenseBook: [...own, ...first.map((x): DefenseBookEntry => ({ design: x.design, since: year, origin: 'base', turns: true }))] };
  }
  const lore: Record<string, DefenseLore> = { ...b.lore };
  for (const x of all) { const n = held.get(x.design.id) ?? 0; if (n) lore[x.design.id] = { design: x.design, by: null, born: year, died: null, teams: n, peakTeams: n, snaps: 0, turns: true }; }
  return { ...a, staffs, defenses: { ...b, started: year, lore } };
}
