/**
 * Injuries from contact. The engine says who hit whom on a snap (tackles, sacks, missed tackles, linemen engaging);
 * `contactsOf` reads those off its events with how fast the two men were closing just before contact, and every
 * player in contact rolls `injuryChance`: a base per kind of contact, the hit (the other man's weight against his
 * own, the closing speed), his age and his durability traits. A hurt player leaves the game (match.ts) and misses
 * weeks by `injurySeverity`. In season the ledger is the `LeagueSeason`'s `injuries`; between seasons it lives on
 * the player (`Player.injury`, already in the franchise save), where every lineup and depth chart view honours it.
 * Pure: every draw is a seeded unit number handed in.
 */
import { holder, type PlayState, type SimEvent } from '../../engine/src';
import { whereIs } from '../franchise/roster';
import type { Moment } from '../franchise/career/record';
import type { FranchiseState, Injury, Player, PlayerId, TeamId } from '../franchise/types';
import { DEFAULT_INJURY_CONFIG, INJURY_TIERS, type ContactKind, type InjuryConfig, type InjuryTier } from './config';

/** One player's contact on a snap: who (spot id), against whom (spot id, null when unknown), closing speed (yd/s). */
export interface Contact { kind: ContactKind; self: string; opp: string | null; closing: number }

/** Contacts in `events` (one engine step's), with speeds from `prev`, the state just before that step. */
export function contactsOf(prev: Pick<PlayState, 'disks' | 'ball'>, events: readonly SimEvent[]): Contact[] {
  const vel = (id: string | null) => (id ? prev.disks.find((d) => d.id === id)?.vel : undefined);
  const closing = (a: string, b: string | null): number => {
    const va = vel(a) ?? { x: 0, y: 0 }, vb = vel(b) ?? { x: 0, y: 0 };
    return Math.hypot(va.x - vb.x, va.y - vb.y);
  };
  const pair = (kind: ContactKind, self: string, opp: string | null): Contact => ({ kind, self, opp, closing: closing(self, opp) });
  const out: Contact[] = [];
  for (const e of events) {
    if (e.type === 'tackle') out.push(pair('tackled', e.carrierId, e.tacklerId), pair('tackler', e.tacklerId, e.carrierId));
    else if (e.type === 'sack') out.push(pair('sacked', e.qbId, e.rusherId), pair('tackler', e.rusherId, e.qbId));
    else if (e.type === 'brokenTackle') out.push(pair('missed', e.defenderId, holder(prev)?.id ?? null));
    else if (e.type === 'engage') out.push(pair('engaged', e.blockerId, e.rusherId), pair('engaged', e.rusherId, e.blockerId));
  }
  return out;
}

/** What an injury roll needs to know about a man: weight, age this season, traits. */
export interface InjuryBody { weightLb: number; age: number; traits: readonly string[] }

/** His chance of getting hurt in one contact. `oppLb` null = the other man's weight is unknown (counted as his own). */
export function injuryChance(cfg: InjuryConfig, c: Pick<Contact, 'kind' | 'closing'>, self: InjuryBody, oppLb: number | null): number {
  const k = cfg.contact[c.kind];
  const mass = Math.pow((oppLb ?? self.weightLb) / Math.max(1, self.weightLb), cfg.massExp);
  const speed = k.speed ? Math.pow(c.closing / cfg.refSpeedYps, cfg.speedExp) : 1;
  const impact = Math.min(cfg.impact.max, Math.max(cfg.impact.min, mass * speed));
  const age = 1 + cfg.age.perYear * Math.max(0, self.age - cfg.age.from);
  const traits = self.traits.reduce((m, t) => m * (cfg.traits[t as keyof InjuryConfig['traits']] ?? 1), 1);
  return Math.min(1, k.base * impact * age * traits);
}

/**
 * How bad, from three unit draws: the tier, what it is, and weeks out. For a season-ending one `weeks` is what he
 * misses after the season is over (the ledger adds what's left of it: `fromGame`).
 */
export function injurySeverity(cfg: InjuryConfig, u: readonly [number, number, number]): { tier: InjuryTier; kind: string; weeks: number } {
  let acc = 0, tier: InjuryTier = INJURY_TIERS[INJURY_TIERS.length - 1]!;
  for (const t of INJURY_TIERS) { acc += cfg.severity[t].share; if (u[0] < acc) { tier = t; break; } }
  const sv = cfg.severity[tier], [lo, hi] = sv.weeks;
  const kind = sv.kinds[Math.floor(u[1] * sv.kinds.length)] ?? tier;
  const span = lo + Math.floor(u[2] * (hi - lo + 1));
  return { tier, kind, weeks: span };
}

/** An injury in a game (what `playGame` reports; `weeks` of a season-ending one = past the season's end). */
export interface GameInjury { id: PlayerId; team: TeamId; vs: TeamId; tier: InjuryTier; kind: string; weeks: number; play: number }

/**
 * An injury in the season's ledger: when (`y`, `wk`), weeks out at the time, weeks `left`, games `missed` so far.
 * `carried` = from an earlier season (still healing at kickoff): it isn't counted again in this season's injuries,
 * and only games missed past `prior` (missed before kickoff) count as this season's.
 */
export interface SeasonInjury { id: PlayerId; team: TeamId; vs: TeamId; tier: InjuryTier; kind: string; weeks: number; y: number; wk: number; left: number; missed: number; carried?: boolean; prior?: number }

export const isOut = (i: Pick<SeasonInjury, 'left'>): boolean => i.left > 0;

/** Injuries still healing on the franchise's players at kickoff. */
export function carriedInjuries(state: FranchiseState): SeasonInjury[] {
  const out: SeasonInjury[] = [];
  for (const id of Object.keys(state.players).sort()) {
    const j = state.players[id]!.injury;
    if (!j || j.weeksOut <= 0) continue;
    out.push({ id, team: whereIs(state, id)?.teamId ?? '', vs: j.vs ?? '', tier: (j.tier as InjuryTier | undefined) ?? 'season', kind: j.kind, weeks: j.weeksOut, y: j.year, wk: j.week, left: j.weeksOut, missed: j.missed ?? 0, carried: true, prior: j.missed ?? 0 });
  }
  return out;
}

/**
 * A week goes by: those whose team played (`played`) missed a game and heal a week; with `everyone`, the rest heal
 * a week too (a regular-season bye). A playoff round passes `everyone` false: a team on a bye hasn't played its week.
 */
export function tickInjuries(list: readonly SeasonInjury[], played: ReadonlySet<TeamId>, everyone: boolean): SeasonInjury[] {
  return list.map((i) => {
    if (!isOut(i)) return i;
    const missed = played.has(i.team);
    return missed || everyone ? { ...i, left: i.left - 1, missed: i.missed + (missed ? 1 : 0) } : i;
  });
}

/** Ledger entries from a game's injuries, `weeksLeft` = weeks of the season after this one (playoffs included). */
export function fromGame(g: readonly GameInjury[], year: number, week: number, weeksLeft: number): SeasonInjury[] {
  return g.map((x) => {
    const weeks = x.tier === 'season' ? Math.max(1, weeksLeft) + x.weeks : x.weeks;
    return { id: x.id, team: x.team, vs: x.vs, tier: x.tier, kind: x.kind, weeks, y: year, wk: week, left: weeks, missed: 0 };
  });
}

const asInjury = (i: SeasonInjury): Injury => ({ kind: i.kind, weeksOut: i.left, year: i.y, week: i.wk, tier: i.tier, vs: i.vs, missed: i.missed });

/** The franchise with the ledger on its players: the latest entry per player decides; nobody else is hurt. */
export function withInjuries(state: FranchiseState, list: readonly SeasonInjury[]): FranchiseState {
  const latest = new Map<PlayerId, SeasonInjury>();
  for (const i of list) if (state.players[i.id]) latest.set(i.id, i);
  let players: Record<PlayerId, Player> | null = null;
  const set = (id: PlayerId, injury: Injury | null): void => { players ??= { ...state.players }; players[id] = { ...state.players[id]!, injury }; };
  for (const [id, p] of Object.entries(state.players)) if (p.injury && !latest.has(id)) set(id, null);
  for (const [id, i] of latest) {
    const want = isOut(i) ? asInjury(i) : null, cur = state.players[id]!.injury;
    if (JSON.stringify(cur) !== JSON.stringify(want)) set(id, want);
  }
  return players ? { ...state, players } : state;
}

/** The offseason heals `offseasonWeeks`: shorter injuries are gone, longer ones carry into the next season. */
export function healOffseason(state: FranchiseState, cfg: InjuryConfig = DEFAULT_INJURY_CONFIG): FranchiseState {
  let players: Record<PlayerId, Player> | null = null;
  for (const [id, p] of Object.entries(state.players)) {
    if (!p.injury) continue;
    players ??= { ...state.players };
    const left = p.injury.weeksOut - cfg.offseasonWeeks;
    players[id] = { ...p, injury: left > 0 ? { ...p.injury, weeksOut: left } : null };
  }
  return players ? { ...state, players } : state;
}

/** A season's injuries in numbers: new ones (not carried), those that cost games, season-enders, games lost (carried included). */
export interface InjuryTally { n: number; notable: number; seasonEnding: number; gamesLost: number }

export function tallyInjuries(list: readonly SeasonInjury[]): { league: InjuryTally; teams: Record<TeamId, InjuryTally> } {
  const zero = (): InjuryTally => ({ n: 0, notable: 0, seasonEnding: 0, gamesLost: 0 });
  const league = zero(), teams: Record<TeamId, InjuryTally> = {};
  for (const i of list) {
    const t = (teams[i.team] ??= zero());
    for (const x of [league, t]) {
      x.gamesLost += i.missed - (i.prior ?? 0);
      if (i.carried) continue;
      x.n++;
      if (i.weeks > 0) x.notable++;
      if (i.tier === 'season') x.seasonEnding++;
    }
  }
  return { league, teams };
}

/**
 * The season's injuries as career moments, in ledger order: hurt (new ones out at least `momentMinWeeks`) and back
 * (healed in season, after at least one game missed). Facts only: the ledger's own week, team, kind and counts.
 */
export function injuryMoments(list: readonly SeasonInjury[], year: number, cfg: InjuryConfig = DEFAULT_INJURY_CONFIG): [PlayerId, Moment][] {
  const out: [PlayerId, Moment][] = [];
  for (const i of list) {
    if (i.weeks < cfg.momentMinWeeks) continue;
    if (!i.carried) out.push([i.id, { k: 'hurt', y: i.y, wk: i.wk, vs: i.vs, what: i.kind, out: i.weeks, ...(i.tier === 'season' ? { se: 1 as const } : {}) }]);
    if (!isOut(i) && i.missed > 0) out.push([i.id, { k: 'back', y: year, what: i.kind, n: i.missed }]);
  }
  return out;
}

/** Back moments for those the offseason healed (`before` → `after`). */
export function healedMoments(before: FranchiseState, after: FranchiseState, cfg: InjuryConfig = DEFAULT_INJURY_CONFIG): [PlayerId, Moment][] {
  const out: [PlayerId, Moment][] = [];
  for (const id of Object.keys(before.players).sort()) {
    const j = before.players[id]!.injury;
    if (!j || after.players[id]?.injury || (j.missed ?? 0) + j.weeksOut < cfg.momentMinWeeks || !(j.missed ?? 0)) continue;
    out.push([id, { k: 'back', y: after.clock.year, what: j.kind, n: j.missed ?? 0 }]);
  }
  return out;
}
