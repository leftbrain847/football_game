/**
 * Franchise rosters into the engine. A team's depth chart becomes a `TeamLineup` (players in slot order, their
 * ratings already mapped onto the engine scale); `personnelFor` puts a lineup on the engine's formation spots for
 * one play (who is `o3`, who is `d7`), and `withPersonnel` writes their ratings into the play's setup.
 *
 * Offense: QB, the receivers by the playbook's slot letters (X, Z, Y, H, RB: `slotsOf`), the line left to right
 * (LT, LG, C, RG, RT). Defense: linemen left to right (LE, LDT, RDT, RE), linebackers, corners in the order they
 * cover (CB1, CB2, NB), safeties (FS, SS). A slot whose players are used up takes the next healthy player who
 * plays that engine role (`BRIDGE.fallback`).
 */
import { createPlay, slotsOf, type DiskRole, type Kicker, type PlayResult, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig } from '../../engine/src';
import { DEPTH_SLOTS, type DepthSlot } from './depth';
import { POSITION_SPECS, type Position } from './positions';
import { DEFAULT_RATING_MAP, overallOf, toEngineRatings, type RatingMapConfig } from './ratings';
import type { FranchiseState, Player, PlayerId, TeamId } from './types';

/** One player as a play needs him: who he is and his engine ratings. */
export interface LineupPlayer {
  id: PlayerId;
  firstName: string;
  lastName: string;
  jersey: number;
  position: Position;
  /** Ratings on the engine's scale (toEngineRatings). */
  ratings: Ratings;
  overall: number;
}

export interface TeamLineup {
  teamId: TeamId;
  /** Per depth chart slot, healthy players in order. */
  slots: Record<DepthSlot, LineupPlayer[]>;
  /** Every healthy active player (fallbacks come from here, best overall first). */
  pool: LineupPlayer[];
}

export interface BridgeConfig {
  /** Slots per engine role, in the order that role's spots are filled (spots sorted as described above). */
  offense: { QB: DepthSlot[]; OL: DepthSlot[] };
  /** Linemen and linebackers by how many are on the field (left to right); corners and safeties in cover order. */
  dl: Record<number, DepthSlot[]>;
  lb: Record<number, DepthSlot[]>;
  cb: DepthSlot[];
  s: DepthSlot[];
  /** Receivers by playbook letter: the first and second of a letter (two backs, two tight ends) and extra H's. */
  receivers: Record<'X' | 'Z' | 'Y' | 'H' | 'RB', DepthSlot[]>;
  /** OL with more or fewer than five: slots from the middle out. */
  olByCount: Record<number, DepthSlot[]>;
  /** When a slot runs dry, players of these positions can play the engine role. */
  fallback: Record<Exclude<DiskRole, 'DEF'>, Position[]>;
}

export const BRIDGE: BridgeConfig = {
  offense: { QB: ['QB'], OL: ['LT', 'LG', 'C', 'RG', 'RT'] },
  dl: { 1: ['LDT'], 2: ['LE', 'RE'], 3: ['LE', 'LDT', 'RE'], 4: ['LE', 'LDT', 'RDT', 'RE'] },
  lb: { 1: ['MLB'], 2: ['WLB', 'MLB'], 3: ['WLB', 'MLB', 'SLB'] },
  cb: ['CB1', 'CB2', 'NB'],
  s: ['FS', 'SS'],
  receivers: { X: ['X'], Z: ['Z'], Y: ['Y', 'Y2'], H: ['H'], RB: ['RB', 'RB2'] },
  olByCount: { 1: ['C'], 2: ['LG', 'RG'], 3: ['LG', 'C', 'RG'], 4: ['LT', 'LG', 'RG', 'RT'], 5: ['LT', 'LG', 'C', 'RG', 'RT'] },
  fallback: {
    QB: ['QB'], RB: ['RB', 'WR'], WR: ['WR', 'RB', 'TE'], TE: ['TE', 'WR', 'OT'], OL: ['OG', 'OT', 'C', 'DT'],
    DL: ['DE', 'DT', 'LB'], LB: ['LB', 'S', 'DE'], CB: ['CB', 'S'], S: ['S', 'CB'],
  },
};

const healthy = (p: Player): boolean => !p.injury || p.injury.weeksOut <= 0;

/** A team's depth chart, resolved into players with engine ratings (injured players left out). */
export function lineupOf(state: FranchiseState, teamId: TeamId, map: RatingMapConfig = DEFAULT_RATING_MAP): TeamLineup {
  const roster = state.rosters[teamId], chart = state.depthCharts[teamId];
  if (!roster || !chart) throw new Error(`no team ${teamId}`);
  const cache = new Map<PlayerId, LineupPlayer>();
  const of = (id: PlayerId): LineupPlayer | null => {
    const p = state.players[id];
    if (!p || !healthy(p)) return null;
    if (!cache.has(id)) cache.set(id, { id, firstName: p.firstName, lastName: p.lastName, jersey: p.jersey, position: p.position, ratings: toEngineRatings(p.position, p.ratings, map), overall: overallOf(p.position, p.ratings) });
    return cache.get(id)!;
  };
  const slots = {} as TeamLineup['slots'];
  for (const s of DEPTH_SLOTS) slots[s] = (chart.slots[s] ?? []).map(of).filter((x): x is LineupPlayer => x !== null);
  const pool = roster.active.map(of).filter((x): x is LineupPlayer => x !== null).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
  return { teamId, slots, pool };
}

/** A lineup with nobody in it: a team without a franchise roster (its spots stay neutral). */
export function emptyLineup(teamId: TeamId): TeamLineup {
  const slots = {} as TeamLineup['slots'];
  for (const s of DEPTH_SLOTS) slots[s] = [];
  return { teamId, slots, pool: [] };
}

/** Lineups for a game between two teams: a team with a roster in the franchise gets it, any other plays neutral; null when neither has one. */
export function matchLineups(state: FranchiseState | null, home: TeamId, away: TeamId, map: RatingMapConfig = DEFAULT_RATING_MAP): readonly [TeamLineup, TeamLineup] | null {
  const of = (id: TeamId): TeamLineup | null => (state?.rosters[id] && state.depthCharts[id] ? lineupOf(state, id, map) : null);
  const h = of(home), a = of(away);
  return h || a ? [h ?? emptyLineup(home), a ?? emptyLineup(away)] : null;
}

/** The kicker and punter for special teams (`Kicker` ratings), from the K and P slots. */
export function kickersOf(l: TeamLineup): { kicker: Kicker; punter: Kicker } {
  const k = l.slots.K[0], p = l.slots.P[0] ?? k;
  return { kicker: k ? { ratings: k.ratings } : {}, punter: p ? { ratings: p.ratings } : {} };
}

type Spot = Pick<PlayState['disks'][number], 'id' | 'side' | 'role' | 'pos'>;

/** Who plays each formation spot of one play: spot id → player. Every spot gets someone if the roster has anyone. */
export function personnelFor(play: Pick<PlayState, 'disks' | 'spotX'>, offense: TeamLineup, defense: TeamLineup, cfg: BridgeConfig = BRIDGE): Record<string, LineupPlayer> {
  const out: Record<string, LineupPlayer> = {};
  for (const [side, lineup] of [['offense', offense], ['defense', defense]] as const) {
    const used = new Set<PlayerId>();
    const fill = (spot: Spot, wanted: readonly DepthSlot[]): void => {
      let p: LineupPlayer | undefined;
      for (const s of wanted) { p = lineup.slots[s].find((x) => !used.has(x.id)); if (p) break; }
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
  }
  return out;
}

/** The play's setup with the lineups' ratings on its spots, and who is on the field. */
export function withPersonnel(config: ResolvedConfig, setup: PlaySetup, offense: TeamLineup, defense: TeamLineup, cfg: BridgeConfig = BRIDGE): { setup: PlaySetup; onField: Record<string, LineupPlayer> } {
  const onField = personnelFor(createPlay(config, setup), offense, defense, cfg);
  const ratings: Record<string, Ratings> = {};
  for (const [spot, p] of Object.entries(onField)) ratings[spot] = p.ratings;
  return { setup: { ...setup, ratings }, onField };
}

/** Spot id → jersey number, for the figures on the field. */
export function jerseysOf(onField: Record<string, LineupPlayer>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [spot, p] of Object.entries(onField)) out[spot] = p.jersey;
  return out;
}

/** "#84 R. Wexler": how the HUD names a player. */
export const shortName = (p: Pick<LineupPlayer, 'firstName' | 'lastName' | 'jersey'>): string => `#${p.jersey} ${p.firstName.slice(0, 1)}. ${p.lastName}`;

/** A line naming who made the play: the target, who picked it off, who made the stop. Empty if nobody is known. */
export function creditLine(result: Pick<PlayResult, 'outcome' | 'targetId' | 'winnerId' | 'tacklerId'>, onField: Record<string, LineupPlayer>): string {
  const name = (id: string | null): string | null => (id && onField[id] ? shortName(onField[id]!) : null);
  const parts: string[] = [];
  const target = name(result.targetId), winner = name(result.winnerId), tackler = name(result.tacklerId);
  if (result.outcome === 'interception' && winner) parts.push(`Picked by ${winner}`);
  else if (target) parts.push(`${result.outcome === 'catch' ? 'Caught by' : 'Intended for'} ${target}`);
  if (tackler) parts.push(`stopped by ${tackler}`);
  return parts.join(', ');
}
