/**
 * Franchise rosters into the engine. A team's depth chart becomes a `TeamLineup` (players in slot order, their
 * ratings already mapped onto the engine scale); `personnelFor` puts a lineup on the engine's formation spots for
 * one play (who is `o3`, who is `d7`), and `withPersonnel` writes their ratings into the play's setup.
 *
 * Offense: QB, the receivers by the playbook's slot letters (X, Z, Y, H, RB: `slotsOf`), the line left to right
 * (LT, LG, C, RG, RT). Defense: linemen left to right (LE, LDT, RDT, RE), linebackers, corners in the order they
 * cover (CB1, CB2, NB), safeties (FS, SS). A slot whose players are used up takes the next healthy player who
 * plays that engine role (`BRIDGE.fallback`).
 *
 * Ratings come from the fit model at the slot (src/franchise/fit): a receiver moved to running back plays the RB
 * spot with his at-RB ratings. A packaged lineup (`packagedLineupOf`) carries one lineup per personnel package
 * (src/franchise/chart); `lineupFor` picks the one a play's situation calls for, and its starters fill spots
 * the playbook's letters don't name before anyone else does.
 */
import { createPlay, RATING_KEYS, returnSpots, slotsOf, type Body, type DiskRole, type Kicker, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type Tendencies } from '../../engine/src';
import { CHART_SLOT_IDS, CHART_SLOTS, MIRROR_ORDER, PACKAGE_IDS, PACKAGES, packageFor, slotFit, teamChart, type ChartSlot, type PackageId, type PackageSituation } from './chart';
import { POSITION_SPECS, type Position } from './positions';
import { baselineOf, clampRating, DEFAULT_RATING_MAP, overallOf, toEngineRatings, type RatingMapConfig } from './ratings';
import type { FranchiseState, Player, PlayerId, TeamId } from './types';

/** One player as a play needs him: who he is and his engine ratings. */
export interface LineupPlayer {
  id: PlayerId;
  firstName: string;
  lastName: string;
  jersey: number;
  position: Position;
  /** Ratings on the engine's scale, at the slot he fills (his fit there); at his own position in `pool`. */
  ratings: Ratings;
  /** Overall at that slot. */
  overall: number;
  /** His body: size and weight count in blocks and tackles (the engine's `body`). */
  body?: Body;
  /** His own record of his AI decisions (the engine's `Tendencies`: what has worked for him), when the host keeps one. */
  tendencies?: Tendencies;
}

export interface TeamLineup {
  teamId: TeamId;
  /** Per depth chart slot, healthy players in order. */
  slots: Record<ChartSlot, LineupPlayer[]>;
  /** Every healthy active player (fallbacks come from here, best overall first). */
  pool: LineupPlayer[];
  /** A package's healthy starters: they take spots no slot names before the fallbacks do. */
  starters?: LineupPlayer[];
  /** One lineup per personnel package (`lineupFor` picks). */
  packages?: Partial<Record<PackageId, TeamLineup>>;
}

export interface BridgeConfig {
  /** Slots per engine role, in the order that role's spots are filled (spots sorted as described above). */
  offense: { QB: ChartSlot[]; OL: ChartSlot[] };
  /** Linemen and linebackers by how many are on the field (left to right); corners and safeties in cover order. */
  dl: Record<number, ChartSlot[]>;
  lb: Record<number, ChartSlot[]>;
  cb: ChartSlot[];
  s: ChartSlot[];
  /** Receivers by playbook letter: the first and second of a letter (two backs, two tight ends) and extra H's. */
  receivers: Record<'X' | 'Z' | 'Y' | 'H' | 'RB', ChartSlot[]>;
  /** OL with more or fewer than five: slots from the middle out. */
  olByCount: Record<number, ChartSlot[]>;
  /** When a slot runs dry, players of these positions can play the engine role. */
  fallback: Record<Exclude<DiskRole, 'DEF'>, Position[]>;
}

export const BRIDGE: BridgeConfig = {
  offense: { QB: ['QB'], OL: ['LT', 'LG', 'C', 'RG', 'RT'] },
  dl: { 1: ['LDT'], 2: ['LE', 'RE'], 3: ['LE', 'LDT', 'RE'], 4: ['LE', 'LDT', 'RDT', 'RE'] },
  lb: { 1: ['MLB'], 2: ['WLB', 'MLB'], 3: ['WLB', 'MLB', 'SLB'] },
  cb: ['CB1', 'CB2', 'NB', 'DB'],
  s: ['FS', 'SS'],
  receivers: { X: ['X'], Z: ['Z'], Y: ['Y', 'Y2'], H: ['H'], RB: ['RB', 'RB2'] },
  olByCount: { 1: ['C'], 2: ['LG', 'RG'], 3: ['LG', 'C', 'RG'], 4: ['LT', 'LG', 'RG', 'RT'], 5: ['LT', 'LG', 'C', 'RG', 'RT'] },
  fallback: {
    QB: ['QB'], RB: ['RB', 'WR'], WR: ['WR', 'RB', 'TE'], TE: ['TE', 'WR', 'OT'], OL: ['OG', 'OT', 'C', 'DT'],
    DL: ['DE', 'DT', 'LB'], LB: ['LB', 'S', 'DE'], CB: ['CB', 'S'], S: ['S', 'CB'],
  },
};

const healthy = (p: Player): boolean => !p.injury || p.injury.weeksOut <= 0;

/**
 * A team's depth chart, resolved into players with engine ratings at their slots (injured players left out).
 * With a package: that package's chart and starters. Without: every slot from the first package that has it.
 */
export function lineupOf(state: FranchiseState, teamId: TeamId, map: RatingMapConfig = DEFAULT_RATING_MAP, pkg: PackageId | null = null, cache = new Map<string, LineupPlayer>()): TeamLineup {
  const roster = state.rosters[teamId];
  if (!roster || !state.depthCharts[teamId]) throw new Error(`no team ${teamId}`);
  const chart = teamChart(state, teamId);
  const of = (id: PlayerId, slot: ChartSlot | null): LineupPlayer | null => {
    const p = state.players[id];
    if (!p || !healthy(p)) return null;
    const key = `${id}|${slot ?? ''}`;
    if (!cache.has(key)) {
      const f = slot ? slotFit(state, id, slot, undefined, map) : null;
      cache.set(key, { id, firstName: p.firstName, lastName: p.lastName, jersey: p.jersey, position: p.position,
        ratings: f ? f.engine : toEngineRatings(p.position, p.ratings, map), overall: f ? f.overall : overallOf(p.position, p.ratings),
        body: { heightIn: p.heightIn, weightLb: p.weightLb } });
    }
    return cache.get(key)!;
  };
  const order: readonly PackageId[] = pkg ? [pkg] : [...MIRROR_ORDER, ...PACKAGE_IDS];
  const slots = {} as TeamLineup['slots'];
  for (const s of CHART_SLOT_IDS) {
    const from = order.find((p) => (PACKAGES[p].slots as readonly ChartSlot[]).includes(s));
    slots[s] = (from ? chart.packages[from][s] ?? [] : []).map((id) => of(id, s)).filter((x): x is LineupPlayer => x !== null);
  }
  const pool = roster.active.map((id) => of(id, null)).filter((x): x is LineupPlayer => x !== null).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
  const starters = pkg ? PACKAGES[pkg].slots.map((s) => slots[s][0]).filter((x): x is LineupPlayer => !!x) : undefined;
  return { teamId, slots, pool, ...(starters ? { starters } : {}) };
}

/** A team's lineup with one lineup per offense and defense package, for `lineupFor`. */
export function packagedLineupOf(state: FranchiseState, teamId: TeamId, map: RatingMapConfig = DEFAULT_RATING_MAP): TeamLineup {
  // One player at one slot is the same in every package: work out each fit once (`cache`, shared by the packages).
  const packages: Partial<Record<PackageId, TeamLineup>> = {}, cache = new Map<string, LineupPlayer>();
  for (const p of PACKAGE_IDS) if (PACKAGES[p].side !== 'special') packages[p] = lineupOf(state, teamId, map, p, cache);
  return { ...lineupOf(state, teamId, map, null, cache), packages };
}

/** The lineup a side sends out in this situation (its package's, or the whole chart when it has none). */
export function lineupFor(l: TeamLineup, side: 'offense' | 'defense', sit: PackageSituation, enginePackageId: string | null): TeamLineup {
  return l.packages?.[packageFor(side, sit, enginePackageId)] ?? l;
}

/**
 * The lineup without these players (hurt in this game, resting a snap): gone from every slot, the pool and each
 * package, and each package's starters taken again from the slots' new heads, so the next man up plays.
 */
export function withoutPlayers(l: TeamLineup, out: ReadonlySet<PlayerId>, pkg: PackageId | null = null): TeamLineup {
  if (!out.size) return l;
  const slots = {} as TeamLineup['slots'];
  for (const s of CHART_SLOT_IDS) slots[s] = l.slots[s].filter((p) => !out.has(p.id));
  const starters = !l.starters ? undefined : pkg ? PACKAGES[pkg].slots.map((s) => slots[s][0]).filter((x): x is LineupPlayer => !!x) : l.starters.filter((p) => !out.has(p.id));
  let packages: TeamLineup['packages'];
  if (l.packages) {
    packages = {};
    for (const [id, sub] of Object.entries(l.packages) as [PackageId, TeamLineup][]) packages[id] = withoutPlayers(sub, out, id);
  }
  return { teamId: l.teamId, slots, pool: l.pool.filter((p) => !out.has(p.id)), ...(starters ? { starters } : {}), ...(packages ? { packages } : {}) };
}

/**
 * The lineup with substitutes in (a rotation): each starter's place in every slot and package goes to his sub (who
 * leaves any later place he had), and the starter is out of the pool for the snap.
 */
export function withSubstitutes(l: TeamLineup, subs: ReadonlyMap<PlayerId, LineupPlayer>): TeamLineup {
  if (!subs.size) return l;
  const swap = (list: readonly LineupPlayer[]): LineupPlayer[] => {
    const out: LineupPlayer[] = [];
    for (const p of list) { const q = subs.get(p.id) ?? p; if (!out.some((x) => x.id === q.id)) out.push(q); }
    return out;
  };
  const slots = {} as TeamLineup['slots'];
  for (const s of CHART_SLOT_IDS) slots[s] = swap(l.slots[s]);
  let packages: TeamLineup['packages'];
  if (l.packages) {
    packages = {};
    for (const [id, sub] of Object.entries(l.packages) as [PackageId, TeamLineup][]) packages[id] = withSubstitutes(sub, subs);
  }
  return { teamId: l.teamId, slots, pool: l.pool.filter((p) => !subs.has(p.id)), ...(l.starters ? { starters: swap(l.starters) } : {}), ...(packages ? { packages } : {}) };
}

/**
 * The lineup with each player's own decision record on him (`LineupPlayer.tendencies`, by player id), every slot,
 * package and the pool alike (one player is one object throughout). Players without a record are left as they are.
 */
export function withTendencies(l: TeamLineup, records: Readonly<Record<PlayerId, Tendencies>>, memo = new Map<LineupPlayer, LineupPlayer>()): TeamLineup {
  const one = (p: LineupPlayer): LineupPlayer => {
    let q = memo.get(p);
    if (!q) { const t = records[p.id]; q = t ? { ...p, tendencies: t } : p; memo.set(p, q); }
    return q;
  };
  const slots = {} as TeamLineup['slots'];
  for (const s of CHART_SLOT_IDS) slots[s] = l.slots[s].map(one);
  let packages: TeamLineup['packages'];
  if (l.packages) {
    packages = {};
    for (const [id, sub] of Object.entries(l.packages) as [PackageId, TeamLineup][]) packages[id] = withTendencies(sub, records, memo);
  }
  return { teamId: l.teamId, slots, pool: l.pool.map(one), ...(l.starters ? { starters: l.starters.map(one) } : {}), ...(packages ? { packages } : {}) };
}

/** A lineup with nobody in it: a team without a franchise roster (its spots stay neutral). */
export function emptyLineup(teamId: TeamId): TeamLineup {
  const slots = {} as TeamLineup['slots'];
  for (const s of CHART_SLOT_IDS) slots[s] = [];
  return { teamId, slots, pool: [] };
}

/**
 * The rating map for a franchise: the standard, or with a higher top when the league's sandbox (`extra.sandbox`,
 * `src/league/sandbox`) lets ratings past 100 (the engine's `ratings.overdrive` makes those count).
 */
export function ratingMapOf(state: FranchiseState | null): RatingMapConfig {
  const sb = state?.extra?.sandbox as { ratingMax?: number; ratingMin?: number } | undefined;
  const max = sb?.ratingMax, min = sb?.ratingMin;
  const hi = typeof max === 'number' && max > DEFAULT_RATING_MAP.max, lo = typeof min === 'number' && min < 0;
  return hi || lo ? { ...DEFAULT_RATING_MAP, ...(hi ? { max: max! } : {}), ...(lo ? { min: min! } : {}) } : DEFAULT_RATING_MAP;
}

/** Lineups for a game between two teams: a team with a roster in the franchise gets it, any other plays neutral; null when neither has one. */
export function matchLineups(state: FranchiseState | null, home: TeamId, away: TeamId, map: RatingMapConfig = ratingMapOf(state)): readonly [TeamLineup, TeamLineup] | null {
  const of = (id: TeamId): TeamLineup | null => (state?.rosters[id] && state.depthCharts[id] ? packagedLineupOf(state, id, map) : null);
  const h = of(home), a = of(away);
  return h || a ? [h ?? emptyLineup(home), a ?? emptyLineup(away)] : null;
}

/** The kicker and punter for special teams (`Kicker` ratings), from the K and P slots. */
export function kickersOf(l: TeamLineup): { kicker: Kicker; punter: Kicker } {
  const k = l.slots.K[0], p = l.slots.P[0] ?? k;
  return { kicker: k ? { ratings: k.ratings } : {}, punter: p ? { ratings: p.ratings } : {} };
}

/** Where a position sits in a fallback list (not listed: after all of it). */
const rank = (ok: readonly Position[], pos: Position): number => (ok.includes(pos) ? ok.indexOf(pos) : ok.length);

type Spot = Pick<PlayState['disks'][number], 'id' | 'side' | 'role' | 'pos'>;

/** Who plays each formation spot of one play: spot id → player. Every spot gets someone if the roster has anyone. */
export function personnelFor(play: Pick<PlayState, 'disks' | 'spotX'>, offense: TeamLineup, defense: TeamLineup, cfg: BridgeConfig = BRIDGE): Record<string, LineupPlayer> {
  const out: Record<string, LineupPlayer> = {};
  for (const [side, lineup] of [['offense', offense], ['defense', defense]] as const) {
    const used = new Set<PlayerId>();
    // Two passes: every spot first takes from the slots that name it; only then do the rest fall back, so a
    // fallback never takes a player a later spot's own slot lists.
    const jobs: [Spot, readonly ChartSlot[]][] = [];
    const fill = (spot: Spot, wanted: readonly ChartSlot[]): void => { jobs.push([spot, wanted]); };
    const place = (spot: Spot, wanted: readonly ChartSlot[], fallback: boolean): void => {
      let p: LineupPlayer | undefined;
      for (const s of wanted) { p = lineup.slots[s].find((x) => !used.has(x.id)); if (p) break; }
      if (!p && !fallback) return;
      if (!p && lineup.starters && spot.role !== 'DEF') {
        const ok = cfg.fallback[spot.role], free = lineup.starters.filter((x) => !used.has(x.id) && POSITION_SPECS[x.position].side === side);
        p = [...free].sort((a, b) => rank(ok, a.position) - rank(ok, b.position))[0];
      }
      if (!p && spot.role !== 'DEF') {
        const ok = cfg.fallback[spot.role];
        p = lineup.pool.filter((x) => !used.has(x.id) && ok.includes(x.position)).sort((a, b) => ok.indexOf(a.position) - ok.indexOf(b.position))[0];
      }
      p ??= lineup.pool.find((x) => !used.has(x.id) && POSITION_SPECS[x.position].side === side);
      if (p) { used.add(p.id); out[spot.id] = p; }
    };
    const spots = play.disks.filter((d) => d.side === side);
    const byRole = (r: DiskRole): Spot[] => spots.filter((d) => d.role === r);
    const leftToRight = (xs: Spot[]): Spot[] => [...xs].sort((a, b) => a.pos.x - b.pos.x || (a.id < b.id ? -1 : 1));
    const numeric = (xs: Spot[]): Spot[] => [...xs].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    if (side === 'offense') {
      for (const d of byRole('QB')) fill(d, cfg.offense.QB);
      const letters = slotsOf(play), seen: Record<string, number> = {};
      for (const d of numeric(spots.filter((x) => letters[x.id]))) {
        const letter = letters[d.id]!, n = seen[letter] ?? 0, list = cfg.receivers[letter];
        seen[letter] = n + 1;
        fill(d, n < list.length ? list.slice(n) : [...list, ...cfg.receivers.H]);
      }
      const ol = leftToRight(byRole('OL')), olSlots = cfg.olByCount[ol.length] ?? cfg.offense.OL;
      ol.forEach((d, i) => fill(d, olSlots[i] ? [olSlots[i]!] : []));
    } else {
      const dl = leftToRight(byRole('DL')), dlSlots = cfg.dl[dl.length] ?? cfg.dl[4]!;
      dl.forEach((d, i) => fill(d, dlSlots[i] ? [dlSlots[i]!] : []));
      const lb = leftToRight(byRole('LB')), lbSlots = cfg.lb[lb.length] ?? cfg.lb[3]!;
      lb.forEach((d, i) => fill(d, lbSlots[i] ? [lbSlots[i]!] : []));
      numeric(byRole('CB')).forEach((d, i) => fill(d, cfg.cb.slice(i)));
      numeric(byRole('S')).forEach((d, i) => fill(d, cfg.s.slice(i)));
      for (const d of byRole('DEF')) fill(d, []);
    }
    for (const [spot, wanted] of jobs) place(spot, wanted, false);
    for (const [spot, wanted] of jobs) if (!out[spot.id]) place(spot, wanted, true);
  }
  return out;
}

/** Special teams' own slots: a man who only starts there is no starter on offense or defense. */
const KICK_SLOTS: readonly ChartSlot[] = CHART_SLOT_IDS.filter((s) => CHART_SLOTS[s].side === 'special');

/**
 * A man's ratings read at another position's scale: the engine's are against his own position's average, so an
 * average kicker's speed is not an average safety's. The same raw ratings, against `pos`'s average.
 */
export function ratedAt(p: LineupPlayer, pos: Position, map: RatingMapConfig = DEFAULT_RATING_MAP): LineupPlayer {
  if (p.position === pos) return p;
  const ratings = { ...p.ratings };
  for (const k of RATING_KEYS) if (ratings[k] !== undefined) ratings[k] = clampRating(ratings[k]! + (baselineOf(p.position, k) - baselineOf(pos, k)) * map.scale, map.max, map.min ?? 0);
  return { ...p, ratings };
}

/**
 * Who plays a kick return (engine `returnSpots`; J, 2026-12-28): the returner off the depth chart (KR, PR), the kicker
 * or punter himself (on his own speed), and at every other spot a second-string man of its position: the best who starts nowhere, then a
 * starter there, then anyone. Best first down the chart, so a promotion on the chart changes the unit.
 */
export function returnPersonnel(spots: NonNullable<ReturnType<typeof returnSpots>>, sides: Readonly<Record<'offense' | 'defense', TeamLineup>>, sideOf: (spot: string) => 'offense' | 'defense'): Record<string, LineupPlayer> {
  const out: Record<string, LineupPlayer> = {}, used = { offense: new Set<PlayerId>(), defense: new Set<PlayerId>() };
  const put = (spot: string, p: LineupPlayer | undefined): void => { if (p) { out[spot] = p; used[sideOf(spot)].add(p.id); } };
  const free = (side: 'offense' | 'defense') => (p: LineupPlayer): boolean => !used[side].has(p.id);
  const R = sides.offense, slot = spots.kind === 'punt' ? 'PR' : 'KR';
  put(spots.returner, R.slots[slot].find(free('offense')) ?? R.slots[slot === 'PR' ? 'KR' : 'PR'].find(free('offense')) ?? R.pool.find((p) => p.position === 'RB' || p.position === 'WR'));
  const jobs = Object.entries(spots.men).sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)));
  for (const [spot, pos] of jobs) if (pos === 'K' || pos === 'P') {
    // He covers as the last safety, on his own raw speed.
    const l = sides[sideOf(spot)], own = (p: LineupPlayer | undefined): LineupPlayer | undefined => p && ratedAt(l.pool.find((x) => x.id === p.id) ?? p, 'S');
    put(spot, own(l.slots[pos].find(free(sideOf(spot))) ?? l.pool.find((p) => p.position === 'K' || p.position === 'P')));
  }
  const depth = Object.fromEntries((['offense', 'defense'] as const).map((side) => {
    const l = sides[side], scrimmage = CHART_SLOT_IDS.filter((s) => !KICK_SLOTS.includes(s));
    const starts = new Set(scrimmage.map((s) => l.slots[s][0]?.id));
    // Down the chart, row by row, then the rest of the roster.
    const rows = Math.max(0, ...scrimmage.map((s) => l.slots[s].length)), men: LineupPlayer[] = [];
    for (let i = 0; i < rows; i++) for (const s of scrimmage) { const at = l.slots[s][i]; if (at && !men.some((x) => x.id === at.id)) men.push(l.pool.find((x) => x.id === at.id) ?? at); }
    for (const p of l.pool) if (!men.some((x) => x.id === p.id)) men.push(p);
    return [side, { starts, men }];
  })) as Record<'offense' | 'defense', { starts: Set<PlayerId | undefined>; men: LineupPlayer[] }>;
  for (const [spot, pos] of jobs) {
    if (out[spot]) continue;
    const side = sideOf(spot), { starts, men } = depth[side], left = men.filter((p) => free(side)(p) && p.position !== 'K' && p.position !== 'P' && p.position !== 'QB');
    const line = (p: LineupPlayer): boolean => ['OT', 'OG', 'C', 'DE', 'DT'].includes(p.position);
    const he = left.find((p) => p.position === pos && !starts.has(p.id)) ?? left.find((p) => p.position === pos) ?? left.find((p) => !starts.has(p.id) && fallbackFor(pos).includes(p.position)) ?? left.find((p) => !starts.has(p.id) && !line(p)) ?? left[0];
    put(spot, he && ratedAt(he, pos as Position));
  }
  return out;
}
/** Out of men at a position: who else covers or blocks for him. */
const fallbackFor = (pos: string): readonly Position[] => (pos in BRIDGE.fallback ? BRIDGE.fallback[pos as keyof BridgeConfig['fallback']] : []);

/** The play's setup with the lineups' ratings on its spots, and who is on the field. */
export function withPersonnel(config: ResolvedConfig, setup: PlaySetup, offense: TeamLineup, defense: TeamLineup, cfg: BridgeConfig = BRIDGE): { setup: PlaySetup; onField: Record<string, LineupPlayer> } {
  const play = createPlay(config, setup), kick = returnSpots(play, config);
  const onField = kick ? returnPersonnel(kick, { offense, defense }, (id) => play.disks.find((d) => d.id === id)!.side as 'offense' | 'defense') : personnelFor(play, offense, defense, cfg);
  const ratings: Record<string, Ratings> = {};
  const bodies: Record<string, Body> = {};
  let tendencies: Record<string, Tendencies> | null = null;
  for (const [spot, p] of Object.entries(onField)) {
    ratings[spot] = p.ratings;
    if (p.body) bodies[spot] = p.body;
    if (p.tendencies) (tendencies ??= {})[spot] = p.tendencies;
  }
  return { setup: { ...setup, ratings, bodies, ...(tendencies ? { tendencies } : {}) }, onField };
}

/** Spot id → jersey number, for the figures on the field. */
export function jerseysOf(onField: Record<string, LineupPlayer>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [spot, p] of Object.entries(onField)) out[spot] = p.jersey;
  return out;
}

/** A figure's body on the field: the engine's body for the spot, and the player's own position (his build). */
export interface FigureBody extends Body {
  position?: Position;
}

/**
 * Spot id → the body each figure is drawn with: exactly the bodies the engine plays the snap with (`setup.bodies`), so
 * what you see is what the sim weighs, with each player's own position (a tight end moved to back still looks like a
 * tight end). Spots without a body (no roster) are left out: their figures stay their role's neutral build.
 */
export function figureBodiesOf(setup: Pick<PlaySetup, 'bodies'>, onField: Record<string, Pick<LineupPlayer, 'position'>>): Record<string, FigureBody> {
  const out: Record<string, FigureBody> = {};
  for (const [spot, b] of Object.entries(setup.bodies ?? {})) {
    const pos = onField[spot]?.position;
    out[spot] = pos ? { heightIn: b.heightIn, weightLb: b.weightLb, position: pos } : { heightIn: b.heightIn, weightLb: b.weightLb };
  }
  return out;
}

/** "#84 R. Wexler": how the HUD names a player. */
export const shortName = (p: Pick<LineupPlayer, 'firstName' | 'lastName' | 'jersey'>): string => `#${p.jersey} ${p.firstName.slice(0, 1)}. ${p.lastName}`;
