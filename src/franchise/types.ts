/**
 * The franchise's saved shapes. Everything is plain JSON (no classes, no functions, no Maps), so a franchise is one
 * object that serialises as is, and the same seed + the same actions give the same object.
 *
 * IDs: players `p000001` (a counter in the state, never reused, so draft classes and signings can't collide);
 * teams use their TeamSpec id (src/teams); franchise `fr_<seed base 36>`.
 */
import type { Ratings } from '../../engine/src';
import type { LeagueSpec } from '../teams';
import type { DevCurveId, Phase, PersonalityKey, TraitId } from './config';
import type { DepthSlot } from './depth';
import type { Position } from './positions';

export type PlayerId = string;
export type TeamId = string;
export type Handedness = 'R' | 'L';

/** His current injury (src/league/injury.ts writes it). `null` on a healthy player. */
export interface Injury {
  /** What it is, an id that reads as words (`torn_ACL` → "torn ACL"). */
  kind: string;
  /** Weeks he still misses. */
  weeksOut: number;
  /** Season year and week it happened. */
  year: number;
  week: number;
  /** How bad (src/league config `InjuryTier`), the team he was hurt against, games missed so far. */
  tier?: string;
  vs?: TeamId;
  missed?: number;
}

/** Reserved for contracts and the cap: amounts in thousands, one entry per season from `startYear`. */
export interface Contract {
  startYear: number;
  salaries: number[];
  /** Money paid however the contract ends. */
  guaranteed: number;
  signingBonus: number;
}

/** How he entered the league. `null` = undrafted. */
export interface DraftInfo {
  year: number;
  round: number;
  pick: number;
  teamId: TeamId;
}

export interface Player {
  id: PlayerId;
  firstName: string;
  lastName: string;
  /** The position he's listed at (roster, Add sheet tabs, draft needs). Changed on his card ("Move to…": chart/relist.ts). */
  position: Position;
  /**
   * Where he learned the game, when that isn't his listed `position` (he was moved on his card); absent = `position`.
   * The fit model reads this as his natural position (`homePosition`), so relisting him never changes what the sim plays:
   * the new position is still learned with reps there.
   */
  trainedAt?: Position;
  jersey: number;
  /** Year of birth: his age in a season is `year − birthYear` (ageOf). */
  birthYear: number;
  /** Seasons played in the league. */
  experience: number;
  heightIn: number;
  weightLb: number;
  /** Throwing hand (passers) or kicking foot (kickers); recorded for everyone. */
  handedness: Handedness;
  /** The fictional school or club he came from (see the origins list in fr-gen). */
  origin: string;
  /** True ratings, every engine key, absolute 0–100 scale (ratings.ts). Scouting shows estimates of these. */
  ratings: Ratings;
  /** True ceiling: the overall he can reach at his peak (0–100). */
  potential: number;
  /** How his ratings move with age (config.ts DEV_CURVES). */
  devCurve: DevCurveId;
  personality: Record<PersonalityKey, number>;
  traits: TraitId[];
  draft: DraftInfo | null;
  /**
   * His pick in the draft of every player the league began with (`DraftState.kind` 'full'), which is no rookie draft:
   * contracts and prices never read it. `null`: he was in it and nobody took him. Absent: the league had none.
   */
  startup?: DraftInfo | null;
  /** Hurt and out (`weeksOut` > 0), or null. Contracts are still reserved. */
  injury: Injury | null;
  contract: Contract | null;
}

/** One team's players. A player is in at most one list of one roster; free agents are in none. */
export interface Roster {
  teamId: TeamId;
  active: PlayerId[];
  practice: PlayerId[];
  /** Injured reserve and other lists that don't count against `activeMax`. */
  reserve: PlayerId[];
}

/** Who plays where: per formation slot, players in order (the starter first). Every id is on the active roster. */
export interface DepthChart {
  teamId: TeamId;
  slots: Record<DepthSlot, PlayerId[]>;
}

/** Where the franchise is in its year. `week` counts from 1 inside a phase that has weeks, else 0. */
export interface SeasonClock {
  year: number;
  phase: Phase;
  week: number;
}

export interface FranchiseState {
  kind: 'franchise';
  version: number;
  id: string;
  /** The master seed: every generator derives its own from this (seeds.ts). */
  seed: number;
  /** The league: conferences, divisions and every TeamSpec (uniforms and all). Its `roster` fields stay empty. */
  league: LeagueSpec;
  /** The team the person runs (`null` = watching). */
  userTeamId: TeamId | null;
  clock: SeasonClock;
  players: Record<PlayerId, Player>;
  rosters: Record<TeamId, Roster>;
  depthCharts: Record<TeamId, DepthChart>;
  /** Counter for the next player id. */
  nextPlayerNo: number;
  /** Additive room for later PRs before they bump the version. */
  extra?: Record<string, unknown>;
}
