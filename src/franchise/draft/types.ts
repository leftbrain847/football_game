/**
 * The draft as saved: plain JSON in the franchise's `extra.draft` (save version 4), so a draft can be left and resumed.
 * AI boards are not saved: they are a pure function of the franchise and its seed, rebuilt on load.
 */
import type { PlayerId, TeamId } from '../types';
import type { DraftKind } from './config';

export interface DraftPick {
  /** Overall pick number, from 1. */
  no: number;
  round: number;
  teamId: TeamId;
  playerId: PlayerId;
  /** Who chose him: the person, or the AI (AI teams, and the person's team when simmed). */
  by: 'user' | 'ai';
}

export interface DraftState {
  kind: DraftKind;
  /** The draft's year: drafted rookies carry it in `DraftInfo.year`, and picks are traded under it. */
  year: number;
  /** The season the franchise plays once the draft is over (the clock moves to its preseason). */
  seasonYear: number;
  rounds: number;
  /** Team on the clock at each pick, in order (traded picks already resolved to their owner). */
  order: TeamId[];
  /** Players who can be drafted (undrafted ones stay free agents). Drafted players join rosters when it ends. */
  pool: PlayerId[];
  picks: DraftPick[];
  /**
   * Teams' body preferences (an adaptive league's staffs, learned from film): a value multiplier on top of 1 per
   * `<position>:<weight bin>` (bin = weight rounded down to `prefBinLb`). Absent: every body is valued the same.
   */
  prefs?: Record<TeamId, Record<string, number>>;
  /** Men no team cuts to get back to the limit once the draft is over (a team gave them its word: src/league/mind/word.ts). Absent: none. */
  hold?: PlayerId[];
  prefBinLb?: number;
  /**
   * Teams' position preferences (the rules lab before a new league's first draft, src/league/lab): a value multiplier
   * on top of 1 per position. Absent: every position is valued as the trade model values it.
   */
  posPrefs?: Record<TeamId, Partial<Record<string, number>>>;
  /**
   * Teams' rating preferences (an adaptive league's staffs, from the usage film: which ratings produce at a position
   * past overall): per position, a value multiplier on top of 1 of `base + Σ w[attribute] × the prospect's own value
   * of it` (a rating, or a number of his own such as `heightIn` or `weightLb`), held to ±`max`. Absent: ratings are
   * worth what overall says.
   */
  ratingPrefs?: Record<TeamId, Partial<Record<string, { base: number; w: Partial<Record<string, number>>; max: number }>>>;
  /**
   * Teams' height preferences (an adaptive league's staffs, from the usage film: which heights produce at a position
   * past ratings and weight): a value multiplier on top of 1 per `<position>:<height bin>` (bin = height rounded down
   * to `heightBinIn` inches). Absent: every height is valued the same.
   */
  heightPrefs?: Record<TeamId, Record<string, number>>;
  heightBinIn?: number;
  /**
   * Overall points each team's film gives a man at his own position, past his overall (an adaptive league's staffs,
   * src/league/usage `attrPoints`: his weight's, his height's, his attributes'), per team and player id: the pool's
   * prospects and the team's own men, zeros left out. A board adds them to its read of his overall before pricing
   * him (talent and role), the way a depth chart scores him. Absent: a man is his scouted overall.
   */
  usagePoints?: Record<TeamId, Record<PlayerId, number>>;
  /**
   * The most `usagePoints` move a prospect's price on a board, either way (overall points; a price doubles every
   * `doublingPoints`). His role on the roster and the cut after the draft read the points as they are. Absent: no limit.
   */
  usagePointsMax?: number;
  /** Each team's style, a key of `TradeConfig.schemes`, as its board weighs positions by it. Absent: the trade model's own. */
  schemes?: Record<TeamId, string>;
}
